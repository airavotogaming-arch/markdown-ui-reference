import {
  Activity,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useChat, type ChatAttachment } from "@/lib/chat-store";
import type { Check as SecurityCheck, Mode } from "@/lib/detection";
import { REPORT_PORTALS, safeHttpsUrl, type ReportPortal } from "@/lib/report-portals";
import { defangUrl } from "@/lib/security-tools";
import { cn } from "@/lib/utils";
import { RiskBadge } from "./risk";
import { TraceStatusBadge, traceStatusIndex } from "./trace-box";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeTraceId(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 4).toUpperCase();
  return `TV-${year}-${suffix}`;
}

function buildWhatHappened(
  checks: SecurityCheck[],
  userText: string,
  attachments: ChatAttachment[],
): string {
  const highest = [...checks].sort((a, b) => b.score - a.score)[0];
  const targets = [...new Set(checks.map((c) => c.target))].slice(0, 4).join(", ");
  const parts: string[] = [];

  if (highest) {
    const evidenceNote =
      highest.evidence === "confirmed"
        ? "matched a known public threat or breach record"
        : highest.evidence === "potential"
          ? "showed warning signs that need caution"
          : "did not match any known threat in the checks that ran";
    parts.push(
      `TraceVoid ran ${checks.length} security check${checks.length === 1 ? "" : "s"} (${targets}) and scored the highest risk at ${highest.score}/100 (${highest.level}). The result ${evidenceNote}.`,
    );
  }
  if (attachments.length > 0) {
    const imgCount = attachments.filter((a) => a.kind === "image").length;
    const docCount = attachments.filter((a) => a.kind === "file").length;
    const hasLoc = attachments.some((a) => a.kind === "location");
    const items = [
      imgCount > 0 ? `${imgCount} screenshot${imgCount === 1 ? "" : "s"}` : "",
      docCount > 0 ? `${docCount} document${docCount === 1 ? "" : "s"}/PDF` : "",
      hasLoc ? "approximate location" : "",
    ].filter(Boolean);
    parts.push(`Supporting evidence attached by user: ${items.join(", ")}.`);
  }
  const cleanUser = userText.replace(/\s+/g, " ").trim();
  if (cleanUser) {
    parts.push(`Reported prompt: "${cleanUser.slice(0, 220)}${cleanUser.length > 220 ? "…" : ""}"`);
  }
  return parts.join(" ");
}

