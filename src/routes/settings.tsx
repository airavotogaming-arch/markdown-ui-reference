import { createFileRoute } from "@tanstack/react-router";
import { Building2, User } from "lucide-react";
import { PageShell } from "@/components/page-shell";
import { DemoTag } from "@/components/risk";
import { useChat } from "@/lib/chat-store";
import { demoCompany } from "@/lib/demo-data";
import type { Mode } from "@/lib/detection";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — CyberSathi AI" },
      { name: "description", content: "Choose Personal or Business mode and review the company security profile." },
      { property: "og:title", content: "Settings — CyberSathi AI" },
      { property: "og:description", content: "Choose Personal or Business mode and review the company security profile." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Settings,
});

const modes: { id: Mode; icon: typeof User; name: string; text: string }[] = [
  { id: "personal", icon: User, name: "Personal", text: "For students, professionals and everyday internet users. Simple checks and advice." },
  { id: "business", icon: Building2, name: "Business", text: "For companies and IT teams. Company-aware checks, risk scores, incidents and reports." },
];

function Settings() {
  const { mode, setMode } = useChat();
  return (
    <PageShell title="Settings" intro="You are using CyberSathi AI as a guest. Nothing is saved after you leave.">
      <div className="grid gap-3 sm:grid-cols-2">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
            className={cn(
              "rounded-2xl border bg-card/60 p-4 text-left transition-colors",
              mode === m.id ? "border-primary" : "border-border hover:border-primary/50",
            )}
          >
            <m.icon className="size-5 text-primary" />
            <p className="mt-3 text-sm font-medium">{m.name} mode</p>
            <p className="mt-1 text-xs text-muted-foreground">{m.text}</p>
          </button>
        ))}
      </div>

      {mode === "business" && (
        <section className="rounded-2xl border border-border bg-card/60 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-medium">Company security profile</h2>
            <DemoTag />
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Company", demoCompany.name],
              ["Industry", demoCompany.industry],
              ["Domains", demoCompany.domains.join(", ")],
              ["Accounts", `${demoCompany.employeeCount} employees, ${demoCompany.admins.length} administrators`],
              ["Applications", `${demoCompany.applications} important applications`],
              ["Assets", demoCompany.assets.join(", ")],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">
            This is a fictional company used for the demonstration. CyberSathi AI never asks for passwords or private keys.
          </p>
        </section>
      )}
    </PageShell>
  );
}
