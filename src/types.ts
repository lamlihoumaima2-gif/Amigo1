export type AppLang = "ar" | "fr";

export type AppTab = "chat" | "skills" | "rules" | "commands" | "links";

export type ConnectedLinkKind = "app" | "page";

export interface ConnectedLink {
  id: string;
  name: string;
  url: string;
  kind: ConnectedLinkKind;
  notes: string;
  enabled: boolean;
  date: string;
}

export interface AgreementRule {
  id: string;
  title: string;
  rule: string;
  enabled: boolean;
  date: string;
}

export interface SavedCommand {
  id: string;
  name: string;
  prompt: string;
  description: string;
  date: string;
}

export interface SavedChatRecord {
  id: string;
  title: string;
  date: string;
  messageCount: number;
  messages: ChatMessage[];
}

export interface SavedChatSummary {
  id: string;
  title: string;
  summary: string;
  date: string;
  keyPoints?: string[];
  closedByAmigo?: boolean;
}

export interface LearnedSkill {
  id: string;
  skillName: string;
  understoodSummary: string;
  rules: string[];
  requiredFields: string[];
  createdAt: string;
}

export interface SkillEntry {
  id: string;
  skillId: string;
  values: Record<string, string>;
  createdAt: string;
}

export type ExecutedAction =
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
        kind: ConnectedLinkKind;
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
        tab: AppTab;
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
        lang: AppLang;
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

export interface AgentUserProfileContext {
  fullName?: string;
  email?: string;
  phone?: string;
  postalCode?: string;
  postalAddress?: string;
  country?: string;
  smartGuardEnabled?: boolean;
  protectionMode?: string;
}

export interface AppLiveContext {
  activeTab: AppTab;
  themeMode: "light" | "dark";
  themeAccent: string;
  activeBrainLabel?: string;
  brainMode: BrainSelectionMode;
  emailButtonHref?: string;
  openModals: string[];
  counts: {
    skills: number;
    enabledRules: number;
    commands: number;
    enabledLinks: number;
    messages: number;
  };
}

export interface GroundingSource {
  url: string;
  title?: string;
}

export interface ChatAttachmentPayload {
  id: string;
  kind: "image" | "audio" | "file";
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64Data?: string;
  textContent?: string;
}

export interface ChatMessageAttachment {
  id: string;
  kind: "image" | "audio" | "file";
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl?: string;
  textPreview?: string;
}

export type BrainSelectionMode = "manual";

export interface BrainSwitchSuggestion {
  provider: "Gemini" | "Groq";
  model: string;
  modelLabel: string;
  accountLabel: string;
}

export interface AvailableBrainOption {
  id: string;
  provider: "Gemini" | "Groq";
  model: string;
  modelLabel: string;
  accountLabel: string;
  speedTagAr: string;
  speedTagFr: string;
  available: boolean;
  supportsMedia: boolean;
  supportsWebSearch: boolean;
}

export interface BrainPreference {
  mode: BrainSelectionMode;
  provider?: "Gemini" | "Groq";
  model?: string;
}

export interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
  attachments?: ChatMessageAttachment[];
  actions?: ExecutedAction[];
  sources?: GroundingSource[];
  modelProvider?: string;
  modelUsed?: string;
  modelLabel?: string;
  accountLabel?: string;
  maskedKey?: string | null;
  routingMode?: BrainSelectionMode;
  isError?: boolean;
  failedBrain?: BrainSwitchSuggestion;
  suggestedBrain?: BrainSwitchSuggestion;
  switchResolved?: boolean;
  isSupervisor?: boolean;
  isSessionCloseout?: boolean;
  closeoutTitle?: string;
  closeoutKeyPoints?: string[];
  closeoutSuggestedRule?: {
    title: string;
    rule: string;
    saved?: boolean;
  };
}

export interface EnvVarStatusItem {
  key: string;
  category: "ai" | "github" | "vercel";
  configured: boolean;
  maskedValue: string | null;
  isSecret: boolean;
}

export interface ProviderKeyInfo {
  provider: string;
  accountLabel: string;
  configured: boolean;
  maskedKey: string | null;
  defaultModel: string;
  defaultModelLabel: string;
}

export interface ActiveBrainState {
  provider: string;
  model: string;
  modelLabel: string;
  accountLabel: string;
  maskedKey: string | null;
  routingMode?: BrainSelectionMode;
}

