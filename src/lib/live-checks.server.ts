// Server-only live checks using free-tier public sources (zero API key required):
// - Live DNS (A/AAAA/NS + MX/SPF/DMARC)
// - XposedOrNot Breach Analytics (public data breaches, exposed data types, password risk, pastes)
// - OpenPhish community feed (active phishing URLs/hosts, cached 15 minutes in memory)
// - urlscan.io public scan index (sandboxed screenshots, domain age, TLS issuer, hosting ASN, country)
// - Fallback when a site has no cached urlscan.io snapshot: Microlink screenshot/metadata,
//   ipwho.is geo/ASN (public IPv4 only), and direct node:tls peer certificate inspection (no HTTP body fetched).
// Plus optional free-tier API keys: VIRUSTOTAL_API_KEY, GOOGLE_SAFE_BROWSING_API_KEY.
// Optional paid key if supplied later: HIBP_API_KEY.
//
// Pure rule-based verdicts remain in src/lib/detection.ts. This module never fetches
// user-supplied URLs or .onion sites directly, avoiding SSRF and unsafe content loading.
import { resolve4, resolve6, resolveCaa, resolveMx, resolveNs, resolveTxt } from "node:dns/promises";
import { connect as tlsConnect } from "node:tls";
import { analyzeUrl, checkExposure, riskLevel, type Check, type Mode, type Signal } from "./detection";
import type {
  BreachDetailItem,
  DnsProfile,
  EmailExposureProfile,
  SafeReferenceLink,
  SitePreviewData,
  SiteSnapshot,
} from "./preview-protocol";

const DNS_TIMEOUT_MS = 2500;
const TLS_TIMEOUT_MS = 2500;
const API_TIMEOUT_MS = 4500;
const MICROLINK_TIMEOUT_MS = 6500;
const OPENPHISH_CACHE_TTL_MS = 15 * 60 * 1000;

const SAFE_BROWSING_URL = "https://safebrowsing.googleapis.com/v4/threatMatches:find";
const VIRUSTOTAL_URL_BASE = "https://www.virustotal.com/api/v3/urls/";
const XPOSEDORNOT_ANALYTICS_URL = "https://api.xposedornot.com/v1/breach-analytics?email=";
const XPOSEDORNOT_SIMPLE_URL = "https://api.xposedornot.com/v1/check-email/";
const HIBP_URL_BASE = "https://haveibeenpwned.com/api/v3/breachedaccount/";
const OPENPHISH_FEED_URL = "https://openphish.com/feed.txt";
const URLSCAN_SEARCH_URL = "https://urlscan.io/api/v1/search/";
const MICROLINK_API_URL = "https://api.microlink.io/";
const IPWHO_API_URL = "https://ipwho.is/";
const CERTSPOTTER_API_URL = "https://api.certspotter.com/v1/issuances";

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".arpa", ".home", ".lan"];
const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSafePublicHostname(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/\.$/, "");
  if (!HOSTNAME_RE.test(clean)) return false;
  if (clean === "localhost" || clean.endsWith(".onion")) return false;
  if (BLOCKED_HOST_SUFFIXES.some((s) => clean.endsWith(s))) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(clean)) return false;
  return true;
}

function isOnionHost(host: string): boolean {
  return host.trim().toLowerCase().replace(/\.$/, "").endsWith(".onion");
}

function isSafeEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (clean.length > 254 || !EMAIL_RE.test(clean)) return false;
  const domain = clean.split("@")[1] ?? "";
  return isSafePublicHostname(domain);
}

function isPublicIpv4(ip: string): boolean {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return false;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
    nums.push(n);
  }
  const a = nums[0]!;
  const b = nums[1]!;
  const c = nums[2]!;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // RFC1918
  if (a === 192 && b === 0 && c === 0) return false; // IETF protocol assignments
  if (a === 192 && b === 168) return false; // RFC1918
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a >= 224) return false; // multicast & reserved (224/4, 240/4)
  return true;
}

function isSafeScreenshotUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname === "urlscan.io" &&
      parsed.pathname.startsWith("/screenshots/") &&
      parsed.pathname.endsWith(".png")
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isSafeMicrolinkScreenshotUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === "https:" &&
      (host === "microlink.io" || host.endsWith(".microlink.io"))
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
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

async function fetchFullDnsProfile(host: string): Promise<DnsProfile | null> {
  if (!isSafePublicHostname(host)) return null;
  const [v4, v6, ns, mx, txt, dmarcTxt, caa] = await Promise.all([
    withTimeout(resolve4(host), DNS_TIMEOUT_MS),
    withTimeout(resolve6(host), DNS_TIMEOUT_MS),
    withTimeout(resolveNs(host), DNS_TIMEOUT_MS),
    withTimeout(resolveMx(host), DNS_TIMEOUT_MS),
    withTimeout(resolveTxt(host), DNS_TIMEOUT_MS),
    withTimeout(resolveTxt(`_dmarc.${host}`), DNS_TIMEOUT_MS),
    withTimeout(resolveCaa(host), DNS_TIMEOUT_MS),
  ]);

  const caaEntries = (caa ?? [])
    .map((entry) => {
      if (entry.issue) return `issue "${entry.issue}"`;
      if (entry.issuewild) return `issuewild "${entry.issuewild}"`;
      if (entry.iodef) return `iodef "${entry.iodef}"`;
      return "";
    })
    .filter(Boolean)
    .slice(0, 6);

  return {
    ipv4: (v4 ?? []).slice(0, 6),
    ipv6: (v6 ?? []).slice(0, 4),
    nameservers: (ns ?? []).slice(0, 6),
    mx: (mx ?? [])
      .slice()
      .sort((a, b) => a.priority - b.priority)
      .map((m) => m.exchange)
      .slice(0, 6),
    caa: caaEntries,
    hasSpf: txt
      ? txt.some((parts) => parts.join("").toLowerCase().includes("v=spf1"))
      : null,
    hasDmarc: dmarcTxt
      ? dmarcTxt.some((parts) => parts.join("").toLowerCase().includes("v=dmarc1"))
      : null,
  };
}

