import { Check, Cpu, RefreshCw, Settings, X } from "lucide-react";
import type {
  ActiveBrainState,
  AppLang,
  AvailableBrainOption,
  BrainPreference,
  SystemKeysStatus,
} from "../types";

interface BrainPickerModalProps {
  open: boolean;
  lang: AppLang;
  activeBrain: ActiveBrainState | null;
  status: SystemKeysStatus | null;
  loading: boolean;
  preference: BrainPreference;
  onChangePreference: (next: BrainPreference) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

const FALLBACK_BRAINS: AvailableBrainOption[] = [
  {
    id: "Gemini:gemini-3.1-flash-lite",
    provider: "Gemini",
    model: "gemini-3.1-flash-lite",
    modelLabel: "Gemini 3.1 Flash-Lite",
    accountLabel: "Google AI Studio",
    speedTagAr: "فائق السرعة (~0.5ث فعلياً) · صور وصوت وأدوات وبحث",
    speedTagFr: "Ultra rapide (~0,5s réel) · Média, outils & web",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Gemini:gemini-3.5-flash-lite",
    provider: "Gemini",
    model: "gemini-3.5-flash-lite",
    modelLabel: "Gemini 3.5 Lite",
    accountLabel: "Google AI Studio",
    speedTagAr: "خفيف ومتوازن (~4ث) · مستقر مع الأدوات والبرمجة",
    speedTagFr: "Léger & équilibré (~4s) · Stable avec outils & code",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Gemini:gemini-helium",
    provider: "Gemini",
    model: "gemini-helium",
    modelLabel: "Gemini Helium",
    accountLabel: "Google AI Studio",
    speedTagAr: "جيميني هيليوم الذكي (~2ث) · تحليل عميق وصور وأدوات وبحث",
    speedTagFr: "Gemini Helium (~2s) · Analyse avancée, média & outils",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Gemini:gemini-flash-lite-latest",
    provider: "Gemini",
    model: "gemini-flash-lite-latest",
    modelLabel: "Gemini Flash-Lite",
    accountLabel: "Google AI Studio",
    speedTagAr: "سريع ومستقر (~1.5ث) · صور وصوت وأدوات وبحث",
    speedTagFr: "Rapide & stable (~1,5s) · Média, outils & web",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Gemini:gemini-3-flash-preview",
    provider: "Gemini",
    model: "gemini-3-flash-preview",
    modelLabel: "Gemini 3 Flash",
    accountLabel: "Google AI Studio",
    speedTagAr: "ذكي وسريع (~1ث) · برمجة وأدوات وصور وبحث",
    speedTagFr: "Rapide & intelligent (~1s) · Code, outils & média",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Groq:openai/gpt-oss-120b",
    provider: "Groq",
    model: "openai/gpt-oss-120b",
    modelLabel: "Groq GPT-OSS 120B",
    accountLabel: "Groq Cloud",
    speedTagAr: "قوي جداً وسريع (120B) · يدعم الأدوات والبرمجة",
    speedTagFr: "Puissant & rapide (120B) · Outils & code",
    available: true,
    supportsMedia: false,
    supportsWebSearch: false,
  },
  {
    id: "Groq:qwen/qwen3.8-27b",
    provider: "Groq",
    model: "qwen/qwen3.8-27b",
    modelLabel: "Groq Qwen 3.8 27B",
    accountLabel: "Groq Cloud",
    speedTagAr: "متوازن وسريع (Qwen 27B) · ممتاز للعربية والبرمجة",
    speedTagFr: "Équilibré & rapide (Qwen 27B) · Arabe & code",
    available: true,
    supportsMedia: false,
    supportsWebSearch: false,
  },
  {
    id: "Groq:openai/gpt-oss-20b",
    provider: "Groq",
    model: "openai/gpt-oss-20b",
    modelLabel: "Groq GPT-OSS 20B",
    accountLabel: "Groq Cloud",
    speedTagAr: "خفيف وفائق السرعة (20B) · للمحادثة والأدوات",
    speedTagFr: "Léger & ultra-rapide (20B) · Chat & outils",
    available: true,
    supportsMedia: false,
    supportsWebSearch: false,
  },
];

export function BrainPickerModal({
  open,
  lang,
  activeBrain,
  status,
  loading,
  preference,
  onChangePreference,
  onRefresh,
  onOpenSettings,
  onClose,
}: BrainPickerModalProps) {
  if (!open) return null;

  const isFr = lang === "fr";
  const brains =
    status?.availableBrains && status.availableBrains.length > 0
      ? status.availableBrains
      : FALLBACK_BRAINS;
  const displayedBrain = activeBrain ?? status?.activeDefault ?? null;
  const groqKeyInvalid = Boolean(status?.probes?.groq && !status.probes.groq.ok);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto bg-white text-slate-900 border border-slate-200 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {isFr ? "Cerveaux IA rapides" : "العقول السريعة المتاحة"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isFr
                  ? "Sélection manuelle uniquement — aucun changement sans votre accord"
                  : "اختيار يدوي بالكامل — لا يتم التبديل بين العقول إلا بعد موافقتك"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label={isFr ? "Actualiser" : "تحديث"}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50 min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isFr ? "Fermer" : "إغلاق"}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Currently Active Brain */}
        <div className="py-3 border-y border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">
              {isFr ? "Cerveau utilisé actuellement" : "العقل المستخدم حالياً"}
            </p>
            <p className="text-sm font-bold text-blue-700 truncate mt-0.5">
              {displayedBrain
                ? displayedBrain.modelLabel
                : isFr
                  ? "Aucun configuré"
                  : "غير مُعدّ"}
            </p>
            {displayedBrain && (
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {displayedBrain.accountLabel}
                {" · "}
                {isFr ? "Choix manuel" : "اختيار يدوي"}
              </p>
            )}
          </div>
        </div>

