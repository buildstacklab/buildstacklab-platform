import * as pdfjsLib from 'pdfjs-dist';

const MAX_EXTRACTED_CHARS = 14000;
const MAX_PDF_PAGES = 24;

export interface ExtractedDocumentResult {
  title: string;
  fileName: string;
  text: string;
  pageCount?: number;
}

export interface ChatWhiteboardRequestInput {
  fileName?: string;
  fileText?: string;
  promptText?: string;
  targetMinutes?: number;
}

/** Derives a concise lesson title from an uploaded filename or pasted text/question. */
export function deriveTitleFromInput(fileName?: string, rawText?: string): string {
  if (fileName && fileName.trim()) {
    const base = fileName.trim().replace(/\.[a-z0-9]{1,8}$/i, '').replace(/[_-]+/g, ' ').trim();
    if (base) return base.slice(0, 72);
  }
  const firstLine = (rawText || '')
    .split(/[\r\n]+/)
    .map((s) => s.trim())
    .find(Boolean) || '';
  if (!firstLine) return 'Whiteboard Session';
  const clean = firstLine.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
  return clean.length <= 64 ? clean : `${clean.slice(0, 61).trimEnd()}...`;
}

/** Builds structured TeachingBoardRequest payload from optional uploaded PDF/text and chat prompt. */
export function buildWhiteboardRequestFromChat(input: ChatWhiteboardRequestInput): {
  title: string;
  topic: string;
  content: string;
  targetMinutes: number;
} {
  const prompt = (input.promptText || '').trim();
  const docText = (input.fileText || '').trim();
  const title = deriveTitleFromInput(input.fileName, prompt || docText);
  const topic = prompt
    ? (prompt.length <= 72 ? prompt : `${prompt.slice(0, 69).trimEnd()}...`)
    : 'Visual Intuition & Step-by-Step Walkthrough';

  let content = docText;
  if (docText && prompt) {
    content = `Focus Question: ${prompt}\n\nSource Material:\n${docText}`;
  } else if (!docText) {
    content = prompt;
  }

  const minutes = Math.max(2, Math.min(10, Math.round(input.targetMinutes ?? (content.length > 600 ? 5 : 4))));
  return { title, topic, content: content.slice(0, MAX_EXTRACTED_CHARS), targetMinutes: minutes };
}

/** Extracts clean text client-side from `.pdf` (via pdfjs-dist) or UTF-8 text/markdown files. */
export async function extractDocumentInput(file: File): Promise<ExtractedDocumentResult> {
  const fileName = file.name || 'document';
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(fileName);

  if (!isPdf) {
    const raw = (await file.text()).replace(/\r/g, '').trim();
    if (!raw) {
      throw new Error('The uploaded text file is empty.');
    }
    return {
      title: deriveTitleFromInput(fileName, raw),
      fileName,
      text: raw.slice(0, MAX_EXTRACTED_CHARS),
    };
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
  try {
    const pageLimit = Math.min(pdfDoc.numPages, MAX_PDF_PAGES);
    const chunks: string[] = [];
    let totalChars = 0;

    for (let i = 1; i <= pageLimit && totalChars < MAX_EXTRACTED_CHARS; i++) {
      const page = await pdfDoc.getPage(i);
      const tc = await page.getTextContent();
      const pageStr = tc.items
        .map((item) => (typeof (item as { str?: unknown }).str === 'string' ? (item as { str: string }).str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageStr) {
        chunks.push(pageStr);
        totalChars += pageStr.length + 1;
      }
    }

    const combined = chunks.join('\n\n').trim().slice(0, MAX_EXTRACTED_CHARS);
    if (combined.length < 15) {
      throw new Error('No readable text found in this PDF (it may contain only scanned images). Try pasting text instead.');
    }

    return {
      title: deriveTitleFromInput(fileName, combined),
      fileName,
      text: combined,
      pageCount: pdfDoc.numPages,
    };
  } finally {
    await pdfDoc.destroy();
  }
}
