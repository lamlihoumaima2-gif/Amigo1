import { useCallback, useEffect, useState } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import {
  Bot,
  Cpu,
  Globe,
  ScrollText,
  Settings,
  Terminal,
  User,
} from "lucide-react";
import { AccountProfileModal } from "./components/AccountProfileCard";
import { AgreementRulesView } from "./components/AgreementRulesView";
import { AuthOnboardingGate } from "./components/AuthOnboardingGate";
import { ChatView } from "./components/ChatView";
import { CommandsView } from "./components/CommandsView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { SettingsModal } from "./components/SettingsModal";
import { SkillsView } from "./components/SkillsView";
import { SmartGuardGate } from "./components/SmartGuardGate";
import { SmartGuardHeaderControl } from "./components/SmartGuardHeaderControl";
import { saveUserProfileToFirestore, signOutUser } from "./firebase";
import { askAmigoAgent } from "./services/amigoAgent";
import {
  COPY,
  type AgreementRule,
  type AppLang,
  type AppTab,
  type ChatMessage,
  type ExecutedAction,
  type LearnedSkill,
  type SavedCommand,
  type SkillEntry,
} from "./types";
import {
  OPEN_PROFILE_EVENT,
  loadAccountProfile,
  saveAccountProfile,
  type AccountProfile,
} from "./utils/smartGuardPin";

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatDate(lang: AppLang): string {
  try {
    return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "ar-EG", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
}

function makeWelcomeMessage(lang: AppLang): ChatMessage {
  return {
    id: `welcome-${lang}`,
    sender: "ai",
    text: COPY[lang].welcome,
    timestamp: formatTime(),
  };
}

export default function App() {
  const [lang, setLang] = useState<AppLang>(() => {
    const saved = localStorage.getItem("amigo_lang");
    return saved === "fr" ? "fr" : "ar";
  });

  const [activeTab, setActiveTab] = useState<AppTab>("chat");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profileExistsInCloud, setProfileExistsInCloud] = useState(false);
  const [accountProfile, setAccountProfile] = useState<AccountProfile>(() =>
    loadAccountProfile()
  );
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const [agreementRules, setAgreementRules] = useState<AgreementRule[]>(() =>
    readStorage<AgreementRule[]>("amigo_agreement_rules", [])
  );

  const [commands, setCommands] = useState<SavedCommand[]>(() =>
    readStorage<SavedCommand[]>("amigo_commands", [])
  );

  const [skills, setSkills] = useState<LearnedSkill[]>(() =>
    readStorage<LearnedSkill[]>("amigo_skills", [])
  );

  const [skillEntries, setSkillEntries] = useState<SkillEntry[]>(() =>
    readStorage<SkillEntry[]>("amigo_skill_entries", [])
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = readStorage<ChatMessage[]>("amigo_messages", []);
    if (Array.isArray(saved) && saved.length > 0) return saved;
    const initialLang = localStorage.getItem("amigo_lang") === "fr" ? "fr" : "ar";
    return [makeWelcomeMessage(initialLang)];
  });

  const copy = COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fr" ? "ltr" : "rtl";
    document.title =
      lang === "fr"
        ? "AMIGO1 — Assistant personnel"
        : "AMIGO1 — المساعد الشخصي الذكي";
    localStorage.setItem("amigo_lang", lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem(
      "amigo_agreement_rules",
      JSON.stringify(agreementRules)
    );
  }, [agreementRules]);

  useEffect(() => {
    localStorage.setItem("amigo_commands", JSON.stringify(commands));
  }, [commands]);

  useEffect(() => {
    localStorage.setItem("amigo_skills", JSON.stringify(skills));
  }, [skills]);

  useEffect(() => {
    localStorage.setItem("amigo_skill_entries", JSON.stringify(skillEntries));
  }, [skillEntries]);

  useEffect(() => {
    localStorage.setItem("amigo_messages", JSON.stringify(messages.slice(-50)));
  }, [messages]);

  useEffect(() => {
    const onOpenProfile = () => setAccountModalOpen(true);
    window.addEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
    return () => window.removeEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
  }, []);

  const handleProfileReady = useCallback(
    (profile: AccountProfile, user: FirebaseUser, existsInCloud: boolean) => {
      setFirebaseUser(user);
      setProfileExistsInCloud(existsInCloud);
      saveAccountProfile(profile);
      setAccountProfile(profile);
    },
    []
  );

  const handleSignedOut = useCallback(() => {
    setFirebaseUser(null);
    setProfileExistsInCloud(false);
    setSettingsOpen(false);
    setAccountModalOpen(false);
  }, []);

  const handleSignOut = () => {
    void signOutUser();
  };

  const handleSaveAccountProfile = (next: AccountProfile) => {
    saveAccountProfile(next);
    setAccountProfile(next);
    if (firebaseUser) {
      void saveUserProfileToFirestore(
        firebaseUser,
        {
          fullName: next.fullName,
          phone: next.phone,
          postalCode: next.postalCode ?? "",
          postalAddress: next.postalAddress,
        },
        profileExistsInCloud
      )
        .then((saved) => {
          setProfileExistsInCloud(true);
          saveAccountProfile(saved);
          setAccountProfile(saved);
        })
        .catch(() => {
          // Error logged by handleFirestoreError; local profile stays usable until retry
        });
    }
  };

  const handleToggleLang = () => {
    const nextLang: AppLang = lang === "ar" ? "fr" : "ar";
    setLang(nextLang);
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id.startsWith("welcome-")) {
        return [makeWelcomeMessage(nextLang)];
      }
      return prev;
    });
  };

  const addAgreementRule = (title: string, rule: string) => {
    const item: AgreementRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      rule: rule.trim(),
      enabled: true,
      date: formatDate(lang),
    };
    setAgreementRules((prev) => [item, ...prev]);
  };

  const updateAgreementRule = (id: string, title: string, rule: string) => {
    setAgreementRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, title, rule } : r))
    );
  };

  const toggleAgreementRule = (id: string) => {
    setAgreementRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const deleteAgreementRule = (id: string) => {
    setAgreementRules((prev) => prev.filter((r) => r.id !== id));
  };

  const addCommand = (name: string, prompt: string, description = "") => {
    const cmd: SavedCommand = {
      id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      prompt: prompt.trim(),
      description: description.trim(),
      date: formatDate(lang),
    };
    setCommands((prev) => [cmd, ...prev]);
  };

  const updateCommand = (
    id: string,
    name: string,
    prompt: string,
    description: string
  ) => {
    setCommands((prev) =>
      prev.map((c) => (c.id === id ? { ...c, name, prompt, description } : c))
    );
  };

  const deleteCommand = (id: string) => {
    setCommands((prev) => prev.filter((c) => c.id !== id));
  };

  const addSkill = (skill: Omit<LearnedSkill, "id" | "createdAt">) => {
    const newSkill: LearnedSkill = {
      id: `sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      skillName: skill.skillName.trim(),
      understoodSummary: skill.understoodSummary.trim(),
      rules: skill.rules.filter((r) => r.trim().length > 0),
      requiredFields: skill.requiredFields.filter((f) => f.trim().length > 0),
      createdAt: formatDate(lang),
    };
    setSkills((prev) => [newSkill, ...prev]);
  };

  const deleteSkill = (skillId: string) => {
    setSkills((prev) => prev.filter((s) => s.id !== skillId));
    setSkillEntries((prev) => prev.filter((e) => e.skillId !== skillId));
  };

  const addSkillEntry = (skillId: string, values: Record<string, string>) => {
    const entry: SkillEntry = {
      id: `se-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      skillId,
      values,
      createdAt: formatDate(lang),
    };
    setSkillEntries((prev) => [entry, ...prev]);
  };

  const deleteSkillEntry = (entryId: string) => {
    setSkillEntries((prev) => prev.filter((e) => e.id !== entryId));
  };

  const buildContextSummary = () => {
    const activeRules = agreementRules.filter((r) => r.enabled).length;
    const commandList = commands
      .slice(0, 12)
      .map((c) => `- ${c.name}: ${c.prompt.slice(0, 80)}`)
      .join("\n");
    const skillList = skills
      .map(
        (s) =>
          `- ${s.skillName}: ${s.understoodSummary} (الحقول: ${s.requiredFields.join(", ")})`
      )
      .join("\n");

    return [
      `قواعد الاتفاق المفعّلة: ${activeRules} من أصل ${agreementRules.length}`,
      `الأوامر المحفوظة: ${commands.length}`,
      `المهارات المكتسبة: ${skills.length}`,
      skillList ? `تفاصيل المهارات:\n${skillList}` : "",
      commandList ? `الأوامر الجاهزة:\n${commandList}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const handleClearChat = () => {
    setMessages([makeWelcomeMessage(lang)]);
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      agreementRules,
      commands,
      skills,
      skillEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amigo1-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenAction = (action: ExecutedAction) => {
    if (action.type === "addAgreementRule") {
      setActiveTab("rules");
    } else if (action.type === "saveCommand") {
      setActiveTab("commands");
    } else if (action.type === "learnAndBuildSkill") {
      setActiveTab("skills");
    }
  };

  const handleConfirmBuildSkill = async (
    originalRequest: string,
    understood: string,
    qaPairs: { question: string; answer: string }[]
  ): Promise<boolean> => {
    const qaText = qaPairs
      .filter((p) => p.answer.trim().length > 0)
      .map((p) => `س: ${p.question}\nج: ${p.answer}`)
      .join("\n");

    const prompt =
      lang === "fr"
        ? `Je confirme que tu as bien compris cette nouvelle fonctionnalité. Construis-la et enregistre-la maintenant avec l'outil learnAndBuildSkill.
Demande initiale : ${originalRequest}
Résumé compris : ${understood}
${qaText ? `Précisions de l'utilisateur :\n${qaText}` : ""}`
        : `أؤكد أنك فهمت الخاصية الجديدة بشكل صحيح. قم الآن ببنائها وحفظها باستخدام أداة learnAndBuildSkill.
الطلب الأصلي: ${originalRequest}
ملخص الفهم: ${understood}
${qaText ? `إجاباتي على الأسئلة:\n${qaText}` : ""}`;

    let learned = false;
    await askAmigoAgent(
      [{ sender: "user", text: prompt }],
      buildContextSummary(),
      {
        onAddRule: addAgreementRule,
        onSaveCommand: addCommand,
        onLearnSkill: (skill) => {
          learned = true;
          addSkill(skill);
        },
      },
      lang,
      skills,
      agreementRules
    );

    return learned;
  };

  const handleSend = async (overrideText?: string) => {
    const userText = (overrideText ?? input).trim();
    if (!userText || loading) return;

    setInput("");
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: userText,
      timestamp: formatTime(),
    };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setLoading(true);

    const result = await askAmigoAgent(
      updatedMessages,
      buildContextSummary(),
      {
        onAddRule: addAgreementRule,
        onSaveCommand: addCommand,
        onLearnSkill: addSkill,
      },
      lang,
      skills,
      agreementRules
    );

    const aiMsg: ChatMessage = {
      id: `a-${Date.now()}`,
      sender: "ai",
      text: result.reply,
      timestamp: formatTime(),
      actions: result.actions,
      sources: result.sources,
      isError: result.isError,
    };

    setMessages((prev) => [...prev, aiMsg]);
    setLoading(false);
  };

  const handleRunCommand = (prompt: string) => {
    setActiveTab("chat");
    void handleSend(prompt);
  };

  const navItems: {
    id: AppTab;
    label: string;
    icon: typeof Bot;
    count?: number;
  }[] = [
    { id: "chat", label: copy.navChat, icon: Bot },
    { id: "skills", label: copy.navSkills, icon: Cpu, count: skills.length },
    {
      id: "rules",
      label: copy.navRules,
      icon: ScrollText,
      count: agreementRules.filter((r) => r.enabled).length,
    },
    {
      id: "commands",
      label: copy.navCommands,
      icon: Terminal,
      count: commands.length,
    },
  ];

  return (
    <ErrorBoundary lang={lang}>
      <AuthOnboardingGate
        lang={lang}
        onToggleLang={handleToggleLang}
        onProfileReady={handleProfileReady}
        onSignedOut={handleSignedOut}
      >
        <SmartGuardGate
          lang={lang}
          appName="AMIGO1"
          userName={accountProfile.fullName}
          userPhone={accountProfile.phone}
          postalAddress={accountProfile.postalAddress}
        >
      <div
        dir={lang === "fr" ? "ltr" : "rtl"}
        className="h-dvh w-full bg-slate-100 text-slate-900 flex flex-col lg:flex-row overflow-hidden"
      >
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-e border-slate-200 shrink-0">
          <div className="px-5 py-4 bg-blue-700 text-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                {copy.brand}
              </span>
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                aria-label={
                  lang === "fr" ? "Profil personnel" : "الصفحة الشخصية"
                }
                title={
                  accountProfile.fullName ||
                  (lang === "fr" ? "Profil personnel" : "الصفحة الشخصية")
                }
                className="inline-flex items-center justify-center p-2 text-blue-50 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors min-h-[38px] min-w-[38px] shrink-0"
              >
                <User className="w-4 h-4" />
              </button>
            </div>
            <SmartGuardHeaderControl
              lang={lang}
              appName="AMIGO1"
              align="start"
            />
          </div>

          <nav className="flex-1 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap min-h-[44px] ${
                    active
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === "number" && (
                    <span className="text-xs font-mono tabular-nums opacity-75">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Blue bottom bar footer */}
          <div className="px-5 py-4 bg-blue-700 text-white space-y-2.5">
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>{copy.overviewSkills}</span>
              <span className="font-mono tabular-nums text-white">
                {skills.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>{copy.overviewRules}</span>
              <span className="font-mono tabular-nums text-white">
                {agreementRules.filter((r) => r.enabled).length}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>{copy.overviewCommands}</span>
              <span className="font-mono tabular-nums text-white">
                {commands.length}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleToggleLang}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors min-h-[40px]"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{lang === "ar" ? "Français" : "العربية"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label={copy.settingsTitle}
                title={copy.settingsTitle}
                className="inline-flex items-center justify-center px-3 py-2 text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors min-h-[40px] min-w-[40px]"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Blue Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-3 bg-blue-700 text-white shadow-sm flex items-center justify-between gap-2 shrink-0">
          <span className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            {copy.brand}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <SmartGuardHeaderControl lang={lang} appName="AMIGO1" />
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              aria-label={lang === "fr" ? "Profil personnel" : "الصفحة الشخصية"}
              title={
                accountProfile.fullName ||
                (lang === "fr" ? "Profil personnel" : "الصفحة الشخصية")
              }
              className="inline-flex items-center justify-center p-2 text-blue-50 hover:text-white hover:bg-white/15 rounded-lg transition-colors min-h-[40px] min-w-[40px]"
            >
              <User className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleLang}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-50 hover:text-white hover:bg-white/15 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{copy.langSwitch}</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={copy.settingsTitle}
              title={copy.settingsTitle}
              className="inline-flex items-center justify-center p-2 text-blue-50 hover:text-white hover:bg-white/15 rounded-lg transition-colors min-h-[40px] min-w-[40px]"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 min-h-0 overflow-hidden pb-16 lg:pb-0 bg-slate-100">
          {activeTab === "chat" && (
            <ChatView
              messages={messages}
              input={input}
              loading={loading}
              copy={copy}
              onInputChange={setInput}
              onSend={handleSend}
              onClearChat={handleClearChat}
              onOpenAction={handleOpenAction}
            />
          )}

          {activeTab === "skills" && (
            <SkillsView
              skills={skills}
              entries={skillEntries}
              lang={lang}
              copy={copy}
              onConfirmBuildSkill={handleConfirmBuildSkill}
              onDeleteSkill={deleteSkill}
              onAddEntry={addSkillEntry}
              onDeleteEntry={deleteSkillEntry}
            />
          )}

          {activeTab === "rules" && (
            <AgreementRulesView
              rules={agreementRules}
              copy={copy}
              onAddRule={addAgreementRule}
              onUpdateRule={updateAgreementRule}
              onToggleRule={toggleAgreementRule}
              onDeleteRule={deleteAgreementRule}
              onAskInChat={() => setActiveTab("chat")}
            />
          )}

          {activeTab === "commands" && (
            <CommandsView
              commands={commands}
              copy={copy}
              onAddCommand={addCommand}
              onUpdateCommand={updateCommand}
              onDeleteCommand={deleteCommand}
              onRunCommand={handleRunCommand}
              onAskInChat={() => setActiveTab("chat")}
            />
          )}
        </main>

        {/* Mobile Fixed Blue Bottom Navigation */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 pb-safe bg-blue-700 text-white shadow-[0_-2px_10px_rgba(15,23,42,0.12)] grid grid-cols-4 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors min-h-[44px] my-1 rounded-xl ${
                  active
                    ? "text-white bg-white/20"
                    : "text-blue-100/85 hover:text-white"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="whitespace-nowrap truncate max-w-full px-1">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        <SettingsModal
          open={settingsOpen}
          lang={lang}
          copy={copy}
          userEmail={firebaseUser?.email ?? accountProfile.email}
          onSignOut={handleSignOut}
          onClose={() => setSettingsOpen(false)}
          onToggleLang={handleToggleLang}
          onExportBackup={handleExportBackup}
          onClearChat={handleClearChat}
        />

        <AccountProfileModal
          isOpen={accountModalOpen}
          profile={accountProfile}
          lang={lang}
          onClose={() => setAccountModalOpen(false)}
          onSaveProfile={handleSaveAccountProfile}
          appName="AMIGO1"
        />
      </div>
        </SmartGuardGate>
      </AuthOnboardingGate>
      <OfflineIndicator lang={lang} />
    </ErrorBoundary>
  );
}
