import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { ChatRequestBody, ChatStreamLine, ResponseStyle } from "./chat-protocol";
import { buildDemoIncidents, type Check, type IncidentStatus, type Mode, type RiskLevel } from "./detection";

import {
  applyThemeVariables,
  DEFAULT_THEME_SETTINGS,
  normalizeHex,
  SURFACE_MOODS,
  THEME_PRESETS,
  type GlowIntensity,
  type SurfaceMoodId,
  type ThemePresetId,
} from "./theme-colors";

export type ReportRegion = "thane" | "india" | "us" | "global";

export type AppPreferences = {
  defaultRegion: ReportRegion;
  autoOpenPreview: boolean;
  autoOpenTraceBox: boolean;
  autoOcrImages: boolean;
  defangReports: boolean;
  includeEvidenceInReports: boolean;
  responseStyle: ResponseStyle;
  themePreset: ThemePresetId;
  customAccentHex: string;
  surfaceMood: SurfaceMoodId;
  glowIntensity: GlowIntensity;
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  defaultRegion: "thane",
  autoOpenPreview: true,
  autoOpenTraceBox: false,
  autoOcrImages: true,
  defangReports: false,
  includeEvidenceInReports: true,
  responseStyle: "concise",
  ...DEFAULT_THEME_SETTINGS,
};

const PREFS_STORAGE_KEY = "tracevoid.prefs.v1";

export type ChatAttachment =
  | {
      id: string;
      kind: "image";
      name: string;
      size: number;
      previewUrl: string;
      extractedText?: string;
      extractMethod?: "ocr";
    }
  | {
      id: string;
      kind: "file";
      name: string;
      size: number;
      mimeType: string;
      extractedText?: string;
      extractMethod?: "pdf" | "text";
    }
  | { id: string; kind: "location"; label: string; lat: number; lng: number; mapUrl: string };

export type ReportTraceStatus = "prepared" | "copied" | "portal_opened" | "submitted" | "resolved";

export type ReportTraceEvent = {
  id: string;
  at: string;
  label: string;
  detail?: string;
};

export type ReportTraceFields = {
  subject: string;
  target: string;
  summary: string;
  fullReport: string;
};

export type ReportTrace = {
  id: string;
  target: string;
  riskScore: number;
  riskLevel: RiskLevel;
  mode: Mode;
  status: ReportTraceStatus;
  attachmentCount: number;
  attachmentLabels: string[];
  portalName: string | null;
  portalUrl: string | null;
  referenceId: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  fields: ReportTraceFields;
  events: ReportTraceEvent[];
};

export type ReportTracePatch = Partial<
  Pick<
    ReportTrace,
    "status" | "portalName" | "portalUrl" | "referenceId" | "notes" | "fields"
  >
>;

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  checks: Check[];
  attachments?: ChatAttachment[];
  error?: string;
};
export type Thread = { id: string; title: string; mode: Mode; updatedAt: number; messages: ChatMessage[] };
export type ChatStatus = "ready" | "submitted" | "streaming" | "error";

export type SendOptions = { mode?: Mode; attachments?: ChatAttachment[] };

type Store = {
  mode: Mode;
  setMode: (m: Mode) => void;
  threads: Thread[];
  activeThread: Thread | undefined;
  openThread: (id: string) => void;
  newChat: () => void;
  status: ChatStatus;
  /** mode starts a new chat in that mode; attachments stay in memory on the user bubble. */
  send: (text: string, options?: SendOptions) => void;
  stop: () => void;
  incidentStatus: Record<string, IncidentStatus>;
  setIncidentStatus: (id: string, s: IncidentStatus) => void;
  previewOpen: boolean;
  previewTarget: string | null;
  previewCheck: Check | null;
  openPreview: (target: string, check?: Check | null) => void;
  setPreviewOpen: (open: boolean) => void;
  closePreview: () => void;
  traces: ReportTrace[];
  activeTraceId: string | null;
  traceBoxOpen: boolean;
  upsertTrace: (trace: ReportTrace) => void;
  logTraceEvent: (traceId: string, label: string, detail?: string, patch?: ReportTracePatch) => void;
  openTraceBox: (traceId?: string) => void;
  setTraceBoxOpen: (open: boolean) => void;
  selectTrace: (traceId: string) => void;
  preferences: AppPreferences;
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  resetPreferences: () => void;
  clearThreads: () => void;
  clearTraces: () => void;
};