export interface SystemProbeStatus {
  groq?: {
    httpStatus?: number;
    ok: boolean;
    code?: string | null;
    message?: string;
  };
  github?: {
    httpStatus?: number;
    ok: boolean;
    canPush?: boolean | null;
    message?: string;
  };
}

export interface SystemKeysStatus {
  items: EnvVarStatusItem[];
  missingKeys: string[];
  configuredKeys: string[];
  providers: ProviderKeyInfo[];
  availableBrains?: AvailableBrainOption[];
  githubReady: boolean;
  vercelReady: boolean;
  activeDefault: ActiveBrainState | null;
  probes?: SystemProbeStatus;
}

export interface AppCopy {
  brand: string;
  openEmailBtn: string;
  openEmailShort: string;
  langSwitch: string;
  welcome: string;
  navChat: string;
  navSkills: string;
  navRules: string;
  navCommands: string;
  navLinks: string;
  overviewSkills: string;
  overviewRules: string;
  overviewCommands: string;
  overviewLinks: string;
  settingsTitle: string;
  settingsSubtitle: string;
  settingsLanguage: string;
  settingsTheme: string;
  themeLight: string;
  themeDark: string;
  settingsBackup: string;
  settingsBackupDesc: string;
  settingsClearChat: string;
  settingsClearChatDesc: string;
  settingsAccount: string;
  settingsSignOut: string;
  close: string;
  cancel: string;
  save: string;
  delete: string;
  edit: string;
  add: string;
  send: string;
  clearChat: string;
  chatPlaceholder: string;
  chatTitle: string;
  chatSubtitle: string;
  chatThinking: string;
  sourcesLabel: string;
  openAction: string;
  copyMessage: string;
  copiedMessage: string;
  attachFileBtn: string;
  recordVoiceBtn: string;
  stopRecordingBtn: string;
  cancelRecordingBtn: string;
  recordingActive: string;
  removeAttachment: string;
  voiceClipLabel: string;
  webSearchBtn: string;
  chatParamsBtn: string;
  screenConnectionBtn: string;
  screenConnectionActive: string;
  videoCallBtn: string;
  videoCallDesc: string;
  cameraInChatBtn: string;
  cameraInChatActive: string;
  cameraLookNowBtn: string;
  cameraVoiceReplyBtn: string;
  supervisorModeBtn: string;
  supervisorModeActive: string;
  supervisorPlaceholder: string;
  closeSessionBtn: string;
  closeSessionTitle: string;
  attachmentTooLarge: string;
  attachmentUnsupported: string;
  attachmentLimitReached: string;
  micPermissionError: string;
  starterPrompts: string[];
  skillsTitle: string;
  skillsSubtitle: string;
  skillsNewLabel: string;
  skillsNewPlaceholder: string;
  skillsAnalyzeBtn: string;
  skillsAnalyzing: string;
  skillsConfirmTitle: string;
  skillsConfirmBtn: string;
  skillsBuilding: string;
  skillsEmpty: string;
  skillsAddEntry: string;
  skillsNoEntries: string;
  skillsFieldsLabel: string;
  skillsRulesLabel: string;
  skillsEntriesLabel: string;
  rulesTitle: string;
  rulesSubtitle: string;
  rulesAddTitle: string;
  rulesTitlePlaceholder: string;
  rulesBodyPlaceholder: string;
  rulesEmpty: string;
  rulesActive: string;
  rulesPaused: string;
  rulesAskChat: string;
  rulesSearch: string;
  commandsTitle: string;
  commandsSubtitle: string;
  commandsAddTitle: string;
  commandsNamePlaceholder: string;
  commandsDescPlaceholder: string;
  commandsPromptPlaceholder: string;
  commandsEmpty: string;
  commandsRun: string;
  commandsAskChat: string;
  commandsSearch: string;
  linksTitle: string;
  linksSubtitle: string;
  linksAddTitle: string;
  linksNamePlaceholder: string;
  linksUrlPlaceholder: string;
  linksNotesPlaceholder: string;
  linksKindApp: string;
  linksKindPage: string;
  linksFilterAll: string;
  linksFilterApps: string;
  linksFilterPages: string;
  linksSearch: string;
  linksEmpty: string;
  linksActive: string;
  linksPaused: string;
  linksOpen: string;
  linksCheckWithAmigo: string;
  linksAskChat: string;
  linksInvalidUrl: string;
}