type CertSpotterIssuance = {
  dns_names?: string[];
};

/** Discovers public subdomains from CertSpotter Certificate Transparency logs without touching the target host. */
async function fetchCertSpotterSubdomains(host: string): Promise<string[]> {
  if (!isSafePublicHostname(host)) return [];
  try {
    const cleanHost = host.toLowerCase();
    const res = await fetchWithTimeout(
      `${CERTSPOTTER_API_URL}?domain=${encodeURIComponent(cleanHost)}&include_subdomains=true&expand=dns_names`,
      { headers: { Accept: "application/json", "User-Agent": "TraceVoid" } },
      API_TIMEOUT_MS,
    );
    if (!res.ok) return [];
    const data = (await res.json()) as CertSpotterIssuance[];
    if (!Array.isArray(data)) return [];
    const found = new Set<string>();
    for (const item of data) {
      if (!Array.isArray(item.dns_names)) continue;
      for (const rawName of item.dns_names) {
        if (typeof rawName !== "string") continue;
        const normalized = rawName.trim().toLowerCase().replace(/^\*\./, "");
        if (
          normalized &&
          normalized !== cleanHost &&
          (normalized.endsWith(`.${cleanHost}`)) &&
          isSafePublicHostname(normalized)
        ) {
          found.add(normalized);
        }
      }
    }
    return [...found].sort().slice(0, 25);
  } catch {
    return [];
  }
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
        headers: { "User-Agent": "TraceVoid" },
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
    task?: {
      uuid?: string;
      time?: string;
    };
    screenshot?: string;
    stats?: {
      requests?: number;
      uniqIPs?: number;
      uniqCountries?: number;
      dataLength?: number;
    };
    page?: {
      title?: string;
      url?: string;
      status?: string | number;
      ip?: string;
      country?: string;
      asnname?: string;
      tlsIssuer?: string;
      tlsValidDays?: number;
      tlsAgeDays?: number;
      domainAgeDays?: number;
      apexDomainAgeDays?: number;
      umbrellaRank?: number;
    };
    labels?: string[];
  }>;
};

