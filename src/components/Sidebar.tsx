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
      badge:
        unreadTransfersCount > 0
          ? unreadTransfersCount
          : activeTransfersCount || undefined,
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
    <aside className="w-64 shrink-0 border-r border-[#E2E8F0] dark:border-[#2B303C] bg-[#E6ECF2] dark:bg-[#1A1D24] flex flex-col justify-between p-4 select-none transition-colors duration-200">
      <div>
        <div className="flex items-center justify-between mb-6 px-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#47668A] dark:bg-[#5E81AC] flex items-center justify-center text-[#ECEFF4]">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base tracking-tight text-[#0F172A] dark:text-[#ECEFF4] leading-tight">
                LocalShear
              </h1>
              <p className="text-[11px] text-[#475569] dark:text-[#D8DEE9]/75">
                LAN Transfer & Sync
              </p>
            </div>
          </div>

          <button
            onClick={onToggleTheme}
            title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="p-2 rounded-lg text-[#475569] hover:text-[#0F172A] dark:text-[#D8DEE9] dark:hover:text-[#ECEFF4] hover:bg-[#E2E8F0] dark:hover:bg-[#2B303C] transition-colors cursor-pointer"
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
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[#47668A] dark:bg-[#5E81AC] text-[#FFFFFF] dark:text-[#ECEFF4]"
                    : "text-[#475569] dark:text-[#D8DEE9] hover:bg-[#E2E8F0] dark:hover:bg-[#2B303C] hover:text-[#0F172A] dark:hover:text-[#ECEFF4]"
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
                        ? "bg-[#FFFFFF]/20 text-[#FFFFFF]"
                        : "bg-[#FFFFFF] dark:bg-[#2B303C] text-[#0F172A] dark:text-[#ECEFF4] border border-[#E2E8F0] dark:border-[#2B303C]"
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
        <div className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#1F242D] border border-[#E2E8F0] dark:border-[#2B303C] transition-colors duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#0F172A] dark:text-[#ECEFF4]">
              Clipboard Sync
            </span>
            <button
              onClick={onToggleClipboardSync}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                clipboardSyncEnabled
                  ? "bg-[#47668A] dark:bg-[#5E81AC]"
                  : "bg-[#E2E8F0] dark:bg-[#2B303C]"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#FFFFFF] transition-transform ${
                  clipboardSyncEnabled ? "translate-x-4.5" : "translate-x-1"
                }`}
              />
            </button>
          </div>
          <p className="text-[11px] text-[#475569] dark:text-[#D8DEE9]/75 mt-1">
            {clipboardSyncEnabled ? "Syncing with paired devices" : "Paused"}
          </p>
        </div>

        {identity && (
          <div className="p-3 rounded-xl bg-[#FFFFFF] dark:bg-[#1F242D] border border-[#E2E8F0] dark:border-[#2B303C] transition-colors duration-200">
            <div className="flex items-center gap-2 text-[#0F172A] dark:text-[#ECEFF4]">
              <Laptop className="w-4 h-4 text-[#47668A] dark:text-[#5E81AC] shrink-0" />
              <span className="text-xs font-semibold truncate">
                {identity.device_name}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#475569] dark:text-[#D8DEE9]/75">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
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
