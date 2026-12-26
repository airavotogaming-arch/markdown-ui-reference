import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { TraceVoidLogo3D } from "@/components/tracevoid-logo-3d";

const SPLASH_SESSION_KEY = "tracevoid.splash.seen.v2";

const BOOT_STEPS = [
  "Initializing detection engine",
  "Loading 3D sentinel & modules",
  "Ready",
] as const;

function getResponsiveLogoSize(): number {
  if (typeof window === "undefined") return 188;
  const base = Math.min(window.innerWidth, window.innerHeight);
  return Math.max(172, Math.min(220, Math.round(base * 0.36)));
}

export function SplashLoader() {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [logoSize, setLogoSize] = useState(188);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(SPLASH_SESSION_KEY)) return;
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
    } catch {
      // ignore storage errors
    }

    const updateSize = () => setLogoSize(getResponsiveLogoSize());
    updateSize();
    window.addEventListener("resize", updateSize);

    const reduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    setVisible(true);

    if (reduced) {
      setProgress(100);
      setStepIndex(2);
      const t = window.setTimeout(() => setVisible(false), 500);
      return () => {
        window.clearTimeout(t);
        window.removeEventListener("resize", updateSize);
      };
    }

    const start = performance.now();
    const duration = 2000;
    let rafId = 0;
    let hideTimer = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const ratio = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - ratio, 3);
      setProgress(Math.round(eased * 100));
      setStepIndex(ratio < 0.4 ? 0 : ratio < 0.85 ? 1 : 2);

      if (ratio < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        hideTimer = window.setTimeout(() => setVisible(false), 280);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(hideTimer);
      window.removeEventListener("resize", updateSize);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="tracevoid-splash"
          role="status"
          aria-label="Loading TraceVoid"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[100] flex select-none flex-col items-center justify-center overflow-hidden bg-background px-6"
        >
          {/* Ambient radial glow backdrop */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(50% 44% at 50% 43%, color-mix(in oklab, var(--primary-glow) 24%, transparent), transparent 72%), radial-gradient(36% 32% at 50% 50%, color-mix(in oklab, var(--primary) 18%, transparent), transparent 76%)",
            }}
          />

          {/* Subtle precision grid */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
              backgroundSize: "40px 40px",
              maskImage:
                "radial-gradient(circle at 50% 45%, black 18%, transparent 72%)",
              WebkitMaskImage:
                "radial-gradient(circle at 50% 45%, black 18%, transparent 72%)",
            }}
          />

          {/* Centered big responsive 3D TraceVoid logo + orbital rings */}
          <div
            className="relative flex items-center justify-center"
            style={{ width: logoSize + 44, height: logoSize + 44 }}
          >
            <motion.span
              aria-hidden
              animate={{ rotate: 360 }}
              transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
              className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-primary/35"
            />
            <motion.span
              aria-hidden
              animate={{ rotate: -360 }}
              transition={{ duration: 16, repeat: Infinity, ease: "linear" }}
              className="pointer-events-none absolute inset-3 rounded-full border border-primary/25 border-t-primary/80"
            />
            <motion.span
              aria-hidden
              animate={{ scale: [0.92, 1.1, 0.92], opacity: [0.24, 0.5, 0.24] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none absolute inset-6 rounded-full bg-primary/20 blur-2xl"
            />
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex items-center justify-center"
            >
              <TraceVoidLogo3D size={logoSize} nonInteractive />
            </motion.div>
          </div>

          {/* Brand title */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.14, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 mt-4 text-center"
          >
            <h1 className="text-2xl font-medium tracking-tight text-foreground sm:text-3xl">
              TraceVoid
            </h1>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              Evidence-first cybersecurity assistant
            </p>
          </motion.div>

          {/* Auto-loading progress sweep */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.22, duration: 0.4 }}
            className="relative z-10 mt-6 w-full max-w-[260px]"
          >
            <div className="h-1 w-full overflow-hidden rounded-full bg-border/80">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary via-[#d8b4fe] to-primary-glow transition-[width] duration-75"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="truncate">{BOOT_STEPS[stepIndex]}</span>
              <span className="tabular-nums text-foreground/80">{progress}%</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
