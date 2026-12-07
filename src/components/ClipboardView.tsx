import { useEffect, useRef, useState } from "react";
import { Check, Clipboard, Copy, Image as ImageIcon, Trash2 } from "lucide-react";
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
      className="max-h-40 w-auto rounded-lg border border-[#E2E8F0] dark:border-[#2B303C] object-contain"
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
          <h2 className="text-xl font-bold text-[#0F172A] dark:text-[#ECEFF4]">
            Clipboard History
          </h2>
          <p className="text-sm text-[#475569] dark:text-[#D8DEE9]">
            Real-time encrypted clipboard sync across paired devices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleSync}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              syncEnabled
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-[#E2E8F0] dark:bg-[#2B303C] text-[#475569] dark:text-[#D8DEE9]"
            }`}
          >
            {syncEnabled ? "Sync ON" : "Sync OFF"}
          </button>

          {items.length > 0 && (
            <button
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] hover:bg-[#E2E8F0] dark:hover:bg-[#2B303C] text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-12 text-center">
          <Clipboard className="w-8 h-8 text-[#475569] dark:text-[#D8DEE9]/60 mx-auto mb-2" />
          <p className="text-sm text-[#475569] dark:text-[#D8DEE9]">
            Copy text or an image to see it appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-4 flex items-start justify-between gap-4 transition-colors duration-200"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#D8DEE9]/75">
                  <span className="font-semibold text-[#0F172A] dark:text-[#ECEFF4]">
                    {item.source_device_name}
                  </span>
                  <span>·</span>
                  <span>{formatTime(item.timestamp)}</span>
                  <span>·</span>
                  <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F1F5F9] dark:bg-[#2B303C]">
                    {item.kind}
                  </span>
                </div>

                {item.kind === "text" && item.text && (
                  <pre className="text-sm text-[#0F172A] dark:text-[#ECEFF4] whitespace-pre-wrap break-words font-sans max-h-36 overflow-y-auto">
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
                      <span className="inline-flex items-center gap-1 text-xs text-[#475569] dark:text-[#D8DEE9]">
                        <ImageIcon className="w-3.5 h-3.5" />
                        {item.image_width} × {item.image_height}
                      </span>
                    </div>
                  )}
              </div>

              <button
                onClick={() => handleCopy(item.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4] shrink-0 transition-colors cursor-pointer"
              >
                {copiedId === item.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
