import { getStroke } from 'perfect-freehand';
import rough from 'roughjs';
import type { Drawable } from 'roughjs/bin/core';
import { futural } from 'hersheytext/hersheytext.min.json';
import { drawEnterpriseTextBlock, isEnterpriseBoardStyle } from './boardRenderStyle';
import {
  EMS_FELIX_GLYPHS,
  EMS_READABILITY_ITALIC_GLYPHS,
  type EmsGlyphData,
} from './emsInkFonts';

export type HandwritingFontStyle = 'print' | 'cursive';

export interface InkPoint {
  x: number;
  y: number;
  p: number;
  /** Cumulative curvature-weighted kinematic time from segment start. */
  t: number;
}

export interface InkSegment {
  points: InkPoint[];
  cumStart: number;
  length: number;
  cumTimeStart: number;
  timeSpan: number;
  wordIndex: number;
  fullPath2D: Path2D | null;
}

export interface HandwrittenWordSpan {
  wordIndex: number;
  text: string;
  tStart: number;
  tEnd: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HandwrittenLayout {
  width: number;
  height: number;
  lineHeight: number;
  segments: InkSegment[];
  words: HandwrittenWordSpan[];
  totalLength: number;
  totalTime: number;
}

export interface InkTip {
  x: number;
  y: number;
  angle?: number;
  lifted?: boolean;
  tool?: 'marker' | 'eraser';
}

/**
 * Smoothly interpolates pen/hand travel between two stroke endpoints with a gentle
 * vertical lift arc so the nib glides across whitespace instead of teleporting.
 */
export function computePenTravelTip(from: InkTip, to: InkTip, ratio: number): InkTip {
  const r = clamp(ratio, 0, 1);
  const eased = r < 0.5 ? 4 * r * r * r : 1 - Math.pow(-2 * r + 2, 3) / 2;
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const liftOffset = -Math.sin(eased * Math.PI) * Math.min(26, dist * 0.14);
  const a0 = from.angle ?? 0;
  const a1 = to.angle ?? 0;
  let diff = a1 - a0;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased + liftOffset,
    angle: a0 + diff * eased,
    lifted: r > 0.02 && r < 0.98,
  };
}

export interface DrawHandwritingResult {
  width: number;
  height: number;
  tip: InkTip | null;
}

interface HersheyGlyph {
  d?: string;
  o?: number;
}

interface HersheyFontJson {
  chars: HersheyGlyph[];
}

const FONT_MAP: Record<HandwritingFontStyle, Record<string, EmsGlyphData>> = {
  print: EMS_READABILITY_ITALIC_GLYPHS,
  cursive: EMS_FELIX_GLYPHS,
};

const FALLBACK_HERSHEY = futural as HersheyFontJson;

const LAYOUT_CACHE = new Map<string, HandwrittenLayout>();
const MAX_LAYOUT_CACHE = 960;
const ROUGH_GEN = rough.generator({ options: { roughness: 1.25, bowing: 1.15, disableMultiStroke: false } });
const ENTERPRISE_GEN = rough.generator({ options: { roughness: 0, bowing: 0, disableMultiStroke: true } });

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeInkText(raw: string): string {
  return raw
    .replace(/\u2194/g, '<->')
    .replace(/\u2192|\u27F6/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u03A3/g, 'Sum ')
    .replace(/\u03C1/g, 'rho ')
    .replace(/\u03B8/g, 'theta ')
    .replace(/\u03B1/g, 'alpha ')
    .replace(/\u03BB/g, 'lambda ')
    .replace(/\u22C5/g, '\u00B7')
    .replace(/\u2208/g, ' in ')
    .replace(/\u221E/g, 'inf')
    .replace(/\u2248/g, '~')
    .replace(/[\u2010-\u2012\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u2026/g, '...')
    .replace(/\u2713|\u2714/g, 'v')
    .replace(/[\u202F\u00A0]/g, ' ')
    .replace(/[^\x20-\x7E\n\u00B0\u00B1\u00B2\u00B3\u00B7\u00B9\u00D7\u00F7\u2013\u2014]/g, ' ');
}

function seededNoise(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

interface GlyphMetrics {
  polylines: { x: number; y: number }[][];
  minX: number;
  maxX: number;
  advance: number;
  usesNativeBearings: boolean;
}

function parseHersheyPolylines(d: string | undefined): { x: number; y: number }[][] {
  if (!d) return [];
  const subpaths: { x: number; y: number }[][] = [];
  const chunks = d.split('M').slice(1);
  for (const chunk of chunks) {
    const cleaned = chunk.replace('L', ' ');
    const nums = cleaned.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 2) continue;
    const poly: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      poly.push({ x: parseFloat(nums[i]), y: parseFloat(nums[i + 1]) });
    }
    if (poly.length > 0) subpaths.push(poly);
  }
  return subpaths;
}

