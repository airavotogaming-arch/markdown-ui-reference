<div align="center">

<img src="./public/favicon.svg" alt="TraceVoid logo" width="84" height="84" />

# TraceVoid

**Evidence-first cybersecurity assistant for links, emails, PDFs, screenshots, and incident reporting.**

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![TanStack Start](https://img.shields.io/badge/TanStack_Start-SSR-FF4154?style=flat-square)](https://tanstack.com/start)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Three.js](https://img.shields.io/badge/Three.js-3D_Emblem-black?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org)

</div>

---

## Overview

**TraceVoid** combines a deterministic, rule-based detection engine with live DNS/TLS/OSINT checks and streaming AI explanations. Security verdicts and risk scores are produced by code you can inspect and test — the AI model only explains the findings in plain language.

- Inspect suspicious URLs, emails, and phishing messages with live safety signals.
- Preview risky sites safely without opening them directly in your browser.
- Extract and analyze text from PDFs (including scanned PDFs via OCR) and screenshots right in the browser.
- Generate structured incident reports, track filing status in the **Trace Box**, and launch verified official cyber crime reporting portals.

---

## Key Features

### Threat Analysis Chat (`/`)
- **NDJSON streaming** via `POST /api/chat`: rule-based and live checks arrive first, followed by the AI explanation on the same stream.
- **Attachments (`+` menu)**: upload PDFs, screenshots, text/EML logs, or attach location context for local cyber cell lookup.
- **Personal & Business modes**: everyday safety guidance in Personal mode, or asset/privilege-aware triage using synthetic demo incidents in Business mode.
- **Clickable official portals**: verified reporting portals render as pill links inside replies, while untrusted user-submitted URLs stay safely unlinked.

### Safe Site Preview (`POST /api/preview`)
- Dedicated slide-over panel that evaluates any URL using live DNS/CAA/SPF/DMARC, TLS, urlscan.io, Microlink snapshot, IP/ASN lookup, OpenPhish, and optional threat-intelligence APIs.

### PDF & Screenshot Reader (Client-Side)
- Selectable text extraction with `pdfjs-dist`.
- Automatic canvas rendering + **OCR fallback** via `tesseract.js` for scanned/image-only PDFs and screenshots.
- Automatically surfaces extracted URLs and email addresses so they flow straight into security checks.

### Incident Reports & Trace Box
- Generates downloadable reports (`.txt` and print-ready HTML/PDF) with risk meter, what happened, attached evidence, key findings, and next steps.
- Includes verified **Where to Report** links (Thane City Police Cyber Cell, Maharashtra Cyber, National Cyber Crime Portal `cybercrime.gov.in` / `1930`, CERT-In, Google Safe Browsing, VirusTotal, and FBI IC3).
- **Trace Box** drawer tracks every generated report (`TV-XXXX` ID, 5-step status stepper, filing-pack copy actions, JSON export, complaint/receipt ID notes, and live timestamped activity log).

### Security Tools (`/tools`)
Six working browser and server-backed utilities:
- **Live Site Scan** — runs `POST /api/preview` on any domain or URL.
- **PDF / OCR Reader** — extracts text, links, and emails locally from documents and images.
- **Password Check** — checks exposure via Have I Been Pwned k-anonymity (only a 5-char SHA-1 prefix leaves the browser).
- **Password Generator** — cryptographically secure generator via Web Crypto API.
- **Email Header Analyzer** — inspects SPF, DKIM, DMARC, routing hops, and reply-to mismatches.
- **URL Defanger** — safely neutralizes suspicious links (`hxxps://example[.]com`) for sharing and reports.

### Settings (`/settings`) & Interactive 3D Emblem (`/about`)
- Persistent UI preferences in `localStorage` (`tracevoid.prefs.v1`): response style (`concise` / `detailed`), auto-open Site Preview, auto-OCR images, default reporting region, auto-open Trace Box, report evidence & defang options, plus one-click clear/reset actions.
- Procedural interactive **Three.js** sentinel emblem on the welcome screen and About page.

---

## Risk Scoring

Risk scores are transparent prototype thresholds produced strictly by `src/lib/detection.ts` (pure, zero network calls) and enriched server-side in `src/lib/live-checks.server.ts`.

| Score | Level | Meaning |
| --- | --- | --- |
| `0 – 29` | **Low** | No significant indicators found in the checks that ran |
| `30 – 49` | **Medium** | Minor warning signs worth reviewing |
| `50 – 74` | **High** | Strong phishing, spoofing, or exposure indicators |
| `75 – 100` | **Critical** | Severe confirmed or multi-signal threat |

---

## Architecture & Routes

### Pages
| Route | Description |
| --- | --- |
| `/` | Threat analysis chat, attachments, 3D welcome emblem, and report actions |
| `/tools` | Live Scan, PDF/OCR Reader, Password Check, Generator, Email Headers, URL Defanger |
| `/history` | In-memory session chat history |
| `/incidents` | Business-mode open incident triage view (demo records) |
| `/settings` | Preferences, reporting defaults, and guest privacy controls |
| `/about` | Product overview and interactive 3D emblem |

### Server API Endpoints
| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/chat` | `POST` | Runs rule-based + live checks, then streams AI explanations as NDJSON |
| `/api/preview` | `POST` | Returns live site snapshot, DNS/TLS/OSINT metadata, and risk breakdown |

### Project Structure
```text
src/
├── components/
│   ├── ai-elements/          # Streaming markdown message rendering & safe link pills
│   ├── app-sidebar.tsx       # Navigation sidebar with live Trace Box badge
│   ├── brand-mark.tsx        # SVG sentinel crest
│   ├── incident-report-card.tsx
│   ├── scan-link-dialog.tsx
│   ├── site-preview-panel.tsx
│   ├── trace-box.tsx         # Report filing & tracking drawer
│   └── tracevoid-logo-3d.tsx # Procedural Three.js emblem
├── lib/
│   ├── assistant.server.ts   # Server-side Groq streaming & system prompt
│   ├── chat-protocol.ts      # NDJSON stream contract
│   ├── chat-store.tsx        # In-memory chats/traces + localStorage preferences
│   ├── detection.ts          # Pure rule-based scoring engine (tested with Vitest)
│   ├── file-extract.ts       # Browser PDF text & Tesseract OCR extraction
│   ├── live-checks.server.ts # Live DNS, OpenPhish, XposedOrNot, urlscan.io & optional APIs
│   ├── report-portals.ts     # Verified official cyber crime reporting portals
│   └── security-tools.ts     # Password check, CSPRNG, header analyzer, defanger
├── routes/                   # TanStack Router file-based pages & API routes
└── test/                     # Vitest unit & routing tests
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in what you need. **Never commit secrets or expose server keys to the browser.**

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GROQ_API_KEY` | For AI replies | — | Server-side key for streaming AI explanations ([Groq Console](https://console.groq.com/keys)) |
| `GROQ_MODEL` | Optional | `openai/gpt-oss-120b` | Model name for Groq chat completions |
| `VIRUSTOTAL_API_KEY` | Optional | — | Adds VirusTotal URL reputation checks |
| `GOOGLE_SAFE_BROWSING_API_KEY` | Optional | — | Adds Google Safe Browsing lookup |

> **No API key required:** Rule-based detection, live DNS/MX/SPF/DMARC checks, OpenPhish feed checks, urlscan.io public lookups, XposedOrNot breach analytics, HIBP k-anonymity password checks, PDF/OCR extraction, and all client-side tools work out of the box.

---

## Local Development

**Prerequisites:** Node.js 20+ and npm.

```sh
git clone https://github.com/airavotogaming-arch/markdown-ui-reference.git
cd markdown-ui-reference
npm install
cp .env.example .env
npm run dev
```

The dev server starts at `http://localhost:3000`.

### Common Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on port 3000 |
| `npm run build` | Build production client and Nitro server bundle |
| `npm run start` | Run the compiled production server (`node .output/server/index.mjs`) |
| `npm test` | Run Vitest suite (`src/test/`) |
| `npm run lint` | Run ESLint across the repository |
| `npm run format` | Format code with Prettier |

---

## Deployment

TraceVoid builds to a standalone Node.js server via TanStack Start + Nitro:

- **Build command:** `npm run build`
- **Start command:** `npm run start`
- **Environment:** Set `GROQ_API_KEY` (and optional `GROQ_MODEL`, `VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_API_KEY`) in your host's environment settings.

---

## Privacy & Limitations

- **Guest-only state:** Chats, attachments, incident statuses, and Trace Box logs live **in memory** only and reset when you clear your session or reload. Only UI preferences are stored in `localStorage`.
- **Honest scanning scope:** TraceVoid cannot crawl private dark-web (`.onion`) forums or unindexed stealer logs. "No threat found" means nothing matched the checks that ran — never a guarantee that a target is 100% safe.
- **No automated submissions:** TraceVoid prepares reports and links to verified official portals, but never auto-submits complaints on your behalf and never asks for passwords, OTPs, or private keys.
- **Demo data:** Business-mode incident records use synthetic demonstration data clearly labeled as demo data.
