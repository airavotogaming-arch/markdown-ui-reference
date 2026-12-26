// Rule-based detection and risk scoring. Pure functions, safe on client and server.
// The AI only explains these results; it never decides them.
import {
  DEMO_TODAY,
  demoCompany,
  demoExposureRecords,
  demoSuspiciousEmail,
  demoSuspiciousUrl,
  type ExposureRecord,
  type Privilege,
} from "./demo-data";

export type Mode = "personal" | "business";
export type RiskLevel = "Low" | "Medium" | "High" | "Critical";
/** confirmed = matched a record; potential = warning signs only; none = nothing found in what was checked. */
export type Evidence = "confirmed" | "potential" | "none";
export type Signal = { label: string; detail: string; weight: number };

export type Check = {
  id: string;
  kind: "link" | "message" | "exposure";
  title: string;
  target: string;
  score: number;
  level: RiskLevel;
  evidence: Evidence;
  signals: Signal[];
  source: string;
  actions: string[];
  demo: boolean;
  duplicates: number;
};

/** Prototype thresholds: 0–29 Low, 30–49 Medium, 50–74 High, 75–100 Critical. */
export function riskLevel(score: number): RiskLevel {
  if (score >= 75) return "Critical";
  if (score >= 50) return "High";
  if (score >= 30) return "Medium";
  return "Low";
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const sum = (signals: Signal[]) => clamp(signals.reduce((t, s) => t + s.weight, 0));

const TWO_PART_SUFFIXES = new Set([
  "co.in", "co.uk", "com.au", "org.in", "net.in", "gov.in", "ac.in", "bank.in", "fin.in",
]);
const RISKY_TLDS = new Set(["xyz", "top", "tk", "ml", "ga", "cf", "gq", "click", "link", "icu", "buzz", "rest", "zip", "mov"]);
const COMMON_TLDS = new Set([
  "com", "in", "org", "net", "io", "co", "ai", "app", "dev", "info", "biz", "uk", "us", "edu", "gov",
  "online", "site", "shop", "live", "club", "me", "ru", "cn", ...RISKY_TLDS,
]);
const SHORTENERS = new Set(["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "ow.ly"]);
const BRANDS = [
  "paytm", "phonepe", "gpay", "google", "sbi", "hdfc", "icici", "axis", "amazon", "flipkart",
  "paypal", "microsoft", "apple", "netflix", "whatsapp", "instagram", "facebook", "irctc", "aadhaar", "uidai",
];
const LURE_WORDS = ["login", "signin", "verify", "kyc", "update", "secure", "account", "wallet", "reward", "bonus", "refund", "password"];

export function registeredDomain(host: string): string {
  const parts = host.toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  return TWO_PART_SUFFIXES.has(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row.push(Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost));
    }
    prev = row;
  }
  return prev[b.length] ?? 0;
}

const NO_FEED = "CyberSathi rule-based checks (no live threat-intelligence feed is connected yet)";

export function analyzeUrl(raw: string, mode: Mode = "personal"): Check {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  const signals: Signal[] = [];
  let host = raw;
  try {
    const url = new URL(withScheme);
    host = url.hostname.toLowerCase();
    const domain = registeredDomain(host);
    const name = domain.split(".")[0] ?? "";
    const tld = host.split(".").pop() ?? "";
    const pathText = `${url.pathname}${url.search}`.toLowerCase();

    if (/^https?:\/\//i.test(raw) && url.protocol === "http:")
      signals.push({ label: "No secure connection", detail: "The link uses http, so anything typed there is not encrypted.", weight: 15 });
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host))
      signals.push({ label: "Number address", detail: "The link points to a raw IP address instead of a named website.", weight: 30 });
    if (host.includes("xn--"))
      signals.push({ label: "Look-alike characters", detail: "The address uses special characters that can imitate real letters.", weight: 30 });
    if (url.username || raw.includes("@"))
      signals.push({ label: "Hidden destination", detail: "The link contains an @ sign, which can hide the real website.", weight: 25 });
    if (RISKY_TLDS.has(tld))
      signals.push({ label: "Unusual ending", detail: `Addresses ending in .${tld} are often used for throwaway scam sites.`, weight: 20 });
    if (SHORTENERS.has(domain))
      signals.push({ label: "Shortened link", detail: "A link shortener hides where the link really goes.", weight: 15 });
    if (host.split(".").length >= 5)
      signals.push({ label: "Many sub-parts", detail: "The address has an unusually long chain of sub-domains.", weight: 10 });
    if ((host.match(/-/g) ?? []).length >= 2)
      signals.push({ label: "Many hyphens", detail: "Scam sites often join words with hyphens to look official.", weight: 10 });

    const brand = BRANDS.find((b) => host.includes(b) && name !== b);
    if (brand)
      signals.push({ label: "Brand name misuse", detail: `The address mentions "${brand}" but is not ${brand}'s own website.`, weight: 30 });

    const lures = LURE_WORDS.filter((w) => host.includes(w) || pathText.includes(w));
    if (lures.length > 0)
      signals.push({ label: "Pressure words", detail: `Contains words such as "${lures.slice(0, 3).join('", "')}" that scams use to ask for details.`, weight: Math.min(20, 8 * lures.length) });

    if (mode === "business" && !demoCompany.domains.includes(domain)) {
      const lookalike = demoCompany.domains.find((d) => {
        const own = d.split(".")[0] ?? "";
        return host.includes(own) || editDistance(name, own) <= 2;
      });
      if (lookalike)
        signals.push({ label: "Possible impersonation", detail: `The address resembles your registered domain ${lookalike} but is not one of your domains.`, weight: 35 });
    }
  } catch {
    signals.push({ label: "Not a valid link", detail: "The address could not be read as a web link.", weight: 20 });
  }

  const score = sum(signals);
  return {
    id: `link:${host}`,
    kind: "link",
    title: "Link check",
    target: host,
    score,
    level: riskLevel(score),
    evidence: signals.length > 0 ? "potential" : "none",
    signals,
    source: NO_FEED,
    actions:
      signals.length > 0
        ? ["Do not open the link or enter any details.", "Reach the organisation through its official app or a bookmark instead.", "Report the link and block the sender."]
        : ["Still check the address carefully before entering passwords or payment details."],
    demo: false,
    duplicates: 0,
  };
}

