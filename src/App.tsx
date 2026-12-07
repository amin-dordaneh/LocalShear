import { useCallback, useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ChatTarget, ChatView } from "./components/ChatView";
import { ClipboardView } from "./components/ClipboardView";
import { DevicesView } from "./components/DevicesView";
import {
  EditAliasModal,
  IncomingTransferModal,
  PinDisplayModal,
  PinEntryModal,
} from "./components/Modals";
import { SettingsView } from "./components/SettingsView";
import { MobileBottomNav, NavTab, Sidebar } from "./components/Sidebar";
import { TransfersView } from "./components/TransfersView";
import {
  AppSettings,
  ChatMessage,
  ClipboardItem,
  DeviceIdentity,
  IncomingTransferPrompt,
  PairedDevice,
  PairingPinChallenge,
  PeerInfo,
  TransferProgressEvent,
  TransferRecord,
} from "./types";

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>("devices");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [identity, setIdentity] = useState<DeviceIdentity | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [pairedDevices, setPairedDevices] = useState<PairedDevice[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [unreadTransfers, setUnreadTransfers] = useState(0);
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);

  const [activeChatTarget, setActiveChatTarget] = useState<ChatTarget>("public");
  const [publicMessages, setPublicMessages] = useState<ChatMessage[]>([]);
  const [privateMessagesByPeer, setPrivateMessagesByPeer] = useState<
    Record<string, ChatMessage[]>
  >({});
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  const [incomingPrompt, setIncomingPrompt] =
    useState<IncomingTransferPrompt | null>(null);
  const [pinChallenge, setPinChallenge] =
    useState<PairingPinChallenge | null>(null);
  const [pairingTarget, setPairingTarget] = useState<{
    peer: PeerInfo;
    sessionId: string;
  } | null>(null);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [aliasTarget, setAliasTarget] = useState<{
    deviceId: string;
    originalName: string;
  } | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const activeTabRef = useRef(activeTab);
  const activeChatTargetRef = useRef(activeChatTarget);
  const myDeviceIdRef = useRef<string>("");

  useEffect(() => {
    activeTabRef.current = activeTab;
    const chatView = activeTab === "chat" ? activeChatTargetRef.current : null;
    invoke("set_active_chat_view", { target: chatView }).catch(() => {});
  }, [activeTab]);

  useEffect(() => {
    activeChatTargetRef.current = activeChatTarget;
    if (activeTabRef.current === "chat") {
      invoke("set_active_chat_view", { target: activeChatTarget }).catch(() => {});
    }
  }, [activeChatTarget]);

  useEffect(() => {
    if (identity?.device_id) {
      myDeviceIdRef.current = identity.device_id;
    }
  }, [identity]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    Promise.all([
      invoke<AppSettings>("get_settings"),
      invoke<DeviceIdentity>("get_device_identity"),
      invoke<PeerInfo[]>("get_peers"),
      invoke<PairedDevice[]>("get_paired_devices"),
      invoke<TransferRecord[]>("get_transfers"),
      invoke<ClipboardItem[]>("get_clipboard_history"),
      invoke<ChatMessage[]>("get_public_chat_history"),
    ])
      .then(([s, id, p, pd, t, c, pub]) => {
        setSettings(s);
        setIdentity(id);
        setPeers(p);
        setPairedDevices(pd);
        setTransfers(t);
        setClipboardItems(c);
        setPublicMessages(pub);
      })
      .catch((err) => setBannerError(String(err)));

    const unlisteners: Array<() => void> = [];

    const setupListeners = async () => {
      unlisteners.push(
        await listen<PeerInfo[]>("peers-updated", (e) => setPeers(e.payload)),
        await listen<TransferRecord[]>("transfers-updated", (e) =>
          setTransfers(e.payload)
        ),
        await listen<TransferProgressEvent>("transfer-progress", (e) => {
          const ev = e.payload;
          setTransfers((prev) =>
            prev.map((t) =>
              t.id === ev.transfer_id
                ? {
                    ...t,
                    bytes_transferred: ev.bytes_transferred,
                    speed_bps: ev.speed_bps,
                    status: ev.status,
                    error: ev.error ?? t.error,
                  }
                : t
            )
          );
        }),
        await listen<ClipboardItem[]>("clipboard-updated", (e) =>
          setClipboardItems(e.payload)
        ),
        await listen<AppSettings>("settings-updated", (e) =>
          setSettings(e.payload)
        ),
        await listen<IncomingTransferPrompt>(
          "incoming-transfer-request",
          (e) => {
            setIncomingPrompt(e.payload);
            if (activeTabRef.current !== "transfers") {
              setUnreadTransfers((c) => c + 1);
            }
          }
        ),
        await listen<TransferProgressEvent>("transfer-completed", (e) => {
          if (
            e.payload.direction === "receive" &&
            activeTabRef.current !== "transfers"
          ) {
            setUnreadTransfers((c) => c + 1);
          }
        }),
        await listen<PairingPinChallenge>("pairing-pin-display", (e) => {
          setPinChallenge(e.payload);
        }),
        await listen<PairedDevice>("device-paired", (e) => {
          setPinChallenge(null);
          setPairedDevices((prev) => {
            const exists = prev.some((d) => d.device_id === e.payload.device_id);
            return exists ? prev : [...prev, e.payload];
          });
        }),
        await listen<ChatMessage>("chat-message-received", (e) => {
          const msg = e.payload;
          const myId = myDeviceIdRef.current;

          if (msg.channel === "public") {
            setPublicMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
            const viewingPublic =
              activeTabRef.current === "chat" &&
              activeChatTargetRef.current === "public";
            if (!viewingPublic && msg.sender_id !== myId) {
              setUnreadCounts((prev) => ({
                ...prev,
                public: (prev.public ?? 0) + 1,
              }));
            }
          } else {
            const peerKey =
              msg.sender_id === myId ? msg.recipient_id ?? "" : msg.sender_id;
            if (!peerKey) return;

            setPrivateMessagesByPeer((prev) => {
              const existing = prev[peerKey] ?? [];
              if (existing.some((m) => m.id === msg.id)) return prev;
              return { ...prev, [peerKey]: [...existing, msg] };
            });

            const viewingPeer =
              activeTabRef.current === "chat" &&
              activeChatTargetRef.current === peerKey;
            if (!viewingPeer && msg.sender_id !== myId) {
              setUnreadCounts((prev) => ({
                ...prev,
                [peerKey]: (prev[peerKey] ?? 0) + 1,
              }));
            }
          }
        })
      );
    };

    setupListeners();
    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const loadPrivateHistory = useCallback(async (peerId: string) => {
    try {
      const history = await invoke<ChatMessage[]>("get_private_chat_history", {
        peerId,
      });
      setPrivateMessagesByPeer((prev) => ({ ...prev, [peerId]: history }));
    } catch (err) {
      setBannerError(String(err));
    }
  }, []);

  const handleSelectChatTarget = useCallback(
    (target: ChatTarget) => {
      setActiveChatTarget(target);
      setUnreadCounts((prev) => {
        if (!prev[target]) return prev;
        const next = { ...prev };
        delete next[target];
        return next;
      });
      if (target !== "public") {
        loadPrivateHistory(target);
      }
    },
    [loadPrivateHistory]
  );

  const handleSelectTab = useCallback(
    (tab: NavTab) => {
      setActiveTab(tab);
      if (tab === "transfers") {
        setUnreadTransfers(0);
      }
      if (tab === "chat") {
        const current = activeChatTargetRef.current;
        setUnreadCounts((prev) => {
          if (!prev[current]) return prev;
          const next = { ...prev };
          delete next[current];
          return next;
        });
        if (current !== "public") {
          loadPrivateHistory(current);
        }
      }
    },
    [loadPrivateHistory]
  );

  const handleOpenPeerChat = useCallback(
    (peerId: string) => {
      setActiveTab("chat");
      handleSelectChatTarget(peerId);
    },
    [handleSelectChatTarget]
  );

  const handleSendFiles = useCallback(
    async (peerId: string, filePaths: string[]) => {
      setActiveTab("transfers");
      setUnreadTransfers(0);
      const channel = new Channel<TransferProgressEvent>();
      channel.onmessage = (ev) => {
        setTransfers((prev) =>
          prev.map((t) =>
            t.id === ev.transfer_id
              ? {
                  ...t,
                  bytes_transferred: ev.bytes_transferred,
                  speed_bps: ev.speed_bps,
                  status: ev.status,
                  error: ev.error ?? t.error,
                }
              : t
          )
        );
      };

      try {
        await invoke("send_files", {
          peerId,
          filePaths,
          onProgress: channel,
        });
      } catch (err) {
        setBannerError(String(err));
      }
    },
    []
  );

  const handleSendBrowserFiles = useCallback(
    async (peerId: string, files: File[]) => {
      setActiveTab("transfers");
      setUnreadTransfers(0);
      const CHUNK_SIZE = 512 * 1024;
      const stagedPaths: string[] = [];

      try {
        for (const file of files) {
          const stagedPath = await invoke<string>("begin_staged_upload", {
            fileName: file.name,
          });
          stagedPaths.push(stagedPath);

          let offset = 0;
          while (offset < file.size) {
            const slice = file.slice(offset, offset + CHUNK_SIZE);
            const buf = await slice.arrayBuffer();
            await invoke("append_staged_upload_chunk", {
              stagedPath,
              chunk: Array.from(new Uint8Array(buf)),
            });
            offset += CHUNK_SIZE;
          }
        }

        const channel = new Channel<TransferProgressEvent>();
        channel.onmessage = (ev) => {
          setTransfers((prev) =>
            prev.map((t) =>
              t.id === ev.transfer_id
                ? {
                    ...t,
                    bytes_transferred: ev.bytes_transferred,
                    speed_bps: ev.speed_bps,
                    status: ev.status,
                    error: ev.error ?? t.error,
                  }
                : t
            )
          );
        };

        await invoke("send_files", {
          peerId,
          filePaths: stagedPaths,
          onProgress: channel,
        });
      } catch (err) {
        setBannerError(String(err));
      } finally {
        for (const p of stagedPaths) {
          invoke("cleanup_staged_upload", { stagedPath: p }).catch(() => {});
        }
      }
    },
    []
  );

  const handleRequestPair = async (peer: PeerInfo) => {
    setPairingError(null);
    try {
      const sessionId = await invoke<string>("request_pairing", {
        peerId: peer.device_id,
      });
      setPairingTarget({ peer, sessionId });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleConfirmPair = async (pin: string) => {
    if (!pairingTarget) return;
    setPairingError(null);
    try {
      await invoke("confirm_pairing", {
        peerId: pairingTarget.peer.device_id,
        sessionId: pairingTarget.sessionId,
        pin,
      });
      setPairingTarget(null);
    } catch (err) {
      setPairingError(String(err));
    }
  };

  const handleUnpair = async (deviceId: string) => {
    try {
      await invoke("unpair_device", { deviceId });
      setPairedDevices((prev) => prev.filter((d) => d.device_id !== deviceId));
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleRespondTransfer = async (transferId: string, accept: boolean) => {
    setIncomingPrompt(null);
    try {
      await invoke("respond_transfer_request", { transferId, accept });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleCancelTransfer = async (transferId: string) => {
    try {
      await invoke("cancel_transfer", { transferId });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleOpenFile = async (path: string) => {
    try {
      await invoke("open_file", { path });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleOpenFileLocation = async (path: string) => {
    try {
      await invoke("open_file_location", { path });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleSaveSettings = async (patch: Partial<AppSettings>) => {
    try {
      const updated = await invoke<AppSettings>("update_settings", {
        payload: {
          device_name: patch.device_name ?? null,
          download_dir: patch.download_dir ?? null,
          auto_accept_paired: patch.auto_accept_paired ?? null,
          clipboard_sync_enabled: patch.clipboard_sync_enabled ?? null,
        },
      });
      setSettings(updated);
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleSaveAlias = async (deviceId: string, alias: string) => {
    setAliasTarget(null);
    try {
      const updated = await invoke<AppSettings>("set_peer_alias", {
        deviceId,
        alias,
      });
      setSettings(updated);
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleSendPublicMessage = async (content: string) => {
    try {
      await invoke("send_public_message", { content });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleSendPrivateMessage = async (peerId: string, content: string) => {
    try {
      await invoke("send_private_message", { peerId, content });
    } catch (err) {
      setBannerError(String(err));
    }
  };

  const handleToggleClipboardSync = () => {
    if (!settings) return;
    handleSaveSettings({
      clipboard_sync_enabled: !settings.clipboard_sync_enabled,
    });
  };

  const activeTransfersCount = transfers.filter(
    (t) => t.status === "transferring" || t.status === "pending_accept"
  ).length;

  const unreadChatCount = Object.values(unreadCounts).reduce(
    (sum, n) => sum + n,
    0
  );

  const aliases = settings?.peer_aliases ?? {};

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col md:flex-row bg-[#F1F5F9] dark:bg-[#161920] text-[#0F172A] dark:text-[#ECEFF4] transition-colors duration-200">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        identity={identity}
        activeTransfersCount={activeTransfersCount}
        unreadTransfersCount={unreadTransfers}
        peersCount={peers.length}
        unreadChatCount={unreadChatCount}
        clipboardSyncEnabled={settings?.clipboard_sync_enabled ?? false}
        onToggleClipboardSync={handleToggleClipboardSync}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
      />

      <main className="flex-1 overflow-y-auto p-4 md:p-8">
        {bannerError && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between">
            <span>{bannerError}</span>
            <button
              onClick={() => setBannerError(null)}
              className="underline ml-3 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === "devices" && (
          <DevicesView
            peers={peers}
            aliases={aliases}
            onSendFiles={handleSendFiles}
            onSendBrowserFiles={handleSendBrowserFiles}
            onRequestPair={handleRequestPair}
            onUnpair={handleUnpair}
            onEditAlias={(deviceId, originalName) =>
              setAliasTarget({ deviceId, originalName })
            }
            onOpenChat={handleOpenPeerChat}
          />
        )}

        {activeTab === "transfers" && (
          <TransfersView
            transfers={transfers}
            aliases={aliases}
            onCancel={handleCancelTransfer}
            onClearHistory={() => invoke("clear_transfer_history")}
            onOpenFile={handleOpenFile}
            onOpenFileLocation={handleOpenFileLocation}
          />
        )}

        {activeTab === "chat" && (
          <ChatView
            myDeviceId={identity?.device_id ?? ""}
            peers={peers}
            pairedDevices={pairedDevices}
            aliases={aliases}
            activeTarget={activeChatTarget}
            onSelectTarget={handleSelectChatTarget}
            publicMessages={publicMessages}
            privateMessagesByPeer={privateMessagesByPeer}
            unreadCounts={unreadCounts}
            onSendPublic={handleSendPublicMessage}
            onSendPrivate={handleSendPrivateMessage}
            onEditAlias={(deviceId, originalName) =>
              setAliasTarget({ deviceId, originalName })
            }
          />
        )}

        {activeTab === "clipboard" && (
          <ClipboardView
            items={clipboardItems}
            syncEnabled={settings?.clipboard_sync_enabled ?? false}
            onToggleSync={handleToggleClipboardSync}
            onCopyItem={(itemId) => invoke("copy_clipboard_item", { itemId })}
            onClearHistory={() => invoke("clear_clipboard_history")}
          />
        )}

        {activeTab === "settings" && settings && (
          <SettingsView
            settings={settings}
            identity={identity}
            onSaveSettings={handleSaveSettings}
          />
        )}
      </main>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        activeTransfersCount={activeTransfersCount}
        unreadTransfersCount={unreadTransfers}
        peersCount={peers.length}
        unreadChatCount={unreadChatCount}
      />

      {incomingPrompt && (
        <IncomingTransferModal
          prompt={incomingPrompt}
          aliases={aliases}
          onRespond={handleRespondTransfer}
        />
      )}

      {pinChallenge && (
        <PinDisplayModal
          challenge={pinChallenge}
          aliases={aliases}
          onClose={() => setPinChallenge(null)}
        />
      )}

      {pairingTarget && (
        <PinEntryModal
          peer={pairingTarget.peer}
          aliases={aliases}
          error={pairingError}
          onConfirm={handleConfirmPair}
          onCancel={() => {
            setPairingTarget(null);
            setPairingError(null);
          }}
        />
      )}

      {aliasTarget && (
        <EditAliasModal
          deviceId={aliasTarget.deviceId}
          originalName={aliasTarget.originalName}
          currentAlias={aliases[aliasTarget.deviceId] ?? ""}
          onSave={handleSaveAlias}
          onCancel={() => setAliasTarget(null)}
        />
      )}
    </div>
  );
}
