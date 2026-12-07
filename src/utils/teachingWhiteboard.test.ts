import assert from 'node:assert/strict';
import {
  chooseAnnotationInkStyle,
  computeActiveWordState,
  renderTeachingBoardCanvas,
  resolveWordLockedInkProgress,
} from './teachingWhiteboard';
import type { TeachingBoardStepDto, VoiceWordTimingDto } from '../services/apiTypes';

function createMockCanvas2d(): {
  ctx: CanvasRenderingContext2D;
  fillTextCalls: string[];
  rotateCount: () => number;
  redCircleXs: () => number[];
} {
  const fillTextCalls: string[] = [];
  let currentPathXs: number[] = [];
  const redXs: number[] = [];
  let rotates = 0;
  const gradient = { addColorStop() {} };
  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    translate() {},
    rotate() {
      rotates++;
    },
    scale() {},
    beginPath() {
      currentPathXs = [];
    },
    closePath() {},
    moveTo(mx: number) {
      if (Number.isFinite(mx)) currentPathXs.push(mx);
    },
    lineTo(lx: number) {
      if (Number.isFinite(lx)) currentPathXs.push(lx);
    },
    quadraticCurveTo() {},
    ellipse() {},
    arc() {},
    fill() {},
    stroke() {
      if (String(this.strokeStyle).toUpperCase() === '#DC2626') {
        redXs.push(...currentPathXs);
      }
    },
    fillRect() {},
    clearRect() {},
    createRadialGradient() {
      return gradient;
    },
    measureText(text: string) {
      return { width: (text || '').length * 8 } as TextMetrics;
    },
    fillText(text: string) {
      fillTextCalls.push(String(text));
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, fillTextCalls, rotateCount: () => rotates, redCircleXs: () => redXs };
}

