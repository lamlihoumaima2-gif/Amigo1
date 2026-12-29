import { useEffect, useRef, type KeyboardEvent } from "react";
import {
  ArrowUpRight,
  Bot,
  Cpu,
  ExternalLink,
  Globe,
  Loader2,
  RotateCcw,
  Send,
} from "lucide-react";
import type {
  ActiveBrainState,
  AppCopy,
  ChatMessage,
  ExecutedAction,
} from "../types";

interface ChatViewProps {
  messages: ChatMessage[];
  input: string;
  loading: boolean;
  copy: AppCopy;
  useWebSearch: boolean;
  activeBrain: ActiveBrainState | null;
  configuredKeysCount?: number;
  totalKeysCount?: number;
  onOpenSettings: () => void;
  onToggleWebSearch: () => void;
  onInputChange: (val: string) => void;
  onSend: (overrideText?: string) => void;
  onClearChat: () => void;
  onOpenAction: (action: ExecutedAction) => void;
}

function isSafeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function ChatView({
  messages,
  input,
  loading,
  copy,
  useWebSearch,
  activeBrain,
  configuredKeysCount,
  totalKeysCount,
  onOpenSettings,
  onToggleWebSearch,
  onInputChange,
  onSend,
  onClearChat,
  onOpenAction,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !loading) {
        onSend();
      }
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
              onClick={onOpenSettings}
              title={
                activeBrain
                  ? activeBrain.maskedKey
                    ? `${activeBrain.accountLabel} (Key: ${activeBrain.maskedKey})`
                    : activeBrain.accountLabel
                  : copy.settingsTitle
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors min-h-[40px] max-w-[200px]"
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              {activeBrain && (
                <span className="hidden sm:inline truncate">
                  {activeBrain.modelLabel}
                </span>
              )}
              {typeof configuredKeysCount === "number" &&
                typeof totalKeysCount === "number" && (
                  <span className="font-mono tabular-nums text-[11px] shrink-0">
                    {configuredKeysCount}/{totalKeysCount}
                  </span>
                )}
            </button>
          )}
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
                  <div className="flex items-center justify-between gap-4 text-[11px] opacity-75">
                    <span className="font-medium flex items-center gap-1.5 min-w-0">
                      {!isUser && <Bot className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">
                        {isUser ? "—" : copy.brand}
                      </span>
                      {!isUser && msg.modelProvider && (
                        <span
                          title={msg.modelUsed || msg.modelProvider}
                          className="text-[10px] font-mono opacity-80 shrink-0"
                        >
                          · {msg.modelProvider}
                        </span>
                      )}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {msg.timestamp}
                    </span>
                  </div>

                  <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {msg.text}
                  </div>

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
        <div className="max-w-3xl mx-auto flex items-end gap-2">
          <button
            type="button"
            onClick={onToggleWebSearch}
            aria-pressed={useWebSearch}
            aria-label={copy.sourcesLabel}
            title={
              useWebSearch
                ? copy.sourcesLabel
                : `${copy.sourcesLabel} (Auto)`
            }
            className={`inline-flex items-center justify-center rounded-xl border transition-colors min-h-[48px] min-w-[44px] shrink-0 ${
              useWebSearch
                ? "bg-blue-50 border-blue-400 text-blue-700"
                : "bg-slate-50 border-slate-300 text-slate-500 hover:text-slate-800 hover:bg-slate-100"
            }`}
          >
            <Globe className="w-4 h-4" />
          </button>
          <textarea
            rows={1}
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={copy.chatPlaceholder}
            className="flex-1 resize-none px-4 py-2.5 text-sm leading-relaxed bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white max-h-32 min-h-[48px] placeholder:truncate"
          />
          <button
            type="button"
            disabled={!input.trim() || loading}
            onClick={() => onSend()}
            aria-label={copy.send}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-xl transition-colors min-h-[44px] min-w-[44px] shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">{copy.send}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
