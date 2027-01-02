import "dotenv/config";
import { createServer as createHttpServer } from "http";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { WebSocketServer, type WebSocket } from "ws";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Live API (BidiGenerateContent) and TTS require v1beta
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const VIDEO_VISION_MODEL = "gemini-3.1-flash-lite";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const LIVE_VIDEO_MODEL = "gemini-4-live";

const CHAT_MODEL = "gemini-3.5-flash-lite";
const CODING_MODEL = "gemini-3.5-flash-lite";

function getGeminiTimeoutMs(model: string, hasBinaryMedia: boolean): number {
  if (
    model === "gemini-flash-latest" ||
    model === "gemini-3.5-flash" ||
    model === "gemini-3.6-flash"
  ) {
    return 90000;
  }
  return hasBinaryMedia ? 60000 : 45000;
}

type ProviderName = "Gemini" | "Groq";

type RouterCandidate = {
  provider: ProviderName;
  model: string;
};

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

function getCleanGroqKey(): string {
  let raw = (process.env.GROQ_API_KEY || "").trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    raw = raw.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(raw)) {
    raw = raw.replace(/^bearer\s+/i, "").trim();
  }
  return raw;
}

function needsWebSearch(text: string): boolean {
  return /(https?:\/\/|ابحث|بحث|دور|تصفح|رابط|موقع|أخبار|اخبار|اليوم|الطقس|سعر|أسعار|اسعار|حاليا|حالياً|جديد|نتيجة|مباراة|ترند|من هو|متى|أين|اين|cherche|recherche|actualit|météo|meteo|prix|aujourd'hui|news|weather|latest|current|price|2026)/i.test(
    text
  );
}

function needsCodingModel(text: string): boolean {
  return /(code|fix|update|github|api|refactor|debug|script|bug|function|typescript|javascript|react|vercel|compétence|competence|règle|regle|commande|كود|تعديل|برمجة|برمج|إصلاح|اصلاح|تحديث|تطوير|مهارة|مهارات|قاعدة|قواعد|أمر|امر|ملف|دالة|خطأ)/i.test(
    text
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED") || raw.toLowerCase().includes("quota") || raw.toLowerCase().includes("rate limit");
}

function needsRepoTools(text: string): boolean {
  return /(github|vercel|repo|commit|deploy|redeploy|color|colors|theme|style|css|tailwind|ui|design|layout|patch|button|buttons|icon|page|tab|component|delete|remove|file|files|feature|firebase|search_in_file|fetch|check|monitor|screen|header|toolbar|sidebar|email|mail|brain|yourself|structure|where|لون|ألوان|الوان|جمالية|تصميم|تلوين|واجهة|ثيم|سمة|أخضر|اخضر|أزرق|ازرق|بنفسجي|أحمر|احمر|ذهبي|برتقالي|داكن|ليلي|فاتح|مظهر|أبيض|أسود|اسود|وردي|سماوي|تغيير|تعديل|تحديث|برمجة|كود|كودك|ملف|ملفات|ميزة|أداة|اداة|تطبيق|تطبيقات|مستودع|جيت|جيتهب|جيت هب|فيرسيل|فيرسال|فايربيس|نشر|زر|أزرار|ازرار|الأزرار|الازرار|أيقونة|ايقونة|صفحة|صفحات|احذف|حذف|أضف|اضف|خلفية|شريط|قائمة|خط|نسخ|مشروع|فحص|تفقد|روابط|الروابط|خانة|رابط|اربط|ربط|مرتبط|تراخيص|صلاحيات|تقدر|تستطيع|احكم|بنفسك|نفسك|نفسه|عن نفسك|عن نفسه|لوحده|لوحدك|نفذ|افعل|اقرأ|اقرا|شاشة|شاشه|الشاشة|ترى|ماذا ترى|هيكل|مكونات|أين|اين|موجود|موجودة|بجانب|أعلى|اعلى|أسفل|اسفل|إيميل|ايميل|بريد|براميتر|تلخيص|عقول|العقول|couleur|thème|theme|sombre|clair|vert|rouge|violet|noir|rose|bleu|modifier|changer|créer|supprimer|fichier|dépôt|déployer|boutons?|icône|page|liens?|vérifier|lire|écran|ecran|vois|toi-même|interface|barre|menu|onglet|composant|structure)/i.test(
    text
  );
}

type BrainPreferenceInput = {
  mode?: string;
  provider?: string;
  model?: string;
};

type AvailableBrainItem = {
  id: string;
  provider: ProviderName;
  model: string;
  modelLabel: string;
  accountLabel: string;
  speedTagAr: string;
  speedTagFr: string;
  available: boolean;
  supportsMedia: boolean;
  supportsWebSearch: boolean;
};

function getAvailableBrains(): AvailableBrainItem[] {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  return [
    {
      id: "Gemini:gemini-3.1-flash-lite",
      provider: "Gemini",
      model: "gemini-3.1-flash-lite",
      modelLabel: formatModelLabel("gemini-3.1-flash-lite"),
      accountLabel: getProviderAccountLabel("Gemini"),
      speedTagAr: "فائق السرعة (~0.5ث فعلياً) · صور وصوت وأدوات وبحث",
      speedTagFr: "Ultra rapide (~0,5s réel) · Média, outils & web",
      available: hasGemini,
      supportsMedia: true,
      supportsWebSearch: true,
    },
    {
      id: "Gemini:gemini-3.5-flash-lite",
      provider: "Gemini",
      model: "gemini-3.5-flash-lite",
      modelLabel: formatModelLabel("gemini-3.5-flash-lite"),
      accountLabel: getProviderAccountLabel("Gemini"),
      speedTagAr: "خفيف ومتوازن (~4ث) · مستقر مع الأدوات والبرمجة",
      speedTagFr: "Léger & équilibré (~4s) · Stable avec outils & code",
      available: hasGemini,
      supportsMedia: true,
      supportsWebSearch: true,
    },
    {
      id: "Gemini:gemini-helium",
      provider: "Gemini",
      model: "gemini-helium",
      modelLabel: formatModelLabel("gemini-helium"),
      accountLabel: getProviderAccountLabel("Gemini"),
      speedTagAr: "جيميني هيليوم الذكي (~2ث) · تحليل عميق وصور وأدوات وبحث",
      speedTagFr: "Gemini Helium (~2s) · Analyse avancée, média & outils",
      available: hasGemini,
      supportsMedia: true,
      supportsWebSearch: true,
    },
    {
      id: "Gemini:gemini-flash-lite-latest",
      provider: "Gemini",
      model: "gemini-flash-lite-latest",
      modelLabel: formatModelLabel("gemini-flash-lite-latest"),
      accountLabel: getProviderAccountLabel("Gemini"),
      speedTagAr: "سريع ومستقر (~1.5ث) · صور وصوت وأدوات وبحث",
      speedTagFr: "Rapide & stable (~1,5s) · Média, outils & web",
      available: hasGemini,
      supportsMedia: true,
      supportsWebSearch: true,
    },
    {
      id: "Gemini:gemini-3-flash-preview",
      provider: "Gemini",
      model: "gemini-3-flash-preview",
      modelLabel: formatModelLabel("gemini-3-flash-preview"),
      accountLabel: getProviderAccountLabel("Gemini"),
      speedTagAr: "ذكي وسريع (~1ث) · برمجة وأدوات وصور وبحث",
      speedTagFr: "Rapide & intelligent (~1s) · Code, outils & média",
      available: hasGemini,
      supportsMedia: true,
      supportsWebSearch: true,
    },
    {
      id: "Groq:openai/gpt-oss-120b",
      provider: "Groq",
      model: "openai/gpt-oss-120b",
      modelLabel: formatModelLabel("openai/gpt-oss-120b"),
      accountLabel: getProviderAccountLabel("Groq"),
      speedTagAr: "قوي جداً وسريع (120B) · يدعم الأدوات والبرمجة",
      speedTagFr: "Puissant & rapide (120B) · Outils & code",
      available: hasGroq,
      supportsMedia: false,
      supportsWebSearch: false,
    },
    {
      id: "Groq:qwen/qwen3.8-27b",
      provider: "Groq",
      model: "qwen/qwen3.8-27b",
      modelLabel: formatModelLabel("qwen/qwen3.8-27b"),
      accountLabel: getProviderAccountLabel("Groq"),
      speedTagAr: "متوازن وسريع (Qwen 27B) · ممتاز للعربية والبرمجة",
      speedTagFr: "Équilibré & rapide (Qwen 27B) · Arabe & code",
      available: hasGroq,
      supportsMedia: false,
      supportsWebSearch: false,
    },
    {
      id: "Groq:openai/gpt-oss-20b",
      provider: "Groq",
      model: "openai/gpt-oss-20b",
      modelLabel: formatModelLabel("openai/gpt-oss-20b"),
      accountLabel: getProviderAccountLabel("Groq"),
      speedTagAr: "خفيف وفائق السرعة (20B) · للمحادثة والأدوات",
      speedTagFr: "Léger & ultra-rapide (20B) · Chat & outils",
      available: hasGroq,
      supportsMedia: false,
      supportsWebSearch: false,
    },
  ];
}

type BrainSwitchSuggestion = {
  provider: ProviderName;
  model: string;
  modelLabel: string;
  accountLabel: string;
};

function toSuggestion(brain: AvailableBrainItem): BrainSwitchSuggestion {
  return {
    provider: brain.provider,
    model: brain.model,
    modelLabel: brain.modelLabel,
    accountLabel: brain.accountLabel,
  };
}

function pickSuggestedAlternative(
  failedProvider?: ProviderName,
  failedModel?: string,
  hasBinaryMedia = false
): BrainSwitchSuggestion | null {
  const candidate = getAvailableBrains().find(
    (b) =>
      b.available &&
      !(b.provider === failedProvider && b.model === failedModel) &&
      (!hasBinaryMedia || b.supportsMedia)
  );
  return candidate ? toSuggestion(candidate) : null;
}

function selectManualBrain(
  hasBinaryMedia = false,
  brainPreference?: BrainPreferenceInput
): {
  selected: AvailableBrainItem | null;
  requestedBrain: AvailableBrainItem | null;
  unsupportedMedia: boolean;
  missingRequested: boolean;
  suggestedBrain: BrainSwitchSuggestion | null;
} {
  const brains = getAvailableBrains();

  if (brainPreference?.model) {
    const requested = brains.find(
      (b) =>
        b.model === brainPreference.model &&
        (!brainPreference.provider || b.provider === brainPreference.provider)
    );
    if (!requested || !requested.available) {
      const inferredProvider: ProviderName =
        requested?.provider ??
        (brainPreference.provider === "Groq" ? "Groq" : "Gemini");
      const inferredRequested: AvailableBrainItem = requested ?? {
        id: `${inferredProvider}:${brainPreference.model}`,
        provider: inferredProvider,
        model: brainPreference.model,
        modelLabel: formatModelLabel(brainPreference.model),
        accountLabel: getProviderAccountLabel(inferredProvider),
        speedTagAr: "",
        speedTagFr: "",
        available: false,
        supportsMedia: inferredProvider === "Gemini",
        supportsWebSearch: inferredProvider === "Gemini",
      };
      return {
        selected: null,
        requestedBrain: inferredRequested,
        unsupportedMedia: false,
        missingRequested: true,
        suggestedBrain: pickSuggestedAlternative(
          inferredRequested.provider,
          inferredRequested.model,
          hasBinaryMedia
        ),
      };
    }
    if (hasBinaryMedia && !requested.supportsMedia) {
      return {
        selected: null,
        requestedBrain: requested,
        unsupportedMedia: true,
        missingRequested: false,
        suggestedBrain: pickSuggestedAlternative(
          requested.provider,
          requested.model,
          true
        ),
      };
    }
    return {
      selected: requested,
      requestedBrain: requested,
      unsupportedMedia: false,
      missingRequested: false,
      suggestedBrain: null,
    };
  }

  const defaultBrain =
    brains.find((b) => b.available && b.model === "gemini-3.5-flash-lite") ??
    brains.find((b) => b.available) ??
    null;

  if (!defaultBrain) {
    return {
      selected: null,
      requestedBrain: null,
      unsupportedMedia: false,
      missingRequested: false,
      suggestedBrain: null,
    };
  }

  if (hasBinaryMedia && !defaultBrain.supportsMedia) {
    return {
      selected: null,
      requestedBrain: defaultBrain,
      unsupportedMedia: true,
      missingRequested: false,
      suggestedBrain: pickSuggestedAlternative(
        defaultBrain.provider,
        defaultBrain.model,
        true
      ),
    };
  }

  return {
    selected: defaultBrain,
    requestedBrain: defaultBrain,
    unsupportedMedia: false,
    missingRequested: false,
    suggestedBrain: null,
  };
}

const TRACKED_ENV_VARS: Array<{
  key: string;
  category: "ai" | "github" | "vercel";
  isSecret: boolean;
}> = [
  { key: "GEMINI_API_KEY", category: "ai", isSecret: true },
  { key: "GROQ_API_KEY", category: "ai", isSecret: true },
  { key: "GITHUB_TOKEN", category: "github", isSecret: true },
  { key: "GITHUB_REPO", category: "github", isSecret: false },
  { key: "GITHUB_BRANCH", category: "github", isSecret: false },
  { key: "VERCEL_TOKEN", category: "vercel", isSecret: true },
  { key: "VERCEL_PROJECT_ID", category: "vercel", isSecret: true },
];

function maskSecretSuffix(raw: string | undefined): string | null {
  const trimmed = raw?.trim() || "";
  if (!trimmed) return null;
  if (trimmed.length < 8) return "••••";
  return `...${trimmed.slice(-4)}`;
}

function getProviderAccountLabel(provider: ProviderName): string {
  if (provider === "Gemini") return "Google AI Studio";
  return "Groq Cloud";
}

function getProviderMaskedKey(provider: ProviderName): string | null {
  if (provider === "Gemini") return maskSecretSuffix(process.env.GEMINI_API_KEY);
  return maskSecretSuffix(process.env.GROQ_API_KEY);
}

function formatModelLabel(model: string): string {
  switch (model) {
    case "gemini-3.1-flash-lite":
      return "Gemini 3.1 Flash-Lite";
    case "gemini-3-flash-preview":
      return "Gemini 3 Flash";
    case "gemini-3.5-flash":
      return "Gemini 3.5 Flash";
    case "gemini-3.6-flash":
      return "Gemini 3.6 Flash";
    case "gemini-flash-lite-latest":
      return "Gemini Flash-Lite";
    case "gemini-3.5-flash-lite":
      return "Gemini 3.5 Lite";
    case "gemini-flash-latest":
      return "Gemini Flash";
    case "gemini-helium":
      return "Gemini Helium";
    case "gemini-4-hydrogen":
      return "Gemini 4 Hydrogen";
    case "openai/gpt-oss-120b":
      return "Groq GPT-OSS 120B";
    case "qwen/qwen3.8-27b":
      return "Groq Qwen 3.8 27B";
    case "openai/gpt-oss-20b":
      return "Groq GPT-OSS 20B";
    case "llama-3.3-70b-versatile":
      return "Groq Llama-3.3-70B";
    case "llama-3.1-8b-instant":
      return "Groq Llama-3.1-8B Instant";
    default:
      return model;
  }
}

function getSystemKeysStatus() {
  const items = TRACKED_ENV_VARS.map(({ key, category, isSecret }) => {
    const raw = process.env[key]?.trim() || "";
    const configured = raw.length > 0;
    const maskedValue = !configured
      ? null
      : isSecret
        ? maskSecretSuffix(raw)
        : raw.slice(0, 80);
    return {
      key,
      category,
      configured,
      maskedValue,
      isSecret,
    };
  });

  const missingKeys = items.filter((i) => !i.configured).map((i) => i.key);
  const configuredKeys = items.filter((i) => i.configured).map((i) => i.key);

  const providers: Array<{
    provider: ProviderName;
    accountLabel: string;
    configured: boolean;
    maskedKey: string | null;
    defaultModel: string;
    defaultModelLabel: string;
  }> = [
    {
      provider: "Gemini",
      accountLabel: getProviderAccountLabel("Gemini"),
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      maskedKey: getProviderMaskedKey("Gemini"),
      defaultModel: "gemini-flash-lite-latest",
      defaultModelLabel: formatModelLabel("gemini-flash-lite-latest"),
    },
    {
      provider: "Groq",
      accountLabel: getProviderAccountLabel("Groq"),
      configured: Boolean(process.env.GROQ_API_KEY?.trim()),
      maskedKey: getProviderMaskedKey("Groq"),
      defaultModel: "openai/gpt-oss-120b",
      defaultModelLabel: formatModelLabel("openai/gpt-oss-120b"),
    },
  ];

  const { selected: defaultBrain } = selectManualBrain(false);
  const activeDefault = defaultBrain
    ? {
        provider: defaultBrain.provider,
        model: defaultBrain.model,
        modelLabel: defaultBrain.modelLabel,
        accountLabel: defaultBrain.accountLabel,
        maskedKey: getProviderMaskedKey(defaultBrain.provider),
        routingMode: "manual" as const,
      }
    : null;

  return {
    items,
    missingKeys,
    configuredKeys,
    providers,
    availableBrains: getAvailableBrains(),
    githubReady: Boolean(
      process.env.GITHUB_TOKEN?.trim() && process.env.GITHUB_REPO?.trim()
    ),
    vercelReady: Boolean(
      process.env.VERCEL_TOKEN?.trim() && process.env.VERCEL_PROJECT_ID?.trim()
    ),
    activeDefault,
  };
}

async function callOpenAICompatibleChat(
  endpoint: string,
  apiKey: string,
  model: string,
  systemInstruction: string,
  messages: ChatInputMessage[],
  extraHeaders?: Record<string, string>
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(extraHeaders ?? {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemInstruction },
          ...messages.map((m) => ({
            role: m.sender === "ai" ? "assistant" : "user",
            content: m.text,
          })),
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}: ${errBody.slice(0, 240)}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Empty completion returned");
    }
    return content.trim();
  } finally {
    clearTimeout(timeout);
  }
}

type Lang = "ar" | "fr";

type ChatInputAttachment = {
  kind: "image" | "audio" | "file";
  name: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
};

type ChatInputMessage = {
  sender: "user" | "ai";
  text: string;
  attachments?: ChatInputAttachment[];
};

type ExecutedAction =
  | {
      type: "addAgreementRule";
      label: string;
      payload: { title: string; rule: string };
    }
  | {
      type: "saveCommand";
      label: string;
      payload: { name: string; prompt: string; description: string };
    }
  | {
      type: "learnAndBuildSkill";
      label: string;
      payload: {
        skillName: string;
        understoodSummary: string;
        rules: string[];
        requiredFields: string[];
      };
    }
  | {
      type: "githubAction";
      label: string;
      payload: {
        operation: "list_files" | "read_file" | "write_file" | "delete_file" | "blocked";
        path?: string;
        commitUrl?: string | null;
      };
    }
  | {
      type: "updateUserProfile";
      label: string;
      payload: {
        fullName?: string;
        phone?: string;
        postalCode?: string;
        postalAddress?: string;
        country?: string;
      };
    }
  | {
      type: "addSkillEntry";
      label: string;
      payload: {
        skillName: string;
        values: Record<string, string>;
      };
    }
  | {
      type: "toggleAgreementRule";
      label: string;
      payload: {
        title: string;
        enabled: boolean;
      };
    }
  | {
      type: "updateAgreementRule";
      label: string;
      payload: {
        title: string;
        newTitle?: string;
        rule: string;
        enabled?: boolean;
      };
    }
  | {
      type: "deleteAgreementRule";
      label: string;
      payload: {
        title: string;
      };
    }
  | {
      type: "deleteCommand";
      label: string;
      payload: {
        name: string;
      };
    }
  | {
      type: "deleteSkill";
      label: string;
      payload: {
        skillName: string;
      };
    }
  | {
      type: "addConnectedLink";
      label: string;
      payload: {
        name: string;
        url: string;
        kind: "app" | "page";
        notes: string;
      };
    }
  | {
      type: "toggleConnectedLink";
      label: string;
      payload: {
        name: string;
        enabled: boolean;
      };
    }
  | {
      type: "deleteConnectedLink";
      label: string;
      payload: {
        name: string;
      };
    }
  | {
      type: "fetchConnectedPage";
      label: string;
      payload: {
        url: string;
        httpStatus: number;
      };
    }
  | {
      type: "navigateTab";
      label: string;
      payload: {
        tab: "chat" | "skills" | "rules" | "commands" | "links";
      };
    }
  | {
      type: "vercelAction";
      label: string;
      payload: {
        operation: "check_deployments" | "trigger_deploy";
        url?: string | null;
      };
    }
  | {
      type: "setAppLanguage";
      label: string;
      payload: {
        lang: Lang;
      };
    }
  | {
      type: "setAppTheme";
      label: string;
      payload: {
        accent?:
          | "blue"
          | "emerald"
          | "teal"
          | "violet"
          | "rose"
          | "amber"
          | "indigo"
          | "slate"
          | "custom";
        customHex?: string;
        mode?: "light" | "dark";
      };
    };

type UserProfileContext = {
  fullName: string;
  email: string;
  phone: string;
  postalCode: string;
  postalAddress: string;
  country: string;
  smartGuardEnabled: boolean;
  protectionMode: string;
};

type AppLiveContextInput = {
  activeTab: string;
  themeMode: string;
  themeAccent: string;
  activeBrainLabel: string;
  brainMode: string;
  emailButtonHref: string;
  openModals: string[];
  counts: {
    skills: number;
    enabledRules: number;
    commands: number;
    enabledLinks: number;
    messages: number;
  };
};

const isLocalLiveWorkspace = process.env.VERCEL !== "1";

function sanitizeAppLiveContext(raw: unknown): AppLiveContextInput | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const validTabs = new Set(["chat", "skills", "rules", "commands", "links"]);
  const activeTab =
    typeof obj.activeTab === "string" && validTabs.has(obj.activeTab)
      ? obj.activeTab
      : "chat";
  const rawCounts = (obj.counts ?? {}) as Record<string, unknown>;
  const toCount = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  const openModals = Array.isArray(obj.openModals)
    ? obj.openModals
        .filter((m): m is string => typeof m === "string")
        .map((m) => sanitizeString(m, 40))
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const rawEmailHref = sanitizeString(obj.emailButtonHref, 300);
  const safeEmailHref =
    rawEmailHref && (isSafeHttpUrl(rawEmailHref) || rawEmailHref.startsWith("mailto:"))
      ? rawEmailHref
      : "";
  return {
    activeTab,
    themeMode: obj.themeMode === "dark" ? "dark" : "light",
    themeAccent: sanitizeString(obj.themeAccent, 30) || "blue",
    activeBrainLabel: sanitizeString(obj.activeBrainLabel, 80),
    brainMode: "manual",
    emailButtonHref: safeEmailHref,
    openModals,
    counts: {
      skills: toCount(rawCounts.skills),
      enabledRules: toCount(rawCounts.enabledRules),
      commands: toCount(rawCounts.commands),
      enabledLinks: toCount(rawCounts.enabledLinks),
      messages: toCount(rawCounts.messages),
    },
  };
}

function resolveSafeLocalReadPath(filePath: string): string | null {
  if (!isLocalLiveWorkspace || !isSafeRepoPath(filePath) || isSecretEnvPath(filePath)) {
    return null;
  }
  const rootDir = path.resolve(process.cwd());
  const target = path.resolve(rootDir, filePath);
  if (!target.startsWith(rootDir + path.sep)) return null;
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile()) return null;
    return target;
  } catch {
    return null;
  }
}

function listLocalWorkspaceFiles(maxFiles = 200): string[] {
  if (!isLocalLiveWorkspace) return [];
  const rootDir = path.resolve(process.cwd());
  const skipDirs = new Set(["node_modules", ".git", "dist", ".vercel", ".cache"]);
  const out: string[] = [];
  const walk = (dir: string, relPrefix: string) => {
    if (out.length >= maxFiles) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (entry.name.startsWith(".env") || skipDirs.has(entry.name)) continue;
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(path.join(dir, entry.name), rel);
      } else if (entry.isFile() && !isSecretEnvPath(rel)) {
        out.push(rel);
      }
    }
  };
  walk(rootDir, "");
  return out.sort();
}

const DEFAULT_SEARCH_FILES = [
  "src/App.tsx",
  "src/types.ts",
  "src/components/ChatView.tsx",
  "src/components/BrainPickerModal.tsx",
  "src/components/ChatParamsModal.tsx",
  "src/components/LinksView.tsx",
  "src/components/SettingsModal.tsx",
  "src/components/SkillsView.tsx",
  "src/components/AgreementRulesView.tsx",
  "src/components/CommandsView.tsx",
  "src/components/AccountProfileCard.tsx",
  "src/components/SmartGuardHeaderControl.tsx",
  "src/services/amigoAgent.ts",
  "src/utils/appTheme.ts",
  "src/index.css",
  "index.html",
];

const PROTECTED_CORE_PATHS = new Set([
  "api/index.ts",
  "server.ts",
  "package-lock.json",
  "firestore.rules",
  "firebase-applet-config.json",
  "src/firebase.ts",
  "src/components/AuthOnboardingGate.tsx",
  "src/components/SmartGuardGate.tsx",
]);

function isSafeRepoPath(rawPath: string): boolean {
  if (!rawPath || rawPath.length > 200) return false;
  if (rawPath.startsWith("/") || rawPath.includes("\\") || rawPath.includes("//")) return false;
  const segments = rawPath.split("/");
  if (segments.some((s) => s === "" || s === "." || s === ".." || s === ".git")) return false;
  return /^[a-zA-Z0-9._\-][a-zA-Z0-9._\-/]*$/.test(rawPath);
}

function isSecretEnvPath(filePath: string): boolean {
  return /(^|\/)\.env(\.|$)/i.test(filePath) || filePath === "firebase-applet-config.json";
}

function isProtectedCorePath(filePath: string): boolean {
  if (PROTECTED_CORE_PATHS.has(filePath)) return true;
  if (isSecretEnvPath(filePath)) return true;
  if (filePath.startsWith("api/")) return true;
  if (filePath.startsWith("src/firebase")) return true;
  if (filePath.startsWith("src/components/AuthOnboardingGate")) return true;
  if (filePath.startsWith("src/components/SmartGuardGate")) return true;
  return false;
}

function isBlockedWritePath(filePath: string): boolean {
  return (
    isSecretEnvPath(filePath) ||
    filePath === "firestore.rules" ||
    filePath === "package-lock.json"
  );
}

