import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  ExternalLink,
  Loader2,
  MessageSquare,
  Minimize2,
  Navigation,
  PictureInPicture2,
  Send,
  ShieldCheck,
  Smartphone,
  Video,
  X,
} from "lucide-react";
import type { ActiveBrainState, AppLang, ChatMessage } from "../types";

interface DocPipWindowOptions {
  width?: number;
  height?: number;
  disallowReturnToOpener?: boolean;
}

interface DocumentPictureInPictureApi {
  window: Window | null;
  requestWindow: (options?: DocPipWindowOptions) => Promise<Window>;
}

function getDocumentPip(): DocumentPictureInPictureApi | null {
  if (typeof window === "undefined") return null;
  const candidate = (
    window as unknown as {
      documentPictureInPicture?: DocumentPictureInPictureApi;
    }
  ).documentPictureInPicture;
  return candidate && typeof candidate.requestWindow === "function"
    ? candidate
    : null;
}

export function isDocumentPipSupported(): boolean {
  return Boolean(getDocumentPip());
}

const POS_STORAGE_KEY = "amigo_floating_pos";

interface SavedBubblePos {
  side: "left" | "right";
  yRatio: number; // 0..1 within viewport height
}

function loadBubblePos(): SavedBubblePos {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return { side: "right", yRatio: 0.68 };
    const parsed = JSON.parse(raw) as Partial<SavedBubblePos>;
    return {
      side: parsed.side === "left" ? "left" : "right",
      yRatio:
        typeof parsed.yRatio === "number" &&
        Number.isFinite(parsed.yRatio) &&
        parsed.yRatio >= 0.12 &&
        parsed.yRatio <= 0.85
          ? parsed.yRatio
          : 0.68,
    };
  } catch {
    return { side: "right", yRatio: 0.68 };
  }
}

function saveBubblePos(pos: SavedBubblePos) {
  try {
    localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // ignore storage errors
  }
}

function copyStylesToPipWindow(targetDoc: Document) {
  // Copy link and style elements so Tailwind classes work cleanly inside Document PiP.
  for (const node of Array.from(
    document.head.querySelectorAll('link[rel="stylesheet"], style')
  )) {
    const clone = node.cloneNode(true);
    targetDoc.head.appendChild(clone);
  }
}

function looksLikeSupervisorCommand(text: string): boolean {
  const cleaned = text.trim();
  return /^(يا\s*أميجو|يا\s*اميجو|أميجو\b|اميجو\b|amigo\s*[:,!]|سجّل\s+في\s+القواعد|سجل\s+في\s+القواعد)/i.test(
    cleaned
  );
}

interface FloatingAmigoWidgetProps {
  enabled: boolean;
  hiddenTemporarily?: boolean;
  lang: AppLang;
  messages: ChatMessage[];
  loading: boolean;
  activeBrain: ActiveBrainState | null;
  openPipRequestToken?: number;
  onSend: (text: string) => void;
  onSupervisorCommand: (text: string) => void;
  onOpenVideoCall: () => void;
  onOpenNavigation: () => void;
  onOpenChat: () => void;
  onDisable: () => void;
}

