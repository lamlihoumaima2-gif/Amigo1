import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Code2,
  ExternalLink,
  GitBranch,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldCheck,
} from "lucide-react";
import type { AppLang } from "../types";

interface SelfUpdateStatus {
  geminiConfigured: boolean;
  githubConfigured: boolean;
  githubRepo: string | null;
  githubBranch: string;
  vercelApiConfigured: boolean;
  vercelHookConfigured: boolean;
}

interface Proposal {
  filePath: string;
  title: string;
  summary: string;
  commitMessage: string;
  code: string;
}

interface DeploymentItem {
  uid: string;
  name: string;
  url: string | null;
  state: string;
  created: number;
}

interface SelfUpdatePanelProps {
  lang: AppLang;
}

function isSafeHttps(url: string | null): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export function SelfUpdatePanel({ lang }: SelfUpdatePanelProps) {
  const isFr = lang === "fr";
  const [status, setStatus] = useState<SelfUpdateStatus | null>(null);
  const [deployments, setDeployments] = useState<DeploymentItem[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [request, setRequest] = useState("");
  const [proposing, setProposing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [approved, setApproved] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    filePath: string;
    branch: string;
    commitSha: string | null;
    commitUrl: string | null;
    vercelTriggered: boolean;
  } | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const [sRes, dRes] = await Promise.all([
        fetch("/api/self-update/status"),
        fetch("/api/self-update/deployments"),
      ]);
      if (sRes.ok) {
        setStatus((await sRes.json()) as SelfUpdateStatus);
      }
      if (dRes.ok) {
        const dData = (await dRes.json()) as {
          deployments?: DeploymentItem[];
        };
        setDeployments(Array.isArray(dData.deployments) ? dData.deployments : []);
      }
    } catch {
      // Keep quiet on transient error
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const handlePropose = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = request.trim();
    if (!cleaned || proposing) return;
    setError("");
    setResult(null);
    setApproved(false);
    setProposing(true);
    try {
      const res = await fetch("/api/self-update/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request: cleaned, lang }),
      });
      const data = (await res.json().catch(() => ({}))) as Proposal & {
        error?: string;
      };
      if (!res.ok) {
        setError(
          data.error ||
            (isFr
              ? "Impossible de générer la proposition."
              : "تعذّر توليد مقترح الكود.")
        );
        return;
      }
      setProposal({
        filePath: data.filePath,
        title: data.title,
        summary: data.summary,
        commitMessage: data.commitMessage,
        code: data.code,
      });
    } catch {
      setError(
        isFr
          ? "Erreur réseau lors de la génération."
          : "حدث خطأ في الشبكة أثناء التوليد."
      );
    } finally {
      setProposing(false);
    }
  };

  const handleApply = async () => {
    if (!proposal || !approved || applying) return;
    setError("");
    setApplying(true);
    try {
      const res = await fetch("/api/self-update/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang,
          confirmed: true,
          filePath: proposal.filePath,
          code: proposal.code,
          commitMessage: proposal.commitMessage,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        filePath?: string;
        branch?: string;
        commitSha?: string | null;
        commitUrl?: string | null;
        vercelTriggered?: boolean;
      };
      if (!res.ok) {
        setError(
          data.error ||
            (isFr
              ? "Échec de la mise à jour sur GitHub."
              : "تعذّر إرسال التحديث إلى GitHub.")
        );
        return;
      }
      setResult({
        filePath: data.filePath || proposal.filePath,
        branch: data.branch || "main",
        commitSha: data.commitSha ?? null,
        commitUrl: data.commitUrl ?? null,
        vercelTriggered: Boolean(data.vercelTriggered),
      });
      setProposal(null);
      setApproved(false);
      setRequest("");
      void fetchStatus();
    } catch {
      setError(
        isFr
          ? "Erreur réseau lors de la publication."
          : "حدث خطأ في الشبكة أثناء النشر."
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Connection Status Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              {isFr
                ? "Connexion GitHub & Vercel (Auto-mise à jour)"
                : "ربط GitHub و Vercel (التحديث الذاتي للكود)"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isFr
                ? "Les jetons restent uniquement côté serveur (Settings > Secrets)."
                : "تُحفظ المفاتيح على الخادم فقط داخل Settings > Secrets."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchStatus()}
            disabled={loadingStatus}
            aria-label={isFr ? "Actualiser" : "تحديث"}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingStatus ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-blue-700" />
                <span>GitHub</span>
              </span>
              <span
                className={
                  status?.githubConfigured
                    ? "text-teal-700 font-semibold"
                    : "text-slate-500"
                }
              >
                {status?.githubConfigured
                  ? isFr
                    ? "Connecté"
                    : "مرتبط"
                  : isFr
                    ? "Non configuré"
                    : "غير مُعدّ"}
              </span>
            </div>
            <p className="text-slate-500 font-mono truncate" dir="ltr">
              {status?.githubRepo
                ? `${status.githubRepo} · ${status.githubBranch}`
                : "GITHUB_TOKEN · GITHUB_REPO"}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Rocket className="w-3.5 h-3.5 text-blue-700" />
                <span>Vercel</span>
              </span>
              <span className="text-teal-700 font-semibold">
                {status?.githubConfigured
                  ? isFr
                    ? "Auto via GitHub"
                    : "تلقائي عبر GitHub"
                  : isFr
                    ? "Lié à GitHub"
                    : "مرتبط بـ GitHub"}
              </span>
            </div>
            <p className="text-slate-500 leading-relaxed">
              {isFr
                ? "Aucun jeton Vercel requis : chaque push déclenche le déploiement."
                : "لا حاجة لمفتاح Vercel: كل تعديل على GitHub يُنشر تلقائياً."}
            </p>
          </div>
        </div>
      </section>

      {/* Proposal Generator */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <form onSubmit={(e) => void handlePropose(e)} className="space-y-3">
          <label className="block text-sm font-semibold text-slate-900">
            {isFr
              ? "Proposer une nouvelle compétence dans le code"
              : "اقتراح مهارة جديدة تُضاف في الكود نفسه"}
          </label>
          <p className="text-xs text-slate-500 leading-relaxed">
            {isFr
              ? "Le module généré sera confiné au dossier src/generated-skills/*.ts et jamais publié sans votre approbation explicite."
              : "يُحصر الملف المقترح داخل المجلد الآمن src/generated-skills/*.ts ولا يُرسل إلى GitHub إلا بعد مراجعتك وموافقتك الصريحة."}
          </p>
          <textarea
            rows={3}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            placeholder={
              isFr
                ? "Ex : Créer un module pour calculer un budget mensuel et classer les dépenses..."
                : "مثال: أنشئ مهارة برمجية لحساب الميزانية الشهرية وتصنيف المصاريف..."
            }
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
              disabled={!request.trim() || proposing}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg min-h-[42px] shrink-0"
            >
              {proposing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Code2 className="w-4 h-4" />
              )}
              <span>
                {proposing
                  ? isFr
                    ? "Génération..."
                    : "جارٍ التوليد..."
                  : isFr
                    ? "Générer la proposition"
                    : "توليد مقترح الكود"}
              </span>
            </button>
          </div>
        </form>

        {/* Preview & Approval Gate */}
        {proposal && (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                {proposal.title}
              </h3>
              <p className="text-xs text-slate-600">{proposal.summary}</p>
              <p className="text-xs font-mono text-blue-700" dir="ltr">
                {proposal.filePath} · {proposal.commitMessage}
              </p>
            </div>

            <pre
              dir="ltr"
              className="p-3.5 bg-slate-900 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto max-h-72 leading-relaxed"
            >
              {proposal.code}
            </pre>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
                className="mt-0.5 accent-blue-700"
              />
              <span>
                {isFr
                  ? "J'ai vérifié le code ci-dessus et j'autorise son envoi vers GitHub."
                  : "راجعت الكود أعلاه وأوافق صراحةً على حفظه ودفعه إلى مستودع GitHub."}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setProposal(null);
                  setApproved(false);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg min-h-[42px]"
              >
                {isFr ? "Annuler" : "إلغاء"}
              </button>
              <button
                type="button"
                disabled={!approved || applying}
                onClick={() => void handleApply()}
                className="inline-flex items-center gap-2 px-5 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-semibold rounded-lg min-h-[42px]"
              >
                {applying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>
                  {applying
                    ? isFr
                      ? "Envoi..."
                      : "جارٍ الإرسال..."
                    : isFr
                      ? "Approuver & Pousser sur GitHub"
                      : "موافقة ودفع إلى GitHub"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Result Banner */}
        {result && (
          <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 space-y-1.5 text-xs text-teal-900">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 text-teal-700" />
              <span>
                {isFr
                  ? "Mise à jour enregistrée sur GitHub"
                  : "تم حفظ التحديث على GitHub بنجاح"}
              </span>
            </div>
            <p className="font-mono" dir="ltr">
              {result.filePath} · {result.branch}
              {result.commitSha ? ` · ${result.commitSha.slice(0, 7)}` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {isSafeHttps(result.commitUrl) && (
                <a
                  href={result.commitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                >
                  <span>{isFr ? "Voir le commit" : "عرض التعديل على GitHub"}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {result.vercelTriggered && (
                <span className="text-teal-800 font-medium">
                  {isFr
                    ? "Déploiement Vercel déclenché"
                    : "تم إطلاق إعادة البناء على Vercel"}
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Recent Vercel Deployments */}
      {deployments.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {isFr ? "Derniers déploiements Vercel" : "آخر عمليات النشر على Vercel"}
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {deployments.map((d) => (
              <div
                key={d.uid}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 truncate">{d.name}</p>
                  <p className="text-slate-500 font-mono tabular-nums">
                    {d.state}
                    {d.created
                      ? ` · ${new Date(d.created).toLocaleString(
                          isFr ? "fr-FR" : "ar-EG"
                        )}`
                      : ""}
                  </p>
                </div>
                {isSafeHttps(d.url) && (
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline shrink-0"
                  >
                    <span>{isFr ? "Ouvrir" : "فتح"}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
