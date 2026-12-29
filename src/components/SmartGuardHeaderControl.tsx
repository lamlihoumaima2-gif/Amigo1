import { useEffect, useState } from "react";
import { Lock, Shield, ShieldCheck, ShieldOff, X } from "lucide-react";
import type { AppLang } from "../types";
import {
  SMART_GUARD_CHANGE_EVENT,
  hasConfiguredProtection,
  loadSmartGuardState,
  lockSmartGuard,
  setSmartGuardActive,
} from "../utils/smartGuardPin";

interface SmartGuardHeaderControlProps {
  lang: AppLang;
  appName: string;
  align?: "start" | "end";
}

export function SmartGuardHeaderControl({
  lang,
  appName,
  align = "end",
}: SmartGuardHeaderControlProps) {
  const isFr = lang === "fr";
  const [guardState, setGuardState] = useState(() => loadSmartGuardState());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sync = () => setGuardState(loadSmartGuardState());
    window.addEventListener(SMART_GUARD_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SMART_GUARD_CHANGE_EVENT, sync);
  }, []);

  const configured = hasConfiguredProtection(guardState);
  const isActive = guardState.enabled && configured;

  const statusLabel = isActive
    ? isFr
      ? "Verrou actif"
      : "القفل مفعّل"
    : configured
      ? isFr
        ? "Verrou désactivé"
        : "القفل متوقف"
      : isFr
        ? "Inactif"
        : "غير مفعّل";

  return (
    <div
      className={`flex items-center gap-1.5 ${
        align === "start" ? "justify-start" : "justify-end"
      }`}
    >
      {isActive && (
        <button
          type="button"
          onClick={lockSmartGuard}
          title={isFr ? "Verrouiller l'écran" : "قفل الشاشة"}
          aria-label={isFr ? "Verrouiller l'écran" : "قفل الشاشة"}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-50 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors min-h-[36px] whitespace-nowrap shrink-0"
        >
          <Lock className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">
            {isFr ? "Verrouiller" : "قفل"}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => setOpen(true)}
        title={statusLabel}
        aria-label={statusLabel}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-50 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors min-h-[36px] whitespace-nowrap shrink-0"
      >
        {isActive ? (
          <ShieldCheck className="w-3.5 h-3.5" />
        ) : configured ? (
          <ShieldOff className="w-3.5 h-3.5" />
        ) : (
          <Shield className="w-3.5 h-3.5" />
        )}
        <span className="hidden lg:inline">{statusLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            dir={isFr ? "ltr" : "rtl"}
            className="w-full max-w-xs bg-white text-slate-900 border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isActive ? (
                  <ShieldCheck className="w-5 h-5 text-teal-700" />
                ) : (
                  <ShieldOff className="w-5 h-5 text-slate-400" />
                )}
                <h2 className="text-sm font-bold">{appName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isFr ? "Fermer" : "إغلاق"}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-center">
              <p className="text-xs text-slate-500">
                {isFr ? "État du verrouillage" : "حالة القفل"}
              </p>
              <p
                className={`text-sm font-bold ${
                  isActive ? "text-teal-700" : "text-slate-700"
                }`}
              >
                {statusLabel}
              </p>
              {guardState.locked && (
                <p className="text-[11px] text-amber-700">
                  {isFr ? "Écran verrouillé" : "الشاشة مقفلة"}
                </p>
              )}
            </div>

            {configured ? (
              <div className="space-y-2.5">
                {isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      lockSmartGuard();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-xl transition-colors min-h-[44px]"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {isFr ? "Verrouiller l'écran" : "قفل الشاشة الآن"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSmartGuardActive(!isActive);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium rounded-xl transition-colors min-h-[44px] border ${
                    isActive
                      ? "bg-white border-red-200 text-red-700 hover:bg-red-50"
                      : "bg-teal-700 border-teal-700 text-white hover:bg-teal-800"
                  }`}
                >
                  {isActive ? (
                    <>
                      <ShieldOff className="w-4 h-4" />
                      <span>
                        {isFr ? "Désactiver le verrou" : "تعطيل القفل"}
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {isFr ? "Activer le verrou" : "تفعيل القفل"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 text-center leading-relaxed">
                {isFr
                  ? "Aucun verrou configuré. Gérez vos codes dans votre espace personnel."
                  : "لا يوجد قفل مفعّل حالياً. تتم إدارة الرموز من داخل صفحتك الشخصية."}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
