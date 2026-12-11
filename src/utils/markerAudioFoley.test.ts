import assert from 'node:assert/strict';
import { computeFoleyGainProfile, MarkerAudioFoley } from './markerAudioFoley';

{
  // 1. Lifted or idle pen stays completely silent
  assert.equal(computeFoleyGainProfile({ x: 10, y: 10 }, { x: 80, y: 10, lifted: true }, 16, true).gain, 0);
  assert.equal(computeFoleyGainProfile({ x: 10, y: 10 }, { x: 80, y: 10 }, 16, false).gain, 0);
  assert.equal(computeFoleyGainProfile(null, { x: 80, y: 10 }, 16, true).gain, 0);

  // 2. Stationary jitter below velocity threshold produces silence
  assert.equal(computeFoleyGainProfile({ x: 50, y: 50 }, { x: 50.05, y: 50 }, 16, true).gain, 0);

  // 3. Fast marker movement raises frequency and gain subtly while staying non-intrusive
  const slowMarker = computeFoleyGainProfile({ x: 0, y: 0 }, { x: 2, y: 0 }, 16, true);
  const fastMarker = computeFoleyGainProfile({ x: 0, y: 0 }, { x: 14, y: 0 }, 16, true);
  assert.ok(fastMarker.gain > slowMarker.gain && fastMarker.gain <= 0.04);
  assert.ok(fastMarker.filterHz > slowMarker.filterHz);

  // 4. Eraser felt scrub produces warmer, lower bandpass spectrum than marker nib
  const eraser = computeFoleyGainProfile({ x: 0, y: 0 }, { x: 10, y: 0, tool: 'eraser' }, 16, true);
  assert.ok(eraser.gain > 0.01 && eraser.filterHz < fastMarker.filterHz - 400);

  // 5. MarkerAudioFoley safely operates in headless Node without AudioContext
  const foley = new MarkerAudioFoley();
  foley.unlock();
  foley.update({ x: 10, y: 10 }, true, true, 16);
  foley.silence();
  foley.dispose();
}
