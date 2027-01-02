import type {
  AgentUserProfileContext,
  AgreementRule,
  AppLang,
  AppLiveContext,
  AppTab,
  BrainPreference,
  BrainSelectionMode,
  BrainSwitchSuggestion,
  ChatAttachmentPayload,
  ConnectedLink,
  ConnectedLinkKind,
  ExecutedAction,
  GroundingSource,
  LearnedSkill,
  SystemKeysStatus,
} from "../types";

import type { ThemeAccentId, ThemeMode } from "../utils/appTheme";

export interface AgentCallbacks {
  onAddRule: (title: string, rule: string) => void;
  onSaveCommand: (name: string, prompt: string, description?: string) => void;
  onLearnSkill: (skill: Omit<LearnedSkill, "id" | "createdAt">) => void;
  onUpdateProfile?: (patch: {
    fullName?: string;
    phone?: string;
    postalCode?: string;
    postalAddress?: string;
    country?: string;
  }) => void;
  onAddSkillEntry?: (skillName: string, values: Record<string, string>) => void;
  onToggleRule?: (title: string, enabled: boolean) => void;
  onUpdateRule?: (title: string, newTitle: string | undefined, rule: string, enabled?: boolean) => void;
  onDeleteRule?: (title: string) => void;
  onDeleteCommand?: (name: string) => void;
  onDeleteSkill?: (skillName: string) => void;
  onAddLink?: (
    name: string,
    url: string,
    kind: ConnectedLinkKind,
    notes: string
  ) => void;
  onToggleLink?: (name: string, enabled: boolean) => void;
  onDeleteLink?: (name: string) => void;
  onNavigateTab?: (tab: AppTab) => void;
  onSetLang?: (lang: AppLang) => void;
  onSetTheme?: (patch: {
    accent?: ThemeAccentId;
    customHex?: string;
    mode?: ThemeMode;
  }) => void;
}

export interface AgentResult {
  reply: string;
  actions: ExecutedAction[];
  sources: GroundingSource[];
  provider?: string;
  model?: string;
  modelLabel?: string;
  accountLabel?: string;
  maskedKey?: string | null;
  missingKeys?: string[];
  modelProvider?: string;
  modelUsed?: string;
  routingMode?: BrainSelectionMode;
  isError?: boolean;
  code?: string;
  failedBrain?: BrainSwitchSuggestion;
  suggestedBrain?: BrainSwitchSuggestion;
}

export function applyAgentActions(
  actions: ExecutedAction[],
  callbacks: AgentCallbacks
): void {
  for (const action of actions) {
    if (action.type === "addAgreementRule") {
      callbacks.onAddRule(action.payload.title, action.payload.rule);
    } else if (action.type === "saveCommand") {
      callbacks.onSaveCommand(
        action.payload.name,
        action.payload.prompt,
        action.payload.description
      );
    } else if (action.type === "learnAndBuildSkill") {
      callbacks.onLearnSkill({
        skillName: action.payload.skillName,
        understoodSummary: action.payload.understoodSummary,
        rules: action.payload.rules,
        requiredFields: action.payload.requiredFields,
      });
    } else if (action.type === "updateUserProfile") {
      callbacks.onUpdateProfile?.(action.payload);
    } else if (action.type === "addSkillEntry") {
      callbacks.onAddSkillEntry?.(
        action.payload.skillName,
        action.payload.values
      );
    } else if (action.type === "toggleAgreementRule") {
      callbacks.onToggleRule?.(action.payload.title, action.payload.enabled);
    } else if (action.type === "updateAgreementRule") {
      callbacks.onUpdateRule?.(
        action.payload.title,
        action.payload.newTitle,
        action.payload.rule,
        action.payload.enabled
      );
    } else if (action.type === "deleteAgreementRule") {
      callbacks.onDeleteRule?.(action.payload.title);
    } else if (action.type === "deleteCommand") {
      callbacks.onDeleteCommand?.(action.payload.name);
    } else if (action.type === "deleteSkill") {
      callbacks.onDeleteSkill?.(action.payload.skillName);
    } else if (action.type === "addConnectedLink") {
      callbacks.onAddLink?.(
        action.payload.name,
        action.payload.url,
        action.payload.kind,
        action.payload.notes
      );
    } else if (action.type === "toggleConnectedLink") {
      callbacks.onToggleLink?.(action.payload.name, action.payload.enabled);
    } else if (action.type === "deleteConnectedLink") {
      callbacks.onDeleteLink?.(action.payload.name);
    } else if (action.type === "navigateTab") {
      callbacks.onNavigateTab?.(action.payload.tab);
    } else if (action.type === "setAppLanguage") {
      callbacks.onSetLang?.(action.payload.lang);
    } else if (action.type === "setAppTheme") {
      callbacks.onSetTheme?.(action.payload);
    }
  }
}

