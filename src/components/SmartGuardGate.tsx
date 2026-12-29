import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Delete, KeyRound, Lock, ShieldAlert } from "lucide-react";
import type { AppLang } from "../types";
import {
  SMART_GUARD_CHANGE_EVENT,
  disableSmartGuard,
  loadSmartGuardState,
  verifySmartGuardPin,
} from "../utils/smartGuardPin";

interface SmartGuardGateProps {
  lang: AppLang;
  appName: string;
  userName?: string;
  userPhone?: string;
  postalAddress?: string;
  children: ReactNode;
}

export function SmartGuardGate({
  lang,
  appName,
  userName,
  userPhone,
  postalAddress,
  children,
}: SmartGuardGateProps) {
  const isFr = lang === "fr";
  const [guardState, setGuardState] = useState(() => loadSmartGuardState());
  const [pin, setPin] = useState("");
  const [altCode, setAltCode] = useState("");
  const [useAltInput, setUseAltInput] = useState(false);
  const [error, setError] = useState("");
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = loadSmartGuardState();
      setGuardState(next);
      setPin("");
      setAltCode("");
      setError("");
      setUseAltInput(!next.pinHash && Boolean(next.appCodeHash || next.qrLockEnabled));
    };
    window.addEventListener(SMART_GUARD_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SMART_GUARD_CHANGE_EVENT, sync);
  }, []);

  if (!guardState.enabled || !guardState.locked) {
    return <>{children}</>;
  }

  const handleDigit = async (digit: string) => {
    if (pin.length >= 6) return;
    const next = pin + digit;
    setPin(next);
    setError("");

    if (next.length === 4 || next.length === 6) {
      const ok = await verifySmartGuardPin(next);
      if (ok) {
        setPin("");
        setError("");
        setGuardState(loadSmartGuardState());
      } else if (next.length === 4 && !guardState.appCodeHash) {
        setError(
          isFr
            ? "Code PIN incorrect. Réessayez."
            : "رمز PIN غير صحيح. حاول مرة أخرى."
        );
        setTimeout(() => setPin(""), 250);
      }
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError("");
  };

  const handleManualUnlock = async () => {
    if (!pin) return;
    const ok = await verifySmartGuardPin(pin);
    if (ok) {
      setPin("");
      setError("");
      setGuardState(loadSmartGuardState());
    } else {
      setError(
        isFr
          ? "Code incorrect. Réessayez."
          : "الرمز غير صحيح. حاول مرة أخرى."
      );
      setPin("");
    }
  };

  const handleAltSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!altCode.trim()) return;
    const ok = await verifySmartGuardPin(altCode);
    if (ok) {
      setAltCode("");
      setError("");
      setGuardState(loadSmartGuardState());
    } else {
      setError(
        isFr
          ? "Code d'accès invalide."
          : "رمز الدخول غير صالح."
      );
    }
  };

  const handleDisablePin = () => {
    disableSmartGuard();
    setShowResetConfirm(false);
    setPin("");
    setAltCode("");
    setError("");
  };

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const hasAlt = Boolean(guardState.appCodeHash || guardState.qrLockEnabled);

  return (
    <div
      dir={isFr ? "ltr" : "rtl"}
      className="min-h-dvh w-full bg-slate-900 text-white flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-slate-800 border border-slate-700 rounded-2xl p-6 space-y-5 shadow-xl">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold tracking-tight">
            {appName} · Smart Guard
          </h1>
          <p className="text-xs text-slate-300">
            {userName
              ? isFr
                ? `Bonjour ${userName}, déverrouillez votre espace`
                : `مرحباً ${userName}، افتح قفل حسابك`
              : isFr
                ? "Saisissez votre code pour déverrouiller"
                : "أدخل الرمز لفتح التطبيق"}
          </p>
        </div>

        {hasAlt && guardState.pinHash && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900/60 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setUseAltInput(false);
                setError("");
              }}
              className={`py-2 rounded-lg transition-colors ${
                !useAltInput
                  ? "bg-teal-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setUseAltInput(true);
                setError("");
              }}
              className={`py-2 rounded-lg transition-colors ${
                useAltInput
                  ? "bg-teal-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {isFr ? "Code App / QR" : "رمز / QR"}
            </button>
          </div>
        )}

        {useAltInput ? (
          <form onSubmit={(e) => void handleAltSubmit(e)} className="space-y-3">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={altCode}
                onChange={(e) => {
                  setAltCode(e.target.value);
                  setError("");
                }}
                dir="ltr"
                placeholder={isFr ? "@1234# ou AMG-..." : "@1234# أو AMG-..."}
                className="w-full ps-9 pe-3 py-3 text-sm font-mono bg-slate-900/80 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-center"
              />
            </div>
            {error && <p className="text-center text-xs text-red-300">{error}</p>}
            <button
              type="submit"
              className="w-full py-3 bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold rounded-xl transition-colors"
            >
              {isFr ? "Déverrouiller" : "فتح القفل"}
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-center justify-center gap-3 py-1" dir="ltr">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                    idx < pin.length
                      ? "bg-teal-400 border-teal-400"
                      : "border-slate-500 bg-transparent"
                  }`}
                />
              ))}
            </div>

            {error && <p className="text-center text-xs text-red-300">{error}</p>}

            <div className="grid grid-cols-3 gap-2.5" dir="ltr">
              {digits.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => void handleDigit(d)}
                  className="h-12 rounded-xl bg-slate-700/80 hover:bg-slate-600 text-lg font-semibold font-mono transition-colors"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handleManualUnlock()}
                className="h-12 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-semibold transition-colors"
              >
                {isFr ? "OK" : "تأكيد"}
              </button>
              <button
                type="button"
                onClick={() => void handleDigit("0")}
                className="h-12 rounded-xl bg-slate-700/80 hover:bg-slate-600 text-lg font-semibold font-mono transition-colors"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                aria-label={isFr ? "Effacer" : "مسح"}
                className="h-12 rounded-xl bg-slate-700/80 hover:bg-slate-600 flex items-center justify-center transition-colors"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </>
        )}

        {!showResetConfirm ? (
          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            className="w-full text-center text-xs text-slate-400 hover:text-slate-200 underline transition-colors"
          >
            {isFr ? "Code oublié ?" : "هل نسيت الرمز؟"}
          </button>
        ) : (
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-700 space-y-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                {isFr
                  ? "Désactiver la protection locale sur ce navigateur ?"
                  : "هل تريد إلغاء الحماية المحلية على هذا المتصفح؟"}
              </p>
            </div>
            {(userPhone || postalAddress) && (
              <p className="text-[11px] text-slate-400">
                {[userPhone, postalAddress].filter(Boolean).join(" · ")}
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDisablePin}
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium"
              >
                {isFr ? "Désactiver" : "إلغاء القفل"}
              </button>
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="flex-1 py-2 bg-slate-700 hover:bg-slate-600 text-slate-100 rounded-lg font-medium"
              >
                {isFr ? "Annuler" : "تراجع"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