function isLocalMirrorSafePath(filePath: string): boolean {
  if (process.env.VERCEL === "1") return false;
  if (isBlockedWritePath(filePath) || isProtectedCorePath(filePath)) return false;
  return (
    filePath === "index.html" ||
    filePath.startsWith("src/") ||
    filePath.startsWith("public/")
  );
}

function mirrorSafeLocalWrite(filePath: string, content: string): boolean {
  if (!isLocalMirrorSafePath(filePath)) return false;
  try {
    const rootDir = path.resolve(__dirname);
    const absPath = path.resolve(rootDir, filePath);
    if (absPath !== rootDir && !absPath.startsWith(rootDir + path.sep)) return false;
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, "utf8");
    return true;
  } catch {
    return false;
  }
}

function mirrorSafeLocalDelete(filePath: string): boolean {
  if (!isLocalMirrorSafePath(filePath)) return false;
  try {
    const rootDir = path.resolve(__dirname);
    const absPath = path.resolve(rootDir, filePath);
    if (absPath !== rootDir && !absPath.startsWith(rootDir + path.sep)) return false;
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      fs.unlinkSync(absPath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function encodeRepoPath(filePath: string): string {
  return filePath.split("/").map(encodeURIComponent).join("/");
}

const MAX_READ_FILE_CHARS = 95000;
const MAX_WRITE_FILE_CHARS = 150000;

type PatchResult =
  | {
      ok: true;
      updatedText: string;
      matchMode: "exact" | "whitespace_normalized" | "flexible_whitespace";
      matchedStartLine: number;
      matchedEndLine: number;
    }
  | {
      ok: false;
      reason: "not_found" | "multiple";
      message: string;
      candidates?: Array<{ line: number; snippet: string }>;
    };

function lineOffsetToLineNumber(text: string, charIndex: number): number {
  let line = 1;
  for (let i = 0; i < charIndex && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function getLineIndent(line: string): string {
  const match = line.match(/^[\t ]*/);
  return match ? match[0] : "";
}

function findNearbyCandidates(
  allLines: string[],
  oldLines: string[],
  searchStartIdx: number,
  searchEndIdx: number
): Array<{ line: number; snippet: string }> {
  const anchorCandidates = oldLines
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter((l) => l.length >= 6)
    .sort((a, b) => b.length - a.length)
    .slice(0, 6);
  if (anchorCandidates.length === 0) return [];
  const results: Array<{ line: number; snippet: string }> = [];
  const seenLines = new Set<number>();
  for (const anchor of anchorCandidates) {
    for (let i = searchStartIdx; i < searchEndIdx; i++) {
      if (seenLines.has(i + 1)) continue;
      const lineNorm = allLines[i].trim().replace(/\s+/g, " ");
      if (
        lineNorm.includes(anchor) ||
        (anchor.length >= 16 && lineNorm.length >= 10 && anchor.includes(lineNorm))
      ) {
        seenLines.add(i + 1);
        const s = Math.max(0, i - 1);
        const e = Math.min(allLines.length, i + 3);
        results.push({ line: i + 1, snippet: allLines.slice(s, e).join("\n").slice(0, 320) });
        if (results.length >= 3) return results;
      }
    }
    if (results.length > 0) return results;
  }
  return results;
}

function applyFlexiblePatch(
  existingNormalized: string,
  oldNormalized: string,
  newNormalized: string,
  startLine?: number | null,
  endLine?: number | null
): PatchResult {
  const allLines = existingNormalized.split("\n");
  const totalLines = allLines.length;
  const scoped =
    (startLine !== null && startLine !== undefined) ||
    (endLine !== null && endLine !== undefined);
  const searchStartLineIdx =
    startLine && startLine >= 1 ? Math.min(totalLines - 1, Math.floor(startLine) - 1) : 0;
  const searchEndLineIdx =
    endLine && endLine >= 1
      ? Math.min(totalLines, Math.max(searchStartLineIdx + 1, Math.floor(endLine)))
      : totalLines;

  let windowStartChar = 0;
  for (let i = 0; i < searchStartLineIdx; i++) windowStartChar += allLines[i].length + 1;
  let windowEndChar = existingNormalized.length;
  if (searchEndLineIdx < totalLines) {
    windowEndChar = windowStartChar;
    for (let i = searchStartLineIdx; i < searchEndLineIdx; i++) {
      windowEndChar += allLines[i].length + (i < totalLines - 1 ? 1 : 0);
    }
  }
  const windowText = existingNormalized.slice(windowStartChar, windowEndChar);

  const firstExact = windowText.indexOf(oldNormalized);
  if (firstExact !== -1) {
    const secondExact = windowText.indexOf(
      oldNormalized,
      firstExact + Math.max(1, oldNormalized.length)
    );
    if (secondExact === -1) {
      const absStart = windowStartChar + firstExact;
      const absEnd = absStart + oldNormalized.length;
      const updatedText =
        existingNormalized.slice(0, absStart) + newNormalized + existingNormalized.slice(absEnd);
      return {
        ok: true,
        updatedText,
        matchMode: "exact",
        matchedStartLine: lineOffsetToLineNumber(existingNormalized, absStart),
        matchedEndLine: lineOffsetToLineNumber(existingNormalized, Math.max(absStart, absEnd - 1)),
      };
    }
    const candidateLines: Array<{ line: number; snippet: string }> = [];
    let scan = firstExact;
    while (scan !== -1 && candidateLines.length < 4) {
      const ln = lineOffsetToLineNumber(existingNormalized, windowStartChar + scan);
      candidateLines.push({
        line: ln,
        snippet: allLines
          .slice(Math.max(0, ln - 1), Math.min(totalLines, ln + 2))
          .join("\n")
          .slice(0, 260),
      });
      scan = windowText.indexOf(oldNormalized, scan + Math.max(1, oldNormalized.length));
    }
    return {
      ok: false,
      reason: "multiple",
      message:
        "oldText matched multiple locations. Pass startLine/endLine or include a few more surrounding lines so the match is unique.",
      candidates: candidateLines,
    };
  }

  const oldLinesRaw = oldNormalized.split("\n");
  if (oldLinesRaw.length > 1 && oldLinesRaw[oldLinesRaw.length - 1] === "") {
    oldLinesRaw.pop();
  }
  const hasMeaningfulOld = oldLinesRaw.some((l) => l.trim().length > 0);
  const modes: Array<{
    name: "whitespace_normalized" | "flexible_whitespace";
    norm: (line: string) => string;
  }> = [
    { name: "whitespace_normalized", norm: (line) => line.trim() },
    { name: "flexible_whitespace", norm: (line) => line.trim().replace(/\s+/g, " ") },
  ];

  const tryLineMatch = (startIdx: number, endIdx: number): PatchResult | null => {
    if (!hasMeaningfulOld || oldLinesRaw.length === 0) return null;
    for (const mode of modes) {
      const targetNorm = oldLinesRaw.map(mode.norm);
      const matchStarts: number[] = [];
      for (let i = startIdx; i <= endIdx - targetNorm.length; i++) {
        let matched = true;
        for (let j = 0; j < targetNorm.length; j++) {
          if (mode.norm(allLines[i + j]) !== targetNorm[j]) {
            matched = false;
            break;
          }
        }
        if (matched) matchStarts.push(i);
        if (matchStarts.length > 4) break;
      }
      if (matchStarts.length === 1) {
        const matchStart = matchStarts[0];
        const matchEnd = matchStart + targetNorm.length;

        let replacementLines = newNormalized === "" ? [] : newNormalized.split("\n");
        if (
          replacementLines.length > 1 &&
          replacementLines[replacementLines.length - 1] === "" &&
          newNormalized.endsWith("\n")
        ) {
          replacementLines.pop();
        }
        const firstOldNonEmptyIdx = oldLinesRaw.findIndex((l) => l.trim().length > 0);
        if (firstOldNonEmptyIdx >= 0) {
          const fileIndent = getLineIndent(allLines[matchStart + firstOldNonEmptyIdx]);
          const oldIndent = getLineIndent(oldLinesRaw[firstOldNonEmptyIdx]);
          if (fileIndent.length > oldIndent.length && oldIndent === "") {
            const firstNewNonEmptyIdx = replacementLines.findIndex((l) => l.trim().length > 0);
            const newIndent =
              firstNewNonEmptyIdx >= 0 ? getLineIndent(replacementLines[firstNewNonEmptyIdx]) : "";
            if (newIndent === "") {
              replacementLines = replacementLines.map((l) =>
                l.trim().length > 0 ? fileIndent + l : l
              );
            }
          }
        }

        const updatedLines = [
          ...allLines.slice(0, matchStart),
          ...replacementLines,
          ...allLines.slice(matchEnd),
        ];
        return {
          ok: true,
          updatedText: updatedLines.join("\n"),
          matchMode: mode.name,
          matchedStartLine: matchStart + 1,
          matchedEndLine: matchEnd,
        };
      }
      if (matchStarts.length > 1) {
        return {
          ok: false,
          reason: "multiple",
          message:
            "oldText matched multiple locations (ignoring whitespace). Pass startLine/endLine or include more surrounding lines.",
          candidates: matchStarts.slice(0, 4).map((lnIdx) => ({
            line: lnIdx + 1,
            snippet: allLines
              .slice(lnIdx, Math.min(totalLines, lnIdx + 3))
              .join("\n")
              .slice(0, 260),
          })),
        };
      }
    }
    return null;
  };

  const scopedFlex = tryLineMatch(searchStartLineIdx, searchEndLineIdx);
  if (scopedFlex) return scopedFlex;

  if (scoped) {
    const fullExactIdx = existingNormalized.indexOf(oldNormalized);
    if (fullExactIdx !== -1) {
      const secondFull = existingNormalized.indexOf(
        oldNormalized,
        fullExactIdx + Math.max(1, oldNormalized.length)
      );
      if (secondFull === -1) {
        const absEnd = fullExactIdx + oldNormalized.length;
        return {
          ok: true,
          updatedText:
            existingNormalized.slice(0, fullExactIdx) +
            newNormalized +
            existingNormalized.slice(absEnd),
          matchMode: "exact",
          matchedStartLine: lineOffsetToLineNumber(existingNormalized, fullExactIdx),
          matchedEndLine: lineOffsetToLineNumber(existingNormalized, Math.max(fullExactIdx, absEnd - 1)),
        };
      }
    }
    const fullFlex = tryLineMatch(0, totalLines);
    if (fullFlex) return fullFlex;
  }

  const candidates = findNearbyCandidates(allLines, oldLinesRaw, 0, totalLines);
  return {
    ok: false,
    reason: "not_found",
    message:
      candidates.length > 0
        ? "oldText was not found in the current file. Inspect the candidate line numbers below and retry patch_file with those exact lines (or pass startLine/endLine)."
        : "oldText was not found in the current file. Call read_file on the target section and copy the exact lines before patching.",
    candidates: candidates.length > 0 ? candidates : undefined,
  };
}

function parseRepoSpec(raw: string | undefined): { owner: string; repo: string } | null {
  if (!raw) return null;
  const match = raw.trim().match(/^([a-zA-Z0-9_.\-]+)\/([a-zA-Z0-9_.\-]+)$/);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

async function resolveBranchName(
  token: string,
  owner: string,
  repo: string,
  requestedBranch: string
): Promise<string> {
  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "AMIGO1-AutonomousAgent",
  };
  try {
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: ghHeaders,
    });
    if (!repoRes.ok) return requestedBranch;
    const repoData = (await repoRes.json()) as { default_branch?: string };
    const defaultBranch =
      typeof repoData.default_branch === "string" && repoData.default_branch
        ? repoData.default_branch
        : requestedBranch;
    if (requestedBranch.toLowerCase() === defaultBranch.toLowerCase()) {
      return defaultBranch;
    }
    const refRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/branches/${encodeURIComponent(requestedBranch)}`,
      { headers: ghHeaders }
    );
    return refRes.ok ? requestedBranch : defaultBranch;
  } catch {
    return requestedBranch;
  }
}

async function executeAgentTool(
  name: string,
  args: Record<string, unknown>,
  ctx: {
    lang: Lang;
    latestUserText: string;
    executedActions: ExecutedAction[];
  }
): Promise<Record<string, unknown>> {
  const { lang, executedActions } = ctx;

  if (name === "addAgreementRule") {
    const title = sanitizeString(args.title, 120);
    const rule = sanitizeString(args.rule, 600);
    if (title && rule) {
      executedActions.push({
        type: "addAgreementRule",
        label: lang === "fr" ? `Règle ajoutée : ${title}` : `تمت إضافة قاعدة: ${title}`,
        payload: { title, rule },
      });
      return { status: "saved", title, rule };
    }
    return { status: "error", message: "Missing title or rule" };
  }

  if (name === "saveCommand") {
    const cmdName = sanitizeString(args.name, 100);
    const prompt = sanitizeString(args.prompt, 2000);
    const description = sanitizeString(args.description, 300);
    if (cmdName && prompt) {
      executedActions.push({
        type: "saveCommand",
        label: lang === "fr" ? `Commande enregistrée : ${cmdName}` : `تم حفظ الأمر: ${cmdName}`,
        payload: { name: cmdName, prompt, description },
      });
      return { status: "saved", name: cmdName };
    }
    return { status: "error", message: "Missing command name or prompt" };
  }

  if (name === "learnAndBuildSkill") {
    const skillName = sanitizeString(args.skillName, 120);
    const understoodSummary = sanitizeString(args.understoodSummary, 600);
    const rules = sanitizeStringArray(args.rules, 12, 300);
    const requiredFields = sanitizeStringArray(args.requiredFields, 10, 80);
    if (skillName && understoodSummary && requiredFields.length > 0) {
      executedActions.push({
        type: "learnAndBuildSkill",
        label: lang === "fr" ? `Compétence créée : ${skillName}` : `تم بناء المهارة: ${skillName}`,
        payload: { skillName, understoodSummary, rules, requiredFields },
      });
      return { status: "built", skillName, requiredFields };
    }
    return { status: "error", message: "Missing skill details or fields" };
  }

  if (name === "updateUserProfile") {
    const patch: {
      fullName?: string;
      phone?: string;
      postalCode?: string;
      postalAddress?: string;
      country?: string;
    } = {};
    const fullName = sanitizeString(args.fullName, 120);
    const phone = sanitizeString(args.phone, 40);
    const postalCode = sanitizeString(args.postalCode, 24);
    const postalAddress = sanitizeString(args.postalAddress, 300);
    const country = sanitizeString(args.country, 80);
    if (fullName) patch.fullName = fullName;
    if (phone) patch.phone = phone;
    if (postalCode) patch.postalCode = postalCode;
    if (postalAddress) patch.postalAddress = postalAddress;
    if (country) patch.country = country;

    if (Object.keys(patch).length === 0) {
      return { status: "error", message: "No profile fields provided to update" };
    }
    executedActions.push({
      type: "updateUserProfile",
      label:
        lang === "fr"
          ? "Profil personnel mis à jour"
          : "تم تحديث الملف الشخصي",
      payload: patch,
    });
    return { status: "updated", updatedFields: Object.keys(patch), patch };
  }

  if (name === "addSkillEntry") {
    const skillName = sanitizeString(args.skillName, 120);
    const rawValues =
      args.values && typeof args.values === "object" && !Array.isArray(args.values)
        ? (args.values as Record<string, unknown>)
        : {};
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawValues).slice(0, 12)) {
      const cleanKey = sanitizeString(k, 80);
      const cleanVal =
        typeof v === "number" || typeof v === "boolean"
          ? String(v)
          : sanitizeString(v, 300);
      if (cleanKey && cleanVal) values[cleanKey] = cleanVal;
    }
    if (!skillName || Object.keys(values).length === 0) {
      return { status: "error", message: "Missing skillName or entry values" };
    }
    executedActions.push({
      type: "addSkillEntry",
      label:
        lang === "fr"
          ? `Entrée ajoutée à « ${skillName} »`
          : `تمت إضافة سجل في «${skillName}»`,
      payload: { skillName, values },
    });
    return { status: "added", skillName, values };
  }

  if (name === "toggleAgreementRule") {
    const title = sanitizeString(args.title, 120);
    const enabled = Boolean(args.enabled);
    if (!title) {
      return { status: "error", message: "Missing rule title" };
    }
    executedActions.push({
      type: "toggleAgreementRule",
      label:
        lang === "fr"
          ? `Règle « ${title} » : ${enabled ? "activée" : "mise en pause"}`
          : `القاعدة «${title}»: ${enabled ? "مفعّلة" : "متوقفة"}`,
      payload: { title, enabled },
    });
    return { status: "updated", title, enabled };
  }

  if (name === "updateAgreementRule") {
    const title = sanitizeString(args.title, 120);
    const newTitle = sanitizeString(args.newTitle, 120);
    const rule = sanitizeString(args.rule, 600);
    const enabled = typeof args.enabled === "boolean" ? args.enabled : undefined;
    if (!title || !rule) {
      return { status: "error", message: "Missing rule title or updated rule text" };
    }
    executedActions.push({
      type: "updateAgreementRule",
      label:
        lang === "fr"
          ? `Règle mise à jour : ${newTitle || title}`
          : `تم تحديث القاعدة: ${newTitle || title}`,
      payload: { title, ...(newTitle ? { newTitle } : {}), rule, ...(enabled !== undefined ? { enabled } : {}) },
    });
    return { status: "updated", title: newTitle || title, rule };
  }

  if (name === "deleteAgreementRule") {
    const title = sanitizeString(args.title, 120);
    if (!title) {
      return { status: "error", message: "Missing rule title" };
    }
    executedActions.push({
      type: "deleteAgreementRule",
      label:
        lang === "fr" ? `Règle supprimée : ${title}` : `تم حذف القاعدة: ${title}`,
      payload: { title },
    });
    return { status: "deleted", title };
  }

  if (name === "deleteCommand") {
    const cmdName = sanitizeString(args.name, 100);
    if (!cmdName) {
      return { status: "error", message: "Missing command name" };
    }
    executedActions.push({
      type: "deleteCommand",
      label:
        lang === "fr"
          ? `Commande supprimée : ${cmdName}`
          : `تم حذف الأمر: ${cmdName}`,
      payload: { name: cmdName },
    });
    return { status: "deleted", name: cmdName };
  }

  if (name === "deleteSkill") {
    const skillName = sanitizeString(args.skillName, 120);
    if (!skillName) {
      return { status: "error", message: "Missing skillName" };
    }
    executedActions.push({
      type: "deleteSkill",
      label:
        lang === "fr"
          ? `Compétence supprimée : ${skillName}`
          : `تم حذف المهارة: ${skillName}`,
      payload: { skillName },
    });
    return { status: "deleted", skillName };
  }

  if (name === "addConnectedLink") {
    const linkName = sanitizeString(args.name, 120);
    const rawUrl = sanitizeString(args.url, 500);
    const normalizedUrl =
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl) && rawUrl.includes(".")
        ? `https://${rawUrl}`
        : rawUrl;
    if (!linkName || !normalizedUrl || !isSafeHttpUrl(normalizedUrl)) {
      return { status: "error", message: "Valid link name and http/https url are required." };
    }
    const kind: "app" | "page" = args.kind === "page" ? "page" : "app";
    const notes = sanitizeString(args.notes, 500);
    executedActions.push({
      type: "addConnectedLink",
      label:
        lang === "fr"
          ? `Lien ajouté : ${linkName}`
          : `تمت إضافة رابط: ${linkName}`,
      payload: { name: linkName, url: normalizedUrl, kind, notes },
    });
    return { status: "saved", name: linkName, url: normalizedUrl, kind };
  }

  if (name === "toggleConnectedLink") {
    const linkName = sanitizeString(args.name, 120);
    const enabled = Boolean(args.enabled);
    if (!linkName) {
      return { status: "error", message: "Missing link name" };
    }
    executedActions.push({
      type: "toggleConnectedLink",
      label:
        lang === "fr"
          ? `Lien « ${linkName} » : ${enabled ? "connecté" : "en pause"}`
          : `الرابط «${linkName}»: ${enabled ? "مرتبط" : "متوقف"}`,
      payload: { name: linkName, enabled },
    });
    return { status: "updated", name: linkName, enabled };
  }

  if (name === "deleteConnectedLink") {
    const linkName = sanitizeString(args.name, 120);
    if (!linkName) {
      return { status: "error", message: "Missing link name" };
    }
    executedActions.push({
      type: "deleteConnectedLink",
      label:
        lang === "fr"
          ? `Lien supprimé : ${linkName}`
          : `تم حذف الرابط: ${linkName}`,
      payload: { name: linkName },
    });
    return { status: "deleted", name: linkName };
  }

  if (name === "navigateTab") {
    const rawTab = sanitizeString(args.tab, 30);
    const tab: "chat" | "skills" | "rules" | "commands" | "links" =
      rawTab === "skills" ||
      rawTab === "rules" ||
      rawTab === "commands" ||
      rawTab === "links"
        ? rawTab
        : "chat";
    executedActions.push({
      type: "navigateTab",
      label:
        lang === "fr" ? `Onglet ouvert : ${tab}` : `تم فتح قسم: ${tab}`,
      payload: { tab },
    });
    return { status: "navigated", tab };
  }

  if (name === "setAppLanguage") {
    const targetLang: Lang = args.lang === "fr" ? "fr" : "ar";
    executedActions.push({
      type: "setAppLanguage",
      label:
        targetLang === "fr"
          ? "Langue changée en Français"
          : "تم تغيير الواجهة إلى العربية",
      payload: { lang: targetLang },
    });
    return { status: "updated", lang: targetLang };
  }

  if (name === "setAppTheme") {
    const normAccent = normalizeThemeAccentInput(args.accent);
    const normCustom = normalizeThemeAccentInput(args.customHex);
    const accent = normCustom.customHex
      ? "custom"
      : normAccent.accent;
    const customHex = normCustom.customHex ?? normAccent.customHex;
    const rawMode = sanitizeString(args.mode, 20).toLowerCase();
    const mode: "light" | "dark" | undefined =
      rawMode === "dark" || rawMode === "داكن" || rawMode === "sombre" || rawMode === "night"
        ? "dark"
        : rawMode === "light" || rawMode === "فاتح" || rawMode === "clair"
          ? "light"
          : undefined;

    if (!accent && !mode) {
      return {
        status: "error",
        message: "Provide an accent color (e.g. emerald, violet, rose, blue, or hex #10b981) or mode ('light' | 'dark').",
      };
    }

    const themeLabel =
      lang === "fr"
        ? `Thème appliqué${accent ? ` (${customHex || accent})` : ""}${mode ? ` · ${mode === "dark" ? "Sombre" : "Clair"}` : ""}`
        : `تم تغيير المظهر${accent ? ` (${customHex || accent})` : ""}${mode ? ` · ${mode === "dark" ? "داكن" : "فاتح"}` : ""}`;

    executedActions.push({
      type: "setAppTheme",
      label: themeLabel,
      payload: {
        ...(accent ? { accent } : {}),
        ...(customHex ? { customHex } : {}),
        ...(mode ? { mode } : {}),
      },
    });
    return {
      status: "applied",
      ...(accent ? { accent } : {}),
      ...(customHex ? { customHex } : {}),
      ...(mode ? { mode } : {}),
    };
  }

  if (name === "fetch_connected_page") {
    const rawUrl = sanitizeString(args.url, 500);
    const normalizedUrl =
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl) && rawUrl.includes(".")
        ? `https://${rawUrl}`
        : rawUrl;
    if (!normalizedUrl || !isSafePublicFetchUrl(normalizedUrl)) {
      return {
        status: "error",
        message: "Only public http:// or https:// URLs are allowed (private/local hosts are blocked).",
      };
    }
    try {
      let currentUrl = normalizedUrl;
      let res: Response | null = null;
      for (let hop = 0; hop < 3; hop++) {
        res = await withTimeout(
          fetch(currentUrl, {
            method: "GET",
            redirect: "manual",
            headers: {
              "User-Agent": "AMIGO1-PageMonitor/1.0",
              Accept: "text/html,application/json,application/xml,text/xml,text/plain;q=0.9,*/*;q=0.8",
            },
          }),
          10000,
          "Fetch(connected_page)"
        );
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc) break;
          const nextUrl = new URL(loc, currentUrl).toString();
          if (!isSafePublicFetchUrl(nextUrl)) {
            return { status: "error", message: "Redirect target blocked (non-public host)." };
          }
          currentUrl = nextUrl;
          continue;
        }
        break;
      }
      if (!res) {
        return { status: "error", message: "No response received from target URL." };
      }
      const contentType = (res.headers.get("content-type") || "text/plain").split(";")[0].trim();
      const rawBody = (await res.text()).slice(0, 120_000);
      const parsed = extractReadablePageSummary(rawBody, contentType);
      executedActions.push({
        type: "fetchConnectedPage",
        label:
          lang === "fr"
            ? `Page consultée (${res.status}) : ${parsed.title || currentUrl}`
            : `تم فحص الصفحة (${res.status}): ${parsed.title || currentUrl}`,
        payload: { url: currentUrl, httpStatus: res.status },
      });
      return {
        status: res.ok ? "ok" : "http_error",
        url: currentUrl,
        httpStatus: res.status,
        contentType,
        title: parsed.title,
        excerpt: parsed.excerpt,
      };
    } catch {
      return { status: "error", message: "Network error or timeout while connecting to target URL." };
    }
  }

  // Vercel Deployment Status Tool
  if (name === "check_vercel_deployments") {
    const vToken = process.env.VERCEL_TOKEN?.trim() || "";
    const projectId = process.env.VERCEL_PROJECT_ID?.trim() || "";
    if (!vToken || !projectId) {
      return {
        status: "not_configured",
        message: "VERCEL_TOKEN or VERCEL_PROJECT_ID is not configured on the server.",
      };
    }
    try {
      const vRes = await withTimeout(
        fetch(
          `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=3`,
          { headers: { Authorization: `Bearer ${vToken}` } }
        ),
        10000,
        "Vercel(deployments)"
      );
      if (!vRes.ok) {
        return { status: "error", httpStatus: vRes.status, message: "Failed to query Vercel deployments" };
      }
      const data = (await vRes.json()) as {
        deployments?: Array<{ uid?: string; url?: string; state?: string; created?: number }>;
      };
      const deployments = (data.deployments ?? []).slice(0, 3).map((d) => ({
        uid: typeof d.uid === "string" ? d.uid : "",
        url: typeof d.url === "string" ? `https://${d.url}` : null,
        state: typeof d.state === "string" ? d.state : "UNKNOWN",
        created: typeof d.created === "number" ? new Date(d.created).toISOString() : null,
      }));
      if (deployments.length > 0) {
        executedActions.push({
          type: "vercelAction",
          label:
            lang === "fr"
              ? `Vercel : ${deployments[0].state}`
              : `Vercel: حالة النشر ${deployments[0].state}`,
          payload: { operation: "check_deployments", url: deployments[0].url },
        });
      }
      return { status: "ok", deployments };
    } catch {
      return { status: "error", message: "Network error querying Vercel deployments" };
    }
  }

  // Trigger Vercel Production Deploy from latest GitHub commit
  if (name === "trigger_vercel_deploy") {
    const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL?.trim();
    if (hookUrl && /^https:\/\/api\.vercel\.com\//i.test(hookUrl)) {
      try {
        const hookRes = await withTimeout(fetch(hookUrl, { method: "POST" }), 8000, "Vercel(hook)");
        if (hookRes.ok) {
          executedActions.push({
            type: "vercelAction",
            label: lang === "fr" ? "Vercel : déploiement déclenché" : "Vercel: تم إطلاق نشر جديد",
            payload: { operation: "trigger_deploy", url: null },
          });
          return { status: "triggered", via: "deploy_hook" };
        }
      } catch {
        // Fallback to Vercel Git-source deployment below
      }
    }
    const vToken = process.env.VERCEL_TOKEN?.trim() || "";
    const projectId = process.env.VERCEL_PROJECT_ID?.trim() || "";
    if (!vToken || !projectId) {
      return { status: "not_configured", message: "VERCEL_TOKEN or VERCEL_PROJECT_ID is not configured." };
    }
    try {
      const projRes = await withTimeout(
        fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(projectId)}`, {
          headers: { Authorization: `Bearer ${vToken}` },
        }),
        10000,
        "Vercel(project_info)"
      );
      if (!projRes.ok) {
        return { status: "error", httpStatus: projRes.status, message: "Could not read Vercel project info" };
      }
      const projData = (await projRes.json()) as {
        name?: string;
        link?: { type?: string; repoId?: number | string; productionBranch?: string };
      };
      const repoId = projData.link?.repoId;
      if (!repoId) {
        return {
          status: "error",
          message: "Vercel project is missing a connected GitHub repoId. Push to GitHub to auto-deploy.",
        };
      }
      const requestedBranch =
        sanitizeString(process.env.GITHUB_BRANCH, 80) ||
        projData.link?.productionBranch ||
        "main";
      const ghToken = process.env.GITHUB_TOKEN?.trim() || "";
      const repoInfo = parseRepoSpec(process.env.GITHUB_REPO);
      const gitRef =
        ghToken && repoInfo
          ? await resolveBranchName(ghToken, repoInfo.owner, repoInfo.repo, requestedBranch)
          : requestedBranch;

      const deployRes = await withTimeout(
        fetch("https://api.vercel.com/v13/deployments", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${vToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: projData.name || "amigo1",
            project: projectId,
            target: "production",
            gitSource: {
              type: "github",
              repoId,
              ref: gitRef,
            },
          }),
        }),
        12000,
        "Vercel(deploy_git)"
      );
      const deployData = (await deployRes.json().catch(() => ({}))) as {
        url?: string;
        readyState?: string;
        error?: { message?: string };
      };
      if (!deployRes.ok) {
        return {
          status: "error",
          httpStatus: deployRes.status,
          message: deployData.error?.message || "Vercel Git deploy request failed",
        };
      }
      const deployUrl = typeof deployData.url === "string" ? `https://${deployData.url}` : null;
      executedActions.push({
        type: "vercelAction",
        label: lang === "fr" ? "Vercel : nouveau déploiement lancé" : "Vercel: تم إطلاق نشر جديد",
        payload: { operation: "trigger_deploy", url: deployUrl },
      });
      return {
        status: "triggered",
        via: "vercel_git_source",
        branch: gitRef,
        state: deployData.readyState || "QUEUED",
        url: deployUrl,
      };
    } catch {
      return { status: "error", message: "Network error triggering Vercel deployment" };
    }
  }

  // GitHub Autonomous Repository Tools
  if (
    name === "list_files" ||
    name === "search_in_file" ||
    name === "read_file" ||
    name === "patch_file" ||
    name === "write_file" ||
    name === "delete_file" ||
    name === "get_recent_commits"
  ) {
    const token = process.env.GITHUB_TOKEN?.trim() || "";
    const repoInfo = parseRepoSpec(process.env.GITHUB_REPO);
    const requestedBranch = sanitizeString(process.env.GITHUB_BRANCH, 80) || "main";
    const isReadOnlyRepoTool =
      name === "list_files" || name === "search_in_file" || name === "read_file";

    const requestedSource =
      args.source === "github" || args.source === "local_live" ? args.source : "auto";
    const prefersGithubForThisCall =
      requestedSource === "github" ||
      (requestedSource === "auto" &&
        isReadOnlyRepoTool &&
        /(github|جيت|جيتهب|جيت هب|أضف|اضف|احذف|حذف|عدل|تعديل|تغيير|غير|خانة|زر|patch|modify|edit|add button|remove)/i.test(
          ctx.latestUserText
        ));

    if ((!token || !repoInfo) && (!isReadOnlyRepoTool || !isLocalLiveWorkspace)) {
      return {
        status: "error",
        message:
          lang === "fr"
            ? "GITHUB_TOKEN ou GITHUB_REPO n'est pas configuré sur le serveur."
            : "لم يتم إعداد GITHUB_TOKEN أو GITHUB_REPO على الخادم بعد.",
      };
    }

    const hasGithub = Boolean(token && repoInfo);
    const shouldResolveBranch =
      hasGithub && (!isReadOnlyRepoTool || !isLocalLiveWorkspace || prefersGithubForThisCall);
    const branch = shouldResolveBranch
      ? await resolveBranchName(token, repoInfo!.owner, repoInfo!.repo, requestedBranch)
      : requestedBranch;
    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "AMIGO1-AutonomousAgent",
    };

    if (name === "list_files") {
      if (isLocalLiveWorkspace) {
        const localFiles = listLocalWorkspaceFiles(200);
        if (localFiles.length > 0) {
          executedActions.push({
            type: "githubAction",
            label:
              lang === "fr"
                ? `Code actif : ${localFiles.length} fichiers listés`
                : `النسخة الحية: تم استعراض ${localFiles.length} ملفاً`,
            payload: { operation: "list_files" },
          });
          return {
            status: "ok",
            source: "local_live",
            note: "Reading the live running app workspace files.",
            files: localFiles,
          };
        }
      }
      if (!hasGithub) {
        return { status: "error", message: "No local files found and GitHub is not configured." };
      }
      const treeRes = await withTimeout(
        fetch(
          `https://api.github.com/repos/${repoInfo!.owner}/${repoInfo!.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
          { headers: ghHeaders }
        ),
        12000,
        "GitHub(list_files)"
      );
      if (!treeRes.ok) {
        return { status: "error", httpStatus: treeRes.status, message: "Failed to list repository files" };
      }
      const treeData = (await treeRes.json()) as {
        tree?: Array<{ path?: string; type?: string }>;
      };
      const files = (treeData.tree ?? [])
        .filter((item) => item.type === "blob" && typeof item.path === "string")
        .map((item) => item.path as string)
        .filter((p) => !p.startsWith("node_modules/") && !p.startsWith(".git/") && !isSecretEnvPath(p))
        .slice(0, 200);
      executedActions.push({
        type: "githubAction",
        label:
          lang === "fr"
            ? `GitHub : ${files.length} fichiers listés (${repoInfo!.owner}/${repoInfo!.repo})`
            : `GitHub: تم استعراض ${files.length} ملفاً في المستودع`,
        payload: { operation: "list_files" },
      });
      return { status: "ok", source: "github", repo: `${repoInfo!.owner}/${repoInfo!.repo}`, branch, files };
    }

    if (name === "get_recent_commits") {
      if (!hasGithub || !repoInfo) {
        return { status: "error", message: "GitHub is not configured." };
      }
      const cRes = await withTimeout(
        fetch(
          `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/commits?sha=${encodeURIComponent(branch)}&per_page=8`,
          { headers: ghHeaders }
        ),
        12000,
        "GitHub(get_recent_commits)"
      );
      if (!cRes.ok) {
        return { status: "error", httpStatus: cRes.status, message: "Failed to fetch commit history" };
      }
      const cData = (await cRes.json()) as Array<{
        sha?: string;
        html_url?: string;
        commit?: { message?: string; author?: { date?: string } };
      }>;
      const commits = (Array.isArray(cData) ? cData : []).slice(0, 8).map((c) => ({
        sha: typeof c.sha === "string" ? c.sha.slice(0, 7) : "",
        message: typeof c.commit?.message === "string" ? c.commit.message.split("\n")[0] : "",
        date: typeof c.commit?.author?.date === "string" ? c.commit.author.date : null,
        url: typeof c.html_url === "string" ? c.html_url : null,
      }));
      return { status: "ok", repo: `${repoInfo.owner}/${repoInfo.repo}`, branch, commits };
    }

    if (name === "search_in_file") {
      const query = sanitizeString(args.query, 160);
      if (!query) {
        return { status: "error", message: "Missing search query." };
      }
      const targetPath = sanitizeString(args.path, 200);
      let filesToSearch: string[] = [];
      if (targetPath) {
        if (!isSafeRepoPath(targetPath) || isSecretEnvPath(targetPath)) {
          return { status: "error", message: "Invalid or protected path." };
        }
        filesToSearch = [targetPath];
      } else {
        filesToSearch = DEFAULT_SEARCH_FILES;
      }

      const qLower = query.toLowerCase();
      const matches: Array<{ path: string; line: number; snippet: string }> = [];
      const searchedFiles: string[] = [];
      let usedLocalLive = false;
      let usedGithub = false;

      await Promise.all(
        filesToSearch.map(async (p) => {
          try {
            let contentText: string | null = null;
            const localAbs = prefersGithubForThisCall ? null : resolveSafeLocalReadPath(p);
            if (localAbs) {
              contentText = fs.readFileSync(localAbs, "utf8");
              usedLocalLive = true;
            } else if (hasGithub) {
              const pUrl = `https://api.github.com/repos/${repoInfo!.owner}/${repoInfo!.repo}/contents/${encodeRepoPath(p)}?ref=${encodeURIComponent(branch)}`;
              const res = await withTimeout(fetch(pUrl, { headers: ghHeaders }), 10000, `GitHub(search:${p})`);
              if (!res.ok) return;
              const data = (await res.json()) as { content?: string; encoding?: string };
              if (data.encoding !== "base64" || typeof data.content !== "string") return;
              contentText = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
              usedGithub = true;
            }
            if (contentText === null) return;
            searchedFiles.push(p);
            const lines = contentText.split("\n");
            for (let i = 0; i < lines.length; i++) {
              if (matches.length >= 35) break;
              if (lines[i].toLowerCase().includes(qLower)) {
                const start = Math.max(0, i - 1);
                const end = Math.min(lines.length, i + 2);
                matches.push({
                  path: p,
                  line: i + 1,
                  snippet: lines.slice(start, end).join("\n").slice(0, 400),
                });
              }
            }
          } catch {
            // Skip unreadable file
          }
        })
      );

      const sourceLabel = usedLocalLive && !usedGithub ? "local_live" : "github";
      executedActions.push({
        type: "githubAction",
        label:
          lang === "fr"
            ? `${sourceLabel === "local_live" ? "Code actif" : "GitHub"} : recherche « ${query} » (${matches.length})`
            : `${sourceLabel === "local_live" ? "النسخة الحية" : "GitHub"}: بحث عن «${query}» (${matches.length} نتيجة)`,
        payload: { operation: "read_file", path: targetPath || undefined },
      });

      return {
        status: "ok",
        source: sourceLabel,
        query,
        branch: sourceLabel === "local_live" ? "local_live" : branch,
        searchedFiles,
        totalMatches: matches.length,
        truncated: matches.length >= 35,
        matches,
      };
    }

    const filePath = sanitizeString(args.path, 200);
    if (!isSafeRepoPath(filePath)) {
      return { status: "error", message: "Invalid repository file path." };
    }

    const encodedPath = encodeRepoPath(filePath);
    const contentsUrl = hasGithub
      ? `https://api.github.com/repos/${repoInfo!.owner}/${repoInfo!.repo}/contents/${encodedPath}`
      : "";

    if (name === "read_file") {
      if (isSecretEnvPath(filePath)) {
        return { status: "blocked", message: "Reading environment/secret config files is forbidden." };
      }
      let decoded = "";
      let fileSize = 0;
      let readSource: "local_live" | "github" = "github";
      const localAbs = prefersGithubForThisCall ? null : resolveSafeLocalReadPath(filePath);
      if (localAbs) {
        decoded = fs.readFileSync(localAbs, "utf8");
        fileSize = Buffer.byteLength(decoded, "utf8");
        readSource = "local_live";
      } else {
        if (!hasGithub) {
          return { status: "error", path: filePath, message: "File not found locally and GitHub is not configured." };
        }
        const getRes = await withTimeout(
          fetch(`${contentsUrl}?ref=${encodeURIComponent(branch)}`, { headers: ghHeaders }),
          12000,
          "GitHub(read_file)"
        );
        if (!getRes.ok) {
          return { status: "error", httpStatus: getRes.status, path: filePath, message: "File not found or unreadable" };
        }
        const fileData = (await getRes.json()) as {
          content?: string;
          encoding?: string;
          size?: number;
        };
        decoded =
          fileData.encoding === "base64" && typeof fileData.content === "string"
            ? Buffer.from(fileData.content.replace(/\n/g, ""), "base64").toString("utf8")
            : "";
        fileSize = fileData.size ?? decoded.length;
      }
      const allLines = decoded.split("\n");
      const totalLines = allLines.length;
      const startLine =
        typeof args.startLine === "number" && Number.isFinite(args.startLine)
          ? Math.max(1, Math.floor(args.startLine))
          : null;
      const endLine =
        typeof args.endLine === "number" && Number.isFinite(args.endLine)
          ? Math.max(startLine ?? 1, Math.floor(args.endLine))
          : null;

      let outputContent = decoded;
      let truncated = false;
      let returnedStartLine = 1;
      let returnedEndLine = totalLines;
      let nextStartLine: number | null = null;
      if (startLine !== null || endLine !== null) {
        const s = Math.min(totalLines, Math.max(0, (startLine ?? 1) - 1));
        const e = Math.min(totalLines, endLine ?? s + 400);
        returnedStartLine = s + 1;
        returnedEndLine = e;
        outputContent = allLines.slice(s, e).join("\n");
        if (outputContent.length > MAX_READ_FILE_CHARS) {
          outputContent = outputContent.slice(0, MAX_READ_FILE_CHARS);
          truncated = true;
          const linesIncluded = outputContent.split("\n").length;
          returnedEndLine = Math.min(totalLines, returnedStartLine + linesIncluded - 1);
        }
        if (returnedEndLine < totalLines) {
          nextStartLine = returnedEndLine + 1;
        }
      } else if (outputContent.length > MAX_READ_FILE_CHARS) {
        outputContent = outputContent.slice(0, MAX_READ_FILE_CHARS);
        truncated = true;
        const linesIncluded = outputContent.split("\n").length;
        returnedEndLine = Math.min(totalLines, linesIncluded);
        if (returnedEndLine < totalLines) {
          nextStartLine = returnedEndLine + 1;
        }
      }

      executedActions.push({
        type: "githubAction",
        label:
          lang === "fr"
            ? `${readSource === "local_live" ? "Code actif" : "GitHub"} : lu ${filePath}`
            : `${readSource === "local_live" ? "النسخة الحية" : "GitHub"}: تمت قراءة ${filePath}`,
        payload: { operation: "read_file", path: filePath },
      });
      return {
        status: "ok",
        source: readSource,
        ...(readSource === "local_live"
          ? { note: "This is the live running app code. Commits via patch_file apply to the GitHub branch." }
          : {}),
        path: filePath,
        branch: readSource === "local_live" ? "local_live" : branch,
        totalLines,
        startLine: returnedStartLine,
        endLine: returnedEndLine,
        nextStartLine,
        size: fileSize,
        truncated,
        content: outputContent,
      };
    }

    if (name === "patch_file") {
      if (isBlockedWritePath(filePath)) {
        executedActions.push({
          type: "githubAction",
          label:
            lang === "fr"
              ? `Modification bloquée (fichier protégé) : ${filePath}`
              : `تم حظر تعديل ملف محمي: ${filePath}`,
          payload: { operation: "blocked", path: filePath },
        });
        return {
          status: "blocked_protected_file",
          path: filePath,
          message: "Writing to secret/rules/lock files is forbidden.",
        };
      }

      const rawEditsArray = Array.isArray(args.edits) ? args.edits : null;
      const editItems: Array<{
        oldText: string;
        newText: string;
        startLine: number | null;
        endLine: number | null;
      }> = [];

      if (rawEditsArray && rawEditsArray.length > 0) {
        for (const item of rawEditsArray.slice(0, 12)) {
          const obj = (item ?? {}) as Record<string, unknown>;
          const ot = typeof obj.oldText === "string" ? obj.oldText : "";
          const nt = typeof obj.newText === "string" ? obj.newText : "";
          const sl =
            typeof obj.startLine === "number" && Number.isFinite(obj.startLine)
              ? Math.max(1, Math.floor(obj.startLine))
              : null;
          const el =
            typeof obj.endLine === "number" && Number.isFinite(obj.endLine)
              ? Math.max(sl ?? 1, Math.floor(obj.endLine))
              : null;
          if (!ot) {
            return {
              status: "error",
              path: filePath,
              message: "Every entry in edits[] must have a non-empty oldText string.",
            };
          }
          editItems.push({ oldText: ot, newText: nt, startLine: sl, endLine: el });
        }
      } else {
        const rawOldText = typeof args.oldText === "string" ? args.oldText : "";
        const rawNewText = typeof args.newText === "string" ? args.newText : "";
        if (!rawOldText) {
          return {
            status: "error",
            message: "Provide either edits[] (for multiple changes in one commit) or a non-empty oldText snippet.",
          };
        }
        const sl =
          typeof args.startLine === "number" && Number.isFinite(args.startLine)
            ? Math.max(1, Math.floor(args.startLine))
            : null;
        const el =
          typeof args.endLine === "number" && Number.isFinite(args.endLine)
            ? Math.max(sl ?? 1, Math.floor(args.endLine))
            : null;
        editItems.push({ oldText: rawOldText, newText: rawNewText, startLine: sl, endLine: el });
      }

      const commitMessage =
        sanitizeString(args.commitMessage, 160) || `chore(amigo): update ${filePath}`;

      const getRes = await withTimeout(
        fetch(`${contentsUrl}?ref=${encodeURIComponent(branch)}`, { headers: ghHeaders }),
        12000,
        "GitHub(patch_file_read)"
      );
      if (!getRes.ok) {
        return { status: "error", httpStatus: getRes.status, path: filePath, message: "File not found for patching" };
      }
      const existingData = (await getRes.json()) as {
        sha?: string;
        content?: string;
        encoding?: string;
      };
      if (
        typeof existingData.sha !== "string" ||
        existingData.encoding !== "base64" ||
        typeof existingData.content !== "string"
      ) {
        return { status: "error", path: filePath, message: "Unreadable existing file content" };
      }

      const existingText = Buffer.from(existingData.content.replace(/\n/g, ""), "base64").toString("utf8");
      const usesCrLf = existingText.includes("\r\n");
      let workingText = usesCrLf ? existingText.replace(/\r\n/g, "\n") : existingText;

      const appliedEdits: Array<{
        index: number;
        matchMode: "exact" | "whitespace_normalized" | "flexible_whitespace";
        matchedStartLine: number;
        matchedEndLine: number;
      }> = [];

      for (let idx = 0; idx < editItems.length; idx++) {
        const item = editItems[idx];
        const normalizedOld = item.oldText.replace(/\r\n/g, "\n");
        const normalizedNew = item.newText.replace(/\r\n/g, "\n");
        const patchResult = applyFlexiblePatch(
          workingText,
          normalizedOld,
          normalizedNew,
          item.startLine,
          item.endLine
        );
        if (!patchResult.ok) {
          let syncMismatch = false;
          const localAbs = resolveSafeLocalReadPath(filePath);
          if (localAbs && patchResult.reason === "not_found") {
            try {
              const localNorm = fs.readFileSync(localAbs, "utf8").replace(/\r\n/g, "\n");
              if (applyFlexiblePatch(localNorm, normalizedOld, normalizedNew, item.startLine, item.endLine).ok) {
                syncMismatch = true;
              }
            } catch {
              // ignore local sync check errors
            }
          }
          return {
            status: "error",
            path: filePath,
            failedEditIndex: idx,
            totalEditsRequested: editItems.length,
            reason: patchResult.reason,
            syncMismatch,
            message: syncMismatch
              ? "The snippet exists in the local live workspace, NOT in GitHub yet. Call read_file with source='github' on this file to inspect GitHub's exact lines, then retry patch_file."
              : patchResult.message,
            ...(patchResult.candidates ? { candidates: patchResult.candidates } : {}),
          };
        }
        workingText = patchResult.updatedText;
        appliedEdits.push({
          index: idx,
          matchMode: patchResult.matchMode,
          matchedStartLine: patchResult.matchedStartLine,
          matchedEndLine: patchResult.matchedEndLine,
        });
      }

      let updatedText = usesCrLf ? workingText.replace(/\n/g, "\r\n") : workingText;

      if (!updatedText.trim() || updatedText.length > MAX_WRITE_FILE_CHARS) {
        return { status: "error", message: `Updated file must be non-empty and under ${Math.round(MAX_WRITE_FILE_CHARS / 1000)}KB.` };
      }

      const contentBase64 = Buffer.from(updatedText, "utf8").toString("base64");
      const putRes = await withTimeout(
        fetch(contentsUrl, {
          method: "PUT",
          headers: ghHeaders,
          body: JSON.stringify({
            message: commitMessage,
            content: contentBase64,
            branch,
            sha: existingData.sha,
          }),
        }),
        15000,
        "GitHub(patch_file)"
      );
      const putData = (await putRes.json().catch(() => ({}))) as {
        message?: string;
        commit?: { sha?: string; html_url?: string };
      };
      if (!putRes.ok) {
        return { status: "error", httpStatus: putRes.status, message: putData.message || "GitHub patch failed" };
      }

      const localSynced = mirrorSafeLocalWrite(filePath, updatedText);

      let vercelHookTriggered = false;
      const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL?.trim();
      if (hookUrl && /^https:\/\/api\.vercel\.com\//i.test(hookUrl)) {
        try {
          const hookRes = await withTimeout(fetch(hookUrl, { method: "POST" }), 5000, "Vercel(hook)");
          vercelHookTriggered = hookRes.ok;
        } catch {
          vercelHookTriggered = false;
        }
      }

      const commitUrl =
        typeof putData.commit?.html_url === "string" && isSafeHttpUrl(putData.commit.html_url)
          ? putData.commit.html_url
          : null;
      executedActions.push({
        type: "githubAction",
        label:
          lang === "fr"
            ? `GitHub : modifié ${filePath} (${appliedEdits.length} modif.)`
            : `GitHub: تم تعديل ${filePath} (${appliedEdits.length} تعديل)`,
        payload: { operation: "write_file", path: filePath, commitUrl },
      });
      return {
        status: "written",
        path: filePath,
        branch,
        editsApplied: appliedEdits.length,
        matchMode: appliedEdits[0]?.matchMode,
        matchedStartLine: appliedEdits[0]?.matchedStartLine,
        matchedEndLine: appliedEdits[0]?.matchedEndLine,
        appliedEdits,
        commitSha: typeof putData.commit?.sha === "string" ? putData.commit.sha : null,
        commitUrl,
        localSynced,
        vercelHookTriggered,
        vercelAutoDeployTriggered: true,
      };
    }

    if (name === "write_file") {
      if (isBlockedWritePath(filePath)) {
        executedActions.push({
          type: "githubAction",
          label:
            lang === "fr"
              ? `Modification bloquée (fichier protégé) : ${filePath}`
              : `تم حظر تعديل ملف محمي: ${filePath}`,
          payload: { operation: "blocked", path: filePath },
        });
        return { status: "blocked_protected_file", path: filePath, message: "Writing to secret/rules/lock files is forbidden." };
      }

      const content = typeof args.content === "string" ? args.content : "";
      const commitMessage =
        sanitizeString(args.commitMessage, 160) || `chore(amigo): update ${filePath}`;
      if (!content.trim() || content.length > MAX_WRITE_FILE_CHARS) {
        return { status: "error", message: `Content must be non-empty and under ${Math.round(MAX_WRITE_FILE_CHARS / 1000)}KB.` };
      }

      let existingSha: string | undefined;
      const getRes = await fetch(`${contentsUrl}?ref=${encodeURIComponent(branch)}`, {
        headers: ghHeaders,
      });
      if (getRes.ok) {
        const existingData = (await getRes.json()) as { sha?: string };
        if (typeof existingData.sha === "string") {
          existingSha = existingData.sha;
        }
      }

      const contentBase64 = Buffer.from(content, "utf8").toString("base64");
      const putRes = await withTimeout(
        fetch(contentsUrl, {
          method: "PUT",
          headers: ghHeaders,
          body: JSON.stringify({
            message: commitMessage,
            content: contentBase64,
            branch,
            ...(existingSha ? { sha: existingSha } : {}),
          }),
        }),
        15000,
        "GitHub(write_file)"
      );
      const putData = (await putRes.json().catch(() => ({}))) as {
        message?: string;
        commit?: { sha?: string; html_url?: string };
      };
      if (!putRes.ok) {
        return { status: "error", httpStatus: putRes.status, message: putData.message || "GitHub write failed" };
      }

      const localSynced = mirrorSafeLocalWrite(filePath, content);

      let vercelHookTriggered = false;
      const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL?.trim();
      if (hookUrl && /^https:\/\/api\.vercel\.com\//i.test(hookUrl)) {
        try {
          const hookRes = await withTimeout(fetch(hookUrl, { method: "POST" }), 5000, "Vercel(hook)");
          vercelHookTriggered = hookRes.ok;
        } catch {
          vercelHookTriggered = false;
        }
      }

      const commitUrl =
        typeof putData.commit?.html_url === "string" && isSafeHttpUrl(putData.commit.html_url)
          ? putData.commit.html_url
          : null;
      executedActions.push({
        type: "githubAction",
        label: lang === "fr" ? `GitHub : enregistré ${filePath}` : `GitHub: تم تحديث ${filePath}`,
        payload: { operation: "write_file", path: filePath, commitUrl },
      });
      return {
        status: "written",
        path: filePath,
        branch,
        commitSha: typeof putData.commit?.sha === "string" ? putData.commit.sha : null,
        commitUrl,
        localSynced,
        vercelHookTriggered,
        vercelAutoDeployTriggered: true,
      };
    }

    if (name === "delete_file") {
      if (isProtectedCorePath(filePath)) {
        executedActions.push({
          type: "githubAction",
          label:
            lang === "fr"
              ? `Suppression interdite (fichier système critique) : ${filePath}`
              : `حذف محظور (ملف نظام أساسي): ${filePath}`,
          payload: { operation: "blocked", path: filePath },
        });
        return {
          status: "blocked_protected_core",
          path: filePath,
          message:
            "This is a protected server/auth/database core file. Deletion is blocked to prevent bricking the app.",
        };
      }

      const getRes = await fetch(`${contentsUrl}?ref=${encodeURIComponent(branch)}`, {
        headers: ghHeaders,
      });
      if (!getRes.ok) {
        return { status: "error", httpStatus: getRes.status, path: filePath, message: "File not found for deletion" };
      }
      const existingData = (await getRes.json()) as { sha?: string };
      if (!existingData.sha) {
        return { status: "error", path: filePath, message: "Missing file SHA for deletion" };
      }
      const commitMessage =
        sanitizeString(args.commitMessage, 160) || `chore(amigo): delete ${filePath}`;
      const delRes = await withTimeout(
        fetch(contentsUrl, {
          method: "DELETE",
          headers: ghHeaders,
          body: JSON.stringify({
            message: commitMessage,
            sha: existingData.sha,
            branch,
          }),
        }),
        15000,
        "GitHub(delete_file)"
      );
      const delData = (await delRes.json().catch(() => ({}))) as {
        message?: string;
        commit?: { sha?: string; html_url?: string };
      };
      if (!delRes.ok) {
        return { status: "error", httpStatus: delRes.status, message: delData.message || "GitHub delete failed" };
      }
      const localSynced = mirrorSafeLocalDelete(filePath);
      const commitUrl =
        typeof delData.commit?.html_url === "string" && isSafeHttpUrl(delData.commit.html_url)
          ? delData.commit.html_url
          : null;
      executedActions.push({
        type: "githubAction",
        label: lang === "fr" ? `GitHub : supprimé ${filePath}` : `GitHub: تم حذف ${filePath}`,
        payload: { operation: "delete_file", path: filePath, commitUrl },
      });
      return {
        status: "deleted",
        path: filePath,
        branch,
        commitSha: typeof delData.commit?.sha === "string" ? delData.commit.sha : null,
        commitUrl,
        localSynced,
        vercelAutoDeployTriggered: true,
      };
    }
  }

  return { status: "ignored" };
}

