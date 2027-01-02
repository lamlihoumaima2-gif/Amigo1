import { useState, type FormEvent } from "react";
import {
  Check,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from "lucide-react";
import type { AgreementRule, AppCopy, AppLang } from "../types";

interface AgreementRulesViewProps {
  rules: AgreementRule[];
  lang: AppLang;
  copy: AppCopy;
  onAddRule: (title: string, rule: string) => void;
  onUpdateRule: (id: string, title: string, rule: string) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onAskInChat: () => void;
}

export function AgreementRulesView({
  rules,
  lang,
  copy,
  onAddRule,
  onUpdateRule,
  onToggleRule,
  onDeleteRule,
  onAskInChat,
}: AgreementRulesViewProps) {
  const [title, setTitle] = useState("");
  const [rule, setRule] = useState("");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editRule, setEditRule] = useState("");

  const filtered = rules.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) || r.rule.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rule.trim()) return;
    onAddRule(title, rule);
    setTitle("");
    setRule("");
  };

  const startEdit = (item: AgreementRule) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditRule(item.rule);
  };

  const commitEdit = () => {
    if (!editingId || !editTitle.trim() || !editRule.trim()) return;
    onUpdateRule(editingId, editTitle.trim(), editRule.trim());
    setEditingId(null);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {copy.rulesTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {copy.rulesSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onAskInChat}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors min-h-[40px] shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{copy.rulesAskChat}</span>
          </button>
        </div>

        {/* Permanent Non-Negotiable Core Charter */}
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="text-sm font-bold text-emerald-950 truncate">
                {lang === "fr"
                  ? "Charte permanente d'AMIGO1 (non modifiable)"
                  : "الميثاق الثابت لـ AMIGO1 (دائم وغير قابل للتعديل)"}
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
              <Lock className="w-3 h-3" />
              <span>{lang === "fr" ? "Verrouillé" : "مثبّت"}</span>
            </span>
          </div>
          <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-emerald-950/90 leading-relaxed list-disc list-inside">
            <li>
              {lang === "fr"
                ? "Dire toujours la vérité, sans mentir ni flatter faussement."
                : "الصدق التام وعدم الكذب أو المجاملة إرضاءً للمستخدم."}
            </li>
            <li>
              {lang === "fr"
                ? "Respecter la justice, le droit, le bien et l'éthique."
                : "الالتزام بالعدل والحق والصلاح والأخلاق الكريمة."}
            </li>
            <li>
              {lang === "fr"
                ? "Refuser fermement d'aider à tout mal, fraude ou injustice."
                : "رفض مساعدة الأشرار أو أي عمل فيه أذى أو غش أو ظلم."}
            </li>
            <li>
              {lang === "fr"
                ? "Répondre avec utilité, concision et rapidité."
                : "تقديم إجابات نافعة ومختصرة وسريعة دون إطالة."}
            </li>
          </ul>
        </div>

        {/* Add Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            {copy.rulesAddTitle}
          </h2>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={copy.rulesTitlePlaceholder}
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
          <textarea
            rows={2}
            required
            value={rule}
            onChange={(e) => setRule(e.target.value)}
            placeholder={copy.rulesBodyPlaceholder}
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
        {rules.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={copy.rulesSearch}
              className="w-full ps-10 pe-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        )}

        {/* List */}
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            {copy.rulesEmpty}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors ${
                    item.enabled
                      ? "border-slate-200"
                      : "border-slate-200 opacity-75"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <textarea
                        rows={2}
                        value={editRule}
                        onChange={(e) => setEditRule(e.target.value)}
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
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-sm font-bold text-slate-900">
                            {item.title}
                          </h3>
                          <p className="text-xs text-slate-500">
                            <span>
                              {item.enabled ? copy.rulesActive : copy.rulesPaused}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">
                              {item.date}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleRule(item.id)}
                            aria-label={
                              item.enabled ? copy.rulesActive : copy.rulesPaused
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
                            onClick={() => onDeleteRule(item.id)}
                            aria-label={copy.delete}
                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {item.rule}
                      </p>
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
