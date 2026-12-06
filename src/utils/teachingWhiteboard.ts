import type {
  TeachingBoardElementDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../services/apiTypes';
import type { Drawable } from 'roughjs/bin/core';
import {
  drawHandwrittenText,
  drawRoughDrawableProgressively,
  getSharedRoughGenerator,
  measureHandwrittenText,
} from './handwritingInk';

export interface TeachingPoint {
  x: number;
  y: number;
}

export interface TeachingStroke {
  points: TeachingPoint[];
  color: string;
  width: number;
  isHighlighter?: boolean;
  isEraser?: boolean;
}

export type TeachingTool = 'pan' | 'pen' | 'highlighter' | 'eraser';

export const STUDIO_SLIDE_WIDTH = 1120;
export const STUDIO_SLIDE_HEIGHT = 620;
export const STEP_BAND_HEIGHT = 620;
export const BOARD_CONTENT_WIDTH = 1120;

interface AccentStyle {
  stroke: string;
  fill: string;
  text: string;
}

interface Palette {
  bg: string;
  backdropInner: string;
  backdropOuter: string;
  grid: string;
  sectionBg: string;
  sectionBorder: string;
  footerBg: string;
  textPrimary: string;
  textSecondary: string;
  codeBg: string;
  codeText: string;
  codeDim: string;
  isPaper: boolean;
  accents: Record<string, AccentStyle>;
}

const DARK_PALETTE: Palette = {
  bg: '#060B16',
  backdropInner: '#0F172A',
  backdropOuter: '#060B16',
  grid: 'rgba(148, 163, 184, 0.11)',
  sectionBg: 'rgba(13, 20, 36, 0.94)',
  sectionBorder: 'rgba(148, 163, 184, 0.22)',
  footerBg: 'rgba(15, 23, 42, 0.92)',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  codeBg: '#090F1D',
  codeText: '#86EFAC',
  codeDim: 'rgba(148, 163, 184, 0.36)',
  isPaper: false,
  accents: {
    slate: { stroke: '#94A3B8', fill: 'rgba(148, 163, 184, 0.12)', text: '#E2E8F0' },
    blue: { stroke: '#60A5FA', fill: 'rgba(59, 130, 246, 0.14)', text: '#93C5FD' },
    green: { stroke: '#4ADE80', fill: 'rgba(34, 197, 94, 0.14)', text: '#86EFAC' },
    amber: { stroke: '#FBBF24', fill: 'rgba(245, 158, 11, 0.15)', text: '#FDE68A' },
    red: { stroke: '#F87171', fill: 'rgba(239, 68, 68, 0.16)', text: '#FCA5A5' },
    violet: { stroke: '#C084FC', fill: 'rgba(168, 85, 247, 0.15)', text: '#D8B4FE' },
  },
};

/** Calmer Andrew Ng DeepLearning.AI paper-and-marker whiteboard palette. */
const PAPER_PALETTE: Palette = {
  bg: '#EEF2F6',
  backdropInner: '#F8FAFC',
  backdropOuter: '#E2E8F0',
  grid: 'rgba(100, 116, 139, 0.08)',
  sectionBg: '#FFFFFF',
  sectionBorder: 'rgba(148, 163, 184, 0.28)',
  footerBg: 'rgba(248, 250, 252, 0.92)',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  codeBg: '#0F172A',
  codeText: '#A7F3D0',
  codeDim: 'rgba(148, 163, 184, 0.42)',
  isPaper: true,
  accents: {
    slate: { stroke: '#0F172A', fill: 'rgba(15, 23, 42, 0.05)', text: '#0F172A' },
    blue: { stroke: '#1D4ED8', fill: 'rgba(37, 99, 235, 0.07)', text: '#1D4ED8' },
    green: { stroke: '#15803D', fill: 'rgba(22, 163, 74, 0.07)', text: '#15803D' },
    amber: { stroke: '#B45309', fill: 'rgba(217, 119, 6, 0.09)', text: '#B45309' },
    red: { stroke: '#DC2626', fill: 'rgba(220, 38, 38, 0.08)', text: '#DC2626' },
    violet: { stroke: '#6D28D9', fill: 'rgba(124, 58, 237, 0.07)', text: '#6D28D9' },
  },
};

export interface WordSyncSnapshot {
  tokens: string[];
  activeWordIndex: number;
  effectiveRatio: number;
}

interface MeasuredBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const ROUGH_SHAPE_CACHE = new Map<string, Drawable>();

function getCachedDrawable(key: string, build: () => Drawable): Drawable {
  let hit = ROUGH_SHAPE_CACHE.get(key);
  if (!hit) {
    if (ROUGH_SHAPE_CACHE.size > 500) ROUGH_SHAPE_CACHE.clear();
    hit = build();
    ROUGH_SHAPE_CACHE.set(key, hit);
  }
  return hit;
}

function stableHash(str: string): number {
  let h = 17;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % 99991;
}

function cleanToken(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Resolves exact active spoken word and normalized timeline progress using ElevenLabs timestamps
 * when available, or proportional estimation on browser speech / scrubbed timeline.
 */
export function computeActiveWordState(
  step: TeachingBoardStepDto | undefined,
  stepProgress: number,
  currentMs?: number,
  wordTimings?: VoiceWordTimingDto[]
): WordSyncSnapshot {
  const narration = step?.narration?.trim() || '';
  if (wordTimings && wordTimings.length > 0 && typeof currentMs === 'number' && currentMs >= 0) {
    const tokens = wordTimings.map((w) => w.word);
    const totalMs = Math.max(wordTimings[wordTimings.length - 1].endMs || 1, (step?.durationSec || 30) * 1000);
    let activeIdx = 0;
    for (let i = 0; i < wordTimings.length; i++) {
      if (currentMs >= wordTimings[i].startMs) {
        activeIdx = i;
      } else {
        break;
      }
    }
    return {
      tokens,
      activeWordIndex: activeIdx,
      effectiveRatio: Math.max(0, Math.min(1, currentMs / totalMs)),
    };
  }

  const tokens = narration ? narration.split(/\s+/).filter(Boolean) : [];
  const ratio = Math.max(0, Math.min(1, stepProgress));
  const activeWordIndex = tokens.length > 0
    ? Math.min(tokens.length - 1, Math.floor(ratio * tokens.length))
    : -1;
  return { tokens, activeWordIndex, effectiveRatio: ratio };
}

function resolveTriggerRatio(
  triggerWord: string | undefined,
  elIdx: number,
  count: number,
  tokens: string[],
  wordTimings?: VoiceWordTimingDto[]
): number {
  const cleanTrigger = triggerWord ? cleanToken(triggerWord) : '';
  if (cleanTrigger) {
    if (wordTimings && wordTimings.length > 0) {
      const totalMs = Math.max(1, wordTimings[wordTimings.length - 1].endMs);
      const hitIdx = wordTimings.findIndex((w) => {
        const cw = cleanToken(w.word);
        return cw === cleanTrigger || (cleanTrigger.length >= 4 && cw.includes(cleanTrigger));
      });
      if (hitIdx >= 0) {
        return Math.min(0.86, wordTimings[hitIdx].startMs / totalMs);
      }
    }
    if (tokens.length > 0) {
      const hitIdx = tokens.findIndex((t) => {
        const ct = cleanToken(t);
        return ct === cleanTrigger || (cleanTrigger.length >= 4 && ct.includes(cleanTrigger));
      });
      if (hitIdx >= 0) {
        return Math.min(0.84, hitIdx / tokens.length);
      }
    }
  }
  return elIdx === 0 ? 0 : Math.min(0.72, (elIdx / Math.max(1, count)) * 0.66);
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const rad = Math.min(r, safeW / 2, safeH / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + safeW - rad, y);
  ctx.quadraticCurveTo(x + safeW, y, x + safeW, y + rad);
  ctx.lineTo(x + safeW, y + safeH - rad);
  ctx.quadraticCurveTo(x + safeW, y + safeH, x + safeW - rad, y + safeH);
  ctx.lineTo(x + rad, y + safeH);
  ctx.quadraticCurveTo(x, y + safeH, x, y + safeH - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function sliceTypedText(text: string, revealRatio: number): string {
  if (revealRatio >= 0.99) return text;
  const len = Math.max(0, Math.floor(text.length * Math.max(0, revealRatio)));
  return text.slice(0, len);
}

function drawHeading(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  const title = el.text || '';
  if (palette.isPaper) {
    const res = drawHandwrittenText(ctx, title, x, y, Math.min(1, p * 1.15), {
      color: palette.textPrimary,
      fontSize: 23,
      maxWidth: 740,
      style: 'print',
      penWidth: 2.8,
    });
    const lineW = Math.min(620, Math.max(140, res.width + 10));
    const gen = getSharedRoughGenerator();
    const underline = getCachedDrawable(`hd_${x}_${y}_${lineW}`, () =>
      gen.line(x, y + 32, x + lineW, y + 33, { stroke: accent.stroke, roughness: 0.9, seed: stableHash(title) })
    );
    const ulTip = drawRoughDrawableProgressively(ctx, underline, Math.max(0, (p - 0.35) / 0.65), accent.stroke, 2.2);
    return {
      box: { x, y, width: lineW, height: 38 },
      tip: res.tip || ulTip,
    };
  }

  const label = sliceTypedText(title, p * 1.4);
  ctx.font = '700 24px Inter, system-ui, sans-serif';
  ctx.fillStyle = accent.text;
  ctx.fillText(label, x, y + 22);
  const lineW = Math.min(540, Math.max(150, ctx.measureText(title).width + 16)) * easeOutCubic(p * 1.35);
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 33);
  ctx.lineTo(x + lineW, y + 33);
  ctx.stroke();
  return { box: { x, y, width: lineW, height: 38 }, tip: null };
}

function samplePlotCurvePoints(
  curveType: string,
  originX: number,
  originY: number,
  plotW: number,
  plotH: number
): [number, number][] {
  const pts: [number, number][] = [];
  const count = 18;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    let ny = t;
    if (curveType === 'relu') {
      ny = t < 0.36 ? 0.04 : (t - 0.36) / 0.64;
    } else if (curveType === 'sigmoid') {
      const z = (t - 0.5) * 9;
      ny = 1 / (1 + Math.exp(-z));
    } else if (curveType === 'quadratic') {
      ny = Math.pow(t, 2);
    } else if (curveType === 'logarithmic') {
      ny = Math.log(1 + t * 8) / Math.log(9);
    }
    pts.push([originX + t * plotW, originY - ny * plotH * 0.88 - 8]);
  }
  return pts;
}

function drawPlotPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  const gen = getSharedRoughGenerator();
  const originX = x + 56;
  const originY = y + h - 42;
  const plotW = Math.max(120, w - 76);
  const plotH = Math.max(100, h - 72);
  const seed = stableHash(`plot_${el.xLabel}_${el.yLabel}_${el.curve}_${x}_${y}`);

  // Phase 1 (0..0.38): Hand-sketch X/Y axes
  const axisDrawable = getCachedDrawable(`axes_${seed}_${w}_${h}`, () =>
    gen.linearPath(
      [
        [originX, originY - plotH],
        [originX, originY],
        [originX + plotW, originY],
      ],
      { roughness: 1.1, bowing: 1.0, seed }
    )
  );
  const axisTip = drawRoughDrawableProgressively(ctx, axisDrawable, Math.min(1, p / 0.38), palette.textSecondary, 2.2);

  // Axis handwritten labels
  let labelTip: { x: number; y: number } | null = null;
  if (p > 0.14) {
    const yRes = drawHandwrittenText(ctx, el.yLabel || 'Output y', x + 4, y + 6, Math.min(1, (p - 0.14) * 3), {
      color: palette.textPrimary,
      fontSize: 16,
      maxWidth: 160,
    });
    const xRes = drawHandwrittenText(
      ctx,
      el.xLabel || 'Input x',
      originX + plotW * 0.62,
      originY + 10,
      Math.min(1, (p - 0.2) * 3),
      { color: palette.textPrimary, fontSize: 16, maxWidth: 160 }
    );
    labelTip = xRes.tip || yRes.tip;
  }

  // Phase 2 (0.3..0.6): Hand-sketched scatter crosses showing sample observations
  const curvePts = samplePlotCurvePoints((el.curve || 'relu').toLowerCase(), originX, originY, plotW, plotH);
  if (p > 0.28) {
    const dotSamples = [0.16, 0.32, 0.48, 0.64, 0.82];
    dotSamples.forEach((ratio, i) => {
      const idx = Math.min(curvePts.length - 1, Math.floor(ratio * curvePts.length));
      const [px, py] = curvePts[idx];
      const dy = ((i % 2 === 0 ? 1 : -1) * 14);
      const cx = px;
      const cy = Math.min(originY - 6, Math.max(y + 18, py + dy));
      const dotDrawable = getCachedDrawable(`dot_${seed}_${i}`, () =>
        gen.circle(cx, cy, 9, { roughness: 1.4, seed: seed + i })
      );
      drawRoughDrawableProgressively(ctx, dotDrawable, clampRatio(p, 0.28 + i * 0.05, 0.14), palette.accents.red.stroke, 2.0);
    });
  }

  // Phase 3 (0.48..1.0): Sweeping hand-drawn fitted model curve
  let curveTip: { x: number; y: number } | null = null;
  if (p > 0.48) {
    const curveDrawable = getCachedDrawable(`curve_${seed}_${w}_${h}`, () =>
      gen.curve(curvePts, { roughness: 0.9, curveFitting: 0.95, seed: seed + 99 })
    );
    curveTip = drawRoughDrawableProgressively(ctx, curveDrawable, (p - 0.48) / 0.52, accent.stroke, 3.2);
  }

  return {
    box: { x, y, width: w, height: h },
    tip: curveTip || labelTip || axisTip,
  };
}

function clampRatio(p: number, start: number, span: number): number {
  return Math.max(0, Math.min(1, (p - start) / Math.max(0.01, span)));
}

function splitTopLevelCommas(raw: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function drawNetworkGraphPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  const gen = getSharedRoughGenerator();
  const rawLayers = el.layers && el.layers.length >= 2 ? el.layers : ['x1,x2,x3', 'h1,h2', 'y'];
  const parsedLayers = rawLayers.slice(0, 4).map((l) => splitTopLevelCommas(l).slice(0, 4));
  const colCount = parsedLayers.length;
  const colSpacing = w / Math.max(1, colCount);
  const radius = Math.min(24, Math.max(16, h / 11));
  const seed = stableHash(`net_${rawLayers.join('|')}_${x}_${y}`);
  const activeSet = new Set(el.activeIndices || []);

  const nodeCoords: { cx: number; cy: number; label: string; layerIdx: number }[][] = [];
  parsedLayers.forEach((nodes, lIdx) => {
    const cx = x + colSpacing * (lIdx + 0.5);
    const rowStep = (h - 24) / Math.max(1, nodes.length);
    const col: { cx: number; cy: number; label: string; layerIdx: number }[] = [];
    nodes.forEach((label, nIdx) => {
      const cy = y + 14 + rowStep * (nIdx + 0.5);
      col.push({ cx, cy, label, layerIdx: lIdx });
    });
    nodeCoords.push(col);
  });

  // Edges draw progressively from 0.35..0.95 after initial node circles appear
  let edgeTip: { x: number; y: number } | null = null;
  let edgeIdx = 0;
  const totalEdges = nodeCoords.slice(0, -1).reduce((sum, col, idx) => sum + col.length * nodeCoords[idx + 1].length, 0);

  for (let lIdx = 0; lIdx < nodeCoords.length - 1; lIdx++) {
    for (const a of nodeCoords[lIdx]) {
      for (const b of nodeCoords[lIdx + 1]) {
        const start = 0.32 + (edgeIdx / Math.max(1, totalEdges)) * 0.52;
        if (p > start) {
          const lineDrawable = getCachedDrawable(`edge_${seed}_${edgeIdx}`, () =>
            gen.line(a.cx + radius, a.cy, b.cx - radius, b.cy, { roughness: 1.0, seed: seed + edgeIdx })
          );
          const highlighted = activeSet.has(lIdx);
          const tip = drawRoughDrawableProgressively(
            ctx,
            lineDrawable,
            clampRatio(p, start, 0.18),
            highlighted ? accent.stroke : palette.textSecondary,
            highlighted ? 2.2 : 1.5
          );
          if (tip) edgeTip = tip;
        }
        edgeIdx++;
      }
    }
  }

  let nodeTip: { x: number; y: number } | null = null;
  nodeCoords.forEach((col, lIdx) => {
    const lStart = (lIdx / Math.max(1, colCount)) * 0.34;
    col.forEach((node, nIdx) => {
      if (p < lStart) return;
      const nodeProg = clampRatio(p, lStart, 0.25);
      const circleDrawable = getCachedDrawable(`node_${seed}_${lIdx}_${nIdx}`, () =>
        gen.circle(node.cx, node.cy, radius * 2, { roughness: 1.35, seed: seed + lIdx * 13 + nIdx })
      );
      const isHighlighted = activeSet.has(lIdx);
      const tip = drawRoughDrawableProgressively(
        ctx,
        circleDrawable,
        nodeProg,
        isHighlighted ? accent.stroke : palette.textPrimary,
        isHighlighted ? 2.6 : 2.0
      );
      if (tip) nodeTip = tip;

      if (nodeProg > 0.35) {
        drawHandwrittenText(ctx, node.label, node.cx - radius * 0.72, node.cy - 9, clampRatio(p, lStart + 0.08, 0.22), {
          color: palette.textPrimary,
          fontSize: 13,
          maxWidth: radius * 2.5,
          penWidth: 1.7,
        });
      }
    });
  });

  return {
    box: { x, y, width: w, height: h },
    tip: edgeTip || nodeTip,
  };
}

function drawRoughPenCircle(
  ctx: CanvasRenderingContext2D,
  box: MeasuredBox,
  p: number,
  accent: AccentStyle
): { x: number; y: number } | null {
  const gen = getSharedRoughGenerator();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const w = Math.max(44, box.width + 20);
  const h = Math.max(36, box.height + 16);
  const seed = stableHash(`circ_${Math.round(cx)}_${Math.round(cy)}`);
  const ellipseDrawable = getCachedDrawable(`circ_${seed}_${Math.round(w)}_${Math.round(h)}`, () =>
    gen.ellipse(cx, cy, w, h, { roughness: 1.75, bowing: 1.6, curveStepCount: 14, seed })
  );
  return drawRoughDrawableProgressively(ctx, ellipseDrawable, easeOutCubic(p), accent.stroke, 3.0);
}

function drawRoughPenUnderline(
  ctx: CanvasRenderingContext2D,
  box: MeasuredBox,
  p: number,
  accent: AccentStyle
): { x: number; y: number } | null {
  const gen = getSharedRoughGenerator();
  const x1 = box.x;
  const y1 = box.y + box.height + 4;
  const x2 = box.x + Math.max(48, box.width);
  const seed = stableHash(`ul_${Math.round(x1)}_${Math.round(y1)}_${Math.round(x2)}`);
  const ulDrawable = getCachedDrawable(`ul_${seed}`, () =>
    gen.line(x1, y1, x2, y1 - 1, { roughness: 1.45, bowing: 1.2, seed })
  );
  return drawRoughDrawableProgressively(ctx, ulDrawable, easeOutCubic(p), accent.stroke, 3.2);
}

function drawBracePrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  box: MeasuredBox,
  p: number,
  accent: AccentStyle
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  const gen = getSharedRoughGenerator();
  const bx = box.x + box.width + 12;
  const top = box.y;
  const bottom = box.y + Math.max(48, box.height);
  const midY = (top + bottom) / 2;
  const seed = stableHash(`brace_${Math.round(bx)}_${Math.round(top)}`);

  const braceDrawable = getCachedDrawable(`brace_${seed}_${Math.round(bottom)}`, () =>
    gen.curve(
      [
        [bx, top],
        [bx + 12, top + 8],
        [bx + 8, midY - 6],
        [bx + 20, midY],
        [bx + 8, midY + 6],
        [bx + 12, bottom - 8],
        [bx, bottom],
      ],
      { roughness: 0.9, seed }
    )
  );
  const tip = drawRoughDrawableProgressively(ctx, braceDrawable, Math.min(1, p * 1.4), accent.stroke, 2.4);
  let textTip: { x: number; y: number } | null = null;
  if (el.text && p > 0.35) {
    const hw = drawHandwrittenText(ctx, el.text, bx + 28, midY - 12, (p - 0.35) / 0.65, {
      color: accent.stroke,
      fontSize: 17,
      maxWidth: 260,
    });
    textTip = hw.tip;
  }
  return {
    box: { x: bx, y: top, width: 280, height: bottom - top },
    tip: textTip || tip,
  };
}

function drawTablePrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  const gen = getSharedRoughGenerator();
  const rawRows = el.items && el.items.length > 0 ? el.items : ['Key | Value', 'a | 3', 'b | 1'];
  const rows = rawRows.slice(0, 6).map((r) => r.split('|').map((c) => c.trim()));
  const colCount = Math.max(1, Math.max(...rows.map((r) => r.length)));
  const topOffset = el.text ? 34 : 8;
  let tip: { x: number; y: number } | null = null;

  if (el.text) {
    const titleRes = drawHandwrittenText(ctx, el.text, x + 6, y + 2, Math.min(1, p * 2), {
      color: accent.text,
      fontSize: 16,
      maxWidth: w - 12,
    });
    if (titleRes.tip) tip = titleRes.tip;
  }

  const gridY = y + topOffset;
  const rowH = Math.min(44, Math.max(30, Math.floor((h - topOffset - 8) / rows.length)));
  const colW = Math.floor(w / colCount);
  const totalH = rows.length * rowH;
  const seed = stableHash(`tbl_${rows.join('_')}_${x}_${y}`);
  const activeSet = new Set(el.activeIndices || []);

  // Horizontal & vertical hand-drawn grid lines
  rows.forEach((_, rIdx) => {
    const lineStart = 0.08 + (rIdx / Math.max(1, rows.length)) * 0.3;
    const ly = gridY + rIdx * rowH;
    if (rIdx === 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, p * 2.5);
      ctx.fillStyle = accent.fill;
      ctx.fillRect(x, ly, colCount * colW, rowH);
      ctx.restore();
    } else if (activeSet.has(rIdx) && p > 0.35) {
      ctx.save();
      ctx.fillStyle = palette.accents.amber.fill;
      ctx.fillRect(x, ly, colCount * colW, rowH);
      ctx.restore();
    }
    if (p > lineStart && rIdx > 0) {
      const hLine = getCachedDrawable(`tbl_h_${seed}_${rIdx}`, () =>
        gen.line(x, ly, x + colCount * colW, ly, { roughness: 0.9, seed: seed + rIdx })
      );
      const t = drawRoughDrawableProgressively(ctx, hLine, clampRatio(p, lineStart, 0.25), palette.textSecondary, 1.4);
      if (t) tip = t;
    }
  });

  for (let c = 1; c < colCount; c++) {
    const cx = x + c * colW;
    const vLine = getCachedDrawable(`tbl_v_${seed}_${c}`, () =>
      gen.line(cx, gridY, cx, gridY + totalH, { roughness: 0.9, seed: seed + 40 + c })
    );
    const t = drawRoughDrawableProgressively(ctx, vLine, clampRatio(p, 0.14, 0.28), palette.textSecondary, 1.4);
    if (t) tip = t;
  }

  // Cell text
  rows.forEach((row, rIdx) => {
    const cellStart = 0.2 + (rIdx / Math.max(1, rows.length)) * 0.45;
    if (p < cellStart) return;
    row.forEach((cell, cIdx) => {
      if (!cell) return;
      const hw = drawHandwrittenText(ctx, cell, x + cIdx * colW + 10, gridY + rIdx * rowH + 6, clampRatio(p, cellStart, 0.28), {
        color: rIdx === 0 ? accent.text : palette.textPrimary,
        fontSize: rIdx === 0 ? 15 : 15,
        maxWidth: Math.max(48, colW - 16),
        penWidth: rIdx === 0 ? 2.2 : 1.8,
      });
      if (hw.tip) tip = hw.tip;
    });
  });

  return { box: { x, y, width: colCount * colW, height: topOffset + totalH }, tip };
}

function drawFlowPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  const gen = getSharedRoughGenerator();
  const stages = (el.items && el.items.length > 0 ? el.items : el.layers && el.layers.length > 0 ? el.layers : ['Input', 'Transform', 'Output']).slice(0, 4);
  const topOffset = el.text ? 34 : 8;
  let tip: { x: number; y: number } | null = null;

  if (el.text) {
    const titleRes = drawHandwrittenText(ctx, el.text, x + 6, y + 2, Math.min(1, p * 2), {
      color: accent.text,
      fontSize: 16,
      maxWidth: w - 12,
    });
    if (titleRes.tip) tip = titleRes.tip;
  }

  const n = stages.length;
  const gap = 34;
  const boxW = Math.max(88, Math.floor((w - gap * (n - 1)) / n));
  const boxH = Math.min(92, Math.max(60, h - topOffset - 16));
  const boxY = y + topOffset + Math.max(4, Math.floor((h - topOffset - boxH) / 2));
  const seed = stableHash(`flow_${stages.join('|')}_${x}_${y}`);
  const activeSet = new Set(el.activeIndices || []);

  stages.forEach((label, idx) => {
    const start = (idx / Math.max(1, n)) * 0.65;
    if (p < start) return;
    const local = clampRatio(p, start, 0.28);
    const bx = x + idx * (boxW + gap);
    const highlighted = activeSet.has(idx);

    const rect = getCachedDrawable(`fl_b_${seed}_${idx}`, () =>
      gen.rectangle(bx, boxY, boxW, boxH, { roughness: 1.15, seed: seed + idx })
    );
    if (highlighted) {
      ctx.save();
      ctx.fillStyle = accent.fill;
      ctx.fillRect(bx + 2, boxY + 2, boxW - 4, boxH - 4);
      ctx.restore();
    }
    const bTip = drawRoughDrawableProgressively(ctx, rect, local, highlighted ? accent.stroke : palette.textPrimary, highlighted ? 2.4 : 1.7);
    if (bTip) tip = bTip;

    if (local > 0.2) {
      const hw = drawHandwrittenText(ctx, label, bx + 10, boxY + 14, clampRatio(p, start + 0.06, 0.24), {
        color: highlighted ? accent.text : palette.textPrimary,
        fontSize: 15,
        maxWidth: boxW - 18,
      });
      if (hw.tip) tip = hw.tip;
    }

    if (idx < n - 1 && p > start + 0.14) {
      const ax1 = bx + boxW + 4;
      const ax2 = bx + boxW + gap - 4;
      const ay = boxY + boxH / 2;
      const arr = getCachedDrawable(`fl_a_${seed}_${idx}`, () =>
        gen.line(ax1, ay, ax2, ay, { roughness: 0.9, seed: seed + 20 + idx })
      );
      const aProg = clampRatio(p, start + 0.14, 0.18);
      const aTip = drawRoughDrawableProgressively(ctx, arr, aProg, accent.stroke, 2.2);
      if (aTip) tip = aTip;
      if (aProg > 0.7) {
        ctx.save();
        ctx.strokeStyle = accent.stroke;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(ax2, ay);
        ctx.lineTo(ax2 - 7, ay - 5);
        ctx.moveTo(ax2, ay);
        ctx.lineTo(ax2 - 7, ay + 5);
        ctx.stroke();
        ctx.restore();
      }
    }
  });

  return { box: { x, y, width: w, height: h }, tip };
}

