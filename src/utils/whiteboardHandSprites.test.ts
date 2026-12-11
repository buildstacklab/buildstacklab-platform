import assert from 'node:assert/strict';
import {
  computeVectorPencilPlacement,
  drawVectorPencilCursor,
} from './whiteboardHandSprites';

{
  // 1. Active pencil cursor anchors cleanly without lift offset or image dependencies
  const active = computeVectorPencilPlacement({ x: 200, y: 150, angle: 0.25 }, true);
  assert.equal(active.tool, 'pencil');
  assert.equal(active.isLifted, false);
  assert.equal(active.offsetX, 0);
  assert.equal(active.offsetY, 0);
  assert.ok(active.tilt < -0.5 && active.tilt > -1.3);

  // 2. Lifted travel & eraser mode switch geometry cleanly
  const lifted = computeVectorPencilPlacement({ x: 200, y: 150, lifted: true, angle: 1.4 }, true);
  assert.equal(lifted.isLifted, true);
  assert.ok(lifted.alpha < active.alpha);

  const eraser = computeVectorPencilPlacement({ x: 300, y: 200, tool: 'eraser' }, true);
  assert.equal(eraser.tool, 'eraser');

  // 3. Draws vector pencil and eraser natively onto headless Canvas 2D mock with zero Image imports
  let rotates = 0;
  let fills = 0;
  let rects = 0;
  const mockCtx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {
      rotates++;
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {
      fills++;
    },
    fillRect() {
      rects++;
    },
    stroke() {
      rects++;
    },
  } as unknown as CanvasRenderingContext2D;

  drawVectorPencilCursor(mockCtx, { x: 10, y: 10, angle: 0.1 }, true, true);
  assert.equal(rotates, 1);
  assert.ok(fills >= 2 && rects >= 4, 'expected vector pencil cone, tip, barrel, ferrule, and eraser cap');

  drawVectorPencilCursor(mockCtx, { x: 25, y: 25, tool: 'eraser' }, true, true);
  assert.equal(rotates, 2);
}