function unpackFlatPolylines(flatList: number[][]): { x: number; y: number }[][] {
  return flatList.map((flat) => {
    const poly: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      poly.push({ x: flat[i], y: flat[i + 1] });
    }
    return poly;
  });
}

function measurePolyXSpan(polylines: { x: number; y: number }[][]): { minX: number; maxX: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const poly of polylines) {
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
    }
  }
  return { minX, maxX };
}

function getGlyphMetrics(font: Record<string, EmsGlyphData>, ch: string): GlyphMetrics {
  const ems = font[ch];
  if (ems) {
    if (ems.p.length === 0) {
      return { polylines: [], minX: 0, maxX: 0, advance: ems.a, usesNativeBearings: true };
    }
    const polylines = unpackFlatPolylines(ems.p);
    const { minX, maxX } = measurePolyXSpan(polylines);
    return {
      polylines,
      minX: Number.isFinite(minX) ? minX : 0,
      maxX: Number.isFinite(maxX) ? maxX : ems.a,
      advance: ems.a,
      usesNativeBearings: true,
    };
  }

  const code = ch.charCodeAt(0);
  const glyph = code >= 33 && code <= 126 ? FALLBACK_HERSHEY.chars[code - 33] : undefined;
  if (!glyph) {
    return { polylines: [], minX: 0, maxX: 0, advance: font[' ']?.a ?? 11.5, usesNativeBearings: true };
  }
  const polylines = parseHersheyPolylines(glyph.d);
  const { minX, maxX } = measurePolyXSpan(polylines);
  if (!Number.isFinite(minX)) {
    const adv = Math.max(8, (glyph.o ?? 8) * 1.35);
    return { polylines: [], minX: 0, maxX: adv, advance: adv, usesNativeBearings: false };
  }
  const span = maxX - minX;
  const advance = Math.max(span + 4.2, (glyph.o ?? 8) * 1.25);
  return { polylines, minX, maxX: span + 1.2, advance, usesNativeBearings: false };
}

/**
 * Applies two corner-preserving Chaikin subdivision passes so rounded glyphs lose
 * polygonal facets while sharp deliberate vertices (V, L, E, brackets) stay crisp.
 */
function smoothPolylineChaikin(pts: { x: number; y: number }[], passes = 2): { x: number; y: number }[] {
  // Collapse near-duplicate knots before tangent checks so micro-segments don't distort angles
  let cur: { x: number; y: number }[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = cur[cur.length - 1];
    if (i === pts.length - 1 || Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= 0.15) {
      cur.push(pts[i]);
    }
  }
  for (let pass = 0; pass < passes; pass++) {
    if (cur.length < 3) break;
    const isSharp = new Array<boolean>(cur.length).fill(false);
    isSharp[0] = true;
    isSharp[cur.length - 1] = true;

    for (let i = 1; i < cur.length - 1; i++) {
      const ax = cur[i].x - cur[i - 1].x;
      const ay = cur[i].y - cur[i - 1].y;
      const bx = cur[i + 1].x - cur[i].x;
      const by = cur[i + 1].y - cur[i].y;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la < 1e-4 || lb < 1e-4) {
        isSharp[i] = true;
        continue;
      }
      const dot = (ax * bx + ay * by) / (la * lb);
      // Preserve intentional vertices (~>70 deg turn) so capitals and symbols never mush
      if (dot < 0.34) isSharp[i] = true;
    }

    const next: { x: number; y: number }[] = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i];
      const b = cur[i + 1];
      if (!isSharp[i]) {
        next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      }
      if (!isSharp[i + 1]) {
        next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
      } else {
        next.push(b);
      }
    }

    const deduped: { x: number; y: number }[] = [next[0]];
    for (let i = 1; i < next.length; i++) {
      const prev = deduped[deduped.length - 1];
      if (Math.hypot(next[i].x - prev.x, next[i].y - prev.y) >= 0.08) {
        deduped.push(next[i]);
      }
    }
    cur = deduped;
  }
  return cur;
}

