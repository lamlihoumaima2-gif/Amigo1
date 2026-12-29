import { Check, Cpu, RefreshCw, Settings, Sparkles, SlidersHorizontal, X } from "lucide-react";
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
    id: "Gemini:gemini-flash-lite-latest",
    provider: "Gemini",
    model: "gemini-flash-lite-latest",
    modelLabel: "Gemini Flash-Lite",
    accountLabel: "Google AI Studio",
    speedTagAr: "فلاش 1 · فائق السرعة (أقل من 1ث) · صور وصوت وأدوات وبحث",
    speedTagFr: "Flash 1 · Ultra rapide (<1s) · Média, outils & web",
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
    speedTagAr: "فلاش 2 · خفيف وسريع (3.5 Lite) · صور وصوت وأدوات",
    speedTagFr: "Flash 2 · Léger & rapide (3.5 Lite) · Média & outils",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Gemini:gemini-flash-latest",
    provider: "Gemini",
    model: "gemini-flash-latest",
    modelLabel: "Gemini Flash",
    accountLabel: "Google AI Studio",
    speedTagAr: "فلاش 3 · متوازن وأقوى للمهام المتوسطة",
    speedTagFr: "Flash 3 · Équilibré & plus complet",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
  },
  {
    id: "Groq:llama-3.3-70b-versatile",
    provider: "Groq",
    model: "llama-3.3-70b-versatile",
    modelLabel: "Groq Llama-3.3-70B",
    accountLabel: "Groq Cloud",
    speedTagAr: "سريع وذكي · محادثة وأدوات نصية",
    speedTagFr: "Rapide & précis · Texte & outils",
    available: true,
    supportsMedia: false,
    supportsWebSearch: false,
  },
  {
    id: "Groq:llama-3.1-8b-instant",
    provider: "Groq",
    model: "llama-3.1-8b-instant",
    modelLabel: "Groq Llama-3.1-8B Instant",
    accountLabel: "Groq Cloud",
    speedTagAr: "استجابة فورية خفيفة جداً للمهام السريعة",
    speedTagFr: "Instantané & ultra-léger · Tâches rapides",
    available: true,
    supportsMedia: false,
    supportsWebSearch: false,
  },
  {
    id: "Gemini:gemini-4-hydrogen",
    provider: "Gemini",
    model: "gemini-4-hydrogen",
    modelLabel: "Gemini 4 Hydrogen",
    accountLabel: "Google AI Studio",
    speedTagAr: "سريع ومتوازن (Gemini 4 Hydrogen) · صور وصوت وأدوات",
    speedTagFr: "Rapide & équilibré (Gemini 4 Hydrogen) · Média & outils",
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
    speedTagAr: "تحليل عميق للمسائل المعقدة والبرمجة",
    speedTagFr: "Raisonnement avancé & code complexe",
    available: true,
    supportsMedia: true,
    supportsWebSearch: true,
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
                  ? "Laissez AMIGO1 choisir automatiquement ou sélectionnez un cerveau manuellement"
                  : "اترك AMIGO1 يختار الأنسب تلقائياً أو اختر العقل يدوياً"}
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
                {preference.mode === "manual"
                  ? isFr
                    ? "Choix manuel"
                    : "اختيار يدوي"
                  : isFr
                    ? "Sélection auto par AMIGO1"
                    : "اختيار تلقائي بواسطة AMIGO1"}
              </p>
            )}
          </div>
        </div>

        {/* Auto vs Manual Segmented Control */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => onChangePreference({ mode: "auto" })}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors min-h-[42px] ${
              preference.mode === "auto"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isFr ? "Auto (AMIGO1 choisit)" : "تلقائي (أميجو يختار الأنسب)"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const fallbackTarget =
                brains.find((b) => b.available) ?? brains[0];
              onChangePreference({
                mode: "manual",
                provider: preference.provider ?? fallbackTarget.provider,
                model: preference.model ?? fallbackTarget.model,
              });
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors min-h-[42px] ${
              preference.mode === "manual"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isFr ? "Choix manuel" : "اختيار يدوي"}
            </span>
          </button>
        </div>

        {/* Available Fast Brains List */}
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {brains.map((brain) => {
            const isManualSelected =
              preference.mode === "manual" &&
              preference.model === brain.model &&
              (!preference.provider || preference.provider === brain.provider);
            const isCurrentlyRunning =
              displayedBrain?.model === brain.model &&
              displayedBrain?.provider === brain.provider;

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
                    {isCurrentlyRunning && (
                      <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                        · {isFr ? "En cours" : "مستخدم الآن"}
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
