import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { safeStorageSet } from '../utils/safeStorage';

export const SYSTEM_TAGS = ['REVISIT', 'IMPORTANT', 'TRICKY', 'INTERVIEW'] as const;
const TAGS_SYNC_EVENT = 'buildstacklab:tags-updated';

export function normalizeTagInput(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/ +/g, ' ').trim();
  if (!cleaned) return '';
  const clipped = cleaned.slice(0, 32).trim();
  const sysMatch = SYSTEM_TAGS.find((t) => t.toLowerCase() === clipped.toLowerCase());
  return sysMatch || clipped;
}

export function formatTagLabel(tag: string): string {
  switch (tag.toUpperCase()) {
    case 'REVISIT':
      return 'Revisit';
    case 'IMPORTANT':
      return 'Important';
    case 'TRICKY':
      return 'Tricky';
    case 'INTERVIEW':
      return 'Interview';
    default:
      return tag;
  }
}

export function isSystemTag(tag: string): boolean {
  return SYSTEM_TAGS.some((sys) => sys.toLowerCase() === tag.toLowerCase());
}

interface StoredTagState {
  tagsByProblem: Record<string, string[]>;
  availableTags: string[];
}

function mergeAvailableTags(
  baseTags: string[],
  tagsByProblem: Record<string, string[]>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const push = (t: string) => {
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(t);
    }
  };
  SYSTEM_TAGS.forEach(push);
  baseTags.forEach(push);
  Object.values(tagsByProblem).forEach((list) => list.forEach(push));
  return result;
}

/**
 * Manages unlimited per-user system and custom problem tags persisted in SQL DB & Backblaze B2 Cloud,
 * with localStorage cache and cross-track synchronization.
 */
