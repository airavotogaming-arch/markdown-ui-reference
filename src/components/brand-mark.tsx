import { useId } from "react";

/** CyberSathi shield mark. Keep in sync with public/favicon.svg. */
export function BrandMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="CyberSathi AI">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--primary-glow)" />
        </linearGradient>
      </defs>
      <path d="M32 6 54 14.500v17C54 45.500 45 55.400 32 59.500 19 55.400 10 45.500 10 31.500v-17z" fill={`url(#${id})`} />
      <path
        d="m22.500 32.500 7 7 13-14.500"
        fill="none"
        stroke="var(--background)"
        strokeWidth="5.500"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
