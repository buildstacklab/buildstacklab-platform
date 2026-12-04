import { useState, useRef, useEffect, useCallback } from 'react';

/**
 * Timed feedback hook for copy buttons and temporary save confirmations.
 */
export function useClipboardFeedback<T = boolean>(durationMs = 1800) {
  const [activeKey, setActiveKey] = useState<T | null>(null);
  const timerRef = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setActiveKey(null);
  }, []);

  useEffect(() => clear, [clear]);

  const trigger = useCallback(
    (key: T = true as unknown as T) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      setActiveKey(key);
      timerRef.current = window.setTimeout(() => {
        setActiveKey(null);
        timerRef.current = null;
      }, durationMs);
    },
    [durationMs]
  );

  const copy = useCallback(
    async (text: string, key: T = true as unknown as T): Promise<boolean> => {
      if (!text) return false;
      try {
        await navigator.clipboard.writeText(text);
        trigger(key);
        return true;
      } catch {
        return false;
      }
    },
    [trigger]
  );

  return { activeKey, copy, trigger, clear };
}
