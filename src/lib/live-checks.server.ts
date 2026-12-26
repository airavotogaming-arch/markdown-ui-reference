// Server-only live checks using free-tier public sources (zero API key required):
// - Live DNS (A/AAAA + MX/SPF/DMARC)
// - XposedOrNot Breach Analytics (public data breaches, exposed data types, password risk, pastes)
// - OpenPhish community feed (active phishing URLs/hosts, cached 15 minutes in memory)
// - urlscan.io public scan index (domain age, TLS issuer, hosting ASN, country)
// Plus optional free-tier API keys: VIRUSTOTAL_API_KEY, GOOGLE_SAFE_BROWSING_API_KEY.
// Optional paid key if supplied later: HIBP_API_KEY.
//
// Pure rule-based verdicts remain in src/lib/detection.ts. This module never fetches
// user-supplied URLs directly, avoiding SSRF.
import { resolve4, resolve6, resolveMx, resolveTxt } from "node:dns/promises";
import { riskLevel, type Check, type Signal } from "./detection";

const DNS_TIMEOUT_MS = 2500;
const API_TIMEOUT_MS = 4500;
const OPENPHISH_CACHE_TTL_MS = 15 * 60 * 1000;

const SAFE_BROWSING_URL = "https://safebrowsing.googleapis.com/v4/threatMatches:find";
const VIRUSTOTAL_URL_BASE = "https://www.virustotal.com/api/v3/urls/";
const XPOSEDORNOT_ANALYTICS_URL = "https://api.xposedornot.com/v1/breach-analytics?email=";
const XPOSEDORNOT_SIMPLE_URL = "https://api.xposedornot.com/v1/check-email/";
const HIBP_URL_BASE = "https://haveibeenpwned.com/api/v3/breachedaccount/";
const OPENPHISH_FEED_URL = "https://openphish.com/feed.txt";
const URLSCAN_SEARCH_URL = "https://urlscan.io/api/v1/search/";

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".arpa", ".home", ".lan"];
const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i;

function isSafePublicHostname(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/\.$/, "");
  if (!HOSTNAME_RE.test(clean)) return false;
  if (clean === "localhost") return false;
  if (BLOCKED_HOST_SUFFIXES.some((s) => clean.endsWith(s))) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(clean)) return false;
  return true;
}

function isSafeEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (clean.length > 254 || !EMAIL_RE.test(clean)) return false;
  const domain = clean.split("@")[1] ?? "";
  return isSafePublicHostname(domain);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  ms = API_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function checkDomainDns(host: string): Promise<{
  resolved: boolean | null;
  recordsCount: number;
}> {
  if (!isSafePublicHostname(host)) return { resolved: null, recordsCount: 0 };

  const [v4, v6] = await Promise.all([
    withTimeout(resolve4(host), DNS_TIMEOUT_MS),
    withTimeout(resolve6(host), DNS_TIMEOUT_MS),
  ]);

  if (v4 === null && v6 === null) {
    try {
      await Promise.race([
        resolve4(host),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("TIMEOUT")), DNS_TIMEOUT_MS),
        ),
      ]);
      return { resolved: true, recordsCount: 1 };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "ENOTFOUND" || code === "ENODATA") {
        return { resolved: false, recordsCount: 0 };
      }
      return { resolved: null, recordsCount: 0 };
    }
  }

  const count = (v4?.length ?? 0) + (v6?.length ?? 0);
  return { resolved: count > 0, recordsCount: count };
}

async function checkMailDomainDns(domain: string): Promise<{
  hasMx: boolean | null;
  hasSpf: boolean | null;
  hasDmarc: boolean | null;
}> {
  if (!isSafePublicHostname(domain)) {
    return { hasMx: null, hasSpf: null, hasDmarc: null };
  }

  const [mx, txt, dmarcTxt] = await Promise.all([
    withTimeout(resolveMx(domain), DNS_TIMEOUT_MS),
    withTimeout(resolveTxt(domain), DNS_TIMEOUT_MS),
    withTimeout(resolveTxt(`_dmarc.${domain}`), DNS_TIMEOUT_MS),
  ]);

  const spfFound = txt
    ? txt.some((parts) => parts.join("").toLowerCase().includes("v=spf1"))
    : null;
  const dmarcFound = dmarcTxt
    ? dmarcTxt.some((parts) => parts.join("").toLowerCase().includes("v=dmarc1"))
    : null;

  return {
    hasMx: mx ? mx.length > 0 : null,
    hasSpf: spfFound,
    hasDmarc: dmarcFound,
  };
}

