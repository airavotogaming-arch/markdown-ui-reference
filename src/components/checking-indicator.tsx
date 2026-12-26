import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** Minimal animated loading indicator with a live elapsed timer for chat checks. */
export function CheckingIndicator({ hasChecks }: { hasChecks: boolean }) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const seconds = (elapsedMs / 1000).toFixed(1);
  const label = hasChecks
    ? "Explaining results"
    : elapsedMs < 2000
      ? "Checking"
      : elapsedMs < 4500
        ? "Scanning DNS & threat feeds"
        : "Finalizing checks";

  return (
    <div
      role="status"
      aria-live="polite"
      className="relative inline-flex w-fit max-w-full flex-col overflow-hidden rounded-xl border border-border/80 bg-card/60 px-3.5 py-2.5"
    >
      <div className="flex items-center gap-2.5 text-xs">
        <span className="relative flex size-4 shrink-0 items-center justify-center">
          <span
            aria-hidden
            className="absolute inset-0 rounded-full border border-primary/25"
          />
          <span
            aria-hidden
            className="absolute inset-0 animate-spin rounded-full border border-transparent border-t-primary motion-reduce:animate-none"
          />
          <span
            aria-hidden
            className="size-1.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none"
          />
        </span>

        <span className="font-medium text-foreground">{label}</span>

        <span className="flex items-center gap-0.5" aria-hidden>
          <span className="size-1 animate-bounce rounded-full bg-primary/70 [animation-delay:-0.25s] motion-reduce:animate-none" />
          <span className="size-1 animate-bounce rounded-full bg-primary/70 [animation-delay:-0.12s] motion-reduce:animate-none" />
          <span className="size-1 animate-bounce rounded-full bg-primary/70 motion-reduce:animate-none" />
        </span>

        <span className="ml-1 border-l border-border/70 pl-2 font-mono text-[11px] tabular-nums text-muted-foreground">
          {seconds}s
        </span>
      </div>

      {/* Subtle indeterminate bottom progress shimmer */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 h-px overflow-hidden bg-border/40",
        )}
      >
        <span className="block h-full w-1/3 animate-[checking-sweep_1.4s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-primary to-transparent motion-reduce:animate-none" />
      </span>
    </div>
  );
}
