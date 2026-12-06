use crate::state::{AppState, PeerInfo};
use chrono::Utc;
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Arc;
use tracing::{error, info, warn};

pub const SERVICE_TYPE: &str = "_lansync._tcp.local.";

fn sanitize_label(input: &str) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '-' })
        .collect();
    let trimmed = cleaned.trim_matches('-');
    if trimmed.is_empty() {
        "localshear".to_string()
    } else {
        trimmed.chars().take(32).collect()
    }
}

pub async fn register_service(mdns: &ServiceDaemon, state: &Arc<AppState>) -> Result<String, String> {
    let settings = state.settings.read().await.clone();
    let port = *state.server_port.read().await;
    let fingerprint = state.fingerprint.read().await.clone();

    let short_id: String = settings.device_id.chars().take(8).collect();
    let instance_name = format!("{}-{}", sanitize_label(&settings.device_name), short_id);
    let host_name = format!("{}.local.", sanitize_label(&settings.device_name));

    let mut properties = HashMap::new();
    properties.insert("device_id".to_string(), settings.device_id.clone());
    properties.insert("device_name".to_string(), settings.device_name.clone());
    properties.insert("os".to_string(), std::env::consts::OS.to_string());
    properties.insert("port".to_string(), port.to_string());
    properties.insert("fingerprint".to_string(), fingerprint);

    let service_info = ServiceInfo::new(
        SERVICE_TYPE,
        &instance_name,
        &host_name,
        "",
        port,
        Some(properties),
    )
    .map_err(|e| format!("Failed to build ServiceInfo: {e}"))?
    .enable_addr_auto();

    let fullname = service_info.get_fullname().to_string();
    mdns.register(service_info)
        .map_err(|e| format!("Failed to register mDNS service: {e}"))?;

    info!("mDNS broadcasting {} on port {}", fullname, port);
    Ok(fullname)
}

pub async fn start_discovery(state: Arc<AppState>) -> Result<ServiceDaemon, String> {
    let mdns = ServiceDaemon::new().map_err(|e| format!("Failed to start mDNS daemon: {e}"))?;

    if let Err(e) = register_service(&mdns, &state).await {
        error!("mDNS registration error: {e}");
    }

    let receiver = mdns
        .browse(SERVICE_TYPE)
        .map_err(|e| format!("Failed to browse mDNS: {e}"))?;

    let state_clone = state.clone();
    tokio::spawn(async move {
        let mut fullname_to_id: HashMap<String, String> = HashMap::new();

        loop {
            let event = match receiver.recv_async().await {
                Ok(ev) => ev,
                Err(e) => {
                    warn!("mDNS receiver closed: {e}");
                    break;
                }
            };

            match event {
                ServiceEvent::ServiceResolved(info) => {
                    let props = info.get_properties();
                    let Some(device_id) = props.get_property_val_str("device_id") else {
                        continue;
                    };

                    let my_id = state_clone.settings.read().await.device_id.clone();
                    if device_id == my_id {
                        continue;
                    }

                    let device_name = props
                        .get_property_val_str("device_name")
                        .unwrap_or("Unknown Device")
                        .to_string();
                    let os = props
                        .get_property_val_str("os")
                        .unwrap_or("unknown")
                        .to_string();
                    let port = props
                        .get_property_val_str("port")
                        .and_then(|p| p.parse::<u16>().ok())
                        .unwrap_or_else(|| info.get_port());
                    let fingerprint = props
                        .get_property_val_str("fingerprint")
                        .unwrap_or("")
                        .to_string();

                    let ip = select_best_ip(info.get_addresses());
                    let Some(ip_str) = ip else {
                        continue;
                    };

                    let paired = {
                        let paired_map = state_clone.paired_devices.read().await;
                        paired_map
                            .get(device_id)
                            .is_some_and(|p| p.fingerprint == fingerprint)
                    };

                    let peer = PeerInfo {
                        device_id: device_id.to_string(),
                        device_name,
                        os,
                        ip: ip_str,
                        port,
                        fingerprint,
                        paired,
                        last_seen: Utc::now(),
                    };

                    fullname_to_id.insert(info.get_fullname().to_string(), device_id.to_string());

                    {
                        let mut peers = state_clone.peers.write().await;
                        peers.insert(device_id.to_string(), peer);
                    }

                    let peer_list: Vec<_> =
                        state_clone.peers.read().await.values().cloned().collect();
                    state_clone.emit_event("peers-updated", peer_list).await;
                }
                ServiceEvent::ServiceRemoved(_ty, fullname) => {
                    if let Some(device_id) = fullname_to_id.remove(&fullname) {
                        let removed = {
                            let mut peers = state_clone.peers.write().await;
                            peers.remove(&device_id).is_some()
                        };
                        if removed {
                            let peer_list: Vec<_> =
                                state_clone.peers.read().await.values().cloned().collect();
                            state_clone.emit_event("peers-updated", peer_list).await;
                        }
                    }
                }
                _ => {}
            }
        }
    });

    Ok(mdns)
}

fn select_best_ip(addrs: &std::collections::HashSet<IpAddr>) -> Option<String> {
    let mut ipv4_candidate: Option<IpAddr> = None;
    let mut ipv6_candidate: Option<IpAddr> = None;

    for addr in addrs {
        if addr.is_loopback() {
            continue;
        }
        match addr {
            IpAddr::V4(v4) if !v4.is_link_local() => {
                return Some(v4.to_string());
            }
            IpAddr::V4(_) => {
                ipv4_candidate = Some(*addr);
            }
            IpAddr::V6(_) if ipv6_candidate.is_none() => {
                ipv6_candidate = Some(*addr);
            }
            _ => {}
        }
    }

    ipv4_candidate
        .or(ipv6_candidate)
        .map(|ip| ip.to_string())
}

#[tauri::command]
pub async fn get_peers(state: tauri::State<'_, Arc<AppState>>) -> Result<Vec<PeerInfo>, String> {
    Ok(state.peers.read().await.values().cloned().collect())
}