function densifyAndPressurePolyline(pts: { x: number; y: number }[]): InkPoint[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) {
    return [
      { x: pts[0].x, y: pts[0].y, p: 0.65, t: 0 },
      { x: pts[0].x + 0.6, y: pts[0].y + 0.4, p: 0.45, t: 0.8 },
    ];
  }

  const smoothed = smoothPolylineChaikin(pts, 2);
  const dense: { x: number; y: number; uy: number; turn: number; stepCost: number }[] = [
    { x: smoothed[0].x, y: smoothed[0].y, uy: 0, turn: 0.35, stepCost: 0 },
  ];
  let prevUx = 1;
  let prevUy = 0;

  for (let i = 1; i < smoothed.length; i++) {
    const a = smoothed[i - 1];
    const b = smoothed[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const ux = dist > 1e-4 ? dx / dist : prevUx;
    const uy = dist > 1e-4 ? dy / dist : 0;
    const turn = i > 1 ? Math.max(0, 1 - (prevUx * ux + prevUy * uy)) : 0;
    // Slow pen smoothly through sharp turns/tight loops (~up to 1.85x dwell), glide fast along straight strokes
    const curvatureSlowdown = 1 + 0.85 * Math.min(1.2, turn);
    const steps = Math.max(1, Math.ceil(dist / 1.8));
    const perStepDist = dist / steps;
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      dense.push({
        x: a.x + dx * frac,
        y: a.y + dy * frac,
        uy,
        turn: s === 1 ? turn : 0,
        stepCost: perStepDist * (s === 1 ? curvatureSlowdown : 1 + 0.35 * Math.min(1.2, turn)),
      });
    }
    if (dist > 1e-4) {
      prevUx = ux;
      prevUy = uy;
    }
  }
  if (dense.length > 1) {
    dense[0].uy = dense[1].uy;
  }

  const n = dense.length;
  let pressures = dense.map((pt, idx) => {
    const ratio = n <= 1 ? 0.5 : idx / (n - 1);
    const bell = Math.pow(Math.sin(Math.PI * clamp(ratio, 0.05, 0.95)), 0.62);
    // Downstrokes carry fuller felt-chisel pressure; sharp corners & endpoints pool ink slightly darker
    const directional = pt.uy >= 0 ? pt.uy * 0.24 : pt.uy * 0.16;
    const endPool = idx <= 1 || idx >= n - 2 ? 0.08 : 0;
    const cornerPool = pt.turn > 0.35 ? Math.min(0.08, pt.turn * 0.07) : 0;
    return clamp(0.42 + 0.35 * bell + directional + endPool + cornerPool, 0.28, 0.96);
  });

  // Two light moving-average passes keep nib weight transitions fluid along curves
  for (let pass = 0; pass < 2 && pressures.length >= 3; pass++) {
    const filtered = new Array<number>(pressures.length);
    filtered[0] = pressures[0];
    filtered[pressures.length - 1] = pressures[pressures.length - 1];
    for (let i = 1; i < pressures.length - 1; i++) {
      filtered[i] = 0.25 * pressures[i - 1] + 0.5 * pressures[i] + 0.25 * pressures[i + 1];
    }
    pressures = filtered;
  }

  let runningT = 0;
  return dense.map((pt, idx) => {
    runningT += pt.stepCost;
    return { x: pt.x, y: pt.y, p: pressures[idx], t: runningT };
  });
}

/**
 * Returns non-zero dot center & radius when a short closed glyph segment (':', '.', 'i' dot)
 * is too small for perfect-freehand taper without collapsing to sub-pixel area.
 */
export function resolveCompactInkDot(
  rawPoints: number[][],
  penWidth: number,
  fontSize: number
): { cx: number; cy: number; r: number } | null {
  if (rawPoints.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of rawPoints) {
    if (pt[0] < minX) minX = pt[0];
    if (pt[0] > maxX) maxX = pt[0];
    if (pt[1] < minY) minY = pt[1];
    if (pt[1] > maxY) maxY = pt[1];
  }
  const maxSpan = Math.max(maxX - minX, maxY - minY);
  const dotThreshold = Math.max(3.2, fontSize * 0.16);
  if (maxSpan > dotThreshold || rawPoints.length > 24) return null;
  return {
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    r: Math.max(0.95, penWidth * 0.72, fontSize * 0.052),
  };
}

/** Generates tapered perfect-freehand stroke polygon while keeping short strokes (apostrophes, quotes) untapered. */
export function buildInkStrokeOutline(rawPoints: number[][], penWidth: number, fontSize: number): number[][] {
  let strokeLen = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    strokeLen += Math.hypot(rawPoints[i][0] - rawPoints[i - 1][0], rawPoints[i][1] - rawPoints[i - 1][1]);
  }
  const allowTaper = strokeLen >= Math.max(10, penWidth * 5.5);
  return getStroke(rawPoints, {
    size: penWidth,
    thinning: 0.24,
    smoothing: 0.65,
    // Keep streamline low so Chaikin-smoothed small glyphs retain crisp crossbars ('t', 'f', 'E') and vertices
    streamline: 0.18,
    simulatePressure: false,
    start: { cap: true, taper: allowTaper ? Math.max(0.45, fontSize * 0.03) : 0 },
    end: { cap: true, taper: allowTaper ? Math.max(0.65, fontSize * 0.045) : 0 },
  });
}

