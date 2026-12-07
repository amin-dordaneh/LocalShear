use crate::security::{self, build_reqwest_client};
use crate::state::{
    AppState, IncomingTransferPrompt, PendingIncomingDecision, TransferDirection,
    TransferProgressEvent, TransferRecord, TransferStatus,
};
use axum::body::Body;
use axum::extract::{Path as AxumPath, State};
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use axum_server::tls_rustls::RustlsConfig;
use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::net::{SocketAddr, TcpListener};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
#[cfg(desktop)]
use tauri::Manager;
use tauri_plugin_notification::NotificationExt;
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio::sync::{oneshot, watch};
use tokio_util::io::ReaderStream;
use tracing::{error, info, warn};

#[derive(Debug, Serialize, Deserialize)]
pub struct TransferRequestPayload {
    pub transfer_id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub file_name: String,
    pub file_size: u64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TransferRequestResponse {
    pub accepted: bool,
    pub reason: Option<String>,
}

pub async fn start_https_server(state: Arc<AppState>) -> Result<(), String> {
    let cert_pem = state.cert_pem.read().await.clone();
    let key_pem = state.key_pem.read().await.clone();

    let tls_config = RustlsConfig::from_pem(cert_pem.into_bytes(), key_pem.into_bytes())
        .await
        .map_err(|e| format!("Failed to build RustlsConfig: {e}"))?;

    let desired_port = *state.server_port.read().await;
    let listener = TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], desired_port)))
        .or_else(|_| TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], 0))))
        .map_err(|e| format!("Failed to bind TCP listener: {e}"))?;

    let actual_port = listener
        .local_addr()
        .map_err(|e| format!("Failed to get local_addr: {e}"))?
        .port();

    *state.server_port.write().await = actual_port;
    info!("HTTPS server listening on 0.0.0.0:{actual_port}");

    let app = Router::new()
        .route("/api/pair/request", post(security::handle_pair_request))
        .route("/api/pair/verify", post(security::handle_pair_verify))
        .route("/api/transfer/request", post(handle_transfer_request))
        .route(
            "/api/transfer/upload/{transfer_id}",
            post(handle_transfer_upload),
        )
        .route("/api/ws/clipboard", get(crate::clipboard::handle_clipboard_ws))
        .route("/api/chat/private", post(crate::chat::handle_private_chat))
        .route("/api/chat/public", post(crate::chat::handle_public_chat))
        .with_state(state);

    tokio::spawn(async move {
        if let Err(e) = axum_server::from_tcp_rustls(listener, tls_config)
            .serve(app.into_make_service())
            .await
        {
            error!("Axum HTTPS server error: {e}");
        }
    });

    Ok(())
}

fn format_bytes_human(bytes: u64) -> String {
    if bytes == 0 {
        return "0 B".to_string();
    }
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut val = bytes as f64;
    let mut idx = 0;
    while val >= 1024.0 && idx < UNITS.len() - 1 {
        val /= 1024.0;
        idx += 1;
    }
    if idx == 0 {
        format!("{bytes} B")
    } else {
        format!("{val:.1} {}", UNITS[idx])
    }
}

