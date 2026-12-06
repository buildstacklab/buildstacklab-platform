import { useCallback, useSyncExternalStore } from 'react';

export interface PdfHighlightItem {
  id: string;
  text: string;
  page: number;
  color: string;
  createdAt: number;
}

const HIGHLIGHTS_EVENT = 'pdf-highlights-updated';
const EMPTY_HIGHLIGHTS: PdfHighlightItem[] = [];
const snapshotCache = new Map<string, { raw: string | null; items: PdfHighlightItem[] }>();

function readRawHighlights(documentId?: string): string | null {
  if (!documentId || typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(`pdf_highlights_${documentId}`);
  } catch {
    return null;
  }
}

function getHighlightsSnapshot(documentId?: string): PdfHighlightItem[] {
  if (!documentId || typeof window === 'undefined') return EMPTY_HIGHLIGHTS;
  const raw = readRawHighlights(documentId);
  const cached = snapshotCache.get(documentId);
  if (cached && cached.raw === raw) {
    return cached.items;
  }
  let items: PdfHighlightItem[] = EMPTY_HIGHLIGHTS;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      items = Array.isArray(parsed) ? parsed : EMPTY_HIGHLIGHTS;
    } catch {
      items = EMPTY_HIGHLIGHTS;
    }
  }
  snapshotCache.set(documentId, { raw, items });
  return items;
}

export function appendPdfHighlight(documentId: string | undefined, text: string, page = 1): PdfHighlightItem[] | null {
  if (!documentId || typeof window === 'undefined') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const existing = getHighlightsSnapshot(documentId);
    const nextItem: PdfHighlightItem = {
      id: `hl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      text: trimmed,
      page,
      color: '#FEF08A',
      createdAt: Date.now(),
    };
    const next = [nextItem, ...existing];
    localStorage.setItem(`pdf_highlights_${documentId}`, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(HIGHLIGHTS_EVENT, { detail: { documentId } }));
    return next;
  } catch {
    return null;
  }
}

/**
 * Synchronizes PDF highlights for a document via localStorage + custom window events.
 */
export function usePdfHighlights(documentId?: string) {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!documentId || typeof window === 'undefined') return () => {};
      const handleSync = (evt: Event) => {
        const detail = (evt as CustomEvent<{ documentId?: string }>).detail;
        if (detail?.documentId && detail.documentId !== documentId) return;
        onStoreChange();
      };
      window.addEventListener(HIGHLIGHTS_EVENT, handleSync);
      window.addEventListener('storage', handleSync);
      return () => {
        window.removeEventListener(HIGHLIGHTS_EVENT, handleSync);
        window.removeEventListener('storage', handleSync);
      };
    },
    [documentId]
  );

  const getSnapshot = useCallback(() => getHighlightsSnapshot(documentId), [documentId]);
  const highlights = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_HIGHLIGHTS);

  const addHighlight = useCallback(
    (text: string, page = 1) => {
      appendPdfHighlight(documentId, text, page);
    },
    [documentId]
  );

  return { highlights, addHighlight };
}
