import { useCallback, useEffect, useRef, useState } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import {
  Bot,
  Cpu,
  Globe,
  Link2,
  Mail,
  PictureInPicture2,
  ScrollText,
  Settings,
  Terminal,
  User,
} from "lucide-react";
import { AccountProfileModal } from "./components/AccountProfileCard";
import { AgreementRulesView } from "./components/AgreementRulesView";
import { AuthOnboardingGate } from "./components/AuthOnboardingGate";
import { BrainPickerModal } from "./components/BrainPickerModal";
import { ChatParamsModal } from "./components/ChatParamsModal";
import { ChatView } from "./components/ChatView";
import { CommandsView } from "./components/CommandsView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FloatingAmigoWidget } from "./components/FloatingAmigoWidget";
import { LinksView } from "./components/LinksView";
import { NavigationModal } from "./components/NavigationModal";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { SettingsModal } from "./components/SettingsModal";
import { SkillsView } from "./components/SkillsView";
import { SmartGuardGate } from "./components/SmartGuardGate";
import { SmartGuardHeaderControl } from "./components/SmartGuardHeaderControl";
import { VideoCallModal } from "./components/VideoCallModal";
import {
  formatGpsForContext,
  type GeoPlace,
  type GpsFix,
} from "./utils/gpsNav";
import {
  createConnectedLinkInFirestore,
  deleteConnectedLinkInFirestore,
  loadConnectedLinksFromFirestore,
  normalizeSafeLinkUrl,
  saveUserProfileToFirestore,
  signOutUser,
  updateConnectedLinkInFirestore,
} from "./firebase";
import {
  askAmigoAgent,
  closeSessionWithAmigo,
  fetchSystemKeysStatus,
  runAmigoSupervisorCommand,
  summarizeConversation,
  type AgentCallbacks,
} from "./services/amigoAgent";
import {
  COPY,
  type ActiveBrainState,
  type AgentUserProfileContext,
  type AgreementRule,
  type AppLang,
  type AppLiveContext,
  type AppTab,
  type BrainPreference,
  type BrainSwitchSuggestion,
  type ChatMessage,
  type ConnectedLink,
  type ConnectedLinkKind,
  type ExecutedAction,
  type LearnedSkill,
  type SavedChatRecord,
  type SavedChatSummary,
  type SavedCommand,
  type SkillEntry,
  type SystemKeysStatus,
  type VideoCallSummaryPayload,
} from "./types";
import {
  OPEN_PROFILE_EVENT,
  loadAccountProfile,
  loadSmartGuardState,
  saveAccountProfile,
  type AccountProfile,
} from "./utils/smartGuardPin";
import {
  applyAppTheme,
  loadAppTheme,
  normalizeHexColor,
  saveAppTheme,
  type AppThemeConfig,
  type ThemeAccentId,
  type ThemeMode,
} from "./utils/appTheme";
import type { PreparedAttachment } from "./utils/chatAttachments";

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
  const [appTheme, setAppTheme] = useState<AppThemeConfig>(() =>
    loadAppTheme()
  );

  const [activeTab, setActiveTab] = useState<AppTab>("chat");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [brainPickerOpen, setBrainPickerOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profileExistsInCloud, setProfileExistsInCloud] = useState(false);
  const [accountProfile, setAccountProfile] = useState<AccountProfile>(() =>
    loadAccountProfile()
  );
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [keysStatus, setKeysStatus] = useState<SystemKeysStatus | null>(null);
  const [keysStatusLoading, setKeysStatusLoading] = useState(false);
  const [activeBrain, setActiveBrain] = useState<ActiveBrainState | null>(null);
  const [brainPreference, setBrainPreference] = useState<BrainPreference>(() => {
    const saved = readStorage<Partial<BrainPreference> & { mode?: string }>(
      "amigo_brain_preference",
      {
        mode: "manual",
        provider: "Gemini",
        model: "gemini-3.5-flash-lite",
      }
    );
    return saved?.model && String(saved.provider) !== "OpenAI"
      ? {
          mode: "manual",
          provider: saved.provider === "Groq" ? "Groq" : "Gemini",
          model: saved.model,
        }
      : {
          mode: "manual",
          provider: "Gemini",
          model: "gemini-3.5-flash-lite",
        };
  });
  const failedRetriesRef = useRef<
    Record<string, { text: string; attachments?: PreparedAttachment[] }>
  >({});
  const [profileSavedNotice, setProfileSavedNotice] = useState(false);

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

  const [connectedLinks, setConnectedLinks] = useState<ConnectedLink[]>(() =>
    readStorage<ConnectedLink[]>("amigo_connected_links", [])
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = readStorage<ChatMessage[]>("amigo_messages", []);
    if (Array.isArray(saved) && saved.length > 0) return saved;
    const initialLang = localStorage.getItem("amigo_lang") === "fr" ? "fr" : "ar";
    return [makeWelcomeMessage(initialLang)];
  });

  const [chatParamsOpen, setChatParamsOpen] = useState(false);
  const [savedChats, setSavedChats] = useState<SavedChatRecord[]>(() =>
    readStorage<SavedChatRecord[]>("amigo_saved_chats", [])
  );
  const [savedSummaries, setSavedSummaries] = useState<SavedChatSummary[]>(() =>
    readStorage<SavedChatSummary[]>("amigo_saved_summaries", [])
  );
  const [summarizingChat, setSummarizingChat] = useState(false);
  const [closingSession, setClosingSession] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [videoCallOpen, setVideoCallOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [gpsAddress, setGpsAddress] = useState("");
  const [navDestination, setNavDestination] = useState<GeoPlace | null>(null);
  const [floatingEnabled, setFloatingEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem("amigo_floating_enabled") === "1";
    } catch {
      return false;
    }
  });
  const [openPipToken, setOpenPipToken] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(
        "amigo_floating_enabled",
        floatingEnabled ? "1" : "0"
      );
    } catch {
      // ignore storage errors
    }
  }, [floatingEnabled]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("video") === "1") {
        setVideoCallOpen(true);
      } else if (params.get("tab") === "chat") {
        setActiveTab("chat");
      }
    } catch {
      // ignore URL errors
    }
  }, []);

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
    applyAppTheme(appTheme);
    saveAppTheme(appTheme);
  }, [appTheme]);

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
    localStorage.setItem(
      "amigo_connected_links",
      JSON.stringify(connectedLinks)
    );
  }, [connectedLinks]);

  useEffect(() => {
    try {
      localStorage.setItem("amigo_saved_chats", JSON.stringify(savedChats));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedChats]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "amigo_saved_summaries",
        JSON.stringify(savedSummaries)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [savedSummaries]);

  useEffect(() => {
    try {
      const serializable = messages.slice(-50).map((m) =>
        m.attachments && m.attachments.length > 0
          ? {
              ...m,
              attachments: m.attachments.map((att) =>
                att.previewUrl?.startsWith("blob:")
                  ? { ...att, previewUrl: undefined }
                  : att
              ),
            }
          : m
      );
      localStorage.setItem("amigo_messages", JSON.stringify(serializable));
    } catch {
      // Ignore storage quota errors when many image thumbnails exist
    }
  }, [messages]);

  useEffect(() => {
    const onOpenProfile = () => setAccountModalOpen(true);
    window.addEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
    return () => window.removeEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
  }, []);

  useEffect(() => {
    localStorage.setItem(
      "amigo_brain_preference",
      JSON.stringify(brainPreference)
    );
  }, [brainPreference]);

  const handleChangeBrainPreference = useCallback(
    (next: BrainPreference) => {
      const normalized: BrainPreference = {
        mode: "manual",
        provider: next.provider === "Groq" ? "Groq" : "Gemini",
        model: next.model || "gemini-3.5-flash-lite",
      };
      setBrainPreference(normalized);
      if (normalized.model) {
        const matched = keysStatus?.availableBrains?.find(
          (b) =>
            b.model === normalized.model &&
            (!normalized.provider || b.provider === normalized.provider)
        );
        if (matched) {
          setActiveBrain({
            provider: matched.provider,
            model: matched.model,
            modelLabel: matched.modelLabel,
            accountLabel: matched.accountLabel,
            maskedKey: null,
            routingMode: "manual",
          });
        }
      }
    },
    [keysStatus]
  );

  const refreshKeysStatus = useCallback(
    async (withProbe = false) => {
      setKeysStatusLoading(true);
      try {
        const next = await fetchSystemKeysStatus(withProbe);
        if (next) {
          setKeysStatus(next);
          setActiveBrain((curr) => {
            if (curr) return { ...curr, routingMode: "manual" };
            if (brainPreference.model) {
              const matched = next.availableBrains?.find(
                (b) => b.available && b.model === brainPreference.model
              );
              if (matched) {
                return {
                  provider: matched.provider,
                  model: matched.model,
                  modelLabel: matched.modelLabel,
                  accountLabel: matched.accountLabel,
                  maskedKey: null,
                  routingMode: "manual",
                };
              }
            }
            return next.activeDefault
              ? { ...next.activeDefault, routingMode: "manual" }
              : null;
          });
        }
      } finally {
        setKeysStatusLoading(false);
      }
    },
    [brainPreference]
  );

  useEffect(() => {
    void refreshKeysStatus(false);
  }, [refreshKeysStatus]);

  useEffect(() => {
    if (settingsOpen || brainPickerOpen) {
      void refreshKeysStatus(true);
    }
  }, [settingsOpen, brainPickerOpen, refreshKeysStatus]);

  const handleProfileReady = useCallback(
    (profile: AccountProfile, user: FirebaseUser, existsInCloud: boolean) => {
      const local = loadAccountProfile();
      const sameUser = !local.uid || local.uid === user.uid;
      const merged: AccountProfile = {
        ...(sameUser ? local : {}),
        ...profile,
        uid: user.uid,
        email: profile.email || user.email || (sameUser ? local.email : ""),
        fullName:
          profile.fullName ||
          (sameUser ? local.fullName : "") ||
          user.displayName ||
          "",
        phone: profile.phone || (sameUser ? local.phone : "") || "",
        postalCode:
          profile.postalCode || (sameUser ? local.postalCode : "") || "",
        postalAddress:
          profile.postalAddress || (sameUser ? local.postalAddress : "") || "",
      };
      setFirebaseUser(user);
      setProfileExistsInCloud(existsInCloud);
      saveAccountProfile(merged);
      setAccountProfile(merged);

      void loadConnectedLinksFromFirestore(user)
        .then((cloudLinks) => {
          setConnectedLinks((localLinks) => {
            const cloudIds = new Set(cloudLinks.map((c) => c.id));
            const localOnly = localLinks.filter((l) => !cloudIds.has(l.id));
            for (const unsynced of localOnly) {
              void createConnectedLinkInFirestore(user, unsynced).catch(
                () => {}
              );
            }
            return [...cloudLinks, ...localOnly];
          });
        })
        .catch(() => {
          // Keep cached local links if Firestore fetch fails
        });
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

  const handleSaveAccountProfile = async (
    next: AccountProfile
  ): Promise<void> => {
    const withUid: AccountProfile = {
      ...next,
      uid: firebaseUser?.uid ?? next.uid,
      email: next.email || firebaseUser?.email || accountProfile.email,
    };
    saveAccountProfile(withUid);
    setAccountProfile(withUid);

    if (firebaseUser) {
      try {
        const saved = await saveUserProfileToFirestore(
          firebaseUser,
          {
            fullName: withUid.fullName,
            phone: withUid.phone,
            postalCode: withUid.postalCode ?? "",
            postalAddress: withUid.postalAddress,
          },
          profileExistsInCloud
        );
        const merged: AccountProfile = { ...withUid, ...saved };
        setProfileExistsInCloud(true);
        saveAccountProfile(merged);
        setAccountProfile(merged);
      } catch {
        // Error logged by handleFirestoreError; local profile stays saved
      }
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

  const addConnectedLink = (
    name: string,
    url: string,
    kind: ConnectedLinkKind = "app",
    notes = ""
  ) => {
    const safeUrl = normalizeSafeLinkUrl(url);
    const trimmedName = name.trim().slice(0, 120);
    if (!safeUrl || !trimmedName) return;
    const item: ConnectedLink = {
      id: `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      url: safeUrl,
      kind: kind === "page" ? "page" : "app",
      notes: notes.trim().slice(0, 500),
      enabled: true,
      date: formatDate(lang),
    };
    setConnectedLinks((prev) => [item, ...prev]);
    if (firebaseUser) {
      void createConnectedLinkInFirestore(firebaseUser, item).catch(() => {});
    }
  };

  const updateConnectedLink = (
    id: string,
    name: string,
    url: string,
    kind: ConnectedLinkKind,
    notes: string
  ) => {
    const safeUrl = normalizeSafeLinkUrl(url);
    const trimmedName = name.trim().slice(0, 120);
    if (!safeUrl || !trimmedName) return;
    const normalizedKind: ConnectedLinkKind = kind === "page" ? "page" : "app";
    const trimmedNotes = notes.trim().slice(0, 500);
    const existing = connectedLinks.find((l) => l.id === id);
    const enabled = existing ? existing.enabled : true;

    setConnectedLinks((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              name: trimmedName,
              url: safeUrl,
              kind: normalizedKind,
              notes: trimmedNotes,
            }
          : l
      )
    );
    if (firebaseUser) {
      void updateConnectedLinkInFirestore(firebaseUser, id, {
        name: trimmedName,
        url: safeUrl,
        kind: normalizedKind,
        notes: trimmedNotes,
        enabled,
      }).catch(() => {});
    }
  };

  const toggleConnectedLink = (id: string) => {
    const target = connectedLinks.find((l) => l.id === id);
    if (!target) return;
    const nextEnabled = !target.enabled;
    setConnectedLinks((prev) =>
      prev.map((l) => (l.id === id ? { ...l, enabled: nextEnabled } : l))
    );
    if (firebaseUser) {
      void updateConnectedLinkInFirestore(firebaseUser, id, {
        name: target.name,
        url: target.url,
        kind: target.kind,
        notes: target.notes,
        enabled: nextEnabled,
      }).catch(() => {});
    }
  };

  const deleteConnectedLink = (id: string) => {
    setConnectedLinks((prev) => prev.filter((l) => l.id !== id));
    if (firebaseUser) {
      void deleteConnectedLinkInFirestore(firebaseUser, id).catch(() => {});
    }
  };

  const buildUserProfileContext = (): AgentUserProfileContext => {
    const latestStored = loadAccountProfile();
    const guard = loadSmartGuardState();
    return {
      fullName:
        accountProfile.fullName ||
        latestStored.fullName ||
        firebaseUser?.displayName ||
        "",
      email:
        accountProfile.email || firebaseUser?.email || latestStored.email || "",
      phone: accountProfile.phone || latestStored.phone || "",
      postalCode: accountProfile.postalCode || latestStored.postalCode || "",
      postalAddress:
        accountProfile.postalAddress || latestStored.postalAddress || "",
      country: accountProfile.country || latestStored.country || "",
      smartGuardEnabled: guard.enabled,
      protectionMode: guard.protectionMode,
    };
  };

  const activeEmail = (accountProfile.email || firebaseUser?.email || "").trim();
  const emailHref = activeEmail ? `mailto:${activeEmail}` : "mailto:";
  const emailTooltip = activeEmail
    ? `${copy.openEmailBtn} (${activeEmail})`
    : copy.openEmailBtn;

  const buildAppLiveContext = (): AppLiveContext => {
    const openModals: string[] = [];
    if (settingsOpen) openModals.push("settings");
    if (brainPickerOpen) openModals.push("brainPicker");
    if (chatParamsOpen) openModals.push("chatParams");
    if (accountModalOpen) openModals.push("accountProfile");
    return {
      activeTab,
      themeMode: appTheme.mode,
      themeAccent: appTheme.accent === "custom" ? appTheme.customHex || "custom" : appTheme.accent,
      activeBrainLabel: activeBrain?.modelLabel || activeBrain?.provider,
      brainMode: brainPreference.mode,
      emailButtonHref: emailHref,
      openModals,
      counts: {
        skills: skills.length,
        enabledRules: agreementRules.filter((r) => r.enabled).length,
        commands: commands.length,
        enabledLinks: connectedLinks.filter((l) => l.enabled).length,
        messages: messages.length,
      },
    };
  };

  const applyProfilePatchFromAgent = (patch: {
    fullName?: string;
    phone?: string;
    postalCode?: string;
    postalAddress?: string;
    country?: string;
  }) => {
    const latest = { ...loadAccountProfile(), ...accountProfile };
    const updated: AccountProfile = {
      ...latest,
      ...(patch.fullName ? { fullName: patch.fullName } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
      ...(patch.postalCode !== undefined
        ? { postalCode: patch.postalCode }
        : {}),
      ...(patch.postalAddress !== undefined
        ? { postalAddress: patch.postalAddress }
        : {}),
      ...(patch.country !== undefined ? { country: patch.country } : {}),
    };
    handleSaveAccountProfile(updated);
  };

  const buildContextSummary = () => {
    const profile = buildUserProfileContext();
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
    const entriesList = skillEntries
      .slice(0, 20)
      .map((entry) => {
        const skillName =
          skills.find((s) => s.id === entry.skillId)?.skillName ?? "سجل";
        const pairs = Object.entries(entry.values)
          .filter(([, v]) => String(v).trim().length > 0)
          .map(([k, v]) => `${k}: ${v}`)
          .join(" | ");
        return `- [${skillName}] (${entry.createdAt}) ${pairs}`;
      })
      .join("\n");

    const personalLines = [
      profile.fullName ? `الاسم الكامل: ${profile.fullName}` : "",
      profile.email ? `البريد الإلكتروني: ${profile.email}` : "",
      profile.phone ? `رقم الهاتف: ${profile.phone}` : "",
      profile.postalCode ? `الرمز البريدي: ${profile.postalCode}` : "",
      profile.postalAddress ? `العنوان البريدي: ${profile.postalAddress}` : "",
      profile.country ? `البلد: ${profile.country}` : "",
    ]
      .filter(Boolean)
      .join(" | ");

    return [
      `تاريخ اليوم: ${formatDate(lang)} ${formatTime()}`,
      `المظهر الحالي للتطبيق: اللون ${appTheme.customHex || appTheme.accent} | الوضع ${appTheme.mode === "dark" ? "داكن" : "فاتح"}`,
      personalLines
        ? `البيانات الشخصية للمستخدم: ${personalLines}`
        : "البيانات الشخصية للمستخدم: غير مكتملة بعد",
      `قواعد الاتفاق المفعّلة: ${activeRules} من أصل ${agreementRules.length}`,
      `الأوامر المحفوظة: ${commands.length}`,
      `المهارات المكتسبة: ${skills.length}`,
      `الروابط والتطبيقات المرتبطة: ${connectedLinks.filter((l) => l.enabled).length} مفعّل من أصل ${connectedLinks.length}`,
      formatGpsForContext(gpsFix, gpsAddress, navDestination, lang),
      skillList ? `تفاصيل المهارات:\n${skillList}` : "",
      entriesList ? `السجلات المحفوظة في المهارات:\n${entriesList}` : "",
      commandList ? `الأوامر الجاهزة:\n${commandList}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const handleClearChat = () => {
    setMessages([makeWelcomeMessage(lang)]);
  };

  const handleSaveChat = (title: string) => {
    const serializable = messages.map((m) =>
      m.attachments && m.attachments.length > 0
        ? {
            ...m,
            attachments: m.attachments.map((att) =>
              att.previewUrl?.startsWith("blob:")
                ? { ...att, previewUrl: undefined }
                : att
            ),
          }
        : m
    );
    const record: SavedChatRecord = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || (lang === "fr" ? "Discussion AMIGO1" : "محادثة AMIGO1"),
      date: formatDate(lang),
      messageCount: serializable.length,
      messages: serializable,
    };
    setSavedChats((prev) => [record, ...prev.slice(0, 29)]);
  };

  const handleClearWithSaveCommand = (commandName: string, commandPrompt: string) => {
    addCommand(
      commandName,
      commandPrompt,
      lang === "fr" ? "Sauvegardé avant effacement" : "حُفظ قبل مسح المحادثة"
    );
    setMessages([makeWelcomeMessage(lang)]);
  };

  const handleSummarizeAndSave = async (): Promise<SavedChatSummary | null> => {
    setSummarizingChat(true);
    setSummaryError(null);
    try {
      const payload = messages
        .filter((m) => m.text.trim().length > 0)
        .map((m) => ({ sender: m.sender, text: m.text }));
      const result = await summarizeConversation(payload, lang);
      if (result.error || !result.summary) {
        setSummaryError(
          result.error ||
            (lang === "fr"
              ? "Impossible de résumer la discussion."
              : "تعذّر تلخيص المحادثة حالياً.")
        );
        return null;
      }
      const item: SavedChatSummary = {
        id: `sum-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: result.title,
        summary: result.summary,
        date: formatDate(lang),
      };
      setSavedSummaries((prev) => [item, ...prev.slice(0, 49)]);
      return item;
    } finally {
      setSummarizingChat(false);
    }
  };

  const handleRestoreChat = (record: SavedChatRecord) => {
    if (Array.isArray(record.messages) && record.messages.length > 0) {
      setMessages(record.messages);
      setActiveTab("chat");
    }
  };

  const handleDeleteSavedChat = (id: string) => {
    setSavedChats((prev) => prev.filter((c) => c.id !== id));
  };

  const handleDeleteSummary = (id: string) => {
    setSavedSummaries((prev) => prev.filter((s) => s.id !== id));
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      agreementRules,
      commands,
      skills,
      skillEntries,
      connectedLinks,
      savedChats,
      savedSummaries,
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

  const addSkillEntryFromAgent = (
    skillName: string,
    values: Record<string, string>
  ) => {
    const normalized = skillName.trim().toLowerCase();
    const match =
      skills.find((s) => s.skillName.trim().toLowerCase() === normalized) ||
      skills.find((s) =>
        s.skillName.trim().toLowerCase().includes(normalized)
      );
    if (!match) return;
    addSkillEntry(match.id, values);
  };

  const toggleRuleFromAgent = (title: string, enabled: boolean) => {
    const normalized = title.trim().toLowerCase();
    setAgreementRules((prev) =>
      prev.map((r) =>
        r.title.trim().toLowerCase() === normalized ||
        r.title.trim().toLowerCase().includes(normalized)
          ? { ...r, enabled }
          : r
      )
    );
  };

  const updateRuleFromAgent = (
    title: string,
    newTitle: string | undefined,
    rule: string,
    enabled?: boolean
  ) => {
    const normalized = title.trim().toLowerCase();
    setAgreementRules((prev) =>
      prev.map((r) =>
        r.title.trim().toLowerCase() === normalized ||
        r.title.trim().toLowerCase().includes(normalized)
          ? {
              ...r,
              title: newTitle?.trim() || r.title,
              rule: rule.trim() || r.rule,
              enabled: enabled !== undefined ? enabled : r.enabled,
            }
          : r
      )
    );
  };

  const deleteRuleFromAgent = (title: string) => {
    const normalized = title.trim().toLowerCase();
    setAgreementRules((prev) =>
      prev.filter(
        (r) =>
          r.title.trim().toLowerCase() !== normalized &&
          !r.title.trim().toLowerCase().includes(normalized)
      )
    );
  };

  const deleteCommandFromAgent = (name: string) => {
    const normalized = name.trim().toLowerCase();
    setCommands((prev) =>
      prev.filter(
        (c) =>
          c.name.trim().toLowerCase() !== normalized &&
          !c.name.trim().toLowerCase().includes(normalized)
      )
    );
  };

  const deleteSkillFromAgent = (skillName: string) => {
    const normalized = skillName.trim().toLowerCase();
    const target = skills.find(
      (s) =>
        s.skillName.trim().toLowerCase() === normalized ||
        s.skillName.trim().toLowerCase().includes(normalized)
    );
    if (target) {
      deleteSkill(target.id);
    }
  };

  const toggleLinkFromAgent = (name: string, enabled: boolean) => {
    const normalized = name.trim().toLowerCase();
    const target =
      connectedLinks.find((l) => l.name.trim().toLowerCase() === normalized) ||
      connectedLinks.find((l) =>
        l.name.trim().toLowerCase().includes(normalized)
      );
    if (!target) return;
    setConnectedLinks((prev) =>
      prev.map((l) => (l.id === target.id ? { ...l, enabled } : l))
    );
    if (firebaseUser) {
      void updateConnectedLinkInFirestore(firebaseUser, target.id, {
        name: target.name,
        url: target.url,
        kind: target.kind,
        notes: target.notes,
        enabled,
      }).catch(() => {});
    }
  };

  const deleteLinkFromAgent = (name: string) => {
    const normalized = name.trim().toLowerCase();
    const target =
      connectedLinks.find((l) => l.name.trim().toLowerCase() === normalized) ||
      connectedLinks.find((l) =>
        l.name.trim().toLowerCase().includes(normalized)
      );
    if (target) {
      deleteConnectedLink(target.id);
    }
  };

  const handleOpenAction = (action: ExecutedAction) => {
    if (
      action.type === "addAgreementRule" ||
      action.type === "toggleAgreementRule" ||
      action.type === "updateAgreementRule" ||
      action.type === "deleteAgreementRule"
    ) {
      setActiveTab("rules");
    } else if (action.type === "saveCommand" || action.type === "deleteCommand") {
      setActiveTab("commands");
    } else if (
      action.type === "learnAndBuildSkill" ||
      action.type === "addSkillEntry" ||
      action.type === "deleteSkill"
    ) {
      setActiveTab("skills");
    } else if (
      action.type === "addConnectedLink" ||
      action.type === "toggleConnectedLink" ||
      action.type === "deleteConnectedLink" ||
      action.type === "fetchConnectedPage"
    ) {
      setActiveTab("links");
    } else if (action.type === "navigateTab") {
      setActiveTab(action.payload.tab);
    } else if (action.type === "updateUserProfile") {
      setAccountModalOpen(true);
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
        onUpdateProfile: applyProfilePatchFromAgent,
      },
      lang,
      skills,
      agreementRules,
      false,
      buildUserProfileContext()
    );

    return learned;
  };

  const handleSend = async (
    overrideText?: string,
    attachments?: PreparedAttachment[],
    overrideBrainPreference?: BrainPreference
  ) => {
    const userText = (overrideText ?? input).trim();
    const hasAttachments = Boolean(attachments && attachments.length > 0);
    if ((!userText && !hasAttachments) || loading) return;

    const effectiveBrainPreference = overrideBrainPreference ?? brainPreference;
    const requiresMediaSupport = Boolean(
      attachments?.some((a) => Boolean(a.payload.base64Data))
    );

    if (!overrideText) {
      setInput("");
    }
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: userText,
      timestamp: formatTime(),
      ...(hasAttachments
        ? { attachments: attachments!.map((a) => a.display) }
        : {}),
    };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setLoading(true);

    const agentMessages = updatedMessages.map((m, idx) =>
      idx === updatedMessages.length - 1 && hasAttachments
        ? {
            sender: m.sender,
            text: m.text,
            attachments: attachments!.map((a) => a.payload),
          }
        : { sender: m.sender, text: m.text }
    );

    const computeClientFallbackSuggestion = (): BrainSwitchSuggestion | undefined => {
      const candidate = keysStatus?.availableBrains?.find(
        (b) =>
          b.available &&
          b.model !== effectiveBrainPreference.model &&
          (!requiresMediaSupport || b.supportsMedia)
      );
      if (!candidate) return undefined;
      return {
        provider: candidate.provider,
        model: candidate.model,
        modelLabel: candidate.modelLabel,
        accountLabel: candidate.accountLabel,
      };
    };

    const buildAgentCallbacks = (): AgentCallbacks => ({
      onAddRule: addAgreementRule,
      onSaveCommand: addCommand,
      onLearnSkill: addSkill,
      onUpdateProfile: applyProfilePatchFromAgent,
      onAddSkillEntry: addSkillEntryFromAgent,
      onToggleRule: toggleRuleFromAgent,
      onUpdateRule: updateRuleFromAgent,
      onDeleteRule: deleteRuleFromAgent,
      onDeleteCommand: deleteCommandFromAgent,
      onDeleteSkill: deleteSkillFromAgent,
      onAddLink: addConnectedLink,
      onToggleLink: toggleLinkFromAgent,
      onDeleteLink: deleteLinkFromAgent,
      onNavigateTab: (tab) => setActiveTab(tab),
      onSetLang: (nextLang) => setLang(nextLang),
      onSetTheme: (patch: {
        accent?: ThemeAccentId;
        customHex?: string;
        mode?: ThemeMode;
      }) => {
        setAppTheme((prev) => {
          const validHex = normalizeHexColor(patch.customHex);
          const nextAccent: ThemeAccentId = validHex
            ? "custom"
            : patch.accent ?? prev.accent;
          return {
            accent: nextAccent,
            ...(nextAccent === "custom"
              ? { customHex: validHex ?? prev.customHex }
              : {}),
            mode: patch.mode ?? prev.mode,
          };
        });
      },
    });

    try {
      const result = await askAmigoAgent(
        agentMessages,
        buildContextSummary(),
        buildAgentCallbacks(),
        lang,
        skills,
        agreementRules,
        useWebSearch,
        buildUserProfileContext(),
        connectedLinks,
        effectiveBrainPreference,
        buildAppLiveContext()
      );

      if (result.provider && result.model) {
        setActiveBrain({
          provider: result.provider,
          model: result.model,
          modelLabel: result.modelLabel || result.provider,
          accountLabel: result.accountLabel || result.provider,
          maskedKey: result.maskedKey ?? null,
          routingMode: "manual",
        });
      }

      if (result.missingKeys) {
        const missingSet = new Set(result.missingKeys);
        setKeysStatus((prev) =>
          prev
            ? {
                ...prev,
                missingKeys: result.missingKeys!,
                items: prev.items.map((item) => ({
                  ...item,
                  configured: !missingSet.has(item.key),
                })),
              }
            : prev
        );
      }

      const errorId = `a-${Date.now()}`;
      const suggestedBrain = result.isError
        ? result.suggestedBrain ?? computeClientFallbackSuggestion()
        : undefined;

      if (result.isError) {
        failedRetriesRef.current[errorId] = {
          text: userText,
          attachments,
        };
      }

      const aiMsg: ChatMessage = {
        id: errorId,
        sender: "ai",
        text: result.reply,
        timestamp: formatTime(),
        actions: result.actions,
        sources: result.sources,
        modelProvider: result.modelProvider,
        modelUsed: result.modelUsed,
        modelLabel: result.modelLabel,
        accountLabel: result.accountLabel,
        maskedKey: result.maskedKey,
        routingMode: "manual",
        isError: result.isError,
        ...(result.failedBrain ? { failedBrain: result.failedBrain } : {}),
        ...(suggestedBrain ? { suggestedBrain } : {}),
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      const errorId = `a-${Date.now()}`;
      failedRetriesRef.current[errorId] = {
        text: userText,
        attachments,
      };
      const fallbackSuggestion = computeClientFallbackSuggestion();
      const fallbackMsg: ChatMessage = {
        id: errorId,
        sender: "ai",
        text:
          lang === "fr"
            ? "Une erreur inattendue est survenue. Aucun changement de cerveau automatique n'a été effectué."
            : "حدث خطأ غير متوقع أثناء إرسال الرسالة. لم يتم التبديل بين العقول تلقائياً.",
        timestamp: formatTime(),
        routingMode: "manual",
        isError: true,
        ...(fallbackSuggestion ? { suggestedBrain: fallbackSuggestion } : {}),
      };
      setMessages((prev) => [...prev, fallbackMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleApproveBrainSwitch = (
    errorMsgId: string,
    target: BrainSwitchSuggestion
  ) => {
    if (loading) return;
    const approvedPref: BrainPreference = {
      mode: "manual",
      provider: target.provider,
      model: target.model,
    };
    handleChangeBrainPreference(approvedPref);

    setMessages((prev) =>
      prev.map((m) =>
        m.id === errorMsgId ? { ...m, switchResolved: true } : m
      )
    );

    const savedRetry = failedRetriesRef.current[errorMsgId];
    if (savedRetry) {
      delete failedRetriesRef.current[errorMsgId];
      void handleSend(savedRetry.text, savedRetry.attachments, approvedPref);
      return;
    }

    const idx = messages.findIndex((m) => m.id === errorMsgId);
    const slice = idx > 0 ? messages.slice(0, idx) : messages;
    const lastUser = [...slice].reverse().find((m) => m.sender === "user");
    if (lastUser?.text?.trim()) {
      void handleSend(lastUser.text, undefined, approvedPref);
    }
  };

  const handleSupervisorCommand = async (commandText: string) => {
    const trimmed = commandText.trim();
    if (!trimmed || loading || closingSession) return;

    const userCmdMsg: ChatMessage = {
      id: `sup-u-${Date.now()}`,
      sender: "user",
      text: trimmed,
      timestamp: formatTime(),
      isSupervisor: true,
    };
    const nextMessages = [...messages, userCmdMsg];
    setMessages(nextMessages);
    setLoading(true);

    const callbacks: AgentCallbacks = {
      onAddRule: addAgreementRule,
      onSaveCommand: addCommand,
      onLearnSkill: addSkill,
      onUpdateProfile: applyProfilePatchFromAgent,
      onAddSkillEntry: addSkillEntryFromAgent,
      onToggleRule: toggleRuleFromAgent,
      onUpdateRule: updateRuleFromAgent,
      onDeleteRule: deleteRuleFromAgent,
      onDeleteCommand: deleteCommandFromAgent,
      onDeleteSkill: deleteSkillFromAgent,
      onAddLink: addConnectedLink,
      onToggleLink: toggleLinkFromAgent,
      onDeleteLink: deleteLinkFromAgent,
      onNavigateTab: (tab) => setActiveTab(tab),
      onSetLang: (nextLang) => setLang(nextLang),
      onSetTheme: (patch) => {
        setAppTheme((prev) => {
          const validHex = normalizeHexColor(patch.customHex);
          const nextAccent: ThemeAccentId = validHex
            ? "custom"
            : patch.accent ?? prev.accent;
          return {
            accent: nextAccent,
            ...(nextAccent === "custom"
              ? { customHex: validHex ?? prev.customHex }
              : {}),
            mode: patch.mode ?? prev.mode,
          };
        });
      },
    };

    try {
      const recentMessages = nextMessages
        .filter((m) => !m.isError && !m.id.startsWith("welcome-") && m.text.trim().length > 0)
        .slice(-14)
        .map((m) => ({ sender: m.sender, text: m.text }));

      const result = await runAmigoSupervisorCommand({
        command: trimmed,
        recentMessages,
        contextSummary: buildContextSummary(),
        callbacks,
        lang,
        skills,
        agreementRules,
        userProfile: buildUserProfileContext(),
        connectedLinks,
        appContext: buildAppLiveContext(),
      });

      const supAiMsg: ChatMessage = {
        id: `sup-a-${Date.now()}`,
        sender: "ai",
        text: result.reply,
        timestamp: formatTime(),
        actions: result.actions,
        isSupervisor: true,
        isError: result.isError,
        modelLabel: lang === "fr" ? "AMIGO1 Superviseur" : "AMIGO1 المراقب",
        modelUsed: result.supervisorModel,
      };
      setMessages((prev) => [...prev, supAiMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleCloseSession = async () => {
    if (loading || closingSession) return;
    const payload = messages
      .filter(
        (m) =>
          !m.isError &&
          !m.id.startsWith("welcome-") &&
          !m.isSessionCloseout &&
          m.text.trim().length > 0
      )
      .map((m) => ({ sender: m.sender, text: m.text }));
    if (payload.length === 0) return;

    setClosingSession(true);
    try {
      const result = await closeSessionWithAmigo(payload, lang);
      if (result.error || !result.summary) {
        setMessages((prev) => [
          ...prev,
          {
            id: `close-err-${Date.now()}`,
            sender: "ai",
            text:
              result.error ||
              (lang === "fr"
                ? "Impossible de clôturer la session pour le moment."
                : "تعذّر إغلاق الجلسة وتلخيصها حالياً."),
            timestamp: formatTime(),
            isError: true,
            isSupervisor: true,
          },
        ]);
        return;
      }

      handleSaveChat(result.title);
      const summaryRecord: SavedChatSummary = {
        id: `sum-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: result.title,
        summary: result.summary,
        date: formatDate(lang),
        keyPoints: result.keyPoints,
        closedByAmigo: true,
      };
      setSavedSummaries((prev) => [summaryRecord, ...prev.slice(0, 49)]);

      const closeoutMsg: ChatMessage = {
        id: `closeout-${Date.now()}`,
        sender: "ai",
        text: result.summary,
        timestamp: formatTime(),
        isSessionCloseout: true,
        isSupervisor: true,
        closeoutTitle: result.title,
        closeoutKeyPoints: result.keyPoints,
        ...(result.suggestedRule
          ? { closeoutSuggestedRule: { ...result.suggestedRule, saved: false } }
          : {}),
        modelLabel: lang === "fr" ? "AMIGO1 Superviseur" : "AMIGO1 المراقب",
      };
      setMessages((prev) => [...prev, closeoutMsg]);
    } finally {
      setClosingSession(false);
    }
  };

  const handleApproveCloseoutRule = (
    msgId: string,
    rule: { title: string; rule: string }
  ) => {
    addAgreementRule(rule.title, rule.rule);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.closeoutSuggestedRule
          ? {
              ...m,
              closeoutSuggestedRule: {
                ...m.closeoutSuggestedRule,
                saved: true,
              },
            }
          : m
      )
    );
  };

  const handleRunCommand = (prompt: string) => {
    setActiveTab("chat");
    void handleSend(prompt);
  };

  const handleCheckLinkWithAmigo = (link: ConnectedLink) => {
    const prompt =
      lang === "fr"
        ? `Vérifie les dernières actualités et l'état de "${link.name}" (${link.url})${
            link.notes ? ` — objectif : ${link.notes}` : ""
          }.`
        : `تفقد لي آخر الأخبار وحالة "${link.name}" عبر الرابط ${link.url}${
            link.notes ? ` (ملاحظة المتابعة: ${link.notes})` : ""
          }.`;
    setActiveTab("chat");
    void handleSend(prompt);
  };

  const handleSyncCallExchange = useCallback(
    (entry: {
      userText?: string;
      aiText: string;
      visualObservation?: string;
      modelUsed?: string;
    }) => {
      const nowTime = formatTime();
      const stamp = Date.now();
      const nextBatch: ChatMessage[] = [];
      if (entry.userText?.trim()) {
        nextBatch.push({
          id: `vcall-u-${stamp}-${Math.random().toString(36).slice(2, 5)}`,
          sender: "user",
          text: entry.userText.trim(),
          timestamp: nowTime,
        });
      }
      const aiBody = entry.visualObservation?.trim()
        ? `${lang === "fr" ? "[Caméra]" : "[رؤية الكاميرا]"} ${entry.visualObservation.trim()}\n${entry.aiText.trim()}`
        : entry.aiText.trim();
      if (aiBody) {
        nextBatch.push({
          id: `vcall-a-${stamp + 1}-${Math.random().toString(36).slice(2, 5)}`,
          sender: "ai",
          text: aiBody,
          timestamp: nowTime,
          modelLabel:
            entry.modelUsed === "Gemini 4 Live"
              ? "Gemini 4 Live"
              : "Gemini 3.1 Flash Lite",
        });
      }
      if (nextBatch.length > 0) {
        setMessages((prev) => [...prev, ...nextBatch]);
      }
    },
    [lang]
  );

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
    {
      id: "links",
      label: copy.navLinks,
      icon: Link2,
      count: connectedLinks.filter((l) => l.enabled).length,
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
          postalCode={accountProfile.postalCode}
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
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                  {copy.brand}
                </span>
                <a
                  href={emailHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={emailTooltip}
                  title={emailTooltip}
                  className="inline-flex items-center justify-center p-2 text-white bg-blue-800/80 hover:bg-blue-800 border border-blue-400/30 rounded-lg shadow-sm transition-colors min-h-[36px] min-w-[36px] shrink-0"
                >
                  <Mail className="w-4 h-4 text-blue-200" />
                </a>
              </div>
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
              profile={accountProfile}
              onSaveProfile={handleSaveAccountProfile}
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
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>{copy.overviewLinks}</span>
              <span className="font-mono tabular-nums text-white">
                {connectedLinks.filter((l) => l.enabled).length}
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
        <header className="lg:hidden sticky top-0 z-30 h-14 px-2 sm:px-3 bg-blue-700 text-white shadow-sm flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            <span className="text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              {copy.brand}
            </span>
            <a
              href={emailHref}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={emailTooltip}
              title={emailTooltip}
              className="inline-flex items-center justify-center p-2 text-white bg-blue-800/80 hover:bg-blue-800 border border-blue-400/30 rounded-lg shadow-sm transition-colors min-h-[34px] min-w-[34px] shrink-0"
            >
              <Mail className="w-4 h-4 text-blue-200" />
            </a>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <SmartGuardHeaderControl
              lang={lang}
              appName="AMIGO1"
              profile={accountProfile}
              onSaveProfile={handleSaveAccountProfile}
            />
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              aria-label={lang === "fr" ? "Profil personnel" : "الصفحة الشخصية"}
              title={
                accountProfile.fullName ||
                (lang === "fr" ? "Profil personnel" : "الصفحة الشخصية")
              }
              className="inline-flex items-center justify-center p-1.5 text-blue-50 hover:text-white hover:bg-white/15 rounded-lg transition-colors min-h-[34px] min-w-[34px]"
            >
              <User className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleLang}
              aria-label={copy.langSwitch}
              title={copy.langSwitch}
              className="inline-flex items-center gap-1 px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium text-blue-50 hover:text-white hover:bg-white/15 rounded-lg transition-colors min-h-[34px] whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{lang === "fr" ? "ع" : "FR"}</span>
              <span className="hidden sm:inline">{copy.langSwitch}</span>
            </button>
            <button
              type="button"
              onClick={() => setFloatingEnabled((prev) => !prev)}
              aria-label={
                floatingEnabled
                  ? lang === "fr"
                    ? "Masquer AMIGO1 flottant"
                    : "إخفاء فقاعة AMIGO1 العائمة"
                  : lang === "fr"
                    ? "Activer AMIGO1 flottant"
                    : "تشغيل AMIGO1 كفقاعة عائمة فوق الشاشة"
              }
              aria-pressed={floatingEnabled}
              title={
                lang === "fr"
                  ? "AMIGO1 flottant"
                  : "AMIGO1 العائم فوق الشاشة"
              }
              className={`inline-flex items-center justify-center p-1.5 rounded-lg transition-colors min-h-[34px] min-w-[34px] ${
                floatingEnabled
                  ? "bg-white/25 text-white ring-1 ring-white/40"
                  : "text-blue-50 hover:text-white hover:bg-white/15"
              }`}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={copy.settingsTitle}
              title={copy.settingsTitle}
              className="inline-flex items-center justify-center p-1.5 text-blue-50 hover:text-white hover:bg-white/15 rounded-lg transition-colors min-h-[34px] min-w-[34px]"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="relative flex-1 min-h-0 overflow-hidden pb-16 lg:pb-0 bg-slate-100">
          {profileSavedNotice && (
            <div className="fixed top-16 lg:top-4 inset-x-4 sm:inset-x-auto sm:end-6 z-40 pointer-events-none flex justify-center sm:justify-end">
              <div className="px-4 py-2.5 rounded-xl bg-teal-700 text-white text-xs sm:text-sm font-semibold shadow-lg">
                {lang === "fr"
                  ? "Compte enregistré."
                  : "تم حفظ الحساب بنجاح."}
              </div>
            </div>
          )}
          {activeTab === "chat" && (
            <ChatView
              lang={lang}
              messages={messages}
              input={input}
              loading={loading}
              closingSession={closingSession}
              copy={copy}
              useWebSearch={useWebSearch}
              activeBrain={activeBrain ?? keysStatus?.activeDefault ?? null}
              brainPreference={brainPreference}
              configuredKeysCount={
                keysStatus
                  ? keysStatus.items.length - keysStatus.missingKeys.length
                  : undefined
              }
              totalKeysCount={keysStatus ? keysStatus.items.length : undefined}
              onOpenBrainPicker={() => setBrainPickerOpen(true)}
              onOpenChatParams={() => {
                setSummaryError(null);
                setChatParamsOpen(true);
              }}
              onToggleWebSearch={() => setUseWebSearch((prev) => !prev)}
              onInputChange={setInput}
              onSend={handleSend}
              onSupervisorCommand={handleSupervisorCommand}
              onCloseSession={handleCloseSession}
              onApproveCloseoutRule={handleApproveCloseoutRule}
              onApproveBrainSwitch={handleApproveBrainSwitch}
              onClearChat={handleClearChat}
              onOpenAction={handleOpenAction}
              onOpenVideoCall={() => setVideoCallOpen(true)}
              onOpenNavigation={() => setNavOpen(true)}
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
              lang={lang}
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

          {activeTab === "links" && (
            <LinksView
              links={connectedLinks}
              copy={copy}
              onAddLink={addConnectedLink}
              onUpdateLink={updateConnectedLink}
              onToggleLink={toggleConnectedLink}
              onDeleteLink={deleteConnectedLink}
              onCheckLink={handleCheckLinkWithAmigo}
              onAskInChat={() => setActiveTab("chat")}
            />
          )}
        </main>

        {/* Mobile Fixed Blue Bottom Navigation */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 pb-safe bg-blue-700 text-white shadow-[0_-2px_10px_rgba(15,23,42,0.12)] grid grid-cols-5 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] sm:text-[11px] font-medium transition-colors min-h-[44px] my-1 rounded-xl ${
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

        <ChatParamsModal
          open={chatParamsOpen}
          lang={lang}
          messages={messages}
          savedChats={savedChats}
          savedSummaries={savedSummaries}
          summarizing={summarizingChat}
          summaryError={summaryError}
          onSaveChat={handleSaveChat}
          onClearWithSaveCommand={handleClearWithSaveCommand}
          onSummarizeAndSave={handleSummarizeAndSave}
          onRestoreChat={handleRestoreChat}
          onDeleteSavedChat={handleDeleteSavedChat}
          onDeleteSummary={handleDeleteSummary}
          onClose={() => setChatParamsOpen(false)}
        />

        <BrainPickerModal
          open={brainPickerOpen}
          lang={lang}
          activeBrain={activeBrain ?? keysStatus?.activeDefault ?? null}
          status={keysStatus}
          loading={keysStatusLoading}
          preference={brainPreference}
          onChangePreference={handleChangeBrainPreference}
          onRefresh={() => void refreshKeysStatus(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onClose={() => setBrainPickerOpen(false)}
        />

        <SettingsModal
          open={settingsOpen}
          lang={lang}
          copy={copy}
          theme={appTheme}
          onChangeTheme={setAppTheme}
          userEmail={firebaseUser?.email ?? accountProfile.email}
          activeBrain={activeBrain}
          keysStatus={keysStatus}
          keysStatusLoading={keysStatusLoading}
          brainPreference={brainPreference}
          onChangeBrainPreference={handleChangeBrainPreference}
          onRefreshKeysStatus={() => void refreshKeysStatus(true)}
          onSignOut={handleSignOut}
          onClose={() => setSettingsOpen(false)}
          onToggleLang={handleToggleLang}
          onExportBackup={handleExportBackup}
          onClearChat={handleClearChat}
          floatingEnabled={floatingEnabled}
          onToggleFloating={() => setFloatingEnabled((prev) => !prev)}
          onOpenFloatingWindow={() => setOpenPipToken((t) => t + 1)}
        />

        <AccountProfileModal
          isOpen={accountModalOpen}
          profile={accountProfile}
          lang={lang}
          onClose={() => setAccountModalOpen(false)}
          onSaveProfile={async (next) => {
            await handleSaveAccountProfile(next);
            setProfileSavedNotice(true);
            window.setTimeout(() => setProfileSavedNotice(false), 2600);
          }}
          appName="AMIGO1"
        />

        <VideoCallModal
          open={videoCallOpen}
          lang={lang}
          userName={accountProfile.fullName}
          contextSummary={buildContextSummary()}
          chatHistory={messages
            .filter(
              (m) =>
                !m.isError &&
                !m.id.startsWith("welcome-") &&
                m.text.trim().length > 0
            )
            .slice(-14)
            .map((m) => ({
              role: m.sender,
              text: m.text.trim().slice(0, 320),
            }))}
          agreementRules={agreementRules}
          brainPreference={brainPreference}
          onSyncExchange={handleSyncCallExchange}
          onClose={(summary?: VideoCallSummaryPayload) => {
            setVideoCallOpen(false);
            if (!summary) return;
            // If all call exchanges were already live-synced, only post a closing card when there are extra recommendations/choices
            if (
              summary.syncedToChat &&
              !summary.bestChoiceTitle &&
              summary.recommendations.length === 0
            ) {
              return;
            }
            const mins = Math.floor(summary.durationSeconds / 60);
            const secs = summary.durationSeconds % 60;
            const durText = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
            const parts: string[] = [
              lang === "fr"
                ? `Appel vidéo terminé (${durText})`
                : `تم إنهاء الاتصال المرئي (${durText})`,
            ];
            if (summary.lastObservation && !summary.syncedToChat) {
              parts.push(
                lang === "fr"
                  ? `• Observation caméra : ${summary.lastObservation}`
                  : `• ما رآه AMIGO1: ${summary.lastObservation}`
              );
            }
            if (summary.bestChoiceTitle) {
              parts.push(
                lang === "fr"
                  ? `• Meilleur choix : ${summary.bestChoiceTitle}`
                  : `• أحسن حل مقترح: ${summary.bestChoiceTitle}`
              );
            }
            if (summary.recommendations.length > 0) {
              parts.push(
                summary.recommendations.map((r) => `  - ${r}`).join("\n")
              );
            }
            const lastAi = [...summary.highlights]
              .reverse()
              .find((h) => h.role === "ai");
            if (lastAi && !summary.bestChoiceTitle && !summary.syncedToChat) {
              parts.push(
                lang === "fr"
                  ? `• Dernier conseil : ${lastAi.text}`
                  : `• آخر نصيحة: ${lastAi.text}`
              );
            }
            setMessages((prev) => [
              ...prev,
              {
                id: `vcall-${Date.now()}`,
                sender: "ai",
                text: parts.join("\n"),
                timestamp: formatTime(),
                modelLabel:
                  summary.modeUsed === "live"
                    ? "Gemini 4 Live"
                    : "Gemini 3.1 Flash Lite",
              },
            ]);
          }}
        />
        <NavigationModal
          open={navOpen}
          lang={lang}
          userName={accountProfile.fullName}
          contextSummary={buildContextSummary()}
          agreementRules={agreementRules}
          brainPreference={brainPreference}
          gpsFix={gpsFix}
          gpsAddress={gpsAddress}
          onUpdateGps={(fix, addr) => {
            setGpsFix(fix);
            if (addr) setGpsAddress(addr);
          }}
          onDestinationChange={setNavDestination}
          onClose={() => setNavOpen(false)}
        />
        <FloatingAmigoWidget
          enabled={floatingEnabled}
          hiddenTemporarily={videoCallOpen || navOpen}
          lang={lang}
          messages={messages}
          loading={loading}
          activeBrain={activeBrain ?? keysStatus?.activeDefault ?? null}
          openPipRequestToken={openPipToken}
          onSend={(text) => {
            void handleSend(text);
          }}
          onSupervisorCommand={(text) => {
            void handleSupervisorCommand(text);
          }}
          onOpenVideoCall={() => setVideoCallOpen(true)}
          onOpenNavigation={() => setNavOpen(true)}
          onOpenChat={() => setActiveTab("chat")}
          onDisable={() => setFloatingEnabled(false)}
        />
      </div>
        </SmartGuardGate>
      </AuthOnboardingGate>
      <OfflineIndicator lang={lang} />
    </ErrorBoundary>
  );
}
