import { useEffect, useState } from "react";
import {
  Check,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  Hourglass,
  Lock,
  LockOpen,
} from "lucide-react";
import type { AppLang } from "../types";
import {
  getActivePhoneGuardRequirements,
  getInstantCodeInfo,
  setAfterUnlock,
  setAppCodeFormat,
  unlockSmartGuardState,
  verifyAgreedPersonalCode,
  verifyBiometricUnlock,
  verifyPatternLock,
  type AccountProfile,
  type AfterUnlockBehavior,
  type AppCodeFormat,
  type SmartGuardState,
} from "../utils/smartGuardPin";
import { PatternLockPad } from "./PatternLockPad";
import { TriangleSlider } from "./TriangleSlider";

interface PhoneGuardPanelProps {
  lang: AppLang;
  guard: SmartGuardState;
  profile: AccountProfile;
  mode: "lock" | "preview";
  onUnlocked: () => void;
  onAfterUnlockChange?: (next: AfterUnlockBehavior) => void;
  onRequestAfterUnlockChange?: (next: AfterUnlockBehavior) => void;
}

export function PhoneGuardPanel({
  lang,
  guard,
  profile,
  mode,
  onUnlocked,
  onAfterUnlockChange,
  onRequestAfterUnlockChange,
}: PhoneGuardPanelProps) {
  const isFr = lang === "fr";
  const reqs = getActivePhoneGuardRequirements(guard, profile);

  const [phoneInput, setPhoneInput] = useState("");
  const [postalInput, setPostalInput] = useState("");
  const [instantInput, setInstantInput] = useState("");
  const [personalInput, setPersonalInput] = useState("");
  const [showPersonal, setShowPersonal] = useState(false);
  const [localFormat, setLocalFormat] = useState<AppCodeFormat>(
    guard.appCodeFormat
  );
  const [sliderDone, setSliderDone] = useState(false);
  const [patternError, setPatternError] = useState(false);
  const [error, setError] = useState("");
  const [bioMsg, setBioMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [instantInfo, setInstantInfo] = useState(() =>
    getInstantCodeInfo(guard.instantCodeSeconds)
  );

  useEffect(() => {
    setLocalFormat(guard.appCodeFormat);
  }, [guard.appCodeFormat]);

  useEffect(() => {
    const tick = () => {
      setInstantInfo(getInstantCodeInfo(guard.instantCodeSeconds));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [guard.instantCodeSeconds]);

  const isSeniorMode = guard.protectionMode === "senior";
  const hasPattern = Boolean(guard.patternHash && guard.patternSalt);

  const showPhone =
    !isSeniorMode && (mode === "preview" ? guard.checks.phoneLast3 : reqs.needsPhoneLast3);
  const showPostal =
    !isSeniorMode && (mode === "preview" ? guard.checks.postalCode : reqs.needsPostalCode);
  const showInstant = !isSeniorMode && reqs.needsInstantCode;
  const showPersonalField =
    !isSeniorMode &&
    (mode === "preview" ? guard.checks.personalCode : reqs.needsPersonalCode);
  const showSlider = reqs.needsSlider;

  const validateAndUnlock = async (viaSlider = false) => {
    setError("");
    setBioMsg("");

    if (!isSeniorMode) {
      if (reqs.needsPhoneLast3) {
        const cleaned = phoneInput.replace(/\D/g, "");
        if (cleaned !== reqs.expectedPhoneLast3) {
          setError(
            isFr
              ? "Les 3 derniers chiffres du téléphone sont incorrects."
              : "آخر 3 أرقام من الهاتف غير صحيحة."
          );
          return false;
        }
      }

      if (reqs.needsPostalCode) {
        if (
          postalInput.trim().toLowerCase() !==
          reqs.expectedPostalCode.trim().toLowerCase()
        ) {
          setError(
            isFr
              ? "Le code postal est incorrect."
              : "الرمز البريدي غير صحيح."
          );
          return false;
        }
      }

      if (reqs.needsInstantCode) {
        const current = getInstantCodeInfo(guard.instantCodeSeconds);
        if (instantInput.replace(/\D/g, "") !== current.code) {
          setError(
            isFr
              ? `Code instantané incorrect (${current.code}).`
              : `الرمز اللحظي غير صحيح (${current.code}).`
          );
          return false;
        }
      }

      if (reqs.needsPersonalCode) {
        const cleaned = personalInput.replace(/\D/g, "");
        if (!cleaned) {
          setError(
            isFr
              ? "Saisissez votre code personnel."
              : "أدخل رمزك الشخصي أولاً."
          );
          return false;
        }
        setBusy(true);
        const ok = await verifyAgreedPersonalCode(cleaned, localFormat);
        setBusy(false);
        if (!ok) {
          setError(
            isFr
              ? "Code personnel incorrect."
              : "الرمز الشخصي غير صحيح."
          );
          return false;
        }
      }
    }

    if (reqs.needsSlider && !viaSlider && !sliderDone) {
      setError(
        isFr
          ? "Glissez le triangle jusqu'à l'autre."
          : "اسحب المثلث حتى يوضع فوق الآخر."
      );
      return false;
    }

    if (mode === "lock") {
      unlockSmartGuardState();
    }
    onUnlocked();
    return true;
  };

  const handlePatternComplete = async (pattern: number[]) => {
    setError("");
    setBioMsg("");
    if (pattern.length < 4) {
      setPatternError(true);
      setError(
        isFr
          ? "Reliez au moins 4 points."
          : "اربط 4 نقاط على الأقل في الرسم الخطي."
      );
      window.setTimeout(() => setPatternError(false), 500);
      return;
    }
    if (!hasPattern) {
      setError(
        isFr
          ? "Aucun schéma enregistré : définissez-le dans les réglages ou votre profil."
          : "لم يتم حفظ كود سيما (الرسم الخطي) بعد: أضفه من الإعدادات أو صفحتك الشخصية."
      );
      return;
    }
    setBusy(true);
    const ok = await verifyPatternLock(pattern);
    setBusy(false);
    if (ok) {
      if (mode === "lock") {
        unlockSmartGuardState();
      }
      onUnlocked();
    } else {
      setPatternError(true);
      setError(
        isFr ? "Schéma incorrect. Réessayez." : "الرسم الخطي غير صحيح. حاول مجدداً."
      );
      window.setTimeout(() => setPatternError(false), 500);
    }
  };

  const handleSliderComplete = async () => {
    setSliderDone(true);
    const ok = await validateAndUnlock(true);
    if (!ok) {
      window.setTimeout(() => setSliderDone(false), 350);
    }
  };

  const handleBiometric = async () => {
    setError("");
    setBioMsg("");
    const result = await verifyBiometricUnlock();
    if (result.ok) {
      onUnlocked();
      return;
    }
    if (result.reason === "not_registered") {
      setBioMsg(
        isFr
          ? "Empreinte non associée : activez-la dans votre profil."
          : "البصمة غير مربوطة بعد: فعّلها من صفحتك الشخصية."
      );
    } else if (result.reason === "unsupported") {
      setBioMsg(
        isFr
          ? "Biométrie non disponible sur ce navigateur."
          : "البصمة غير مدعومة في هذا المتصفح."
      );
    } else {
      setBioMsg(
        isFr
          ? "Vérification biométrique annulée."
          : "تم إلغاء التحقق بالبصمة."
      );
    }
  };

  const handleAfterUnlock = (next: AfterUnlockBehavior) => {
    if (next === guard.afterUnlock) return;
    if (onRequestAfterUnlockChange) {
      onRequestAfterUnlockChange(next);
      return;
    }
    setAfterUnlock(next);
    onAfterUnlockChange?.(next);
  };

  const prefixChar = localFormat === "at_hash" ? "@" : "#";
  const suffixChar = localFormat === "at_hash" ? "#" : "@";
  const phoneReady =
    !showPhone ||
    !reqs.expectedPhoneLast3 ||
    phoneInput.replace(/\D/g, "") === reqs.expectedPhoneLast3;
  const postalReady =
    !showPostal ||
    !reqs.expectedPostalCode ||
    postalInput.trim().toLowerCase() === reqs.expectedPostalCode.toLowerCase();
  const instantReady =
    !showInstant || instantInput.replace(/\D/g, "") === instantInfo.code;

  return (
    <div
      dir={isFr ? "ltr" : "rtl"}
      className="rounded-3xl bg-slate-950 text-white p-4 sm:p-5 space-y-4 border border-slate-800"
    >
      {/* SENIOR MODE: Real 3x3 Pattern Lock (كود سيما) */}
      {isSeniorMode && (
        <div className="space-y-2.5">
          <div className="text-center space-y-0.5">
            <p className="text-xs font-bold text-emerald-300">
              {isFr
                ? "Mode Seniors · Schéma de déverrouillage"
                : "نظام الكبار · الرسم الخطي (كود سيما)"}
            </p>
            <p className="text-[11px] text-slate-400">
              {hasPattern
                ? isFr
                  ? "Reliez les points pour déverrouiller"
                  : "ارسم الخط على النقاط لفتح القفل"
                : isFr
                  ? "Définissez votre schéma dans les réglages ou le profil"
                  : "قم بحفظ الرسم الخطي أولاً من الإعدادات أو صفحتك الشخصية"}
            </p>
          </div>
          <PatternLockPad
            dark
            disabled={busy}
            errorFlash={patternError}
            onComplete={(pattern) => void handlePatternComplete(pattern)}
          />
          {!hasPattern && mode === "lock" && (
            <button
              type="button"
              onClick={() => {
                unlockSmartGuardState();
                onUnlocked();
              }}
              className="w-full h-11 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LockOpen className="w-4 h-4" />
              <span>
                {isFr
                  ? "Ouvrir maintenant (définir le schéma ensuite)"
                  : "فتح الآن (وإعداد كود سيما بعد الدخول)"}
              </span>
            </button>
          )}
        </div>
      )}

      {/* JUNIOR / APP CODE MODE: Phone last 3 + Postal Code */}
      {(showPhone || showPostal) && (
        <div className="grid grid-cols-2 gap-3">
          {showPhone && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 leading-tight min-h-[28px] flex items-end">
                {isFr
                  ? "3 derniers chiffres du téléphone"
                  : "آخر 3 أرقام من الهاتف"}
              </label>
              <div
                className={`relative rounded-xl border bg-slate-900/90 transition-colors ${
                  phoneInput && phoneReady
                    ? "border-emerald-500/70"
                    : "border-slate-700/80 focus-within:border-emerald-400"
                }`}
              >
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  dir="ltr"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value.replace(/\D/g, "").slice(0, 3));
                    setError("");
                  }}
                  placeholder={reqs.expectedPhoneLast3 ? "• • •" : "—"}
                  className="w-full px-3 py-3 text-center text-sm font-mono tracking-[0.3em] bg-transparent text-white placeholder:text-slate-500 focus:outline-none"
                />
                {phoneInput && phoneReady && reqs.expectedPhoneLast3 && (
                  <Check className="w-3.5 h-3.5 text-emerald-400 absolute top-1/2 -translate-y-1/2 right-2" />
                )}
              </div>
            </div>
          )}

          {showPostal && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 leading-tight min-h-[28px] flex items-end">
                {isFr ? "Code postal" : "الرمز البريدي"}
              </label>
              <div
                className={`relative rounded-xl border bg-slate-900/90 transition-colors ${
                  postalInput && postalReady
                    ? "border-emerald-500/70"
                    : "border-slate-700/80 focus-within:border-emerald-400"
                }`}
              >
                <input
                  type="text"
                  inputMode="text"
                  maxLength={12}
                  dir="ltr"
                  value={postalInput}
                  onChange={(e) => {
                    setPostalInput(e.target.value.slice(0, 12));
                    setError("");
                  }}
                  placeholder={reqs.expectedPostalCode ? "•••••" : "—"}
                  className="w-full px-3 py-3 text-center text-sm font-mono tracking-wider bg-transparent text-white placeholder:text-slate-500 focus:outline-none"
                />
                {postalInput && postalReady && reqs.expectedPostalCode && (
                  <Check className="w-3.5 h-3.5 text-emerald-400 absolute top-1/2 -translate-y-1/2 right-2" />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Instant 3-Digit Rotating Code */}
      {showInstant && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-slate-300">
              {isFr ? "Code instantané" : "الكود اللحظي"}
            </span>
            <div
              dir="ltr"
              className="h-[46px] rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 flex items-center justify-between gap-2"
            >
              <span className="text-base font-bold font-mono tracking-[0.2em] text-emerald-400">
                {instantInfo.code}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-400 shrink-0">
                <Hourglass className="w-3 h-3" />
                <span>{instantInfo.remainingSeconds}s</span>
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-300">
              {isFr ? "Code instantané" : "أدخل الكود اللحظي"}
            </label>
            <div
              className={`relative rounded-xl border bg-slate-900/90 transition-colors ${
                instantInput && instantReady
                  ? "border-emerald-500/70"
                  : "border-slate-700/80 focus-within:border-emerald-400"
              }`}
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                dir="ltr"
                value={instantInput}
                onChange={(e) => {
                  setInstantInput(e.target.value.replace(/\D/g, "").slice(0, 3));
                  setError("");
                }}
                placeholder="• • •"
                className="w-full h-[46px] px-3 text-center text-sm font-mono tracking-[0.3em] bg-transparent text-white placeholder:text-slate-500 focus:outline-none"
              />
              {instantInput && instantReady && (
                <Check className="w-3.5 h-3.5 text-emerald-400 absolute top-1/2 -translate-y-1/2 right-2" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Personal App Code (@/# + 4–6 digits) */}
      {showPersonalField && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-300">
              {isFr
                ? "Code app (4 ou 6 chiffres + @/#)"
                : "كود التطبيق (4 أو 6 أرقام + @/#)"}
            </span>
            {!guard.appCodeHash && (
              <span className="text-[10px] text-amber-300">
                {isFr ? "Non défini dans le profil" : "غير محدد بعد"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2" dir="ltr">
            <button
              type="button"
              onClick={() => {
                setLocalFormat("at_hash");
                if (mode === "preview") setAppCodeFormat("at_hash");
              }}
              className={`h-11 rounded-xl text-sm font-mono font-bold transition-colors ${
                localFormat === "at_hash"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
              }`}
            >
              @ •••• #
            </button>
            <button
              type="button"
              onClick={() => {
                setLocalFormat("hash_at");
                if (mode === "preview") setAppCodeFormat("hash_at");
              }}
              className={`h-11 rounded-xl text-sm font-mono font-bold transition-colors ${
                localFormat === "hash_at"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
              }`}
            >
              # •••• @
            </button>
          </div>

          <div
            dir="ltr"
            className="flex items-center h-12 rounded-xl bg-slate-900/90 border border-slate-700/80 focus-within:border-emerald-400 overflow-hidden"
          >
            <span className="px-3.5 text-sm font-bold font-mono text-amber-400 border-r border-slate-800">
              {prefixChar}
            </span>
            <input
              type={showPersonal ? "text" : "password"}
              inputMode="numeric"
              maxLength={6}
              value={personalInput}
              onChange={(e) => {
                setPersonalInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError("");
              }}
              placeholder="• • • •"
              className="flex-1 px-3 text-center text-sm font-mono tracking-[0.35em] bg-transparent text-white placeholder:text-slate-500 focus:outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => setShowPersonal((v) => !v)}
              aria-label={isFr ? "Afficher/Masquer" : "إظهار/إخفاء"}
              className="px-2.5 text-slate-400 hover:text-white"
            >
              {showPersonal ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
            <span className="px-3.5 text-sm font-bold font-mono text-amber-400 border-l border-slate-800">
              {suffixChar}
            </span>
          </div>
        </div>
      )}

      {/* After unlock preference */}
      <div className="space-y-2">
        <span className="block text-[11px] font-semibold text-slate-300">
          {isFr ? "Après ouverture du verrou" : "بعد فتح القفل"}
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleAfterUnlock("keep_open")}
            className={`h-11 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              guard.afterUnlock === "keep_open"
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
            }`}
          >
            <LockOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isFr ? "Garder ouvert" : "مفتوح"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleAfterUnlock("auto_10m")}
            className={`h-11 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              guard.afterUnlock === "auto_10m"
                ? "bg-emerald-600 text-white"
                : "bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800"
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isFr ? "Ouvert 10 min" : "مفتوح لوقت (10 د)"}
            </span>
          </button>
        </div>
      </div>

      {/* Error / Bio feedback */}
      {error && (
        <div className="px-3 py-2 rounded-xl bg-red-500/15 border border-red-400/40 text-xs text-red-200 text-center">
          {error}
        </div>
      )}
      {bioMsg && (
        <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200 text-center">
          {bioMsg}
        </div>
      )}

      {/* Draggable Triangle Slider (for Junior / Senior when enabled) */}
      {!isSeniorMode && showSlider && (
        <TriangleSlider
          label={
            isFr
              ? "Glissez le triangle sur l'autre"
              : "حرّك المثلث فوق الآخر"
          }
          completedLabel={isFr ? "Vérifié !" : "تم التحقق!"}
          completed={sliderDone}
          disabled={busy}
          onComplete={() => void handleSliderComplete()}
        />
      )}

      {!isSeniorMode && !showSlider && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void validateAndUnlock(false)}
          className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Lock className="w-4 h-4" />
          <span>{isFr ? "Déverrouiller" : "فتح القفل"}</span>
        </button>
      )}

      {/* Biometric Quick Unlock */}
      <button
        type="button"
        onClick={() => void handleBiometric()}
        className="w-full h-12 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-emerald-500/35 text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
      >
        <Fingerprint className="w-4 h-4" />
        <span>
          {isFr
            ? "Déverrouillage rapide par empreinte"
            : "فتح سريع بالبصمة"}
        </span>
      </button>
    </div>
  );
}