        {groqKeyInvalid && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed space-y-1">
            <p className="font-bold">
              {isFr
                ? "Clé Groq invalide ou expirée (401)"
                : "مفتاح Groq الحالي مرفوض أو منتهي الصلاحية (401)"}
            </p>
            <p className="text-[11px] text-amber-900">
              {isFr
                ? "Créez une nouvelle clé sur console.groq.com/keys, mettez à jour GROQ_API_KEY dans les secrets/Vercel puis redéployez. En attendant, tous les cerveaux Gemini fonctionnent."
                : "يرجى إنشاء مفتاح جديد من console.groq.com/keys وتحديث GROQ_API_KEY في الأسرار وإعدادات Vercel ثم إعادة النشر. حالياً جميع عقول Gemini تعمل بشكل طبيعي."}
            </p>
          </div>
        )}

        {/* Available Fast Brains List (Manual Only) */}
        <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
          {brains.map((brain) => {
            const activeModel = preference.model ?? displayedBrain?.model;
            const activeProvider = preference.provider ?? displayedBrain?.provider;
            const isManualSelected =
              activeModel === brain.model &&
              (!activeProvider || activeProvider === brain.provider);
            const isCurrentlyRunning =
              displayedBrain?.model === brain.model &&
              displayedBrain?.provider === brain.provider;
            const isGroqInvalidRow = brain.provider === "Groq" && groqKeyInvalid;

            return (
              <button
                key={brain.id}
                type="button"
                disabled={!brain.available}
                onClick={() =>
                  onChangePreference({
                    mode: "manual",
                    provider: brain.provider,
                    model: brain.model,
                  })
                }
                className={`w-full py-3 px-2.5 flex items-center justify-between gap-3 text-start transition-colors rounded-lg my-0.5 min-h-[54px] ${
                  !brain.available
                    ? "opacity-45 cursor-not-allowed"
                    : isGroqInvalidRow
                      ? "bg-amber-50/60 hover:bg-amber-50 text-slate-800"
                      : isManualSelected
                        ? "bg-blue-50 text-blue-900"
                        : "hover:bg-slate-50 text-slate-900"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold truncate">
                      {brain.modelLabel}
                    </span>
                    {isCurrentlyRunning && !isGroqInvalidRow && (
                      <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                        · {isFr ? "En cours" : "مستخدم الآن"}
                      </span>
                    )}
                    {isGroqInvalidRow && (
                      <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded shrink-0">
                        {isFr ? "Clé 401" : "مفتاح غير صالح"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-snug">
                    {brain.accountLabel}
                    {" · "}
                    {isFr ? brain.speedTagFr : brain.speedTagAr}
                  </p>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  {!brain.available ? (
                    <span className="text-[11px] font-medium text-amber-700">
                      {isFr ? "Clé manquante" : "مفتاح ناقص"}
                    </span>
                  ) : isManualSelected ? (
                    <Check className="w-4 h-4 text-blue-700" />
                  ) : (
                    <span className="text-[11px] font-medium text-slate-400">
                      {isFr ? "Choisir" : "اختيار"}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg min-h-[40px]"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{isFr ? "Clés & Paramètres" : "المفاتيح والإعدادات"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg min-h-[40px]"
          >
            {isFr ? "Terminé" : "تم"}
          </button>
        </div>
      </div>
    </div>
  );
}
