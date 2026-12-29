import { useState, type FormEvent } from "react";
import {
  Check,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { AppCopy, SavedCommand } from "../types";

interface CommandsViewProps {
  commands: SavedCommand[];
  copy: AppCopy;
  onAddCommand: (name: string, prompt: string, description?: string) => void;
  onUpdateCommand: (
    id: string,
    name: string,
    prompt: string,
    description: string
  ) => void;
  onDeleteCommand: (id: string) => void;
  onRunCommand: (prompt: string) => void;
  onAskInChat: () => void;
}

export function CommandsView({
  commands,
  copy,
  onAddCommand,
  onUpdateCommand,
  onDeleteCommand,
  onRunCommand,
  onAskInChat,
}: CommandsViewProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editPrompt, setEditPrompt] = useState("");

  const filtered = commands.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.prompt.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    onAddCommand(name, prompt, description);
    setName("");
    setDescription("");
    setPrompt("");
  };

  const startEdit = (cmd: SavedCommand) => {
    setEditingId(cmd.id);
    setEditName(cmd.name);
    setEditDesc(cmd.description);
    setEditPrompt(cmd.prompt);
  };

  const commitEdit = () => {
    if (!editingId || !editName.trim() || !editPrompt.trim()) return;
    onUpdateCommand(
      editingId,
      editName.trim(),
      editPrompt.trim(),
      editDesc.trim()
    );
    setEditingId(null);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {copy.commandsTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {copy.commandsSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onAskInChat}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors min-h-[40px] shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{copy.commandsAskChat}</span>
          </button>
        </div>

        {/* Add Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            {copy.commandsAddTitle}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={copy.commandsNamePlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={copy.commandsDescPlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>
          <textarea
            rows={2}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={copy.commandsPromptPlaceholder}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-none"
          />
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

        {/* Search */}
        {commands.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={copy.commandsSearch}
              className="w-full ps-10 pe-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        )}

        {/* List */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            {copy.commandsEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((cmd) => {
              const isEditing = editingId === cmd.id;
              return (
                <div
                  key={cmd.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder={copy.commandsDescPlaceholder}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <textarea
                        rows={3}
                        value={editPrompt}
                        onChange={(e) => setEditPrompt(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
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
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            {cmd.name}
                          </h3>
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                            {cmd.date}
                          </span>
                        </div>
                        {cmd.description && (
                          <p className="text-xs text-slate-500">
                            {cmd.description}
                          </p>
                        )}
                        <p className="text-xs text-slate-700 leading-relaxed line-clamp-3 bg-slate-50 p-2.5 rounded-lg">
                          {cmd.prompt}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => onRunCommand(cmd.prompt)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg min-h-[38px]"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>{copy.commandsRun}</span>
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(cmd)}
                            aria-label={copy.edit}
                            className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCommand(cmd.id)}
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
