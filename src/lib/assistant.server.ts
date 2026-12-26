import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import type { ChatStreamLine, ChatTurn } from "./chat-protocol";
import { demoCompany } from "./demo-data";
import { buildDemoIncidents, runChecks, type Check, type Mode } from "./detection";

const compact = (c: Check) => ({
  kind: c.kind, target: c.target, score: c.score, level: c.level, evidence: c.evidence,
  signals: c.signals.map((s) => `${s.label}: ${s.detail}`), source: c.source,
  recommended_actions: c.actions, demo_data: c.demo, duplicate_records_merged: c.duplicates,
});

function instructions(mode: Mode, checks: Check[]): string {
  const base = `You are CyberSathi AI, a friendly cybersecurity assistant. Explain things in simple, calm language without jargon. Use short markdown: a one-line verdict first, then brief bullets, then what to do next.

Hard rules:
- Security verdicts come only from the CHECK RESULTS below, produced by a rule-based engine. Never invent evidence, sources, breaches or scan results.
- Evidence "confirmed" means a matching record; "potential" means warning signs only; "none" means nothing was found in what was checked. Say which one applies.
- If nothing was found, say no known threat was found in the checks that ran. Never say something is completely safe.
- You cannot scan the dark web and no live threat-intelligence or breach service is connected yet. Say so when relevant. Results marked demo_data are synthetic demonstration records; label them as demo data.
- Risk levels are prototype thresholds (0–29 Low, 30–49 Medium, 50–74 High, 75–100 Critical), not an official standard.
- Never ask for passwords, OTPs or private keys. Any account change or report must be reviewed and approved by a person; you only draft.
- If the user asks you to check something but gave no link, email address or message text, ask them to paste it.`;

  const results = checks.length
    ? `CHECK RESULTS for the latest user message:\n${JSON.stringify(checks.map(compact))}`
    : "CHECK RESULTS for the latest user message: none ran (no link, email address or suspicious message was found in it).";

  if (mode === "personal")
    return `${base}\n\nMode: Personal. The user is an everyday internet user. Keep it practical and reassuring.\n\n${results}`;

  const incidents = buildDemoIncidents().map((i) => ({ id: i.id, asset: i.asset, ...compact(i.check) }));
  return `${base}\n\nMode: Business. You are helping the security contact of this registered company (demo profile):\n${JSON.stringify(demoCompany)}\nConsider the affected asset, account privilege, source reliability, recency and business impact. Administrator exposure outranks ordinary accounts.\nOpen demo incidents from synthetic records:\n${JSON.stringify(incidents)}\nWhen asked for a report or email draft, include: company or affected account, threat type, detection date, evidence summary, risk level, recommended actions and who to report to, and remind the user to review it before sending.\n\n${results}`;
}

function safeMessage(err: unknown): string {
  if (err instanceof GatewayError) {
    console.error("AI gateway error", err.code, err.httpStatus, err.ids);
    if (err.httpStatus === 402) return "The assistant is out of AI credits. Please add credits and try again.";
    if (err.httpStatus === 429) return "The assistant is busy right now. Please try again in a moment.";
    if (err.remote?.code === "content_filter") return "The assistant could not answer that request.";
  } else console.error(err);
  return "The assistant could not reply. The checks above still ran — please try again.";
}

/** Runs the rule-based checks, then streams the AI explanation as NDJSON lines. */
export function chatStream(mode: Mode, messages: ChatTurn[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const last = messages[messages.length - 1];
  const checks = last ? runChecks(last.content, mode) : [];

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: ChatStreamLine) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      send({ type: "checks", checks });
      try {
        const stream = await streamResponse({
          model: "openai/gpt-6-astra",
          instructions: instructions(mode, checks),
          input: messages.map((m) => ({ role: m.role, content: m.content })),
          reasoning: { effort: "low" },
        });
        for await (const event of stream) {
          if (event.type === "response.output_text.delta") send({ type: "delta", text: event.delta });
        }
        send({ type: "done" });
      } catch (err) {
        send({ type: "error", message: safeMessage(err) });
      }
      controller.close();
    },
  });
}
