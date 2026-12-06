use crate::state::AppState;
use std::sync::Arc;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

pub fn setup_tray(app: &AppHandle, state: Arc<AppState>, initial_clip_sync: bool) -> tauri::Result<()> {
    let open_item = MenuItem::with_id(app, "open", "Open LocalShear", true, None::<&str>)?;
    let toggle_clip = CheckMenuItem::with_id(
        app,
        "toggle_clipboard",
        "Clipboard Sync",
        true,
        initial_clip_sync,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&open_item, &toggle_clip, &separator, &quit_item])?;

    let toggle_clip_clone = toggle_clip.clone();
    let state_clone = state.clone();

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("LocalShear — LAN File Transfer & Clipboard Sync")
        .on_menu_event(move |app_handle, event| match event.id.as_ref() {
            "open" => {
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
            "toggle_clipboard" => {
                let st = state_clone.clone();
                let item = toggle_clip_clone.clone();
                tauri::async_runtime::spawn(async move {
                    let new_val = {
                        let mut s = st.settings.write().await;
                        s.clipboard_sync_enabled = !s.clipboard_sync_enabled;
                        s.clipboard_sync_enabled
                    };
                    let _ = item.set_checked(new_val);
                    let _ = st.save_settings().await;
                    let snapshot = st.settings.read().await.clone();
                    st.emit_event("settings-updated", snapshot).await;
                });
            }
            "quit" => {
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}