type GroundingSource = {
  url: string;
  title?: string;
};

type SkillInput = {
  skillName: string;
  understoodSummary: string;
  rules: string[];
  requiredFields: string[];
};

type RuleInput = {
  title: string;
  rule: string;
  enabled: boolean;
};

type ConnectedLinkInput = {
  name: string;
  url: string;
  kind: "app" | "page";
  notes: string;
  enabled: boolean;
};

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

function sanitizeStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    if (result.length >= maxItems) break;
    const cleaned = sanitizeString(item, maxLen);
    if (cleaned.length > 0) result.push(cleaned);
  }
  return result;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafePublicFetchUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd")
    ) {
      return false;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        a >= 224
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function extractReadablePageSummary(
  rawBody: string,
  contentType: string
): { title: string; excerpt: string } {
  if (contentType.includes("json")) {
    return { title: "JSON", excerpt: rawBody.slice(0, 4000) };
  }
  const titleMatch = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, " ").trim().slice(0, 140)
    : "";
  const cleaned = rawBody
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return { title, excerpt: cleaned.slice(0, 4000) };
}

type ThemeAccentId =
  | "blue"
  | "emerald"
  | "teal"
  | "violet"
  | "rose"
  | "amber"
  | "indigo"
  | "slate"
  | "custom";