function buildInkPath2D(rawPoints: number[][], penWidth: number, fontSize: number): Path2D | null {
  if (rawPoints.length < 2) return null;
  const compactDot = resolveCompactInkDot(rawPoints, penWidth, fontSize);
  if (compactDot && typeof Path2D !== 'undefined') {
    const p = new Path2D();
    p.arc(compactDot.cx, compactDot.cy, compactDot.r, 0, Math.PI * 2);
    return p;
  }
  return buildPolygonPath2D(buildInkStrokeOutline(rawPoints, penWidth, fontSize));
}

function buildPolygonPath2D(outline: number[][]): Path2D | null {
  if (outline.length === 0 || typeof Path2D === 'undefined') return null;
  const parts: string[] = [`M ${outline[0][0].toFixed(2)} ${outline[0][1].toFixed(2)} Q`];
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    parts.push(`${x0.toFixed(2)} ${y0.toFixed(2)} ${((x0 + x1) / 2).toFixed(2)} ${((y0 + y1) / 2).toFixed(2)}`);
  }
  parts.push('Z');
  return new Path2D(parts.join(' '));
}

function polylineLength(pts: InkPoint[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return Math.max(0.5, total);
}

/** Proportional fine-nib pen stroke width so small 12-16px ink stays crisp instead of blobbing. */
export function defaultPenWidth(fontSize: number): number {
  return Math.max(1.15, Math.min(2.6, fontSize * 0.088));
}

/**
 * Compiles arbitrary text into cached centerline handwritten pen trajectories positioned
 * in local coordinates starting near (0, 0), wrapped cleanly inside maxWidth.
 */
export function buildHandwrittenLayout(
  rawText: string,
  fontSize = 20,
  maxWidth = 680,
  style: HandwritingFontStyle = 'print',
  penWidth = defaultPenWidth(fontSize)
): HandwrittenLayout {
  const clean = normalizeInkText(rawText || '').trim();
  const key = `${style}|${fontSize}|${Math.round(maxWidth)}|${penWidth.toFixed(1)}|${clean}`;
  const hit = LAYOUT_CACHE.get(key);
  if (hit) return hit;

  const font = FONT_MAP[style] || FONT_MAP.print;
  const scale = fontSize / 21;
  const lineHeight = Math.round(fontSize * 1.48);

  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    let currentW = measureWordWidth(font, current, scale);
    const spaceW = getGlyphMetrics(font, ' ').advance * scale;
    for (let i = 1; i < words.length; i++) {
      const wW = measureWordWidth(font, words[i], scale);
      if (currentW + spaceW + wW <= maxWidth) {
        current += ' ' + words[i];
        currentW += spaceW + wW;
      } else {
        lines.push(current);
        current = words[i];
        currentW = wW;
      }
    }
    lines.push(current);
  }

  const segments: InkSegment[] = [];
  const words: HandwrittenWordSpan[] = [];
  let maxMeasuredW = 0;
  let runningLen = 0;
  let runningTime = 0;
  let pendingPause = 0;
  let lastTip: { x: number; y: number } | null = null;
  let charCounter = 0;
  let wordIdx = 0;

  lines.forEach((line, lineIdx) => {
    const firstMetrics = line.length > 0 ? getGlyphMetrics(font, line[0]) : null;
    const leftPad = firstMetrics && firstMetrics.usesNativeBearings && firstMetrics.minX < 0
      ? (-firstMetrics.minX + 0.6) * scale
      : 0;
    let cursorX = leftPad;
    let maxRightEdge = cursorX;
    const baselineOffsetY = lineIdx * lineHeight;
    let curWordText = '';
    let curWordStart = runningTime;
    let curWordHasInk = false;
    let wMinX = Infinity;
    let wMinY = Infinity;
    let wMaxX = -Infinity;
    let wMaxY = -Infinity;

    const flushWord = () => {
      if (curWordHasInk && curWordText) {
        const pad = Math.max(1.5, penWidth * 0.55);
        const safeMinX = Number.isFinite(wMinX) ? wMinX - pad : Math.max(0, cursorX - fontSize);
        const safeMinY = Number.isFinite(wMinY) ? wMinY - pad : baselineOffsetY;
        const safeMaxX = Number.isFinite(wMaxX) ? wMaxX + pad : cursorX;
        const safeMaxY = Number.isFinite(wMaxY) ? wMaxY + pad : baselineOffsetY + fontSize;
        words.push({
          wordIndex: wordIdx,
          text: curWordText,
          tStart: curWordStart,
          tEnd: Math.max(curWordStart + 0.1, runningTime),
          x: safeMinX,
          y: safeMinY,
          width: Math.max(6, safeMaxX - safeMinX),
          height: Math.max(fontSize * 0.75, safeMaxY - safeMinY),
        });
        wordIdx++;
      }
      curWordText = '';
      curWordHasInk = false;
      wMinX = Infinity;
      wMinY = Infinity;
      wMaxX = -Infinity;
      wMaxY = -Infinity;
    };

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === ' ') {
        flushWord();
        pendingPause += fontSize * 0.58;
        cursorX += getGlyphMetrics(font, ch).advance * scale;
        maxRightEdge = Math.max(maxRightEdge, cursorX);
        continue;
      }

      if (!curWordHasInk) {
        curWordStart = runningTime + pendingPause;
      }
      curWordText += ch;

      const glyph = getGlyphMetrics(font, ch);
      const jitterSeed = charCounter++ * 37 + ch.charCodeAt(0);
      // Smooth multi-word baseline drift + subtle per-letter organic variation
      const wave =
        Math.sin(cursorX * 0.024 + lineIdx * 2.1) * (fontSize * 0.032) +
        Math.cos(cursorX * 0.009 + clean.length * 0.3) * (fontSize * 0.02);
      const yDrift = wave + (seededNoise(jitterSeed) - 0.5) * Math.max(0.5, fontSize * 0.036);
      const microScale = 1 + (seededNoise(jitterSeed + 3) - 0.5) * 0.045;
      const microTilt = (seededNoise(jitterSeed + 7) - 0.5) * 0.048;

      for (const poly of glyph.polylines) {
        const transformed = poly.map((pt) => {
          const lx = glyph.usesNativeBearings ? pt.x : pt.x - glyph.minX + 1.2;
          const ly = 21 - (21 - pt.y) * microScale;
          const tiltedX = lx + (13 - ly) * microTilt;
          return {
            x: cursorX + tiltedX * scale,
            y: baselineOffsetY + ly * scale + yDrift,
          };
        });
        const points = densifyAndPressurePolyline(transformed);
        const length = polylineLength(points);
        const timeSpan = Math.max(0.5, points[points.length - 1]?.t ?? length);
        const firstPt = points[0];
        const airJump = lastTip && firstPt ? Math.hypot(firstPt.x - lastTip.x, firstPt.y - lastTip.y) : 0;
        const liftPause = lastTip ? Math.min(fontSize * 0.9, 1.4 + airJump * 0.12) : 0;
        runningTime += pendingPause + liftPause;
        pendingPause = 0;

        const rawPts = points.map((p) => [p.x, p.y, p.p]);
        for (const p of points) {
          if (p.x < wMinX) wMinX = p.x;
          if (p.y < wMinY) wMinY = p.y;
          if (p.x > wMaxX) wMaxX = p.x;
          if (p.y > wMaxY) wMaxY = p.y;
        }
        segments.push({
          points,
          cumStart: runningLen,
          length,
          cumTimeStart: runningTime,
          timeSpan,
          wordIndex: wordIdx,
          fullPath2D: buildInkPath2D(rawPts, penWidth, fontSize),
        });
        curWordHasInk = true;
        runningLen += length;
        runningTime += timeSpan;
        lastTip = points[points.length - 1] ?? lastTip;
      }

      if (ch === ',' || ch === ';' || ch === ':') {
        pendingPause += fontSize * 0.45;
      } else if (ch === '.' || ch === '!' || ch === '?') {
        pendingPause += fontSize * 0.72;
      }

      if (glyph.polylines.length > 0) {
        maxRightEdge = Math.max(maxRightEdge, cursorX + glyph.maxX * scale);
      }
      cursorX += glyph.advance * scale;
      maxRightEdge = Math.max(maxRightEdge, cursorX);
    }

    flushWord();
    pendingPause += fontSize * 0.85;
    maxMeasuredW = Math.max(maxMeasuredW, maxRightEdge);
  });

  const layout: HandwrittenLayout = {
    width: Math.max(18, Math.ceil(maxMeasuredW)),
    height: Math.max(lineHeight, lines.length * lineHeight),
    lineHeight,
    segments,
    words,
    totalLength: Math.max(1, runningLen),
    totalTime: Math.max(1, runningTime),
  };

  if (LAYOUT_CACHE.size >= MAX_LAYOUT_CACHE) {
    const firstKey = LAYOUT_CACHE.keys().next().value;
    if (firstKey) LAYOUT_CACHE.delete(firstKey);
  }
  LAYOUT_CACHE.set(key, layout);
  return layout;
}

