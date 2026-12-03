import { useState, useEffect, useCallback, useRef } from 'react';
import {
  TrackScope,
  readTrackLastProblemId,
  writeTrackLastProblemId,
  resolveSelectionFromItems,
} from '../utils/courseSelection';

/**
 * Generic, reusable course- and user-scoped selection hook shared across all tracks.
 * Guarantees that:
 * 1) Each user + course keeps its own independent last-selected problem ID.
 * 2) Switching to or refreshing an empty course always clears stale selections to ''.
 */
export function useCourseScopedSelection(
  track: TrackScope,
  userPrefix: string,
  courseId?: string | null
) {
  const [selectedId, setSelectedId] = useState<string>(() =>
    readTrackLastProblemId(track, userPrefix, courseId)
  );

  const selectedIdRef = useRef(selectedId);
  const prevScopeRef = useRef<string>(`${track}::${userPrefix}::${courseId || ''}`);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    const nextScope = `${track}::${userPrefix}::${courseId || ''}`;
    if (prevScopeRef.current !== nextScope) {
      prevScopeRef.current = nextScope;
      const restored = readTrackLastProblemId(track, userPrefix, courseId);
      selectedIdRef.current = restored;
      setSelectedId(restored);
    }
  }, [track, userPrefix, courseId]);

  const selectId = useCallback(
    (id: string, overrideCourseId?: string | null) => {
      const targetCourse = overrideCourseId !== undefined ? overrideCourseId : courseId;
      selectedIdRef.current = id;
      setSelectedId(id);
      writeTrackLastProblemId(track, userPrefix, targetCourse, id);
    },
    [track, userPrefix, courseId]
  );

  const clearSelectionInMemory = useCallback(() => {
    selectedIdRef.current = '';
    setSelectedId('');
  }, []);

  const reconcileWithItems = useCallback(
    <T extends { id: string }>(
      items: readonly T[],
      extraPreferredIds: Array<string | null | undefined> = [],
      overrideCourseId?: string | null
    ): string => {
      const targetCourse = overrideCourseId !== undefined ? overrideCourseId : courseId;
      const savedId = readTrackLastProblemId(track, userPrefix, targetCourse);
      const nextId = resolveSelectionFromItems(
        items,
        selectedIdRef.current,
        savedId,
        ...extraPreferredIds
      );

      if (nextId !== selectedIdRef.current) {
        selectedIdRef.current = nextId;
        setSelectedId(nextId);
      }
      writeTrackLastProblemId(track, userPrefix, targetCourse, nextId);
      return nextId;
    },
    [track, userPrefix, courseId]
  );

  return {
    selectedId,
    setSelectedId,
    selectId,
    clearSelectionInMemory,
    reconcileWithItems,
  };
}
