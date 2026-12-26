import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { motion, MotionConfig } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Activity, PanelRight } from "lucide-react";
import { SitePreviewPanel } from "@/components/site-preview-panel";
import { SplashLoader } from "@/components/splash-loader";
import { TraceBoxPanel } from "@/components/trace-box";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { ChatProvider, useChat } from "@/lib/chat-store";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

const CHUNK_RELOAD_KEY = "tracevoid.chunk-reload";

function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(
    msg,
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    if (typeof window !== "undefined" && isDynamicImportError(error)) {
      try {
        if (!window.sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, "1");
          window.location.reload();
          return;
        }
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {
        // Ignore storage errors and show fallback UI
      }
    }
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (typeof window !== "undefined" && isDynamicImportError(error)) {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TraceVoid" },
      { name: "description", content: "One AI assistant for cybersecurity awareness, detection and response." },
      { property: "og:title", content: "TraceVoid" },
      { property: "og:description", content: "One AI assistant for cybersecurity awareness, detection and response." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <ChatProvider>
          <SidebarProvider>
            <RootLayoutContent />
            <Toaster />
            <SplashLoader />
          </SidebarProvider>
        </ChatProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}

function RootLayoutContent() {
  const { previewOpen, traceBoxOpen } = useChat();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [previewMaximized, setPreviewMaximized] = useState(false);

  useEffect(() => {
    if (!previewOpen) setPreviewMaximized(false);
  }, [previewOpen]);

  const sidePanelOpen = previewOpen || traceBoxOpen;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background font-sans">
      <AppSidebar />
      <main
        className={`relative min-w-0 flex-1 flex-col overflow-hidden ${
          sidePanelOpen
            ? previewMaximized && previewOpen
              ? "hidden"
              : "hidden sm:flex"
            : "flex"
        }`}
      >
        <div
          aria-hidden
          className="beam pointer-events-none absolute -top-12 -right-8 h-[clamp(300px,55vh,560px)] w-[clamp(280px,58vw,740px)]"
        />
        <header className="relative z-10 flex h-12 shrink-0 items-center gap-2 px-3">
          <SidebarTrigger aria-label="Toggle menu" />
          <ModeLabel />
          <div className="ml-auto flex items-center gap-1.5">
            <TraceBoxToggle />
            <PreviewToggle />
          </div>
        </header>
        <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
          <motion.div
            key={`bar-${pathname}`}
            aria-hidden
            initial={{ scaleX: 0, opacity: 0.9 }}
            animate={{ scaleX: 1, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none h-[2px] w-full shrink-0 origin-left bg-gradient-to-r from-primary via-[#d8b4fe] to-primary-glow"
          />
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <Outlet />
          </motion.div>
        </div>
      </main>
      <SitePreviewPanel
        maximized={previewMaximized}
        onMaximizedChange={setPreviewMaximized}
      />
      <TraceBoxPanel />
    </div>
  );
}

function ModeLabel() {
  const { mode } = useChat();
  return (
    <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
      {mode === "business" ? "Business mode" : "Personal mode"}
    </span>
  );
}

function TraceBoxToggle() {
  const { traceBoxOpen, setTraceBoxOpen, traces } = useChat();
  return (
    <button
      type="button"
      onClick={() => setTraceBoxOpen(!traceBoxOpen)}
      aria-pressed={traceBoxOpen}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
        traceBoxOpen
          ? "border-primary/60 bg-primary/15 text-foreground"
          : "border-border bg-background/50 text-muted-foreground hover:border-primary/50 hover:text-foreground"
      }`}
    >
      <Activity className="size-3.5 text-primary" />
      <span className="hidden sm:inline">Trace Box</span>
      {traces.length > 0 && (
        <span className="rounded-full bg-primary px-1.5 py-0 text-[10px] font-medium leading-4 text-primary-foreground">
          {traces.length}
        </span>
      )}
    </button>
  );
}

function PreviewToggle() {
  const { previewOpen, setPreviewOpen } = useChat();
  return (
    <button
      type="button"
      onClick={() => setPreviewOpen(!previewOpen)}
      aria-pressed={previewOpen}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
        previewOpen
          ? "border-primary/60 bg-primary/15 text-foreground"
          : "border-border bg-background/50 text-muted-foreground hover:border-primary/50 hover:text-foreground"
      }`}
    >
      <PanelRight className="size-3.5 text-primary" />
      <span className="hidden sm:inline">Site Preview</span>
    </button>
  );
}
