import type { ChatStreamLine, ChatTurn } from "./chat-protocol";
import { demoCompany } from "./demo-data";
import { buildDemoIncidents, runChecks, type Check, type Mode } from "./detection";
import { enrichChecksLive, getActiveLiveSources } from "./live-checks.server";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const FALLBACK_GROQ_MODEL = "openai/gpt-oss-20b";

const compact = (c: Check) => ({
  kind: c.kind, target: c.target, score: c.score, level: c.level, evidence: c.evidence,
  signals: c.signals.map((s) => `${s.label}: ${s.detail}`), source: c.source,
  recommended_actions: c.actions, demo_data: c.demo, duplicate_records_merged: c.duplicates,
});

function instructions(
  mode: Mode,
  checks: Check[],
  responseStyle: "concise" | "detailed" = "concise",
): string {
  const liveSources = getActiveLiveSources();
  const liveNote = liveSources.length
    ? `Live server checks enabled: ${liveSources.join(", ")}. You cannot directly crawl private dark-web (.onion) forums or unindexed stealer logs — explain this honestly if asked. Results marked demo_data are synthetic demonstration records; label them as demo data.`
    : "You cannot scan the dark web and no live threat-intelligence or breach service is connected yet. Say so when relevant. Results marked demo_data are synthetic demonstration records; label them as demo data.";

  const styleNote =
    responseStyle === "detailed"
      ? "Style: Detailed. Provide clear structured sections covering verdict, evidence breakdown, why each signal matters, practical safety steps, and official links."
      : "Style: Concise. Give a crisp one-line verdict first, then 3–5 short bullets, then immediate next steps.";

  const base = `You are TraceVoid, a friendly cybersecurity assistant. Explain things in simple, calm language without jargon.

${styleNote}

Hard rules:
- Security verdicts come only from the CHECK RESULTS below, produced by a rule-based engine plus any listed live DNS/threat-feed signals. Never invent evidence, sources, breaches or scan results.
- Evidence "confirmed" means a matching record; "potential" means warning signs only; "none" means nothing was found in what was checked. Say which one applies.
- If nothing was found, say no known threat was found in the checks that ran. Never say something is completely safe.
- If the user message includes extracted text from a PDF, document, or screenshot OCR, read and analyze that extracted text carefully (quotations, sender claims, urgency tactics, OTP requests, links, emails) and explain clearly what was found inside it.
- Always format trusted official reporting sites as real clickable markdown links [Name](https://...) — never write plain unlinked text and never tell the user "do not click" on these verified official portals:
  - [National Cyber Crime Portal](https://cybercrime.gov.in/) (India helpline: 1930)
  - [Thane City Police Cyber Cell](https://thanepolice.gov.in/) (022-25429804 / 1930, cp.thane.online@mahapolice.gov.in)
  - [Maharashtra Cyber](https://mhcyber.gov.in/)
  - [CERT-In](https://www.cert-in.org.in/)
  - [Google Safe Browsing](https://safebrowsing.google.com/safebrowsing/report_phish/)
  - [VirusTotal](https://www.virustotal.com/gui/home/upload)
  - [FBI IC3](https://www.ic3.gov/)
- Never turn suspicious/phishing user-submitted links into live clickable links; show them inside inline code (e.g. \`http://example.xyz\`) so the user doesn't click them accidentally.
- ${liveNote}
- Risk levels are prototype thresholds (0–29 Low, 30–49 Medium, 50–74 High, 75–100 Critical), not an official standard.
- Never ask for passwords, OTPs or private keys. Any account change or report must be reviewed and approved by a person; you only draft.
- When checks find warning signs or confirmed exposure/phishing, briefly suggest clicking the **Generate Report** button below your reply to track it in the **Trace Box**, copy/download the report, and file it on the official reporting portals.
- If the user asks you to check something but gave no link, email address, message text, or readable PDF/screenshot, ask them to paste or attach it.`;

  const results = checks.length
    ? `CHECK RESULTS for the latest user message:\n${JSON.stringify(checks.map(compact))}`
    : "CHECK RESULTS for the latest user message: none ran (no link, email address or suspicious message was found in it).";

  if (mode === "personal")
    return `${base}\n\nMode: Personal. The user is an everyday internet user. Keep it practical and reassuring.\n\n${results}`;

  const incidents = buildDemoIncidents().map((i) => ({ id: i.id, asset: i.asset, ...compact(i.check) }));
  return `${base}\n\nMode: Business. You are helping the security contact of this registered company (demo profile):\n${JSON.stringify(demoCompany)}\nConsider the affected asset, account privilege, source reliability, recency and business impact. Administrator exposure outranks ordinary accounts.\nOpen demo incidents from synthetic records:\n${JSON.stringify(incidents)}\nWhen asked for a report or email draft, include: company or affected account, threat type, detection date, evidence summary, risk level, recommended actions and who to report to, and remind the user to review it before sending.\n\n${results}`;
}

