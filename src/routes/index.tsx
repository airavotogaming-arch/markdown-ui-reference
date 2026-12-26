import { createFileRoute } from "@tanstack/react-router";
import {
  FileText,
  Globe,
  ImagePlus,
  Loader2,
  Mail,
  MailWarning,
  MapPin,
  Plus,
  ShieldAlert,
  UserSearch,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input";
import { BrandMark } from "@/components/brand-mark";
import { CheckCard } from "@/components/check-card";
import { CheckingIndicator } from "@/components/checking-indicator";
import { IncidentReportCard } from "@/components/incident-report-card";
import {
  fileToChatAttachment,
  ScanLinkDialog,
  type CheckDialogKind,
} from "@/components/scan-link-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useChat, type ChatAttachment } from "@/lib/chat-store";
import type { Mode } from "@/lib/detection";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TraceVoid — Your cybersecurity assistant" },
      { name: "description", content: "Ask one AI assistant to check suspicious links, messages and email exposure, and learn what to do next." },
      { property: "og:title", content: "TraceVoid — Your cybersecurity assistant" },
      { property: "og:description", content: "Check suspicious links, messages and email exposure through one simple chat." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Starter = { icon: LucideIcon; label: string; prompt: string; dialog?: CheckDialogKind };

const starters: Record<Mode, Starter[]> = {
  personal: [
    { icon: Globe, label: "Is this website safe?", prompt: "", dialog: "link" },
    { icon: MailWarning, label: "Is this message a scam?", prompt: "", dialog: "message" },
    { icon: UserSearch, label: "Has my email been exposed?", prompt: "", dialog: "email" },
  ],
  business: [
    { icon: UserSearch, label: "Are any administrator accounts exposed?", prompt: "", dialog: "email" },
    { icon: MailWarning, label: "Analyse a suspicious email sent to an employee", prompt: "", dialog: "message" },
    { icon: FileText, label: "Prepare a security report for our administrator", prompt: "Prepare a security report for our administrator covering the open incidents, highest risk first." },
  ],
};

const quick: Record<Mode, Starter[]> = {
  personal: [
    { icon: Mail, label: "Check Message", prompt: "", dialog: "message" },
    { icon: Globe, label: "Scan Website", prompt: "", dialog: "link" },
    { icon: UserSearch, label: "Check Exposure", prompt: "", dialog: "email" },
  ],
  business: [
    { icon: Mail, label: "Check Email", prompt: "", dialog: "message" },
    { icon: Globe, label: "Check Domain", prompt: "", dialog: "link" },
    { icon: ShieldAlert, label: "Top Risks", prompt: "Which of our assets have the highest risk right now, and what should we do first?" },
  ],
};

function safeMapHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function AttachmentChip({
  att,
  onRemove,
}: {
  att: ChatAttachment;
  onRemove?: () => void;
}) {
  const content = (
    <>
      {att.kind === "image" && att.previewUrl ? (
        <img
          src={att.previewUrl}
          alt={att.name}
          className="size-6 shrink-0 rounded object-cover"
        />
      ) : att.kind === "location" ? (
        <MapPin className="size-3.5 shrink-0 text-primary" />
      ) : (
        <FileText className="size-3.5 shrink-0 text-primary" />
      )}
      <span className="max-w-[160px] truncate">
        {att.kind === "location" ? att.label : att.name}
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${att.kind === "location" ? att.label : att.name}`}
          className="ml-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      )}
    </>
  );

  const chipClass =
    "inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface/80 px-2 py-1 text-[11px] text-foreground";

  if (att.kind === "location" && !onRemove) {
    const href = safeMapHref(att.mapUrl);
    if (href) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${chipClass} transition-colors hover:border-primary/50 hover:text-primary`}
        >
          {content}
        </a>
      );
    }
  }

  return <span className={chipClass}>{content}</span>;
}

