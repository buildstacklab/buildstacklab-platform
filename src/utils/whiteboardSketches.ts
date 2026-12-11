import type { Drawable } from 'roughjs/bin/core';
import type { TeachingBoardElementDto } from '../services/apiTypes';
import {
  drawAlignedHandwrittenText,
  drawRoughDrawableProgressively,
  type InkTip,
} from './handwritingInk';
import { allocSequentialSlot, allocWeightedSlot } from './sequentialStrokeHelper';

export type SketchIconKey =
  | 'lightbulb'
  | 'warning'
  | 'balance'
  | 'stack'
  | 'pointer'
  | 'tree'
  | 'pipeline'
  | 'cache'
  | 'cpu'
  | 'lock';

interface SketchDef {
  /** Primary structural contours drawn first. */
  outlines: [number, number][][];
  /** Secondary details (pointers, pins, rays, keyhole) drawn second. */
  details: [number, number][][];
  /** Optional interior box [x, y, w, h] in 0..100 coordinates filled via marker hachure third. */
  fillBox?: [number, number, number, number];
}

export const SKETCH_CATALOG: Record<SketchIconKey, SketchDef> = {
  lightbulb: {
    outlines: [
      [[38, 66], [32, 54], [27, 40], [31, 24], [43, 15], [57, 15], [69, 24], [73, 40], [68, 54], [62, 66], [38, 66]],
      [[40, 74], [60, 74]],
      [[42, 82], [58, 82]],
    ],
    details: [
      [[44, 64], [44, 46], [50, 39], [56, 46], [56, 64]],
      [[50, 3], [50, 10]],
      [[15, 24], [22, 28]],
      [[85, 24], [78, 28]],
      [[12, 42], [20, 42]],
      [[88, 42], [80, 42]],
    ],
    fillBox: [34, 22, 32, 36],
  },
  warning: {
    outlines: [
      [[50, 12], [88, 84], [12, 84], [50, 12]],
    ],
    details: [
      [[50, 36], [50, 58]],
      [[48, 70], [52, 70], [52, 74], [48, 74], [48, 70]],
    ],
    fillBox: [34, 42, 32, 36],
  },
  balance: {
    outlines: [
      [[30, 86], [70, 86]],
      [[50, 86], [50, 24]],
      [[16, 36], [84, 24]],
    ],
    details: [
      [[16, 36], [8, 60], [26, 60], [16, 36]],
      [[84, 24], [74, 48], [92, 48], [84, 24]],
      [[10, 62], [24, 62]],
    ],
    fillBox: [10, 54, 14, 10],
  },
  stack: {
    outlines: [
      [[22, 68], [68, 68], [68, 84], [22, 84], [22, 68]],
      [[22, 46], [68, 46], [68, 62], [22, 62], [22, 46]],
      [[22, 24], [68, 24], [68, 40], [22, 40], [22, 24]],
    ],
    details: [
      [[78, 16], [86, 28], [78, 40]],
      [[70, 28], [86, 28]],
    ],
    fillBox: [24, 26, 42, 12],
  },
  pointer: {
    outlines: [
      [[16, 56], [84, 56], [84, 84], [16, 84], [16, 56]],
      [[40, 56], [40, 84]],
      [[62, 56], [62, 84]],
    ],
    details: [
      [[50, 14], [50, 48]],
      [[38, 36], [50, 48], [62, 36]],
    ],
    fillBox: [42, 58, 18, 24],
  },
  tree: {
    outlines: [
      [[41, 12], [59, 12], [59, 28], [41, 28], [41, 12]],
      [[18, 56], [36, 56], [36, 74], [18, 74], [18, 56]],
      [[64, 56], [82, 56], [82, 74], [64, 74], [64, 56]],
    ],
    details: [
      [[46, 28], [28, 56]],
      [[54, 28], [72, 56]],
    ],
    fillBox: [43, 14, 14, 12],
  },
  pipeline: {
    outlines: [
      [[10, 30], [34, 30], [34, 64], [10, 64], [10, 30]],
      [[44, 30], [68, 30], [68, 64], [44, 64], [44, 30]],
      [[78, 30], [94, 30], [94, 64], [78, 64], [78, 30]],
    ],
    details: [
      [[35, 47], [43, 47]],
      [[69, 47], [77, 47]],
      [[50, 14], [56, 26], [62, 14]],
    ],
    fillBox: [46, 32, 20, 30],
  },
  cache: {
    outlines: [
      [[18, 22], [72, 22], [72, 78], [18, 78], [18, 22]],
      [[18, 42], [72, 42]],
      [[18, 60], [72, 60]],
    ],
    details: [
      [[82, 16], [70, 42], [84, 42], [72, 68]],
      [[26, 32], [38, 32]],
      [[26, 51], [38, 51]],
    ],
    fillBox: [20, 24, 50, 16],
  },
  cpu: {
    outlines: [
      [[26, 26], [74, 26], [74, 74], [26, 74], [26, 26]],
      [[38, 38], [62, 38], [62, 62], [38, 62], [38, 38]],
    ],
    details: [
      [[38, 12], [38, 26]],
      [[50, 12], [50, 26]],
      [[62, 12], [62, 26]],
      [[38, 74], [38, 88]],
      [[50, 74], [50, 88]],
      [[62, 74], [62, 88]],
      [[12, 40], [26, 40]],
      [[12, 60], [26, 60]],
      [[74, 40], [88, 40]],
      [[74, 60], [88, 60]],
    ],
    fillBox: [40, 40, 20, 20],
  },
  lock: {
    outlines: [
      [[26, 44], [74, 44], [74, 84], [26, 84], [26, 44]],
      [[34, 44], [34, 26], [42, 16], [58, 16], [66, 26], [66, 44]],
    ],
    details: [
      [[50, 56], [46, 64], [54, 64], [50, 56]],
      [[50, 64], [50, 74]],
    ],
    fillBox: [28, 46, 44, 36],
  },
};

