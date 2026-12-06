import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Laptop,
  Link2,
  Link2Off,
  MessageSquare,
  Monitor,
  Pencil,
  Radio,
  Send,
  ShieldCheck,
  Smartphone,
  UploadCloud,
} from "lucide-react";
import { getDisplayName } from "../lib/format";
import { PeerInfo } from "../types";

interface DevicesViewProps {
  peers: PeerInfo[];
  aliases: Record<string, string>;
  onSendFiles: (peerId: string, filePaths: string[]) => void;
  onRequestPair: (peer: PeerInfo) => void;
  onUnpair: (deviceId: string) => void;
  onEditAlias: (deviceId: string, originalName: string) => void;
  onOpenChat: (peerId: string) => void;
}

function OsIcon({ os }: { os: string }) {
  const lower = os.toLowerCase();
  if (lower.includes("android") || lower.includes("ios")) {
    return <Smartphone className="w-6 h-6 text-indigo-500" />;
  }
  if (lower.includes("windows") || lower.includes("linux")) {
    return <Monitor className="w-6 h-6 text-indigo-500" />;
  }
  return <Laptop className="w-6 h-6 text-indigo-500" />;
}

function findPeerCardAtPoint(x: number, y: number): string | null {
  const candidates = [
    [x, y],
    [x / window.devicePixelRatio, y / window.devicePixelRatio],
  ];
  for (const [cx, cy] of candidates) {
    const el = document.elementFromPoint(cx, cy);
    const card = el?.closest("[data-peer-id]") as HTMLElement | null;
    if (card?.dataset.peerId) {
      return card.dataset.peerId;
    }
  }
  return null;
}

export function DevicesView({
  peers,
  aliases,
  onSendFiles,
  onRequestPair,
  onUnpair,
  onEditAlias,
  onOpenChat,
}: DevicesViewProps) {
  const [hoveredPeerId, setHoveredPeerId] = useState<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          const pid = findPeerCardAtPoint(payload.position.x, payload.position.y);
          setHoveredPeerId(pid);
        } else if (payload.type === "drop") {
          const pid = findPeerCardAtPoint(payload.position.x, payload.position.y);
          setHoveredPeerId(null);
          if (pid && payload.paths.length > 0) {
            onSendFiles(pid, payload.paths);
          }
        } else if (payload.type === "leave") {
          setHoveredPeerId(null);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, [onSendFiles]);

  const handlePickFiles = async (peerId: string) => {
    const selected = await open({
      multiple: true,
      directory: false,
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    if (paths.length > 0) {
      onSendFiles(peerId, paths);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Nearby Devices
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Drag & drop files onto any device card or click Send Files.
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
          <Radio className="w-3.5 h-3.5 animate-pulse" />
          mDNS Active
        </div>
      </div>

      {peers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center bg-white/50 dark:bg-slate-900/40">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center mx-auto mb-3">
            <Radio className="w-6 h-6 animate-pulse" />
          </div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
            Searching for devices on your LAN...
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Make sure LocalShear is running on another device on the same Wi-Fi or
            Ethernet network.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {peers.map((peer) => {
            const isDropTarget = hoveredPeerId === peer.device_id;
            const { displayName, isAliased } = getDisplayName(
              peer.device_id,
              peer.device_name,
              aliases
            );
            return (
              <div
                key={peer.device_id}
                data-peer-id={peer.device_id}
                className={`relative rounded-2xl border p-5 transition-all bg-white dark:bg-slate-900/80 ${
                  isDropTarget
                    ? "border-indigo-500 ring-2 ring-indigo-500/30 scale-[1.01] bg-indigo-50/40 dark:bg-indigo-950/30"
                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm"
                }`}
              >
                {isDropTarget && (
                  <div className="absolute inset-0 rounded-2xl bg-indigo-600/10 backdrop-blur-[1px] flex flex-col items-center justify-center z-10 pointer-events-none">
                    <UploadCloud className="w-8 h-8 text-indigo-600 dark:text-indigo-400 mb-1" />
                    <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                      Drop to send to {peer.device_name}
                    </span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-indigo-500/10 flex items-center justify-center shrink-0">
                      <OsIcon os={peer.os} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-semibold text-slate-900 dark:text-white truncate">
                          {displayName}
                        </h3>
                        <button
                          onClick={() =>
                            onEditAlias(peer.device_id, peer.device_name)
                          }
                          title="Rename peer"
                          className="p-1 rounded-md text-slate-400 hover:text-indigo-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {isAliased && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                          {peer.device_name}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                        {peer.ip}:{peer.port} · {peer.os}
                      </p>
                    </div>
                  </div>

                  {peer.paired ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Paired
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
                      Nearby
                    </span>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => handlePickFiles(peer.device_id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>

                  <button
                    onClick={() => onOpenChat(peer.device_id)}
                    title="Private 1-on-1 Chat"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chat
                  </button>

                  {peer.paired ? (
                    <button
                      onClick={() => onUnpair(peer.device_id)}
                      title="Unpair device"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 text-slate-600 dark:text-slate-300 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                      Unpair
                    </button>
                  ) : (
                    <button
                      onClick={() => onRequestPair(peer)}
                      title="Pair with 6-digit PIN"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Pair
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {peers.some((p) => p.paired) && (
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          Paired devices share verified TLS fingerprints and can sync clipboards over WSS.
        </div>
      )}
    </div>
  );
}
