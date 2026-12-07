use crate::state::{AppState, PairedDevice, PairingPinChallenge};
use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use base64::Engine;
use chrono::{Duration, Utc};
use rand::Rng;
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{ClientConfig, DigitallySignedStruct, SignatureScheme};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use tracing::{info, warn};

pub fn init_crypto_provider() {
    let _ = rustls::crypto::ring::default_provider().install_default();
}

pub fn compute_cert_fingerprint_from_pem(cert_pem: &str) -> Result<String, String> {
    let mut in_body = false;
    let mut b64 = String::new();
    for line in cert_pem.lines() {
        let trimmed = line.trim();
        if trimmed == "-----BEGIN CERTIFICATE-----" {
            in_body = true;
            continue;
        }
        if trimmed == "-----END CERTIFICATE-----" {
            break;
        }
        if in_body {
            b64.push_str(trimmed);
        }
    }
    if b64.is_empty() {
        return Err("Invalid PEM certificate: no body found".to_string());
    }
    let der = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Failed to decode PEM base64: {e}"))?;
    let digest = Sha256::digest(&der);
    Ok(hex::encode(digest))
}

pub async fn ensure_tls_identity(state: &Arc<AppState>) -> Result<(), String> {
    let config_dir = state.config_dir.read().await.clone();
    tokio::fs::create_dir_all(&config_dir)
        .await
        .map_err(|e| format!("Failed to create config dir: {e}"))?;

    let cert_path = config_dir.join("cert.pem");
    let key_path = config_dir.join("key.pem");

    let (cert_pem, key_pem) = if cert_path.exists() && key_path.exists() {
        let cert = tokio::fs::read_to_string(&cert_path)
            .await
            .map_err(|e| format!("Failed to read cert.pem: {e}"))?;
        let key = tokio::fs::read_to_string(&key_path)
            .await
            .map_err(|e| format!("Failed to read key.pem: {e}"))?;
        (cert, key)
    } else {
        info!("Generating new self-signed TLS certificate for LocalShear");
        let subject_alt_names = vec![
            "localhost".to_string(),
            "localshear.local".to_string(),
            "127.0.0.1".to_string(),
        ];
        let certified = rcgen::generate_simple_self_signed(subject_alt_names)
            .map_err(|e| format!("rcgen error: {e}"))?;
        let cert = certified.cert.pem();
        let key = certified.key_pair.serialize_pem();

        tokio::fs::write(&cert_path, &cert)
            .await
            .map_err(|e| format!("Failed to write cert.pem: {e}"))?;
        tokio::fs::write(&key_path, &key)
            .await
            .map_err(|e| format!("Failed to write key.pem: {e}"))?;
        (cert, key)
    };

    let fingerprint = compute_cert_fingerprint_from_pem(&cert_pem)?;
    info!("TLS identity ready. Fingerprint: {}", &fingerprint[..16]);

    *state.cert_pem.write().await = cert_pem;
    *state.key_pem.write().await = key_pem;
    *state.fingerprint.write().await = fingerprint;

    Ok(())
}

/// Custom rustls ServerCertVerifier that verifies self-signed peer certificates
/// against an expected SHA-256 fingerprint (when known from mDNS or pairing store).
#[derive(Debug)]
struct FingerprintCertVerifier {
    expected_fingerprint: Option<String>,
}

impl ServerCertVerifier for FingerprintCertVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        if let Some(expected) = &self.expected_fingerprint {
            let actual = hex::encode(Sha256::digest(end_entity.as_ref()));
            if &actual != expected {
                return Err(rustls::Error::General(format!(
                    "Peer certificate fingerprint mismatch: expected {expected}, got {actual}"
                )));
            }
        }
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        _message: &[u8],
        _cert: &CertificateDer<'_>,
        _dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn verify_tls13_signature(
        &self,
        _message: &[u8],
        _cert: &CertificateDer<'_>,
        _dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        vec![
            SignatureScheme::ECDSA_NISTP256_SHA256,
            SignatureScheme::ECDSA_NISTP384_SHA384,
            SignatureScheme::ED25519,
            SignatureScheme::RSA_PSS_SHA256,
            SignatureScheme::RSA_PSS_SHA384,
            SignatureScheme::RSA_PSS_SHA512,
            SignatureScheme::RSA_PKCS1_SHA256,
        ]
    }
}