const MESSAGE_RULES: { test: RegExp; signal: Signal }[] = [
  { test: /\b(urgent|immediately|within \d+ ?(hours?|hrs?|minutes?)|today|last chance|final notice|act now)\b/i, signal: { label: "Urgency", detail: "It pushes you to act fast, leaving no time to think.", weight: 15 } },
  { test: /\b(suspend|suspended|blocked|deactivat|expire|expires|locked|terminated)/i, signal: { label: "Threat of losing access", detail: "It warns that an account will be blocked or suspended.", weight: 15 } },
  { test: /\b(otp|password|pin|cvv|card number|net ?banking|kyc|aadhaar|pan card)\b/i, signal: { label: "Asks for secrets", detail: "It mentions passwords, OTPs, card or identity details.", weight: 20 } },
  { test: /\b(verify|confirm|update|validate) (your )?(account|details|identity|kyc|mailbox)/i, signal: { label: "Asks you to verify", detail: "Genuine services rarely ask you to verify through a link in a message.", weight: 15 } },
  { test: /\b(won|winner|lottery|prize|reward|cashback|gift card|free gift|refund of)\b/i, signal: { label: "Too good to be true", detail: "It promises money, prizes or refunds.", weight: 15 } },
  { test: /\b(dear (user|customer|member|sir|madam)|valued customer)\b/i, signal: { label: "Generic greeting", detail: "It does not address you by name.", weight: 8 } },
];

export function looksLikeMessage(text: string): boolean {
  if (/^\s*(from|subject):/im.test(text)) return true;
  return text.length >= 60 && MESSAGE_RULES.filter((r) => r.test.test(text)).length >= 2;
}