function drawWorkedArray(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: { x: number; y: number } | null } {
  if (!palette.isPaper) {
    drawRoundedRectPath(ctx, x, y, w, h, 12);
    ctx.fillStyle = palette.footerBg;
    ctx.fill();
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  let labelTip: { x: number; y: number } | null = null;
  if (el.text) {
    if (palette.isPaper) {
      const res = drawHandwrittenText(ctx, el.text, x + 8, y + 6, Math.min(1, p * 1.8), {
        color: accent.text,
        fontSize: 16,
        maxWidth: w - 16,
      });
      labelTip = res.tip;
    } else {
      ctx.font = '700 13px Inter, system-ui, sans-serif';
      ctx.fillStyle = accent.text;
      ctx.fillText(el.text, x + 16, y + 24, w - 32);
    }
  }

  const rawCells = el.items && el.items.length > 0 ? el.items : ['2', '7', '11', '15'];
  const cells = rawCells.length > 8 ? [...rawCells.slice(0, 4), '...', ...rawCells.slice(-3)] : rawCells;
  const activeSet = new Set(el.activeIndices || []);
  const cellCount = cells.length;
  const gap = 8;
  const innerW = w - 20;
  const cellW = Math.min(84, Math.max(30, (innerW - gap * (cellCount - 1)) / cellCount));
  const totalRowW = cellCount * cellW + (cellCount - 1) * gap;
  const startX = x + Math.max(10, (w - totalRowW) / 2);
  const cellY = y + 48;
  const cellH = Math.min(54, Math.max(40, h - 78));
  const gen = getSharedRoughGenerator();

  cells.forEach((rawCell, idx) => {
    const enterThreshold = (idx / Math.max(1, cellCount)) * 0.45;
    if (p < enterThreshold) return;
    const cellProg = Math.min(1, (p - enterThreshold) * 3.5);
    const cx = startX + idx * (cellW + gap);
    const isHighlighted = activeSet.has(idx) && p > 0.35;

    const eqIdx = rawCell.includes('=') ? rawCell.indexOf('=') : rawCell.indexOf(':');
    const topHeader = eqIdx > 0 ? rawCell.slice(0, eqIdx).trim() : `[${idx}]`;
    const val = eqIdx > 0 ? rawCell.slice(eqIdx + 1).trim() : rawCell;

    ctx.save();
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = isHighlighted ? accent.text : palette.textSecondary;
    ctx.textAlign = 'center';
    ctx.fillText(topHeader, cx + cellW / 2, cellY - 6, cellW + 4);

    if (palette.isPaper) {
      const cellDrawable = getCachedDrawable(`arr_${Math.round(cx)}_${Math.round(cellY)}_${rawCell}`, () =>
        gen.rectangle(cx, cellY, cellW, cellH, {
          roughness: 1.1,
          seed: stableHash(`${cx}_${rawCell}`),
        })
      );
      if (isHighlighted) {
        ctx.fillStyle = accent.fill;
        ctx.fillRect(cx + 2, cellY + 2, cellW - 4, cellH - 4);
      }
      drawRoughDrawableProgressively(ctx, cellDrawable, cellProg, isHighlighted ? accent.stroke : palette.textPrimary, isHighlighted ? 2.4 : 1.6);
    } else {
      ctx.globalAlpha = cellProg;
      drawRoundedRectPath(ctx, cx, cellY, cellW, cellH, 8);
      ctx.fillStyle = isHighlighted ? accent.fill : palette.codeBg;
      ctx.fill();
      ctx.strokeStyle = isHighlighted ? accent.stroke : palette.sectionBorder;
      ctx.lineWidth = isHighlighted ? 2.4 : 1.2;
      ctx.stroke();
    }

    ctx.font = isHighlighted ? '700 17px "JetBrains Mono", monospace' : '600 15px "JetBrains Mono", monospace';
    ctx.fillStyle = isHighlighted ? accent.text : palette.textPrimary;
    ctx.fillText(String(val), cx + cellW / 2, cellY + cellH / 2 + 6, cellW - 8);
    ctx.restore();
  });

  return { box: { x, y, width: w, height: h }, tip: labelTip };
}

function drawCodeSpotlight(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): MeasuredBox {
  drawRoundedRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = palette.codeBg;
  ctx.fill();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const dotColors = ['#EF4444', '#FBBF24', '#22C55E'];
  dotColors.forEach((dc, idx) => {
    ctx.fillStyle = dc;
    ctx.beginPath();
    ctx.arc(x + 16 + idx * 14, y + 15, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  const allLines = (el.text || '').split('\n');
  const activeLines = new Set(el.activeIndices || []);
  const hasSpotlight = activeLines.size > 0 && p > 0.3;
  const lineH = 22;

  allLines.forEach((rawLine, idx) => {
    const lineStart = 0.05 + idx * 0.12;
    if (p < lineStart) return;
    const ly = y + 40 + idx * lineH;
    if (ly > y + h - 10) return;

    const isSpotlight = !hasSpotlight || activeLines.has(idx);
    if (hasSpotlight && activeLines.has(idx)) {
      drawRoundedRectPath(ctx, x + 8, ly - 15, w - 16, lineH, 5);
      ctx.fillStyle = 'rgba(59, 130, 246, 0.24)';
      ctx.fill();
      ctx.fillStyle = '#60A5FA';
      ctx.fillRect(x + 8, ly - 15, 3, lineH);
    }

    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(`${idx + 1}`, x + 18, ly);

    const typedLine = sliceTypedText(rawLine, Math.min(1, (p - lineStart) * 3));
    ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = isSpotlight ? palette.codeText : palette.codeDim;
    ctx.fillText(typedLine, x + 42, ly, w - 58);
  });
  return { x, y, width: w, height: h };
}

function drawStepElement(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  bandTop: number,
  progress: number,
  palette: Palette,
  measuredMap: Map<string, MeasuredBox>
): { tip: { x: number; y: number } | null } {
  if (progress <= 0.01) return { tip: null };

  const p = Math.min(1, Math.max(0, progress));
  const type = (el.type || 'bullet').toLowerCase();
  const accent = palette.accents[(el.color || 'blue').toLowerCase()] || palette.accents.blue;
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  const w = el.width ?? 320;
  const h = el.height ?? 100;

  // Snap targetId overlays directly onto rendered target dimensions if available
  const rawTarget = el.targetId ? measuredMap.get(el.targetId) : undefined;
  const targetBox: MeasuredBox = rawTarget || { x, y, width: w, height: h };

  ctx.save();
  let resultBox: MeasuredBox = { x, y, width: w, height: h };
  let activeTip: { x: number; y: number } | null = null;

  if (type === 'heading') {
    const res = drawHeading(ctx, el, x, y, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'handwrite') {
    const res = drawHandwrittenText(ctx, el.text || '', x, y, p, {
      color: accent.stroke,
      fontSize: 20,
      maxWidth: w,
      style: 'print',
    });
    resultBox = { x, y, width: res.width, height: res.height };
    activeTip = res.tip;
  } else if (type === 'plot') {
    const res = drawPlotPrimitive(ctx, el, x, y, w, h, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'network_graph') {
    const res = drawNetworkGraphPrimitive(ctx, el, x, y, w, h, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'table') {
    const res = drawTablePrimitive(ctx, el, x, y, w, h, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'flow') {
    const res = drawFlowPrimitive(ctx, el, x, y, w, h, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'brace') {
    const res = drawBracePrimitive(ctx, el, targetBox, p, accent);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'worked_array') {
    const res = drawWorkedArray(ctx, el, x, y, w, h, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'code_spotlight' || type === 'code') {
    resultBox = drawCodeSpotlight(ctx, el, x, y, w, h, p, accent, palette);
  } else if (type === 'pen_circle') {
    activeTip = drawRoughPenCircle(ctx, targetBox, p, accent);
  } else if (type === 'pen_underline') {
    activeTip = drawRoughPenUnderline(ctx, targetBox, p, accent);
  } else if (type === 'pdf_excerpt') {
    ctx.globalAlpha = easeOutCubic(p * 2);
    ctx.fillStyle = accent.stroke;
    ctx.fillRect(x, y + 6, 4, h - 12);
    const quoteText = (el.items && el.items.length > 0 ? el.items.join(' ') : el.text) || '';
    const hw = drawHandwrittenText(ctx, `"${quoteText}"`, x + 16, y + 10, p, {
      color: palette.textPrimary,
      fontSize: 17,
      maxWidth: w - 24,
    });
    resultBox = { x, y, width: Math.max(w, hw.width + 20), height: Math.max(56, hw.height + 20) };
    activeTip = hw.tip;
  } else if (type === 'arrow') {
    const x2 = el.x2 ?? x + 120;
    const y2 = bandTop + (el.y2 ?? el.y ?? 120);
    const gen = getSharedRoughGenerator();
    const arrowDrawable = getCachedDrawable(`arrow_${x}_${y}_${x2}_${y2}`, () =>
      gen.line(x, y, x2, y2, { roughness: 1.0, seed: stableHash(`${x}_${y}_${x2}`) })
    );
    activeTip = drawRoughDrawableProgressively(ctx, arrowDrawable, easeOutCubic(p), accent.stroke, 2.5);
    if (p > 0.78) {
      const angle = Math.atan2(y2 - y, x2 - x);
      const headLen = 10;
      ctx.strokeStyle = accent.stroke;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
    if (el.text && p > 0.45) {
      drawHandwrittenText(ctx, el.text, (x + x2) / 2 - 42, (y + y2) / 2 - 26, (p - 0.45) / 0.55, {
        color: accent.stroke,
        fontSize: 14,
        maxWidth: 160,
      });
    }
  } else if (type === 'box') {
    const gen = getSharedRoughGenerator();
    const boxDrawable = getCachedDrawable(`box_${x}_${y}_${w}_${h}`, () =>
      gen.rectangle(x, y, w, h, { roughness: 1.0, seed: stableHash(`${x}_${y}_${el.text || ''}`) })
    );
    activeTip = drawRoughDrawableProgressively(ctx, boxDrawable, Math.min(1, p * 1.4), accent.stroke, 2.0);
    if (p > 0.15 && el.text) {
      drawHandwrittenText(ctx, el.text, x + 14, y + 10, Math.min(1, (p - 0.15) * 2), {
        color: accent.text,
        fontSize: 17,
        maxWidth: w - 28,
      });
    }
    (el.items || []).forEach((item, idx) => {
      const thr = 0.25 + idx * 0.18;
      if (p > thr) {
        drawHandwrittenText(ctx, `- ${item}`, x + 16, y + 44 + idx * 32, (p - thr) * 2.5, {
          color: palette.textPrimary,
          fontSize: 15,
          maxWidth: w - 32,
        });
      }
    });
  } else if (type === 'callout' || type === 'highlight') {
    const hw = drawHandwrittenText(ctx, el.text || '', x + 10, y + 10, p, {
      color: accent.stroke,
      fontSize: 18,
      maxWidth: w - 20,
    });
    resultBox = { x, y, width: hw.width + 20, height: hw.height + 16 };
    activeTip = hw.tip;
  } else {
    const hw = drawHandwrittenText(ctx, `• ${el.text || ''}`, x, y, p, {
      color: palette.textPrimary,
      fontSize: 18,
      maxWidth: Math.max(320, BOARD_CONTENT_WIDTH - x - 64),
    });
    resultBox = { x, y, width: hw.width, height: hw.height };
    activeTip = hw.tip;
  }

  ctx.restore();
  if (el.id && !el.targetId) {
    measuredMap.set(el.id, resultBox);
  }
  return { tip: activeTip };
}

function getFallbackPointerTip(
  el: TeachingBoardElementDto,
  bandTop: number,
  localProg: number
): { x: number; y: number } {
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  const w = el.width ?? 300;
  const h = el.height ?? 100;
  const p = easeOutCubic(Math.max(0, Math.min(1, localProg)));
  if ((el.type || '').toLowerCase() === 'code_spotlight' && el.activeIndices && el.activeIndices.length > 0) {
    return { x: x + Math.min(w - 24, 180 + p * 120), y: y + 36 + el.activeIndices[0] * 22 };
  }
  return { x: x + w * 0.45, y: y + Math.min(h * 0.5, 42) };
}

function drawStylusNibCursor(ctx: CanvasRenderingContext2D, pt: { x: number; y: number }) {
  ctx.save();
  const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 15);
  grad.addColorStop(0, 'rgba(220, 38, 38, 0.92)');
  grad.addColorStop(0.42, 'rgba(239, 68, 68, 0.42)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function renderSingleStepSlide(
  ctx: CanvasRenderingContext2D,
  step: TeachingBoardStepDto,
  previousStep: TeachingBoardStepDto | undefined,
  idx: number,
  totalSteps: number,
  bandTop: number,
  isActive: boolean,
  stepProg: number,
  tokens: string[],
  wordTimings: VoiceWordTimingDto[] | undefined,
  palette: Palette
) {
  const slideHeight = STEP_BAND_HEIGHT - 24;
  drawRoundedRectPath(ctx, 20, bandTop, BOARD_CONTENT_WIDTH - 40, slideHeight, 14);
  ctx.fillStyle = palette.sectionBg;
  if (palette.isPaper) {
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fill();
  }
  ctx.strokeStyle = palette.isPaper
    ? palette.sectionBorder
    : isActive
      ? palette.accents.blue.stroke
      : palette.sectionBorder;
  ctx.lineWidth = palette.isPaper ? 1 : isActive ? 2 : 1;
  ctx.stroke();

  // Quiet top-right scene indicator
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = palette.textSecondary;
  ctx.textAlign = 'right';
  ctx.fillText(`BEAT ${idx + 1} / ${totalSteps}`, BOARD_CONTENT_WIDTH - 42, bandTop + 30);
  ctx.textAlign = 'left';

  // Render subtle ghost continuity of previous beat's visual sketch when keepPrevious is set
  if (isActive && step.keepPrevious && previousStep?.elements) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    const prevMeasured = new Map<string, MeasuredBox>();
    const prevNonHeaders = previousStep.elements.filter((e) => (e.type || '').toLowerCase() !== 'heading');
    prevNonHeaders.forEach((pel) => {
      if (!pel.targetId) drawStepElement(ctx, pel, bandTop + 22, 1, palette, prevMeasured);
    });
    prevNonHeaders.forEach((pel) => {
      if (pel.targetId) drawStepElement(ctx, pel, bandTop + 22, 1, palette, prevMeasured);
    });
    ctx.restore();
  }

  const elements = step.elements || [];
  const count = Math.max(1, elements.length);
  const measuredMap = new Map<string, MeasuredBox>();
  elements.forEach((el) => {
    if (el.id && (el.type || '').toLowerCase() === 'handwrite') {
      const dims = measureHandwrittenText(el.text || '', 20, el.width ?? 320, 'print');
      measuredMap.set(el.id, { x: el.x ?? 48, y: bandTop + 22 + (el.y ?? 32), width: dims.width, height: dims.height });
    }
  });
  let activeDrawingTip: { x: number; y: number } | null = null;
  let latestRevealedTip: { x: number; y: number } | null = null;

  // Pass A: non-targetId base primitives register their true measured pixel boxes first
  elements.forEach((el, elIdx) => {
    if (el.targetId) return;
    const triggerRatio = resolveTriggerRatio(el.triggerWord, elIdx, count, tokens, wordTimings);
    const animSpan = el.type === 'heading' ? 0.14 : 0.24;
    const localProg = !isActive || stepProg >= 0.995
      ? 1
      : Math.max(0, Math.min(1, (stepProg - triggerRatio) / animSpan));

    const { tip } = drawStepElement(ctx, el, bandTop + 22, localProg, palette, measuredMap);
    if (isActive && stepProg > 0.02 && stepProg < 0.985 && localProg > 0) {
      const resolvedTip = tip || getFallbackPointerTip(el, bandTop + 22, localProg);
      latestRevealedTip = resolvedTip;
      if (localProg < 1) activeDrawingTip = resolvedTip;
    }
  });

  // Pass B: dependent targetId overlays snap onto exact registered base bounds
  elements.forEach((el, elIdx) => {
    if (!el.targetId) return;
    const triggerRatio = resolveTriggerRatio(el.triggerWord, elIdx, count, tokens, wordTimings);
    const animSpan = 0.2;
    const localProg = !isActive || stepProg >= 0.995
      ? 1
      : Math.max(0, Math.min(1, (stepProg - triggerRatio) / animSpan));

    const { tip } = drawStepElement(ctx, el, bandTop + 22, localProg, palette, measuredMap);
    if (isActive && stepProg > 0.02 && stepProg < 0.985 && localProg > 0) {
      const resolvedTip = tip || getFallbackPointerTip(el, bandTop + 22, localProg);
      latestRevealedTip = resolvedTip;
      if (localProg < 1) activeDrawingTip = resolvedTip;
    }
  });

  // Clean subtle takeaway whisper along bottom edge (no heavy dark footer box in paper mode)
  if (step.takeaway && stepProg > 0.28) {
    const barY = bandTop + slideHeight - 44;
    ctx.save();
    ctx.globalAlpha = Math.min(0.92, (stepProg - 0.28) * 2.5);
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.accents.blue.text;
    ctx.fillText('KEY IDEA:', 52, barY + 14);
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(step.takeaway, 120, barY + 14, BOARD_CONTENT_WIDTH - 190);
    ctx.restore();
  }

  const activeFocusTip = activeDrawingTip || latestRevealedTip;
  if (activeFocusTip) {
    drawStylusNibCursor(ctx, activeFocusTip);
  }
}

export function renderTeachingBoardCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    steps: TeachingBoardStepDto[];
    activeStepIndex: number;
    stepProgress: number;
    currentMs?: number;
    wordTimings?: VoiceWordTimingDto[];
    studioFrame?: boolean;
    userStrokes: TeachingStroke[];
    activeUserStroke: TeachingStroke | null;
    pan: { x: number; y: number };
    zoom: number;
    isNightMode: boolean;
  }
) {
  const palette = opts.isNightMode ? DARK_PALETTE : PAPER_PALETTE;
  ctx.save();

  const bgGrad = ctx.createRadialGradient(width / 2, height / 2, 60, width / 2, height / 2, Math.max(width, height) * 0.78);
  bgGrad.addColorStop(0, palette.backdropInner);
  bgGrad.addColorStop(1, palette.backdropOuter);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(opts.pan.x, opts.pan.y);
  ctx.scale(opts.zoom, opts.zoom);

  const gridSpacing = 32;
  const startWorldX = Math.floor(-opts.pan.x / opts.zoom / gridSpacing) * gridSpacing - gridSpacing;
  const startWorldY = Math.floor(-opts.pan.y / opts.zoom / gridSpacing) * gridSpacing - gridSpacing;
  const endWorldX = startWorldX + width / opts.zoom + gridSpacing * 3;
  const endWorldY = startWorldY + height / opts.zoom + gridSpacing * 3;

  ctx.fillStyle = palette.grid;
  for (let gx = startWorldX; gx <= endWorldX; gx += gridSpacing) {
    for (let gy = startWorldY; gy <= endWorldY; gy += gridSpacing) {
      ctx.fillRect(gx - 0.8, gy - 0.8, 1.5, 1.5);
    }
  }

  const activeStep = opts.steps[opts.activeStepIndex];
  const prevStep = opts.activeStepIndex > 0 ? opts.steps[opts.activeStepIndex - 1] : undefined;
  const syncState = computeActiveWordState(activeStep, opts.stepProgress, opts.currentMs, opts.wordTimings);

  if (opts.studioFrame && activeStep) {
    renderSingleStepSlide(
      ctx,
      activeStep,
      prevStep,
      opts.activeStepIndex,
      opts.steps.length,
      14,
      true,
      syncState.effectiveRatio,
      syncState.tokens,
      opts.wordTimings,
      palette
    );
  } else {
    opts.steps.forEach((step, idx) => {
      if (idx > opts.activeStepIndex) return;
      const isActive = idx === opts.activeStepIndex;
      const bandTop = 20 + idx * STEP_BAND_HEIGHT;
      const prog = isActive ? syncState.effectiveRatio : 1;
      const tokens = isActive ? syncState.tokens : [];
      renderSingleStepSlide(
        ctx,
        step,
        idx > 0 ? opts.steps[idx - 1] : undefined,
        idx,
        opts.steps.length,
        bandTop,
        isActive,
        prog,
        tokens,
        isActive ? opts.wordTimings : undefined,
        palette
      );
    });
  }

  // Learner freehand annotations layered cleanly on top
  const allStrokes = opts.activeUserStroke ? [...opts.userStrokes, opts.activeUserStroke] : opts.userStrokes;
  for (const s of allStrokes) {
    if (!s.points || s.points.length === 0) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.isEraser ? palette.sectionBg : s.color;
    ctx.globalAlpha = s.isHighlighter ? 0.34 : 1;
    ctx.lineWidth = s.isEraser ? s.width * 2.5 : s.isHighlighter ? s.width * 2.4 : s.width;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}
