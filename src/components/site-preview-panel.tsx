import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Mail,
  Maximize2,
  Minimize2,
  Minus,
  PanelRightOpen,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useChat } from "@/lib/chat-store";
import type { SitePreviewData } from "@/lib/preview-protocol";
import { cn } from "@/lib/utils";
import { DemoTag, RiskBadge } from "./risk";

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildMarkdownReport(data: SitePreviewData): string {
  const lines: string[] = [
    `# TraceVoid Security Report: ${data.target}`,
    `- Type: ${data.kind}`,
    `- Checked: ${data.fetchedAt}`,
  ];
  if (data.check) {
    lines.push(`- Risk: ${data.check.level} (${data.check.score}/100)`);
    lines.push(`- Evidence: ${data.check.evidence}`);
    lines.push(`- Sources: ${data.check.source}`);
  }
  if (data.snapshot) {
    if (data.snapshot.title) lines.push(`- Title: ${data.snapshot.title}`);
    if (data.snapshot.finalUrl) lines.push(`- Final URL: ${data.snapshot.finalUrl}`);
    if (data.snapshot.ip) lines.push(`- IP: ${data.snapshot.ip}`);
    const loc = [data.snapshot.city, data.snapshot.country].filter(Boolean).join(", ");
    if (loc) lines.push(`- Location: ${loc}`);
    if (data.snapshot.asnName) lines.push(`- Hosting / ASN: ${data.snapshot.asnName}`);
    if (data.snapshot.tlsIssuer) {
      lines.push(
        `- TLS: ${data.snapshot.tlsIssuer}${data.snapshot.tlsValidDays !== null ? ` (${data.snapshot.tlsValidDays} days left)` : ""}`,
      );
    }
  }
  if (data.exposure) {
    lines.push(`- Public Breaches: ${data.exposure.totalBreaches}`);
    lines.push(`- Paste Dumps: ${data.exposure.pasteCount}`);
    if (data.exposure.exposedDataTypes.length > 0) {
      lines.push(`- Exposed Data Types: ${data.exposure.exposedDataTypes.join(", ")}`);
    }
  }
  if (data.subdomains.length > 0) {
    lines.push("", `## Subdomains (CertSpotter CT: ${data.subdomains.length})`);
    for (const sub of data.subdomains) lines.push(`- ${sub}`);
  }
  if (data.check && data.check.signals.length > 0) {
    lines.push("", "## Detection Signals");
    for (const s of data.check.signals) lines.push(`- **${s.label}:** ${s.detail}`);
  }
  if (data.check && data.check.actions.length > 0) {
    lines.push("", "## Recommended Next Steps");
    for (const a of data.check.actions) lines.push(`- ${a}`);
  }
  return lines.join("\n");
}

const MIN_WIDTH = 280;
const MAX_WIDTH_RATIO = 0.78;
const DEFAULT_WIDTH = 380;

