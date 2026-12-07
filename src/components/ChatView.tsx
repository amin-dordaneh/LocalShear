import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Globe, Lock, MessageSquare, Pencil, Send, Users } from "lucide-react";
import { formatTimestampMs, getDisplayName } from "../lib/format";
import { ChatMessage, PairedDevice, PeerInfo } from "../types";

export type ChatTarget = "public" | string;

interface ChatViewProps {
  myDeviceId: string;
  peers: PeerInfo[];
  pairedDevices: PairedDevice[];
  aliases: Record<string, string>;
  activeTarget: ChatTarget;
  onSelectTarget: (target: ChatTarget) => void;
  publicMessages: ChatMessage[];
  privateMessagesByPeer: Record<string, ChatMessage[]>;
  unreadCounts: Record<string, number>;
  onSendPublic: (content: string) => Promise<void>;
  onSendPrivate: (peerId: string, content: string) => Promise<void>;
  onEditAlias: (deviceId: string, originalName: string) => void;
}

interface ConversationPeer {
  device_id: string;
  original_name: string;
  online: boolean;
  paired: boolean;
}

export function ChatView({
  myDeviceId,
  peers,
  pairedDevices,
  aliases,
  activeTarget,
  onSelectTarget,
  publicMessages,
  privateMessagesByPeer,
  unreadCounts,
  onSendPublic,
  onSendPrivate,
  onEditAlias,
}: ChatViewProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const peerMap = new Map<string, ConversationPeer>();
  for (const p of peers) {
    peerMap.set(p.device_id, {
      device_id: p.device_id,
      original_name: p.device_name,
      online: true,
      paired: p.paired,
    });
  }
  for (const pd of pairedDevices) {
    if (!peerMap.has(pd.device_id)) {
      peerMap.set(pd.device_id, {
        device_id: pd.device_id,
        original_name: pd.device_name,
        online: false,
        paired: true,
      });
    }
  }
  for (const [pid, msgs] of Object.entries(privateMessagesByPeer)) {
    if (!peerMap.has(pid) && msgs.length > 0) {
      const lastOther = [...msgs].reverse().find((m) => m.sender_id === pid);
      peerMap.set(pid, {
        device_id: pid,
        original_name: lastOther?.sender_name ?? pid.slice(0, 8),
        online: false,
        paired: false,
      });
    }
  }

  const conversationPeers = Array.from(peerMap.values()).sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    const nameA = getDisplayName(a.device_id, a.original_name, aliases).displayName;
    const nameB = getDisplayName(b.device_id, b.original_name, aliases).displayName;
    return nameA.localeCompare(nameB);
  });

  const isPublic = activeTarget === "public";
  const activePeer = !isPublic ? peerMap.get(activeTarget) ?? null : null;
  const messages = isPublic
    ? publicMessages
    : privateMessagesByPeer[activeTarget] ?? [];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeTarget]);

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    if (!isPublic && !activePeer?.online) return;

    setSending(true);
    try {
      if (isPublic) {
        await onSendPublic(trimmed);
      } else {
        await onSendPrivate(activeTarget, trimmed);
      }
      setDraft("");
    } finally {
      setSending(false);
    }
  };

  const activePeerDisplay = activePeer
    ? getDisplayName(activePeer.device_id, activePeer.original_name, aliases)
    : null;

  return (
    <div className="h-[calc(100dvh-10rem)] md:h-[calc(100vh-4rem)] flex rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] overflow-hidden transition-colors duration-200">
      {/* Left Pane: Conversations */}
      <div
        className={`${
          mobileShowThread ? "hidden md:flex" : "flex"
        } w-full md:w-72 shrink-0 border-r border-[#E2E8F0] dark:border-[#2B303C] flex-col bg-[#E6ECF2]/60 dark:bg-[#1A1D24]`}
      >
        <div className="p-4 border-b border-[#E2E8F0] dark:border-[#2B303C]">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-[#ECEFF4] flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#47668A] dark:text-[#5E81AC]" />
            Messages
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {/* Pinned Public LAN Room */}
          <button
            onClick={() => {
              onSelectTarget("public");
              setMobileShowThread(true);
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
              isPublic
                ? "bg-[#47668A] dark:bg-[#5E81AC] text-[#FFFFFF] dark:text-[#ECEFF4]"
                : "hover:bg-[#E2E8F0] dark:hover:bg-[#2B303C] text-[#0F172A] dark:text-[#ECEFF4]"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isPublic
                    ? "bg-[#FFFFFF]/20 text-[#FFFFFF]"
                    : "bg-[#FFFFFF] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] border border-[#E2E8F0] dark:border-[#2B303C]"
                }`}
              >
                <Globe className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">Public LAN Room</p>
                <p
                  className={`text-[11px] flex items-center gap-1 ${
                    isPublic
                      ? "text-[#FFFFFF]/85"
                      : "text-[#475569] dark:text-[#D8DEE9]/75"
                  }`}
                >
                  <Users className="w-3 h-3" />
                  {peers.length} {peers.length === 1 ? "peer" : "peers"} online
                </p>
              </div>
            </div>

            {(unreadCounts["public"] ?? 0) > 0 && (
              <span
                className={`px-2 py-0.5 text-xs font-bold rounded-full shrink-0 ${
                  isPublic
                    ? "bg-[#FFFFFF] text-[#47668A]"
                    : "bg-[#47668A] dark:bg-[#5E81AC] text-[#FFFFFF]"
                }`}
              >
                {unreadCounts["public"]}
              </span>
            )}
          </button>

          <div className="pt-2 pb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#D8DEE9]/60">
            Direct Chats
          </div>

          {conversationPeers.length === 0 ? (
            <p className="px-3 py-4 text-xs text-[#475569] dark:text-[#D8DEE9]/75 text-center">
              No peers discovered yet.
            </p>
          ) : (
            conversationPeers.map((peer) => {
              const selected = activeTarget === peer.device_id;
              const { displayName, isAliased } = getDisplayName(
                peer.device_id,
                peer.original_name,
                aliases
              );
              const unread = unreadCounts[peer.device_id] ?? 0;

              return (
                <div
                  key={peer.device_id}
                  onClick={() => {
                    onSelectTarget(peer.device_id);
                    setMobileShowThread(true);
                  }}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors cursor-pointer ${
                    selected
                      ? "bg-[#FFFFFF] dark:bg-[#2B303C] text-[#0F172A] dark:text-[#ECEFF4] border border-[#E2E8F0] dark:border-[#2B303C]"
                      : "hover:bg-[#E2E8F0]/70 dark:hover:bg-[#2B303C]/70 text-[#0F172A] dark:text-[#ECEFF4]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#1F242D] border border-[#E2E8F0] dark:border-[#2B303C] flex items-center justify-center text-xs font-bold uppercase text-[#0F172A] dark:text-[#ECEFF4]">
                        {displayName.slice(0, 2)}
                      </div>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#FFFFFF] dark:border-[#1A1D24] ${
                          peer.online
                            ? "bg-emerald-600 dark:bg-emerald-400"
                            : "bg-[#475569]/50"
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{displayName}</p>
                      {isAliased ? (
                        <p className="text-[11px] text-[#475569] dark:text-[#D8DEE9]/70 truncate">
                          {peer.original_name}
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#475569] dark:text-[#D8DEE9]/70 truncate">
                          {peer.online ? "Online" : "Offline"}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditAlias(peer.device_id, peer.original_name);
                      }}
                      title="Rename peer"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-[#E2E8F0] dark:hover:bg-[#1F242D] text-[#475569] dark:text-[#D8DEE9] transition-opacity cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {unread > 0 && (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-[#47668A] dark:bg-[#5E81AC] text-[#FFFFFF]">
                        {unread}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: Active Chat */}
      <div
        className={`${
          mobileShowThread ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0`}
      >
        <div className="px-4 md:px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#2B303C] flex items-center gap-2.5 bg-[#FFFFFF] dark:bg-[#1F242D]">
          <button
            onClick={() => setMobileShowThread(false)}
            className="md:hidden p-1.5 -ml-1 rounded-lg text-[#475569] dark:text-[#D8DEE9] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] cursor-pointer shrink-0"
            title="Back to conversations"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          {isPublic ? (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#ECEFF4]">
                  Public LAN Room
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80">
                  Broadcasts over HTTPS to {peers.length} discovered{" "}
                  {peers.length === 1 ? "peer" : "peers"}
                </p>
              </div>
            </div>
          ) : activePeer && activePeerDisplay ? (
            <div className="flex items-center justify-between w-full gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#ECEFF4] truncate">
                      {activePeerDisplay.displayName}
                    </h3>
                    <span
                      className={`w-2 h-2 rounded-full ${
                        activePeer.online
                          ? "bg-emerald-600 dark:bg-emerald-400"
                          : "bg-[#475569]/50"
                      }`}
                    />
                  </div>
                  <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 truncate">
                    {activePeerDisplay.isAliased
                      ? `${activePeer.original_name} · `
                      : ""}
                    End-to-end TLS · {activePeer.online ? "Online" : "Offline"}
                  </p>
                </div>
              </div>

              <button
                onClick={() =>
                  onEditAlias(activePeer.device_id, activePeer.original_name)
                }
                title="Rename peer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4] cursor-pointer shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                Rename
              </button>
            </div>
          ) : (
            <div className="text-sm text-[#475569] dark:text-[#D8DEE9]">
              Select a conversation
            </div>
          )}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#F1F5F9]/60 dark:bg-[#161920]/60">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-[#475569] dark:text-[#D8DEE9]/70">
              <MessageSquare className="w-10 h-10 mb-2 opacity-40" />
              <p className="text-sm font-medium">No messages yet</p>
              <p className="text-xs mt-0.5">
                {isPublic
                  ? "Send a message to everyone on the local network."
                  : "Start an encrypted 1-on-1 conversation."}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isSelf = msg.sender_id === myDeviceId;
              const senderDisplay = isSelf
                ? "You"
                : getDisplayName(msg.sender_id, msg.sender_name, aliases)
                    .displayName;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isSelf ? "items-end" : "items-start"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 px-1">
                    <span className="text-[11px] font-semibold text-[#475569] dark:text-[#D8DEE9]">
                      {senderDisplay}
                    </span>
                    <span className="text-[10px] text-[#475569]/75 dark:text-[#D8DEE9]/60">
                      {formatTimestampMs(msg.timestamp)}
                    </span>
                  </div>
                  <div
                    className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap break-words ${
                      isSelf
                        ? "bg-[#47668A] dark:bg-[#5E81AC] text-[#FFFFFF] dark:text-[#ECEFF4] rounded-br-sm"
                        : "bg-[#FFFFFF] dark:bg-[#1F242D] text-[#0F172A] dark:text-[#ECEFF4] border border-[#E2E8F0] dark:border-[#2B303C] rounded-bl-sm"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3.5 border-t border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D]">
          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={draft}
              disabled={!isPublic && !activePeer?.online}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                !isPublic && !activePeer?.online
                  ? "Peer is currently offline..."
                  : "Type a message... (Enter to send, Shift+Enter for newline)"
              }
              className="flex-1 resize-none rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#F1F5F9] dark:bg-[#161920] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#ECEFF4] placeholder:text-[#475569]/70 dark:placeholder:text-[#D8DEE9]/50 focus:outline-none focus:ring-2 focus:ring-[#47668A] dark:focus:ring-[#5E81AC] disabled:opacity-50 max-h-32"
            />
            <button
              onClick={handleSend}
              disabled={
                !draft.trim() || sending || (!isPublic && !activePeer?.online)
              }
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#47668A] hover:bg-[#385270] dark:bg-[#5E81AC] dark:hover:bg-[#4B6E96] disabled:opacity-40 text-[#FFFFFF] dark:text-[#ECEFF4] transition-colors cursor-pointer shrink-0"
              title="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