pub async fn handle_transfer_request(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<TransferRequestPayload>,
) -> Result<Json<TransferRequestResponse>, (StatusCode, String)> {
    let is_paired = state
        .paired_devices
        .read()
        .await
        .contains_key(&payload.sender_id);

    let sender_display = {
        let settings = state.settings.read().await;
        settings
            .peer_aliases
            .get(&payload.sender_id)
            .filter(|a| !a.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| payload.sender_name.clone())
    };

    let prompt = IncomingTransferPrompt {
        transfer_id: payload.transfer_id.clone(),
        sender_id: payload.sender_id.clone(),
        sender_name: payload.sender_name.clone(),
        file_name: payload.file_name.clone(),
        file_size: payload.file_size,
        paired: is_paired,
    };

    let (tx, rx) = oneshot::channel::<bool>();
    {
        let mut pending = state.pending_decisions.lock().await;
        pending.insert(
            payload.transfer_id.clone(),
            PendingIncomingDecision {
                prompt: prompt.clone(),
                responder: tx,
            },
        );
    }

    state.emit_event("incoming-transfer-request", prompt.clone()).await;

    if let Some(app) = state.app_handle.read().await.as_ref() {
        #[cfg(desktop)]
        {
            if let Some(win) = app.get_webview_window("main") {
                let visible = win.is_visible().unwrap_or(true);
                let minimized = win.is_minimized().unwrap_or(false);
                let focused = win.is_focused().unwrap_or(true);
                if !visible || minimized || !focused {
                    let _ = app
                        .notification()
                        .builder()
                        .title("Incoming File Request")
                        .body(format!(
                            "{} wants to send {} ({})",
                            sender_display,
                            payload.file_name,
                            format_bytes_human(payload.file_size)
                        ))
                        .show();
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        }
        #[cfg(not(desktop))]
        {
            let _ = app
                .notification()
                .builder()
                .title("Incoming File Request")
                .body(format!(
                    "{} wants to send {} ({})",
                    sender_display,
                    payload.file_name,
                    format_bytes_human(payload.file_size)
                ))
                .show();
        }
    }

    let decision = tokio::time::timeout(Duration::from_secs(60), rx).await;
    // Clean up if timed out
    {
        let mut pending = state.pending_decisions.lock().await;
        pending.remove(&payload.transfer_id);
    }

    match decision {
        Ok(Ok(true)) => {
            state
                .approved_incoming
                .lock()
                .await
                .insert(payload.transfer_id, prompt);
            Ok(Json(TransferRequestResponse {
                accepted: true,
                reason: None,
            }))
        }
        Ok(Ok(false)) => Ok(Json(TransferRequestResponse {
            accepted: false,
            reason: Some("Transfer declined by receiver".to_string()),
        })),
        _ => Ok(Json(TransferRequestResponse {
            accepted: false,
            reason: Some("Transfer request timed out".to_string()),
        })),
    }
}

fn sanitize_filename(raw: &str) -> String {
    Path::new(raw)
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty() && s != "." && s != "..")
        .unwrap_or_else(|| format!("file_{}", uuid::Uuid::new_v4()))
}

async fn unique_dest_path(dir: &Path, file_name: &str) -> PathBuf {
    let base = sanitize_filename(file_name);
    let candidate = dir.join(&base);
    if !tokio::fs::try_exists(&candidate).await.unwrap_or(false) {
        return candidate;
    }

    let stem = Path::new(&base)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("file");
    let ext = Path::new(&base)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| format!(".{e}"))
        .unwrap_or_default();

    for i in 1..10_000 {
        let next = dir.join(format!("{stem} ({i}){ext}"));
        if !tokio::fs::try_exists(&next).await.unwrap_or(false) {
            return next;
        }
    }

    dir.join(format!("{stem}_{}{ext}", uuid::Uuid::new_v4()))
}

