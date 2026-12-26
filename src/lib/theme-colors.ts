export type ThemePresetId =
  | "violet"
  | "cyan"
  | "emerald"
  | "blue"
  | "amber"
  | "crimson"
  | "custom";

export type SurfaceMoodId = "obsidian" | "midnight" | "pitch";
export type GlowIntensity = "soft" | "vivid" | "off";

export type ThemePreset = {
  id: Exclude<ThemePresetId, "custom">;
  label: string;
  swatch: string;
  glowSwatch: string;
  primary: string;
  glow: string;
  primaryForeground: string;
};

export type SurfaceMood = {
  id: SurfaceMoodId;
  label: string;
  swatch: string;
  background: string;
  surface: string;
  popover: string;
  secondary: string;
  muted: string;
  accent: string;
  sidebar: string;
  sidebarAccent: string;
};

export type ThemeSettings = {
  themePreset: ThemePresetId;
  customAccentHex: string;
  surfaceMood: SurfaceMoodId;
  glowIntensity: GlowIntensity;
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "violet",
    label: "Void Violet",
    swatch: "#c084fc",
    glowSwatch: "#d946ef",
    primary: "oklch(0.78 0.13 302)",
    glow: "oklch(0.7 0.19 318)",
    primaryForeground: "oklch(0.19 0.03 295)",
  },
  {
    id: "cyan",
    label: "Cyber Cyan",
    swatch: "#22d3ee",
    glowSwatch: "#38bdf8",
    primary: "oklch(0.8 0.13 205)",
    glow: "oklch(0.72 0.16 232)",
    primaryForeground: "oklch(0.18 0.03 220)",
  },
  {
    id: "emerald",
    label: "Emerald Grid",
    swatch: "#34d399",
    glowSwatch: "#2dd4bf",
    primary: "oklch(0.79 0.15 158)",
    glow: "oklch(0.72 0.15 182)",
    primaryForeground: "oklch(0.17 0.03 160)",
  },
  {
    id: "blue",
    label: "Electric Blue",
    swatch: "#60a5fa",
    glowSwatch: "#818cf8",
    primary: "oklch(0.74 0.14 256)",
    glow: "oklch(0.67 0.18 278)",
    primaryForeground: "oklch(0.17 0.03 260)",
  },
  {
    id: "amber",
    label: "Solar Amber",
    swatch: "#fbbf24",
    glowSwatch: "#fb923c",
    primary: "oklch(0.82 0.15 80)",
    glow: "oklch(0.74 0.17 52)",
    primaryForeground: "oklch(0.19 0.04 70)",
  },
  {
    id: "crimson",
    label: "Crimson Pulse",
    swatch: "#fb7185",
    glowSwatch: "#f43f5e",
    primary: "oklch(0.73 0.18 18)",
    glow: "oklch(0.66 0.21 356)",
    primaryForeground: "oklch(0.18 0.04 18)",
  },
];