function Index() {
  const { mode, activeThread, status, send, stop } = useChat();
  const [input, setInput] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [locating, setLocating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogKind, setDialogKind] = useState<CheckDialogKind>("link");
  const boxRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const messages = activeThread?.messages ?? [];
  const busy = status === "submitted" || status === "streaming";
  const threadMode = activeThread?.mode ?? mode;

  const focusInput = () => boxRef.current?.querySelector("textarea")?.focus();
  // Keep the cursor in the message box: on open, after a reply, and when switching chats.
  useEffect(() => {
    if (!busy && !dialogOpen) focusInput();
  }, [busy, activeThread?.id, mode, dialogOpen]);

  const openCheckDialog = (kind: CheckDialogKind) => {
    setDialogKind(kind);
    setDialogOpen(true);
  };

  const submit = (text: string, extraAttachments?: ChatAttachment[]) => {
    const attachments = extraAttachments ?? pendingAttachments;
    if ((!text.trim() && attachments.length === 0) || busy) return;
    send(text, attachments.length > 0 ? { attachments } : undefined);
    setInput("");
    if (!extraAttachments) setPendingAttachments([]);
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    const next: ChatAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name} is larger than 10 MB.`);
        continue;
      }
      next.push(await fileToChatAttachment(file));
    }
    if (next.length > 0) {
      setPendingAttachments((prev) => [...prev, ...next].slice(0, 4));
      focusInput();
    }
  };

  const handleShareLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Location is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        const att: ChatAttachment = {
          id: crypto.randomUUID(),
          kind: "location",
          label: `${lat}, ${lng}`,
          lat,
          lng,
          mapUrl: `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`,
        };
        setPendingAttachments((prev) => [
          ...prev.filter((item) => item.kind !== "location"),
          att,
        ]);
        toast.success("Location attached to your message.");
        focusInput();
      },
      () => {
        setLocating(false);
        toast.error("Could not access location. Allow location permission and try again.");
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {messages.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6">
          <BrandMark className="size-14 drop-shadow-[0_0_24px_var(--primary-glow)]" />
          <p className="mt-8 text-xl text-muted-foreground sm:text-2xl">Welcome to TraceVoid</p>
          <h1 className="mt-2 text-center text-3xl font-normal tracking-tight sm:text-5xl">
            {mode === "business" ? "How Can I Protect Your Company?" : "How Can I Protect You?"}
          </h1>
          <div className="mt-10 grid w-full max-w-3xl gap-3 sm:grid-cols-3">
            {starters[mode].map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => (s.dialog ? openCheckDialog(s.dialog) : submit(s.prompt))}
                className="flex min-h-28 flex-col justify-between gap-4 rounded-2xl border border-border bg-card/60 p-4 text-left text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
              >
                {s.label}
                <s.icon className="size-5" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <Conversation className="min-h-0 flex-1">
          <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-6">
            {messages.map((m, i) => {
              const last = i === messages.length - 1;
              return (
                <Message key={m.id} from={m.role}>
                  {m.role === "user" ? (
                    <MessageContent className="gap-2 whitespace-pre-wrap">
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.attachments.map((att) => (
                            <AttachmentChip key={att.id} att={att} />
                          ))}
                        </div>
                      )}
                      {m.text}
                    </MessageContent>
                  ) : (
                    <MessageContent className="w-full gap-3">
                      {m.checks.map((c) => (
                        <CheckCard key={c.id} check={c} />
                      ))}
                      {m.text && <MessageResponse>{m.text}</MessageResponse>}
                      {last && status === "submitted" && !m.text && (
                        <CheckingIndicator hasChecks={m.checks.length > 0} />
                      )}
                      {m.checks.length > 0 && !(last && busy) && (
                        <IncidentReportCard
                          checks={m.checks}
                          mode={threadMode}
                          summaryText={m.text}
                          userText={messages[i - 1]?.role === "user" ? (messages[i - 1]?.text ?? "") : ""}
                          attachments={
                            messages[i - 1]?.role === "user"
                              ? (messages[i - 1]?.attachments ?? [])
                              : []
                          }
                        />
                      )}
                      {m.error && <p className="text-sm text-destructive">{m.error}</p>}
                    </MessageContent>
                  )}
                </Message>
              );
            })}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      )}

      <div ref={boxRef} className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-4">
        {/* Hidden file pickers for the + add-on menu */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => void handleFilePick(e)}
        />
        <input
          ref={docInputRef}
          type="file"
          accept=".pdf,.txt,.eml,.log,.csv,application/pdf,text/plain"
          multiple
          className="hidden"
          onChange={(e) => void handleFilePick(e)}
        />

        <div className="rounded-[1.25rem] bg-brand p-px shadow-glow">
          <PromptInput
            onSubmit={(message) => submit(message.text)}
            className="rounded-[calc(1.25rem-1px)] bg-background [&_[data-slot=input-group]]:rounded-[calc(1.25rem-1px)] [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:bg-background [&_[data-slot=input-group]]:shadow-none"
          >
            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-3 pt-2.5">
                {pendingAttachments.map((att) => (
                  <AttachmentChip
                    key={att.id}
                    att={att}
                    onRemove={() =>
                      setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))
                    }
                  />
                ))}
              </div>
            )}
            <PromptInputTextarea
              autoFocus
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder={threadMode === "business" ? "Ask anything about your company's cybersecurity..." : "Ask anything about your cybersecurity..."}
              aria-label="Message"
            />
            <PromptInputFooter>
              <PromptInputTools className="flex-wrap">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Add attachment or quick check"
                      title="Attach screenshot, PDF, location or run check"
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface/70 text-foreground transition-colors hover:border-primary/60 hover:text-primary"
                    >
                      {locating ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Plus className="size-3.5" />
                      )}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" side="top" className="w-56">
                    <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      Attach to chat
                    </DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => imageInputRef.current?.click()}>
                      <ImagePlus className="size-4 text-primary" />
                      <span>Screenshot (Image)</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => docInputRef.current?.click()}>
                      <FileText className="size-4 text-primary" />
                      <span>PDF / Document (.pdf, .txt, .eml)</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleShareLocation} disabled={locating}>
                      <MapPin className="size-4 text-primary" />
                      <span>{locating ? "Getting location…" : "Share Location"}</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      Guided Checks
                    </DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => openCheckDialog("link")}>
                      <Globe className="size-4" />
                      <span>Check Website Link</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => openCheckDialog("email")}>
                      <UserSearch className="size-4" />
                      <span>Check Email Exposure</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => openCheckDialog("message")}>
                      <MailWarning className="size-4" />
                      <span>Check Message / Screenshot</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                {quick[threadMode].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => {
                      if (q.dialog) {
                        openCheckDialog(q.dialog);
                      } else {
                        setInput(q.prompt);
                        focusInput();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                  >
                    <q.icon className="size-3.5" /> {q.label}
                  </button>
                ))}
              </PromptInputTools>
              <PromptInputSubmit
                status={status}
                onStop={stop}
                disabled={!busy && !input.trim() && pendingAttachments.length === 0}
                className="bg-brand text-primary-foreground"
              />
            </PromptInputFooter>
          </PromptInput>
        </div>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Checks combine rule-based analysis, live DNS, and public breach lookup (private dark-web forums are not scanned directly). No result is not a guarantee of safety.
        </p>
      </div>
      <ScanLinkDialog
        open={dialogOpen}
        kind={dialogKind}
        onOpenChange={setDialogOpen}
        mode={mode}
        onSubmit={submit}
      />
    </div>
  );
}
