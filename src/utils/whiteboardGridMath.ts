import type { TeachingBoardElementDto } from '../services/apiTypes';
import {
  type InkTip,
  drawAlignedHandwrittenText,
  drawHandwrittenText,
  drawRoughDrawableProgressively,
  getSharedRoughGenerator,
} from './handwritingInk';
import { allocSequentialSlot, allocWeightedSlot } from './sequentialStrokeHelper';
import {
  type DiagramAccentStyle,
  type DiagramBox,
  type DiagramPalette,
  clampDiagramValue,
  drawCaption,
  drawInkArrowHead,
  fitInkLabel,
  getCachedRoughDrawable,
  hashDiagramSeed,
  resolveStateAccent,
  traceRoundedRect,
} from './whiteboardDiagrams';

// -------------------- Grid / Matrix Primitive --------------------

export interface GridCellSpec {
  value: string;
  state: string;
}

export interface GridArrowSpec {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  label?: string;
}

export interface GridMatrixSpec {
  caption: string;
  rowHeaders: string[];
  colHeaders: string[];
  rows: GridCellSpec[][];
  arrows: GridArrowSpec[];
}

const KNOWN_GRID_STATES = new Set([
  'normal', 'wall', 'start', 'goal', 'visited', 'active', 'path', 'blocked', 'match', 'current', 'dim', 'warn',
]);

function parseGridCell(raw: string): GridCellSpec {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', state: 'normal' };
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx > 0) {
    const st = trimmed.slice(atIdx + 1).trim().toLowerCase();
    if (KNOWN_GRID_STATES.has(st)) {
      return { value: trimmed.slice(0, atIdx).trim(), state: st };
    }
  }
  const colonIdx = trimmed.lastIndexOf(':');
  if (colonIdx > 0) {
    const st = trimmed.slice(colonIdx + 1).trim().toLowerCase();
    if (KNOWN_GRID_STATES.has(st)) {
      return { value: trimmed.slice(0, colonIdx).trim(), state: st };
    }
  }
  if (trimmed === '#') return { value: '#', state: 'wall' };
  return { value: trimmed, state: 'normal' };
}