pub async fn handle_transfer_upload(
    State(state): State<Arc<AppState>>,
    AxumPath(transfer_id): AxumPath<String>,
    body: Body,
) -> Result<StatusCode, (StatusCode, String)> {
    let prompt = {
        let mut approved = state.approved_incoming.lock().await;
        approved.remove(&transfer_id)
    };

    let Some(prompt) = prompt else {
        return Err((
            StatusCode::FORBIDDEN,
            "Transfer not approved or already consumed".to_string(),
        ));
    };

    let download_dir = state.settings.read().await.download_dir.clone();
    tokio::fs::create_dir_all(&download_dir)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let dest_path = unique_dest_path(&download_dir, &prompt.file_name).await;
    let file = tokio::fs::File::create(&dest_path)
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let mut writer = BufWriter::with_capacity(256 * 1024, file);

    let (cancel_tx, cancel_rx) = watch::channel(false);
    {
        state
            .cancel_tokens
            .lock()
            .await
            .insert(transfer_id.clone(), cancel_tx);
    }

    let record = TransferRecord {
        id: transfer_id.clone(),
        peer_id: prompt.sender_id.clone(),
        peer_name: prompt.sender_name.clone(),
        file_name: prompt.file_name.clone(),
        file_size: prompt.file_size,
        bytes_transferred: 0,
        speed_bps: 0,
        direction: TransferDirection::Receive,
        status: TransferStatus::Transferring,
        file_path: Some(dest_path.to_string_lossy().to_string()),
        error: None,
        timestamp: Utc::now(),
    };
    upsert_transfer(&state, record).await;

    let mut stream = body.into_data_stream();
    let mut bytes_transferred: u64 = 0;
    let started = Instant::now();
    let mut last_emit = Instant::now();
    let mut cancelled = false;
    let mut failed_err: Option<String> = None;

    while let Some(chunk_res) = stream.next().await {
        if *cancel_rx.borrow() {
            cancelled = true;
            break;
        }

        match chunk_res {
            Ok(chunk) => {
                if let Err(e) = writer.write_all(&chunk).await {
                    failed_err = Some(format!("Disk write error: {e}"));
                    break;
                }
                bytes_transferred += chunk.len() as u64;

                if last_emit.elapsed() >= Duration::from_millis(100) {
                    let elapsed_secs = started.elapsed().as_secs_f64().max(0.001);
                    let speed_bps = (bytes_transferred as f64 / elapsed_secs) as u64;
                    let pct = if prompt.file_size > 0 {
                        (bytes_transferred as f64 / prompt.file_size as f64) * 100.0
                    } else {
                        100.0
                    };
                    let ev = TransferProgressEvent {
                        transfer_id: transfer_id.clone(),
                        file_name: prompt.file_name.clone(),
                        bytes_transferred,
                        total_bytes: prompt.file_size,
                        speed_bps,
                        percentage: pct.min(100.0),
                        status: TransferStatus::Transferring,
                        direction: TransferDirection::Receive,
                        error: None,
                    };
                    update_transfer_progress(&state, &transfer_id, bytes_transferred, speed_bps)
                        .await;
                    state.emit_event("transfer-progress", ev).await;
                    last_emit = Instant::now();
                }
            }
            Err(e) => {
                failed_err = Some(format!("Stream error: {e}"));
                break;
            }
        }
    }

    state.cancel_tokens.lock().await.remove(&transfer_id);

    if cancelled {
        drop(writer);
        let _ = tokio::fs::remove_file(&dest_path).await;
        finish_transfer(
            &state,
            &transfer_id,
            bytes_transferred,
            0,
            TransferStatus::Cancelled,
            None,
        )
        .await;
        return Err((StatusCode::REQUEST_TIMEOUT, "Transfer cancelled".to_string()));
    }

    if let Some(err) = failed_err {
        drop(writer);
        let _ = tokio::fs::remove_file(&dest_path).await;
        finish_transfer(
            &state,
            &transfer_id,
            bytes_transferred,
            0,
            TransferStatus::Failed,
            Some(err.clone()),
        )
        .await;
        return Err((StatusCode::INTERNAL_SERVER_ERROR, err));
    }

    if let Err(e) = writer.flush().await {
        let err = format!("Flush error: {e}");
        finish_transfer(
            &state,
            &transfer_id,
            bytes_transferred,
            0,
            TransferStatus::Failed,
            Some(err.clone()),
        )
        .await;
        return Err((StatusCode::INTERNAL_SERVER_ERROR, err));
    }

    let elapsed_secs = started.elapsed().as_secs_f64().max(0.001);
    let final_speed = (bytes_transferred as f64 / elapsed_secs) as u64;
    finish_transfer(
        &state,
        &transfer_id,
        bytes_transferred,
        final_speed,
        TransferStatus::Completed,
        None,
    )
    .await;

    let ev = TransferProgressEvent {
        transfer_id: transfer_id.clone(),
        file_name: prompt.file_name.clone(),
        bytes_transferred,
        total_bytes: prompt.file_size,
        speed_bps: final_speed,
        percentage: 100.0,
        status: TransferStatus::Completed,
        direction: TransferDirection::Receive,
        error: None,
    };
    state.emit_event("transfer-progress", ev.clone()).await;
    state.emit_event("transfer-completed", ev).await;

    let sender_display = {
        let settings = state.settings.read().await;
        settings
            .peer_aliases
            .get(&prompt.sender_id)
            .filter(|a| !a.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| prompt.sender_name.clone())
    };
    if let Some(app) = state.app_handle.read().await.as_ref() {
        let _ = app
            .notification()
            .builder()
            .title("New File Received")
            .body(format!(
                "Received {} from {}",
                prompt.file_name, sender_display
            ))
            .show();
    }

    Ok(StatusCode::OK)
}

