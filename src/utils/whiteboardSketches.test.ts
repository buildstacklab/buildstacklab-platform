import assert from 'node:assert/strict';
import {
  SKETCH_CATALOG,
  drawSketchPrimitive,
  resolveSketchKey,
} from './whiteboardSketches';

{
  // 1. Catalog exposes all 10 clean archetypes with outline & detail paths
  const keys = Object.keys(SKETCH_CATALOG);
  assert.equal(keys.length, 10);
  for (const k of keys) {
    const def = SKETCH_CATALOG[k as keyof typeof SKETCH_CATALOG];
    assert.ok(def.outlines.length >= 1, `${k} must have outlines`);
    assert.ok(def.details.length >= 1, `${k} must have details`);
  }

  // 2. Semantic hint resolver maps topics/keywords to the matching illustration preset
  assert.equal(resolveSketchKey('warning'), 'warning');
  assert.equal(resolveSketchKey('Boundary trap check'), 'warning');
  assert.equal(resolveSketchKey('Time vs space tradeoff'), 'balance');
  assert.equal(resolveSketchKey('Call stack frame'), 'stack');
  assert.equal(resolveSketchKey('Hash cache lookup'), 'cache');
  assert.equal(resolveSketchKey('Invariant lock guard'), 'lock');
  assert.equal(resolveSketchKey('Something completely arbitrary'), 'lightbulb');

  // 3. drawSketchPrimitive sequences outlines -> details -> hatch -> caption without fillText
  let strokes = 0;
  const ctx = {
    globalAlpha: 1,
    strokeStyle: '#000',
    fillStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    save() {},
    restore() {},
    translate() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {
      strokes++;
    },
  } as unknown as CanvasRenderingContext2D;
  const fakeGen = {
    linearPath: (pts: [number, number][]) =>
      ({ sets: [{ type: 'path', ops: [{ op: 'move', data: pts[0] }, ...pts.slice(1).map((pt) => ({ op: 'lineTo', data: pt }))] }] }) as never,
    rectangle: (rx: number, ry: number, rw: number, rh: number) =>
      ({ sets: [{ type: 'fillSketch', ops: [{ op: 'move', data: [rx, ry] }, { op: 'lineTo', data: [rx + rw, ry + rh] }] }] }) as never,
  };
  const mid = drawSketchPrimitive(
    ctx,
    { type: 'sketch', icon: 'balance', text: 'Tradeoff', x: 50, y: 100, width: 200, height: 150 },
    50,
    100,
    200,
    150,
    0.55,
    '#1D4ED8',
    '#18181B',
    (_k, b) => b(),
    fakeGen,
    () => 42
  );
  assert.ok(strokes >= 3, 'expected ordered outline/detail strokes rendered');
  assert.ok(mid.tip !== null, 'expected live pen tip while mid-sketch');

  const done = drawSketchPrimitive(
    ctx,
    { type: 'sketch', icon: 'lightbulb', text: 'Core Idea', x: 50, y: 100, width: 200, height: 150 },
    50,
    100,
    200,
    150,
    0.92,
    '#1D4ED8',
    '#18181B',
    (_k, b) => b(),
    fakeGen,
    () => 42
  );
  assert.ok(done.width >= 200 && strokes >= 8, 'expected completed smooth vector illustration + caption strokes');
}
