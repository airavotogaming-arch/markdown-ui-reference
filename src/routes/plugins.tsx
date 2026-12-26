import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  Copy,
  ExternalLink,
  Plug2,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PluginLogo, type PluginId } from "@/components/plugin-logos";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useChat } from "@/lib/chat-store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/plugins")({
  head: () => ({
    meta: [
      { title: "Plugins — TraceVoid" },
      {
        name: "description",
        content:
          "Connect quick-handoff workflows between TraceVoid and Claude, ChatGPT, Gemini, Perplexity, VirusTotal, Slack, and Email.",
      },
      { property: "og:title", content: "Plugins — TraceVoid" },
      {
        property: "og:description",
        content:
          "Connect quick-handoff workflows between TraceVoid and Claude, ChatGPT, Gemini, Perplexity, VirusTotal, Slack, and Email.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PluginsPage,
});

type PluginCategory = "ai" | "security";

type PluginDefinition = {
  id: PluginId;
  name: string;
  vendor: string;
  category: PluginCategory;
  categoryLabel: string;
  url: string;
  summary: string;
  handoffLabel: string;
  capabilities: string[];
  defaultNote: string;
  defaultEnabled: boolean;
};

const PLUGINS: PluginDefinition[] = [
  {
    id: "claude",
    name: "Claude",
    vendor: "Anthropic",
    category: "ai",
    categoryLabel: "AI Assistant",
    url: "https://claude.ai/new",
    summary:
      "Hand off long incident reports, phishing PDFs, and policy drafts for deep structured review.",
    handoffLabel: "Prompt handoff",
    capabilities: [
      "Summarize multi-page PDF evidence",
      "Draft formal Cyber Cell complaint letters",
      "Second-opinion phishing analysis",
    ],
    defaultNote:
      "Review this TraceVoid finding carefully and rewrite the incident summary into a clear, formal Cyber Cell complaint letter.",
    defaultEnabled: true,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    vendor: "OpenAI",
    category: "ai",
    categoryLabel: "AI Assistant",
    url: "https://chatgpt.com/",
    summary:
      "Send sanitized threat summaries for step-by-step recovery checklists and plain-language explanations.",
    handoffLabel: "Prompt handoff",
    capabilities: [
      "Build personalized account recovery steps",
      "Explain suspicious headers or scripts simply",
      "Draft employee phishing awareness alerts",
    ],
    defaultNote:
      "Explain the risk below in plain language and give a prioritized 5-step recovery checklist without assuming any passwords were leaked.",
    defaultEnabled: true,
  },
  {
    id: "gemini",
    name: "Gemini",
    vendor: "Google",
    category: "ai",
    categoryLabel: "AI Assistant",
    url: "https://gemini.google.com/app",
    summary:
      "Pair screenshot context, Google Workspace safety tips, and multimodal document triage with TraceVoid.",
    handoffLabel: "Prompt handoff",
    capabilities: [
      "Cross-check suspicious emails & docs",
      "Review attached screenshot OCR notes",
      "Draft Workspace security reminders",
    ],
    defaultNote:
      "Analyze this TraceVoid security context and highlight the top warning signs, likely attack goal, and immediate safe actions.",
    defaultEnabled: false,
  },
  {
    id: "perplexity",
    name: "Perplexity",
    vendor: "Perplexity AI",
    category: "ai",
    categoryLabel: "AI Research",
    url: "https://www.perplexity.ai/",
    summary:
      "Look up live scam campaigns, recent domain abuse reports, CVEs, and official advisories with sources.",
    handoffLabel: "Research handoff",
    capabilities: [
      "Search recent scam & phishing reports",
      "Verify official helpline & portal notices",
      "Track CVEs with cited web sources",
    ],
    defaultNote:
      "Search for verified public scam alerts, abuse reports, or official advisories related to this TraceVoid finding. Include official source links.",
    defaultEnabled: true,
  },
  {
    id: "virustotal",
    name: "VirusTotal",
    vendor: "Google Cloud",
    category: "security",
    categoryLabel: "Threat Intel",
    url: "https://www.virustotal.com/gui/home/search",
    summary:
      "Cross-check suspicious URLs, domains, IP addresses, and file hashes against 70+ security engines.",
    handoffLabel: "Direct lookup",
    capabilities: [
      "Multi-vendor URL & domain scanning",
      "File hash (SHA-256) malware lookup",
      "Passive DNS & redirect history",
    ],
    defaultNote:
      "Copy the defanged or exact indicator from TraceVoid and paste it into VirusTotal's Search tab — never upload sensitive private PDFs.",
    defaultEnabled: true,
  },
  {
    id: "slack",
    name: "Slack",
    vendor: "Salesforce",
    category: "security",
    categoryLabel: "Team Ops",
    url: "https://slack.com/",
    summary:
      "Format concise security alerts ready to paste into your IT, incident-response, or family safety channel.",
    handoffLabel: "Alert formatter",
    capabilities: [
      "Generate crisp markdown incident alerts",
      "Share Trace Box tracking IDs with teams",
      "Include safe defanged links & next steps",
    ],
    defaultNote:
      "Format as a brief Slack alert for #security-alerts with Risk Level, Tracking ID, Summary, and immediate owner actions.",
    defaultEnabled: false,
  },
  {
    id: "email",
    name: "Email",
    vendor: "Mail / Gmail",
    category: "security",
    categoryLabel: "Reporting",
    url: "mailto:",
    summary:
      "Open a pre-filled incident report email draft to your IT team, bank, or Cyber Cell with one tap.",
    handoffLabel: "Email draft",
    capabilities: [
      "Pre-fill subject & TraceVoid report summary",
      "Save a default recipient (e.g. IT or Cyber Cell)",
      "Opens cleanly in your own mail app to review",
    ],
    defaultNote:
      "Hello,\n\nI am sharing a security incident report prepared with TraceVoid for review and next steps.",
    defaultEnabled: true,
  },
];

type PluginPrefsMap = Record<
  string,
  { enabled: boolean; customNote?: string; recipientEmail?: string }
>;

const PLUGINS_STORAGE_KEY = "tracevoid.plugins.v1";

function buildDefaultPrefs(): PluginPrefsMap {
  return Object.fromEntries(PLUGINS.map((p) => [p.id, { enabled: p.defaultEnabled }]));
}

function safePluginUrl(raw: string): string | null {
  if (raw.startsWith("mailto:")) return raw;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeEmail(raw: string): string {
  const clean = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : "";
}

function PluginsPage() {
  const { traces } = useChat();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | PluginCategory>("all");
  const [prefs, setPrefs] = useState<PluginPrefsMap>(() => buildDefaultPrefs());
  const [selectedId, setSelectedId] = useState<PluginId | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PLUGINS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PluginPrefsMap;
      if (parsed && typeof parsed === "object") {
        setPrefs((prev) => ({ ...prev, ...parsed }));
      }
    } catch {
      // ignore invalid storage data
    }
  }, []);

  const persistPrefs = (next: PluginPrefsMap) => {
    setPrefs(next);
    try {
      window.localStorage.setItem(PLUGINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const togglePlugin = (id: PluginId, enabled: boolean) => {
    const current = prefs[id] ?? { enabled: false };
    persistPrefs({ ...prefs, [id]: { ...current, enabled } });
    const name = PLUGINS.find((p) => p.id === id)?.name ?? id;
    toast.success(`${name} ${enabled ? "enabled" : "disabled"} for quick handoff.`);
  };

  const updateNote = (id: PluginId, customNote: string) => {
    const current = prefs[id] ?? { enabled: false };
    persistPrefs({ ...prefs, [id]: { ...current, customNote } });
  };

  const updateRecipientEmail = (id: PluginId, recipientEmail: string) => {
    const current = prefs[id] ?? { enabled: false };
    persistPrefs({ ...prefs, [id]: { ...current, recipientEmail } });
  };

  const enabledCount = useMemo(
    () => PLUGINS.filter((p) => prefs[p.id]?.enabled).length,
    [prefs],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLUGINS.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.vendor.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const latestTrace = traces[0] ?? null;
  const selectedPlugin = selectedId ? PLUGINS.find((p) => p.id === selectedId) ?? null : null;

  const buildHandoffPrompt = (plugin: PluginDefinition): string => {
    const instruction = (prefs[plugin.id]?.customNote ?? plugin.defaultNote).trim();
    if (latestTrace) {
      return [
        instruction,
        "",
        `--- TraceVoid Handoff (${latestTrace.id}) ---`,
        `Target: ${latestTrace.target}`,
        `Risk: ${latestTrace.riskLevel} (${latestTrace.riskScore}/100)`,
        `Status: ${latestTrace.status}`,
        `Summary: ${latestTrace.fields.summary || latestTrace.fields.subject}`,
        "",
        latestTrace.fields.fullReport.slice(0, 2200),
      ].join("\n");
    }
    return [
      instruction,
      "",
      "--- TraceVoid Handoff ---",
      "Target: [paste URL, email, or extracted PDF/OCR text here]",
      "Risk: [paste TraceVoid score & key warning signs]",
      "",
      "Note: Never paste passwords, OTPs, banking PINs, or private keys.",
    ].join("\n");
  };

  const buildLaunchUrl = (plugin: PluginDefinition): string | null => {
    if (plugin.id !== "email") return safePluginUrl(plugin.url);
    const to = sanitizeEmail(prefs[plugin.id]?.recipientEmail ?? "");
    const subject = latestTrace
      ? `TraceVoid Security Report [${latestTrace.id}] — ${latestTrace.riskLevel} Risk`
      : "TraceVoid Security Incident Report";
    const body = buildHandoffPrompt(plugin).slice(0, 1800);
    const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return `mailto:${encodeURIComponent(to)}?${query}`;
  };

  const copyHandoff = async (plugin: PluginDefinition) => {
    try {
      await navigator.clipboard.writeText(buildHandoffPrompt(plugin));
      setCopiedId(plugin.id);
      toast.success(
        latestTrace
          ? `Copied ${latestTrace.id} context for ${plugin.name}.`
          : `Copied ${plugin.name} handoff prompt.`,
      );
      window.setTimeout(() => setCopiedId((curr) => (curr === plugin.id ? null : curr)), 1800);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Heading */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
              <Plug2 className="size-3" />
              Connected Ecosystem
            </div>
            <h1 className="mt-2.5 text-2xl font-medium tracking-tight sm:text-3xl">Plugins</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Launch and hand off TraceVoid findings to your favorite AI assistants and security
              tools in one tap. Everything stays local until you choose to paste or open an app.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 self-start rounded-xl border border-border bg-card/60 px-3 py-2 text-xs sm:self-auto">
            <span className="size-2 rounded-full bg-risk-low" aria-hidden />
            <span className="font-medium text-foreground">{enabledCount} of {PLUGINS.length}</span>
            <span className="text-muted-foreground">enabled</span>
          </div>
        </div>

        {/* Context banner */}
        <div className="mt-5 flex flex-col gap-2 rounded-2xl border border-border bg-card/50 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex items-start gap-2.5 sm:items-center">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary sm:mt-0" />
            <p className="text-muted-foreground">
              {latestTrace ? (
                <>
                  Ready to hand off latest report{" "}
                  <span className="font-medium text-foreground">{latestTrace.id}</span> (
                  {latestTrace.riskLevel} {latestTrace.riskScore}/100).
                </>
              ) : (
                <>
                  Generate a report in Chat to automatically attach its summary when you copy a
                  plugin handoff prompt.
                </>
              )}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full border border-border bg-background/60 px-2 py-0.5 text-[11px] text-muted-foreground sm:self-auto">
            <Sparkles className="size-3 text-primary" /> Quick handoff · no API keys needed
          </span>
        </div>

        {/* Search + Filter controls */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plugins..."
              aria-label="Search plugins"
              className="h-10 bg-card/60 pl-9 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: "all", label: `All apps (${PLUGINS.length})` },
                { id: "ai", label: "AI Assistants (4)" },
                { id: "security", label: "Security & Ops (3)" },
              ] as const
            ).map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-primary/60 bg-primary/15 text-foreground"
                      : "border-border bg-card/40 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Plugin cards grid */}
        {filtered.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/30 px-6 py-10 text-center text-sm text-muted-foreground">
            No plugins match “{query}”. Try clearing the search or filter.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((plugin) => {
              const enabled = Boolean(prefs[plugin.id]?.enabled);
              const safeUrl = buildLaunchUrl(plugin);
              const isEmail = plugin.id === "email";
              const isCopied = copiedId === plugin.id;

              return (
                <article
                  key={plugin.id}
                  className={cn(
                    "group flex h-full flex-col rounded-2xl border bg-card/60 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-card/85",
                    enabled ? "border-primary/35" : "border-border",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <PluginLogo id={plugin.id} className="size-11 shrink-0 drop-shadow-sm" />
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-medium text-foreground">
                          {plugin.name}
                        </h2>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {plugin.vendor} · {plugin.categoryLabel}
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={enabled}
                      onCheckedChange={(checked) => togglePlugin(plugin.id, checked)}
                      aria-label={`Toggle ${plugin.name}`}
                    />
                  </div>

                  <p className="mt-3.5 text-xs leading-relaxed text-muted-foreground">
                    {plugin.summary}
                  </p>

                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                        enabled
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "size-1.5 rounded-full",
                          enabled ? "bg-primary" : "bg-muted-foreground/60",
                        )}
                      />
                      {enabled ? "Ready" : "Off"}
                    </span>
                    <span className="rounded-full border border-border/80 px-2 py-0.5 text-[10px] text-muted-foreground">
                      {plugin.handoffLabel}
                    </span>
                  </div>

                  <div className="mt-auto grid grid-cols-3 gap-1.5 pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedId(plugin.id)}
                      className="h-9 gap-1 px-2 text-xs"
                    >
                      <Settings2 className="size-3.5" />
                      <span className="truncate">Setup</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copyHandoff(plugin)}
                      className="h-9 gap-1 px-2 text-xs"
                    >
                      {isCopied ? (
                        <Check className="size-3.5 text-risk-low" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                      <span className="truncate">{isCopied ? "Copied" : "Copy"}</span>
                    </Button>
                    {safeUrl ? (
                      <Button
                        asChild
                        size="sm"
                        variant={enabled ? "default" : "secondary"}
                        className="h-9 gap-1 px-2 text-xs"
                      >
                        <a
                          href={safeUrl}
                          {...(isEmail ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                        >
                          <span className="truncate">{isEmail ? "Draft" : "Open"}</span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      </Button>
                    ) : (
                      <Button size="sm" disabled className="h-9 text-xs">
                        Open
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Configure & Handoff Dialog */}
        <Dialog
          open={Boolean(selectedPlugin)}
          onOpenChange={(open) => {
            if (!open) setSelectedId(null);
          }}
        >
          {selectedPlugin && (
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <PluginLogo id={selectedPlugin.id} className="size-11 shrink-0" />
                  <div className="min-w-0 text-left">
                    <DialogTitle className="text-base">{selectedPlugin.name}</DialogTitle>
                    <DialogDescription className="text-xs">
                      {selectedPlugin.vendor} · {selectedPlugin.categoryLabel}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-border bg-surface/60 px-3 py-2.5">
                  <div>
                    <p className="font-medium text-foreground">Enable quick handoff</p>
                    <p className="text-[11px] text-muted-foreground">
                      Saved locally in this browser only.
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(prefs[selectedPlugin.id]?.enabled)}
                    onCheckedChange={(checked) => togglePlugin(selectedPlugin.id, checked)}
                    aria-label={`Enable ${selectedPlugin.name}`}
                  />
                </div>

                <div>
                  <p className="font-medium text-foreground">Best used for</p>
                  <ul className="mt-1.5 space-y-1 text-muted-foreground">
                    {selectedPlugin.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {selectedPlugin.id === "email" && (
                  <div>
                    <label htmlFor="plugin-recipient-email" className="font-medium text-foreground">
                      Default recipient email (optional)
                    </label>
                    <Input
                      id="plugin-recipient-email"
                      type="email"
                      value={prefs[selectedPlugin.id]?.recipientEmail ?? ""}
                      onChange={(e) => updateRecipientEmail(selectedPlugin.id, e.target.value)}
                      placeholder="cp.thane.online@mahapolice.gov.in"
                      className="mt-1.5 h-9 bg-surface/60 text-xs"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="plugin-custom-note"
                    className="font-medium text-foreground"
                  >
                    Default handoff instruction
                  </label>
                  <Textarea
                    id="plugin-custom-note"
                    rows={3}
                    value={prefs[selectedPlugin.id]?.customNote ?? selectedPlugin.defaultNote}
                    onChange={(e) => updateNote(selectedPlugin.id, e.target.value)}
                    className="mt-1.5 resize-none bg-surface/60 text-xs"
                  />
                </div>

                <div className="rounded-xl border border-border/80 bg-surface/50 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Privacy note:</strong> TraceVoid does not send
                  your chats, files, or passwords to {selectedPlugin.name} automatically.{" "}
                  {selectedPlugin.id === "email"
                    ? "Opening Draft launches your own email app so you can review and send it yourself."
                    : "Clicking Copy Prompt prepares the text on your clipboard so you can review it before pasting."}
                </div>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void copyHandoff(selectedPlugin)}
                    className="gap-1.5 text-xs"
                  >
                    {copiedId === selectedPlugin.id ? (
                      <Check className="size-3.5 text-risk-low" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {copiedId === selectedPlugin.id ? "Copied prompt" : "Copy Prompt"}
                  </Button>
                  {buildLaunchUrl(selectedPlugin) && (
                    <Button asChild className="gap-1.5 text-xs">
                      <a
                        href={buildLaunchUrl(selectedPlugin)!}
                        {...(selectedPlugin.id === "email"
                          ? {}
                          : { target: "_blank", rel: "noopener noreferrer" })}
                      >
                        {selectedPlugin.id === "email"
                          ? "Open Email Draft"
                          : `Open ${selectedPlugin.name}`}
                        <ExternalLink className="size-3.5" />
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </DialogContent>
          )}
        </Dialog>
      </div>
    </div>
  );
}
