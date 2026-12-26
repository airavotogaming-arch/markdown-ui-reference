import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2Off,
  Loader2,
  MailSearch,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  analyzeEmailHeaders,
  checkPasswordPwned,
  defangUrl,
  estimatePasswordEntropy,
  generateStrongPassword,
  refangUrl,
  SAMPLE_PHISHING_HEADER,
  type EmailHeaderAnalysis,
  type HeaderAuthStatus,
  type PasswordCheckResult,
} from "@/lib/security-tools";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/tools")({
  head: () => ({
    meta: [
      { title: "Security Tools — TraceVoid" },
      {
        name: "description",
        content:
          "Privacy-safe password breach check, strong password generator, email header analyzer, and URL defanger.",
      },
      { property: "og:title", content: "Security Tools — TraceVoid" },
      {
        property: "og:description",
        content:
          "Privacy-safe password breach check, strong password generator, email header analyzer, and URL defanger.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SecurityToolsPage,
});

function useCopyButton() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copy = async (text: string, key = "default") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // clipboard unavailable
    }
  };
  return { copiedKey, copy };
}

function SecurityToolsPage() {
  return (
    <PageShell
      title="Security Tools"
      intro="Quick privacy-safe utilities for checking password leaks, generating strong passwords, inspecting email headers, and defanging suspicious links."
    >
      <Tabs defaultValue="password" className="w-full space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-border bg-card/60 p-1 sm:grid-cols-4">
          <TabsTrigger value="password" className="gap-1.5 text-xs">
            <KeyRound className="size-3.5" /> Password Check
          </TabsTrigger>
          <TabsTrigger value="generator" className="gap-1.5 text-xs">
            <RefreshCw className="size-3.5" /> Generator
          </TabsTrigger>
          <TabsTrigger value="headers" className="gap-1.5 text-xs">
            <MailSearch className="size-3.5" /> Email Headers
          </TabsTrigger>
          <TabsTrigger value="defang" className="gap-1.5 text-xs">
            <Link2Off className="size-3.5" /> URL Defanger
          </TabsTrigger>
        </TabsList>

        <TabsContent value="password">
          <PasswordCheckTool />
        </TabsContent>
        <TabsContent value="generator">
          <PasswordGeneratorTool />
        </TabsContent>
        <TabsContent value="headers">
          <EmailHeaderTool />
        </TabsContent>
        <TabsContent value="defang">
          <UrlDefangerTool />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}

function PasswordCheckTool() {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PasswordCheckResult | null>(null);

  const liveStrength = password ? estimatePasswordEntropy(password) : null;

  const onCheck = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await checkPasswordPwned(password);
      setResult(res);
    } catch {
      setError("Could not reach the breach check service right now. Try again shortly.");
    } finally {
      setLoading(false);
    }
  };

  const strengthColor =
    liveStrength?.strength === "Very Strong" || liveStrength?.strength === "Strong"
      ? "bg-risk-low"
      : liveStrength?.strength === "Fair"
        ? "bg-risk-medium"
        : "bg-risk-critical";
  const strengthWidth =
    liveStrength?.strength === "Very Strong"
      ? "w-full"
      : liveStrength?.strength === "Strong"
        ? "w-3/4"
        : liveStrength?.strength === "Fair"
          ? "w-1/2"
          : "w-1/4";

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
      <div>
        <h2 className="text-base font-medium">Password Leak Check (k-Anonymity)</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Checks if a password appears in known public breaches. Your password is hashed locally in
          this browser — only the first 5 characters of the SHA-1 hash are sent to Have I Been
          Pwned.
        </p>
      </div>

      <form onSubmit={onCheck} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => {
              setPassword(e.currentTarget.value);
              setResult(null);
            }}
            placeholder="Enter a password to check…"
            aria-label="Password to check"
            className="pr-10"
            autoComplete="off"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <Button type="submit" disabled={!password || loading} className="shrink-0">
          {loading ? <Loader2 className="size-4 animate-spin" /> : "Check Exposure"}
        </Button>
      </form>

      {liveStrength && (
        <div className="space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
            <div className={cn("h-full rounded-full transition-all", strengthColor, strengthWidth)} />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Strength: <span className="font-medium text-foreground">{liveStrength.strength}</span>{" "}
              ({liveStrength.entropyBits} bits)
            </span>
            <span>Estimated crack time: {liveStrength.crackEstimate}</span>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}

      {result && (
        <div
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 text-sm",
            result.count > 0
              ? "border-risk-critical/40 bg-risk-critical/10"
              : "border-risk-low/35 bg-risk-low/10",
          )}
        >
          {result.count > 0 ? (
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-risk-critical" />
          ) : (
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-risk-low" />
          )}
          <div className="space-y-1">
            <p className="font-medium text-foreground">
              {result.count > 0
                ? `Exposed ${result.count.toLocaleString()} times in public breaches`
                : "Not found in known public breaches"}
            </p>
            <p className="text-xs text-muted-foreground">
              {result.count > 0
                ? "Do not use this password. Switch to a unique generated password and enable two-step verification."
                : "Still make sure it is unique to each account and long enough to resist guessing."}{" "}
              (Hash prefix checked: <code className="font-mono">{result.prefix}…</code>)
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function PasswordGeneratorTool() {
  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [generated, setGenerated] = useState(() =>
    generateStrongPassword({ length: 20, uppercase: true, lowercase: true, numbers: true, symbols: true }),
  );
  const { copiedKey, copy } = useCopyButton();

  const regenerate = (nextLen = length, opts = { uppercase, lowercase, numbers, symbols }) => {
    setGenerated(generateStrongPassword({ length: nextLen, ...opts }));
  };

  const strength = estimatePasswordEntropy(generated);

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card/60 p-5">
      <div>
        <h2 className="text-base font-medium">Strong Password Generator</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Generated locally using your browser&apos;s cryptographic random generator. Nothing is
          sent or stored.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex min-w-0 flex-1 items-center rounded-xl border border-border bg-surface px-3 py-2.5 font-mono text-sm break-all">
          {generated}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" onClick={() => regenerate()}>
            <RefreshCw className="size-4" /> New
          </Button>
          <Button type="button" onClick={() => void copy(generated, "pw")}>
            {copiedKey === "pw" ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copiedKey === "pw" ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Strength: <span className="font-medium text-foreground">{strength.strength}</span> (
          {strength.entropyBits} bits)
        </span>
        <span>Estimated crack time: {strength.crackEstimate}</span>
      </div>

      <div className="space-y-3 border-t border-border/70 pt-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Length</span>
            <span className="font-medium text-foreground">{length} characters</span>
          </div>
          <Slider
            min={12}
            max={48}
            step={1}
            value={[length]}
            onValueChange={(vals) => {
              const next = vals[0] ?? 20;
              setLength(next);
              regenerate(next);
            }}
          />
        </div>

        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          {[
            { label: "Uppercase (A–Z)", checked: uppercase, set: (v: boolean) => { setUppercase(v); regenerate(length, { uppercase: v, lowercase, numbers, symbols }); } },
            { label: "Lowercase (a–z)", checked: lowercase, set: (v: boolean) => { setLowercase(v); regenerate(length, { uppercase, lowercase: v, numbers, symbols }); } },
            { label: "Numbers (0–9)", checked: numbers, set: (v: boolean) => { setNumbers(v); regenerate(length, { uppercase, lowercase, numbers: v, symbols }); } },
            { label: "Symbols (!@#$…)", checked: symbols, set: (v: boolean) => { setSymbols(v); regenerate(length, { uppercase, lowercase, numbers, symbols: v }); } },
          ].map((opt) => (
            <label
              key={opt.label}
              className="flex items-center justify-between rounded-xl border border-border/70 bg-surface/60 px-3 py-2 text-xs"
            >
              <span>{opt.label}</span>
              <Switch checked={opt.checked} onCheckedChange={opt.set} />
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}

function authBadgeClass(status: HeaderAuthStatus): string {
  if (status === "pass") return "border-risk-low/40 bg-risk-low/10 text-risk-low";
  if (status === "fail" || status === "softfail") {
    return "border-risk-critical/40 bg-risk-critical/10 text-risk-critical";
  }
  return "border-border bg-surface text-muted-foreground";
}

function EmailHeaderTool() {
  const [raw, setRaw] = useState("");
  const [analysis, setAnalysis] = useState<EmailHeaderAnalysis | null>(null);

  const runAnalysis = (input = raw) => {
    if (!input.trim()) return;
    setAnalysis(analyzeEmailHeaders(input));
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-medium">Email Header Analyzer</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Paste raw email headers to check SPF, DKIM, DMARC results and detect spoofed From /
            Return-Path / Reply-To mismatches locally.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setRaw(SAMPLE_PHISHING_HEADER);
            runAnalysis(SAMPLE_PHISHING_HEADER);
          }}
        >
          Load sample
        </Button>
      </div>

      <Textarea
        value={raw}
        onChange={(e) => setRaw(e.currentTarget.value)}
        placeholder="Paste raw email headers (From, Return-Path, Reply-To, Authentication-Results, Received)…"
        className="min-h-36 font-mono text-xs"
        aria-label="Raw email headers"
      />

      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!raw.trim()} onClick={() => runAnalysis()}>
          Analyze Headers
        </Button>
        {raw && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setRaw("");
              setAnalysis(null);
            }}
          >
            Clear
          </Button>
        )}
      </div>

      {analysis && (
        <div className="space-y-3 border-t border-border/70 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                analysis.summary === "Suspicious"
                  ? "border-risk-critical/40 bg-risk-critical/10 text-risk-critical"
                  : analysis.summary === "Caution"
                    ? "border-risk-medium/40 bg-risk-medium/10 text-risk-medium"
                    : "border-risk-low/40 bg-risk-low/10 text-risk-low",
              )}
            >
              Verdict: {analysis.summary}
            </span>
            {(["spf", "dkim", "dmarc"] as const).map((k) => (
              <span
                key={k}
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase",
                  authBadgeClass(analysis[k]),
                )}
              >
                {k}: {analysis[k]}
              </span>
            ))}
            <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] text-muted-foreground">
              {analysis.hopCount} routing hop{analysis.hopCount === 1 ? "" : "s"}
            </span>
          </div>

          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            {[
              ["From", analysis.from ?? "—"],
              ["Return-Path", analysis.returnPath ?? "—"],
              ["Reply-To", analysis.replyTo ?? "—"],
              ["Subject", analysis.subject ?? "—"],
            ].map(([label, val]) => (
              <div key={label} className="rounded-xl border border-border/70 bg-surface/60 p-2.5">
                <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  {label}
                </dt>
                <dd className="mt-0.5 break-all text-foreground">{val}</dd>
              </div>
            ))}
          </dl>

          {analysis.warnings.length > 0 && (
            <ul className="space-y-1.5 rounded-xl border border-border bg-surface/50 p-3 text-xs">
              {analysis.warnings.map((w) => (
                <li key={w} className="flex gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span className="text-muted-foreground">{w}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function UrlDefangerTool() {
  const [input, setInput] = useState("https://secure-paytm-kyc.verify-user.xyz/login");
  const { copiedKey, copy } = useCopyButton();

  const defanged = defangUrl(input);
  const refanged = refangUrl(input);

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
      <div>
        <h2 className="text-base font-medium">URL Defanger &amp; Refanger</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Disable clickable links before sharing them in emails, tickets, or chats — or restore a
          defanged indicator safely as text.
        </p>
      </div>

      <Textarea
        value={input}
        onChange={(e) => setInput(e.currentTarget.value)}
        placeholder="Paste one or more URLs or email addresses…"
        className="min-h-24 font-mono text-xs"
        aria-label="URLs to defang or refang"
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-border/70 bg-surface/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Defanged (safe to share)
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => void copy(defanged, "defang")}
            >
              {copiedKey === "defang" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedKey === "defang" ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="break-all font-mono text-xs text-foreground">{defanged || "—"}</p>
        </div>

        <div className="space-y-2 rounded-xl border border-border/70 bg-surface/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Refanged (plain text)
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => void copy(refanged, "refang")}
            >
              {copiedKey === "refang" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedKey === "refang" ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="break-all font-mono text-xs text-foreground">{refanged || "—"}</p>
        </div>
      </div>
    </section>
  );
}
