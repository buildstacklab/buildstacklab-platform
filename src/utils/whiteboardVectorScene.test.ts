import assert from 'node:assert/strict';
import {
  drawVectorScenePrimitive,
  parseSvgToVectorOps,
  scaleSvgPathD,
} from './whiteboardVectorScene';
import { spatialModelToTeachingLesson } from './spatialToWhiteboard';
import type { DiagramPalette } from './whiteboardDiagrams';
import type { SpatialMentalModelDto, TeachingBoardElementDto } from '../services/apiTypes';

function createMockCanvas(): {
  ctx: CanvasRenderingContext2D;
  strokeCount: () => number;
  fillCount: () => number;
  lineDashUsed: () => boolean;
} {
  let strokes = 0;
  let fills = 0;
  let dashed = false;
  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo(x: number, y: number) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
    },
    lineTo(x: number, y: number) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
    },
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    fillRect() {},
    stroke() {
      strokes++;
    },
    fill() {
      fills++;
    },
    setLineDash(segs: number[]) {
      if (segs.length > 0) dashed = true;
    },
  } as unknown as CanvasRenderingContext2D;

  return {
    ctx,
    strokeCount: () => strokes,
    fillCount: () => fills,
    lineDashUsed: () => dashed,
  };
}

const TEST_PALETTE: DiagramPalette = {
  textPrimary: '#1e293b',
  textSecondary: '#475569',
  sectionBg: '#ffffff',
  sectionBorder: '#cbd5e1',
  isPaper: true,
  accents: {
    blue: { stroke: '#2563eb', fill: '#dbeafe', text: '#1d4ed8' },
    green: { stroke: '#16a34a', fill: '#dcfce7', text: '#15803d' },
    amber: { stroke: '#d97706', fill: '#fef3c7', text: '#b45309' },
    red: { stroke: '#dc2626', fill: '#fee2e2', text: '#b91c1c' },
    violet: { stroke: '#7c3aed', fill: '#ede9fe', text: '#6d28d9' },
    slate: { stroke: '#475569', fill: '#f1f5f9', text: '#334155' },
  },
};

