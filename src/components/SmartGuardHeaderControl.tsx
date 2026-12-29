import { useEffect, useState } from "react";
import {
  ChevronLeft,
  Clock,
  Fingerprint,
  Lock,
  LockOpen,
  MapPin,
  Shield,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  X,
} from "lucide-react";
import type { AppLang } from "../types";
import {
  SMART_GUARD_CHANGE_EVENT,
  clearPatternLock,
  disableGpsZone,
  getAutoLockRemainingMs,
  hasAgreedPersonalCode,
  hasConfiguredProtection,
  loadAccountProfile,
  loadSmartGuardState,
  lockSmartGuard,
  setAfterUnlock,
  setGpsRadius,
  setGpsZone,
  setInstantCodeSeconds,
  setPatternLock,
  setPhoneGuardCheck,
  setProtectionMode,
  setSmartGuardActive,
  triggerOpenProfileModal,
  type AccountProfile,
  type InstantCodeWindow,
  type PhoneGuardChecks,
} from "../utils/smartGuardPin";
import { AuthCodeConfirmModal } from "./AuthCodeConfirmModal";
import { PatternLockPad } from "./PatternLockPad";
import { PhoneGuardPanel } from "./PhoneGuardPanel";

interface SmartGuardHeaderControlProps {
  lang: AppLang;
  appName: string;
  align?: "start" | "end";
  profile?: AccountProfile;
  onSaveProfile?: (next: AccountProfile) => void;
}