export function parseGridMatrixSpec(el: TeachingBoardElementDto): GridMatrixSpec {
  const caption = (el.text || '').trim();
  const colHeaders = (el.xLabel || '').split(/[,|]/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const rowHeaders = (el.yLabel || '').split(/[,|]/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const rawRows = (el.items || []).slice(0, 8).filter((r) => r.trim().length > 0);
  const rows: GridCellSpec[][] = rawRows.map((line) => {
    const parts = line.includes('|') ? line.split('|') : line.includes(',') ? line.split(',') : [...line.trim()];
    return parts.slice(0, 8).map(parseGridCell);
  });

  if (rows.length === 0) {
    rows.push(
      [parseGridCell('0@start'), parseGridCell('1'), parseGridCell('#@wall'), parseGridCell('.')],
      [parseGridCell('.'), parseGridCell('2@active'), parseGridCell('3@path'), parseGridCell('4@goal')]
    );
  }

  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  rows.forEach((r) => {
    while (r.length < maxCols) r.push({ value: '', state: 'normal' });
  });

  const arrows: GridArrowSpec[] = [];
  (el.layers || []).slice(0, 10).forEach((raw) => {
    const [coordPart, labelPart] = raw.split('|');
    const m = coordPart?.trim().match(/^(\d+)\s*,\s*(\d+)\s*->\s*(\d+)\s*,\s*(\d+)$/);
    if (m) {
      arrows.push({
        fromRow: Number(m[1]),
        fromCol: Number(m[2]),
        toRow: Number(m[3]),
        toCol: Number(m[4]),
        label: labelPart?.trim() || undefined,
      });
    }
  });

  return { caption, rowHeaders, colHeaders, rows, arrows };
}

function resolveGridCellColors(
  state: string,
  palette: DiagramPalette,
  fallback: DiagramAccentStyle
): { fill: string; stroke: string; text: string; alpha: number } {
  const s = state.toLowerCase();
  if (s === 'wall' || s === 'blocked') {
    const acc = palette.accents.red || fallback;
    return { fill: acc.fill, stroke: palette.textSecondary, text: acc.text, alpha: 0.42 };
  }
  if (s === 'visited' || s === 'dim') {
    return { fill: palette.sectionBg, stroke: palette.sectionBorder, text: palette.textSecondary, alpha: 0.48 };
  }
  if (s === 'path') {
    const acc = palette.accents.violet || palette.accents.blue || fallback;
    return { fill: acc.fill, stroke: acc.stroke, text: acc.text, alpha: 0.52 };
  }
  if (s === 'goal' || s === 'match' || s === 'active' || s === 'start' || s === 'current' || s === 'warn') {
    const acc = resolveStateAccent(s, palette, fallback);
    return { fill: acc.fill, stroke: acc.stroke, text: acc.text, alpha: 0.65 };
  }
  return { fill: palette.sectionBg, stroke: palette.sectionBorder, text: palette.textPrimary, alpha: 0.35 };
}

export function drawGridMatrixPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: DiagramAccentStyle,
  palette: DiagramPalette
): { box: DiagramBox; tip: InkTip | null } {
  const spec = parseGridMatrixSpec(el);
  const rows = spec.rows.length;
  const cols = spec.rows[0]?.length || 1;
  const captionH = spec.caption ? 24 : 4;
  const colHdrH = spec.colHeaders.length > 0 ? 22 : 0;
  const rowHdrW = spec.rowHeaders.length > 0 ? 44 : 0;
  const padX = 8;
  const padY = 6;

  const availW = Math.max(80, w - rowHdrW - padX * 2);
  const availH = Math.max(60, h - captionH - colHdrH - padY * 2);
  const cellSize = Math.min(availW / cols, availH / rows, 58);
  const cellW = Math.max(24, Math.min(availW / cols, cellSize * 1.18));
  const cellH = Math.max(22, Math.min(availH / rows, cellSize));
  const gridW = cellW * cols;
  const gridH = cellH * rows;
  const startX = x + rowHdrW + Math.max(padX, (w - rowHdrW - gridW) * 0.5);
  const startY = y + captionH + colHdrH + Math.max(padY, (h - captionH - colHdrH - gridH) * 0.5);
  const gen = getSharedRoughGenerator();
  const seed = hashDiagramSeed(`grid_${spec.caption}_${rows}x${cols}`);
  let tip: InkTip | null = null;

  if (spec.caption) {
    const cTip = drawCaption(ctx, fitInkLabel(spec.caption, 13.5, Math.max(96, w - 12)), x + 4, y, Math.min(1, p / 0.14), palette);
    if (cTip) tip = cTip;
  }

  const hdrProg = clampDiagramValue((p - 0.05) / 0.16, 0, 1);
  if (hdrProg > 0.01) {
    spec.colHeaders.slice(0, cols).forEach((hdr, c) => {
      drawAlignedHandwrittenText(ctx, fitInkLabel(hdr, 11.5, cellW - 4), startX + c * cellW, startY - 20, hdrProg, {
        color: palette.textSecondary,
        fontSize: 11.5,
        maxWidth: cellW,
        style: 'print',
        penWidth: 1.2,
        align: 'center',
      });
    });
    spec.rowHeaders.slice(0, rows).forEach((hdr, r) => {
      drawAlignedHandwrittenText(ctx, fitInkLabel(hdr, 11.5, 40), startX - 42, startY + r * cellH + cellH * 0.5 - 8, hdrProg, {
        color: palette.textSecondary,
        fontSize: 11.5,
        maxWidth: 38,
        style: 'print',
        penWidth: 1.2,
        align: 'right',
      });
    });
  }

  const totalCells = rows * cols;
  const cellPhase = clampDiagramValue((p - 0.1) / 0.65, 0, 1);
  const arrowPhase = clampDiagramValue((p - 0.72) / 0.28, 0, 1);

  if (cellPhase > 0.005) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const slot = allocSequentialSlot(cellPhase, idx, totalCells);
        if (slot <= 0.005) continue;

        const cell = spec.rows[r][c];
        const cx = startX + c * cellW;
        const cy = startY + r * cellH;
        const colors = resolveGridCellColors(cell.state, palette, accent);
        const isWall = cell.state === 'wall';

        if (cell.state !== 'normal' && slot > 0.2) {
          ctx.save();
          ctx.globalAlpha *= colors.alpha * Math.min(1, (slot - 0.2) / 0.5);
          traceRoundedRect(ctx, cx + 2, cy + 2, cellW - 4, cellH - 4, 4);
          ctx.fillStyle = isWall ? colors.stroke : colors.fill;
          ctx.fill();
          ctx.restore();
        }

        const outline = getCachedRoughDrawable(`gc_${seed}_${r}_${c}`, () =>
          gen.rectangle(cx + 1.5, cy + 1.5, cellW - 3, cellH - 3, { roughness: 0.45, seed: seed + idx })
        );
        const cTip = drawRoughDrawableProgressively(ctx, outline, Math.min(1, slot / 0.68), colors.stroke, cell.state === 'active' || cell.state === 'goal' ? 2.1 : 1.35);
        if (cTip) tip = cTip;

        if (cell.value && slot > 0.45) {
          const tProg = clampDiagramValue((slot - 0.45) / 0.55, 0, 1);
          const fontSz = Math.min(13.5, Math.max(10.5, cellH * 0.42));
          const lbl = fitInkLabel(cell.value, fontSz, cellW - 8);
          const tRes = drawAlignedHandwrittenText(ctx, lbl, cx + 2, cy + Math.max(2, cellH * 0.5 - fontSz * 0.65), tProg, {
            color: colors.text,
            fontSize: fontSz,
            maxWidth: Math.max(18, cellW - 4),
            style: 'print',
            penWidth: 1.3,
            align: 'center',
          });
          if (tRes.tip) tip = tRes.tip;
        }
      }
    }
  }

  if (arrowPhase > 0.005 && spec.arrows.length > 0) {
    spec.arrows.forEach((arr, idx) => {
      if (arr.fromRow >= rows || arr.toRow >= rows || arr.fromCol >= cols || arr.toCol >= cols) return;
      const slot = allocSequentialSlot(arrowPhase, idx, spec.arrows.length);
      if (slot <= 0.005) return;

      const x1 = startX + (arr.fromCol + 0.5) * cellW;
      const y1 = startY + (arr.fromRow + 0.5) * cellH;
      const x2 = startX + (arr.toCol + 0.5) * cellW;
      const y2 = startY + (arr.toRow + 0.5) * cellH;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const trim = Math.min(dist * 0.25, cellH * 0.22);
      const sx = x1 + (dx / dist) * trim;
      const sy = y1 + (dy / dist) * trim;
      const ex = x2 - (dx / dist) * trim;
      const ey = y2 - (dy / dist) * trim;
      const curX = sx + (ex - sx) * slot;
      const curY = sy + (ey - sy) * slot;

      ctx.save();
      ctx.strokeStyle = accent.stroke;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(curX, curY);
      ctx.stroke();
      if (slot > 0.7) {
        drawInkArrowHead(ctx, curX, curY, Math.atan2(ey - sy, ex - sx), accent.stroke, 7.5);
      }
      if (arr.label && slot > 0.65) {
        drawAlignedHandwrittenText(ctx, fitInkLabel(arr.label, 11, 56), (sx + ex) * 0.5 - 28, (sy + ey) * 0.5 - 16, 1, {
          color: accent.text,
          fontSize: 11,
          maxWidth: 56,
          style: 'print',
          penWidth: 1.2,
          align: 'center',
        });
      }
      ctx.restore();
      tip = { x: curX, y: curY, angle: Math.atan2(ey - sy, ex - sx) };
    });
  }

  return { box: { x, y, width: w, height: h }, tip };
}

