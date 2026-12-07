use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::AppHandle;
use tokio::sync::{broadcast, oneshot, watch, Mutex, RwLock};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub device_id: String,
    pub device_name: String,
    pub download_dir: PathBuf,
    pub auto_accept_paired: bool,
    pub clipboard_sync_enabled: bool,
    pub port: u16,
    #[serde(default)]
    pub peer_aliases: HashMap<String, String>,
}

impl AppSettings {
    pub fn default_with_id(device_id: String) -> Self {
        let host = hostname::get()
            .ok()
            .and_then(|h| h.into_string().ok())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "LocalShear-Device".to_string());

        let download_dir = dirs::download_dir()
            .or_else(dirs::home_dir)
            .unwrap_or_else(|| PathBuf::from("."))
            .join("LocalShear");

        Self {
            device_id,
            device_name: host,
            download_dir,
            auto_accept_paired: false,
            clipboard_sync_enabled: false,
            port: 53317,
            peer_aliases: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PeerInfo {
    pub device_id: String,
    pub device_name: String,
    pub os: String,
    pub ip: String,
    pub port: u16,
    pub fingerprint: String,
    pub paired: bool,
    pub last_seen: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairedDevice {
    pub device_id: String,
    pub device_name: String,
    pub fingerprint: String,
    pub paired_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TransferDirection {
    Send,
    Receive,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TransferStatus {
    PendingAccept,
    Transferring,
    Completed,
    Rejected,
    Cancelled,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferRecord {
    pub id: String,
    pub peer_id: String,
    pub peer_name: String,
    pub file_name: String,
    pub file_size: u64,
    pub bytes_transferred: u64,
    pub speed_bps: u64,
    pub direction: TransferDirection,
    pub status: TransferStatus,
    pub file_path: Option<String>,
    pub error: Option<String>,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferProgressEvent {
    pub transfer_id: String,
    pub file_name: String,
    pub bytes_transferred: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub percentage: f64,
    pub status: TransferStatus,
    pub direction: TransferDirection,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncomingTransferPrompt {
    pub transfer_id: String,
    pub sender_id: String,
    pub sender_name: String,
    pub file_name: String,
    pub file_size: u64,
    pub paired: bool,
}

pub struct PendingIncomingDecision {
    pub prompt: IncomingTransferPrompt,
    pub responder: oneshot::Sender<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairingPinChallenge {
    pub session_id: String,
    pub peer_id: String,
    pub peer_name: String,
    pub pin: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClipboardContentKind {
    Text,
    Image,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardItem {
    pub id: String,
    pub kind: ClipboardContentKind,
    pub text: Option<String>,
    pub image_base64: Option<String>,
    pub image_width: Option<usize>,
    pub image_height: Option<usize>,
    pub hash: String,
    pub source_device_id: String,
    pub source_device_name: String,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardSyncMessage {
    pub id: String,
    pub kind: ClipboardContentKind,
    pub text: Option<String>,
    pub image_base64: Option<String>,
    pub image_width: Option<usize>,
    pub image_height: Option<usize>,
    pub hash: String,
    pub source_device_id: String,
    pub source_device_name: String,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: String,
    pub channel: String,
    pub sender_id: String,
    pub sender_name: String,
    pub recipient_id: Option<String>,
    pub content: String,
    pub timestamp: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ChatHistoryStore {
    pub private_chats: HashMap<String, Vec<ChatMessage>>,
    pub public_chat: Vec<ChatMessage>,
}

pub struct AppState {
    pub app_handle: RwLock<Option<AppHandle>>,
    pub config_dir: RwLock<PathBuf>,
    pub settings: RwLock<AppSettings>,
    pub peers: RwLock<HashMap<String, PeerInfo>>,
    pub paired_devices: RwLock<HashMap<String, PairedDevice>>,
    pub transfers: RwLock<Vec<TransferRecord>>,
    pub pending_decisions: Mutex<HashMap<String, PendingIncomingDecision>>,
    pub approved_incoming: Mutex<HashMap<String, IncomingTransferPrompt>>,
    pub cancel_tokens: Mutex<HashMap<String, watch::Sender<bool>>>,
    pub pending_pins: Mutex<HashMap<String, PairingPinChallenge>>,
    pub clipboard_history: RwLock<VecDeque<ClipboardItem>>,
    pub last_remote_clipboard_hash: RwLock<Option<String>>,
    pub clipboard_tx: broadcast::Sender<ClipboardSyncMessage>,
    pub chat_history: RwLock<ChatHistoryStore>,
    pub active_chat_view: RwLock<Option<String>>,
    pub cert_pem: RwLock<String>,
    pub key_pem: RwLock<String>,
    pub fingerprint: RwLock<String>,
    pub server_port: RwLock<u16>,
}

impl AppState {
    pub fn new(config_dir: PathBuf, settings: AppSettings) -> Arc<Self> {
        let (clipboard_tx, _) = broadcast::channel(64);
        let port = settings.port;
        Arc::new(Self {
            app_handle: RwLock::new(None),
            config_dir: RwLock::new(config_dir),
            settings: RwLock::new(settings),
            peers: RwLock::new(HashMap::new()),
            paired_devices: RwLock::new(HashMap::new()),
            transfers: RwLock::new(Vec::new()),
            pending_decisions: Mutex::new(HashMap::new()),
            approved_incoming: Mutex::new(HashMap::new()),
            cancel_tokens: Mutex::new(HashMap::new()),
            pending_pins: Mutex::new(HashMap::new()),
            clipboard_history: RwLock::new(VecDeque::with_capacity(50)),
            last_remote_clipboard_hash: RwLock::new(None),
            clipboard_tx,
            chat_history: RwLock::new(ChatHistoryStore::default()),
            active_chat_view: RwLock::new(None),
            cert_pem: RwLock::new(String::new()),
            key_pem: RwLock::new(String::new()),
            fingerprint: RwLock::new(String::new()),
            server_port: RwLock::new(port),
        })
    }

    pub async fn emit_event<S: Serialize + Clone>(&self, event: &str, payload: S) {
        if let Some(handle) = self.app_handle.read().await.as_ref() {
            use tauri::Emitter;
            let _ = handle.emit(event, payload);
        }
    }

    pub async fn settings_path(&self) -> PathBuf {
        self.config_dir.read().await.join("settings.json")
    }

    pub async fn paired_path(&self) -> PathBuf {
        self.config_dir.read().await.join("paired_devices.json")
    }

    pub async fn chat_history_path(&self) -> PathBuf {
        self.config_dir.read().await.join("chat_history.json")
    }

    pub async fn save_chat_history(&self) -> Result<(), String> {
        let store = self.chat_history.read().await.clone();
        let json = serde_json::to_string_pretty(&store).map_err(|e| e.to_string())?;
        let dir = self.config_dir.read().await.clone();
        tokio::fs::create_dir_all(&dir)
            .await
            .map_err(|e| e.to_string())?;
        tokio::fs::write(self.chat_history_path().await, json)
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn save_settings(&self) -> Result<(), String> {
        let settings = self.settings.read().await.clone();
        let json = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
        let dir = self.config_dir.read().await.clone();
        tokio::fs::create_dir_all(&dir)
            .await
            .map_err(|e| e.to_string())?;
        tokio::fs::write(self.settings_path().await, json)
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn save_paired(&self) -> Result<(), String> {
        let paired = self.paired_devices.read().await.clone();
        let json = serde_json::to_string_pretty(&paired).map_err(|e| e.to_string())?;
        let dir = self.config_dir.read().await.clone();
        tokio::fs::create_dir_all(&dir)
            .await
            .map_err(|e| e.to_string())?;
        tokio::fs::write(self.paired_path().await, json)
            .await
            .map_err(|e| e.to_string())
    }
}
