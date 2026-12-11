import type {
  TeachingBoardElementDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../services/apiTypes';
import type { Drawable } from 'roughjs/bin/core';
import {
  buildHandwrittenLayout,
  computePenTravelTip,
  drawHandwrittenText,
  drawRoughDrawableProgressively,
  findTokenBoxInLayout,
  getSharedRoughGenerator,
  measureHandwrittenText,
  type HandwritingFontStyle,
  type InkTip,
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
export type BoardCursorStyle = 'stylus' | 'hand_marker';

export const STUDIO_SLIDE_WIDTH = 1120;
export const STUDIO_SLIDE_HEIGHT = 620;
export const STEP_BAND_HEIGHT = 620;
export const BOARD_CONTENT_WIDTH = 1120;
export const ZONE_GAP = 72;

export interface BoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BoardCamera {
  pan: { x: number; y: number };
  zoom: number;
}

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
  resolveTokenBox?: (token: string) => MeasuredBox | null;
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

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** Computes a balanced 2D grid position for each lesson beat on one persistent virtual whiteboard. */
export function getBoardZoneRect(stepIndex: number, totalSteps: number): BoardRect {
  const safeTotal = Math.max(1, totalSteps);
  const cols = safeTotal <= 1 ? 1 : safeTotal <= 4 ? 2 : 3;
  const idx = Math.max(0, stepIndex);
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  return {
    x: col * (STUDIO_SLIDE_WIDTH + ZONE_GAP),
    y: row * (STEP_BAND_HEIGHT + ZONE_GAP),
    width: STUDIO_SLIDE_WIDTH,
    height: STEP_BAND_HEIGHT,
  };
}

/** Returns the tight world bounding rectangle enclosing all steps on the continuous whiteboard. */
export function getBoardOverviewRect(totalSteps: number): BoardRect {
  const safeTotal = Math.max(1, totalSteps);
  const cols = safeTotal <= 1 ? 1 : safeTotal <= 4 ? 2 : 3;
  const usedCols = Math.min(cols, safeTotal);
  const rows = Math.ceil(safeTotal / cols);
  return {
    x: 0,
    y: 0,
    width: usedCols * STUDIO_SLIDE_WIDTH + (usedCols - 1) * ZONE_GAP,
    height: rows * STEP_BAND_HEIGHT + (rows - 1) * ZONE_GAP,
  };
}

/** Computes pan and zoom to cleanly frame any world rectangle inside the viewport. */
export function computeCameraForTarget(
  viewportW: number,
  viewportH: number,
  target: BoardRect,
  padding = 28
): BoardCamera {
  const cw = Math.max(320, viewportW);
  const ch = Math.max(240, viewportH);
  const fitW = (cw - padding * 2) / Math.max(1, target.width);
  const fitH = (ch - padding * 2) / Math.max(1, target.height);
  const zoom = Math.min(1.18, Math.max(0.22, Math.min(fitW, fitH)));
  return {
    zoom,
    pan: {
      x: (cw - target.width * zoom) / 2 - target.x * zoom,
      y: (ch - target.height * zoom) / 2 - target.y * zoom,
    },
  };
}

/** Smoothly eases between two virtual camera transforms. */
export function interpolateCamera(from: BoardCamera, to: BoardCamera, t: number): BoardCamera {
  const e = easeInOutCubic(t);
  return {
    zoom: from.zoom + (to.zoom - from.zoom) * e,
    pan: {
      x: from.pan.x + (to.pan.x - from.pan.x) * e,
      y: from.pan.y + (to.pan.y - from.pan.y) * e,
    },
  };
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

/** Builds a lazy resolver mapping targetToken strings to exact translated token ink boxes. */
function createInkTokenResolver(
  text: string,
  originX: number,
  originY: number,
  fontSize: number,
  maxWidth: number
): (token: string) => MeasuredBox | null {
  return (tok: string) => {
    const inkStyle = chooseAnnotationInkStyle(text);
    const sub = findTokenBoxInLayout(buildHandwrittenLayout(text, fontSize, maxWidth, inkStyle), tok);
    return sub ? { x: originX + sub.x, y: originY + sub.y, width: sub.width, height: sub.height } : null;
  };
}

/** Uses flowing cursive script for short plain-English margin notes, and crisp italic print for equations/code. */
export function chooseAnnotationInkStyle(text: string): HandwritingFontStyle {
  const trimmed = (text || '').trim();
  if (!trimmed || trimmed.length > 28) return 'print';
  return /[0-9()=<>[\]{}/\\*_+^±×÷·²³¹°]/.test(trimmed) ? 'print' : 'cursive';
}

function wrapSlideTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): { lines: string[]; maxLineW: number } {
  const clean = (text || '').trim();
  if (!clean) return { lines: [], maxLineW: 0 };

  const lines: string[] = [];
  let maxLineW = 0;
  for (const para of clean.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    let currentW = ctx.measureText(current).width;
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      const candW = ctx.measureText(candidate).width;
      if (candW <= maxWidth) {
        current = candidate;
        currentW = candW;
      } else {
        lines.push(current);
        maxLineW = Math.max(maxLineW, currentW);
        current = words[i];
        currentW = ctx.measureText(current).width;
      }
    }
    lines.push(current);
    maxLineW = Math.max(maxLineW, currentW);
  }
  return { lines, maxLineW };
}

/**
 * Renders crisp slide typography (headings, tables, labels, cards, bullets) that contrasts
 * against live animated ink annotations, replicating tablet-lecture visual hierarchy.
 */
function drawCrispSlideText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  progress: number,
  opts: {
    color: string;
    font: string;
    fontSize: number;
    lineHeight?: number;
    maxWidth?: number;
    align?: CanvasTextAlign;
  }
): { width: number; height: number } {
  const clamped = Math.max(0, Math.min(1, progress));
  const lineHeight = opts.lineHeight ?? Math.round(opts.fontSize * 1.38);
  const maxWidth = opts.maxWidth ?? 680;

  ctx.save();
  ctx.font = opts.font;
  const { lines, maxLineW } = wrapSlideTextLines(ctx, text, maxWidth);
  const height = Math.max(lineHeight, lines.length * lineHeight);
  const width = Math.min(maxWidth, Math.ceil(maxLineW));

  if (clamped <= 0.01 || lines.length === 0) {
    ctx.restore();
    return { width, height };
  }

  const alpha = easeOutCubic(Math.min(1, clamped * 1.8));
  const slideOffset = (1 - alpha) * 3;
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = 'top';

  const anchorX = opts.align === 'center' ? x + maxWidth / 2 : opts.align === 'right' ? x + maxWidth : x;
  lines.forEach((line, idx) => {
    ctx.fillText(line, anchorX, y + idx * lineHeight + slideOffset, maxWidth);
  });

  ctx.restore();
  return { width, height };
}