function measureWordWidth(font: Record<string, EmsGlyphData>, word: string, scale: number): number {
  let w = 0;
  for (let i = 0; i < word.length; i++) {
    w += getGlyphMetrics(font, word[i]).advance * scale;
  }
  return w;
}

/** Measures rendered width & height of handwritten text cleanly without drawing it. */
export function measureHandwrittenText(
  text: string,
  fontSize = 20,
  maxWidth = 680,
  style: HandwritingFontStyle = 'print'
): { width: number; height: number } {
  const layout = buildHandwrittenLayout(text, fontSize, maxWidth, style);
  return { width: layout.width, height: layout.height };
}

/**
 * Resolves the largest legible font size (stepping down cleanly to `minFontSize`) so
 * multi-line handwritten ink fits inside an allocated vertical height budget without overflowing.
 */
export function fitHandwrittenTextToHeight(
  text: string,
  maxWidth: number,
  maxHeight: number | undefined,
  baseFontSize = 20,
  style: HandwritingFontStyle = 'print',
  minFontSize = 14
): { fontSize: number; width: number; height: number } {
  const safeW = Math.max(80, maxWidth);
  const baseDims = measureHandwrittenText(text, baseFontSize, safeW, style);
  if (typeof maxHeight !== 'number' || !Number.isFinite(maxHeight) || maxHeight <= 0 || baseDims.height <= maxHeight + 2) {
    return { fontSize: baseFontSize, width: baseDims.width, height: baseDims.height };
  }
  let best = { fontSize: baseFontSize, width: baseDims.width, height: baseDims.height };
  for (let fs = baseFontSize - 1.5; fs >= minFontSize - 0.01; fs -= 1.5) {
    const candidateFs = Math.max(minFontSize, Math.round(fs * 2) / 2);
    const dims = measureHandwrittenText(text, candidateFs, safeW, style);
    best = { fontSize: candidateFs, width: dims.width, height: dims.height };
    if (dims.height <= maxHeight + 2 || candidateFs <= minFontSize) {
      break;
    }
  }
  return best;
}

