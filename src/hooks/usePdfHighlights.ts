import { useState, useEffect, useCallback } from 'react';

export interface PdfHighlightItem {
  id: string;
  text: string;
  page: number;
  color: string;
  createdAt: number;
}

const HIGHLIGHTS_EVENT = 'pdf-highlights-updated';

function readStoredHighlights(documentId?: string): PdfHighlightItem[] {
  if (!documentId || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`pdf_highlights_${documentId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendPdfHighlight(documentId: string | undefined, text: string, page = 1): PdfHighlightItem[] | null {
  if (!documentId || typeof window === 'undefined') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const existing = readStoredHighlights(documentId);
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
 * Synchronizes PDF highlights for a document via localStorage + custom window events
 * without echoing event writes back into storage effects.
 */
export function usePdfHighlights(documentId?: string) {
  const [highlights, setHighlights] = useState<PdfHighlightItem[]>(() => readStoredHighlights(documentId));

  useEffect(() => {
    setHighlights(readStoredHighlights(documentId));
  }, [documentId]);

  useEffect(() => {
    if (!documentId || typeof window === 'undefined') return;
    const handleSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{ documentId?: string }>).detail;
      if (detail?.documentId && detail.documentId !== documentId) return;
      setHighlights(readStoredHighlights(documentId));
    };
    window.addEventListener(HIGHLIGHTS_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(HIGHLIGHTS_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [documentId]);

  const addHighlight = useCallback(
    (text: string, page = 1) => {
      const updated = appendPdfHighlight(documentId, text, page);
      if (updated) setHighlights(updated);
    },
    [documentId]
  );

  return { highlights, addHighlight };
}