export function useProblemTags() {
  const { user, isAuthenticated } = useAuth();
  const userKey = user?.id || 'guest';
  const storageKey = `learning_user_tags_${userKey}`;

  const [state, setState] = useState<StoredTagState>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const map = parsed?.tagsByProblem && typeof parsed.tagsByProblem === 'object' ? parsed.tagsByProblem : {};
        const avail = Array.isArray(parsed?.availableTags) ? parsed.availableTags : [];
        return {
          tagsByProblem: map,
          availableTags: mergeAvailableTags(avail, map),
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      tagsByProblem: {},
      availableTags: [...SYSTEM_TAGS],
    };
  });

  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);

  const persistAndBroadcast = useCallback(
    (nextState: StoredTagState) => {
      safeStorageSet(storageKey, JSON.stringify(nextState));
      window.dispatchEvent(
        new CustomEvent(TAGS_SYNC_EVENT, { detail: { userKey, state: nextState } })
      );
    },
    [storageKey, userKey]
  );

  // Sync from SQL DB / B2 Cloud when authenticated
  useEffect(() => {
    let active = true;
    if (!isAuthenticated) {
      return () => {
        active = false;
      };
    }

    api.getUserProblemTags().then((serverData) => {
      if (!active || !serverData) return;
      const map = serverData.tagsByProblem || {};
      const nextState: StoredTagState = {
        tagsByProblem: map,
        availableTags: mergeAvailableTags(serverData.availableTags || [], map),
      };
      setState(nextState);
      safeStorageSet(storageKey, JSON.stringify(nextState));
    });

    return () => {
      active = false;
    };
  }, [isAuthenticated, storageKey]);

  // Listen to cross-component updates across tracks
  useEffect(() => {
    const handleSync = (e: Event) => {
      const custom = e as CustomEvent<{ userKey: string; state: StoredTagState }>;
      if (custom.detail && custom.detail.userKey === userKey && custom.detail.state) {
        setState(custom.detail.state);
      }
    };
    window.addEventListener(TAGS_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(TAGS_SYNC_EVENT, handleSync);
  }, [userKey]);

  const getTagsForProblem = useCallback(
    (problemId?: string | null): string[] => {
      if (!problemId) return [];
      return state.tagsByProblem[problemId] || [];
    },
    [state.tagsByProblem]
  );

  const hasTag = useCallback(
    (problemId: string | null | undefined, tag: string): boolean => {
      if (!problemId || !tag) return false;
      const list = state.tagsByProblem[problemId] || [];
      return list.some((t) => t.toLowerCase() === tag.toLowerCase());
    },
    [state.tagsByProblem]
  );

  const setProblemTag = useCallback(
    async (problemId: string, rawTag: string, enabled: boolean) => {
      if (!problemId) return;
      const cleanTag = normalizeTagInput(rawTag);
      if (!cleanTag) return;

      // Reuse canonical user casing if already known
      const canonicalTag =
        state.availableTags.find((t) => t.toLowerCase() === cleanTag.toLowerCase()) || cleanTag;

      const currentTags = state.tagsByProblem[problemId] || [];
      const alreadyHas = currentTags.some((t) => t.toLowerCase() === canonicalTag.toLowerCase());

      let nextProblemTags = currentTags;
      if (enabled && !alreadyHas) {
        nextProblemTags = [...currentTags, canonicalTag];
      } else if (!enabled && alreadyHas) {
        nextProblemTags = currentTags.filter((t) => t.toLowerCase() !== canonicalTag.toLowerCase());
      }

      const nextMap = { ...state.tagsByProblem };
      if (nextProblemTags.length > 0) {
        nextMap[problemId] = nextProblemTags;
      } else {
        delete nextMap[problemId];
      }

      const optimisticState: StoredTagState = {
        tagsByProblem: nextMap,
        availableTags: mergeAvailableTags(
          enabled ? [...state.availableTags, canonicalTag] : state.availableTags,
          nextMap
        ),
      };

      setState(optimisticState);
      persistAndBroadcast(optimisticState);

      const serverRes = await api.setProblemTag(problemId, canonicalTag, enabled);
      if (serverRes && serverRes.tagsByProblem) {
        const syncedState: StoredTagState = {
          tagsByProblem: serverRes.tagsByProblem,
          availableTags: mergeAvailableTags(serverRes.availableTags || [], serverRes.tagsByProblem),
        };
        setState(syncedState);
        persistAndBroadcast(syncedState);
      }
    },
    [state, persistAndBroadcast]
  );

  const toggleTag = useCallback(
    async (problemId: string, rawTag: string) => {
      if (!problemId) return;
      const cleanTag = normalizeTagInput(rawTag);
      if (!cleanTag) return;
      await setProblemTag(problemId, cleanTag, !hasTag(problemId, cleanTag));
    },
    [hasTag, setProblemTag]
  );

  const deleteTagGlobally = useCallback(
    async (rawTag: string) => {
      const cleanTag = normalizeTagInput(rawTag);
      if (!cleanTag) return;

      const nextMap: Record<string, string[]> = {};
      Object.entries(state.tagsByProblem).forEach(([pid, list]) => {
        const filtered = list.filter((t) => t.toLowerCase() !== cleanTag.toLowerCase());
        if (filtered.length > 0) {
          nextMap[pid] = filtered;
        }
      });

      const optimisticAvail = state.availableTags.filter(
        (t) => isSystemTag(t) || t.toLowerCase() !== cleanTag.toLowerCase()
      );
      const optimisticState: StoredTagState = {
        tagsByProblem: nextMap,
        availableTags: mergeAvailableTags(optimisticAvail, nextMap),
      };

      if (selectedTagFilter && selectedTagFilter.toLowerCase() === cleanTag.toLowerCase()) {
        setSelectedTagFilter(null);
      }
      setState(optimisticState);
      persistAndBroadcast(optimisticState);

      const serverRes = await api.deleteUserTagGlobally(cleanTag);
      if (serverRes && serverRes.tagsByProblem) {
        const syncedState: StoredTagState = {
          tagsByProblem: serverRes.tagsByProblem,
          availableTags: mergeAvailableTags(serverRes.availableTags || [], serverRes.tagsByProblem),
        };
        setState(syncedState);
        persistAndBroadcast(syncedState);
      }
    },
    [state, selectedTagFilter, persistAndBroadcast]
  );

  const isRevisit = useCallback(
    (problemId?: string | null) => hasTag(problemId, 'REVISIT'),
    [hasTag]
  );

  const toggleRevisit = useCallback(
    async (problemId: string) => {
      await toggleTag(problemId, 'REVISIT');
    },
    [toggleTag]
  );

  return {
    tagsByProblem: state.tagsByProblem,
    availableTags: state.availableTags,
    selectedTagFilter,
    setSelectedTagFilter,
    getTagsForProblem,
    hasTag,
    setProblemTag,
    toggleTag,
    deleteTagGlobally,
    isRevisit,
    toggleRevisit,
  };
}

export default useProblemTags;
