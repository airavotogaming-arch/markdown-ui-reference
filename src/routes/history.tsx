import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Building2, MessageCircle } from "lucide-react";
import { PageShell } from "@/components/page-shell";
import { RiskBadge } from "@/components/risk";
import { useChat } from "@/lib/chat-store";

export const Route = createFileRoute("/history")({
  head: () => ({
    meta: [
      { title: "History — CyberSathi AI" },
      { name: "description", content: "Your previous cybersecurity checks and investigations from this session." },
      { property: "og:title", content: "History — CyberSathi AI" },
      { property: "og:description", content: "Your previous cybersecurity checks and investigations from this session." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: History,
});

function History() {
  const { threads, openThread } = useChat();
  const navigate = useNavigate();
  return (
    <PageShell title="History" intro="Checks from this visit. As a guest, they are cleared when you close or reload the page.">
      {threads.length === 0 && (
        <p className="rounded-2xl border border-border bg-card/60 p-6 text-sm text-muted-foreground">Nothing yet. Ask your first question from Chat.</p>
      )}
      {threads.map((t) => {
        const worst = t.messages.flatMap((m) => m.checks).sort((a, b) => b.score - a.score)[0];
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => { openThread(t.id); void navigate({ to: "/" }); }}
            className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card/60 p-4 text-left transition-colors hover:border-primary/50"
          >
            {t.mode === "business" ? <Building2 className="size-4 text-primary" /> : <MessageCircle className="size-4 text-primary" />}
            <span className="min-w-0">
              <span className="block truncate text-sm">{t.title}</span>
              <span className="text-xs text-muted-foreground">
                {t.mode === "business" ? "Business" : "Personal"} · {new Date(t.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            </span>
            {worst && <RiskBadge level={worst.level} />}
          </button>
        );
      })}
    </PageShell>
  );
}
