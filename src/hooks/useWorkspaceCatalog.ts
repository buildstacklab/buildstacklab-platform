import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import api, { ProblemDto, UserStatsDto, CourseDto, CourseDocumentDto } from '../services/api';
import { safeStorageSet } from '../utils/safeStorage';
import { readSelectedCourseId, writeSelectedCourseId } from '../utils/courseSelection';
import {
  LAB_TRACK_OPTIONS,
  LabTrackId,
  normalizeProblemTrack,
  filterProblemsForLabFilter,
  countProblemsByTrack,
} from '../utils/labTracks';
import { buildDocProblemCountMap } from './useTrackCatalog';

/**
 * Manages workspace courses, documents, user stats, and cross-track lab catalog filters.
 */
export function useWorkspaceCatalog(userPrefix: string) {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => readSelectedCourseId(userPrefix));
  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [coursesLoaded, setCoursesLoaded] = useState<boolean>(false);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState<number>(0);
  const [labTrackFilter, setLabTrackFilter] = useState<'ALL' | LabTrackId>(() => {
    try {
      const raw = localStorage.getItem('learning_lab_track_filter');
      if (raw && (raw === 'ALL' || LAB_TRACK_OPTIONS.some((t) => t.id === raw))) {
        return raw as 'ALL' | LabTrackId;
      }
      return 'ALL';
    } catch {
      return 'ALL';
    }
  });

  const [catalogState, setCatalogState] = useState<{ courseId: string; items: ProblemDto[] }>({
    courseId: '',
    items: [],
  });
  const [manualCatalogBusy, setManualCatalogBusy] = useState<boolean>(false);
  const [docsState, setDocsState] = useState<{ courseId: string; items: CourseDocumentDto[] }>({
    courseId: '',
    items: [],
  });
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);
  const [userStats, setUserStats] = useState<UserStatsDto | null>(null);
  const [algoSearchQuery, setAlgoSearchQuery] = useState<string>('');
  const [algoSelectedCategory, setAlgoSelectedCategory] = useState<string>('ALL');

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
  const activeCourseId = selectedCourseId || activeCourse?.id || '';
  const activeCourseIdRef = useRef<string>(activeCourseId);
  useEffect(() => {
    activeCourseIdRef.current = activeCourseId;
  }, [activeCourseId]);

  const selectedCourseRef = useRef<string>(selectedCourseId);
  useEffect(() => {
    selectedCourseRef.current = selectedCourseId;
  }, [selectedCourseId]);

  const catalogReqRef = useRef<number>(0);

  const applyFetchedCourses = useCallback(
    (list: CourseDto[]) => {
      setCourses(list);
      setCoursesLoaded(true);
      if (list.length > 0) {
        if (!list.some((c) => c.id === selectedCourseRef.current)) {
          setSelectedCourseId(list[0].id);
          writeSelectedCourseId(userPrefix, list[0].id);
        }
      } else {
        setSelectedCourseId('');
        writeSelectedCourseId(userPrefix, '');
      }
    },
    [userPrefix]
  );

  const fetchCourses = useCallback(async () => {
    try {
      const list = await api.getCourses();
      applyFetchedCourses(list);
    } catch (e) {
      console.warn('Failed to fetch courses in layout:', e);
      setCoursesLoaded(true);
    }
  }, [applyFetchedCourses]);

  const fetchProblemsCatalog = useCallback(async (overrideCourseId?: string) => {
    const reqId = ++catalogReqRef.current;
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    if (!targetCourse) {
      setCatalogState({ courseId: '', items: [] });
      return;
    }
    setManualCatalogBusy(true);
    try {
      const list = await api.getCourseTrackProblems(targetCourse, '').catch(() => []);
      if (reqId === catalogReqRef.current) {
        setCatalogState({ courseId: targetCourse, items: list || [] });
      }
    } catch (err) {
      console.warn('Failed to fetch problems catalog:', err);
      if (reqId === catalogReqRef.current) {
        setCatalogState({ courseId: targetCourse, items: [] });
      }
    } finally {
      if (reqId === catalogReqRef.current) setManualCatalogBusy(false);
    }
  }, []);

  const fetchCourseDocuments = useCallback(async (overrideCourseId?: string) => {
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    if (!targetCourse) {
      setDocsState({ courseId: '', items: [] });
      return;
    }
    try {
      const docs = await api.getCourseDocuments(targetCourse, '');
      setDocsState({ courseId: targetCourse, items: docs || [] });
    } catch (err) {
      console.warn('Could not load course documents:', err);
    }
  }, []);

  const fetchUserStats = useCallback(async () => {
    try {
      const stats = await api.getUserStats();
      setUserStats(stats);
    } catch (err) {
      console.warn('Failed to fetch user stats:', err);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .getCourses()
      .then((list) => {
        if (!cancelled) applyFetchedCourses(list);
      })
      .catch((e) => {
        console.warn('Failed to fetch courses in layout:', e);
        if (!cancelled) setCoursesLoaded(true);
      });
    api
      .getUserStats()
      .then((stats) => {
        if (!cancelled) setUserStats(stats);
      })
      .catch((err) => console.warn('Failed to fetch user stats:', err));
    return () => {
      cancelled = true;
    };
  }, [applyFetchedCourses]);

  useEffect(() => {
    if (!activeCourseId) return;
    let cancelled = false;
    const reqId = ++catalogReqRef.current;
    api
      .getCourseTrackProblems(activeCourseId, '')
      .then((list) => {
        if (!cancelled && reqId === catalogReqRef.current) {
          setCatalogState({ courseId: activeCourseId, items: list || [] });
        }
      })
      .catch(() => {
        if (!cancelled && reqId === catalogReqRef.current) {
          setCatalogState({ courseId: activeCourseId, items: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeCourseId, sidebarRefreshKey]);

  useEffect(() => {
    if (!activeCourseId) return;
    let cancelled = false;
    api
      .getCourseDocuments(activeCourseId, '')
      .then((docs) => {
        if (!cancelled) setDocsState({ courseId: activeCourseId, items: docs || [] });
      })
      .catch((err) => console.warn('Could not load course documents:', err));
    return () => {
      cancelled = true;
    };
  }, [activeCourseId, sidebarRefreshKey]);

  const problemsList = useMemo(
    () => (activeCourseId && catalogState.courseId === activeCourseId ? catalogState.items : []),
    [activeCourseId, catalogState]
  );
  const courseDocuments = useMemo(
    () => (activeCourseId && docsState.courseId === activeCourseId ? docsState.items : []),
    [activeCourseId, docsState]
  );
  const isLoadingProblems =
    !coursesLoaded ||
    manualCatalogBusy ||
    Boolean(activeCourseId && catalogState.courseId !== activeCourseId);

  const trackCounts = useMemo(() => countProblemsByTrack(problemsList), [problemsList]);
  const trackScopedProblems = useMemo(
    () => filterProblemsForLabFilter(problemsList, labTrackFilter),
    [problemsList, labTrackFilter]
  );

  const labCategories = useMemo(() => {
    const set = new Set<string>();
    trackScopedProblems.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [trackScopedProblems]);

  const filteredSidebarProblems = useMemo(() => {
    const q = algoSearchQuery.trim().toLowerCase();
    return trackScopedProblems.filter((p) => {
      if (algoSelectedCategory !== 'ALL' && p.category !== algoSelectedCategory) return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    });
  }, [trackScopedProblems, algoSelectedCategory, algoSearchQuery]);

  const docProblemCounts = useMemo(() => buildDocProblemCountMap(problemsList), [problemsList]);
  const solvedSet = useMemo(() => new Set(userStats?.solvedProblemIds || []), [userStats?.solvedProblemIds]);
  const solvedTrackCount = useMemo(
    () => trackScopedProblems.reduce((acc, p) => acc + (solvedSet.has(p.id) ? 1 : 0), 0),
    [trackScopedProblems, solvedSet]
  );

  const selectCourseInCatalog = useCallback(
    (courseId: string) => {
      activeCourseIdRef.current = courseId;
      setSelectedCourseId(courseId);
      writeSelectedCourseId(userPrefix, courseId);
      setLabTrackFilter('ALL');
      safeStorageSet('learning_lab_track_filter', 'ALL');
      setAlgoSelectedCategory('ALL');
      setSidebarRefreshKey((k) => k + 1);
    },
    [userPrefix]
  );

  const resolveSelectedCatalogItem = useCallback(
    (problemId: string) => problemsList.find((p) => p.id === problemId) || null,
    [problemsList]
  );

  const getTrackForItem = useCallback(
    (item: ProblemDto | null): LabTrackId => normalizeProblemTrack(item?.track),
    []
  );

  return {
    selectedCourseId,
    courses,
    setCourses,
    activeCourse,
    activeCourseId,
    activeCourseIdRef,
    sidebarRefreshKey,
    setSidebarRefreshKey,
    labTrackFilter,
    setLabTrackFilter,
    problemsList,
    isLoadingProblems,
    courseDocuments,
    readingDoc,
    setReadingDoc,
    userStats,
    algoSearchQuery,
    setAlgoSearchQuery,
    algoSelectedCategory,
    setAlgoSelectedCategory,
    trackCounts,
    trackScopedProblems,
    labCategories,
    filteredSidebarProblems,
    docProblemCounts,
    solvedSet,
    solvedTrackCount,
    fetchCourses,
    fetchProblemsCatalog,
    fetchCourseDocuments,
    fetchUserStats,
    selectCourseInCatalog,
    resolveSelectedCatalogItem,
    getTrackForItem,
  };
}
