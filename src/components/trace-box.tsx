import {
  Activity,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Info,
  Send,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useChat, type ReportTrace, type ReportTraceStatus } from "@/lib/chat-store";
import { REPORT_PORTALS, safeHttpsUrl } from "@/lib/report-portals";
import { cn } from "@/lib/utils";
import { RiskBadge } from "./risk";

export const TRACE_STEPS: { id: ReportTraceStatus; label: string; short: string }[] = [
  { id: "prepared", label: "Report Prepared", short: "Prepared" },
  { id: "copied", label: "Copied / Saved", short: "Saved" },
  { id: "portal_opened", label: "Portal Opened", short: "Opened" },
  { id: "submitted", label: "Submitted", short: "Submitted" },
  { id: "resolved", label: "Resolved", short: "Resolved" },
];

export function traceStatusIndex(status: ReportTraceStatus): number {
  return Math.max(
    0,
    TRACE_STEPS.findIndex((s) => s.id === status),
  );
}

export function TraceStatusBadge({ status }: { status: ReportTraceStatus }) {
  const step = TRACE_STEPS.find((s) => s.id === status) ?? TRACE_STEPS[0];
  const colorClass =
    status === "resolved"
      ? "border-risk-low/40 bg-risk-low/10 text-risk-low"
      : status === "submitted"
        ? "border-primary/50 bg-primary/15 text-primary"
        : status === "portal_opened"
          ? "border-risk-medium/40 bg-risk-medium/10 text-risk-medium"
          : "border-border bg-surface/80 text-muted-foreground";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
        colorClass,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {step?.label ?? "Report Prepared"}
    </span>
  );
}

