import type { Arc } from '../../../sdk/generated';

export const ARRAY_ARC_COLORS = [
  '#38bdf8',
  '#f59e0b',
  '#34d399',
  '#a78bfa',
  '#fb7185',
  '#22d3ee',
] as const;

export interface PositionedArrayArc {
  key: string;
  fromIdx: number;
  toIdx: number;
  isSelf: boolean;
  label?: string;
  color: string;
  lane: number;
  x1: number;
  x2: number;
  midX: number;
  baseY: number;
  peakY: number;
  pathD: string;
  pillCenterY: number;
  pillMinWidth: number;
}

export interface ArrayArcLayout {
  svgHeight: number;
  baseY: number;
  items: PositionedArrayArc[];
  colorsUsed: string[];
}

interface NormalizedArc {
  originalIdx: number;
  fromIdx: number;
  toIdx: number;
  lo: number;
  hi: number;
  span: number;
  isSelf: boolean;
  label?: string;
  pillW: number;
}

interface AttachmentPoint {
  arcIdx: number;
  isFrom: boolean;
  otherIdx: number;
}

const BASE_PEAK_HEIGHT = 26;
const LANE_STEP_HEIGHT = 28;
const TOP_PADDING = 14;
const BOTTOM_PADDING = 6;
const PILL_MIN_WIDTH = 44;
const PILL_CLEARANCE = 8;

const clampIndex = (raw: number, count: number): number =>
  Math.max(0, Math.min(count - 1, Math.round(raw)));

function sortAttachmentsForCell(cellIdx: number, list: AttachmentPoint[]): void {
  const groupOf = (otherIdx: number): number => (otherIdx < cellIdx ? 0 : otherIdx === cellIdx ? 1 : 2);
  list.sort((a, b) => {
    const ga = groupOf(a.otherIdx);
    const gb = groupOf(b.otherIdx);
    if (ga !== gb) return ga - gb;
    if (a.otherIdx !== b.otherIdx) return b.otherIdx - a.otherIdx;
    return a.arcIdx - b.arcIdx;
  });
}

function intervalsOverlap(a: NormalizedArc, b: NormalizedArc): boolean {
  if (a.isSelf && b.isSelf) return a.lo === b.lo;
  if (a.isSelf) return a.lo >= b.lo && a.lo <= b.hi;
  if (b.isSelf) return b.lo >= a.lo && b.lo <= a.hi;
  return !(a.hi <= b.lo || a.lo >= b.hi);
}

/**
 * Computes non-overlapping quadratic/cubic Bezier arc geometry and lane assignments
 * aligned strictly to cell centers inside an ArrayFrameView of width `totalW`.
 */
