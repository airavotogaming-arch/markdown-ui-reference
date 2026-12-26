import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  Building2,
  Download,
  Info,
  Palette,
  RotateCcw,
  ShieldCheck,
  Trash2,
  User,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { ColorPanelContent } from "@/components/color-panel";
import { PageShell } from "@/components/page-shell";
import { DemoTag } from "@/components/risk";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useChat, type ReportRegion } from "@/lib/chat-store";
import { demoCompany } from "@/lib/demo-data";
import type { Mode } from "@/lib/detection";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — TraceVoid" },
      {
        name: "description",
        content:
          "Configure Personal or Business mode, reporting region, PDF/OCR scanning, AI response style, and guest privacy controls.",
      },
      { property: "og:title", content: "Settings — TraceVoid" },
      {
        property: "og:description",
        content:
          "Configure Personal or Business mode, reporting region, PDF/OCR scanning, AI response style, and guest privacy controls.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Settings,
});

const modes: { id: Mode; icon: typeof User; name: string; text: string }[] = [
  {
    id: "personal",
    icon: User,
    name: "Personal",
    text: "For students, professionals and everyday internet users. Simple checks and advice.",
  },
  {
    id: "business",
    icon: Building2,
    name: "Business",
    text: "For companies and IT teams. Company-aware checks, risk scores, incidents and reports.",
  },
];

