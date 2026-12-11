import assert from 'node:assert/strict';
import type { TeachingBoardElementDto } from '../services/apiTypes';
import {
  allocSequentialSlot,
  allocWeightedSlot,
  computeStepElementSchedule,
} from './sequentialStrokeHelper';

{
  // 1. Sub-slots are strictly non-overlapping sequential windows
  assert.equal(allocSequentialSlot(0.2, 1, 4), 0);
  assert.equal(allocSequentialSlot(0.5, 1, 4), 1);
  assert.ok(allocSequentialSlot(0.375, 1, 4) > 0.45 && allocSequentialSlot(0.375, 1, 4) < 0.55);

  const weights = [0.6, 0.4] as const;
  assert.equal(allocWeightedSlot(0.5, 1, weights), 0);
  assert.equal(allocWeightedSlot(0.6, 0, weights), 1);

  // 2. computeStepElementSchedule produces strict single-writer non-overlapping element windows
  const elements: TeachingBoardElementDto[] = [
    { id: 'h1', type: 'heading', text: 'Title', triggerWord: 'one' },
    { id: 'arr1', type: 'worked_array', text: 'nums', items: ['2', '7', '11'], triggerWord: 'one' },
    { id: 'n1', type: 'handwrite', text: 'Look at 7', triggerWord: 'one' },
    { id: 'c1', type: 'pen_circle', targetId: 'n1', targetToken: '7', triggerWord: 'one' },
  ];
  const schedule = computeStepElementSchedule(elements, ['one', 'two'], undefined, () => 0);
  assert.equal(schedule.length, elements.length);

  // Sort intervals by triggerRatio and confirm ZERO overlap between adjacent writers
  const sorted = [...schedule].sort((a, b) => a.triggerRatio - b.triggerRatio);
  for (let i = 1; i < sorted.length; i++) {
    const prevEnd = sorted[i - 1].triggerRatio + sorted[i - 1].animSpan;
    assert.ok(
      sorted[i].triggerRatio >= prevEnd - 1e-6,
      `element ${i} (${sorted[i].triggerRatio}) must start after element ${i - 1} finishes (${prevEnd})`
    );
  }

  // Dependent overlay (index 3) must always run after target base element (index 2)
  assert.ok(schedule[3].triggerRatio >= schedule[2].triggerRatio + schedule[2].animSpan - 1e-6);

  // 3. Voice-anchored cues wait cleanly for spoken word ratios instead of cramming at t=0
  const voiceTimed = computeStepElementSchedule(
    [
      { id: 'h1', type: 'heading', text: 'Title', triggerWord: 'intro' },
      { id: 'n1', type: 'handwrite', text: 'Invariant check', triggerWord: 'invariant' },
    ],
    ['intro', 'wait', 'wait', 'wait', 'invariant'],
    undefined,
    (cue) => (cue === 'invariant' ? 0.65 : 0)
  );
  assert.ok(voiceTimed[1].triggerRatio >= 0.6, `expected voice-locked trigger >= 0.6, got ${voiceTimed[1].triggerRatio}`);
}
