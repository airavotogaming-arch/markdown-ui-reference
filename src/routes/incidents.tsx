import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { useMemo } from "react";
import { CheckDetails } from "@/components/check-card";
import { PageShell } from "@/components/page-shell";
import { RiskBadge } from "@/components/risk";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useChat } from "@/lib/chat-store";
import { buildDemoIncidents, INCIDENT_STATUSES, type IncidentStatus } from "@/lib/detection";

export const Route = createFileRoute("/incidents")({
  head: () => ({
    meta: [
      { title: "Incidents — CyberSathi AI" },
      { name: "description", content: "Track company security incidents from detection to resolution, ranked by risk." },
      { property: "og:title", content: "Incidents — CyberSathi AI" },
      { property: "og:description", content: "Track company security incidents from detection to resolution, ranked by risk." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Incidents,
});

function Incidents() {
  const { send, stop, incidentStatus, setIncidentStatus } = useChat();
  const navigate = useNavigate();
  const incidents = useMemo(() => buildDemoIncidents(), []);

  const draftReport = (id: string, target: string) => {
    stop();
    send(`Prepare a security report email draft for incident ${id} (${target}).`, { mode: "business" });
    void navigate({ to: "/" });
  };

  return (
    <PageShell
      title="Incidents"
      intro="Demonstration incidents for DemoTech Pvt. Ltd., created from synthetic records and ranked by risk score. Status changes here are simulated."
    >
      <Accordion type="multiple" className="space-y-3">
        {incidents.map((inc) => (
          <AccordionItem key={inc.id} value={inc.id} className="rounded-2xl border border-border bg-card/60 px-4">
            <AccordionTrigger className="gap-3 hover:no-underline">
              <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{inc.check.target}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {inc.id} · {inc.check.title.replace(" check", "")} · {inc.asset} · {incidentStatus[inc.id] ?? "New"}
                  </span>
                </span>
                <RiskBadge level={inc.check.level} score={inc.check.score} />
              </span>
            </AccordionTrigger>
            <AccordionContent className="space-y-4">
              <CheckDetails check={inc.check} />
              <div className="flex flex-wrap items-center gap-2">
                <Select value={incidentStatus[inc.id] ?? "New"} onValueChange={(v) => setIncidentStatus(inc.id, v as IncidentStatus)}>
                  <SelectTrigger className="w-56" aria-label={`Status of ${inc.id}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INCIDENT_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" onClick={() => draftReport(inc.id, inc.check.target)}>
                  <FileText /> Draft report
                </Button>
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </PageShell>
  );
}
