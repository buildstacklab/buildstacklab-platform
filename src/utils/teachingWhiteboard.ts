import type {
  TeachingBoardElementDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../services/apiTypes';
import type { Drawable } from 'roughjs/bin/core';
import type { HandwritingFontStyle, InkTip } from './handwritingInk';
import {
  buildHandwrittenLayout,
  computePenTravelTip,
  drawAlignedHandwrittenText,
  drawHandwrittenText,
  drawRoughDrawableProgressively,
  findTokenBoxInLayout,
  getSharedRoughGenerator,
  measureHandwrittenText,
} from './handwritingInk';
import {
  allocSequentialSlot,
  allocWeightedSlot,
  computeStepElementSchedule,
  drawSketchFilledRect,
} from './sequentialStrokeHelper';
import { drawSeamlessZoneMargin, renderPhysicalBoardBackdrop } from './whiteboardSurface';
import { drawPhotoHandSpriteCursor, isPhotoHandSpriteReady } from './whiteboardHandSprites';
import { drawSketchPrimitive } from './whiteboardSketches';
import {
  FONT_UI,
  drawBalanceScalePrimitive,
  drawTimelineBarsPrimitive,
  drawTreeGraphPrimitive,
  traceRoundedRect,
} from './whiteboardDiagrams';

const DIAGRAM_DRAWERS: Record<string, typeof drawTreeGraphPrimitive> = {
  tree_graph: drawTreeGraphPrimitive,
  balance_scale: drawBalanceScalePrimitive,
  timeline_bars: drawTimelineBarsPrimitive,
};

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

/** Warm physical matte paper & dry-erase marker palette. */
const PAPER_PALETTE: Palette = {
  bg: '#F2EDE3',
  backdropInner: '#FFFDF8',
  backdropOuter: '#EFECE2',
  grid: 'rgba(120, 108, 86, 0.08)',
  sectionBg: '#FFFEFA',
  sectionBorder: 'rgba(130, 114, 88, 0.22)',
  footerBg: 'rgba(255, 253, 248, 0.92)',
  textPrimary: '#18181B',
  textSecondary: '#57534E',
  codeBg: '#0F172A',
  codeText: '#A7F3D0',
  codeDim: 'rgba(148, 163, 184, 0.42)',
  isPaper: true,
  accents: {
    slate: { stroke: '#18181B', fill: 'rgba(24, 24, 27, 0.05)', text: '#18181B' },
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
  const zoom = Math.min(1.38, Math.max(0.22, Math.min(fitW, fitH)));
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
 * Resolves exact active spoken word and normalized timeline progress using neural TTS timestamps
 * (Kokoro / ElevenLabs) when available, or proportional estimation on browser speech / scrubbed timeline.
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
  const weights = [0.74, 0.26] as const;
  const txtProg = allocWeightedSlot(p, 0, weights);
  const ulProg = allocWeightedSlot(p, 1, weights);
  const inkRes = drawHandwrittenText(ctx, title, x, y, txtProg, {
    color: palette.isPaper ? palette.textPrimary : accent.text,
    fontSize: 22,
    maxWidth: 740,
    style: 'print',
    penWidth: 3.1,
  });
  const lineW = Math.min(640, Math.max(150, inkRes.width + 14));
  const ulY = y + Math.max(30, inkRes.height + 2);

  let ulTip: InkTip | null = null;
  if (ulProg > 0.005) {
    const gen = getSharedRoughGenerator();
    const underline = getCachedDrawable(`hd_${x}_${y}_${lineW}`, () =>
      gen.line(x, ulY, x + lineW, ulY + 1, { stroke: accent.stroke, roughness: 0.9, seed: stableHash(title) })
    );
    ulTip = drawRoughDrawableProgressively(ctx, underline, ulProg, accent.stroke, 2.6);
  }
  return { box: { x, y, width: lineW, height: Math.max(38, inkRes.height + 8) }, tip: ulTip || inkRes.tip };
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

function drawSoftTintRect(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  fill: string,
  alpha: number,
  radius = 6
): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = fill;
  traceRoundedRect(ctx, rx, ry, rw, rh, radius);
  ctx.fill();
  ctx.restore();
}

function wrapCrispLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const explicit = (text || '').split(/\n/).filter(Boolean);
  const lines: string[] = [];
  for (const para of explicit) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let cur = '';
    for (const word of words) {
      const cand = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(cand).width <= maxWidth || !cur) {
        cur = cand;
      } else {
        lines.push(cur);
        cur = word;
        if (lines.length >= maxLines) break;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    if (lines.length >= maxLines) break;
  }
  return lines.length > 0 ? lines : [text];
}

function drawCrispDiagramText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  p: number,
  opts: {
    color: string;
    fontSize: number;
    maxWidth: number;
    align?: 'left' | 'center' | 'right';
    weight?: 500 | 600 | 700;
    maxLines?: number;
  }
): { height: number; tip: InkTip | null } {
  if (!text || p <= 0.01) return { height: 0, tip: null };
  const prog = easeOutCubic(Math.min(1, p));
  const fontSize = opts.fontSize;
  const lineH = Math.round(fontSize * 1.28);
  ctx.save();
  ctx.globalAlpha *= prog;
  ctx.fillStyle = opts.color;
  ctx.font = `${opts.weight ?? 600} ${fontSize}px ${FONT_UI}`;
  ctx.textBaseline = 'top';
  const align = opts.align ?? 'left';
  ctx.textAlign = align;
  const anchorX = align === 'center' ? x + opts.maxWidth * 0.5 : align === 'right' ? x + opts.maxWidth : x;
  const lines = wrapCrispLines(ctx, text, Math.max(24, opts.maxWidth), opts.maxLines ?? 2);
  lines.forEach((line, idx) => {
    let drawStr = line;
    while (drawStr.length > 3 && ctx.measureText(drawStr).width > opts.maxWidth) {
      drawStr = `${drawStr.slice(0, -4).trimEnd()}...`;
    }
    ctx.fillText(drawStr, anchorX, y + idx * lineH);
  });
  const lastLine = lines[lines.length - 1] || '';
  const lastW = Math.min(opts.maxWidth, ctx.measureText(lastLine).width);
  const tipX = align === 'center'
    ? x + opts.maxWidth * 0.5 + (prog - 0.5) * lastW
    : align === 'right'
      ? x + opts.maxWidth - (1 - prog) * lastW
      : x + lastW * prog;
  const tipY = y + (lines.length - 0.5) * lineH;
  ctx.restore();
  return {
    height: lines.length * lineH,
    tip: prog < 0.98 ? { x: tipX, y: tipY, angle: 0 } : null,
  };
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
  const weights = [0.22, 0.14, 0.14, 0.22, 0.28] as const;

  const axisProg = allocWeightedSlot(p, 0, weights);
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
  const axisTip = drawRoughDrawableProgressively(ctx, axisDrawable, axisProg, palette.textSecondary, 2.2);

  const yLabProg = allocWeightedSlot(p, 1, weights);
  const yLabRes = drawCrispDiagramText(ctx, el.yLabel || 'Output y', x + 4, y + 6, yLabProg, {
    color: palette.textSecondary,
    fontSize: 12.5,
    maxWidth: 160,
    weight: 600,
    maxLines: 1,
  });

  const xLabProg = allocWeightedSlot(p, 2, weights);
  const xLabRes = drawCrispDiagramText(
    ctx,
    el.xLabel || 'Input x',
    Math.max(originX, originX + plotW - 180),
    originY + 10,
    xLabProg,
    {
      color: palette.textSecondary,
      fontSize: 12.5,
      maxWidth: Math.min(180, plotW),
      weight: 600,
      align: 'right',
      maxLines: 1,
    }
  );

  const curvePts = samplePlotCurvePoints((el.curve || 'relu').toLowerCase(), originX, originY, plotW, plotH);
  const dotsProg = allocWeightedSlot(p, 3, weights);
  let dotTip: InkTip | null = null;
  if (dotsProg > 0.005) {
    const dotSamples = [0.16, 0.32, 0.48, 0.64, 0.82];
    dotSamples.forEach((ratio, i) => {
      const slot = allocSequentialSlot(dotsProg, i, dotSamples.length);
      if (slot <= 0.005) return;
      const idx = Math.min(curvePts.length - 1, Math.floor(ratio * curvePts.length));
      const [px, py] = curvePts[idx];
      const dy = (i % 2 === 0 ? 1 : -1) * 14;
      const cx = px;
      const cy = Math.min(originY - 6, Math.max(y + 18, py + dy));
      const dotDrawable = getCachedDrawable(`dot_${seed}_${i}`, () =>
        gen.circle(cx, cy, 9, { roughness: 1.4, seed: seed + i })
      );
      const t = drawRoughDrawableProgressively(ctx, dotDrawable, slot, palette.accents.red.stroke, 2.0);
      if (t) dotTip = t;
    });
  }

  const curveProg = allocWeightedSlot(p, 4, weights);
  let curveTip: InkTip | null = null;
  if (curveProg > 0.005) {
    const curveDrawable = getCachedDrawable(`curve_${seed}_${w}_${h}`, () =>
      gen.curve(curvePts, { roughness: 0.9, curveFitting: 0.95, seed: seed + 99 })
    );
    curveTip = drawRoughDrawableProgressively(ctx, curveDrawable, curveProg, accent.stroke, 3.2);
  }

  return {
    box: { x, y, width: w, height: h },
    tip: curveTip || dotTip || xLabRes.tip || yLabRes.tip || axisTip,
  };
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

  const nodeCoords: { cx: number; cy: number; label: string; layerIdx: number; nIdx: number }[][] = [];
  parsedLayers.forEach((nodes, lIdx) => {
    const cx = x + colSpacing * (lIdx + 0.5);
    const rowStep = (h - 24) / Math.max(1, nodes.length);
    const col: { cx: number; cy: number; label: string; layerIdx: number; nIdx: number }[] = [];
    nodes.forEach((label, nIdx) => {
      const cy = y + 14 + rowStep * (nIdx + 0.5);
      col.push({ cx, cy, label, layerIdx: lIdx, nIdx });
    });
    nodeCoords.push(col);
  });

  const flatNodes = nodeCoords.flat();
  const edges: { a: (typeof flatNodes)[0]; b: (typeof flatNodes)[0]; idx: number }[] = [];
  for (let lIdx = 0; lIdx < nodeCoords.length - 1; lIdx++) {
    for (const a of nodeCoords[lIdx]) {
      for (const b of nodeCoords[lIdx + 1]) {
        edges.push({ a, b, idx: edges.length });
      }
    }
  }

  const phases = [0.56, 0.44] as const;
  const nodesPhase = allocWeightedSlot(p, 0, phases);
  const edgesPhase = allocWeightedSlot(p, 1, phases);
  let activeTip: InkTip | null = null;

  flatNodes.forEach((node, idx) => {
    const slot = allocSequentialSlot(nodesPhase, idx, flatNodes.length);
    if (slot <= 0.005) return;
    const isHighlighted = activeSet.has(node.layerIdx);
    const cProg = Math.min(1, slot / 0.58);
    const circleDrawable = getCachedDrawable(`node_${seed}_${node.layerIdx}_${node.nIdx}`, () =>
      gen.circle(node.cx, node.cy, radius * 2, { roughness: 1.3, seed: seed + node.layerIdx * 13 + node.nIdx })
    );
    const cTip = drawRoughDrawableProgressively(
      ctx,
      circleDrawable,
      cProg,
      isHighlighted ? accent.stroke : palette.textPrimary,
      isHighlighted ? 2.6 : 2.0
    );
    if (cTip) activeTip = cTip;

    if (slot > 0.58) {
      const lblProg = (slot - 0.58) / 0.42;
      const lRes = drawCrispDiagramText(
        ctx,
        node.label,
        node.cx - radius * 0.9,
        node.cy - 8,
        lblProg,
        {
          color: isHighlighted ? accent.text : palette.textPrimary,
          fontSize: 12.5,
          maxWidth: radius * 1.8,
          weight: 700,
          align: 'center',
          maxLines: 1,
        }
      );
      if (lRes.tip) activeTip = lRes.tip;
    }
  });

  if (edgesPhase > 0.005) {
    edges.forEach((e, idx) => {
      const slot = allocSequentialSlot(edgesPhase, idx, edges.length);
      if (slot <= 0.005) return;
      const lineDrawable = getCachedDrawable(`edge_${seed}_${e.idx}`, () =>
        gen.line(e.a.cx + radius, e.a.cy, e.b.cx - radius, e.b.cy, { roughness: 1.0, seed: seed + e.idx })
      );
      const highlighted = activeSet.has(e.a.layerIdx);
      const eTip = drawRoughDrawableProgressively(
        ctx,
        lineDrawable,
        slot,
        highlighted ? accent.stroke : palette.textSecondary,
        highlighted ? 2.2 : 1.6
      );
      if (eTip) activeTip = eTip;
    });
  }

  return {
    box: { x, y, width: w, height: h },
    tip: activeTip,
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

  const gridY = y + topOffset;
  const rowH = Math.min(44, Math.max(30, Math.floor((h - topOffset - 8) / rows.length)));
  const colW = Math.floor(w / colCount);
  const totalH = rows.length * rowH;
  const seed = stableHash(`tbl_${rows.join('_')}_${x}_${y}`);
  const activeSet = new Set(el.activeIndices || []);
  const weights = [el.text ? 0.14 : 0.01, 0.28, 0.58] as const;

  const titleProg = allocWeightedSlot(p, 0, weights);
  if (el.text && titleProg > 0.005) {
    const tRes = drawCrispDiagramText(ctx, el.text, x + 4, y + 4, titleProg, {
      color: accent.stroke,
      fontSize: 14,
      maxWidth: w - 12,
      weight: 700,
      maxLines: 1,
    });
    if (tRes.tip) tip = tRes.tip;
  }

  const gridProg = allocWeightedSlot(p, 1, weights);
  if (gridProg > 0.005) {
    const hLineCount = Math.max(0, rows.length - 1);
    const vLineCount = Math.max(0, colCount - 1);
    const gridSteps = 1 + hLineCount + vLineCount;
    const hdrProg = allocSequentialSlot(gridProg, 0, gridSteps);
    if (hdrProg > 0.005) {
      drawSoftTintRect(ctx, x + 2, gridY + 2, Math.max(8, colCount * colW - 4), Math.max(8, rowH - 4), accent.stroke, 0.14 * hdrProg);
    }

    for (let rIdx = 1; rIdx < rows.length; rIdx++) {
      const lp = allocSequentialSlot(gridProg, rIdx, gridSteps);
      if (lp <= 0.005) continue;
      const ly = gridY + rIdx * rowH;
      const hLine = getCachedDrawable(`tbl_h_${seed}_${rIdx}`, () =>
        gen.line(x, ly, x + colCount * colW, ly, { roughness: 0.9, seed: seed + rIdx })
      );
      const t = drawRoughDrawableProgressively(ctx, hLine, lp, palette.textSecondary, 1.6);
      if (t) tip = t;
    }

    for (let c = 1; c < colCount; c++) {
      const lp = allocSequentialSlot(gridProg, 1 + hLineCount + (c - 1), gridSteps);
      if (lp <= 0.005) continue;
      const cx = x + c * colW;
      const vLine = getCachedDrawable(`tbl_v_${seed}_${c}`, () =>
        gen.line(cx, gridY, cx, gridY + totalH, { roughness: 0.9, seed: seed + 40 + c })
      );
      const t = drawRoughDrawableProgressively(ctx, vLine, lp, palette.textSecondary, 1.6);
      if (t) tip = t;
    }
  }

  const cellsProg = allocWeightedSlot(p, 2, weights);
  if (cellsProg > 0.005) {
    const flatCells: { cell: string; rIdx: number; cIdx: number }[] = [];
    rows.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        if (cell) flatCells.push({ cell, rIdx, cIdx });
      });
    });

    const drawnActiveHatchRows = new Set<number>();
    flatCells.forEach((item, flatIdx) => {
      const cp = allocSequentialSlot(cellsProg, flatIdx, Math.max(1, flatCells.length));
      if (cp <= 0.005) return;
      const ly = gridY + item.rIdx * rowH;
      if (item.rIdx > 0 && activeSet.has(item.rIdx) && !drawnActiveHatchRows.has(item.rIdx)) {
        drawnActiveHatchRows.add(item.rIdx);
        drawSoftTintRect(ctx, x + 2, ly + 2, Math.max(8, colCount * colW - 4), Math.max(8, rowH - 4), palette.accents.amber.stroke, 0.16 * Math.min(1, cp * 2));
      }
      const res = drawCrispDiagramText(
        ctx,
        item.cell,
        x + item.cIdx * colW + 8,
        ly + Math.max(6, (rowH - 17) / 2),
        cp,
        {
          color: item.rIdx === 0 ? accent.stroke : palette.textPrimary,
          fontSize: 13,
          maxWidth: Math.max(48, colW - 14),
          weight: item.rIdx === 0 ? 700 : 500,
          align: 'left',
          maxLines: 1,
        }
      );
      if (res.tip) tip = res.tip;
    });
  }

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
  const weights = [el.text ? 0.14 : 0.01, 0.86] as const;

  const titleProg = allocWeightedSlot(p, 0, weights);
  if (el.text && titleProg > 0.005) {
    const tRes = drawCrispDiagramText(ctx, el.text, x + 4, y + 4, titleProg, {
      color: accent.stroke,
      fontSize: 14,
      maxWidth: w - 12,
      weight: 700,
      maxLines: 1,
    });
    if (tRes.tip) tip = tRes.tip;
  }

  const n = stages.length;
  const gap = 34;
  const boxW = Math.max(88, Math.floor((w - gap * (n - 1)) / n));
  const boxH = Math.min(92, Math.max(60, h - topOffset - 16));
  const boxY = y + topOffset + Math.max(4, Math.floor((h - topOffset - boxH) / 2));
  const seed = stableHash(`flow_${stages.join('|')}_${x}_${y}`);
  const activeSet = new Set(el.activeIndices || []);
  const stagesProg = allocWeightedSlot(p, 1, weights);

  if (stagesProg > 0.005) {
    stages.forEach((label, idx) => {
      const stageP = allocSequentialSlot(stagesProg, idx, n);
      if (stageP <= 0.005) return;
      const bx = x + idx * (boxW + gap);
      const highlighted = activeSet.has(idx);
      const stageWeights = idx < n - 1 ? ([0.44, 0.36, 0.2] as const) : ([0.52, 0.48, 0.01] as const);

      const boxP = allocWeightedSlot(stageP, 0, stageWeights);
      if (boxP > 0.005) {
        const bTip = drawSketchFilledRect(
          ctx,
          `fl_b_${seed}_${idx}`,
          bx,
          boxY,
          boxW,
          boxH,
          boxP,
          highlighted ? accent.stroke : palette.textPrimary,
          accent.stroke,
          highlighted,
          highlighted ? 2.2 : 1.7,
          0.45,
          seed + idx,
          getCachedDrawable,
          gen
        );
        if (bTip) tip = bTip;
      }

      const txtP = allocWeightedSlot(stageP, 1, stageWeights);
      if (txtP > 0.005) {
        const labelMaxW = Math.max(48, boxW - 16);
        const estLines = label.includes('\n') || label.length * 7.2 > labelMaxW ? 2 : 1;
        const labelY = boxY + Math.max(6, (boxH - estLines * 17) * 0.5);
        const lRes = drawCrispDiagramText(ctx, label, bx + 8, labelY, txtP, {
          color: highlighted ? accent.stroke : palette.textPrimary,
          fontSize: 13,
          maxWidth: labelMaxW,
          weight: highlighted ? 700 : 600,
          align: 'center',
          maxLines: 2,
        });
        if (lRes.tip) tip = lRes.tip;
      }

      if (idx < n - 1) {
        const arrP = allocWeightedSlot(stageP, 2, stageWeights);
        if (arrP > 0.005) {
          const ax1 = bx + boxW + 4;
          const ax2 = bx + boxW + gap - 4;
          const ay = boxY + boxH / 2;
          const arr = getCachedDrawable(`fl_a_${seed}_${idx}`, () =>
            gen.line(ax1, ay, ax2, ay, { roughness: 0.9, seed: seed + 20 + idx })
          );
          const aTip = drawRoughDrawableProgressively(ctx, arr, Math.min(1, arrP / 0.78), accent.stroke, 2.2);
          if (aTip) tip = aTip;
          if (arrP > 0.78) {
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
      }
    });
  }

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
  let activeTip: InkTip | null = null;
  const rawCells = el.items && el.items.length > 0 ? el.items : ['2', '7', '11', '15'];
  const cells = rawCells.length > 8 ? [...rawCells.slice(0, 4), '...', ...rawCells.slice(-3)] : rawCells;
  const activeSet = new Set(el.activeIndices || []);
  const cellCount = cells.length;
  const hasArc = Boolean(el.activeIndices && el.activeIndices.length === 2);
  const weights = [el.text ? 0.12 : 0.01, hasArc ? 0.74 : 0.88, hasArc ? 0.14 : 0.01] as const;

  const titleProg = allocWeightedSlot(p, 0, weights);
  if (el.text && titleProg > 0.005) {
    const tRes = drawCrispDiagramText(ctx, el.text, x + 6, y + 8, titleProg, {
      color: accent.stroke,
      fontSize: 14,
      maxWidth: w - 24,
      weight: 700,
      maxLines: 1,
    });
    if (tRes.tip) activeTip = tRes.tip;
  }

  const gap = 8;
  const innerW = w - 20;
  const cellW = Math.min(84, Math.max(30, (innerW - gap * (cellCount - 1)) / cellCount));
  const totalRowW = cellCount * cellW + (cellCount - 1) * gap;
  const startX = x + Math.max(10, (w - totalRowW) / 2);
  const cellY = y + 52;
  const cellH = Math.min(54, Math.max(40, h - 80));
  const gen = getSharedRoughGenerator();

  const cellsProg = allocWeightedSlot(p, 1, weights);
  if (cellsProg > 0.005) {
    cells.forEach((rawCell, idx) => {
      const slot = allocSequentialSlot(cellsProg, idx, cellCount);
      if (slot <= 0.005) return;
      const cx = startX + idx * (cellW + gap);
      const isHighlighted = activeSet.has(idx);

      const arrowSep = rawCell.indexOf('=>');
      const eqIdx = arrowSep > 0 ? arrowSep : (rawCell.includes('=') ? rawCell.indexOf('=') : rawCell.indexOf(':'));
      const sepLen = arrowSep > 0 ? 2 : 1;
      const topHeader = eqIdx > 0 ? rawCell.slice(0, eqIdx).trim() : `[${idx}]`;
      const val = eqIdx > 0 ? rawCell.slice(eqIdx + sepLen).trim() : rawCell;
      const cellPhases = isHighlighted ? ([0.44, 0.22, 0.24, 0.1] as const) : ([0.48, 0.24, 0.28, 0.01] as const);

      const rectP = allocWeightedSlot(slot, 0, cellPhases);
      if (rectP > 0.005) {
        const bTip = drawSketchFilledRect(
          ctx,
          `arr_${Math.round(cx)}_${Math.round(cellY)}_${rawCell}`,
          cx,
          cellY,
          cellW,
          cellH,
          rectP,
          isHighlighted ? accent.stroke : palette.textPrimary,
          accent.stroke,
          isHighlighted,
          isHighlighted ? 2.2 : 1.7,
          0.45,
          stableHash(`${cx}_${rawCell}`),
          getCachedDrawable,
          gen
        );
        if (bTip) activeTip = bTip;
      }

      const hdrP = allocWeightedSlot(slot, 1, cellPhases);
      if (hdrP > 0.005) {
        const hRes = drawCrispDiagramText(
          ctx,
          topHeader,
          cx,
          cellY - 19,
          hdrP,
          {
            color: isHighlighted ? accent.stroke : palette.textSecondary,
            fontSize: 11.5,
            maxWidth: cellW,
            weight: 600,
            align: 'center',
            maxLines: 1,
          }
        );
        if (hRes.tip) activeTip = hRes.tip;
      }

      const valP = allocWeightedSlot(slot, 2, cellPhases);
      if (valP > 0.005) {
        const vRes = drawCrispDiagramText(
          ctx,
          String(val),
          cx + 4,
          cellY + Math.max(6, (cellH - 20) * 0.5),
          valP,
          {
            color: isHighlighted ? accent.stroke : palette.textPrimary,
            fontSize: isHighlighted ? 16.5 : 15,
            maxWidth: Math.max(24, cellW - 8),
            weight: 700,
            align: 'center',
            maxLines: 1,
          }
        );
        if (vRes.tip) activeTip = vRes.tip;
      }

      if (isHighlighted) {
        const ptrP = allocWeightedSlot(slot, 3, cellPhases);
        if (ptrP > 0.005) {
          const midX = cx + cellW / 2;
          const caretY = cellY + cellH + 5;
          const caret = getCachedDrawable(`arr_ptr_${Math.round(midX)}_${Math.round(caretY)}`, () =>
            gen.linearPath([[midX - 5, caretY + 8], [midX, caretY], [midX + 5, caretY + 8]], {
              roughness: 0.7,
              seed: stableHash(`ptr_${cx}`),
            })
          );
          const pTip = drawRoughDrawableProgressively(ctx, caret, ptrP, accent.stroke, 2.3);
          if (pTip) activeTip = pTip;
        }
      }
    });
  }

  const arcProg = allocWeightedSlot(p, 2, weights);
  if (hasArc && arcProg > 0.005 && el.activeIndices) {
    const [aIdx, bIdx] = [...el.activeIndices].sort((m, n) => m - n);
    if (aIdx >= 0 && bIdx < cellCount && aIdx < bIdx) {
      const ax = startX + aIdx * (cellW + gap) + cellW / 2;
      const bx = startX + bIdx * (cellW + gap) + cellW / 2;
      const arcTop = cellY - 34;
      const arcDrawable = getCachedDrawable(`arr_arc_${Math.round(ax)}_${Math.round(bx)}_${Math.round(cellY)}`, () =>
        gen.curve([[ax, cellY - 18], [(ax + bx) / 2, arcTop], [bx, cellY - 18]], {
          roughness: 0.9,
          seed: stableHash(`arc_${aIdx}_${bIdx}_${x}`),
        })
      );
      const arcTip = drawRoughDrawableProgressively(ctx, arcDrawable, arcProg, accent.stroke, 2.2);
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
  const gen = getSharedRoughGenerator();
  const seed = stableHash(`code_${x}_${y}_${w}_${h}`);
  const phases = [0.12, 0.88] as const;
  const frameProg = allocWeightedSlot(p, 0, phases);
  const codeProg = allocWeightedSlot(p, 1, phases);
  let activeTip: InkTip | null = null;

  ctx.save();
  if (frameProg > 0.35) {
    ctx.globalAlpha = easeOutCubic(Math.min(1, (frameProg - 0.35) / 0.65));
    drawRoundedRectPath(ctx, x, y, w, h, 10);
    ctx.fillStyle = palette.codeBg;
    ctx.fill();
    const dotColors = ['#EF4444', '#FBBF24', '#22C55E'];
    dotColors.forEach((dc, idx) => {
      ctx.fillStyle = dc;
      ctx.beginPath();
      ctx.arc(x + 16 + idx * 14, y + 15, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.restore();

  const frameDrawable = getCachedDrawable(`code_frm_${seed}`, () =>
    gen.rectangle(x, y, w, h, { roughness: 0.85, seed })
  );
  const frmTip = drawRoughDrawableProgressively(ctx, frameDrawable, Math.min(1, frameProg * 1.4), accent.stroke, 2.0);
  if (frmTip) activeTip = frmTip;

  const allLines = (el.text || '').split('\n');
  const activeLines = new Set(el.activeIndices || []);
  const hasSpotlight = activeLines.size > 0 && codeProg > 0.15;
  const lineH = 22;

  if (codeProg > 0.005) {
    allLines.forEach((rawLine, idx) => {
      const lineProg = allocSequentialSlot(codeProg, idx, Math.max(1, allLines.length));
      if (lineProg <= 0.005) return;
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

      const typedLine = sliceTypedText(rawLine, lineProg);
      ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = isSpotlight ? palette.codeText : palette.codeDim;
      ctx.fillText(typedLine, x + 42, ly, w - 58);
      if (lineProg < 0.99) {
        activeTip = { x: Math.min(x + w - 18, x + 42 + typedLine.length * 7.8), y: ly - 4, angle: 0 };
      }
    });
  }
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
  // Clean 94% matte erase leaving faint realistic dry-erase residue silhouette
  ctx.strokeStyle = palette.isPaper ? '#FAF7F0' : palette.sectionBg;
  ctx.globalAlpha = 0.94;
  ctx.lineWidth = Math.max(16, stepY * 1.3);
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
    tip = { x: endX, y: rowY, angle: leftToRight ? 0 : Math.PI, tool: 'eraser' };
    remaining -= segLen;
  }
  ctx.stroke();

  if (tip && p < 0.99) {
    ctx.globalAlpha = 0.08;
    ctx.strokeStyle = palette.textSecondary;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tip.x - 14, tip.y - 8);
    ctx.lineTo(tip.x + 8, tip.y + 8);
    ctx.stroke();
  }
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

  const angle = Math.atan2(y2 - y, x2 - x);
  const labelBox = measureHandwrittenText(label, 13, 84, 'print');
  const badgeW = Math.max(28, labelBox.width + 14);
  const badgeRes = drawAlignedHandwrittenText(ctx, label, cx - badgeW / 2, cy - 9, Math.min(1, p * 2.5), {
    color: palette.isPaper ? accent.stroke : '#F8FAFC',
    fontSize: 13,
    maxWidth: badgeW,
    style: 'print',
    penWidth: 1.9,
    align: 'center',
  });
  ctx.restore();

  return {
    box: { x: cx - badgeW / 2, y: cy - 12, width: badgeW, height: 24 },
    tip: badgeRes.tip || (p >= 0.99 ? null : { x: cx, y: cy, angle }),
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
  } else if (type === 'sketch') {
    const res = drawSketchPrimitive(
      ctx,
      el,
      x,
      y,
      w,
      h,
      p,
      accent.stroke,
      palette.textPrimary,
      getCachedDrawable,
      getSharedRoughGenerator(),
      stableHash
    );
    resultBox = { x, y, width: res.width, height: res.height };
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
  } else if (DIAGRAM_DRAWERS[type]) {
    const res = DIAGRAM_DRAWERS[type](ctx, el, x, y, w, h, p, accent, palette);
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
    const gen = getSharedRoughGenerator();
    const bar = getCachedDrawable(`ex_${x}_${y}_${h}`, () =>
      gen.line(x + 2, y + 6, x + 2, y + h - 10, { roughness: 0.85, seed: stableHash(`${x}_${y}`) })
    );
    const barTip = drawRoughDrawableProgressively(ctx, bar, Math.min(1, p / 0.14), accent.stroke, 3.2);
    const quoteText = (el.items && el.items.length > 0 ? el.items.join(' ') : el.text) || '';
    const quoteProg = Math.max(0, Math.min(1, (p - 0.14) / 0.86));
    const qRes = drawHandwrittenText(ctx, `"${quoteText}"`, x + 16, y + 10, quoteProg, {
      color: palette.textPrimary,
      fontSize: 16.5,
      maxWidth: w - 24,
      style: 'print',
      penWidth: 2.1,
    });
    activeTip = qRes.tip || barTip;
    resultBox = { x, y, width: Math.max(w, qRes.width + 20), height: Math.max(56, qRes.height + 20) };
  } else if (type === 'arrow') {
    const x2 = el.x2 ?? x + 120;
    const y2 = bandTop + (el.y2 ?? el.y ?? 120);
    const gen = getSharedRoughGenerator();
    const arrowDrawable = getCachedDrawable(`arrow_${x}_${y}_${x2}_${y2}`, () =>
      gen.line(x, y, x2, y2, { roughness: 1.0, seed: stableHash(`${x}_${y}_${x2}`) })
    );
    const hasLabel = Boolean(el.text);
    const lineProg = hasLabel ? Math.min(1, p / 0.62) : easeOutCubic(p);
    activeTip = drawRoughDrawableProgressively(ctx, arrowDrawable, easeOutCubic(lineProg), accent.stroke, 2.5);
    if (lineProg > 0.78) {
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
    if (el.text && p > 0.62) {
      const lRes = drawHandwrittenText(ctx, el.text, (x + x2) / 2 - 42, (y + y2) / 2 - 26, (p - 0.62) / 0.38, {
        color: accent.stroke,
        fontSize: 16,
        maxWidth: 180,
        style: chooseAnnotationInkStyle(el.text),
      });
      if (lRes.tip) activeTip = lRes.tip;
    }
  } else if (type === 'box') {
    const gen = getSharedRoughGenerator();
    const items = el.items || [];
    const phases = [0.32, el.text ? 0.24 : 0.01, items.length > 0 ? 0.44 : 0.01] as const;
    const frameP = allocWeightedSlot(p, 0, phases);
    activeTip = drawSketchFilledRect(
      ctx,
      `box_${x}_${y}_${w}_${h}`,
      x,
      y,
      w,
      h,
      frameP,
      accent.stroke,
      accent.stroke,
      false,
      2.1,
      1.0,
      stableHash(`${x}_${y}_${el.text || ''}`),
      getCachedDrawable,
      gen
    );
    const titleP = allocWeightedSlot(p, 1, phases);
    if (titleP > 0.005 && el.text) {
      const hRes = drawHandwrittenText(ctx, el.text, x + 14, y + 10, titleP, {
        color: accent.stroke,
        fontSize: 16.5,
        maxWidth: w - 28,
        style: 'print',
        penWidth: 2.3,
      });
      if (hRes.tip) activeTip = hRes.tip;
    }
    const listP = allocWeightedSlot(p, 2, phases);
    if (listP > 0.005 && items.length > 0) {
      items.forEach((item, idx) => {
        const ip = allocSequentialSlot(listP, idx, items.length);
        if (ip <= 0.005) return;
        const iRes = drawHandwrittenText(ctx, `- ${item}`, x + 16, y + 40 + idx * 28, ip, {
          color: palette.textPrimary,
          fontSize: 15,
          maxWidth: w - 32,
          style: 'print',
          penWidth: 2.0,
        });
        if (iRes.tip) activeTip = iRes.tip;
      });
    }
  } else if (type === 'callout' || type === 'highlight') {
    const text = el.text || '';
    const inkStyle = chooseAnnotationInkStyle(text);
    const dims = measureHandwrittenText(text, 19, Math.max(120, w - 24), inkStyle);
    const cardW = Math.max(w, dims.width + 26);
    const cardH = Math.max(38, dims.height + 18);
    const gen = getSharedRoughGenerator();
    const weights = [0.14, 0.16, 0.7] as const;

    const barP = allocWeightedSlot(p, 0, weights);
    const barDrawable = getCachedDrawable(`call_bar_${x}_${y}_${cardH}`, () =>
      gen.line(x + 2, y + 4, x + 2, y + cardH - 6, { roughness: 0.9, seed: stableHash(text) })
    );
    const barTip = drawRoughDrawableProgressively(ctx, barDrawable, barP, accent.stroke, 3.2);

    const hatchP = allocWeightedSlot(p, 1, weights);
    let hatchTip: InkTip | null = null;
    if (hatchP > 0.005) {
      const hatch = getCachedDrawable(`call_ht_${x}_${y}_${cardW}_${cardH}`, () =>
        gen.rectangle(x + 6, y + 3, Math.max(16, cardW - 10), Math.max(14, cardH - 6), {
          fill: accent.stroke,
          fillStyle: 'hachure',
          fillWeight: 2.2,
          hachureAngle: -35,
          hachureGap: 11,
          roughness: 0.8,
          stroke: 'none',
          strokeWidth: 0,
          seed: stableHash(`ht_${text}`),
        })
      );
      ctx.save();
      ctx.globalAlpha *= 0.13;
      hatchTip = drawRoughDrawableProgressively(ctx, hatch, hatchP, accent.stroke, 2.2);
      ctx.restore();
    }

    const txtP = allocWeightedSlot(p, 2, weights);
    const hw = drawHandwrittenText(ctx, text, x + 12, y + 9, txtP, {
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
    activeTip = hw.tip || hatchTip || barTip;
  } else {
    const bw = drawHandwrittenText(ctx, `- ${el.text || ''}`, x, y, p, {
      color: palette.textPrimary,
      fontSize: 17.5,
      maxWidth: Math.max(320, BOARD_CONTENT_WIDTH - x - 64),
      style: 'print',
      penWidth: 2.35,
    });
    resultBox = { x, y, width: bw.width, height: bw.height };
    activeTip = bw.tip;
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
  wordTimings?: VoiceWordTimingDto[],
  strictWindow = false
): number {
  const linearProg = Math.max(0, Math.min(1, (stepProg - triggerRatio) / Math.max(0.01, animSpan)));
  if (stepProg <= triggerRatio) return 0;
  if (stepProg >= 0.995) return 1;
  if (strictWindow && stepProg >= triggerRatio + animSpan) return 1;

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
  const rawCompletion = Math.min(0.985, Math.max(triggerRatio + animSpan, last.spoken + 0.05));
  if (strictWindow && rawCompletion > triggerRatio + animSpan + 0.01) {
    return linearProg;
  }
  if (last.ink < 0.999) {
    anchors.push({ spoken: Math.max(last.spoken + 0.01, rawCompletion), ink: 1 });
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
  const spriteMode = pt.tool === 'eraser' ? 'eraser' : 'marker';
  if (isPhotoHandSpriteReady(spriteMode)) {
    if (spriteMode === 'marker' && isActivelyWriting && !pt.lifted) {
      ctx.save();
      drawCursorShadowAndBead(ctx, pt, isPaper, 0.96);
      ctx.restore();
    }
    if (drawPhotoHandSpriteCursor(ctx, pt, spriteMode, isPaper, isActivelyWriting)) {
      return;
    }
  }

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
  bandTop: number,
  isActive: boolean,
  stepProg: number,
  tokens: string[],
  wordTimings: VoiceWordTimingDto[] | undefined,
  palette: Palette,
  zoneOriginX = 0,
  cursorStyle: BoardCursorStyle = 'stylus',
  isContinuousBoard = false
) {
  ctx.save();
  if (zoneOriginX !== 0) {
    ctx.translate(zoneOriginX, 0);
  }
  const slideHeight = STEP_BAND_HEIGHT - 24;
  drawSeamlessZoneMargin(
    ctx,
    idx,
    bandTop,
    slideHeight,
    BOARD_CONTENT_WIDTH,
    ZONE_GAP,
    palette.isPaper,
    isContinuousBoard
  );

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
  const schedule = computeStepElementSchedule(elements, tokens, wordTimings, resolveTriggerRatio);
  let activeDrawingTip: InkTip | null = null;
  let latestRevealedTip: InkTip | null = null;
  let lastFinishedTip: InkTip | null = null;
  let lastFinishedRatio = 0;
  let nextPending: { ratio: number; tip: InkTip } | null = null;
  const targetFinishMap = new Map<string, { prog: number; readyAt: number }>();

  const renderPass = (isOverlayPass: boolean) => {
    elements.forEach((el, elIdx) => {
      if (Boolean(el.targetId) !== isOverlayPass) return;
      const win = schedule[elIdx] || { triggerRatio: 0, animSpan: 0.2 };
      let triggerRatio = win.triggerRatio;
      const animSpan = win.animSpan;
      const elType = (el.type || '').toLowerCase();
      let localProg: number;
      if (!isActive || stepProg >= 0.995) {
        localProg = 1;
      } else {
        if (isOverlayPass && el.targetId) {
          const dep = targetFinishMap.get(el.targetId);
          if (dep && dep.prog < 0.92) {
            triggerRatio = Math.max(triggerRatio, Math.min(0.92, Math.max(stepProg + 0.01, dep.readyAt)));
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
            wordTimings,
            true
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

  // Handwritten margin takeaway note (starts only after primary strokes finish so only 1 writer works at a time)
  if (step.takeaway && stepProg > 0.92) {
    const barY = bandTop + slideHeight - 40;
    const marginProg = !isActive || stepProg >= 0.995 ? 1 : Math.min(1, (stepProg - 0.92) / 0.07);
    ctx.save();
    ctx.globalAlpha = palette.isPaper ? 0.88 : 0.92;
    const tkRes = drawHandwrittenText(ctx, `Key: ${step.takeaway}`, 52, barY, marginProg, {
      color: palette.accents.blue.stroke,
      fontSize: 15,
      maxWidth: BOARD_CONTENT_WIDTH - 130,
      style: 'print',
      penWidth: 2.0,
    });
    ctx.restore();
    if (isActive && stepProg < 0.995 && marginProg < 1 && tkRes.tip) {
      activeDrawingTip = tkRes.tip;
    }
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
  return {
    activeTip: activeFocusTip,
    isActivelyWriting: Boolean(activeDrawingTip),
  };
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

export interface BoardFrameState {
  activeTip: InkTip | null;
  isActivelyWriting: boolean;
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
): BoardFrameState {
  const palette = opts.isNightMode ? DARK_PALETTE : PAPER_PALETTE;
  ctx.save();

  renderPhysicalBoardBackdrop(ctx, width, height, {
    backdropInner: palette.backdropInner,
    backdropOuter: palette.backdropOuter,
    gridColor: palette.grid,
    pan: opts.pan,
    zoom: opts.zoom,
    isPaper: palette.isPaper,
    showReferenceGrid: !opts.continuousBoard && !opts.studioFrame,
  });

  ctx.save();
  ctx.translate(opts.pan.x, opts.pan.y);
  ctx.scale(opts.zoom, opts.zoom);

  const activeStep = opts.steps[opts.activeStepIndex];
  const prevStep = opts.activeStepIndex > 0 ? opts.steps[opts.activeStepIndex - 1] : undefined;
  const syncState = computeActiveWordState(activeStep, opts.stepProgress, opts.currentMs, opts.wordTimings);

  let frameState: BoardFrameState = { activeTip: null, isActivelyWriting: false };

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
      const res = renderSingleStepSlide(
        ctx,
        step,
        idx > 0 ? opts.steps[idx - 1] : undefined,
        idx,
        rect.y + 12,
        isActive,
        isActive ? syncState.effectiveRatio : 1,
        isActive ? syncState.tokens : [],
        isActive ? opts.wordTimings : undefined,
        palette,
        rect.x,
        opts.cursorStyle || 'stylus',
        true
      );
      if (isActive) {
        frameState = {
          activeTip: res.activeTip ? { ...res.activeTip, x: res.activeTip.x + rect.x } : null,
          isActivelyWriting: res.isActivelyWriting,
        };
      }
      ctx.restore();
    });
  } else if (opts.studioFrame && activeStep) {
    frameState = renderSingleStepSlide(
      ctx,
      activeStep,
      prevStep,
      opts.activeStepIndex,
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
      const res = renderSingleStepSlide(
        ctx,
        step,
        idx > 0 ? opts.steps[idx - 1] : undefined,
        idx,
        bandTop,
        isActive,
        prog,
        tokens,
        isActive ? opts.wordTimings : undefined,
        palette,
        0,
        opts.cursorStyle || 'stylus'
      );
      if (isActive) frameState = res;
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
  return frameState;
}