pub fn build_rustls_client_config(expected_fingerprint: Option<String>) -> ClientConfig {
    let verifier = Arc::new(FingerprintCertVerifier {
        expected_fingerprint,
    });
    ClientConfig::builder()
        .dangerous()
        .with_custom_certificate_verifier(verifier)
        .with_no_client_auth()
}

pub fn build_reqwest_client(expected_fingerprint: Option<String>) -> Result<reqwest::Client, String> {
    let tls_config = build_rustls_client_config(expected_fingerprint);
    reqwest::Client::builder()
        .use_preconfigured_tls(tls_config)
        .build()
        .map_err(|e| format!("Failed to build HTTPS client: {e}"))
}

// --- Pairing HTTP Handlers & Tauri Commands ---

#[derive(Debug, Serialize, Deserialize)]
pub struct PairRequestPayload {
    pub device_id: String,
    pub device_name: String,
    pub fingerprint: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PairRequestResponse {
    pub session_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PairVerifyPayload {
    pub session_id: String,
    pub pin: String,
    pub device_id: String,
    pub device_name: String,
    pub fingerprint: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PairVerifyResponse {
    pub ok: bool,
    pub device_id: String,
    pub device_name: String,
    pub fingerprint: String,
}

pub async fn handle_pair_request(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<PairRequestPayload>,
) -> Result<Json<PairRequestResponse>, (StatusCode, String)> {
    let pin: u32 = rand::thread_rng().gen_range(100_000..=999_999);
    let session_id = uuid::Uuid::new_v4().to_string();
    let challenge = PairingPinChallenge {
        session_id: session_id.clone(),
        peer_id: payload.device_id,
        peer_name: payload.device_name,
        pin: pin.to_string(),
        expires_at: Utc::now() + Duration::seconds(120),
    };

    {
        let mut pins = state.pending_pins.lock().await;
        pins.retain(|_, v| v.expires_at > Utc::now());
        pins.insert(session_id.clone(), challenge.clone());
    }

    state.emit_event("pairing-pin-display", challenge).await;

    Ok(Json(PairRequestResponse { session_id }))
}

pub async fn handle_pair_verify(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<PairVerifyPayload>,
) -> Result<Json<PairVerifyResponse>, (StatusCode, String)> {
    let challenge = {
        let mut pins = state.pending_pins.lock().await;
        pins.remove(&payload.session_id)
    };

    let Some(challenge) = challenge else {
        return Err((StatusCode::NOT_FOUND, "Pairing session not found".to_string()));
    };

    if challenge.expires_at < Utc::now() {
        return Err((StatusCode::GONE, "Pairing PIN expired".to_string()));
    }

    if challenge.pin != payload.pin.trim() {
        // Put back so user can retry until expiry
        let mut pins = state.pending_pins.lock().await;
        pins.insert(challenge.session_id.clone(), challenge);
        return Err((StatusCode::UNAUTHORIZED, "Invalid PIN".to_string()));
    }

    let paired = PairedDevice {
        device_id: payload.device_id.clone(),
        device_name: payload.device_name.clone(),
        fingerprint: payload.fingerprint.clone(),
        paired_at: Utc::now(),
    };

    {
        let mut map = state.paired_devices.write().await;
        map.insert(paired.device_id.clone(), paired.clone());
    }
    let _ = state.save_paired().await;

    {
        let mut peers = state.peers.write().await;
        if let Some(peer) = peers.get_mut(&payload.device_id) {
            peer.paired = true;
        }
    }

    let peer_list: Vec<_> = state.peers.read().await.values().cloned().collect();
    state.emit_event("peers-updated", peer_list).await;
    state.emit_event("device-paired", paired).await;

    let my_settings = state.settings.read().await.clone();
    let my_fp = state.fingerprint.read().await.clone();

    Ok(Json(PairVerifyResponse {
        ok: true,
        device_id: my_settings.device_id,
        device_name: my_settings.device_name,
        fingerprint: my_fp,
    }))
}

#[tauri::command]
pub async fn request_pairing(
    state: tauri::State<'_, Arc<AppState>>,
    peer_id: String,
) -> Result<String, String> {
    let peer = state
        .peers
        .read()
        .await
        .get(&peer_id)
        .cloned()
        .ok_or_else(|| "Peer not found".to_string())?;

    let settings = state.settings.read().await.clone();
    let fp = state.fingerprint.read().await.clone();

    let client = build_reqwest_client(Some(peer.fingerprint.clone()))?;
    let url = format!("https://{}:{}/api/pair/request", peer.ip, peer.port);

    let resp = client
        .post(&url)
        .json(&PairRequestPayload {
            device_id: settings.device_id,
            device_name: settings.device_name,
            fingerprint: fp,
        })
        .send()
        .await
        .map_err(|e| format!("Failed to reach peer: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Peer rejected pairing request ({status}): {body}"));
    }

    let data: PairRequestResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid pairing response: {e}"))?;

    Ok(data.session_id)
}

#[tauri::command]
pub async fn confirm_pairing(
    state: tauri::State<'_, Arc<AppState>>,
    peer_id: String,
    session_id: String,
    pin: String,
) -> Result<PairedDevice, String> {
    let peer = state
        .peers
        .read()
        .await
        .get(&peer_id)
        .cloned()
        .ok_or_else(|| "Peer not found".to_string())?;

    let settings = state.settings.read().await.clone();
    let fp = state.fingerprint.read().await.clone();

    let client = build_reqwest_client(Some(peer.fingerprint.clone()))?;
    let url = format!("https://{}:{}/api/pair/verify", peer.ip, peer.port);

    let resp = client
        .post(&url)
        .json(&PairVerifyPayload {
            session_id,
            pin,
            device_id: settings.device_id,
            device_name: settings.device_name,
            fingerprint: fp,
        })
        .send()
        .await
        .map_err(|e| format!("Failed to verify PIN with peer: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        warn!("PIN verification failed: {status} {body}");
        return Err(format!("PIN verification failed: {body}"));
    }

    let data: PairVerifyResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid verify response: {e}"))?;

    let paired = PairedDevice {
        device_id: data.device_id.clone(),
        device_name: data.device_name,
        fingerprint: data.fingerprint,
        paired_at: Utc::now(),
    };

    {
        let mut map = state.paired_devices.write().await;
        map.insert(paired.device_id.clone(), paired.clone());
    }
    state.save_paired().await?;

    {
        let mut peers = state.peers.write().await;
        if let Some(p) = peers.get_mut(&data.device_id) {
            p.paired = true;
        }
    }

    let peer_list: Vec<_> = state.peers.read().await.values().cloned().collect();
    state.emit_event("peers-updated", peer_list).await;
    state.emit_event("device-paired", paired.clone()).await;

    Ok(paired)
}

#[tauri::command]
pub async fn unpair_device(
    state: tauri::State<'_, Arc<AppState>>,
    device_id: String,
) -> Result<(), String> {
    {
        let mut map = state.paired_devices.write().await;
        map.remove(&device_id);
    }
    state.save_paired().await?;

    {
        let mut peers = state.peers.write().await;
        if let Some(p) = peers.get_mut(&device_id) {
            p.paired = false;
        }
    }

    let peer_list: Vec<_> = state.peers.read().await.values().cloned().collect();
    state.emit_event("peers-updated", peer_list).await;

    Ok(())
}

#[tauri::command]
pub async fn get_paired_devices(
    state: tauri::State<'_, Arc<AppState>>,
) -> Result<Vec<PairedDevice>, String> {
    Ok(state.paired_devices.read().await.values().cloned().collect())
}