{
  // 1. Annotation style heuristic selects cursive for short conversational prose, print for equations/code
  assert.equal(chooseAnnotationInkStyle('key idea!'), 'cursive');
  assert.equal(chooseAnnotationInkStyle('watch this step'), 'cursive');
  assert.equal(chooseAnnotationInkStyle('O(n log n) bound'), 'print');
  assert.equal(chooseAnnotationInkStyle('i=0, j=1 -> swap'), 'print');
  assert.equal(chooseAnnotationInkStyle('this explanatory note is longer than threshold'), 'print');

  // 2. Hybrid Paper Ink canvas renders structured typed chrome + live handwritten annotations without errors
  const step: TeachingBoardStepDto = {
    stepNumber: 1,
    title: 'Binary Search Midpoint',
    narration: 'Notice why mid moves here when arr[mid] is smaller.',
    takeaway: 'Divide search space in half each step.',
    durationSec: 12,
    elements: [
      { id: 'h1', type: 'heading', text: 'Binary Search Midpoint', x: 48, y: 24 },
      { id: 'arr1', type: 'worked_array', text: 'Sorted Array', items: ['0=2', '1=5', '2=9', '3=14'], activeIndices: [1], x: 48, y: 80, width: 420, height: 140 },
      { id: 'tbl1', type: 'table', text: 'Complexity', items: ['Case | Time', 'Best | O(1)', 'Worst | O(log n)'], x: 48, y: 240, width: 320, height: 150 },
      { id: 'fl1', type: 'flow', text: 'Pipeline', items: ['Check mid', 'Shrink'], activeIndices: [0], x: 400, y: 240, width: 320, height: 140 },
      { id: 'plt1', type: 'plot', xLabel: 'Step k', yLabel: 'Range n/2^k', curve: 'logarithmic', x: 760, y: 220, width: 280, height: 180 },
      { id: 'hw1', type: 'handwrite', text: 'key idea!', x: 520, y: 100, width: 220, color: 'blue' },
      { id: 'hw2', type: 'callout', text: 'arr[mid] < target', x: 520, y: 150, width: 240, color: 'red' },
      { id: 'ex1', type: 'pdf_excerpt', text: 'Sorted invariants halve the search range.', x: 48, y: 420, width: 420, height: 70 },
      { id: 'box1', type: 'box', text: 'Invariant', items: ['lo <= hi'], x: 520, y: 400, width: 260, height: 90 },
      { id: 'circ1', type: 'pen_circle', targetId: 'hw1', color: 'amber' },
      { id: 'br1', type: 'brace', targetId: 'hw2', text: 'why?', color: 'green' },
    ],
  };

  const { ctx, fillTextCalls, rotateCount } = createMockCanvas2d();
  renderTeachingBoardCanvas(ctx, 1120, 630, {
    steps: [step],
    activeStepIndex: 0,
    stepProgress: 0.72,
    studioFrame: true,
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 1,
    isNightMode: false,
  });

  // Crisp slide typography rendered via canvas fillText while ink notes render via handwritten paths
  assert.ok(fillTextCalls.some((t) => t.includes('Binary Search Midpoint')), 'expected typed slide heading');
  assert.ok(fillTextCalls.some((t) => t.includes('Complexity')), 'expected typed table title');
  assert.ok(fillTextCalls.some((t) => t.includes('Invariant')), 'expected typed box title');
  assert.ok(!fillTextCalls.some((t) => t.includes('key idea!')), 'handwrite prose should draw as ink strokes, not fillText');
  assert.ok(rotateCount() >= 1, 'expected angled stylus nib rotation on active stroke');

  const sync = computeActiveWordState(step, 0.5);
  assert.ok(sync.tokens.length >= 6);

  // 3. Word-locked pacing follows ElevenLabs wordTimestamps monotonically
  const timings: VoiceWordTimingDto[] = [
    { word: 'Notice', startMs: 0, endMs: 400 },
    { word: 'how', startMs: 450, endMs: 700 },
    { word: 'halves', startMs: 1000, endMs: 1800 },
    { word: 'search', startMs: 2000, endMs: 2800 },
    { word: 'range', startMs: 3000, endMs: 3800 },
    { word: 'quickly', startMs: 4000, endMs: 5000 },
  ];
  const tokens = timings.map((w) => w.word);
  const pBefore = resolveWordLockedInkProgress('halves search range', 320, 20, 'cursive', 0.15, 0.2, 0.24, tokens, timings);
  const pMid = resolveWordLockedInkProgress('halves search range', 320, 20, 'cursive', 0.48, 0.2, 0.24, tokens, timings);
  const pLater = resolveWordLockedInkProgress('halves search range', 320, 20, 'cursive', 0.76, 0.2, 0.24, tokens, timings);
  const pDone = resolveWordLockedInkProgress('halves search range', 320, 20, 'cursive', 0.996, 0.2, 0.24, tokens, timings);
  assert.equal(pBefore, 0);
  assert.ok(pMid > 0.1 && pMid < pLater, `expected monotonic progression (${pMid} < ${pLater})`);
  assert.equal(pDone, 1);

  // 4. Token-level pen_circle highlights a narrower sub-span than circling the full handwritten line
  const renderTokenBounds = (withToken: boolean) => {
    const { ctx: c, redCircleXs } = createMockCanvas2d();
    const tokStep: TeachingBoardStepDto = {
      stepNumber: 1,
      title: 'Token Test',
      narration: 'Count total unique pairs cleanly.',
      elements: [
        { id: 'eq1', type: 'handwrite', text: 'count = 3 * 1 = 3', x: 100, y: 120, width: 420 },
        {
          id: 'c1',
          type: 'pen_circle',
          targetId: 'eq1',
          ...(withToken ? { targetToken: '3' } : {}),
          color: 'red',
        },
      ],
    };
    renderTeachingBoardCanvas(c, 1120, 630, {
      steps: [tokStep],
      activeStepIndex: 0,
      stepProgress: 1,
      studioFrame: true,
      userStrokes: [],
      activeUserStroke: null,
      pan: { x: 0, y: 0 },
      zoom: 1,
      isNightMode: false,
    });
    const xs = redCircleXs();
    return Math.max(...xs) - Math.min(...xs);
  };
  const fullSpan = renderTokenBounds(false);
  const tokenSpan = renderTokenBounds(true);
  assert.ok(tokenSpan > 15 && tokenSpan < fullSpan * 0.45, `expected compact token circle (${tokenSpan}) < full line (${fullSpan})`);
}
