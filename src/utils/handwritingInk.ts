import { getStroke } from 'perfect-freehand';
import rough from 'roughjs';
import type { Drawable } from 'roughjs/bin/core';
import { futural, scripts } from 'hersheytext/hersheytext.min.json';

export type HandwritingFontStyle = 'print' | 'cursive';

export interface InkPoint {
  x: number;
  y: number;
  p: number;
}

export interface InkSegment {
  points: InkPoint[];
  cumStart: number;
  length: number;
  fullPath2D: Path2D | null;
}

export interface HandwrittenLayout {
  width: number;
  height: number;
  lineHeight: number;
  segments: InkSegment[];
  totalLength: number;
}

export interface DrawHandwritingResult {
  width: number;
  height: number;
  tip: { x: number; y: number } | null;
}

interface HersheyGlyph {
  d?: string;
  o?: number;
}

interface HersheyFontJson {
  chars: HersheyGlyph[];
}

const FONT_MAP: Record<HandwritingFontStyle, HersheyFontJson> = {
  print: futural as HersheyFontJson,
  cursive: scripts as HersheyFontJson,
};

const LAYOUT_CACHE = new Map<string, HandwrittenLayout>();
const MAX_LAYOUT_CACHE = 320;
const ROUGH_GEN = rough.generator({ options: { roughness: 1.25, bowing: 1.15, disableMultiStroke: false } });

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
    .replace(/\u00B7|\u22C5/g, '*')
    .replace(/\u2208/g, ' in ')
    .replace(/\u221E/g, 'inf')
    .replace(/\u2248/g, '~')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u00D7/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u2713|\u2714/g, 'v')
    .replace(/[\u202F\u00A0]/g, ' ')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function seededNoise(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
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

function getGlyphMetrics(font: HersheyFontJson, ch: string): { polylines: { x: number; y: number }[][]; minX: number; advance: number } {
  if (ch === ' ') {
    return { polylines: [], minX: 0, advance: 11 };
  }
  const code = ch.charCodeAt(0);
  const glyph = code >= 33 && code <= 126 ? font.chars[code - 33] : undefined;
  if (!glyph) {
    return { polylines: [], minX: 0, advance: 10 };
  }
  const polylines = parseHersheyPolylines(glyph.d);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const poly of polylines) {
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
    }
  }
  if (!Number.isFinite(minX)) {
    return { polylines: [], minX: 0, advance: Math.max(8, (glyph.o ?? 8) * 1.35) };
  }
  const span = maxX - minX;
  return {
    polylines,
    minX,
    advance: Math.max(span + 4.2, (glyph.o ?? 8) * 1.25),
  };
}

function densifyAndPressurePolyline(pts: { x: number; y: number }[]): InkPoint[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) {
    return [
      { x: pts[0].x, y: pts[0].y, p: 0.65 },
      { x: pts[0].x + 0.6, y: pts[0].y + 0.4, p: 0.45 },
    ];
  }

  const dense: { x: number; y: number; dy: number }[] = [{ x: pts[0].x, y: pts[0].y, dy: 0 }];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 2.2));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      dense.push({ x: a.x + dx * t, y: a.y + dy * t, dy });
    }
  }

  const n = dense.length;
  return dense.map((pt, idx) => {
    const ratio = n <= 1 ? 0.5 : idx / (n - 1);
    const bell = Math.sin(Math.PI * clamp(ratio, 0.06, 0.94));
    const downBoost = pt.dy > 0.2 ? 0.14 : -0.05;
    return {
      x: pt.x,
      y: pt.y,
      p: clamp(0.36 + 0.48 * bell + downBoost, 0.25, 0.95),
    };
  });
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

/**
 * Compiles arbitrary text into cached centerline handwritten pen trajectories positioned
 * in local coordinates starting near (0, 0), wrapped cleanly inside maxWidth.
 */
