import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'learning_sidebar_collapsed';
const TOGGLE_EVENT = 'sidebar-collapse-toggle';

export function useSidebarCollapse(options?: { enableKeyboardShortcut?: boolean }) {
  const enableShortcut = options?.enableKeyboardShortcut ?? false;

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const setCollapsed = useCallback((next: boolean) => {
    setIsCollapsed(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
      window.dispatchEvent(new Event(TOGGLE_EVENT));
    } catch {}
  }, []);

  useEffect(() => {
    const sync = () => {
      try {
        setIsCollapsed(localStorage.getItem(STORAGE_KEY) === 'true');
      } catch {}
    };
    window.addEventListener(TOGGLE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(TOGGLE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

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
