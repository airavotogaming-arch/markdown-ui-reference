import { Link2, MailWarning, UserSearch } from "lucide-react";
import { Tool, ToolContent, ToolHeader } from "@/components/ai-elements/tool";
import type { Check } from "@/lib/detection";
import { DemoTag, RiskBadge } from "./risk";

const icons = { link: Link2, message: MailWarning, exposure: UserSearch };
const evidenceText: Record<Check["evidence"], string> = {
  confirmed: "Confirmed finding — matched a record",
  potential: "Potential risk — warning signs only, not confirmed",
  none: "No known threat found in the checks that ran",
};

export function CheckDetails({ check }: { check: Check }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <RiskBadge level={check.level} score={check.score} />
        {check.demo && <DemoTag />}
        <span className="text-muted-foreground">{evidenceText[check.evidence]}</span>
      </div>
      {check.signals.length > 0 && (
        <ul className="space-y-1.5">
          {check.signals.map((s) => (
            <li key={s.label} className="flex gap-2">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
              <span>
                <span className="font-medium">{s.label}.</span> <span className="text-muted-foreground">{s.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {check.duplicates > 0 && (
        <p className="text-muted-foreground">
          {check.duplicates} duplicate record{check.duplicates > 1 ? "s" : ""} merged into this finding.
        </p>
      )}
      <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">What to do</p>
        <ul className="list-inside list-disc space-y-1 text-muted-foreground">
          {check.actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">Source: {check.source}</p>
    </div>
  );
}

/** A rule-based check shown inside an assistant message, collapsed by default. */
export function CheckCard({ check }: { check: Check }) {
  const Icon = icons[check.kind];
  return (
    <Tool defaultOpen={false} className="mb-0 rounded-xl bg-surface">
      <div className="flex items-center gap-2 px-3 pt-3 text-xs text-muted-foreground">
        <Icon className="size-3.5 text-primary" />
        <span className="min-w-0 truncate">{check.target}</span>
        <RiskBadge level={check.level} score={check.score} className="ml-auto" />
      </div>
      <ToolHeader type="dynamic-tool" toolName={check.kind} title={check.title} state="output-available" className="pt-2" />
      <ToolContent className="border-t pt-3">
        <CheckDetails check={check} />
      </ToolContent>
    </Tool>
  );
}
