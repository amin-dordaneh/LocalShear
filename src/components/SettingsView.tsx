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
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          Settings
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configure device identity, storage path, and security preferences.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-6 space-y-5">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Device Name
          </label>
          <input
            type="text"
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Default Download Folder
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={downloadDir}
              onChange={(e) => setDownloadDir(e.target.value)}
              className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              onClick={handleBrowseFolder}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              Browse
            </button>
          </div>
        </div>

        <div className="pt-2 space-y-4 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Auto-accept from paired devices
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Skip confirmation prompt when receiving files from trusted peers.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoAccept}
              onChange={(e) => setAutoAccept(e.target.checked)}
              className="w-4 h-4 accent-indigo-600 rounded"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Real-time Clipboard Sync
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sync text and images over WSS with paired devices.
              </p>
            </div>
            <input
              type="checkbox"
              checked={clipSync}
              onChange={(e) => setClipSync(e.target.checked)}
              className="w-4 h-4 accent-indigo-600 rounded"
            />
          </label>
        </div>

        <div className="pt-2 flex items-center justify-between">
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Settings
          </button>
          {savedToast && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Settings saved!
            </span>
          )}
        </div>
      </div>

      {identity && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
            <Shield className="w-4 h-4 text-emerald-500" />
            TLS Identity
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono break-all">
            Fingerprint (SHA-256): {identity.fingerprint}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            Device ID: {identity.device_id} · HTTPS Port: {identity.port}
          </p>
        </div>
      )}
    </div>
  );
}
