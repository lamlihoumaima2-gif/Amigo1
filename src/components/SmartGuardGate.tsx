import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Delete, KeyRound, Lock, ShieldAlert } from "lucide-react";
import type { AppLang } from "../types";
import {
  SMART_GUARD_CHANGE_EVENT,
  disableSmartGuard,
  getSmartGuardLastActivity,
  haversineDistanceKm,
  loadAccountProfile,
  loadSmartGuardState,
  lockSmartGuard,
  touchSmartGuardActivity,
  verifySmartGuardPin,
  type AccountProfile,
} from "../utils/smartGuardPin";
import { PhoneGuardPanel } from "./PhoneGuardPanel";

interface SmartGuardGateProps {
  lang: AppLang;
  appName: string;
  userName?: string;
  userPhone?: string;
  postalCode?: string;
  postalAddress?: string;
  children: ReactNode;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;

export function SmartGuardGate({
  lang,
  appName,
  userName,
  userPhone,
  postalCode,
  postalAddress,
  children,
}: SmartGuardGateProps) {
  const isFr = lang === "fr";
  const [guardState, setGuardState] = useState(() => loadSmartGuardState());
  const [unlockTab, setUnlockTab] = useState<"phone_guard" | "pin_qr">(
    "phone_guard"
  );
  const [pin, setPin] = useState("");
  const [altCode, setAltCode] = useState("");
  const [error, setError] = useState("");
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = loadSmartGuardState();
      setGuardState(next);
      setPin("");
      setAltCode("");
      setError("");
      if (
        next.protectionMode === "off" &&
        (next.pinHash || next.qrLockEnabled)
      ) {
        setUnlockTab("pin_qr");
      } else {
        setUnlockTab("phone_guard");
      }
    };
    window.addEventListener(SMART_GUARD_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SMART_GUARD_CHANGE_EVENT, sync);
  }, []);

  // Real 10-minute inactivity auto-lock engine (persisted across tab reloads)
  useEffect(() => {
    if (
      !guardState.enabled ||
      guardState.locked ||
      guardState.afterUnlock !== "auto_10m"
    ) {
      return;
    }

    const checkTimeout = () => {
      const latest = loadSmartGuardState();
      if (!latest.enabled || latest.locked || latest.afterUnlock !== "auto_10m") {
        return;
      }
      const elapsed = Date.now() - getSmartGuardLastActivity();
      if (elapsed >= TEN_MINUTES_MS) {
        lockSmartGuard();
      }
    };

    const markActive = () => {
      touchSmartGuardActivity();
    };

    checkTimeout();
    const timer = window.setInterval(checkTimeout, 15000);
    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("visibilitychange", checkTimeout);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("visibilitychange", checkTimeout);
    };
  }, [guardState.enabled, guardState.locked, guardState.afterUnlock]);

  // GPS safe zone check when returning to the app
  useEffect(() => {
    if (
      !guardState.enabled ||
      guardState.locked ||
      !guardState.gpsEnabled ||
      guardState.gpsLat === null ||
      guardState.gpsLng === null ||
      !navigator.geolocation
    ) {
      return;
    }

    const checkGps = () => {
      if (document.visibilityState !== "visible") return;
      const latest = loadSmartGuardState();
      if (
        !latest.enabled ||
        latest.locked ||
        !latest.gpsEnabled ||
        latest.gpsLat === null ||
        latest.gpsLng === null
      ) {
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const distKm = haversineDistanceKm(
            latest.gpsLat!,
            latest.gpsLng!,
            pos.coords.latitude,
            pos.coords.longitude
          );
          if (distKm > latest.gpsRadiusKm) {
            lockSmartGuard();
          }
        },
        () => {
          // Non-blocking if permission denied/offline
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
      );
    };

    window.addEventListener("visibilitychange", checkGps);
    return () => window.removeEventListener("visibilitychange", checkGps);
  }, [
    guardState.enabled,
    guardState.locked,
    guardState.gpsEnabled,
    guardState.gpsLat,
    guardState.gpsLng,
    guardState.gpsRadiusKm,
  ]);

  if (!guardState.enabled || !guardState.locked) {
    return <>{children}</>;
  }

  const stored = loadAccountProfile();
  const effectiveProfile: AccountProfile = {
    ...stored,
    fullName: userName || stored.fullName,
    phone: userPhone ?? stored.phone,
    postalCode: postalCode ?? stored.postalCode,
    postalAddress: postalAddress ?? stored.postalAddress,
  };

  const hasPin = Boolean(guardState.pinHash && guardState.salt);
  const hasQr = Boolean(guardState.qrLockEnabled && guardState.qrAccessCode);
  const showPinQrTab = hasPin || hasQr;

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
      } else if (next.length === 4) {
        setError(
          isFr
            ? "Code PIN incorrect. Réessayez."
            : "رمز PIN غير صحيح. حاول مرة أخرى."
        );
        setTimeout(() => setPin(""), 250);
      }
    }
  };

  const handleManualUnlock = async () => {
    if (!pin) return;
    const ok = await verifySmartGuardPin(pin);
    if (ok) {
      setPin("");
      setError("");
      setGuardState(loadSmartGuardState());
    } else {
      setError(isFr ? "Code incorrect." : "الرمز غير صحيح.");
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
      setError(isFr ? "Code d'accès invalide." : "رمز الدخول غير صالح.");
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
  const modeLabel =
    guardState.protectionMode === "junior"
      ? isFr
        ? "Mode Junior"
        : "وضع الشباب"
      : guardState.protectionMode === "senior"
        ? isFr
          ? "Mode Senior"
          : "وضع الكبار"
        : guardState.protectionMode === "app_code"
          ? isFr
            ? "Code App"
            : "رمز التطبيق"
          : isFr
            ? "Verrouillage actif"
            : "القفل مفعّل";

  return (
    <div
      dir={isFr ? "ltr" : "rtl"}
      className="min-h-dvh w-full bg-slate-900 text-white flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700/80 rounded-3xl p-4 sm:p-5 space-y-4 shadow-2xl my-auto">
        <div className="text-center space-y-1.5">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-emerald-600/25 text-emerald-300 flex items-center justify-center border border-emerald-500/30">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-base font-bold tracking-tight">
            {appName} · {isFr ? "Garde du téléphone" : "حارس الهاتف"}
          </h1>
          <p className="text-xs text-slate-300">
            {effectiveProfile.fullName
              ? `${effectiveProfile.fullName} · ${modeLabel}`
              : modeLabel}
          </p>
        </div>

        {showPinQrTab && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-800 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setUnlockTab("phone_guard");
                setError("");
              }}
              className={`py-2 rounded-lg transition-colors ${
                unlockTab === "phone_guard"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {isFr ? "Garde" : "الحارس"}
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlockTab("pin_qr");
                setError("");
              }}
              className={`py-2 rounded-lg transition-colors ${
                unlockTab === "pin_qr"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {hasPin && hasQr ? "PIN / QR" : hasPin ? "PIN" : "QR"}
            </button>
          </div>
        )}

        {unlockTab === "phone_guard" ? (
          <PhoneGuardPanel
            lang={lang}
            guard={guardState}
            profile={effectiveProfile}
            mode="lock"
            onUnlocked={() => setGuardState(loadSmartGuardState())}
          />
        ) : hasPin ? (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-3 py-1" dir="ltr">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                    idx < pin.length
                      ? "bg-emerald-400 border-emerald-400"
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
                  className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-lg font-semibold font-mono transition-colors"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handleManualUnlock()}
                className="h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold transition-colors"
              >
                {isFr ? "OK" : "تأكيد"}
              </button>
              <button
                type="button"
                onClick={() => void handleDigit("0")}
                className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-lg font-semibold font-mono transition-colors"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => {
                  setPin((prev) => prev.slice(0, -1));
                  setError("");
                }}
                aria-label={isFr ? "Effacer" : "مسح"}
                className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center transition-colors"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </div>
        ) : (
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
                placeholder="AMG-XXXX-XXXX-XXXX"
                className="w-full ps-9 pe-3 py-3 text-sm font-mono bg-slate-800 border border-slate-600 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 text-center"
              />
            </div>
            {error && <p className="text-center text-xs text-red-300">{error}</p>}
            <button
              type="submit"
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors"
            >
              {isFr ? "Déverrouiller" : "فتح القفل"}
            </button>
          </form>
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
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-700 space-y-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                {isFr
                  ? "Désactiver la protection locale sur ce navigateur ?"
                  : "هل تريد إلغاء الحماية المحلية على هذا المتصفح؟"}
              </p>
            </div>
            {(effectiveProfile.phone || effectiveProfile.postalAddress) && (
              <p className="text-[11px] text-slate-400">
                {[effectiveProfile.phone, effectiveProfile.postalAddress]
                  .filter(Boolean)
                  .join(" · ")}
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
