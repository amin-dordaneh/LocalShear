pub mod chat;
pub mod clipboard;
pub mod discovery;
pub mod security;
pub mod state;
pub mod transfer;
#[cfg(desktop)]
pub mod tray;

use serde::{Deserialize, Serialize};
use state::{AppSettings, AppState, ChatHistoryStore, PairedDevice};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
#[cfg(target_os = "android")]
use tauri::Manager;
use tracing::error;

fn resolve_config_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("LocalShear")
}

fn load_initial_settings(config_dir: &PathBuf) -> AppSettings {
    let path = config_dir.join("settings.json");
    if let Ok(raw) = std::fs::read_to_string(&path) {
        if let Ok(parsed) = serde_json::from_str::<AppSettings>(&raw) {
            return parsed;
        }
    }
    let device_id = uuid::Uuid::new_v4().to_string();
    #[allow(unused_mut)]
    let mut settings = AppSettings::default_with_id(device_id);

    #[cfg(target_os = "android")]
    {
        let public_dl = PathBuf::from("/storage/emulated/0/Download/LocalShear");
        if std::fs::create_dir_all(&public_dl).is_ok() {
            settings.download_dir = public_dl;
        } else {
            let fallback = config_dir.join("downloads");
            let _ = std::fs::create_dir_all(&fallback);
            settings.download_dir = fallback;
        }
        if settings.device_name == "localhost" || settings.device_name == "LocalShear-Device" {
            settings.device_name = "Android-Device".to_string();
        }
    }

    let _ = std::fs::create_dir_all(config_dir);
    if let Ok(json) = serde_json::to_string_pretty(&settings) {
        let _ = std::fs::write(path, json);
    }
    settings
}

fn load_paired_devices(config_dir: &PathBuf) -> HashMap<String, PairedDevice> {
    let path = config_dir.join("paired_devices.json");
    if let Ok(raw) = std::fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<HashMap<String, PairedDevice>>(&raw) {
            return parsed;
        }
    }
    HashMap::new()
}

fn load_chat_history(config_dir: &PathBuf) -> ChatHistoryStore {
    let path = config_dir.join("chat_history.json");
    if let Ok(raw) = std::fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<ChatHistoryStore>(&raw) {
            return parsed;
        }
    }
    ChatHistoryStore::default()
}

