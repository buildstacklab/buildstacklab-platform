import assert from 'node:assert/strict';
import type { SpatialMentalModelDto } from '../services/apiTypes';
import { spatialModelToTeachingLesson } from './spatialToWhiteboard';
import { compileLessonChoreography } from './whiteboardChoreography';

{
  assert.equal(spatialModelToTeachingLesson(null), null);

  const model: SpatialMentalModelDto = {
    topic: 'Two Sum Sorted Array',
    archetype: 'ARRAY_TRACK',
    spatialPrime: {
      visualAnchor: 'Two pointers squeezing inward on sorted boxes.',
      geometrySummary: '1D Sorted Array',
      targetOrConstraint: 'Find pair summing to 9',
      components: [{ name: 'Left', symbol: 'L', initialPosition: 'index 0' }],
    },
    audioScript: {
      intro: 'Picture four sorted numbers on a line.',
      fullNarrationText: '',
      stages: [
        {
          phase: 'ORIENTATION',
          title: 'Setup Pointers at Ends',
          actionHighlight: 'L=0, R=3 -> sum 17',
          instruction: 'Place left at two and right at fifteen so their sum equals seventeen.',
          mentalCue: 'Sorted order lets us steer inward.',
          durationSeconds: 10,
          visualFrame: {
            kind: 'ARRAY',
            caption: 'Sorted nums',
            formula: '2 + 15 = 17 > 9',
            cells: [
              { label: '0', value: '2', state: 'start', reason: 'left start' },
              { label: '1', value: '7', state: 'normal' },
              { label: '2', value: '11', state: 'normal' },
              { label: '3', value: '15', state: 'blocked', reason: 'too large with 2' },
            ],
            pointers: [
              { index: 0, name: 'L' },
              { index: 3, name: 'R' },
            ],
          },
        },
        {
          phase: 'THE_MOVEMENT',
          title: 'Slide Right Pointer Left',
          actionHighlight: 'R moves 3 -> 1',
          instruction: 'Slide right pointer inward past eleven directly onto seven.',
          mentalCue: 'Sum shrinks cleanly as R moves left.',
          durationSeconds: 12,
          visualFrame: {
            kind: 'ARRAY',
            caption: 'Pointer Squeeze',
            formula: '2 + 7 = 9 (Match!)',
            cells: [
              { label: '0', value: '2', state: 'match', reason: 'left stays' },
              { label: '1', value: '7', state: 'goal', reason: 'target match' },
              { label: '2', value: '11', state: 'dim' },
              { label: '3', value: '15', state: 'dim' },
            ],
            pointers: [
              { index: 0, name: 'L' },
              { index: 1, name: 'R' },
            ],
          },
        },
        {
          phase: 'KEY_TAKEAWAY',
          title: 'Composite State Check',
          actionHighlight: 'One linear scan',
          instruction: 'Combine stack and DP matrix intuition in a single pass.',
          mentalCue: 'O(N) time, O(1) space.',
          durationSeconds: 11,
          visualFrame: {
            kind: 'COMPOSITE',
            caption: 'Combined View',
            frames: [
              {
                kind: 'GRID',
                caption: 'DP Grid',
                colHeaders: ['i', 'val'],
                rows: [[{ value: '0' }, { value: '2', state: 'active' }]],
              },
              {
                kind: 'STACK',
                caption: 'History Stack',
                items: [{ label: '2', state: 'match' }],
                rejected: [{ label: '15', reason: 'exceeded target' }],
              },
            ],
          },
        },
      ],
    },
    realityProbe: {
      question: 'Why move R left?',
      options: ['Sum too large', 'Random', 'Reset', 'Sort'],
      correctOptionIndex: 0,
      explanation: 'Rightmost values only make sums larger.',
    },
    codeBridge: {
      invariantSummary: 'while (l < r)',
      timeComplexity: 'O(N)',
      spaceComplexity: 'O(1)',
      starterSnippet: 'while (l < r) {\n  int s = a[l] + a[r];\n  if (s == target) return new int[]{l, r};\n}',
    },
  };

  const lesson = spatialModelToTeachingLesson(model);
  assert.ok(lesson !== null);
  assert.equal(lesson.sourceMode, 'MINDS_EYE');
  assert.equal(lesson.steps?.length, 6, '3 stages + setup + realityProbe + codeBridge = 6 detailed scenes');

  const setupEls = lesson.steps![0].elements!;
  assert.ok(setupEls.some((e) => e.type === 'table' && e.zone === 'left_visual'));

  const step1Els = lesson.steps![1].elements!;
  assert.ok(step1Els.some((e) => e.type === 'worked_array' && e.zone === 'left_visual'));
  assert.ok(step1Els.some((e) => e.type === 'strike_out'), 'blocked cell reason should generate strike_out');

  const step2Els = lesson.steps![2].elements!;
  assert.ok(step2Els.some((e) => e.type === 'pointer_move' && e.text === 'R' && (e.x2 ?? 999) < (e.x ?? 0)), 'R moving 3 -> 1 should generate leftward pointer_move');

  const step3Els = lesson.steps![3].elements!;
  assert.ok(step3Els.some((e) => e.type === 'table'), 'GRID inside COMPOSITE should convert to table');

  const probeEls = lesson.steps![4].elements!;
  assert.ok(probeEls.some((e) => e.type === 'sketch' && e.icon === 'warning'), 'reality probe should include ordered warning sketch');
  assert.ok(probeEls.some((e) => e.type === 'strike_out'), 'reality probe should cross out trap option');

  const codeEls = lesson.steps![5].elements!;
  assert.ok(codeEls.some((e) => e.type === 'code_spotlight' && e.zone === 'bottom_code'), 'code bridge step should include code_spotlight');

  const compiled = compileLessonChoreography(lesson);
  assert.ok(compiled.allActions.length >= 60, `expected rich compiled micro-actions, got ${compiled.allActions.length}`);
}