async function checkUrlscan(host: string): Promise<SiteSnapshot | null> {
  if (!isSafePublicHostname(host)) return null;
  try {
    const query = encodeURIComponent(`domain:${host}`);
    const res = await fetchWithTimeout(`${URLSCAN_SEARCH_URL}?q=${query}&size=3`, {
      headers: { Accept: "application/json", "User-Agent": "TraceVoid" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as UrlscanResponse;
    const first = data.results?.[0];
    if (!first?.page) return null;

    const p = first.page;
    const uuid =
      typeof first.task?.uuid === "string" && UUID_RE.test(first.task.uuid)
        ? first.task.uuid
        : "";
    const screenshotUrl =
      isSafeScreenshotUrl(first.screenshot) ??
      (uuid ? `https://urlscan.io/screenshots/${uuid}.png` : null);
    const reportUrl = uuid ? `https://urlscan.io/result/${uuid}/` : null;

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
          : null;

    const safeFinalUrl =
      typeof p.url === "string" && /^https?:\/\//i.test(p.url) ? p.url.slice(0, 300) : null;

    return {
      uuid,
      snapshotSource: screenshotUrl ? "urlscan.io" : null,
      screenshotUrl,
      reportUrl,
      scannedAt: typeof first.task?.time === "string" ? first.task.time : null,
      title: typeof p.title === "string" && p.title.trim() ? p.title.trim().slice(0, 120) : null,
      description: null,
      finalUrl: safeFinalUrl,
      httpStatus:
        p.status !== undefined && p.status !== null ? String(p.status).slice(0, 10) : null,
      ip: typeof p.ip === "string" ? p.ip.slice(0, 64) : null,
      country: typeof p.country === "string" && p.country.trim() ? p.country.trim() : null,
      city: null,
      asnName:
        typeof p.asnname === "string" && p.asnname.trim() ? p.asnname.trim().slice(0, 100) : null,
      tlsIssuer:
        typeof p.tlsIssuer === "string" && p.tlsIssuer.trim()
          ? p.tlsIssuer.trim().slice(0, 80)
          : null,
      tlsValidDays: typeof p.tlsValidDays === "number" ? p.tlsValidDays : null,
      tlsAgeDays: typeof p.tlsAgeDays === "number" ? p.tlsAgeDays : null,
      tlsAuthorized: null,
      domainAgeDays: age,
      umbrellaRank: typeof p.umbrellaRank === "number" ? p.umbrellaRank : null,
      requests: typeof first.stats?.requests === "number" ? first.stats.requests : null,
      uniqueIps: typeof first.stats?.uniqIPs === "number" ? first.stats.uniqIPs : null,
      uniqueCountries:
        typeof first.stats?.uniqCountries === "number" ? first.stats.uniqCountries : null,
      dataLengthBytes:
        typeof first.stats?.dataLength === "number" ? first.stats.dataLength : null,
      flaggedLabels,
    };
  } catch {
    return null;
  }
}

// --- Fallback live preview sources (free, no key, used only when urlscan.io lacks data) ---
type MicrolinkResponse = {
  status?: string;
  data?: {
    title?: string | null;
    description?: string | null;
    url?: string | null;
    screenshot?: { url?: string | null } | null;
  } | null;
};

type MicrolinkPreviewResult = {
  screenshotUrl: string | null;
  title: string | null;
  description: string | null;
  finalUrl: string | null;
};

async function checkMicrolinkPreview(host: string): Promise<MicrolinkPreviewResult | null> {
  if (!isSafePublicHostname(host)) return null;
  try {
    const targetUrl = encodeURIComponent(`https://${host}`);
    const res = await fetchWithTimeout(
      `${MICROLINK_API_URL}?url=${targetUrl}&screenshot=true`,
      { headers: { Accept: "application/json", "User-Agent": "TraceVoid" } },
      MICROLINK_TIMEOUT_MS,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as MicrolinkResponse;
    if (json.status !== "success" || !json.data) return null;

    const d = json.data;
    const screenshotUrl = isSafeMicrolinkScreenshotUrl(
      typeof d.screenshot?.url === "string" ? d.screenshot.url : undefined,
    );
    const title =
      typeof d.title === "string" && d.title.trim() ? d.title.trim().slice(0, 120) : null;
    const description =
      typeof d.description === "string" && d.description.trim()
        ? d.description.trim().slice(0, 260)
        : null;
    const finalUrl =
      typeof d.url === "string" && /^https?:\/\//i.test(d.url) ? d.url.slice(0, 300) : null;

    if (!screenshotUrl && !title && !description && !finalUrl) return null;
    return { screenshotUrl, title, description, finalUrl };
  } catch {
    return null;
  }
}

type IpWhoResponse = {
  success?: boolean;
  country?: string;
  country_code?: string;
  city?: string;
  connection?: {
    asn?: number;
    org?: string;
    isp?: string;
  };
};

type IpGeoResult = {
  country: string | null;
  city: string | null;
  asnName: string | null;
};

async function checkIpGeo(ip: string): Promise<IpGeoResult | null> {
  if (!isPublicIpv4(ip)) return null;
  try {
    const res = await fetchWithTimeout(`${IPWHO_API_URL}${encodeURIComponent(ip)}`, {
      headers: { Accept: "application/json", "User-Agent": "TraceVoid" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as IpWhoResponse;
    if (data.success !== true) return null;

    const country =
      typeof data.country === "string" && data.country.trim()
        ? data.country.trim().slice(0, 64)
        : typeof data.country_code === "string" && data.country_code.trim()
          ? data.country_code.trim().slice(0, 8)
          : null;
    const city =
      typeof data.city === "string" && data.city.trim() ? data.city.trim().slice(0, 64) : null;
    const org =
      typeof data.connection?.org === "string" && data.connection.org.trim()
        ? data.connection.org.trim()
        : typeof data.connection?.isp === "string" && data.connection.isp.trim()
          ? data.connection.isp.trim()
          : "";
    const asnPrefix =
      typeof data.connection?.asn === "number" && Number.isFinite(data.connection.asn)
        ? `AS${data.connection.asn} `
        : "";
    const asnName = org ? `${asnPrefix}${org}`.slice(0, 100) : asnPrefix ? asnPrefix.trim() : null;

    if (!country && !city && !asnName) return null;
    return { country, city, asnName };
  } catch {
    return null;
  }
}

type TlsCertResult = {
  issuer: string | null;
  validDays: number | null;
  ageDays: number | null;
  authorized: boolean;
};

function certFieldToString(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    const first = value.find((v) => typeof v === "string" && v.trim().length > 0);
    if (first) return first.trim();
  }
  return null;
}

/** Connects to an already-resolved public IPv4 on port 443 to read only the TLS peer certificate (sends no HTTP data). */
function inspectTlsCert(host: string, publicIp: string): Promise<TlsCertResult | null> {
  if (!isSafePublicHostname(host) || !isPublicIpv4(publicIp)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const socket = tlsConnect({
      host: publicIp,
      port: 443,
      servername: host,
      rejectUnauthorized: false,
      timeout: TLS_TIMEOUT_MS,
    });

    const finish = (result: TlsCertResult | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.once("secureConnect", () => {
      try {
        const cert = socket.getPeerCertificate();
        if (!cert || Object.keys(cert).length === 0) {
          finish(null);
          return;
        }
        const issuer = (
          certFieldToString(cert.issuer?.O) ?? certFieldToString(cert.issuer?.CN)
        )?.slice(0, 80) ?? null;

        const nowMs = Date.now();
        const validToMs = cert.valid_to ? Date.parse(cert.valid_to) : Number.NaN;
        const validFromMs = cert.valid_from ? Date.parse(cert.valid_from) : Number.NaN;
        const msPerDay = 86_400_000;

        const validDays = Number.isFinite(validToMs)
          ? Math.max(0, Math.round((validToMs - nowMs) / msPerDay))
          : null;
        const ageDays = Number.isFinite(validFromMs)
          ? Math.max(0, Math.round((nowMs - validFromMs) / msPerDay))
          : null;

        finish({
          issuer,
          validDays,
          ageDays,
          authorized: socket.authorized,
        });
      } catch {
        finish(null);
      }
    });

    socket.once("timeout", () => finish(null));
    socket.once("error", () => finish(null));
  });
}

// --- Breach exposure checks (XposedOrNot free analytics + optional HIBP) ---
type BreachCheckResult = {
  source: string;
  status: "hit" | "clean" | "unavailable";
  breaches: string[];
  breachDetails: BreachDetailItem[];
  exposedDataTypes: string[];
  plainTextCount: number;
  easyToCrackCount: number;
  strongHashCount: number;
  pasteCount: number;
  latestYear: string | undefined;
};

type XposedAnalyticsResponse = {
  BreachesSummary?: { site?: string } | null;
  ExposedBreaches?: {
    breaches_details?: Array<{
      breach?: string;
      domain?: string;
      industry?: string;
      verified?: string;
      xposed_data?: string;
      xposed_date?: string;
      xposed_records?: number;
    }>;
  } | null;
  BreachMetrics?: {
    passwords_strength?: Array<{
      PlainText?: number;
      EasyToCrack?: number;
      StrongHash?: number;
    }>;
  } | null;
  PastesSummary?: { cnt?: number } | null;
};

function emptyBreachResult(source: string, status: BreachCheckResult["status"]): BreachCheckResult {
  return {
    source,
    status,
    breaches: [],
    breachDetails: [],
    exposedDataTypes: [],
    plainTextCount: 0,
    easyToCrackCount: 0,
    strongHashCount: 0,
    pasteCount: 0,
    latestYear: undefined,
  };
}

async function checkXposedOrNotSimple(email: string): Promise<BreachCheckResult> {
  try {
    const res = await fetchWithTimeout(`${XPOSEDORNOT_SIMPLE_URL}${encodeURIComponent(email)}`, {
      headers: { Accept: "application/json", "User-Agent": "TraceVoid" },
    });
    if (res.status === 404) return emptyBreachResult("XposedOrNot", "clean");
    if (!res.ok) return emptyBreachResult("XposedOrNot", "unavailable");
    const data = (await res.json()) as { breaches?: string[][] | string[]; Error?: string };
    if (typeof data.Error === "string" && data.Error.toLowerCase().includes("not found")) {
      return emptyBreachResult("XposedOrNot", "clean");
    }
    const raw = data.breaches;
    const flattened = Array.isArray(raw)
      ? raw
          .flatMap((entry) => (Array.isArray(entry) ? entry : [entry]))
          .filter((v): v is string => typeof v === "string" && v.length > 0)
      : [];
    const unique = [...new Set(flattened)];
    if (unique.length === 0) return emptyBreachResult("XposedOrNot", "clean");
    return {
      ...emptyBreachResult("XposedOrNot", "hit"),
      breaches: unique,
      breachDetails: unique.slice(0, 30).map((name) => ({
        name,
        domain: null,
        year: null,
        industry: null,
        verified: true,
        dataTypes: [],
        recordsCount: null,
      })),
    };
  } catch {
    return emptyBreachResult("XposedOrNot", "unavailable");
  }
}

async function checkXposedOrNotAnalytics(email: string): Promise<BreachCheckResult> {
  try {
    const res = await fetchWithTimeout(
      `${XPOSEDORNOT_ANALYTICS_URL}${encodeURIComponent(email)}`,
      { headers: { Accept: "application/json", "User-Agent": "TraceVoid" } },
    );
    if (res.status === 404) return emptyBreachResult("XposedOrNot", "clean");
    if (!res.ok) return checkXposedOrNotSimple(email);

    const data = (await res.json()) as XposedAnalyticsResponse;
    const rawDetails = data.ExposedBreaches?.breaches_details ?? [];
    const siteList =
      typeof data.BreachesSummary?.site === "string" && data.BreachesSummary.site.trim()
        ? data.BreachesSummary.site
            .split(";")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const breaches = [
      ...new Set([
        ...rawDetails.map((d) => d.breach?.trim() ?? "").filter(Boolean),
        ...siteList,
      ]),
    ];
    const pasteCount =
      typeof data.PastesSummary?.cnt === "number" ? data.PastesSummary.cnt : 0;

    if (breaches.length === 0 && pasteCount === 0) {
      return emptyBreachResult("XposedOrNot", "clean");
    }

    const dataTypeSet = new Set<string>();
    let latestYear: string | undefined;
    const breachDetails: BreachDetailItem[] = [];

    for (const d of rawDetails.slice(0, 40)) {
      const name = d.breach?.trim();
      if (!name) continue;
      const types =
        typeof d.xposed_data === "string"
          ? d.xposed_data
              .split(";")
              .map((t) => t.trim())
              .filter(Boolean)
          : [];
      for (const t of types) dataTypeSet.add(t);
      const year =
        typeof d.xposed_date === "string" && /^\d{4}$/.test(d.xposed_date.trim())
          ? d.xposed_date.trim()
          : null;
      if (year && (!latestYear || year > latestYear)) latestYear = year;

      breachDetails.push({
        name,
        domain: typeof d.domain === "string" && d.domain.trim() ? d.domain.trim() : null,
        year,
        industry:
          typeof d.industry === "string" && d.industry.trim() ? d.industry.trim() : null,
        verified: typeof d.verified === "string" ? d.verified.toLowerCase() === "yes" : true,
        dataTypes: types.slice(0, 8),
        recordsCount: typeof d.xposed_records === "number" ? d.xposed_records : null,
      });
    }

    if (breachDetails.length === 0 && breaches.length > 0) {
      for (const name of breaches.slice(0, 30)) {
        breachDetails.push({
          name,
          domain: null,
          year: null,
          industry: null,
          verified: true,
          dataTypes: [],
          recordsCount: null,
        });
      }
    }

    const pw = data.BreachMetrics?.passwords_strength?.[0];
    return {
      source: "XposedOrNot",
      status: "hit",
      breaches,
      breachDetails,
      exposedDataTypes: [...dataTypeSet],
      plainTextCount: typeof pw?.PlainText === "number" ? pw.PlainText : 0,
      easyToCrackCount: typeof pw?.EasyToCrack === "number" ? pw.EasyToCrack : 0,
      strongHashCount: typeof pw?.StrongHash === "number" ? pw.StrongHash : 0,
      pasteCount,
      latestYear,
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
          "User-Agent": "TraceVoid",
        },
      },
    );
    if (res.status === 404) return emptyBreachResult("Have I Been Pwned", "clean");
    if (!res.ok) return emptyBreachResult("Have I Been Pwned", "unavailable");
    const data = (await res.json()) as HibpBreach[];
    const names = Array.isArray(data)
      ? data.map((b) => b.Name).filter((n): n is string => typeof n === "string" && n.length > 0)
      : [];
    const unique = [...new Set(names)];
    if (unique.length === 0) return emptyBreachResult("Have I Been Pwned", "clean");
    return {
      ...emptyBreachResult("Have I Been Pwned", "hit"),
      breaches: unique,
      breachDetails: unique.slice(0, 30).map((name) => ({
        name,
        domain: null,
        year: null,
        industry: null,
        verified: true,
        dataTypes: [],
        recordsCount: null,
      })),
    };
  } catch {
    return emptyBreachResult("Have I Been Pwned", "unavailable");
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
        client: { clientId: "tracevoid", clientVersion: "1.0.0" },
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
    ? `TraceVoid rule-based checks${sourceSuffix}`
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

function buildSiteReferences(host: string, reportUrl: string | null): SafeReferenceLink[] {
  const encodedHost = encodeURIComponent(host);
  return [
    {
      label: reportUrl ? "urlscan.io Full Scan Report" : "Search urlscan.io",
      description: "Isolated sandbox screenshot, redirects, DOM, and network requests.",
      url: reportUrl ?? `https://urlscan.io/search/#domain:${encodedHost}`,
    },
    {
      label: "VirusTotal Domain Report",
      description: "Multi-engine malware and phishing vendor reputation.",
      url: `https://www.virustotal.com/gui/domain/${encodedHost}`,
    },
    {
      label: "Google Transparency Report",
      description: "Check Google Safe Browsing status for this domain.",
      url: `https://transparencyreport.google.com/safe-browsing/search?url=${encodeURIComponent(`https://${host}`)}`,
    },
    {
      label: "XposedOrNot Domain & Breach Hub",
      description: "Public data breach disclosures and password exposure analytics.",
      url: "https://xposedornot.com/",
    },
    {
      label: "National Cyber Crime Portal (India)",
      description: "Report phishing sites, banking fraud, or suspicious links.",
      url: "https://cybercrime.gov.in/",
    },
  ];
}

function buildEmailReferences(email: string): SafeReferenceLink[] {
  const domain = email.split("@")[1] ?? "";
  return [
    {
      label: "XposedOrNot Breach Explorer",
      description: "Detailed public breach analytics, paste dumps, and alerts.",
      url: "https://xposedornot.com/",
    },
    {
      label: "Have I Been Pwned",
      description: "Cross-check email address against verified public breaches.",
      url: "https://haveibeenpwned.com/",
    },
    ...(domain && isSafePublicHostname(domain)
      ? [
          {
            label: "VirusTotal Mail Domain Check",
            description: `Check reputation and DNS records for ${domain}.`,
            url: `https://www.virustotal.com/gui/domain/${encodeURIComponent(domain)}`,
          },
        ]
      : []),
    {
      label: "National Cyber Crime Portal (India)",
      description: "Report account compromise, identity theft, or phishing.",
      url: "https://cybercrime.gov.in/",
    },
  ];
}

function buildExposureCheckFromResults(
  baseCheck: Check,
  email: string,
  breachResults: BreachCheckResult[],
  mailSignal: Signal | null,
): { check: Check; profile: EmailExposureProfile } {
  const domain = email.split("@")[1] ?? "";
  const checkedLiveSources = breachResults
    .filter((r) => r.status !== "unavailable")
    .map((r) => r.source);
  const hits = breachResults.filter((r) => r.status === "hit");
  const allBreaches = [...new Set(hits.flatMap((r) => r.breaches))];
  const dataTypes = [...new Set(hits.flatMap((r) => r.exposedDataTypes))];
  const plainTextCount = hits.reduce((n, r) => n + r.plainTextCount, 0);
  const easyToCrackCount = hits.reduce((n, r) => n + r.easyToCrackCount, 0);
  const strongHashCount = hits.reduce((n, r) => n + r.strongHashCount, 0);
  const pasteCount = hits.reduce((n, r) => n + r.pasteCount, 0);
  const latestYear =
    hits
      .map((r) => r.latestYear)
      .filter((y): y is string => Boolean(y))
      .sort()
      .pop() ?? null;

  const breachMap = new Map<string, BreachDetailItem>();
  for (const h of hits) {
    for (const item of h.breachDetails) {
      if (!breachMap.has(item.name)) breachMap.set(item.name, item);
    }
  }

  const status: EmailExposureProfile["status"] =
    allBreaches.length > 0 || pasteCount > 0
      ? "hit"
      : checkedLiveSources.length > 0
        ? "clean"
        : "unavailable";

  const profile: EmailExposureProfile = {
    email,
    domain,
    sourcesChecked: checkedLiveSources,
    status,
    totalBreaches: allBreaches.length,
    latestYear,
    pasteCount,
    plainTextCount,
    easyToCrackCount,
    strongHashCount,
    exposedDataTypes: dataTypes,
    breaches: [...breachMap.values()].sort((a, b) => (b.year ?? "").localeCompare(a.year ?? "")),
  };

  if (status === "hit") {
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
      check: {
        ...baseCheck,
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
      },
      profile,
    };
  }

  if (status === "clean" && baseCheck.evidence === "none") {
    const liveSignals: Signal[] = [
      {
        label: "Public breach check completed",
        detail: `No known public breach matched ${email} in ${checkedLiveSources.join(" & ")}. Private dark-web forums and unindexed leaks are not covered.`,
        weight: 0,
      },
      ...(mailSignal ? [mailSignal] : []),
    ];
    return {
      check: {
        ...baseCheck,
        score: 0,
        level: "Low",
        evidence: "none",
        signals: liveSignals,
        source: `${checkedLiveSources.join(" + ")}${mailSignal ? " + live mail DNS" : ""} (private dark-web forums are not scanned directly)`,
        demo: false,
      },
      profile,
    };
  }

  const unavailableNote: Signal[] =
    status === "unavailable" && breachResults.length > 0 && baseCheck.evidence === "none"
      ? [
          {
            label: "Public breach lookup unavailable",
            detail: "The breach index could not be reached right now (rate limit or timeout). Please try again shortly.",
            weight: 0,
          },
        ]
      : [];

  return {
    check: recalculate(
      baseCheck,
      [...(mailSignal ? [mailSignal] : []), ...unavailableNote],
      mailSignal ? ["live mail DNS"] : [],
      false,
    ),
    profile,
  };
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

        const [dnsResult, openPhishHit, snapshot, gsbResult, vtResult] = await Promise.all([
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

        if (snapshot) {
          sources.push("urlscan.io");
          const parts: string[] = [];
          if (snapshot.title) parts.push(`Title: "${snapshot.title}"`);
          if (snapshot.domainAgeDays !== null)
            parts.push(`Domain age: ${snapshot.domainAgeDays} days`);
          if (snapshot.tlsIssuer) parts.push(`TLS: ${snapshot.tlsIssuer}`);
          if (snapshot.asnName) parts.push(`Host: ${snapshot.asnName}`);
          if (snapshot.country) parts.push(`Country: ${snapshot.country}`);
          if (parts.length > 0) {
            extraSignals.push({
              label: "Public scan profile",
              detail: parts.join(" · "),
              weight: 0,
            });
          }
          if (snapshot.domainAgeDays !== null && snapshot.domainAgeDays < 30) {
            extraSignals.push({
              label: "Newly registered domain",
              detail: `This domain is only ${snapshot.domainAgeDays} days old — newly registered sites carry higher phishing risk.`,
              weight: 20,
            });
          }
          if (snapshot.flaggedLabels.length > 0) {
            extraSignals.push({
              label: "Flagged in community scans",
              detail: `urlscan.io labels include: ${snapshot.flaggedLabels.join(", ")}.`,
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

        return buildExposureCheckFromResults(check, email, breachResults, mailSignal).check;
      }

      return check;
    }),
  );
}

/** Builds a safe right-side browser preview payload without fetching untrusted sites directly. */
export async function fetchSitePreview(rawTarget: string, mode: Mode): Promise<SitePreviewData> {
  const fetchedAt = new Date().toISOString();
  const trimmed = rawTarget.trim();

  // Case 1: Email address -> Live breach analytics + mail DNS inspector
  if (isSafeEmail(trimmed)) {
    const email = trimmed.toLowerCase();
    const domain = email.split("@")[1] ?? "";
    const hibpKey = process.env["HIBP_API_KEY"]?.trim();
    const baseCheck = checkExposure(email, mode)[0]!;

    const [dns, breachResults] = await Promise.all([
      fetchFullDnsProfile(domain),
      Promise.all([
        checkXposedOrNotAnalytics(email),
        hibpKey ? checkHaveIBeenPwned(email, hibpKey) : Promise.resolve(null),
      ]).then((list) => list.filter((x): x is BreachCheckResult => x !== null)),
    ]);

    const mailSignal: Signal | null = dns
      ? {
          label: "Domain mail security",
          detail: `Live DNS for ${domain}: ${[
            dns.mx.length > 0 ? `MX active (${dns.mx.length})` : "no MX",
            dns.hasSpf === true ? "SPF set" : dns.hasSpf === false ? "no SPF" : "SPF unknown",
            dns.hasDmarc === true ? "DMARC set" : dns.hasDmarc === false ? "no DMARC" : "DMARC unknown",
          ].join(", ")}.`,
          weight: 0,
        }
      : null;

    const { check, profile } = buildExposureCheckFromResults(
      baseCheck,
      email,
      breachResults,
      mailSignal,
    );

    return {
      kind: "email",
      target: email,
      mode,
      check,
      snapshot: null,
      dns,
      subdomains: [],
      openPhishMatch: null,
      exposure: profile,
      references: buildEmailReferences(email),
      note: "Checked against public breach indexes and live mail DNS. Private .onion dark-web forums and unindexed stealer logs are not crawled directly.",
      fetchedAt,
    };
  }

  // Case 2: Extract hostname from URL or bare domain
  let host = trimmed.toLowerCase();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    host = new URL(withScheme).hostname.toLowerCase();
  } catch {
    host = trimmed.toLowerCase().split("/")[0] ?? trimmed.toLowerCase();
  }

  // Case 3: Tor .onion address -> Never connect; show safe explanation
  if (isOnionHost(host)) {
    return {
      kind: "onion",
      target: host,
      mode,
      check: analyzeUrl(trimmed, mode),
      snapshot: null,
      dns: null,
      subdomains: [],
      openPhishMatch: null,
      exposure: null,
      references: [
        {
          label: "XposedOrNot Public Breach Index",
          description: "Safe, clear-web alternative for checking leaked email exposures.",
          url: "https://xposedornot.com/",
        },
        {
          label: "Have I Been Pwned",
          description: "Check compromised emails across known public breaches.",
          url: "https://haveibeenpwned.com/",
        },
        {
          label: "National Cyber Crime Portal (India)",
          description: "Report suspected dark-web leaks or cyber extortion.",
          url: "https://cybercrime.gov.in/",
        },
      ],
      note: "This is a Tor (.onion) dark-web address. For safety, TraceVoid never connects to or renders .onion sites directly from this preview browser.",
      fetchedAt,
    };
  }

  // Case 4: Invalid / internal / private hostname
  if (!isSafePublicHostname(host)) {
    return {
      kind: "invalid",
      target: trimmed,
      mode,
      check: null,
      snapshot: null,
      dns: null,
      subdomains: [],
      openPhishMatch: null,
      exposure: null,
      references: [],
      note: "Enter a public website domain (like onlinesbi.sbi.bank.in) or an email address (like test@example.com) to inspect it safely.",
      fetchedAt,
    };
  }

  // Case 5: Public website domain -> Sandboxed urlscan.io snapshot + live DNS + OpenPhish
  // + fallback Microlink screenshot, ipwho.is geo/ASN, and live TLS certificate inspection.
  const baseCheck = analyzeUrl(trimmed, mode);
  const gsbKey = process.env["GOOGLE_SAFE_BROWSING_API_KEY"]?.trim();
  const vtKey = process.env["VIRUSTOTAL_API_KEY"]?.trim();
  const safeUrl = `https://${host}/`;

  const [dns, urlscanSnapshot, openPhishMatch, subdomains, gsbResult, vtResult] = await Promise.all([
    fetchFullDnsProfile(host),
    checkUrlscan(host),
    checkOpenPhish(host),
    fetchCertSpotterSubdomains(host),
    gsbKey ? checkGoogleSafeBrowsing(safeUrl, gsbKey) : Promise.resolve(null),
    vtKey ? checkVirusTotalUrl(safeUrl, vtKey) : Promise.resolve(null),
  ]);

  const primaryIp = urlscanSnapshot?.ip ?? dns?.ipv4[0] ?? null;
  const safePublicIp = primaryIp && isPublicIpv4(primaryIp) ? primaryIp : null;

  const domainResolves = dns === null || dns.ipv4.length > 0 || dns.ipv6.length > 0;
  const needMicrolink = domainResolves && (!urlscanSnapshot || !urlscanSnapshot.screenshotUrl);
  const needGeo = Boolean(safePublicIp && (!urlscanSnapshot?.country || !urlscanSnapshot?.asnName));
  const needTls = Boolean(safePublicIp && !urlscanSnapshot?.tlsIssuer);

  const [microlink, geo, tlsInfo] = await Promise.all([
    needMicrolink ? checkMicrolinkPreview(host) : Promise.resolve(null),
    needGeo && safePublicIp ? checkIpGeo(safePublicIp) : Promise.resolve(null),
    needTls && safePublicIp ? inspectTlsCert(host, safePublicIp) : Promise.resolve(null),
  ]);

  const snapshot: SiteSnapshot | null =
    urlscanSnapshot || microlink || geo || tlsInfo
      ? {
          uuid: urlscanSnapshot?.uuid ?? "",
          snapshotSource: urlscanSnapshot?.screenshotUrl
            ? "urlscan.io"
            : microlink?.screenshotUrl
              ? "microlink.io"
              : null,
          screenshotUrl: urlscanSnapshot?.screenshotUrl ?? microlink?.screenshotUrl ?? null,
          reportUrl: urlscanSnapshot?.reportUrl ?? null,
          scannedAt: urlscanSnapshot?.scannedAt ?? (microlink ? fetchedAt : null),
          title: urlscanSnapshot?.title ?? microlink?.title ?? null,
          description: urlscanSnapshot?.description ?? microlink?.description ?? null,
          finalUrl: urlscanSnapshot?.finalUrl ?? microlink?.finalUrl ?? null,
          httpStatus: urlscanSnapshot?.httpStatus ?? null,
          ip: urlscanSnapshot?.ip ?? primaryIp,
          country: urlscanSnapshot?.country ?? geo?.country ?? null,
          city: urlscanSnapshot?.city ?? geo?.city ?? null,
          asnName: urlscanSnapshot?.asnName ?? geo?.asnName ?? null,
          tlsIssuer: urlscanSnapshot?.tlsIssuer ?? tlsInfo?.issuer ?? null,
          tlsValidDays: urlscanSnapshot?.tlsValidDays ?? tlsInfo?.validDays ?? null,
          tlsAgeDays: urlscanSnapshot?.tlsAgeDays ?? tlsInfo?.ageDays ?? null,
          tlsAuthorized: urlscanSnapshot?.tlsAuthorized ?? tlsInfo?.authorized ?? null,
          domainAgeDays: urlscanSnapshot?.domainAgeDays ?? null,
          umbrellaRank: urlscanSnapshot?.umbrellaRank ?? null,
          requests: urlscanSnapshot?.requests ?? null,
          uniqueIps: urlscanSnapshot?.uniqueIps ?? null,
          uniqueCountries: urlscanSnapshot?.uniqueCountries ?? null,
          dataLengthBytes: urlscanSnapshot?.dataLengthBytes ?? null,
          flaggedLabels: urlscanSnapshot?.flaggedLabels ?? [],
        }
      : null;

  const extraSignals: Signal[] = [];
  const sources: string[] = [];
  let confirmHit = false;

  if (dns) {
    const ipCount = dns.ipv4.length + dns.ipv6.length;
    sources.push("live DNS");
    extraSignals.push({
      label: ipCount > 0 ? "Domain resolves" : "Domain does not resolve",
      detail:
        ipCount > 0
          ? `Live DNS found ${ipCount} active IP record${ipCount === 1 ? "" : "s"} for ${host}.`
          : `Live DNS could not find active IP records for ${host}.`,
      weight: 0,
    });
  }

  if (openPhishMatch !== null) {
    sources.push("OpenPhish");
    if (openPhishMatch) {
      confirmHit = true;
      extraSignals.push({
        label: "Listed in active phishing feed",
        detail: `${host} currently appears in the OpenPhish community phishing feed.`,
        weight: 75,
      });
    }
  }

  if (urlscanSnapshot) sources.push("urlscan.io");
  if (microlink?.screenshotUrl || microlink?.title || microlink?.description) {
    sources.push("microlink.io");
  }
  if (geo) sources.push("ipwho.is");
  if (tlsInfo) sources.push("live TLS");

  if (snapshot) {
    const parts: string[] = [];
    if (snapshot.title) parts.push(`Title: "${snapshot.title}"`);
    if (snapshot.domainAgeDays !== null) parts.push(`Domain age: ${snapshot.domainAgeDays} days`);
    if (snapshot.tlsIssuer) {
      const trustSuffix =
        snapshot.tlsAuthorized === false ? " (untrusted)" : "";
      parts.push(`TLS: ${snapshot.tlsIssuer}${trustSuffix}`);
    }
    if (snapshot.asnName) parts.push(`Host: ${snapshot.asnName}`);
    const location = [snapshot.city, snapshot.country].filter(Boolean).join(", ");
    if (location) parts.push(`Location: ${location}`);
    if (parts.length > 0) {
      extraSignals.push({
        label: urlscanSnapshot ? "Public scan profile" : "Live domain profile",
        detail: parts.join(" · "),
        weight: 0,
      });
    }
    if (snapshot.domainAgeDays !== null && snapshot.domainAgeDays < 30) {
      extraSignals.push({
        label: "Newly registered domain",
        detail: `This domain is only ${snapshot.domainAgeDays} days old — newly registered sites carry higher phishing risk.`,
        weight: 20,
      });
    }
    if (tlsInfo && !tlsInfo.authorized) {
      extraSignals.push({
        label: "Untrusted TLS certificate",
        detail: `The TLS certificate presented by ${host} failed standard trust verification.`,
        weight: 20,
      });
    }
    if (snapshot.flaggedLabels.length > 0) {
      extraSignals.push({
        label: "Flagged in community scans",
        detail: `urlscan.io labels include: ${snapshot.flaggedLabels.join(", ")}.`,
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

  const note =
    snapshot?.snapshotSource === "urlscan.io"
      ? "Preview shows an isolated sandbox snapshot from urlscan.io so your browser never connects directly to untrusted or banking sites."
      : snapshot?.snapshotSource === "microlink.io"
        ? "No cached urlscan.io snapshot existed yet, so TraceVoid fetched a live remote screenshot from Microlink alongside public-IP geo/ASN and TLS certificate details — your browser never connects directly to the site."
        : !domainResolves
          ? "This domain does not resolve in live DNS (it may be inactive, misspelled, or already taken down), so no live screenshot was captured."
          : "No cached sandbox screenshot or live snapshot was available right now. Check the Security Data and Sources tabs for live DNS, TLS, and report links.";

  return {
    kind: "site",
    target: host,
    mode,
    check: recalculate(baseCheck, extraSignals, sources, confirmHit),
    snapshot,
    dns,
    subdomains,
    openPhishMatch,
    exposure: null,
    references: buildSiteReferences(host, snapshot?.reportUrl ?? null),
    note,
    fetchedAt,
  };
}
