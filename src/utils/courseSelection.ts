import { safeStorageSet } from './safeStorage';

export type TrackScope = 'algorithms' | 'systems' | 'database' | 'sysdesign' | 'sdk';

const LEGACY_COURSE_KEY = 'learning_selected_course_id';

const LEGACY_TRACK_LAST_KEYS: Record<TrackScope, string> = {
  algorithms: 'learning_last_problem_id',
  systems: 'learning_systems_last_id',
  database: 'learning_db_last_id',
  sysdesign: 'learning_sysdesign_last_id',
  sdk: 'learning_sdk_last_id',
};

const safeStorageGet = (key: string): string => {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
};

const safeStorageRemove = (key: string): void => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage cleanup errors
  }
};

export const normalizeUserScope = (userPrefix?: string | null): string => {
  const clean = (userPrefix || '').trim();
  return clean || 'guest';
};

export const getSelectedCourseStorageKey = (userPrefix?: string | null): string =>
  `learning_selected_course_id_${normalizeUserScope(userPrefix)}`;

export const readSelectedCourseId = (userPrefix?: string | null): string =>
  safeStorageGet(getSelectedCourseStorageKey(userPrefix));

export const writeSelectedCourseId = (
  userPrefix: string | null | undefined,
  courseId: string
): void => {
  const scopedKey = getSelectedCourseStorageKey(userPrefix);
  safeStorageRemove(LEGACY_COURSE_KEY);
  if (courseId) {
    safeStorageSet(scopedKey, courseId);
  } else {
    safeStorageRemove(scopedKey);
  }
};

export const getTrackProblemStorageKey = (
  track: TrackScope,
  userPrefix?: string | null,
  courseId?: string | null
): string => {
  const userScope = normalizeUserScope(userPrefix);
  const courseScope = (courseId || '').trim() || 'none';
  return `learning_last_${track}_id_${userScope}_${courseScope}`;
};

export const readTrackLastProblemId = (
  track: TrackScope,
  userPrefix?: string | null,
  courseId?: string | null
): string => {
  const cleanCourseId = (courseId || '').trim();
  if (!cleanCourseId) return '';
  return safeStorageGet(getTrackProblemStorageKey(track, userPrefix, cleanCourseId));
};

export const writeTrackLastProblemId = (
  track: TrackScope,
  userPrefix: string | null | undefined,
  courseId: string | null | undefined,
  problemId: string
): void => {
  // Purge unscoped legacy keys so problems never leak across courses or accounts.
  safeStorageRemove(LEGACY_TRACK_LAST_KEYS[track]);

  const cleanCourseId = (courseId || '').trim();
  if (!cleanCourseId) return;

  const scopedKey = getTrackProblemStorageKey(track, userPrefix, cleanCourseId);
  if (problemId) {
    safeStorageSet(scopedKey, problemId);
  } else {
    safeStorageRemove(scopedKey);
  }
};

/**
 * Resolves a valid selected item ID for the active course's problem list.
 * Returns '' whenever the list is empty so stale items from other courses never stay active.
 */
export const resolveSelectionFromItems = <T extends { id: string }>(
  items: readonly T[],
  ...preferredIds: Array<string | null | undefined>
): string => {
  if (!items || items.length === 0) {
    return '';
  }
  for (const candidate of preferredIds) {
    if (candidate && items.some((item) => item.id === candidate)) {
      return candidate;
    }
  }
  return items[0].id;
};
