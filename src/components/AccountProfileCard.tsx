import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import QRCode from "qrcode";
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { PROFILE_LIMITS } from "../firebase";
import type { AppLang } from "../types";
import { downloadAccessCardPng, encodeCode39Bars } from "../utils/barcode";
import {
  SMART_GUARD_CHANGE_EVENT,
  changeAppCodeWithCheck,
  clearPatternLock,
  clearSmartGuardPin,
  disableGpsZone,
  ensureQrAccessCode,
  hasAgreedPersonalCode,
  loadSmartGuardState,
  setAppCodeFormat,
  setBiometricEnabled,
  setGpsRadius,
  setGpsZone,
  setPatternLock,
  setProtectionMode,
  setQrLockEnabled,
  setSmartGuardPin,
  type AccountProfile,
  type AppCodeFormat,
  type ProtectionMode,
  type SaveLocation,
} from "../utils/smartGuardPin";
import { AuthCodeConfirmModal } from "./AuthCodeConfirmModal";
import { PatternLockPad } from "./PatternLockPad";

interface AccountProfileModalProps {
  isOpen: boolean;
  profile: AccountProfile;
  lang: AppLang;
  onClose: () => void;
  onSaveProfile: (next: AccountProfile) => void | Promise<void>;
  appName: string;
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Image decode failed"));
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function Code39BarcodeSvg({ code }: { code: string }) {
  const { bars, totalWidth } = useMemo(() => encodeCode39Bars(code), [code]);
  return (
    <svg
      viewBox={`0 0 ${Math.max(totalWidth, 1)} 48`}
      className="w-full h-12 text-slate-900"
      preserveAspectRatio="none"
      role="img"
      aria-label={code}
    >
      {bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={0}
          width={bar.width}
          height={48}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

export function AccountProfileModal({
  isOpen,
  profile,
  lang,
  onClose,
  onSaveProfile,
  appName,
}: AccountProfileModalProps) {
  const isFr = lang === "fr";
  const formScrollRef = useRef<HTMLFormElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [country, setCountry] = useState(profile.country ?? "");
  const [postalCode, setPostalCode] = useState(profile.postalCode ?? "");
  const [postalAddress, setPostalAddress] = useState(profile.postalAddress);
  const [saveLocation, setSaveLocation] = useState<SaveLocation>(
    profile.saveLocation ?? "phone"
  );
  const [photoDataUrl, setPhotoDataUrl] = useState(profile.photoDataUrl ?? "");

  const [guard, setGuard] = useState(() => loadSmartGuardState());
  const [currentAppCodeDigits, setCurrentAppCodeDigits] = useState("");
  const [currentAppCodeFormat, setCurrentAppCodeFormat] =
    useState<AppCodeFormat>(() => loadSmartGuardState().appCodeFormat);
  const [showCurrentAppCode, setShowCurrentAppCode] = useState(false);
  const [appCodeDigits, setAppCodeDigits] = useState("");
  const [showAppCode, setShowAppCode] = useState(false);
  const [vaultPinInput, setVaultPinInput] = useState("");
  const [extraOpen, setExtraOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [gpsRadius, setGpsRadiusState] = useState<number>(guard.gpsRadiusKm || 5);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<"" | "code" | "profile">("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [patternOpen, setPatternOpen] = useState(false);
  const [patternDraft, setPatternDraft] = useState<number[] | null>(null);
  const [patternError, setPatternError] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    desc: string;
    run: () => void;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFullName(profile.fullName);
    setPhone(profile.phone);
    setCountry(profile.country ?? "");
    setPostalCode(profile.postalCode ?? "");
    setPostalAddress(profile.postalAddress);
    setSaveLocation(profile.saveLocation ?? "phone");
    setPhotoDataUrl(profile.photoDataUrl ?? "");
    const nextGuard = ensureQrAccessCode();
    setGuard(nextGuard);
    setGpsRadiusState(nextGuard.gpsRadiusKm || 5);
    setFeedback(null);
    setVaultPinInput("");
    setAppCodeDigits("");
    setCurrentAppCodeDigits("");
    setCurrentAppCodeFormat(nextGuard.appCodeFormat);
  }, [isOpen, profile]);

  useEffect(() => {
    const sync = () => {
      const s = loadSmartGuardState();
      setGuard(s);
      setGpsRadiusState(s.gpsRadiusKm || 5);
    };
    window.addEventListener(SMART_GUARD_CHANGE_EVENT, sync);
    return () => window.removeEventListener(SMART_GUARD_CHANGE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!isOpen || !guard.qrAccessCode) return;
    let active = true;
    void QRCode.toDataURL(guard.qrAccessCode, {
      width: 240,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [isOpen, guard.qrAccessCode]);

  if (!isOpen) return null;

  const flash = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3200);
  };

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      flash(
        "err",
        isFr ? "Sélectionnez une image valide." : "يرجى اختيار ملف صورة صالح."
      );
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPhotoDataUrl(dataUrl);
      flash(
        "ok",
        isFr
          ? "Photo chargée. Pensez à enregistrer le compte."
          : "تم تحميل الصورة. اضغط حفظ الحساب لتثبيتها."
      );
    } catch {
      flash(
        "err",
        isFr ? "Impossible de lire cette image." : "تعذّر قراءة هذه الصورة."
      );
    }
  };

  const handleCopyText = async (text: string, key: "code" | "profile") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1800);
    } catch {
      flash(
        "err",
        isFr ? "Copie impossible sur ce navigateur." : "تعذّر النسخ في هذا المتصفح."
      );
    }
  };

