import { useState, useEffect, useMemo, useCallback } from 'react';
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
  const [fetchedItems, setFetchedItems] = useState<T[]>([]);
  const { selectedId, selectId, reconcileWithItems } = useCourseScopedSelection(scope, userPrefix, courseId);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const hasExternalProblems = externalProblems !== undefined;
  const [isLoadingState, setIsLoadingState] = useState<boolean>(() => !hasExternalProblems);
  const [internalUserStats, setInternalUserStats] = useState<UserStatsDto | null>(null);

  const items = useMemo(() => {
    if (!externalProblems) return fetchedItems;
    return externalProblems
      .filter((p) => normalizeProblemTrack(p.track) === track)
      .map((p) => mapProblem(p));
  }, [externalProblems, fetchedItems, track, mapProblem]);

  const fetchItems = useCallback(async () => {
    if (hasExternalProblems) {
      if (onProblemsMutated) await onProblemsMutated();
      return;
    }
    if (!courseId) {
      setFetchedItems([]);
      reconcileWithItems([]);
      setIsLoadingState(false);
      return;
    }
    setIsLoadingState(true);
    try {
      const problems = await api.getCourseTrackProblems(courseId, track);
      const mapped = (problems || []).map((p) => mapProblem(p));
      setFetchedItems(mapped);
      reconcileWithItems(mapped);
    } catch (err) {
      console.warn(`Could not load ${track} problems:`, err);
      setFetchedItems([]);
      reconcileWithItems([]);
    } finally {
      setIsLoadingState(false);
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
    if (!hasExternalProblems) void fetchItems();
  }, [hasExternalProblems, fetchItems]);

  useEffect(() => {
    if (!propUserStats) void fetchUserStats();
  }, [propUserStats, fetchUserStats]);

  const effectiveSelectedId = externalSelectedItemId || selectedId;
  const isLoading = hasExternalProblems ? false : isLoadingState;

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

  useEffect(() => {
    if (selectedCategory !== 'ALL' && !categories.includes(selectedCategory)) {
      setSelectedCategory('ALL');
    }
  }, [categories, selectedCategory]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const catLower = selectedCategory.toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== 'ALL' && !item.category.toLowerCase().includes(catLower)) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, selectedCategory, searchQuery]);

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
    selectedCategory,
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