export async function fetchSystemKeysStatus(
  withProbe = false
): Promise<SystemKeysStatus | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), withProbe ? 12000 : 8000);
  try {
    const response = await fetch(
      withProbe ? "/api/system/status?probe=1" : "/api/system/status",
      {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as SystemKeysStatus;
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.missingKeys)) {
      return null;
    }
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function askAmigoAgent(
  messages: Array<{
    sender: "user" | "ai";
    text: string;
    attachments?: ChatAttachmentPayload[];
  }>,
  contextSummary: string,
  callbacks: AgentCallbacks,
  lang: AppLang,
  skills: LearnedSkill[],
  agreementRules: AgreementRule[],
  useWebSearch = false,
  userProfile?: AgentUserProfileContext,
  connectedLinks: ConnectedLink[] = [],
  brainPreference?: BrainPreference,
  appContext?: AppLiveContext
): Promise<AgentResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 160000);
  try {
    const response = await fetch("/api/amigo/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        lang,
        useWebSearch,
        contextSummary,
        userProfile,
        ...(brainPreference ? { brainPreference } : {}),
        ...(appContext ? { appContext } : {}),
        messages: messages.map((m) => ({
          sender: m.sender,
          text: m.text,
          ...(m.attachments && m.attachments.length > 0
            ? { attachments: m.attachments }
            : {}),
        })),
        skills: skills.map((s) => ({
          skillName: s.skillName,
          understoodSummary: s.understoodSummary,
          rules: s.rules,
          requiredFields: s.requiredFields,
        })),
        agreementRules: agreementRules.map((r) => ({
          title: r.title,
          rule: r.rule,
          enabled: r.enabled,
        })),
        connectedLinks: connectedLinks.map((l) => ({
          name: l.name,
          url: l.url,
          kind: l.kind,
          notes: l.notes,
          enabled: l.enabled,
        })),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      reply?: string;
      actions?: ExecutedAction[];
      sources?: GroundingSource[];
      provider?: string;
      model?: string;
      modelLabel?: string;
      accountLabel?: string;
      maskedKey?: string | null;
      missingKeys?: string[];
      modelProvider?: string;
      modelUsed?: string;
      routingMode?: BrainSelectionMode;
      error?: string;
      code?: string;
      failedBrain?: BrainSwitchSuggestion;
      suggestedBrain?: BrainSwitchSuggestion;
    };

    const missingKeys = Array.isArray(data.missingKeys)
      ? data.missingKeys.filter((k): k is string => typeof k === "string")
      : undefined;

    if (!response.ok) {
      const statusHint = response.status === 404 || response.status === 405
        ? lang === "fr"
          ? "Le serveur API est introuvable sur cet hébergement (vérifiez le déploiement /api)."
          : "خادم المحادثة (/api) غير متاح على هذه الاستضافة حالياً. يرجى رفع آخر تحديث إلى GitHub والتأكد من إعادة النشر على Vercel."
        : lang === "fr"
          ? `Impossible de contacter AMIGO1 pour le moment (HTTP ${response.status}).`
          : `تعذّر الاتصال بـ AMIGO1 حالياً (رمز الخطأ ${response.status}).`;
      return {
        reply: data.error || statusHint,
        actions: [],
        sources: [],
        missingKeys,
        routingMode: "manual",
        isError: true,
        code: typeof data.code === "string" ? data.code : undefined,
        failedBrain: data.failedBrain,
        suggestedBrain: data.suggestedBrain,
      };
    }

    const actions = Array.isArray(data.actions) ? data.actions : [];
    applyAgentActions(actions, callbacks);

    const provider =
      typeof data.provider === "string"
        ? data.provider
        : typeof data.modelProvider === "string"
          ? data.modelProvider
          : undefined;
    const model =
      typeof data.model === "string"
        ? data.model
        : typeof data.modelUsed === "string"
          ? data.modelUsed
          : undefined;

    return {
      reply:
        data.reply ||
        (lang === "fr" ? "Terminé." : "تم التنفيذ."),
      actions,
      sources: Array.isArray(data.sources) ? data.sources : [],
      provider,
      model,
      modelLabel:
        typeof data.modelLabel === "string" ? data.modelLabel : provider,
      accountLabel:
        typeof data.accountLabel === "string" ? data.accountLabel : undefined,
      maskedKey:
        typeof data.maskedKey === "string" ? data.maskedKey : null,
      missingKeys,
      modelProvider: provider,
      modelUsed: model,
      routingMode: "manual",
    };
  } catch (err) {
    const isAbort =
      err instanceof DOMException && err.name === "AbortError";
    return {
      reply: isAbort
        ? lang === "fr"
          ? "La requête a expiré. Veuillez réessayer dans un instant."
          : "انتهت مهلة الانتظار دون رد من الخادم. يرجى المحاولة مرة أخرى."
        : lang === "fr"
          ? "Erreur réseau lors de l'envoi du message."
          : "حدث خطأ في الشبكة أثناء إرسال الرسالة.",
      actions: [],
      sources: [],
      isError: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function planSkillWithAmigo(
  idea: string,
  lang: AppLang
): Promise<{
  understoodSummary: string;
  questions: string[];
  error?: string;
}> {
  try {
    const response = await fetch("/api/amigo/skill-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea, lang }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      understoodSummary?: string;
      questions?: string[];
      error?: string;
    };
    if (!response.ok) {
      return {
        understoodSummary: "",
        questions: [],
        error:
          data.error ||
          (lang === "fr"
            ? "Impossible d'analyser cette idée."
            : "تعذّر تحليل الفكرة حالياً."),
      };
    }
    return {
      understoodSummary: data.understoodSummary || idea,
      questions: Array.isArray(data.questions) ? data.questions : [],
    };
  } catch {
    return {
      understoodSummary: "",
      questions: [],
      error:
        lang === "fr"
          ? "Erreur réseau lors de l'analyse."
          : "حدث خطأ في الشبكة أثناء التحليل.",
    };
  }
}

export async function summarizeConversation(
  messages: Array<{ sender: "user" | "ai"; text: string }>,
  lang: AppLang
): Promise<{
  title: string;
  summary: string;
  error?: string;
}> {
  try {
    const response = await fetch("/api/amigo/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, lang }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      title?: string;
      summary?: string;
      error?: string;
    };
    if (!response.ok || !data.summary) {
      return {
        title: "",
        summary: "",
        error:
          data.error ||
          (lang === "fr"
            ? "Impossible de résumer cette conversation."
            : "تعذّر تلخيص المحادثة حالياً."),
      };
    }
    return {
      title:
        data.title ||
        (lang === "fr" ? "Résumé de discussion" : "تلخيص المحادثة"),
      summary: data.summary,
    };
  } catch {
    return {
      title: "",
      summary: "",
      error:
        lang === "fr"
          ? "Erreur réseau lors du résumé."
          : "حدث خطأ في الشبكة أثناء التلخيص.",
    };
  }
}

export interface VideoTurnRequest {
  lang: AppLang;
  focusMode: "auto" | "face" | "decision";
  frameBase64?: string;
  frameMimeType?: string;
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  userName?: string;
  contextSummary?: string;
  agreementRules?: AgreementRule[];
  brainPreference?: BrainPreference;
  history?: Array<{ role: "user" | "ai"; text: string }>;
  chatHistory?: Array<{ role: "user" | "ai"; text: string }>;
}

export interface VideoTurnResult {
  reply: string;
  visualObservation: string;
  bestChoiceTitle?: string;
  recommendations: string[];
  userTranscript?: string;
  modelUsed?: string;
  error?: string;
}

export async function sendVideoCallTurn(
  req: VideoTurnRequest
): Promise<VideoTurnResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch("/api/amigo/video-turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        lang: req.lang,
        focusMode: req.focusMode,
        ...(req.frameBase64 ? { frameBase64: req.frameBase64 } : {}),
        ...(req.frameMimeType ? { frameMimeType: req.frameMimeType } : {}),
        ...(req.transcript ? { transcript: req.transcript } : {}),
        ...(req.audioBase64 ? { audioBase64: req.audioBase64 } : {}),
        ...(req.audioMimeType ? { audioMimeType: req.audioMimeType } : {}),
        ...(req.userName ? { userName: req.userName } : {}),
        ...(req.contextSummary ? { contextSummary: req.contextSummary } : {}),
        ...(req.agreementRules
          ? {
              agreementRules: req.agreementRules.map((r) => ({
                title: r.title,
                rule: r.rule,
                enabled: r.enabled,
              })),
            }
          : {}),
        ...(req.brainPreference ? { brainPreference: req.brainPreference } : {}),
        ...(req.history ? { history: req.history } : {}),
        ...(req.chatHistory ? { chatHistory: req.chatHistory } : {}),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<VideoTurnResult> & {
      error?: string;
    };
    if (!response.ok) {
      return {
        reply:
          data.error ||
          (req.lang === "fr"
            ? "Impossible d'analyser la vidéo pour le moment."
            : "تعذّر تحليل الفيديو حالياً."),
        visualObservation: "",
        recommendations: [],
        error: data.error || `HTTP ${response.status}`,
      };
    }

    return {
      reply: data.reply || "",
      visualObservation: data.visualObservation || "",
      bestChoiceTitle: data.bestChoiceTitle || "",
      recommendations: Array.isArray(data.recommendations)
        ? data.recommendations
        : [],
      userTranscript: data.userTranscript || "",
      modelUsed: data.modelUsed,
    };
  } catch {
    return {
      reply:
        req.lang === "fr"
          ? "Connexion instable. Veuillez réessayer."
          : "الاتصال غير مستقر حالياً. حاول مرة أخرى.",
      visualObservation: "",
      recommendations: [],
      error: "network",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchAmigoTtsAudio(
  text: string,
  lang: AppLang
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);
  try {
    const response = await fetch("/api/amigo/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ text, lang, voice: "Kore" }),
    });
    if (!response.ok) return null;
    const data = (await response.json().catch(() => ({}))) as {
      audioBase64?: string;
    };
    return typeof data.audioBase64 === "string" && data.audioBase64.length > 0
      ? data.audioBase64
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export interface SupervisorCommandRequest {
  command: string;
  recentMessages: Array<{ sender: "user" | "ai"; text: string }>;
  contextSummary: string;
  callbacks: AgentCallbacks;
  lang: AppLang;
  skills: LearnedSkill[];
  agreementRules: AgreementRule[];
  userProfile?: AgentUserProfileContext;
  connectedLinks?: ConnectedLink[];
  appContext?: AppLiveContext;
}

export interface SupervisorCommandResult {
  reply: string;
  actions: ExecutedAction[];
  supervisorModel?: string;
  isError?: boolean;
}

export async function runAmigoSupervisorCommand(
  req: SupervisorCommandRequest
): Promise<SupervisorCommandResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  try {
    const response = await fetch("/api/amigo/supervisor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        lang: req.lang,
        command: req.command,
        recentMessages: req.recentMessages.slice(-14).map((m) => ({
          sender: m.sender,
          text: m.text,
        })),
        contextSummary: req.contextSummary,
        userProfile: req.userProfile,
        ...(req.appContext ? { appContext: req.appContext } : {}),
        skills: req.skills.map((s) => ({
          skillName: s.skillName,
          understoodSummary: s.understoodSummary,
          rules: s.rules,
          requiredFields: s.requiredFields,
        })),
        agreementRules: req.agreementRules.map((r) => ({
          title: r.title,
          rule: r.rule,
          enabled: r.enabled,
        })),
        connectedLinks: (req.connectedLinks ?? []).map((l) => ({
          name: l.name,
          url: l.url,
          kind: l.kind,
          notes: l.notes,
          enabled: l.enabled,
        })),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      reply?: string;
      actions?: ExecutedAction[];
      supervisorModel?: string;
      error?: string;
    };

    if (!response.ok) {
      return {
        reply:
          data.error ||
          (req.lang === "fr"
            ? "Impossible d'exécuter l'ordre pour AMIGO1 Superviseur."
            : "تعذّر تنفيذ الأمر الموجّه إلى AMIGO1 المراقب حالياً."),
        actions: [],
        isError: true,
      };
    }

    const actions = Array.isArray(data.actions) ? data.actions : [];
    applyAgentActions(actions, req.callbacks);

    return {
      reply:
        data.reply ||
        (req.lang === "fr"
          ? "AMIGO1 Superviseur a enregistré votre ordre."
          : "قام AMIGO1 المراقب بحفظ وتنفيذ أمرك في السجلات."),
      actions,
      supervisorModel: data.supervisorModel,
    };
  } catch {
    return {
      reply:
        req.lang === "fr"
          ? "Erreur réseau lors de l'envoi à AMIGO1 Superviseur."
          : "حدث خطأ في الشبكة أثناء الاتصال بـ AMIGO1 المراقب.",
      actions: [],
      isError: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface CloseSessionResult {
  title: string;
  summary: string;
  keyPoints: string[];
  suggestedRule?: { title: string; rule: string } | null;
  error?: string;
}

export async function closeSessionWithAmigo(
  messages: Array<{ sender: "user" | "ai"; text: string }>,
  lang: AppLang
): Promise<CloseSessionResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch("/api/amigo/close-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ messages, lang }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      title?: string;
      summary?: string;
      keyPoints?: string[];
      suggestedRule?: { title: string; rule: string } | null;
      error?: string;
    };
    if (!response.ok || !data.summary) {
      return {
        title: "",
        summary: "",
        keyPoints: [],
        error:
          data.error ||
          (lang === "fr"
            ? "Impossible de clôturer la session pour le moment."
            : "تعذّر إغلاق الجلسة وتلخيصها حالياً."),
      };
    }
    return {
      title:
        data.title ||
        (lang === "fr" ? "Clôture de session AMIGO1" : "إغلاق وتلخيص الجلسة"),
      summary: data.summary,
      keyPoints: Array.isArray(data.keyPoints)
        ? data.keyPoints.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        : [],
      suggestedRule:
        data.suggestedRule &&
        typeof data.suggestedRule.title === "string" &&
        typeof data.suggestedRule.rule === "string"
          ? data.suggestedRule
          : null,
    };
  } catch {
    return {
      title: "",
      summary: "",
      keyPoints: [],
      error:
        lang === "fr"
          ? "Erreur réseau lors de la clôture de session."
          : "حدث خطأ في الشبكة أثناء إغلاق الجلسة.",
    };
  } finally {
    clearTimeout(timeout);
  }
}
