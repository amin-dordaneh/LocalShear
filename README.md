# LocalShear

**Fast, encrypted LAN file transfer, real-time clipboard sync, and private/public local chat — built with Rust, Tauri v2, and React.**

Built with a **Steel & Nordic** aesthetic for crisp Dark and Light mode clarity.

[![Download Windows](https://img.shields.io/badge/Download-Windows%20x64%20Installer-5E81AC?style=for-the-badge&logo=windows)](https://github.com/amin-dordaneh/LocalShear/releases/latest/download/LocalShear_x64-setup.exe)
[![Download Android](https://img.shields.io/badge/Download-Android%20APK-3DDC84?style=for-the-badge&logo=android)](https://github.com/amin-dordaneh/LocalShear/releases/latest/download/LocalShear-android.apk)
[![Latest Release](https://img.shields.io/github/v/release/amin-dordaneh/LocalShear?style=flat-square&color=47668A)](https://github.com/amin-dordaneh/LocalShear/releases/latest)
[![Rust](https://img.shields.io/badge/Rust-1.80%2B-orange?style=flat-square&logo=rust)](https://www.rust-lang.org/)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri)](https://v2.tauri.app/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald?style=flat-square)](LICENSE)

---

## Download

- **[Download LocalShear for Windows (x64 Setup)](https://github.com/amin-dordaneh/LocalShear/releases/latest/download/LocalShear_x64-setup.exe)**
- **[Download LocalShear for Android (APK)](https://github.com/amin-dordaneh/LocalShear/releases/latest/download/LocalShear-android.apk)**

Permanent direct links:
- Windows: `https://github.com/amin-dordaneh/LocalShear/releases/latest/download/LocalShear_x64-setup.exe`
- Android: `https://github.com/amin-dordaneh/LocalShear/releases/latest/download/LocalShear-android.apk`

---

## Key Features

- **Steel & Nordic UI:** Flat, distraction-free interface with Muted Dark Steel / Slate Grey dark mode and Cool Nordic Mist light mode.
- **Zero-Config LAN Discovery (`mDNS`):** Automatically discovers nearby LocalShear devices on your Wi-Fi or Ethernet network using `_lansync._tcp.local.` via `mdns-sd`.
- **TLS Encryption & 6-Digit PIN Pairing:** Auto-generates self-signed TLS certificates (`rcgen`) on first launch, verifies peer SHA-256 certificate fingerprints (`rustls`), and pairs devices with a 6-digit PIN flow.
- **Streaming Multi-GB File Transfers:** Streams chunks directly to disk over HTTPS (`axum` + `reqwest`) without buffering entire files in RAM. Supports OS Drag & Drop onto device cards, accept/reject prompts, auto-accept for paired devices, 100ms-throttled progress channels, and **Open** / **Open Location** buttons on completed files.
- **Real-Time Clipboard Sync:** Watches system clipboard text and images (`arboard`), prevents echo loops with `blake3` content hashing, and syncs strictly with paired devices over `wss://`.
- **Private 1-on-1 & Public LAN Group Chat:**
  - **Private Chat:** Strictly point-to-point encrypted messages over HTTPS (`/api/chat/private`) with persistent local history.
  - **Public LAN Room:** Broadcasts messages concurrently to all discovered online peers (`/api/chat/public`).
- **Custom Peer Aliases:** Assign local nicknames to any discovered or paired peer across device cards, transfers, notifications, and chat.
- **System Tray & Native OS Notifications:** Minimizes to the system tray on close (`TrayIconBuilder`), includes a quick Clipboard Sync toggle, and delivers desktop notifications + unread badge counters for incoming files and messages.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Desktop Framework** | Tauri v2 (`tauri`, `tauri-plugin-dialog`, `tauri-plugin-fs`, `tauri-plugin-notification`) |
| **Backend Runtime** | Rust, `tokio` (full), `axum`, `axum-server`, `reqwest`, `tokio-tungstenite` |
| **Security & Hashing** | `rustls`, `rcgen`, `sha2`, `blake3` |
| **LAN Discovery & Clipboard** | `mdns-sd`, `arboard` |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React |

---

## Build from Source

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+)
- [Rust & Cargo](https://rustup.rs/)
- [Tauri v2 System Prerequisites](https://v2.tauri.app/start/prerequisites/)

### Commands
```bash
# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev

# Build production installer (Windows)
npm run build:release

# Build Android APK
npm run build:android
```

---

## Windows Firewall Note

On first launch, Windows Defender Firewall may prompt you to allow network access for **LocalShear**. Allow access on **Private networks** so mDNS discovery (`UDP 5353`) and encrypted HTTPS/WSS transfers (`TCP 53317`) can communicate with other devices on your LAN.

---

## License

This project is licensed under the [MIT License](LICENSE).
