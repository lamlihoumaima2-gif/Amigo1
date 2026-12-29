import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type {
  ActiveBrainState,
  AppLang,
  BrainPreference,
  EnvVarStatusItem,
  SystemKeysStatus,
} from "../types";

interface ActiveBrainStatusCardProps {
  lang: AppLang;
  activeBrain: ActiveBrainState | null;
  status: SystemKeysStatus | null;
  loading: boolean;
  brainPreference: BrainPreference;
  onChangeBrainPreference: (next: BrainPreference) => void;
  onRefresh: () => void;
}

const KEY_INFO: Record<
  string,
  { ar: string; fr: string; badgeAr: string; badgeFr: string }
> = {
  GEMINI_API_KEY: {
    ar: "Google AI Studio — المحادثة الأساسية والبحث",
    fr: "Google AI Studio — Chat principal et recherche",
    badgeAr: "ذكاء",
    badgeFr: "IA",
  },
  GROQ_API_KEY: {
    ar: "Groq Cloud — بديل سريع مجاني (Llama 3.3 70B)",
    fr: "Groq Cloud — Relais rapide gratuit (Llama 3.3 70B)",
    badgeAr: "ذكاء",
    badgeFr: "IA",
  },
  GITHUB_TOKEN: {
    ar: "صلاحية القراءة والتعديل التلقائي على المستودع",
    fr: "Accès autonome en lecture/écriture au dépôt",
    badgeAr: "GitHub",
    badgeFr: "GitHub",
  },
  GITHUB_REPO: {
    ar: "اسم المستودع (مثال: owner/repo)",
    fr: "Nom du dépôt (ex : owner/repo)",
    badgeAr: "GitHub",
    badgeFr: "GitHub",
  },
  GITHUB_BRANCH: {
    ar: "الفرع المستهدف (غالباً main)",
    fr: "Branche cible (souvent main)",
    badgeAr: "GitHub",
    badgeFr: "GitHub",
  },
  VERCEL_TOKEN: {
    ar: "رمز التحقق من النشر وبيئة Vercel",
    fr: "Jeton de suivi Vercel (serveur uniquement)",
    badgeAr: "Vercel",
    badgeFr: "Vercel",
  },
  VERCEL_PROJECT_ID: {
    ar: "معرّف مشروع Vercel المرتبط بالتطبيق",
    fr: "Identifiant du projet Vercel associé",
    badgeAr: "Vercel",
    badgeFr: "Vercel",
  },
};

const FALLBACK_KEYS: EnvVarStatusItem[] = [
  { key: "GROQ_API_KEY", category: "ai", configured: false, maskedValue: null, isSecret: true },
  { key: "VERCEL_TOKEN", category: "vercel", configured: false, maskedValue: null, isSecret: true },
  { key: "VERCEL_PROJECT_ID", category: "vercel", configured: false, maskedValue: null, isSecret: true },
  { key: "GEMINI_API_KEY", category: "ai", configured: false, maskedValue: null, isSecret: true },
  { key: "GITHUB_TOKEN", category: "github", configured: false, maskedValue: null, isSecret: true },
  { key: "GITHUB_REPO", category: "github", configured: false, maskedValue: null, isSecret: false },
  { key: "GITHUB_BRANCH", category: "github", configured: false, maskedValue: null, isSecret: false },
];

