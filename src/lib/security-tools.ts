// Client-side cybersecurity utilities (zero server secrets, raw passwords never leave the browser).

export type PasswordStrength = "Weak" | "Fair" | "Strong" | "Very Strong";

export type PasswordCheckResult = {
  count: number;
  prefix: string;
  entropyBits: number;
  strength: PasswordStrength;
  crackEstimate: string;
};

export type PasswordOptions = {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
};

export type HeaderAuthStatus = "pass" | "fail" | "softfail" | "neutral" | "none" | "unknown";

export type EmailHeaderAnalysis = {
  from: string | null;
  fromDomain: string | null;
  returnPath: string | null;
  returnPathDomain: string | null;
  replyTo: string | null;
  replyToDomain: string | null;
  subject: string | null;
  messageId: string | null;
  hopCount: number;
  spf: HeaderAuthStatus;
  dkim: HeaderAuthStatus;
  dmarc: HeaderAuthStatus;
  warnings: string[];
  summary: "Suspicious" | "Caution" | "Clean";
};

function bytesToHexUpper(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out.toUpperCase();
}

export function estimatePasswordEntropy(password: string): {
  entropyBits: number;
  strength: PasswordStrength;
  crackEstimate: string;
} {
  if (!password) {
    return { entropyBits: 0, strength: "Weak", crackEstimate: "Instant" };
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 32;
  const entropyBits = Math.round(password.length * Math.log2(Math.max(1, pool)));

  let strength: PasswordStrength = "Weak";
  if (entropyBits >= 80) strength = "Very Strong";
  else if (entropyBits >= 60) strength = "Strong";
  else if (entropyBits >= 40) strength = "Fair";

  // Conservative offline GPU guess rate: 10^10 guesses/sec
  const seconds = Math.pow(2, entropyBits) / 1e10;
  let crackEstimate = "Instant";
  if (seconds >= 3.15e13) crackEstimate = "Millions+ of years";
  else if (seconds >= 3.15e10) crackEstimate = "Thousands of years";
  else if (seconds >= 3.15e7) crackEstimate = `${Math.round(seconds / 3.15e7)} years`;
  else if (seconds >= 86400) crackEstimate = `${Math.round(seconds / 86400)} days`;
  else if (seconds >= 3600) crackEstimate = `${Math.round(seconds / 3600)} hours`;
  else if (seconds >= 60) crackEstimate = `${Math.round(seconds / 60)} minutes`;
  else if (seconds >= 1) crackEstimate = `${Math.round(seconds)} seconds`;

  return { entropyBits, strength, crackEstimate };
}

/**
 * Checks if a password appears in HIBP Pwned Passwords using k-anonymity.
 * Only the first 5 characters of its SHA-1 hash are sent over HTTPS; the password never leaves the device.
 */
export async function checkPasswordPwned(password: string): Promise<PasswordCheckResult> {
  const encoded = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-1", encoded);
  const sha1 = bytesToHexUpper(digest);
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
    headers: { "Add-Padding": "true" },
  });
  if (!res.ok) {
    throw new Error("Breach lookup service is temporarily unavailable.");
  }
  const text = await res.text();
  let count = 0;
  for (const line of text.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const hashSuffix = line.slice(0, colon).trim().toUpperCase();
    if (hashSuffix === suffix) {
      const parsed = Number(line.slice(colon + 1).trim());
      count = Number.isFinite(parsed) ? parsed : 0;
      break;
    }
  }

  return {
    count,
    prefix,
    ...estimatePasswordEntropy(password),
  };
}

function randomInt(max: number): number {
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value = 0;
  do {
    crypto.getRandomValues(arr);
    value = arr[0] ?? 0;
  } while (value >= limit);
  return value % max;
}

export function generateStrongPassword(options: PasswordOptions): string {
  const pools: string[] = [];
  if (options.lowercase) pools.push("abcdefghijkmnopqrstuvwxyz");
  if (options.uppercase) pools.push("ABCDEFGHJKLMNPQRSTUVWXYZ");
  if (options.numbers) pools.push("23456789");
  if (options.symbols) pools.push("!@#$%^&*()-_=+[]{}?");
  if (pools.length === 0) pools.push("abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789");

  const combined = pools.join("");
  const length = Math.max(8, Math.min(64, Math.round(options.length)));
  const chars: string[] = [];

  for (const pool of pools) {
    if (chars.length < length) {
      chars.push(pool[randomInt(pool.length)]!);
    }
  }
  while (chars.length < length) {
    chars.push(combined[randomInt(combined.length)]!);
  }
  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join("");
}

function unfoldHeaders(raw: string): string[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]+/.test(line) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] = `${unfolded[unfolded.length - 1]} ${line.trim()}`;
    } else if (line.trim()) {
      unfolded.push(line.trim());
    }
  }
  return unfolded;
}

function extractDomain(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = /[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})/i.exec(headerValue);
  return match?.[1]?.toLowerCase() ?? null;
}

