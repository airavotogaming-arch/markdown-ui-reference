import type { RiskLevel } from "@/lib/detection";
import { cn } from "@/lib/utils";

const tone: Record<RiskLevel, string> = {
  Low: "text-risk-low border-risk-low/40 bg-risk-low/10",
  Medium: "text-risk-medium border-risk-medium/40 bg-risk-medium/10",
  High: "text-risk-high border-risk-high/40 bg-risk-high/10",
  Critical: "text-risk-critical border-risk-critical/40 bg-risk-critical/10",
};

export function RiskBadge({ level, score, className }: { level: RiskLevel; score?: number; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", tone[level], className)}>
      {level}
      {score !== undefined && <span className="opacity-70">{score}/100</span>}
    </span>
  );
}

export function DemoTag() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
      Demo data
    </span>
  );
}
