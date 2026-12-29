export type ThemeAccentId =
  | "blue"
  | "emerald"
  | "teal"
  | "violet"
  | "rose"
  | "amber"
  | "indigo"
  | "slate"
  | "custom";

export type ThemeMode = "light" | "dark";

export interface AppThemeConfig {
  accent: ThemeAccentId;
  customHex?: string;
  mode: ThemeMode;
}

export const DEFAULT_APP_THEME: AppThemeConfig = {
  accent: "blue",
  mode: "light",
};

const STORAGE_KEY = "amigo_app_theme";

type ShadeScale = Record<
  "50" | "100" | "200" | "300" | "400" | "500" | "600" | "700" | "800" | "900" | "950",
  string
>;

const PRESET_SCALES: Record<Exclude<ThemeAccentId, "custom">, ShadeScale> = {
  blue: {
    "50": "#eff6ff",
    "100": "#dbeafe",
    "200": "#bfdbfe",
    "300": "#93c5fd",
    "400": "#60a5fa",
    "500": "#3b82f6",
    "600": "#2563eb",
    "700": "#1d4ed8",
    "800": "#1e40af",
    "900": "#1e3a8a",
    "950": "#172554",
  },
  emerald: {
    "50": "#ecfdf5",
    "100": "#d1fae5",
    "200": "#a7f3d0",
    "300": "#6ee7b7",
    "400": "#34d399",
    "500": "#10b981",
    "600": "#059669",
    "700": "#047857",
    "800": "#065f46",
    "900": "#064e3b",
    "950": "#022c22",
  },
  teal: {
    "50": "#f0fdfa",
    "100": "#ccfbf1",
    "200": "#99f6e4",
    "300": "#5eead4",
    "400": "#2dd4bf",
    "500": "#14b8a6",
    "600": "#0d9488",
    "700": "#0f766e",
    "800": "#115e59",
    "900": "#134e4a",
    "950": "#042f2e",
  },
  violet: {
    "50": "#f5f3ff",
    "100": "#ede9fe",
    "200": "#ddd6fe",
    "300": "#c4b5fd",
    "400": "#a78bfa",
    "500": "#8b5cf6",
    "600": "#7c3aed",
    "700": "#6d28d9",
    "800": "#5b21b6",
    "900": "#4c1d95",
    "950": "#2e1065",
  },
  rose: {
    "50": "#fff1f2",
    "100": "#ffe4e6",
    "200": "#fecdd3",
    "300": "#fda4af",
    "400": "#fb7185",
    "500": "#f43f5e",
    "600": "#e11d48",
    "700": "#be123c",
    "800": "#9f1239",
    "900": "#881337",
    "950": "#4c0519",
  },
  amber: {
    "50": "#fffbeb",
    "100": "#fef3c7",
    "200": "#fde68a",
    "300": "#fcd34d",
    "400": "#fbbf24",
    "500": "#f59e0b",
    "600": "#d97706",
    "700": "#b45309",
    "800": "#92400e",
    "900": "#78350f",
    "950": "#451a03",
  },
  indigo: {
    "50": "#eef2ff",
    "100": "#e0e7ff",
    "200": "#c7d2fe",
    "300": "#a5b4fc",
    "400": "#818cf8",
    "500": "#6366f1",
    "600": "#4f46e5",
    "700": "#4338ca",
    "800": "#3730a3",
    "900": "#312e81",
    "950": "#1e1b4b",
  },
  slate: {
    "50": "#f8fafc",
    "100": "#f1f5f9",
    "200": "#e2e8f0",
    "300": "#cbd5e1",
    "400": "#94a3b8",
    "500": "#64748b",
    "600": "#475569",
    "700": "#334155",
    "800": "#1e293b",
    "900": "#0f172a",
    "950": "#020617",
  },
};

export const THEME_SWATCHES: Array<{
  id: Exclude<ThemeAccentId, "custom">;
  hex: string;
  labelAr: string;
  labelFr: string;
}> = [
  { id: "blue", hex: "#1d4ed8", labelAr: "أزرق", labelFr: "Bleu" },
  { id: "emerald", hex: "#047857", labelAr: "أخضر", labelFr: "Vert" },
  { id: "teal", hex: "#0f766e", labelAr: "فيروزي", labelFr: "Turquoise" },
  { id: "violet", hex: "#6d28d9", labelAr: "بنفسجي", labelFr: "Violet" },
  { id: "indigo", hex: "#4338ca", labelAr: "نيلي", labelFr: "Indigo" },
  { id: "rose", hex: "#be123c", labelAr: "قرمزي", labelFr: "Rose" },
  { id: "amber", hex: "#b45309", labelAr: "ذهبي", labelFr: "Ambre" },
  { id: "slate", hex: "#334155", labelAr: "رمادي داكن", labelFr: "Ardoise" },
];

export function normalizeHexColor(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const hex3 = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (hex3) {
    const [r, g, b] = hex3[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const hex6 = trimmed.match(/^#([0-9a-fA-F]{6})$/);
  if (hex6) {
    return `#${hex6[1].toLowerCase()}`;
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(baseHex: string, targetHex: string, weight: number): string {
  const [r1, g1, b1] = hexToRgb(baseHex);
  const [r2, g2, b2] = hexToRgb(targetHex);
  return rgbToHex(
    r1 + (r2 - r1) * weight,
    g1 + (g2 - g1) * weight,
    b1 + (b2 - b1) * weight
  );
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function buildCustomScale(hex: string): ShadeScale {
  const lum = relativeLuminance(hex);
  const primary700 = lum > 0.32 ? mixHex(hex, "#000000", 0.34) : hex;
  return {
    "50": mixHex(hex, "#ffffff", 0.92),
    "100": mixHex(hex, "#ffffff", 0.84),
    "200": mixHex(hex, "#ffffff", 0.68),
    "300": mixHex(hex, "#ffffff", 0.46),
    "400": mixHex(hex, "#ffffff", 0.26),
    "500": hex,
    "600": mixHex(primary700, "#ffffff", 0.1),
    "700": primary700,
    "800": mixHex(primary700, "#000000", 0.18),
    "900": mixHex(primary700, "#000000", 0.35),
    "950": mixHex(primary700, "#000000", 0.55),
  };
}

export function loadAppTheme(): AppThemeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APP_THEME;
    const parsed = JSON.parse(raw) as Partial<AppThemeConfig>;
    const mode: ThemeMode = parsed.mode === "dark" ? "dark" : "light";
    if (parsed.accent === "custom") {
      const validHex = normalizeHexColor(parsed.customHex);
      if (validHex) {
        return { accent: "custom", customHex: validHex, mode };
      }
      return { accent: "blue", mode };
    }
    if (parsed.accent && parsed.accent in PRESET_SCALES) {
      return { accent: parsed.accent, mode };
    }
    return { accent: "blue", mode };
  } catch {
    return DEFAULT_APP_THEME;
  }
}

export function saveAppTheme(theme: AppThemeConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // Ignore storage errors
  }
}

export function applyAppTheme(theme: AppThemeConfig): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme-mode", theme.mode);
  root.setAttribute("data-theme-accent", theme.accent);

  const validCustom =
    theme.accent === "custom" ? normalizeHexColor(theme.customHex) : null;
  const scale = validCustom
    ? buildCustomScale(validCustom)
    : PRESET_SCALES[
        theme.accent !== "custom" && theme.accent in PRESET_SCALES
          ? theme.accent
          : "blue"
      ];

  for (const [shade, value] of Object.entries(scale)) {
    root.style.setProperty(`--color-blue-${shade}`, value);
  }
}