export function computeArrayArcLayout(
  arcs: Arc[],
  cellCount: number,
  slotW: number,
  padX: number,
  step: number
): ArrayArcLayout {
  if (!Array.isArray(arcs) || arcs.length === 0 || cellCount <= 0) {
    return { svgHeight: 0, baseY: 0, items: [], colorsUsed: [] };
  }

  const normalized: NormalizedArc[] = [];
  arcs.forEach((arc, originalIdx) => {
    if (!arc || !Number.isFinite(arc.from) || !Number.isFinite(arc.to)) return;
    const fromIdx = clampIndex(arc.from, cellCount);
    const toIdx = clampIndex(arc.to, cellCount);
    const lo = Math.min(fromIdx, toIdx);
    const hi = Math.max(fromIdx, toIdx);
    const label = arc.label?.trim() || undefined;
    const pillW = label ? Math.max(PILL_MIN_WIDTH, label.length * 7.6) : 0;
    normalized.push({
      originalIdx,
      fromIdx,
      toIdx,
      lo,
      hi,
      span: hi - lo,
      isSelf: fromIdx === toIdx,
      label,
      pillW,
    });
  });

  if (normalized.length === 0) {
    return { svgHeight: 0, baseY: 0, items: [], colorsUsed: [] };
  }

  const centerX = (idx: number): number => padX + idx * step + slotW / 2;
  const maxSpread = Math.min(24, slotW * 0.3);
  const byCell = new Map<number, AttachmentPoint[]>();

  normalized.forEach((a, idx) => {
    if (a.isSelf) return;
    const fromList = byCell.get(a.fromIdx) || [];
    fromList.push({ arcIdx: idx, isFrom: true, otherIdx: a.toIdx });
    byCell.set(a.fromIdx, fromList);

    const toList = byCell.get(a.toIdx) || [];
    toList.push({ arcIdx: idx, isFrom: false, otherIdx: a.fromIdx });
    byCell.set(a.toIdx, toList);
  });

  const x1Arr = normalized.map((a) => centerX(a.fromIdx));
  const x2Arr = normalized.map((a) => centerX(a.toIdx));

  byCell.forEach((list, cellIdx) => {
    sortAttachmentsForCell(cellIdx, list);
    const total = list.length;
    if (total <= 1) return;
    const halfSpread = Math.min(maxSpread, (total - 1) * 8);
    list.forEach((pt, rank) => {
      const offset = ((rank / (total - 1)) - 0.5) * 2 * halfSpread;
      const x = centerX(cellIdx) + offset;
      if (pt.isFrom) x1Arr[pt.arcIdx] = x;
      else x2Arr[pt.arcIdx] = x;
    });
  });

  const order = normalized
    .map((_, idx) => idx)
    .sort((ia, ib) => {
      const a = normalized[ia];
      const b = normalized[ib];
      if (a.span !== b.span) return a.span - b.span;
      if (a.lo !== b.lo) return a.lo - b.lo;
      if (a.hi !== b.hi) return a.hi - b.hi;
      return a.originalIdx - b.originalIdx;
    });

  const laneBuckets: number[][] = [];
  const laneOf = new Array<number>(normalized.length).fill(0);

  for (const idx of order) {
    const a = normalized[idx];
    const aMidX = (x1Arr[idx] + x2Arr[idx]) / 2;
    let chosenLane = 0;

    while (chosenLane < laneBuckets.length) {
      const collision = laneBuckets[chosenLane].some((otherIdx) => {
        const b = normalized[otherIdx];
        if (intervalsOverlap(a, b)) return true;
        if (a.label && b.label) {
          const bMidX = (x1Arr[otherIdx] + x2Arr[otherIdx]) / 2;
          return Math.abs(aMidX - bMidX) < (a.pillW + b.pillW) / 2 + PILL_CLEARANCE;
        }
        return false;
      });
      if (!collision) break;
      chosenLane++;
    }

    if (chosenLane === laneBuckets.length) laneBuckets.push([]);
    laneBuckets[chosenLane].push(idx);
    laneOf[idx] = chosenLane;
  }

  const maxLane = laneOf.reduce((mx, l) => Math.max(mx, l), 0);
  const maxPeakHeight = BASE_PEAK_HEIGHT + maxLane * LANE_STEP_HEIGHT;
  const baseY = TOP_PADDING + maxPeakHeight;
  const svgHeight = baseY + BOTTOM_PADDING;

  const colorsSet = new Set<string>();
  const items: PositionedArrayArc[] = normalized.map((a, idx) => {
    const lane = laneOf[idx];
    const peakHeight = BASE_PEAK_HEIGHT + lane * LANE_STEP_HEIGHT;
    const peakY = baseY - peakHeight;
    const x1 = x1Arr[idx];
    const x2 = x2Arr[idx];
    const midX = (x1 + x2) / 2;
    const color = normalized.length === 1
      ? ARRAY_ARC_COLORS[0]
      : ARRAY_ARC_COLORS[a.originalIdx % ARRAY_ARC_COLORS.length];
    colorsSet.add(color);

    const pathD = a.isSelf
      ? `M ${x1 - 10} ${baseY} C ${x1 - 16} ${baseY - peakHeight * 1.33}, ${x1 + 16} ${baseY - peakHeight * 1.33}, ${x1 + 10} ${baseY}`
      : `M ${x1} ${baseY} Q ${midX} ${baseY - 2 * peakHeight} ${x2} ${baseY}`;

    return {
      key: `arc-${a.originalIdx}`,
      fromIdx: a.fromIdx,
      toIdx: a.toIdx,
      isSelf: a.isSelf,
      label: a.label,
      color,
      lane,
      x1,
      x2,
      midX,
      baseY,
      peakY,
      pathD,
      pillCenterY: peakY,
      pillMinWidth: PILL_MIN_WIDTH,
    };
  });

  // Paint highest-lane arcs first so lower-lane foreground curves/pills stay crisp
  items.sort((a, b) => b.lane - a.lane || a.fromIdx - b.fromIdx);

  return {
    svgHeight,
    baseY,
    items,
    colorsUsed: Array.from(colorsSet),
  };
}