  const handleCopyProfile = () => {
    const summary = [
      `${isFr ? "Nom" : "الاسم"}: ${fullName || "—"}`,
      `${isFr ? "Téléphone" : "الهاتف"}: ${phone || "—"}`,
      `${isFr ? "E-mail" : "البريد"}: ${profile.email || "—"}`,
      `${isFr ? "Pays" : "البلد"}: ${country || "—"}`,
      `${isFr ? "Code postal" : "الرمز البريدي"}: ${postalCode || "—"}`,
      `${isFr ? "Adresse" : "العنوان"}: ${postalAddress || "—"}`,
    ].join("\n");
    void handleCopyText(summary, "profile");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    const cleanedName = fullName.trim();
    if (!cleanedName) {
      flash(
        "err",
        isFr ? "Le nom complet est requis." : "الاسم الكامل مطلوب."
      );
      formScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setSavingProfile(true);
    try {
      await onSaveProfile({
        ...profile,
        fullName: cleanedName,
        phone: phone.trim(),
        country: country.trim(),
        postalCode: postalCode.trim(),
        postalAddress: postalAddress.trim(),
        saveLocation,
        photoDataUrl,
      });
      onClose();
    } catch {
      flash(
        "err",
        isFr
          ? "Erreur lors de l'enregistrement du compte."
          : "حدث خطأ أثناء حفظ بيانات الحساب."
      );
      formScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFormatChange = (fmt: AppCodeFormat) => {
    setAppCodeFormat(fmt);
  };

  const handleSaveAppCode = async () => {
    const digits = appCodeDigits.replace(/\D/g, "");
    if (digits.length < 4 || digits.length > 6) {
      flash(
        "err",
        isFr
          ? "Saisissez entre 4 et 6 chiffres pour le nouveau code App."
          : "أدخل من 4 إلى 6 أرقام لرمز التطبيق الجديد."
      );
      return;
    }

    if (guard.appCodeHash && guard.appCodeSalt) {
      const currentClean = currentAppCodeDigits.replace(/\D/g, "");
      if (!currentClean) {
        flash(
          "err",
          isFr
            ? "Entrez d'abord votre code actuel pour le modifier."
            : "أدخل الرمز الحالي أولاً لتتمكن من تعديله."
        );
        return;
      }
      const res = await changeAppCodeWithCheck(
        currentClean,
        currentAppCodeFormat,
        digits,
        guard.appCodeFormat
      );
      if (!res.ok) {
        flash(
          "err",
          isFr
            ? "Le code actuel est incorrect."
            : "الرمز الحالي غير صحيح."
        );
        return;
      }
    } else {
      await changeAppCodeWithCheck("", guard.appCodeFormat, digits, guard.appCodeFormat);
    }

    setCurrentAppCodeDigits("");
    setAppCodeDigits("");
    flash("ok", isFr ? "Code App mis à jour." : "تم تحديث رمز التطبيق بنجاح.");
  };

  const handleActivatePin = async () => {
    const cleaned = vaultPinInput.replace(/\D/g, "");
    if (cleaned.length !== 4) {
      flash(
        "err",
        isFr
          ? "Le code PIN doit contenir exactement 4 chiffres."
          : "يجب أن يتكون رمز PIN من 4 أرقام."
      );
      return;
    }
    await setSmartGuardPin(cleaned);
    setVaultPinInput("");
    flash("ok", isFr ? "Code PIN activé." : "تم تفعيل رمز PIN.");
  };

  const handleAssociateBiometric = async () => {
    if (guard.biometricEnabled) {
      setBiometricEnabled(false);
      flash("ok", isFr ? "Biométrie désactivée." : "تم تعطيل البصمة.");
      return;
    }

    if (
      typeof window === "undefined" ||
      !window.PublicKeyCredential ||
      !navigator.credentials?.create
    ) {
      flash(
        "err",
        isFr
          ? "La biométrie WebAuthn n'est pas prise en charge sur cet appareil."
          : "ميزة البصمة غير مدعومة في هذا المتصفح أو الجهاز."
      );
      return;
    }

    setBioBusy(true);
    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const userId = new Uint8Array(16);
      crypto.getRandomValues(userId);
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: appName },
          user: {
            id: userId,
            name: profile.email || "amigo-user",
            displayName: fullName || profile.email || appName,
          },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          authenticatorSelection: {
            authenticatorAttachment: "platform",
            userVerification: "required",
          },
          timeout: 60000,
        },
      });
      if (cred) {
        setBiometricEnabled(true, cred.id);
        flash("ok", isFr ? "Biométrie associée." : "تم ربط البصمة بنجاح.");
      }
    } catch {
      flash(
        "err",
        isFr
          ? "Association biométrique annulée ou indisponible dans cet aperçu."
          : "تم إلغاء ربط البصمة أو غير متاحة في وضع المعاينة الحالي."
      );
    } finally {
      setBioBusy(false);
    }
  };

  const handleSetGps = () => {
    if (!navigator.geolocation) {
      flash(
        "err",
        isFr
          ? "La géolocalisation n'est pas disponible."
          : "تحديد الموقع غير متوفر في هذا المتصفح."
      );
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsZone(pos.coords.latitude, pos.coords.longitude, gpsRadius);
        setGpsBusy(false);
        flash(
          "ok",
          isFr
            ? `Zone GPS fixée (${gpsRadius} km).`
            : `تم تحديد منطقة GPS (${gpsRadius} كم).`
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

  const handleDownloadPng = async () => {
    if (!guard.qrAccessCode) return;
    await downloadAccessCardPng({
      appName,
      fullName: fullName.trim(),
      code: guard.qrAccessCode,
      qrDataUrl,
      subtitle: isFr
        ? "Carte personnelle d'accès"
        : "بطاقة الوصول الشخصية",
    });
  };

  const prefixChar = guard.appCodeFormat === "at_hash" ? "@" : "#";
  const suffixChar = guard.appCodeFormat === "at_hash" ? "#" : "@";

  const modeLabel: Record<ProtectionMode, string> = {
    off: isFr ? "Désactivé" : "معطّل",
    junior: isFr ? "Mode Junior" : "الوضع الأساسي",
    senior: isFr ? "Mode Senior" : "الوضع المتقدم",
    app_code: isFr ? "Mode Code App" : "وضع رمز التطبيق",
  };

  const protectionOptions: {
    id: Exclude<ProtectionMode, "off">;
    title: string;
    desc: string;
    icon: typeof ShieldCheck;
  }[] = [
    {
      id: "junior",
      title: isFr ? "Mode Junior" : "الوضع الشبابي (Junior)",
      desc: isFr
        ? "Code postal + 3 chiffres tél + instantané + code app + triangle (10 min)"
        : "رقم البريد + آخر 3 أرقام الهاتف + الكود اللحظي + كود التطبيق + المثلث (10 د)",
      icon: ShieldCheck,
    },
    {
      id: "senior",
      title: isFr ? "Mode Senior" : "نظام الكبار (Senior)",
      desc: isFr
        ? "Schéma linéaire à l'écran (dessin) + biométrie"
        : "الرسم الخطي للشاشة (كود سيما) + البصمة",
      icon: Fingerprint,
    },
    {
      id: "app_code",
      title: isFr ? "Mode Code App" : "وضع كود التطبيق",
      desc: isFr
        ? `Code personnel (${prefixChar}••••${suffixChar}) uniquement`
        : `كود التطبيق (${prefixChar}••••${suffixChar}) فقط`,
      icon: KeyRound,
    },
  ];

  const storageOptions: {
    id: SaveLocation;
    label: string;
    icon: typeof Smartphone;
  }[] = [
    { id: "phone", label: isFr ? "Téléphone" : "الهاتف", icon: Smartphone },
    { id: "cloud", label: isFr ? "Cloud" : "السحابة", icon: Cloud },
    { id: "both", label: isFr ? "Les deux" : "كلاهما", icon: Layers },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="w-full max-w-lg max-h-[94dvh] bg-slate-50 text-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              {isFr ? "Informations personnelles" : "المعلومات الشخصية"}
            </h2>
            <p className="text-xs text-slate-500 truncate">{appName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isFr ? "Fermer" : "إغلاق"}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <form
          ref={formScrollRef}
          id="account-profile-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-5 space-y-5"
        >
          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                feedback.type === "ok"
                  ? "bg-teal-50 border-teal-200 text-teal-800"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Photo Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <div className="flex items-start gap-4">
              <div className="w-24 h-24 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                {photoDataUrl ? (
                  <img
                    src={photoDataUrl}
                    alt={fullName || appName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-10 h-10 text-slate-400" />
                )}
              </div>
              <div className="min-w-0 pt-1 space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  {isFr ? "Photo du compte" : "صورة الحساب"}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isFr
                    ? "Enregistrée localement dans votre coffre hors ligne."
                    : "محفوظة محلياً داخل جهازك دون رفعها."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handlePhotoSelect(e)}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={(e) => void handlePhotoSelect(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl min-h-[40px]"
              >
                <Upload className="w-3.5 h-3.5 text-teal-700" />
                <span>{isFr ? "Choisir une photo" : "اختيار صورة"}</span>
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl min-h-[40px]"
              >
                <Camera className="w-3.5 h-3.5 text-teal-700" />
                <span>{isFr ? "Caméra" : "الكاميرا"}</span>
              </button>
              {photoDataUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl("")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-600 bg-white hover:bg-red-50 border border-red-200 rounded-xl min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isFr ? "Supprimer" : "حذف"}</span>
                </button>
              )}
            </div>
          </div>

          {/* Personal Fields */}
          <div className="space-y-4">
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-1.5">
                <User className="w-4 h-4 text-teal-700" />
                <span>{isFr ? "Nom complet" : "الاسم الكامل"}</span>
              </label>
              <input
                type="text"
                required
                maxLength={PROFILE_LIMITS.fullNameMax}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-3 text-sm bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {/* Save Location */}
            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-2">
                <Layers className="w-4 h-4 text-teal-700" />
                <span>
                  {isFr ? "Emplacement de sauvegarde" : "مكان الحفظ"}
                </span>
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {storageOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = saveLocation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSaveLocation(opt.id)}
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-3 rounded-2xl text-xs font-semibold transition-colors min-h-[46px] ${
                        active
                          ? "bg-white border-2 border-teal-700 text-teal-800 shadow-sm"
                          : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-1.5">
                <Phone className="w-4 h-4 text-teal-700" />
                <span>{isFr ? "Numéro de téléphone" : "رقم الهاتف"}</span>
              </label>
              <input
                type="tel"
                maxLength={PROFILE_LIMITS.phoneMax}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                dir="ltr"
                className="w-full px-4 py-3 text-sm bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-teal-600 text-start"
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-1.5">
                <Mail className="w-4 h-4 text-teal-700" />
                <span>{isFr ? "Adresse e-mail" : "البريد الإلكتروني"}</span>
              </label>
              <div
                dir="ltr"
                className="w-full px-4 py-3 text-sm bg-slate-100 border border-slate-200 rounded-2xl text-slate-600 truncate text-start"
              >
                {profile.email || "—"}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-1.5">
                <Globe className="w-4 h-4 text-teal-700" />
                <span>{isFr ? "Pays" : "البلد"}</span>
              </label>
              <input
                type="text"
                maxLength={80}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder={isFr ? "Ex : France" : "مثال: المغرب / فرنسا"}
                className="w-full px-4 py-3 text-sm bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isFr ? "Code postal" : "الرمز البريدي"}
                </label>
                <input
                  type="text"
                  maxLength={PROFILE_LIMITS.postalCodeMax}
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isFr ? "Adresse postale" : "العنوان البريدي"}
                </label>
                <input
                  type="text"
                  maxLength={PROFILE_LIMITS.postalAddressMax}
                  value={postalAddress}
                  onChange={(e) => setPostalAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
          </div>

          {/* App Code Card (Screenshot 5 with current-code verification) */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3">
            {guard.appCodeHash && (
              <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-3 space-y-2.5">
                <p className="text-xs font-semibold text-amber-900">
                  {isFr
                    ? "Protection : entrez le code actuel pour le modifier"
                    : "حماية: أدخل الرمز الحالي لتتمكن من تعديله"}
                </p>
                <div className="grid grid-cols-2 gap-2" dir="ltr">
                  <button
                    type="button"
                    onClick={() => setCurrentAppCodeFormat("at_hash")}
                    className={`py-2 rounded-lg text-xs font-bold font-mono transition-colors ${
                      currentAppCodeFormat === "at_hash"
                        ? "bg-amber-600 text-white"
                        : "bg-white text-slate-700 border border-amber-200 hover:bg-amber-50"
                    }`}
                  >
                    @ 1234 #
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentAppCodeFormat("hash_at")}
                    className={`py-2 rounded-lg text-xs font-bold font-mono transition-colors ${
                      currentAppCodeFormat === "hash_at"
                        ? "bg-amber-600 text-white"
                        : "bg-white text-slate-700 border border-amber-200 hover:bg-amber-50"
                    }`}
                  >
                    # 1234 @
                  </button>
                </div>
                <div
                  dir="ltr"
                  className="flex items-center bg-white border border-amber-300 rounded-xl overflow-hidden"
                >
                  <span className="px-3 py-2 text-xs font-bold text-amber-700 border-e border-amber-200 font-mono">
                    {currentAppCodeFormat === "at_hash" ? "@" : "#"}
                  </span>
                  <input
                    type={showCurrentAppCode ? "text" : "password"}
                    inputMode="numeric"
                    maxLength={6}
                    value={currentAppCodeDigits}
                    onChange={(e) =>
                      setCurrentAppCodeDigits(
                        e.target.value.replace(/\D/g, "").slice(0, 6)
                      )
                    }
                    placeholder="••••"
                    className="flex-1 px-2.5 py-2 text-center text-sm font-mono tracking-[0.3em] focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentAppCode((s) => !s)}
                    aria-label={isFr ? "Afficher/Masquer" : "إظهار/إخفاء"}
                    className="p-2 text-slate-400 hover:text-slate-700"
                  >
                    {showCurrentAppCode ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <span className="px-3 py-2 text-xs font-bold text-amber-700 border-s border-amber-200 font-mono">
                    {currentAppCodeFormat === "at_hash" ? "#" : "@"}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5" dir="ltr">
              <button
                type="button"
                onClick={() => handleFormatChange("at_hash")}
                className={`py-2.5 rounded-xl text-sm font-bold font-mono transition-colors min-h-[44px] ${
                  guard.appCodeFormat === "at_hash"
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                @ 1234 #
              </button>
              <button
                type="button"
                onClick={() => handleFormatChange("hash_at")}
                className={`py-2.5 rounded-xl text-sm font-bold font-mono transition-colors min-h-[44px] ${
                  guard.appCodeFormat === "hash_at"
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                # 1234 @
              </button>
            </div>

            <div
              dir="ltr"
              className="flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <span className="px-3.5 py-2.5 text-sm font-bold text-amber-600 border-e border-slate-200 font-mono">
                {prefixChar}
              </span>
              <input
                type={showAppCode ? "text" : "password"}
                inputMode="numeric"
                maxLength={6}
                value={appCodeDigits}
                onChange={(e) =>
                  setAppCodeDigits(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder={
                  guard.appCodeHash ? "••••" : isFr ? "4–6 chiffres" : "4-6 أرقام"
                }
                className="flex-1 px-3 py-2.5 text-center text-base font-mono tracking-[0.35em] focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={() => setShowAppCode((s) => !s)}
                aria-label={isFr ? "Afficher/Masquer" : "إظهار/إخفاء"}
                className="p-2.5 text-slate-400 hover:text-slate-700"
              >
                {showAppCode ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
              <span className="px-3.5 py-2.5 text-sm font-bold text-teal-700 border-s border-slate-200 font-mono">
                {suffixChar}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleSaveAppCode()}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors min-h-[42px]"
              >
                {isFr ? "Mettre à jour" : "تحديث"}
              </button>
              <span className="text-xs font-medium text-emerald-800">
                {guard.appCodeHash
                  ? isFr
                    ? "Code enregistré"
                    : "الرمز محفوظ"
                  : isFr
                    ? "Non défini"
                    : "غير محدد"}
              </span>
            </div>
          </div>

          {/* Protection Mode Selector */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {isFr
                    ? "Choisir le système de protection"
                    : "اختيار نظام الحماية"}
                </h3>
              </div>
              <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
                {modeLabel[guard.protectionMode]}
              </span>
            </div>

            <div className="space-y-2.5">
              {protectionOptions.map((opt) => {
                const Icon = opt.icon;
                const active = guard.protectionMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const targetMode: ProtectionMode = active ? "off" : opt.id;
                      const latest = loadSmartGuardState();
                      const apply = () => setProtectionMode(targetMode);
                      if (!hasAgreedPersonalCode(latest)) {
                        apply();
                        return;
                      }
                      setPendingAction({
                        desc: isFr
                          ? "Entrez votre code personnel pour changer de système de protection."
                          : "أدخل الرمز الشخصي لتغيير نظام الحماية.",
                        run: apply,
                      });
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-start transition-colors space-y-1 ${
                      active
                        ? "bg-teal-50/60 border-teal-600"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="w-4 h-4 text-teal-700" />
                    <p className="text-sm font-bold text-slate-900">
                      {opt.title}
                    </p>
                    <p className="text-xs text-slate-500">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Extra Protection Accordion */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setExtraOpen((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-start hover:bg-slate-50 transition-colors"
            >
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {isFr
                      ? "Options de protection (Schéma · PIN · QR · Bio · GPS)"
                      : "خيارات الحماية (سيما · PIN · QR · البصمة · GPS)"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                  {[
                    { label: isFr ? "Schéma" : "سيما", on: Boolean(guard.patternHash) },
                    { label: "PIN", on: Boolean(guard.pinHash) },
                    { label: "QR", on: guard.qrLockEnabled },
                    { label: "Bio", on: guard.biometricEnabled },
                    { label: "GPS", on: guard.gpsEnabled },
                  ].map((chip) => (
                    <span
                      key={chip.label}
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                        chip.on
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-slate-50 border-slate-200 text-slate-500"
                      }`}
                    >
                      {chip.label} {chip.on ? "✓" : "—"}
                    </span>
                  ))}
                </div>
              </div>
              {extraOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {extraOpen && (
              <div className="px-4 pb-4 pt-1 space-y-4 border-t border-slate-100">
                {/* Senior Pattern Lock (كود سيما) */}
                <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Fingerprint className="w-4 h-4 text-teal-700" />
                      <span>
                        {isFr
                          ? "Schéma linéaire (Mode Seniors)"
                          : "الرسم الخطي للشاشة (كود سيما)"}
                      </span>
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {guard.patternHash
                        ? isFr
                          ? "Actif"
                          : "مفعّل"
                        : isFr
                          ? "Inactif"
                          : "غير مفعّل"}
                    </span>
                  </div>

                  {!patternOpen ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const latest = loadSmartGuardState();
                          const openPad = () => {
                            setPatternDraft(null);
                            setPatternOpen(true);
                          };
                          if (!hasAgreedPersonalCode(latest)) {
                            openPad();
                            return;
                          }
                          setPendingAction({
                            desc: isFr
                              ? "Entrez votre code personnel pour modifier le schéma."
                              : "أدخل رمزك الشخصي لتعديل الرسم الخطي (كود سيما).",
                            run: openPad,
                          });
                        }}
                        className="flex-1 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl min-h-[42px]"
                      >
                        {guard.patternHash
                          ? isFr
                            ? "Modifier le schéma"
                            : "تعديل الرسم الخطي"
                          : isFr
                            ? "Configurer le schéma"
                            : "إعداد كود سيما"}
                      </button>
                      {guard.patternHash && (
                        <button
                          type="button"
                          onClick={() => {
                            const latest = loadSmartGuardState();
                            const remove = () => {
                              clearPatternLock();
                              flash(
                                "ok",
                                isFr ? "Schéma retiré." : "تمت إزالة كود سيما."
                              );
                            };
                            if (!hasAgreedPersonalCode(latest)) {
                              remove();
                              return;
                            }
                            setPendingAction({
                              desc: isFr
                                ? "Entrez votre code personnel pour supprimer le schéma."
                                : "أدخل رمزك الشخصي لإزالة كود سيما.",
                              run: remove,
                            });
                          }}
                          className="px-3.5 py-2.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-xl min-h-[42px]"
                        >
                          {isFr ? "Retirer" : "إزالة"}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-xs font-medium text-center text-slate-600">
                        {patternDraft
                          ? isFr
                            ? "Dessinez le même schéma une 2e fois pour confirmer."
                            : "ارسم نفس الخط مرة ثانية للتأكيد."
                          : isFr
                            ? "Reliez au moins 4 points."
                            : "اربط 4 نقاط على الأقل."}
                      </p>
                      <PatternLockPad
                        dark={false}
                        errorFlash={patternError}
                        onComplete={(pattern) => {
                          if (pattern.length < 4) {
                            setPatternError(true);
                            flash(
                              "err",
                              isFr
                                ? "Reliez au moins 4 points."
                                : "اربط 4 نقاط على الأقل."
                            );
                            window.setTimeout(() => setPatternError(false), 450);
                            return;
                          }
                          if (!patternDraft) {
                            setPatternDraft(pattern);
                            return;
                          }
                          if (patternDraft.join("-") !== pattern.join("-")) {
                            setPatternError(true);
                            setPatternDraft(null);
                            flash(
                              "err",
                              isFr
                                ? "Schémas différents. Recommencez."
                                : "الرسم غير مطابق. أعد المحاولة."
                            );
                            window.setTimeout(() => setPatternError(false), 450);
                            return;
                          }
                          void setPatternLock(pattern).then(() => {
                            setPatternDraft(null);
                            setPatternOpen(false);
                            flash(
                              "ok",
                              isFr
                                ? "Schéma enregistré."
                                : "تم حفظ كود سيما (الرسم الخطي)."
                            );
                          });
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPatternDraft(null);
                          setPatternOpen(false);
                        }}
                        className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        {isFr ? "Annuler" : "إلغاء"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Vault PIN */}
                <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <KeyRound className="w-4 h-4 text-teal-700" />
                      <span>
                        {isFr ? "Code PIN du coffre" : "رمز PIN للخزنة"}
                      </span>
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {guard.pinHash
                        ? isFr
                          ? "Actif"
                          : "مفعّل"
                        : isFr
                          ? "Inactif"
                          : "غير مفعّل"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={vaultPinInput}
                      onChange={(e) =>
                        setVaultPinInput(
                          e.target.value.replace(/\D/g, "").slice(0, 4)
                        )
                      }
                      placeholder={isFr ? "4 chiffres" : "4 أرقام"}
                      className="flex-1 min-w-0 px-3 py-2.5 text-center text-sm font-mono tracking-[0.25em] border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => void handleActivatePin()}
                      className="px-4 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl min-h-[42px] shrink-0"
                    >
                      {guard.pinHash
                        ? isFr
                          ? "Changer"
                          : "تغيير"
                        : isFr
                          ? "Activer"
                          : "تفعيل"}
                    </button>
                  </div>

                  {guard.pinHash && (
                    <button
                      type="button"
                      onClick={() => void clearSmartGuardPin()}
                      className="text-xs text-red-600 hover:underline font-medium"
                    >
                      {isFr ? "Désactiver le code PIN" : "إلغاء رمز PIN"}
                    </button>
                  )}
                </div>

                {/* Barcode / QR Access Pass */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <QrCode className="w-4 h-4 text-teal-700" />
                    <span>
                      {isFr
                        ? "Code-barres / QR d'accès"
                        : "باركود / رمز QR للوصول"}
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-2xl p-4 space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <QrCode className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-slate-900">
                          {isFr
                            ? "Code-barres / QR personnel d'accès"
                            : "باركود / رمز QR شخصي للوصول"}
                        </h4>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          {isFr
                            ? "Pass unique généré pour vous : copiez le code ou enregistrez la carte pour déverrouiller."
                            : "رمز شخصي فريد لك: انسخه أو احفظ البطاقة لاستخدامه في فتح القفل."}
                        </p>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
                      <p
                        dir="ltr"
                        className="text-base font-bold font-mono text-slate-900 tracking-wider text-center"
                      >
                        {guard.qrAccessCode}
                      </p>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(guard.qrAccessCode, "code")
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl min-h-[38px]"
                      >
                        {copiedKey === "code" ? (
                          <Check className="w-3.5 h-3.5 text-teal-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedKey === "code"
                            ? isFr
                              ? "Copié"
                              : "تم النسخ"
                            : isFr
                              ? "Copier"
                              : "نسخ"}
                        </span>
                      </button>

                      <div className="p-2.5 bg-white border border-slate-100 rounded-xl">
                        <Code39BarcodeSvg code={guard.qrAccessCode} />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setQrLockEnabled(!guard.qrLockEnabled)}
                        className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold border transition-colors min-h-[42px] ${
                          guard.qrLockEnabled
                            ? "bg-teal-50 border-teal-600 text-teal-800"
                            : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                        }`}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {guard.qrLockEnabled
                            ? isFr
                              ? "Verrouillage QR actif (désactiver)"
                              : "قفل QR مفعّل (اضغط للإلغاء)"
                            : isFr
                              ? "Activer le verrouillage QR"
                              : "تفعيل قفل QR"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownloadPng()}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold min-h-[44px]"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {isFr ? "Télécharger PNG" : "تحميل بطاقة PNG"}
                        </span>
                      </button>
                    </div>

                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed text-center">
                      {isFr
                        ? "En cas de perte, récupérez un nouveau code depuis l'écran de verrouillage via Google."
                        : "في حال فقدان الرمز، يمكنك إلغاء القفل من شاشة القفل عبر حسابك."}
                    </div>

                    {qrDataUrl && (
                      <div className="border border-slate-200 rounded-2xl p-4 flex flex-col items-center gap-2 bg-white">
                        <img
                          src={qrDataUrl}
                          alt={guard.qrAccessCode}
                          className="w-40 h-40"
                        />
                        <span className="text-xs text-slate-500">
                          {isFr ? "À scanner" : "للمسح"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Biometrics */}
                <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Fingerprint className="w-4 h-4 text-teal-700" />
                      <span>
                        {isFr ? "Biométrie coffre" : "البصمة الحيوية"}
                      </span>
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {guard.biometricEnabled
                        ? isFr
                          ? "Actif"
                          : "مفعّل"
                        : isFr
                          ? "Inactif"
                          : "غير مفعّل"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={() => void handleAssociateBiometric()}
                    className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl min-h-[44px]"
                  >
                    {guard.biometricEnabled
                      ? isFr
                        ? "Désassocier la biométrie"
                        : "فك ربط البصمة"
                      : isFr
                        ? "Associer biométrie"
                        : "ربط البصمة"}
                  </button>
                </div>

                {/* GPS Zone */}
                <div className="border border-slate-200 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <MapPin className="w-4 h-4 text-teal-700" />
                      <span>{isFr ? "Zone GPS" : "منطقة GPS"}</span>
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {guard.gpsEnabled
                        ? `${guard.gpsRadiusKm} km`
                        : isFr
                          ? "Inactif"
                          : "غير مفعّل"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <select
                      value={gpsRadius}
                      onChange={(e) => {
                        const r = Number(e.target.value);
                        setGpsRadiusState(r);
                        setGpsRadius(r);
                      }}
                      className="px-3 py-2.5 text-sm font-medium bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600 min-h-[44px]"
                    >
                      {[1, 5, 10, 25, 50].map((km) => (
                        <option key={km} value={km}>
                          {km} km
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={gpsBusy}
                      onClick={handleSetGps}
                      className="flex-1 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl min-h-[44px]"
                    >
                      {gpsBusy
                        ? isFr
                          ? "Localisation..."
                          : "جارٍ التحديد..."
                        : isFr
                          ? "Fixer GPS"
                          : "تحديد GPS"}
                    </button>
                  </div>

                  {guard.gpsEnabled && (
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono tabular-nums" dir="ltr">
                        {guard.gpsLat?.toFixed(3)}, {guard.gpsLng?.toFixed(3)}
                      </span>
                      <button
                        type="button"
                        onClick={() => disableGpsZone()}
                        className="text-red-600 hover:underline font-medium"
                      >
                        {isFr ? "Retirer" : "إزالة"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Bottom Action Bar */}
        <div className="px-4 sm:px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="submit"
            form="account-profile-form"
            disabled={savingProfile}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>
              {savingProfile
                ? isFr
                  ? "Enregistrement..."
                  : "جارٍ الحفظ..."
                : isFr
                  ? "Enregistrer le compte"
                  : "حفظ الحساب"}
            </span>
          </button>
          <button
            type="button"
            onClick={handleCopyProfile}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-sm font-medium rounded-xl min-h-[44px] whitespace-nowrap"
          >
            {copiedKey === "profile" ? (
              <Check className="w-4 h-4 text-teal-700" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span>
              {copiedKey === "profile"
                ? isFr
                  ? "Copié"
                  : "تم النسخ"
                : isFr
                  ? "Copier"
                  : "نسخ"}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium rounded-xl min-h-[44px] whitespace-nowrap"
          >
            {isFr ? "Fermer" : "إغلاق"}
          </button>
        </div>
      </div>

      <AuthCodeConfirmModal
        open={Boolean(pendingAction)}
        lang={lang}
        defaultFormat={guard.appCodeFormat}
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
