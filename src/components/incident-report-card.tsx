import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  ShieldAlert,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Check as SecurityCheck, Mode } from "@/lib/detection";

type ReportPortal = {
  label: string;
  description: string;
  url: string;
};

const REPORT_PORTALS: ReportPortal[] = [
  {
    label: "National Cyber Crime Portal (India)",
    description: "Paste your report & upload evidence for online scams or fraud (Helpline: 1930).",
    url: "https://cybercrime.gov.in/",
  },
  {
    label: "CERT-In Incident Reporting",
    description: "Report phishing domains, cyber attacks, or business security incidents in India.",
    url: "https://www.cert-in.org.in/",
  },
  {
    label: "Google Safe Browsing — Report Phishing",
    description: "Submit a deceptive or phishing URL so browsers warn other users.",
    url: "https://safebrowsing.google.com/safebrowsing/report_phish/",
  },
  {
    label: "VirusTotal — Submit URL / File",
    description: "Upload suspicious indicators for multi-engine vendor analysis.",
    url: "https://www.virustotal.com/gui/home/upload",
  },
  {
    label: "FBI IC3 (US / International)",
    description: "File an internet crime complaint for international or US-linked fraud.",
    url: "https://www.ic3.gov/",
  },
];

function buildIncidentReport(checks: SecurityCheck[], mode: Mode, summaryText: string): string {
  const dateStr = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const highest = [...checks].sort((a, b) => b.score - a.score)[0];

  const lines: string[] = [
    "TRACEVOID CYBERSECURITY INCIDENT REPORT",
    "=======================================",
    `Generated: ${dateStr}`,
    `Mode: ${mode === "business" ? "Business" : "Personal"}`,
    `Overall Highest Risk: ${highest ? `${highest.level} (${highest.score}/100)` : "Unknown"}`,
    `Total Checks Included: ${checks.length}`,
    "",
  ];

  checks.forEach((c, idx) => {
    lines.push(`${idx + 1}. ${c.title}: ${c.target}`);
    lines.push(`   Risk Level: ${c.level} (${c.score}/100)`);
    lines.push(`   Evidence: ${c.evidence}`);
    lines.push(`   Source: ${c.source}`);
    if (c.signals.length > 0) {
      lines.push("   Key Findings:");
      for (const s of c.signals) {
        lines.push(`     - ${s.label}: ${s.detail}`);
      }
    }
    if (c.actions.length > 0) {
      lines.push("   Recommended Actions:");
      for (const a of c.actions) {
        lines.push(`     - ${a}`);
      }
    }
    lines.push("");
  });

  if (summaryText.trim()) {
    const cleanSummary = summaryText
      .replace(/[#*_`>]+/g, "")
      .replace(/\s+\n/g, "\n")
      .trim()
      .slice(0, 900);
    lines.push("ASSISTANT SUMMARY", "-----------------", cleanSummary, "");
  }

  lines.push(
    "NOTE",
    "----",
    "Review and remove any sensitive personal details (passwords, OTPs, bank account numbers)",
    "before submitting this report to an official cybercrime portal or security team.",
  );

  return lines.join("\n");
}

function safePortalUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function IncidentReportCard({
  checks,
  mode,
  summaryText,
}: {
  checks: SecurityCheck[];
  mode: Mode;
  summaryText: string;
}) {
  const [generated, setGenerated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editedReport, setEditedReport] = useState<string | null>(null);

  const highest = useMemo(
    () => [...checks].sort((a, b) => b.score - a.score)[0],
    [checks],
  );
  const defaultReport = useMemo(
    () => (generated ? buildIncidentReport(checks, mode, summaryText) : ""),
    [generated, checks, mode, summaryText],
  );
  const reportText = editedReport ?? defaultReport;

  const isElevated = (highest?.score ?? 0) >= 30;

  const onGenerate = () => {
    setEditedReport(null);
    setGenerated(true);
  };

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const onDownload = () => {
    const blob = new Blob([reportText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeTarget =
      (highest?.target ?? "incident").replace(/[^a-z0-9.-]+/gi, "_").slice(0, 48) || "incident";
    a.href = url;
    a.download = `tracevoid-report-${safeTarget}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-1 rounded-2xl border border-primary/30 bg-card/70 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            {isElevated ? <ShieldAlert className="size-4" /> : <FileText className="size-4" />}
          </div>
          <div className="min-w-0">
            <p className="font-medium text-foreground">
              {generated
                ? "Your report is ready to paste or upload"
                : isElevated
                  ? "Want to report this threat? Generate a ready-to-submit report"
                  : "Need a summary report from this check?"}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {generated
                ? "Edit if needed, copy or download the .txt report, then submit it on one of the official portals below."
                : "Create a structured report with findings and risk scores, plus direct official sites where you can paste or upload it."}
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
        <div className="mt-4 space-y-3 border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={() => void onCopy()} className="h-8 gap-1.5 text-xs">
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Copied!" : "Copy Report"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onDownload}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="size-3.5" />
              Download .txt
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

          <Textarea
            value={reportText}
            onChange={(e) => setEditedReport(e.currentTarget.value)}
            className="min-h-48 font-mono text-[11px] leading-relaxed"
            aria-label="Generated incident report"
          />

          <div className="space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Where to paste or upload this report
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {REPORT_PORTALS.map((portal) => {
                const href = safePortalUrl(portal.url);
                if (!href) return null;
                return (
                  <a
                    key={portal.label}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start justify-between gap-2 rounded-xl border border-border bg-surface/60 p-2.5 text-xs transition-colors hover:border-primary/50 hover:bg-surface"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{portal.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                        {portal.description}
                      </p>
                    </div>
                    <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  </a>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Tip: Review the report first and never include passwords, OTPs, or private keys.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