export function FloatingAmigoWidget({
  enabled,
  hiddenTemporarily = false,
  lang,
  messages,
  loading,
  activeBrain,
  openPipRequestToken = 0,
  onSend,
  onSupervisorCommand,
  onOpenVideoCall,
  onOpenNavigation,
  onOpenChat,
  onDisable,
}: FloatingAmigoWidgetProps) {
  const isFr = lang === "fr";
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [showPhoneGuide, setShowPhoneGuide] = useState(false);
  const [pipWin, setPipWin] = useState<Window | null>(null);
  const [pipMountNode, setPipMountNode] = useState<HTMLDivElement | null>(null);
  const [pipError, setPipError] = useState<string | null>(null);

  const [pos, setPos] = useState<SavedBubblePos>(() => loadBubblePos());
  const [draggingCoords, setDraggingCoords] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  const lastPipTokenRef = useRef(openPipRequestToken);
  const lastTwoMessages = messages
    .filter((m) => m.text.trim().length > 0 && !m.id.startsWith("welcome-"))
    .slice(-2);

  const closePipWindow = useCallback(() => {
    setPipWin((prev) => {
      if (prev && !prev.closed) {
        try {
          prev.close();
        } catch {
          // ignore
        }
      }
      return null;
    });
    setPipMountNode(null);
  }, []);

  const openOsPipWindow = useCallback(async () => {
    setPipError(null);
    const pipApi = getDocumentPip();
    if (!pipApi) {
      setShowPhoneGuide(true);
      return;
    }
    try {
      const existing = pipApi.window;
      if (existing && !existing.closed) {
        existing.focus();
        return;
      }
      const w = await pipApi.requestWindow({
        width: 340,
        height: 430,
      });
      w.document.documentElement.lang = lang;
      w.document.documentElement.dir = isFr ? "ltr" : "rtl";
      w.document.title = "AMIGO1";
      w.document.body.className = "bg-slate-950 text-white antialiased m-0";
      copyStylesToPipWindow(w.document);

      const container = w.document.createElement("div");
      container.style.height = "100vh";
      container.style.display = "flex";
      container.style.flexDirection = "column";
      w.document.body.appendChild(container);

      w.addEventListener("pagehide", () => {
        setPipWin(null);
        setPipMountNode(null);
      });

      setPipWin(w);
      setPipMountNode(container);
      setExpanded(false);
    } catch {
      setPipError(
        isFr
          ? "Fenêtre flottante refusée par le navigateur."
          : "تعذّر فتح النافذة العائمة في هذا المتصفح."
      );
      setShowPhoneGuide(true);
    }
  }, [isFr, lang]);

  // Allow SettingsModal to trigger OS PiP window opening cleanly
  useEffect(() => {
    if (openPipRequestToken !== lastPipTokenRef.current) {
      lastPipTokenRef.current = openPipRequestToken;
      void openOsPipWindow();
    }
  }, [openOsPipWindow, openPipRequestToken]);

  // Cleanup Document PiP when unmounting
  useEffect(() => {
    return () => {
      closePipWindow();
    };
  }, [closePipWindow]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || loading) return;
    setDraft("");
    if (looksLikeSupervisorCommand(cleaned)) {
      onSupervisorCommand(cleaned);
    } else {
      onSend(cleaned);
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) {
      return;
    }
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (!dragRef.current.moved) return;

    const maxW = Math.max(60, window.innerWidth - 62);
    const maxH = Math.max(80, window.innerHeight - 130);
    const nextX = Math.min(maxW, Math.max(8, dragRef.current.originX + dx));
    const nextY = Math.min(maxH, Math.max(62, dragRef.current.originY + dy));
    setDraggingCoords({ x: nextX, y: nextY });
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) {
      return;
    }
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (wasMoved && draggingCoords) {
      const side: "left" | "right" =
        draggingCoords.x + 28 < window.innerWidth / 2 ? "left" : "right";
      const yRatio = Math.min(
        0.82,
        Math.max(0.14, draggingCoords.y / Math.max(1, window.innerHeight))
      );
      const nextPos: SavedBubblePos = { side, yRatio };
      setPos(nextPos);
      saveBubblePos(nextPos);
      setDraggingCoords(null);
    } else {
      setDraggingCoords(null);
      setExpanded((prev) => !prev);
    }
  };

  const miniPanelContent = (inOsPip: boolean) => (
    <div
      dir={isFr ? "ltr" : "rtl"}
      className={`flex flex-col bg-slate-950 text-white ${
        inOsPip
          ? "h-full w-full"
          : "w-[min(92vw,330px)] rounded-2xl border border-white/15 shadow-2xl overflow-hidden"
      }`}
    >
      {/* Header */}
      <div className="px-3 py-2.5 bg-blue-700 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold leading-tight truncate">
              AMIGO1 {inOsPip ? (isFr ? "Flottant" : "العائم") : ""}
            </p>
            <p className="text-[10px] text-blue-100 leading-tight truncate">
              {activeBrain?.modelLabel ||
                (isFr ? "Assistant rapide" : "مساعد سريع عائم")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!inOsPip && (
            <button
              type="button"
              onClick={() => void openOsPipWindow()}
              aria-label={
                isFr ? "Ouvrir en fenêtre flottante" : "فتح كنافذة عائمة فوق الشاشة"
              }
              title={
                isFr
                  ? "Ouvrir en fenêtre flottante au-dessus des autres applis"
                  : "فتح كنافذة عائمة فوق التطبيقات"
              }
              className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors min-h-[30px] min-w-[30px] flex items-center justify-center"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => (inOsPip ? closePipWindow() : setExpanded(false))}
            aria-label={isFr ? "Réduire" : "تصغير"}
            title={isFr ? "Réduire" : "تصغير"}
            className="p-1.5 rounded-lg hover:bg-white/20 text-white transition-colors min-h-[30px] min-w-[30px] flex items-center justify-center"
          >
            {inOsPip ? (
              <X className="w-4 h-4" />
            ) : (
              <Minimize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Latest Reply / Mini Conversation */}
      <div
        className={`px-3 py-2.5 space-y-2 overflow-y-auto bg-slate-900 ${
          inOsPip ? "flex-1 min-h-0" : "max-h-48"
        }`}
      >
        {lastTwoMessages.length === 0 ? (
          <p className="text-xs text-slate-300 text-center py-3">
            {isFr
              ? "Écrivez un message ou « AMIGO : ... » pour piloter vos règles."
              : "اكتب طلباً سريعاً أو ابدأ بـ «يا أميجو ...» لتسجيل قاعدة أو مهارة."}
          </p>
        ) : (
          lastTwoMessages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl px-2.5 py-2 text-xs leading-relaxed ${
                msg.sender === "user"
                  ? "bg-blue-700/80 text-white ms-6"
                  : msg.isError
                    ? "bg-rose-950/80 border border-rose-500/40 text-rose-100 me-4"
                    : "bg-slate-800 border border-white/10 text-slate-100 me-4"
              }`}
            >
              <span className="flex items-center gap-1 text-[10px] opacity-75 mb-0.5">
                {msg.isSupervisor && (
                  <ShieldCheck className="w-3 h-3 text-amber-300" />
                )}
                <span>
                  {msg.sender === "user"
                    ? isFr
                      ? "Vous"
                      : "أنت"
                    : "AMIGO1"}
                </span>
              </span>
              <p className="whitespace-pre-wrap line-clamp-4">{msg.text}</p>
            </div>
          ))
        )}
        {loading && (
          <div className="inline-flex items-center gap-1.5 text-[11px] text-blue-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{isFr ? "Traitement..." : "جارٍ الرد..."}</span>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="px-2.5 py-2 bg-slate-950 border-t border-white/10 flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (!inOsPip) setExpanded(false);
            onOpenVideoCall();
          }}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white min-h-[34px]"
        >
          <Video className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{isFr ? "Vidéo" : "فيديو"}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (!inOsPip) setExpanded(false);
            onOpenNavigation();
          }}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-[11px] font-semibold text-white min-h-[34px]"
        >
          <Navigation className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{isFr ? "GPS" : "ملاحة"}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (inOsPip) {
              window.focus();
            } else {
              setExpanded(false);
            }
            onOpenChat();
          }}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-100 min-h-[34px]"
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{isFr ? "Chat" : "المحادثة"}</span>
        </button>
        {!inOsPip && (
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              setShowPhoneGuide(true);
            }}
            aria-label={isFr ? "Guide téléphone" : "طريقة التعويم بالهاتف"}
            title={isFr ? "Guide téléphone" : "طريقة التعويم بالهاتف"}
            className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 min-h-[34px] flex items-center justify-center"
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Quick Send / Supervisor Input */}
      <form
        onSubmit={handleSubmit}
        className="p-2 bg-slate-950 border-t border-white/10 flex items-center gap-1.5 shrink-0"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            isFr
              ? "Question ou « AMIGO : ... »"
              : "اسأل أو اكتب «يا أميجو ...»"
          }
          className="flex-1 px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[38px]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || loading}
          aria-label={isFr ? "Envoyer" : "إرسال"}
          className="min-h-[38px] min-w-[38px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white flex items-center justify-center shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>

      {!inOsPip && (
        <div className="px-3 py-1.5 bg-slate-950 border-t border-white/10 flex items-center justify-between text-[10px] text-slate-400">
          <button
            type="button"
            onClick={() => void openOsPipWindow()}
            className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200"
          >
            <ExternalLink className="w-3 h-3" />
            <span>
              {isFr ? "Fenêtre externe" : "نافذة خارجية عائمة"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              onDisable();
            }}
            className="text-slate-400 hover:text-rose-300"
          >
            {isFr ? "Masquer la bulle" : "إخفاء الفقاعة"}
          </button>
        </div>
      )}
    </div>
  );

  // Honest Android / iOS floating pop-up guide modal
  const phoneGuideModal = showPhoneGuide ? (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setShowPhoneGuide(false)}
    >
      <div
        dir={isFr ? "ltr" : "rtl"}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white text-slate-900 border border-slate-200 rounded-2xl p-5 space-y-3.5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isFr
                  ? "Afficher AMIGO1 en mode flottant"
                  : "تشغيل AMIGO1 كنافذة عائمة على الهاتف"}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isFr
                  ? "Au-dessus des autres applications"
                  : "فوق التطبيقات الأخرى"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPhoneGuide(false)}
            aria-label={isFr ? "Fermer" : "إغلاق"}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pipError && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {pipError}
          </p>
        )}

        <ol className="space-y-2 text-xs text-slate-700 leading-relaxed list-decimal list-inside">
          <li>
            {isFr ? (
              <>
                <strong>Bulle intégrée :</strong> déplacez la bulle AMIGO1 partout dans l&apos;application.
              </>
            ) : (
              <>
                <strong>الفقاعة العائمة داخل التطبيق:</strong> اسحب أيقونة AMIGO1 وضعها في أي مكان على الشاشة للوصول السريع.
              </>
            )}
          </li>
          <li>
            {isFr ? (
              <>
                <strong>Appel vidéo flottant (PiP) :</strong> pendant l&apos;appel vidéo, appuyez sur le bouton PiP pour faire flotter la caméra au-dessus de l&apos;écran.
              </>
            ) : (
              <>
                <strong>الكاميرا العائمة (PiP):</strong> أثناء الاتصال المرئي اضغط على زر «عائم» لتظهر نافذة الفيديو فوق أي تطبيق آخر على هاتفك.
              </>
            )}
          </li>
          <li>
            {isFr ? (
              <>
                <strong>Android (Samsung / Chrome) :</strong> installez AMIGO1, ouvrez les applications récentes, appuyez sur l&apos;icône AMIGO1 puis choisissez <strong>Ouvrir en vue contextuelle</strong> (ou écran partagé).
              </>
            ) : (
              <>
                <strong>على أندرويد (Samsung / Chrome):</strong> ثبّت AMIGO1 على الهاتف، افتح قائمة التطبيقات المفتوحة، اضغط على أيقونة AMIGO1 واختر <strong>«عرض في نافذة منبثقة / Pop-up»</strong> أو تقسيم الشاشة ليبقى عائماً فوق أي تطبيق.
              </>
            )}
          </li>
        </ol>

        <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 leading-relaxed">
          {isFr
            ? "Note : un site web / PWA ne peut pas activer seul la permission système Android « Afficher au-dessus des autres applis » sans empaquetage APK natif."
            : "ملاحظة مهمة: المتصفح لا يسمح تلقائياً لتطبيقات الويب بالظهور فوق تطبيقات الهاتف الأخرى بصلاحية «الظهور فوق التطبيقات» بدون تحويل التطبيق إلى APK أندرويد أصلي."}
        </p>

        <button
          type="button"
          onClick={() => setShowPhoneGuide(false)}
          className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold min-h-[42px]"
        >
          {isFr ? "Compris" : "فهمت"}
        </button>
      </div>
    </div>
  ) : null;

  // Render OS-level Document Picture-in-Picture window via portal if active
  const osPipPortal =
    pipWin && !pipWin.closed && pipMountNode
      ? createPortal(miniPanelContent(true), pipMountNode)
      : null;

  if (!enabled || hiddenTemporarily) {
    return (
      <>
        {osPipPortal}
        {phoneGuideModal}
      </>
    );
  }

  const bubbleTopPx = draggingCoords
    ? draggingCoords.y
    : Math.round(pos.yRatio * (typeof window !== "undefined" ? window.innerHeight : 720));

  const bubbleStyle: CSSProperties = draggingCoords
    ? {
        top: `${bubbleTopPx}px`,
        left: `${draggingCoords.x}px`,
        right: "auto",
      }
    : pos.side === "left"
      ? {
          top: `${bubbleTopPx}px`,
          left: "12px",
          right: "auto",
        }
      : {
          top: `${bubbleTopPx}px`,
          right: "12px",
          left: "auto",
        };

  return (
    <>
      {osPipPortal}
      {phoneGuideModal}

      {/* Expanded Mini Floating Drawer */}
      {expanded && (
        <div
          dir="ltr"
          className={`fixed z-[55] bottom-20 lg:bottom-6 ${
            pos.side === "left" ? "left-3" : "right-3"
          }`}
        >
          {miniPanelContent(false)}
        </div>
      )}

      {/* Draggable Floating AMIGO1 Bubble */}
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label={
          isFr
            ? "Bulle flottante AMIGO1"
            : "فقاعة AMIGO1 العائمة (اسحب للتحريك أو اضغط للفتح)"
        }
        title={isFr ? "AMIGO1 Flottant" : "AMIGO1 العائم"}
        style={bubbleStyle}
        className={`fixed z-[56] w-14 h-14 rounded-full bg-blue-700 hover:bg-blue-600 text-white shadow-[0_8px_24px_rgba(15,23,42,0.38)] border-2 border-white/80 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing transition-[transform,box-shadow] ${
          expanded ? "scale-95 ring-4 ring-blue-400/40" : "scale-100"
        }`}
      >
        {loading ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : expanded ? (
          <X className="w-6 h-6" />
        ) : (
          <Bot className="w-7 h-7" />
        )}
        {!expanded && (
          <span className="absolute -top-0.5 -end-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white" />
        )}
      </button>
    </>
  );
}