export function TraceBoxPanel() {
  const {
    traces,
    activeTraceId,
    traceBoxOpen,
    setTraceBoxOpen,
    selectTrace,
    logTraceEvent,
  } = useChat();

  const activeTrace: ReportTrace | undefined = useMemo(
    () => traces.find((t) => t.id === activeTraceId) ?? traces[0],
    [traces, activeTraceId],
  );

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [selectedPortal, setSelectedPortal] = useState<string>(REPORT_PORTALS[2]?.label ?? "");
  const [customUrl, setCustomUrl] = useState("");
  const [referenceDraft, setReferenceDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");

  useEffect(() => {
    if (!activeTrace) return;
    setReferenceDraft(activeTrace.referenceId);
    setNotesDraft(activeTrace.notes);
    if (activeTrace.portalName) {
      const known = REPORT_PORTALS.some((p) => p.label === activeTrace.portalName);
      setSelectedPortal(known ? activeTrace.portalName : "__custom__");
      if (!known && activeTrace.portalUrl) setCustomUrl(activeTrace.portalUrl);
    }
  }, [activeTrace]);

  if (!traceBoxOpen) return null;

  const copyField = async (key: string, label: string, value: string) => {
    if (!activeTrace || !value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
      const nextStatus =
        traceStatusIndex(activeTrace.status) < traceStatusIndex("copied")
          ? "copied"
          : activeTrace.status;
      logTraceEvent(activeTrace.id, `Copied ${label}`, undefined, { status: nextStatus });
      toast.success(`${label} copied for pasting.`);
    } catch {
      toast.error("Clipboard unavailable in this browser.");
    }
  };

  const resolvedPortal =
    selectedPortal === "__custom__"
      ? (() => {
          const safe = safeHttpsUrl(customUrl.trim());
          return safe ? { label: "Custom Portal", url: safe } : null;
        })()
      : (() => {
          const found = REPORT_PORTALS.find((p) => p.label === selectedPortal);
          if (!found) return null;
          const safe = safeHttpsUrl(found.url);
          return safe ? { label: found.label, url: safe } : null;
        })();

  const handlePortalClick = () => {
    if (!activeTrace || !resolvedPortal) return;
    void navigator.clipboard?.writeText(activeTrace.fields.fullReport).catch(() => {});
    const nextStatus =
      traceStatusIndex(activeTrace.status) < traceStatusIndex("portal_opened")
        ? "portal_opened"
        : activeTrace.status;
    logTraceEvent(
      activeTrace.id,
      `Opened ${resolvedPortal.label}`,
      `Report copied to clipboard · ${resolvedPortal.url}`,
      {
        status: nextStatus,
        portalName: resolvedPortal.label,
        portalUrl: resolvedPortal.url,
      },
    );
    toast.success(`Report copied! Paste it on ${resolvedPortal.label}, then save your receipt ID.`);
  };

  const saveSubmission = (nextStatus: ReportTraceStatus) => {
    if (!activeTrace) return;
    const cleanRef = referenceDraft.trim();
    const cleanNotes = notesDraft.trim();
    const portalLabel =
      resolvedPortal?.label ?? activeTrace.portalName ?? "External Portal";
    const label =
      nextStatus === "resolved"
        ? "Marked Resolved"
        : nextStatus === "submitted"
          ? `Marked Submitted · ${portalLabel}`
          : "Updated tracking details";
    const detail = cleanRef ? `Ref ID: ${cleanRef}` : cleanNotes || undefined;
    logTraceEvent(activeTrace.id, label, detail, {
      status: nextStatus,
      referenceId: cleanRef,
      notes: cleanNotes,
      portalName: resolvedPortal?.label ?? activeTrace.portalName,
      portalUrl: resolvedPortal?.url ?? activeTrace.portalUrl,
    });
    toast.success(
      nextStatus === "resolved"
        ? "Case marked as resolved in Trace Box."
        : nextStatus === "submitted"
          ? "Submission logged in Trace Box."
          : "Trace details saved.",
    );
  };

  const downloadBundleJson = () => {
    if (!activeTrace) return;
    const blob = new Blob([JSON.stringify(activeTrace, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tracevoid-trace-${activeTrace.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    logTraceEvent(activeTrace.id, "Exported filing bundle (.json)");
  };

  const currentIdx = activeTrace ? traceStatusIndex(activeTrace.status) : 0;

  return (
    <aside
      aria-label="Report Trace Box"
      className="flex h-dvh w-full shrink-0 flex-col border-l border-border bg-background/95 backdrop-blur sm:w-[400px] lg:w-[430px]"
    >
      {/* Panel Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-3.5">
        <div className="flex items-center gap-2">
          <div className="flex size-6 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Activity className="size-3.5" />
          </div>
          <span className="text-sm font-medium text-foreground">Trace Box</span>
          {traces.length > 0 && (
            <span className="rounded-full border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
              {traces.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setTraceBoxOpen(false)}
          aria-label="Close Trace Box"
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
        {!activeTrace ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
              <ClipboardCheck className="size-6" />
            </div>
            <p className="mt-4 text-sm font-medium text-foreground">No reports tracked yet</p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Run a website, email, or message check and click{" "}
              <span className="font-medium text-foreground">Generate Report</span>. Your Trace Box
              will track report fields, copies, downloads, opened portals, and complaint receipt IDs
              in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Case switcher if multiple reports exist */}
            {traces.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Tracked Reports ({traces.length})
                </p>
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {traces.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTrace(t.id)}
                      className={cn(
                        "shrink-0 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors",
                        t.id === activeTrace.id
                          ? "border-primary/60 bg-primary/10 text-foreground"
                          : "border-border bg-surface/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                      )}
                    >
                      <span className="block font-mono text-[10px]">{t.id}</span>
                      <span className="block max-w-[120px] truncate">{t.target}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Active Case Summary */}
            <div className="rounded-xl border border-primary/30 bg-card/70 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] text-primary">{activeTrace.id}</p>
                  <p className="mt-0.5 truncate text-xs font-medium text-foreground">
                    {activeTrace.target}
                  </p>
                </div>
                <RiskBadge level={activeTrace.riskLevel} score={activeTrace.riskScore} />
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <TraceStatusBadge status={activeTrace.status} />
                {activeTrace.referenceId && (
                  <span className="rounded-full border border-border bg-surface/70 px-2 py-0.5 font-mono text-[10px] text-foreground">
                    Ref: {activeTrace.referenceId}
                  </span>
                )}
              </div>

              {/* Status Stepper */}
              <div className="mt-3.5">
                <div className="flex items-center justify-between gap-1">
                  {TRACE_STEPS.map((step, idx) => {
                    const done = idx <= currentIdx;
                    const active = idx === currentIdx;
                    return (
                      <div key={step.id} className="flex flex-1 flex-col items-center gap-1">
                        <div className="flex w-full items-center">
                          <div
                            className={cn(
                              "h-0.5 flex-1",
                              idx === 0
                                ? "bg-transparent"
                                : done
                                  ? "bg-primary"
                                  : "bg-border",
                            )}
                          />
                          <span
                            className={cn(
                              "flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px] transition-colors",
                              done
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background text-muted-foreground",
                              active && "ring-2 ring-primary/30",
                            )}
                          >
                            {done ? <Check className="size-2.5" /> : idx + 1}
                          </span>
                          <div
                            className={cn(
                              "h-0.5 flex-1",
                              idx === TRACE_STEPS.length - 1
                                ? "bg-transparent"
                                : idx < currentIdx
                                  ? "bg-primary"
                                  : "bg-border",
                            )}
                          />
                        </div>
                        <span
                          className={cn(
                            "text-[9px] leading-none",
                            done ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {step.short}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/60 pt-2.5 text-[11px]">
                <div>
                  <span className="block text-[10px] text-muted-foreground">Evidence Attached</span>
                  <span className="font-medium text-foreground">
                    {activeTrace.attachmentCount === 0
                      ? "None"
                      : `${activeTrace.attachmentCount} item${activeTrace.attachmentCount === 1 ? "" : "s"}`}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-muted-foreground">Portal</span>
                  <span className="block truncate font-medium text-foreground">
                    {activeTrace.portalName ?? "Not opened yet"}
                  </span>
                </div>
              </div>
            </div>

            {/* Filing Pack — Easy Copy for Any Site */}
            <div className="rounded-xl border border-border bg-surface/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Quick Filing Pack
                </p>
                <button
                  type="button"
                  onClick={downloadBundleJson}
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-primary hover:underline"
                >
                  <FileJson className="size-3" />
                  Export .json
                </button>
              </div>
              <p className="mb-2.5 text-[11px] text-muted-foreground">
                One-click copy individual fields to paste directly into any Cyber Cell or security
                portal form.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { key: "subject", label: "Subject", val: activeTrace.fields.subject },
                  { key: "target", label: "Target URL/Email", val: activeTrace.fields.target },
                  { key: "summary", label: "Summary", val: activeTrace.fields.summary },
                  { key: "full", label: "Full Report", val: activeTrace.fields.fullReport },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => void copyField(f.key, f.label, f.val)}
                    className="inline-flex items-center justify-between gap-1.5 rounded-lg border border-border bg-background/70 px-2.5 py-1.5 text-[11px] text-foreground transition-colors hover:border-primary/50"
                  >
                    <span className="truncate">{f.label}</span>
                    {copiedField === f.key ? (
                      <Check className="size-3 shrink-0 text-risk-low" />
                    ) : (
                      <Copy className="size-3 shrink-0 text-muted-foreground" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Open Any Portal & Auto-Copy */}
            <div className="space-y-2 rounded-xl border border-border bg-surface/50 p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                File on a Portal
              </p>
              <Select value={selectedPortal} onValueChange={setSelectedPortal}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Choose reporting portal" />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_PORTALS.map((p) => (
                    <SelectItem key={p.label} value={p.label} className="text-xs">
                      {p.label}
                    </SelectItem>
                  ))}
                  <SelectItem value="__custom__" className="text-xs">
                    Other site (enter https:// URL)
                  </SelectItem>
                </SelectContent>
              </Select>

              {selectedPortal === "__custom__" && (
                <Input
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.currentTarget.value)}
                  placeholder="https://portal.example.gov/report"
                  className="h-8 text-xs"
                />
              )}

              {resolvedPortal ? (
                <a
                  href={resolvedPortal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handlePortalClick}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Send className="size-3.5" />
                  Copy Report &amp; Open Portal
                  <ExternalLink className="size-3" />
                </a>
              ) : (
                <Button type="button" size="sm" disabled className="h-8 w-full text-xs">
                  Enter a valid https:// portal URL
                </Button>
              )}
            </div>

            {/* Record Submission / Acknowledgement ID */}
            <div className="space-y-2 rounded-xl border border-border bg-surface/50 p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Track Submitted Receipt
              </p>
              <Input
                value={referenceDraft}
                onChange={(e) => setReferenceDraft(e.currentTarget.value)}
                placeholder="Acknowledgement / Complaint / Ticket ID"
                className="h-8 text-xs"
              />
              <Textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.currentTarget.value)}
                placeholder="Notes (officer name, follow-up date, email sent…)"
                className="min-h-16 text-xs"
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => saveSubmission("submitted")}
                  className="h-8 flex-1 gap-1.5 text-xs"
                >
                  <CheckCircle2 className="size-3.5" />
                  Mark Submitted
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => saveSubmission("resolved")}
                  className="h-8 gap-1 text-xs"
                >
                  Resolved
                </Button>
              </div>
            </div>

            {/* Trace Timeline */}
            <div className="rounded-xl border border-border bg-surface/50 p-3">
              <div className="mb-2.5 flex items-center justify-between">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Activity Trace ({activeTrace.events.length})
                </p>
                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Clock className="size-3" />
                  Live
                </span>
              </div>
              <ol className="space-y-2.5 border-l border-border/80 pl-3">
                {activeTrace.events.map((ev, idx) => (
                  <li key={ev.id} className="relative text-[11px]">
                    <span
                      className={cn(
                        "absolute -left-[16.5px] top-1 size-2 rounded-full border",
                        idx === 0
                          ? "border-primary bg-primary"
                          : "border-border bg-background",
                      )}
                      aria-hidden
                    />
                    <p className="font-medium text-foreground">{ev.label}</p>
                    {ev.detail && (
                      <p className="break-words text-[10px] text-muted-foreground">{ev.detail}</p>
                    )}
                    <p className="mt-0.5 font-mono text-[9px] text-muted-foreground">{ev.at}</p>
                  </li>
                ))}
              </ol>
            </div>

            {/* Honest Automation & Guest-Session Note */}
            <div className="flex gap-2 rounded-xl border border-border/70 bg-background/50 p-2.5 text-[10px] leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <p>
                Official portals require login, OTP, or CAPTCHA, so TraceVoid prepares ready-to-paste
                fields, launches the portal, and logs every step instead of auto-submitting on your
                behalf. Session traces stay in memory — use{" "}
                <button
                  type="button"
                  onClick={downloadBundleJson}
                  className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                >
                  <Download className="size-2.5" />
                  Export .json
                </button>{" "}
                to keep a copy.
              </p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
