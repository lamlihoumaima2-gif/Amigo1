import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  AppWindow,
  Bot,
  Check,
  ExternalLink,
  Globe,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from "lucide-react";
import { LINK_LIMITS, normalizeSafeLinkUrl } from "../firebase";
import type { AppCopy, ConnectedLink, ConnectedLinkKind } from "../types";

interface LinksViewProps {
  links: ConnectedLink[];
  copy: AppCopy;
  onAddLink: (
    name: string,
    url: string,
    kind: ConnectedLinkKind,
    notes: string
  ) => void;
  onUpdateLink: (
    id: string,
    name: string,
    url: string,
    kind: ConnectedLinkKind,
    notes: string
  ) => void;
  onToggleLink: (id: string) => void;
  onDeleteLink: (id: string) => void;
  onCheckLink: (link: ConnectedLink) => void;
  onAskInChat: () => void;
}

type LinkFilter = "all" | "app" | "page";

function isSafeExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export function LinksView({
  links,
  copy,
  onAddLink,
  onUpdateLink,
  onToggleLink,
  onDeleteLink,
  onCheckLink,
  onAskInChat,
}: LinksViewProps) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<ConnectedLinkKind>("app");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [filter, setFilter] = useState<LinkFilter>("all");
  const [search, setSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editKind, setEditKind] = useState<ConnectedLinkKind>("app");
  const [editNotes, setEditNotes] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const filtered = links.filter((item) => {
    if (filter !== "all" && item.kind !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.url.toLowerCase().includes(q) ||
      item.notes.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = name.trim();
    const safeUrl = normalizeSafeLinkUrl(url);
    if (!trimmedName) return;
    if (!safeUrl) {
      setFormError(copy.linksInvalidUrl);
      return;
    }
    onAddLink(trimmedName, safeUrl, kind, notes.trim());
    setName("");
    setUrl("");
    setKind("app");
    setNotes("");
  };

  const startEdit = (item: ConnectedLink) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditUrl(item.url);
    setEditKind(item.kind);
    setEditNotes(item.notes);
    setEditError(null);
  };

  const commitEdit = () => {
    if (!editingId || !editName.trim()) return;
    const safeUrl = normalizeSafeLinkUrl(editUrl);
    if (!safeUrl) {
      setEditError(copy.linksInvalidUrl);
      return;
    }
    onUpdateLink(
      editingId,
      editName.trim(),
      safeUrl,
      editKind,
      editNotes.trim()
    );
    setEditingId(null);
    setEditError(null);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {copy.linksTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {copy.linksSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onAskInChat}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors min-h-[40px] shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{copy.linksAskChat}</span>
          </button>
        </div>

        {/* Add Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {copy.linksAddTitle}
            </h2>
            <div
              role="group"
              aria-label={copy.linksAddTitle}
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              <button
                type="button"
                onClick={() => setKind("app")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  kind === "app"
                    ? "bg-blue-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <AppWindow className="w-3.5 h-3.5" />
                <span>{copy.linksKindApp}</span>
              </button>
              <button
                type="button"
                onClick={() => setKind("page")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  kind === "page"
                    ? "bg-blue-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{copy.linksKindPage}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              maxLength={LINK_LIMITS.nameMax}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={copy.linksNamePlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
            <input
              type="text"
              dir="ltr"
              required
              maxLength={LINK_LIMITS.urlMax}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder={copy.linksUrlPlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white text-start"
            />
          </div>

          <textarea
            rows={2}
            maxLength={LINK_LIMITS.notesMax}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={copy.linksNotesPlaceholder}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-none"
          />

          {formError && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg min-h-[42px]"
            >
              <Plus className="w-4 h-4" />
              <span>{copy.add}</span>
            </button>
          </div>
        </form>

        {/* Filter & Search */}
        {links.length > 0 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shrink-0">
              {(
                [
                  { id: "all", label: copy.linksFilterAll },
                  { id: "app", label: copy.linksFilterApps },
                  { id: "page", label: copy.linksFilterPages },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors min-h-[34px] ${
                    filter === tab.id
                      ? "bg-blue-700 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={copy.linksSearch}
                className="w-full ps-10 pe-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        )}

        {/* List */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            {copy.linksEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((item) => {
              const isEditing = editingId === item.id;
              const safeHref = isSafeExternalUrl(item.url) ? item.url : null;
              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 transition-colors ${
                    item.enabled
                      ? "border-slate-200"
                      : "border-slate-200 opacity-75"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setEditKind("app")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                            editKind === "app"
                              ? "bg-blue-700 text-white"
                              : "text-slate-600"
                          }`}
                        >
                          <AppWindow className="w-3.5 h-3.5" />
                          <span>{copy.linksKindApp}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditKind("page")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md ${
                            editKind === "page"
                              ? "bg-blue-700 text-white"
                              : "text-slate-600"
                          }`}
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>{copy.linksKindPage}</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={LINK_LIMITS.nameMax}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={LINK_LIMITS.urlMax}
                        value={editUrl}
                        onChange={(e) => {
                          setEditUrl(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 text-start"
                      />
                      <textarea
                        rows={2}
                        maxLength={LINK_LIMITS.notesMax}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder={copy.linksNotesPlaceholder}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                      />
                      {editError && (
                        <p className="text-xs text-red-600">{editError}</p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditError(null);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{copy.cancel}</span>
                        </button>
                        <button
                          type="button"
                          onClick={commitEdit}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-blue-700 text-white hover:bg-blue-800 rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{copy.save}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                item.kind === "app"
                                  ? "bg-blue-50 text-blue-700"
                                  : "bg-teal-50 text-teal-700"
                              }`}
                            >
                              {item.kind === "app" ? (
                                <AppWindow className="w-4 h-4" />
                              ) : (
                                <Globe className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-slate-900 truncate">
                                {item.name}
                              </h3>
                              <p className="text-[11px] text-slate-500">
                                <span>
                                  {item.kind === "app"
                                    ? copy.linksKindApp
                                    : copy.linksKindPage}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={
                                    item.enabled
                                      ? "text-teal-700 font-medium"
                                      : "text-slate-400"
                                  }
                                >
                                  {item.enabled
                                    ? copy.linksActive
                                    : copy.linksPaused}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono tabular-nums">
                                  {item.date}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>

                        {safeHref && (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="block text-xs font-mono text-blue-700 hover:text-blue-800 hover:underline truncate bg-slate-50 px-2.5 py-2 rounded-lg text-start"
                          >
                            {safeHref}
                          </a>
                        )}

                        {item.notes && (
                          <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                            {item.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => onCheckLink(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg min-h-[38px]"
                        >
                          <Bot className="w-3.5 h-3.5" />
                          <span>{copy.linksCheckWithAmigo}</span>
                        </button>

                        <div className="flex items-center gap-1">
                          {safeHref && (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={copy.linksOpen}
                              title={copy.linksOpen}
                              className="p-2 text-slate-400 hover:text-blue-700 hover:bg-blue-50 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleLink(item.id)}
                            aria-label={
                              item.enabled
                                ? copy.linksActive
                                : copy.linksPaused
                            }
                            className={`p-2 rounded-lg transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center ${
                              item.enabled
                                ? "text-blue-700 hover:bg-blue-50"
                                : "text-slate-400 hover:bg-slate-100"
                            }`}
                          >
                            {item.enabled ? (
                              <ToggleRight className="w-5 h-5" />
                            ) : (
                              <ToggleLeft className="w-5 h-5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            aria-label={copy.edit}
                            className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteLink(item.id)}
                            aria-label={copy.delete}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