type GuardModalView = "intro" | "panel" | "config" | "pattern_setup";

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function SmartGuardHeaderControl({
  lang,
  appName,
  align = "end",
  profile,
  onSaveProfile,
}: SmartGuardHeaderControlProps) {
  const isFr = lang === "fr";
  const [guardState, setGuardState] = useState(() => loadSmartGuardState());
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<GuardModalView>("intro");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [postalDraft, setPostalDraft] = useState("");
  const [gpsRadiusDraft, setGpsRadiusDraft] = useState(2);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(() =>
    getAutoLockRemainingMs(loadSmartGuardState())
  );
  const [pendingAction, setPendingAction] = useState<{
    desc: string;
    run: () => void;
  } | null>(null);
  const [patternDraft, setPatternDraft] = useState<number[] | null>(null);
  const [patternError, setPatternError] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    const sync = () => {
      const next = loadSmartGuardState();
      setGuardState(next);
      setGpsRadiusDraft(next.gpsRadiusKm || 2);
      setRemainingMs(getAutoLockRemainingMs(next));
    };
    window.addEventListener(SMART_GUARD_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SMART_GUARD_CHANGE_EVENT, sync);
  }, []);

  // Live 1-second timer for header "مفتوح لوقت (MM:SS)"
  useEffect(() => {
    if (
      !guardState.enabled ||
      guardState.locked ||
      guardState.afterUnlock !== "auto_10m"
    ) {
      setRemainingMs(null);
      return;
    }
    const tick = () => {
      const latest = loadSmartGuardState();
      setRemainingMs(getAutoLockRemainingMs(latest));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [guardState.enabled, guardState.locked, guardState.afterUnlock]);

  const currentProfile = profile ?? loadAccountProfile();

  const openModal = () => {
    const latestGuard = loadSmartGuardState();
    const latestProf = profile ?? loadAccountProfile();
    setGuardState(latestGuard);
    setPhoneDraft(latestProf.phone || "");
    setPostalDraft(latestProf.postalCode || "");
    setGpsRadiusDraft(latestGuard.gpsRadiusKm || 2);
    setPatternDraft(null);
    setFeedback(null);
    setView(latestGuard.enabled ? "panel" : "intro");
    setOpen(true);
  };

  const flash = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3000);
  };

  /** Require the agreed Personal Code from Profile before ANY state/mode change */
  const requireAuthThenRun = (desc: string, run: () => void) => {
    const latest = loadSmartGuardState();
    if (!hasAgreedPersonalCode(latest)) {
      run();
      return;
    }
    setPendingAction({ desc, run });
  };

  const saveContactData = () => {
    if (!onSaveProfile) return;
    const latestProf = profile ?? loadAccountProfile();
    onSaveProfile({
      ...latestProf,
      phone: phoneDraft.trim(),
      postalCode: postalDraft.trim(),
    });
    flash(
      "ok",
      isFr ? "Données de protection enregistrées." : "تم حفظ بيانات الحماية."
    );
  };

  const handleActivateGuard = () => {
    requireAuthThenRun(
      isFr
        ? "Entrez votre code personnel pour activer le garde."
        : "أدخل الرمز الشخصي لتفعيل حارس الهاتف.",
      () => {
        setSmartGuardActive(true);
        setGuardState(loadSmartGuardState());
        setView("panel");
      }
    );
  };

  const handleDisableGuard = () => {
    requireAuthThenRun(
      isFr
        ? "Entrez votre code personnel pour désactiver le garde."
        : "أدخل الرمز الشخصي لتعطيل حارس الهاتف.",
      () => {
        setSmartGuardActive(false);
        setGuardState(loadSmartGuardState());
        setOpen(false);
      }
    );
  };

  const handleFixGps = () => {
    if (!navigator.geolocation) {
      flash(
        "err",
        isFr
          ? "La géolocalisation n'est pas disponible."
          : "تحديد الموقع غير متوفر."
      );
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsZone(pos.coords.latitude, pos.coords.longitude, gpsRadiusDraft);
        setGpsBusy(false);
        flash(
          "ok",
          isFr
            ? `Zone GPS sûre fixée (${gpsRadiusDraft < 1 ? `${Math.round(gpsRadiusDraft * 1000)} m` : `${gpsRadiusDraft} km`}).`
            : `تم تثبيت منطقة GPS (${gpsRadiusDraft < 1 ? `${Math.round(gpsRadiusDraft * 1000)} م` : `${gpsRadiusDraft} كم`}).`
        );
      },
      () => {
        setGpsBusy(false);
        flash(
          "err",
          isFr
            ? "Impossible d'obtenir votre position GPS."
            : "تعذّر الحصول على موقع GPS الحالي."
        );
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handlePatternSetupStep = async (pattern: number[]) => {
    if (pattern.length < 4) {
      setPatternError(true);
      flash(
        "err",
        isFr ? "Reliez au moins 4 points." : "اربط 4 نقاط على الأقل."
      );
      window.setTimeout(() => setPatternError(false), 450);
      return;
    }
    if (!patternDraft) {
      setPatternDraft(pattern);
      flash(
        "ok",
        isFr
          ? "Dessinez le même schéma une 2e fois pour confirmer."
          : "ارسم نفس الخط مرة ثانية للتأكيد."
      );
      return;
    }
    if (patternDraft.join("-") !== pattern.join("-")) {
      setPatternError(true);
      setPatternDraft(null);
      flash(
        "err",
        isFr
          ? "Les deux schémas ne correspondent pas. Recommencez."
          : "الرسم غير مطابق. أعد المحاولة."
      );
      window.setTimeout(() => setPatternError(false), 450);
      return;
    }
    await setPatternLock(pattern);
    setProtectionMode("senior");
    setPatternDraft(null);
    flash(
      "ok",
      isFr
        ? "Schéma (mode seniors) enregistré et activé."
        : "تم حفظ كود سيما (نظام الكبار) وتفعيله."
    );
    setView("config");
  };

  const configured = hasConfiguredProtection(guardState);
  const isActive = guardState.enabled && configured;
  const isTimedOpen = isActive && guardState.afterUnlock === "auto_10m";

  // Exact header status text: معطّل / مفتوح / مفتوح لوقت
  const statusShortLabel = !isActive
    ? isFr
      ? "Désactivé"
      : "معطّل"
    : isTimedOpen
      ? remainingMs !== null
        ? isFr
          ? `Ouvert ${formatCountdown(remainingMs)}`
          : `مفتوح ${formatCountdown(remainingMs)}`
        : isFr
          ? "Ouvert 10m"
          : "مفتوح لوقت"
      : isFr
        ? "Ouvert"
        : "مفتوح";

  const modeSubtitle = isActive
    ? guardState.protectionMode === "junior"
      ? isFr
        ? "Actif · Mode jeunes"
        : "مفعّل · الوضع الشبابي"
      : guardState.protectionMode === "senior"
        ? isFr
          ? "Actif · Mode seniors (schéma)"
          : "مفعّل · نظام الكبار (سيما)"
        : guardState.protectionMode === "app_code"
          ? isFr
            ? "Actif · Code App"
            : "مفعّل · كود التطبيق"
          : isFr
            ? "Actif"
            : "مفعّل"
    : isFr
      ? "Optionnel · Désactivé"
      : "اختياري · معطّل";

  const checkRows: Array<{
    key: keyof PhoneGuardChecks;
    ar: string;
    fr: string;
  }> = [
    { key: "postalCode", fr: "Code postal", ar: "رقم البريد" },
    {
      key: "phoneLast3",
      fr: "3 derniers chiffres téléphone",
      ar: "آخر 3 أرقام من الهاتف",
    },
    {
      key: "instantCode",
      fr: "Code instantané (3 chiffres)",
      ar: "الكود اللحظي (3 أرقام)",
    },
    {
      key: "personalCode",
      fr: "Code app (4 ou 6 chiffres)",
      ar: "كود التطبيق (4 أو 6 أرقام)",
    },
    {
      key: "triangleSlider",
      fr: "Glisser le triangle sur l'autre",
      ar: "تحريك المثلث فوق الآخر",
    },
  ];

  const radiusOptions = [
    { value: 0.5, label: "500 m" },
    { value: 2, label: "2 km" },
    { value: 10, label: "10 km" },
  ];

  const windowOptions: InstantCodeWindow[] = [30, 40, 50];

  const liveProfileForPanel: AccountProfile = {
    ...currentProfile,
    phone: phoneDraft || currentProfile.phone,
    postalCode: postalDraft || currentProfile.postalCode,
  };

  return (
    <div
      className={`flex items-center gap-1 sm:gap-1.5 ${
        align === "start" ? "justify-start" : "justify-end"
      }`}
    >
      {/* Status Badge Button (معطّل / مفتوح / مفتوح لوقت + countdown) */}
      <button
        type="button"
        onClick={openModal}
        title={statusShortLabel}
        aria-label={statusShortLabel}
        className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[10px] sm:text-[11px] font-semibold rounded-lg transition-colors min-h-[34px] sm:min-h-[36px] whitespace-nowrap shrink-0 border ${
          !isActive
            ? "text-blue-50 hover:text-white bg-white/10 hover:bg-white/20 border-white/20"
            : isTimedOpen
              ? "bg-amber-400/25 border-amber-200/70 text-white hover:bg-amber-400/35"
              : "bg-emerald-500/30 border-emerald-300/70 text-white hover:bg-emerald-500/40"
        }`}
      >
        {isActive ? (
          isTimedOpen ? (
            <Clock className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          )
        ) : configured ? (
          <ShieldOff className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Shield className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="font-mono tabular-nums">{statusShortLabel}</span>
      </button>

      {/* Dedicated Lock Screen Button right next to status */}
      <button
        type="button"
        onClick={() => {
          if (!isActive) {
            openModal();
            return;
          }
          if (guardState.protectionMode === "senior" && !guardState.patternHash) {
            openModal();
            setPatternDraft(null);
            setView("pattern_setup");
            return;
          }
          lockSmartGuard();
        }}
        title={isFr ? "Verrouiller l'écran" : "قفل الشاشة"}
        aria-label={isFr ? "Verrouiller l'écran" : "قفل الشاشة"}
        className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[10px] sm:text-[11px] font-semibold rounded-lg transition-colors min-h-[34px] sm:min-h-[36px] min-w-[34px] justify-center whitespace-nowrap shrink-0 border ${
          isActive
            ? "bg-white/20 hover:bg-white/30 border-white/40 text-white"
            : "bg-white/10 hover:bg-white/15 border-white/15 text-blue-100/80"
        }`}
      >
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">
          {isFr ? "Verrouiller" : "قفل الشاشة"}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            dir={isFr ? "ltr" : "rtl"}
            className="w-full max-w-sm max-h-[92dvh] overflow-y-auto bg-white text-slate-900 rounded-3xl p-4 sm:p-5 space-y-4 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {view !== "intro" && (
                  <button
                    type="button"
                    onClick={() =>
                      setView(
                        view === "pattern_setup"
                          ? "config"
                          : view === "config"
                            ? "panel"
                            : "intro"
                      )
                    }
                    aria-label={isFr ? "Retour" : "رجوع"}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0"
                  >
                    <ChevronLeft
                      className={`w-4 h-4 ${isFr ? "" : "rotate-180"}`}
                    />
                  </button>
                )}
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 leading-tight truncate">
                    {isFr ? "Garde du téléphone" : "حارس الهاتف"}
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    {modeSubtitle} · {appName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isFr ? "Fermer" : "إغلاق"}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {feedback && (
              <div
                className={`px-3 py-2 rounded-xl text-xs font-medium border ${
                  feedback.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                {feedback.text}
              </div>
            )}

            {/* VIEW 1: Intro Choice */}
            {view === "intro" && (
              <div className="space-y-4 pt-1">
                <p className="text-base font-bold text-slate-900 leading-snug">
                  {isFr
                    ? "Souhaitez-vous activer la protection du téléphone ?"
                    : "هل تريد تفعيل حماية الهاتف؟"}
                </p>

                <button
                  type="button"
                  onClick={handleActivateGuard}
                  className="w-full p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-3.5 text-start transition-colors shadow-sm"
                >
                  <ShieldCheck className="w-6 h-6 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold">
                      {isFr ? "Activer le garde" : "تفعيل الحارس"}
                    </p>
                    <p className="text-xs text-emerald-50/90 leading-snug">
                      {isFr
                        ? "Configurer le verrouillage et la vérification"
                        : "إعداد القفل والتحقق من الرموز"}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleDisableGuard}
                  className="w-full p-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 flex items-center gap-3.5 text-start transition-colors"
                >
                  <LockOpen className="w-6 h-6 text-slate-500 shrink-0" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold">
                      {isFr
                        ? "Ne pas utiliser le garde"
                        : "عدم استخدام الحارس"}
                    </p>
                    <p className="text-xs text-slate-500 leading-snug">
                      {isFr
                        ? "Garder l'application libre sans verrouillage"
                        : "إبقاء التطبيق مفتوحاً بدون قفل"}
                    </p>
                  </div>
                </button>
              </div>
            )}

            {/* VIEW 2: Dark Live Phone Guard Panel */}
            {view === "panel" && (
              <div className="space-y-3">
                <PhoneGuardPanel
                  lang={lang}
                  guard={guardState}
                  profile={liveProfileForPanel}
                  mode="preview"
                  onRequestAfterUnlockChange={(next) =>
                    requireAuthThenRun(
                      isFr
                        ? "Entrez votre code personnel pour changer le mode de verrouillage."
                        : "أدخل الرمز الشخصي لتغيير حالة القفل.",
                      () => setAfterUnlock(next)
                    )
                  }
                  onUnlocked={() => {
                    flash(
                      "ok",
                      isFr
                        ? "Vérification réussie ! Le garde fonctionne bien."
                        : "تم التحقق بنجاح! الحارس يعمل بشكل سليم."
                    );
                  }}
                />

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setView("config")}
                    className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors"
                  >
                    {isFr ? "Réglages" : "الإعدادات"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDisableGuard}
                    className="h-11 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold transition-colors"
                  >
                    {isFr ? "Désactiver" : "تعطيل"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (guardState.protectionMode === "senior" && !guardState.patternHash) {
                        setPatternDraft(null);
                        setView("pattern_setup");
                        return;
                      }
                      setSmartGuardActive(true);
                      setOpen(false);
                      lockSmartGuard();
                    }}
                    className="h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isFr ? "Verrouiller" : "قفل الآن"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* VIEW 3: Pattern Lock Setup (كود سيما لنظام الكبار) */}
            {view === "pattern_setup" && (
              <div className="space-y-3">
                <div className="text-center space-y-1">
                  <h3 className="text-sm font-bold text-slate-900">
                    {isFr
                      ? patternDraft
                        ? "Confirmez votre schéma"
                        : "Dessinez votre nouveau schéma"
                      : patternDraft
                        ? "أكّد الرسم الخطي (ارسمه مرة ثانية)"
                        : "ارسم كود سيما الجديد (4 نقاط على الأقل)"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isFr
                      ? "Utilisé pour déverrouiller en Mode Seniors."
                      : "يُستخدم لفتح الشاشة في نظام الكبار."}
                  </p>
                </div>
                <PatternLockPad
                  dark={false}
                  errorFlash={patternError}
                  onComplete={(pattern) => void handlePatternSetupStep(pattern)}
                />
                {guardState.patternHash && (
                  <button
                    type="button"
                    onClick={() =>
                      requireAuthThenRun(
                        isFr
                          ? "Entrez votre code personnel pour supprimer le schéma."
                          : "أدخل الرمز الشخصي لإزالة الرسم الخطي.",
                        () => {
                          clearPatternLock();
                          setPatternDraft(null);
                          flash(
                            "ok",
                            isFr ? "Schéma supprimé." : "تمت إزالة كود سيما."
                          );
                          setView("config");
                        }
                      )
                    }
                    className="w-full py-2 text-xs font-semibold text-red-600 hover:underline"
                  >
                    {isFr ? "Supprimer le schéma actuel" : "إزالة الرسم الحالي"}
                  </button>
                )}
              </div>
            )}

            {/* VIEW 4: Full Configuration */}
            {view === "config" && (
              <div className="space-y-4">
                {/* Auto-lock vs Keep open (gated by Personal Code) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (guardState.afterUnlock === "auto_10m") return;
                      requireAuthThenRun(
                        isFr
                          ? "Entrez votre code personnel pour passer en mode 10 min."
                          : "أدخل الرمز الشخصي للتحويل إلى مفتوح لوقت (10 د).",
                        () => setAfterUnlock("auto_10m")
                      );
                    }}
                    className={`p-3 rounded-2xl border text-start space-y-1 transition-colors ${
                      guardState.afterUnlock === "auto_10m"
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                    <p className="text-xs font-bold leading-snug">
                      {isFr ? "Ouvert pour 10 min" : "مفتوح لوقت (10 د)"}
                    </p>
                    <p
                      className={`text-[11px] leading-snug ${
                        guardState.afterUnlock === "auto_10m"
                          ? "text-emerald-50"
                          : "text-slate-500"
                      }`}
                    >
                      {isFr ? "Verrouillage auto" : "قفل تلقائي بعد انتهاء الوقت"}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (guardState.afterUnlock === "keep_open") return;
                      requireAuthThenRun(
                        isFr
                          ? "Entrez votre code personnel pour garder ouvert."
                          : "أدخل الرمز الشخصي لإبقاء التطبيق مفتوحاً.",
                        () => setAfterUnlock("keep_open")
                      );
                    }}
                    className={`p-3 rounded-2xl border text-start space-y-1 transition-colors ${
                      guardState.afterUnlock === "keep_open"
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <LockOpen className="w-4 h-4" />
                    <p className="text-xs font-bold leading-snug">
                      {isFr ? "Garder ouvert" : "مفتوح باستمرار"}
                    </p>
                    <p
                      className={`text-[11px] leading-snug ${
                        guardState.afterUnlock === "keep_open"
                          ? "text-emerald-50"
                          : "text-slate-500"
                      }`}
                    >
                      {isFr ? "Reste ouvert" : "لا يقفل تلقائياً"}
                    </p>
                  </button>
                </div>

                {/* Protection Data Card */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    {isFr
                      ? "Complétez vos données de protection"
                      : "أكمل بيانات الحماية"}
                  </h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        {isFr ? "Numéro de téléphone" : "رقم الهاتف"}
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        onBlur={saveContactData}
                        placeholder="06..."
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">
                        {isFr ? "Code postal" : "الرمز البريدي"}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={postalDraft}
                        onChange={(e) => setPostalDraft(e.target.value)}
                        onBlur={saveContactData}
                        placeholder="78130"
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  {/* Personal Code Profile Link */}
                  <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        {isFr
                          ? "Code personnel (4 ou 6 chiffres + @ #)"
                          : "الرمز الشخصي (4 أو 6 أرقام + @ #)"}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-emerald-700">
                      {guardState.appCodeHash
                        ? isFr
                          ? "Code personnel enregistré (protège tout changement d'état)."
                          : "الرمز محفوظ ويحمي أي تعديل بين حالات القفل."
                        : isFr
                          ? "Définissez un code pour verrouiller tout changement d'état."
                          : "عيّن رمزاً في صفحتك الشخصية لحماية تغيير حالات القفل."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        saveContactData();
                        setOpen(false);
                        triggerOpenProfileModal();
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {isFr
                          ? "Modifier mon code dans le profil"
                          : "تعديل رمزي في الصفحة الشخصية"}
                      </span>
                    </button>
                  </div>

                  {/* Instant Code Duration */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600">
                      {isFr
                        ? "Durée du code instantané"
                        : "مدة تجديد الكود اللحظي"}
                    </p>
                    <div className="grid grid-cols-3 gap-2" dir="ltr">
                      {windowOptions.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setInstantCodeSeconds(sec)}
                          className={`py-2 rounded-xl text-xs font-bold font-mono transition-colors ${
                            guardState.instantCodeSeconds === sec
                              ? "bg-emerald-600 text-white"
                              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Required Checks for Junior Mode (Oui / Non, gated) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {isFr
                        ? "Codes du mode jeunes (Oui / Non)"
                        : "عناصر الكود الشبابي (نعم / لا)"}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {isFr
                        ? "Protégé par votre code personnel"
                        : "كل تعديل يطلب رمزك الشخصي"}
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {checkRows.map((row) => {
                      const val = guardState.checks[row.key];
                      return (
                        <div
                          key={row.key}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-slate-800 leading-snug">
                            {isFr ? row.fr : row.ar}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (val) return;
                                requireAuthThenRun(
                                  isFr
                                    ? "Code requis pour modifier cette vérification."
                                    : "أدخل رمزك الشخصي لتفعيل هذا الشرط.",
                                  () => setPhoneGuardCheck(row.key, true)
                                );
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors min-w-[44px] ${
                                val
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              {isFr ? "Oui" : "نعم"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!val) return;
                                requireAuthThenRun(
                                  isFr
                                    ? "Code requis pour désactiver cette vérification."
                                    : "أدخل رمزك الشخصي لإيقاف هذا الشرط.",
                                  () => setPhoneGuardCheck(row.key, false)
                                );
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors min-w-[44px] ${
                                !val
                                  ? "bg-slate-800 text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              {isFr ? "Non" : "لا"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* GPS Safe Zone */}
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <MapPin className="w-4 h-4 text-emerald-700" />
                      <span>
                        {guardState.gpsEnabled
                          ? isFr
                            ? `Zone GPS active (${guardState.gpsRadiusKm < 1 ? `${Math.round(guardState.gpsRadiusKm * 1000)} m` : `${guardState.gpsRadiusKm} km`})`
                            : "منطقة GPS مفعّلة"
                          : isFr
                            ? "Zone GPS désactivée"
                            : "منطقة GPS غير مفعّلة"}
                      </span>
                    </span>
                    {guardState.gpsEnabled && (
                      <button
                        type="button"
                        onClick={() => disableGpsZone()}
                        className="text-[11px] font-medium text-red-600 hover:underline"
                      >
                        {isFr ? "Retirer" : "إلغاء"}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2" dir="ltr">
                    {radiusOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setGpsRadiusDraft(opt.value);
                          setGpsRadius(opt.value);
                        }}
                        className={`py-2 rounded-xl text-xs font-bold transition-colors ${
                          gpsRadiusDraft === opt.value
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={gpsBusy}
                    onClick={handleFixGps}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold transition-colors"
                  >
                    {gpsBusy
                      ? isFr
                        ? "Localisation..."
                        : "جارٍ التحديد..."
                      : isFr
                        ? "Fixer la zone GPS sûre"
                        : "تثبيت منطقة GPS الآمنة"}
                  </button>
                </div>

                {/* Quick Mode Switchers (Mode jeunes / Mode seniors with Pattern Lock) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      requireAuthThenRun(
                        isFr
                          ? "Entrez votre code personnel pour activer le mode jeunes."
                          : "أدخل رمزك الشخصي لتفعيل الوضع الشبابي.",
                        () => {
                          setProtectionMode("junior");
                          flash(
                            "ok",
                            isFr
                              ? "Mode jeunes activé (5 vérifications + 10 min)."
                              : "تم تفعيل الوضع الشبابي (5 خطوات + 10 د)."
                          );
                        }
                      )
                    }
                    className={`p-3.5 rounded-2xl text-white text-start space-y-1.5 transition-colors border-2 ${
                      guardState.protectionMode === "junior"
                        ? "bg-emerald-700 border-emerald-900"
                        : "bg-emerald-600 hover:bg-emerald-700 border-transparent"
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5" />
                    <p className="text-sm font-bold">
                      {isFr ? "Mode jeunes" : "الوضع الشبابي"}
                    </p>
                    <p className="text-[11px] text-emerald-50/90 leading-snug">
                      {isFr
                        ? "Postal + Tél + Instant + Code + Triangle"
                        : "البريد + الهاتف + اللحظي + الكود + المثلث"}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      requireAuthThenRun(
                        isFr
                          ? "Entrez votre code personnel pour activer le mode seniors (schéma)."
                          : "أدخل رمزك الشخصي لتفعيل نظام الكبار (كود سيما).",
                        () => {
                          const latest = loadSmartGuardState();
                          if (!latest.patternHash) {
                            setPatternDraft(null);
                            setView("pattern_setup");
                          } else {
                            setProtectionMode("senior");
                            flash(
                              "ok",
                              isFr
                                ? "Mode seniors (schéma) activé."
                                : "تم تفعيل نظام الكبار (كود سيما)."
                            );
                          }
                        }
                      )
                    }
                    className={`p-3.5 rounded-2xl text-white text-start space-y-1.5 transition-colors border-2 ${
                      guardState.protectionMode === "senior"
                        ? "bg-emerald-700 border-emerald-900"
                        : "bg-emerald-600 hover:bg-emerald-700 border-transparent"
                    }`}
                  >
                    <Fingerprint className="w-5 h-5" />
                    <p className="text-sm font-bold">
                      {isFr ? "Mode seniors" : "نظام الكبار"}
                    </p>
                    <p className="text-[11px] text-emerald-50/90 leading-snug">
                      {isFr
                        ? "Schéma linéaire (dessin) + empreinte"
                        : "الرسم الخطي للشاشة (كود سيما)"}
                    </p>
                  </button>
                </div>

                {/* Direct button to edit Senior Pattern Lock */}
                <button
                  type="button"
                  onClick={() =>
                    requireAuthThenRun(
                      isFr
                        ? "Entrez votre code personnel pour modifier le schéma."
                        : "أدخل رمزك الشخصي لتعديل كود سيما (الرسم الخطي).",
                      () => {
                        setPatternDraft(null);
                        setView("pattern_setup");
                      }
                    )
                  }
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold transition-colors"
                >
                  {guardState.patternHash
                    ? isFr
                      ? "Modifier le schéma (Mode seniors)"
                      : "تعديل الرسم الخطي (كود سيما)"
                    : isFr
                      ? "Configurer le schéma (Mode seniors)"
                      : "إعداد الرسم الخطي (كود سيما)"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Personal Code gate before ANY guard state/mode transition */}
      <AuthCodeConfirmModal
        open={Boolean(pendingAction)}
        lang={lang}
        defaultFormat={guardState.appCodeFormat}
        description={pendingAction?.desc}
        onCancel={() => setPendingAction(null)}
        onConfirmed={() => {
          const action = pendingAction;
          setPendingAction(null);
          action?.run();
        }}
      />
    </div>
  );
}
