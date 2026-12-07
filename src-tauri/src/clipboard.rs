use crate::security::build_rustls_client_config;
use crate::state::{AppState, ClipboardContentKind, ClipboardItem, ClipboardSyncMessage};
use axum::extract::ws::{Message, WebSocket};
use axum::extract::{Query, State, WebSocketUpgrade};
use axum::http::StatusCode;
use axum::response::IntoResponse;
#[cfg(desktop)]
use base64::Engine;
use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
#[cfg(desktop)]
use std::borrow::Cow;
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;
use tokio_tungstenite::tungstenite::Message as TungMessage;
use tokio_tungstenite::{connect_async_tls_with_config, Connector};
use tracing::{debug, info, warn};

#[cfg(desktop)]
const MAX_IMAGE_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Deserialize)]
pub struct WsClipboardQuery {
    pub device_id: String,
}

#[allow(dead_code)]
enum LocalClipData {
    Text(String, String),
    Image {
        base64: String,
        width: usize,
        height: usize,
        hash: String,
    },
}

#[cfg(desktop)]
fn read_system_clipboard() -> Option<LocalClipData> {
    let mut cb = arboard::Clipboard::new().ok()?;

    if let Ok(text) = cb.get_text() {
        if !text.is_empty() {
            let hash = blake3::hash(text.as_bytes()).to_hex().to_string();
            return Some(LocalClipData::Text(text, hash));
        }
    }

    if let Ok(img) = cb.get_image() {
        if img.bytes.len() <= MAX_IMAGE_BYTES && !img.bytes.is_empty() {
            let mut hasher = blake3::Hasher::new();
            hasher.update(&img.width.to_le_bytes());
            hasher.update(&img.height.to_le_bytes());
            hasher.update(&img.bytes);
            let hash = hasher.finalize().to_hex().to_string();
            let b64 = base64::engine::general_purpose::STANDARD.encode(img.bytes.as_ref());
            return Some(LocalClipData::Image {
                base64: b64,
                width: img.width,
                height: img.height,
                hash,
            });
        }
    }

    None
}

#[cfg(desktop)]
fn write_system_clipboard_text(text: &str) -> Result<(), String> {
    let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    cb.set_text(text.to_string()).map_err(|e| e.to_string())
}

#[cfg(desktop)]
fn write_system_clipboard_image(b64: &str, width: usize, height: usize) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| e.to_string())?;
    let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    cb.set_image(arboard::ImageData {
        width,
        height,
        bytes: Cow::Owned(bytes),
    })
    .map_err(|e| e.to_string())
}

async fn read_clipboard_async(state: &Arc<AppState>) -> Option<LocalClipData> {
    #[cfg(desktop)]
    {
        let _ = state;
        tokio::task::spawn_blocking(read_system_clipboard)
            .await
            .ok()
            .flatten()
    }
    #[cfg(not(desktop))]
    {
        use tauri_plugin_clipboard_manager::ClipboardExt;
        let app = state.app_handle.read().await.clone()?;
        let text = app.clipboard().read_text().ok()?;
        if text.is_empty() {
            return None;
        }
        let hash = blake3::hash(text.as_bytes()).to_hex().to_string();
        Some(LocalClipData::Text(text, hash))
    }
}

async fn write_clipboard_async(
    state: &Arc<AppState>,
    kind: ClipboardContentKind,
    text: Option<String>,
    image_base64: Option<String>,
    width: usize,
    height: usize,
) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let _ = state;
        tokio::task::spawn_blocking(move || match kind {
            ClipboardContentKind::Text => {
                if let Some(t) = text {
                    write_system_clipboard_text(&t)
                } else {
                    Ok(())
                }
            }
            ClipboardContentKind::Image => {
                if let Some(b64) = image_base64 {
                    write_system_clipboard_image(&b64, width, height)
                } else {
                    Ok(())
                }
            }
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(desktop))]
    {
        use tauri_plugin_clipboard_manager::ClipboardExt;
        let _ = (image_base64, width, height);
        if matches!(kind, ClipboardContentKind::Text) {
            if let Some(t) = text {
                if let Some(app) = state.app_handle.read().await.as_ref() {
                    app.clipboard().write_text(t).map_err(|e| e.to_string())?;
                }
            }
        }
        Ok(())
    }
}

async fn push_clipboard_history(state: &Arc<AppState>, item: ClipboardItem) {
    {
        let mut hist = state.clipboard_history.write().await;
        if hist.front().is_some_and(|front| front.hash == item.hash) {
            return;
        }
        if hist.len() >= 50 {
            hist.pop_back();
        }
        hist.push_front(item);
    }
    let snapshot: Vec<_> = state.clipboard_history.read().await.iter().cloned().collect();
    state.emit_event("clipboard-updated", snapshot).await;
}