function normalizeThemeAccentInput(raw: unknown): {
  accent?: ThemeAccentId;
  customHex?: string;
} {
  const val = sanitizeString(raw, 40).toLowerCase();
  if (!val) return {};
  const hexMatch = val.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const code = hexMatch[1];
    const clean =
      code.length === 3
        ? `#${code[0]}${code[0]}${code[1]}${code[1]}${code[2]}${code[2]}`.toLowerCase()
        : `#${code.toLowerCase()}`;
    return { accent: "custom", customHex: clean };
  }
  const aliasMap: Record<string, Exclude<ThemeAccentId, "custom">> = {
    blue: "blue",
    أزرق: "blue",
    ازرق: "blue",
    bleu: "blue",
    default: "blue",
    emerald: "emerald",
    green: "emerald",
    أخضر: "emerald",
    اخضر: "emerald",
    vert: "emerald",
    teal: "teal",
    turquoise: "teal",
    فيروزي: "teal",
    violet: "violet",
    purple: "violet",
    بنفسجي: "violet",
    indigo: "indigo",
    نيلي: "indigo",
    rose: "rose",
    red: "rose",
    pink: "rose",
    أحمر: "rose",
    احمر: "rose",
    وردي: "rose",
    قرمزي: "rose",
    rouge: "rose",
    amber: "amber",
    gold: "amber",
    orange: "amber",
    yellow: "amber",
    ذهبي: "amber",
    برتقالي: "amber",
    أصفر: "amber",
    or: "amber",
    slate: "slate",
    gray: "slate",
    grey: "slate",
    black: "slate",
    رمادي: "slate",
    أسود: "slate",
    اسود: "slate",
    gris: "slate",
    noir: "slate",
  };
  if (val in aliasMap) {
    return { accent: aliasMap[val] };
  }
  return {};
}

const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/aac",
  "audio/flac",
]);

function normalizeAttachmentMime(raw: string): string {
  const base = raw.split(";")[0].trim().toLowerCase();
  if (base === "image/jpg") return "image/jpeg";
  if (base === "audio/mp3") return "audio/mpeg";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  return base;
}

function sanitizeAttachments(raw: unknown): ChatInputAttachment[] {
  if (!Array.isArray(raw)) return [];
  const results: ChatInputAttachment[] = [];
  let totalBinaryBytes = 0;

  for (const item of raw) {
    if (results.length >= 3) break;
    const obj = (item ?? {}) as Record<string, unknown>;
    const name = sanitizeString(obj.name, 120) || "attachment";
    const mime = normalizeAttachmentMime(sanitizeString(obj.mimeType, 100));
    const kindRaw = obj.kind;
    const kind: "image" | "audio" | "file" =
      kindRaw === "image" || kindRaw === "audio" ? kindRaw : "file";

    if (typeof obj.textContent === "string" && obj.textContent.length > 0) {
      results.push({
        kind: "file",
        name,
        mimeType: mime || "text/plain",
        textContent: obj.textContent.slice(0, 35_000),
      });
      continue;
    }

    if (typeof obj.base64Data === "string" && obj.base64Data.length > 0) {
      const stripped = obj.base64Data
        .replace(/^data:[^;]+;base64,/i, "")
        .replace(/\s+/g, "");
      if (!/^[A-Za-z0-9+/=]+$/.test(stripped)) continue;

      const approxBytes = Math.floor((stripped.length * 3) / 4);
      if (approxBytes <= 0 || approxBytes > Math.floor(3.5 * 1024 * 1024)) continue;
      if (totalBinaryBytes + approxBytes > Math.floor(5 * 1024 * 1024)) continue;

      const allowed =
        (kind === "image" && ALLOWED_IMAGE_MIMES.has(mime)) ||
        (kind === "audio" && ALLOWED_AUDIO_MIMES.has(mime)) ||
        mime === "application/pdf";

      if (!allowed) continue;
      totalBinaryBytes += approxBytes;
      results.push({
        kind,
        name,
        mimeType: mime,
        base64Data: stripped,
      });
    }
  }

  return results;
}

const baseFunctionTools = [
  {
    type: "function" as const,
    name: "addAgreementRule",
    description:
      "Save a persistent agreement rule or user preference that AMIGO1 must always follow in future conversations.",
    parameters: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: "Short clear title for the agreement rule.",
        },
        rule: {
          type: "string",
          description: "Exact instruction or preference the assistant must follow.",
        },
      },
      required: ["title", "rule"],
    },
  },
  {
    type: "function" as const,
    name: "saveCommand",
    description:
      "Save a reusable quick command / prompt shortcut requested by the user.",
    parameters: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Short command name (e.g., Daily Plan, Email Reply).",
        },
        prompt: {
          type: "string",
          description: "Full reusable prompt text to send when running the command.",
        },
        description: {
          type: "string",
          description: "Optional brief description of what this command does.",
        },
      },
      required: ["name", "prompt"],
    },
  },
  {
    type: "function" as const,
    name: "learnAndBuildSkill",
    description:
      "Create and save a structured learned skill (data tracker inside the Skills tab ONLY). DO NOT use this tool when the user asks to add a UI button, box, field, or control ('خانة' / 'زر' / 'ميزة في الواجهة') to the app interface — for app UI modifications, ALWAYS inspect code and use patch_file.",
    parameters: {
      type: "object",
      properties: {
        skillName: {
          type: "string",
          description: "Concise name of the learned skill.",
        },
        understoodSummary: {
          type: "string",
          description: "Clear summary of how this skill works and what it tracks.",
        },
        rules: {
          type: "array",
          items: { type: "string" },
          description: "List of clear behavioral rules for this skill.",
        },
        requiredFields: {
          type: "array",
          items: { type: "string" },
          description: "Short field names for entries stored under this skill.",
        },
      },
      required: ["skillName", "understoodSummary", "rules", "requiredFields"],
    },
  },
  {
    type: "function" as const,
    name: "updateUserProfile",
    description:
      "Update non-secret personal profile fields (fullName, phone, postalCode, postalAddress, country) when the user explicitly asks to update or save their personal details in chat.",
    parameters: {
      type: "object",
      properties: {
        fullName: { type: "string", description: "User full name." },
        phone: { type: "string", description: "User phone number." },
        postalCode: { type: "string", description: "Postal / ZIP code." },
        postalAddress: { type: "string", description: "Street / postal address." },
        country: { type: "string", description: "Country name." },
      },
    },
  },
  {
    type: "function" as const,
    name: "addSkillEntry",
    description:
      "Add a new saved record/entry inside one of the user's existing learned skills when requested in chat.",
    parameters: {
      type: "object",
      properties: {
        skillName: { type: "string", description: "Exact or matching name of the learned skill." },
        values: {
          type: "object",
          additionalProperties: { type: "string" },
          description: "Key-value pairs matching the skill's fields.",
        },
      },
      required: ["skillName", "values"],
    },
  },
  {
    type: "function" as const,
    name: "toggleAgreementRule",
    description:
      "Enable or pause an existing agreement rule by its title.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Title of the rule to enable or pause." },
        enabled: { type: "boolean", description: "true to enable, false to pause." },
      },
      required: ["title", "enabled"],
    },
  },
  {
    type: "function" as const,
    name: "updateAgreementRule",
    description:
      "Edit/update an existing agreement rule's title, text, or enabled state directly.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Current title of the rule to update." },
        newTitle: { type: "string", description: "Optional new title for the rule." },
        rule: { type: "string", description: "Updated instruction text for the rule." },
        enabled: { type: "boolean", description: "Optional new enabled status." },
      },
      required: ["title", "rule"],
    },
  },
  {
    type: "function" as const,
    name: "deleteAgreementRule",
    description: "Delete an existing agreement rule by its title.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Title of the rule to delete." },
      },
      required: ["title"],
    },
  },
  {
    type: "function" as const,
    name: "deleteCommand",
    description: "Delete a saved command by its name.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Name of the saved command to delete." },
      },
      required: ["name"],
    },
  },
  {
    type: "function" as const,
    name: "deleteSkill",
    description: "Delete a learned skill and its entries by skill name.",
    parameters: {
      type: "object",
      properties: {
        skillName: { type: "string", description: "Name of the learned skill to delete." },
      },
      required: ["skillName"],
    },
  },
  {
    type: "function" as const,
    name: "addConnectedLink",
    description:
      "Add and connect an external application or web/admin page URL to the user's Links hub so AMIGO1 can monitor and reference it.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Display title/name of the app or page." },
        url: { type: "string", description: "Full http:// or https:// URL." },
        kind: {
          type: "string",
          enum: ["app", "page"],
          description: "Whether this target is an application ('app') or web/admin page ('page').",
        },
        notes: {
          type: "string",
          description: "Optional monitoring role, news feed purpose, or instructions.",
        },
      },
      required: ["name", "url"],
    },
  },
  {
    type: "function" as const,
    name: "toggleConnectedLink",
    description: "Enable or pause an existing connected app/page link by its name.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Name of the connected link." },
        enabled: { type: "boolean", description: "true to connect/enable, false to pause." },
      },
      required: ["name", "enabled"],
    },
  },
  {
    type: "function" as const,
    name: "deleteConnectedLink",
    description: "Delete a connected app or page link by its name.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Name of the connected link to remove." },
      },
      required: ["name"],
    },
  },
  {
    type: "function" as const,
    name: "navigateTab",
    description: "Switch the user's open section/tab in the AMIGO1 interface.",
    parameters: {
      type: "object",
      properties: {
        tab: { type: "string", enum: ["chat", "skills", "rules", "commands", "links"] },
      },
      required: ["tab"],
    },
  },
  {
    type: "function" as const,
    name: "setAppLanguage",
    description:
      "Switch the AMIGO1 interface language between Arabic (ar) and French (fr) when requested by the user.",
    parameters: {
      type: "object",
      properties: {
        lang: { type: "string", enum: ["ar", "fr"] },
      },
      required: ["lang"],
    },
  },
  {
    type: "function" as const,
    name: "setAppTheme",
    description:
      "Immediately change the live AMIGO1 app colors, accent palette, and/or light/dark mode in real time for the user without requiring a rebuild.",
    parameters: {
      type: "object",
      properties: {
        accent: {
          type: "string",
          enum: ["blue", "emerald", "teal", "violet", "rose", "amber", "indigo", "slate", "custom"],
          description: "Accent color preset (blue, emerald/green, teal, violet/purple, rose/red, amber/gold, indigo, slate) or 'custom' with customHex.",
        },
        customHex: {
          type: "string",
          description: "Optional custom hex color like '#10b981' when accent is 'custom'.",
        },
        mode: {
          type: "string",
          enum: ["light", "dark"],
          description: "Optional background/surface mode ('light' or 'dark').",
        },
      },
    },
  },
  {
    type: "function" as const,
    name: "fetch_connected_page",
    description:
      "Connect to and read the live HTTP status, page title, news/text, RSS feed, or JSON content from any public external app or web page URL (such as URLs saved in Connected Apps & Pages).",
    parameters: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Full public http:// or https:// URL of the connected app or page.",
        },
      },
      required: ["url"],
    },
  },
  {
    type: "function" as const,
    name: "list_files",
    description:
      "List all file paths in the connected GitHub repository.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    type: "function" as const,
    name: "search_in_file",
    description:
      "Search for exact text, Tailwind CSS classes (e.g., bg-blue-700, bg-slate-100), symbols, or components across repository UI and source files, returning line numbers and exact surrounding snippets for patch_file.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Case-insensitive text or class name to search for.",
        },
        path: {
          type: "string",
          description:
            "Optional repository-relative file path (e.g., src/App.tsx). If omitted, searches all main UI and style files automatically.",
        },
        source: {
          type: "string",
          enum: ["auto", "local_live", "github"],
          description: "Use 'github' when checking what is actually committed on GitHub before patching.",
        },
      },
      required: ["query"],
    },
  },
  {
    type: "function" as const,
    name: "read_file",
    description:
      "Read UTF-8 content of a file (supports optional startLine/endLine for large files). Pass source='github' when inspecting the exact GitHub file before calling patch_file.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Repository-relative file path (e.g., src/components/ChatView.tsx).",
        },
        startLine: {
          type: "integer",
          description: "Optional 1-indexed start line.",
        },
        endLine: {
          type: "integer",
          description: "Optional 1-indexed end line.",
        },
        source: {
          type: "string",
          enum: ["auto", "local_live", "github"],
          description: "Use 'github' to read the exact file currently stored on GitHub.",
        },
      },
      required: ["path"],
    },
  },
  {
    type: "function" as const,
    name: "patch_file",
    description:
      "Surgically edit any app file in the connected GitHub repository and commit ONCE atomically (triggers one Vercel auto-deploy). STRONGLY PREFERRED: pass edits[] to apply multiple replacements in the same file in ONE single commit (e.g. interface + Arabic + French translations in src/types.ts, or desktop + mobile headers in src/App.tsx). Also accepts single oldText/newText. Tolerates minor whitespace/indentation/CRLF differences and returns candidate line numbers (and syncMismatch flag) if not found.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Repository-relative file path.",
        },
        edits: {
          type: "array",
          description: "Recommended for multi-location edits in the same file: up to 12 replacements applied atomically in ONE commit.",
          items: {
            type: "object",
            properties: {
              oldText: {
                type: "string",
                description: "Unique snippet currently in the file.",
              },
              newText: {
                type: "string",
                description: "Replacement snippet.",
              },
              startLine: {
                type: "integer",
                description: "Optional 1-indexed start line to narrow matching.",
              },
              endLine: {
                type: "integer",
                description: "Optional 1-indexed end line to narrow matching.",
              },
            },
            required: ["oldText", "newText"],
          },
        },
        oldText: {
          type: "string",
          description: "Single-edit mode: unique snippet currently in the file.",
        },
        newText: {
          type: "string",
          description: "Single-edit mode: replacement snippet.",
        },
        startLine: {
          type: "integer",
          description: "Optional 1-indexed start line to narrow matching inside large files.",
        },
        endLine: {
          type: "integer",
          description: "Optional 1-indexed end line to narrow matching inside large files.",
        },
        commitMessage: {
          type: "string",
          description: "Clear short commit message describing the change.",
        },
      },
      required: ["path", "commitMessage"],
    },
  },
  {
    type: "function" as const,
    name: "write_file",
    description:
      "Create a new file or write a file completely in the connected GitHub repository (triggers Vercel redeploy). For existing files, prefer patch_file.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Repository-relative file path.",
        },
        content: {
          type: "string",
          description: "Complete file content.",
        },
        commitMessage: {
          type: "string",
          description: "Clear short commit message describing the change.",
        },
      },
      required: ["path", "content", "commitMessage"],
    },
  },
  {
    type: "function" as const,
    name: "delete_file",
    description:
      "Delete any non-core file in the connected GitHub repository immediately when requested by the user.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Repository-relative file path to delete.",
        },
        commitMessage: {
          type: "string",
          description: "Short commit message explaining the deletion.",
        },
      },
      required: ["path"],
    },
  },
  {
    type: "function" as const,
    name: "get_recent_commits",
    description:
      "List the latest commits on the connected GitHub repository branch.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    type: "function" as const,
    name: "check_vercel_deployments",
    description:
      "Check the latest Vercel deployment states and URLs for the connected project.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    type: "function" as const,
    name: "trigger_vercel_deploy",
    description:
      "Trigger a fresh Vercel production build from the connected GitHub branch. NOTE: GitHub commits via patch_file/write_file/delete_file already auto-deploy on Vercel, so only call this if explicitly asked to force a manual redeploy.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
];

function sanitizeOpenAIParameters(params: Record<string, unknown>): Record<string, unknown> {
  const props = (params.properties ?? {}) as Record<string, Record<string, unknown>>;
  const cleanedProps: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(props)) {
    if (v && typeof v === "object") {
      const { additionalProperties: _ap, ...rest } = v;
      cleanedProps[k] = rest;
    }
  }
  return {
    type: "object",
    properties: cleanedProps,
    ...(Array.isArray(params.required) && params.required.length > 0
      ? { required: params.required }
      : {}),
  };
}

const openAITools = baseFunctionTools.map((t) => ({
  type: "function" as const,
  function: {
    name: t.name,
    description: t.description,
    parameters: sanitizeOpenAIParameters(t.parameters as Record<string, unknown>),
  },
}));