function SettingRow({
  title,
  description,
  control,
}: {
  title: string;
  description: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function Settings() {
  const {
    mode,
    setMode,
    preferences,
    updatePreferences,
    resetPreferences,
    threads,
    traces,
    clearThreads,
    clearTraces,
    openTraceBox,
  } = useChat();

  const exportAllTraces = () => {
    if (traces.length === 0) return;
    const blob = new Blob([JSON.stringify(traces, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tracevoid-trace-box-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${traces.length} Trace Box record${traces.length === 1 ? "" : "s"}.`);
  };

  return (
    <PageShell
      title="Settings"
      intro="Customize how TraceVoid scans files, writes replies, and prepares Cyber Cell reports. Chats stay strictly in memory for this guest session."
    >
      {/* Mode selector */}
      <div className="grid gap-3 sm:grid-cols-2">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
            className={cn(
              "rounded-2xl border bg-card/60 p-4 text-left transition-colors",
              mode === m.id ? "border-primary" : "border-border hover:border-primary/50",
            )}
          >
            <m.icon className="size-5 text-primary" />
            <p className="mt-3 text-sm font-medium">{m.name} mode</p>
            <p className="mt-1 text-xs text-muted-foreground">{m.text}</p>
          </button>
        ))}
      </div>

      {/* Appearance & Color Panel */}
      <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Palette className="size-4" />
          </div>
          <div>
            <h2 className="text-base font-medium">Appearance &amp; Color Panel</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Switch accent themes, pick any custom hex color, change background tone, or tune the
              ambient glow live.
            </p>
          </div>
        </div>
        <ColorPanelContent />
      </section>

      {/* Assistant & Scan Preferences */}
      <section className="rounded-2xl border border-border bg-card/60 p-5">
        <h2 className="text-base font-medium">Assistant &amp; Scanning</h2>
        <div className="mt-2 divide-y divide-border/70">
          <SettingRow
            title="AI response style"
            description="Choose short quick answers or detailed breakdowns with evidence explanations."
            control={
              <Select
                value={preferences.responseStyle}
                onValueChange={(v) =>
                  updatePreferences({ responseStyle: v as "concise" | "detailed" })
                }
              >
                <SelectTrigger className="w-36 text-xs" aria-label="AI response style">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="concise" className="text-xs">
                    Concise
                  </SelectItem>
                  <SelectItem value="detailed" className="text-xs">
                    Detailed
                  </SelectItem>
                </SelectContent>
              </Select>
            }
          />
          <SettingRow
            title="Auto-open Site Preview"
            description="Automatically slide open Safe Preview on desktop whenever a link or email is checked."
            control={
              <Switch
                checked={preferences.autoOpenPreview}
                onCheckedChange={(checked) => updatePreferences({ autoOpenPreview: checked })}
                aria-label="Auto-open Site Preview"
              />
            }
          />
          <SettingRow
            title="Auto-read text from screenshots (OCR)"
            description="Extract text, URLs, and emails from uploaded images locally in your browser so TraceVoid can score and explain them."
            control={
              <Switch
                checked={preferences.autoOcrImages}
                onCheckedChange={(checked) => updatePreferences({ autoOcrImages: checked })}
                aria-label="Auto-read text from screenshots"
              />
            }
          />
        </div>
      </section>

      {/* Reports & Trace Box Preferences */}
      <section className="rounded-2xl border border-border bg-card/60 p-5">
        <h2 className="text-base font-medium">Reports &amp; Trace Box</h2>
        <div className="mt-2 divide-y divide-border/70">
          <SettingRow
            title="Default reporting region"
            description="Highlights the closest official Cyber Cell and reporting portals first inside generated reports."
            control={
              <Select
                value={preferences.defaultRegion}
                onValueChange={(v) => updatePreferences({ defaultRegion: v as ReportRegion })}
              >
                <SelectTrigger className="w-44 text-xs" aria-label="Default reporting region">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="thane" className="text-xs">
                    Thane / Maharashtra
                  </SelectItem>
                  <SelectItem value="india" className="text-xs">
                    All India (1930)
                  </SelectItem>
                  <SelectItem value="us" className="text-xs">
                    US / FBI IC3
                  </SelectItem>
                  <SelectItem value="global" className="text-xs">
                    Global / Technical
                  </SelectItem>
                </SelectContent>
              </Select>
            }
          />
          <SettingRow
            title="Auto-open Trace Box on report generation"
            description="Slide open the Trace Box panel automatically whenever you click Generate Report."
            control={
              <Switch
                checked={preferences.autoOpenTraceBox}
                onCheckedChange={(checked) => updatePreferences({ autoOpenTraceBox: checked })}
                aria-label="Auto-open Trace Box on report generation"
              />
            }
          />
          <SettingRow
            title="Include attached evidence in reports"
            description="List screenshots, PDFs, and shared location details inside generated report summaries."
            control={
              <Switch
                checked={preferences.includeEvidenceInReports}
                onCheckedChange={(checked) =>
                  updatePreferences({ includeEvidenceInReports: checked })
                }
                aria-label="Include attached evidence in reports"
              />
            }
          />
          <SettingRow
            title="Defang links in report text"
            description="Convert clickable URLs inside copied/downloaded text reports to hxxps:// and [.] notation."
            control={
              <Switch
                checked={preferences.defangReports}
                onCheckedChange={(checked) => updatePreferences({ defangReports: checked })}
                aria-label="Defang links in report text"
              />
            }
          />
        </div>
      </section>

      {/* Session Privacy & Data Controls */}
      <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <ShieldCheck className="size-4" />
          </div>
          <div>
            <h2 className="text-base font-medium">Guest Privacy &amp; Session Data</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Only the toggles above are stored locally in your browser. Chat messages, attachments,
              and Trace Box logs stay strictly in memory and vanish when this tab closes.
            </p>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-border/70 bg-surface/60 px-3 py-2.5 text-xs">
            <span className="text-muted-foreground">Session chats</span>
            <p className="mt-0.5 text-lg font-medium text-foreground">{threads.length}</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-surface/60 px-3 py-2.5 text-xs">
            <span className="text-muted-foreground">Trace Box reports</span>
            <div className="mt-0.5 flex items-center justify-between">
              <p className="text-lg font-medium text-foreground">{traces.length}</p>
              <button
                type="button"
                onClick={() => openTraceBox()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <Activity className="size-3" /> Open
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={traces.length === 0}
            onClick={exportAllTraces}
            className="gap-1.5 text-xs"
          >
            <Download className="size-3.5" />
            Export Trace Box (.json)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={threads.length === 0}
            onClick={() => {
              clearThreads();
              toast.success("Session chats cleared.");
            }}
            className="gap-1.5 text-xs"
          >
            <Trash2 className="size-3.5" />
            Clear Chats
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={traces.length === 0}
            onClick={() => {
              clearTraces();
              toast.success("Trace Box cleared.");
            }}
            className="gap-1.5 text-xs"
          >
            <Trash2 className="size-3.5" />
            Clear Trace Box
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              resetPreferences();
              toast.success("Settings reset to defaults.");
            }}
            className="gap-1.5 text-xs text-muted-foreground"
          >
            <RotateCcw className="size-3.5" />
            Reset Defaults
          </Button>
        </div>
      </section>

      {mode === "business" && (
        <section className="rounded-2xl border border-border bg-card/60 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-medium">Company security profile</h2>
            <DemoTag />
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Company", demoCompany.name],
              ["Industry", demoCompany.industry],
              ["Domains", demoCompany.domains.join(", ")],
              [
                "Accounts",
                `${demoCompany.employeeCount} employees, ${demoCompany.admins.length} administrators`,
              ],
              ["Applications", `${demoCompany.applications} important applications`],
              ["Assets", demoCompany.assets.join(", ")],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">
            This is a fictional company used for the demonstration. TraceVoid never asks for
            passwords or private keys.
          </p>
        </section>
      )}

      {/* Quick shortcuts */}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
          <Link to="/tools">
            <Wrench className="size-3.5 text-primary" /> Open Security Tools
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
          <Link to="/about">
            <Info className="size-3.5 text-primary" /> About TraceVoid
          </Link>
        </Button>
      </div>
    </PageShell>
  );
}
