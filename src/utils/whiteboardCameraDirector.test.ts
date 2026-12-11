import assert from 'node:assert/strict';
import type { TeachingBoardStepDto } from '../services/apiTypes';
import { getBoardZoneRect } from './teachingWhiteboard';
import { computeElementFocusRect, getCameraFocusKey } from './whiteboardCameraDirector';

{
  const zone = getBoardZoneRect(1, 5);
  const step: TeachingBoardStepDto = {
    stepNumber: 2,
    heading: 'Pointer Sweep',
    narration: 'Compare left visual array against right explanation and bottom code.',
    elements: [
      { id: 'h1', type: 'heading', text: 'Pointer Sweep', x: 48, y: 24 },
      { id: 'arr1', type: 'worked_array', text: 'nums', items: ['2', '7', '11'], x: 56, y: 98, width: 420, height: 140, zone: 'left_visual' },
      { id: 'n1', type: 'handwrite', text: 'Move left pointer inward', x: 556, y: 112, width: 320, zone: 'right_notes' },
      { id: 'n2', type: 'handwrite', text: 'Now sum equals target', x: 556, y: 170, width: 320, zone: 'right_notes' },
      { id: 'c1', type: 'pen_circle', targetId: 'n2', targetToken: 'target', color: 'red' },
      { id: 'code1', type: 'code_spotlight', text: 'left += 1', x: 56, y: 360, width: 960, height: 170, zone: 'bottom_code' },
    ],
  };

  // 1. Opening, heading, and closing frames preserve full zone context without jittery zooms
  assert.deepEqual(computeElementFocusRect(zone, step, 0.02, 'h1'), zone);
  assert.deepEqual(computeElementFocusRect(zone, step, 0.14, 'h1'), zone);
  assert.deepEqual(computeElementFocusRect(zone, step, 0.92, 'n2'), zone);

  // 2. Left visual zooms tighter toward left side of zone
  const leftRect = computeElementFocusRect(zone, step, 0.3, 'arr1');
  assert.ok(leftRect.width < zone.width * 0.75 && leftRect.x <= zone.x + 30);

  // 3. Right notes shift camera center smoothly right while adjacent notes quantize to same region key
  const r1 = computeElementFocusRect(zone, step, 0.52, 'n1');
  const r2 = computeElementFocusRect(zone, step, 0.65, 'n2');
  const rOverlay = computeElementFocusRect(zone, step, 0.72, 'c1');
  assert.ok(r1.x > leftRect.x + 250, 'right column camera should pan right');
  assert.equal(getCameraFocusKey(1, r1), getCameraFocusKey(1, r2), 'adjacent notes must not jitter camera');
  assert.equal(getCameraFocusKey(1, r2), getCameraFocusKey(1, rOverlay), 'overlay should track target element');

  // 4. Bottom wide code pulls slightly wider inside lower region
  const codeRect = computeElementFocusRect(zone, step, 0.82, 'code1');
  assert.ok(codeRect.width > leftRect.width && codeRect.y > zone.y + 80);
}
