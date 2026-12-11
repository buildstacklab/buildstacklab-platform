import assert from 'node:assert/strict';
import {
  HAND_SPRITE_SPECS,
  computePhotoHandPlacement,
  drawPhotoHandSpriteCursor,
} from './whiteboardHandSprites';

{
  // 1. Both marker and eraser sprites define crisp positive dimensions & valid tip anchors
  for (const mode of ['marker', 'eraser'] as const) {
    const spec = HAND_SPRITE_SPECS[mode];
    assert.ok(spec.renderWidth >= 300 && spec.renderHeight >= 300);
    assert.ok(spec.anchorX > 0 && spec.anchorX < 0.25);
    assert.ok(spec.anchorY > 0.04 && spec.anchorY < 0.45);
  }

  // 2. Active marker anchors exact tip near origin with subtle bounded wrist articulation
  const activeMarker = computePhotoHandPlacement({ x: 200, y: 150, angle: 0.25 }, 'marker', true);
  assert.equal(activeMarker.isLifted, false);
  assert.ok(Math.abs(activeMarker.drawX + activeMarker.drawW * HAND_SPRITE_SPECS.marker.anchorX) < 0.01);
  assert.ok(Math.abs(activeMarker.wristTilt) <= 0.05, 'forearm must stay steady without wild spinning');

  // 3. Lifted travel & eraser mode scale gently and cap wrist tilt
  const liftedMarker = computePhotoHandPlacement({ x: 200, y: 150, lifted: true, angle: 1.4 }, 'marker', true);
  assert.equal(liftedMarker.isLifted, true);
  assert.ok(liftedMarker.drawW > activeMarker.drawW, 'lifted hand should scale slightly closer to camera');

  const activeEraser = computePhotoHandPlacement({ x: 300, y: 200, angle: Math.PI, tool: 'eraser' }, 'eraser', true);
  assert.equal(activeEraser.isLifted, false);
  assert.ok(Math.abs(activeEraser.wristTilt) <= 0.04);

  // 4. Headless canvas safely reports false before browser image decode without throwing
  const didDraw = drawPhotoHandSpriteCursor({} as CanvasRenderingContext2D, { x: 10, y: 10 }, 'marker', true, true);
  assert.equal(didDraw, false);
}
