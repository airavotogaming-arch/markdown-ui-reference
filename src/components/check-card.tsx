import { Link2, MailWarning, PanelRight, UserSearch } from "lucide-react";
import { Tool, ToolContent, ToolHeader } from "@/components/ai-elements/tool";
import { useChat } from "@/lib/chat-store";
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
  const { openPreview } = useChat();
  const canPreview = check.kind === "link" || check.kind === "exposure";

  return (
    <Tool defaultOpen={false} className="mb-0 rounded-xl bg-surface">
      <div className="flex items-center gap-2 px-3 pt-3 text-xs text-muted-foreground">
        <Icon className="size-3.5 shrink-0 text-primary" />
        <span className="min-w-0 truncate">{check.target}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {canPreview && (
            <button
              type="button"
              onClick={() => openPreview(check.target, check)}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-background/60 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/60 hover:text-primary"
            >
              <PanelRight className="size-3" />
              Preview
            </button>
          )}
          <RiskBadge level={check.level} score={check.score} />
        </div>
      </div>
      <ToolHeader type="dynamic-tool" toolName={check.kind} title={check.title} state="output-available" className="pt-2" />
      <ToolContent className="border-t pt-3">
        <CheckDetails check={check} />
      </ToolContent>
    </Tool>
  );
}
