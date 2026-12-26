import { useId } from "react";

/** TraceVoid circular sentinel crest mark. Keep in sync with public/favicon.svg and TraceVoidLogo3D. */
export function BrandMark({ className }: { className?: string }) {
  const gradId = useId();
  const bgId = useId();
  return (
    <svg viewBox="0 0 128 128" className={className} role="img" aria-label="TraceVoid">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--primary)" />
          <stop offset="0.55" stopColor="#c4b5fd" />
          <stop offset="1" stopColor="var(--primary-glow)" />
        </linearGradient>
        <radialGradient id={bgId} cx="50%" cy="35%" r="65%">
          <stop offset="0" stopColor="#2b213a" />
          <stop offset="1" stopColor="#121016" />
        </radialGradient>
      </defs>

      {/* Outer circular ring */}
      <circle cx="64" cy="64" r="59" fill={`url(#${bgId})`} stroke={`url(#${gradId})`} strokeWidth="5.5" />
      {/* Inner precision hairline ring */}
      <circle cx="64" cy="64" r="51" fill="none" stroke={`url(#${gradId})`} strokeOpacity="0.45" strokeWidth="1.5" />

      {/* Central armored sentinel core & crown */}
      <path
        d="M64 16 74 34 99 42 86 58 64 47 42 58 29 42 54 34Z"
        fill={`url(#${gradId})`}
      />
      {/* Lower shield wedge */}
      <path
        d="M64 56 80 65 73 108 64 113 55 108 48 65Z"
        fill={`url(#${gradId})`}
      />

      {/* Left segmented tactical wings (3 blades) */}
      <path d="M22 49 41 62 34 95 25 87Z" fill={`url(#${gradId})`} />
      <path d="M36 65 44 68 39 101 31 95Z" fill={`url(#${gradId})`} opacity="0.92" />
      <path d="M44 74 50 76 47 106 41 102Z" fill={`url(#${gradId})`} opacity="0.82" />

      {/* Right segmented tactical wings (3 blades) */}
      <path d="M106 49 87 62 94 95 103 87Z" fill={`url(#${gradId})`} />
      <path d="M92 65 84 68 89 101 97 95Z" fill={`url(#${gradId})`} opacity="0.92" />
      <path d="M84 74 78 76 81 106 87 102Z" fill={`url(#${gradId})`} opacity="0.82" />

      {/* Center glowing eye/core chevron */}
      <path d="M64 31 70 40 64 45 58 40Z" fill="#121016" />
      <path d="M64 34.5 67 39.5 64 42.5 61 39.5Z" fill="#e9d5ff" />
    </svg>
  );
}
