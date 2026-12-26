import type { SVGProps } from "react";

export type PluginId =
  | "claude"
  | "chatgpt"
  | "gemini"
  | "perplexity"
  | "virustotal"
  | "slack"
  | "email";

export function ClaudeLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <rect width="40" height="40" rx="10" fill="#2A1D19" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#D97757" strokeOpacity="0.4" />
      <g stroke="#E38A6B" strokeWidth="2.6" strokeLinecap="round">
        <path d="M20 9v22" />
        <path d="M9 20h22" />
        <path d="M12.2 12.2l15.6 15.6" />
        <path d="M27.8 12.2L12.2 27.8" />
        <path d="M15.6 9.8l8.8 20.4" strokeWidth="2" opacity="0.85" />
        <path d="M24.4 9.8l-8.8 20.4" strokeWidth="2" opacity="0.85" />
      </g>
      <circle cx="20" cy="20" r="3" fill="#2A1D19" />
      <circle cx="20" cy="20" r="1.4" fill="#F2B8A2" />
    </svg>
  );
}

export function ChatGptLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <rect width="40" height="40" rx="10" fill="#132620" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#10A37F" strokeOpacity="0.45" />
      <g stroke="#34D399" strokeWidth="2" strokeLinejoin="round">
        <polygon points="20,9 29,14.2 29,25.8 20,31 11,25.8 11,14.2" opacity="0.35" />
        <path d="M20 11.5l6.5 3.75v7.5L20 26.5l-6.5-3.75v-7.5z" />
        <path d="M20 11.5v7.5m6.5-3.75L20 19m6.5 3.75L20 19m0 7.5V19m-6.5 3.75L20 19m-6.5-3.75L20 19" strokeWidth="1.5" opacity="0.9" />
      </g>
      <circle cx="20" cy="19" r="2.2" fill="#A7F3D0" />
    </svg>
  );
}

export function GeminiLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <defs>
        <linearGradient id="tv-gemini-grad" x1="10" y1="8" x2="30" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#60A5FA" />
          <stop offset="0.5" stopColor="#A78BFA" />
          <stop offset="1" stopColor="#F472B6" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="10" fill="#181A2B" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#818CF8" strokeOpacity="0.45" />
      <path
        d="M20 8c0 7.2 4.8 12 12 12-7.2 0-12 4.8-12 12 0-7.2-4.8-12-12-12 7.2 0 12-4.8 12-12Z"
        fill="url(#tv-gemini-grad)"
      />
      <circle cx="20" cy="20" r="2" fill="#F5F3FF" fillOpacity="0.85" />
    </svg>
  );
}

export function PerplexityLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <rect width="40" height="40" rx="10" fill="#122429" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#22B8CF" strokeOpacity="0.45" />
      <g stroke="#38D9F5" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 8.5v23" />
        <path d="M12.5 11.5L20 18l7.5-6.5" />
        <path d="M12.5 11.5V20l7.5-2 7.5 2v-8.5" />
        <path d="M10.5 18h19v9.5l-4.5-3.2V28l-5 3.5-5-3.5v-3.7l-4.5 3.2V18Z" fill="#22B8CF" fillOpacity="0.16" />
        <path d="M20 18l-5 6.3V28l5 3.5 5-3.5v-3.7L20 18Z" />
      </g>
    </svg>
  );
}

export function VirusTotalLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <rect width="40" height="40" rx="10" fill="#141C33" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#3B82F6" strokeOpacity="0.5" />
      <path
        d="M10 11h20v18H10l8.2-9L10 11Z"
        stroke="#60A5FA"
        strokeWidth="2.1"
        strokeLinejoin="round"
        fill="#3B82F6"
        fillOpacity="0.2"
      />
      <path d="M22.5 15.5l4.2 4.5-4.2 4.5" stroke="#BFDBFE" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SlackLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <rect width="40" height="40" rx="10" fill="#241526" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#C084FC" strokeOpacity="0.4" />
      <g strokeLinecap="round">
        {/* Top-left blue */}
        <path d="M16.5 10.5v8" stroke="#36C5F0" strokeWidth="3.2" />
        <circle cx="11.5" cy="17.2" r="1.7" fill="#36C5F0" />
        {/* Top-right green */}
        <path d="M29.5 16.5h-8" stroke="#2EB67D" strokeWidth="3.2" />
        <circle cx="22.8" cy="11.5" r="1.7" fill="#2EB67D" />
        {/* Bottom-right yellow */}
        <path d="M23.5 29.5v-8" stroke="#ECB22E" strokeWidth="3.2" />
        <circle cx="28.5" cy="22.8" r="1.7" fill="#ECB22E" />
        {/* Bottom-left rose */}
        <path d="M10.5 23.5h8" stroke="#E01E5A" strokeWidth="3.2" />
        <circle cx="17.2" cy="28.5" r="1.7" fill="#E01E5A" />
      </g>
    </svg>
  );
}

export function EmailLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden {...props}>
      <rect width="40" height="40" rx="10" fill="#281620" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="9.5" stroke="#F43F5E" strokeOpacity="0.45" />
      <rect x="8.5" y="12" width="23" height="16" rx="3" stroke="#FB7185" strokeWidth="2" fill="#F43F5E" fillOpacity="0.14" />
      <path d="M9.5 13.5 20 21.5l10.5-8" stroke="#FDA4AF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 26.5 16 20.5m14.5 6L24 20.5" stroke="#FB7185" strokeWidth="1.5" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

export function PluginLogo({ id, className }: { id: PluginId; className?: string }) {
  switch (id) {
    case "claude":
      return <ClaudeLogo className={className} />;
    case "chatgpt":
      return <ChatGptLogo className={className} />;
    case "gemini":
      return <GeminiLogo className={className} />;
    case "perplexity":
      return <PerplexityLogo className={className} />;
    case "virustotal":
      return <VirusTotalLogo className={className} />;
    case "slack":
      return <SlackLogo className={className} />;
    case "email":
      return <EmailLogo className={className} />;
  }
}