function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildPromptWithAttachments(text: string, attachments: ChatAttachment[]): string {
  if (attachments.length === 0) return text;
  const notes: string[] = [];
  for (const att of attachments) {
    if (att.kind === "image") {
      if (att.extractedText?.trim()) {
        notes.push(
          `[Extracted OCR text from screenshot ${att.name} (${formatAttachmentSize(att.size)})]\n${att.extractedText.trim().slice(0, 4000)}`,
        );
      } else {
        notes.push(
          `[Attached screenshot image: ${att.name} (${formatAttachmentSize(att.size)}) — no readable text could be extracted automatically; ask the user to paste key URLs, emails, or text if needed]`,
        );
      }
    } else if (att.kind === "file") {
      if (att.extractedText?.trim()) {
        const label = att.extractMethod === "pdf" ? "Extracted text from PDF" : "Attached document";
        notes.push(
          `[${label}: ${att.name} (${formatAttachmentSize(att.size)})]\n${att.extractedText.trim().slice(0, 4500)}`,
        );
      } else {
        notes.push(
          `[Attached PDF/document: ${att.name} (${formatAttachmentSize(att.size)}) — no selectable text found (may be scanned or encrypted); suggest pasting key text or uploading a screenshot for OCR]`,
        );
      }
    } else if (att.kind === "location") {
      notes.push(
        `[User shared approximate location: ${att.lat.toFixed(4)}, ${att.lng.toFixed(4)} — use this only to give locally relevant emergency/cybercrime reporting guidance if helpful]`,
      );
    }
  }
  return [text, ...notes].filter(Boolean).join("\n\n");
}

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
  const [traces, setTraces] = useState<ReportTrace[]>([]);
  const [activeTraceId, setActiveTraceId] = useState<string | null>(null);
  const [traceBoxOpen, setTraceBoxOpenState] = useState(false);
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const abortRef = useRef<AbortController | null>(null);
  const threadsRef = useRef(threads);
  threadsRef.current = threads;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<AppPreferences>;
      setPreferences((prev) => ({
        ...prev,
        ...(parsed.defaultRegion === "thane" ||
        parsed.defaultRegion === "india" ||
        parsed.defaultRegion === "us" ||
        parsed.defaultRegion === "global"
          ? { defaultRegion: parsed.defaultRegion }
          : {}),
        ...(typeof parsed.autoOpenPreview === "boolean"
          ? { autoOpenPreview: parsed.autoOpenPreview }
          : {}),
        ...(typeof parsed.autoOpenTraceBox === "boolean"
          ? { autoOpenTraceBox: parsed.autoOpenTraceBox }
          : {}),
        ...(typeof parsed.autoOcrImages === "boolean"
          ? { autoOcrImages: parsed.autoOcrImages }
          : {}),
        ...(typeof parsed.defangReports === "boolean"
          ? { defangReports: parsed.defangReports }
          : {}),
        ...(typeof parsed.includeEvidenceInReports === "boolean"
          ? { includeEvidenceInReports: parsed.includeEvidenceInReports }
          : {}),
        ...(parsed.responseStyle === "concise" || parsed.responseStyle === "detailed"
          ? { responseStyle: parsed.responseStyle }
          : {}),
        ...(parsed.themePreset === "custom" ||
        THEME_PRESETS.some((p) => p.id === parsed.themePreset)
          ? { themePreset: parsed.themePreset }
          : {}),
        ...(typeof parsed.customAccentHex === "string" && normalizeHex(parsed.customAccentHex)
          ? { customAccentHex: normalizeHex(parsed.customAccentHex)! }
          : {}),
        ...(SURFACE_MOODS.some((m) => m.id === parsed.surfaceMood)
          ? { surfaceMood: parsed.surfaceMood }
          : {}),
        ...(parsed.glowIntensity === "soft" ||
        parsed.glowIntensity === "vivid" ||
        parsed.glowIntensity === "off"
          ? { glowIntensity: parsed.glowIntensity }
          : {}),
      }));
    } catch {
      // ignore corrupted or unavailable localStorage
    }
  }, []);

  useEffect(() => {
    applyThemeVariables({
      themePreset: preferences.themePreset,
      customAccentHex: preferences.customAccentHex,
      surfaceMood: preferences.surfaceMood,
      glowIntensity: preferences.glowIntensity,
    });
  }, [
    preferences.themePreset,
    preferences.customAccentHex,
    preferences.surfaceMood,
    preferences.glowIntensity,
  ]);

  const updatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_PREFERENCES);
    try {
      window.localStorage.removeItem(PREFS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const clearThreads = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setThreads([]);
    setActiveId(null);
    setStatus("ready");
  }, []);

  const clearTraces = useCallback(() => {
    setTraces([]);
    setActiveTraceId(null);
  }, []);

  const openPreview = useCallback((target: string, check: Check | null = null) => {
    const clean = target.trim();
    if (!clean) return;
    setPreviewTarget(clean);
    setPreviewCheck(check);
    setTraceBoxOpenState(false);
    setPreviewOpen(true);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
  }, []);

  const setTraceBoxOpen = useCallback((open: boolean) => {
    setTraceBoxOpenState(open);
    if (open) setPreviewOpen(false);
  }, []);

  const openTraceBox = useCallback((traceId?: string) => {
    if (traceId) setActiveTraceId(traceId);
    setPreviewOpen(false);
    setTraceBoxOpenState(true);
  }, []);

  const selectTrace = useCallback((traceId: string) => {
    setActiveTraceId(traceId);
  }, []);

  const upsertTrace = useCallback((trace: ReportTrace) => {
    setTraces((prev) => {
      const idx = prev.findIndex((t) => t.id === trace.id);
      if (idx === -1) return [trace, ...prev];
      const next = [...prev];
      const existing = next[idx];
      if (!existing) return [trace, ...prev];
      next[idx] = {
        ...existing,
        ...trace,
        // Preserve existing events, portal, reference ID, and higher status if regenerated
        portalName: existing.portalName ?? trace.portalName,
        portalUrl: existing.portalUrl ?? trace.portalUrl,
        referenceId: existing.referenceId || trace.referenceId,
        notes: existing.notes || trace.notes,
        events: [...trace.events, ...existing.events].slice(0, 60),
      };
      return next;
    });
    setActiveTraceId(trace.id);
  }, []);

  const logTraceEvent = useCallback(
    (traceId: string, label: string, detail?: string, patch?: ReportTracePatch) => {
      const now = `${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`;
      const event: ReportTraceEvent = {
        id: crypto.randomUUID(),
        at: now,
        label,
        ...(detail ? { detail } : {}),
      };
      setTraces((prev) =>
        prev.map((t) => {
          if (t.id !== traceId) return t;
          return {
            ...t,
            ...(patch ?? {}),
            updatedAt: now,
            events: [event, ...t.events].slice(0, 60),
          };
        }),
      );
    },
    [],
  );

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
    (raw: string, options?: SendOptions) => {
      const attachments = options?.attachments ?? [];
      const rawText = raw.trim();
      const text =
        rawText ||
        (attachments.length > 0 ? "Please review the attached item(s) and guide me on what to check next." : "");
      if (!text || abortRef.current) return;

      const freshMode = options?.mode;
      const existing = freshMode ? undefined : threadsRef.current.find((t) => t.id === activeId);
      const threadId = existing?.id ?? crypto.randomUUID();
      const threadMode = existing?.mode ?? freshMode ?? mode;
      if (freshMode) setMode(freshMode);

      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        text,
        checks: [],
        ...(attachments.length > 0 ? { attachments } : {}),
      };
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
          const body: ChatRequestBody = {
            mode: threadMode,
            responseStyle: prefsRef.current.responseStyle,
            messages: history.map((m) => ({
              role: m.role,
              content:
                m.role === "user" && m.attachments && m.attachments.length > 0
                  ? buildPromptWithAttachments(m.text, m.attachments)
                  : m.text,
            })),
          };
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
            for (const rawLine of lines) {
              if (!rawLine) continue;
              const line = JSON.parse(rawLine) as ChatStreamLine;
              if (line.type === "checks") {
                patchMessage(threadId, reply.id, (m) => ({ ...m, checks: line.checks }));
                const previewable = line.checks.find((c) => c.kind === "link" || c.kind === "exposure");
                if (previewable) {
                  setPreviewTarget(previewable.target);
                  setPreviewCheck(previewable);
                  if (
                    prefsRef.current.autoOpenPreview &&
                    typeof window !== "undefined" &&
                    window.innerWidth >= 640
                  ) {
                    setTraceBoxOpenState(false);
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
      setPreviewOpen: (open) => {
        setPreviewOpen(open);
        if (open) setTraceBoxOpenState(false);
      },
      closePreview,
      traces,
      activeTraceId,
      traceBoxOpen,
      upsertTrace,
      logTraceEvent,
      openTraceBox,
      setTraceBoxOpen,
      selectTrace,
      preferences,
      updatePreferences,
      resetPreferences,
      clearThreads,
      clearTraces,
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
      traces,
      activeTraceId,
      traceBoxOpen,
      upsertTrace,
      logTraceEvent,
      openTraceBox,
      setTraceBoxOpen,
      selectTrace,
      preferences,
      updatePreferences,
      resetPreferences,
      clearThreads,
      clearTraces,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChat(): Store {
  const store = useContext(Ctx);
  if (!store) throw new Error("useChat must be used inside ChatProvider");
  return store;
}
