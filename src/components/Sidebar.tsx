import {
  ArrowLeftRight,
  Clipboard,
  Laptop,
  MessageSquare,
  Moon,
  Radio,
  Settings,
  Sun,
} from "lucide-react";
import { DeviceIdentity } from "../types";

export type NavTab = "devices" | "transfers" | "chat" | "clipboard" | "settings";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  identity: DeviceIdentity | null;
  activeTransfersCount: number;
  unreadTransfersCount: number;
  peersCount: number;
  unreadChatCount: number;
  clipboardSyncEnabled: boolean;
  onToggleClipboardSync: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  identity,
  activeTransfersCount,
  unreadTransfersCount,
  peersCount,
  unreadChatCount,
  clipboardSyncEnabled,
  onToggleClipboardSync,
  darkMode,
  onToggleTheme,
}: SidebarProps) {
  const navItems: {
    id: NavTab;
    label: string;
    icon: typeof Radio;
    badge?: number;
  }[] = [
    { id: "devices", label: "Devices", icon: Radio, badge: peersCount || undefined },
    {
      id: "transfers",
      label: "Transfers",
      icon: ArrowLeftRight,
      badge: unreadTransfersCount > 0 ? unreadTransfersCount : activeTransfersCount || undefined,
    },
    {
      id: "chat",
      label: "Chat",
      icon: MessageSquare,
      badge: unreadChatCount || undefined,
    },
    { id: "clipboard", label: "Clipboard", icon: Clipboard },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 flex flex-col justify-between p-4 select-none">
      <div>
        <div className="flex items-center justify-between mb-6 px-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm shadow-indigo-500/30">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base tracking-tight text-slate-900 dark:text-white leading-tight">
                LocalShear
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                LAN Transfer & Sync
              </p>
            </div>
          </div>

          <button
            onClick={onToggleTheme}
            title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full font-semibold ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Clipboard Sync
            </span>
            <button
              onClick={onToggleClipboardSync}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                clipboardSyncEnabled
                  ? "bg-indigo-600"
                  : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  clipboardSyncEnabled ? "translate-x-4.5" : "translate-x-1"
                }`}
              />
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {clipboardSyncEnabled ? "Syncing with paired devices" : "Paused"}
          </p>
        </div>

        {identity && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
              <Laptop className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="text-xs font-semibold truncate">
                {identity.device_name}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Port {identity.port}
              </span>
              <span className="font-mono" title={identity.fingerprint}>
                {identity.fingerprint.slice(0, 8)}
              </span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