// --- OpenPhish community feed (free, no key, cached 15 min) ---
let openPhishCache: { expiresAt: number; hosts: Set<string> } | null = null;
let openPhishInFlight: Promise<Set<string> | null> | null = null;

async function getOpenPhishHosts(): Promise<Set<string> | null> {
  const now = Date.now();
  if (openPhishCache && openPhishCache.expiresAt > now) {
    return openPhishCache.hosts;
  }
  if (openPhishInFlight) return openPhishInFlight;

  openPhishInFlight = (async () => {
    try {
      const res = await fetchWithTimeout(OPENPHISH_FEED_URL, {
        headers: { "User-Agent": "CyberSathi-AI" },
        redirect: "follow",
      });
      if (!res.ok) return null;
      const text = await res.text();
      const hosts = new Set<string>();
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = new URL(trimmed);
          const h = parsed.hostname.toLowerCase();
          if (h) hosts.add(h);
        } catch {
          // ignore malformed feed lines
        }
      }
      if (hosts.size === 0) return null;
      openPhishCache = { expiresAt: Date.now() + OPENPHISH_CACHE_TTL_MS, hosts };
      return hosts;
    } catch {
      return null;
    } finally {
      openPhishInFlight = null;
    }
  })();

  return openPhishInFlight;
}

async function checkOpenPhish(host: string): Promise<boolean | null> {
  const hosts = await getOpenPhishHosts();
  if (!hosts) return null;
  return hosts.has(host.toLowerCase());
}

// --- urlscan.io public scan search (free, no key) ---
type UrlscanResponse = {
  results?: Array<{
    page?: {
      title?: string;
      country?: string;
      asnname?: string;
      tlsIssuer?: string;
      domainAgeDays?: number;
      apexDomainAgeDays?: number;
      umbrellaRank?: number;
    };
    labels?: string[];
  }>;
};

type UrlscanSummary = {
  title?: string;
  country?: string;
  asnname?: string;
  tlsIssuer?: string;
  domainAgeDays?: number;
  umbrellaRank?: number;
  flaggedLabels: string[];
};

