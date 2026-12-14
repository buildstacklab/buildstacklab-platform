import { useState, useEffect, useCallback } from 'react';

const DEFAULT_STORAGE_KEY = 'learning_sidebar_collapsed';
const TOGGLE_EVENT = 'sidebar-collapse-toggle';

function readCollapsedState(storageKey: string, defaultCollapsed: boolean): boolean {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === null ? defaultCollapsed : stored === 'true';
  } catch {
    return defaultCollapsed;
  }
}

export function useSidebarCollapse(options?: {
  enableKeyboardShortcut?: boolean;
  storageKey?: string;
  defaultCollapsed?: boolean;
}) {
  const enableShortcut = options?.enableKeyboardShortcut ?? false;
  const storageKey = options?.storageKey ?? DEFAULT_STORAGE_KEY;
  const defaultCollapsed = options?.defaultCollapsed ?? false;
  const toggleEvent = `${TOGGLE_EVENT}:${storageKey}`;

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() =>
    readCollapsedState(storageKey, defaultCollapsed),
  );

  const setCollapsed = useCallback((next: boolean) => {
    setIsCollapsed(next);
    try {
      localStorage.setItem(storageKey, String(next));
      window.dispatchEvent(new Event(toggleEvent));
    } catch {}
  }, [storageKey, toggleEvent]);

  useEffect(() => {
    const sync = () => {
      setIsCollapsed(readCollapsedState(storageKey, defaultCollapsed));
    };
    window.addEventListener(toggleEvent, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(toggleEvent, sync);
      window.removeEventListener('storage', sync);
    };
  }, [storageKey, defaultCollapsed, toggleEvent]);

  useEffect(() => {
    if (!enableShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCollapsed(!isCollapsed);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableShortcut, isCollapsed, setCollapsed]);

  return { isCollapsed, setCollapsed };
}
