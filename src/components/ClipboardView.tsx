import { useEffect, useRef } from "react";
import { Check, Clipboard, Copy, Image as ImageIcon, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatTime } from "../lib/format";
import { ClipboardItem } from "../types";

interface ClipboardViewProps {
  items: ClipboardItem[];
  syncEnabled: boolean;
  onToggleSync: () => void;
  onCopyItem: (itemId: string) => void;
  onClearHistory: () => void;
}

function RgbaCanvas({
  base64,
  width,
  height,
}: {
  base64: string;
  width: number;
  height: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !width || !height) return;
    try {
      const binary = atob(base64);
      const len = binary.length;
      const bytes = new Uint8ClampedArray(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const imgData = new ImageData(bytes, width, height);
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // ignore invalid image
    }
  }, [base64, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="max-h-40 w-auto rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
    />
  );
}

export function ClipboardView({
  items,
  syncEnabled,
  onToggleSync,
  onCopyItem,
  onClearHistory,
}: ClipboardViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (id: string) => {
    onCopyItem(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Clipboard History
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time encrypted clipboard sync across paired devices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleSync}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              syncEnabled
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            {syncEnabled ? "Sync ON" : "Sync OFF"}
          </button>

          {items.length > 0 && (
            <button
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center">
          <Clipboard className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Copy text or an image to see it appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 flex items-start justify-between gap-4"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {item.source_device_name}
                  </span>
                  <span>·</span>
                  <span>{formatTime(item.timestamp)}</span>
                  <span>·</span>
                  <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                    {item.kind}
                  </span>
                </div>

                {item.kind === "text" && item.text && (
                  <pre className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words font-sans max-h-36 overflow-y-auto">
                    {item.text}
                  </pre>
                )}

                {item.kind === "image" &&
                  item.image_base64 &&
                  item.image_width &&
                  item.image_height && (
                    <div className="flex items-center gap-3">
                      <RgbaCanvas
                        base64={item.image_base64}
                        width={item.image_width}
                        height={item.image_height}
                      />
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <ImageIcon className="w-3.5 h-3.5" />
                        {item.image_width} × {item.image_height}
                      </span>
                    </div>
                  )}
              </div>

              <button
                onClick={() => handleCopy(item.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 shrink-0 transition-colors cursor-pointer"
              >
                {copiedId === item.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