async function checkUrlscan(host: string): Promise<UrlscanSummary | null> {
  if (!isSafePublicHostname(host)) return null;
  try {
    const query = encodeURIComponent(`domain:${host}`);
    const res = await fetchWithTimeout(`${URLSCAN_SEARCH_URL}?q=${query}&size=3`, {
      headers: { Accept: "application/json", "User-Agent": "CyberSathi-AI" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as UrlscanResponse;
    const first = data.results?.[0];
    if (!first?.page) return null;
    const p = first.page;
    const allLabels = (data.results ?? []).flatMap((r) =>
      Array.isArray(r.labels) ? r.labels : [],
    );
    const flaggedLabels = [
      ...new Set(
        allLabels.filter((l) => /phish|malicious|scam|malware|suspicious/i.test(l)),
      ),
    ];
    const age =
      typeof p.domainAgeDays === "number"
        ? p.domainAgeDays
        : typeof p.apexDomainAgeDays === "number"
          ? p.apexDomainAgeDays
          : undefined;

    return {
      ...(typeof p.title === "string" && p.title.trim() ? { title: p.title.trim().slice(0, 80) } : {}),
      ...(typeof p.country === "string" && p.country.trim() ? { country: p.country.trim() } : {}),
      ...(typeof p.asnname === "string" && p.asnname.trim() ? { asnname: p.asnname.trim().slice(0, 80) } : {}),
      ...(typeof p.tlsIssuer === "string" && p.tlsIssuer.trim() ? { tlsIssuer: p.tlsIssuer.trim().slice(0, 60) } : {}),
      ...(age !== undefined ? { domainAgeDays: age } : {}),
      ...(typeof p.umbrellaRank === "number" ? { umbrellaRank: p.umbrellaRank } : {}),
      flaggedLabels,
    };
  } catch {
    return null;
  }
}

// --- Breach exposure checks (XposedOrNot free analytics + optional HIBP) ---
type BreachCheckResult = {
  source: string;
  status: "hit" | "clean" | "unavailable";
  breaches: string[];
  exposedDataTypes: string[];
  plainTextCount: number;
  easyToCrackCount: number;
  pasteCount: number;
  latestYear: string | undefined;
  providerRiskScore: number | undefined;
};

type XposedAnalyticsResponse = {
  BreachesSummary?: { site?: string } | null;
  ExposedBreaches?: {
    breaches_details?: Array<{
      breach?: string;
      xposed_data?: string;
      xposed_date?: string;
    }>;
  } | null;
  BreachMetrics?: {
    passwords_strength?: Array<{
      PlainText?: number;
      EasyToCrack?: number;
    }>;
    risk?: Array<{
      risk_score?: number;
    }>;
  } | null;
  PastesSummary?: { cnt?: number } | null;
};

async function checkXposedOrNotSimple(email: string): Promise<BreachCheckResult> {
  try {
    const res = await fetchWithTimeout(`${XPOSEDORNOT_SIMPLE_URL}${encodeURIComponent(email)}`, {
      headers: { Accept: "application/json", "User-Agent": "CyberSathi-AI" },
    });
    if (res.status === 404) {
      return {
        source: "XposedOrNot",
        status: "clean",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }
    if (!res.ok) {
      return {
        source: "XposedOrNot",
        status: "unavailable",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }
    const data = (await res.json()) as { breaches?: string[][] | string[]; Error?: string };
    if (typeof data.Error === "string" && data.Error.toLowerCase().includes("not found")) {
      return {
        source: "XposedOrNot",
        status: "clean",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }
    const raw = data.breaches;
    const flattened = Array.isArray(raw)
      ? raw
          .flatMap((entry) => (Array.isArray(entry) ? entry : [entry]))
          .filter((v): v is string => typeof v === "string" && v.length > 0)
      : [];
    const unique = [...new Set(flattened)];
    return {
      source: "XposedOrNot",
      status: unique.length > 0 ? "hit" : "clean",
      breaches: unique,
      exposedDataTypes: [],
      plainTextCount: 0,
      easyToCrackCount: 0,
      pasteCount: 0,
      latestYear: undefined,
      providerRiskScore: undefined,
    };
  } catch {
    return {
      source: "XposedOrNot",
      status: "unavailable",
      breaches: [],
      exposedDataTypes: [],
      plainTextCount: 0,
      easyToCrackCount: 0,
      pasteCount: 0,
      latestYear: undefined,
      providerRiskScore: undefined,
    };
  }
}

async function checkXposedOrNotAnalytics(email: string): Promise<BreachCheckResult> {
  try {
    const res = await fetchWithTimeout(
      `${XPOSEDORNOT_ANALYTICS_URL}${encodeURIComponent(email)}`,
      { headers: { Accept: "application/json", "User-Agent": "CyberSathi-AI" } },
    );
    if (res.status === 404) {
      return {
        source: "XposedOrNot",
        status: "clean",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }
    if (!res.ok) {
      return checkXposedOrNotSimple(email);
    }
    const data = (await res.json()) as XposedAnalyticsResponse;
    const details = data.ExposedBreaches?.breaches_details ?? [];
    const siteList =
      typeof data.BreachesSummary?.site === "string" && data.BreachesSummary.site.trim()
        ? data.BreachesSummary.site
            .split(";")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const breaches = [
      ...new Set([
        ...details.map((d) => d.breach?.trim() ?? "").filter(Boolean),
        ...siteList,
      ]),
    ];
    const pasteCount =
      typeof data.PastesSummary?.cnt === "number" ? data.PastesSummary.cnt : 0;

    if (breaches.length === 0 && pasteCount === 0) {
      return {
        source: "XposedOrNot",
        status: "clean",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }

    const dataTypeSet = new Set<string>();
    let latestYear: string | undefined;
    for (const d of details) {
      if (typeof d.xposed_data === "string") {
        for (const t of d.xposed_data.split(";")) {
          const clean = t.trim();
          if (clean) dataTypeSet.add(clean);
        }
      }
      if (typeof d.xposed_date === "string" && /^\d{4}$/.test(d.xposed_date.trim())) {
        const y = d.xposed_date.trim();
        if (!latestYear || y > latestYear) latestYear = y;
      }
    }
    const pw = data.BreachMetrics?.passwords_strength?.[0];
    const riskScore = data.BreachMetrics?.risk?.[0]?.risk_score;

    return {
      source: "XposedOrNot",
      status: "hit",
      breaches,
      exposedDataTypes: [...dataTypeSet],
      plainTextCount: typeof pw?.PlainText === "number" ? pw.PlainText : 0,
      easyToCrackCount: typeof pw?.EasyToCrack === "number" ? pw.EasyToCrack : 0,
      pasteCount,
      latestYear,
      providerRiskScore: typeof riskScore === "number" ? riskScore : undefined,
    };
  } catch {
    return checkXposedOrNotSimple(email);
  }
}

type HibpBreach = { Name?: string };

async function checkHaveIBeenPwned(email: string, apiKey: string): Promise<BreachCheckResult> {
  try {
    const res = await fetchWithTimeout(
      `${HIBP_URL_BASE}${encodeURIComponent(email)}?truncateResponse=true`,
      {
        headers: {
          "hibp-api-key": apiKey,
          Accept: "application/json",
          "User-Agent": "CyberSathi-AI",
        },
      },
    );
    if (res.status === 404) {
      return {
        source: "Have I Been Pwned",
        status: "clean",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }
    if (!res.ok) {
      return {
        source: "Have I Been Pwned",
        status: "unavailable",
        breaches: [],
        exposedDataTypes: [],
        plainTextCount: 0,
        easyToCrackCount: 0,
        pasteCount: 0,
        latestYear: undefined,
        providerRiskScore: undefined,
      };
    }
    const data = (await res.json()) as HibpBreach[];
    const names = Array.isArray(data)
      ? data.map((b) => b.Name).filter((n): n is string => typeof n === "string" && n.length > 0)
      : [];
    return {
      source: "Have I Been Pwned",
      status: names.length > 0 ? "hit" : "clean",
      breaches: [...new Set(names)],
      exposedDataTypes: [],
      plainTextCount: 0,
      easyToCrackCount: 0,
      pasteCount: 0,
      latestYear: undefined,
      providerRiskScore: undefined,
    };
  } catch {
    return {
      source: "Have I Been Pwned",
      status: "unavailable",
      breaches: [],
      exposedDataTypes: [],
      plainTextCount: 0,
      easyToCrackCount: 0,
      pasteCount: 0,
      latestYear: undefined,
      providerRiskScore: undefined,
    };
  }
}

// --- Optional free-tier API key feeds ---
type SafeBrowsingResponse = {
  matches?: Array<{ threatType?: string }>;
};

async function checkGoogleSafeBrowsing(
  urlToCheck: string,
  apiKey: string,
): Promise<{ hit: boolean; threatTypes: string[] } | null> {
  try {
    const res = await fetchWithTimeout(`${SAFE_BROWSING_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client: { clientId: "cybersathi-ai", clientVersion: "1.0.0" },
        threatInfo: {
          threatTypes: [
            "MALWARE",
            "SOCIAL_ENGINEERING",
            "UNWANTED_SOFTWARE",
            "POTENTIALLY_HARMFUL_APPLICATION",
          ],
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: [{ url: urlToCheck }],
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as SafeBrowsingResponse;
    const threatTypes = [
      ...new Set(
        (data.matches ?? []).map((m) => m.threatType ?? "THREAT").filter(Boolean),
      ),
    ];
    return { hit: threatTypes.length > 0, threatTypes };
  } catch {
    return null;
  }
}

type VirusTotalUrlResponse = {
  data?: {
    attributes?: {
      last_analysis_stats?: {
        malicious?: number;
        suspicious?: number;
      };
    };
  };
};

async function checkVirusTotalUrl(
  urlToCheck: string,
  apiKey: string,
): Promise<{ malicious: number; suspicious: number } | null> {
  try {
    const urlId = Buffer.from(urlToCheck).toString("base64url");
    const res = await fetchWithTimeout(`${VIRUSTOTAL_URL_BASE}${encodeURIComponent(urlId)}`, {
      headers: { "x-apikey": apiKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as VirusTotalUrlResponse;
    const stats = data.data?.attributes?.last_analysis_stats;
    if (!stats) return null;
    return {
      malicious: stats.malicious ?? 0,
      suspicious: stats.suspicious ?? 0,
    };
  } catch {
    return null;
  }
}

function recalculate(check: Check, extraSignals: Signal[], sources: string[], confirmHit = false): Check {
  if (extraSignals.length === 0 && sources.length === 0) return check;
  const signals = [...check.signals, ...extraSignals];
  const score = Math.max(0, Math.min(100, Math.round(signals.reduce((t, s) => t + s.weight, 0))));
  const hasWeightedSignal = signals.some((s) => s.weight > 0);
  const evidence = confirmHit
    ? "confirmed"
    : check.evidence === "confirmed"
      ? "confirmed"
      : hasWeightedSignal
        ? "potential"
        : "none";
  const sourceSuffix = sources.length > 0 ? ` + ${sources.join(" + ")}` : "";
  const updatedSource = check.source.includes("no live threat-intelligence feed")
    ? `CyberSathi rule-based checks${sourceSuffix}`
    : `${check.source}${sourceSuffix}`;

  return {
    ...check,
    score,
    level: riskLevel(score),
    evidence,
    signals,
    source: updatedSource,
  };
}

export function getActiveLiveSources(): string[] {
  const active: string[] = [
    "live DNS",
    "XposedOrNot breach analytics",
    "OpenPhish community feed",
    "urlscan.io public scan index",
  ];
  if (process.env["VIRUSTOTAL_API_KEY"]?.trim()) active.push("VirusTotal");
  if (process.env["GOOGLE_SAFE_BROWSING_API_KEY"]?.trim()) active.push("Google Safe Browsing");
  if (process.env["HIBP_API_KEY"]?.trim()) active.push("Have I Been Pwned");
  return active;
}

function formatList(items: string[], max = 12): string {
  const shown = items.slice(0, max);
  const remaining = items.length - shown.length;
  return remaining > 0 ? `${shown.join(", ")}, and ${remaining} more` : shown.join(", ");
}

/** Enriches rule-based checks with free-tier live DNS, OpenPhish, urlscan.io, XposedOrNot, and optional API keys. */
export async function enrichChecksLive(checks: Check[]): Promise<Check[]> {
  if (checks.length === 0) return checks;

  const gsbKey = process.env["GOOGLE_SAFE_BROWSING_API_KEY"]?.trim();
  const vtKey = process.env["VIRUSTOTAL_API_KEY"]?.trim();
  const hibpKey = process.env["HIBP_API_KEY"]?.trim();
  const breachCache = new Map<string, Promise<BreachCheckResult[]>>();

  const getBreachesForEmail = (email: string): Promise<BreachCheckResult[]> => {
    const key = email.toLowerCase();
    const existing = breachCache.get(key);
    if (existing) return existing;
    const task = Promise.all([
      checkXposedOrNotAnalytics(key),
      hibpKey ? checkHaveIBeenPwned(key, hibpKey) : Promise.resolve(null),
    ]).then((list) => list.filter((x): x is BreachCheckResult => x !== null));
    breachCache.set(key, task);
    return task;
  };

  return Promise.all(
    checks.map(async (check) => {
      if (check.kind === "link" && isSafePublicHostname(check.target)) {
        const extraSignals: Signal[] = [];
        const sources: string[] = [];
        let confirmHit = false;
        const safeUrl = `https://${check.target}/`;

        const [dnsResult, openPhishHit, urlscanResult, gsbResult, vtResult] =
          await Promise.all([
            checkDomainDns(check.target),
            checkOpenPhish(check.target),
            checkUrlscan(check.target),
            gsbKey ? checkGoogleSafeBrowsing(safeUrl, gsbKey) : Promise.resolve(null),
            vtKey ? checkVirusTotalUrl(safeUrl, vtKey) : Promise.resolve(null),
          ]);

        if (dnsResult.resolved === true) {
          sources.push("live DNS");
          extraSignals.push({
            label: "Domain resolves",
            detail: `Live DNS found ${dnsResult.recordsCount} active IP record${dnsResult.recordsCount === 1 ? "" : "s"} for ${check.target}.`,
            weight: 0,
          });
        } else if (dnsResult.resolved === false) {
          sources.push("live DNS");
          extraSignals.push({
            label: "Domain does not resolve",
            detail: `Live DNS could not find active records for ${check.target}.`,
            weight: 0,
          });
        }

        if (openPhishHit !== null) {
          sources.push("OpenPhish");
          if (openPhishHit) {
            confirmHit = true;
            extraSignals.push({
              label: "Listed in active phishing feed",
              detail: `${check.target} currently appears in the OpenPhish community phishing feed.`,
              weight: 75,
            });
          }
        }

        if (urlscanResult) {
          sources.push("urlscan.io");
          const parts: string[] = [];
          if (urlscanResult.title) parts.push(`Title: "${urlscanResult.title}"`);
          if (urlscanResult.domainAgeDays !== undefined)
            parts.push(`Domain age: ${urlscanResult.domainAgeDays} days`);
          if (urlscanResult.tlsIssuer) parts.push(`TLS: ${urlscanResult.tlsIssuer}`);
          if (urlscanResult.asnname) parts.push(`Host: ${urlscanResult.asnname}`);
          if (urlscanResult.country) parts.push(`Country: ${urlscanResult.country}`);
          if (parts.length > 0) {
            extraSignals.push({
              label: "Public scan profile",
              detail: parts.join(" · "),
              weight: 0,
            });
          }
          if (urlscanResult.domainAgeDays !== undefined && urlscanResult.domainAgeDays < 30) {
            extraSignals.push({
              label: "Newly registered domain",
              detail: `This domain is only ${urlscanResult.domainAgeDays} days old — newly registered sites carry higher phishing risk.`,
              weight: 20,
            });
          }
          if (urlscanResult.flaggedLabels.length > 0) {
            extraSignals.push({
              label: "Flagged in community scans",
              detail: `urlscan.io labels include: ${urlscanResult.flaggedLabels.join(", ")}.`,
              weight: 45,
            });
          }
        }

        if (gsbResult) {
          sources.push("Google Safe Browsing");
          if (gsbResult.hit) {
            confirmHit = true;
            extraSignals.push({
              label: "Listed by Google Safe Browsing",
              detail: `Matched threat categories: ${gsbResult.threatTypes.join(", ")}.`,
              weight: 75,
            });
          }
        }

        if (vtResult) {
          sources.push("VirusTotal");
          if (vtResult.malicious > 0 || vtResult.suspicious > 0) {
            confirmHit = vtResult.malicious >= 2;
            extraSignals.push({
              label: "Flagged by VirusTotal",
              detail: `${vtResult.malicious} malicious and ${vtResult.suspicious} suspicious engine reports.`,
              weight: vtResult.malicious >= 2 ? 75 : 35,
            });
          }
        }

        return recalculate(check, extraSignals, sources, confirmHit);
      }

      if (check.kind === "exposure") {
        const email = check.target.trim().toLowerCase();
        const domain = email.split("@")[1] ?? "";
        const [mail, breachResults] = await Promise.all([
          isSafePublicHostname(domain)
            ? checkMailDomainDns(domain)
            : Promise.resolve({ hasMx: null, hasSpf: null, hasDmarc: null }),
          isSafeEmail(email) ? getBreachesForEmail(email) : Promise.resolve([]),
        ]);

        const mailSignal: Signal | null =
          mail.hasMx !== null || mail.hasSpf !== null || mail.hasDmarc !== null
            ? {
                label: "Domain mail security",
                detail: `Live DNS for ${domain}: ${[
                  mail.hasMx === true ? "MX active" : mail.hasMx === false ? "no MX" : "MX unknown",
                  mail.hasSpf === true ? "SPF set" : mail.hasSpf === false ? "no SPF" : "SPF unknown",
                  mail.hasDmarc === true ? "DMARC set" : mail.hasDmarc === false ? "no DMARC" : "DMARC unknown",
                ].join(", ")}.`,
                weight: 0,
              }
            : null;

        const checkedLiveSources = breachResults
          .filter((r) => r.status !== "unavailable")
          .map((r) => r.source);
        const hits = breachResults.filter((r) => r.status === "hit");
        const allBreaches = [...new Set(hits.flatMap((r) => r.breaches))];
        const dataTypes = [...new Set(hits.flatMap((r) => r.exposedDataTypes))];
        const plainTextCount = hits.reduce((n, r) => n + r.plainTextCount, 0);
        const easyToCrackCount = hits.reduce((n, r) => n + r.easyToCrackCount, 0);
        const pasteCount = hits.reduce((n, r) => n + r.pasteCount, 0);
        const latestYear = hits
          .map((r) => r.latestYear)
          .filter((y): y is string => Boolean(y))
          .sort()
          .pop();

        if (allBreaches.length > 0 || pasteCount > 0) {
          const liveSignals: Signal[] = [
            {
              label: "Found in known public breaches",
              detail: `${checkedLiveSources.join(" & ")} reported ${allBreaches.length} breach${allBreaches.length === 1 ? "" : "es"}${latestYear ? ` (latest: ${latestYear})` : ""} for ${email}.`,
              weight: 35,
            },
            ...(allBreaches.length >= 5
              ? [
                  {
                    label: "Multiple breaches",
                    detail: `Appears across ${allBreaches.length} separate known breach records.`,
                    weight: 20,
                  },
                ]
              : []),
            ...(plainTextCount > 0 || easyToCrackCount > 0
              ? [
                  {
                    label: "Password exposure risk",
                    detail: `Breach analytics flag ${plainTextCount} plain-text and ${easyToCrackCount} easy-to-crack password exposure${plainTextCount + easyToCrackCount === 1 ? "" : "s"}.`,
                    weight: plainTextCount > 0 ? 25 : 15,
                  },
                ]
              : []),
            ...(pasteCount > 0
              ? [
                  {
                    label: "Appears in public pastes",
                    detail: `Found in ${pasteCount} indexed public paste dump${pasteCount === 1 ? "" : "s"}.`,
                    weight: 10,
                  },
                ]
              : []),
            ...(dataTypes.length > 0
              ? [
                  {
                    label: "Exposed data types",
                    detail: formatList(dataTypes, 10),
                    weight: 0,
                  },
                ]
              : []),
            ...(allBreaches.length > 0
              ? [
                  {
                    label: "Breaches reported",
                    detail: formatList(allBreaches, 12),
                    weight: 0,
                  },
                ]
              : []),
            ...(mailSignal ? [mailSignal] : []),
          ];

          const score = Math.max(
            0,
            Math.min(100, Math.round(liveSignals.reduce((t, s) => t + s.weight, 0))),
          );

          return {
            ...check,
            score,
            level: riskLevel(score),
            evidence: "confirmed",
            signals: liveSignals,
            source: `${checkedLiveSources.join(" + ")}${mailSignal ? " + live mail DNS" : ""} (private dark-web forums are not scanned directly)`,
            actions: [
              "Change the password on affected accounts immediately and use a unique password for each.",
              "Turn on two-step verification (2FA) wherever available.",
              "Watch closely for phishing emails pretending to be from those services.",
            ],
            demo: false,
          };
        }

        if (checkedLiveSources.length > 0 && check.evidence === "none") {
          const liveSignals: Signal[] = [
            {
              label: "Public breach check completed",
              detail: `No known public breach matched ${email} in ${checkedLiveSources.join(" & ")}. Private dark-web forums and unindexed leaks are not covered.`,
              weight: 0,
            },
            ...(mailSignal ? [mailSignal] : []),
          ];
          return {
            ...check,
            score: 0,
            level: "Low",
            evidence: "none",
            signals: liveSignals,
            source: `${checkedLiveSources.join(" + ")}${mailSignal ? " + live mail DNS" : ""} (private dark-web forums are not scanned directly)`,
            demo: false,
          };
        }

        const unavailableNote: Signal[] =
          checkedLiveSources.length === 0 && breachResults.length > 0 && check.evidence === "none"
            ? [
                {
                  label: "Public breach lookup unavailable",
                  detail: "The breach index could not be reached right now (rate limit or timeout). Please try again shortly.",
                  weight: 0,
                },
              ]
            : [];

        const extra = [...(mailSignal ? [mailSignal] : []), ...unavailableNote];
        return recalculate(check, extra, mailSignal ? ["live mail DNS"] : [], false);
      }

      return check;
    }),
  );
}