/**
 * Resolves the local pixel bounding box of a single word or contiguous phrase inside a
 * handwritten layout so pen circles and underlines snap tightly onto specific tokens.
 */
export function findTokenBoxInLayout(
  layout: HandwrittenLayout,
  token: string
): { x: number; y: number; width: number; height: number } | null {
  const target = normalizeInkText(token || '').trim().toLowerCase();
  if (!target || layout.words.length === 0) return null;

  const stripEdges = (s: string) => s.replace(/^[(,;:"']+|[,;:"')]+$/g, '');
  const normTarget = stripEdges(target);

  for (const w of layout.words) {
    const wl = w.text.toLowerCase();
    const ws = stripEdges(wl);
    if (wl === target || ws === target || (normTarget && ws === normTarget)) {
      return { x: w.x, y: w.y, width: w.width, height: w.height };
    }
  }

  for (let start = 0; start < layout.words.length; start++) {
    let joined = '';
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let end = start; end < Math.min(layout.words.length, start + 5); end++) {
      const w = layout.words[end];
      joined = joined ? `${joined} ${w.text.toLowerCase()}` : w.text.toLowerCase();
      minX = Math.min(minX, w.x);
      minY = Math.min(minY, w.y);
      maxX = Math.max(maxX, w.x + w.width);
      maxY = Math.max(maxY, w.y + w.height);
      if (joined.includes(target) || (normTarget && stripEdges(joined).includes(normTarget))) {
        return { x: minX, y: minY, width: Math.max(6, maxX - minX), height: Math.max(12, maxY - minY) };
      }
    }
  }

  return null;
}

/**
 * Progressively paints centerline single-stroke handwriting with tapered felt-tip pressure ink
 * and returns the rendered bounding dimensions plus exact current nib coordinates.
 */
export function drawHandwrittenText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  progress: number,
  opts: {
    color: string;
    fontSize?: number;
    maxWidth?: number;
    style?: HandwritingFontStyle;
    penWidth?: number;
    normalizedTimeOverride?: number;
  }
): DrawHandwritingResult {
  if (isEnterpriseBoardStyle()) {
    return drawEnterpriseTextBlock(ctx, text, x, y, opts.normalizedTimeOverride ?? progress, {
      color: opts.color,
      fontSize: opts.fontSize,
      maxWidth: opts.maxWidth,
      weight: (opts.fontSize ?? 20) >= 22 ? 600 : 500,
    });
  }
  const fontSize = opts.fontSize ?? 20;
  const maxWidth = opts.maxWidth ?? 680;
  const style = opts.style ?? 'print';
  const penWidth = opts.penWidth ?? defaultPenWidth(fontSize);
  const layout = buildHandwrittenLayout(text, fontSize, maxWidth, style, penWidth);
  const clamped = clamp(opts.normalizedTimeOverride ?? progress, 0, 1);

  if (clamped <= 0.005 || layout.segments.length === 0) {
    return { width: layout.width, height: layout.height, tip: null };
  }

  // Advance by curvature + inter-word pause time rather than robotic linear distance
  const targetTime = layout.totalTime * clamped;
  let activeTip: InkTip | null = null;

  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = opts.color;

  for (const seg of layout.segments) {
    if (seg.cumTimeStart >= targetTime) break;

    const endTime = seg.cumTimeStart + seg.timeSpan;
    if (endTime <= targetTime && seg.fullPath2D) {
      ctx.fill(seg.fullPath2D);
      const lastPt = seg.points[seg.points.length - 1];
      const prevPt = seg.points[seg.points.length - 2] ?? lastPt;
      const angle = Math.atan2(lastPt.y - prevPt.y, lastPt.x - prevPt.x);
      activeTip = { x: x + lastPt.x, y: y + lastPt.y, angle };
      continue;
    }

    // Slice partial active segment smoothly using curvature-weighted point timestamps
    const localTargetT = Math.max(0.05, targetTime - seg.cumTimeStart);
    const partial: number[][] = [];
    for (let i = 0; i < seg.points.length; i++) {
      const cur = seg.points[i];
      if (i === 0) {
        partial.push([cur.x, cur.y, cur.p]);
        continue;
      }
      const prev = seg.points[i - 1];
      if (cur.t <= localTargetT) {
        partial.push([cur.x, cur.y, cur.p]);
        const angle = Math.atan2(cur.y - prev.y, cur.x - prev.x);
        activeTip = { x: x + cur.x, y: y + cur.y, angle };
      } else {
        const dt = cur.t - prev.t;
        const frac = dt > 1e-4 ? clamp((localTargetT - prev.t) / dt, 0, 1) : 1;
        const ix = prev.x + (cur.x - prev.x) * frac;
        const iy = prev.y + (cur.y - prev.y) * frac;
        partial.push([ix, iy, prev.p + (cur.p - prev.p) * frac]);
        const angle = Math.atan2(cur.y - prev.y, cur.x - prev.x);
        activeTip = { x: x + ix, y: y + iy, angle };
        break;
      }
    }

    if (partial.length >= 2) {
      const path2d = buildInkPath2D(partial, penWidth, fontSize);
      if (path2d) ctx.fill(path2d);
    }
    break;
  }

  ctx.restore();
  return {
    width: layout.width,
    height: layout.height,
    tip: clamped >= 0.99 ? null : activeTip,
  };
}

/**
 * Renders handwritten ink aligned horizontally inside `maxWidth` (left, center, or right)
 * using the cached glyph layout dimensions.
 */
export function drawAlignedHandwrittenText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  progress: number,
  opts: {
    color: string;
    fontSize?: number;
    maxWidth?: number;
    style?: HandwritingFontStyle;
    penWidth?: number;
    align?: 'left' | 'center' | 'right';
    normalizedTimeOverride?: number;
  }
): DrawHandwritingResult {
  if (isEnterpriseBoardStyle()) {
    return drawEnterpriseTextBlock(ctx, text, x, y, opts.normalizedTimeOverride ?? progress, {
      color: opts.color,
      fontSize: opts.fontSize,
      maxWidth: opts.maxWidth,
      align: opts.align,
      weight: (opts.fontSize ?? 20) >= 22 ? 600 : 500,
    });
  }
  const fontSize = opts.fontSize ?? 20;
  const maxWidth = opts.maxWidth ?? 680;
  const style = opts.style ?? 'print';
  const penWidth = opts.penWidth ?? defaultPenWidth(fontSize);
  const layout = buildHandwrittenLayout(text, fontSize, maxWidth, style, penWidth);
  const offsetX =
    opts.align === 'center'
      ? Math.max(0, (maxWidth - layout.width) * 0.5)
      : opts.align === 'right'
        ? Math.max(0, maxWidth - layout.width)
        : 0;
  return drawHandwrittenText(ctx, text, x + offsetX, y, progress, {
    ...opts,
    fontSize,
    maxWidth,
    style,
    penWidth,
  });
}

