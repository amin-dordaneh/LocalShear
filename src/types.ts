export interface AppSettings {
  device_id: string;
  device_name: string;
  download_dir: string;
  auto_accept_paired: boolean;
  clipboard_sync_enabled: boolean;
  port: number;
  peer_aliases: Record<string, string>;
}

export interface DeviceIdentity {
  device_id: string;
  device_name: string;
  os: string;
  port: number;
  fingerprint: string;
}

export interface PeerInfo {
  device_id: string;
  device_name: string;
  os: string;
  ip: string;
  port: number;
  fingerprint: string;
  paired: boolean;
  last_seen: string;
}

export interface PairedDevice {
  device_id: string;
  device_name: string;
  fingerprint: string;
  paired_at: string;
}

export type TransferDirection = "send" | "receive";
export type TransferStatus =
  | "pending_accept"
  | "transferring"
  | "completed"
  | "rejected"
  | "cancelled"
  | "failed";

export interface TransferRecord {
  id: string;
  peer_id: string;
  peer_name: string;
  file_name: string;
  file_size: number;
  bytes_transferred: number;
  speed_bps: number;
  direction: TransferDirection;
  status: TransferStatus;
  file_path?: string | null;
  error?: string | null;
  timestamp: string;
}

export interface TransferProgressEvent {
  transfer_id: string;
  file_name: string;
  bytes_transferred: number;
  total_bytes: number;
  speed_bps: number;
  percentage: number;
  status: TransferStatus;
  direction: TransferDirection;
  error?: string | null;
}

export interface IncomingTransferPrompt {
  transfer_id: string;
  sender_id: string;
  sender_name: string;
  file_name: string;
  file_size: number;
  paired: boolean;
}

export interface PairingPinChallenge {
  session_id: string;
  peer_id: string;
  peer_name: string;
  pin: string;
  expires_at: string;
}

export interface ClipboardItem {
  id: string;
  kind: "text" | "image";
  text?: string | null;
  image_base64?: string | null;
  image_width?: number | null;
  image_height?: number | null;
  hash: string;
  source_device_id: string;
  source_device_name: string;
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  channel: "private" | "public";
  sender_id: string;
  sender_name: string;
  recipient_id?: string | null;
  content: string;
  timestamp: number;
}
