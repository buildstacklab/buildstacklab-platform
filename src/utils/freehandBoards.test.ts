import assert from 'node:assert/strict';
import {
  createFreehandBoardMeta,
  isFreehandBoardKey,
  mergeRemoteFreehandBoards,
} from './freehandBoards';

const meta = createFreehandBoardMeta(2);
assert.ok(isFreehandBoardKey(meta.id));
assert.equal(meta.title, 'Untitled Canvas 3');

const merged = mergeRemoteFreehandBoards(
  [{ id: meta.id, title: 'My Architecture Sketch', updatedAt: '2026-12-13T10:00:00Z' }],
  [
    { problemId: 'two-sum', data: '{}', updatedAt: '2026-12-13T12:00:00Z' },
    { problemId: meta.id, data: '{}', updatedAt: '2026-12-13T11:00:00Z' },
    { problemId: 'freehand_abc99', data: '{}', updatedAt: '2026-12-13T12:30:00Z' },
  ]
);

assert.equal(merged.length, 2);
assert.equal(merged[0].id, 'freehand_abc99');
assert.equal(merged[1].title, 'My Architecture Sketch');

console.log('PASS: src/utils/freehandBoards.test.ts');