// -------------------- Safe Dependency-Free Math Parser & Plotter --------------------

type RpnOp =
  | { k: 'num'; v: number }
  | { k: 'var' }
  | { k: 'op'; v: '+' | '-' | '*' | '/' | '^' | 'neg' }
  | { k: 'fn'; v: string };

const MATH_FNS = new Map<string, (v: number) => number>([
  ['sin', Math.sin],
  ['cos', Math.cos],
  ['tan', Math.tan],
  ['asin', Math.asin],
  ['acos', Math.acos],
  ['atan', Math.atan],
  ['abs', Math.abs],
  ['sqrt', Math.sqrt],
  ['cbrt', Math.cbrt],
  ['exp', Math.exp],
  ['ln', Math.log],
  ['log', Math.log],
  ['log2', Math.log2],
  ['log10', Math.log10],
  ['floor', Math.floor],
  ['ceil', Math.ceil],
  ['relu', (z) => Math.max(0, z)],
  ['sigmoid', (z) => 1 / (1 + Math.exp(-z))],
  ['tanh', Math.tanh],
  ['step', (z) => (z >= 0 ? 1 : 0)],
]);

const MATH_CONSTS = new Map<string, number>([
  ['pi', Math.PI],
  ['e', Math.E],
  ['tau', Math.PI * 2],
]);