async fn upsert_transfer(state: &Arc<AppState>, record: TransferRecord) {
    {
        let mut list = state.transfers.write().await;
        if let Some(existing) = list.iter_mut().find(|t| t.id == record.id) {
            *existing = record;
        } else {
            list.insert(0, record);
        }
    }
    let snapshot = state.transfers.read().await.clone();
    state.emit_event("transfers-updated", snapshot).await;
}

async fn update_transfer_progress(
    state: &Arc<AppState>,
    transfer_id: &str,
    bytes: u64,
    speed_bps: u64,
) {
    let mut list = state.transfers.write().await;
    if let Some(t) = list.iter_mut().find(|t| t.id == transfer_id) {
        t.bytes_transferred = bytes;
        t.speed_bps = speed_bps;
    }
}

async fn finish_transfer(
    state: &Arc<AppState>,
    transfer_id: &str,
    bytes: u64,
    speed_bps: u64,
    status: TransferStatus,
    error: Option<String>,
) {
    {
        let mut list = state.transfers.write().await;
        if let Some(t) = list.iter_mut().find(|t| t.id == transfer_id) {
            t.bytes_transferred = bytes;
            t.speed_bps = speed_bps;
            t.status = status;
            t.error = error;
        }
    }
    let snapshot = state.transfers.read().await.clone();
    state.emit_event("transfers-updated", snapshot).await;
}

// --- Tauri Commands ---

#[tauri::command]
pub async fn respond_transfer_request(
    state: tauri::State<'_, Arc<AppState>>,
    transfer_id: String,
    accept: bool,
) -> Result<(), String> {
    let pending = {
        let mut map = state.pending_decisions.lock().await;
        map.remove(&transfer_id)
    };

    if let Some(item) = pending {
        let _ = item.responder.send(accept);
        Ok(())
    } else {
        Err("Transfer request not found or already handled".to_string())
    }
}

#[tauri::command]
pub async fn cancel_transfer(
    state: tauri::State<'_, Arc<AppState>>,
    transfer_id: String,
) -> Result<(), String> {
    let tokens = state.cancel_tokens.lock().await;
    if let Some(tx) = tokens.get(&transfer_id) {
        let _ = tx.send(true);
        Ok(())
    } else {
        Err("Active transfer not found".to_string())
    }
}

