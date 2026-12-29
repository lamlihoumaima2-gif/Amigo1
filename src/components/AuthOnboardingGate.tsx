import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { onAuthStateChanged, type User as FirebaseUser } from "firebase/auth";
import { Globe, Loader2, LogOut, ShieldCheck, UserCheck } from "lucide-react";
import {
  PROFILE_LIMITS,
  auth,
  loadUserProfileFromFirestore,
  saveUserProfileToFirestore,
  signInWithGoogle,
  signOutUser,
} from "../firebase";
import type { AppLang } from "../types";
import type { AccountProfile } from "../utils/smartGuardPin";
import { PWAInstallButton } from "./PWAInstallButton";

interface AuthOnboardingGateProps {
  lang: AppLang;
  onToggleLang: () => void;
  onProfileReady: (
    profile: AccountProfile,
    user: FirebaseUser,
    existsInCloud: boolean
  ) => void;
  onSignedOut: () => void;
  children: ReactNode;
}

export function AuthOnboardingGate({
  lang,
  onToggleLang,
  onProfileReady,
  onSignedOut,
  children,
}: AuthOnboardingGateProps) {
  const isFr = lang === "fr";
  const isFrRef = useRef(isFr);
  isFrRef.current = isFr;
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [postalAddress, setPostalAddress] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setError("");

      if (!nextUser) {
        setNeedsOnboarding(false);
        setLoadingProfile(false);
        setAuthReady(true);
        onSignedOut();
        return;
      }

      setLoadingProfile(true);
      setAuthReady(true);
      void loadUserProfileFromFirestore(nextUser)
        .then(({ profile, existsInCloud }) => {
          setFullName(profile.fullName || nextUser.displayName || "");
          setPhone(profile.phone || "");
          setPostalCode(profile.postalCode || "");
          setPostalAddress(profile.postalAddress || "");

          if (existsInCloud && profile.fullName.trim().length > 0) {
            setNeedsOnboarding(false);
            onProfileReady(profile, nextUser, true);
          } else {
            setNeedsOnboarding(true);
          }
        })
        .catch(() => {
          // Graceful fallback so user can complete profile form
          setFullName(nextUser.displayName || "");
          setNeedsOnboarding(true);
          setError(
            isFrRef.current
              ? "Impossible de charger le profil enregistré. Vous pouvez compléter vos informations ci-dessous."
              : "تعذّر تحميل بيانات الملف الشخصي. يمكنك إكمال معلوماتك أدناه."
          );
        })
        .finally(() => {
          setLoadingProfile(false);
        });
    });

    return () => unsubscribe();
  }, [onProfileReady, onSignedOut]);

  const handleGoogleSignIn = async () => {
    setError("");
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("popup-closed-by-user")) {
        setError(
          isFr
            ? "Échec de la connexion Google. Veuillez réessayer."
            : "تعذّر تسجيل الدخول بحساب Google. يرجى المحاولة مجدداً."
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleCompleteOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanedName = fullName.trim();
    if (!cleanedName) {
      setError(
        isFr ? "Veuillez saisir votre nom complet." : "يرجى إدخال الاسم الكامل."
      );
      return;
    }

    setError("");
    setSaving(true);
    try {
      const saved = await saveUserProfileToFirestore(
        user,
        {
          fullName: cleanedName,
          phone: phone.trim(),
          postalCode: postalCode.trim(),
          postalAddress: postalAddress.trim(),
        },
        false
      );
      setNeedsOnboarding(false);
      onProfileReady(saved, user, true);
    } catch {
      // Fall back to local state if Firestore denied/offline so user isn't blocked
      const fallback: AccountProfile = {
        uid: user.uid,
        email: user.email ?? "",
        fullName: cleanedName,
        phone: phone.trim(),
        postalCode: postalCode.trim(),
        postalAddress: postalAddress.trim(),
      };
      setNeedsOnboarding(false);
      onProfileReady(fallback, user, false);
    } finally {
      setSaving(false);
    }
  };

  if (!authReady || (user && loadingProfile)) {
    return (
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="min-h-dvh w-full bg-slate-100 flex items-center justify-center p-4"
      >
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
          <p className="text-sm font-medium">
            {isFr ? "Chargement d'AMIGO1..." : "جارٍ تحميل AMIGO1..."}
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="min-h-dvh w-full bg-slate-100 flex flex-col"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-blue-700 text-white">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            AMIGO1
          </span>
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg transition-colors min-h-[38px]"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{isFr ? "العربية" : "Français"}</span>
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 space-y-6 shadow-sm">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                {isFr ? "Bienvenue sur AMIGO1" : "مرحباً بك في AMIGO1"}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isFr
                  ? "Votre assistant personnel bilingue avec compétences sur mesure, règles d'accord et protection par code PIN."
                  : "مساعدك الشخصي الذكي باللغتين العربية والفرنسية مع بناء المهارات وقواعد الاتفاق وحماية Smart Guard."}
              </p>
            </div>

            <div className="space-y-2 text-xs text-slate-500 border-y border-slate-100 py-4">
              <p>
                {isFr
                  ? "· Discussion intelligente et recherche web"
                  : "· محادثة ذكية وبحث مباشر في الويب"}
              </p>
              <p>
                {isFr
                  ? "· Règles d'accord et commandes réutilisables"
                  : "· قواعد اتفاق دائمة وأوامر جاهزة"}
              </p>
              <p>
                {isFr
                  ? "· Constructeur de compétences et verrouillage PIN"
                  : "· بناء مهارات مخصصة وحماية برمز PIN"}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors min-h-[48px]"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span className="w-5 h-5 rounded-full bg-white text-blue-700 flex items-center justify-center text-xs font-bold">
                  G
                </span>
              )}
              <span>
                {isFr ? "Continuer avec Google" : "المتابعة باستخدام Google"}
              </span>
            </button>

            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </div>
    );
  }

  if (needsOnboarding) {
    return (
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="min-h-dvh w-full bg-slate-100 flex flex-col"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-blue-700 text-white">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            AMIGO1
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg transition-colors min-h-[38px]"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isFr ? "العربية" : "Français"}</span>
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg transition-colors min-h-[38px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isFr ? "Quitter" : "خروج"}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center p-4">
          <form
            onSubmit={handleCompleteOnboarding}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  {isFr ? "Compléter votre profil" : "إكمال الملف الشخصي"}
                </h1>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                {error}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {isFr ? "Nom complet *" : "الاسم الكامل *"}
                </label>
                <input
                  type="text"
                  required
                  maxLength={PROFILE_LIMITS.fullNameMax}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {isFr ? "Téléphone" : "رقم الهاتف"}
                  </label>
                  <input
                    type="tel"
                    maxLength={PROFILE_LIMITS.phoneMax}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {isFr ? "Code postal" : "الرمز البريدي"}
                  </label>
                  <input
                    type="text"
                    maxLength={PROFILE_LIMITS.postalCodeMax}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {isFr ? "Adresse postale" : "العنوان البريدي"}
                </label>
                <input
                  type="text"
                  maxLength={PROFILE_LIMITS.postalAddressMax}
                  value={postalAddress}
                  onChange={(e) => setPostalAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors min-h-[46px]"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {isFr ? "Enregistrer et commencer" : "حفظ والبدء"}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
