import { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { safeStorageSet } from '../utils/safeStorage';

const REVISIT_SYNC_EVENT = 'buildstacklab:revisit-updated';

/**
 * Manages per-user "Revisit" problem tags persisted in SQL DB and Backblaze B2 Cloud,
 * with localStorage cache for instant hydration and cross-track state sync.
 */
export function useRevisitTags() {
  const { user, isAuthenticated } = useAuth();
  const userKey = user?.id || 'guest';
  const storageKey = `learning_revisit_tags_${userKey}`;

  const [revisitIds, setRevisitIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [revisitOnly, setRevisitOnly] = useState<boolean>(false);

  // Persist local cache whenever userKey/revisitIds changes cleanly
  const writeLocalCache = useCallback(
    (ids: string[]) => {
      safeStorageSet(storageKey, JSON.stringify(ids));
    },
    [storageKey]
  );

  // Sync from cloud/DB on mount or account switch
  useEffect(() => {
    let active = true;
    if (!isAuthenticated) {
      return () => {
        active = false;
      };
    }

    api.getRevisitProblemIds().then((serverIds) => {
      if (!active) return;
      setRevisitIds(serverIds);
      writeLocalCache(serverIds);
    });

    return () => {
      active = false;
    };
  }, [isAuthenticated, userKey, writeLocalCache]);

  // Listen to cross-component updates (switching tracks or toggling in ProblemDescription)
  useEffect(() => {
    const handleSync = (e: Event) => {
      const custom = e as CustomEvent<{ userKey: string; ids: string[] }>;
      if (custom.detail && custom.detail.userKey === userKey && Array.isArray(custom.detail.ids)) {
        setRevisitIds(custom.detail.ids);
      }
    };
    window.addEventListener(REVISIT_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(REVISIT_SYNC_EVENT, handleSync);
  }, [userKey]);

  const revisitSet = useMemo(() => new Set(revisitIds), [revisitIds]);

  const isRevisit = useCallback(
    (problemId?: string | null) => {
      if (!problemId) return false;
      return revisitSet.has(problemId);
    },
    [revisitSet]
  );

  const setProblemRevisit = useCallback(
    async (problemId: string, nextValue: boolean) => {
      if (!problemId) return;

      const exists = revisitIds.includes(problemId);
      const optimisticIds = nextValue
        ? exists
          ? revisitIds
          : [problemId, ...revisitIds]
        : revisitIds.filter((id) => id !== problemId);

      setRevisitIds(optimisticIds);
      writeLocalCache(optimisticIds);
      window.dispatchEvent(
        new CustomEvent(REVISIT_SYNC_EVENT, { detail: { userKey, ids: optimisticIds } })
      );

      // Persist in SQL DB + B2 Cloud
      const res = await api.setProblemRevisit(problemId, nextValue);
      if (res && Array.isArray(res.revisitProblemIds)) {
        setRevisitIds(res.revisitProblemIds);
        writeLocalCache(res.revisitProblemIds);
        window.dispatchEvent(
          new CustomEvent(REVISIT_SYNC_EVENT, { detail: { userKey, ids: res.revisitProblemIds } })
        );
      }
    },
    [revisitIds, userKey, writeLocalCache]
  );

  const toggleRevisit = useCallback(
    async (problemId: string) => {
      if (!problemId) return;
      const nextValue = !revisitSet.has(problemId);
      await setProblemRevisit(problemId, nextValue);
    },
    [revisitSet, setProblemRevisit]
  );

  return {
    revisitIds,
    revisitSet,
    isRevisit,
    setProblemRevisit,
    toggleRevisit,
    revisitOnly,
    setRevisitOnly,
  };
}

export default useRevisitTags;
