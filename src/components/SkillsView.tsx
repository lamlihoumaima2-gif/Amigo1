import { useState, type FormEvent } from "react";
import { CheckCircle2, Code2, Cpu, Loader2, Plus, Trash2 } from "lucide-react";
import { planSkillWithAmigo } from "../services/amigoAgent";
import type { AppCopy, AppLang, LearnedSkill, SkillEntry } from "../types";
import { SelfUpdatePanel } from "./SelfUpdatePanel";

interface SkillsViewProps {
  skills: LearnedSkill[];
  entries: SkillEntry[];
  lang: AppLang;
  copy: AppCopy;
  onConfirmBuildSkill: (
    originalRequest: string,
    understood: string,
    qaPairs: { question: string; answer: string }[]
  ) => Promise<boolean>;
  onDeleteSkill: (skillId: string) => void;
  onAddEntry: (skillId: string, values: Record<string, string>) => void;
  onDeleteEntry: (entryId: string) => void;
}

interface PendingPlan {
  originalRequest: string;
  understoodSummary: string;
  questions: string[];
  answers: string[];
}

export function SkillsView({
  skills,
  entries,
  lang,
  copy,
  onConfirmBuildSkill,
  onDeleteSkill,
  onAddEntry,
  onDeleteEntry,
}: SkillsViewProps) {
  const isFr = lang === "fr";
  const [viewMode, setViewMode] = useState<"runtime" | "code">("runtime");
  const [idea, setIdea] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<PendingPlan | null>(null);
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(
    skills[0]?.id ?? null
  );
  const [entryDraft, setEntryDraft] = useState<Record<string, string>>({});

  const activeSkill =
    skills.find((s) => s.id === selectedSkillId) ?? skills[0] ?? null;
  const activeEntries = activeSkill
    ? entries.filter((e) => e.skillId === activeSkill.id)
    : [];

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = idea.trim();
    if (!cleaned || analyzing) return;
    setError("");
    setAnalyzing(true);
    const res = await planSkillWithAmigo(cleaned, lang);
    setAnalyzing(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    setPlan({
      originalRequest: cleaned,
      understoodSummary: res.understoodSummary,
      questions: res.questions,
      answers: res.questions.map(() => ""),
    });
  };

  const handleConfirm = async () => {
    if (!plan || building) return;
    setError("");
    setBuilding(true);
    const ok = await onConfirmBuildSkill(
      plan.originalRequest,
      plan.understoodSummary,
      plan.questions.map((q, idx) => ({
        question: q,
        answer: plan.answers[idx] ?? "",
      }))
    );
    setBuilding(false);

    if (ok) {
      setPlan(null);
      setIdea("");
    } else {
      setError(
        isFr
          ? "La compétence n'a pas pu être créée. Réessayez en précisant les champs souhaités."
          : "تعذّر بناء المهارة تلقائياً. يرجى توضيح الحقول المطلوبة والمحاولة مجدداً."
      );
    }
  };

  const handleSaveEntry = (e: FormEvent) => {
    e.preventDefault();
    if (!activeSkill) return;
    const values: Record<string, string> = {};
    let hasValue = false;
    for (const field of activeSkill.requiredFields) {
      const val = (entryDraft[field] ?? "").trim();
      values[field] = val;
      if (val) hasValue = true;
    }
    if (!hasValue) return;
    onAddEntry(activeSkill.id, values);
    setEntryDraft({});
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {copy.skillsTitle}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">{copy.skillsSubtitle}</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("runtime")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors min-h-[38px] whitespace-nowrap ${
                viewMode === "runtime"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{isFr ? "Compétences rapides" : "المهارات السريعة"}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("code")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors min-h-[38px] whitespace-nowrap ${
                viewMode === "code"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>
                {isFr ? "Auto-code (GitHub)" : "تحديث الكود (GitHub)"}
              </span>
            </button>
          </div>
        </div>

        {viewMode === "code" ? (
          <SelfUpdatePanel lang={lang} />
        ) : (
        <>
        {/* New Skill Builder */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <form onSubmit={handleAnalyze} className="space-y-3">
            <label className="block text-sm font-semibold text-slate-900">
              {copy.skillsNewLabel}
            </label>
            <textarea
              rows={2}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder={copy.skillsNewPlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-none"
            />
            <div className="flex items-center justify-between gap-3">
              {error ? (
                <p className="text-xs text-red-600">{error}</p>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={!idea.trim() || analyzing}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors min-h-[42px] shrink-0"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Cpu className="w-4 h-4" />
                )}
                <span>
                  {analyzing ? copy.skillsAnalyzing : copy.skillsAnalyzeBtn}
                </span>
              </button>
            </div>
          </form>

          {plan && (
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-blue-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-700" />
                  <span>{copy.skillsConfirmTitle}</span>
                </h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {plan.understoodSummary}
                </p>
              </div>

              {plan.questions.length > 0 && (
                <div className="space-y-3">
                  {plan.questions.map((q, idx) => (
                    <div key={idx} className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        {q}
                      </label>
                      <input
                        type="text"
                        value={plan.answers[idx] ?? ""}
                        onChange={(e) => {
                          const next = [...plan.answers];
                          next[idx] = e.target.value;
                          setPlan({ ...plan, answers: next });
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPlan(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg min-h-[42px]"
                >
                  {copy.cancel}
                </button>
                <button
                  type="button"
                  disabled={building}
                  onClick={() => void handleConfirm()}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg min-h-[42px]"
                >
                  {building && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {building ? copy.skillsBuilding : copy.skillsConfirmBtn}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Saved Skills List + Selected Detail */}
        {skills.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            {copy.skillsEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="space-y-2">
              {skills.map((skill) => {
                const selected = activeSkill?.id === skill.id;
                const count = entries.filter(
                  (e) => e.skillId === skill.id
                ).length;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => {
                      setSelectedSkillId(skill.id);
                      setEntryDraft({});
                    }}
                    className={`w-full p-4 rounded-xl border text-start transition-colors space-y-1 ${
                      selected
                        ? "bg-blue-50 border-blue-300 text-blue-950"
                        : "bg-white border-slate-200 hover:bg-slate-50 text-slate-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold truncate">
                        {skill.skillName}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                        {count}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2">
                      {skill.understoodSummary}
                    </p>
                  </button>
                );
              })}
            </div>

            {activeSkill && (
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-slate-900">
                      {activeSkill.skillName}
                    </h2>
                    <p className="text-sm text-slate-600">
                      {activeSkill.understoodSummary}
                    </p>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {activeSkill.createdAt}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteSkill(activeSkill.id)}
                    aria-label={copy.delete}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {activeSkill.rules.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-slate-500">
                      {copy.skillsRulesLabel}
                    </h3>
                    <ul className="space-y-1 text-sm text-slate-700 list-disc ps-5">
                      {activeSkill.rules.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Add Entry Form */}
                {activeSkill.requiredFields.length > 0 && (
                  <form
                    onSubmit={handleSaveEntry}
                    className="pt-4 border-t border-slate-100 space-y-3"
                  >
                    <h3 className="text-sm font-semibold text-slate-900">
                      {copy.skillsAddEntry}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeSkill.requiredFields.map((field) => (
                        <div key={field}>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            {field}
                          </label>
                          <input
                            type="text"
                            value={entryDraft[field] ?? ""}
                            onChange={(e) =>
                              setEntryDraft((prev) => ({
                                ...prev,
                                [field]: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg min-h-[42px]"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{copy.add}</span>
                    </button>
                  </form>
                )}

                {/* Entries Table */}
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">
                    {copy.skillsEntriesLabel} ·{" "}
                    <span className="font-mono tabular-nums">
                      {activeEntries.length}
                    </span>
                  </h3>
                  {activeEntries.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      {copy.skillsNoEntries}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-start border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs text-slate-500">
                            {activeSkill.requiredFields.map((f) => (
                              <th
                                key={f}
                                className="py-2 pe-3 font-medium text-start whitespace-nowrap"
                              >
                                {f}
                              </th>
                            ))}
                            <th className="py-2 pe-3 font-medium text-start whitespace-nowrap">
                              —
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeEntries.map((entry) => (
                            <tr key={entry.id} className="hover:bg-slate-50">
                              {activeSkill.requiredFields.map((f) => (
                                <td
                                  key={f}
                                  className="py-2.5 pe-3 text-slate-800 align-top"
                                >
                                  {entry.values[f] || "—"}
                                </td>
                              ))}
                              <td className="py-2.5 text-end align-top">
                                <button
                                  type="button"
                                  onClick={() => onDeleteEntry(entry.id)}
                                  aria-label={copy.delete}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>
    </div>
  );
}
