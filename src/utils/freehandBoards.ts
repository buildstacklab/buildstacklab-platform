import type { WhiteboardDto } from '../services/apiTypes';

export const FREEHAND_KEY_PREFIX = 'freehand_';
const FREEHAND_INDEX_KEY = 'bsl_freehand_boards_v1';

export interface FreehandBoardMeta {
  id: string;
  title: string;
  updatedAt: string;
}

export function isFreehandBoardKey(key: string): boolean {
  return key.startsWith(FREEHAND_KEY_PREFIX);
}

export function loadFreehandBoardIndex(): FreehandBoardMeta[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FREEHAND_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is FreehandBoardMeta =>
        Boolean(b && typeof b.id === 'string' && typeof b.title === 'string')
    );
  } catch {
    return [];
  }
}

export function saveFreehandBoardIndex(list: FreehandBoardMeta[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FREEHAND_INDEX_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

export function createFreehandBoardMeta(existingCount = 0, title?: string): FreehandBoardMeta {
  const id = `${FREEHAND_KEY_PREFIX}${Date.now().toString(36)}`;
  return {
    id,
    title: (title || '').trim() || `Untitled Canvas ${existingCount + 1}`,
    updatedAt: new Date().toISOString(),
  };
}

/** Merges locally indexed freehand board titles with remote ProblemWhiteboard records. */
export function mergeRemoteFreehandBoards(
  localList: FreehandBoardMeta[],
  remoteList: WhiteboardDto[]
): FreehandBoardMeta[] {
  const byId = new Map<string, FreehandBoardMeta>();
  for (const item of localList) byId.set(item.id, item);
  for (const dto of remoteList) {
    if (!dto?.problemId || !isFreehandBoardKey(dto.problemId)) continue;
    const prev = byId.get(dto.problemId);
    byId.set(dto.problemId, {
      id: dto.problemId,
      title: prev?.title || `Canvas (${dto.problemId.slice(FREEHAND_KEY_PREFIX.length, FREEHAND_KEY_PREFIX.length + 5)})`,
      updatedAt: dto.updatedAt || prev?.updatedAt || new Date().toISOString(),
    });
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.updatedAt || '').localeCompare(a.updatedAt || '')
  );
}
