import { useState } from "react";
import { Check, Download, Globe, LogOut, Moon, PictureInPicture2, Sun, Trash2, X } from "lucide-react";
import type {
  ActiveBrainState,
  AppCopy,
  AppLang,
  BrainPreference,
  SystemKeysStatus,
} from "../types";
import type { AppThemeConfig, ThemeAccentId } from "../utils/appTheme";
import { ActiveBrainStatusCard } from "./ActiveBrainStatusCard";
import { PWAInstallButton } from "./PWAInstallButton";

const SWATCH_BUTTONS: Array<{
  id: Exclude<ThemeAccentId, "custom">;
  bgClass: string;
  labelAr: string;
  labelFr: string;
}> = [
  { id: "blue", bgClass: "bg-[#1d4ed8]", labelAr: "أزرق", labelFr: "Bleu" },
  { id: "emerald", bgClass: "bg-[#047857]", labelAr: "أخضر", labelFr: "Vert" },
  { id: "teal", bgClass: "bg-[#0f766e]", labelAr: "فيروزي", labelFr: "Turquoise" },
  { id: "violet", bgClass: "bg-[#6d28d9]", labelAr: "بنفسجي", labelFr: "Violet" },
  { id: "indigo", bgClass: "bg-[#4338ca]", labelAr: "نيلي", labelFr: "Indigo" },
  { id: "rose", bgClass: "bg-[#be123c]", labelAr: "قرمزي", labelFr: "Rose" },
  { id: "amber", bgClass: "bg-[#b45309]", labelAr: "ذهبي", labelFr: "Ambre" },
  { id: "slate", bgClass: "bg-[#334155]", labelAr: "رمادي", labelFr: "Ardoise" },
];

interface SettingsModalProps {
  open: boolean;
  lang: AppLang;
  copy: AppCopy;
  theme: AppThemeConfig;
  onChangeTheme: (next: AppThemeConfig) => void;
  userEmail: string;
  activeBrain: ActiveBrainState | null;
  keysStatus: SystemKeysStatus | null;
  keysStatusLoading: boolean;
  brainPreference: BrainPreference;
  onChangeBrainPreference: (next: BrainPreference) => void;
  onRefreshKeysStatus: () => void;
  onSignOut: () => void;
  onClose: () => void;
  onToggleLang: () => void;
  onExportBackup: () => void;
  onClearChat: () => void;
  floatingEnabled: boolean;
  onToggleFloating: () => void;
  onOpenFloatingWindow: () => void;
}

export function SettingsModal({
  open,
  lang,
  copy,
  theme,
  onChangeTheme,
  userEmail,
  activeBrain,
  keysStatus,
  keysStatusLoading,
  brainPreference,
  onChangeBrainPreference,
  onRefreshKeysStatus,
  onSignOut,
  onClose,
  onToggleLang,
  onExportBackup,
  onClearChat,
  floatingEnabled,
  onToggleFloating,
  onOpenFloatingWindow,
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
          brainPreference={brainPreference}
          onChangeBrainPreference={onChangeBrainPreference}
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

          <div className="py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-800">
                {copy.settingsTheme}
              </span>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onChangeTheme({ ...theme, mode: "light" })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    theme.mode === "light"
                      ? "bg-blue-700 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{copy.themeLight}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTheme({ ...theme, mode: "dark" })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    theme.mode === "dark"
                      ? "bg-blue-700 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{copy.themeDark}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {SWATCH_BUTTONS.map((sw) => {
                const selected = theme.accent === sw.id;
                const label = lang === "fr" ? sw.labelFr : sw.labelAr;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() =>
                      onChangeTheme({ accent: sw.id, mode: theme.mode })
                    }
                    aria-label={label}
                    title={label}
                    className={`w-8 h-8 rounded-full ${sw.bgClass} text-white flex items-center justify-center transition-transform ${
                      selected
                        ? "ring-2 ring-offset-2 ring-slate-900 scale-105"
                        : "opacity-85 hover:opacity-100"
                    }`}
                  >
                    {selected && <Check className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
          </div>

          <PWAInstallButton lang={lang} variant="row" />

          <div className="py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800">
                  {lang === "fr"
                    ? "AMIGO1 flottant"
                    : "AMIGO1 العائم فوق الشاشة"}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === "fr"
                    ? "Bulle mobile déplaçable + fenêtre flottante (PiP) quand le navigateur le permet."
                    : "فقاعة عائمة يمكن سحبها داخل التطبيق + نافذة عائمة (PiP) فوق الشاشة."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={floatingEnabled}
                onClick={onToggleFloating}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  floatingEnabled ? "bg-blue-700" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    floatingEnabled
                      ? lang === "fr"
                        ? "translate-x-6"
                        : "-translate-x-6"
                      : lang === "fr"
                        ? "translate-x-1"
                        : "-translate-x-1"
                  }`}
                />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFloatingWindow();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg min-h-[38px]"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
              <span>
                {lang === "fr"
                  ? "Ouvrir en fenêtre flottante / Guide téléphone"
                  : "فتح كنافذة عائمة / طريقة الهاتف"}
              </span>
            </button>
          </div>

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