export function SitePreviewPanel({
  maximized,
  onMaximizedChange,
}: {
  maximized: boolean;
  onMaximizedChange: (value: boolean) => void;
}) {
  const { mode, previewOpen, previewTarget, previewCheck, openPreview, setPreviewOpen, closePreview } =
    useChat();
  const [address, setAddress] = useState(previewTarget ?? "");
  const [panelWidth, setPanelWidth] = useState<number>(DEFAULT_WIDTH);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SitePreviewData | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const dragStartRef = useRef<{ x: number; startWidth: number } | null>(null);
  const setMaximized = onMaximizedChange;

  const copyReport = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(data));
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const exportJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = data.target.replace(/[^a-z0-9.-]+/gi, "_").slice(0, 60) || "report";
    a.href = url;
    a.download = `tracevoid-${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    setAddress(previewTarget ?? "");
  }, [previewTarget]);

  const loadPreview = useCallback(
    async (target: string, signal?: AbortSignal) => {
      const clean = target.trim();
      if (!clean) return;
      setLoading(true);
      setError(null);
      setImgFailed(false);
      try {
        const res = await fetch("/api/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target: clean, mode }),
          ...(signal ? { signal } : {}),
        });
        if (!res.ok) {
          throw new Error("Preview service returned an error");
        }
        const json = (await res.json()) as SitePreviewData;
        setData(json);
      } catch (err) {
        if (!((err instanceof DOMException || err instanceof Error) && err.name === "AbortError")) {
          setError("Could not load preview data right now. Try refreshing.");
        }
      } finally {
        setLoading(false);
      }
    },
    [mode],
  );

  useEffect(() => {
    if (!previewOpen || !previewTarget) return;
    const controller = new AbortController();
    void loadPreview(previewTarget, controller.signal);
    return () => controller.abort();
  }, [previewOpen, previewTarget, loadPreview]);

  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (maximized) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, startWidth: panelWidth };
    setDragging(true);
  };

  const onResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const delta = start.x - e.clientX;
    const maxPx = Math.max(MIN_WIDTH, Math.round(window.innerWidth * MAX_WIDTH_RATIO));
    const next = Math.max(MIN_WIDTH, Math.min(maxPx, start.startWidth + delta));
    setPanelWidth(next);
  };

  const stopResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Minimized state: slim docked right-edge rail (never a floating popup)
  if (!previewOpen) {
    return (
      <div className="hidden h-dvh w-9 shrink-0 flex-col items-center border-l border-border bg-sidebar/80 py-2.5 sm:flex">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground hover:text-primary"
          aria-label="Open Safe Preview panel"
          title="Open Safe Preview"
          onClick={() => setPreviewOpen(true)}
        >
          <PanelRightOpen className="size-4" />
        </Button>
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className="mt-4 [writing-mode:vertical-rl] rotate-180 text-[11px] font-medium tracking-wide text-muted-foreground transition-colors hover:text-foreground"
        >
          Safe Preview
        </button>
      </div>
    );
  }

  const activeCheck = data?.check ?? previewCheck;
  const screenshotUrl = data?.snapshot?.screenshotUrl ?? null;
  const safeScreenshot = (() => {
    if (!screenshotUrl) return null;
    try {
      const parsed = new URL(screenshotUrl);
      if (parsed.protocol !== "https:") return null;
      if (
        parsed.hostname === "urlscan.io" &&
        parsed.pathname.startsWith("/screenshots/") &&
        parsed.pathname.endsWith(".png")
      ) {
        return parsed.toString();
      }
      if (parsed.hostname.endsWith(".microlink.io") || parsed.hostname === "microlink.io") {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  })();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = address.trim();
    if (!clean) return;
    if (clean === previewTarget) {
      void loadPreview(clean);
    } else {
      openPreview(clean, null);
    }
  };

  return (
    <aside
      aria-label="Safe Site Preview"
      style={maximized ? undefined : { ["--preview-w" as string]: `${panelWidth}px` }}
      className={cn(
        "relative flex h-dvh min-w-0 shrink-0 flex-col border-l border-border bg-sidebar/95 backdrop-blur-xl",
        dragging ? "select-none" : "transition-[width] duration-200 ease-out",
        maximized
          ? "w-full flex-1"
          : "w-full sm:w-[var(--preview-w)]",
      )}
    >
      {/* Docked draggable resize divider on left edge (hidden when maximized or mobile) */}
      {!maximized && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize preview panel"
          title="Drag to resize · Double-click to reset"
          onPointerDown={startResize}
          onPointerMove={onResize}
          onPointerUp={stopResize}
          onPointerCancel={stopResize}
          onDoubleClick={() => setPanelWidth(DEFAULT_WIDTH)}
          className={cn(
            "group absolute inset-y-0 -left-1 z-20 hidden w-2 cursor-col-resize items-center justify-center sm:flex",
          )}
        >
          <span
            className={cn(
              "h-10 w-0.5 rounded-full transition-colors",
              dragging ? "bg-primary" : "bg-border group-hover:bg-primary/70",
            )}
          />
        </div>
      )}

      {/* Top docked pane bar with Minimize / Maximize / Close controls */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
          <Globe className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">Safe Preview</span>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label="Refresh preview"
            title="Refresh"
            disabled={!previewTarget || loading}
            onClick={() => previewTarget && void loadPreview(previewTarget)}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label="Minimize preview panel"
            title="Minimize"
            onClick={() => {
              setMaximized(false);
              closePreview();
            }}
          >
            <Minus className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden size-7 text-muted-foreground hover:text-foreground sm:inline-flex"
            aria-label={maximized ? "Restore preview panel" : "Maximize preview panel"}
            title={maximized ? "Restore split view" : "Maximize"}
            onClick={() => setMaximized(!maximized)}
          >
            {maximized ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            aria-label="Close preview panel"
            title="Close"
            onClick={() => {
              setMaximized(false);
              closePreview();
            }}
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>

      {/* Address bar */}
      <form onSubmit={handleSubmit} className="shrink-0 border-b border-border px-3 py-2">
        <div className="flex items-center gap-2 rounded-xl border border-input bg-background/80 px-2.5 py-1.5 focus-within:border-primary/60">
          {data?.kind === "email" ? (
            <Mail className="size-3.5 shrink-0 text-primary" />
          ) : data?.kind === "onion" ? (
            <ShieldAlert className="size-3.5 shrink-0 text-risk-high" />
          ) : (
            <Lock className="size-3.5 shrink-0 text-primary" />
          )}
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.currentTarget.value)}
            placeholder="Enter domain, URL, or email…"
            aria-label="Preview URL or email"
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={loading || !address.trim()}
            className="shrink-0 rounded-lg bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/25 disabled:opacity-40"
          >
            Go
          </button>
        </div>
      </form>

      {/* Status strip */}
      {activeCheck && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface/60 px-3 py-2 text-xs">
          <RiskBadge level={activeCheck.level} score={activeCheck.score} />
          {activeCheck.demo && <DemoTag />}
          <span className="truncate text-muted-foreground">
            {data?.kind === "email"
              ? "Public Breach Inspector"
              : data?.kind === "onion"
                ? "Dark-Web (.onion) Notice"
                : safeScreenshot
                  ? `Live Snapshot${data?.snapshot?.snapshotSource ? ` (${data.snapshot.snapshotSource})` : ""}`
                  : "Live Domain Inspector"}
          </span>
        </div>
      )}

      {/* Body */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-3">
          {!previewTarget ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center">
              <Globe className="mx-auto size-8 text-primary/70" />
              <p className="mt-3 text-sm font-medium">Docked Safe Browser</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Enter any website domain or email above, or check a link in chat to inspect a
                sandboxed screenshot, DNS records, phishing feeds, and breach analytics side by side.
              </p>
            </div>
          ) : loading && !data ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-primary" />
              <p className="text-xs">Loading live snapshot &amp; security data…</p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
              {error}
            </div>
          ) : (
            <Tabs defaultValue="preview" className="w-full gap-3">
              <TabsList className="grid w-full grid-cols-3 bg-surface">
                <TabsTrigger value="preview" className="text-xs">
                  Preview
                </TabsTrigger>
                <TabsTrigger value="data" className="text-xs">
                  Data
                </TabsTrigger>
                <TabsTrigger value="sources" className="text-xs">
                  Sources
                </TabsTrigger>
              </TabsList>

              <TabsContent value="preview" className="space-y-3">
                {data?.kind === "onion" && (
                  <div className="rounded-2xl border border-risk-high/35 bg-risk-high/10 p-4">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-risk-high" />
                      <div className="space-y-1.5 text-xs">
                        <p className="font-medium text-foreground">Tor (.onion) address blocked</p>
                        <p className="leading-relaxed text-muted-foreground">{data.note}</p>
                      </div>
                    </div>
                  </div>
                )}

                {data?.kind === "invalid" && (
                  <div className="rounded-2xl border border-border bg-card/60 p-4 text-xs text-muted-foreground">
                    {data.note}
                  </div>
                )}

                {data?.kind === "site" && (
                  <>
                    <div className="overflow-hidden rounded-2xl border border-border bg-background">
                      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface/80 px-3 py-1.5 text-[11px] text-muted-foreground">
                        <span className="truncate font-medium text-foreground">
                          {data.snapshot?.title ?? data.target}
                        </span>
                        {data.snapshot?.httpStatus && (
                          <span className="shrink-0 rounded-full border border-border px-1.5 py-0.5 text-[10px]">
                            HTTP {data.snapshot.httpStatus}
                          </span>
                        )}
                      </div>
                      {safeScreenshot && !imgFailed ? (
                        <div className="relative max-h-[380px] overflow-y-auto bg-black/40">
                          <img
                            src={safeScreenshot}
                            alt={`Sandboxed snapshot of ${data.target}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() => setImgFailed(true)}
                            className="w-full object-cover object-top"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
                          <AlertTriangle className="size-6 text-muted-foreground" />
                          <p className="text-xs font-medium text-foreground">
                            No snapshot available right now
                          </p>
                          <p className="max-w-[280px] text-[11px] leading-relaxed text-muted-foreground">
                            {data.note}
                          </p>
                        </div>
                      )}
                      {data.snapshot?.description && (
                        <p className="border-t border-border/70 bg-surface/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                          {data.snapshot.description}
                        </p>
                      )}
                    </div>

                    {data.openPhishMatch === true && (
                      <div className="flex items-center gap-2 rounded-xl border border-risk-critical/40 bg-risk-critical/10 px-3 py-2 text-xs text-risk-critical">
                        <ShieldAlert className="size-4 shrink-0" />
                        <span>Active match in the OpenPhish phishing feed.</span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <StatCard
                        label="TLS validity"
                        value={
                          data.snapshot?.tlsValidDays !== null &&
                          data.snapshot?.tlsValidDays !== undefined
                            ? `${data.snapshot.tlsValidDays} days left${data.snapshot.tlsAuthorized === false ? " (untrusted)" : ""}`
                            : data.snapshot?.domainAgeDays !== null &&
                                data.snapshot?.domainAgeDays !== undefined
                              ? `${data.snapshot.domainAgeDays}d domain age`
                              : "—"
                        }
                      />
                      <StatCard
                        label="OpenPhish feed"
                        value={
                          data.openPhishMatch === true
                            ? "Phishing hit"
                            : data.openPhishMatch === false
                              ? "Not listed"
                              : "Unavailable"
                        }
                      />
                      <StatCard
                        label="IP address"
                        value={data.snapshot?.ip ?? data.dns?.ipv4[0] ?? "—"}
                      />
                      <StatCard
                        label="Location"
                        value={
                          [data.snapshot?.city, data.snapshot?.country].filter(Boolean).join(", ") ||
                          "—"
                        }
                      />
                      <StatCard
                        label="TLS issuer"
                        value={data.snapshot?.tlsIssuer ?? "—"}
                        className="col-span-2"
                      />
                      <StatCard
                        label="Hosting / ASN"
                        value={data.snapshot?.asnName ?? "—"}
                        className="col-span-2"
                      />
                      {data.snapshot?.finalUrl && (
                        <StatCard
                          label="Final / canonical URL"
                          value={data.snapshot.finalUrl}
                          className="col-span-2"
                        />
                      )}
                      {data.snapshot &&
                        (data.snapshot.requests !== null ||
                          data.snapshot.dataLengthBytes !== null) && (
                          <>
                            <StatCard
                              label="Page requests"
                              value={
                                data.snapshot.requests !== null
                                  ? `${data.snapshot.requests} (${data.snapshot.uniqueIps ?? 0} IPs)`
                                  : "—"
                              }
                            />
                            <StatCard
                              label="Page size"
                              value={formatBytes(data.snapshot.dataLengthBytes)}
                            />
                          </>
                        )}
                    </div>

                    {data.note && (
                      <p className="rounded-xl border border-border bg-surface/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        {data.note}
                      </p>
                    )}
                  </>
                )}

                {data?.kind === "email" && data.exposure && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <StatCard label="Public breaches" value={String(data.exposure.totalBreaches)} />
                      <StatCard label="Latest year" value={data.exposure.latestYear ?? "—"} />
                      <StatCard
                        label="Weak / plain passwords"
                        value={String(
                          data.exposure.plainTextCount + data.exposure.easyToCrackCount,
                        )}
                      />
                      <StatCard label="Paste dumps" value={String(data.exposure.pasteCount)} />
                    </div>

                    {data.exposure.status === "clean" && (
                      <div className="flex items-start gap-2 rounded-xl border border-risk-low/35 bg-risk-low/10 p-3 text-xs">
                        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-risk-low" />
                        <p className="leading-relaxed text-foreground">
                          No known public breach matched{" "}
                          <span className="font-medium">{data.exposure.email}</span> in{" "}
                          {data.exposure.sourcesChecked.join(" & ")}.
                        </p>
                      </div>
                    )}

                    {data.exposure.exposedDataTypes.length > 0 && (
                      <div className="rounded-xl border border-border bg-card/60 p-3">
                        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Exposed Data Types
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {data.exposure.exposedDataTypes.slice(0, 16).map((t) => (
                            <span
                              key={t}
                              className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-foreground"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {data.exposure.breaches.length > 0 && (
                      <div className="rounded-xl border border-border bg-card/60 p-3">
                        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Reported Breaches ({data.exposure.totalBreaches})
                        </p>
                        <ul className="space-y-2">
                          {data.exposure.breaches.slice(0, 20).map((b) => (
                            <li
                              key={b.name}
                              className="rounded-lg border border-border/70 bg-surface/60 p-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-foreground">{b.name}</span>
                                {b.year && (
                                  <span className="text-[11px] text-muted-foreground">{b.year}</span>
                                )}
                              </div>
                              {(b.industry || b.domain) && (
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  {[b.industry, b.domain].filter(Boolean).join(" · ")}
                                </p>
                              )}
                              {b.dataTypes.length > 0 && (
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  {b.dataTypes.join(", ")}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {data.note && (
                      <p className="rounded-xl border border-border bg-surface/50 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        {data.note}
                      </p>
                    )}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="data" className="space-y-3">
                {data && (data.kind === "site" || data.kind === "email") && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={() => void copyReport()}
                    >
                      {copiedReport ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      {copiedReport ? "Copied Report" : "Copy Report"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      onClick={exportJson}
                    >
                      <Download className="size-3.5" />
                      Export JSON
                    </Button>
                  </div>
                )}

                {activeCheck && activeCheck.signals.length > 0 && (
                  <div className="rounded-xl border border-border bg-card/60 p-3">
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Detection Signals
                    </p>
                    <ul className="space-y-2 text-xs">
                      {activeCheck.signals.map((s) => (
                        <li key={`${s.label}-${s.detail.slice(0, 12)}`} className="flex gap-2">
                          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                          <span>
                            <span className="font-medium text-foreground">{s.label}.</span>{" "}
                            <span className="text-muted-foreground">{s.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {data?.dns && (
                  <div className="rounded-xl border border-border bg-card/60 p-3 text-xs">
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Live DNS Records
                    </p>
                    <dl className="space-y-2">
                      <DnsRow label="A (IPv4)" values={data.dns.ipv4} />
                      <DnsRow label="AAAA (IPv6)" values={data.dns.ipv6} />
                      <DnsRow label="NS" values={data.dns.nameservers} />
                      <DnsRow label="MX" values={data.dns.mx} />
                      <DnsRow label="CAA" values={data.dns.caa} />
                      <div className="flex items-center justify-between border-t border-border/60 pt-2">
                        <dt className="text-muted-foreground">SPF</dt>
                        <dd className="font-medium">
                          {data.dns.hasSpf === true
                            ? "Present"
                            : data.dns.hasSpf === false
                              ? "Missing"
                              : "Unknown"}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-muted-foreground">DMARC</dt>
                        <dd className="font-medium">
                          {data.dns.hasDmarc === true
                            ? "Present"
                            : data.dns.hasDmarc === false
                              ? "Missing"
                              : "Unknown"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                {data && data.subdomains.length > 0 && (
                  <div className="rounded-xl border border-border bg-card/60 p-3 text-xs">
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Subdomains (Cert Transparency · {data.subdomains.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.subdomains.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => openPreview(sub)}
                          className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:border-primary/60 hover:text-primary"
                          title={`Inspect ${sub}`}
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeCheck && activeCheck.actions.length > 0 && (
                  <div className="rounded-xl border border-border bg-card/60 p-3 text-xs">
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Recommended Next Steps
                    </p>
                    <ul className="list-inside list-disc space-y-1 text-muted-foreground">
                      {activeCheck.actions.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="sources" className="space-y-3">
                <div className="rounded-xl border border-border bg-card/60 p-3 text-xs">
                  <p className="mb-1.5 font-medium text-foreground">Dark-Web &amp; Safety Scope</p>
                  <p className="leading-relaxed text-muted-foreground">
                    TraceVoid checks <span className="text-foreground">public breach indexes</span>{" "}
                    (XposedOrNot), <span className="text-foreground">active phishing feeds</span>{" "}
                    (OpenPhish), <span className="text-foreground">sandboxed site snapshots</span>{" "}
                    (urlscan.io &amp; Microlink),{" "}
                    <span className="text-foreground">Certificate Transparency</span>{" "}
                    (CertSpotter), and <span className="text-foreground">live DNS/CAA &amp; TLS</span>.
                    Private{" "}
                    <code className="rounded bg-surface px-1 py-0.5 text-[11px]">.onion</code>{" "}
                    dark-web forums and unindexed stealer logs are not crawled or embedded directly.
                  </p>
                </div>

                {data?.references && data.references.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Safe External Reports
                    </p>
                    {data.references.map((ref) => {
                      const href = safeHref(ref.url);
                      if (!href) return null;
                      return (
                        <a
                          key={ref.label}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-start justify-between gap-2 rounded-xl border border-border bg-card/60 p-3 text-xs transition-colors hover:border-primary/50 hover:bg-surface"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-foreground">{ref.label}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {ref.description}
                            </p>
                          </div>
                          <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        </a>
                      );
                    })}
                  </div>
                )}

                {activeCheck && (
                  <p className="px-1 text-[11px] text-muted-foreground">
                    Check source: {activeCheck.source}
                  </p>
                )}
              </TabsContent>
            </Tabs>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}

function StatCard({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-border bg-card/60 p-2.5", className)}>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-xs font-medium text-foreground" title={value}>
        {value}
      </p>
    </div>
  );
}

function DnsRow({ label, values }: { label: string; values: string[] }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-all font-mono text-[11px] text-foreground">
        {values.length > 0 ? values.join(", ") : "None"}
      </dd>
    </div>
  );
}