/** Matches a semantic icon hint or label string to one of the 10 curated sketch presets. */
export function resolveSketchKey(hint?: string): SketchIconKey {
  const s = (hint || '').trim().toLowerCase();
  if (s in SKETCH_CATALOG) return s as SketchIconKey;
  if (/trap|warn|fail|bug|edge|overflow|error/.test(s)) return 'warning';
  if (/balance|scale|trade|compare|cost|vs/.test(s)) return 'balance';
  if (/stack|frame|lifo|push|pop|call/.test(s)) return 'stack';
  if (/cache|hash|bucket|map|lookup/.test(s)) return 'cache';
  if (/tree|heap|branch|trie|root/.test(s)) return 'tree';
  if (/cpu|chip|register|thread|core|mem/.test(s)) return 'cpu';
  if (/lock|guard|invariant|mutex|safe|bound/.test(s)) return 'lock';
  if (/pipe|queue|stage|stream|gear/.test(s)) return 'pipeline';
  if (/point|index|scan|cursor|slot/.test(s)) return 'pointer';
  return 'lightbulb';
}

/**
 * Draws an ordered vector sketch (outlines -> details -> marker hachure -> caption)
 * cleanly centered inside (x, y, w, h) while tracking the live pen nib.
 */
export function drawSketchPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accentStroke: string,
  textPrimary: string,
  getDrawable: (key: string, build: () => Drawable) => Drawable,
  gen: {
    linearPath: (pts: [number, number][], opts?: Record<string, unknown>) => Drawable;
    rectangle: (rx: number, ry: number, rw: number, rh: number, opts?: Record<string, unknown>) => Drawable;
  },
  seedHash: (raw: string) => number
): { width: number; height: number; tip: InkTip | null } {
  const key = resolveSketchKey(el.icon || el.text);
  const def = SKETCH_CATALOG[key];
  const captionH = el.text ? 26 : 0;
  const iconSize = Math.max(64, Math.min(w - 16, h - captionH - 8));
  const ox = x + Math.max(0, (w - iconSize) * 0.5);
  const oy = y + 4;
  const scale = iconSize / 100;
  const seed = seedHash(`sk_${key}_${Math.round(x)}_${Math.round(y)}_${el.text || ''}`);
  const toWorld = (pts: [number, number][]): [number, number][] =>
    pts.map(([px, py]) => [ox + px * scale, oy + py * scale]);

  const weights = [0.5, 0.24, def.fillBox ? 0.14 : 0.01, el.text ? 0.16 : 0.01] as const;
  let activeTip: InkTip | null = null;

  const outP = allocWeightedSlot(p, 0, weights);
  if (outP > 0.005) {
    def.outlines.forEach((poly, i) => {
      const slot = allocSequentialSlot(outP, i, def.outlines.length);
      if (slot <= 0.005) return;
      const d = getDrawable(`sk_o_${seed}_${i}`, () =>
        gen.linearPath(toWorld(poly), { roughness: 1.05, seed: seed + i })
      );
      const t = drawRoughDrawableProgressively(ctx, d, slot, textPrimary, 2.3);
      if (t) activeTip = t;
    });
  }

  const detP = allocWeightedSlot(p, 1, weights);
  if (detP > 0.005) {
    def.details.forEach((poly, i) => {
      const slot = allocSequentialSlot(detP, i, Math.max(1, def.details.length));
      if (slot <= 0.005) return;
      const d = getDrawable(`sk_d_${seed}_${i}`, () =>
        gen.linearPath(toWorld(poly), { roughness: 0.95, seed: seed + 40 + i })
      );
      const t = drawRoughDrawableProgressively(ctx, d, slot, accentStroke, 2.2);
      if (t) activeTip = t;
    });
  }

  const fillP = allocWeightedSlot(p, 2, weights);
  if (def.fillBox && fillP > 0.005) {
    const [fx, fy, fw, fh] = def.fillBox;
    const hatch = getDrawable(`sk_f_${seed}`, () =>
      gen.rectangle(ox + fx * scale, oy + fy * scale, fw * scale, fh * scale, {
        fill: accentStroke,
        fillStyle: 'hachure',
        fillWeight: 2.1,
        hachureAngle: -38,
        hachureGap: 8,
        roughness: 0.75,
        stroke: 'none',
        strokeWidth: 0,
        seed: seed + 99,
      })
    );
    ctx.save();
    ctx.globalAlpha *= 0.22;
    const ft = drawRoughDrawableProgressively(ctx, hatch, fillP, accentStroke, 2.1);
    ctx.restore();
    if (ft) activeTip = ft;
  }

  const txtP = allocWeightedSlot(p, 3, weights);
  if (el.text && txtP > 0.005) {
    const cRes = drawAlignedHandwrittenText(
      ctx,
      el.text,
      x + 4,
      oy + iconSize + 4,
      txtP,
      {
        color: accentStroke,
        fontSize: 14,
        maxWidth: Math.max(96, w - 8),
        style: 'print',
        penWidth: 2.0,
        align: 'center',
      }
    );
    if (cRes.tip) activeTip = cRes.tip;
  }

  return { width: w, height: Math.max(iconSize + captionH + 6, h), tip: activeTip };
}