function buildPlainReport(
  checks: SecurityCheck[],
  mode: Mode,
  summaryText: string,
  userText: string,
  attachments: ChatAttachment[],
  generatedAt: string,
): string {
  const highest = [...checks].sort((a, b) => b.score - a.score)[0];
  const lines: string[] = [
    "TRACEVOID CYBERSECURITY INCIDENT REPORT",
    "=======================================",
    `Generated: ${generatedAt}`,
    `Mode: ${mode === "business" ? "Business" : "Personal"}`,
    `Overall Risk Meter: ${highest ? `${highest.score}/100 (${highest.level})` : "N/A"}`,
    "",
    "WHAT HAPPENED",
    "-------------",
    buildWhatHappened(checks, userText, attachments),
    "",
  ];

  lines.push("ATTACHED EVIDENCE", "-----------------");
  if (attachments.length === 0) {
    lines.push("None attached in this message.");
  } else {
    for (const att of attachments) {
      if (att.kind === "image") {
        lines.push(`- Screenshot: ${att.name} (${formatSize(att.size)})`);
      } else if (att.kind === "file") {
        lines.push(`- Document/PDF: ${att.name} (${formatSize(att.size)})`);
      } else {
        lines.push(`- Location: ${att.label} (${att.mapUrl})`);
      }
    }
  }
  lines.push("");

  lines.push("DETECTION FINDINGS", "------------------");
  checks.forEach((c, idx) => {
    lines.push(`${idx + 1}. ${c.title}: ${c.target}`);
    lines.push(`   Risk Score: ${c.score}/100 (${c.level}) · Evidence: ${c.evidence}`);
    lines.push(`   Source: ${c.source}`);
    for (const s of c.signals) {
      lines.push(`   - ${s.label}: ${s.detail}`);
    }
    lines.push("");
  });

  const actions = [...new Set(checks.flatMap((c) => c.actions))];
  if (actions.length > 0) {
    lines.push("WHAT TO DO NEXT", "---------------");
    for (const a of actions) lines.push(`- ${a}`);
    lines.push("");
  }

  if (summaryText.trim()) {
    const cleanSummary = summaryText
      .replace(/[#*_`>]+/g, "")
      .replace(/\s+\n/g, "\n")
      .trim()
      .slice(0, 900);
    lines.push("ASSISTANT SUMMARY", "-----------------", cleanSummary, "");
  }

  lines.push(
    "SUGGESTED REPORTING CONTACTS",
    "----------------------------",
    "- Thane City Police Cyber Cell: 022-25429804 / 1930 | cp.thane.online@mahapolice.gov.in | https://thanepolice.gov.in/",
    "- Maharashtra Cyber: https://mhcyber.gov.in/",
    "- National Cyber Crime Portal (India): https://cybercrime.gov.in/ (Helpline: 1930)",
    "- CERT-In: https://www.cert-in.org.in/",
    "",
    "NOTE: Review and remove sensitive details (passwords, OTPs, card numbers) before submitting.",
  );

  return lines.join("\n");
}

function buildPrintableHtml(
  checks: SecurityCheck[],
  mode: Mode,
  summaryText: string,
  userText: string,
  attachments: ChatAttachment[],
  generatedAt: string,
): string {
  const highest = [...checks].sort((a, b) => b.score - a.score)[0];
  const score = Math.max(0, Math.min(100, highest?.score ?? 0));
  const level = highest?.level ?? "Low";
  const barColor =
    score >= 75 ? "#ef4444" : score >= 50 ? "#f97316" : score >= 30 ? "#eab308" : "#22c55e";
  const actions = [...new Set(checks.flatMap((c) => c.actions))];
  const whatHappened = buildWhatHappened(checks, userText, attachments);

  const attachHtml =
    attachments.length === 0
      ? `<p class="muted">No screenshots, PDFs, or location attached in this message.</p>`
      : `<ul>${attachments
          .map((att) => {
            if (att.kind === "image") return `<li><strong>Screenshot:</strong> ${escapeHtml(att.name)} (${escapeHtml(formatSize(att.size))})</li>`;
            if (att.kind === "file") return `<li><strong>Document/PDF:</strong> ${escapeHtml(att.name)} (${escapeHtml(formatSize(att.size))})</li>`;
            return `<li><strong>Location:</strong> ${escapeHtml(att.label)} — ${escapeHtml(att.mapUrl)}</li>`;
          })
          .join("")}</ul>`;

  const checksHtml = checks
    .map(
      (c) => `
      <div class="box">
        <div class="row"><strong>${escapeHtml(c.title)}: ${escapeHtml(c.target)}</strong><span>${c.score}/100 (${escapeHtml(c.level)})</span></div>
        <p class="muted">Evidence: ${escapeHtml(c.evidence)} · Source: ${escapeHtml(c.source)}</p>
        <ul>${c.signals.map((s) => `<li><strong>${escapeHtml(s.label)}:</strong> ${escapeHtml(s.detail)}</li>`).join("")}</ul>
      </div>`,
    )
    .join("");

  const cleanSummary = summaryText
    .replace(/[#*_`>]+/g, "")
    .replace(/\s+\n/g, "\n")
    .trim()
    .slice(0, 1000);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>TraceVoid Incident Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; max-width: 780px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: .05em; color: #52525b; margin: 24px 0 8px; border-bottom: 1px solid #e4e4e7; padding-bottom: 4px; }
  .muted { color: #52525b; font-size: 13px; margin: 4px 0; }
  .meter { height: 12px; border-radius: 999px; background: #e4e4e7; overflow: hidden; margin: 8px 0; }
  .fill { height: 100%; width: ${score}%; background: ${barColor}; }
  .box { border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; }
  .row { display: flex; justify-content: space-between; gap: 12px; }
  ul { margin: 6px 0 0 18px; padding: 0; font-size: 13px; }
  li { margin-bottom: 4px; }
</style>
</head>
<body>
  <h1>TraceVoid Cybersecurity Incident Report</h1>
  <p class="muted">Generated: ${escapeHtml(generatedAt)} · Mode: ${mode === "business" ? "Business" : "Personal"}</p>
  <div class="box">
    <div class="row"><strong>Overall Risk Meter</strong><strong>${score}/100 (${escapeHtml(level)})</strong></div>
    <div class="meter"><div class="fill"></div></div>
  </div>
  <h2>What Happened</h2>
  <p>${escapeHtml(whatHappened)}</p>
  <h2>Attached Evidence</h2>
  ${attachHtml}
  <h2>Findings &amp; Signals</h2>
  ${checksHtml}
  ${actions.length > 0 ? `<h2>What To Do Next</h2><ul>${actions.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>` : ""}
  ${cleanSummary ? `<h2>Assistant Summary</h2><p style="white-space:pre-line;font-size:13px">${escapeHtml(cleanSummary)}</p>` : ""}
  <h2>Cyber Cell &amp; Official Reporting</h2>
  <ul>
    <li><strong>Thane City Police Cyber Cell:</strong> 022-25429804 / 1930 · cp.thane.online@mahapolice.gov.in · https://thanepolice.gov.in/</li>
    <li><strong>Maharashtra Cyber:</strong> https://mhcyber.gov.in/</li>
    <li><strong>National Cyber Crime Portal (India):</strong> https://cybercrime.gov.in/ (Helpline: 1930)</li>
    <li><strong>CERT-In:</strong> https://www.cert-in.org.in/</li>
  </ul>
  <p class="muted" style="margin-top:20px">Review and remove any passwords, OTPs, or private bank details before submitting. Use your browser's Print → Save as PDF to export as PDF.</p>
</body>
</html>`;
}

export function IncidentReportCard({
  checks,
  mode,
  summaryText,
  userText = "",
  attachments = [],
}: {
  checks: SecurityCheck[];
  mode: Mode;
  summaryText: string;
  userText?: string;
  attachments?: ChatAttachment[];
}) {
  const { traces, upsertTrace, logTraceEvent, openTraceBox, preferences } = useChat();
  const [generated, setGenerated] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatedAt, setGeneratedAt] = useState("");
  const [editedReport, setEditedReport] = useState<string | null>(null);
  const traceIdRef = useRef<string | null>(null);

  const highest = useMemo(
    () => [...checks].sort((a, b) => b.score - a.score)[0],
    [checks],
  );
  const score = Math.max(0, Math.min(100, highest?.score ?? 0));
  const isElevated = score >= 30;
  const actions = useMemo(
    () => [...new Set(checks.flatMap((c) => c.actions))],
    [checks],
  );
  const sharedLocation = attachments.find((a) => a.kind === "location");
  const activeTrace = traceIdRef.current
    ? traces.find((t) => t.id === traceIdRef.current)
    : undefined;
  const reportAttachments = useMemo(
    () => (preferences.includeEvidenceInReports ? attachments : []),
    [preferences.includeEvidenceInReports, attachments],
  );
  const orderedPortals = useMemo(() => {
    const rank = (p: ReportPortal) => {
      if (preferences.defaultRegion === "thane") {
        if (p.label.includes("Thane")) return 0;
        if (p.label.includes("Maharashtra")) return 1;
        if (p.label.includes("National Cyber")) return 2;
      } else if (preferences.defaultRegion === "india") {
        if (p.label.includes("National Cyber")) return 0;
        if (p.label.includes("CERT-In")) return 1;
        if (p.label.includes("Maharashtra")) return 2;
      } else if (preferences.defaultRegion === "us") {
        if (p.label.includes("FBI IC3")) return 0;
        if (p.label.includes("Google Safe")) return 1;
        if (p.label.includes("VirusTotal")) return 2;
      } else {
        if (p.label.includes("Google Safe")) return 0;
        if (p.label.includes("VirusTotal")) return 1;
        if (p.label.includes("FBI IC3")) return 2;
      }
      return 10;
    };
    return [...REPORT_PORTALS].sort((a, b) => rank(a) - rank(b));
  }, [preferences.defaultRegion]);

  const applyDefang = (text: string) => (preferences.defangReports ? defangUrl(text) : text);

  const defaultReport = useMemo(
    () =>
      generated
        ? applyDefang(
            buildPlainReport(checks, mode, summaryText, userText, reportAttachments, generatedAt),
          )
        : "",
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [generated, checks, mode, summaryText, userText, reportAttachments, generatedAt, preferences.defangReports],
  );
  const reportText = editedReport ?? defaultReport;

  const whatHappened = useMemo(
    () => buildWhatHappened(checks, userText, reportAttachments),
    [checks, userText, reportAttachments],
  );

  const onGenerate = () => {
    const now = `${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`;
    const tid = traceIdRef.current ?? makeTraceId();
    traceIdRef.current = tid;
    const plain = applyDefang(
      buildPlainReport(checks, mode, summaryText, userText, reportAttachments, now),
    );
    const primaryTarget = highest?.target ?? "Suspicious activity";
    const subject = `Cyber Incident Report (${highest?.level ?? "Check"} ${score}/100) — ${primaryTarget}`;

    setGeneratedAt(now);
    setEditedReport(null);
    setEditing(false);
    setGenerated(true);

    upsertTrace({
      id: tid,
      target: primaryTarget,
      riskScore: score,
      riskLevel: highest?.level ?? "Low",
      mode,
      status: activeTrace?.status ?? "prepared",
      attachmentCount: reportAttachments.length,
      attachmentLabels: reportAttachments.map((a) =>
        a.kind === "location" ? `Location: ${a.label}` : a.name,
      ),
      portalName: null,
      portalUrl: null,
      referenceId: "",
      notes: "",
      createdAt: activeTrace?.createdAt ?? now,
      updatedAt: now,
      fields: {
        subject,
        target: primaryTarget,
        summary: whatHappened,
        fullReport: plain,
      },
      events: [
        {
          id: crypto.randomUUID(),
          at: now,
          label: activeTrace ? "Report regenerated" : "Report generated",
          detail: `${checks.length} check${checks.length === 1 ? "" : "s"} · ${reportAttachments.length} attachment${reportAttachments.length === 1 ? "" : "s"} · Risk ${score}/100`,
        },
      ],
    });
    if (preferences.autoOpenTraceBox) {
      openTraceBox(tid);
    }
    toast.success(`Report ready & tracked in Trace Box (${tid}).`);
  };

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      if (traceIdRef.current) {
        const nextStatus =
          activeTrace && traceStatusIndex(activeTrace.status) >= traceStatusIndex("copied")
            ? activeTrace.status
            : "copied";
        logTraceEvent(traceIdRef.current, "Copied full report", undefined, {
          status: nextStatus,
          ...(activeTrace ? { fields: { ...activeTrace.fields, fullReport: reportText } } : {}),
        });
      }
    } catch {
      toast.error("Clipboard unavailable in this browser.");
    }
  };

  const safeTarget =
    (highest?.target ?? "incident").replace(/[^a-z0-9.-]+/gi, "_").slice(0, 48) || "incident";

  const onDownloadTxt = () => {
    const blob = new Blob([reportText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tracevoid-report-${safeTarget}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    if (traceIdRef.current) {
      const nextStatus =
        activeTrace && traceStatusIndex(activeTrace.status) >= traceStatusIndex("copied")
          ? activeTrace.status
          : "copied";
      logTraceEvent(traceIdRef.current, "Downloaded report (.txt)", `tracevoid-report-${safeTarget}.txt`, {
        status: nextStatus,
      });
    }
  };

  const onDownloadHtml = () => {
    const html = buildPrintableHtml(
      checks,
      mode,
      summaryText,
      userText,
      attachments,
      generatedAt,
    );
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tracevoid-report-${safeTarget}.html`;
    a.click();
    URL.revokeObjectURL(url);
    if (traceIdRef.current) {
      const nextStatus =
        activeTrace && traceStatusIndex(activeTrace.status) >= traceStatusIndex("copied")
          ? activeTrace.status
          : "copied";
      logTraceEvent(
        traceIdRef.current,
        "Downloaded report (HTML/PDF)",
        `tracevoid-report-${safeTarget}.html`,
        { status: nextStatus },
      );
    }
  };

  const onPortalClick = (portal: ReportPortal, href: string) => {
    void navigator.clipboard?.writeText(reportText).catch(() => {});
    if (traceIdRef.current) {
      const nextStatus =
        activeTrace && traceStatusIndex(activeTrace.status) >= traceStatusIndex("portal_opened")
          ? activeTrace.status
          : "portal_opened";
      logTraceEvent(
        traceIdRef.current,
        `Opened ${portal.label}`,
        `Report copied to clipboard · ${href}`,
        {
          status: nextStatus,
          portalName: portal.label,
          portalUrl: href,
        },
      );
    }
    toast.success(
      `Report copied! Paste it on ${portal.label}, then save your receipt ID in Trace Box.`,
    );
  };

  const nearbyMapsUrl = sharedLocation
    ? safeHttpsUrl(
        `https://www.google.com/maps/search/cyber+cell+police+station/@${sharedLocation.lat},${sharedLocation.lng},13z`,
      )
    : null;

  return (
    <div className="mt-1 space-y-3">
      {/* Main Incident Report Card */}
      <div className="rounded-2xl border border-primary/30 bg-card/70 p-4 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              {isElevated ? <ShieldAlert className="size-4" /> : <FileText className="size-4" />}
            </div>
            <div className="min-w-0">
              <p className="font-medium text-foreground">
                {generated
                  ? "Incident Report Ready"
                  : isElevated
                    ? "Want to report this threat? Generate a detailed report"
                    : "Need a detailed report from this check?"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {generated
                  ? `Generated ${generatedAt} · Copy or download to submit to a Cyber Cell.`
                  : "Includes what happened, attached evidence, risk meter, recommended actions, download buttons, and official Cyber Cell contacts."}
              </p>
            </div>
          </div>

          {!generated && (
            <Button
              type="button"
              size="sm"
              onClick={onGenerate}
              className="shrink-0 gap-1.5 bg-brand text-primary-foreground hover:opacity-90"
            >
              <FileText className="size-3.5" />
              Generate Report
            </Button>
          )}
        </div>

        {generated && (
          <div className="mt-4 space-y-4 border-t border-border/70 pt-4">
            {/* Inline Trace Box Bar */}
            {activeTrace && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/[0.06] px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Activity className="size-3.5 text-primary" />
                  <span className="font-mono text-[11px] font-medium text-foreground">
                    {activeTrace.id}
                  </span>
                  <TraceStatusBadge status={activeTrace.status} />
                  {activeTrace.referenceId && (
                    <span className="rounded-full border border-border bg-background/60 px-2 py-0.5 font-mono text-[10px] text-foreground">
                      Ref: {activeTrace.referenceId}
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openTraceBox(activeTrace.id)}
                  className="h-7 gap-1 border-primary/40 bg-background/60 text-[11px] hover:bg-primary/10"
                >
                  <Activity className="size-3 text-primary" />
                  Open Trace Box
                </Button>
              </div>
            )}

            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void onCopy()}
                className="h-8 gap-1.5 text-xs"
              >
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied ? "Copied!" : "Copy Report"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDownloadTxt}
                className="h-8 gap-1.5 text-xs"
              >
                <Download className="size-3.5" />
                Download .txt
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onDownloadHtml}
                className="h-8 gap-1.5 text-xs"
                title="Open in browser and Print → Save as PDF"
              >
                <FileCode2 className="size-3.5" />
                Download Report (HTML/PDF)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEditing((v) => !v)}
                className="h-8 gap-1 text-xs text-muted-foreground"
              >
                {editing ? <Eye className="size-3.5" /> : <Edit3 className="size-3.5" />}
                {editing ? "Preview" : "Edit Text"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setGenerated(false)}
                className="ml-auto h-8 text-xs text-muted-foreground"
              >
                Hide
              </Button>
            </div>

            {editing ? (
              <Textarea
                value={reportText}
                onChange={(e) => setEditedReport(e.currentTarget.value)}
                className="min-h-56 font-mono text-[11px] leading-relaxed"
                aria-label="Editable incident report"
              />
            ) : (
              <div className="space-y-3">
                {/* Risk Meter */}
                <div className="rounded-xl border border-border bg-surface/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Risk Meter
                    </span>
                    {highest && <RiskBadge level={highest.level} score={highest.score} />}
                  </div>
                  <div className="relative mt-2.5 h-2.5 w-full rounded-full bg-gradient-to-r from-risk-low via-risk-medium via-65% to-risk-critical">
                    <span
                      style={{ left: `${score}%` }}
                      className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-background shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
                      aria-hidden
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
                    <span>0 Low</span>
                    <span>30 Medium</span>
                    <span>50 High</span>
                    <span>75+ Critical</span>
                  </div>
                </div>

                {/* What Happened */}
                <div className="rounded-xl border border-border bg-surface/60 p-3 text-xs">
                  <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    What Happened
                  </p>
                  <p className="leading-relaxed text-foreground">{whatHappened}</p>
                </div>

                {/* Attached Evidence */}
                <div className="rounded-xl border border-border bg-surface/60 p-3 text-xs">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Attached Evidence ({attachments.length})
                  </p>
                  {attachments.length === 0 ? (
                    <p className="text-muted-foreground">
                      No screenshots, PDFs, or location attached. Use the{" "}
                      <span className="font-medium text-foreground">+</span> button in chat to add
                      supporting evidence.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {attachments.map((att) => (
                        <li
                          key={att.id}
                          className="flex items-center gap-2 rounded-lg border border-border/60 bg-background/50 px-2.5 py-1.5"
                        >
                          {att.kind === "image" && att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="size-7 shrink-0 rounded object-cover"
                            />
                          ) : att.kind === "location" ? (
                            <MapPin className="size-4 shrink-0 text-primary" />
                          ) : (
                            <FileText className="size-4 shrink-0 text-primary" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-foreground">
                              {att.kind === "location" ? `Location: ${att.label}` : att.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {att.kind === "image"
                                ? `Screenshot · ${formatSize(att.size)}`
                                : att.kind === "file"
                                  ? `Document/PDF · ${formatSize(att.size)}${att.extractedText ? " (text scanned)" : ""}`
                                  : "Shared approximate coordinates"}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Key Findings */}
                <div className="rounded-xl border border-border bg-surface/60 p-3 text-xs">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Key Findings
                  </p>
                  <div className="space-y-2.5">
                    {checks.map((c) => (
                      <div key={c.id} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-foreground">
                            {c.title}: {c.target}
                          </span>
                          <RiskBadge level={c.level} score={c.score} />
                        </div>
                        {c.signals.length > 0 && (
                          <ul className="space-y-1 pl-1">
                            {c.signals.slice(0, 6).map((s) => (
                              <li key={`${c.id}-${s.label}`} className="flex gap-2 text-muted-foreground">
                                <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />
                                <span>
                                  <span className="text-foreground">{s.label}:</span> {s.detail}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* What To Do Next */}
                {actions.length > 0 && (
                  <div className="rounded-xl border border-border bg-surface/60 p-3 text-xs">
                    <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      What To Do Next
                    </p>
                    <ul className="list-inside list-disc space-y-1 text-muted-foreground">
                      {actions.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Separate Suggested Cyber Cell & Official Reporting Card */}
      {generated && (
        <div className="rounded-2xl border border-border bg-card/70 p-4 text-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium text-foreground">
                Where to Report — Cyber Cell &amp; Official Portals
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Paste or upload your downloaded report and screenshots on any official portal below.
              </p>
            </div>
            {nearbyMapsUrl && (
              <a
                href={nearbyMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
              >
                <MapPin className="size-3" />
                Nearby Cyber Cell
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {orderedPortals.map((portal) => {
              const href = safeHttpsUrl(portal.url);
              if (!href) return null;
              return (
                <a
                  key={portal.label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onPortalClick(portal, href)}
                  className={cn(
                    "flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs transition-colors hover:border-primary/60 hover:bg-surface",
                    portal.featured
                      ? "border-primary/40 bg-primary/[0.06] sm:col-span-2"
                      : "border-border bg-surface/60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-medium text-foreground">{portal.label}</p>
                        <span className="rounded-md border border-border bg-background/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {portal.region}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                        {portal.description}
                      </p>
                    </div>
                    <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  </div>
                  {(portal.phone || portal.email || portal.address) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                      {portal.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="size-3 text-primary" />
                          {portal.phone}
                        </span>
                      )}
                      {portal.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="size-3 text-primary" />
                          {portal.email}
                        </span>
                      )}
                      {portal.address && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3 text-primary" />
                          {portal.address}
                        </span>
                      )}
                    </div>
                  )}
                </a>
              );
            })}
          </div>

          <p className="mt-3 text-[11px] text-muted-foreground">
            Tip: For immediate financial fraud in India, dial <strong className="text-foreground">1930</strong> right away. Never include passwords, OTPs, or PINs in your report.
          </p>
        </div>
      )}
    </div>
  );
}
