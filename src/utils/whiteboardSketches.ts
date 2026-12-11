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
  /** Soft translucent wash contour rendered behind strokes (replaces boxy hatch grids). */
  washContour?: [number, number][];
}

function arcPts(cx: number, cy: number, rx: number, ry: number, startDeg: number, endDeg: number, steps = 16): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const deg = startDeg + ((endDeg - startDeg) * i) / steps;
    const rad = (deg * Math.PI) / 180;
    pts.push([Math.round((cx + Math.cos(rad) * rx) * 10) / 10, Math.round((cy + Math.sin(rad) * ry) * 10) / 10]);
  }
  return pts;
}

function roundedRectPts(x: number, y: number, w: number, h: number, r: number): [number, number][] {
  const rad = Math.min(r, w * 0.45, h * 0.45);
  return [
    ...arcPts(x + w - rad, y + rad, rad, rad, -90, 0, 4),
    ...arcPts(x + w - rad, y + h - rad, rad, rad, 0, 90, 4),
    ...arcPts(x + rad, y + h - rad, rad, rad, 90, 180, 4),
    ...arcPts(x + rad, y + rad, rad, rad, 180, 270, 4),
    [x + w - rad, y],
  ];
}

const BULB_GLASS: [number, number][] = [
  [40, 64],
  ...arcPts(50, 38, 22, 22, 132, 408, 18),
  [40, 64],
];

const WARN_SHIELD: [number, number][] = [
  [50, 14],
  [86, 78],
  ...arcPts(82, 78, 5, 5, 0, 90, 3),
  [18, 83],
  ...arcPts(18, 78, 5, 5, 90, 180, 3),
  [50, 14],
];

