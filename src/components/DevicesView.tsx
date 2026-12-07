import { useEffect, useRef, useState } from "react";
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
  onSendBrowserFiles: (peerId: string, files: File[]) => void;
  onRequestPair: (peer: PeerInfo) => void;
  onUnpair: (deviceId: string) => void;
  onEditAlias: (deviceId: string, originalName: string) => void;
  onOpenChat: (peerId: string) => void;
}

function OsIcon({ os }: { os: string }) {
  const lower = os.toLowerCase();
  const cls = "w-6 h-6 text-[#47668A] dark:text-[#5E81AC]";
  if (lower.includes("android") || lower.includes("ios")) {
    return <Smartphone className={cls} />;
  }
  if (lower.includes("windows") || lower.includes("linux")) {
    return <Monitor className={cls} />;
  }
  return <Laptop className={cls} />;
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
  onSendBrowserFiles,
  onRequestPair,
  onUnpair,
  onEditAlias,
  onOpenChat,
}: DevicesViewProps) {
  const [hoveredPeerId, setHoveredPeerId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const targetPeerRef = useRef<string | null>(null);
  const isAndroid = /Android/i.test(navigator.userAgent);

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
    if (isAndroid) {
      targetPeerRef.current = peerId;
      fileInputRef.current?.click();
      return;
    }

    try {
      const selected = await open({
        multiple: true,
        directory: false,
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.some((p) => p.startsWith("content://"))) {
        targetPeerRef.current = peerId;
        fileInputRef.current?.click();
        return;
      }
      if (paths.length > 0) {
        onSendFiles(peerId, paths);
      }
    } catch {
      targetPeerRef.current = peerId;
      fileInputRef.current?.click();
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          const peerId = targetPeerRef.current;
          e.target.value = "";
          if (peerId && files.length > 0) {
            onSendBrowserFiles(peerId, files);
          }
        }}
      />
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A] dark:text-[#ECEFF4]">
            Nearby Devices
          </h2>
          <p className="text-sm text-[#475569] dark:text-[#D8DEE9]">
            Drag & drop files onto any device card or click Send.
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] text-[#47668A] dark:text-[#5E81AC] text-xs font-medium">
          <Radio className="w-3.5 h-3.5" />
          mDNS Active
        </div>
      </div>

      {peers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#2B303C] p-12 text-center bg-[#FFFFFF] dark:bg-[#1F242D] transition-colors duration-200">
          <div className="w-12 h-12 rounded-2xl bg-[#F1F5F9] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] flex items-center justify-center mx-auto mb-3">
            <Radio className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#ECEFF4]">
            Searching for devices on your LAN...
          </h3>
          <p className="text-sm text-[#475569] dark:text-[#D8DEE9] mt-1 max-w-md mx-auto">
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
                className={`relative rounded-2xl border p-5 transition-colors duration-200 bg-[#FFFFFF] dark:bg-[#1F242D] ${
                  isDropTarget
                    ? "border-[#47668A] dark:border-[#5E81AC] ring-2 ring-[#47668A]/30 dark:ring-[#5E81AC]/30"
                    : "border-[#E2E8F0] dark:border-[#2B303C] hover:border-[#47668A]/50 dark:hover:border-[#5E81AC]/50"
                }`}
              >
                {isDropTarget && (
                  <div className="absolute inset-0 rounded-2xl bg-[#F1F5F9]/90 dark:bg-[#161920]/90 flex flex-col items-center justify-center z-10 pointer-events-none">
                    <UploadCloud className="w-8 h-8 text-[#47668A] dark:text-[#5E81AC] mb-1" />
                    <span className="text-sm font-semibold text-[#0F172A] dark:text-[#ECEFF4]">
                      Drop to send to {displayName}
                    </span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] flex items-center justify-center shrink-0">
                      <OsIcon os={peer.os} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-semibold text-[#0F172A] dark:text-[#ECEFF4] truncate">
                          {displayName}
                        </h3>
                        <button
                          onClick={() =>
                            onEditAlias(peer.device_id, peer.device_name)
                          }
                          title="Rename peer"
                          className="p-1 rounded-md text-[#475569] dark:text-[#D8DEE9]/70 hover:text-[#47668A] dark:hover:text-[#5E81AC] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] transition-colors cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {isAliased && (
                        <p className="text-[11px] text-[#475569] dark:text-[#D8DEE9]/70 truncate">
                          {peer.device_name}
                        </p>
                      )}
                      <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 font-mono truncate">
                        {peer.ip}:{peer.port} · {peer.os}
                      </p>
                    </div>
                  </div>

                  {peer.paired ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Paired
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F1F5F9] dark:bg-[#2B303C] text-[#475569] dark:text-[#D8DEE9] shrink-0">
                      Nearby
                    </span>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#E2E8F0] dark:border-[#2B303C] flex flex-wrap items-center justify-between gap-2">
                  <button
                    onClick={() => handlePickFiles(peer.device_id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#47668A] hover:bg-[#385270] dark:bg-[#5E81AC] dark:hover:bg-[#4B6E96] text-[#FFFFFF] dark:text-[#ECEFF4] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>

                  <button
                    onClick={() => onOpenChat(peer.device_id)}
                    title="Private 1-on-1 Chat"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-[#0F172A] dark:text-[#ECEFF4] text-xs font-medium transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chat
                  </button>

                  {peer.paired ? (
                    <button
                      onClick={() => onUnpair(peer.device_id)}
                      title="Unpair device"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 text-[#475569] dark:text-[#D8DEE9] text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                      Unpair
                    </button>
                  ) : (
                    <button
                      onClick={() => onRequestPair(peer)}
                      title="Pair with 6-digit PIN"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-[#0F172A] dark:text-[#ECEFF4] text-xs font-medium transition-colors cursor-pointer"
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
        <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#D8DEE9]">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          Paired devices share verified TLS fingerprints and can sync clipboards over WSS.
        </div>
      )}
    </div>
  );
}
