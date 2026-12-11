import assert from 'node:assert/strict';
import {
  chooseAnnotationInkStyle,
  computeActiveWordState,
  computeCameraForTarget,
  computeTableLayout,
  getBoardOverviewRect,
  getBoardZoneRect,
  interpolateCamera,
  renderTeachingBoardCanvas,
  resolveWordLockedInkProgress,
} from './teachingWhiteboard';
import { computeWorkedArrayGeometry } from './sequentialStrokeHelper';
import type { TeachingBoardStepDto, VoiceWordTimingDto } from '../services/apiTypes';

function createMockCanvas2d(): {
  ctx: CanvasRenderingContext2D;
  fillTextCalls: string[];
  rotateCount: () => number;
  redCircleXs: () => number[];
  lineDashCount: () => number;
} {
  const fillTextCalls: string[] = [];
  let currentPathXs: number[] = [];
  const redXs: number[] = [];
  let rotates = 0;
  let lineDashes = 0;
  let strokes = 0;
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
    setLineDash(segs: number[]) {
      if (Array.isArray(segs) && segs.length > 0) lineDashes++;
    },
    fill() {},
    stroke() {
      strokes++;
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
  return {
    ctx,
    fillTextCalls,
    rotateCount: () => rotates,
    redCircleXs: () => redXs,
    lineDashCount: () => lineDashes,
    strokeCount: () => strokes,
  };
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

  const { ctx, fillTextCalls, rotateCount, strokeCount } = createMockCanvas2d();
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

  // Pure pencil/pen ink: even full structured diagrams + annotations draw stroke-by-stroke with 0 fillText calls
  assert.equal(fillTextCalls.length, 0, 'entire whiteboard scene should render pure pencil/pen ink with 0 fillText calls');
  assert.ok(strokeCount() >= 25, `expected progressive marker strokes across diagram outlines & ink notes, got ${strokeCount()}`);
  assert.ok(rotateCount() >= 1, 'expected angled pencil/stylus nib rotation on active stroke');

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

  // 5. Continuous multi-zone board coordinates & camera helpers frame zones cleanly without overlap
  const z0 = getBoardZoneRect(0, 5);
  const z1 = getBoardZoneRect(1, 5);
  const z3 = getBoardZoneRect(3, 5);
  assert.ok(z1.x >= z0.x + z0.width, 'zone 1 should sit cleanly to the right of zone 0');
  assert.ok(z3.y >= z0.y + z0.height, 'zone 3 should wrap cleanly onto second row');
  const overview = getBoardOverviewRect(5);
  assert.ok(overview.width >= z1.x + z1.width && overview.height >= z3.y + z3.height);
  const camA = computeCameraForTarget(1000, 600, z0);
  const camB = computeCameraForTarget(1000, 600, z1);
  const camMid = interpolateCamera(camA, camB, 0.5);
  assert.ok(camMid.pan.x < camA.pan.x && camMid.pan.x > camB.pan.x);

  // 6. Continuous board + new gestures (strike_out, erase_rect, pointer_move) render cleanly across zones
  const { ctx: cbCtx, fillTextCalls: cbText, rotateCount: cbRot, lineDashCount: cbDash, strokeCount: cbStrokes } = createMockCanvas2d();
  const s1: TeachingBoardStepDto = {
    stepNumber: 1,
    heading: 'Zone One Setup',
    narration: 'Initialize pointers and array.',
    elements: [
      { id: 'arrA', type: 'worked_array', text: 'nums', items: ['2', '7', '11'], activeIndices: [0], x: 56, y: 100, width: 420, height: 140 },
    ],
  };
  const s2: TeachingBoardStepDto = {
    stepNumber: 2,
    heading: 'Zone Two Mutation',
    narration: 'Cross out stale note, wipe box, and slide pointer.',
    takeaway: 'Sliding R shrinks stale sum.',
    elements: [
      { id: 'oldNote', type: 'handwrite', text: 'try 2 + 11', x: 556, y: 106, width: 320, color: 'slate', triggerWord: 'Cross' },
      { id: 'st1', type: 'strike_out', targetId: 'oldNote', color: 'red', triggerWord: 'stale' },
      { id: 'er1', type: 'erase_rect', targetId: 'oldNote', triggerWord: 'wipe' },
      { id: 'pm1', type: 'pointer_move', text: 'R', x: 350, y: 210, x2: 240, y2: 210, color: 'amber', triggerWord: 'slide' },
    ],
  };
  renderTeachingBoardCanvas(cbCtx, 1120, 630, {
    steps: [s1, s2],
    activeStepIndex: 1,
    stepProgress: 0.85,
    continuousBoard: true,
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 0.5,
    isNightMode: false,
  });
  assert.equal(cbText.length, 0, 'seamless continuous whiteboard must write all values & takeaways via pen strokes with 0 fillText calls');
  assert.ok(cbStrokes() >= 20, `expected worked_array + strike_out + pointer_move strokes, got ${cbStrokes()}`);
  assert.ok(cbDash() >= 2, 'expected seamless gutter divider and pointer_move dashed trajectory');
  assert.ok(cbRot() >= 1, 'expected stylus nib drawn on active zone');

  // 7. Hand-holding-marker cursor style renders cleanly across mock Canvas 2D
  const { ctx: hmCtx, rotateCount: hmRot } = createMockCanvas2d();
  renderTeachingBoardCanvas(hmCtx, 1120, 630, {
    steps: [s1, s2],
    activeStepIndex: 1,
    stepProgress: 0.55,
    continuousBoard: true,
    cursorStyle: 'hand_marker',
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 0.5,
    isNightMode: false,
  });
  assert.ok(hmRot() >= 1, 'expected rotated hand+marker cursor during active drawing');

  // 8. Dependent pen_circle must NOT draw before target handwrite finishes, and => splits array label cleanly
  const depStep: TeachingBoardStepDto = {
    stepNumber: 1,
    heading: 'Dependency Gate',
    narration: 'Why lines j=0 slope 0 and j=1 slope -2 give best total cost 14.',
    elements: [
      { id: 'arr_dep', type: 'worked_array', text: 'Cost', items: ['i=0=>0', 'i=1=>14'], activeIndices: [1], x: 56, y: 96, width: 320, height: 140 },
      { id: 'hw_dep', type: 'handwrite', text: 'Why: Lines j=0 slope 0 -> cost 14', x: 556, y: 120, width: 420, color: 'slate', triggerWord: 'Why' },
      { id: 'c_dep', type: 'pen_circle', targetId: 'hw_dep', targetToken: '14', color: 'red', triggerWord: 'Why' },
    ],
  };
  const { ctx: earlyCtx, redCircleXs: earlyRed } = createMockCanvas2d();
  renderTeachingBoardCanvas(earlyCtx, 1120, 630, {
    steps: [depStep],
    activeStepIndex: 0,
    stepProgress: 0.08,
    continuousBoard: true,
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 1,
    isNightMode: false,
  });
  assert.equal(earlyRed().length, 0, 'pen_circle must wait while target handwrite is still in progress');

  const { ctx: lateCtx, redCircleXs: lateRed, strokeCount: lateStrokes } = createMockCanvas2d();
  renderTeachingBoardCanvas(lateCtx, 1120, 630, {
    steps: [depStep],
    activeStepIndex: 0,
    stepProgress: 0.96,
    continuousBoard: true,
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 1,
    isNightMode: false,
  });
  assert.ok(lateRed().length > 0, 'pen_circle should draw cleanly once target handwrite finishes');
  assert.ok(lateStrokes() > 10, 'worked_array outlines + overlays should render cleanly');

  // 9. code_spotlight writes wrapped lines purely with paper pen strokes and 0 fillText calls
  const codeMock = createMockCanvas2d();
  renderTeachingBoardCanvas(codeMock.ctx, 1120, 630, {
    steps: [
      {
        stepNumber: 1,
        heading: 'Paper Code Block',
        narration: 'Write wrapped DP recurrence onto paper.',
        elements: [
          {
            id: 'code_flat',
            type: 'code_spotlight',
            zone: 'bottom_code',
            text: 'for (int i = 1; i < n; i++) { dp[i] = Math.min(dp[i], hull.query(x[i]) + cost[i]); }',
            activeIndices: [1],
            x: 48,
            y: 260,
            width: 820,
            height: 150,
          },
        ],
      },
    ],
    activeStepIndex: 0,
    stepProgress: 0.92,
    studioFrame: true,
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 1,
    isNightMode: false,
  });
  assert.equal(codeMock.fillTextCalls.length, 0, 'code_spotlight must use pure pen ink strokes rather than typed fillText');
  assert.ok(codeMock.strokeCount() >= 5, `expected paper border + margin rule strokes, got ${codeMock.strokeCount()}`);
  assert.ok(codeMock.rotateCount() >= 1, 'expected pencil/stylus cursor tracking wrapped code strokes');

  // 10. tree_graph, balance_scale, and timeline_bars render cleanly in pure pen ink (0 fillText calls)
  const diagMock = createMockCanvas2d();
  renderTeachingBoardCanvas(diagMock.ctx, 1120, 630, {
    steps: [
      {
        stepNumber: 1,
        heading: 'Native Ink Diagrams',
        narration: 'Draw tree, balance, and timeline with pencil.',
        elements: [
          { id: 'tg1', type: 'tree_graph', text: 'Call Tree', items: ['r|f(3)|||active', 'c|f(2)|||goal'], layers: ['r->c|-1|active|1'], x: 48, y: 80, width: 320, height: 200 },
          { id: 'bs1', type: 'balance_scale', text: 'Parity Check', items: ['L|2|(', 'R|2|)', 'OK|1'], x: 400, y: 80, width: 320, height: 200 },
          { id: 'tl1', type: 'timeline_bars', text: 'Intervals', xLabel: '0|10|s', items: ['A|1|5|0|active'], layers: ['3|Cut'], x: 750, y: 80, width: 320, height: 200 },
        ],
      },
    ],
    activeStepIndex: 0,
    stepProgress: 0.88,
    studioFrame: true,
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom: 1,
    isNightMode: false,
  });
  assert.equal(diagMock.fillTextCalls.length, 0, 'tree_graph/balance_scale/timeline_bars must render purely in pen ink with 0 fillText');
  assert.ok(diagMock.strokeCount() >= 10 && diagMock.rotateCount() >= 1);

  // 11. Proportional table columns + dynamic row heights prevent multi-line cell overlap, and worked_array title clears cell headers
  const tbl = computeTableLayout(
    {
      type: 'table',
      text: 'Key Pieces on the Board',
      items: [
        'Symbol | Role & Start',
        'L | Seller Counter (left pan)',
        'R | Buyer Counter (right pan)',
        'X | Price Marker (center line)',
      ],
    },
    460
  );
  assert.ok(tbl.colWidths[1] > tbl.colWidths[0] * 1.8, 'wide description column should get proportionally more width');
  assert.ok(tbl.topOffset >= 30, 'table header must clear caption');
  for (let r = 1; r < tbl.rows.length; r++) {
    assert.ok(tbl.rowOffsets[r] >= tbl.rowOffsets[r - 1] + tbl.rowHeights[r - 1], 'rows must stack without vertical overlap');
  }

  const arrGeom = computeWorkedArrayGeometry(48, 84, 465, 165, 2, 42);
  assert.ok(arrGeom.cellW >= 120, `expected wide worked_array cells for 2 items, got ${arrGeom.cellW}`);
  assert.ok(arrGeom.cellY - 22 >= 84 + 42 + 6, 'cell top label must sit cleanly below wrapped worked_array title');
}
