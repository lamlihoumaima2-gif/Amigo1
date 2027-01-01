import { useEffect, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  FileText,
  History,
  Loader2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type {
  AppLang,
  ChatMessage,
  SavedChatRecord,
  SavedChatSummary,
} from "../types";

interface ChatParamsModalProps {
  open: boolean;
  lang: AppLang;
  messages: ChatMessage[];
  savedChats: SavedChatRecord[];
  savedSummaries: SavedChatSummary[];
  summarizing: boolean;
  summaryError: string | null;
  onSaveChat: (title: string) => void;
  onClearWithSaveCommand: (commandName: string, commandPrompt: string) => void;
  onSummarizeAndSave: () => Promise<SavedChatSummary | null>;
  onRestoreChat: (record: SavedChatRecord) => void;
  onDeleteSavedChat: (id: string) => void;
  onDeleteSummary: (id: string) => void;
  onClose: () => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ChatParamsModal({
  open,
  lang,
  messages,
  savedChats,
  savedSummaries,
  summarizing,
  summaryError,
  onSaveChat,
  onClearWithSaveCommand,
  onSummarizeAndSave,
  onRestoreChat,
  onDeleteSavedChat,
  onDeleteSummary,
  onClose,
}: ChatParamsModalProps) {
  const isFr = lang === "fr";
  const lastUserMessage = [...messages]
    .reverse()
    .find((m) => m.sender === "user" && m.text.trim().length > 0);
  const hasConversation = messages.some((m) => m.sender === "user");

  const [saveTitle, setSaveTitle] = useState("");
  const [commandName, setCommandName] = useState("");
  const [commandPrompt, setCommandPrompt] = useState("");
  const [activeSection, setActiveSection] = useState<
    "actions" | "chats" | "summaries"
  >("actions");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const snippet = (lastUserMessage?.text ?? "").trim().slice(0, 40);
    setSaveTitle(
      snippet || (isFr ? "Discussion AMIGO1" : "محادثة AMIGO1")
    );
    setCommandName(
      snippet
        ? snippet.slice(0, 28)
        : isFr
          ? "Commande sauvegardée"
          : "أمر محفوظ"
    );
    setCommandPrompt((lastUserMessage?.text ?? "").trim());
    setStatusNotice(null);
    setActiveSection("actions");
  }, [open, lastUserMessage?.text, isFr]);

  if (!open) return null;

  const flashNotice = (text: string) => {
    setStatusNotice(text);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === text ? null : curr));
    }, 2800);
  };

  const handleSaveChatClick = () => {
    if (!hasConversation) return;
    onSaveChat(
      saveTitle.trim() || (isFr ? "Discussion AMIGO1" : "محادثة AMIGO1")
    );
    flashNotice(
      isFr
        ? "Discussion enregistrée avec succès."
        : "تم حفظ المحادثة بنجاح."
    );
  };

  const handleDownloadChat = (record?: SavedChatRecord) => {
    const targetMsgs = record ? record.messages : messages;
    const title = record
      ? record.title
      : saveTitle.trim() || "AMIGO1";
    const text = [
      title,
      "====================",
      ...targetMsgs.map(
        (m) =>
          `[${m.timestamp}] ${m.sender === "ai" ? "AMIGO1" : isFr ? "Moi" : "أنا"}:\n${m.text}\n`
      ),
    ].join("\n");
    downloadTextFile(
      `amigo1-chat-${new Date().toISOString().slice(0, 10)}.txt`,
      text
    );
  };

  const handleClearWithCommandClick = () => {
    const promptText = commandPrompt.trim();
    if (!promptText) return;
    const nameText =
      commandName.trim() || promptText.slice(0, 28);
    onClearWithSaveCommand(nameText, promptText);
    onClose();
  };

  const handleSummarizeClick = async () => {
    if (!hasConversation || summarizing) return;
    const created = await onSummarizeAndSave();
    if (created) {
      flashNotice(
        isFr
          ? "Résumé généré et enregistré."
          : "تم إنشاء التلخيص وحفظه بنجاح."
      );
      setActiveSection("summaries");
    }
  };

  const handleCopyText = (text: string, id: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedId(id);
        window.setTimeout(() => {
          setCopiedId((curr) => (curr === id ? null : curr));
        }, 1600);
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="w-full sm:max-w-lg max-h-[88dvh] overflow-y-auto bg-white text-slate-900 border border-slate-200 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {isFr ? "Paramètres du chat" : "براميتر المحادثة"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isFr
                  ? "Sauvegarder la discussion, effacer en gardant la commande ou résumer"
                  : "حفظ المحادثة، مسحها مع حفظ الأمر، أو حفظ تلخيص لها"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isFr ? "Fermer" : "إغلاق"}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[38px] min-w-[38px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation tabs inside dialog */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveSection("actions")}
            className={`px-2 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] truncate ${
              activeSection === "actions"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {isFr ? "Actions" : "الإجراءات"}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("chats")}
            className={`px-2 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] truncate ${
              activeSection === "chats"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {isFr ? `Archivées (${savedChats.length})` : `المحفوظة (${savedChats.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("summaries")}
            className={`px-2 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] truncate ${
              activeSection === "summaries"
                ? "bg-blue-700 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {isFr
              ? `Résumés (${savedSummaries.length})`
              : `التلخيصات (${savedSummaries.length})`}
          </button>
        </div>

        {statusNotice && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {summaryError && (
          <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {summaryError}
          </div>
        )}

        {activeSection === "actions" && (
          <div className="divide-y divide-slate-100 space-y-4">
            {/* 1. Save Conversation */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Save className="w-4 h-4 text-blue-700 shrink-0" />
                <span>{isFr ? "Sauvegarder la discussion" : "حفظ المحادثة"}</span>
              </div>
              <input
                type="text"
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                placeholder={
                  isFr ? "Titre de la sauvegarde..." : "عنوان حفظ المحادثة..."
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white min-h-[40px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!hasConversation}
                  onClick={handleSaveChatClick}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 disabled:opacity-45 text-white rounded-lg min-h-[42px]"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isFr ? "Enregistrer ici" : "حفظ المحادثة"}</span>
                </button>
                <button
                  type="button"
                  disabled={!hasConversation}
                  onClick={() => handleDownloadChat()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 border border-slate-200 rounded-lg min-h-[42px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>TXT</span>
                </button>
              </div>
            </div>

            {/* 2. Save Summary of Conversation */}
            <div className="pt-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  {isFr
                    ? "Enregistrer un résumé du chat"
                    : "حفظ تلخيص للمحادثة"}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {isFr
                  ? "Génère un résumé clair en points clés et le sauvegarde dans vos résumés."
                  : "يُنشئ ملخصاً واضحاً بأهم النقاط ويحفظه تلقائياً في قائمة التلخيصات."}
              </p>
              <button
                type="button"
                disabled={!hasConversation || summarizing}
                onClick={() => void handleSummarizeClick()}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold bg-blue-50 hover:bg-blue-100 disabled:opacity-45 text-blue-700 border border-blue-200 rounded-lg min-h-[42px]"
              >
                {summarizing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {isFr ? "Création du résumé..." : "جارٍ إنشاء التلخيص..."}
                    </span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {isFr ? "Résumer et enregistrer" : "حفظ تلخيص للمحادثة"}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* 3. Clear Conversation while Saving Command */}
            <div className="pt-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-red-700">
                <BookmarkPlus className="w-4 h-4 shrink-0" />
                <span>
                  {isFr
                    ? "Effacer en gardant la commande"
                    : "مسح المحادثة مع حفظ الأمر"}
                </span>
              </div>
              <input
                type="text"
                value={commandName}
                onChange={(e) => setCommandName(e.target.value)}
                placeholder={
                  isFr ? "Nom de la commande..." : "اسم الأمر المحفوظ..."
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white min-h-[40px]"
              />
              <textarea
                rows={2}
                value={commandPrompt}
                onChange={(e) => setCommandPrompt(e.target.value)}
                placeholder={
                  isFr
                    ? "Texte de la commande à conserver..."
                    : "نص الأمر الذي تريد الاحتفاظ به قبل مسح المحادثة..."
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-none"
              />
              <button
                type="button"
                disabled={!commandPrompt.trim()}
                onClick={handleClearWithCommandClick}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white rounded-lg min-h-[42px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {isFr
                    ? "Sauvegarder la commande et effacer"
                    : "حفظ الأمر ومسح المحادثة"}
                </span>
              </button>
            </div>
          </div>
        )}

        {activeSection === "chats" && (
          <div className="space-y-2.5">
            {savedChats.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <History className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                <p>
                  {isFr
                    ? "Aucune discussion archivée pour le moment."
                    : "لا توجد محادثات محفوظة بعد."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedChats.map((rec) => (
                  <div
                    key={rec.id}
                    className="py-3 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {rec.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rec.date} · {rec.messageCount}{" "}
                          {isFr ? "messages" : "رسائل"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedChat(rec.id)}
                        aria-label={isFr ? "Supprimer" : "حذف"}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreChat(rec);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg min-h-[34px]"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isFr ? "Ouvrir" : "استرجاع"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadChat(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg min-h-[34px]"
                      >
                        <Download className="w-3 h-3" />
                        <span>TXT</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeSection === "summaries" && (
          <div className="space-y-2.5">
            {savedSummaries.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <FileText className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                <p>
                  {isFr
                    ? "Aucun résumé enregistré pour le moment."
                    : "لا توجد تلخيصات محفوظة بعد."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedSummaries.map((item) => {
                  const fullSummaryText = [
                    item.title,
                    "",
                    item.summary,
                    ...(item.keyPoints && item.keyPoints.length > 0
                      ? [
                          "",
                          isFr ? "Points clés :" : "أهم النقاط:",
                          ...item.keyPoints.map((pt) => `• ${pt}`),
                        ]
                      : []),
                  ].join("\n");
                  return (
                    <div key={item.id} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {item.title}
                            </p>
                            {item.closedByAmigo && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold shrink-0">
                                {isFr ? "Clôture AMIGO1" : "إغلاق AMIGO1"}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">{item.date}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyText(fullSummaryText, item.id)}
                            aria-label={isFr ? "Copier" : "نسخ"}
                            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadTextFile(
                                `amigo1-summary-${item.date}.txt`,
                                fullSummaryText
                              )
                            }
                            aria-label={isFr ? "Télécharger" : "تنزيل"}
                            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSummary(item.id)}
                            aria-label={isFr ? "Supprimer" : "حذف"}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {item.summary}
                      </p>
                      {item.keyPoints && item.keyPoints.length > 0 && (
                        <ul className="space-y-1 pt-1 ps-3 border-s-2 border-indigo-200 text-xs text-slate-700">
                          {item.keyPoints.map((pt, idx) => (
                            <li key={`${item.id}-kp-${idx}`} className="leading-relaxed">
                              • {pt}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