const OP_PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3, '^': 4 };

const NAMED_CURVE_EXPRS: Record<string, string> = {
  linear: 'x',
  relu: 'relu(x)',
  sigmoid: 'sigmoid(x)',
  quadratic: 'x^2',
  logarithmic: 'ln(x)',
};

type Tok = { k: 'num' | 'id' | 'op' | 'lp' | 'rp'; v: string };

function tokenizeMathExpr(expr: string): Tok[] {
  const out: Tok[] = [];
  const src = (expr || '').replace(/\*\*/g, '^').replace(/\s+/g, '');
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (/\d|\./.test(ch)) {
      const m = src.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (m) {
        out.push({ k: 'num', v: m[0] });
        i += m[0].length;
        continue;
      }
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const m = src.slice(i).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      if (m) {
        const id = m[0].toLowerCase();
        out.push({ k: 'id', v: id });
        i += m[0].length;
        continue;
      }
    }
    if (ch === '(') { out.push({ k: 'lp', v: ch }); i++; continue; }
    if (ch === ')') { out.push({ k: 'rp', v: ch }); i++; continue; }
    if ('+-*/^'.includes(ch)) { out.push({ k: 'op', v: ch }); i++; continue; }
    i++;
  }

  // Insert implicit multiplication (2x -> 2*x, x(x+1) -> x*(x+1), 2sin(x) -> 2*sin(x))
  const expanded: Tok[] = [];
  for (let idx = 0; idx < out.length; idx++) {
    const cur = out[idx];
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevVal = prev.k === 'num' || prev.k === 'rp' || (prev.k === 'id' && !MATH_FNS.has(prev.v));
      const curStart = cur.k === 'num' || cur.k === 'id' || cur.k === 'lp';
      if (prevVal && curStart) {
        expanded.push({ k: 'op', v: '*' });
      }
    }
    expanded.push(cur);
  }
  return expanded;
}

