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
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" /> Completed
        </span>
      );
    case "transferring":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#47668A]/15 dark:bg-[#5E81AC]/20 text-[#47668A] dark:text-[#ECEFF4]">
          Transferring
        </span>
      );
    case "pending_accept":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300">
          <Clock className="w-3 h-3" /> Waiting
        </span>
      );
    case "rejected":
    case "cancelled":
    case "failed":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-500/15 text-rose-700 dark:text-rose-300 capitalize">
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
          <h2 className="text-xl font-bold text-[#0F172A] dark:text-[#ECEFF4]">
            Transfers
          </h2>
          <p className="text-sm text-[#475569] dark:text-[#D8DEE9]">
            Real-time streaming file transfers and history.
          </p>
        </div>

        {history.length > 0 && (
          <button
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] hover:bg-[#E2E8F0] dark:hover:bg-[#2B303C] text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        )}
      </div>

      {active.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#D8DEE9]/75">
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
                  className="rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-4 transition-colors duration-200"
                >
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#2B303C] flex items-center justify-center shrink-0">
                        {t.direction === "send" ? (
                          <ArrowUpRight className="w-4 h-4 text-[#47668A] dark:text-[#5E81AC]" />
                        ) : (
                          <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F172A] dark:text-[#ECEFF4] truncate">
                          {t.file_name}
                        </p>
                        <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80">
                          {t.direction === "send" ? "To" : "From"}{" "}
                          {getDisplayName(t.peer_id, t.peer_name, aliases).displayName}{" "}
                          · {formatBytes(t.bytes_transferred)} /{" "}
                          {formatBytes(t.file_size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono font-semibold text-[#47668A] dark:text-[#5E81AC]">
                        {formatSpeed(t.speed_bps)}
                      </span>
                      <button
                        onClick={() => onCancel(t.id)}
                        title="Cancel transfer"
                        className="p-1.5 rounded-lg text-[#475569] dark:text-[#D8DEE9] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-[#E2E8F0] dark:bg-[#2B303C] overflow-hidden">
                    <div
                      className="h-full bg-[#47668A] dark:bg-[#5E81AC] rounded-full transition-all duration-150"
                      style={{ width: `${pct.toFixed(1)}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-1.5 text-[11px] text-[#475569] dark:text-[#D8DEE9]/75">
                    <span>
                      {t.status === "pending_accept"
                        ? "Waiting for receiver approval..."
                        : "Streaming over TLS"}
                    </span>
                    <span className="font-mono">{pct.toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569] dark:text-[#D8DEE9]/75">
          History
        </h3>

        {history.length === 0 && active.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-10 text-center text-sm text-[#475569] dark:text-[#D8DEE9]">
            No file transfers yet.
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] px-4 py-3 flex items-center justify-between gap-3 transition-colors duration-200"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#F1F5F9] dark:bg-[#2B303C] flex items-center justify-center shrink-0">
                    <FileIcon className="w-4 h-4 text-[#475569] dark:text-[#D8DEE9]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] truncate">
                      {t.file_name}
                    </p>
                    <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 truncate">
                      {t.direction === "send" ? "Sent to" : "Received from"}{" "}
                      {getDisplayName(t.peer_id, t.peer_name, aliases).displayName}{" "}
                      · {formatBytes(t.file_size)} · {formatTime(t.timestamp)}
                    </p>
                    {t.error && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 truncate mt-0.5">
                        {t.error}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {t.status === "completed" &&
                    t.file_path &&
                    !/Android/i.test(navigator.userAgent) && (
                    <>
                      <button
                        onClick={() => onOpenFile(t.file_path!)}
                        title="Open file"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </button>
                      <button
                        onClick={() => onOpenFileLocation(t.file_path!)}
                        title="Open containing folder"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4] transition-colors cursor-pointer"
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
