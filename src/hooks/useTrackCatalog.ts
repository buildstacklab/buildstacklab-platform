import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import api, { ProblemDto, UserStatsDto } from '../services/api';
import { TrackScope } from '../utils/courseSelection';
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
  track: 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN';
  scope: TrackScope;
  userPrefix: string;
  propUserStats?: UserStatsDto | null;
  mapProblem: (p: ProblemDto) => T;
}

export function useTrackCatalog<T extends { id: string; title: string; category: string; description: string; documentId?: string }>({
  courseId,
  track,
  scope,
  userPrefix,
  propUserStats,
  mapProblem,
}: UseTrackCatalogOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const { selectedId, selectId, reconcileWithItems } = useCourseScopedSelection(scope, userPrefix, courseId);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [internalUserStats, setInternalUserStats] = useState<UserStatsDto | null>(null);

  const mapProblemRef = useRef(mapProblem);
  useEffect(() => {
    mapProblemRef.current = mapProblem;
  }, [mapProblem]);

  const fetchItems = useCallback(async () => {
    if (!courseId) {
      setItems([]);
      reconcileWithItems([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const problems = await api.getCourseTrackProblems(courseId, track);
      const mapped = (problems || []).map((p) => mapProblemRef.current(p));
      setItems(mapped);
      reconcileWithItems(mapped);
    } catch (err) {
      console.warn(`Could not load ${track} problems:`, err);
      setItems([]);
      reconcileWithItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [courseId, track, reconcileWithItems]);

  const fetchUserStats = useCallback(async () => {
    try {
      const stats = await api.getUserStats();
      setInternalUserStats(stats);
    } catch (err) {
      console.warn('Could not load user stats:', err);
    }
  }, []);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  useEffect(() => {
    if (!propUserStats) void fetchUserStats();
  }, [propUserStats, fetchUserStats]);

  const currentItem = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((item) => item.id === selectedId) || items[0] || null;
  }, [items, selectedId]);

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
    selectedId,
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
