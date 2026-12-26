import { createFileRoute } from "@tanstack/react-router";
import { FileText, Globe, Mail, MailWarning, ShieldAlert, UserSearch, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { BrandMark } from "@/components/brand-mark";
import { CheckCard } from "@/components/check-card";
import { useChat } from "@/lib/chat-store";
import { demoSuspiciousEmail } from "@/lib/demo-data";
import type { Mode } from "@/lib/detection";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CyberSathi AI — Your cybersecurity assistant" },
      { name: "description", content: "Ask one AI assistant to check suspicious links, messages and email exposure, and learn what to do next." },
      { property: "og:title", content: "CyberSathi AI — Your cybersecurity assistant" },
      { property: "og:description", content: "Check suspicious links, messages and email exposure through one simple chat." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Starter = { icon: LucideIcon; label: string; prompt: string };

const starters: Record<Mode, Starter[]> = {
  personal: [
    { icon: Globe, label: "Is this website safe?", prompt: "Is this website safe? http://secure-paytm-kyc.verify-user.xyz/login" },
    { icon: MailWarning, label: "Is this message a scam?", prompt: "Is this message a scam?\n\nDear customer, your bank account will be blocked today. Verify your KYC immediately at http://sbi-kyc-update.top/verify and share the OTP." },
    { icon: UserSearch, label: "Has my email been exposed?", prompt: "Has my email student.demo@example.com been exposed?" },
  ],
  business: [
    { icon: UserSearch, label: "Are any administrator accounts exposed?", prompt: "Has admin@demotech.com appeared in an exposure record?" },
    { icon: MailWarning, label: "Analyse a suspicious email sent to an employee", prompt: `Analyse this suspicious email sent to our employee:\n\n${demoSuspiciousEmail}` },
    { icon: FileText, label: "Prepare a security report for our administrator", prompt: "Prepare a security report for our administrator covering the open incidents, highest risk first." },
  ],
};

const quick: Record<Mode, Starter[]> = {
  personal: [
    { icon: Mail, label: "Check Email", prompt: "Is this email genuine or phishing?\n\n" },
    { icon: Globe, label: "Scan Website", prompt: "Is this website safe? " },
    { icon: UserSearch, label: "Check Exposure", prompt: "Has this email address been exposed? " },
  ],
  business: [
    { icon: Mail, label: "Check Email", prompt: "Analyse this suspicious email sent to our employee:\n\n" },
    { icon: Globe, label: "Check Domain", prompt: "Is this website impersonating our company? " },
    { icon: ShieldAlert, label: "Top Risks", prompt: "Which of our assets have the highest risk right now, and what should we do first?" },
  ],
};

function Index() {
  const { mode, activeThread, status, send, stop } = useChat();
  const [input, setInput] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const messages = activeThread?.messages ?? [];
  const busy = status === "submitted" || status === "streaming";
  const threadMode = activeThread?.mode ?? mode;

  const focusInput = () => boxRef.current?.querySelector("textarea")?.focus();
  // Keep the cursor in the message box: on open, after a reply, and when switching chats.
  useEffect(() => {
    if (!busy) focusInput();
  }, [busy, activeThread?.id, mode]);

  const submit = (text: string) => {
    if (!text.trim() || busy) return;
    send(text);
    setInput("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {messages.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6">
          <BrandMark className="size-14 drop-shadow-[0_0_24px_var(--primary-glow)]" />
          <p className="mt-8 text-xl text-muted-foreground sm:text-2xl">Welcome to CyberSathi AI</p>
          <h1 className="mt-2 text-center text-3xl font-normal tracking-tight sm:text-5xl">
            {mode === "business" ? "How Can I Protect Your Company?" : "How Can I Protect You?"}
          </h1>
          <div className="mt-10 grid w-full max-w-3xl gap-3 sm:grid-cols-3">
            {starters[mode].map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => submit(s.prompt)}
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
                    <MessageContent className="whitespace-pre-wrap">{m.text}</MessageContent>
                  ) : (
                    <MessageContent className="w-full gap-3">
                      {m.checks.map((c) => (
                        <CheckCard key={c.id} check={c} />
                      ))}
                      {m.text && <MessageResponse>{m.text}</MessageResponse>}
                      {last && status === "submitted" && !m.text && (
                        <Shimmer>{m.checks.length ? "Explaining the results…" : "Checking…"}</Shimmer>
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
        <div className="rounded-[1.25rem] bg-brand p-px shadow-glow">
          <PromptInput
            onSubmit={(message) => submit(message.text)}
            className="rounded-[calc(1.25rem-1px)] bg-background [&_[data-slot=input-group]]:rounded-[calc(1.25rem-1px)] [&_[data-slot=input-group]]:border-0 [&_[data-slot=input-group]]:bg-background [&_[data-slot=input-group]]:shadow-none"
          >
            <PromptInputTextarea
              autoFocus
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder={threadMode === "business" ? "Ask anything about your company's cybersecurity..." : "Ask anything about your cybersecurity..."}
              aria-label="Message"
            />
            <PromptInputFooter>
              <PromptInputTools className="flex-wrap">
                {quick[threadMode].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => { setInput(q.prompt); focusInput(); }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                  >
                    <q.icon className="size-3.5" /> {q.label}
                  </button>
                ))}
              </PromptInputTools>
              <PromptInputSubmit
                status={status}
                onStop={stop}
                disabled={!busy && !input.trim()}
                className="bg-brand text-primary-foreground"
              />
            </PromptInputFooter>
          </PromptInput>
        </div>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          Checks combine rule-based analysis, live DNS, and public breach lookup (private dark-web forums are not scanned directly). No result is not a guarantee of safety.
        </p>
      </div>
    </div>
  );
}
