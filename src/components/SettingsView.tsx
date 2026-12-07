import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Save, Shield } from "lucide-react";
import { AppSettings, DeviceIdentity } from "../types";

interface SettingsViewProps {
  settings: AppSettings;
  identity: DeviceIdentity | null;
  onSaveSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export function SettingsView({
  settings,
  identity,
  onSaveSettings,
}: SettingsViewProps) {
  const [deviceName, setDeviceName] = useState(settings.device_name);
  const [downloadDir, setDownloadDir] = useState(settings.download_dir);
  const [autoAccept, setAutoAccept] = useState(settings.auto_accept_paired);
  const [clipSync, setClipSync] = useState(settings.clipboard_sync_enabled);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDeviceName(settings.device_name);
    setDownloadDir(settings.download_dir);
    setAutoAccept(settings.auto_accept_paired);
    setClipSync(settings.clipboard_sync_enabled);
  }, [settings]);

  const handleBrowseFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      setDownloadDir(selected);
    }
  };

  const handleSave = async () => {
    await onSaveSettings({
      device_name: deviceName,
      download_dir: downloadDir,
      auto_accept_paired: autoAccept,
      clipboard_sync_enabled: clipSync,
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold text-[#0F172A] dark:text-[#ECEFF4]">
          Settings
        </h2>
        <p className="text-sm text-[#475569] dark:text-[#D8DEE9]">
          Configure device identity, storage path, and security preferences.
        </p>
      </div>

      <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-6 space-y-5 transition-colors duration-200">
        <div>
          <label className="block text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] mb-1.5">
            Device Name
          </label>
          <input
            type="text"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#F1F5F9] dark:bg-[#161920] text-sm text-[#0F172A] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#47668A] dark:focus:ring-[#5E81AC]"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] mb-1.5">
            Default Download Folder
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={downloadDir}
              onChange={(e) => setDownloadDir(e.target.value)}
              className="flex-1 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#F1F5F9] dark:bg-[#161920] text-sm text-[#0F172A] dark:text-[#ECEFF4] font-mono focus:outline-none focus:ring-2 focus:ring-[#47668A] dark:focus:ring-[#5E81AC]"
            />
            <button
              onClick={handleBrowseFolder}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E2E8F0] dark:border-[#2B303C] hover:bg-[#F1F5F9] dark:hover:bg-[#2B303C] text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4] cursor-pointer transition-colors"
            >
              <FolderOpen className="w-4 h-4" />
              Browse
            </button>
          </div>
        </div>

        <div className="pt-2 space-y-4 border-t border-[#E2E8F0] dark:border-[#2B303C]">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4]">
                Auto-accept from paired devices
              </p>
              <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/75">
                Skip confirmation prompt when receiving files from trusted peers.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoAccept}
              onChange={(e) => setAutoAccept(e.target.checked)}
              className="w-4 h-4 accent-[#47668A] dark:accent-[#5E81AC] rounded"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#0F172A] dark:text-[#ECEFF4]">
                Real-time Clipboard Sync
              </p>
              <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/75">
                Sync text and images over WSS with paired devices.
              </p>
            </div>
            <input
              type="checkbox"
              checked={clipSync}
              onChange={(e) => setClipSync(e.target.checked)}
              className="w-4 h-4 accent-[#47668A] dark:accent-[#5E81AC] rounded"
            />
          </label>
        </div>

        <div className="pt-2 flex items-center justify-between">
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#47668A] hover:bg-[#385270] dark:bg-[#5E81AC] dark:hover:bg-[#4B6E96] text-[#FFFFFF] dark:text-[#ECEFF4] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Settings
          </button>
          {savedToast && (
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
              Settings saved!
            </span>
          )}
        </div>
      </div>

      {identity && (
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#2B303C] bg-[#FFFFFF] dark:bg-[#1F242D] p-5 space-y-2 transition-colors duration-200">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-[#ECEFF4]">
            <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            TLS Identity
          </div>
          <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 font-mono break-all">
            Fingerprint (SHA-256): {identity.fingerprint}
          </p>
          <p className="text-xs text-[#475569] dark:text-[#D8DEE9]/80 font-mono">
            Device ID: {identity.device_id} · HTTPS Port: {identity.port}
          </p>
        </div>
      )}
    </div>
  );
}
