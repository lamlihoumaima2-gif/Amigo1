import { useRef, useState, type PointerEvent } from "react";

interface PatternLockPadProps {
  dark?: boolean;
  disabled?: boolean;
  errorFlash?: boolean;
  onComplete: (pattern: number[]) => void;
  minLength?: number;
}

const NODE_COORDS: Array<{ id: number; x: number; y: number }> = [
  { id: 1, x: 45, y: 45 },
  { id: 2, x: 135, y: 45 },
  { id: 3, x: 225, y: 45 },
  { id: 4, x: 45, y: 135 },
  { id: 5, x: 135, y: 135 },
  { id: 6, x: 225, y: 135 },
  { id: 7, x: 45, y: 225 },
  { id: 8, x: 135, y: 225 },
  { id: 9, x: 225, y: 225 },
];

const HIT_RADIUS = 38;

export function PatternLockPad({
  dark = true,
  disabled = false,
  errorFlash = false,
  onComplete,
  minLength = 4,
}: PatternLockPadProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);
  const pathRef = useRef<number[]>([]);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [activeNodes, setActiveNodes] = useState<number[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(
    null
  );

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * 270,
      y: ((clientY - rect.top) / rect.height) * 270,
    };
  };

  const hitNode = (pt: { x: number; y: number }): number | null => {
    for (const node of NODE_COORDS) {
      const dx = pt.x - node.x;
      const dy = pt.y - node.y;
      if (dx * dx + dy * dy <= HIT_RADIUS * HIT_RADIUS) {
        return node.id;
      }
    }
    return null;
  };

  const addNodeIfNew = (nodeId: number) => {
    if (pathRef.current.includes(nodeId)) return;
    pathRef.current = [...pathRef.current, nodeId];
    setActiveNodes(pathRef.current);
  };

  const hitAlongSegment = (
    from: { x: number; y: number } | null,
    to: { x: number; y: number }
  ) => {
    if (from) {
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const sample = {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
        };
        const id = hitNode(sample);
        if (id !== null) addNodeIfNew(id);
      }
      return;
    }
    const id = hitNode(to);
    if (id !== null) addNodeIfNew(id);
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    draggingRef.current = true;
    setIsDragging(true);
    pathRef.current = [];
    lastPtRef.current = pt;
    setActiveNodes([]);
    setPointerPos(pt);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in iframes / mobile WebViews
    }
    hitAlongSegment(null, pt);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    setPointerPos(pt);
    hitAlongSegment(lastPtRef.current, pt);
    lastPtRef.current = pt;
  };

  const finishDrag = (e: PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    lastPtRef.current = null;
    setPointerPos(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
    const result = [...pathRef.current];
    if (result.length >= minLength) {
      onComplete(result);
    } else if (result.length > 0) {
      onComplete(result);
    }
    window.setTimeout(() => {
      pathRef.current = [];
      setActiveNodes([]);
    }, 320);
  };

  const lineColor = errorFlash
    ? "#f87171"
    : dark
      ? "#34d399"
      : "#059669";

  const getCoord = (id: number) => NODE_COORDS.find((n) => n.id === id)!;

  return (
    <div
      dir="ltr"
      className={`w-full flex items-center justify-center rounded-2xl border p-2 select-none touch-none ${
        dark
          ? errorFlash
            ? "bg-red-950/35 border-red-400/60"
            : "bg-slate-900/90 border-slate-700/80"
          : errorFlash
            ? "bg-red-50 border-red-300"
            : "bg-slate-50 border-slate-200"
      }`}
    >
      <svg
        ref={svgRef}
        viewBox="0 0 270 270"
        className="w-full max-w-[232px] aspect-square touch-none cursor-crosshair"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {/* Lines between connected nodes */}
        {activeNodes.map((id, idx) => {
          if (idx === 0) return null;
          const prev = getCoord(activeNodes[idx - 1]);
          const curr = getCoord(id);
          return (
            <line
              key={`${prev.id}-${curr.id}`}
              x1={prev.x}
              y1={prev.y}
              x2={curr.x}
              y2={curr.y}
              stroke={lineColor}
              strokeWidth={5}
              strokeLinecap="round"
              opacity={0.9}
            />
          );
        })}

        {/* Active trailing line to pointer */}
        {isDragging && activeNodes.length > 0 && pointerPos && (
          <line
            x1={getCoord(activeNodes[activeNodes.length - 1]).x}
            y1={getCoord(activeNodes[activeNodes.length - 1]).y}
            x2={pointerPos.x}
            y2={pointerPos.y}
            stroke={lineColor}
            strokeWidth={4}
            strokeLinecap="round"
            opacity={0.55}
          />
        )}

        {/* 9 Grid Nodes */}
        {NODE_COORDS.map((node) => {
          const isActive = activeNodes.includes(node.id);
          const orderIdx = activeNodes.indexOf(node.id);
          return (
            <g key={node.id}>
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? 22 : 16}
                fill={
                  isActive
                    ? errorFlash
                      ? "rgba(248,113,113,0.2)"
                      : "rgba(52,211,153,0.2)"
                    : "transparent"
                }
                stroke={
                  isActive
                    ? lineColor
                    : dark
                      ? "rgba(148,163,184,0.45)"
                      : "rgba(100,116,139,0.4)"
                }
                strokeWidth={isActive ? 2.5 : 1.5}
              />
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive ? 8 : 6}
                fill={
                  isActive
                    ? lineColor
                    : dark
                      ? "#94a3b8"
                      : "#64748b"
                }
              />
              {isActive && orderIdx >= 0 && (
                <text
                  x={node.x}
                  y={node.y - 26}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="monospace"
                  fill={lineColor}
                  fontWeight="700"
                >
                  {orderIdx + 1}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
