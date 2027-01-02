import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  Archive,
  ArrowUpRight,
  BookmarkPlus,
  Bot,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Loader2,
  Mic,
  Navigation,
  Paperclip,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  SwitchCamera,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { fetchAmigoTtsAudio } from "../services/amigoAgent";
import type {
  ActiveBrainState,
  AppCopy,
  AppLang,
  BrainPreference,
  BrainSwitchSuggestion,
  ChatMessage,
  ExecutedAction,
} from "../types";
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  formatBytes,
  formatDuration,
  pickSupportedAudioMimeType,
  prepareCameraSnapshotAttachment,
  prepareFileAttachment,
  prepareRecordedVoice,
  type PreparedAttachment,
} from "../utils/chatAttachments";
import {
  CAMERA_ZOOM_PRESETS,
  applyCameraZoom,
  getCameraVideoTransform,
  getZoomLabel,
  type CameraZoomState,
} from "../utils/cameraZoom";

interface ChatViewProps {
  lang: AppLang;
  messages: ChatMessage[];
  input: string;
  loading: boolean;
  closingSession?: boolean;
  copy: AppCopy;
  useWebSearch: boolean;
  activeBrain: ActiveBrainState | null;
  brainPreference: BrainPreference;
  configuredKeysCount?: number;
  totalKeysCount?: number;
  onOpenBrainPicker: () => void;
  onOpenChatParams: () => void;
  onToggleWebSearch: () => void;
  onInputChange: (val: string) => void;
  onSend: (overrideText?: string, attachments?: PreparedAttachment[]) => void;
  onSupervisorCommand: (commandText: string) => Promise<void> | void;
  onCloseSession: () => Promise<void> | void;
  onApproveCloseoutRule?: (
    msgId: string,
    rule: { title: string; rule: string }
  ) => void;
  onApproveBrainSwitch: (
    errorMsgId: string,
    target: BrainSwitchSuggestion
  ) => void;
  onClearChat: () => void;
  onOpenAction: (action: ExecutedAction) => void;
  onOpenVideoCall: () => void;
  onOpenNavigation: () => void;
}

const DIRECT_AMIGO_PREFIX_RE =
  /^(?:يا\s*[أا]ميجو\b|[أا]ميجو\s*[:،]|@amigo\b|amigo\s*[:،])/i;

function isDirectAmigoOrder(text: string): boolean {
  return DIRECT_AMIGO_PREFIX_RE.test(text.trim());
}

function isSafeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafePreviewSrc(raw: string | undefined): boolean {
  if (!raw) return false;
  return raw.startsWith("blob:") || raw.startsWith("data:image/");
}