/** Compiles an algebraic formula into an allocation-free RPN evaluator (`O(tokens)` compile, zero `eval`). */
export function compileMathExpr(rawExpr: string): (x: number) => number {
  const mapped = NAMED_CURVE_EXPRS[rawExpr.trim().toLowerCase()] || rawExpr;
  const cleaned = mapped.replace(/^[a-zA-Z0-9_']+\([^)]*\)\s*=\s*/, '').trim();
  const toks = tokenizeMathExpr(cleaned);
  const ops: RpnOp[] = [];
  const stack: ({ k: 'op'; v: string } | { k: 'fn'; v: string } | { k: 'lp' })[] = [];

  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (tok.k === 'num') {
      ops.push({ k: 'num', v: Number.parseFloat(tok.v) });
      continue;
    }
    if (tok.k === 'id') {
      if (tok.v === 'x' || tok.v === 't') ops.push({ k: 'var' });
      else if (MATH_CONSTS.has(tok.v)) ops.push({ k: 'num', v: MATH_CONSTS.get(tok.v)! });
      else if (MATH_FNS.has(tok.v)) stack.push({ k: 'fn', v: tok.v });
      else ops.push({ k: 'var' });
      continue;
    }
    if (tok.k === 'lp') {
      stack.push({ k: 'lp' });
      continue;
    }
    if (tok.k === 'rp') {
      while (stack.length > 0 && stack[stack.length - 1].k !== 'lp') {
        const top = stack.pop()!;
        if (top.k === 'op') ops.push({ k: 'op', v: top.v as RpnOp['v'] & ('+' | '-' | '*' | '/' | '^' | 'neg') });
      }
      if (stack.length > 0 && stack[stack.length - 1].k === 'lp') stack.pop();
      if (stack.length > 0 && stack[stack.length - 1].k === 'fn') {
        ops.push({ k: 'fn', v: (stack.pop() as { k: 'fn'; v: string }).v });
      }
      continue;
    }

    const prev = i > 0 ? toks[i - 1] : null;
    const isUnary = (tok.v === '-' || tok.v === '+') && (!prev || prev.k === 'op' || prev.k === 'lp');
    if (isUnary && tok.v === '+') continue;
    const opName = isUnary ? 'neg' : tok.v;
    const prec = OP_PREC[opName] ?? 1;
    const rightAssoc = opName === '^' || opName === 'neg';
    while (!isUnary && stack.length > 0) {
      const top = stack[stack.length - 1];
      if (top.k !== 'op') break;
      const topPrec = OP_PREC[top.v] ?? 0;
      if (rightAssoc ? topPrec > prec : topPrec >= prec) {
        stack.pop();
        ops.push({ k: 'op', v: top.v as '+' | '-' | '*' | '/' | '^' | 'neg' });
      } else {
        break;
      }
    }
    stack.push({ k: 'op', v: opName });
  }

  while (stack.length > 0) {
    const top = stack.pop()!;
    if (top.k === 'op') ops.push({ k: 'op', v: top.v as '+' | '-' | '*' | '/' | '^' | 'neg' });
    else if (top.k === 'fn') ops.push({ k: 'fn', v: top.v });
  }

  if (ops.length === 0) return (x) => x;

  return (x: number): number => {
    const st: number[] = [];
    for (let i = 0; i < ops.length; i++) {
      const node = ops[i];
      if (node.k === 'num') st.push(node.v);
      else if (node.k === 'var') st.push(x);
      else if (node.k === 'fn') {
        const arg = st.pop() ?? NaN;
        const fn = MATH_FNS.get(node.v);
        st.push(fn ? fn(arg) : NaN);
      } else if (node.v === 'neg') {
        st.push(-(st.pop() ?? NaN));
      } else {
        const b = st.pop() ?? NaN;
        const a = st.pop() ?? NaN;
        if (node.v === '+') st.push(a + b);
        else if (node.v === '-') st.push(a - b);
        else if (node.v === '*') st.push(a * b);
        else if (node.v === '/') st.push(Math.abs(b) < 1e-9 ? NaN : a / b);
        else st.push(Math.pow(a, b));
      }
    }
    const res = st[st.length - 1] ?? NaN;
    return Number.isFinite(res) ? res : NaN;
  };
}

export function evaluateMathExpr(expr: string, x: number): number {
  return compileMathExpr(expr)(x);
}

interface ParsedAxisRange {
  label: string;
  min?: number;
  max?: number;
}

function parseAxisLabelAndRange(raw: string | undefined, fallbackLabel: string): ParsedAxisRange {
  const s = (raw || '').trim();
  if (!s) return { label: fallbackLabel };
  const [left, right] = s.split('|').map((p) => p.trim());
  const rangeStr = right || (/\.\./.test(left) ? left : '');
  const label = right ? (left || fallbackLabel) : rangeStr ? fallbackLabel : (left || fallbackLabel);
  const m = rangeStr.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:\.\.|,|to)\s*([+-]?\d+(?:\.\d+)?)$/i);
  if (m) {
    const min = Number.parseFloat(m[1]);
    const max = Number.parseFloat(m[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      return { label, min, max };
    }
  }
  return { label };
}

export interface MathPlotSpec {
  caption: string;
  curves: { raw: string; label: string; fn: (x: number) => number; colorKey: string }[];
  xAxis: ParsedAxisRange & { min: number; max: number };
  yAxis: ParsedAxisRange & { min: number; max: number };
  annotations: string[];
}

const PLOT_CURVE_COLORS = ['blue', 'green', 'amber', 'violet', 'red'];

