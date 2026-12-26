import { useEffect, useState } from "react";
import { Check, Copy, Palette, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useChat } from "@/lib/chat-store";
import {
  buildThemeCssSnippet,
  DEFAULT_THEME_SETTINGS,
  normalizeHex,
  resolveThemeTokens,
  SURFACE_MOODS,
  THEME_PRESETS,
  type GlowIntensity,
} from "@/lib/theme-colors";
import { cn } from "@/lib/utils";

const GLOW_OPTIONS: { id: GlowIntensity; label: string }[] = [
  { id: "soft", label: "Soft" },
  { id: "vivid", label: "Vivid" },
  { id: "off", label: "Off" },
];

export function ColorPanelContent({ compact = false }: { compact?: boolean }) {
  const { preferences, updatePreferences } = useChat();
  const [hexDraft, setHexDraft] = useState(preferences.customAccentHex);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setHexDraft(preferences.customAccentHex);
  }, [preferences.customAccentHex]);

  const activeTokens = resolveThemeTokens({
    themePreset: preferences.themePreset,
    customAccentHex: preferences.customAccentHex,
    surfaceMood: preferences.surfaceMood,
    glowIntensity: preferences.glowIntensity,
  });

  const handleHexInput = (raw: string) => {
    const withHash = raw.startsWith("#") ? raw : `#${raw}`;
    setHexDraft(withHash);
    const valid = normalizeHex(withHash);
    if (valid) {
      updatePreferences({ themePreset: "custom", customAccentHex: valid });
    }
  };

  const handleCopyCss = async () => {
    const snippet = buildThemeCssSnippet({
      themePreset: preferences.themePreset,
      customAccentHex: preferences.customAccentHex,
      surfaceMood: preferences.surfaceMood,
      glowIntensity: preferences.glowIntensity,
    });
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      toast.success("Copied theme CSS variables.");
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy CSS variables.");
    }
  };

  const handleReset = () => {
    updatePreferences(DEFAULT_THEME_SETTINGS);
    toast.success("Reset colors to Void Violet.");
  };

  const isDefault =
    preferences.themePreset === DEFAULT_THEME_SETTINGS.themePreset &&
    preferences.surfaceMood === DEFAULT_THEME_SETTINGS.surfaceMood &&
    preferences.glowIntensity === DEFAULT_THEME_SETTINGS.glowIntensity;

  return (
    <div className={cn("space-y-4", compact ? "text-xs" : "text-sm")}>
      {/* Accent presets */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Accent Color
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span
              className="size-2.5 rounded-full border border-white/20"
              style={{ backgroundColor: activeTokens.swatch }}
            />
            {preferences.themePreset === "custom"
              ? preferences.customAccentHex.toUpperCase()
              : THEME_PRESETS.find((p) => p.id === preferences.themePreset)?.label ?? "Void Violet"}
          </span>
        </div>
        <div className={cn("grid gap-2", compact ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3")}>
          {THEME_PRESETS.map((preset) => {
            const active = preferences.themePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  updatePreferences({
                    themePreset: preset.id,
                    customAccentHex: preset.swatch,
                  })
                }
                className={cn(
                  "group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-surface/60 text-muted-foreground hover:border-primary/50 hover:text-foreground",
                )}
              >
                <span
                  className="relative flex size-5 shrink-0 items-center justify-center rounded-full shadow-inner ring-1 ring-white/15"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${preset.swatch}, ${preset.glowSwatch})`,
                  }}
                >
                  {active && <Check className="size-3 text-slate-950" strokeWidth={2.75} />}
                </span>
                <span className="truncate text-[11px] font-medium">{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom hex picker */}
      <div>
        <label
          htmlFor={compact ? "custom-accent-popover" : "custom-accent-settings"}
          className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
        >
          Custom Hex
        </label>
        <div className="flex items-center gap-2">
          <label
            className="relative flex size-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-input shadow-inner transition-transform hover:scale-105"
            style={{ backgroundColor: activeTokens.swatch }}
            title="Pick custom accent color"
          >
            <input
              type="color"
              aria-label="Pick custom accent color"
              value={normalizeHex(preferences.customAccentHex) ?? "#c084fc"}
              onChange={(e) => {
                const next = e.target.value.toLowerCase();
                setHexDraft(next);
                updatePreferences({ themePreset: "custom", customAccentHex: next });
              }}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
          <Input
            id={compact ? "custom-accent-popover" : "custom-accent-settings"}
            value={hexDraft}
            onChange={(e) => handleHexInput(e.target.value)}
            placeholder="#c084fc"
            maxLength={7}
            className="h-9 font-mono text-xs uppercase"
          />
        </div>
      </div>

      {/* Surface mood */}
      <div>
        <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Background Tone
        </span>
        <div className="grid grid-cols-3 gap-2">
          {SURFACE_MOODS.map((mood) => {
            const active = preferences.surfaceMood === mood.id;
            return (
              <button
                key={mood.id}
                type="button"
                aria-pressed={active}
                onClick={() => updatePreferences({ surfaceMood: mood.id })}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl border px-2 py-2 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-surface/60 text-muted-foreground hover:border-primary/50 hover:text-foreground",
                )}
              >
                <span
                  className="size-3.5 shrink-0 rounded-full border border-white/25"
                  style={{ backgroundColor: mood.swatch }}
                />
                <span className="truncate text-[11px] font-medium">{mood.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ambient glow */}
      <div>
        <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          <Sparkles className="size-3 text-primary" />
          Ambient Glow
        </span>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface/50 p-1">
          {GLOW_OPTIONS.map((opt) => {
            const active = preferences.glowIntensity === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => updatePreferences({ glowIntensity: opt.id })}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleCopyCss()}
          className="h-8 gap-1.5 text-[11px]"
        >
          {copied ? <Check className="size-3.5 text-risk-low" /> : <Copy className="size-3.5" />}
          {copied ? "Copied CSS" : "Copy CSS"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isDefault}
          onClick={handleReset}
          className="h-8 gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </div>
    </div>
  );
}

export function ColorPanelPopover() {
  const { preferences } = useChat();
  const activeTokens = resolveThemeTokens({
    themePreset: preferences.themePreset,
    customAccentHex: preferences.customAccentHex,
    surfaceMood: preferences.surfaceMood,
    glowIntensity: preferences.glowIntensity,
  });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Open color panel"
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/50 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <span
            className="size-2.5 rounded-full ring-1 ring-white/25"
            style={{ backgroundColor: activeTokens.swatch }}
          />
          <Palette className="size-3.5 text-primary" />
          <span className="hidden md:inline">Colors</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[310px] rounded-2xl border-border/90 bg-popover/95 p-4 backdrop-blur-md"
      >
        <div className="mb-3 flex items-center gap-2 border-b border-border/70 pb-2.5">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Palette className="size-3.5" />
          </div>
          <div>
            <p className="text-xs font-medium text-foreground">Color Panel</p>
            <p className="text-[10px] text-muted-foreground">Live theme preview · saved locally</p>
          </div>
        </div>
        <ColorPanelContent compact />
      </PopoverContent>
    </Popover>
  );
}