export function analyzeMessage(text: string, mode: Mode = "personal"): Check {
  const signals = MESSAGE_RULES.filter((r) => r.test.test(text)).map((r) => r.signal);
  const { urls } = extractIndicators(text);
  const worstLink = urls.map((u) => analyzeUrl(u, mode)).sort((a, b) => b.score - a.score)[0];
  if (worstLink && worstLink.score >= 30)
    signals.push({ label: "Risky link inside", detail: `It contains a link (${worstLink.target}) that shows warning signs.`, weight: 25 });

  const sender = /^\s*from:.*?<?([\w.+-]+@[\w.-]+\.[a-z]{2,})>?/im.exec(text)?.[1]?.toLowerCase();
  if (sender) {
    const senderDomain = registeredDomain(sender.split("@")[1] ?? "");
    if (mode === "business" && !demoCompany.domains.includes(senderDomain) && /demotech/i.test(text))
      signals.push({ label: "Sender is not your company", detail: `It claims to be from your company but was sent from ${senderDomain}.`, weight: 25 });
  }

  const score = sum(signals);
  return {
    id: `message:${text.length}:${text.slice(0, 24)}`,
    kind: "message",
    title: "Message check",
    target: /^\s*subject:\s*(.+)$/im.exec(text)?.[1]?.trim() ?? `${text.trim().slice(0, 48)}…`,
    score,
    level: riskLevel(score),
    evidence: signals.length > 0 ? "potential" : "none",
    signals,
    source: "CyberSathi rule-based message checks (sender authentication such as SPF, DKIM and DMARC was not checked)",
    actions:
      signals.length > 0
        ? ["Do not click links or reply.", "Keep the message as evidence and report it.", "Block the sender or domain."]
        : ["If you are unsure, contact the sender through a channel you already trust."],
    demo: false,
    duplicates: 0,
  };
}