export const SURFACE_MOODS: SurfaceMood[] = [
  {
    id: "obsidian",
    label: "Obsidian",
    swatch: "#17161a",
    background: "oklch(0.2 0.006 285)",
    surface: "oklch(0.225 0.007 285)",
    popover: "oklch(0.24 0.008 285)",
    secondary: "oklch(0.27 0.008 285)",
    muted: "oklch(0.25 0.007 285)",
    accent: "oklch(0.28 0.012 290)",
    sidebar: "oklch(0.19 0.006 285)",
    sidebarAccent: "oklch(0.26 0.008 285)",
  },
  {
    id: "midnight",
    label: "Midnight",
    swatch: "#0f1422",
    background: "oklch(0.185 0.022 258)",
    surface: "oklch(0.215 0.024 258)",
    popover: "oklch(0.23 0.026 258)",
    secondary: "oklch(0.26 0.026 258)",
    muted: "oklch(0.24 0.022 258)",
    accent: "oklch(0.285 0.032 258)",
    sidebar: "oklch(0.17 0.022 258)",
    sidebarAccent: "oklch(0.245 0.026 258)",
  },
  {
    id: "pitch",
    label: "Pitch OLED",
    swatch: "#050507",
    background: "oklch(0.115 0.003 285)",
    surface: "oklch(0.145 0.004 285)",
    popover: "oklch(0.165 0.005 285)",
    secondary: "oklch(0.2 0.005 285)",
    muted: "oklch(0.18 0.004 285)",
    accent: "oklch(0.22 0.008 285)",
    sidebar: "oklch(0.1 0.003 285)",
    sidebarAccent: "oklch(0.19 0.005 285)",
  },
];

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  themePreset: "violet",
  customAccentHex: "#c084fc",
  surfaceMood: "obsidian",
  glowIntensity: "soft",
};

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  if (trimmed.length === 4) {
    const [, r = "0", g = "0", b = "0"] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

function getRelativeLuminance(hex: string): number {
  const norm = normalizeHex(hex) ?? "#c084fc";
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function resolveThemeTokens(settings: ThemeSettings) {
  const mood =
    SURFACE_MOODS.find((m) => m.id === settings.surfaceMood) ?? SURFACE_MOODS[0]!;
  if (settings.themePreset === "custom") {
    const safeHex = normalizeHex(settings.customAccentHex) ?? "#c084fc";
    const lum = getRelativeLuminance(safeHex);
    const primaryForeground = lum > 0.36 ? "oklch(0.16 0.02 285)" : "oklch(0.98 0.004 285)";
    const glow = `color-mix(in oklab, ${safeHex} 78%, oklch(0.75 0.2 310))`;
    return {
      primary: safeHex,
      glow,
      primaryForeground,
      swatch: safeHex,
      glowSwatch: glow,
      mood,
    };
  }
  const preset =
    THEME_PRESETS.find((p) => p.id === settings.themePreset) ?? THEME_PRESETS[0]!;
  return {
    primary: preset.primary,
    glow: preset.glow,
    primaryForeground: preset.primaryForeground,
    swatch: preset.swatch,
    glowSwatch: preset.glowSwatch,
    mood,
  };
}

export function applyThemeVariables(settings: ThemeSettings): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const tokens = resolveThemeTokens(settings);
  const { mood } = tokens;

  root.style.setProperty("--primary", tokens.primary);
  root.style.setProperty("--primary-glow", tokens.glow);
  root.style.setProperty("--primary-foreground", tokens.primaryForeground);
  root.style.setProperty("--ring", tokens.primary);
  root.style.setProperty("--chart-1", tokens.primary);
  root.style.setProperty("--sidebar-primary", tokens.primary);
  root.style.setProperty("--sidebar-primary-foreground", tokens.primaryForeground);
  root.style.setProperty("--sidebar-ring", tokens.primary);

  root.style.setProperty("--background", mood.background);
  root.style.setProperty("--surface", mood.surface);
  root.style.setProperty("--card", mood.surface);
  root.style.setProperty("--popover", mood.popover);
  root.style.setProperty("--secondary", mood.secondary);
  root.style.setProperty("--muted", mood.muted);
  root.style.setProperty("--accent", mood.accent);
  root.style.setProperty("--sidebar", mood.sidebar);
  root.style.setProperty("--sidebar-accent", mood.sidebarAccent);

  root.dataset["glow"] = settings.glowIntensity;
}

export function buildThemeCssSnippet(settings: ThemeSettings): string {
  const tokens = resolveThemeTokens(settings);
  return `:root {
  --background: ${tokens.mood.background};
  --surface: ${tokens.mood.surface};
  --card: ${tokens.mood.surface};
  --popover: ${tokens.mood.popover};
  --primary: ${tokens.primary};
  --primary-glow: ${tokens.glow};
  --primary-foreground: ${tokens.primaryForeground};
  --ring: ${tokens.primary};
}`;
}