export function buildHandwrittenLayout(
  rawText: string,
  fontSize = 20,
  maxWidth = 680,
  style: HandwritingFontStyle = 'print',
  penWidth = 2.6
): HandwrittenLayout {
  const clean = normalizeInkText(rawText || '').trim();
  const key = `${style}|${fontSize}|${Math.round(maxWidth)}|${penWidth.toFixed(1)}|${clean}`;
  const hit = LAYOUT_CACHE.get(key);
  if (hit) return hit;

  const font = FONT_MAP[style] || FONT_MAP.print;
  const scale = fontSize / 21;
  const lineHeight = Math.round(fontSize * 1.48);
  const slant = style === 'cursive' ? -0.1 : -0.03;

  // Compute word-wrapped lines using exact Hershey advances
  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    let currentW = measureWordWidth(font, current, scale);
    const spaceW = 11 * scale;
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
  let maxMeasuredW = 0;
  let runningLen = 0;
  let charCounter = 0;

  lines.forEach((line, lineIdx) => {
    let cursorX = 0;
    const baselineOffsetY = lineIdx * lineHeight;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const glyph = getGlyphMetrics(font, ch);
      const jitterSeed = charCounter++ * 37 + ch.charCodeAt(0);
      const yDrift = (seededNoise(jitterSeed) - 0.5) * 1.1;
      const microTilt = (seededNoise(jitterSeed + 7) - 0.5) * 0.04;

      for (const poly of glyph.polylines) {
        const transformed = poly.map((pt) => {
          const lx = pt.x - glyph.minX + 1.2;
          const ly = pt.y;
          const tiltedX = lx + (18 - ly) * (slant + microTilt);
          return {
            x: cursorX + tiltedX * scale,
            y: baselineOffsetY + ly * scale + yDrift,
          };
        });
        const points = densifyAndPressurePolyline(transformed);
        const length = polylineLength(points);
        const fullOutline = getStroke(points.map((p) => [p.x, p.y, p.p]), {
          size: penWidth,
          thinning: 0.4,
          smoothing: 0.6,
          streamline: 0.45,
          simulatePressure: false,
          start: { cap: true, taper: 1.5 },
          end: { cap: true, taper: 2.5 },
        });
        segments.push({
          points,
          cumStart: runningLen,
          length,
          fullPath2D: buildPolygonPath2D(fullOutline),
        });
        runningLen += length;
      }
      cursorX += glyph.advance * scale;
    }
    maxMeasuredW = Math.max(maxMeasuredW, cursorX);
  });

  const layout: HandwrittenLayout = {
    width: Math.max(18, Math.ceil(maxMeasuredW)),
    height: Math.max(lineHeight, lines.length * lineHeight),
    lineHeight,
    segments,
    totalLength: Math.max(1, runningLen),
  };

  if (LAYOUT_CACHE.size >= MAX_LAYOUT_CACHE) {
    const firstKey = LAYOUT_CACHE.keys().next().value;
    if (firstKey) LAYOUT_CACHE.delete(firstKey);
  }
  LAYOUT_CACHE.set(key, layout);
  return layout;
}

function measureWordWidth(font: HersheyFontJson, word: string, scale: number): number {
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
  }
): DrawHandwritingResult {
  const fontSize = opts.fontSize ?? 20;
  const maxWidth = opts.maxWidth ?? 680;
  const style = opts.style ?? 'print';
  const penWidth = opts.penWidth ?? Math.max(2.1, fontSize * 0.125);
  const layout = buildHandwrittenLayout(text, fontSize, maxWidth, style, penWidth);
  const clamped = clamp(progress, 0, 1);

  if (clamped <= 0.005 || layout.segments.length === 0) {
    return { width: layout.width, height: layout.height, tip: null };
  }

  const targetLen = layout.totalLength * clamped;
  let activeTip: { x: number; y: number } | null = null;

  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = opts.color;

  for (const seg of layout.segments) {
    if (seg.cumStart >= targetLen) break;

    const endLen = seg.cumStart + seg.length;
    if (endLen <= targetLen && seg.fullPath2D) {
      ctx.fill(seg.fullPath2D);
      const lastPt = seg.points[seg.points.length - 1];
      activeTip = { x: x + lastPt.x, y: y + lastPt.y };
      continue;
    }

    // Slice partial active segment smoothly by arc length
    const remaining = Math.max(0.2, targetLen - seg.cumStart);
    const partial: number[][] = [];
    let walked = 0;
    for (let i = 0; i < seg.points.length; i++) {
      const cur = seg.points[i];
      if (i === 0) {
        partial.push([cur.x, cur.y, cur.p]);
        continue;
      }
      const prev = seg.points[i - 1];
      const stepDist = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      if (walked + stepDist <= remaining) {
        partial.push([cur.x, cur.y, cur.p]);
        walked += stepDist;
      } else {
        const frac = stepDist > 0 ? clamp((remaining - walked) / stepDist, 0, 1) : 1;
        const ix = prev.x + (cur.x - prev.x) * frac;
        const iy = prev.y + (cur.y - prev.y) * frac;
        partial.push([ix, iy, cur.p]);
        activeTip = { x: x + ix, y: y + iy };
        break;
      }
    }

    if (partial.length >= 2) {
      const outline = getStroke(partial, {
        size: penWidth,
        thinning: 0.4,
        smoothing: 0.6,
        streamline: 0.45,
        simulatePressure: false,
        start: { cap: true, taper: 1.5 },
        end: { cap: true, taper: 2.5 },
      });
      const path2d = buildPolygonPath2D(outline);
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
): { x: number; y: number } | null {
  const clamped = clamp(progress, 0, 1);
  if (clamped <= 0.005) return null;

  const { polylines, totalLength } = extractRoughPolylines(drawable);
  const targetLen = totalLength * clamped;
  let tip: { x: number; y: number } | null = null;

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
      tip = poly.pts[poly.pts.length - 1];
      continue;
    }

    const remaining = Math.max(0.2, targetLen - poly.cumStart);
    let walked = 0;
    for (let i = 1; i < poly.pts.length; i++) {
      const a = poly.pts[i - 1];
      const b = poly.pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (walked + seg <= remaining) {
        ctx.lineTo(b.x, b.y);
        walked += seg;
        tip = b;
      } else {
        const frac = seg > 0 ? clamp((remaining - walked) / seg, 0, 1) : 1;
        const ix = a.x + (b.x - a.x) * frac;
        const iy = a.y + (b.y - a.y) * frac;
        ctx.lineTo(ix, iy);
        tip = { x: ix, y: iy };
        break;
      }
    }
    ctx.stroke();
    break;
  }

  ctx.restore();
  return clamped >= 0.99 ? null : tip;
}

export function getSharedRoughGenerator() {
  return ROUGH_GEN;
}
