import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import api, { ProblemDto, UserStatsDto } from '../services/api';
import { TrackScope } from '../utils/courseSelection';
import { normalizeProblemTrack } from '../utils/labTracks';
import { useCourseScopedSelection } from './useCourseScopedSelection';

export function buildDocProblemCountMap<T extends { documentId?: string }>(items: readonly T[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.documentId) {
      counts.set(item.documentId, (counts.get(item.documentId) || 0) + 1);
    }
  }
  return counts;
}

interface UseTrackCatalogOptions<T extends { id: string; title: string; category: string; description: string; documentId?: string }> {
  courseId?: string;
  track: 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN' | 'SDK';
  scope: TrackScope;
  userPrefix: string;
  propUserStats?: UserStatsDto | null;
  mapProblem: (p: ProblemDto) => T;
  externalSelectedItemId?: string;
  externalProblems?: ProblemDto[];
  onProblemsMutated?: () => Promise<void> | void;
}

export function useTrackCatalog<T extends { id: string; title: string; category: string; description: string; documentId?: string }>({
  courseId,
  track,
  scope,
  userPrefix,
  propUserStats,
  mapProblem,
  externalSelectedItemId,
  externalProblems,
  onProblemsMutated,
}: UseTrackCatalogOptions<T>) {
  const catalogKey = courseId ? `${courseId}:${track}` : '';
  const [fetchedState, setFetchedState] = useState<{ key: string; items: T[] }>({ key: '', items: [] });
  const [manualLoading, setManualLoading] = useState<boolean>(false);
  const { selectedId, selectId, reconcileWithItems } = useCourseScopedSelection(scope, userPrefix, courseId);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const hasExternalProblems = externalProblems !== undefined;
  const [internalUserStats, setInternalUserStats] = useState<UserStatsDto | null>(null);

  const mapProblemRef = useRef(mapProblem);
  const reconcileRef = useRef(reconcileWithItems);
  useEffect(() => {
    mapProblemRef.current = mapProblem;
    reconcileRef.current = reconcileWithItems;
  }, [mapProblem, reconcileWithItems]);

  const items = useMemo(() => {
    if (externalProblems) {
      return externalProblems
        .filter((p) => normalizeProblemTrack(p.track) === track)
        .map((p) => mapProblem(p));
    }
    return catalogKey && fetchedState.key === catalogKey ? fetchedState.items : [];
  }, [externalProblems, fetchedState, catalogKey, track, mapProblem]);

  const fetchItems = useCallback(async () => {
    if (hasExternalProblems) {
      if (onProblemsMutated) await onProblemsMutated();
      return;
    }
    if (!courseId) {
      setFetchedState({ key: '', items: [] });
      reconcileWithItems([]);
      return;
    }
    setManualLoading(true);
    try {
      const problems = await api.getCourseTrackProblems(courseId, track);
      const mapped = (problems || []).map((p) => mapProblem(p));
      setFetchedState({ key: `${courseId}:${track}`, items: mapped });
      reconcileWithItems(mapped);
    } catch (err) {
      console.warn(`Could not load ${track} problems:`, err);
      setFetchedState({ key: `${courseId}:${track}`, items: [] });
      reconcileWithItems([]);
    } finally {
      setManualLoading(false);
    }
  }, [hasExternalProblems, onProblemsMutated, courseId, track, mapProblem, reconcileWithItems]);

  const fetchUserStats = useCallback(async () => {
    try {
      const stats = await api.getUserStats();
      setInternalUserStats(stats);
    } catch (err) {
      console.warn('Could not load user stats:', err);
    }
  }, []);

  useEffect(() => {
    if (hasExternalProblems || !courseId) return;
    let cancelled = false;
    const key = `${courseId}:${track}`;
    api
      .getCourseTrackProblems(courseId, track)
      .then((problems) => {
        if (cancelled) return;
        const mapped = (problems || []).map((p) => mapProblemRef.current(p));
        setFetchedState({ key, items: mapped });
        reconcileRef.current(mapped);
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn(`Could not load ${track} problems:`, err);
        setFetchedState({ key, items: [] });
        reconcileRef.current([]);
      });
    return () => {
      cancelled = true;
    };
  }, [hasExternalProblems, courseId, track]);

  useEffect(() => {
    if (propUserStats) return;
    let cancelled = false;
    api
      .getUserStats()
      .then((stats) => {
        if (!cancelled) setInternalUserStats(stats);
      })
      .catch((err) => {
        console.warn('Could not load user stats:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [propUserStats]);

  const effectiveSelectedId = externalSelectedItemId || selectedId;
  const isLoading = !hasExternalProblems && Boolean(courseId) && (manualLoading || fetchedState.key !== catalogKey);

  const currentItem = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((item) => item.id === effectiveSelectedId) || items[0] || null;
  }, [items, effectiveSelectedId]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.category?.trim()) set.add(item.category.trim());
    });
    return ['ALL', ...Array.from(set)];
  }, [items]);

  const effectiveSelectedCategory =
    selectedCategory !== 'ALL' && !categories.includes(selectedCategory) ? 'ALL' : selectedCategory;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const catLower = effectiveSelectedCategory.toLowerCase();
    return items.filter((item) => {
      if (effectiveSelectedCategory !== 'ALL' && !item.category.toLowerCase().includes(catLower)) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, effectiveSelectedCategory, searchQuery]);

  const docProblemCounts = useMemo(() => buildDocProblemCountMap(items), [items]);
  const currentUserStats = propUserStats || internalUserStats;
  const solvedSet = useMemo(
    () => new Set(currentUserStats?.solvedProblemIds || []),
    [currentUserStats?.solvedProblemIds]
  );
  const solvedCount = useMemo(
    () => items.reduce((acc, item) => acc + (solvedSet.has(item.id) ? 1 : 0), 0),
    [items, solvedSet]
  );

  return {
    items,
    selectedId: effectiveSelectedId,
    selectId,
    currentItem,
    isLoading,
    searchQuery,
    setSearchQuery,
    selectedCategory: effectiveSelectedCategory,
    setSelectedCategory,
    categories,
    filteredItems,
    docProblemCounts,
    currentUserStats,
    solvedSet,
    solvedCount,
    fetchItems,
    fetchUserStats,
  };
}