#[tauri::command]
pub async fn get_transfers(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<Vec<TransferRecord>, String> {
    Ok(state.transfers.read().await.clone())
}

#[tauri::command]
pub async fn clear_transfer_history(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<(), String> {
    {
        let mut list = state.transfers.write().await;
        list.retain(|t| t.status == TransferStatus::Transferring || t.status == TransferStatus::PendingAccept);
    }
    let snapshot = state.transfers.read().await.clone();
    state.emit_event("transfers-updated", snapshot).await;
    Ok(())
}

#[tauri::command]
pub async fn send_files(
    state: tauri::State<'_, Arc<AppState>>,
    peer_id: String,
    file_paths: Vec<String>,
    on_progress: Channel<TransferProgressEvent>,
) -> Result<(), String> {
    let peer = state
        .peers
        .read()
        .await
        .get(&peer_id)
        .cloned()
        .ok_or_else(|| "Peer not found or offline".to_string())?;

    let settings = state.settings.read().await.clone();
    let client = build_reqwest_client(Some(peer.fingerprint.clone()))?;

    for raw_path in file_paths {
        let path = PathBuf::from(&raw_path);
        let meta = tokio::fs::metadata(&path)
            .await
            .map_err(|e| format!("Cannot access file {raw_path}: {e}"))?;
        if !meta.is_file() {
            continue;
        }

        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file")
            .to_string();
        let file_size = meta.len();
        let transfer_id = uuid::Uuid::new_v4().to_string();

        let initial_record = TransferRecord {
            id: transfer_id.clone(),
            peer_id: peer.device_id.clone(),
            peer_name: peer.device_name.clone(),
            file_name: file_name.clone(),
            file_size,
            bytes_transferred: 0,
            speed_bps: 0,
            direction: TransferDirection::Send,
            status: TransferStatus::PendingAccept,
            file_path: Some(raw_path.clone()),
            error: None,
            timestamp: Utc::now(),
        };
        upsert_transfer(&state, initial_record).await;

        let req_url = format!("https://{}:{}/api/transfer/request", peer.ip, peer.port);
        let req_resp = client
            .post(&req_url)
            .json(&TransferRequestPayload {
                transfer_id: transfer_id.clone(),
                sender_id: settings.device_id.clone(),
                sender_name: settings.device_name.clone(),
                file_name: file_name.clone(),
                file_size,
            })
            .send()
            .await;

        let (accepted, reject_reason) = match req_resp {
            Ok(resp) if resp.status().is_success() => {
                match resp.json::<TransferRequestResponse>().await {
                    Ok(r) => (r.accepted, r.reason),
                    Err(e) => {
                        warn!("Invalid transfer request response: {e}");
                        (false, Some("Invalid response from receiver".to_string()))
                    }
                }
            }
            Ok(resp) => {
                warn!("Peer returned {} for transfer request", resp.status());
                (false, Some(format!("Peer returned {}", resp.status())))
            }
            Err(e) => {
                finish_transfer(
                    &state,
                    &transfer_id,
                    0,
                    0,
                    TransferStatus::Failed,
                    Some(e.to_string()),
                )
                .await;
                let _ = on_progress.send(TransferProgressEvent {
                    transfer_id,
                    file_name,
                    bytes_transferred: 0,
                    total_bytes: file_size,
                    speed_bps: 0,
                    percentage: 0.0,
                    status: TransferStatus::Failed,
                    direction: TransferDirection::Send,
                    error: Some(e.to_string()),
                });
                continue;
            }
        };

        if !accepted {
            let reason = reject_reason.unwrap_or_else(|| "Transfer declined by receiver".to_string());
            finish_transfer(
                &state,
                &transfer_id,
                0,
                0,
                TransferStatus::Rejected,
                Some(reason.clone()),
            )
            .await;
            let _ = on_progress.send(TransferProgressEvent {
                transfer_id,
                file_name,
                bytes_transferred: 0,
                total_bytes: file_size,
                speed_bps: 0,
                percentage: 0.0,
                status: TransferStatus::Rejected,
                direction: TransferDirection::Send,
                error: Some(reason),
            });
            continue;
        }

        // Start streaming upload
        let file = tokio::fs::File::open(&path)
            .await
            .map_err(|e| format!("Failed to open file: {e}"))?;

        let (cancel_tx, cancel_rx) = watch::channel(false);
        {
            state
                .cancel_tokens
                .lock()
                .await
                .insert(transfer_id.clone(), cancel_tx);
        }

        upsert_transfer(
            &state,
            TransferRecord {
                id: transfer_id.clone(),
                peer_id: peer.device_id.clone(),
                peer_name: peer.device_name.clone(),
                file_name: file_name.clone(),
                file_size,
                bytes_transferred: 0,
                speed_bps: 0,
                direction: TransferDirection::Send,
                status: TransferStatus::Transferring,
                file_path: Some(raw_path.clone()),
                error: None,
                timestamp: Utc::now(),
            },
        )
        .await;

        let reader_stream = ReaderStream::with_capacity(file, 64 * 1024);
        let state_arc = state.inner().clone();
        let tid_clone = transfer_id.clone();
        let fname_clone = file_name.clone();
        let channel_clone = on_progress.clone();
        let started = Instant::now();
        let mut bytes_sent: u64 = 0;
        let mut last_emit = Instant::now();

        let monitored_stream = reader_stream.map(move |chunk_res| {
            if *cancel_rx.borrow() {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::Interrupted,
                    "Transfer cancelled",
                ));
            }
            if let Ok(ref bytes) = chunk_res {
                bytes_sent += bytes.len() as u64;
                if last_emit.elapsed() >= Duration::from_millis(100) {
                    let elapsed = started.elapsed().as_secs_f64().max(0.001);
                    let speed_bps = (bytes_sent as f64 / elapsed) as u64;
                    let pct = if file_size > 0 {
                        (bytes_sent as f64 / file_size as f64) * 100.0
                    } else {
                        100.0
                    };
                    let ev = TransferProgressEvent {
                        transfer_id: tid_clone.clone(),
                        file_name: fname_clone.clone(),
                        bytes_transferred: bytes_sent,
                        total_bytes: file_size,
                        speed_bps,
                        percentage: pct.min(100.0),
                        status: TransferStatus::Transferring,
                        direction: TransferDirection::Send,
                        error: None,
                    };
                    let _ = channel_clone.send(ev);
                    let st = state_arc.clone();
                    let tid = tid_clone.clone();
                    tokio::spawn(async move {
                        update_transfer_progress(&st, &tid, bytes_sent, speed_bps).await;
                    });
                    last_emit = Instant::now();
                }
            }
            chunk_res
        });

        let upload_url = format!(
            "https://{}:{}/api/transfer/upload/{}",
            peer.ip, peer.port, transfer_id
        );
        let body = reqwest::Body::wrap_stream(monitored_stream);

        let upload_res = client
            .post(&upload_url)
            .header(reqwest::header::CONTENT_LENGTH, file_size)
            .body(body)
            .send()
            .await;

        let was_cancelled = state
            .cancel_tokens
            .lock()
            .await
            .remove(&transfer_id)
            .is_some_and(|tx| *tx.borrow());

        match upload_res {
            Ok(resp) if resp.status().is_success() => {
                let elapsed = started.elapsed().as_secs_f64().max(0.001);
                let final_speed = (file_size as f64 / elapsed) as u64;
                finish_transfer(
                    &state,
                    &transfer_id,
                    file_size,
                    final_speed,
                    TransferStatus::Completed,
                    None,
                )
                .await;
                let _ = on_progress.send(TransferProgressEvent {
                    transfer_id,
                    file_name,
                    bytes_transferred: file_size,
                    total_bytes: file_size,
                    speed_bps: final_speed,
                    percentage: 100.0,
                    status: TransferStatus::Completed,
                    direction: TransferDirection::Send,
                    error: None,
                });
            }
            _ if was_cancelled => {
                finish_transfer(
                    &state,
                    &transfer_id,
                    0,
                    0,
                    TransferStatus::Cancelled,
                    None,
                )
                .await;
                let _ = on_progress.send(TransferProgressEvent {
                    transfer_id,
                    file_name,
                    bytes_transferred: 0,
                    total_bytes: file_size,
                    speed_bps: 0,
                    percentage: 0.0,
                    status: TransferStatus::Cancelled,
                    direction: TransferDirection::Send,
                    error: None,
                });
            }
            Ok(resp) => {
                let err = format!("Upload failed with status {}", resp.status());
                finish_transfer(
                    &state,
                    &transfer_id,
                    0,
                    0,
                    TransferStatus::Failed,
                    Some(err.clone()),
                )
                .await;
                let _ = on_progress.send(TransferProgressEvent {
                    transfer_id,
                    file_name,
                    bytes_transferred: 0,
                    total_bytes: file_size,
                    speed_bps: 0,
                    percentage: 0.0,
                    status: TransferStatus::Failed,
                    direction: TransferDirection::Send,
                    error: Some(err),
                });
            }
            Err(e) => {
                let err = format!("Upload error: {e}");
                finish_transfer(
                    &state,
                    &transfer_id,
                    0,
                    0,
                    TransferStatus::Failed,
                    Some(err.clone()),
                )
                .await;
                let _ = on_progress.send(TransferProgressEvent {
                    transfer_id,
                    file_name,
                    bytes_transferred: 0,
                    total_bytes: file_size,
                    speed_bps: 0,
                    percentage: 0.0,
                    status: TransferStatus::Failed,
                    direction: TransferDirection::Send,
                    error: Some(err),
                });
            }
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn open_file(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("File not found on disk (it may have been moved or deleted)".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path])
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
    }

    #[cfg(target_os = "android")]
    {
        return Err(format!("Saved on device at: {path}"));
    }

    #[allow(unreachable_code)]
    Ok(())
}

#[tauri::command]
pub async fn open_file_location(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("File not found on disk (it may have been moved or deleted)".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{path}"))
            .spawn()
            .map_err(|e| format!("Failed to open file location: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R", &path])
            .spawn()
            .map_err(|e| format!("Failed to open file location: {e}"))?;
    }

    #[cfg(target_os = "linux")]
    {
        let parent = target
            .parent()
            .ok_or_else(|| "Cannot determine parent folder".to_string())?;
        std::process::Command::new("xdg-open")
            .arg(parent)
            .spawn()
            .map_err(|e| format!("Failed to open folder: {e}"))?;
    }

    #[cfg(target_os = "android")]
    {
        return Err(format!("Saved on device at: {path}"));
    }

    #[allow(unreachable_code)]
    Ok(())
}

#[tauri::command]
pub async fn begin_staged_upload(
    state: tauri::State<'_, Arc<AppState>>,
    file_name: String,
) -> Result<String, String> {
    let base_dir = state.config_dir.read().await.join("upload_tmp");
    tokio::fs::create_dir_all(&base_dir)
        .await
        .map_err(|e| format!("Failed to create staging dir: {e}"))?;
    let safe_name = sanitize_filename(&file_name);
    let staged_dir = base_dir.join(uuid::Uuid::new_v4().to_string());
    tokio::fs::create_dir_all(&staged_dir)
        .await
        .map_err(|e| format!("Failed to create staged dir: {e}"))?;
    let staged_path = staged_dir.join(safe_name);
    tokio::fs::File::create(&staged_path)
        .await
        .map_err(|e| format!("Failed to create staged file: {e}"))?;
    Ok(staged_path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn append_staged_upload_chunk(
    staged_path: String,
    chunk: Vec<u8>,
) -> Result<(), String> {
    use tokio::io::AsyncWriteExt;
    let mut file = tokio::fs::OpenOptions::new()
        .append(true)
        .open(&staged_path)
        .await
        .map_err(|e| format!("Failed to open staged file: {e}"))?;
    file.write_all(&chunk)
        .await
        .map_err(|e| format!("Failed to write staged chunk: {e}"))?;
    Ok(())
}

#[tauri::command]
pub async fn cleanup_staged_upload(staged_path: String) -> Result<(), String> {
    let p = PathBuf::from(&staged_path);
    if let Some(parent) = p.parent() {
        let _ = tokio::fs::remove_dir_all(parent).await;
    } else {
        let _ = tokio::fs::remove_file(p).await;
    }
    Ok(())
}