async fn apply_remote_clipboard(state: &Arc<AppState>, msg: ClipboardSyncMessage) {
    let enabled = state.settings.read().await.clipboard_sync_enabled;
    if !enabled {
        return;
    }

    let is_paired = state
        .paired_devices
        .read()
        .await
        .contains_key(&msg.source_device_id);
    if !is_paired {
        warn!(
            "Ignored clipboard message from unpaired device {}",
            msg.source_device_id
        );
        return;
    }

    // Echo-loop prevention: record the remote hash BEFORE writing to system clipboard
    {
        let mut last_remote = state.last_remote_clipboard_hash.write().await;
        if last_remote.as_ref() == Some(&msg.hash) {
            return;
        }
        *last_remote = Some(msg.hash.clone());
    }

    let kind = msg.kind.clone();
    let text_clone = msg.text.clone();
    let img_clone = msg.image_base64.clone();
    let width = msg.image_width.unwrap_or(0);
    let height = msg.image_height.unwrap_or(0);

    let write_res = write_clipboard_async(
        state,
        kind,
        text_clone,
        img_clone,
        width,
        height,
    )
    .await;

    if let Err(e) = write_res {
        warn!("Failed to apply remote clipboard: {e}");
        return;
    }

    push_clipboard_history(
        state,
        ClipboardItem {
            id: msg.id,
            kind: msg.kind,
            text: msg.text,
            image_base64: msg.image_base64,
            image_width: msg.image_width,
            image_height: msg.image_height,
            hash: msg.hash,
            source_device_id: msg.source_device_id,
            source_device_name: msg.source_device_name,
            timestamp: msg.timestamp,
        },
    )
    .await;
}

pub fn start_clipboard_watcher(state: Arc<AppState>) {
    tokio::spawn(async move {
        let mut last_local_hash: Option<String> = None;

        // Seed initial hash so we don't broadcast existing clipboard on startup
        if let Some(initial) = read_clipboard_async(&state).await {
            last_local_hash = Some(match initial {
                LocalClipData::Text(_, h) => h,
                LocalClipData::Image { hash, .. } => hash,
            });
        }

        loop {
            tokio::time::sleep(Duration::from_millis(500)).await;

            let Some(data) = read_clipboard_async(&state).await else {
                continue;
            };

            let hash = match &data {
                LocalClipData::Text(_, h) => h.clone(),
                LocalClipData::Image { hash, .. } => hash.clone(),
            };

            if last_local_hash.as_ref() == Some(&hash) {
                continue;
            }
            last_local_hash = Some(hash.clone());

            // Echo-loop check: if this matches the last received remote item, ignore & do not re-broadcast
            let is_remote_echo = {
                let last_remote = state.last_remote_clipboard_hash.read().await;
                last_remote.as_ref() == Some(&hash)
            };
            if is_remote_echo {
                debug!("Skipping echo clipboard hash {}", &hash[..8]);
                continue;
            }

            let settings = state.settings.read().await.clone();
            let id = uuid::Uuid::new_v4().to_string();
            let now = Utc::now();

            let (kind, text, image_base64, image_width, image_height) = match data {
                LocalClipData::Text(t, _) => (ClipboardContentKind::Text, Some(t), None, None, None),
                LocalClipData::Image {
                    base64,
                    width,
                    height,
                    ..
                } => (
                    ClipboardContentKind::Image,
                    None,
                    Some(base64),
                    Some(width),
                    Some(height),
                ),
            };

            let item = ClipboardItem {
                id: id.clone(),
                kind: kind.clone(),
                text: text.clone(),
                image_base64: image_base64.clone(),
                image_width,
                image_height,
                hash: hash.clone(),
                source_device_id: settings.device_id.clone(),
                source_device_name: settings.device_name.clone(),
                timestamp: now,
            };

            push_clipboard_history(&state, item).await;

            if settings.clipboard_sync_enabled {
                let msg = ClipboardSyncMessage {
                    id,
                    kind,
                    text,
                    image_base64,
                    image_width,
                    image_height,
                    hash,
                    source_device_id: settings.device_id,
                    source_device_name: settings.device_name,
                    timestamp: now,
                };
                let _ = state.clipboard_tx.send(msg);
            }
        }
    });
}

pub async fn handle_clipboard_ws(
    State(state): State<Arc<AppState>>,
    Query(query): Query<WsClipboardQuery>,
    ws: WebSocketUpgrade,
) -> Result<impl IntoResponse, (StatusCode, String)> {
    let is_paired = state
        .paired_devices
        .read()
        .await
        .contains_key(&query.device_id);

    if !is_paired {
        return Err((
            StatusCode::FORBIDDEN,
            "Clipboard sync is only allowed for paired devices".to_string(),
        ));
    }

    Ok(ws.on_upgrade(move |socket| run_axum_ws(socket, state, query.device_id)))
}

