// Client-side document & screenshot text extraction (runs in the browser, never breaks SSR).

export type ExtractedFileResult = {
  text: string;
  method: "pdf" | "ocr" | "text" | "none";
  pages?: number;
  urls: string[];
  emails: string[];
};

const MAX_EXTRACTED_CHARS = 8000;
const MAX_PDF_PAGES = 15;

const URL_EXTRACT_RE = /\bhttps?:\/\/[^\s<>"')\]}>]+/gi;
const DOMAIN_HINT_RE = /\b(?:[a-z0-9-]+\.)+(?:com|in|org|net|xyz|top|info|online|site|shop|click|vip|co|gov|edu|bank\.in|fin\.in)(?:\/[^\s<>"')\]}>]*)?/gi;
const EMAIL_EXTRACT_RE = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;

export function extractIndicatorsFromText(text: string): { urls: string[]; emails: string[] } {
  const emails = [...new Set((text.match(EMAIL_EXTRACT_RE) ?? []).map((e) => e.toLowerCase()))].slice(0, 12);
  const fullUrls = (text.match(URL_EXTRACT_RE) ?? []).map((u) => u.replace(/[.,;:]+$/, ""));
  const bareDomains = (text.match(DOMAIN_HINT_RE) ?? [])
    .filter((d) => !emails.some((em) => em.endsWith(d.toLowerCase())))
    .map((d) => d.replace(/[.,;:]+$/, ""));
  const merged = [...new Set([...fullUrls, ...bareDomains])].slice(0, 12);
  return { urls: merged, emails };
}

export async function extractPdfText(
  file: File,
  onProgress?: (label: string) => void,
  enableOcr = true,
): Promise<{ text: string; pages: number; usedOcr: boolean }> {
  if (typeof window === "undefined") return { text: "", pages: 0, usedOcr: false };
  onProgress?.("Reading PDF…");

  const [pdfjs, workerMod] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pageCount = Math.min(doc.numPages, MAX_PDF_PAGES);
  const chunks: string[] = [];

  for (let p = 1; p <= pageCount; p++) {
    onProgress?.(`Reading PDF page ${p}/${pageCount}…`);
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => ("str" in item && typeof item.str === "string" ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (line) chunks.push(line);
    if (chunks.join("\n").length >= MAX_EXTRACTED_CHARS) break;
  }

  const selectableText = chunks.join("\n\n").slice(0, MAX_EXTRACTED_CHARS).trim();
  if (selectableText || !enableOcr) {
    return { text: selectableText, pages: doc.numPages, usedOcr: false };
  }

  // Fallback for scanned/image-only PDFs: render up to 2 pages to canvas and run OCR
  const ocrPages = Math.min(doc.numPages, 2);
  const { createWorker } = await import("tesseract.js");
  onProgress?.("Scanned PDF detected — loading OCR…");
  const worker = await createWorker("eng", undefined, {
    logger: (msg) => {
      if (msg.status === "recognizing text" && typeof msg.progress === "number") {
        onProgress?.(`Scanning PDF image text (${Math.round(msg.progress * 100)}%)…`);
      }
    },
  });
  const ocrChunks: string[] = [];
  try {
    for (let p = 1; p <= ocrPages; p++) {
      onProgress?.(`OCR on PDF page ${p}/${ocrPages}…`);
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const res = await worker.recognize(canvas);
      const pageText = (res.data.text ?? "").replace(/\r\n/g, "\n").trim();
      if (pageText) ocrChunks.push(pageText);
    }
  } finally {
    await worker.terminate();
  }

  return {
    text: ocrChunks.join("\n\n").slice(0, MAX_EXTRACTED_CHARS).trim(),
    pages: doc.numPages,
    usedOcr: true,
  };
}

export async function extractImageOcrText(
  file: File,
  onProgress?: (label: string) => void,
): Promise<string> {
  if (typeof window === "undefined") return "";
  onProgress?.("Loading OCR reader…");

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", undefined, {
    logger: (msg) => {
      if (msg.status === "recognizing text" && typeof msg.progress === "number") {
        onProgress?.(`Scanning image text (${Math.round(msg.progress * 100)}%)…`);
      }
    },
  });
  try {
    const res = await worker.recognize(file);
    return (res.data.text ?? "").replace(/\r\n/g, "\n").trim().slice(0, MAX_EXTRACTED_CHARS);
  } finally {
    await worker.terminate();
  }
}

export async function extractFileContent(
  file: File,
  options?: { enableOcr?: boolean; onProgress?: (label: string) => void },
): Promise<ExtractedFileResult> {
  const lower = file.name.toLowerCase();
  const isPdf = file.type === "application/pdf" || lower.endsWith(".pdf");
  const isImage = file.type.startsWith("image/");
  const isText =
    file.type.startsWith("text/") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".eml") ||
    lower.endsWith(".log") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".md") ||
    lower.endsWith(".json");

  if (isPdf) {
    try {
      const { text, pages, usedOcr } = await extractPdfText(
        file,
        options?.onProgress,
        options?.enableOcr ?? true,
      );
      const { urls, emails } = extractIndicatorsFromText(text);
      return { text, method: usedOcr ? "ocr" : "pdf", pages, urls, emails };
    } catch {
      return { text: "", method: "none", urls: [], emails: [] };
    }
  }

  if (isImage && (options?.enableOcr ?? true)) {
    try {
      const text = await extractImageOcrText(file, options?.onProgress);
      const { urls, emails } = extractIndicatorsFromText(text);
      return { text, method: "ocr", urls, emails };
    } catch {
      return { text: "", method: "none", urls: [], emails: [] };
    }
  }

  if (isText) {
    try {
      const text = (await file.text()).slice(0, MAX_EXTRACTED_CHARS);
      const { urls, emails } = extractIndicatorsFromText(text);
      return { text, method: "text", urls, emails };
    } catch {
      return { text: "", method: "none", urls: [], emails: [] };
    }
  }

  return { text: "", method: "none", urls: [], emails: [] };
}
