import {
  ArrowRight,
  ClipboardPaste,
  FileText,
  Globe,
  ImagePlus,
  Lock,
  Mail,
  MailWarning,
  ShieldCheck,
  UserSearch,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { ChatAttachment } from "@/lib/chat-store";
import { demoSuspiciousEmail } from "@/lib/demo-data";
import type { Mode } from "@/lib/detection";
import { extractFileContent } from "@/lib/file-extract";

export type CheckDialogKind = "link" | "email" | "message";

const LINK_EXAMPLES = [
  { label: "Official bank", value: "https://onlinesbi.sbi.bank.in/" },
  { label: "Scam link demo", value: "http://secure-paytm-kyc.verify-user.xyz/login" },
];

const EMAIL_EXAMPLES = [
  { label: "Public breach test", value: "test@example.com" },
];

const MESSAGE_DEMO =
  "Dear customer, your bank account will be blocked today. Verify your KYC immediately at http://sbi-kyc-update.top/verify and share the OTP.";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export async function fileToChatAttachment(
  file: File,
  options?: { enableOcr?: boolean; onProgress?: (label: string) => void },
): Promise<ChatAttachment> {
  const id = crypto.randomUUID();
  const extracted = await extractFileContent(file, options);

  if (file.type.startsWith("image/")) {
    const previewUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
    return {
      id,
      kind: "image",
      name: file.name,
      size: file.size,
      previewUrl,
      ...(extracted.text ? { extractedText: extracted.text, extractMethod: "ocr" as const } : {}),
    };
  }

  return {
    id,
    kind: "file",
    name: file.name,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
    ...(extracted.text
      ? {
          extractedText: extracted.text,
          ...(extracted.method === "pdf" || extracted.method === "text"
            ? { extractMethod: extracted.method }
            : {}),
        }
      : {}),
  };
}

export function ScanLinkDialog({
  open,
  kind,
  onOpenChange,
  mode,
  onSubmit,
}: {
  open: boolean;
  kind: CheckDialogKind;
  onOpenChange: (open: boolean) => void;
  mode: Mode;
  onSubmit: (prompt: string, attachments?: ChatAttachment[]) => void;
}) {
  const [value, setValue] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [extractingLabel, setExtractingLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setValue("");
      setAttachments([]);
      setExtractingLabel(null);
      const timer = setTimeout(() => {
        if (kind === "message") textareaRef.current?.focus();
        else inputRef.current?.focus();
      }, 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open, kind]);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(1100px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg)`;
  };

  const resetTilt = () => {
    const el = cardRef.current;
    if (el) el.style.transform = "perspective(1100px) rotateX(0deg) rotateY(0deg)";
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setValue(text.trim());
        setError(null);
        if (kind === "message") textareaRef.current?.focus();
        else inputRef.current?.focus();
      }
    } catch {
      if (kind === "message") textareaRef.current?.focus();
      else inputRef.current?.focus();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("Please attach a file smaller than 10 MB.");
      return;
    }
    setError(null);
    setExtractingLabel(`Reading ${file.name}…`);
    try {
      const att = await fileToChatAttachment(file, {
        onProgress: (label) => setExtractingLabel(label),
      });
      setAttachments((prev) => [...prev.slice(0, 3), att]);
    } finally {
      setExtractingLabel(null);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = value.trim();

    if (kind === "link") {
      if (!clean) {
        setError("Please paste a website link or domain (like example.com).");
        inputRef.current?.focus();
        return;
      }
      if (!/[a-z0-9-]+\.[a-z]{2,}/i.test(clean) && !/^\d{1,3}(\.\d{1,3}){3}/.test(clean)) {
        setError("That doesn't look like a valid website address yet.");
        inputRef.current?.focus();
        return;
      }
      const prompt =
        mode === "business"
          ? `Is this website impersonating our company? ${clean}`
          : `Is this website safe? ${clean}`;
      onOpenChange(false);
      onSubmit(prompt);
      return;
    }

    if (kind === "email") {
      if (!clean || !EMAIL_RE.test(clean)) {
        setError("Please enter a valid email address (like name@gmail.com).");
        inputRef.current?.focus();
        return;
      }
      const prompt =
        mode === "business"
          ? `Has ${clean} appeared in an exposure record?`
          : `Has my email ${clean} been exposed?`;
      onOpenChange(false);
      onSubmit(prompt);
      return;
    }

    // Message / screenshot check
    if (!clean && attachments.length === 0) {
      setError("Paste a suspicious message/email or attach a screenshot/PDF.");
      textareaRef.current?.focus();
      return;
    }
    const prompt = clean
      ? mode === "business"
        ? `Analyse this suspicious email sent to our employee:\n\n${clean}`
        : `Is this message a scam?\n\n${clean}`
      : mode === "business"
        ? "Please analyse the attached suspicious email screenshot/document."
        : "Is the message in the attached screenshot/document a scam?";
    onOpenChange(false);
    onSubmit(prompt, attachments);
  };

  const Icon = kind === "link" ? Globe : kind === "email" ? UserSearch : MailWarning;
  const title =
    kind === "link"
      ? mode === "business"
        ? "Check a suspicious domain"
        : "Is this website safe?"
      : kind === "email"
        ? mode === "business"
          ? "Check account exposure"
          : "Has your email been exposed?"
        : mode === "business"
          ? "Analyse suspicious email"
          : "Is this message a scam?";
  const subtitle =
    kind === "link"
      ? "Paste any link or domain. TraceVoid checks live DNS, TLS certificates, phishing feeds, and opens a safe preview."
      : kind === "email"
        ? "Enter your email address to check public data breaches (XposedOrNot), exposed data types, and mail DNS security."
        : "Paste the SMS, WhatsApp, or email text below — and optionally attach a screenshot or PDF for your record.";
  const submitLabel =
    kind === "link" ? "Scan Website" : kind === "email" ? "Check Exposure" : "Analyze Message";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md border-0 bg-transparent p-0 shadow-none sm:max-w-[480px] [&>button]:hidden">
        <div
          ref={cardRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={resetTilt}
          className="group relative rounded-[28px] bg-gradient-to-br from-primary/80 via-primary-glow/60 to-white/10 p-[1.5px] shadow-[0_34px_90px_-18px_color-mix(in_oklab,var(--primary-glow)_58%,transparent),0_22px_50px_-14px_rgba(0,0,0,0.88)] transition-transform duration-200 ease-out [transform-style:preserve-3d]"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-6 -z-10 rounded-[40px] bg-[radial-gradient(60%_55%_at_50%_15%,color-mix(in_oklab,var(--primary-glow)_38%,transparent),transparent_72%)] blur-2xl"
          />

          <div className="relative overflow-hidden rounded-[26.5px] bg-gradient-to-b from-[#2b2633] via-[#1f1c24] to-[#17151b] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_-10px_28px_rgba(0,0,0,0.45)]">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(75%_100%_at_50%_0%,color-mix(in_oklab,var(--primary)_22%,transparent),transparent_75%)]"
            />

            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close"
              className="absolute top-4 right-4 z-10 flex size-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-muted-foreground shadow-[0_4px_12px_rgba(0,0,0,0.35)] transition-all hover:scale-105 hover:border-primary/50 hover:text-foreground"
            >
              <X className="size-4" />
            </button>

            {/* Elevated 3D icon badge */}
            <div className="relative flex flex-col items-center text-center [transform:translateZ(24px)]">
              <div className="relative mb-4 flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary via-primary-glow to-[#6d28d9] p-[1.5px] shadow-[0_18px_36px_-8px_color-mix(in_oklab,var(--primary-glow)_70%,transparent),0_8px_16px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.45)]">
                <div className="flex size-full items-center justify-center rounded-[14.5px] bg-gradient-to-br from-[#342640] to-[#1e1826] shadow-[inset_0_2px_10px_rgba(255,255,255,0.12)]">
                  <Icon className="size-7 text-primary drop-shadow-[0_0_12px_var(--primary-glow)]" />
                </div>
                <span className="absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full border border-white/20 bg-gradient-to-br from-risk-low to-emerald-700 text-background shadow-[0_4px_12px_rgba(0,0,0,0.5)]">
                  <ShieldCheck className="size-3.5" />
                </span>
              </div>

              <DialogTitle className="text-xl font-medium tracking-tight text-foreground">
                {title}
              </DialogTitle>
              <DialogDescription className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted-foreground">
                {subtitle}
              </DialogDescription>
            </div>

            <form
              onSubmit={handleSubmit}
              className="relative mt-5 space-y-3 [transform:translateZ(18px)]"
            >
              {kind === "message" ? (
                <>
                  <div className="rounded-2xl border border-white/12 bg-[#141218] p-2.5 shadow-[inset_0_2px_8px_rgba(0,0,0,0.65),0_1px_0_rgba(255,255,255,0.06)] transition-all focus-within:border-primary/70 focus-within:shadow-[inset_0_2px_8px_rgba(0,0,0,0.65),0_0_0_3px_color-mix(in_oklab,var(--primary)_22%,transparent)]">
                    <textarea
                      ref={textareaRef}
                      value={value}
                      onChange={(e) => {
                        setValue(e.currentTarget.value);
                        if (error) setError(null);
                      }}
                      placeholder="Paste suspicious email, SMS, or WhatsApp message here…"
                      aria-label="Suspicious message text"
                      className="min-h-24 w-full resize-none bg-transparent text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                      <div className="flex flex-wrap gap-1.5">
                        <input
                          ref={fileRef}
                          type="file"
                          accept="image/*,.pdf,.txt,.eml,.log"
                          className="hidden"
                          onChange={(e) => void handleFileChange(e)}
                        />
                        <button
                          type="button"
                          onClick={() => fileRef.current?.click()}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                        >
                          <ImagePlus className="size-3.5 text-primary" />
                          Attach SS / PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePaste()}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                        >
                          <ClipboardPaste className="size-3.5" />
                          Paste
                        </button>
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {extractingLabel ?? "PDF & image text auto-read · Max 10 MB"}
                      </span>
                    </div>
                  </div>

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((att) => (
                        <span
                          key={att.id}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2 py-1 text-[11px] text-foreground"
                        >
                          {att.kind === "image" && att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="size-5 rounded object-cover"
                            />
                          ) : (
                            <FileText className="size-3.5 shrink-0 text-primary" />
                          )}
                          <span className="max-w-[160px] truncate">
                            {att.kind === "location" ? att.label : att.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                            }
                            aria-label={`Remove ${att.kind === "location" ? att.label : att.name}`}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="relative flex items-center rounded-2xl border border-white/12 bg-[#141218] p-1 shadow-[inset_0_2px_8px_rgba(0,0,0,0.65),0_1px_0_rgba(255,255,255,0.06)] transition-all focus-within:border-primary/70 focus-within:shadow-[inset_0_2px_8px_rgba(0,0,0,0.65),0_0_0_3px_color-mix(in_oklab,var(--primary)_22%,transparent)]">
                  {kind === "email" ? (
                    <Mail className="ml-2.5 size-4 shrink-0 text-primary/80" />
                  ) : (
                    <Lock className="ml-2.5 size-4 shrink-0 text-primary/80" />
                  )}
                  <input
                    ref={inputRef}
                    type={kind === "email" ? "email" : "text"}
                    value={value}
                    onChange={(e) => {
                      setValue(e.currentTarget.value);
                      if (error) setError(null);
                    }}
                    placeholder={
                      kind === "email"
                        ? "you@example.com"
                        : "https://example.com or domain.com"
                    }
                    aria-label={kind === "email" ? "Email address to check" : "Website link to check"}
                    className="h-10 min-w-0 flex-1 bg-transparent px-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePaste()}
                    className="mr-1 inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 text-[11px] font-medium text-muted-foreground shadow-[0_2px_6px_rgba(0,0,0,0.3)] transition-colors hover:border-primary/50 hover:text-foreground"
                  >
                    <ClipboardPaste className="size-3.5" />
                    Paste
                  </button>
                </div>
              )}

              {error && <p className="px-1 text-xs text-risk-critical">{error}</p>}

              {/* Quick sample chips */}
              <div className="flex flex-wrap items-center gap-1.5 px-0.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground">Try:</span>
                {kind === "link" &&
                  LINK_EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => {
                        setValue(ex.value);
                        setError(null);
                        inputRef.current?.focus();
                      }}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-muted-foreground shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-all hover:-translate-y-px hover:border-primary/50 hover:text-foreground"
                    >
                      {ex.label}
                    </button>
                  ))}
                {kind === "email" &&
                  EMAIL_EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => {
                        setValue(ex.value);
                        setError(null);
                        inputRef.current?.focus();
                      }}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-muted-foreground shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-all hover:-translate-y-px hover:border-primary/50 hover:text-foreground"
                    >
                      {ex.label}
                    </button>
                  ))}
                {kind === "message" && (
                  <button
                    type="button"
                    onClick={() => {
                      setValue(mode === "business" ? demoSuspiciousEmail : MESSAGE_DEMO);
                      setError(null);
                      textareaRef.current?.focus();
                    }}
                    className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-muted-foreground shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-all hover:-translate-y-px hover:border-primary/50 hover:text-foreground"
                  >
                    {mode === "business" ? "Sample phishing email" : "Sample scam SMS"}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="h-10 flex-1 rounded-xl border border-white/10 bg-white/[0.04] text-sm font-medium text-muted-foreground shadow-[0_4px_10px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.06)] transition-all hover:bg-white/[0.08] hover:text-foreground active:translate-y-px"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex h-10 flex-[1.5] items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-medium text-primary-foreground shadow-[0_10px_24px_-6px_color-mix(in_oklab,var(--primary-glow)_75%,transparent),0_4px_0_color-mix(in_oklab,var(--primary-glow)_42%,#1a1026),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0.5 active:shadow-[0_4px_12px_-4px_color-mix(in_oklab,var(--primary-glow)_65%,transparent),0_1px_0_color-mix(in_oklab,var(--primary-glow)_42%,#1a1026)]"
                >
                  {submitLabel}
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
