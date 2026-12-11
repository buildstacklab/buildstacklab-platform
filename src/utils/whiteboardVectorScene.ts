import type { Drawable } from 'roughjs/bin/core';
import type { TeachingBoardElementDto, VectorOpDto } from '../services/apiTypes';
import {
  type InkTip,
  drawAlignedHandwrittenText,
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
} from './whiteboardDiagrams';

const SCENE_W = 400;
const SCENE_H = 300;
const MAX_SVG_OPS = 48;

const SVG_CMD_ARITY: Record<string, number> = {
  M: 2, L: 2, T: 2,
  H: 1, V: 1,
  S: 4, Q: 4,
  C: 6,
  A: 7,
  Z: 0,
};

function parseAttrMap(attrText: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? '').trim();
  }
  return out;
}

function mapSvgColor(raw?: string): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none' || s === 'transparent' || s === 'currentcolor') return undefined;
  if (/(red|crimson|#ef4444|#dc2626|#f87171|#e11d48)/.test(s)) return 'red';
  if (/(green|emerald|teal|#16a34a|#22c55e|#10b981|#34d399)/.test(s)) return 'green';
  if (/(amber|orange|yellow|gold|#d97706|#f59e0b|#fbbf24|#eab308)/.test(s)) return 'amber';
  if (/(violet|purple|indigo|magenta|#7c3aed|#8b5cf6|#a855f7|#6366f1)/.test(s)) return 'violet';
  if (/(blue|cyan|sky|#2563eb|#3b82f6|#38bdf8|#0284c7)/.test(s)) return 'blue';
  if (/(slate|gray|grey|black|white|#0f172a|#1e293b|#64748b|#94a3b8|#cbd5e1|#f8fafc)/.test(s)) return 'slate';
  return 'blue';
}

function resolveSvgOpColor(attrs: Record<string, string>): string {
  const stroke = mapSvgColor(attrs.stroke);
  if (stroke && stroke !== 'slate') return stroke;
  const fill = mapSvgColor(attrs.fill);
  if (fill && fill !== 'slate') return fill;
  return stroke || fill || 'blue';
}

function hasVisibleFill(attrs: Record<string, string>): boolean {
  const f = (attrs.fill || '').trim().toLowerCase();
  return Boolean(f && f !== 'none' && f !== 'transparent');
}

function numAttr(attrs: Record<string, string>, key: string, fallback = 0): number {
  const n = Number.parseFloat(attrs[key] || '');
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Scales SVG path `d` commands uniformly from `[minX, minY]` into `[ox, oy]` at `scale`.
 * Preserves relative command semantics and arc sweep/large-arc boolean flags.
 */
export function scaleSvgPathD(
  d: string,
  minX: number,
  minY: number,
  scale: number,
  ox: number,
  oy: number
): string {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens || tokens.length === 0) return '';

  const out: string[] = [];
  let cmd = '';
  let argIdx = 0;

  for (const tok of tokens) {
    if (/^[A-Za-z]$/.test(tok)) {
      cmd = tok;
      argIdx = 0;
      out.push(tok);
      continue;
    }
    const val = Number.parseFloat(tok);
    if (!Number.isFinite(val)) continue;
    const upper = cmd.toUpperCase();
    const isRel = cmd !== upper;
    const arity = SVG_CMD_ARITY[upper] ?? 2;
    const mod = arity > 0 ? argIdx % arity : 0;

    let scaled = val;
    if (upper === 'H') {
      scaled = isRel ? val * scale : (val - minX) * scale + ox;
    } else if (upper === 'V') {
      scaled = isRel ? val * scale : (val - minY) * scale + oy;
    } else if (upper === 'A') {
      if (mod === 0 || mod === 1) scaled = val * scale;
      else if (mod === 5) scaled = isRel ? val * scale : (val - minX) * scale + ox;
      else if (mod === 6) scaled = isRel ? val * scale : (val - minY) * scale + oy;
    } else if (mod % 2 === 0) {
      scaled = isRel ? val * scale : (val - minX) * scale + ox;
    } else {
      scaled = isRel ? val * scale : (val - minY) * scale + oy;
    }
    out.push(String(Math.round(scaled * 100) / 100));
    argIdx++;
  }
  return out.join(' ');
}

function parsePointPairs(raw: string, tx: (v: number) => number, ty: (v: number) => number): number[] {
  const nums = (raw || '').match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || [];
  const out: number[] = [];
  for (let i = 0; i + 1 < nums.length && out.length < 64; i += 2) {
    const px = Number.parseFloat(nums[i]);
    const py = Number.parseFloat(nums[i + 1]);
    if (Number.isFinite(px) && Number.isFinite(py)) {
      out.push(Math.round(tx(px) * 10) / 10, Math.round(ty(py) * 10) / 10);
    }
  }
  return out;
}

/**
 * Converts an arbitrary inline `<svg>...</svg>` string into normalized `400x300` `VectorOpDto[]`
 * without requiring DOMParser, so it works uniformly in browser canvas and Node tests.
 */
export function parseSvgToVectorOps(svgStr: string): VectorOpDto[] {
  if (!svgStr || !/<svg\b/i.test(svgStr)) return [];
  const svgOpen = svgStr.match(/<svg\b([^>]*)>/i);
  const svgAttrs = parseAttrMap(svgOpen?.[1] || '');
  let minX = 0;
  let minY = 0;
  let vbW = numAttr(svgAttrs, 'width', SCENE_W);
  let vbH = numAttr(svgAttrs, 'height', SCENE_H);
  if (svgAttrs.viewbox) {
    const parts = svgAttrs.viewbox.split(/[\s,]+/).map((n) => Number.parseFloat(n));
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      [minX, minY, vbW, vbH] = parts;
    }
  }
  const safeW = Math.max(10, vbW);
  const safeH = Math.max(10, vbH);
  const s = Math.min((SCENE_W - 24) / safeW, (SCENE_H - 24) / safeH);
  const ox = (SCENE_W - safeW * s) * 0.5;
  const oy = (SCENE_H - safeH * s) * 0.5;
  const tx = (v: number) => Math.round(((v - minX) * s + ox) * 10) / 10;
  const ty = (v: number) => Math.round(((v - minY) * s + oy) * 10) / 10;

  const ops: VectorOpDto[] = [];
  const tagRe = /<(path|rect|circle|ellipse|line|polyline|polygon|text)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(svgStr)) !== null && ops.length < MAX_SVG_OPS) {
    const tag = match[1].toLowerCase();
    const attrs = parseAttrMap(match[2] || '');
    const inner = (match[3] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const color = resolveSvgOpColor(attrs);
    const fill = hasVisibleFill(attrs);
    const dashed = Boolean(attrs['stroke-dasharray'] && attrs['stroke-dasharray'] !== 'none');

    if (tag === 'path' && attrs.d) {
      const scaledD = scaleSvgPathD(attrs.d, minX, minY, s, ox, oy);
      if (scaledD) ops.push({ op: 'path', d: scaledD, color, fill, dashed, phase: 0 });
    } else if (tag === 'rect') {
      const w = numAttr(attrs, 'width', 0) * s;
      const h = numAttr(attrs, 'height', 0) * s;
      if (w > 1 && h > 1) {
        ops.push({ op: 'rect', x: tx(numAttr(attrs, 'x')), y: ty(numAttr(attrs, 'y')), w, h, color, fill, dashed, phase: 0 });
      }
    } else if (tag === 'circle') {
      const diam = Math.max(4, numAttr(attrs, 'r', 8) * 2 * s);
      ops.push({ op: 'circle', x: tx(numAttr(attrs, 'cx')), y: ty(numAttr(attrs, 'cy')), w: diam, h: diam, color, fill, dashed, phase: 0 });
    } else if (tag === 'ellipse') {
      ops.push({
        op: 'ellipse',
        x: tx(numAttr(attrs, 'cx')),
        y: ty(numAttr(attrs, 'cy')),
        w: Math.max(6, numAttr(attrs, 'rx', 12) * 2 * s),
        h: Math.max(6, numAttr(attrs, 'ry', 8) * 2 * s),
        color,
        fill,
        dashed,
        phase: 0,
      });
    } else if (tag === 'line') {
      const hasArrow = Boolean(attrs['marker-end']);
      ops.push({
        op: hasArrow ? 'arrow' : 'line',
        x: tx(numAttr(attrs, 'x1')),
        y: ty(numAttr(attrs, 'y1')),
        x2: tx(numAttr(attrs, 'x2')),
        y2: ty(numAttr(attrs, 'y2')),
        color,
        dashed,
        phase: 1,
      });
    } else if ((tag === 'polyline' || tag === 'polygon') && attrs.points) {
      const pts = parsePointPairs(attrs.points, tx, ty);
      if (tag === 'polygon' && pts.length >= 4) {
        pts.push(pts[0], pts[1]);
      }
      if (pts.length >= 4) {
        ops.push({ op: 'poly', points: pts, color, fill: tag === 'polygon' && fill, dashed, phase: tag === 'polygon' ? 0 : 1 });
      }
    } else if (tag === 'text' && inner) {
      const anchor = (attrs['text-anchor'] || '').toLowerCase();
      const rawX = tx(numAttr(attrs, 'x'));
      const adjX = anchor === 'middle' ? Math.max(4, rawX - Math.min(54, inner.length * 3.4))
        : anchor === 'end' ? Math.max(4, rawX - Math.min(108, inner.length * 6.8))
        : rawX;
      ops.push({
        op: 'text',
        x: adjX,
        y: ty(numAttr(attrs, 'y')) - 10,
        text: inner.slice(0, 80),
        color: color === 'blue' ? 'slate' : color,
        phase: 2,
      });
    }
  }
  return ops;
}

function toWorldPairs(raw: number[] | undefined, ox: number, oy: number, scale: number): [number, number][] {
  if (!raw || raw.length < 4) return [];
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    pairs.push([ox + raw[i] * scale, oy + raw[i + 1] * scale]);
  }
  return pairs;
}

function buildScaledVectorDrawable(
  op: VectorOpDto,
  cacheKey: string,
  ox: number,
  oy: number,
  scale: number,
  seed: number,
  fillColor?: string
): Drawable | null {
  const kind = (op.op || '').toLowerCase();
  const gen = getSharedRoughGenerator();
  const baseOpts: Record<string, unknown> = {
    roughness: 0.72,
    bowing: 0.55,
    seed,
    ...(fillColor
      ? { fill: fillColor, fillStyle: 'hachure', fillWeight: 1.5, hachureAngle: -38, hachureGap: 8.5, stroke: 'none', strokeWidth: 0 }
      : {}),
  };

  try {
    return getCachedRoughDrawable(cacheKey, () => {
      if (kind === 'path' && op.d) {
        const d = scaleSvgPathD(op.d, 0, 0, scale, ox, oy);
        return gen.path(d || 'M 0 0', baseOpts);
      }
      if (kind === 'rect') {
        const rx = ox + (op.x ?? 0) * scale;
        const ry = oy + (op.y ?? 0) * scale;
        const rw = Math.max(4, (op.w ?? 24) * scale);
        const rh = Math.max(4, (op.h ?? 24) * scale);
        return gen.rectangle(rx, ry, rw, rh, baseOpts);
      }
      if (kind === 'circle') {
        const diam = Math.max(6, (op.w || op.h || 28) * scale);
        return gen.circle(ox + (op.x ?? 0) * scale, oy + (op.y ?? 0) * scale, diam, baseOpts);
      }
      if (kind === 'ellipse') {
        const ew = Math.max(6, (op.w ?? 36) * scale);
        const eh = Math.max(6, (op.h ?? 24) * scale);
        return gen.ellipse(ox + (op.x ?? 0) * scale, oy + (op.y ?? 0) * scale, ew, eh, baseOpts);
      }
      if (kind === 'line' || kind === 'arrow') {
        return gen.line(
          ox + (op.x ?? 0) * scale,
          oy + (op.y ?? 0) * scale,
          ox + (op.x2 ?? (op.x ?? 0) + 40) * scale,
          oy + (op.y2 ?? op.y ?? 0) * scale,
          { roughness: 0.55, bowing: 0.4, seed }
        );
      }
      const pairs = toWorldPairs(op.points, ox, oy, scale);
      if (pairs.length < 2) return gen.line(0, 0, 0, 0, { seed });
      if (kind === 'curve') return gen.curve(pairs, baseOpts);
      if (fillColor && pairs.length >= 3) return gen.polygon(pairs, baseOpts);
      return gen.linearPath(pairs, baseOpts);
    });
  } catch {
    return null;
  }
}

function renderSingleVectorOp(
  ctx: CanvasRenderingContext2D,
  op: VectorOpDto,
  slot: number,
  idx: number,
  ox: number,
  oy: number,
  scale: number,
  boardX: number,
  boardW: number,
  seed: number,
  fallbackAccent: DiagramAccentStyle,
  palette: DiagramPalette
): InkTip | null {
  const kind = (op.op || '').toLowerCase();
  const colorKey = (op.color || '').toLowerCase();
  const opAccent = palette.accents[colorKey] || fallbackAccent;
  const strokeColor = colorKey === 'slate' ? palette.textPrimary : opAccent.stroke;

  if (kind === 'text') {
    const label = (op.text || '').trim();
    if (!label) return null;
    const fontSize = Math.max(10.5, Math.min(16, 13.5 * Math.max(0.78, scale)));
    const tx = clampDiagramValue(ox + (op.x ?? 0) * scale, boardX + 4, boardX + boardW - 36);
    const ty = oy + (op.y ?? 0) * scale;
    const availW = Math.max(36, boardX + boardW - tx - 4);
    const res = drawAlignedHandwrittenText(ctx, fitInkLabel(label, fontSize, availW), tx, ty, slot, {
      color: colorKey === 'slate' ? palette.textPrimary : opAccent.text,
      fontSize,
      maxWidth: availW,
      style: 'print',
      penWidth: 1.3,
      align: 'left',
    });
    return res.tip;
  }

  const keyBase = `vs_${seed}_${idx}_${Math.round(ox)}_${Math.round(oy)}_${Math.round(scale * 100)}`;
  const supportsFill = kind === 'path' || kind === 'rect' || kind === 'circle' || kind === 'ellipse' || kind === 'poly';
  if (op.fill && supportsFill && slot > 0.35) {
    const fillDrawable = buildScaledVectorDrawable(op, `${keyBase}_fl`, ox, oy, scale, seed + idx * 7 + 3, opAccent.fill);
    if (fillDrawable) {
      ctx.save();
      ctx.globalAlpha *= 0.24;
      drawRoughDrawableProgressively(ctx, fillDrawable, clampDiagramValue((slot - 0.35) / 0.65, 0, 1), opAccent.fill, 2.0);
      ctx.restore();
    }
  }

  const drawable = buildScaledVectorDrawable(op, `${keyBase}_st`, ox, oy, scale, seed + idx * 7);
  if (!drawable) return null;

  ctx.save();
  if (op.dashed) ctx.setLineDash([7, 5]);
  const tip = drawRoughDrawableProgressively(ctx, drawable, slot, strokeColor, 2.05);
  ctx.restore();

  if (kind === 'arrow') {
    const x1 = ox + (op.x ?? 0) * scale;
    const y1 = oy + (op.y ?? 0) * scale;
    const x2 = ox + (op.x2 ?? (op.x ?? 0) + 40) * scale;
    const y2 = oy + (op.y2 ?? op.y ?? 0) * scale;
    if (slot > 0.72) {
      drawInkArrowHead(ctx, x2, y2, Math.atan2(y2 - y1, x2 - x1), strokeColor, 7.5);
    }
    if (op.text && slot > 0.55) {
      const mostlyVertical = Math.abs(x2 - x1) < 18;
      const mx = mostlyVertical ? (x1 + x2) * 0.5 + 8 : (x1 + x2) * 0.5 - 32;
      const my = mostlyVertical ? (y1 + y2) * 0.5 - 8 : (y1 + y2) * 0.5 - 18;
      drawAlignedHandwrittenText(ctx, fitInkLabel(op.text, 11.5, 64), mx, my, (slot - 0.55) / 0.45, {
        color: opAccent.text,
        fontSize: 11.5,
        maxWidth: 64,
        style: 'print',
        penWidth: 1.2,
        align: mostlyVertical ? 'left' : 'center',
      });
    }
  }

  return tip;
}

/**
 * Progressive Ink Renderer for arbitrary `vector_scene` primitives scaled inside `(x, y, w, h)`.
 * Draws phased strokes (`0=outline`, `1=detail`, `2=annotation`) inside a canonical `400x300` canvas.
 */
export function drawVectorScenePrimitive(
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
  const ops = (el.vectorOps || []).slice(0, MAX_SVG_OPS);
  let tip: InkTip | null = null;
  const caption = (el.text || '').trim();
  const titleOffset = caption ? 24 : 4;

  if (caption) {
    const cTip = drawCaption(ctx, fitInkLabel(caption, 13.5, Math.max(96, w - 12)), x + 4, y, Math.min(1, p / 0.14), palette);
    if (cTip) tip = cTip;
  }

  if (ops.length === 0) {
    return { box: { x, y, width: w, height: h }, tip };
  }

  const availW = Math.max(80, w - 12);
  const availH = Math.max(60, h - titleOffset - 8);
  const scale = Math.min(availW / SCENE_W, availH / SCENE_H);
  const ox = x + (w - SCENE_W * scale) * 0.5;
  const oy = y + titleOffset + (availH - SCENE_H * scale) * 0.5;
  const seed = hashDiagramSeed(`vs_${el.id || ''}_${caption}_${ops.length}`);

  const buckets: { op: VectorOpDto; origIdx: number }[][] = [[], [], []];
  ops.forEach((op, idx) => {
    const ph = clampDiagramValue(Math.round(op.phase ?? 0), 0, 2);
    buckets[ph].push({ op, origIdx: idx });
  });

  const nonEmptyPhases = buckets.map((b, i) => ({ b, i })).filter((entry) => entry.b.length > 0);
  const weights = nonEmptyPhases.map((e) => Math.max(0.15, e.b.length));
  const sceneProg = caption ? clampDiagramValue((p - 0.08) / 0.92, 0, 1) : clampDiagramValue(p, 0, 1);

  nonEmptyPhases.forEach((group, gIdx) => {
    const phProg = nonEmptyPhases.length === 1 ? sceneProg : allocWeightedSlot(sceneProg, gIdx, weights);
    if (phProg <= 0.005) return;
    group.b.forEach(({ op, origIdx }, itemIdx) => {
      const slot = allocSequentialSlot(phProg, itemIdx, group.b.length);
      if (slot <= 0.005) return;
      const t = renderSingleVectorOp(ctx, op, slot, origIdx, ox, oy, scale, x, w, seed, accent, palette);
      if (t) tip = t;
    });
  });

  return { box: { x, y, width: w, height: h }, tip };
}
