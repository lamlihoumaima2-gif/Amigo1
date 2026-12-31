import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  ArrowUpRight,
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
  Paperclip,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Video,
  Volume2,
  X,
} from "lucide-react";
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
  prepareFileAttachment,
  prepareRecordedVoice,
  type PreparedAttachment,
} from "../utils/chatAttachments";

interface ChatViewProps {
  lang: AppLang;
  messages: ChatMessage[];
  input: string;
  loading: boolean;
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
  onApproveBrainSwitch: (
    errorMsgId: string,
    target: BrainSwitchSuggestion
  ) => void;
  onClearChat: () => void;
  onOpenAction: (action: ExecutedAction) => void;
  onOpenVideoCall: () => void;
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
  onApproveBrainSwitch,
  onClearChat,
  onOpenAction,
  onOpenVideoCall,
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

  const toggleScreenVision = () => {
    const next = !screenVisionActive;
    setScreenVisionActive(next);
    if (next) {
      // Prompt user or simulate capture/connection notice
      const noticeText =
        lang === "fr"
          ? "[Vision d'écran active : AMIGO1 est prêt à recevoir vos captures d'écran et analyses visuelles instantanées.]"
          : "[تم تفعيل زر التواصل: أصبح بإمكان AMIGO1 رؤية شاشتك عبر إرفاق لقطات الشاشة أو تحليل الواجهة فوراً.]";
      onInputChange(noticeText);
    }
  };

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
    !isRecording;

  const triggerSend = () => {
    if (!canSend) return;
    const toSend = stagedAttachments;
    setStagedAttachments([]);
    setAttachmentError(null);
    onSend(undefined, toSend.length > 0 ? toSend : undefined);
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
      <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
            {copy.chatTitle}
          </h1>
          <p className="text-xs text-slate-500 truncate">{copy.chatSubtitle}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {(activeBrain || typeof totalKeysCount === "number") && (
            <button
              type="button"
              onClick={onOpenBrainPicker}
              title={
                activeBrain
                  ? `${activeBrain.modelLabel} · ${activeBrain.accountLabel}`
                  : copy.settingsTitle
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors min-h-[40px] max-w-[215px] sm:max-w-[260px]"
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
            onClick={onOpenVideoCall}
            aria-label={copy.videoCallBtn}
            title={copy.videoCallDesc}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0 shadow-sm"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{copy.videoCallBtn}</span>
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

      {/* Message List */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4"
      >
        <div className="max-w-3xl mx-auto space-y-4">
          {messages.map((msg) => {
            const isUser = msg.sender === "user";
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 space-y-2.5 ${
                    isUser
                      ? "bg-blue-700 text-white"
                      : msg.isError
                        ? "bg-red-50 text-red-800 border border-red-200"
                        : "bg-white text-slate-900 border border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="font-medium flex items-center gap-1.5 min-w-0 opacity-75">
                      {!isUser && <Bot className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">
                        {isUser ? "—" : copy.brand}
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

                  {msg.text.trim().length > 0 && (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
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

          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={copy.chatPlaceholder}
              className="flex-1 resize-none px-4 py-2.5 text-sm leading-relaxed bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white max-h-32 min-h-[46px] placeholder:truncate"
            />
            <button
              type="button"
              disabled={!canSend}
              onClick={triggerSend}
              aria-label={copy.send}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors min-h-[46px] min-w-[46px] shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{copy.send}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-200 rounded-xl transition-colors min-h-[38px]"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span>{copy.attachFileBtn}</span>
            </button>

            <button
              type="button"
              disabled={loading || isRecording}
              onClick={() => void startVoiceRecording()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-200 rounded-xl transition-colors min-h-[38px]"
            >
              <Mic className="w-3.5 h-3.5 text-blue-700" />
              <span>{copy.recordVoiceBtn}</span>
            </button>

            <button
              type="button"
              onClick={onOpenChatParams}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors min-h-[38px]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.chatParamsBtn}</span>
            </button>

            <button
              type="button"
              onClick={onToggleWebSearch}
              aria-pressed={useWebSearch}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors min-h-[38px] ${
                useWebSearch
                  ? "bg-blue-50 border-blue-500 text-blue-800 shadow-sm"
                  : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
              }`}
            >
              <Globe className={`w-3.5 h-3.5 ${useWebSearch ? "text-blue-700" : ""}`} />
              <span>{copy.webSearchBtn}</span>
            </button>

            <button
              type="button"
              onClick={onOpenVideoCall}
              title={copy.videoCallDesc}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors min-h-[38px]"
            >
              <Video className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.videoCallBtn}</span>
            </button>

            <button
              type="button"
              onClick={toggleScreenVision}
              aria-pressed={screenVisionActive}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors min-h-[38px] ${
                screenVisionActive
                  ? "bg-teal-50 border-teal-500 text-teal-800 shadow-sm"
                  : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-200"
              }`}
            >
              <Eye className={`w-3.5 h-3.5 ${screenVisionActive ? "text-teal-700" : ""}`} />
              <span>{screenVisionActive ? copy.screenConnectionActive : copy.screenConnectionBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