export function ChatView({
  lang,
  messages,
  input,
  loading,
  closingSession = false,
  copy,
  useWebSearch,
  activeBrain,
  brainPreference,
  configuredKeysCount,
  totalKeysCount,
  onOpenBrainPicker,
  onOpenChatParams,
  onToggleWebSearch,
  onInputChange,
  onSend,
  onSupervisorCommand,
  onCloseSession,
  onApproveCloseoutRule,
  onApproveBrainSwitch,
  onClearChat,
  onOpenAction,
  onOpenVideoCall,
  onOpenNavigation,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stagedAttachments, setStagedAttachments] = useState<
    PreparedAttachment[]
  >([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [screenVisionActive, setScreenVisionActive] = useState(false);
  const [supervisorMode, setSupervisorMode] = useState(false);

  // Merged Live Camera directly inside Normal Chat
  const [inlineCameraOpen, setInlineCameraOpen] = useState(false);
  const [inlineCameraReady, setInlineCameraReady] = useState(false);
  const [inlineCameraFacing, setInlineCameraFacing] = useState<"user" | "environment">("user");
  const [inlineCameraError, setInlineCameraError] = useState<string | null>(null);
  const [inlineVoiceReply, setInlineVoiceReply] = useState(false);
  const [inlineZoomState, setInlineZoomState] = useState<CameraZoomState>({
    requested: 1,
    hardwareApplied: null,
    digitalScale: 1,
    isWideView: false,
  });

  const inlineVideoRef = useRef<HTMLVideoElement | null>(null);
  const inlineStreamRef = useRef<MediaStream | null>(null);
  const inlineTtsAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenMessageIdRef = useRef<string | null>(null);
  const inlineZoomRef = useRef<CameraZoomState>(inlineZoomState);

  useEffect(() => {
    inlineZoomRef.current = inlineZoomState;
  }, [inlineZoomState]);

  const toggleScreenVision = () => {
    const next = !screenVisionActive;
    setScreenVisionActive(next);
    if (next) {
      const noticeText =
        lang === "fr"
          ? "[Vision d'écran active : AMIGO1 est prêt à recevoir vos captures d'écran et analyses visuelles instantanées.]"
          : "[تم تفعيل زر التواصل: أصبح بإمكان AMIGO1 رؤية شاشتك عبر إرفاق لقطات الشاشة أو تحليل الواجهة فوراً.]";
      onInputChange(noticeText);
    }
  };

  const stopInlineVoiceAudio = () => {
    if (inlineTtsAudioRef.current) {
      try {
        inlineTtsAudioRef.current.pause();
        inlineTtsAudioRef.current.src = "";
      } catch {
        // ignore
      }
      inlineTtsAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const stopInlineCamera = () => {
    if (inlineStreamRef.current) {
      inlineStreamRef.current.getTracks().forEach((t) => t.stop());
      inlineStreamRef.current = null;
    }
    if (inlineVideoRef.current) {
      inlineVideoRef.current.srcObject = null;
    }
    setInlineCameraReady(false);
    setInlineCameraOpen(false);
    setInlineCameraError(null);
    stopInlineVoiceAudio();
  };

  const startInlineCamera = async (targetFacing: "user" | "environment" = inlineCameraFacing) => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setInlineCameraOpen(true);
      setInlineCameraReady(false);
      setInlineCameraError(
        lang === "fr"
          ? "La caméra n'est pas prise en charge par ce navigateur."
          : "الكاميرا غير مدعومة في هذا المتصفح."
      );
      return;
    }
    if (inlineStreamRef.current) {
      inlineStreamRef.current.getTracks().forEach((t) => t.stop());
      inlineStreamRef.current = null;
    }
    setInlineCameraOpen(true);
    setInlineCameraReady(false);
    setInlineCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: targetFacing },
          width: { ideal: 720 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      inlineStreamRef.current = stream;
      if (inlineVideoRef.current) {
        inlineVideoRef.current.srcObject = stream;
        await inlineVideoRef.current.play().catch(() => {});
      }
      setInlineCameraReady(true);
      const nextZoom = await applyCameraZoom(stream, inlineZoomRef.current.requested);
      setInlineZoomState(nextZoom);
      inlineZoomRef.current = nextZoom;
    } catch {
      setInlineCameraReady(false);
      setInlineCameraError(
        lang === "fr"
          ? "Impossible d'accéder à la caméra. Vérifiez les permissions du navigateur."
          : "تعذّر فتح الكاميرا. يرجى السماح بصلاحية الكاميرا من إعدادات المتصفح."
      );
    }
  };

  const handleSelectInlineZoom = async (zoomLevel: number) => {
    const nextZoom = await applyCameraZoom(inlineStreamRef.current, zoomLevel);
    setInlineZoomState(nextZoom);
    inlineZoomRef.current = nextZoom;
  };

  const toggleInlineCamera = () => {
    if (inlineCameraOpen) {
      stopInlineCamera();
    } else {
      void startInlineCamera(inlineCameraFacing);
    }
  };

  const handleFlipInlineCamera = () => {
    const nextFacing = inlineCameraFacing === "user" ? "environment" : "user";
    setInlineCameraFacing(nextFacing);
    void startInlineCamera(nextFacing);
  };

  const handleOpenFullVideoCall = () => {
    stopInlineCamera();
    onOpenVideoCall();
  };

  useEffect(() => {
    if (inlineCameraOpen && inlineStreamRef.current && inlineVideoRef.current) {
      if (inlineVideoRef.current.srcObject !== inlineStreamRef.current) {
        inlineVideoRef.current.srcObject = inlineStreamRef.current;
      }
      void inlineVideoRef.current.play().catch(() => {});
    }
  }, [inlineCameraOpen, inlineCameraReady]);

  useEffect(() => {
    if (!inlineVoiceReply || !inlineCameraOpen) return;
    const latest = messages[messages.length - 1];
    if (
      !latest ||
      latest.sender !== "ai" ||
      latest.isError ||
      latest.id.startsWith("welcome-") ||
      latest.id === lastSpokenMessageIdRef.current
    ) {
      return;
    }
    const textToSpeak = latest.text.trim().slice(0, 500);
    if (!textToSpeak) return;
    lastSpokenMessageIdRef.current = latest.id;

    let cancelled = false;
    void (async () => {
      stopInlineVoiceAudio();
      const audioBase64 = await fetchAmigoTtsAudio(textToSpeak, lang);
      if (cancelled) return;
      if (audioBase64) {
        try {
          const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
          inlineTtsAudioRef.current = audio;
          await audio.play();
          return;
        } catch {
          // fall back to speechSynthesis
        }
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          const utter = new SpeechSynthesisUtterance(textToSpeak);
          utter.lang = lang === "fr" ? "fr-FR" : "ar-SA";
          window.speechSynthesis.speak(utter);
        } catch {
          // ignore
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [inlineCameraOpen, inlineVoiceReply, lang, messages]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const cancelRecordingFlagRef = useRef(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  const stopRecordingTimerAndStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cancelRecordingFlagRef.current = true;
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopRecordingTimerAndStream();
      if (inlineStreamRef.current) {
        inlineStreamRef.current.getTracks().forEach((t) => t.stop());
        inlineStreamRef.current = null;
      }
      stopInlineVoiceAudio();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyMessage = async (msg: ChatMessage) => {
    const content = msg.text.trim();
    if (!content) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = content;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedMessageId(msg.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMessageId((curr) => (curr === msg.id ? null : curr));
      }, 1800);
    }
  };

  const canSend =
    (input.trim().length > 0 || stagedAttachments.length > 0) &&
    !loading &&
    !closingSession &&
    !isRecording;

  const hasUserMessages = messages.some((m) => m.sender === "user");
  const isSupervisorRouting =
    supervisorMode ||
    (stagedAttachments.length === 0 && isDirectAmigoOrder(input));

  const triggerSend = () => {
    if (!canSend) return;
    const trimmed = input.trim();
    if (
      trimmed.length > 0 &&
      stagedAttachments.length === 0 &&
      (supervisorMode || isDirectAmigoOrder(trimmed))
    ) {
      onInputChange("");
      void onSupervisorCommand(trimmed);
      return;
    }
    let toSend = [...stagedAttachments];
    if (
      inlineCameraOpen &&
      inlineCameraReady &&
      toSend.length < MAX_ATTACHMENTS_PER_MESSAGE
    ) {
      const camSnap = prepareCameraSnapshotAttachment(
        inlineVideoRef.current,
        lang === "fr" ? "camera-en-direct" : "لقطة-الكاميرا",
        inlineZoomRef.current.digitalScale
      );
      if (camSnap) {
        toSend = [...toSend, camSnap];
      }
    }
    setStagedAttachments([]);
    setAttachmentError(null);
    onSend(undefined, toSend.length > 0 ? toSend : undefined);
  };

  const handleSupervisorChip = (commandText: string) => {
    if (loading || closingSession) return;
    void onSupervisorCommand(commandText);
  };

  const handleInlineCameraLookNow = () => {
    if (loading || !inlineCameraOpen || !inlineCameraReady) return;
    const camSnap = prepareCameraSnapshotAttachment(
      inlineVideoRef.current,
      lang === "fr" ? "camera-en-direct" : "لقطة-الكاميرا",
      inlineZoomRef.current.digitalScale
    );
    if (!camSnap) return;
    const promptText =
      input.trim() ||
      (lang === "fr"
        ? "Regarde ce que je te montre à la caméra maintenant et continue notre conversation."
        : "انظر الآن إلى ما أريه لك بالكاميرا وتابع محادثتنا معي.");
    if (input.trim()) {
      onInputChange("");
    }
    onSend(promptText, [...stagedAttachments, camSnap].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
    setStagedAttachments([]);
    setAttachmentError(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      triggerSend();
    }
  };

  const handlePickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setAttachmentError(null);
    let remainingSlots = MAX_ATTACHMENTS_PER_MESSAGE - stagedAttachments.length;
    if (remainingSlots <= 0) {
      setAttachmentError(copy.attachmentLimitReached);
      return;
    }

    const accepted: PreparedAttachment[] = [];
    for (const file of files) {
      if (remainingSlots <= 0) {
        setAttachmentError(copy.attachmentLimitReached);
        break;
      }
      const res = await prepareFileAttachment(file);
      if (res.ok) {
        accepted.push(res.attachment);
        remainingSlots -= 1;
      } else {
        setAttachmentError(
          res.reason === "too_large"
            ? copy.attachmentTooLarge
            : copy.attachmentUnsupported
        );
      }
    }

    if (accepted.length > 0) {
      setStagedAttachments((prev) => [...prev, ...accepted]);
    }
  };

  const removeStagedAttachment = (id: string) => {
    setStagedAttachments((prev) => {
      const target = prev.find((a) => a.display.id === id);
      if (target?.display.previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(target.display.previewUrl);
      }
      return prev.filter((a) => a.display.id !== id);
    });
  };

  const startVoiceRecording = async () => {
    if (isRecording || loading) return;
    setAttachmentError(null);

    if (stagedAttachments.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      setAttachmentError(copy.attachmentLimitReached);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setAttachmentError(copy.micPermissionError);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];
      cancelRecordingFlagRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingFlagRef.current;
        const chunks = recordedChunksRef.current;
        const recMime = recorder.mimeType || mimeType || "audio/webm";
        recordedChunksRef.current = [];
        stopRecordingTimerAndStream();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (wasCancelled || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: recMime });
        if (blob.size < 200) return;

        const prepared = await prepareRecordedVoice(
          blob,
          copy.voiceClipLabel
        );
        if (!prepared.ok) {
          setAttachmentError(copy.attachmentTooLarge);
          return;
        }
        setStagedAttachments((prev) =>
          prev.length < MAX_ATTACHMENTS_PER_MESSAGE
            ? [...prev, prepared.attachment]
            : prev
        );
      };

      recorder.start(250);
      setRecordingSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev + 1 >= 120) {
            if (
              mediaRecorderRef.current &&
              mediaRecorderRef.current.state !== "inactive"
            ) {
              mediaRecorderRef.current.stop();
            }
            return 120;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      stopRecordingTimerAndStream();
      setIsRecording(false);
      setRecordingSeconds(0);
      setAttachmentError(copy.micPermissionError);
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    cancelRecordingFlagRef.current = cancel;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingTimerAndStream();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const showStarters = messages.length <= 1 && !loading;

  return (
    <div className="h-full flex flex-col bg-slate-100">
      {/* Header */}
      <div className="px-3 sm:px-6 py-2.5 sm:py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="min-w-0 shrink-0 sm:shrink">
          <h1 className="text-sm sm:text-lg font-bold text-slate-900 whitespace-nowrap">
            {copy.chatTitle}
          </h1>
          <p className="hidden sm:block text-xs text-slate-500 truncate">{copy.chatSubtitle}</p>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
          {(activeBrain || typeof totalKeysCount === "number") && (
            <button
              type="button"
              onClick={onOpenBrainPicker}
              title={
                activeBrain
                  ? `${activeBrain.modelLabel} · ${activeBrain.accountLabel}`
                  : copy.settingsTitle
              }
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors min-h-[38px] sm:min-h-[40px] max-w-[148px] sm:max-w-[260px] min-w-0"
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate text-[11px] sm:text-xs font-semibold">
                {activeBrain
                  ? activeBrain.modelLabel
                  : brainPreference.model
                    ? brainPreference.model
                    : lang === "fr"
                      ? "Cerveaux IA"
                      : "العقول السريعة"}
              </span>
              <span className="hidden sm:inline text-[10px] opacity-80 shrink-0">
                · {lang === "fr" ? "Manuel" : "يدوي"}
              </span>
              {typeof configuredKeysCount === "number" &&
                typeof totalKeysCount === "number" && (
                  <span className="hidden md:inline font-mono tabular-nums text-[11px] shrink-0">
                    {configuredKeysCount}/{totalKeysCount}
                  </span>
                )}
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenFullVideoCall}
            aria-label={copy.videoCallBtn}
            title={copy.videoCallDesc}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0 shadow-sm"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{copy.videoCallBtn}</span>
          </button>
          <button
            type="button"
            onClick={onOpenNavigation}
            aria-label={
              lang === "fr"
                ? "Navigation GPS & Caméra"
                : "الملاحة الحية GPS والكاميرا"
            }
            title={
              lang === "fr"
                ? "Navigation GPS gratuite + Caméra + Google Maps / Waze"
                : "الملاحة الحية GPS المجانية + الكاميرا + Google Maps / Waze"
            }
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0 shadow-sm"
          >
            <Navigation className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">
              {lang === "fr" ? "GPS" : "ملاحة"}
            </span>
          </button>
          <button
            type="button"
            disabled={loading || closingSession || !hasUserMessages}
            onClick={() => void onCloseSession()}
            aria-label={copy.closeSessionBtn}
            title={copy.closeSessionTitle}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-45 border border-indigo-200 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            {closingSession ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Archive className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">{copy.closeSessionBtn}</span>
          </button>
          <button
            type="button"
            onClick={onClearChat}
            aria-label={copy.clearChat}
            title={copy.clearChat}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{copy.clearChat}</span>
          </button>
        </div>
      </div>

      {/* Merged Inline Live Camera Dock inside Normal Chat */}
      {inlineCameraOpen && (
        <div className="px-4 sm:px-6 py-2.5 bg-slate-900 text-white border-b border-slate-700 shrink-0">
          <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="relative w-28 h-20 sm:w-32 sm:h-24 rounded-xl overflow-hidden bg-slate-800 border border-white/20 shrink-0 flex items-center justify-center">
                <video
                  ref={inlineVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    transform: getCameraVideoTransform(
                      inlineCameraFacing === "user",
                      inlineZoomState.digitalScale,
                      inlineZoomState.isWideView
                    ),
                  }}
                  className={`w-full h-full transition-transform duration-150 ${
                    inlineZoomState.isWideView ? "object-contain bg-black" : "object-cover"
                  } ${inlineCameraReady ? "opacity-100" : "opacity-0"}`}
                />
                {!inlineCameraReady && (
                  <div className="absolute inset-0 flex items-center justify-center text-slate-300 text-[11px] px-2 text-center">
                    {inlineCameraError ? (
                      <X className="w-5 h-5 text-rose-400" />
                    ) : (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    )}
                  </div>
                )}
                {inlineCameraReady && (
                  <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-[10px] font-bold text-white">
                    {lang === "fr" ? "DIRECT" : "مباشر"}
                  </span>
                )}
                {inlineCameraReady && inlineZoomState.requested !== 1 && (
                  <span
                    dir="ltr"
                    className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono font-bold text-amber-300"
                  >
                    {getZoomLabel(inlineZoomState.requested)}
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold text-emerald-300">
                  {copy.cameraInChatActive}
                </p>
                {inlineCameraError ? (
                  <p className="text-[11px] text-rose-300 leading-snug">
                    {inlineCameraError}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-300 leading-snug">
                    {lang === "fr"
                      ? "AMIGO1 voit votre caméra et garde toute la conversation ci-dessous en mémoire."
                      : "يرى AMIGO1 كاميرتك تلقائياً مع كل رسالة أو صوت ترسله، مع تذكّر كامل المحادثة السابقة."}
                  </p>
                )}
                {activeBrain?.provider === "Groq" && (
                  <button
                    type="button"
                    onClick={onOpenBrainPicker}
                    className="text-[11px] text-amber-300 hover:text-amber-200 underline text-start"
                  >
                    {lang === "fr"
                      ? "Groq ne lit pas la caméra : choisissez un cerveau Gemini ici."
                      : "عقل Groq الحالي نصّي فقط: اضغط هنا لاختيار عقل Gemini ليرى الكاميرا."}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <div
                dir="ltr"
                role="group"
                aria-label={lang === "fr" ? "Zoom caméra" : "تكبير وتصغير الكاميرا"}
                className="inline-flex items-center p-0.5 rounded-lg bg-black/45 border border-white/15 gap-0.5"
              >
                {CAMERA_ZOOM_PRESETS.map((z) => {
                  const active = inlineZoomState.requested === z;
                  return (
                    <button
                      key={z}
                      type="button"
                      disabled={!inlineCameraReady}
                      onClick={() => void handleSelectInlineZoom(z)}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono font-bold transition-colors min-h-[30px] disabled:opacity-45 ${
                        active
                          ? "bg-amber-400 text-slate-950"
                          : "text-slate-200 hover:bg-white/15"
                      }`}
                    >
                      {getZoomLabel(z)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={loading || !inlineCameraReady}
                onClick={handleInlineCameraLookNow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold min-h-[36px]"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.cameraLookNowBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleFlipInlineCamera}
                aria-label={lang === "fr" ? "Changer caméra" : "تبديل الكاميرا"}
                title={lang === "fr" ? "Changer caméra" : "تبديل الكاميرا"}
                className="inline-flex items-center justify-center p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white min-h-[36px] min-w-[36px]"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setInlineVoiceReply((prev) => !prev)}
                aria-pressed={inlineVoiceReply}
                title={copy.cameraVoiceReplyBtn}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium min-h-[36px] ${
                  inlineVoiceReply
                    ? "bg-blue-600 border-blue-400 text-white"
                    : "bg-white/10 border-white/15 text-slate-200 hover:bg-white/20"
                }`}
              >
                {inlineVoiceReply ? (
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">{copy.cameraVoiceReplyBtn}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenFullVideoCall}
                title={copy.videoCallBtn}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-medium min-h-[36px]"
              >
                <Video className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="hidden md:inline">{copy.videoCallBtn}</span>
              </button>
              <button
                type="button"
                onClick={stopInlineCamera}
                aria-label={copy.close}
                title={copy.close}
                className="inline-flex items-center justify-center p-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white min-h-[36px] min-w-[36px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Message List */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4"
      >
        <div className="max-w-3xl mx-auto space-y-4">
          {messages.map((msg) => {
            const isUser = msg.sender === "user";
            const isSup = Boolean(msg.isSupervisor);
            const isCloseout = Boolean(msg.isSessionCloseout);
            const bubbleTheme = isUser
              ? isSup
                ? "bg-indigo-700 text-white border border-indigo-500"
                : "bg-blue-700 text-white"
              : msg.isError
                ? "bg-red-50 text-red-800 border border-red-200"
                : isCloseout
                  ? "bg-indigo-50/80 text-slate-900 border-2 border-indigo-200"
                  : isSup
                    ? "bg-amber-50/70 text-slate-900 border border-amber-300"
                    : "bg-white text-slate-900 border border-slate-200";
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 space-y-2.5 ${bubbleTheme}`}
                >
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="font-medium flex items-center gap-1.5 min-w-0 opacity-85">
                      {!isUser &&
                        (isSup || isCloseout ? (
                          <ShieldCheck
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isCloseout ? "text-indigo-700" : "text-amber-700"
                            }`}
                          />
                        ) : (
                          <Bot className="w-3.5 h-3.5 shrink-0" />
                        ))}
                      <span className="truncate font-semibold">
                        {isUser
                          ? isSup
                            ? lang === "fr"
                              ? "Ordre → AMIGO1"
                              : "أمر → AMIGO1"
                            : "—"
                          : isCloseout
                            ? copy.closeSessionTitle
                            : isSup
                              ? lang === "fr"
                                ? "AMIGO1 · Superviseur & Mémoire"
                                : "AMIGO1 · المراقب ومدير الذاكرة"
                              : copy.brand}
                      </span>
                      {(msg.modelLabel || msg.modelProvider) && !isUser && (
                        <span
                          title={msg.modelUsed || msg.modelProvider}
                          className="text-[10px] font-mono opacity-80 truncate"
                        >
                          · {msg.modelLabel || msg.modelProvider}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {msg.text.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg)}
                          aria-label={
                            copiedMessageId === msg.id
                              ? copy.copiedMessage
                              : copy.copyMessage
                          }
                          title={
                            copiedMessageId === msg.id
                              ? copy.copiedMessage
                              : copy.copyMessage
                          }
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                            isUser
                              ? "text-blue-100 hover:text-white hover:bg-white/15"
                              : copiedMessageId === msg.id
                                ? "text-emerald-700 bg-emerald-50"
                                : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
                          }`}
                        >
                          {copiedMessageId === msg.id ? (
                            <Check className="w-3 h-3 shrink-0" />
                          ) : (
                            <Copy className="w-3 h-3 shrink-0" />
                          )}
                          <span>
                            {copiedMessageId === msg.id
                              ? copy.copiedMessage
                              : copy.copyMessage}
                          </span>
                        </button>
                      )}
                      <span className="font-mono tabular-nums opacity-75">
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="space-y-2">
                      {msg.attachments.map((att) => {
                        if (att.kind === "image" && isSafePreviewSrc(att.previewUrl)) {
                          return (
                            <div
                              key={att.id}
                              className="overflow-hidden rounded-xl border border-white/20 bg-black/10"
                            >
                              <img
                                src={att.previewUrl}
                                alt={att.name}
                                className="max-h-56 w-full object-cover"
                              />
                              <div className="px-2.5 py-1 text-[11px] opacity-85 flex items-center justify-between gap-2">
                                <span className="truncate">{att.name}</span>
                                <span className="shrink-0 font-mono">
                                  {formatBytes(att.sizeBytes)}
                                </span>
                              </div>
                            </div>
                          );
                        }
                        if (att.kind === "audio") {
                          return (
                            <div
                              key={att.id}
                              className={`rounded-xl px-3 py-2 space-y-1.5 ${
                                isUser
                                  ? "bg-white/15 text-white"
                                  : "bg-slate-100 text-slate-800"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-medium">
                                <span className="inline-flex items-center gap-1.5 truncate">
                                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{att.name}</span>
                                </span>
                                <span className="font-mono text-[11px] opacity-80 shrink-0">
                                  {formatBytes(att.sizeBytes)}
                                </span>
                              </div>
                              {isSafePreviewSrc(att.previewUrl) && (
                                <audio
                                  controls
                                  src={att.previewUrl}
                                  className="w-full h-8"
                                />
                              )}
                            </div>
                          );
                        }
                        return (
                          <div
                            key={att.id}
                            className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                              isUser
                                ? "bg-white/15 text-white"
                                : "bg-slate-100 text-slate-800"
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 shrink-0" />
                              <span className="truncate font-medium">
                                {att.name}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] opacity-80 shrink-0">
                              {formatBytes(att.sizeBytes)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {msg.isSessionCloseout && msg.closeoutTitle && (
                    <div className="text-sm font-bold text-indigo-950">
                      {msg.closeoutTitle}
                    </div>
                  )}

                  {msg.text.trim().length > 0 && (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </div>
                  )}

                  {msg.isSessionCloseout && (
                    <div className="space-y-2.5 pt-2 border-t border-indigo-200/80">
                      {msg.closeoutKeyPoints &&
                        msg.closeoutKeyPoints.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[11px] font-bold text-indigo-900">
                              {lang === "fr"
                                ? "Points enregistrés dans l'archive :"
                                : "النقاط المسجلة في الأرشيف:"}
                            </p>
                            <ul className="space-y-1 ps-3 border-s-2 border-indigo-300 text-xs text-slate-800">
                              {msg.closeoutKeyPoints.map((pt, idx) => (
                                <li
                                  key={`${msg.id}-kp-${idx}`}
                                  className="leading-relaxed"
                                >
                                  • {pt}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {msg.closeoutSuggestedRule && (
                        <div className="rounded-xl bg-white/90 border border-indigo-200 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-indigo-900">
                              {lang === "fr"
                                ? `Règle proposée : ${msg.closeoutSuggestedRule.title}`
                                : `قاعدة اتفاق مقترحة: ${msg.closeoutSuggestedRule.title}`}
                            </span>
                            {msg.closeoutSuggestedRule.saved ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <Check className="w-3.5 h-3.5" />
                                <span>
                                  {lang === "fr"
                                    ? "Enregistrée"
                                    : "تم الحفظ"}
                                </span>
                              </span>
                            ) : (
                              onApproveCloseoutRule && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onApproveCloseoutRule(msg.id, {
                                      title: msg.closeoutSuggestedRule!.title,
                                      rule: msg.closeoutSuggestedRule!.rule,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-semibold transition-colors"
                                >
                                  <BookmarkPlus className="w-3 h-3" />
                                  <span>
                                    {lang === "fr"
                                      ? "Enregistrer"
                                      : "حفظ في القواعد"}
                                  </span>
                                </button>
                              )
                            )}
                          </div>
                          <p className="text-xs text-slate-700">
                            {msg.closeoutSuggestedRule.rule}
                          </p>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-indigo-800">
                          {lang === "fr"
                            ? "Session archivée dans les paramètres de discussion."
                            : "تم حفظ نسخة الجلسة والتلخيص في سجل المحادثات."}
                        </span>
                        <button
                          type="button"
                          onClick={onClearChat}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-xs font-semibold transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {lang === "fr"
                              ? "Nouvelle session"
                              : "بدء جلسة جديدة"}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {msg.actions && msg.actions.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      {msg.actions.map((action, idx) => {
                        if (action.type === "githubAction") {
                          const commitUrl =
                            action.payload.commitUrl &&
                            isSafeUrl(action.payload.commitUrl)
                              ? action.payload.commitUrl
                              : null;
                          const isBlocked =
                            action.payload.operation === "blocked";
                          if (commitUrl) {
                            return (
                              <a
                                key={`${msg.id}-act-${idx}`}
                                href={commitUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium rounded-lg transition-colors text-start"
                              >
                                <span className="truncate">{action.label}</span>
                                <span className="inline-flex items-center gap-1 shrink-0">
                                  <span>GitHub</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </span>
                              </a>
                            );
                          }
                          return (
                            <div
                              key={`${msg.id}-act-${idx}`}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg text-start ${
                                isBlocked
                                  ? "bg-amber-50 text-amber-800 border border-amber-200"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              <span className="truncate">{action.label}</span>
                            </div>
                          );
                        }
                        if (action.type === "vercelAction") {
                          const deployUrl =
                            action.payload.url && isSafeUrl(action.payload.url)
                              ? action.payload.url
                              : null;
                          if (deployUrl) {
                            return (
                              <a
                                key={`${msg.id}-act-${idx}`}
                                href={deployUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium rounded-lg transition-colors text-start"
                              >
                                <span className="truncate">{action.label}</span>
                                <span className="inline-flex items-center gap-1 shrink-0">
                                  <span>Vercel</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </span>
                              </a>
                            );
                          }
                          return (
                            <div
                              key={`${msg.id}-act-${idx}`}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-slate-100 text-slate-700 text-xs font-medium rounded-lg text-start"
                            >
                              <span className="truncate">{action.label}</span>
                            </div>
                          );
                        }
                        return (
                          <button
                            key={`${msg.id}-act-${idx}`}
                            type="button"
                            onClick={() => onOpenAction(action)}
                            className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-medium rounded-lg transition-colors text-start"
                          >
                            <span className="truncate">{action.label}</span>
                            <span className="inline-flex items-center gap-1 shrink-0">
                              <span>{copy.openAction}</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <p className="text-[11px] font-medium text-slate-500">
                        {copy.sourcesLabel}
                      </p>
                      <div className="flex flex-col gap-1">
                        {msg.sources
                          .filter((s) => isSafeUrl(s.url))
                          .map((src, idx) => (
                            <a
                              key={`${msg.id}-src-${idx}`}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs text-blue-700 hover:underline truncate"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {src.title || src.url}
                              </span>
                            </a>
                          ))}
                      </div>
                    </div>
                  )}
                  {msg.isError &&
                    !msg.switchResolved &&
                    (msg.suggestedBrain || msg.failedBrain) && (
                      <div className="pt-2 border-t border-red-200/80 flex flex-wrap items-center gap-2">
                        {msg.suggestedBrain && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() =>
                              onApproveBrainSwitch(msg.id, msg.suggestedBrain!)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors min-h-[38px]"
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {lang === "fr"
                                ? `Approuver le passage à ${msg.suggestedBrain.modelLabel} et réessayer`
                                : `الموافقة والتبديل إلى ${msg.suggestedBrain.modelLabel} وإعادة الإرسال`}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loading}
                          onClick={onOpenBrainPicker}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-red-100/60 border border-red-300 text-red-800 text-xs font-medium transition-colors min-h-[38px]"
                        >
                          <Cpu className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lang === "fr"
                              ? "Choisir un autre cerveau"
                              : "اختيار عقل آخر يدوياً"}
                          </span>
                        </button>
                      </div>
                    )}
                </div>
              </div>
            );
          })}

          {showStarters && (
            <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {copy.starterPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSend(prompt)}
                  className="p-3.5 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-xl text-xs text-slate-700 hover:text-blue-900 leading-relaxed text-start transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                <span>{copy.chatThinking}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-200 shrink-0">
        <div className="max-w-3xl mx-auto space-y-2">
          {attachmentError && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              <span>{attachmentError}</span>
              <button
                type="button"
                onClick={() => setAttachmentError(null)}
                aria-label={copy.close}
                className="p-1 rounded hover:bg-red-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isRecording && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse shrink-0" />
                <span className="text-xs font-medium text-red-800 truncate">
                  {copy.recordingActive}
                </span>
                <span className="text-xs font-mono tabular-nums text-red-700 shrink-0">
                  {formatDuration(recordingSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(true)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[36px]"
                >
                  {copy.cancelRecordingBtn}
                </button>
                <button
                  type="button"
                  onClick={() => stopVoiceRecording(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg min-h-[36px]"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>{copy.stopRecordingBtn}</span>
                </button>
              </div>
            </div>
          )}

          {stagedAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {stagedAttachments.map((item) => {
                const att = item.display;
                return (
                  <div
                    key={att.id}
                    className="relative flex items-center gap-2 pl-2 pr-2 py-1.5 rounded-xl bg-slate-100 border border-slate-200 max-w-full"
                  >
                    {att.kind === "image" && isSafePreviewSrc(att.previewUrl) ? (
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        className="w-10 h-10 rounded-lg object-cover shrink-0 border border-slate-200"
                      />
                    ) : att.kind === "audio" ? (
                      <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                        <Volume2 className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 max-w-[160px] sm:max-w-[220px]">
                      <p className="text-xs font-medium text-slate-800 truncate">
                        {att.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {formatBytes(att.sizeBytes)}
                      </p>
                      {att.kind === "audio" && isSafePreviewSrc(att.previewUrl) && (
                        <audio
                          controls
                          src={att.previewUrl}
                          className="h-7 w-40 mt-1"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStagedAttachment(att.id)}
                      aria-label={copy.removeAttachment}
                      title={copy.removeAttachment}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {(supervisorMode || isSupervisorRouting) && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {lang === "fr"
                      ? "Canal direct AMIGO1 (Superviseur & Mémoire) — le cerveau actif n'est pas interrompu"
                      : "قناة AMIGO1 المباشرة (المراقب ومدير الذاكرة) — لن ينقطع نقاشك مع العقل النشط"}
                  </span>
                </div>
                {supervisorMode && (
                  <button
                    type="button"
                    onClick={() => setSupervisorMode(false)}
                    aria-label={copy.close}
                    className="p-1 rounded hover:bg-amber-100 text-amber-800 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  lang === "fr"
                    ? "Enregistre la dernière idée comme compétence"
                    : "احفظ آخر معلومة كمهارة جديدة",
                  lang === "fr"
                    ? "Enregistre cette décision dans les règles d'accord"
                    : "سجّل هذا القرار في قواعد الاتفاق",
                  lang === "fr"
                    ? "Sauvegarde ceci comme commande rapide"
                    : "احفظ هذا كأمر سريع جاهز",
                ].map((chipText) => (
                  <button
                    key={chipText}
                    type="button"
                    disabled={loading || closingSession}
                    onClick={() => handleSupervisorChip(chipText)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[11px] font-semibold text-amber-950 disabled:opacity-50 transition-colors"
                  >
                    <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
                    <span>{chipText}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isSupervisorRouting
                  ? copy.supervisorPlaceholder
                  : copy.chatPlaceholder
              }
              className={`flex-1 resize-none px-4 py-2.5 text-sm leading-relaxed border rounded-xl focus:outline-none focus:ring-2 max-h-32 min-h-[46px] placeholder:truncate ${
                isSupervisorRouting
                  ? "bg-amber-50/60 border-amber-300 focus:ring-amber-500 focus:bg-white"
                  : "bg-slate-50 border-slate-300 focus:ring-blue-600 focus:bg-white"
              }`}
            />
            <button
              type="button"
              disabled={!canSend}
              onClick={triggerSend}
              aria-label={copy.send}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors min-h-[46px] min-w-[46px] shrink-0 ${
                isSupervisorRouting
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-blue-700 hover:bg-blue-800"
              }`}
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{copy.send}</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf,audio/*,.txt,.md,.csv,.json,.log,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql"
              onChange={handlePickFiles}
              className="hidden"
            />
            <button
              type="button"
              disabled={loading || isRecording}
              onClick={() => fileInputRef.current?.click()}
              title={copy.attachFileBtn}
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-200 rounded-xl transition-colors min-h-[44px] sm:min-h-[38px] min-w-0"
            >
              <Paperclip className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Fichier" : "ملف"}</span>
              <span className="hidden sm:inline truncate">{copy.attachFileBtn}</span>
            </button>

            <button
              type="button"
              disabled={loading || isRecording}
              onClick={() => void startVoiceRecording()}
              title={copy.recordVoiceBtn}
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-200 rounded-xl transition-colors min-h-[44px] sm:min-h-[38px] min-w-0"
            >
              <Mic className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Voix" : "صوت"}</span>
              <span className="hidden sm:inline truncate">{copy.recordVoiceBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setSupervisorMode((prev) => !prev)}
              aria-pressed={supervisorMode}
              title={supervisorMode ? copy.supervisorModeActive : copy.supervisorModeBtn}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-semibold rounded-xl border transition-colors min-h-[44px] sm:min-h-[38px] min-w-0 ${
                supervisorMode
                  ? "bg-amber-600 border-amber-600 text-white shadow-sm"
                  : "bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden whitespace-nowrap">AMIGO1</span>
              <span className="hidden sm:inline truncate">
                {supervisorMode ? copy.supervisorModeActive : copy.supervisorModeBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenChatParams}
              title={copy.chatParamsBtn}
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors min-h-[44px] sm:min-h-[38px] min-w-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Options" : "براميتر"}</span>
              <span className="hidden sm:inline truncate">{copy.chatParamsBtn}</span>
            </button>

            <button
              type="button"
              onClick={onToggleWebSearch}
              aria-pressed={useWebSearch}
              title={copy.webSearchBtn}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-medium rounded-xl border transition-colors min-h-[44px] sm:min-h-[38px] min-w-0 ${
                useWebSearch
                  ? "bg-blue-50 border-blue-500 text-blue-800 shadow-sm"
                  : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
              }`}
            >
              <Globe className={`w-3.5 h-3.5 shrink-0 ${useWebSearch ? "text-blue-700" : ""}`} />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Web" : "ويب"}</span>
              <span className="hidden sm:inline truncate">{copy.webSearchBtn}</span>
            </button>

            <button
              type="button"
              onClick={toggleInlineCamera}
              aria-pressed={inlineCameraOpen}
              title={inlineCameraOpen ? copy.cameraInChatActive : copy.cameraInChatBtn}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-semibold rounded-xl border transition-colors min-h-[44px] sm:min-h-[38px] min-w-0 ${
                inlineCameraOpen
                  ? "bg-emerald-700 border-emerald-700 text-white shadow-sm"
                  : "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
              }`}
            >
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Caméra" : "كاميرا"}</span>
              <span className="hidden sm:inline truncate">
                {inlineCameraOpen ? copy.cameraInChatActive : copy.cameraInChatBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenFullVideoCall}
              title={copy.videoCallDesc}
              className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-semibold rounded-xl border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors min-h-[44px] sm:min-h-[38px] min-w-0"
            >
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Appel" : "فيديو"}</span>
              <span className="hidden sm:inline truncate">{copy.videoCallBtn}</span>
            </button>

            <button
              type="button"
              onClick={toggleScreenVision}
              aria-pressed={screenVisionActive}
              title={screenVisionActive ? copy.screenConnectionActive : copy.screenConnectionBtn}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-3 py-1.5 text-[10px] sm:text-xs font-medium rounded-xl border transition-colors min-h-[44px] sm:min-h-[38px] min-w-0 ${
                screenVisionActive
                  ? "bg-teal-50 border-teal-500 text-teal-800 shadow-sm"
                  : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
              }`}
            >
              <Eye className={`w-3.5 h-3.5 shrink-0 ${screenVisionActive ? "text-teal-700" : ""}`} />
              <span className="sm:hidden whitespace-nowrap">{lang === "fr" ? "Écran" : "الشاشة"}</span>
              <span className="hidden sm:inline truncate">
                {screenVisionActive ? copy.screenConnectionActive : copy.screenConnectionBtn}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
