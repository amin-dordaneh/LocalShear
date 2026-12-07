import { useState } from "react";
import { Check, Download, KeyRound, Pencil, ShieldCheck, X } from "lucide-react";
import { formatBytes, getDisplayName } from "../lib/format";
import {
  IncomingTransferPrompt,
  PairingPinChallenge,
  PeerInfo,
} from "../types";

export function IncomingTransferModal({
  prompt,
  aliases,
  onRespond,
}: {
  prompt: IncomingTransferPrompt;
  aliases?: Record<string, string>;
  onRespond: (transferId: string, accept: boolean) => void;
}) {
  const { displayName, isAliased } = getDisplayName(
    prompt.sender_id,
    prompt.sender_name,
    aliases
  );
  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/50 dark:bg-[#161920]/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] flex items-center justify-center text-[#47668A] dark:text-[#5E81AC] shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#ECEFF4]">
              Incoming File Request
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#D8DEE9] truncate">
              From <span className="font-semibold text-[#0F172A] dark:text-[#ECEFF4]">{displayName}</span>
              {prompt.paired && " · Paired"}
            </p>
            {isAliased && (
              <p className="text-[11px] text-[#475569]/80 dark:text-[#D8DEE9]/65 truncate">
                Device: {prompt.sender_name}
              </p>
            )}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F1F5F9] dark:bg-[#161920] border border-[#E2E8F0] dark:border-[#2B303C] space-y-1.5">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#D8DEE9]/65">
              File Name
            </span>
            <p className="text-sm font-semibold text-[#0F172A] dark:text-[#ECEFF4] break-all">
              {prompt.file_name}
            </p>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-[#E2E8F0] dark:border-[#2B303C] text-xs">
            <span className="text-[#475569] dark:text-[#D8DEE9]/75">File Size</span>
            <span className="font-mono font-semibold text-[#0F172A] dark:text-[#ECEFF4]">
              {formatBytes(prompt.file_size)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            onClick={() => onRespond(prompt.transfer_id, false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
            Decline
          </button>
          <button
            onClick={() => onRespond(prompt.transfer_id, true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#47668A] hover:bg-[#385270] dark:bg-[#5E81AC] dark:hover:bg-[#4B6E96] text-[#FFFFFF] dark:text-[#ECEFF4] text-sm font-semibold cursor-pointer transition-colors"
          >
            <Check className="w-4 h-4" />
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}

export function PinDisplayModal({
  challenge,
  aliases,
  onClose,
}: {
  challenge: PairingPinChallenge;
  aliases?: Record<string, string>;
  onClose: () => void;
}) {
  const { displayName } = getDisplayName(
    challenge.peer_id,
    challenge.peer_name,
    aliases
  );
  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/50 dark:bg-[#161920]/75 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#F1F5F9] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-base font-bold text-[#0F172A] dark:text-[#ECEFF4]">
            Pairing Request
          </h3>
          <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 mt-1">
            Enter this 6-digit PIN on{" "}
            <span className="font-semibold">{displayName}</span>:
          </p>
        </div>

        <div className="py-3 px-4 rounded-xl bg-[#F1F5F9] dark:bg-[#161920] border border-[#E2E8F0] dark:border-[#2B303C] font-mono text-3xl font-bold tracking-[0.35em] text-[#47668A] dark:text-[#5E81AC]">
          {challenge.pin}
        </div>

        <button
          onClick={onClose}
          className="w-full py-2 rounded-xl bg-[#E2E8F0] dark:bg-[#2B303C] hover:bg-[#CBD5E1] dark:hover:bg-[#373E4D] text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] cursor-pointer transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  );
}

export function PinEntryModal({
  peer,
  aliases,
  error,
  onConfirm,
  onCancel,
}: {
  peer: PeerInfo;
  aliases?: Record<string, string>;
  error: string | null;
  onConfirm: (pin: string) => void;
  onCancel: () => void;
}) {
  const [pin, setPin] = useState("");
  const { displayName } = getDisplayName(peer.device_id, peer.device_name, aliases);

  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/50 dark:bg-[#161920]/75 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#ECEFF4]">
              Pair with {displayName}
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80">
              Enter the 6-digit PIN displayed on the other device.
            </p>
          </div>
        </div>

        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          placeholder="000000"
          autoFocus
          className="w-full text-center font-mono text-2xl tracking-[0.35em] py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#F1F5F9] dark:bg-[#161920] text-[#0F172A] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#47668A] dark:focus:ring-[#5E81AC]"
        />

        {error && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            disabled={pin.length !== 6}
            onClick={() => onConfirm(pin)}
            className="px-4 py-2 rounded-xl bg-[#47668A] hover:bg-[#385270] dark:bg-[#5E81AC] dark:hover:bg-[#4B6E96] disabled:opacity-40 text-[#FFFFFF] dark:text-[#ECEFF4] text-sm font-semibold cursor-pointer transition-colors"
          >
            Verify & Pair
          </button>
        </div>
      </div>
    </div>
  );
}

export function EditAliasModal({
  deviceId,
  originalName,
  currentAlias,
  onSave,
  onCancel,
}: {
  deviceId: string;
  originalName: string;
  currentAlias: string;
  onSave: (deviceId: string, alias: string) => void;
  onCancel: () => void;
}) {
  const [alias, setAlias] = useState(currentAlias);

  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/50 dark:bg-[#161920]/75 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] text-[#47668A] dark:text-[#5E81AC] flex items-center justify-center">
            <Pencil className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F172A] dark:text-[#ECEFF4]">
              Rename Peer
            </h3>
            <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 truncate">
              Original: {originalName}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#475569] dark:text-[#D8DEE9] mb-1.5">
            Custom Nickname (leave empty to reset)
          </label>
          <input
            type="text"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onSave(deviceId, alias);
              } else if (e.key === "Escape") {
                onCancel();
              }
            }}
            placeholder={originalName}
            autoFocus
            className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#F1F5F9] dark:bg-[#161920] text-sm text-[#0F172A] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#47668A] dark:focus:ring-[#5E81AC]"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(deviceId, alias)}
            className="px-4 py-2 rounded-xl bg-[#47668A] hover:bg-[#385270] dark:bg-[#5E81AC] dark:hover:bg-[#4B6E96] text-[#FFFFFF] dark:text-[#ECEFF4] text-sm font-semibold cursor-pointer transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