class GroqHttpError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly detail: string | undefined;
  constructor(status: number, code?: string, detail?: string) {
    super(`Groq API request failed with status ${status}${code ? ` (${code})` : ""}`);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

function sanitizeErrorText(text: string): string {
  return text.replace(/gsk_[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 180);
}

async function readGroqError(response: Response): Promise<GroqHttpError> {
  try {
    const json = (await response.json()) as {
      error?: { code?: string; message?: string };
    };
    const code = typeof json.error?.code === "string" ? json.error.code : undefined;
    const detail =
      typeof json.error?.message === "string"
        ? sanitizeErrorText(json.error.message)
        : undefined;
    return new GroqHttpError(response.status, code, detail);
  } catch {
    return new GroqHttpError(response.status);
  }
}

function safeMessage(err: unknown): string {
  if (err instanceof GroqHttpError) {
    console.error("Groq API error", err.status, err.code ?? "", err.detail ?? "");
    if (err.status === 401 || err.status === 403)
      return "The Groq API key was rejected. The checks above still ran — please verify GROQ_API_KEY.";
    if (err.status === 429) return "The assistant is busy right now. Please try again in a moment.";
    if (err.code === "model_decommissioned" || err.code === "model_not_found")
      return "The configured Groq model is unavailable. The checks above still ran — update GROQ_MODEL or clear it to use the default.";
  } else console.error(err);
  return "The assistant could not reply. The checks above still ran — please try again.";
}

type GroqStreamChunk = {
  choices?: Array<{
    delta?: {
      content?: string | null;
    };
  }>;
};

async function requestGroqStream(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  signal?: AbortSignal,
): Promise<Response> {
  const payload: Record<string, unknown> = {
    model,
    stream: true,
    temperature: 0.3,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };
  if (model.startsWith("openai/gpt-oss")) {
    payload["reasoning_effort"] = "low";
  }

  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    ...(signal ? { signal } : {}),
  });

  if (!response.ok || !response.body) {
    throw await readGroqError(response);
  }
  return response;
}

/** Runs rule-based + live DNS/threat checks, then streams the Groq AI explanation as NDJSON lines. */
export function chatStream(
  mode: Mode,
  messages: ChatTurn[],
  signal?: AbortSignal,
  responseStyle: "concise" | "detailed" = "concise",
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const last = messages[messages.length - 1];
  const baseChecks = last ? runChecks(last.content, mode) : [];

  let reader: ReadableStreamDefaultReader<string> | undefined;
  let cancelled = false;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: ChatStreamLine) => {
        if (cancelled) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          cancelled = true;
        }
      };
      const finish = () => {
        if (cancelled) return;
        cancelled = true;
        try {
          controller.close();
        } catch {
          // stream already closed or cancelled
        }
      };

      const checks = await enrichChecksLive(baseChecks);
      send({ type: "checks", checks });

      const apiKey = process.env["GROQ_API_KEY"]?.trim();
      if (!apiKey) {
        send({
          type: "error",
          message:
            "GROQ_API_KEY is not configured on the server. The checks above still ran — add your Groq API key to enable AI explanations.",
        });
        finish();
        return;
      }

      const configuredModel = process.env["GROQ_MODEL"]?.trim() || DEFAULT_GROQ_MODEL;
      const systemPrompt = instructions(mode, checks, responseStyle);

      try {
        let response: Response;
        try {
          response = await requestGroqStream(apiKey, configuredModel, systemPrompt, messages, signal);
        } catch (err) {
          const modelUnavailable =
            err instanceof GroqHttpError &&
            (err.status === 400 || err.status === 404) &&
            (err.code === "model_decommissioned" || err.code === "model_not_found");
          if (modelUnavailable && configuredModel !== FALLBACK_GROQ_MODEL) {
            console.warn(`Groq model "${configuredModel}" unavailable; falling back to "${FALLBACK_GROQ_MODEL}"`);
            response = await requestGroqStream(apiKey, FALLBACK_GROQ_MODEL, systemPrompt, messages, signal);
          } else {
            throw err;
          }
        }

        if (!response.body) {
          throw new GroqHttpError(response.status);
        }

        reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith(":") || !line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") {
              send({ type: "done" });
              finish();
              return;
            }
            let chunk: GroqStreamChunk;
            try {
              chunk = JSON.parse(payload) as GroqStreamChunk;
            } catch {
              continue;
            }
            const delta = chunk.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta.length > 0) {
              send({ type: "delta", text: delta });
            }
          }
        }

        send({ type: "done" });
      } catch (err) {
        const isAbort =
          (err instanceof DOMException || err instanceof Error) && err.name === "AbortError";
        if (!isAbort && !cancelled) {
          send({ type: "error", message: safeMessage(err) });
        }
      }
      finish();
    },
    cancel() {
      cancelled = true;
      void reader?.cancel();
    },
  });
}
