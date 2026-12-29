import type {
  AgreementRule,
  AppLang,
  ExecutedAction,
  GroundingSource,
  LearnedSkill,
} from "../types";

export interface AgentCallbacks {
  onAddRule: (title: string, rule: string) => void;
  onSaveCommand: (name: string, prompt: string, description?: string) => void;
  onLearnSkill: (skill: Omit<LearnedSkill, "id" | "createdAt">) => void;
}

export interface AgentResult {
  reply: string;
  actions: ExecutedAction[];
  sources: GroundingSource[];
  isError?: boolean;
}

export async function askAmigoAgent(
  messages: Array<{ sender: "user" | "ai"; text: string }>,
  contextSummary: string,
  callbacks: AgentCallbacks,
  lang: AppLang,
  skills: LearnedSkill[],
  agreementRules: AgreementRule[]
): Promise<AgentResult> {
  try {
    const response = await fetch("/api/amigo/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lang,
        contextSummary,
        messages: messages.map((m) => ({ sender: m.sender, text: m.text })),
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
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      reply?: string;
      actions?: ExecutedAction[];
      sources?: GroundingSource[];
      error?: string;
    };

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
        isError: true,
      };
    }

    const actions = Array.isArray(data.actions) ? data.actions : [];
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
      }
    }

    return {
      reply:
        data.reply ||
        (lang === "fr" ? "Terminé." : "تم التنفيذ."),
      actions,
      sources: Array.isArray(data.sources) ? data.sources : [],
    };
  } catch {
    return {
      reply:
        lang === "fr"
          ? "Erreur réseau lors de l'envoi du message."
          : "حدث خطأ في الشبكة أثناء إرسال الرسالة.",
      actions: [],
      sources: [],
      isError: true,
    };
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
