/**
 * Safe localStorage utilities that prevent QuotaExceededError crashes
 * (e.g., when large whiteboard caches fill the 5MB browser quota).
 *
 * Whiteboards are already backed by the backend DB & Backblaze B2, so
 * large whiteboard cache entries can be safely evicted to keep code drafts,
 * auth tokens, and navigation state working reliably.
 */

const WHITEBOARD_CACHE_PREFIXES = ['learning_whiteboard_', 'pdf_whiteboard_'];
const DEFAULT_MAX_WHITEBOARD_CACHE_CHARS = 180_000;

const isWhiteboardCacheKey = (key: string): boolean => {
  if (key === 'pdf_whiteboard_night_mode' || key === 'pdf_whiteboard_split_ratio') {
    return false;
  }
  return WHITEBOARD_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
};

/**
 * Removes oversized or all cached whiteboard blobs from localStorage to free space.
 * Returns the number of entries removed.
 */
export const evictWhiteboardCaches = (options?: {
  excludeKey?: string;
  onlyOversized?: boolean;
  maxChars?: number;
}): number => {
  if (typeof window === 'undefined' || !window.localStorage) return 0;

  const excludeKey = options?.excludeKey;
  const onlyOversized = options?.onlyOversized ?? false;
  const maxChars = options?.maxChars ?? DEFAULT_MAX_WHITEBOARD_CACHE_CHARS;

  let removed = 0;
  try {
    const candidates: { key: string; size: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k === excludeKey || !isWhiteboardCacheKey(k)) continue;
      const val = localStorage.getItem(k) || '';
      if (!onlyOversized || val.length > maxChars) {
        candidates.push({ key: k, size: val.length });
      }
    }

    // Evict largest entries first
    candidates.sort((a, b) => b.size - a.size);
    for (const item of candidates) {
      localStorage.removeItem(item.key);
      removed++;
    }
  } catch {
    // Ignore storage access errors
  }
  return removed;
};

/**
 * Safely writes a value to localStorage without throwing QuotaExceededError.
 * If quota is exceeded, evicts cached whiteboard entries (which are cloud-backed)
 * and retries once.
 */
export const safeStorageSet = (
  key: string,
  value: string,
  options?: { maxChars?: number }
): boolean => {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  if (options?.maxChars && value.length > options.maxChars) {
    // Remove stale older cache for this key if the new payload exceeds local cache cap
    try {
      localStorage.removeItem(key);
    } catch {}
    return false;
  }

  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    // Free up space by evicting large whiteboard caches (already stored in DB/B2)
    evictWhiteboardCaches({ excludeKey: key, onlyOversized: false });
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
};