export function ActiveBrainStatusCard({
  lang,
  activeBrain,
  status,
  loading,
  brainPreference,
  onChangeBrainPreference,
  onRefresh,
}: ActiveBrainStatusCardProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const isFr = lang === "fr";

  const copyText = (text: string, id: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedId(id);
        window.setTimeout(() => {
          setCopiedId((curr) => (curr === id ? null : curr));
        }, 1600);
      });
    }
  };

  const displayedBrain = activeBrain ?? status?.activeDefault ?? null;
  const availableBrains = status?.availableBrains ?? [];
  const rawItems =
    status?.items && status.items.length > 0 ? status.items : FALLBACK_KEYS;

  // Put missing keys first so the user sees what remains to be filled immediately
  const items = [...rawItems].sort((a, b) => {
    if (a.configured === b.configured) return 0;
    return a.configured ? 1 : -1;
  });

  const missingItems = items.filter((i) => !i.configured);
  const configuredCount = items.length - missingItems.length;

  const missingTemplate = missingItems.map((i) => `${i.key}=`).join("\n");
  const fullTemplate = items.map((i) => `${i.key}=`).join("\n");

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              {isFr ? "Cerveaux & Clés serveur" : "العقول السريعة ومفاتيح الخادم"}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isFr
                ? "État en direct des cerveaux IA et variables configurées"
                : "العقل المستخدم حالياً والاختيار التلقائي أو اليدوي"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label={isFr ? "Actualiser l'état" : "تحديث الحالة"}
          className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-50 min-h-[34px] min-w-[34px] shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Live Active Brain Monitor & Mode Switcher */}
      <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              {isFr ? "Cerveau utilisé actuellement" : "العقل المستخدم حالياً"}
            </span>
            <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700">
              {configuredCount}/{items.length} {isFr ? "prêts" : "جاهزة"}
            </span>
          </div>
          {displayedBrain ? (
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-blue-700 truncate">
                {displayedBrain.modelLabel}
              </p>
              <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-1.5">
                <span>{displayedBrain.accountLabel}</span>
                {displayedBrain.maskedKey && (
                  <span dir="ltr" className="font-mono text-[11px] text-slate-500">
                    ({displayedBrain.maskedKey})
                  </span>
                )}
                <span>·</span>
                <span className="text-slate-700 font-medium">
                  {brainPreference.mode === "manual"
                    ? isFr
                      ? "Manuel"
                      : "اختيار يدوي"
                    : isFr
                      ? "Auto (AMIGO1)"
                      : "تلقائي (أميجو)"}
                </span>
              </p>
            </div>
          ) : (
            <p className="text-xs text-amber-700 font-medium">
              {isFr
                ? "Aucun fournisseur IA configuré sur le serveur."
                : "لا يوجد أي مزوّد ذكاء اصطناعي مُعدّ على الخادم حالياً."}
            </p>
          )}
        </div>

        {/* Auto vs Manual Segmented Control */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeBrainPreference({ mode: "auto" })}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-semibold rounded-md transition-colors min-h-[36px] ${
              brainPreference.mode === "auto"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {isFr ? "Auto (AMIGO1)" : "تلقائي (أميجو يختار)"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const firstAvail =
                availableBrains.find((b) => b.available) ?? availableBrains[0];
              onChangeBrainPreference({
                mode: "manual",
                provider: brainPreference.provider ?? firstAvail?.provider,
                model: brainPreference.model ?? firstAvail?.model,
              });
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-semibold rounded-md transition-colors min-h-[36px] ${
              brainPreference.mode === "manual"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span className="truncate">
              {isFr ? "Manuel" : "اختيار يدوي"}
            </span>
          </button>
        </div>

        {/* List of Fast Available Brains */}
        {availableBrains.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
            {availableBrains.map((brain) => {
              const isManualSelected =
                brainPreference.mode === "manual" &&
                brainPreference.model === brain.model &&
                (!brainPreference.provider ||
                  brainPreference.provider === brain.provider);
              const isCurrentlyRunning =
                displayedBrain?.model === brain.model &&
                displayedBrain?.provider === brain.provider;

              return (
                <button
                  key={brain.id}
                  type="button"
                  disabled={!brain.available}
                  onClick={() =>
                    onChangeBrainPreference({
                      mode: "manual",
                      provider: brain.provider,
                      model: brain.model,
                    })
                  }
                  className={`w-full py-2 px-2 flex items-center justify-between gap-2 text-start rounded-md transition-colors min-h-[44px] ${
                    !brain.available
                      ? "opacity-45 cursor-not-allowed"
                      : isManualSelected
                        ? "bg-blue-50 text-blue-900"
                        : "hover:bg-slate-50 text-slate-900"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold truncate">
                        {brain.modelLabel}
                      </span>
                      {isCurrentlyRunning && (
                        <span className="text-[10px] font-semibold text-emerald-700 shrink-0">
                          · {isFr ? "En cours" : "نشط الآن"}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {isFr ? brain.speedTagFr : brain.speedTagAr}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {isManualSelected ? (
                      <Check className="w-4 h-4 text-blue-700" />
                    ) : (
                      <span className="text-[10px] font-medium text-slate-400">
                        {brain.available
                          ? isFr
                            ? "Choisir"
                            : "اختيار"
                          : isFr
                            ? "Indisp."
                            : "غير متاح"}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Security Boundary & Where to Paste Notice */}
      <div className="flex items-start gap-2 rounded-lg bg-blue-50/80 border border-blue-200 p-2.5 text-[11px] text-blue-900 leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <p>
          {isFr
            ? "Les clés secrètes (comme GROQ_API_KEY) ne se collent jamais dans le navigateur. Collez votre clé dans AI Studio (Settings > Secrets) ou Vercel (Environment Variables), puis actualisez."
            : "لأمانك، لا تُلصق المفاتيح السرية (مثل GROQ_API_KEY) داخل المتصفح. الصق قيمة المفتاح في إعدادات الأسرار في AI Studio (Settings > Secrets) أو في Vercel (Environment Variables) ثم اضغط زر التحديث أعلاه."}
        </p>
      </div>

      {/* Single Unified Box for ALL 8 Server Env Vars (Status Only) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-3 py-2.5 bg-slate-100/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <KeyRound className="w-3.5 h-3.5 text-blue-700 shrink-0" />
            <span>
              {missingItems.length === 0
                ? isFr
                  ? `Toutes les variables serveur sont prêtes (${items.length}/${items.length})`
                  : `جميع متغيرات الخادم مفعّلة (${items.length}/${items.length})`
                : isFr
                  ? `Variables serveur (${missingItems.length} manquantes)`
                  : `متغيرات الخادم (${missingItems.length} بانتظار الإضافة في Secrets)`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {missingItems.length > 0 && (
              <button
                type="button"
                onClick={() => copyText(missingTemplate, "__missing__")}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-medium text-amber-800 min-h-[28px]"
              >
                {copiedId === "__missing__" ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>{isFr ? "Copié" : "تم النسخ"}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{isFr ? "Noms manquants" : "نسخ أسماء الناقصة"}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => copyText(fullTemplate, "__all__")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-700 min-h-[28px]"
            >
              {copiedId === "__all__" ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span>{isFr ? "Copié" : "تم النسخ"}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>{isFr ? "Tous les noms" : "نسخ كل الأسماء"}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {items.map((item) => {
            const info = KEY_INFO[item.key];
            const isCopied = copiedId === item.key;
            return (
              <div
                key={item.key}
                className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                  item.configured ? "bg-white" : "bg-amber-50/35"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.configured ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <code
                      dir="ltr"
                      className="text-[11px] font-mono font-semibold text-slate-900 truncate"
                    >
                      {item.key}
                    </code>
                    {info && (
                      <span className="text-[10px] font-medium text-slate-500 shrink-0">
                        · {isFr ? info.badgeFr : info.badgeAr}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    {info && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {isFr ? info.fr : info.ar}
                      </p>
                    )}
                    {item.configured && item.maskedValue ? (
                      <span
                        dir="ltr"
                        className="text-[10px] font-mono font-medium text-emerald-700 shrink-0"
                      >
                        {item.maskedValue}
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-amber-700 shrink-0">
                        {isFr ? "À coller dans Secrets" : "أضفه في Secrets / Vercel"}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(item.key, item.key)}
                  title={isFr ? `Copier le nom ${item.key}` : `نسخ اسم المتغير ${item.key}`}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 shrink-0 min-h-[30px]"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      <span>{isFr ? "Copié" : "نُسخ"}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>{isFr ? "Nom" : "نسخ الاسم"}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
