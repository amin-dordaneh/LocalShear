use crate::security::build_reqwest_client;
use crate::state::{AppState, ChatMessage};
use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use chrono::Utc;
use futures_util::future::join_all;
use std::sync::Arc;
use std::time::Duration;
#[cfg(desktop)]
use tauri::Manager;
use tauri_plugin_notification::NotificationExt;
use tracing::warn;

const MAX_CHAT_HISTORY: usize = 500;

async fn maybe_notify_chat(
    state: &Arc<AppState>,
    room_key: &str,
    title: &str,
    body: &str,
) {
    let handle_opt = state.app_handle.read().await.clone();
    let Some(app) = handle_opt else {
        return;
    };

    let active_room = state.active_chat_view.read().await.clone();
    let viewing_this_chat = active_room.as_deref() == Some(room_key);

    #[cfg(desktop)]
    let window_hidden_or_unfocused = if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(true);
        let minimized = win.is_minimized().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(true);
        !visible || minimized || !focused
    } else {
        true
    };

    #[cfg(not(desktop))]
    let window_hidden_or_unfocused = false;

    if window_hidden_or_unfocused || !viewing_this_chat {
        let _ = app.notification().builder().title(title).body(body).show();
    }
}

#[tauri::command]
pub async fn set_active_chat_view(
    state: tauri::State<'_, Arc<AppState>>,
    target: Option<String>,
) -> Result<(), String> {
    *state.active_chat_view.write().await = target;
    Ok(())
}

async fn resolve_display_name(state: &Arc<AppState>, device_id: &str, fallback: &str) -> String {
    let settings = state.settings.read().await;
    settings
        .peer_aliases
        .get(device_id)
        .filter(|a| !a.trim().is_empty())
        .cloned()
        .unwrap_or_else(|| fallback.to_string())
}

pub async fn handle_private_chat(
    State(state): State<Arc<AppState>>,
    Json(msg): Json<ChatMessage>,
) -> Result<StatusCode, (StatusCode, String)> {
    if msg.channel != "private" {
        return Err((StatusCode::BAD_REQUEST, "Invalid channel".to_string()));
    }

    let my_id = state.settings.read().await.device_id.clone();
    if msg.recipient_id.as_deref() != Some(my_id.as_str()) {
        return Err((StatusCode::FORBIDDEN, "Recipient mismatch".to_string()));
    }

    let inserted = {
        let mut store = state.chat_history.write().await;
        let list = store
            .private_chats
            .entry(msg.sender_id.clone())
            .or_default();
        if list.iter().any(|m| m.id == msg.id) {
            false
        } else {
            list.push(msg.clone());
            if list.len() > MAX_CHAT_HISTORY {
                let excess = list.len() - MAX_CHAT_HISTORY;
                list.drain(0..excess);
            }
            true
        }
    };

    if inserted {
        let _ = state.save_chat_history().await;
        state.emit_event("chat-message-received", msg.clone()).await;
        let display = resolve_display_name(&state, &msg.sender_id, &msg.sender_name).await;
        maybe_notify_chat(
            &state,
            &msg.sender_id,
            &format!("Message from {display}"),
            &msg.content,
        )
        .await;
    }

    Ok(StatusCode::OK)
}

pub async fn handle_public_chat(
    State(state): State<Arc<AppState>>,
    Json(msg): Json<ChatMessage>,
) -> Result<StatusCode, (StatusCode, String)> {
    if msg.channel != "public" {
        return Err((StatusCode::BAD_REQUEST, "Invalid channel".to_string()));
    }

    let my_id = state.settings.read().await.device_id.clone();

    let inserted = {
        let mut store = state.chat_history.write().await;
        if store.public_chat.iter().any(|m| m.id == msg.id) {
            false
        } else {
            store.public_chat.push(msg.clone());
            if store.public_chat.len() > MAX_CHAT_HISTORY {
                let excess = store.public_chat.len() - MAX_CHAT_HISTORY;
                store.public_chat.drain(0..excess);
            }
            true
        }
    };

    if inserted {
        let _ = state.save_chat_history().await;
        state.emit_event("chat-message-received", msg.clone()).await;
        if msg.sender_id != my_id {
            let display = resolve_display_name(&state, &msg.sender_id, &msg.sender_name).await;
            maybe_notify_chat(
                &state,
                "public",
                &format!("LAN Chat · {display}"),
                &msg.content,
            )
            .await;
        }
    }

    Ok(StatusCode::OK)
}