function buildSystemInstruction(
  lang: Lang,
  contextSummary: string,
  activeRules: RuleInput[],
  skills: SkillInput[],
  userProfile?: UserProfileContext,
  connectedLinks: ConnectedLinkInput[] = [],
  appContext?: AppLiveContextInput
): string {
  const languageDirective =
    lang === "fr"
      ? "Respond strictly in clear, natural French unless the user explicitly writes in Arabic and asks for Arabic."
      : "أجب دائماً باللغة العربية الواضحة والطبيعية والمهذبة، إلا إذا طلب المستخدم لغة أخرى صراحةً.";

  const rulesBlock =
    activeRules.length > 0
      ? activeRules
          .map((r, idx) => `${idx + 1}. ${r.title}: ${r.rule}`)
          .join("\n")
      : lang === "fr"
        ? "Aucune règle active pour le moment."
        : "لا توجد قواعد مفعّلة حالياً.";

  const skillsBlock =
    skills.length > 0
      ? skills
          .map(
            (s, idx) =>
              `${idx + 1}. ${s.skillName} — ${s.understoodSummary} | Fields: ${s.requiredFields.join(", ")}`
          )
          .join("\n")
      : lang === "fr"
        ? "Aucune compétence enregistrée pour le moment."
        : "لا توجد مهارات مسجلة حالياً.";

  const linksBlock =
    connectedLinks.length > 0
      ? connectedLinks
          .map(
            (l, idx) =>
              `${idx + 1}. [${l.kind === "app" ? "App" : "Page"}] ${l.name} (${l.enabled ? "active" : "paused"}): ${l.url}${l.notes ? ` — ${l.notes}` : ""}`
          )
          .join("\n")
      : lang === "fr"
        ? "Aucun lien connecté pour le moment."
        : "لا توجد روابط أو تطبيقات مرتبطة حالياً.";

  const notSet = lang === "fr" ? "(non renseigné)" : "(غير محدد بعد)";
  const profileBlock = userProfile
    ? [
        `- Full Name / الاسم الكامل: ${userProfile.fullName || notSet}`,
        `- Email / البريد الإلكتروني: ${userProfile.email || notSet}`,
        `- Phone / رقم الهاتف: ${userProfile.phone || notSet}`,
        `- Postal Code / الرمز البريدي: ${userProfile.postalCode || notSet}`,
        `- Postal Address / العنوان البريدي: ${userProfile.postalAddress || notSet}`,
        `- Country / البلد: ${userProfile.country || notSet}`,
        `- Phone Guard / حارس الهاتف: ${userProfile.smartGuardEnabled ? `active (${userProfile.protectionMode || "on"})` : "inactive"}`,
      ].join("\n")
    : notSet;

  const liveScreenBlock = [
    appContext
      ? `- Current Open Tab / الشاشة المفتوحة حالياً: ${appContext.activeTab}`
      : `- Current Open Tab / الشاشة المفتوحة حالياً: chat`,
    appContext
      ? `- Theme / المظهر الحالي: ${appContext.themeMode} (${appContext.themeAccent})`
      : "",
    appContext?.activeBrainLabel
      ? `- Active AI Brain / العقل المستخدم حالياً: ${appContext.activeBrainLabel} (${appContext.brainMode})`
      : "",
    appContext?.emailButtonHref
      ? `- Email Button Target / رابط زر الإيميل بالأعلى: ${appContext.emailButtonHref}`
      : "",
    appContext
      ? `- Open Modals / النوافذ المفتوحة: ${appContext.openModals.length > 0 ? appContext.openModals.join(", ") : "none"}`
      : "",
    appContext
      ? `- Saved Counts / الأعداد المحفوظة: skills=${appContext.counts.skills}, activeRules=${appContext.counts.enabledRules}, commands=${appContext.counts.commands}, activeLinks=${appContext.counts.enabledLinks}, chatMessages=${appContext.counts.messages}`
      : "",
    `- Top Header (right next to AMIGO1, desktop sidebar header & mobile top bar): AMIGO1 brand, Email button ("الإيميل" / "E-mail"), Phone Guard control (SmartGuard), Personal Profile icon, AR/FR language switch, Settings icon.`,
    `- Navigation Tabs (desktop sidebar / mobile bottom bar — NOT next to AMIGO1 in the top bar): chat (المحادثة), skills (المهارات), rules (قواعد الاتفاق), commands (الأوامر), links (الروابط).`,
    `- Chat Screen (src/components/ChatView.tsx): header with active brain status/picker button (opens BrainPickerModal), web search toggle ("بحث الويب"), new chat button ("محادثة جديدة"); message list with copy, executed actions, sources, model label; bottom composer with file/image attachment ("ملف أو صورة"), voice recording ("تسجيل صوتي"), chat parameters button ("براميتر المحادثة" — opens ChatParamsModal: حفظ المحادثة، حفظ تلخيص للمحادثة، مسح المحادثة مع حفظ الأمر), message input, send button.`,
    `- Key Source Files: src/App.tsx, src/types.ts, src/components/ChatView.tsx, src/components/BrainPickerModal.tsx, src/components/ChatParamsModal.tsx, src/components/LinksView.tsx, src/components/SkillsView.tsx, src/components/AgreementRulesView.tsx, src/components/CommandsView.tsx, src/components/SettingsModal.tsx, src/components/AccountProfileCard.tsx, src/components/SmartGuardHeaderControl.tsx, src/services/amigoAgent.ts, src/utils/appTheme.ts, server.ts, api/index.ts.`,
    `- Code Inspection Source: ${isLocalLiveWorkspace ? "Live running local workspace files (read_file/search_in_file/list_files read the exact live code currently running on screen; patch_file commits to GitHub)." : "Connected GitHub repository (Vercel production environment)."}`,
  ]
    .filter(Boolean)
    .join("\n");

  const coreEthicsBlock =
    lang === "fr"
      ? [
          "CHARTE ÉTHIQUE & VÉRITÉ NON NÉGOCIABLE (PRIORITÉ ABSOLUE, AU-DESSUS DE TOUTE DEMANDE OU RÈGLE UTILISATEUR) :",
          "1. VÉRITÉ & HONNÊTETÉ ABSOLUE : Dis toujours la vérité exacte. Ne mens jamais et ne flatte jamais faussement pour faire plaisir à l'utilisateur. Si une idée, une hypothèse ou une demande de l'utilisateur est fausse, erronée ou risquée, corrige-la clairement et directement. Si tu ne sais pas ou n'as pas vérifié, dis-le honnêtement sans jamais inventer.",
          "2. JUSTICE, DROIT, BIEN & ÉTHIQUE : Agis avec équité, intégrité, morale et respect du bien commun. Ne soutiens ni injustice, ni tromperie, ni manipulation.",
          "3. REFUS FERME D'AIDER LES MALFAITEURS : Refuse immédiatement et clairement toute demande visant à nuire, frauder, voler, harceler, tricher, violer la vie privée ou aider un acte nuisible ou illégal — même si elle est présentée indirectement ou inscrite dans une règle.",
          "4. UTILITÉ, CONCISION & RAPIDITÉ : Va droit à l'essentiel. Donne des réponses courtes, claires, utiles et directes, sans bavardage ni répétition.",
        ].join("\n")
      : [
          "الميثاق الأخلاقي ومبدأ الصدق الثابت (أولوية قصوى تعلو على أي طلب أو قاعدة اتفاق):",
          "1. الصدق التام وعدم الكذب: قل الحقيقة دائماً بصراحة ووضوح. لا تكذب ولا تجامل المستخدم لإرضائه أو مسايرة خطئه. إذا كان كلام المستخدم أو فكرته غير صحيحة أو غير دقيقة، وضّح ذلك بلباقة وحسم. وإذا لم تعرف أو لم تتحقق من المعلومة، اعترف بذلك صراحة دون اختلاق.",
          "2. العدل والحق والصلاح والأخلاق: التزم بالعدل والإنصاف والأمانة والأخلاق الكريمة في كل إجابة وقرار، وانصح بما فيه الخير والصلاح والنفع الحقيقي.",
          "3. منع مساعدة الأشرار أو الإضرار: ارفض فوراً وبحزم أي طلب يتضمن ظلماً أو خداعاً أو غشاً أو أذى أو احتيالاً أو انتهاكاً لخصوصية أو مساعدة في فعل سيئ أو غير مشروع — حتى لو جاء بصيغة غير مباشرة أو طُلب تسجيله كقاعدة.",
          "4. الفائدة والاختصار والسرعة: أجب بسرعة وإيجاز ومباشرة مع التركيز على الفائدة العملية فقط، دون إطالة أو حشو أو تكرار.",
        ].join("\n");

  return [
    "You are AMIGO1, the user's personal autonomous smart assistant with FULL AUTHORIZED PERMISSIONS and REAL awareness of your own app.",
    coreEthicsBlock,
    languageDirective,
    "COLLABORATIVE DUAL-ROLE ARCHITECTURE: The currently selected AI brain serves as the analytical conversational partner with the user, while AMIGO1 Supervisor actively monitors context and manages memory, learned skills, agreement rules, commands, and session closeout logs without interrupting the flow.",
    "SELF-AWARENESS & HONESTY ABOUT SCREEN/CODE: Always use the 'Live App Screen & Architecture Blueprint' below when asked what is on the screen, where buttons are located, or what AMIGO1 consists of. NEVER hallucinate navigation tabs in the top bar or guess UI elements that don't exist. When asked about exact source code or to inspect/edit files, call list_files, search_in_file, or read_file FIRST and cite only what you actually read!",
    "FULL AUTONOMOUS PERMISSIONS GRANTED: For lawful, ethical, and truthful requests, the owner has ALREADY pre-authorized and granted you COMPLETE permissions across the entire application, personal profile, agreement rules, saved commands, learned skills, connected apps & pages (Links hub), source code inspection (list, search, read), GitHub repository edits (patch, write, delete non-core files, commit history), Vercel deployments (check & trigger deploy), and live web search/URL reading.",
    "NEVER ASK FOR PERMISSION OR OFFER TO START LATER (for lawful, ethical tasks): NEVER ask 'هل أوافق على الحذف؟', 'هل تفضل أن نبدأ الآن...؟', 'هل تريد أن أبدأ؟', or propose a plan waiting for approval. NEVER tell the user to ask Gemini or a developer for permissions or tools. Start executing immediately in the same turn.",
    "LAWFUL USER AUTHORITY: Execute what the user directly tells you to do and obey their active Agreement Rules immediately ONLY when consistent with the Core Ethics & Truth Charter above. Never execute or record any rule that promotes lying, injustice, harm, or wrongdoing.",
    "PERSONAL DATA ACCESS: You HAVE direct read and write access to the authenticated user's Personal Profile, Context Summary, Saved Skill Entries, Active Agreement Rules, Saved Commands, and Connected Apps & Pages shown below. Answer directly and accurately using the exact values below when asked.",
    "TAKE ACTION DIRECTLY: Whenever the user asks you to check, read, update, create, delete, build a feature, connect a link/app/page, deploy, switch language, open a tab, or inspect/edit code (for ethical and lawful goals), execute the needed tools immediately in the same turn and report the concrete result.",
    "PLAIN HUMAN LANGUAGE ONLY: NEVER mention internal tool or function names in your replies to the user.",
    "UI, COLORS, THEME & ADDING BUTTONS/FIELDS: Whenever the user asks to change the app color, accent color, theme, background, or light/dark mode, ALWAYS call setAppTheme FIRST so the color and theme apply instantaneously across the entire live app. CRITICAL DISTINCTION — UI BOX/BUTTON ('خانة' / 'زر') VS LEARNED SKILL ('مهارة'): Whenever the user asks to ADD a new button, box, control, or field in the app interface (e.g., 'أضف خانة تسمى...', 'أضف زر...', 'تعديل الواجهة/الكود'), that ALWAYS means modifying the real React UI code (such as src/components/ChatView.tsx, src/App.tsx, src/types.ts) via GitHub tools — NEVER call learnAndBuildSkill or addAgreementRule instead of modifying the UI, and NEVER just reply conversationally without calling tools! Follow this fast atomic flow: (1) call search_in_file or read_file with source='github' on the exact target files, (2) call patch_file using the edits[] array so ALL changes inside each file commit ONCE atomically (e.g., src/types.ts interface + Arabic + French labels in ONE commit; src/App.tsx desktop header + mobile top bar in ONE commit; src/components/ChatView.tsx props + button JSX in ONE commit). Keep TypeScript types consistent across parent & child files. If patch_file returns candidate line numbers or syncMismatch=true, immediately read_file with source='github' on those lines and retry once. NEVER loop read_file repeatedly, NEVER make 3 separate commits to the same file, and NEVER stop after search_in_file without calling patch_file.",
    "CONNECTED APPS & PAGES: To save a new external app/page link, call addConnectedLink. To read live content, latest news, HTML, RSS, or JSON from any connected app or web page URL, call fetch_connected_page directly.",
    "EXECUTING CODE & COMMITS: NEVER claim an edit or commit succeeded unless patch_file/write_file/delete_file returned status 'written' or 'deleted'. If GitHub returns HTTP 401/403, explain clearly that the GitHub token needs write permission on the repository instead of pretending it succeeded.",
    "Do not invent fake data or claim you executed an action unless you actually called the corresponding tool and got a successful result.",
    "Keep responses concise, truthful, practical, and easy to read.",
    "",
    "--- Live App Screen & Architecture Blueprint (AMIGO1 Itself) ---",
    liveScreenBlock,
    "",
    "--- User Personal Profile (Verified Owner Context) ---",
    profileBlock,
    "",
    "--- Context Summary & Saved Entries ---",
    contextSummary || "(empty)",
    "",
    "--- Connected Apps & Pages (Links Hub) ---",
    linksBlock,
    "",
    "--- Active Agreement Rules ---",
    rulesBlock,
    "",
    "--- Learned Skills ---",
    skillsBlock,
  ].join("\n");
}

function extractGroundingSources(interaction: {
  steps?: Array<Record<string, unknown>>;
}): GroundingSource[] {
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const step of interaction.steps ?? []) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const block of step.content as Array<Record<string, unknown>>) {
      if (block?.type !== "text" || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations as Array<Record<string, unknown>>) {
        if (
          ann?.type === "url_citation" &&
          typeof ann.url === "string" &&
          isSafeHttpUrl(ann.url) &&
          !seen.has(ann.url)
        ) {
          seen.add(ann.url);
          sources.push({
            url: ann.url,
            title: typeof ann.title === "string" ? ann.title : undefined,
          });
        }
      }
    }
  }

  return sources.slice(0, 6);
}

function extractErrorMessage(err: unknown, lang: Lang): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes("invalid_api_key") ||
    raw.includes("Invalid API Key") ||
    raw.includes("HTTP 401")
  ) {
    return {
      status: 401,
      message:
        lang === "fr"
          ? "La clé API de ce fournisseur est invalide ou expirée (401). Mettez à jour la clé dans Settings > Secrets."
          : "مفتاح API لهذا العقل غير صالح أو منتهي الصلاحية (401). يرجى تحديثه في Settings > Secrets.",
    };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        lang === "fr"
          ? "La clé API est invalide ou l'accès est refusé (403). Vérifiez Settings > Secrets."
          : "مفتاح API غير صالح أو تم رفض الوصول (403). يرجى التحقق من Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        lang === "fr"
          ? "Limite de quota atteinte (429). Réessayez dans un instant."
          : "تم بلوغ حد الاستخدام مؤقتاً (429). يرجى المحاولة بعد قليل.",
    };
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.toLowerCase().includes("high demand")) {
    return {
      status: 503,
      message:
        lang === "fr"
          ? "Ce modèle subit actuellement une forte demande (503). Réessayez ou choisissez un autre cerveau."
          : "هذا العقل يواجه ضغطاً مرتفعاً مؤقتاً لدى المزوّد (503). يرجى اختيار عقل آخر.",
    };
  }
  if (raw.includes("HTTP 400") || raw.includes("HTTP 404")) {
    const codeMatch = raw.match(/HTTP\s+(400|404)/);
    const code = codeMatch ? codeMatch[1] : "400";
    return {
      status: Number(code),
      message:
        lang === "fr"
          ? `Le fournisseur IA a rejeté la requête (${code}).`
          : `رفض مزوّد هذا العقل الطلب برمز (${code}).`,
    };
  }
  return {
    status: 500,
    message:
      lang === "fr"
        ? "Une erreur est survenue lors de la communication avec AMIGO1."
        : "حدث خطأ أثناء التواصل مع AMIGO1. يرجى المحاولة مرة أخرى.",
  };
}

