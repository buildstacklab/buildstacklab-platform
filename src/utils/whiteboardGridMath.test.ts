import assert from 'node:assert/strict';
import {
  drawGridMatrixPrimitive,
  drawMathPlotPrimitive,
  evaluateMathExpr,
  parseGridMatrixSpec,
  parseMathPlotSpec,
} from './whiteboardGridMath';
import type { DiagramPalette } from './whiteboardDiagrams';
import type { TeachingBoardElementDto } from '../services/apiTypes';

function createMockCtx(): {
  ctx: CanvasRenderingContext2D;
  strokeCount: () => number;
  fillCount: () => number;
  arcCount: () => number;
} {
  let strokes = 0;
  let fills = 0;
  let arcs = 0;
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
    arc() {
      arcs++;
    },
    ellipse() {},
    fillRect() {},
    setLineDash() {},
    stroke() {
      strokes++;
    },
    fill() {
      fills++;
    },
  } as unknown as CanvasRenderingContext2D;
  return {
    ctx,
    strokeCount: () => strokes,
    fillCount: () => fills,
    arcCount: () => arcs,
  };
}

const PALETTE: DiagramPalette = {
  textPrimary: '#0f172a',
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
  // 1. Safe math parser operator precedence, unary minus, implicit multiplication, functions
  assert.equal(evaluateMathExpr('-x^2', 3), -9);
  assert.equal(evaluateMathExpr('2^-x', 2), 0.25);
  assert.equal(evaluateMathExpr('(x+1)(x-1)', 4), 15);
  assert.ok(Math.abs(evaluateMathExpr('2sin(x) + 1', Math.PI / 2) - 3) < 1e-6);
  assert.equal(evaluateMathExpr('relu(-5)', 0), 0);
  assert.ok(Math.abs(evaluateMathExpr('sigmoid(0)', 0) - 0.5) < 1e-6);
  assert.ok(Number.isNaN(evaluateMathExpr('1/x', 0)));

  // 2. Math plot spec parses multi-curve functions and domain bounds
  const spec = parseMathPlotSpec({
    type: 'math_plot',
    text: 'Parabola & Tangent',
    curve: 'x^2; 2x - 1',
    xLabel: 'x | -3..3',
    yLabel: 'f(x) | -2..9',
    items: ['shade|0|2|Area', 'tangent|1|Slope=2', 'point|1|1|P(1,1)|goal'],
  });
  assert.equal(spec.curves.length, 2);
  assert.equal(spec.xAxis.min, -3);
  assert.equal(spec.xAxis.max, 3);
  assert.equal(spec.yAxis.max, 9);

  // 3. drawMathPlotPrimitive renders axes, shaded area, multi-curves, tangents, and poles cleanly
  const plotMock = createMockCtx();
  const plotEl: TeachingBoardElementDto = {
    id: 'mp_1',
    type: 'math_plot',
    text: 'Calculus Area & Tangent',
    curve: '0.5x^2; 1/x',
    xLabel: 'x | -2..3',
    items: ['shade|0|2|Integral', 'tangent|1|f\'(1)=1', 'point|1|goal', 'hline|0|x-axis|dim'],
  };
  drawMathPlotPrimitive(plotMock.ctx, plotEl, 48, 90, 440, 240, 1.0, PALETTE.accents.blue, PALETTE);
  assert.ok(plotMock.strokeCount() > 5, 'math_plot should render axes, curves, and annotations');
  assert.ok(plotMock.fillCount() >= 1, 'math_plot should render shaded integral region');
  assert.ok(plotMock.arcCount() >= 2, 'math_plot should plot tangent and scatter dots');

  // 4. Grid matrix spec & renderer handle @state tags, headers, and transition arrows
  const gridSpec = parseGridMatrixSpec({
    type: 'grid_matrix',
    text: 'BFS Shortest Path',
    xLabel: 'c0,c1,c2',
    yLabel: 'r0,r1',
    items: ['0@start | #@wall | 3@visited', '1@path | 2@active | 4@goal'],
    layers: ['0,0->1,0|+1', '1,0->1,1|+1'],
  });
  assert.equal(gridSpec.rows.length, 2);
  assert.equal(gridSpec.rows[0][1].state, 'wall');
  assert.equal(gridSpec.rows[1][2].state, 'goal');
  assert.equal(gridSpec.arrows.length, 2);

  const gridMock = createMockCtx();
  drawGridMatrixPrimitive(
    gridMock.ctx,
    {
      type: 'grid_matrix',
      text: 'BFS Shortest Path',
      xLabel: 'c0,c1,c2',
      yLabel: 'r0,r1',
      items: ['0@start | #@wall | 3@visited', '1@path | 2@active | 4@goal'],
      layers: ['0,0->1,0|+1', '1,0->1,1|+1'],
    },
    48,
    90,
    440,
    240,
    1.0,
    PALETTE.accents.blue,
    PALETTE
  );
  assert.ok(gridMock.strokeCount() > 6, 'grid_matrix should stroke cells and transition arrows');
  assert.ok(gridMock.fillCount() >= 5, 'grid_matrix should shade cell states and arrowheads');
}

console.log('OK: whiteboardGridMath');
