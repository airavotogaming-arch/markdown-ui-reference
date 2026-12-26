import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/page-shell";
import { TraceVoidLogo3D } from "@/components/tracevoid-logo-3d";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — TraceVoid" },
      { name: "description", content: "TraceVoid is one assistant for cybersecurity awareness, detection and response, for people and businesses." },
      { property: "og:title", content: "About — TraceVoid" },
      { property: "og:description", content: "One AI assistant for cybersecurity awareness, detection and response, for people and businesses." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: About,
});

const steps = ["Search", "Detect", "Investigate", "Understand", "Prioritise", "Respond", "Report"];

const sections = [
  {
    title: "What it does",
    body: "TraceVoid helps everyday people stay safe online and helps businesses investigate and respond to threats — through one simple chat instead of many complicated tools.",
  },
  {
    title: "How a check works",
    body: "When you paste a link, a message, an email address, a PDF, or a screenshot, TraceVoid extracts text locally (PDF reader & OCR), runs a rule-based engine plus live server checks, and assigns a risk score. The AI then explains those findings with real clickable official reporting links.",
  },
  {
    title: "Personal and Business modes",
    body: "Personal mode keeps things simple: link, message, document, and email exposure checks with practical advice. Business mode adds company context — registered domains, administrator accounts, risk ranking, duplicate merging, incidents and report drafts.",
  },
  {
    title: "Live checks, Trace Box & privacy-safe tools",
    body: "TraceVoid combines rule-based detection with free public threat sources: live DNS/CAA, TLS certificate inspection, CertSpotter subdomain discovery, OpenPhish, XposedOrNot breach analytics, urlscan.io/Microlink snapshots, and ipwho.is geo/ASN lookup (plus optional VirusTotal/Google Safe Browsing keys). Generate Report feeds directly into the Trace Box sidebar tracker with copyable filing packs and official Cyber Cell contacts.",
  },
  {
    title: "What it does not do",
    body: "TraceVoid does not crawl or render private Tor (.onion) dark-web forums or unindexed stealer logs directly, and cannot auto-submit forms behind login/OTP/CAPTCHA on third-party portals. Demo incidents in Business mode use synthetic records. Risk levels (0–29 Low, 30–49 Medium, 50–74 High, 75–100 Critical) are prototype thresholds, not an official standard.",
  },
];

function About() {
  return (
    <PageShell title="About TraceVoid" intro="One AI assistant. Complete cybersecurity awareness, detection and response.">
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-primary/30 bg-card/60 p-6 sm:flex-row">
        <TraceVoidLogo3D size={140} />
        <div className="space-y-1.5 text-center sm:text-left">
          <h2 className="text-base font-medium text-foreground">TraceVoid Sentinel Crest</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Interactive procedural 3D emblem rendered live with Three.js — beveled titanium wing
            blades, glowing violet energy core, counter-rotating gyroscope rings, and orbiting
            telemetry nodes. Move your cursor across it to tilt, or click to trigger a pulse spin.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {steps.map((s, i) => (
          <span key={s} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
            {i + 1}. {s}
          </span>
        ))}
      </div>
      {sections.map((s) => (
        <section key={s.title} className="rounded-2xl border border-border bg-card/60 p-5">
          <h2 className="text-base font-medium">{s.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
        </section>
      ))}
    </PageShell>
  );
}