interface FlattenedRoughOp {
  pts: { x: number; y: number }[];
  cumStart: number;
  length: number;
}

const ROUGH_POLY_CACHE = new WeakMap<Drawable, { polylines: FlattenedRoughOp[]; totalLength: number }>();

function sampleCubicBezier(
  x0: number, y0: number, cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number,
  out: { x: number; y: number }[]
) {
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    out.push({
      x: mt * mt * mt * x0 + 3 * mt * mt * t * cp1x + 3 * mt * t * t * cp2x + t * t * t * x,
      y: mt * mt * mt * y0 + 3 * mt * mt * t * cp1y + 3 * mt * t * t * cp2y + t * t * t * y,
    });
  }
}

function extractRoughPolylines(drawable: Drawable): { polylines: FlattenedRoughOp[]; totalLength: number } {
  const cached = ROUGH_POLY_CACHE.get(drawable);
  if (cached) return cached;

  const polylines: FlattenedRoughOp[] = [];
  let running = 0;

  for (const set of drawable.sets) {
    if (set.type === 'fillPath') continue;
    let cur: { x: number; y: number }[] = [];
    for (const op of set.ops) {
      const d = op.data;
      if (op.op === 'move') {
        if (cur.length >= 2) {
          const len = polylineLengthPoints(cur);
          polylines.push({ pts: cur, cumStart: running, length: len });
          running += len;
        }
        cur = [{ x: d[0], y: d[1] }];
      } else if (op.op === 'lineTo') {
        cur.push({ x: d[0], y: d[1] });
      } else if (op.op === 'bcurveTo' && cur.length > 0) {
        const last = cur[cur.length - 1];
        sampleCubicBezier(last.x, last.y, d[0], d[1], d[2], d[3], d[4], d[5], cur);
      }
    }
    if (cur.length >= 2) {
      const len = polylineLengthPoints(cur);
      polylines.push({ pts: cur, cumStart: running, length: len });
      running += len;
    }
  }

  const packed = { polylines, totalLength: Math.max(1, running) };
  ROUGH_POLY_CACHE.set(drawable, packed);
  return packed;
}

