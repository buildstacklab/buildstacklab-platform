import { useCallback, useEffect, useRef, useState } from 'react';
import api, {
  type SavedWhiteboardDetailDto,
  type SavedWhiteboardSummaryDto,
} from '../services/api';

const SAVED_WHITEBOARDS_EVENT = 'saved-whiteboards-updated';

/** Broadcasts that saved whiteboards changed so open views stay synchronized without prop drilling. */
export function notifySavedWhiteboardsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SAVED_WHITEBOARDS_EVENT));
  }
}

export interface SavedWhiteboardFilters {
  documentId?: string;
  problemId?: string;
  sourceType?: string;
  enabled?: boolean;
}

/**
 * Fetches and manages lightweight saved whiteboard summaries with automatic cross-view refresh.
 */
export function useSavedWhiteboards(filters: SavedWhiteboardFilters = {}) {
  const { documentId, problemId, sourceType, enabled = true } = filters;
  const [items, setItems] = useState<SavedWhiteboardSummaryDto[]>([]);
  const [loadedKey, setLoadedKey] = useState<string>('');
  const reqSeqRef = useRef(0);

  const filterKey = enabled ? `${documentId || ''}\0${problemId || ''}\0${sourceType || ''}` : '';

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const seq = ++reqSeqRef.current;
    const list = await api.listSavedWhiteboards({
      documentId: documentId || undefined,
      problemId: problemId || undefined,
      sourceType: sourceType || undefined,
    });
    if (reqSeqRef.current === seq) {
      setItems(list);
      setLoadedKey(filterKey);
    }
  }, [enabled, documentId, problemId, sourceType, filterKey]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const seq = ++reqSeqRef.current;
    api
      .listSavedWhiteboards({
        documentId: documentId || undefined,
        problemId: problemId || undefined,
        sourceType: sourceType || undefined,
      })
      .then((list) => {
        if (!cancelled && reqSeqRef.current === seq) {
          setItems(list);
          setLoadedKey(filterKey);
        }
      })
      .catch(() => {
        if (!cancelled && reqSeqRef.current === seq) {
          setLoadedKey(filterKey);
        }
      });

    const onUpdated = () => {
      void refresh();
    };
    window.addEventListener(SAVED_WHITEBOARDS_EVENT, onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(SAVED_WHITEBOARDS_EVENT, onUpdated);
    };
  }, [enabled, documentId, problemId, sourceType, filterKey, refresh]);

  const loadDetail = useCallback(
    (id: string): Promise<SavedWhiteboardDetailDto | null> => api.getSavedWhiteboard(id),
    []
  );

  const remove = useCallback(async (id: string): Promise<boolean> => {
    const ok = await api.deleteSavedWhiteboard(id);
    if (ok) {
      setItems((prev) => prev.filter((item) => item.id !== id));
      notifySavedWhiteboardsUpdated();
    }
    return ok;
  }, []);

  const isLoading = Boolean(enabled && loadedKey !== filterKey);

  return {
    items: enabled ? items : [],
    isLoading,
    refresh,
    loadDetail,
    remove,
  };
}
