import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  File as FileIcon,
  FolderOpen,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { formatBytes, formatSpeed, formatTime, getDisplayName } from "../lib/format";
import { TransferRecord } from "../types";

interface TransfersViewProps {
  transfers: TransferRecord[];
  aliases?: Record<string, string>;
  onCancel: (transferId: string) => void;
  onClearHistory: () => void;
  onOpenFile: (path: string) => void;
  onOpenFileLocation: (path: string) => void;
}

function StatusBadge({ status }: { status: TransferRecord["status"] }) {
  switch (status) {
    case "completed":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3 h-3" /> Completed
        </span>
      );
    case "transferring":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          Transferring
        </span>
      );
    case "pending_accept":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Clock className="w-3 h-3" /> Waiting
        </span>
      );
    case "rejected":
    case "cancelled":
    case "failed":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-500/15 text-rose-600 dark:text-rose-400 capitalize">
          <XCircle className="w-3 h-3" /> {status}
        </span>
      );
  }
}

export function TransfersView({
  transfers,
  aliases,
  onCancel,
  onClearHistory,
  onOpenFile,
  onOpenFileLocation,
}: TransfersViewProps) {
  const active = transfers.filter(
    (t) => t.status === "transferring" || t.status === "pending_accept"
  );
  const history = transfers.filter(
    (t) => t.status !== "transferring" && t.status !== "pending_accept"
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Transfers
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time streaming file transfers and history.
          </p>
        </div>

        {history.length > 0 && (
          <button
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        )}
      </div>

      {active.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active ({active.length})
          </h3>
          <div className="space-y-3">
            {active.map((t) => {
              const pct =
                t.file_size > 0
                  ? Math.min(100, (t.bytes_transferred / t.file_size) * 100)
                  : 0;
              return (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-indigo-500/10 flex items-center justify-center shrink-0">
                        {t.direction === "send" ? (
                          <ArrowUpRight className="w-4 h-4 text-indigo-500" />
                        ) : (
                          <ArrowDownLeft className="w-4 h-4 text-emerald-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {t.file_name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {t.direction === "send" ? "To" : "From"}{" "}
                          {getDisplayName(t.peer_id, t.peer_name, aliases).displayName}{" "}
                          ·{" "}
                          {formatBytes(t.bytes_transferred)} /{" "}
                          {formatBytes(t.file_size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        {formatSpeed(t.speed_bps)}
                      </span>
                      <button
                        onClick={() => onCancel(t.id)}
                        title="Cancel transfer"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full transition-all duration-150"
                      style={{ width: `${pct.toFixed(1)}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{t.status === "pending_accept" ? "Waiting for peer..." : "Streaming over TLS"}</span>
                    <span className="font-mono">{pct.toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          History
        </h3>

        {history.length === 0 && active.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No file transfers yet.
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <FileIcon className="w-4 h-4 text-slate-500" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {t.file_name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t.direction === "send" ? "Sent to" : "Received from"}{" "}
                      {getDisplayName(t.peer_id, t.peer_name, aliases).displayName}{" "}
                      · {formatBytes(t.file_size)} ·{" "}
                      {formatTime(t.timestamp)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {t.status === "completed" && t.file_path && (
                    <>
                      <button
                        onClick={() => onOpenFile(t.file_path!)}
                        title="Open file"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </button>
                      <button
                        onClick={() => onOpenFileLocation(t.file_path!)}
                        title="Open containing folder"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Open Location
                      </button>
                    </>
                  )}
                  <StatusBadge status={t.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
