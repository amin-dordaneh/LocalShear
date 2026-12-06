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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 flex items-center justify-center text-indigo-500">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Incoming File Transfer
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              From <span className="font-semibold">{displayName}</span>
              {isAliased && (
                <span className="opacity-75"> ({prompt.sender_name})</span>
              )}
              {prompt.paired && " · Paired"}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800">
          <p className="text-sm font-semibold text-slate-900 dark:text-white break-all">
            {prompt.file_name}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Size: {formatBytes(prompt.file_size)}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            onClick={() => onRespond(prompt.transfer_id, false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Decline
          </button>
          <button
            onClick={() => onRespond(prompt.transfer_id, true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Pairing Request
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Enter this 6-digit PIN on{" "}
            <span className="font-semibold">{displayName}</span>:
          </p>
        </div>

        <div className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-3xl font-bold tracking-[0.35em] text-indigo-600 dark:text-indigo-400">
          {challenge.pin}
        </div>

        <button
          onClick={onClose}
          className="w-full py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Pair with {displayName}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
          className="w-full text-center font-mono text-2xl tracking-[0.35em] py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        {error && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={pin.length !== 6}
            onClick={() => onConfirm(pin)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-semibold cursor-pointer"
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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
            <Pencil className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Rename Peer
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Original: {originalName}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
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
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(deviceId, alias)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold cursor-pointer"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