function drawHeading(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: InkTip | null } {
  const title = el.text || '';
  const res = drawCrispSlideText(ctx, title, x, y, p * 1.35, {
    color: palette.isPaper ? palette.textPrimary : accent.text,
    font: '700 24px "Plus Jakarta Sans", Inter, system-ui, sans-serif',
    fontSize: 24,
    lineHeight: 30,
    maxWidth: 740,
  });
  const lineW = Math.min(620, Math.max(150, res.width + 14));

  if (palette.isPaper) {
    const gen = getSharedRoughGenerator();
    const underline = getCachedDrawable(`hd_${x}_${y}_${lineW}`, () =>
      gen.line(x, y + 32, x + lineW, y + 33, { stroke: accent.stroke, roughness: 0.9, seed: stableHash(title) })
    );
    const ulTip = drawRoughDrawableProgressively(ctx, underline, Math.max(0, (p - 0.25) / 0.75), accent.stroke, 2.4);
    return { box: { x, y, width: lineW, height: 38 }, tip: ulTip };
  }

  const revealedW = lineW * easeOutCubic(p * 1.35);
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 33);
  ctx.lineTo(x + revealedW, y + 33);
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
): { box: MeasuredBox; tip: InkTip | null } {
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

  // Crisp typed axis labels so coordinates stay razor sharp beside hand-drawn curves
  if (p > 0.14) {
    drawCrispSlideText(ctx, el.yLabel || 'Output y', x + 4, y + 6, Math.min(1, (p - 0.14) * 3), {
      color: palette.textSecondary,
      font: '600 13px Inter, system-ui, sans-serif',
      fontSize: 13,
      maxWidth: 160,
    });
    drawCrispSlideText(ctx, el.xLabel || 'Input x', Math.max(originX, originX + plotW - 180), originY + 12, Math.min(1, (p - 0.2) * 3), {
      color: palette.textSecondary,
      font: '600 13px Inter, system-ui, sans-serif',
      fontSize: 13,
      maxWidth: Math.min(180, plotW),
      align: 'right',
    });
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
  let curveTip: InkTip | null = null;
  if (p > 0.48) {
    const curveDrawable = getCachedDrawable(`curve_${seed}_${w}_${h}`, () =>
      gen.curve(curvePts, { roughness: 0.9, curveFitting: 0.95, seed: seed + 99 })
    );
    curveTip = drawRoughDrawableProgressively(ctx, curveDrawable, (p - 0.48) / 0.52, accent.stroke, 3.2);
  }

  return {
    box: { x, y, width: w, height: h },
    tip: curveTip || axisTip,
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
): { box: MeasuredBox; tip: InkTip | null } {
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
  let edgeTip: InkTip | null = null;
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

  let nodeTip: InkTip | null = null;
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
        drawCrispSlideText(ctx, node.label, node.cx - radius * 0.9, node.cy - 9, clampRatio(p, lStart + 0.08, 0.22), {
          color: palette.textPrimary,
          font: '600 12.5px Inter, system-ui, sans-serif',
          fontSize: 12.5,
          lineHeight: 18,
          maxWidth: radius * 1.8,
          align: 'center',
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
): InkTip | null {
  const gen = getSharedRoughGenerator();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const w = Math.max(26, box.width + 16);
  const h = Math.max(26, box.height + 12);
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
): InkTip | null {
  const gen = getSharedRoughGenerator();
  const x1 = box.x - 2;
  const y1 = box.y + box.height + 3;
  const x2 = box.x + Math.max(20, box.width + 2);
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
): { box: MeasuredBox; tip: InkTip | null } {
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
  let textTip: InkTip | null = null;
  if (el.text && p > 0.35) {
    const hw = drawHandwrittenText(ctx, el.text, bx + 28, midY - 12, (p - 0.35) / 0.65, {
      color: accent.stroke,
      fontSize: 18,
      maxWidth: 260,
      style: chooseAnnotationInkStyle(el.text),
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
): { box: MeasuredBox; tip: InkTip | null } {
  const gen = getSharedRoughGenerator();
  const rawRows = el.items && el.items.length > 0 ? el.items : ['Key | Value', 'a | 3', 'b | 1'];
  const rows = rawRows.slice(0, 6).map((r) => r.split('|').map((c) => c.trim()));
  const colCount = Math.max(1, Math.max(...rows.map((r) => r.length)));
  const topOffset = el.text ? 34 : 8;
  let tip: InkTip | null = null;

  if (el.text) {
    drawCrispSlideText(ctx, el.text, x + 6, y + 4, Math.min(1, p * 2), {
      color: accent.text,
      font: '700 15px Inter, system-ui, sans-serif',
      fontSize: 15,
      maxWidth: w - 12,
    });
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

  // Cell text in crisp typed sans/mono for scannability
  rows.forEach((row, rIdx) => {
    const cellStart = 0.2 + (rIdx / Math.max(1, rows.length)) * 0.45;
    if (p < cellStart) return;
    row.forEach((cell, cIdx) => {
      if (!cell) return;
      drawCrispSlideText(ctx, cell, x + cIdx * colW + 10, gridY + rIdx * rowH + Math.max(6, (rowH - 18) / 2), clampRatio(p, cellStart, 0.28), {
        color: rIdx === 0 ? accent.text : palette.textPrimary,
        font: rIdx === 0 ? '700 13.5px Inter, system-ui, sans-serif' : '500 13.5px "JetBrains Mono", Inter, monospace',
        fontSize: 13.5,
        lineHeight: 18,
        maxWidth: Math.max(48, colW - 18),
      });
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
): { box: MeasuredBox; tip: InkTip | null } {
  const gen = getSharedRoughGenerator();
  const stages = (el.items && el.items.length > 0 ? el.items : el.layers && el.layers.length > 0 ? el.layers : ['Input', 'Transform', 'Output']).slice(0, 4);
  const topOffset = el.text ? 34 : 8;
  let tip: InkTip | null = null;

  if (el.text) {
    drawCrispSlideText(ctx, el.text, x + 6, y + 4, Math.min(1, p * 2), {
      color: accent.text,
      font: '700 15px Inter, system-ui, sans-serif',
      fontSize: 15,
      maxWidth: w - 12,
    });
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
      drawCrispSlideText(ctx, label, bx + 10, boxY + Math.max(10, boxH / 2 - 14), clampRatio(p, start + 0.06, 0.24), {
        color: highlighted ? accent.text : palette.textPrimary,
        font: '600 14px Inter, system-ui, sans-serif',
        fontSize: 14,
        lineHeight: 19,
        maxWidth: boxW - 20,
        align: 'center',
      });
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
): { box: MeasuredBox; tip: InkTip | null } {
  if (!palette.isPaper) {
    drawRoundedRectPath(ctx, x, y, w, h, 12);
    ctx.fillStyle = palette.footerBg;
    ctx.fill();
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  if (el.text) {
    drawCrispSlideText(ctx, el.text, x + (palette.isPaper ? 8 : 16), y + 8, Math.min(1, p * 1.8), {
      color: accent.text,
      font: '700 15px Inter, system-ui, sans-serif',
      fontSize: 15,
      maxWidth: w - 24,
    });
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
  let activeTip: InkTip | null = null;

  cells.forEach((rawCell, idx) => {
    const enterThreshold = (idx / Math.max(1, cellCount)) * 0.45;
    if (p < enterThreshold) return;
    const cellProg = Math.min(1, (p - enterThreshold) * 3.5);
    const cx = startX + idx * (cellW + gap);
    const isHighlighted = activeSet.has(idx) && p > 0.35;

    const arrowSep = rawCell.indexOf('=>');
    const eqIdx = arrowSep > 0 ? arrowSep : (rawCell.includes('=') ? rawCell.indexOf('=') : rawCell.indexOf(':'));
    const sepLen = arrowSep > 0 ? 2 : 1;
    const topHeader = eqIdx > 0 ? rawCell.slice(0, eqIdx).trim() : `[${idx}]`;
    const val = eqIdx > 0 ? rawCell.slice(eqIdx + sepLen).trim() : rawCell;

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
      const bTip = drawRoughDrawableProgressively(ctx, cellDrawable, cellProg, isHighlighted ? accent.stroke : palette.textPrimary, isHighlighted ? 2.4 : 1.6);
      if (bTip) activeTip = bTip;
    } else {
      ctx.globalAlpha = cellProg;
      drawRoundedRectPath(ctx, cx, cellY, cellW, cellH, 8);
      ctx.fillStyle = isHighlighted ? accent.fill : palette.codeBg;
      ctx.fill();
      ctx.strokeStyle = isHighlighted ? accent.stroke : palette.sectionBorder;
      ctx.lineWidth = isHighlighted ? 2.4 : 1.2;
      ctx.stroke();
      if (cellProg < 0.99) {
        activeTip = { x: cx + cellW * cellProg, y: cellY + cellH, angle: 0 };
      }
    }

    ctx.font = isHighlighted ? '700 17px "JetBrains Mono", monospace' : '600 15px "JetBrains Mono", monospace';
    ctx.fillStyle = isHighlighted ? accent.text : palette.textPrimary;
    ctx.fillText(String(val), cx + cellW / 2, cellY + cellH / 2 + 6, cellW - 8);
    if (isHighlighted) {
      ctx.font = '700 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = accent.stroke;
      ctx.fillText('▲', cx + cellW / 2, cellY + cellH + 15);
    }
    ctx.restore();
  });

  if (el.activeIndices && el.activeIndices.length === 2 && p > 0.55) {
    const [aIdx, bIdx] = [...el.activeIndices].sort((m, n) => m - n);
    if (aIdx >= 0 && bIdx < cellCount && aIdx < bIdx) {
      const ax = startX + aIdx * (cellW + gap) + cellW / 2;
      const bx = startX + bIdx * (cellW + gap) + cellW / 2;
      const arcTop = cellY - 28;
      const arcDrawable = getCachedDrawable(`arr_arc_${Math.round(ax)}_${Math.round(bx)}_${Math.round(cellY)}`, () =>
        gen.curve([[ax, cellY - 14], [(ax + bx) / 2, arcTop], [bx, cellY - 14]], {
          roughness: 0.9,
          seed: stableHash(`arc_${aIdx}_${bIdx}_${x}`),
        })
      );
      const arcTip = drawRoughDrawableProgressively(ctx, arcDrawable, clampRatio(p, 0.55, 0.35), accent.stroke, 2.0);
      if (arcTip) activeTip = arcTip;
    }
  }

  return { box: { x, y, width: w, height: h }, tip: activeTip };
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
): { box: MeasuredBox; tip: InkTip | null } {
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
  let activeTip: InkTip | null = null;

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

    const lineProg = Math.min(1, (p - lineStart) * 3);
    const typedLine = sliceTypedText(rawLine, lineProg);
    ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = isSpotlight ? palette.codeText : palette.codeDim;
    ctx.fillText(typedLine, x + 42, ly, w - 58);
    if (lineProg < 0.99) {
      activeTip = { x: Math.min(x + w - 18, x + 42 + typedLine.length * 7.8), y: ly - 4, angle: 0 };
    }
  });
  return { box: { x, y, width: w, height: h }, tip: activeTip };
}

function drawStrikeOut(
  ctx: CanvasRenderingContext2D,
  box: MeasuredBox,
  p: number,
  accent: AccentStyle
): InkTip | null {
  const gen = getSharedRoughGenerator();
  const padX = 4;
  const padY = 4;
  const x1 = box.x - padX;
  const y1 = box.y + box.height - padY;
  const x2 = box.x + Math.max(18, box.width) + padX;
  const y2 = box.y + padY;
  const seed = stableHash(`strike_${Math.round(x1)}_${Math.round(y1)}`);
  const d1 = getCachedDrawable(`st1_${seed}_${Math.round(x2)}`, () =>
    gen.line(x1, y1, x2, y2, { roughness: 1.35, bowing: 1.2, seed })
  );
  const t1 = drawRoughDrawableProgressively(ctx, d1, Math.min(1, p * 1.65), accent.stroke, 2.8);
  let t2: InkTip | null = null;
  if (p > 0.45) {
    const d2 = getCachedDrawable(`st2_${seed}_${Math.round(x2)}`, () =>
      gen.line(x1, y2, x2, y1, { roughness: 1.35, bowing: 1.2, seed: seed + 7 })
    );
    t2 = drawRoughDrawableProgressively(ctx, d2, (p - 0.45) / 0.55, accent.stroke, 2.6);
  }
  return t2 || t1;
}

function drawEraseSweep(
  ctx: CanvasRenderingContext2D,
  box: MeasuredBox,
  p: number,
  palette: Palette
): InkTip | null {
  const passes = 4;
  const stepY = Math.max(8, box.height / passes);
  const totalDist = passes * box.width;
  const curDist = totalDist * easeOutCubic(p);
  let remaining = curDist;
  let tip: InkTip | null = null;

  ctx.save();
  ctx.strokeStyle = palette.sectionBg;
  ctx.lineWidth = Math.max(12, stepY * 1.15);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  for (let i = 0; i < passes && remaining > 0; i++) {
    const rowY = box.y + stepY * (i + 0.5);
    const leftToRight = i % 2 === 0;
    const startX = leftToRight ? box.x : box.x + box.width;
    const segLen = Math.min(box.width, remaining);
    const endX = leftToRight ? startX + segLen : startX - segLen;
    if (i === 0) ctx.moveTo(startX, rowY);
    else ctx.lineTo(startX, rowY);
    ctx.lineTo(endX, rowY);
    tip = { x: endX, y: rowY, angle: leftToRight ? 0 : Math.PI };
    remaining -= segLen;
  }
  ctx.stroke();
  ctx.restore();
  return p >= 0.99 ? null : tip;
}

function drawPointerMove(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  bandTop: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
): { box: MeasuredBox; tip: InkTip | null } {
  const x2 = el.x2 ?? x + 100;
  const y2 = bandTop + (el.y2 ?? el.y ?? 80);
  const e = easeInOutCubic(p);
  const cx = x + (x2 - x) * e;
  const cy = y + (y2 - y) * e - Math.sin(e * Math.PI) * 14;
  const label = (el.text || 'ptr').trim();

  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = accent.stroke;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo((x + x2) / 2, Math.min(y, y2) - 22, cx, cy);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.globalAlpha = 1;
  ctx.font = '700 12px "JetBrains Mono", monospace';
  const badgeW = Math.max(28, ctx.measureText(label).width + 14);
  drawRoundedRectPath(ctx, cx - badgeW / 2, cy - 12, badgeW, 24, 6);
  ctx.fillStyle = accent.fill;
  ctx.fill();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = palette.isPaper ? accent.text : '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy);
  ctx.restore();

  const angle = Math.atan2(y2 - y, x2 - x);
  return {
    box: { x: cx - badgeW / 2, y: cy - 12, width: badgeW, height: 24 },
    tip: p >= 0.99 ? null : { x: cx, y: cy, angle },
  };
}

function drawStepElement(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  bandTop: number,
  progress: number,
  palette: Palette,
  measuredMap: Map<string, MeasuredBox>
): { tip: InkTip | null } {
  if (progress <= 0.01) return { tip: null };

  const p = Math.min(1, Math.max(0, progress));
  const type = (el.type || 'bullet').toLowerCase();
  const accent = palette.accents[(el.color || 'blue').toLowerCase()] || palette.accents.blue;
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  const w = el.width ?? 320;
  const h = el.height ?? 100;

  // Snap targetId overlays directly onto rendered target dimensions (or exact targetToken sub-box when provided)
  const rawTarget = el.targetId ? measuredMap.get(el.targetId) : undefined;
  const tokenBox = rawTarget && el.targetToken ? rawTarget.resolveTokenBox?.(el.targetToken) : null;
  const targetBox: MeasuredBox = tokenBox || rawTarget || { x, y, width: w, height: h };

  ctx.save();
  let resultBox: MeasuredBox = { x, y, width: w, height: h };
  let activeTip: InkTip | null = null;

  if (type === 'heading') {
    const res = drawHeading(ctx, el, x, y, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'handwrite') {
    const text = el.text || '';
    const inkStyle = chooseAnnotationInkStyle(text);
    const res = drawHandwrittenText(ctx, text, x, y, p, {
      color: accent.stroke,
      fontSize: 20,
      maxWidth: w,
      style: inkStyle,
    });
    resultBox = {
      x,
      y,
      width: res.width,
      height: res.height,
      resolveTokenBox: createInkTokenResolver(text, x, y, 20, w),
    };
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
    const res = drawCodeSpotlight(ctx, el, x, y, w, h, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'pen_circle') {
    activeTip = drawRoughPenCircle(ctx, targetBox, p, accent);
  } else if (type === 'pen_underline') {
    activeTip = drawRoughPenUnderline(ctx, targetBox, p, accent);
  } else if (type === 'strike_out') {
    activeTip = drawStrikeOut(ctx, targetBox, p, accent);
  } else if (type === 'erase_rect') {
    activeTip = drawEraseSweep(ctx, targetBox, p, palette);
  } else if (type === 'pointer_move') {
    const res = drawPointerMove(ctx, el, x, y, bandTop, p, accent, palette);
    resultBox = res.box;
    activeTip = res.tip;
  } else if (type === 'pdf_excerpt') {
    ctx.globalAlpha = easeOutCubic(p * 2);
    ctx.fillStyle = accent.stroke;
    ctx.fillRect(x, y + 6, 4, h - 12);
    const quoteText = (el.items && el.items.length > 0 ? el.items.join(' ') : el.text) || '';
    const typed = drawCrispSlideText(ctx, `"${quoteText}"`, x + 16, y + 10, p, {
      color: palette.textPrimary,
      font: 'italic 500 16px "Source Serif 4", Georgia, "Times New Roman", serif',
      fontSize: 16,
      lineHeight: 24,
      maxWidth: w - 24,
    });
    resultBox = { x, y, width: Math.max(w, typed.width + 20), height: Math.max(56, typed.height + 20) };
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
        fontSize: 16,
        maxWidth: 180,
        style: chooseAnnotationInkStyle(el.text),
      });
    }
  } else if (type === 'box') {
    const gen = getSharedRoughGenerator();
    const boxDrawable = getCachedDrawable(`box_${x}_${y}_${w}_${h}`, () =>
      gen.rectangle(x, y, w, h, { roughness: 1.0, seed: stableHash(`${x}_${y}_${el.text || ''}`) })
    );
    activeTip = drawRoughDrawableProgressively(ctx, boxDrawable, Math.min(1, p * 1.4), accent.stroke, 2.0);
    if (p > 0.15 && el.text) {
      drawCrispSlideText(ctx, el.text, x + 14, y + 12, Math.min(1, (p - 0.15) * 2), {
        color: accent.text,
        font: '700 16px Inter, system-ui, sans-serif',
        fontSize: 16,
        maxWidth: w - 28,
      });
    }
    (el.items || []).forEach((item, idx) => {
      const thr = 0.25 + idx * 0.18;
      if (p > thr) {
        drawCrispSlideText(ctx, `- ${item}`, x + 16, y + 42 + idx * 28, (p - thr) * 2.5, {
          color: palette.textPrimary,
          font: '500 14.5px Inter, system-ui, sans-serif',
          fontSize: 14.5,
          lineHeight: 20,
          maxWidth: w - 32,
        });
      }
    });
  } else if (type === 'callout' || type === 'highlight') {
    const text = el.text || '';
    const inkStyle = chooseAnnotationInkStyle(text);
    const dims = measureHandwrittenText(text, 19, Math.max(120, w - 24), inkStyle);
    const cardW = Math.max(w, dims.width + 26);
    const cardH = Math.max(38, dims.height + 18);
    ctx.save();
    ctx.globalAlpha = easeOutCubic(Math.min(1, p * 2.2));
    drawRoundedRectPath(ctx, x, y, cardW, cardH, 8);
    ctx.fillStyle = accent.fill;
    ctx.fill();
    ctx.fillStyle = accent.stroke;
    ctx.fillRect(x, y + 4, 3.5, cardH - 8);
    ctx.restore();

    const hw = drawHandwrittenText(ctx, text, x + 12, y + 9, p, {
      color: accent.stroke,
      fontSize: 19,
      maxWidth: Math.max(120, w - 24),
      style: inkStyle,
    });
    resultBox = {
      x,
      y,
      width: cardW,
      height: Math.max(cardH, hw.height + 18),
      resolveTokenBox: createInkTokenResolver(text, x + 12, y + 9, 19, Math.max(120, w - 24)),
    };
    activeTip = hw.tip;
  } else {
    const typed = drawCrispSlideText(ctx, `• ${el.text || ''}`, x, y, p, {
      color: palette.textPrimary,
      font: '500 17px Inter, system-ui, sans-serif',
      fontSize: 17,
      lineHeight: 24,
      maxWidth: Math.max(320, BOARD_CONTENT_WIDTH - x - 64),
    });
    resultBox = { x, y, width: typed.width, height: typed.height };
  }

  ctx.restore();
  if (el.id && !el.targetId) {
    measuredMap.set(el.id, resultBox);
  }
  return { tip: activeTip };
}

/**
 * Warps normalized ink timeline progress so individual words inside a handwritten note
 * finish in lockstep with spoken word timestamps when available.
 */
export function resolveWordLockedInkProgress(
  text: string,
  maxWidth: number,
  fontSize: number,
  style: HandwritingFontStyle,
  stepProg: number,
  triggerRatio: number,
  animSpan: number,
  tokens: string[],
  wordTimings?: VoiceWordTimingDto[]
): number {
  const linearProg = Math.max(0, Math.min(1, (stepProg - triggerRatio) / Math.max(0.01, animSpan)));
  if (stepProg <= triggerRatio) return 0;
  if (stepProg >= 0.995) return 1;

  const layout = buildHandwrittenLayout(text, fontSize, maxWidth, style);
  if (layout.words.length === 0 || layout.totalTime <= 0 || tokens.length === 0) {
    return linearProg;
  }

  const totalMs =
    wordTimings && wordTimings.length > 0
      ? Math.max(1, wordTimings[wordTimings.length - 1].endMs)
      : 1;
  const hasTimings = Boolean(wordTimings && wordTimings.length > 0);
  const tokenStart = (idx: number) =>
    hasTimings ? wordTimings![idx].startMs / totalMs : idx / tokens.length;
  const tokenEnd = (idx: number) =>
    hasTimings ? wordTimings![idx].endMs / totalMs : (idx + 1) / tokens.length;

  // Locate earliest token near triggerRatio
  let searchCursor = Math.max(0, tokens.length - 1);
  for (let i = 0; i < tokens.length; i++) {
    if (tokenStart(i) >= triggerRatio - 0.04) {
      searchCursor = Math.max(0, i - 1);
      break;
    }
  }
  const searchEnd = Math.min(tokens.length, searchCursor + layout.words.length * 4 + 8);
  const anchors: { spoken: number; ink: number }[] = [{ spoken: triggerRatio, ink: 0 }];

  for (const w of layout.words) {
    const cleanW = cleanToken(w.text);
    if (cleanW.length < 2) continue;
    for (let t = searchCursor; t < searchEnd; t++) {
      const cleanSpoken = cleanToken(tokens[t]);
      const matched =
        cleanSpoken === cleanW ||
        (cleanW.length >= 4 && cleanSpoken.includes(cleanW)) ||
        (cleanSpoken.length >= 4 && cleanW.includes(cleanSpoken));
      if (!matched) continue;

      const s0 = tokenStart(t);
      const s1 = Math.max(s0 + 0.008, tokenEnd(t));
      const i0 = w.tStart / layout.totalTime;
      const i1 = w.tEnd / layout.totalTime;
      const prev = anchors[anchors.length - 1];
      if (s0 > prev.spoken + 0.004 && i0 > prev.ink + 0.004) {
        anchors.push({ spoken: s0, ink: i0 });
      }
      const prevAfterStart = anchors[anchors.length - 1];
      if (s1 > prevAfterStart.spoken + 0.004 && i1 > prevAfterStart.ink + 0.004) {
        anchors.push({ spoken: s1, ink: i1 });
      }
      searchCursor = t + 1;
      break;
    }
  }

  if (anchors.length < 3) {
    return linearProg;
  }

  const last = anchors[anchors.length - 1];
  const completionSpoken = Math.min(0.985, Math.max(triggerRatio + animSpan, last.spoken + 0.05));
  if (last.ink < 0.999) {
    anchors.push({ spoken: Math.max(last.spoken + 0.01, completionSpoken), ink: 1 });
  }

  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    if (stepProg <= b.spoken) {
      const t = b.spoken > a.spoken ? (stepProg - a.spoken) / (b.spoken - a.spoken) : 1;
      return Math.max(0, Math.min(1, a.ink + (b.ink - a.ink) * t));
    }
  }
  return 1;
}

function getFallbackPointerTip(
  el: TeachingBoardElementDto,
  bandTop: number,
  localProg: number
): InkTip {
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  const w = el.width ?? 300;
  const h = el.height ?? 100;
  const p = easeOutCubic(Math.max(0, Math.min(1, localProg)));
  if ((el.type || '').toLowerCase() === 'code_spotlight' && el.activeIndices && el.activeIndices.length > 0) {
    return { x: x + Math.min(w - 24, 180 + p * 120), y: y + 36 + el.activeIndices[0] * 22, angle: 0 };
  }
  return { x: x + w * 0.45, y: y + Math.min(h * 0.5, 42), angle: 0 };
}

function drawCursorShadowAndBead(ctx: CanvasRenderingContext2D, pt: InkTip, isPaper: boolean, baseAlpha: number) {
  const lifted = Boolean(pt.lifted);
  ctx.globalAlpha = lifted ? baseAlpha * 0.55 : baseAlpha;
  ctx.fillStyle = isPaper ? 'rgba(15, 23, 42, 0.16)' : 'rgba(96, 165, 250, 0.28)';
  ctx.beginPath();
  ctx.ellipse(pt.x + (lifted ? 5 : 2), pt.y + (lifted ? 8 : 1.5), lifted ? 6 : 4.5, lifted ? 2.8 : 2.2, 0.2, 0, Math.PI * 2);
  ctx.fill();

  if (!lifted) {
    ctx.fillStyle = isPaper ? '#1D4ED8' : '#93C5FD';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Draws a subtle translucent angled stylus/tablet pen nib whose tip lands directly on active ink. */
function drawStylusNibCursor(ctx: CanvasRenderingContext2D, pt: InkTip, isPaper: boolean, isActivelyWriting = true) {
  ctx.save();
  const baseAlpha = isActivelyWriting ? 1 : 0.46;
  drawCursorShadowAndBead(ctx, pt, isPaper, baseAlpha);

  // Tilt stylus body up-and-right (~1:30 posture) so barrel stays over empty margin, not written text
  const tilt = -Math.PI * 0.30 + Math.cos(pt.angle ?? 0) * 0.14;
  ctx.translate(pt.x, pt.y);
  ctx.rotate(tilt);

  // Fine nib cone (0 -> 10px along barrel)
  ctx.globalAlpha = 0.88 * baseAlpha;
  ctx.fillStyle = isPaper ? '#334155' : '#93C5FD';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, -2.5);
  ctx.lineTo(10, 2.5);
  ctx.closePath();
  ctx.fill();

  // Metallic ferrule collar (10 -> 14px)
  ctx.fillStyle = isPaper ? '#94A3B8' : '#60A5FA';
  ctx.fillRect(10, -2.7, 4, 5.4);

  // Translucent stylus shaft (14 -> 44px)
  ctx.globalAlpha = 0.78 * baseAlpha;
  ctx.fillStyle = isPaper ? '#0F172A' : '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(14, -2.7);
  ctx.lineTo(42, -3.1);
  ctx.quadraticCurveTo(45, -2.8, 45, 0);
  ctx.quadraticCurveTo(45, 2.8, 42, 3.1);
  ctx.lineTo(14, 2.7);
  ctx.closePath();
  ctx.fill();

  // Specular highlight along top edge for sleek cylindrical depth
  ctx.globalAlpha = 0.36 * baseAlpha;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(15, -2.0, 26, 1.0);

  ctx.restore();
}

/** Draws an illustrated human hand holding a whiteboard dry-erase marker aligned cleanly at the active tip. */
function drawHandMarkerCursor(ctx: CanvasRenderingContext2D, pt: InkTip, isPaper: boolean, isActivelyWriting = true) {
  ctx.save();
  const baseAlpha = isActivelyWriting ? 0.96 : 0.52;
  drawCursorShadowAndBead(ctx, pt, isPaper, baseAlpha);

  const tilt = -Math.PI * 0.27 + Math.cos(pt.angle ?? 0) * 0.12;
  ctx.translate(pt.x, pt.y);
  ctx.rotate(tilt);

  // Felt chisel nib + marker collar
  ctx.globalAlpha = baseAlpha;
  ctx.fillStyle = isPaper ? '#1D4ED8' : '#60A5FA';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(9, -2.8);
  ctx.lineTo(9, 2.8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.fillRect(9, -4.2, 6, 8.4);

  // White dry-erase marker barrel + blue end stripe
  ctx.fillStyle = isPaper ? '#F8FAFC' : '#E2E8F0';
  ctx.strokeStyle = isPaper ? '#94A3B8' : '#475569';
  ctx.lineWidth = 1.2;
  drawRoundedRectPath(ctx, 15, -5.2, 54, 10.4, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#2563EB';
  ctx.fillRect(57, -5.0, 10, 10.0);

  // Stylized warm hand & fingers gripping marker barrel from upper-right (keeps left ink unobstructed)
  const skinFill = '#F4C7A1';
  const skinStroke = '#B47B56';
  ctx.fillStyle = skinFill;
  ctx.strokeStyle = skinStroke;
  ctx.lineWidth = 1.3;

  // Palm/knuckle bridge behind barrel
  ctx.beginPath();
  ctx.moveTo(28, 3);
  ctx.quadraticCurveTo(54, 18, 72, 10);
  ctx.quadraticCurveTo(79, -2, 66, -12);
  ctx.quadraticCurveTo(44, -14, 28, -5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Index finger resting along top of marker
  ctx.beginPath();
  ctx.moveTo(22, -4.5);
  ctx.quadraticCurveTo(34, -11, 52, -7.5);
  ctx.quadraticCurveTo(55, -3.5, 49, -1.5);
  ctx.quadraticCurveTo(33, -2, 22, -2.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Thumb wrapping gently underneath barrel
  ctx.beginPath();
  ctx.moveTo(25, 4.5);
  ctx.quadraticCurveTo(37, 13, 50, 7.5);
  ctx.quadraticCurveTo(52, 3, 45, 2.5);
  ctx.quadraticCurveTo(34, 3, 25, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function getElementAnchorTip(
  el: TeachingBoardElementDto,
  bandTop: number,
  measuredMap: Map<string, MeasuredBox>
): InkTip {
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  if (el.targetId) {
    const rawTarget = measuredMap.get(el.targetId);
    const tokenBox = rawTarget && el.targetToken ? rawTarget.resolveTokenBox?.(el.targetToken) : null;
    const box = tokenBox || rawTarget;
    if (box) {
      return { x: box.x, y: box.y + box.height * 0.5, angle: 0 };
    }
  }
  return { x, y: y + 14, angle: 0 };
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
  palette: Palette,
  zoneOriginX = 0,
  cursorStyle: BoardCursorStyle = 'stylus'
) {
  ctx.save();
  if (zoneOriginX !== 0) {
    ctx.translate(zoneOriginX, 0);
  }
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
    ctx.globalAlpha = palette.isPaper ? 0.32 : 0.24;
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
    const t = (el.type || '').toLowerCase();
    if (el.id && (t === 'handwrite' || t === 'callout' || t === 'highlight')) {
      const txt = el.text || '';
      const fontSz = t === 'handwrite' ? 20 : 19;
      const boxW = t === 'handwrite' ? (el.width ?? 320) : Math.max(120, (el.width ?? 320) - 24);
      const inkStyle = chooseAnnotationInkStyle(txt);
      const dims = measureHandwrittenText(txt, fontSz, boxW, inkStyle);
      const originX = (el.x ?? 48) + (t === 'handwrite' ? 0 : 12);
      const originY = bandTop + 22 + (el.y ?? 32) + (t === 'handwrite' ? 0 : 9);
      measuredMap.set(el.id, {
        x: el.x ?? 48,
        y: bandTop + 22 + (el.y ?? 32),
        width: t === 'handwrite' ? dims.width : Math.max(el.width ?? 0, dims.width + 26),
        height: t === 'handwrite' ? dims.height : Math.max(38, dims.height + 18),
        resolveTokenBox: createInkTokenResolver(txt, originX, originY, fontSz, boxW),
      });
    }
  });
  let activeDrawingTip: InkTip | null = null;
  let latestRevealedTip: InkTip | null = null;
  let lastFinishedTip: InkTip | null = null;
  let lastFinishedRatio = 0;
  let nextPending: { ratio: number; tip: InkTip } | null = null;
  const targetFinishMap = new Map<string, { prog: number; readyAt: number }>();

  const renderPass = (isOverlayPass: boolean) => {
    elements.forEach((el, elIdx) => {
      if (Boolean(el.targetId) !== isOverlayPass) return;
      let triggerRatio = resolveTriggerRatio(el.triggerWord, elIdx, count, tokens, wordTimings);
      const elType = (el.type || '').toLowerCase();
      // Keep multi-element beats continuously animating across narration rather than finishing all ink upfront
      const animSpan = isOverlayPass
        ? 0.16
        : elType === 'heading'
          ? 0.12
          : Math.max(0.15, Math.min(0.28, 0.85 / Math.max(2, count)));
      let localProg: number;
      if (!isActive || stepProg >= 0.995) {
        localProg = 1;
      } else {
        // Dependent overlays (circle, underline, strike_out) must wait until their target element finishes drawing
        if (isOverlayPass && el.targetId) {
          const dep = targetFinishMap.get(el.targetId);
          if (dep && dep.prog < 0.92) {
            triggerRatio = Math.max(triggerRatio, Math.min(0.9, Math.max(stepProg + 0.01, dep.readyAt)));
          } else if (dep) {
            triggerRatio = Math.max(triggerRatio, dep.readyAt);
          }
        }
        if (elType === 'handwrite' || elType === 'callout' || elType === 'highlight') {
          const fontSz = elType === 'handwrite' ? 20 : 19;
          const boxW = elType === 'handwrite' ? el.width ?? 320 : Math.max(120, (el.width ?? 320) - 24);
          const txt = el.text || '';
          localProg = resolveWordLockedInkProgress(
            txt,
            boxW,
            fontSz,
            chooseAnnotationInkStyle(txt),
            stepProg,
            triggerRatio,
            animSpan,
            tokens,
            wordTimings
          );
        } else {
          localProg = Math.max(0, Math.min(1, (stepProg - triggerRatio) / animSpan));
        }
      }

      if (el.id && !isOverlayPass) {
        targetFinishMap.set(el.id, {
          prog: localProg,
          readyAt: localProg >= 0.92 ? Math.min(stepProg, triggerRatio + animSpan) : Math.min(0.92, triggerRatio + animSpan),
        });
      }

      if (isActive && stepProg > 0.02 && stepProg < 0.985 && localProg <= 0) {
        if (!nextPending || triggerRatio < nextPending.ratio) {
          nextPending = { ratio: triggerRatio, tip: getElementAnchorTip(el, bandTop + 22, measuredMap) };
        }
      }

      const { tip } = drawStepElement(ctx, el, bandTop + 22, localProg, palette, measuredMap);
      if (isActive && stepProg > 0.02 && stepProg < 0.985 && localProg > 0) {
        const resolvedTip = tip || getFallbackPointerTip(el, bandTop + 22, localProg);
        latestRevealedTip = resolvedTip;
        if (localProg < 1) {
          activeDrawingTip = resolvedTip;
        } else {
          const endRatio = Math.min(0.98, triggerRatio + animSpan);
          if (endRatio >= lastFinishedRatio) {
            lastFinishedRatio = endRatio;
            lastFinishedTip = resolvedTip;
          }
        }
      }
    });
  };

  // Pass A: non-targetId base primitives register their true measured pixel boxes first
  renderPass(false);
  // Pass B: dependent targetId overlays snap onto exact registered base bounds
  renderPass(true);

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

  let activeFocusTip: InkTip | null = activeDrawingTip;
  if (!activeFocusTip && isActive && lastFinishedTip && nextPending) {
    const gap = Math.max(0.015, nextPending.ratio - lastFinishedRatio);
    const travelProg = Math.max(0, Math.min(1, (stepProg - lastFinishedRatio) / gap));
    if (travelProg > 0.04) {
      activeFocusTip = computePenTravelTip(lastFinishedTip, nextPending.tip, travelProg);
    }
  }
  activeFocusTip = activeFocusTip || latestRevealedTip;
  if (activeFocusTip) {
    if (cursorStyle === 'hand_marker') {
      drawHandMarkerCursor(ctx, activeFocusTip, palette.isPaper, Boolean(activeDrawingTip));
    } else {
      drawStylusNibCursor(ctx, activeFocusTip, palette.isPaper, Boolean(activeDrawingTip));
    }
  }
  ctx.restore();
}

function drawZoneConnector(
  ctx: CanvasRenderingContext2D,
  fromRect: BoardRect,
  toRect: BoardRect,
  palette: Palette
) {
  const gen = getSharedRoughGenerator();
  const sameRow = Math.abs(fromRect.y - toRect.y) < 10;
  const x1 = sameRow ? fromRect.x + fromRect.width - 14 : fromRect.x + fromRect.width * 0.5;
  const y1 = sameRow ? fromRect.y + fromRect.height * 0.5 : fromRect.y + fromRect.height - 10;
  const x2 = sameRow ? toRect.x + 14 : toRect.x + toRect.width * 0.5;
  const y2 = sameRow ? toRect.y + toRect.height * 0.5 : toRect.y + 8;
  const midY = fromRect.y + fromRect.height + ZONE_GAP * 0.45;
  const seed = stableHash(`conn_${x1}_${y1}_${x2}_${y2}`);
  const line = getCachedDrawable(`conn_${seed}`, () =>
    sameRow
      ? gen.line(x1, y1, x2, y2, { roughness: 1.0, seed })
      : gen.linearPath([[x1, y1], [x1, midY], [x2, midY], [x2, y2]], { roughness: 1.0, seed })
  );
  drawRoughDrawableProgressively(ctx, line, 1, palette.accents.blue.stroke, 2.2);
  const angle = sameRow ? Math.atan2(y2 - y1, x2 - x1) : Math.PI / 2;
  ctx.save();
  ctx.strokeStyle = palette.accents.blue.stroke;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 9 * Math.cos(angle - Math.PI / 6), y2 - 9 * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 9 * Math.cos(angle + Math.PI / 6), y2 - 9 * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
  ctx.restore();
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
    continuousBoard?: boolean;
    cursorStyle?: BoardCursorStyle;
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

  if (opts.continuousBoard) {
    opts.steps.forEach((step, idx) => {
      if (idx > opts.activeStepIndex) return;
      const isActive = idx === opts.activeStepIndex;
      const rect = getBoardZoneRect(idx, opts.steps.length);
      if (idx > 0) {
        drawZoneConnector(ctx, getBoardZoneRect(idx - 1, opts.steps.length), rect, palette);
      }
      ctx.save();
      if (!isActive) ctx.globalAlpha = 0.88;
      renderSingleStepSlide(
        ctx,
        step,
        idx > 0 ? opts.steps[idx - 1] : undefined,
        idx,
        opts.steps.length,
        rect.y + 12,
        isActive,
        isActive ? syncState.effectiveRatio : 1,
        isActive ? syncState.tokens : [],
        isActive ? opts.wordTimings : undefined,
        palette,
        rect.x,
        opts.cursorStyle || 'stylus'
      );
      ctx.restore();
    });
  } else if (opts.studioFrame && activeStep) {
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
      palette,
      0,
      opts.cursorStyle || 'stylus'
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
        palette,
        0,
        opts.cursorStyle || 'stylus'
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