export function extractIndicators(text: string): { urls: string[]; emails: string[] } {
  const emails = [...new Set((text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).map((e) => e.toLowerCase()))];
  const withoutEmails = text.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, " ");
  const urls = new Set<string>();
  for (const m of withoutEmails.match(/\bhttps?:\/\/[^\s<>"')\]]+/gi) ?? []) urls.add(m.replace(/[.,;:!?]+$/, ""));
  const rest = withoutEmails.replace(/\bhttps?:\/\/[^\s<>"')\]]+/gi, " ");
  for (const m of rest.match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"')\]]*)?/gi) ?? []) {
    const host = (m.split("/")[0] ?? "").toLowerCase();
    if (COMMON_TLDS.has(host.split(".").pop() ?? "")) urls.add(m.replace(/[.,;:!?]+$/, ""));
  }
  return { urls: [...urls].slice(0, 3), emails: emails.slice(0, 3) };
}

export function privilegeOf(email: string): Privilege {
  const lower = email.toLowerCase();
  if (demoCompany.admins.includes(lower)) return "admin";
  return demoCompany.domains.includes(lower.split("@")[1] ?? "") ? "employee" : "unknown";
}

/** Same email in the same breach is one finding, however many feeds report it. */
export function dedupeRecords(records: ExposureRecord[]): { record: ExposureRecord; duplicates: ExposureRecord[] }[] {
  const groups = new Map<string, { record: ExposureRecord; duplicates: ExposureRecord[] }>();
  for (const r of records) {
    const key = `${r.email.toLowerCase()}|${r.breach}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { record: r, duplicates: [] });
    else if (r.reliability > g.record.reliability) {
      g.duplicates.push(g.record);
      g.record = r;
    } else g.duplicates.push(r);
  }
  return [...groups.values()];
}

export function scoreExposure(record: ExposureRecord, privilege: Privilege, today = DEMO_TODAY): Signal[] {
  const days = (Date.parse(today) - Date.parse(record.date)) / 86_400_000;
  const signals: Signal[] = [{ label: "Appears in an exposure record", detail: `Found in "${record.breach}" (${record.feed}).`, weight: 35 }];
  if (record.dataTypes.some((t) => /password|token|key/i.test(t)))
    signals.push({ label: "Sign-in data included", detail: `The record includes: ${record.dataTypes.join(", ")}.`, weight: 20 });
  if (privilege === "admin") signals.push({ label: "Administrator account", detail: "This account has high privileges, so misuse would do more damage.", weight: 25 });
  if (privilege === "employee") signals.push({ label: "Company account", detail: "This is a registered employee account.", weight: 10 });
  if (days <= 30) signals.push({ label: "Recent", detail: "First seen within the last 30 days.", weight: 10 });
  else if (days <= 180) signals.push({ label: "Fairly recent", detail: "First seen within the last 6 months.", weight: 5 });
  // Less reliable feeds scale the whole score down.
  const factor = 0.6 + 0.4 * record.reliability;
  return signals.map((s) => ({ ...s, weight: s.weight * factor }));
}

export function checkExposure(email: string, mode: Mode = "personal", records = demoExposureRecords): Check[] {
  const privilege = mode === "business" ? privilegeOf(email) : "unknown";
  const groups = dedupeRecords(records.filter((r) => r.email.toLowerCase() === email.toLowerCase()));
  const source = "Synthetic demonstration exposure records (no live breach service is connected yet)";
  if (groups.length === 0)
    return [{
      id: `exposure:${email}`, kind: "exposure", title: "Exposure check", target: email, score: 0, level: "Low",
      evidence: "none", signals: [], source,
      actions: ["Use a unique password and turn on two-step sign-in anyway."], demo: true, duplicates: 0,
    }];
  return groups.map(({ record, duplicates }) => {
    const signals = scoreExposure(record, privilege);
    const score = sum(signals);
    return {
      id: `exposure:${email}:${record.breach}`, kind: "exposure" as const, title: "Exposure check", target: email,
      score, level: riskLevel(score), evidence: "confirmed" as const,
      signals: signals.map((s) => ({ ...s, weight: Math.round(s.weight) })), source,
      actions:
        privilege === "admin"
          ? ["Rotate this administrator's credentials first.", "Review privileged access and recent sign-ins.", "End active sessions where appropriate."]
          : ["Change the password for this account.", "Check whether the same password is used elsewhere.", "Review recent sign-in activity."],
      demo: true, duplicates: duplicates.length,
    };
  });
}

/** Runs every rule-based check that applies to a piece of user text. */
export function runChecks(text: string, mode: Mode): Check[] {
  const { urls, emails } = extractIndicators(text);
  const checks: Check[] = [];
  if (looksLikeMessage(text)) checks.push(analyzeMessage(text, mode));
  for (const u of urls) checks.push(analyzeUrl(u, mode));
  const senderLine = /^\s*from:.*$/im.exec(text)?.[0]?.toLowerCase() ?? "";
  for (const e of emails) if (!senderLine.includes(e)) checks.push(...checkExposure(e, mode));
  return checks;
}

export type IncidentStatus = "New" | "Under Investigation" | "Action Required" | "Containment in Progress" | "Resolved";
export const INCIDENT_STATUSES: IncidentStatus[] = ["New", "Under Investigation", "Action Required", "Containment in Progress", "Resolved"];
export type Incident = { id: string; asset: string; check: Check };

/** Demo incidents for DemoTech, produced by the same engine from synthetic records. */
export function buildDemoIncidents(): Incident[] {
  const companyRecords = demoExposureRecords.filter((r) => privilegeOf(r.email) !== "unknown");
  const emails = [...new Set(companyRecords.map((r) => r.email))];
  const exposures = emails.flatMap((e) => checkExposure(e, "business"));
  const assetFor = (c: Check) =>
    c.kind === "exposure" ? (privilegeOf(c.target) === "admin" ? "Administrator accounts" : "Employee email accounts") : c.kind === "message" ? "Employee email accounts" : "Company website";
  return [...exposures, analyzeMessage(demoSuspiciousEmail, "business"), analyzeUrl(demoSuspiciousUrl, "business")]
    .sort((a, b) => b.score - a.score)
    .map((check, i) => ({ id: `INC-${String(i + 1).padStart(3, "0")}`, asset: assetFor(check), check }));
}