#[derive(Debug, Deserialize)]
pub struct UpdateSettingsPayload {
    pub device_name: Option<String>,
    pub download_dir: Option<PathBuf>,
    pub auto_accept_paired: Option<bool>,
    pub clipboard_sync_enabled: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct DeviceIdentity {
    pub device_id: String,
    pub device_name: String,
    pub os: String,
    pub port: u16,
    pub fingerprint: String,
}

#[tauri::command]
async fn get_settings(state: tauri::State<'_, Arc<AppState>>) -> Result<AppSettings, String> {
    Ok(state.settings.read().await.clone())
}

#[tauri::command]
async fn update_settings(
    state: tauri::State<'_, Arc<AppState>>,
    payload: UpdateSettingsPayload,
) -> Result<AppSettings, String> {
    {
        let mut s = state.settings.write().await;
        if let Some(name) = payload.device_name {
            let trimmed = name.trim().to_string();
            if !trimmed.is_empty() {
                s.device_name = trimmed;
            }
        }
        if let Some(dir) = payload.download_dir {
            let _ = tokio::fs::create_dir_all(&dir).await;
            s.download_dir = dir;
        }
        if let Some(auto_accept) = payload.auto_accept_paired {
            s.auto_accept_paired = auto_accept;
        }
        if let Some(clip) = payload.clipboard_sync_enabled {
            s.clipboard_sync_enabled = clip;
        }
    }
    state.save_settings().await?;
    let snapshot = state.settings.read().await.clone();
    state.emit_event("settings-updated", snapshot.clone()).await;
    Ok(snapshot)
}

#[tauri::command]
async fn set_peer_alias(
    state: tauri::State<'_, Arc<AppState>>,
    device_id: String,
    alias: String,
) -> Result<AppSettings, String> {
    {
        let mut s = state.settings.write().await;
        let trimmed = alias.trim().to_string();
        if trimmed.is_empty() {
            s.peer_aliases.remove(&device_id);
        } else {
            s.peer_aliases.insert(device_id, trimmed);
        }
    }
    state.save_settings().await?;
    let snapshot = state.settings.read().await.clone();
    state.emit_event("settings-updated", snapshot.clone()).await;
    Ok(snapshot)
}

#[tauri::command]
async fn get_device_identity(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<DeviceIdentity, String> {
    let s = state.settings.read().await.clone();
    let fp = state.fingerprint.read().await.clone();
    let port = *state.server_port.read().await;
    Ok(DeviceIdentity {
        device_id: s.device_id,
        device_name: s.device_name,
        os: std::env::consts::OS.to_string(),
        port,
        fingerprint: fp,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt::init();
    security::init_crypto_provider();

    let config_dir = resolve_config_dir();
    let settings = load_initial_settings(&config_dir);
    #[cfg(desktop)]
    let initial_clip_sync = settings.clipboard_sync_enabled;
    let paired = load_paired_devices(&config_dir);
    let chat_hist = load_chat_history(&config_dir);
    let _ = std::fs::create_dir_all(&settings.download_dir);

    let app_state = AppState::new(config_dir, settings);
    {
        let mut p = app_state.paired_devices.blocking_write();
        *p = paired;
    }
    {
        let mut c = app_state.chat_history.blocking_write();
        *c = chat_hist;
    }

    let state_for_setup = app_state.clone();
    #[cfg(desktop)]
    let state_for_tray = app_state.clone();

    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(app_state);

    #[cfg(desktop)]
    {
        builder = builder.on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        });
    }

    builder
        .setup(move |app| {
            #[cfg(desktop)]
            if let Err(e) = tray::setup_tray(app.handle(), state_for_tray, initial_clip_sync) {
                error!("Failed to initialize system tray: {e}");
            }

            #[cfg(target_os = "android")]
            if let Ok(app_data_dir) = app.path().app_data_dir() {
                let settings = load_initial_settings(&app_data_dir);
                let paired = load_paired_devices(&app_data_dir);
                let chat_hist = load_chat_history(&app_data_dir);
                let _ = std::fs::create_dir_all(&settings.download_dir);

                *state_for_setup.config_dir.blocking_write() = app_data_dir;
                *state_for_setup.settings.blocking_write() = settings;
                *state_for_setup.paired_devices.blocking_write() = paired;
                *state_for_setup.chat_history.blocking_write() = chat_hist;
            }

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                {
                    let mut h = state_for_setup.app_handle.write().await;
                    *h = Some(handle);
                }

                if let Err(e) = security::ensure_tls_identity(&state_for_setup).await {
                    error!("TLS initialization failed: {e}");
                    return;
                }

                if let Err(e) = transfer::start_https_server(state_for_setup.clone()).await {
                    error!("HTTPS server failed to start: {e}");
                    return;
                }

                if let Err(e) = discovery::start_discovery(state_for_setup.clone()).await {
                    error!("mDNS discovery failed: {e}");
                }

                clipboard::start_clipboard_watcher(state_for_setup.clone());
                clipboard::start_clipboard_peer_connector(state_for_setup.clone());
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            set_peer_alias,
            get_device_identity,
            discovery::get_peers,
            security::request_pairing,
            security::confirm_pairing,
            security::unpair_device,
            security::get_paired_devices,
            transfer::send_files,
            transfer::respond_transfer_request,
            transfer::cancel_transfer,
            transfer::get_transfers,
            transfer::clear_transfer_history,
            transfer::open_file,
            transfer::open_file_location,
            transfer::begin_staged_upload,
            transfer::append_staged_upload_chunk,
            transfer::cleanup_staged_upload,
            clipboard::get_clipboard_history,
            clipboard::clear_clipboard_history,
            clipboard::copy_clipboard_item,
            chat::send_private_message,
            chat::get_private_chat_history,
            chat::send_public_message,
            chat::get_public_chat_history,
            chat::set_active_chat_view,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LocalShear");
}
