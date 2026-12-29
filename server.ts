import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const MODEL_NAME = "gemini-helium";

type Lang = "ar" | "fr";

type ChatInputMessage = {
  sender: "user" | "ai";
  text: string;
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
    };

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

const agentTools = [
  { type: "google_search" as const },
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
      "Create and save a structured learned skill (mini-feature with fields and rules) after the user confirms the design or explicitly asks to build/save a skill.",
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
];

function buildSystemInstruction(
  lang: Lang,
  contextSummary: string,
  activeRules: RuleInput[],
  skills: SkillInput[]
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

  return [
    "You are AMIGO1, a helpful, concise, trustworthy personal smart assistant.",
    languageDirective,
    "Follow every active agreement rule below strictly.",
    "Use the available tools when the user asks you to remember a rule (addAgreementRule), save a reusable command (saveCommand), or build/save a confirmed new skill (learnAndBuildSkill).",
    "Do not invent fake data or claim you executed an action unless you actually called the corresponding tool.",
    "Keep responses structured, practical, and easy to read (avoid unnecessary markdown clutter).",
    "",
    "--- Context Summary ---",
    contextSummary || "(empty)",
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
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        lang === "fr"
          ? "La clé API Gemini est invalide ou manquante. Vérifiez Settings > Secrets."
          : "مفتاح Gemini API غير صالح أو غير متوفر. يرجى التحقق من Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        lang === "fr"
          ? "Limite de quota Gemini atteinte. Réessayez dans un instant."
          : "تم بلوغ حد استخدام Gemini مؤقتاً. يرجى المحاولة بعد قليل.",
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
  app.use(express.json({ limit: "256kb" }));

  // Basic health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Main AMIGO1 Agent endpoint
  app.post("/api/amigo/chat", async (req, res) => {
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

    try {
      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const messages: ChatInputMessage[] = rawMessages
        .slice(-20)
        .map((m: unknown) => {
          const item = (m ?? {}) as Record<string, unknown>;
          return {
            sender: item.sender === "ai" ? "ai" : "user",
            text: sanitizeString(item.text, 4000),
          };
        })
        .filter((m: ChatInputMessage) => m.text.length > 0);

      if (messages.length === 0) {
        res.status(400).json({
          error: lang === "fr" ? "Message vide." : "الرسالة فارغة.",
        });
        return;
      }

      const contextSummary = sanitizeString(req.body?.contextSummary, 3000);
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

      const systemInstruction = buildSystemInstruction(
        lang,
        contextSummary,
        activeRules,
        skills
      );

      // Build stateless turn input preserving conversation context
      const conversationSteps = messages.map((m) =>
        m.sender === "user"
          ? {
              type: "user_input" as const,
              content: [{ type: "text" as const, text: m.text }],
            }
          : {
              type: "model_output" as const,
              content: [{ type: "text" as const, text: m.text }],
            }
      );

      const interaction1 = await ai.interactions.create({
        model: MODEL_NAME,
        input: conversationSteps,
        system_instruction: systemInstruction,
        tools: agentTools,
        store: false,
      });

      const executedActions: ExecutedAction[] = [];
      const allSteps = (interaction1.steps ?? []) as Array<Record<string, unknown>>;
      const functionCalls = allSteps.filter((step) => step.type === "function_call");

      let finalInteraction = interaction1;
      const collectedSources = extractGroundingSources({ steps: allSteps });

      if (functionCalls.length > 0) {
        const resultSteps = functionCalls.map((call) => {
          const name = typeof call.name === "string" ? call.name : "";
          const callId = typeof call.id === "string" ? call.id : "";
          const args = (call.arguments ?? {}) as Record<string, unknown>;
          let output: Record<string, unknown> = { status: "ignored" };

          if (name === "addAgreementRule") {
            const title = sanitizeString(args.title, 120);
            const rule = sanitizeString(args.rule, 600);
            if (title && rule) {
              executedActions.push({
                type: "addAgreementRule",
                label: lang === "fr" ? `Règle ajoutée : ${title}` : `تمت إضافة قاعدة: ${title}`,
                payload: { title, rule },
              });
              output = { status: "saved", title, rule };
            } else {
              output = { status: "error", message: "Missing title or rule" };
            }
          } else if (name === "saveCommand") {
            const cmdName = sanitizeString(args.name, 100);
            const prompt = sanitizeString(args.prompt, 2000);
            const description = sanitizeString(args.description, 300);
            if (cmdName && prompt) {
              executedActions.push({
                type: "saveCommand",
                label: lang === "fr" ? `Commande enregistrée : ${cmdName}` : `تم حفظ الأمر: ${cmdName}`,
                payload: { name: cmdName, prompt, description },
              });
              output = { status: "saved", name: cmdName };
            } else {
              output = { status: "error", message: "Missing command name or prompt" };
            }
          } else if (name === "learnAndBuildSkill") {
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
              output = { status: "built", skillName, requiredFields };
            } else {
              output = { status: "error", message: "Missing skill details or fields" };
            }
          }

          return {
            type: "function_result" as const,
            call_id: callId,
            name,
            result: JSON.stringify(output),
          };
        });

        finalInteraction = await ai.interactions.create({
          model: MODEL_NAME,
          input: [
            ...conversationSteps,
            ...(interaction1.steps ?? []),
            ...resultSteps,
          ] as Parameters<typeof ai.interactions.create>[0]["input"],
          system_instruction: systemInstruction,
          tools: agentTools,
          store: false,
        });

        const secondSources = extractGroundingSources({
          steps: (finalInteraction.steps ?? []) as Array<Record<string, unknown>>,
        });
        for (const s of secondSources) {
          if (!collectedSources.some((existing) => existing.url === s.url)) {
            collectedSources.push(s);
          }
        }
      }

      const reply =
        finalInteraction.output_text?.trim() ||
        (executedActions.length > 0
          ? lang === "fr"
            ? "C'est fait ! Les modifications ont été enregistrées."
            : "تم التنفيذ وحفظ التغييرات بنجاح."
          : lang === "fr"
            ? "Je suis prêt à vous aider. Pouvez-vous préciser votre demande ?"
            : "أنا جاهز لمساعدتك. هل يمكنك توضيح طلبك أكثر؟");

      res.json({
        reply,
        actions: executedActions,
        sources: collectedSources.slice(0, 6),
      });
    } catch (err) {
      const mapped = extractErrorMessage(err, lang);
      console.error("AMIGO1 chat error:", err instanceof Error ? err.message : err);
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
        model: MODEL_NAME,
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
        model: MODEL_NAME,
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

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AMIGO1 server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start AMIGO1 server:", err);
  process.exit(1);
});