export const SKETCH_CATALOG: Record<SketchIconKey, SketchDef> = {
  lightbulb: {
    outlines: [
      BULB_GLASS,
      [[39, 69], [61, 69]],
      [[41, 76], [59, 76]],
      [[44, 83], [56, 83]],
    ],
    details: [
      [[44, 62], [44, 46], [50, 39], [56, 46], [56, 62]],
      [[50, 4], [50, 11]],
      [[17, 22], [23, 27]],
      [[83, 22], [77, 27]],
      [[13, 40], [20, 40]],
      [[87, 40], [80, 40]],
    ],
    washContour: BULB_GLASS,
  },
  warning: {
    outlines: [WARN_SHIELD],
    details: [
      [[50, 33], [50, 58]],
      arcPts(50, 71, 2.8, 2.8, 0, 360, 8),
    ],
    washContour: WARN_SHIELD,
  },
  balance: {
    outlines: [
      arcPts(50, 86, 20, 4, 180, 360, 10),
      [[30, 86], [70, 86]],
      [[50, 82], [50, 25]],
      [[16, 36], [84, 24]],
    ],
    details: [
      [[16, 36], [8, 57]],
      [[16, 36], [24, 57]],
      arcPts(16, 57, 10, 6, 0, 180, 8),
      [[84, 24], [76, 45]],
      [[84, 24], [92, 45]],
      arcPts(84, 45, 10, 6, 0, 180, 8),
    ],
    washContour: [[8, 57], [24, 57], [16, 64]],
  },
  stack: {
    outlines: [
      roundedRectPts(18, 66, 50, 16, 5),
      roundedRectPts(18, 44, 50, 16, 5),
      roundedRectPts(18, 22, 50, 16, 5),
    ],
    details: [
      [[72, 28], [86, 28]],
      [[79, 21], [86, 28], [79, 35]],
      [[28, 30], [56, 30]],
      [[28, 52], [48, 52]],
    ],
    washContour: roundedRectPts(18, 22, 50, 16, 5),
  },
  pointer: {
    outlines: [
      roundedRectPts(12, 54, 22, 28, 4),
      roundedRectPts(39, 54, 22, 28, 4),
      roundedRectPts(66, 54, 22, 28, 4),
    ],
    details: [
      [[50, 14], [50, 46]],
      [[40, 36], [50, 47], [60, 36]],
    ],
    washContour: roundedRectPts(39, 54, 22, 28, 4),
  },
  tree: {
    outlines: [
      arcPts(50, 20, 12, 12, 0, 360, 14),
      arcPts(25, 66, 12, 12, 0, 360, 14),
      arcPts(75, 66, 12, 12, 0, 360, 14),
    ],
    details: [
      [[42, 30], [31, 55]],
      [[58, 30], [69, 55]],
    ],
    washContour: arcPts(50, 20, 12, 12, 0, 360, 14),
  },
  pipeline: {
    outlines: [
      roundedRectPts(8, 32, 22, 30, 8),
      roundedRectPts(39, 32, 22, 30, 8),
      roundedRectPts(70, 32, 22, 30, 8),
    ],
    details: [
      [[31, 47], [38, 47]],
      [[35, 43], [38, 47], [35, 51]],
      [[62, 47], [69, 47]],
      [[66, 43], [69, 47], [66, 51]],
      [[50, 14], [50, 27]],
      [[45, 22], [50, 27], [55, 22]],
    ],
    washContour: roundedRectPts(39, 32, 22, 30, 8),
  },
  cache: {
    outlines: [
      arcPts(46, 24, 24, 8, 0, 360, 16),
      [[22, 24], [22, 72], ...arcPts(46, 72, 24, 8, 180, 0, 12), [70, 24]],
      arcPts(46, 48, 24, 7, 0, 180, 10),
    ],
    details: [
      [[83, 18], [72, 42], [84, 42], [73, 66]],
      [[32, 37], [46, 37]],
      [[32, 60], [46, 60]],
    ],
    washContour: arcPts(46, 24, 24, 8, 0, 360, 16),
  },
  cpu: {
    outlines: [
      roundedRectPts(24, 24, 52, 52, 7),
      roundedRectPts(37, 37, 26, 26, 4),
    ],
    details: [
      [[38, 12], [38, 24]],
      [[50, 12], [50, 24]],
      [[62, 12], [62, 24]],
      [[38, 76], [38, 88]],
      [[50, 76], [50, 88]],
      [[62, 76], [62, 88]],
      [[12, 38], [24, 38]],
      [[12, 50], [24, 50]],
      [[12, 62], [24, 62]],
      [[76, 38], [88, 38]],
      [[76, 50], [88, 50]],
      [[76, 62], [88, 62]],
    ],
    washContour: roundedRectPts(37, 37, 26, 26, 4),
  },
  lock: {
    outlines: [
      roundedRectPts(24, 44, 52, 40, 8),
      [[34, 44], ...arcPts(50, 30, 16, 16, 180, 360, 12), [66, 44]],
    ],
    details: [
      arcPts(50, 59, 5, 5, 0, 360, 10),
      [[50, 64], [50, 75]],
    ],
    washContour: roundedRectPts(24, 44, 52, 40, 8),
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
 * Draws an ordered, smooth vector sketch (soft wash -> outlines -> details -> caption)
 * centered inside (x, y, w, h) while tracking the live pen nib.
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
    rectangle?: (rx: number, ry: number, rw: number, rh: number, opts?: Record<string, unknown>) => Drawable;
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
  const seed = seedHash(`sk_v2_${key}_${Math.round(x)}_${Math.round(y)}_${el.text || ''}`);
  const toWorld = (pts: [number, number][]): [number, number][] =>
    pts.map(([px, py]) => [ox + px * scale, oy + py * scale]);

  const weights = [0.5, 0.28, def.washContour ? 0.08 : 0.01, el.text ? 0.16 : 0.01] as const;
  let activeTip: InkTip | null = null;

  // Soft interior studio wash rendered smoothly without jagged cross-hatch rectangles
  const washP = allocWeightedSlot(p, 2, weights);
  if (def.washContour && def.washContour.length >= 3 && washP > 0.05) {
    const worldPts = toWorld(def.washContour);
    ctx.save();
    ctx.globalAlpha *= 0.14 * Math.min(1, washP * 1.4);
    ctx.fillStyle = accentStroke;
    ctx.beginPath();
    ctx.moveTo(worldPts[0][0], worldPts[0][1]);
    for (let i = 1; i < worldPts.length; i++) {
      ctx.lineTo(worldPts[i][0], worldPts[i][1]);
    }
    ctx.lineTo(worldPts[0][0], worldPts[0][1]);
    ctx.fill();
    ctx.restore();
  }

  const outP = allocWeightedSlot(p, 0, weights);
  if (outP > 0.005) {
    def.outlines.forEach((poly, i) => {
      const slot = allocSequentialSlot(outP, i, def.outlines.length);
      if (slot <= 0.005) return;
      const d = getDrawable(`sk_o_${seed}_${i}`, () =>
        gen.linearPath(toWorld(poly), { roughness: 0.34, bowing: 0.35, seed: seed + i })
      );
      const t = drawRoughDrawableProgressively(ctx, d, slot, textPrimary, 2.2);
      if (t) activeTip = t;
    });
  }

  const detP = allocWeightedSlot(p, 1, weights);
  if (detP > 0.005) {
    def.details.forEach((poly, i) => {
      const slot = allocSequentialSlot(detP, i, Math.max(1, def.details.length));
      if (slot <= 0.005) return;
      const d = getDrawable(`sk_d_${seed}_${i}`, () =>
        gen.linearPath(toWorld(poly), { roughness: 0.3, bowing: 0.3, seed: seed + 40 + i })
      );
      const t = drawRoughDrawableProgressively(ctx, d, slot, accentStroke, 2.0);
      if (t) activeTip = t;
    });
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
        penWidth: 1.5,
        align: 'center',
      }
    );
    if (cRes.tip) activeTip = cRes.tip;
  }

  return { width: w, height: Math.max(iconSize + captionH + 6, h), tip: activeTip };
}
