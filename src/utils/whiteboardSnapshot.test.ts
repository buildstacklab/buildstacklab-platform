import assert from 'node:assert/strict';
import {
  SNAPSHOT_WORLD_HEIGHT,
  buildUncompressedZip,
  captureLessonThumbnail,
  exportAllScenesZip,
  exportSceneImage,
  renderLessonSceneSnapshots,
  sanitizeWhiteboardAssetFilename,
  sanitizeWhiteboardPdfFilename,
} from './whiteboardSnapshot';
import { STUDIO_SLIDE_HEIGHT } from './teachingWhiteboard';

assert.equal(
  sanitizeWhiteboardPdfFilename('Write-Ahead Log: Recovery & Checkpoints!'),
  'Write-Ahead_Log_Recovery_Checkpoints_whiteboard.pdf'
);
assert.equal(sanitizeWhiteboardPdfFilename('   '), 'whiteboard_notes_whiteboard.pdf');
assert.equal(sanitizeWhiteboardPdfFilename(undefined), 'whiteboard_notes_whiteboard.pdf');
assert.equal(
  sanitizeWhiteboardAssetFilename('Wiz Workflow', 'scene_1.png'),
  'Wiz_Workflow_scene_1.png'
);
assert.ok(SNAPSHOT_WORLD_HEIGHT > STUDIO_SLIDE_HEIGHT);

// Verify STORE-mode ZIP archive structure
const zip = buildUncompressedZip([
  { name: 'scene_01.png', data: new Uint8Array([137, 80, 78, 71]) },
  { name: 'scene_02.png', data: new Uint8Array([1, 2, 3]) },
]);
assert.equal(zip[0], 0x50); // 'P'
assert.equal(zip[1], 0x4b); // 'K'
assert.equal(zip[2], 0x03);
assert.equal(zip[3], 0x04);
// EOCD at end (22 bytes)
const eocdOffset = zip.length - 22;
assert.equal(zip[eocdOffset], 0x50);
assert.equal(zip[eocdOffset + 1], 0x4b);
assert.equal(zip[eocdOffset + 2], 0x05);
assert.equal(zip[eocdOffset + 3], 0x06);
assert.equal(zip[eocdOffset + 8], 2); // 2 entries

// Safe no-op in non-DOM / Node test environment
assert.deepEqual(renderLessonSceneSnapshots({ title: 'Empty', steps: [] }), []);
assert.equal(captureLessonThumbnail({ title: 'Empty', steps: [] }), undefined);
assert.equal(exportSceneImage({ title: 'Empty', steps: [] }, 0, 'png'), null);
assert.equal(exportAllScenesZip({ title: 'Empty', steps: [] }, 'jpg'), null);

console.log('PASS: src/utils/whiteboardSnapshot.test.ts');