function parseAuthStatus(authHeaders: string[], mechanism: "spf" | "dkim" | "dmarc"): HeaderAuthStatus {
  const joined = authHeaders.join(" ").toLowerCase();
  const regex = new RegExp(`\\b${mechanism}=(pass|fail|softfail|neutral|none|permerror|temperror)\\b`);
  const match = regex.exec(joined);
  const value = match?.[1];
  if (value === "pass" || value === "fail" || value === "softfail" || value === "neutral" || value === "none") {
    return value;
  }
  return "unknown";
}

export function analyzeEmailHeaders(raw: string): EmailHeaderAnalysis {
  const headers = unfoldHeaders(raw);
  const getHeader = (name: string): string | null => {
    const prefix = `${name.toLowerCase()}:`;
    const found = headers.find((h) => h.toLowerCase().startsWith(prefix));
    return found ? found.slice(prefix.length).trim() : null;
  };
  const getAllHeaders = (name: string): string[] => {
    const prefix = `${name.toLowerCase()}:`;
    return headers
      .filter((h) => h.toLowerCase().startsWith(prefix))
      .map((h) => h.slice(prefix.length).trim());
  };

  const from = getHeader("from");
  const returnPath = getHeader("return-path");
  const replyTo = getHeader("reply-to");
  const subject = getHeader("subject");
  const messageId = getHeader("message-id");
  const hopCount = getAllHeaders("received").length;
  const authHeaders = [...getAllHeaders("authentication-results"), ...getAllHeaders("received-spf")];

  const fromDomain = extractDomain(from);
  const returnPathDomain = extractDomain(returnPath);
  const replyToDomain = extractDomain(replyTo);

  const spf = parseAuthStatus(authHeaders, "spf");
  const dkim = parseAuthStatus(authHeaders, "dkim");
  const dmarc = parseAuthStatus(authHeaders, "dmarc");

  const warnings: string[] = [];
  if (spf === "fail" || spf === "softfail") {
    warnings.push(`SPF reported "${spf}" — the sending server may not be authorized for this domain.`);
  }
  if (dkim === "fail") {
    warnings.push("DKIM signature failed — the message may have been altered or forged.");
  }
  if (dmarc === "fail") {
    warnings.push("DMARC failed — the sender domain alignment did not pass policy checks.");
  }
  if (fromDomain && returnPathDomain && fromDomain !== returnPathDomain && !returnPathDomain.endsWith(`.${fromDomain}`)) {
    warnings.push(`Return-Path domain (${returnPathDomain}) differs from From domain (${fromDomain}).`);
  }
  if (fromDomain && replyToDomain && fromDomain !== replyToDomain && !replyToDomain.endsWith(`.${fromDomain}`)) {
    warnings.push(`Reply-To domain (${replyToDomain}) differs from From domain (${fromDomain}) — replies would go elsewhere.`);
  }
  if (spf === "unknown" && dkim === "unknown" && dmarc === "unknown") {
    warnings.push("No Authentication-Results header was found, so SPF/DKIM/DMARC could not be verified from this snippet.");
  }

  const hardFail = spf === "fail" || dkim === "fail" || dmarc === "fail";
  const hasMismatch = Boolean(
    (fromDomain && returnPathDomain && fromDomain !== returnPathDomain) ||
      (fromDomain && replyToDomain && fromDomain !== replyToDomain),
  );
  const summary: EmailHeaderAnalysis["summary"] =
    hardFail || (hasMismatch && spf === "softfail")
      ? "Suspicious"
      : warnings.length > 0 && !(warnings.length === 1 && spf === "unknown")
        ? "Caution"
        : "Clean";

  return {
    from,
    fromDomain,
    returnPath,
    returnPathDomain,
    replyTo,
    replyToDomain,
    subject,
    messageId,
    hopCount,
    spf,
    dkim,
    dmarc,
    warnings,
    summary,
  };
}

export function defangUrl(input: string): string {
  return input
    .replace(/\bhttps:\/\//gi, "hxxps://")
    .replace(/\bhttp:\/\//gi, "hxxp://")
    .replace(/\./g, "[.]")
    .replace(/@/g, "[@]");
}

export function refangUrl(input: string): string {
  return input
    .replace(/\bhxxps:\/\//gi, "https://")
    .replace(/\bhxxp:\/\//gi, "http://")
    .replace(/\[\.\]/g, ".")
    .replace(/\[@\]/g, "@");
}

export const SAMPLE_PHISHING_HEADER = `From: Security Team <alert@bank-verify-demo.com>
Return-Path: <bounce@mailer-xyz.top>
Reply-To: helpdesk@gmail-support.top
Subject: Urgent: Account suspension notice
Message-ID: <9384712@mailer-xyz.top>
Received: from mail.mailer-xyz.top (198.51.100.42) by mx.example.com with ESMTPS
Received: from unknown (203.0.113.19) by mail.mailer-xyz.top with SMTP
Authentication-Results: mx.example.com; spf=fail smtp.mailfrom=mailer-xyz.top; dkim=fail; dmarc=fail header.from=bank-verify-demo.com`;