function polylineLengthPoints(pts: { x: number; y: number }[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return Math.max(0.5, len);
}

/**
 * Renders any Rough.js drawable progressively stroke-by-stroke onto a Canvas 2D context
 * and returns the active nib point while sketching.
 */
export function drawRoughDrawableProgressively(
  ctx: CanvasRenderingContext2D,
  drawable: Drawable,
  progress: number,
  color: string,
  strokeWidth = 2.2
): InkTip | null {
  const clamped = clamp(progress, 0, 1);
  if (clamped <= 0.005) return null;

  const { polylines, totalLength } = extractRoughPolylines(drawable);
  const targetLen = totalLength * clamped;
  let tip: InkTip | null = null;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const poly of polylines) {
    if (poly.cumStart >= targetLen) break;
    ctx.beginPath();
    ctx.moveTo(poly.pts[0].x, poly.pts[0].y);

    if (poly.cumStart + poly.length <= targetLen) {
      for (let i = 1; i < poly.pts.length; i++) {
        ctx.lineTo(poly.pts[i].x, poly.pts[i].y);
      }
      ctx.stroke();
      const last = poly.pts[poly.pts.length - 1];
      const prev = poly.pts[poly.pts.length - 2] ?? last;
      tip = { x: last.x, y: last.y, angle: Math.atan2(last.y - prev.y, last.x - prev.x) };
      continue;
    }

    const remaining = Math.max(0.2, targetLen - poly.cumStart);
    let walked = 0;
    for (let i = 1; i < poly.pts.length; i++) {
      const a = poly.pts[i - 1];
      const b = poly.pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      if (walked + seg <= remaining) {
        ctx.lineTo(b.x, b.y);
        walked += seg;
        tip = { x: b.x, y: b.y, angle };
      } else {
        const frac = seg > 0 ? clamp((remaining - walked) / seg, 0, 1) : 1;
        const ix = a.x + (b.x - a.x) * frac;
        const iy = a.y + (b.y - a.y) * frac;
        ctx.lineTo(ix, iy);
        tip = { x: ix, y: iy, angle };
        break;
      }
    }
    ctx.stroke();
    break;
  }

  if (tip && clamped < 0.99) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, Math.max(1.3, strokeWidth * 0.72), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return clamped >= 0.99 ? null : tip;
}

export function getSharedRoughGenerator() {
  return isEnterpriseBoardStyle() ? ENTERPRISE_GEN : ROUGH_GEN;
}
