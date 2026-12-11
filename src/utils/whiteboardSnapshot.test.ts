import assert from 'node:assert/strict';
import {
  SNAPSHOT_WORLD_HEIGHT,
  captureLessonThumbnail,
  renderLessonSceneSnapshots,
  sanitizeWhiteboardPdfFilename,
} from './whiteboardSnapshot';
import { STUDIO_SLIDE_HEIGHT } from './teachingWhiteboard';

assert.equal(
  sanitizeWhiteboardPdfFilename('Write-Ahead Log: Recovery & Checkpoints!'),
  'Write-Ahead_Log_Recovery_Checkpoints_whiteboard.pdf'
);
assert.equal(sanitizeWhiteboardPdfFilename('   '), 'whiteboard_notes_whiteboard.pdf');
assert.equal(sanitizeWhiteboardPdfFilename(undefined), 'whiteboard_notes_whiteboard.pdf');
assert.ok(SNAPSHOT_WORLD_HEIGHT > STUDIO_SLIDE_HEIGHT);

// Safe no-op in non-DOM / Node test environment
assert.deepEqual(renderLessonSceneSnapshots({ title: 'Empty', steps: [] }), []);
assert.equal(captureLessonThumbnail({ title: 'Empty', steps: [] }), undefined);

console.log('PASS: src/utils/whiteboardSnapshot.test.ts');
