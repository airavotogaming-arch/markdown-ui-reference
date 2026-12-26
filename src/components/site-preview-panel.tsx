import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Mail,
  Maximize2,
  Minimize2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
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

export function SitePreviewPanel() {
  const { mode, previewOpen, previewTarget, previewCheck, openPreview, closePreview } = useChat();
  const [address, setAddress] = useState(previewTarget ?? "");
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SitePreviewData | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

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

  if (!previewOpen) return null;

  const activeCheck = data?.check ?? previewCheck;
  const screenshotUrl = data?.snapshot?.screenshotUrl ?? null;
  const safeScreenshot = screenshotUrl?.startsWith("https://urlscan.io/screenshots/")
    ? screenshotUrl
    : null;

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
    <>
      {/* Mobile backdrop */}
      <div
        aria-hidden
        onClick={closePreview}
        className="fixed inset-0 z-30 bg-background/70 backdrop-blur-xs lg:hidden"
      />

      <aside
        aria-label="Safe Site Preview"
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex h-dvh w-full max-w-[460px] flex-col border-l border-border bg-sidebar/95 backdrop-blur-xl transition-[width] duration-300 lg:static lg:z-10 lg:max-w-none lg:shrink-0",
          expanded ? "lg:w-[620px]" : "lg:w-[420px] xl:w-[460px]",
        )}
      >
        {/* Top browser chrome */}
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Globe className="size-3.5 text-primary" />
            <span>Safe Preview</span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              aria-label="Refresh preview"
              disabled={!previewTarget || loading}
              onClick={() => previewTarget && void loadPreview(previewTarget)}
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden size-7 text-muted-foreground hover:text-foreground lg:inline-flex"
              aria-label={expanded ? "Shrink preview panel" : "Expand preview panel"}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              aria-label="Close preview panel"
              onClick={closePreview}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Address bar */}
        <form onSubmit={handleSubmit} className="shrink-0 border-b border-border px-3 py-2.5">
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
              placeholder="Enter domain, URL, or email to inspect…"
              aria-label="Preview URL or email"
              className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={loading || !address.trim()}
              className="shrink-0 rounded-lg bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/25 disabled:opacity-40"
            >
              Inspect
            </button>
          </div>
        </form>

        {/* Status banner */}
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
                    ? "Sandboxed Snapshot"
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
                <p className="mt-3 text-sm font-medium">Safe Browser Inspector</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Paste any website domain or email above, or send a link in chat to inspect a
                  sandboxed screenshot, DNS records, phishing feeds, and breach analytics without
                  exposing your browser.
                </p>
              </div>
            ) : loading && !data ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="size-5 animate-spin text-primary" />
                <p className="text-xs">Loading sandboxed preview &amp; live security data…</p>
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
                    Security Data
                  </TabsTrigger>
                  <TabsTrigger value="sources" className="text-xs">
                    Sources
                  </TabsTrigger>
                </TabsList>

                {/* Tab 1: Visual Preview / Email Breach Profile */}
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
                        <div className="flex items-center justify-between border-b border-border bg-surface/80 px-3 py-1.5 text-[11px] text-muted-foreground">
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
                          <div className="relative max-h-[340px] overflow-y-auto bg-black/40">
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
                              No cached sandbox snapshot yet
                            </p>
                            <p className="max-w-[280px] text-[11px] leading-relaxed text-muted-foreground">
                              {data.note}
                            </p>
                          </div>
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
                          label="Domain age"
                          value={
                            data.snapshot?.domainAgeDays !== null &&
                            data.snapshot?.domainAgeDays !== undefined
                              ? `${data.snapshot.domainAgeDays} days`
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
                        <StatCard label="IP address" value={data.snapshot?.ip ?? data.dns?.ipv4[0] ?? "—"} />
                        <StatCard label="Country" value={data.snapshot?.country ?? "—"} />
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
                        {data.snapshot && (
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
                        <StatCard
                          label="Public breaches"
                          value={String(data.exposure.totalBreaches)}
                        />
                        <StatCard
                          label="Latest year"
                          value={data.exposure.latestYear ?? "—"}
                        />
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
                                    <span className="text-[11px] text-muted-foreground">
                                      {b.year}
                                    </span>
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

                {/* Tab 2: Live Signals & DNS */}
                <TabsContent value="data" className="space-y-3">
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

                {/* Tab 3: Sources & Dark-Web Scope */}
                <TabsContent value="sources" className="space-y-3">
                  <div className="rounded-xl border border-border bg-card/60 p-3 text-xs">
                    <p className="mb-1.5 font-medium text-foreground">Dark-Web &amp; Safety Scope</p>
                    <p className="leading-relaxed text-muted-foreground">
                      CyberSathi checks <span className="text-foreground">public breach indexes</span>{" "}
                      (XposedOrNot), <span className="text-foreground">active phishing feeds</span>{" "}
                      (OpenPhish), <span className="text-foreground">sandboxed site snapshots</span>{" "}
                      (urlscan.io), and <span className="text-foreground">live DNS</span>. Private{" "}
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
    </>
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