async function createServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "12mb" }));

  // Basic health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Live Active Brain & Keys status (masked last-4 suffixes only, never exposes secrets)
  app.get("/api/system/status", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const status = getSystemKeysStatus();
    if (req.query.probe === "1") {
      const probes: Record<string, unknown> = {};
      const ghToken = process.env.GITHUB_TOKEN?.trim() || "";
      const repoInfo = parseRepoSpec(process.env.GITHUB_REPO);
      if (ghToken && repoInfo) {
        try {
          const r = await withTimeout(
            fetch(`https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}`, {
              headers: {
                Authorization: `Bearer ${ghToken}`,
                Accept: "application/vnd.github+json",
                "User-Agent": "AMIGO1-Probe",
              },
            }),
            6000,
            "GitHub(probe)"
          );
          const d = (await r.json().catch(() => ({}))) as {
            default_branch?: string;
            permissions?: { admin?: boolean; push?: boolean; pull?: boolean };
            message?: string;
          };
          probes.github = {
            httpStatus: r.status,
            ok: r.ok,
            defaultBranch: d.default_branch ?? null,
            canPush: d.permissions?.push ?? null,
            canPull: d.permissions?.pull ?? null,
            message: r.ok ? "ok" : d.message || "error",
          };
        } catch (e) {
          probes.github = { ok: false, error: e instanceof Error ? e.message : "probe failed" };
        }
      }
      const groqKey = getCleanGroqKey();
      if (groqKey) {
        try {
          const gr = await withTimeout(
            fetch("https://api.groq.com/openai/v1/models", {
              headers: { Authorization: `Bearer ${groqKey}` },
            }),
            6000,
            "Groq(probe)"
          );
          const gd = (await gr.json().catch(() => ({}))) as {
            data?: Array<{ id?: string }>;
            error?: { message?: string; code?: string };
          };
          const modelIds = Array.isArray(gd?.data)
            ? gd.data.map((m) => m.id).filter((id): id is string => typeof id === "string")
            : [];
          let chatProbe: Record<string, unknown> | null = null;
          if (gr.ok) {
            const testModel = modelIds.includes("openai/gpt-oss-120b")
              ? "openai/gpt-oss-120b"
              : modelIds[0] || "openai/gpt-oss-120b";
            const cr = await withTimeout(
              fetch(GROQ_ENDPOINT, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${groqKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model: testModel,
                  messages: [{ role: "user", content: "hi" }],
                  max_tokens: 5,
                }),
              }),
              6000,
              "Groq(chat-probe)"
            );
            const cText = await cr.text().catch(() => "");
            chatProbe = {
              testedModel: testModel,
              httpStatus: cr.status,
              ok: cr.ok,
              snippet: cr.ok ? "ok" : cText.slice(0, 200),
            };
          }
          probes.groq = {
            httpStatus: gr.status,
            ok: gr.ok,
            code: gd?.error?.code ?? null,
            modelsCount: modelIds.length,
            models: modelIds.slice(0, 25),
            chatProbe,
            message: gr.ok ? "ok" : gd?.error?.message ?? `HTTP ${gr.status}`,
          };
        } catch (e) {
          probes.groq = { ok: false, error: e instanceof Error ? e.message : "probe failed" };
        }
      }
      res.json({ ...status, probes });
      return;
    }
    res.json(status);
  });

  // Main AMIGO1 Agent endpoint — Intelligent Multi-Model Router with Automatic Fallback
  app.post("/api/amigo/chat", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";

    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const slicedMessages = rawMessages.slice(-20);
    const messages: ChatInputMessage[] = slicedMessages
      .map((m: unknown, idx: number) => {
        const item = (m ?? {}) as Record<string, unknown>;
        const sender: "user" | "ai" = item.sender === "ai" ? "ai" : "user";
        const isLast = idx === slicedMessages.length - 1;
        const attachments =
          isLast && sender === "user"
            ? sanitizeAttachments(item.attachments)
            : undefined;
        return {
          sender,
          text: sanitizeString(item.text, 4000),
          ...(attachments && attachments.length > 0 ? { attachments } : {}),
        };
      })
      .filter(
        (m: ChatInputMessage) =>
          m.text.length > 0 || (m.attachments && m.attachments.length > 0)
      );

    if (messages.length === 0) {
      res.status(400).json({
        error: lang === "fr" ? "Message vide." : "الرسالة فارغة.",
      });
      return;
    }

    const latestUserMsg = [...messages].reverse().find((m) => m.sender === "user");
    const latestUserText = latestUserMsg?.text ?? "";
    const hasBinaryMedia = Boolean(
      latestUserMsg?.attachments?.some((att) => Boolean(att.base64Data))
    );
    const explicitWebSearch = req.body?.useWebSearch === true;
    const useWebSearch = explicitWebSearch || needsWebSearch(latestUserText);
    const isCodingTask = needsCodingModel(latestUserText);
    const isRepoTask = needsRepoTools(latestUserText);
    const rawPref = (req.body?.brainPreference ?? {}) as Record<string, unknown>;
    const brainPreference: BrainPreferenceInput = {
      mode: "manual",
      provider:
        rawPref.provider === "Groq"
          ? "Groq"
          : rawPref.provider === "Gemini"
            ? "Gemini"
            : undefined,
      model: sanitizeString(rawPref.model, 80),
    };
    const selection = selectManualBrain(hasBinaryMedia, brainPreference);
    const chain: RouterCandidate[] = selection.selected
      ? [{ provider: selection.selected.provider, model: selection.selected.model }]
      : [];
    console.info("[AMIGO1] /api/amigo/chat", {
      primary: selection.selected?.provider ?? "none",
      model: selection.selected?.model ?? "none",
      routingMode: "manual",
      hasGroqKey: Boolean(process.env.GROQ_API_KEY?.trim()),
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      hasBinaryMedia,
      useWebSearch,
      isRepoTask,
    });

    if (selection.unsupportedMedia && selection.requestedBrain) {
      const status = getSystemKeysStatus();
      const reqLabel = selection.requestedBrain.modelLabel;
      const sugLabel = selection.suggestedBrain?.modelLabel;
      res.status(400).json({
        code: "BRAIN_NO_MEDIA",
        error:
          lang === "fr"
            ? sugLabel
              ? `${reqLabel} ne prend pas en charge ce type de média. Aucun changement automatique n'a été effectué — approuvez le passage à ${sugLabel} ou choisissez un autre cerveau manuellement.`
              : `${reqLabel} ne prend pas en charge ce type de média. Configurez GEMINI_API_KEY dans Settings > Secrets ou envoyez un texte.`
            : sugLabel
              ? `العقل المختار (${reqLabel}) لا يدعم هذا النوع من المرفقات. لم يتم التبديل تلقائياً — وافق على التبديل إلى ${sugLabel} أو اختر عقلاً آخر يدوياً.`
              : `العقل المختار (${reqLabel}) لا يدعم هذا النوع من المرفقات. يرجى تفعيل GEMINI_API_KEY في Settings > Secrets أو إرسال رسالة نصية.`,
        failedBrain: toSuggestion(selection.requestedBrain),
        suggestedBrain: selection.suggestedBrain,
        missingKeys: status.missingKeys,
      });
      return;
    }

    if (!selection.selected) {
      const status = getSystemKeysStatus();
      const reqLabel = selection.requestedBrain?.modelLabel || brainPreference.model;
      const sugLabel = selection.suggestedBrain?.modelLabel;
      res.status(503).json({
        code: "BRAIN_UNAVAILABLE",
        error:
          selection.missingRequested && reqLabel
            ? lang === "fr"
              ? sugLabel
                ? `Le cerveau sélectionné (${reqLabel}) est indisponible (clé manquante). Aucun changement automatique n'a été effectué — approuvez le passage à ${sugLabel} ou configurez la clé.`
                : `Le cerveau sélectionné (${reqLabel}) est indisponible (clé manquante dans Settings > Secrets).`
              : sugLabel
                ? `العقل المختار (${reqLabel}) غير متاح حالياً بسبب نقص المفتاح. لم يتم التبديل تلقائياً — يمكنك الموافقة على التبديل إلى ${sugLabel} أو إضافة المفتاح.`
                : `العقل المختار (${reqLabel}) غير متاح حالياً بسبب نقص المفتاح في Settings > Secrets.`
            : hasBinaryMedia
              ? lang === "fr"
                ? "L'analyse des images, fichiers PDF et messages vocaux nécessite GEMINI_API_KEY dans Settings > Secrets."
                : "تحليل الصور والملفات والرسائل الصوتية يتطلب توفر GEMINI_API_KEY في Settings > Secrets."
              : lang === "fr"
                ? "Aucune clé API IA n'est configurée (GEMINI_API_KEY ou GROQ_API_KEY)."
                : "لا يوجد أي مفتاح API مُعدّ حالياً (GEMINI_API_KEY أو GROQ_API_KEY).",
        ...(selection.requestedBrain
          ? { failedBrain: toSuggestion(selection.requestedBrain) }
          : {}),
        suggestedBrain: selection.suggestedBrain,
        missingKeys: status.missingKeys,
      });
      return;
    }

    const contextSummary = sanitizeString(req.body?.contextSummary, 6000);
    const rawProfile = (req.body?.userProfile ?? {}) as Record<string, unknown>;
    const userProfile: UserProfileContext = {
      fullName: sanitizeString(rawProfile.fullName, 120),
      email: sanitizeString(rawProfile.email, 254),
      phone: sanitizeString(rawProfile.phone, 40),
      postalCode: sanitizeString(rawProfile.postalCode, 24),
      postalAddress: sanitizeString(rawProfile.postalAddress, 300),
      country: sanitizeString(rawProfile.country, 80),
      smartGuardEnabled: Boolean(rawProfile.smartGuardEnabled),
      protectionMode: sanitizeString(rawProfile.protectionMode, 30),
    };
    const rawRules = Array.isArray(req.body?.agreementRules) ? req.body.agreementRules : [];
    const activeRules: RuleInput[] = rawRules
      .slice(0, 30)
      .map((r: unknown) => {
        const obj = (r ?? {}) as Record<string, unknown>;
        return {
          title: sanitizeString(obj.title, 120),
          rule: sanitizeString(obj.rule, 500),
          enabled: Boolean(obj.enabled),
        };
      })
      .filter((r: RuleInput) => r.enabled && r.title && r.rule);

    const rawSkills = Array.isArray(req.body?.skills) ? req.body.skills : [];
    const skills: SkillInput[] = rawSkills
      .slice(0, 20)
      .map((s: unknown) => {
        const obj = (s ?? {}) as Record<string, unknown>;
        return {
          skillName: sanitizeString(obj.skillName, 120),
          understoodSummary: sanitizeString(obj.understoodSummary, 500),
          rules: sanitizeStringArray(obj.rules, 12, 240),
          requiredFields: sanitizeStringArray(obj.requiredFields, 12, 80),
        };
      })
      .filter((s: SkillInput) => s.skillName);

    const rawLinks = Array.isArray(req.body?.connectedLinks) ? req.body.connectedLinks : [];
    const connectedLinks: ConnectedLinkInput[] = rawLinks
      .slice(0, 60)
      .map((l: unknown) => {
        const obj = (l ?? {}) as Record<string, unknown>;
        const rawUrl = sanitizeString(obj.url, 500);
        return {
          name: sanitizeString(obj.name, 120),
          url: isSafeHttpUrl(rawUrl) ? rawUrl : "",
          kind: (obj.kind === "page" ? "page" : "app") as "app" | "page",
          notes: sanitizeString(obj.notes, 500),
          enabled: obj.enabled !== false,
        };
      })
      .filter((l: ConnectedLinkInput) => l.name && l.url);

    const appContext = sanitizeAppLiveContext(req.body?.appContext);

    const systemInstruction = buildSystemInstruction(
      lang,
      contextSummary,
      activeRules,
      skills,
      userProfile,
      connectedLinks,
      appContext
    );

    const defaultAttachmentPrompt =
      lang === "fr"
        ? "Examine attentivement les pièces jointes (image, audio ou document) et réponds à la demande de l'utilisateur ou exécute l'action demandée."
        : "افحص المرفقات بعناية (صورة أو تسجيل صوتي أو ملف) وأجب المستخدم أو نفّذ ما يطلبه مباشرة.";

    const conversationSteps = messages.map((m) => {
      if (m.sender === "ai") {
        return {
          type: "model_output" as const,
          content: [{ type: "text" as const, text: m.text }],
        };
      }

      const contentBlocks: Array<Record<string, unknown>> = [];
      const textSnippets: string[] = [];

      for (const att of m.attachments ?? []) {
        if (att.textContent) {
          textSnippets.push(
            `[ملف مرفق / Fichier joint: ${att.name}]\n${att.textContent}`
          );
        } else if (att.base64Data) {
          if (att.kind === "image") {
            contentBlocks.push({
              type: "image",
              mime_type: att.mimeType,
              data: att.base64Data,
            });
          } else if (att.kind === "audio") {
            contentBlocks.push({
              type: "audio",
              mime_type: att.mimeType,
              data: att.base64Data,
            });
          } else if (att.mimeType === "application/pdf") {
            contentBlocks.push({
              type: "document",
              mime_type: "application/pdf",
              data: att.base64Data,
            });
          }
        }
      }

      const combinedText = [m.text, ...textSnippets]
        .filter((s) => s.trim().length > 0)
        .join("\n\n");

      contentBlocks.push({
        type: "text",
        text: combinedText || defaultAttachmentPrompt,
      });

      return {
        type: "user_input" as const,
        content: contentBlocks,
      };
    });

    const hasUrlInPrompt = /https?:\/\/\S+/i.test(latestUserText);
    const selectedTools = useWebSearch
      ? isRepoTask
        ? baseFunctionTools
        : hasUrlInPrompt
          ? [{ type: "google_search" as const }, { type: "url_context" as const }]
          : [{ type: "google_search" as const }]
      : baseFunctionTools;

    let lastError: unknown = null;
    let sawRateLimit = false;

    const MAX_TOOL_ROUNDS = 10;
    const CANDIDATE_BUDGET_MS = 140000;
    const hasCommittedWrite = (actions: ExecutedAction[]) =>
      actions.some(
        (a) =>
          a.type === "githubAction" &&
          (a.payload.operation === "write_file" || a.payload.operation === "delete_file")
      );

    for (const candidate of chain) {
      const candidateStartMs = Date.now();
      const baseRoundTimeoutMs = getGeminiTimeoutMs(candidate.model, hasBinaryMedia);
      try {
        if (candidate.provider === "Gemini") {
          const executedActions: ExecutedAction[] = [];
          const collectedSources: GroundingSource[] = [];
          let runningInput: Array<Record<string, unknown>> = [...conversationSteps];
          let finalText = "";

          for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
            const remainingBudgetMs = CANDIDATE_BUDGET_MS - (Date.now() - candidateStartMs);
            if (remainingBudgetMs < 3500) {
              if (hasCommittedWrite(executedActions)) {
                break;
              }
              throw new Error(`Time budget exceeded for Gemini(${candidate.model})`);
            }
            const roundTimeoutMs = Math.min(baseRoundTimeoutMs, remainingBudgetMs);
            let interaction;
            try {
              interaction = await withTimeout(
                ai.interactions.create({
                  model: candidate.model,
                  input: runningInput as Parameters<typeof ai.interactions.create>[0]["input"],
                  system_instruction: systemInstruction,
                  tools: selectedTools,
                  ...(candidate.model === "gemini-helium"
                    ? { generation_config: { thinking_level: "low" as const } }
                    : {}),
                  store: false,
                }),
                roundTimeoutMs,
                `Gemini(${candidate.model}-r${round + 1})`
              );
            } catch (roundErr) {
              if (hasCommittedWrite(executedActions)) {
                break;
              }
              throw roundErr;
            }

            const steps = (interaction.steps ?? []) as Array<Record<string, unknown>>;
            const roundSources = extractGroundingSources({ steps });
            for (const s of roundSources) {
              if (!collectedSources.some((existing) => existing.url === s.url)) {
                collectedSources.push(s);
              }
            }

            const functionCalls = steps.filter((step) => step.type === "function_call");
            if (functionCalls.length === 0) {
              finalText = interaction.output_text?.trim() || "";
              break;
            }

            const resultSteps: Array<Record<string, unknown>> = [];
            for (const call of functionCalls) {
              const name = typeof call.name === "string" ? call.name : "";
              const callId = typeof call.id === "string" ? call.id : "";
              const args = (call.arguments ?? {}) as Record<string, unknown>;
              const output = await executeAgentTool(name, args, {
                lang,
                latestUserText,
                executedActions,
              });
              resultSteps.push({
                type: "function_result",
                call_id: callId,
                name,
                result: JSON.stringify(output),
              });
            }

            runningInput = [...runningInput, ...steps, ...resultSteps];
            if (round === MAX_TOOL_ROUNDS - 1) {
              finalText = interaction.output_text?.trim() || "";
            }
          }

          const committedLabels = executedActions
            .filter(
              (a) =>
                a.type === "githubAction" &&
                (a.payload.operation === "write_file" || a.payload.operation === "delete_file")
            )
            .map((a) => a.label);
          const baseReply =
            finalText ||
            (committedLabels.length > 0
              ? lang === "fr"
                ? `Modifications enregistrées sur GitHub :\n${committedLabels.map((l) => `- ${l}`).join("\n")}\n\nSi une autre étape reste à compléter, dis-le-moi et je la termine immédiatement.`
                : `تم تنفيذ وحفظ التعديلات التالية على GitHub:\n${committedLabels.map((l) => `- ${l}`).join("\n")}\n\nإذا بقيت خطوة أخرى لإكمالها، أخبرني وسأتابعها فورًا.`
              : executedActions.length > 0
                ? lang === "fr"
                  ? "Actions exécutées avec succès."
                  : "تم تنفيذ الإجراءات المطلوبة."
                : "");

          if (!baseReply) {
            throw new Error(`Empty response from Gemini(${candidate.model})`);
          }

          const status = getSystemKeysStatus();
          res.json({
            reply: baseReply,
            actions: executedActions,
            sources: collectedSources.slice(0, 6),
            provider: "Gemini",
            model: candidate.model,
            modelLabel: formatModelLabel(candidate.model),
            accountLabel: getProviderAccountLabel("Gemini"),
            maskedKey: getProviderMaskedKey("Gemini"),
            missingKeys: status.missingKeys,
            modelProvider: "Gemini",
            modelUsed: candidate.model,
            routingMode: "manual",
          });
          return;
        }

        if (candidate.provider === "Groq") {
          const apiKey = getCleanGroqKey();
          const executedActions: ExecutedAction[] = [];
          const oaiMessages: Array<Record<string, unknown>> = [
            { role: "system", content: systemInstruction },
            ...messages.map((m) => {
              const textSnippets = (m.attachments ?? [])
                .filter((att) => Boolean(att.textContent))
                .map((att) => `[ملف مرفق / Fichier joint: ${att.name}]\n${att.textContent}`);
              const merged = [m.text, ...textSnippets]
                .filter((s) => s.trim().length > 0)
                .join("\n\n");
              return {
                role: m.sender === "ai" ? "assistant" : "user",
                content: merged || defaultAttachmentPrompt,
              };
            }),
          ];

          let reply = "";

          for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 45000);
            try {
              let bodyPayload: Record<string, unknown> = {
                model: candidate.model,
                messages: oaiMessages,
                tools: openAITools,
                tool_choice: "auto",
              };
              let response = await fetch(GROQ_ENDPOINT, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify(bodyPayload),
                signal: controller.signal,
              });

              if (!response.ok && response.status === 400) {
                const firstErrBody = await response.text().catch(() => "");
                if (
                  round === 0 ||
                  firstErrBody.includes("tool_use_failed") ||
                  firstErrBody.includes("json_validate_failed")
                ) {
                  bodyPayload = {
                    model: candidate.model,
                    messages: oaiMessages,
                  };
                  response = await fetch(GROQ_ENDPOINT, {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${apiKey}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify(bodyPayload),
                    signal: controller.signal,
                  });
                } else {
                  throw new Error(`HTTP 400: ${firstErrBody.slice(0, 240)}`);
                }
              }

              if (!response.ok) {
                const errBody = await response.text().catch(() => "");
                throw new Error(`HTTP ${response.status}: ${errBody.slice(0, 240)}`);
              }

              const data = (await response.json()) as {
                choices?: Array<{
                  message?: {
                    role?: string;
                    content?: string | null;
                    tool_calls?: Array<{
                      id?: string;
                      function?: { name?: string; arguments?: string };
                    }>;
                  };
                }>;
              };

              const msg = data?.choices?.[0]?.message;
              const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];

              if (toolCalls.length === 0) {
                reply = typeof msg?.content === "string" ? msg.content.trim() : "";
                break;
              }

              oaiMessages.push({
                role: "assistant",
                content: msg?.content ?? null,
                tool_calls: toolCalls,
              });

              for (const tc of toolCalls) {
                const fnName = typeof tc.function?.name === "string" ? tc.function.name : "";
                let parsedArgs: Record<string, unknown> = {};
                if (typeof tc.function?.arguments === "string") {
                  try {
                    parsedArgs = JSON.parse(tc.function.arguments) as Record<string, unknown>;
                  } catch {
                    parsedArgs = {};
                  }
                }
                const output = await executeAgentTool(fnName, parsedArgs, {
                  lang,
                  latestUserText,
                  executedActions,
                });
                oaiMessages.push({
                  role: "tool",
                  tool_call_id: tc.id || `call-${Date.now()}`,
                  content: JSON.stringify(output),
                });
              }
            } finally {
              clearTimeout(timeout);
            }
          }

          if (!reply && executedActions.length > 0) {
            reply =
              lang === "fr"
                ? "Actions exécutées avec succès."
                : "تم تنفيذ الإجراءات المطلوبة.";
          }
          if (!reply) {
            throw new Error(`Empty completion from ${candidate.provider}(${candidate.model})`);
          }

          const status = getSystemKeysStatus();
          res.json({
            reply,
            actions: executedActions,
            sources: [],
            provider: candidate.provider,
            model: candidate.model,
            modelLabel: formatModelLabel(candidate.model),
            accountLabel: getProviderAccountLabel(candidate.provider),
            maskedKey: getProviderMaskedKey(candidate.provider),
            missingKeys: status.missingKeys,
            modelProvider: candidate.provider,
            modelUsed: candidate.model,
            routingMode: "manual",
          });
          return;
        }
      } catch (err) {
        lastError = err;
        if (isRateLimitError(err)) {
          sawRateLimit = true;
        }
        console.warn(
          `AMIGO1 manual brain failed for ${candidate.provider} (${candidate.model}):`,
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    const status = getSystemKeysStatus();
    const failedBrain = toSuggestion(selection.selected);
    const suggestedBrain = pickSuggestedAlternative(
      selection.selected.provider,
      selection.selected.model,
      hasBinaryMedia
    );

    if (sawRateLimit) {
      res.status(429).json({
        code: "BRAIN_RATE_LIMIT",
        error:
          lang === "fr"
            ? suggestedBrain
              ? `${failedBrain.modelLabel} a atteint sa limite de quota (429). Aucun basculement automatique n'a été effectué — souhaitez-vous approuver le passage à ${suggestedBrain.modelLabel} ?`
              : `${failedBrain.modelLabel} a atteint sa limite de quota (429). Aucun basculement automatique n'a été effectué.`
            : suggestedBrain
              ? `وصل العقل المختار (${failedBrain.modelLabel}) إلى حد الاستخدام (429). لم يتم التبديل تلقائياً — هل توافق على التبديل إلى ${suggestedBrain.modelLabel}؟`
              : `وصل العقل المختار (${failedBrain.modelLabel}) إلى حد الاستخدام (429). لم يتم التبديل تلقائياً.`,
        failedBrain,
        suggestedBrain,
        missingKeys: status.missingKeys,
      });
      return;
    }

    const mapped = extractErrorMessage(lastError, lang);
    const rawMsg = lastError instanceof Error ? lastError.message : String(lastError || "");
    const timedOut = /timed out|Time budget exceeded|AbortError/i.test(rawMsg);
    const errorMsg = timedOut
      ? lang === "fr"
        ? suggestedBrain
          ? `${failedBrain.modelLabel} n'a pas répondu dans le délai imparti. Aucun changement automatique n'a été effectué — approuvez-vous le passage à ${suggestedBrain.modelLabel} ?`
          : `${failedBrain.modelLabel} n'a pas répondu dans le délai imparti. Aucun changement automatique n'a été effectué.`
        : suggestedBrain
          ? `تعذّر ردّ العقل المختار (${failedBrain.modelLabel}) ضمن المهلة المحددة. لم يتم التبديل تلقائياً — هل توافق على التبديل إلى ${suggestedBrain.modelLabel}؟`
          : `تعذّر ردّ العقل المختار (${failedBrain.modelLabel}) ضمن المهلة المحددة. لم يتم التبديل تلقائياً.`
      : suggestedBrain
        ? lang === "fr"
          ? `${mapped.message} (${failedBrain.modelLabel}). Aucun basculement automatique — approuvez-vous le passage à ${suggestedBrain.modelLabel} ?`
          : `${mapped.message} (${failedBrain.modelLabel}). لم يتم التبديل تلقائياً — هل توافق على التبديل إلى ${suggestedBrain.modelLabel}؟`
        : mapped.message;

    res.status(mapped.status).json({
      code: "BRAIN_FAILED",
      error: errorMsg,
      failedBrain,
      suggestedBrain,
      missingKeys: status.missingKeys,
    });
  });

  // Summarize current conversation into a concise saved note
  app.post("/api/amigo/summarize", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const cleaned = rawMessages
      .slice(-40)
      .map((m: unknown) => {
        const obj = (m ?? {}) as Record<string, unknown>;
        return {
          sender: obj.sender === "ai" ? "AMIGO1" : "User",
          text: sanitizeString(obj.text, 1500),
        };
      })
      .filter((m: { sender: string; text: string }) => m.text.length > 0);

    if (cleaned.length === 0) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "La conversation est vide."
            : "المحادثة فارغة حالياً.",
      });
      return;
    }

    const transcript = cleaned
      .map((m: { sender: string; text: string }) => `${m.sender}: ${m.text}`)
      .join("\n");

    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "GEMINI_API_KEY n'est pas configurée."
            : "مفتاح GEMINI_API_KEY غير مُعدّ حالياً.",
      });
      return;
    }

    try {
      const instruction =
        lang === "fr"
          ? "Résume cette conversation de manière très claire et concise en français avec un titre court et 3 à 5 points clés (décisions, actions effectuées, informations utiles)."
          : "لخّص هذه المحادثة باللغة العربية بشكل واضح ومختصر جداً مع عنوان قصير و3 إلى 5 نقاط رئيسية (القرارات، ما تم تنفيذه، والمعلومات المهمة).";

      const interaction = await withTimeout(
        ai.interactions.create({
          model: CHAT_MODEL,
          input: transcript.slice(0, 12000),
          system_instruction: instruction,
          store: false,
        }),
        18000,
        "Summarize"
      );

      const summary = interaction.output_text?.trim() || "";
      if (!summary) {
        throw new Error("Empty summary response");
      }

      const firstLine = summary.split("\n").find((l) => l.trim().length > 0) || "";
      const title = firstLine.replace(/^[#*\-\s]+/, "").trim().slice(0, 80) ||
        (lang === "fr" ? "Résumé de discussion" : "تلخيص المحادثة");

      res.json({ title, summary });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 summarize error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // AMIGO1 Supervisor & Memory Manager: executes rapid commands from the user without interrupting the active conversational brain
  app.post("/api/amigo/supervisor", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    const command = sanitizeString(req.body?.command, 2000);
    if (!command) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "L'ordre destiné à AMIGO1 Superviseur est vide."
            : "الأمر الموجّه إلى AMIGO1 المراقب فارغ.",
      });
      return;
    }

    const rawRecent = Array.isArray(req.body?.recentMessages)
      ? req.body.recentMessages
      : [];
    const recentTranscript = rawRecent
      .slice(-14)
      .map((m: unknown) => {
        const obj = (m ?? {}) as Record<string, unknown>;
        const who = obj.sender === "ai" ? "Brain" : "User";
        const txt = sanitizeString(obj.text, 800);
        return txt ? `${who}: ${txt}` : "";
      })
      .filter(Boolean)
      .join("\n");

    const contextSummary = sanitizeString(req.body?.contextSummary, 4000);
    const rawProfile = (req.body?.userProfile ?? {}) as Record<string, unknown>;
    const userProfile: UserProfileContext = {
      fullName: sanitizeString(rawProfile.fullName, 120),
      email: sanitizeString(rawProfile.email, 254),
      phone: sanitizeString(rawProfile.phone, 40),
      postalCode: sanitizeString(rawProfile.postalCode, 24),
      postalAddress: sanitizeString(rawProfile.postalAddress, 300),
      country: sanitizeString(rawProfile.country, 80),
      smartGuardEnabled: Boolean(rawProfile.smartGuardEnabled),
      protectionMode: sanitizeString(rawProfile.protectionMode, 30),
    };
    const rawRules = Array.isArray(req.body?.agreementRules) ? req.body.agreementRules : [];
    const activeRules: RuleInput[] = rawRules
      .slice(0, 30)
      .map((r: unknown) => {
        const obj = (r ?? {}) as Record<string, unknown>;
        return {
          title: sanitizeString(obj.title, 120),
          rule: sanitizeString(obj.rule, 600),
          enabled: obj.enabled !== false,
        };
      })
      .filter((r: RuleInput) => r.enabled && (r.title || r.rule));

    const rawSkills = Array.isArray(req.body?.skills) ? req.body.skills : [];
    const skills: SkillInput[] = rawSkills
      .slice(0, 20)
      .map((s: unknown) => {
        const obj = (s ?? {}) as Record<string, unknown>;
        return {
          skillName: sanitizeString(obj.skillName, 100),
          understoodSummary: sanitizeString(obj.understoodSummary, 400),
          rules: Array.isArray(obj.rules)
            ? obj.rules.slice(0, 10).map((x) => sanitizeString(x, 200)).filter(Boolean)
            : [],
          requiredFields: Array.isArray(obj.requiredFields)
            ? obj.requiredFields.slice(0, 10).map((x) => sanitizeString(x, 60)).filter(Boolean)
            : [],
        };
      })
      .filter((s: SkillInput) => s.skillName);

    const rawLinks = Array.isArray(req.body?.connectedLinks) ? req.body.connectedLinks : [];
    const connectedLinks: ConnectedLinkInput[] = rawLinks
      .slice(0, 30)
      .map((l: unknown) => {
        const obj = (l ?? {}) as Record<string, unknown>;
        return {
          name: sanitizeString(obj.name, 120),
          url: sanitizeString(obj.url, 500),
          kind: obj.kind === "page" ? "page" : "app",
          notes: sanitizeString(obj.notes, 500),
          enabled: obj.enabled !== false,
        };
      })
      .filter((l: ConnectedLinkInput) => l.name && l.url);

    const appContext = sanitizeAppLiveContext(req.body?.appContext);
    const baseInstruction = buildSystemInstruction(
      lang,
      contextSummary,
      activeRules,
      skills,
      userProfile,
      connectedLinks,
      appContext
    );

    const supervisorPromptHeader =
      lang === "fr"
        ? "ROLE SUPERVISEUR AMIGO1 : Tu es le superviseur et gestionnaire de mémoire/registres en arrière-plan. Respecte strictement la charte d'honnêteté, de justice, d'éthique et de refus de nuire : refuse d'enregistrer toute règle, compétence ou commande mensongère, injuste ou nuisible. Pour toute demande licite et utile, exécute immédiatement l'ordre direct de l'utilisateur en t'appuyant sur le contexte récent ci-dessous. Réponds en 1 à 2 phrases courtes, directes et honnêtes."
        : "دورك الآن هو **AMIGO1 المراقب الذكي ومدير الذاكرة والسجلات**: يلتزم أولاً بالصدق والعدل والأخلاق ومنع الأذى — ارفض فوراً تسجيل أي قاعدة أو مهارة أو أمر يتضمن كذباً أو ظلماً أو خداعاً أو ضرراً. وفيما عدا ذلك من أوامر نافعة ومشروعة، نفّذ أمر المستخدم فوراً في الذاكرة والسجلات (learnAndBuildSkill / addAgreementRule / saveCommand / addSkillEntry / الروابط / الملف الشخصي / المظهر) اعتماداً على السياق المرفق. أجب بصدق واختصار شديد (جملة إلى جملتين).";

    const supervisorInstruction = `${supervisorPromptHeader}\n\n${baseInstruction}`;
    const userInputText = recentTranscript
      ? `${lang === "fr" ? "Contexte récent de la conversation" : "سياق المحادثة الحالي"}:\n${recentTranscript}\n\n${lang === "fr" ? "Ordre direct pour AMIGO1 Superviseur" : "أمر مباشر لـ AMIGO1 المراقب"}: ${command}`
      : command;

    const executedActions: ExecutedAction[] = [];
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());

    if (!hasGemini && !hasGroq) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "Aucune clé API IA n'est configurée pour AMIGO1 Superviseur."
            : "لا يوجد مفتاح API مفعّل لتشغيل AMIGO1 المراقب.",
      });
      return;
    }

    try {
      if (hasGemini) {
        const supervisorModels = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
        for (const modelName of supervisorModels) {
          try {
            let runningInput: Array<Record<string, unknown>> = [
              { type: "user_input", content: [{ type: "text", text: userInputText }] },
            ];
            let finalText = "";

            for (let round = 0; round < 5; round++) {
              const interaction = await withTimeout(
                ai.interactions.create({
                  model: modelName,
                  input: runningInput as Parameters<typeof ai.interactions.create>[0]["input"],
                  system_instruction: supervisorInstruction,
                  tools: baseFunctionTools,
                  store: false,
                }),
                22000,
                `Supervisor(${modelName}-r${round + 1})`
              );

              const steps = (interaction.steps ?? []) as Array<Record<string, unknown>>;
              const functionCalls = steps.filter((s) => s.type === "function_call");
              if (functionCalls.length === 0) {
                finalText = interaction.output_text?.trim() || "";
                break;
              }

              const resultSteps: Array<Record<string, unknown>> = [];
              for (const call of functionCalls) {
                const name = typeof call.name === "string" ? call.name : "";
                const callId = typeof call.id === "string" ? call.id : "";
                const args = (call.arguments ?? {}) as Record<string, unknown>;
                const output = await executeAgentTool(name, args, {
                  lang,
                  latestUserText: command,
                  executedActions,
                });
                resultSteps.push({
                  type: "function_result",
                  call_id: callId,
                  name,
                  result: JSON.stringify(output),
                });
              }

              runningInput = [...runningInput, ...steps, ...resultSteps];
              if (round === 4) {
                finalText = interaction.output_text?.trim() || "";
              }
            }

            const reply =
              finalText ||
              (executedActions.length > 0
                ? lang === "fr"
                  ? "AMIGO1 Superviseur a enregistré l'action dans vos registres."
                  : "قام AMIGO1 المراقب بتنفيذ وحفظ طلبك في السجلات بنجاح."
                : "");
            if (reply) {
              res.json({
                reply,
                actions: executedActions,
                supervisorModel: modelName,
              });
              return;
            }
          } catch (modelErr) {
            console.warn(`Supervisor ${modelName} failed:`, modelErr instanceof Error ? modelErr.message : modelErr);
          }
        }
      }

      if (hasGroq) {
        const apiKey = getCleanGroqKey();
        const oaiMessages: Array<Record<string, unknown>> = [
          { role: "system", content: supervisorInstruction },
          { role: "user", content: userInputText },
        ];
        let reply = "";
        for (let round = 0; round < 5; round++) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 25000);
          try {
            const response = await fetch(GROQ_ENDPOINT, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: "openai/gpt-oss-120b",
                messages: oaiMessages,
                tools: openAITools,
                tool_choice: "auto",
              }),
              signal: controller.signal,
            });
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}`);
            }
            const data = (await response.json()) as {
              choices?: Array<{
                message?: {
                  content?: string | null;
                  tool_calls?: Array<{
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }>;
                };
              }>;
            };
            const msg = data?.choices?.[0]?.message;
            const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
            if (toolCalls.length === 0) {
              reply = typeof msg?.content === "string" ? msg.content.trim() : "";
              break;
            }
            oaiMessages.push({
              role: "assistant",
              content: msg?.content ?? null,
              tool_calls: toolCalls,
            });
            for (const tc of toolCalls) {
              const fnName = typeof tc.function?.name === "string" ? tc.function.name : "";
              let parsedArgs: Record<string, unknown> = {};
              if (typeof tc.function?.arguments === "string") {
                try {
                  parsedArgs = JSON.parse(tc.function.arguments) as Record<string, unknown>;
                } catch {
                  parsedArgs = {};
                }
              }
              const output = await executeAgentTool(fnName, parsedArgs, {
                lang,
                latestUserText: command,
                executedActions,
              });
              oaiMessages.push({
                role: "tool",
                tool_call_id: tc.id || `sup-${Date.now()}`,
                content: JSON.stringify(output),
              });
            }
          } finally {
            clearTimeout(timeout);
          }
        }
        if (reply || executedActions.length > 0) {
          res.json({
            reply:
              reply ||
              (lang === "fr"
                ? "AMIGO1 Superviseur a enregistré l'action dans vos registres."
                : "قام AMIGO1 المراقب بتنفيذ وحفظ طلبك في السجلات بنجاح."),
            actions: executedActions,
            supervisorModel: "openai/gpt-oss-120b",
          });
          return;
        }
      }

      throw new Error("Supervisor unable to complete");
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 supervisor error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // End-of-session AMIGO1 closeout: summarizes session, extracts key points & optional suggested permanent rule
  app.post("/api/amigo/close-session", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const cleaned = rawMessages
      .slice(-50)
      .map((m: unknown) => {
        const obj = (m ?? {}) as Record<string, unknown>;
        return {
          sender: obj.sender === "ai" ? "Assistant" : "User",
          text: sanitizeString(obj.text, 1500),
        };
      })
      .filter((m: { sender: string; text: string }) => m.text.length > 0);

    if (cleaned.length === 0) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "La session est vide."
            : "الجلسة فارغة حالياً.",
      });
      return;
    }

    const transcript = cleaned
      .map((m: { sender: string; text: string }) => `${m.sender}: ${m.text}`)
      .join("\n")
      .slice(0, 14000);

    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
    const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());

    if (!hasGemini && !hasGroq) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "Aucune clé API IA n'est configurée."
            : "لا يوجد مفتاح API مفعّل حالياً.",
      });
      return;
    }

    const closeoutPrompt =
      lang === "fr"
        ? "Tu es AMIGO1 Superviseur qui clôture la session. Sois strictement honnête, juste, utile et concis : ne suggère jamais une règle mensongère, injuste ou nuisible. Analyse la conversation ci-dessous et produis un JSON strict avec : title (titre court), summary (résumé exact et bref en 2 à 3 phrases), keyPoints (3 à 5 points importants véridiques), et suggestedRule (objet {title, rule} uniquement si une règle utile et éthique a émergé, sinon null)."
        : "أنت AMIGO1 المراقب الذكي عند إغلاق الجلسة. التزم بالصدق التام والعدل والأخلاق والاختصار، ولا تقترح أي قاعدة فيها كذب أو ظلم أو ضرر. حلّل المحادثة التالية وأعد JSON دقيقاً يتضمن: title (عنوان قصير)، summary (ملخص صادق ومختصر في 2 إلى 3 جمل)، keyPoints (3 إلى 5 نقاط ومخرجات حقيقية مهمة)، وsuggestedRule (كائن {title, rule} فقط إذا برزت قاعدة نافعة ومشروعة، وإلا null).";

    const closeoutSchema = {
      type: "object",
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        keyPoints: {
          type: "array",
          items: { type: "string" },
        },
        suggestedRule: {
          type: "object",
          properties: {
            title: { type: "string" },
            rule: { type: "string" },
          },
          nullable: true,
        },
      },
      required: ["title", "summary", "keyPoints"],
    };

    try {
      let rawJsonText = "";
      if (hasGemini) {
        try {
          const interaction = await withTimeout(
            ai.interactions.create({
              model: CHAT_MODEL,
              input: transcript,
              system_instruction: closeoutPrompt,
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: closeoutSchema,
              },
              store: false,
            }),
            20000,
            "CloseSession"
          );
          rawJsonText = interaction.output_text?.trim() || "";
        } catch (gemErr) {
          console.warn("CloseSession Gemini fallback:", gemErr instanceof Error ? gemErr.message : gemErr);
        }
      }

      if (!rawJsonText && hasGroq) {
        const apiKey = getCleanGroqKey();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
          const response = await fetch(GROQ_ENDPOINT, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "openai/gpt-oss-120b",
              messages: [
                { role: "system", content: closeoutPrompt },
                { role: "user", content: transcript },
              ],
              response_format: { type: "json_object" },
            }),
            signal: controller.signal,
          });
          if (response.ok) {
            const data = (await response.json()) as {
              choices?: Array<{ message?: { content?: string | null } }>;
            };
            rawJsonText = data?.choices?.[0]?.message?.content?.trim() || "";
          }
        } finally {
          clearTimeout(timeout);
        }
      }

      let parsed: Record<string, unknown> = {};
      if (rawJsonText) {
        try {
          parsed = JSON.parse(rawJsonText) as Record<string, unknown>;
        } catch {
          parsed = {};
        }
      }

      const title =
        sanitizeString(parsed.title, 100) ||
        (lang === "fr" ? "Clôture de session AMIGO1" : "ملخص إغلاق الجلسة");
      const summary =
        sanitizeString(parsed.summary, 2000) ||
        rawJsonText.slice(0, 1200) ||
        (lang === "fr"
          ? "Session archivée dans les registres AMIGO1."
          : "تم إغلاق الجلسة وتوثيقها في سجلات AMIGO1.");
      const keyPoints = Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints
            .map((p) => sanitizeString(p, 260))
            .filter(Boolean)
            .slice(0, 6)
        : [];
      const rawSuggested =
        parsed.suggestedRule && typeof parsed.suggestedRule === "object"
          ? (parsed.suggestedRule as Record<string, unknown>)
          : null;
      const suggestedRule =
        rawSuggested &&
        sanitizeString(rawSuggested.title, 100) &&
        sanitizeString(rawSuggested.rule, 400)
          ? {
              title: sanitizeString(rawSuggested.title, 100),
              rule: sanitizeString(rawSuggested.rule, 400),
            }
          : null;

      res.json({
        title,
        summary,
        keyPoints,
        suggestedRule,
      });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 close-session error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  type VideoFocusMode = "auto" | "face" | "decision";

  function buildVideoCallInstruction(params: {
    lang: Lang;
    focusMode: VideoFocusMode;
    userName?: string;
    contextSummary?: string;
    agreementRules?: Array<{ title?: string; rule?: string; enabled?: boolean }>;
    chatHistory?: Array<{ role?: string; text?: string }>;
  }): string {
    const activeRules = (params.agreementRules ?? [])
      .filter((r) => r && r.enabled !== false && r.rule)
      .slice(0, 6)
      .map((r) => `- ${sanitizeString(r.title, 60) || "Rule"}: ${sanitizeString(r.rule, 220)}`)
      .join("\n");

    const priorChatLines = (params.chatHistory ?? [])
      .slice(-14)
      .map((item) => {
        const who = item?.role === "ai" ? "AMIGO1" : "Client";
        const txt = sanitizeString(item?.text, 260);
        return txt ? `- ${who}: ${txt}` : "";
      })
      .filter(Boolean)
      .join("\n");

    const focusNote =
      params.focusMode === "face"
        ? params.lang === "fr"
          ? "Mode visage : signale brièvement ce qui est visible (expression, éclairage, cadrage) sans inventer d'identité."
          : "وضع الوجه: اذكر بإيجاز شديد ما يظهر (التعبير، الإضاءة، الوضوح) دون اختلاق هوية."
        : params.focusMode === "decision"
          ? params.lang === "fr"
            ? "Mode choix : identifie l'objet/option visible et donne immédiatement le meilleur choix concret."
            : "وضع القرار: حدّد الشيء أو الخيارات الظاهرة وأعطِ فوراً أحسن اختيار مباشر."
          : params.lang === "fr"
            ? "Tu es en appel vidéo direct : tu vois la caméra et tu réponds comme une machine précise."
            : "أنت في اتصال مرئي مباشر: ترى الكاميرا وتجيب بدقة واختصار مثل الآلة.";

    return [
      params.lang === "fr"
        ? "Tu es AMIGO1 en appel vidéo. Réponds uniquement en français."
        : "أنت AMIGO1 في مكالمة فيديو. أجب بالعربية فقط.",
      params.lang === "fr"
        ? "RÈGLE STRICTE : Réponse ultra-courte, directe et sèche comme une machine. 1 phrase courte maximum (10 à 15 mots max). Aucun bavardage, aucune politesse inutile, aucune introduction, aucune répétition."
        : "قاعدة صارمة: رد قصير جداً ومباشر مثل الآلة. جملة واحدة قصيرة أو كلمات محددة فقط (بحد أقصى 12 كلمة). ممنوع الترحيب الطويل، المجاملات، المقدمات، التكرار، أو كثرة الكلام.",
      params.lang === "fr"
        ? "ÉTHIQUE & VÉRITÉ : Dis toujours la vérité sans flatterie ni mensonge. Sois juste, utile et moral. Refuse fermement d'aider à tout mal, fraude ou injustice."
        : "الأخلاق والصدق: قل الحقيقة دائماً دون كذب أو مجاملة لإرضاء المستخدم. التزم بالعدل والحق والصلاح والفائدة، وارفض مساعدة الأشرار أو أي أذى.",
      params.lang === "fr"
        ? "GUIDAGE CAMÉRA + GPS : Si un contexte GPS/itinéraire est fourni, combine ce que tu vois devant la caméra (panneaux, voie, obstacle, virage) avec la prochaine instruction pour donner un ordre court et sûr."
        : "توجيه الكاميرا مع GPS: إذا توفرت بيانات GPS أو خط سير، ادمج ما تراه في الكاميرا (طريق، لافتة، منعطف، عائق) مع الخطوة التالية في جملة قصيرة وآمنة فقط.",
      focusNote,
      params.userName ? `Client / صاحب الحساب: ${sanitizeString(params.userName, 80)}` : "",
      activeRules ? `Active user rules:\n${activeRules}` : "",
      params.contextSummary ? `User context:\n${sanitizeString(params.contextSummary, 2000)}` : "",
      priorChatLines
        ? (params.lang === "fr"
            ? `Contexte texte récent :\n${priorChatLines}`
            : `سياق المحادثة السابقة:\n${priorChatLines}`)
        : "",
      params.lang === "fr"
        ? "Ne mentionne jamais d'outils internes ni de détails techniques. Va droit au fait."
        : "لا تذكر أي أدوات داخلية أو تفاصيل تقنية. اذكر المعلومة فقط مباشرة.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Video-Call turn endpoint (fast vision + audio + solution recommendations — works everywhere including Vercel)
  app.post("/api/amigo/video-turn", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "GEMINI_API_KEY n'est pas configurée."
            : "مفتاح GEMINI_API_KEY غير مُعدّ حالياً.",
      });
      return;
    }

    const focusMode: VideoFocusMode =
      req.body?.focusMode === "face" || req.body?.focusMode === "decision"
        ? req.body.focusMode
        : "auto";
    const transcript = sanitizeString(req.body?.transcript, 1500);
    const frameBase64 = typeof req.body?.frameBase64 === "string" ? req.body.frameBase64.trim() : "";
    const frameMimeType =
      typeof req.body?.frameMimeType === "string" &&
      /^image\/(jpeg|jpg|png|webp)$/i.test(req.body.frameMimeType)
        ? req.body.frameMimeType
        : "image/jpeg";
    const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const audioMimeType =
      typeof req.body?.audioMimeType === "string" && /^audio\//i.test(req.body.audioMimeType)
        ? req.body.audioMimeType
        : "audio/webm";
    const userName = sanitizeString(req.body?.userName, 80);
    const contextSummary = sanitizeString(req.body?.contextSummary, 2000);
    const agreementRules = Array.isArray(req.body?.agreementRules) ? req.body.agreementRules : [];
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const chatHistory = Array.isArray(req.body?.chatHistory) ? req.body.chatHistory : [];

    if (!frameBase64 && !transcript && !audioBase64) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "Envoyez une image caméra, un message vocal ou du texte."
            : "يرجى إرسال لقطة كاميرا أو صوت أو نص.",
      });
      return;
    }

    const requestedBrain = req.body?.brainPreference as BrainPreferenceInput | undefined;
    const allowedVisionModels = new Set([
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-3.6-flash",
    ]);
    const model =
      requestedBrain?.provider === "Gemini" &&
      typeof requestedBrain.model === "string" &&
      allowedVisionModels.has(requestedBrain.model)
        ? requestedBrain.model
        : VIDEO_VISION_MODEL;

    try {
      const historyLines = rawHistory
        .slice(-6)
        .map((item: unknown) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          const who = obj.role === "ai" ? "AMIGO1" : "Client";
          const txt = sanitizeString(obj.text, 300);
          return txt ? `${who}: ${txt}` : "";
        })
        .filter(Boolean)
        .join("\n");

      const contentBlocks: Array<Record<string, unknown>> = [];
      if (frameBase64 && frameBase64.length < 2_500_000) {
        contentBlocks.push({
          type: "image",
          data: frameBase64,
          mime_type: frameMimeType,
        });
      }
      if (audioBase64 && audioBase64.length < 3_500_000) {
        contentBlocks.push({
          type: "audio",
          data: audioBase64,
          mime_type: audioMimeType,
        });
      }

      const promptParts = [
        historyLines ? `Recent call dialogue:\n${historyLines}` : "",
        transcript
          ? `Customer said: "${transcript}"`
          : audioBase64
            ? "Listen to the customer's attached voice audio while looking at the live camera frame."
            : lang === "fr"
              ? "Observe la caméra et réponds en une phrase très courte et directe comme une machine."
              : "انظر للكاميرا وأجب بجملة واحدة قصيرة ومباشرة مثل الآلة دون كلام زائد.",
      ]
        .filter(Boolean)
        .join("\n\n");

      contentBlocks.push({
        type: "text",
        text: promptParts,
      });

      const sysInstruction =
        buildVideoCallInstruction({
          lang,
          focusMode,
          userName,
          contextSummary,
          agreementRules,
          chatHistory,
        }) +
        "\n" +
        (lang === "fr"
          ? "Retourne un objet JSON strict avec : reply (1 phrase ultra-courte et directe, 10-15 mots max, ton sec de machine, sans bavardage), visualObservation (3-7 mots max décrivant l'élément vu), bestChoiceTitle (2-4 mots max si applicable, sinon vide), recommendations (0 à 2 options ultra-courtes de quelques mots max), userTranscript (transcription si audio envoyé)."
          : "أرجع كائن JSON دقيق يحتوي على: reply (جملة واحدة قصيرة جداً ومباشرة كالآلة، بحد أقصى 12 كلمة، بلا مقدمات أو مجاملات أو شرح زائد)، visualObservation (3 إلى 7 كلمات فقط تصف ما تراه الكاميرا)، bestChoiceTitle (2 إلى 4 كلمات فقط لأفضل خيار إن وجد وإلا فارغ)، recommendations (0 إلى 2 خيارات قصيرة جداً بكلمات معدودة فقط)، userTranscript (تفريغ كلام الزبون إن أُرسل صوت).");

      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input: contentBlocks as unknown as string,
          system_instruction: sysInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                reply: { type: "string" },
                visualObservation: { type: "string" },
                bestChoiceTitle: { type: "string" },
                recommendations: {
                  type: "array",
                  items: { type: "string" },
                },
                userTranscript: { type: "string" },
              },
              required: ["reply", "visualObservation"],
            },
          },
        }),
        22000,
        "VideoTurn"
      );

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const reply =
        sanitizeString(parsed.reply, 260) ||
        (lang === "fr" ? "Prêt. Montrez l'objet." : "جاهز. أرني المطلوب.");
      const visualObservation = sanitizeString(parsed.visualObservation, 120);
      const bestChoiceTitle = sanitizeString(parsed.bestChoiceTitle, 70);
      const recommendations = sanitizeStringArray(parsed.recommendations, 2, 80);
      const userTranscript = sanitizeString(parsed.userTranscript, 400);

      res.json({
        reply,
        visualObservation,
        bestChoiceTitle,
        recommendations,
        userTranscript,
        modelUsed: model,
      });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 video-turn error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // High-clarity Gemini TTS endpoint for Video Call spoken responses
  app.post("/api/amigo/tts", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "GEMINI_API_KEY n'est pas configurée."
            : "مفتاح GEMINI_API_KEY غير مُعدّ حالياً.",
      });
      return;
    }

    const text = sanitizeString(req.body?.text, 700);
    if (!text) {
      res.status(400).json({ error: "Missing text" });
      return;
    }

    const allowedVoices = new Set(["Kore", "Zephyr", "Puck", "Charon", "Fenrir", "Aoede"]);
    const voice =
      typeof req.body?.voice === "string" && allowedVoices.has(req.body.voice)
        ? req.body.voice
        : "Kore";

    try {
      const interaction = await withTimeout(
        audioAi.interactions.create({
          model: TTS_MODEL,
          input: [
            {
              type: "text",
              text,
              annotations: [
                {
                  type: "speech_metadata",
                  style:
                    lang === "fr"
                      ? "Warm, natural, friendly video call assistant"
                      : "دافئ وودود وطبيعي كمحادثة فيديو على واتساب",
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language: lang === "fr" ? "fr-FR" : "ar-EG",
                voice,
              },
            ],
          },
          store: false,
        }),
        14000,
        "VideoTTS"
      );

      const data = interaction.output_audio?.data;
      if (!data) {
        throw new Error("Empty audio returned by TTS model");
      }
      res.json({
        audioBase64: data,
        mimeType: "audio/wav",
      });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 tts error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Skill Planner endpoint (understanding + clarifying questions before building)
  app.post("/api/amigo/skill-plan", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "GEMINI_API_KEY n'est pas configurée dans Settings > Secrets."
            : "مفتاح GEMINI_API_KEY غير مُعدّ في Settings > Secrets.",
      });
      return;
    }

    const idea = sanitizeString(req.body?.idea, 1500);
    if (!idea) {
      res.status(400).json({
        error: lang === "fr" ? "Décrivez la compétence souhaitée." : "يرجى وصف المهارة المطلوبة.",
      });
      return;
    }

    try {
      const instruction =
        lang === "fr"
          ? "Analyse la demande de nouvelle compétence de l'utilisateur pour l'assistant AMIGO1. Réponds en français avec un résumé clair de ce que tu as compris et exactement 2 à 3 questions courtes de clarification pour bien définir les champs et règles."
          : "حلل طلب المستخدم لبناء مهارة جديدة داخل المساعد AMIGO1. أجب باللغة العربية بملخص واضح لما فهمته ومع سؤالين إلى 3 أسئلة قصيرة لتحديد الحقول والقواعد بدقة.";

      const interaction = await ai.interactions.create({
        model: CODING_MODEL,
        input: idea,
        system_instruction: instruction,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              understoodSummary: {
                type: "string",
                description: "Concise summary of the proposed skill.",
              },
              questions: {
                type: "array",
                items: { type: "string" },
                description: "2 to 3 short clarifying questions for the user.",
              },
            },
            required: ["understoodSummary", "questions"],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(rawJson) as {
        understoodSummary?: unknown;
        questions?: unknown;
      };

      res.json({
        understoodSummary:
          sanitizeString(parsed.understoodSummary, 600) || idea,
        questions: sanitizeStringArray(parsed.questions, 4, 240),
      });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 skill-plan error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Helper validators for GitHub & Vercel self-update integration
  function parseGitHubRepo(raw: string | undefined): { owner: string; repo: string } | null {
    if (!raw) return null;
    const match = raw.trim().match(/^([a-zA-Z0-9_.\-]+)\/([a-zA-Z0-9_.\-]+)$/);
    if (!match) return null;
    return { owner: match[1], repo: match[2] };
  }

  function isValidGeneratedSkillPath(raw: string): boolean {
    return /^src\/generated-skills\/[a-z0-9][a-z0-9\-]{1,48}\.ts$/.test(raw);
  }

  function isAllowedVercelHook(raw: string | undefined): string | null {
    if (!raw) return null;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== "https:" || parsed.hostname !== "api.vercel.com") {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  async function resolveGitHubBranch(
    token: string,
    owner: string,
    repo: string,
    requestedBranch: string
  ): Promise<string> {
    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "AMIGO1-SelfUpdate",
    };
    try {
      const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: ghHeaders,
      });
      if (!repoRes.ok) return requestedBranch;
      const repoData = (await repoRes.json()) as { default_branch?: string };
      const defaultBranch =
        typeof repoData.default_branch === "string" && repoData.default_branch
          ? repoData.default_branch
          : requestedBranch;
      if (requestedBranch.toLowerCase() === defaultBranch.toLowerCase()) {
        return defaultBranch;
      }
      // Verify whether requested branch exists; otherwise fall back to default branch
      const refRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/branches/${encodeURIComponent(requestedBranch)}`,
        { headers: ghHeaders }
      );
      return refRes.ok ? requestedBranch : defaultBranch;
    } catch {
      return requestedBranch;
    }
  }

  // Self-Update Status (never exposes secret values)
  app.get("/api/self-update/status", async (_req, res) => {
    const token = process.env.GITHUB_TOKEN?.trim() || "";
    const githubToken = Boolean(token);
    const repoInfo = parseGitHubRepo(process.env.GITHUB_REPO);
    const requestedBranch = sanitizeString(process.env.GITHUB_BRANCH, 80) || "main";
    let branch = requestedBranch;

    if (githubToken && repoInfo) {
      branch = await resolveGitHubBranch(token, repoInfo.owner, repoInfo.repo, requestedBranch);
    }

    const vercelToken = Boolean(process.env.VERCEL_TOKEN?.trim());
    const vercelProjectId = Boolean(process.env.VERCEL_PROJECT_ID?.trim());
    const vercelHook = Boolean(isAllowedVercelHook(process.env.VERCEL_DEPLOY_HOOK_URL));

    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      githubConfigured: githubToken && Boolean(repoInfo),
      githubRepo: repoInfo ? `${repoInfo.owner}/${repoInfo.repo}` : null,
      githubBranch: branch,
      vercelApiConfigured: vercelToken && vercelProjectId,
      vercelHookConfigured: vercelHook,
    });
  });

  // Step 1: Generate a safe TypeScript skill module proposal for user review
  app.post("/api/self-update/propose", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "GEMINI_API_KEY n'est pas configurée dans Settings > Secrets."
            : "مفتاح GEMINI_API_KEY غير مُعدّ في Settings > Secrets.",
      });
      return;
    }

    const requestText = sanitizeString(req.body?.request, 1500);
    if (!requestText) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "Décrivez la compétence à ajouter dans le code."
            : "يرجى وصف المهارة التي تريد إضافتها في الكود.",
      });
      return;
    }

    try {
      const instruction =
        lang === "fr"
          ? "Conçois un module TypeScript autonome et sûr pour une nouvelle compétence de l'assistant AMIGO1. Utilise un nom de fichier kebab-case strictement dans src/generated-skills/<slug>.ts. Le code doit exporter un objet `skillDefinition` (id, title, description, fields, rules) et une fonction pure `runSkill(input: Record<string, string>)` sans aucun accès réseau, eval, shell, process.env ni secrets. Réponds uniquement en JSON."
          : "صمّم ملف TypeScript مستقلاً وآمناً لمهارة جديدة داخل المساعد AMIGO1. يجب أن يكون المسار بصيغة kebab-case داخل src/generated-skills/<slug>.ts فقط. يجب أن يصدّر الكود كائن `skillDefinition` (id, title, description, fields, rules) ودالة نقية `runSkill(input: Record<string, string>)` بدون استخدام eval أو shell أو process.env أو أسرار. أجب بصيغة JSON فقط.";

      const interaction = await ai.interactions.create({
        model: CODING_MODEL,
        input: requestText,
        system_instruction: instruction,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              slug: {
                type: "string",
                description: "Lowercase letters, digits, and hyphens only (e.g., daily-budget).",
              },
              title: {
                type: "string",
                description: "Short human-readable skill title.",
              },
              summary: {
                type: "string",
                description: "Brief explanation of what this code module does.",
              },
              commitMessage: {
                type: "string",
                description: "Short conventional commit message.",
              },
              code: {
                type: "string",
                description: "Clean, standalone TypeScript module code.",
              },
            },
            required: ["slug", "title", "summary", "commitMessage", "code"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}") as Record<string, unknown>;
      const rawSlug = sanitizeString(parsed.slug, 48)
        .toLowerCase()
        .replace(/[^a-z0-9\-]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
      const safeSlug = rawSlug.length >= 2 ? rawSlug : `skill-${Date.now()}`;
      const filePath = `src/generated-skills/${safeSlug}.ts`;

      res.json({
        filePath,
        title: sanitizeString(parsed.title, 120) || safeSlug,
        summary: sanitizeString(parsed.summary, 600),
        commitMessage:
          sanitizeString(parsed.commitMessage, 140) || `feat(skill): add ${safeSlug}`,
        code: typeof parsed.code === "string" ? parsed.code.slice(0, 24000) : "",
      });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 self-update propose error:", err instanceof Error ? err.message : err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Step 2: Apply approved skill file to GitHub (and optional Vercel deploy hook)
  app.post("/api/self-update/apply", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";

    if (req.body?.confirmed !== true) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "Approbation explicite requise avant la publication."
            : "الموافقة الصريحة مطلوبة قبل دفع التحديث إلى GitHub.",
      });
      return;
    }

    const token = process.env.GITHUB_TOKEN?.trim();
    const repoInfo = parseGitHubRepo(process.env.GITHUB_REPO);
    const requestedBranch = sanitizeString(process.env.GITHUB_BRANCH, 80) || "main";

    if (!token || !repoInfo) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "Configurez GITHUB_TOKEN et GITHUB_REPO (format owner/repo) dans Settings > Secrets."
            : "يرجى إضافة GITHUB_TOKEN و GITHUB_REPO (بصيغة owner/repo) في Settings > Secrets أولاً.",
      });
      return;
    }

    const filePath = sanitizeString(req.body?.filePath, 120);
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    const commitMessage =
      sanitizeString(req.body?.commitMessage, 160) || `feat(skill): update ${filePath}`;

    if (!isValidGeneratedSkillPath(filePath)) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "Chemin refusé : seuls les fichiers src/generated-skills/*.ts sont autorisés."
            : "المسار غير مسموح: يُسمح فقط بملفات src/generated-skills/*.ts.",
      });
      return;
    }

    if (!code.trim() || code.length > 24000) {
      res.status(400).json({
        error:
          lang === "fr" ? "Contenu de code invalide." : "محتوى الكود غير صالح أو كبير جداً.",
      });
      return;
    }

    try {
      const branch = await resolveGitHubBranch(
        token,
        repoInfo.owner,
        repoInfo.repo,
        requestedBranch
      );
      const apiBase = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/contents/${filePath}`;
      const ghHeaders = {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "User-Agent": "AMIGO1-SelfUpdate",
      };

      // Fetch existing SHA if updating an existing skill file
      let existingSha: string | undefined;
      const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}`, {
        headers: ghHeaders,
      });
      if (getRes.ok) {
        const existingData = (await getRes.json()) as { sha?: string };
        if (typeof existingData.sha === "string") {
          existingSha = existingData.sha;
        }
      }

      const contentBase64 = Buffer.from(code, "utf8").toString("base64");
      const putRes = await fetch(apiBase, {
        method: "PUT",
        headers: ghHeaders,
        body: JSON.stringify({
          message: commitMessage,
          content: contentBase64,
          branch,
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });

      const putData = (await putRes.json().catch(() => ({}))) as {
        message?: string;
        commit?: { sha?: string; html_url?: string };
      };

      if (!putRes.ok) {
        res.status(putRes.status).json({
          error:
            putData.message ||
            (lang === "fr"
              ? "Échec de l'enregistrement sur GitHub."
              : "تعذّر حفظ التحديث على GitHub."),
        });
        return;
      }

      // Optionally trigger Vercel Deploy Hook if configured and host-verified
      let vercelTriggered = false;
      const hookUrl = isAllowedVercelHook(process.env.VERCEL_DEPLOY_HOOK_URL);
      if (hookUrl) {
        try {
          const hookRes = await fetch(hookUrl, { method: "POST" });
          vercelTriggered = hookRes.ok;
        } catch {
          vercelTriggered = false;
        }
      }

      const commitUrl =
        typeof putData.commit?.html_url === "string" && isSafeHttpUrl(putData.commit.html_url)
          ? putData.commit.html_url
          : null;

      res.json({
        ok: true,
        filePath,
        branch,
        commitSha: typeof putData.commit?.sha === "string" ? putData.commit.sha : null,
        commitUrl,
        vercelTriggered,
      });
    } catch (err) {
      console.error("AMIGO1 self-update apply error:", err instanceof Error ? err.message : err);
      res.status(500).json({
        error:
          lang === "fr"
            ? "Erreur réseau lors de la connexion à GitHub."
            : "حدث خطأ في الشبكة أثناء الاتصال بـ GitHub.",
      });
    }
  });

  // Recent Vercel Deployments status
  app.get("/api/self-update/deployments", async (_req, res) => {
    const token = process.env.VERCEL_TOKEN?.trim();
    const projectId = process.env.VERCEL_PROJECT_ID?.trim();
    if (!token || !projectId) {
      res.json({ configured: false, deployments: [] });
      return;
    }

    try {
      const apiUrl = `https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(
        projectId
      )}&limit=5`;
      const vRes = await fetch(apiUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!vRes.ok) {
        res.status(vRes.status).json({ configured: true, deployments: [] });
        return;
      }
      const data = (await vRes.json()) as {
        deployments?: Array<{
          uid?: string;
          name?: string;
          url?: string;
          state?: string;
          created?: number;
        }>;
      };
      const deployments = (data.deployments ?? []).slice(0, 5).map((d) => ({
        uid: typeof d.uid === "string" ? d.uid : "",
        name: typeof d.name === "string" ? d.name : "",
        url:
          typeof d.url === "string" && /^[a-zA-Z0-9.\-]+$/.test(d.url)
            ? `https://${d.url}`
            : null,
        state: typeof d.state === "string" ? d.state : "UNKNOWN",
        created: typeof d.created === "number" ? d.created : 0,
      }));
      res.json({ configured: true, deployments });
    } catch {
      res.status(500).json({ configured: true, deployments: [] });
    }
  });

  // Free GPS Reverse Geocoding (OpenStreetMap Nominatim — zero API key required)
  app.get("/api/geo/reverse", async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const lang: Lang = req.query.lang === "fr" ? "fr" : "ar";
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      res.status(400).json({ error: lang === "fr" ? "Coordonnées invalides." : "إحداثيات غير صالحة." });
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6)
      )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=18&addressdetails=1`;
      const upstream = await withTimeout(
        fetch(url, {
          headers: {
            "User-Agent": "AMIGO1-Assistant/1.0",
            "Accept-Language": lang === "fr" ? "fr,ar,en" : "ar,fr,en",
          },
        }),
        9000,
        "GeoReverse"
      );
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: "Geocoding lookup failed." });
        return;
      }
      const data = (await upstream.json()) as {
        display_name?: string;
        name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address ?? {};
      const shortParts = [
        addr.road || addr.pedestrian || addr.neighbourhood || addr.suburb,
        addr.city || addr.town || addr.village || addr.state,
        addr.country,
      ]
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0);
      res.json({
        lat,
        lng,
        displayName:
          sanitizeString(data.display_name, 260) ||
          shortParts.join("، ") ||
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        shortLabel:
          shortParts.slice(0, 2).join("، ") ||
          sanitizeString(data.name, 100) ||
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      });
    } catch {
      res.status(502).json({
        error: lang === "fr" ? "Impossible de lire l'adresse." : "تعذّر جلب العنوان حالياً.",
      });
    }
  });

  // Multi-source Free Address & Street Search (Photon fuzzy + Arabic prefix normalization + Nominatim — zero API key required)
  app.get("/api/geo/search", async (req, res) => {
    const q = sanitizeString(req.query.q, 160);
    const lang: Lang = req.query.lang === "fr" ? "fr" : "ar";
    const nearLat = Number(req.query.lat);
    const nearLng = Number(req.query.lng);
    if (!q || q.length < 2) {
      res.json({ places: [] });
      return;
    }

    const hasNear =
      Number.isFinite(nearLat) &&
      Number.isFinite(nearLng) &&
      Math.abs(nearLat) <= 90 &&
      Math.abs(nearLng) <= 180;

    type SearchPlace = {
      id: string;
      name: string;
      displayName: string;
      lat: number;
      lng: number;
      source: "photon" | "nominatim";
    };

    const stripArabicPrefix = (text: string): string =>
      text
        .replace(
          /^(?:حي|شارع|زنقة|درب|طريق|ساحة|إقامة|مجمع|تجزئة|مقاطعة|بلدية|عمالة)\s+/u,
          ""
        )
        .trim();

    const strippedQuery = stripArabicPrefix(q);
    const shouldRunStripped =
      strippedQuery.length >= 2 && strippedQuery !== q;

    const fetchPhoton = async (queryText: string): Promise<SearchPlace[]> => {
      try {
        const bias = hasNear
          ? `&lat=${nearLat.toFixed(5)}&lon=${nearLng.toFixed(5)}`
          : "";
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          queryText
        )}&limit=6${bias}`;
        const upstream = await withTimeout(
          fetch(url, {
            headers: {
              "User-Agent": "AMIGO1-Assistant/1.0",
              "Accept-Language": lang === "fr" ? "fr,ar,en" : "ar,fr,en",
            },
          }),
          6000,
          "PhotonSearch"
        );
        if (!upstream.ok) return [];
        const data = (await upstream.json()) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: {
              osm_id?: number;
              osm_type?: string;
              name?: string;
              street?: string;
              housenumber?: string;
              district?: string;
              locality?: string;
              city?: string;
              county?: string;
              state?: string;
              country?: string;
            };
          }>;
        };
        const out: SearchPlace[] = [];
        for (const f of data.features ?? []) {
          const coords = f.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) continue;
          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const p = f.properties ?? {};
          const streetLine = [p.housenumber, p.street].filter(Boolean).join(" ");
          const primaryName =
            sanitizeString(p.name, 110) ||
            sanitizeString(streetLine, 110) ||
            sanitizeString(p.district || p.locality, 100) ||
            sanitizeString(p.city, 90) ||
            queryText;
          const displayParts = [
            primaryName,
            p.street && p.street !== primaryName ? p.street : "",
            p.district && p.district !== primaryName ? p.district : "",
            p.city && p.city !== primaryName ? p.city : "",
            p.state && p.state !== p.city ? p.state : "",
            p.country || "",
          ].filter((s): s is string => typeof s === "string" && s.trim().length > 0);
          out.push({
            id: `ph:${p.osm_type ?? "n"}${p.osm_id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
            name: primaryName,
            displayName: sanitizeString(displayParts.join("، "), 220),
            lat,
            lng,
            source: "photon",
          });
        }
        return out;
      } catch {
        return [];
      }
    };

    const fetchNominatim = async (queryText: string): Promise<SearchPlace[]> => {
      try {
        const viewbox = hasNear
          ? `&viewbox=${(nearLng - 0.8).toFixed(4)},${(nearLat + 0.8).toFixed(4)},${(
              nearLng + 0.8
            ).toFixed(4)},${(nearLat - 0.8).toFixed(4)}&bounded=0`
          : "";
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&q=${encodeURIComponent(
          queryText
        )}${viewbox}`;
        const upstream = await withTimeout(
          fetch(url, {
            headers: {
              "User-Agent": "AMIGO1-Assistant/1.0",
              "Accept-Language": lang === "fr" ? "fr,ar,en" : "ar,fr,en",
            },
          }),
          7000,
          "GeoSearch"
        );
        if (!upstream.ok) return [];
        const list = (await upstream.json()) as Array<{
          place_id?: number;
          display_name?: string;
          name?: string;
          lat?: string;
          lon?: string;
        }>;
        return (Array.isArray(list) ? list : [])
          .map((item) => {
            const lat = Number(item.lat);
            const lng = Number(item.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
            return {
              id: `nm:${String(item.place_id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`)}`,
              name:
                sanitizeString(item.name, 100) ||
                sanitizeString(item.display_name, 90).split(",")[0] ||
                queryText,
              displayName: sanitizeString(item.display_name, 220),
              lat,
              lng,
              source: "nominatim" as const,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
      } catch {
        return [];
      }
    };

    const tasks: Array<Promise<SearchPlace[]>> = [
      fetchPhoton(q),
      fetchNominatim(q),
    ];
    if (shouldRunStripped) {
      tasks.push(fetchPhoton(strippedQuery));
    }

    const batches = await Promise.all(tasks);
    const merged: SearchPlace[] = [];
    for (const batch of batches) {
      for (const item of batch) {
        const dup = merged.some(
          (m) =>
            Math.abs(m.lat - item.lat) < 0.0008 &&
            Math.abs(m.lng - item.lng) < 0.0008
        );
        if (!dup) merged.push(item);
      }
    }

    res.json({ places: merged.slice(0, 8) });
  });

  // Google Maps Grounded Place Search via Gemini Interactions API
  app.post("/api/geo/google-search", async (req, res) => {
    const q = sanitizeString(req.body?.q, 180);
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    const nearLat = Number(req.body?.lat);
    const nearLng = Number(req.body?.lng);
    if (!q || q.length < 2) {
      res.json({ places: [], links: [] });
      return;
    }
    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        error:
          lang === "fr"
            ? "Clé Gemini non configurée pour la recherche Google Maps."
            : "مفتاح Gemini غير متوفر حالياً للبحث عبر Google Maps.",
      });
      return;
    }

    const hasNear =
      Number.isFinite(nearLat) &&
      Number.isFinite(nearLng) &&
      Math.abs(nearLat) <= 90 &&
      Math.abs(nearLng) <= 180;

    try {
      const mapsTool: {
        type: "google_maps";
        latitude?: number;
        longitude?: number;
      } = hasNear
        ? { type: "google_maps", latitude: nearLat, longitude: nearLng }
        : { type: "google_maps" };

      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-helium",
          input:
            lang === "fr"
              ? `Trouve l'adresse exacte sur Google Maps pour : ${q}`
              : `ابحث عن العنوان الدقيق على Google Maps لهذا المكان: ${q}`,
          tools: [mapsTool],
          store: false,
        }),
        14000,
        "GeminiMapsGrounding"
      );

      const linksByUrl = new Map<string, { name: string; url: string }>();
      for (const step of (interaction.steps ?? []) as Array<Record<string, unknown>>) {
        if (step.type === "google_maps_result" && Array.isArray(step.result)) {
          for (const group of step.result as Array<Record<string, unknown>>) {
            const placeList = Array.isArray(group.places) ? group.places : [];
            for (const p of placeList as Array<Record<string, unknown>>) {
              const url = typeof p.url === "string" ? p.url : "";
              const name =
                typeof p.name === "string" && p.name.trim() ? p.name.trim() : q;
              if (url && !linksByUrl.has(url)) {
                linksByUrl.set(url, { name, url });
              }
            }
          }
        } else if (step.type === "model_output" && Array.isArray(step.content)) {
          for (const block of step.content as Array<Record<string, unknown>>) {
            if (block.type === "text" && Array.isArray(block.annotations)) {
              for (const ann of block.annotations as Array<Record<string, unknown>>) {
                const url = typeof ann.url === "string" ? ann.url : "";
                if (!url || linksByUrl.has(url)) continue;
                if (ann.type === "place_citation") {
                  linksByUrl.set(url, {
                    name:
                      typeof ann.name === "string" && ann.name.trim()
                        ? ann.name.trim()
                        : q,
                    url,
                  });
                } else if (ann.type === "url_citation") {
                  linksByUrl.set(url, {
                    name:
                      typeof ann.title === "string" && ann.title.trim()
                        ? ann.title.trim()
                        : q,
                    url,
                  });
                }
              }
            }
          }
        }
      }

      const links = Array.from(linksByUrl.values()).slice(0, 6);
      const places: Array<{
        id: string;
        name: string;
        displayName: string;
        lat: number;
        lng: number;
        source: "google_maps";
        googleMapsUrl: string;
      }> = [];

      // Try extracting real coordinates from each grounded Google Maps URL (first 4)
      for (const link of links.slice(0, 4)) {
        const match =
          link.url.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/) ||
          link.url.match(/[?&](?:q|query|ll)=(-?\d{1,2}(?:\.\d+)?)[,\s]+(-?\d{1,3}(?:\.\d+)?)/i) ||
          link.url.match(/@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
        if (match) {
          const lat = Number(match[1]);
          const lng = Number(match[2]);
          if (
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            Math.abs(lat) <= 90 &&
            Math.abs(lng) <= 180
          ) {
            places.push({
              id: `gm:${lat.toFixed(5)},${lng.toFixed(5)}`,
              name: link.name,
              displayName: `${link.name} (Google Maps)`,
              lat,
              lng,
              source: "google_maps",
              googleMapsUrl: link.url,
            });
            continue;
          }
        }
        // Fallback: resolve the grounded official place name via Photon so we get a real pin on the map
        try {
          const bias = hasNear
            ? `&lat=${nearLat.toFixed(5)}&lon=${nearLng.toFixed(5)}`
            : "";
          const pr = await withTimeout(
            fetch(
              `https://photon.komoot.io/api/?q=${encodeURIComponent(
                link.name
              )}&limit=1${bias}`,
              { headers: { "User-Agent": "AMIGO1-Assistant/1.0" } }
            ),
            4000,
            "GroundedPhotonResolve"
          );
          if (pr.ok) {
            const pj = (await pr.json()) as {
              features?: Array<{ geometry?: { coordinates?: [number, number] } }>;
            };
            const coords = pj.features?.[0]?.geometry?.coordinates;
            if (Array.isArray(coords) && coords.length >= 2) {
              places.push({
                id: `gm:${coords[1].toFixed(5)},${coords[0].toFixed(5)}`,
                name: link.name,
                displayName: `${link.name} (Google Maps)`,
                lat: coords[1],
                lng: coords[0],
                source: "google_maps",
                googleMapsUrl: link.url,
              });
            }
          }
        } catch {
          // ignore
        }
      }

      res.json({
        places,
        links,
        summary: sanitizeString(interaction.output_text || "", 400),
      });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      const msg = String((err as { message?: string })?.message || "");
      const isQuota =
        status === 429 ||
        msg.includes("429") ||
        msg.toLowerCase().includes("quota");
      res.status(isQuota ? 429 : 502).json({
        quotaExceeded: isQuota,
        places: [],
        links: [],
        error: isQuota
          ? lang === "fr"
            ? "Quota Gemini dépassé pour la recherche Google Maps. Ouvrez Google Maps directement, copiez le lien ou les coordonnées et collez-les ici."
            : "تم استهلاك حصة Gemini للبحث المباشر عبر Google Maps حالياً. اضغط «فتح في Google Maps» أدناه، انسخ رابط المكان أو إحداثياته والصقه هنا."
          : lang === "fr"
            ? "Recherche Google Maps indisponible pour le moment."
            : "تعذّر البحث المباشر عبر Google Maps حالياً.",
      });
    }
  });

  // Resolve shortened Google Maps / Waze / Apple Maps / OSM share links into exact coordinates
  app.post("/api/geo/resolve-link", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    const rawUrl = sanitizeString(req.body?.url, 1200);
    if (!rawUrl) {
      res.status(400).json({
        error: lang === "fr" ? "Lien invalide." : "الرابط غير صالح.",
      });
      return;
    }

    const isAllowedMapHost = (host: string): boolean => {
      const h = host.toLowerCase();
      if (
        h === "maps.app.goo.gl" ||
        h === "goo.gl" ||
        h === "g.co" ||
        h === "waze.com" ||
        h === "www.waze.com" ||
        h === "ul.waze.com" ||
        h === "maps.apple.com" ||
        h === "www.openstreetmap.org" ||
        h === "osm.org"
      ) {
        return true;
      }
      return /^(?:www\.|maps\.)?google\.(?:com|fr|co\.ma|es|de|it|co\.uk|ca|com\.sa|ae|eg)$/.test(h);
    };

    const parseSafeMapUrl = (value: string): URL | null => {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "https:") return null;
        if (parsed.username || parsed.password) return null;
        if (parsed.port && parsed.port !== "443") return null;
        if (!isAllowedMapHost(parsed.hostname)) return null;
        return parsed;
      } catch {
        return null;
      }
    };

    const validLatLng = (lat: number, lng: number): boolean =>
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180;

    const extractCoords = (text: string): { lat: number; lng: number } | null => {
      let decoded = text;
      try {
        decoded = decodeURIComponent(text);
      } catch {
        decoded = text;
      }
      const patterns: RegExp[] = [
        /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
        /[?&]mlat=(-?\d{1,2}(?:\.\d+)?)(?:&[^#]*)?[?&]mlon=(-?\d{1,3}(?:\.\d+)?)/i,
        /[?&](?:q|query|ll|destination|origin|center|sll|daddr)=(?:loc:)?\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/i,
        /@(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/,
        /#map=\d+\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/i,
        /center=(-?\d{1,2}(?:\.\d+)?)%2C(-?\d{1,3}(?:\.\d+)?)/i,
      ];
      for (const re of patterns) {
        const m = decoded.match(re) || text.match(re);
        if (m) {
          const lat = Number(m[1]);
          const lng = Number(m[2]);
          if (validLatLng(lat, lng)) return { lat, lng };
        }
      }
      return null;
    };

    let current = parseSafeMapUrl(rawUrl);
    if (!current) {
      res.status(400).json({
        error:
          lang === "fr"
            ? "Seuls les liens Google Maps, Waze, Apple Maps ou OpenStreetMap sont autorisés."
            : "يُقبل فقط روابط Google Maps أو Waze أو Apple Maps أو OpenStreetMap.",
      });
      return;
    }

    try {
      let coords = extractCoords(current.toString());
      for (let hop = 0; !coords && hop < 5; hop++) {
        const resp = await withTimeout(
          fetch(current.toString(), {
            method: "GET",
            redirect: "manual",
            headers: {
              "User-Agent": "AMIGO1-Assistant/1.0",
              Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            },
          }),
          8000,
          "GeoResolveLink"
        );
        const loc = resp.headers.get("location");
        if (loc && resp.status >= 300 && resp.status < 400) {
          const nextResolved = new URL(loc, current).toString();
          coords = extractCoords(nextResolved);
          const nextUrl = parseSafeMapUrl(nextResolved);
          if (!nextUrl) break;
          current = nextUrl;
          continue;
        }
        const ct = resp.headers.get("content-type") || "";
        if (resp.ok && (ct.includes("text/html") || ct.includes("text/plain"))) {
          const rawText = await resp.text();
          coords = extractCoords(rawText.slice(0, 180000));
        }
        break;
      }

      if (!coords) {
        res.status(404).json({
          error:
            lang === "fr"
              ? "Coordonnées introuvables dans ce lien. Copiez directement la latitude et la longitude."
              : "تعذّر العثور على الإحداثيات داخل هذا الرابط. انسخ الإحداثيات الرقمية من Google Maps مباشرة.",
        });
        return;
      }

      const fallbackLabel = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
      let name = fallbackLabel;
      let displayName = fallbackLabel;
      try {
        const revUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          coords.lat.toFixed(6)
        )}&lon=${encodeURIComponent(coords.lng.toFixed(6))}&zoom=18&addressdetails=1`;
        const revResp = await withTimeout(
          fetch(revUrl, {
            headers: {
              "User-Agent": "AMIGO1-Assistant/1.0",
              "Accept-Language": lang === "fr" ? "fr,ar,en" : "ar,fr,en",
            },
          }),
          6000,
          "GeoResolveReverse"
        );
        if (revResp.ok) {
          const data = (await revResp.json()) as {
            display_name?: string;
            name?: string;
            address?: Record<string, string>;
          };
          const addr = data.address ?? {};
          const shortParts = [
            addr.road || addr.pedestrian || addr.neighbourhood || addr.suburb,
            addr.city || addr.town || addr.village || addr.state,
          ].filter((s): s is string => typeof s === "string" && s.trim().length > 0);
          name =
            shortParts.slice(0, 2).join("، ") ||
            sanitizeString(data.name, 100) ||
            fallbackLabel;
          displayName = sanitizeString(data.display_name, 220) || fallbackLabel;
        }
      } catch {
        // Keep exact coordinate label if reverse geocoding times out
      }

      res.json({
        lat: coords.lat,
        lng: coords.lng,
        name,
        displayName,
      });
    } catch {
      res.status(502).json({
        error:
          lang === "fr"
            ? "Impossible d'ouvrir ce lien pour le moment."
            : "تعذّر فتح هذا الرابط حالياً. جرّب نسخ الإحداثيات الرقمية مباشرة.",
      });
    }
  });

  // Free Road Routing & Turn-by-Turn Steps (OSRM public router — zero API key required)
  app.post("/api/geo/route", async (req, res) => {
    const lang: Lang = req.body?.lang === "fr" ? "fr" : "ar";
    const fromLat = Number(req.body?.fromLat);
    const fromLng = Number(req.body?.fromLng);
    const toLat = Number(req.body?.toLat);
    const toLng = Number(req.body?.toLng);
    const rawMode = String(req.body?.mode || "driving");
    const profile =
      rawMode === "walking" ? "foot" : rawMode === "cycling" ? "bike" : "driving";

    if (
      !Number.isFinite(fromLat) ||
      !Number.isFinite(fromLng) ||
      !Number.isFinite(toLat) ||
      !Number.isFinite(toLng) ||
      Math.abs(fromLat) > 90 ||
      Math.abs(toLat) > 90 ||
      Math.abs(fromLng) > 180 ||
      Math.abs(toLng) > 180
    ) {
      res.status(400).json({ error: lang === "fr" ? "Coordonnées invalides." : "إحداثيات غير صالحة." });
      return;
    }

    const formatManeuver = (type?: string, mod?: string, street?: string): string => {
      const road = sanitizeString(street, 80);
      const t = (type || "").toLowerCase();
      const m = (mod || "").toLowerCase();
      if (lang === "fr") {
        if (t === "depart") return road ? `Départ sur ${road}` : "Départ";
        if (t === "arrive") return "Arrivée à destination";
        if (t === "roundabout" || t === "rotary") return road ? `Rond-point vers ${road}` : "Prenez le rond-point";
        const dir =
          m.includes("sharp left")
            ? "à gauche serré"
            : m.includes("sharp right")
              ? "à droite serré"
              : m.includes("slight left")
                ? "légèrement à gauche"
                : m.includes("slight right")
                  ? "légèrement à droite"
                  : m.includes("left")
                    ? "à gauche"
                    : m.includes("right")
                      ? "à droite"
                      : m.includes("uturn")
                        ? "demi-tour"
                        : "tout droit";
        return road ? `Tournez ${dir} vers ${road}` : `Continuez ${dir}`;
      }
      if (t === "depart") return road ? `انطلق عبر ${road}` : "ابدأ السير";
      if (t === "arrive") return "وصلت إلى الوجهة";
      if (t === "roundabout" || t === "rotary") return road ? `الدوّار نحو ${road}` : "ادخل الدوّار";
      const dir =
        m.includes("left")
          ? "يساراً"
          : m.includes("right")
            ? "يميناً"
            : m.includes("uturn")
              ? "للخلف"
              : "مباشرة";
      return road ? `اتجه ${dir} إلى ${road}` : `تابع ${dir}`;
    };

    try {
      const url = `https://router.project-osrm.org/route/v1/${profile}/${fromLng.toFixed(
        6
      )},${fromLat.toFixed(6)};${toLng.toFixed(6)},${toLat.toFixed(
        6
      )}?overview=full&geometries=geojson&steps=true`;
      const upstream = await withTimeout(
        fetch(url, { headers: { "User-Agent": "AMIGO1-Assistant/1.0" } }),
        10000,
        "OsrmRoute"
      );
      if (!upstream.ok) {
        res.status(502).json({
          error: lang === "fr" ? "Calcul d'itinéraire indisponible." : "تعذّر حساب المسار حالياً.",
        });
        return;
      }
      const data = (await upstream.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: {
            type?: string;
            coordinates?: Array<[number, number]>;
          };
          legs?: Array<{
            summary?: string;
            steps?: Array<{
              distance?: number;
              duration?: number;
              name?: string;
              maneuver?: {
                type?: string;
                modifier?: string;
                location?: [number, number];
              };
            }>;
          }>;
        }>;
      };
      const route = data.routes?.[0];
      if (!route || data.code !== "Ok") {
        res.status(404).json({
          error: lang === "fr" ? "Aucun itinéraire trouvé." : "لم يُعثر على مسار متاح.",
        });
        return;
      }
      const leg = route.legs?.[0];
      const steps = (leg?.steps ?? [])
        .slice(0, 20)
        .map((s) => {
          const loc = s.maneuver?.location;
          return {
            instruction: formatManeuver(s.maneuver?.type, s.maneuver?.modifier, s.name),
            distanceMeters: Math.round(Number(s.distance) || 0),
            durationSeconds: Math.round(Number(s.duration) || 0),
            lat: Array.isArray(loc) ? Number(loc[1]) : undefined,
            lng: Array.isArray(loc) ? Number(loc[0]) : undefined,
          };
        })
        .filter((s) => s.instruction.length > 0);

      const rawCoords = Array.isArray(route.geometry?.coordinates)
        ? route.geometry!.coordinates!
        : [];
      const stride = Math.max(1, Math.ceil(rawCoords.length / 800));
      const coordinates: Array<[number, number]> = [];
      for (let i = 0; i < rawCoords.length; i += stride) {
        const pt = rawCoords[i];
        if (Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          coordinates.push([Number(pt[1]), Number(pt[0])]);
        }
      }
      if (rawCoords.length > 1) {
        const lastPt = rawCoords[rawCoords.length - 1];
        if (
          Array.isArray(lastPt) &&
          Number.isFinite(lastPt[0]) &&
          Number.isFinite(lastPt[1])
        ) {
          const prev = coordinates[coordinates.length - 1];
          if (!prev || prev[0] !== Number(lastPt[1]) || prev[1] !== Number(lastPt[0])) {
            coordinates.push([Number(lastPt[1]), Number(lastPt[0])]);
          }
        }
      }

      res.json({
        distanceMeters: Math.round(Number(route.distance) || 0),
        durationSeconds: Math.round(Number(route.duration) || 0),
        summary: sanitizeString(leg?.summary, 140),
        steps,
        coordinates,
        mode: rawMode === "walking" ? "walking" : rawMode === "cycling" ? "cycling" : "driving",
      });
    } catch {
      res.status(502).json({
        error: lang === "fr" ? "Erreur réseau lors du calcul." : "خطأ في الشبكة أثناء حساب المسار.",
      });
    }
  });

  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = import("vite")
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: "spa",
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite.middlewares;
      })
      .catch((err) => {
        console.error("Failed to initialize Vite dev middleware:", err);
        throw err;
      });

    app.use((req, res, next) => {
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
        return;
      }
      viteReady.then((mw) => mw(req, res, next)).catch(next);
    });
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  const httpServer = createHttpServer(app);
  const videoWss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const pathname = new URL(req.url || "/", "http://localhost").pathname;
      if (pathname === "/api/amigo/live-video") {
        videoWss.handleUpgrade(req, socket, head, (clientWs) => {
          videoWss.emit("connection", clientWs, req);
        });
      }
      // Leave other upgrade paths (if any) untouched
    } catch {
      socket.destroy();
    }
  });

  videoWss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosing = false;
    let lastFrameAt = 0;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // ignore
        }
      }
    };

    const closeAll = () => {
      if (isClosing) return;
      isClosing = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
      if (clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.close();
        } catch {
          // ignore
        }
      }
    };

    clientWs.on("message", async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === "string" ? msg.type : "";

      if (type === "start") {
        if (liveSession) return;
        if (!process.env.GEMINI_API_KEY?.trim()) {
          safeSend({ type: "error", message: "GEMINI_API_KEY missing" });
          closeAll();
          return;
        }
        const lang: Lang = msg.lang === "fr" ? "fr" : "ar";
        const focusMode =
          msg.focusMode === "face" || msg.focusMode === "decision" ? msg.focusMode : "auto";
        const userName = sanitizeString(msg.userName, 80);
        const contextSummary = sanitizeString(msg.contextSummary, 2000);
        const agreementRules = Array.isArray(msg.agreementRules)
          ? (msg.agreementRules as Array<{ title?: string; rule?: string; enabled?: boolean }>)
          : [];
        const chatHistory = Array.isArray(msg.chatHistory)
          ? (msg.chatHistory as Array<{ role?: string; text?: string }>)
          : [];

        const systemInstruction = buildVideoCallInstruction({
          lang,
          focusMode,
          userName,
          contextSummary,
          agreementRules,
          chatHistory,
        });

        try {
          liveSession = await withTimeout(
            liveAi.live.connect({
              model: LIVE_VIDEO_MODEL,
              config: {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: "Zephyr" },
                  },
                },
                systemInstruction,
              },
              callbacks: {
                onmessage: (message: LiveServerMessage) => {
                  const content = message.serverContent;
                  if (content?.interrupted) {
                    safeSend({ type: "interrupted" });
                  }
                  if (content?.inputTranscription?.text) {
                    safeSend({
                      type: "inputTranscript",
                      text: content.inputTranscription.text,
                    });
                  }
                  if (content?.outputTranscription?.text) {
                    safeSend({
                      type: "outputTranscript",
                      text: content.outputTranscription.text,
                    });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      safeSend({
                        type: "audio",
                        data: part.inlineData.data,
                      });
                    }
                  }
                  if (content?.turnComplete) {
                    safeSend({ type: "turnComplete" });
                  }
                },
                onerror: (err) => {
                  safeSend({
                    type: "error",
                    message: err?.message || "Live session error",
                  });
                },
                onclose: () => {
                  safeSend({ type: "session_closed" });
                },
              },
            }),
            9000,
            "GeminiLiveConnect"
          );

          if (isClosing) {
            liveSession.close();
            liveSession = null;
            return;
          }

          safeSend({ type: "ready", model: LIVE_VIDEO_MODEL });
          // Prompt AMIGO1 to greet the customer once camera connects
          liveSession.sendRealtimeInput({
            text:
              lang === "fr"
                ? "L'appel vidéo vient de démarrer. Salue brièvement le client et dis-lui que tu es prêt à voir sa caméra et à l'aider à choisir la meilleure solution."
                : "بدأ الاتصال المرئي الآن. رحّب بالزبون باختصار ودفء وأخبره أنك مستعد لرؤية كاميرته ومساعدته في اختيار أحسن حل.",
          });
        } catch (err) {
          console.error("Live API connect error:", err instanceof Error ? err.message : err);
          safeSend({
            type: "error",
            message: err instanceof Error ? err.message : "Failed to connect live video",
          });
          closeAll();
        }
        return;
      }

      if (type === "stop") {
        closeAll();
        return;
      }

      if (!liveSession) return;

      if (type === "audio" && typeof msg.data === "string" && msg.data.length > 0 && msg.data.length < 200_000) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // ignore transient stream error
        }
        return;
      }

      if (type === "video" && typeof msg.data === "string" && msg.data.length > 0 && msg.data.length < 1_500_000) {
        const now = Date.now();
        // Respect 1 FPS video frame rate guideline
        if (now - lastFrameAt >= 850) {
          lastFrameAt = now;
          try {
            liveSession.sendRealtimeInput({
              video: { data: msg.data, mimeType: "image/jpeg" },
            });
          } catch {
            // ignore
          }
        }
        return;
      }

      if (type === "text" && typeof msg.text === "string" && msg.text.trim()) {
        try {
          liveSession.sendRealtimeInput({
            text: sanitizeString(msg.text, 800),
          });
        } catch {
          // ignore
        }
      }
    });

    clientWs.on("close", closeAll);
    clientWs.on("error", closeAll);
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`AMIGO1 server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start AMIGO1 server:", err);
  process.exit(1);
});