{
  // 1. scaleSvgPathD preserves relative segments, leading lowercase m positioning, and arc sweep flags
  const scaled = scaleSvgPathD('M 10 20 l 10 0 A 15 15 0 0 1 40 20 Z', 0, 0, 2, 10, 5);
  assert.equal(scaled, 'M 30 45 l 20 0 A 30 30 0 0 1 90 45 Z');
  const relStart = scaleSvgPathD('m 12 10 l -4 5 z', 0, 0, 2, 100, 50);
  assert.equal(relStart, 'm 124 70 l -8 10 z');

  // 2. parseSvgToVectorOps converts Mind's Eye SVG shapes into normalized 400x300 ops
  const svg = `<svg viewBox="0 0 200 100">
    <circle cx="100" cy="30" r="18" stroke="#2563eb" fill="#dbeafe" />
    <rect x="20" y="60" width="60" height="25" stroke="#16a34a" stroke-dasharray="4 2" />
    <path d="M 100 48 C 120 60 150 60 170 80" stroke="#7c3aed" />
    <line x1="80" y1="72" x2="150" y2="72" stroke="#dc2626" marker-end="url(#arrow)" />
    <polygon points="10,10 25,10 17,22" fill="#f59e0b" />
    <text x="100" y="95" fill="#d97706">Pulley Force</text>
  </svg>`;
  const ops = parseSvgToVectorOps(svg);
  assert.equal(ops.length, 6);
  assert.equal(ops[0].op, 'circle');
  assert.equal(ops[0].color, 'blue');
  assert.equal(ops[0].fill, true);
  assert.equal(ops[1].op, 'rect');
  assert.equal(ops[1].dashed, true);
  assert.equal(ops[2].op, 'path');
  assert.equal(ops[3].op, 'arrow');
  assert.equal(ops[3].phase, 1);
  assert.equal(ops[4].op, 'poly');
  assert.equal(ops[5].op, 'text');
  assert.equal(ops[5].text, 'Pulley Force');
  assert.equal(ops[5].phase, 2);

  // 3. drawVectorScenePrimitive draws all 9 ops progressively across phases without crashing
  const mock = createMockCanvas();
  const sceneEl: TeachingBoardElementDto = {
    id: 'vs_demo',
    type: 'vector_scene',
    text: 'Pendulum & Forces',
    vectorOps: [
      { op: 'circle', x: 200, y: 120, w: 60, h: 60, color: 'blue', fill: true, phase: 0 },
      { op: 'rect', x: 140, y: 30, w: 120, h: 20, color: 'slate', dashed: true, phase: 0 },
      { op: 'ellipse', x: 200, y: 220, w: 90, h: 32, color: 'violet', phase: 0 },
      { op: 'path', d: 'M 200 50 L 200 90', color: 'amber', phase: 1 },
      { op: 'curve', points: [80, 200, 140, 240, 260, 240, 320, 200], color: 'green', phase: 1 },
      { op: 'poly', points: [40, 40, 80, 40, 60, 75], color: 'amber', fill: true, phase: 1 },
      { op: 'line', x: 40, y: 260, x2: 360, y2: 260, color: 'slate', phase: 1 },
      { op: 'arrow', x: 200, y: 155, x2: 200, y2: 220, text: 'mg', color: 'red', phase: 2 },
      { op: 'text', x: 215, y: 175, text: 'gravity', color: 'red', phase: 2 },
      { op: 'path', d: 'INVALID ??? PATH', color: 'red', phase: 2 },
    ],
  };

  drawVectorScenePrimitive(mock.ctx, sceneEl, 48, 88, 440, 245, 0.35, TEST_PALETTE.accents.blue, TEST_PALETTE);
  const earlyStrokes = mock.strokeCount();
  assert.ok(earlyStrokes > 0, 'early phase should stroke outline ops');

  drawVectorScenePrimitive(mock.ctx, sceneEl, 48, 88, 440, 245, 1.0, TEST_PALETTE.accents.blue, TEST_PALETTE);
  assert.ok(mock.strokeCount() > earlyStrokes, 'later phase should add detail & annotation strokes');
  assert.ok(mock.fillCount() > 0, 'arrows should render filled ink heads');
  assert.equal(mock.lineDashUsed(), true, 'dashed ops should apply line dash');

  // 4. spatialModelToTeachingLesson promotes spatialPrime.svgVisual into vector_scene
  const model: SpatialMentalModelDto = {
    topic: 'Torque & Pulley',
    archetype: 'PHYSICS_SYSTEM',
    spatialPrime: {
      visualAnchor: 'Break tension T along radial and tangential axes.',
      geometrySummary: 'Pulley with hanging weight',
      targetOrConstraint: 'Solve acceleration a',
      svgVisual: '<svg viewBox="0 0 120 120"><circle cx="60" cy="40" r="22" stroke="#2563eb"/><line x1="60" y1="62" x2="60" y2="104" stroke="#dc2626" marker-end="url(#a)"/></svg>',
      components: [],
    },
    audioScript: {
      intro: 'Start by isolating the pulley.',
      fullNarrationText: 'Start by isolating the pulley.',
      stages: [
        { phase: 'SETUP', title: 'Isolate Forces', instruction: 'Draw radial forces.', durationSeconds: 12 },
      ],
    },
    realityProbe: {
      question: 'Does massless pulley equal tension?',
      options: ['Yes', 'No'],
      correctOptionIndex: 0,
      explanation: 'Zero inertia keeps tension uniform.',
    },
    codeBridge: {
      invariantSummary: 'T = m(g - a)',
      timeComplexity: 'O(1)',
      spaceComplexity: 'O(1)',
      starterSnippet: 'const a = (m2 - m1) * g / (m1 + m2);',
    },
  };
  const lesson = spatialModelToTeachingLesson(model);
  const setupStep = lesson?.steps?.[0];
  const vecEl = setupStep?.elements?.find((e) => e.type === 'vector_scene');
  assert.ok(vecEl, 'setup step should emit vector_scene when svgVisual is present');
  assert.equal(vecEl?.vectorOps?.length, 2);

  // 5. Defensive un-hydrated "subject" op, labeled 0-sized ellipse, curve(x2/y2), and bottom text render cleanly
  const subjectMock = createMockCanvas();
  const subjectScene: TeachingBoardElementDto = {
    id: 'vs_subject_fallback',
    type: 'vector_scene',
    text: 'Green Frog',
    vectorOps: [
      { op: 'subject', text: 'frog', x: 20, y: 40, w: 96, h: 96, color: 'green', phase: 0 },
      { op: 'ellipse', text: 'melanin', x: 160, y: 120, w: 0, h: 0, color: 'amber', phase: 1 },
      { op: 'curve', x: 80, y: 80, x2: 180, y2: 120, text: 'detect', color: 'blue', phase: 1 },
      { op: 'text', text: 'Chlorophyll vs keratin', x: 40, y: 999, color: 'slate', phase: 2 },
    ],
  };
  drawVectorScenePrimitive(subjectMock.ctx, subjectScene, 48, 88, 440, 245, 1.0, TEST_PALETTE.accents.green, TEST_PALETTE);
  assert.ok(subjectMock.strokeCount() >= 3, 'subject badge, 0-sized labeled ellipse, and x2/y2 curve must all stroke');

  // 6. Row-aligned text ops (e.g. hero anchor labels) stagger vertically instead of overlapping
  const fillRectCalls: { x: number; y: number; w: number; h: number }[] = [];
  const labelMock = createMockCanvas();
  (labelMock.ctx as unknown as { fillRect: (x: number, y: number, w: number, h: number) => void }).fillRect = (x, y, w, h) => {
    fillRectCalls.push({ x, y, w, h });
  };
  const crowdedLabels: TeachingBoardElementDto = {
    id: 'vs_crowded_labels',
    type: 'vector_scene',
    text: 'Heat Pump Loop',
    vectorOps: [
      { op: 'text', text: 'Compressor', x: 80, y: 155, color: 'blue', phase: 2 },
      { op: 'text', text: 'Condenser', x: 163, y: 155, color: 'red', phase: 2 },
      { op: 'text', text: 'Expansion Valve', x: 247, y: 155, color: 'amber', phase: 2 },
      { op: 'text', text: 'Evaporator', x: 295, y: 155, color: 'green', phase: 2 },
    ],
  };
  drawVectorScenePrimitive(labelMock.ctx, crowdedLabels, 48, 88, 440, 245, 1.0, TEST_PALETTE.accents.blue, TEST_PALETTE);
  assert.equal(fillRectCalls.length, 4, 'each text op should render a backing pill');
  const uniqueYs = new Set(fillRectCalls.map((r) => Math.round(r.y)));
  assert.ok(uniqueYs.size >= 2, `crowded row labels must stagger into distinct y rows, got ${[...uniqueYs]}`);
}

console.log('OK: whiteboardVectorScene');
