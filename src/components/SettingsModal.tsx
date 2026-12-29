import { useState } from "react";
import { Download, Globe, LogOut, Trash2, X } from "lucide-react";
import type {
  ActiveBrainState,
  AppCopy,
  AppLang,
  SystemKeysStatus,
} from "../types";
import { ActiveBrainStatusCard } from "./ActiveBrainStatusCard";
import { PWAInstallButton } from "./PWAInstallButton";

interface SettingsModalProps {
  open: boolean;
  lang: AppLang;
  copy: AppCopy;
  userEmail: string;
  activeBrain: ActiveBrainState | null;
  keysStatus: SystemKeysStatus | null;
  keysStatusLoading: boolean;
  onRefreshKeysStatus: () => void;
  onSignOut: () => void;
  onClose: () => void;
  onToggleLang: () => void;
  onExportBackup: () => void;
  onClearChat: () => void;
}

export function SettingsModal({
  open,
  lang,
  copy,
  userEmail,
  activeBrain,
  keysStatus,
  keysStatusLoading,
  onRefreshKeysStatus,
  onSignOut,
  onClose,
  onToggleLang,
  onExportBackup,
  onClearChat,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onClick={() => {
        setConfirmClear(false);
        onClose();
      }}
    >
      <div
        dir={lang === "fr" ? "ltr" : "rtl"}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-white text-slate-900 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {copy.settingsTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {copy.settingsSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.close}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ActiveBrainStatusCard
          lang={lang}
          activeBrain={activeBrain}
          status={keysStatus}
          loading={keysStatusLoading}
          onRefresh={onRefreshKeysStatus}
        />

        <div className="divide-y divide-slate-100">
          <div className="py-3.5 flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-slate-800">
              {copy.settingsLanguage}
            </span>
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors min-h-[40px]"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "Français" : "العربية"}</span>
            </button>
          </div>

          <PWAInstallButton lang={lang} variant="row" />

          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">
                {copy.settingsBackup}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {copy.settingsBackupDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0 min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
          </div>

          <div className="py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800">
                  {copy.settingsClearChat}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {copy.settingsClearChatDesc}
                </p>
              </div>
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg shrink-0 min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{copy.delete}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onClearChat();
                      setConfirmClear(false);
                      onClose();
                    }}
                    className="px-3 py-2 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg min-h-[40px]"
                  >
                    {lang === "fr" ? "Confirmer" : "تأكيد"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg min-h-[40px]"
                  >
                    {copy.cancel}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-slate-500">{copy.settingsAccount}</p>
              <p className="text-sm font-medium text-slate-800 truncate">
                {userEmail || "—"}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0 min-h-[40px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{copy.settingsSignOut}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