async fn run_axum_ws(socket: WebSocket, state: Arc<AppState>, peer_id: String) {
    info!("Clipboard WebSocket connected (server) with peer {peer_id}");
    let (mut sender, mut receiver) = socket.split();
    let mut rx = state.clipboard_tx.subscribe();

    let send_task = tokio::spawn(async move {
        while let Ok(msg) = rx.recv().await {
            if msg.source_device_id == peer_id {
                continue;
            }
            if let Ok(json) = serde_json::to_string(&msg) {
                if sender.send(Message::Text(json.into())).await.is_err() {
                    break;
                }
            }
        }
    });

    while let Some(Ok(ws_msg)) = receiver.next().await {
        if let Message::Text(txt) = ws_msg {
            if let Ok(parsed) = serde_json::from_str::<ClipboardSyncMessage>(&txt) {
                apply_remote_clipboard(&state, parsed).await;
            }
        }
    }

    send_task.abort();
}

pub fn start_clipboard_peer_connector(state: Arc<AppState>) {
    tokio::spawn(async move {
        let active_peers = Arc::new(tokio::sync::Mutex::new(HashSet::<String>::new()));

        loop {
            tokio::time::sleep(Duration::from_secs(5)).await;

            let settings = state.settings.read().await.clone();
            if !settings.clipboard_sync_enabled {
                continue;
            }

            let peers: Vec<_> = state.peers.read().await.values().cloned().collect();
            for peer in peers {
                if !peer.paired {
                    continue;
                }
                // Deterministic initiator to avoid duplicate connections
                if settings.device_id >= peer.device_id {
                    continue;
                }

                {
                    let guard = active_peers.lock().await;
                    if guard.contains(&peer.device_id) {
                        continue;
                    }
                }

                let state_c = state.clone();
                let active_c = active_peers.clone();
                let my_id = settings.device_id.clone();

                tokio::spawn(async move {
                    {
                        active_c.lock().await.insert(peer.device_id.clone());
                    }

                    let url = format!(
                        "wss://{}:{}/api/ws/clipboard?device_id={}",
                        peer.ip, peer.port, my_id
                    );
                    let tls = Arc::new(build_rustls_client_config(Some(peer.fingerprint.clone())));
                    let connector = Connector::Rustls(tls);

                    if let Ok((ws_stream, _)) =
                        connect_async_tls_with_config(&url, None, false, Some(connector)).await
                    {
                        info!("Clipboard WebSocket connected (client) to {}", peer.device_name);
                        let (mut sink, mut stream) = ws_stream.split();
                        let mut rx = state_c.clipboard_tx.subscribe();
                        let pid = peer.device_id.clone();

                        let send_task = tokio::spawn(async move {
                            while let Ok(msg) = rx.recv().await {
                                if msg.source_device_id == pid {
                                    continue;
                                }
                                if let Ok(json) = serde_json::to_string(&msg) {
                                    if sink.send(TungMessage::Text(json.into())).await.is_err() {
                                        break;
                                    }
                                }
                            }
                        });

                        while let Some(Ok(msg)) = stream.next().await {
                            if let TungMessage::Text(txt) = msg {
                                if let Ok(parsed) = serde_json::from_str::<ClipboardSyncMessage>(&txt)
                                {
                                    apply_remote_clipboard(&state_c, parsed).await;
                                }
                            }
                        }

                        send_task.abort();
                    }

                    active_c.lock().await.remove(&peer.device_id);
                });
            }
        }
    });
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn get_clipboard_history(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<Vec<ClipboardItem>, String> {
    Ok(state.clipboard_history.read().await.iter().cloned().collect())
}

#[tauri::command]
pub async fn clear_clipboard_history(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<(), String> {
    state.clipboard_history.write().await.clear();
    state.emit_event("clipboard-updated", Vec::<ClipboardItem>::new()).await;
    Ok(())
}

#[tauri::command]
pub async fn copy_clipboard_item(
    state: tauri::State<'_, Arc<AppState>>,
    item_id: String,
) -> Result<(), String> {
    let item = state
        .clipboard_history
        .read()
        .await
        .iter()
        .find(|i| i.id == item_id)
        .cloned()
        .ok_or_else(|| "Clipboard item not found".to_string())?;

    write_clipboard_async(
        &state,
        item.kind,
        item.text,
        item.image_base64,
        item.image_width.unwrap_or(0),
        item.image_height.unwrap_or(0),
    )
    .await
}