export function parseMathPlotSpec(el: TeachingBoardElementDto): MathPlotSpec {
  const rawExprs = (el.curve || 'x^2')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);
  if (rawExprs.length === 0) rawExprs.push('x^2');

  const xParsed = parseAxisLabelAndRange(el.xLabel, 'x');
  const yParsed = parseAxisLabelAndRange(el.yLabel, 'y');
  const needsPositiveX = rawExprs.some((e) => /\b(ln|log|log2|log10|sqrt)\b/i.test(e));
  const xMin = xParsed.min ?? (needsPositiveX ? 0.2 : -4);
  const xMax = xParsed.max ?? (needsPositiveX ? 8 : 4);

  const curves = rawExprs.map((raw, idx) => ({
    raw,
    label: raw.length > 26 ? `${raw.slice(0, 23)}...` : raw,
    fn: compileMathExpr(raw),
    colorKey: idx === 0 && el.color ? el.color.toLowerCase() : PLOT_CURVE_COLORS[idx % PLOT_CURVE_COLORS.length],
  }));

  let yMin = yParsed.min ?? Infinity;
  let yMax = yParsed.max ?? -Infinity;
  if (yParsed.min === undefined || yParsed.max === undefined) {
    const samples: number[] = [];
    curves.forEach((c) => {
      for (let i = 0; i <= 48; i++) {
        const vx = xMin + ((xMax - xMin) * i) / 48;
        const vy = c.fn(vx);
        if (Number.isFinite(vy) && Math.abs(vy) < 1e4) samples.push(vy);
      }
    });
    if (samples.length === 0) {
      yMin = -2;
      yMax = 4;
    } else {
      samples.sort((a, b) => a - b);
      const lo = samples[Math.floor(samples.length * 0.03)] ?? samples[0];
      const hi = samples[Math.min(samples.length - 1, Math.ceil(samples.length * 0.97))] ?? samples[samples.length - 1];
      const span = Math.max(1.5, hi - lo);
      yMin = lo - span * 0.14;
      yMax = hi + span * 0.14;
    }
  }

  return {
    caption: (el.text || '').trim(),
    curves,
    xAxis: { label: xParsed.label, min: xMin, max: xMax },
    yAxis: { label: yParsed.label, min: yMin, max: yMax },
    annotations: (el.items || []).slice(0, 8),
  };
}