export const COPY: Record<AppLang, AppCopy> = {
  ar: {
    brand: "AMIGO1",
    openEmailBtn: "فتح الإيميل",
    openEmailShort: "الإيميل",
    langSwitch: "FR",
    welcome:
      "مرحباً! أنا AMIGO1 مساعدك الشخصي الذكي. يمكنني البحث في الويب، وتذكّر قواعد الاتفاق الخاصة بك، وحفظ أوامرك الجاهزة، وبناء مهارات جديدة مخصصة لك. كيف أساعدك اليوم؟",
    navChat: "المحادثة",
    navSkills: "المهارات",
    navRules: "قواعد الاتفاق",
    navCommands: "الأوامر",
    navLinks: "الروابط",
    overviewSkills: "المهارات المكتسبة",
    overviewRules: "القواعد المفعّلة",
    overviewCommands: "الأوامر المحفوظة",
    overviewLinks: "الروابط المرتبطة",
    settingsTitle: "الإعدادات",
    settingsSubtitle: "إدارة اللغة والمظهر والنسخ الاحتياطي والحساب",
    settingsLanguage: "لغة الواجهة",
    settingsTheme: "لون ومظهر التطبيق",
    themeLight: "فاتح",
    themeDark: "داكن",
    settingsBackup: "تصدير نسخة احتياطية",
    settingsBackupDesc: "تنزيل جميع المهارات والقواعد والأوامر بصيغة JSON",
    settingsClearChat: "مسح المحادثة",
    settingsClearChatDesc: "إعادة بدء المحادثة من رسالة الترحيب",
    settingsAccount: "الحساب المتصل",
    settingsSignOut: "تسجيل الخروج",
    close: "إغلاق",
    cancel: "إلغاء",
    save: "حفظ",
    delete: "حذف",
    edit: "تعديل",
    add: "إضافة",
    send: "إرسال",
    clearChat: "محادثة جديدة",
    chatPlaceholder: "اكتب طلبك هنا... أو اطلب حفظ قاعدة أو أمر أو مهارة",
    chatTitle: "المساعد الشخصي",
    chatSubtitle: "يتبع قواعدك ويبني مهاراتك ويبحث لك مباشرة",
    chatThinking: "جارٍ التفكير...",
    sourcesLabel: "المصادر",
    openAction: "عرض",
    copyMessage: "نسخ",
    copiedMessage: "تم النسخ",
    attachFileBtn: "ملف أو صورة",
    recordVoiceBtn: "تسجيل صوتي",
    stopRecordingBtn: "إيقاف وحفظ",
    cancelRecordingBtn: "إلغاء",
    recordingActive: "جارٍ التسجيل الصوتي...",
    removeAttachment: "إزالة المرفق",
    voiceClipLabel: "رسالة صوتية",
    webSearchBtn: "بحث الويب",
    chatParamsBtn: "براميتر المحادثة",
    screenConnectionBtn: "زر التواصل",
    screenConnectionActive: "متصل برؤية الشاشة",
    videoCallBtn: "اتصال مرئي",
    videoCallDesc: "مكالمة فيديو مباشرة مع AMIGO1",
    cameraInChatBtn: "فتح الكاميرا",
    cameraInChatActive: "الكاميرا مدمجة",
    cameraLookNowBtn: "انظر الآن",
    cameraVoiceReplyBtn: "رد صوتي",
    supervisorModeBtn: "أمر لـ AMIGO1",
    supervisorModeActive: "المراقب AMIGO1",
    supervisorPlaceholder:
      "اكتب أمراً مباشراً لـ AMIGO1 المراقب (مثلاً: احفظ هذه المعلومة كمهارة أو سجل هذا القرار في قواعد الاتفاق)...",
    closeSessionBtn: "إغلاق الجلسة",
    closeSessionTitle: "ملخص إغلاق الجلسة — AMIGO1 المراقب",
    attachmentTooLarge: "حجم الملف كبير جداً (الحد الأقصى 2.8 ميجابايت للمرفق).",
    attachmentUnsupported: "نوع الملف غير مدعوم. يمكنك إرسال الصور، الصوت، PDF أو الملفات النصية.",
    attachmentLimitReached: "يمكن إرفاق 3 ملفات كحد أقصى في الرسالة الواحدة.",
    micPermissionError: "تعذّر الوصول إلى الميكروفون أو أن التسجيل غير مدعوم في هذا المتصفح.",
    starterPrompts: [
      "أضف قاعدة اتفاق: أجب دائماً باختصار ووضوح في نقاط.",
      "احفظ أمراً باسم (خطة اليوم) يرتّب مهامي حسب الأولوية.",
      "ابحث لي عن آخر أخبار الذكاء الاصطناعي اليوم.",
    ],
    skillsTitle: "المهارات المكتسبة",
    skillsSubtitle: "علّم AMIGO1 ميزات جديدة بحقول وقواعد مخصصة",
    skillsNewLabel: "صف المهارة الجديدة التي تريد إضافتها",
    skillsNewPlaceholder:
      "مثال: أريد مهارة لتسجيل المصاريف اليومية (التاريخ، الفئة، المبلغ، ملاحظة)...",
    skillsAnalyzeBtn: "تحليل الفكرة",
    skillsAnalyzing: "جارٍ التحليل...",
    skillsConfirmTitle: "تأكيد فهم المهارة قبل البناء",
    skillsConfirmBtn: "تأكيد وبناء المهارة",
    skillsBuilding: "جارٍ البناء...",
    skillsEmpty: "لا توجد مهارات مكتسبة بعد. ابدأ بوصف أول مهارة تريدها بالأعلى.",
    skillsAddEntry: "إضافة سجل جديد",
    skillsNoEntries: "لا توجد سجلات محفوظة لهذه المهارة بعد.",
    skillsFieldsLabel: "الحقول",
    skillsRulesLabel: "القواعد",
    skillsEntriesLabel: "السجلات",
    rulesTitle: "قواعد الاتفاق",
    rulesSubtitle: "تعليمات دائمة يلتزم بها AMIGO1 في جميع المحادثات",
    rulesAddTitle: "إضافة قاعدة جديدة",
    rulesTitlePlaceholder: "عنوان القاعدة (مثال: أسلوب الإجابة)",
    rulesBodyPlaceholder: "اكتب التعليمات التي يجب على المساعد اتباعها دائماً...",
    rulesEmpty: "لا توجد قواعد اتفاق بعد. أضف قاعدة لتوجيه أسلوب AMIGO1.",
    rulesActive: "مفعّلة",
    rulesPaused: "متوقفة",
    rulesAskChat: "إضافة عبر المحادثة",
    rulesSearch: "ابحث في القواعد...",
    commandsTitle: "الأوامر المحفوظة",
    commandsSubtitle: "مهام وطلبات جاهزة يمكنك تشغيلها بنقرة واحدة",
    commandsAddTitle: "حفظ أمر جديد",
    commandsNamePlaceholder: "اسم الأمر (مثال: ملخص بريد)",
    commandsDescPlaceholder: "وصف مختصر (اختياري)",
    commandsPromptPlaceholder: "النص الكامل الذي سيتم إرساله للمساعد...",
    commandsEmpty: "لا توجد أوامر محفوظة بعد. أنشئ أمراً سريعاً لتوفير الوقت.",
    commandsRun: "تشغيل",
    commandsAskChat: "إنشاء عبر المحادثة",
    commandsSearch: "ابحث في الأوامر...",
    linksTitle: "الروابط والتطبيقات المرتبطة",
    linksSubtitle: "أسماء وعناوين التطبيقات والصفحات التي يشرف عليها AMIGO1 ويتابع أخبارها",
    linksAddTitle: "ربط تطبيق أو صفحة جديدة",
    linksNamePlaceholder: "اسم التطبيق أو الصفحة (مثال: تطبيق الأخبار، صفحة الإدارة)",
    linksUrlPlaceholder: "الرابط (مثال: https://example.com)",
    linksNotesPlaceholder: "ملاحظات أو دور المتابعة (اختياري: مراقبة الأخبار، جلب التحديثات...)",
    linksKindApp: "تطبيق",
    linksKindPage: "صفحة",
    linksFilterAll: "الكل",
    linksFilterApps: "التطبيقات",
    linksFilterPages: "الصفحات",
    linksSearch: "ابحث باسم التطبيق أو الصفحة أو الرابط...",
    linksEmpty: "لا توجد تطبيقات أو صفحات مرتبطة بعد. أضف أول رابط بالأعلى ليشرف عليه AMIGO1.",
    linksActive: "مرتبط",
    linksPaused: "متوقف",
    linksOpen: "فتح الرابط",
    linksCheckWithAmigo: "فحص عبر AMIGO1",
    linksAskChat: "إضافة عبر المحادثة",
    linksInvalidUrl: "يرجى إدخال رابط صحيح يبدأ بـ https:// أو http://",
  },
  fr: {
    brand: "AMIGO1",
    openEmailBtn: "Ouvrir l'e-mail",
    openEmailShort: "E-mail",
    langSwitch: "AR",
    welcome:
      "Bonjour ! Je suis AMIGO1, votre assistant personnel intelligent. Je peux effectuer des recherches web, retenir vos règles d'accord, enregistrer vos commandes rapides et construire de nouvelles compétences sur mesure. Comment puis-je vous aider ?",
    navChat: "Discussion",
    navSkills: "Compétences",
    navRules: "Règles",
    navCommands: "Commandes",
    navLinks: "Liens",
    overviewSkills: "Compétences apprises",
    overviewRules: "Règles actives",
    overviewCommands: "Commandes enregistrées",
    overviewLinks: "Liens connectés",
    settingsTitle: "Paramètres",
    settingsSubtitle: "Langue, thème, sauvegarde et gestion du compte",
    settingsLanguage: "Langue de l'interface",
    settingsTheme: "Couleur et thème",
    themeLight: "Clair",
    themeDark: "Sombre",
    settingsBackup: "Exporter une sauvegarde",
    settingsBackupDesc: "Télécharger vos compétences, règles et commandes en JSON",
    settingsClearChat: "Effacer la discussion",
    settingsClearChatDesc: "Redémarrer la conversation depuis le message d'accueil",
    settingsAccount: "Compte connecté",
    settingsSignOut: "Se déconnecter",
    close: "Fermer",
    cancel: "Annuler",
    save: "Enregistrer",
    delete: "Supprimer",
    edit: "Modifier",
    add: "Ajouter",
    send: "Envoyer",
    clearChat: "Nouvelle discussion",
    chatPlaceholder:
      "Écrivez votre demande... ou demandez d'ajouter une règle, commande ou compétence",
    chatTitle: "Assistant personnel",
    chatSubtitle: "Suit vos règles, crée vos compétences et recherche en direct",
    chatThinking: "Réflexion en cours...",
    sourcesLabel: "Sources",
    openAction: "Ouvrir",
    copyMessage: "Copier",
    copiedMessage: "Copié",
    attachFileBtn: "Fichier / Image",
    recordVoiceBtn: "Message vocal",
    stopRecordingBtn: "Terminer",
    cancelRecordingBtn: "Annuler",
    recordingActive: "Enregistrement audio...",
    removeAttachment: "Retirer",
    voiceClipLabel: "Message vocal",
    webSearchBtn: "Recherche web",
    chatParamsBtn: "Paramètres du chat",
    screenConnectionBtn: "Bouton de liaison",
    screenConnectionActive: "Vision d'écran active",
    videoCallBtn: "Appel vidéo",
    videoCallDesc: "Appel vidéo en direct avec AMIGO1",
    cameraInChatBtn: "Caméra live",
    cameraInChatActive: "Caméra intégrée",
    cameraLookNowBtn: "Voir maintenant",
    cameraVoiceReplyBtn: "Réponse vocale",
    supervisorModeBtn: "Ordre AMIGO1",
    supervisorModeActive: "Superviseur AMIGO1",
    supervisorPlaceholder:
      "Donnez un ordre direct à AMIGO1 Superviseur (ex : enregistre ceci en compétence ou règle d'accord)...",
    closeSessionBtn: "Clôturer",
    closeSessionTitle: "Clôture de session — AMIGO1 Superviseur",
    attachmentTooLarge: "Fichier trop volumineux (max 2,8 Mo par pièce jointe).",
    attachmentUnsupported: "Format non pris en charge (images, audio, PDF ou fichiers texte).",
    attachmentLimitReached: "Maximum 3 pièces jointes par message.",
    micPermissionError: "Accès au microphone refusé ou non pris en charge par ce navigateur.",
    starterPrompts: [
      "Ajoute une règle : réponds toujours de façon claire et concise en points.",
      "Enregistre une commande (Plan du jour) qui classe mes tâches par priorité.",
      "Recherche les actualités importantes en intelligence artificielle.",
    ],
    skillsTitle: "Compétences apprises",
    skillsSubtitle:
      "Apprenez à AMIGO1 de nouvelles fonctionnalités avec champs et règles",
    skillsNewLabel: "Décrivez la nouvelle compétence souhaitée",
    skillsNewPlaceholder:
      "Ex : Je veux suivre mes dépenses quotidiennes (date, catégorie, montant, note)...",
    skillsAnalyzeBtn: "Analyser l'idée",
    skillsAnalyzing: "Analyse...",
    skillsConfirmTitle: "Confirmer la compréhension avant création",
    skillsConfirmBtn: "Confirmer et créer",
    skillsBuilding: "Création...",
    skillsEmpty:
      "Aucune compétence enregistrée. Décrivez votre première compétence ci-dessus.",
    skillsAddEntry: "Ajouter une entrée",
    skillsNoEntries: "Aucune entrée enregistrée pour cette compétence.",
    skillsFieldsLabel: "Champs",
    skillsRulesLabel: "Règles",
    skillsEntriesLabel: "Entrées",
    rulesTitle: "Règles d'accord",
    rulesSubtitle:
      "Instructions permanentes suivies par AMIGO1 dans chaque échange",
    rulesAddTitle: "Ajouter une règle",
    rulesTitlePlaceholder: "Titre de la règle (ex : Ton des réponses)",
    rulesBodyPlaceholder:
      "Écrivez l'instruction que l'assistant doit toujours respecter...",
    rulesEmpty:
      "Aucune règle définie. Ajoutez une règle pour personnaliser AMIGO1.",
    rulesActive: "Active",
    rulesPaused: "En pause",
    rulesAskChat: "Créer via le chat",
    rulesSearch: "Rechercher une règle...",
    commandsTitle: "Commandes enregistrées",
    commandsSubtitle:
      "Requêtes prêtes à l'emploi exécutables en un seul clic",
    commandsAddTitle: "Enregistrer une commande",
    commandsNamePlaceholder: "Nom (ex : Résumé e-mail)",
    commandsDescPlaceholder: "Description courte (optionnel)",
    commandsPromptPlaceholder: "Instruction complète envoyée à l'assistant...",
    commandsEmpty:
      "Aucune commande enregistrée. Créez un raccourci pour gagner du temps.",
    commandsRun: "Lancer",
    commandsAskChat: "Créer via le chat",
    commandsSearch: "Rechercher une commande...",
    linksTitle: "Liens & applications connectées",
    linksSubtitle: "Titres et adresses des applications et pages supervisées par AMIGO1",
    linksAddTitle: "Connecter une application ou page",
    linksNamePlaceholder: "Nom de l'application ou de la page (ex : Portail Admin, App News)",
    linksUrlPlaceholder: "Adresse URL (ex : https://exemple.com)",
    linksNotesPlaceholder: "Rôle ou instructions de suivi (optionnel : lire les actualités, surveiller...)",
    linksKindApp: "Application",
    linksKindPage: "Page",
    linksFilterAll: "Tout",
    linksFilterApps: "Applications",
    linksFilterPages: "Pages",
    linksSearch: "Rechercher par nom ou URL...",
    linksEmpty: "Aucune application ou page connectée. Ajoutez votre premier lien ci-dessus.",
    linksActive: "Connecté",
    linksPaused: "En pause",
    linksOpen: "Ouvrir",
    linksCheckWithAmigo: "Vérifier via AMIGO1",
    linksAskChat: "Ajouter via le chat",
    linksInvalidUrl: "Veuillez saisir une URL valide commençant par https:// ou http://",
  },
};

export type VideoFocusMode = "auto" | "face" | "decision";

export interface VideoCallSummaryPayload {
  durationSeconds: number;
  modeUsed: "live" | "turn";
  lastObservation: string;
  bestChoiceTitle: string;
  recommendations: string[];
  highlights: Array<{ role: "user" | "ai"; text: string }>;
  syncedToChat?: boolean;
}
