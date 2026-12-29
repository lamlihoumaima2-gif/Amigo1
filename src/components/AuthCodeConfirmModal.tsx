import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Lock, X } from "lucide-react";
import type { AppLang } from "../types";
import {
  verifyAgreedPersonalCode,
  type AppCodeFormat,
} from "../utils/smartGuardPin";

interface AuthCodeConfirmModalProps {
  open: boolean;
  lang: AppLang;
  defaultFormat?: AppCodeFormat;
  title?: string;
  description?: string;
  onCancel: () => void;
  onConfirmed: () => void;
}

export function AuthCodeConfirmModal({
  open,
  lang,
  defaultFormat = "at_hash",
  title,
  description,
  onCancel,
  onConfirmed,
}: AuthCodeConfirmModalProps) {
  const isFr = lang === "fr";
  const [format, setFormat] = useState<AppCodeFormat>(defaultFormat);
  const [digits, setDigits] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setFormat(defaultFormat);
      setDigits("");
      setError("");
    }
  }, [open, defaultFormat]);

  if (!open) return null;

  const prefixChar = format === "at_hash" ? "@" : "#";
  const suffixChar = format === "at_hash" ? "#" : "@";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = digits.replace(/\D/g, "");
    if (!cleaned) {
      setError(
        isFr
          ? "Entrez le code convenu dans votre profil."
          : "أدخل الرمز المتفق عليه في صفحتك الشخصية."
      );
      return;
    }
    setBusy(true);
    const ok = await verifyAgreedPersonalCode(cleaned, format);
    setBusy(false);
    if (ok) {
      setDigits("");
      setError("");
      onConfirmed();
    } else {
      setError(
        isFr
          ? "Code incorrect. Modification annulée."
          : "الرمز غير صحيح. لم يتم تغيير الحالة."
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        setDigits("");
        setError("");
        onCancel();
      }}
    >
      <form
        dir={isFr ? "ltr" : "rtl"}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs bg-white text-slate-900 rounded-3xl p-5 space-y-4 shadow-2xl border border-slate-200"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {title ||
                  (isFr ? "Code requis" : "تأكيد بالرمز الشخصي")}
              </h3>
              <p className="text-[11px] text-slate-500 leading-snug">
                {description ||
                  (isFr
                    ? "Entrez votre code personnel pour changer l'état."
                    : "أدخل الرمز المتفق عليه لتغيير حالة القفل.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDigits("");
              setError("");
              onCancel();
            }}
            aria-label={isFr ? "Fermer" : "إغلاق"}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2" dir="ltr">
          <button
            type="button"
            onClick={() => setFormat("at_hash")}
            className={`py-2 rounded-xl text-xs font-bold font-mono transition-colors ${
              format === "at_hash"
                ? "bg-amber-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            @ •••• #
          </button>
          <button
            type="button"
            onClick={() => setFormat("hash_at")}
            className={`py-2 rounded-xl text-xs font-bold font-mono transition-colors ${
              format === "hash_at"
                ? "bg-amber-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            # •••• @
          </button>
        </div>

        <div
          dir="ltr"
          className="flex items-center bg-slate-50 border border-amber-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-amber-500"
        >
          <span className="px-3 py-2.5 text-sm font-bold text-amber-700 border-r border-amber-200 font-mono">
            {prefixChar}
          </span>
          <input
            type={show ? "text" : "password"}
            inputMode="numeric"
            autoFocus
            maxLength={6}
            value={digits}
            onChange={(e) => {
              setDigits(e.target.value.replace(/\D/g, "").slice(0, 6));
              setError("");
            }}
            placeholder={isFr ? "4–6 chiffres" : "4–6 أرقام"}
            className="flex-1 px-2.5 py-2.5 text-center text-sm font-mono tracking-[0.3em] bg-transparent focus:outline-none min-w-0"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={isFr ? "Afficher/Masquer" : "إظهار/إخفاء"}
            className="p-2 text-slate-400 hover:text-slate-700"
          >
            {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <span className="px-3 py-2.5 text-sm font-bold text-amber-700 border-l border-amber-200 font-mono">
            {suffixChar}
          </span>
        </div>

        {error && (
          <p className="text-center text-xs text-red-600 font-medium">{error}</p>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setDigits("");
              setError("");
              onCancel();
            }}
            className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
          >
            {isFr ? "Annuler" : "إلغاء"}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{isFr ? "Confirmer" : "تأكيد"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