export function drawMathPlotPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: DiagramAccentStyle,
  palette: DiagramPalette
): { box: DiagramBox; tip: InkTip | null } {
  const spec = parseMathPlotSpec(el);
  const titleH = spec.caption ? 22 : 4;
  const padL = 44;
  const padR = 16;
  const padB = 30;
  const plotX = x + padL;
  const plotY = y + titleH + 8;
  const plotW = Math.max(96, w - padL - padR);
  const plotH = Math.max(76, h - titleH - padB - 10);
  const xSpan = spec.xAxis.max - spec.xAxis.min || 1;
  const ySpan = spec.yAxis.max - spec.yAxis.min || 1;
  const toPxX = (vx: number) => plotX + ((vx - spec.xAxis.min) / xSpan) * plotW;
  const toPxY = (vy: number) => plotY + plotH - ((vy - spec.yAxis.min) / ySpan) * plotH;
  const gen = getSharedRoughGenerator();
  const seed = hashDiagramSeed(`mplot_${spec.caption}_${el.curve || ''}`);
  let tip: InkTip | null = null;

  if (spec.caption) {
    drawCaption(ctx, fitInkLabel(spec.caption, 13.5, w - 12), x + 4, y, Math.min(1, p / 0.12), palette);
  }

  const weights = [0.22, 0.50, 0.28] as const;
  const axesProg = allocWeightedSlot(p, 0, weights);
  if (axesProg > 0.005) {
    const zeroX = spec.xAxis.min <= 0 && spec.xAxis.max >= 0 ? toPxX(0) : plotX;
    const zeroY = spec.yAxis.min <= 0 && spec.yAxis.max >= 0 ? toPxY(0) : plotY + plotH;

    const xAxisDraw = getCachedRoughDrawable(`mpx_${seed}_${Math.round(plotW)}_${Math.round(zeroY)}`, () =>
      gen.line(plotX, zeroY, plotX + plotW, zeroY, { roughness: 0.7, seed })
    );
    const yAxisDraw = getCachedRoughDrawable(`mpy_${seed}_${Math.round(plotH)}_${Math.round(zeroX)}`, () =>
      gen.line(zeroX, plotY + plotH, zeroX, plotY, { roughness: 0.7, seed: seed + 5 })
    );
    tip = drawRoughDrawableProgressively(ctx, yAxisDraw, Math.min(1, axesProg * 1.4), palette.textSecondary, 1.8) || tip;
    tip = drawRoughDrawableProgressively(ctx, xAxisDraw, axesProg, palette.textSecondary, 1.8) || tip;

    if (axesProg > 0.6) {
      drawAlignedHandwrittenText(ctx, fitInkLabel(spec.xAxis.label, 12, 110), plotX + plotW - 110, plotY + plotH + 4, 1, {
        color: palette.textSecondary, fontSize: 12, maxWidth: 110, style: 'print', penWidth: 1.2, align: 'right',
      });
      drawHandwrittenText(ctx, fitInkLabel(spec.yAxis.label, 12, 80), x + 4, plotY - 2, 1, {
        color: palette.textSecondary, fontSize: 12, maxWidth: 80, style: 'print', penWidth: 1.2,
      });
    }
  }

  const curvesProg = allocWeightedSlot(p, 1, weights);
  const primaryFn = spec.curves[0]?.fn || ((v: number) => v);

  // Shaded integral region (behind curve stroke)
  if (curvesProg > 0.15) {
    spec.annotations.forEach((raw) => {
      const parts = raw.split('|').map((s) => s.trim());
      if (parts[0]?.toLowerCase() !== 'shade') return;
      const a = Number.parseFloat(parts[1] || '');
      const b = Number.parseFloat(parts[2] || '');
      if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return;
      const clampedA = Math.max(spec.xAxis.min, a);
      const clampedB = Math.min(spec.xAxis.max, b);
      const baseY = clampDiagramValue(toPxY(0), plotY, plotY + plotH);
      const fillRatio = clampDiagramValue((curvesProg - 0.15) / 0.55, 0, 1);
      const endX = clampedA + (clampedB - clampedA) * fillRatio;

      ctx.save();
      ctx.globalAlpha *= 0.22;
      ctx.fillStyle = accent.fill;
      ctx.beginPath();
      ctx.moveTo(toPxX(clampedA), baseY);
      for (let i = 0; i <= 24; i++) {
        const vx = clampedA + ((endX - clampedA) * i) / 24;
        const vy = primaryFn(vx);
        const py = Number.isFinite(vy) ? clampDiagramValue(toPxY(vy), plotY, plotY + plotH) : baseY;
        ctx.lineTo(toPxX(vx), py);
      }
      ctx.lineTo(toPxX(endX), baseY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  }

  // Multi-curve continuous stroke rendering with pole/asymptote splitting
  if (curvesProg > 0.005) {
    const sampleCount = 56;
    spec.curves.forEach((curve, cIdx) => {
      const slot = allocSequentialSlot(curvesProg, cIdx, spec.curves.length);
      if (slot <= 0.005) return;
      const cAccent = palette.accents[curve.colorKey] || accent;
      const segments: [number, number][][] = [];
      let curSeg: [number, number][] = [];

      for (let i = 0; i <= sampleCount; i++) {
        const vx = spec.xAxis.min + (xSpan * i) / sampleCount;
        const vy = curve.fn(vx);
        if (!Number.isFinite(vy) || vy < spec.yAxis.min - ySpan * 0.45 || vy > spec.yAxis.max + ySpan * 0.45) {
          if (curSeg.length >= 2) segments.push(curSeg);
          curSeg = [];
          continue;
        }
        const px = toPxX(vx);
        const py = clampDiagramValue(toPxY(vy), plotY, plotY + plotH);
        if (curSeg.length > 0 && Math.abs(py - curSeg[curSeg.length - 1][1]) > plotH * 0.85) {
          if (curSeg.length >= 2) segments.push(curSeg);
          curSeg = [];
        }
        curSeg.push([px, py]);
      }
      if (curSeg.length >= 2) segments.push(curSeg);

      segments.forEach((seg, sIdx) => {
        const d = getCachedRoughDrawable(`mpc_${seed}_${cIdx}_${sIdx}_${Math.round(plotW)}_${Math.round(plotH)}`, () =>
          gen.curve(seg, { roughness: 0.65, curveFitting: 0.96, seed: seed + cIdx * 31 + sIdx })
        );
        const cTip = drawRoughDrawableProgressively(ctx, d, slot, cAccent.stroke, cIdx === 0 ? 2.8 : 2.1);
        if (cTip) tip = cTip;
      });

      if (slot > 0.72) {
        const badgeX = plotX + plotW - 120;
        const badgeY = plotY + cIdx * 18;
        drawAlignedHandwrittenText(ctx, fitInkLabel(curve.label, 11.5, 118), badgeX, badgeY, 1, {
          color: cAccent.text, fontSize: 11.5, maxWidth: 118, style: 'print', penWidth: 1.2, align: 'right',
        });
      }
    });
  }

  // Tangents, points, dashed lines
  const annProg = allocWeightedSlot(p, 2, weights);
  if (annProg > 0.005) {
    spec.annotations.forEach((raw, idx) => {
      const parts = raw.split('|').map((s) => s.trim());
      const kind = (parts[0] || '').toLowerCase();
      if (kind === 'shade') return;
      const slot = allocSequentialSlot(annProg, idx, Math.max(1, spec.annotations.length));
      if (slot <= 0.005) return;

      if (kind === 'tangent') {
        const x0 = Number.parseFloat(parts[1] || '0');
        if (!Number.isFinite(x0)) return;
        const y0 = primaryFn(x0);
        const eps = Math.max(1e-3, xSpan * 0.01);
        const slope = (primaryFn(x0 + eps) - primaryFn(x0 - eps)) / (2 * eps);
        if (!Number.isFinite(y0) || !Number.isFinite(slope)) return;
        const dx = xSpan * 0.28;
        const tAccent = palette.accents.red || accent;
        ctx.save();
        ctx.strokeStyle = tAccent.stroke;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(toPxX(x0 - dx), clampDiagramValue(toPxY(y0 - slope * dx), plotY, plotY + plotH));
        ctx.lineTo(toPxX(x0 + dx), clampDiagramValue(toPxY(y0 + slope * dx), plotY, plotY + plotH));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = tAccent.stroke;
        ctx.beginPath();
        ctx.arc(toPxX(x0), clampDiagramValue(toPxY(y0), plotY, plotY + plotH), 4.2, 0, Math.PI * 2);
        ctx.fill();
        if (parts[2]) {
          drawHandwrittenText(ctx, fitInkLabel(parts[2], 11.5, 90), toPxX(x0) + 6, clampDiagramValue(toPxY(y0) - 16, plotY, plotY + plotH - 14), slot, {
            color: tAccent.text, fontSize: 11.5, maxWidth: 90, style: 'print', penWidth: 1.2,
          });
        }
        ctx.restore();
      } else if (kind === 'point') {
        const vx = Number.parseFloat(parts[1] || '0');
        const maybeY = Number.parseFloat(parts[2] || '');
        const hasExplicitY = Number.isFinite(maybeY);
        const vy = hasExplicitY ? maybeY : primaryFn(vx);
        const label = hasExplicitY ? (parts[3] || '') : (parts[2] || '');
        const state = hasExplicitY ? (parts[4] || 'goal') : (parts[3] || 'goal');
        if (!Number.isFinite(vx) || !Number.isFinite(vy)) return;
        const pAcc = resolveStateAccent(state, palette, accent);
        const px = clampDiagramValue(toPxX(vx), plotX, plotX + plotW);
        const py = clampDiagramValue(toPxY(vy), plotY, plotY + plotH);
        ctx.save();
        ctx.fillStyle = pAcc.stroke;
        ctx.beginPath();
        ctx.arc(px, py, 4.5 * Math.min(1, slot * 1.4), 0, Math.PI * 2);
        ctx.fill();
        if (label) {
          drawHandwrittenText(ctx, fitInkLabel(label, 11.5, 86), Math.min(plotX + plotW - 72, px + 6), Math.max(plotY, py - 16), slot, {
            color: pAcc.text, fontSize: 11.5, maxWidth: 86, style: 'print', penWidth: 1.2,
          });
        }
        ctx.restore();
        tip = { x: px, y: py, angle: 0 };
      } else if (kind === 'hline' || kind === 'vline') {
        const val = Number.parseFloat(parts[1] || '0');
        if (!Number.isFinite(val)) return;
        const lAcc = resolveStateAccent(parts[3] || 'warn', palette, accent);
        ctx.save();
        ctx.strokeStyle = lAcc.stroke;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        if (kind === 'hline') {
          const py = clampDiagramValue(toPxY(val), plotY, plotY + plotH);
          ctx.moveTo(plotX, py);
          ctx.lineTo(plotX + plotW * slot, py);
        } else {
          const px = clampDiagramValue(toPxX(val), plotX, plotX + plotW);
          ctx.moveTo(px, plotY + plotH);
          ctx.lineTo(px, plotY + plotH - plotH * slot);
        }
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  return { box: { x, y, width: w, height: h }, tip };
}
