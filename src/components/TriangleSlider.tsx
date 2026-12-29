import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Check, ChevronsRight, Play } from "lucide-react";

interface TriangleSliderProps {
  label: string;
  completedLabel?: string;
  completed: boolean;
  onComplete: () => void;
  disabled?: boolean;
}

export function TriangleSlider({
  label,
  completedLabel,
  completed,
  onComplete,
  disabled = false,
}: TriangleSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startOffsetRef = useRef(0);
  const offsetRef = useRef(0);
  const maxOffsetRef = useRef(180);
  const [offset, setOffset] = useState(0);
  const [maxOffset, setMaxOffset] = useState(180);

  useEffect(() => {
    const measure = () => {
      const el = trackRef.current;
      if (!el) return;
      // Both left button and right target slot are w-12 (48px) inset by 6px (left-1.5 / right-1.5)
      const nextMax = Math.max(80, el.clientWidth - 48 - 12);
      maxOffsetRef.current = nextMax;
      setMaxOffset(nextMax);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (completed) {
      offsetRef.current = maxOffset;
      setOffset(maxOffset);
    } else if (!draggingRef.current) {
      offsetRef.current = 0;
      setOffset(0);
    }
  }, [completed, maxOffset]);

  const computeClampedOffset = (clientX: number) => {
    const dx = clientX - startXRef.current;
    return Math.max(0, Math.min(maxOffsetRef.current, startOffsetRef.current + dx));
  };

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled || completed) return;
    draggingRef.current = true;
    startXRef.current = e.clientX;
    startOffsetRef.current = offsetRef.current;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors inside iframes / mobile WebViews
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    const next = computeClampedOffset(e.clientX);
    offsetRef.current = next;
    setOffset(next);
  };

  const finishDrag = (e: PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const finalOffset = Math.max(offsetRef.current, computeClampedOffset(e.clientX));
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
    // Snap directly on top of the target triangle slot
    if (finalOffset >= maxOffsetRef.current * 0.72) {
      offsetRef.current = maxOffsetRef.current;
      setOffset(maxOffsetRef.current);
      onComplete();
    } else {
      offsetRef.current = 0;
      setOffset(0);
    }
  };

  const progressPct = maxOffset > 0 ? Math.min(100, (offset / maxOffset) * 100) : 0;

  return (
    <div
      ref={trackRef}
      dir="ltr"
      className={`relative h-14 rounded-2xl border overflow-hidden select-none touch-none transition-colors ${
        completed
          ? "bg-emerald-950/90 border-emerald-500/60"
          : "bg-slate-950/90 border-emerald-500/35"
      }`}
    >
      {/* Progress fill */}
      <div
        className={`absolute inset-y-0 left-0 transition-none ${
          completed ? "bg-emerald-500/25" : "bg-amber-400/20"
        }`}
        style={{ width: `${Math.min(100, progressPct + 14)}%` }}
      />

      {/* Center prompt */}
      <div className="absolute inset-0 flex items-center justify-center px-16 pointer-events-none">
        <span
          className={`text-xs font-bold truncate flex items-center gap-1.5 ${
            completed ? "text-emerald-300" : "text-white/90"
          }`}
        >
          <span>{completed ? completedLabel || label : label}</span>
          {!completed && (
            <ChevronsRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
        </span>
      </div>

      {/* Target dashed triangle slot (exact same geometry w-12 h-11 right-1.5) */}
      <div
        className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-12 h-11 rounded-xl border border-dashed flex items-center justify-center pointer-events-none ${
          completed
            ? "border-emerald-400/80 bg-emerald-500/20 text-emerald-300"
            : "border-amber-300/70 text-amber-300/80"
        }`}
      >
        {completed ? (
          <Check className="w-5 h-5" />
        ) : (
          <Play className="w-5 h-5 fill-none stroke-[1.75]" />
        )}
      </div>

      {/* Draggable yellow triangle button — lands precisely on top of target slot */}
      <button
        type="button"
        disabled={disabled || completed}
        aria-label={label}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        style={{ transform: `translateX(${offset}px)` }}
        className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-12 h-11 rounded-xl flex items-center justify-center shadow-md cursor-grab active:cursor-grabbing focus:outline-none focus:ring-2 focus:ring-amber-300 z-10 ${
          completed
            ? "bg-emerald-500 text-slate-950"
            : "bg-amber-400 hover:bg-amber-300 text-slate-950"
        }`}
      >
        {completed ? (
          <Check className="w-5 h-5 stroke-[2.5]" />
        ) : (
          <Play className="w-5 h-5 fill-slate-950" />
        )}
      </button>
    </div>
  );
}