#[tauri::command]
pub async fn send_private_message(
    state: tauri::State<'_, Arc<AppState>>,
    peer_id: String,
    content: String,
) -> Result<ChatMessage, String> {
    let trimmed = content.trim().to_string();
    if trimmed.is_empty() {
        return Err("Message cannot be empty".to_string());
    }

    let peer = state
        .peers
        .read()
        .await
        .get(&peer_id)
        .cloned()
        .ok_or_else(|| "Peer is offline or not found".to_string())?;

    let settings = state.settings.read().await.clone();
    let msg = ChatMessage {
        id: uuid::Uuid::new_v4().to_string(),
        channel: "private".to_string(),
        sender_id: settings.device_id,
        sender_name: settings.device_name,
        recipient_id: Some(peer.device_id.clone()),
        content: trimmed,
        timestamp: Utc::now().timestamp_millis(),
    };

    let client = build_reqwest_client(Some(peer.fingerprint.clone()))?;
    let url = format!("https://{}:{}/api/chat/private", peer.ip, peer.port);

    let resp = client
        .post(&url)
        .timeout(Duration::from_secs(10))
        .json(&msg)
        .send()
        .await
        .map_err(|e| format!("Failed to send message: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Peer rejected message ({status}): {body}"));
    }

    {
        let mut store = state.chat_history.write().await;
        let list = store.private_chats.entry(peer_id).or_default();
        list.push(msg.clone());
        if list.len() > MAX_CHAT_HISTORY {
            let excess = list.len() - MAX_CHAT_HISTORY;
            list.drain(0..excess);
        }
    }
    state.save_chat_history().await?;
    state.emit_event("chat-message-received", msg.clone()).await;

    Ok(msg)
}

#[tauri::command]
pub async fn get_private_chat_history(
    state: tauri::State<'_, Arc<AppState>>,
    peer_id: String,
) -> Result<Vec<ChatMessage>, String> {
    let store = state.chat_history.read().await;
    Ok(store
        .private_chats
        .get(&peer_id)
        .cloned()
        .unwrap_or_default())
}

#[tauri::command]
pub async fn send_public_message(
    state: tauri::State<'_, Arc<AppState>>,
    content: String,
) -> Result<ChatMessage, String> {
    let trimmed = content.trim().to_string();
    if trimmed.is_empty() {
        return Err("Message cannot be empty".to_string());
    }

    let settings = state.settings.read().await.clone();
    let msg = ChatMessage {
        id: uuid::Uuid::new_v4().to_string(),
        channel: "public".to_string(),
        sender_id: settings.device_id,
        sender_name: settings.device_name,
        recipient_id: None,
        content: trimmed,
        timestamp: Utc::now().timestamp_millis(),
    };

    {
        let mut store = state.chat_history.write().await;
        store.public_chat.push(msg.clone());
        if store.public_chat.len() > MAX_CHAT_HISTORY {
            let excess = store.public_chat.len() - MAX_CHAT_HISTORY;
            store.public_chat.drain(0..excess);
        }
    }
    state.save_chat_history().await?;
    state.emit_event("chat-message-received", msg.clone()).await;

    let peers: Vec<_> = state.peers.read().await.values().cloned().collect();
    let tasks = peers.into_iter().map(|peer| {
        let msg_clone = msg.clone();
        async move {
            let Ok(client) = build_reqwest_client(Some(peer.fingerprint.clone())) else {
                return;
            };
            let url = format!("https://{}:{}/api/chat/public", peer.ip, peer.port);
            if let Err(e) = client
                .post(&url)
                .timeout(Duration::from_secs(5))
                .json(&msg_clone)
                .send()
                .await
            {
                warn!("Public chat fan-out to {} failed: {e}", peer.device_name);
            }
        }
    });

    join_all(tasks).await;

    Ok(msg)
}

#[tauri::command]
pub async fn get_public_chat_history(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<Vec<ChatMessage>, String> {
    Ok(state.chat_history.read().await.public_chat.clone())
}
