import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { ChatRequestBody, ChatStreamLine } from "./chat-protocol";
import { buildDemoIncidents, type Check, type IncidentStatus, type Mode } from "./detection";

export type ChatMessage = { id: string; role: "user" | "assistant"; text: string; checks: Check[]; error?: string };
export type Thread = { id: string; title: string; mode: Mode; updatedAt: number; messages: ChatMessage[] };
export type ChatStatus = "ready" | "submitted" | "streaming" | "error";

type Store = {
  mode: Mode;
  setMode: (m: Mode) => void;
  threads: Thread[];
  activeThread: Thread | undefined;
  openThread: (id: string) => void;
  newChat: () => void;
  status: ChatStatus;
  /** fresh starts a new chat, optionally in another mode. */
  send: (text: string, fresh?: { mode: Mode }) => void;
  stop: () => void;
  incidentStatus: Record<string, IncidentStatus>;
  setIncidentStatus: (id: string, s: IncidentStatus) => void;
  previewOpen: boolean;
  previewTarget: string | null;
  previewCheck: Check | null;
  openPreview: (target: string, check?: Check | null) => void;
  setPreviewOpen: (open: boolean) => void;
  closePreview: () => void;
};

const Ctx = createContext<Store | null>(null);

// Guest sessions: everything lives in memory and is gone when the page closes.
export function ChatProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("personal");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<ChatStatus>("ready");
  const [incidentStatus, setStatuses] = useState<Record<string, IncidentStatus>>(() =>
    Object.fromEntries(buildDemoIncidents().map((i) => [i.id, "New" as IncidentStatus])),
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<string | null>(null);
  const [previewCheck, setPreviewCheck] = useState<Check | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const threadsRef = useRef(threads);
  threadsRef.current = threads;

  const openPreview = useCallback((target: string, check: Check | null = null) => {
    const clean = target.trim();
    if (!clean) return;
    setPreviewTarget(clean);
    setPreviewCheck(check);
    setPreviewOpen(true);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
  }, []);

  const patchMessage = useCallback((threadId: string, messageId: string, patch: (m: ChatMessage) => ChatMessage) => {
    setThreads((all) =>
      all.map((t) => (t.id === threadId ? { ...t, messages: t.messages.map((m) => (m.id === messageId ? patch(m) : m)) } : t)),
    );
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus("ready");
  }, []);

  const send = useCallback(
    (raw: string, fresh?: { mode: Mode }) => {
      const text = raw.trim();
      if (!text || abortRef.current) return;
      const existing = fresh ? undefined : threadsRef.current.find((t) => t.id === activeId);
      const threadId = existing?.id ?? crypto.randomUUID();
      const threadMode = existing?.mode ?? fresh?.mode ?? mode;
      if (fresh) setMode(fresh.mode);
      const userMsg: ChatMessage = { id: crypto.randomUUID(), role: "user", text, checks: [] };
      const reply: ChatMessage = { id: crypto.randomUUID(), role: "assistant", text: "", checks: [] };
      const history = [...(existing?.messages ?? []).filter((m) => m.text), userMsg];

      setThreads((all) => {
        const rest = all.filter((t) => t.id !== threadId);
        const base = existing ?? { id: threadId, title: text.slice(0, 60), mode: threadMode, updatedAt: 0, messages: [] };
        return [{ ...base, updatedAt: Date.now(), messages: [...base.messages, userMsg, reply] }, ...rest];
      });
      setActiveId(threadId);
      setStatus("submitted");

      const controller = new AbortController();
      abortRef.current = controller;
      const fail = (message: string) => {
        patchMessage(threadId, reply.id, (m) => ({ ...m, error: message }));
        setStatus("error");
      };

      void (async () => {
        try {
          const body: ChatRequestBody = { mode: threadMode, messages: history.map((m) => ({ role: m.role, content: m.text })) };
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          if (!res.ok || !res.body) return fail("The assistant could not be reached. Please try again.");
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "";
          let failed = false;
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const raw of lines) {
              if (!raw) continue;
              const line = JSON.parse(raw) as ChatStreamLine;
              if (line.type === "checks") {
                patchMessage(threadId, reply.id, (m) => ({ ...m, checks: line.checks }));
                const previewable = line.checks.find((c) => c.kind === "link" || c.kind === "exposure");
                if (previewable) {
                  setPreviewTarget(previewable.target);
                  setPreviewCheck(previewable);
                  if (typeof window !== "undefined" && window.innerWidth >= 1024) {
                    setPreviewOpen(true);
                  }
                }
              } else if (line.type === "delta") {
                setStatus("streaming");
                patchMessage(threadId, reply.id, (m) => ({ ...m, text: m.text + line.text }));
              } else if (line.type === "error") {
                failed = true;
                fail(line.message);
              }
            }
          }
          if (!failed) setStatus("ready");
        } catch (err) {
          if (!(err instanceof DOMException && err.name === "AbortError")) fail("The connection dropped. Please try again.");
        } finally {
          if (abortRef.current === controller) abortRef.current = null;
        }
      })();
    },
    [activeId, mode, patchMessage],
  );

  const value = useMemo<Store>(
    () => ({
      mode,
      setMode: (m) => {
        stop();
        setMode(m);
        setActiveId(null);
      },
      threads,
      activeThread: threads.find((t) => t.id === activeId),
      openThread: (id) => {
        stop();
        const t = threadsRef.current.find((x) => x.id === id);
        if (t) setMode(t.mode);
        setActiveId(id);
      },
      newChat: () => {
        stop();
        setActiveId(null);
      },
      status,
      send,
      stop,
      incidentStatus,
      setIncidentStatus: (id, s) => setStatuses((prev) => ({ ...prev, [id]: s })),
      previewOpen,
      previewTarget,
      previewCheck,
      openPreview,
      setPreviewOpen,
      closePreview,
    }),
    [
      mode,
      threads,
      activeId,
      status,
      send,
      stop,
      incidentStatus,
      previewOpen,
      previewTarget,
      previewCheck,
      openPreview,
      closePreview,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChat(): Store {
  const store = useContext(Ctx);
  if (!store) throw new Error("useChat must be used inside ChatProvider");
  return store;
}
