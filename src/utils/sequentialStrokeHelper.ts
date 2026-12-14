import type { Drawable } from 'roughjs/bin/core';
import type { TeachingBoardElementDto, VoiceWordTimingDto } from '../services/apiTypes';
import {
  drawRoughDrawableProgressively,
  type InkTip,
} from './handwritingInk';

export interface ScheduledElementWindow {
  triggerRatio: number;
  animSpan: number;
}

export interface WorkedArrayGeometry {
  cellCount: number;
  gap: number;
  cellW: number;
  startX: number;
  cellY: number;
  cellH: number;
}

/**
 * Shared worked_array cell geometry used by both canvas rendering and pointer trajectory anchoring.
 */
export function computeWorkedArrayGeometry(
  x: number,
  y: number,
  w: number,
  h: number,
  rawCellCount: number,
  titleHeight = 0
): WorkedArrayGeometry {
  const cellCount = Math.max(1, rawCellCount > 8 ? 8 : rawCellCount);
  const gap = 8;
  const innerW = w - 20;
  const maxCellW = cellCount <= 3 ? 168 : cellCount <= 5 ? 116 : 88;
  const cellW = Math.min(maxCellW, Math.max(36, (innerW - gap * (cellCount - 1)) / cellCount));
  const totalRowW = cellCount * cellW + (cellCount - 1) * gap;
  const startX = x + Math.max(10, (w - totalRowW) / 2);
  const topClearance = titleHeight > 0 ? Math.max(48, Math.ceil(titleHeight) + 32) : 34;
  const cellY = y + topClearance;
  const cellH = Math.min(54, Math.max(38, h - topClearance - 22));
  return { cellCount, gap, cellW, startX, cellY, cellH };
}

/** Maps normalized progress `p` into a strictly non-overlapping sub-slot out of `count` equal stages. */
export function allocSequentialSlot(p: number, idx: number, count: number): number {
  const safeCount = Math.max(1, count);
  const slotSpan = 1 / safeCount;
  const start = idx * slotSpan;
  return Math.max(0, Math.min(1, (p - start) / slotSpan));
}

/** Maps normalized progress `p` into a weighted strictly sequential sub-slot `idx`. */
export function allocWeightedSlot(p: number, idx: number, weights: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += Math.max(0.01, weights[i]);
  let start = 0;
  for (let i = 0; i < idx; i++) start += Math.max(0.01, weights[i]) / total;
  const span = Math.max(0.01, weights[idx] ?? 0.1) / total;
  return Math.max(0, Math.min(1, (p - start) / span));
}

function estimateStrokeWeight(el: TeachingBoardElementDto): number {
  const type = (el.type || 'bullet').toLowerCase();
  if (type === 'pen_circle' || type === 'pen_underline' || type === 'strike_out') return 0.55;
  if (type === 'erase_rect' || type === 'pointer_move' || type === 'arrow' || type === 'brace') return 0.72;
  if (type === 'heading') return 0.9;
  if (type === 'handwrite' || type === 'callout' || type === 'highlight' || type === 'bullet' || type === 'pdf_excerpt') {
    const words = (el.text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(0.85, Math.min(2.6, 0.75 + words * 0.14));
  }
  if (type === 'worked_array') {
    return Math.max(1.4, Math.min(3.4, 0.65 + (el.items?.length || 4) * 0.42));
  }
  if (type === 'table') {
    return Math.max(1.5, Math.min(3.5, 0.7 + (el.items?.length || 3) * 0.48));
  }
  if (type === 'flow' || type === 'sketch') {
    return type === 'sketch' ? 1.5 : Math.max(1.3, Math.min(3.0, 0.65 + (el.items?.length || el.layers?.length || 3) * 0.52));
  }
  if (type === 'tree_graph') {
    return Math.max(1.6, Math.min(3.4, 0.8 + ((el.items?.length || 4) + (el.layers?.length || 3)) * 0.24));
  }
  if (type === 'balance_scale') {
    return 2.1;
  }
  if (type === 'timeline_bars') {
    return Math.max(1.5, Math.min(3.2, 0.8 + (el.items?.length || 3) * 0.44));
  }
  if (type === 'vector_scene') {
    return Math.max(1.5, Math.min(3.8, 0.8 + (el.vectorOps?.length || 6) * 0.18));
  }
  if (type === 'grid_matrix') {
    return Math.max(1.5, Math.min(3.8, 0.8 + (el.items?.length || 3) * 0.55));
  }
  if (type === 'math_plot') {
    return Math.max(1.6, Math.min(3.5, 1.3 + (el.items?.length || 2) * 0.25));
  }
  if (type === 'diagram') {
    return Math.max(1.6, Math.min(4.0, 0.8 + ((el.items?.length || 4) + (el.layers?.length || 3)) * 0.25));
  }
  if (type === 'code_spotlight' || type === 'code') {
    const lines = (el.text || '').split('\n').filter(Boolean).length;
    return Math.max(1.2, Math.min(3.0, 0.7 + lines * 0.36));
  }
  return 1.3;
}

/**
 * Builds a strict single-writer sequential timeline across step elements so two strokes
 * never draw simultaneously while still honoring spoken word anchor ordering.
 */
export function computeStepElementSchedule(
  elements: TeachingBoardElementDto[],
  tokens: string[],
  wordTimings: VoiceWordTimingDto[] | undefined,
  resolveTrigger: (
    triggerWord: string | undefined,
    elIdx: number,
    count: number,
    tokens: string[],
    wordTimings?: VoiceWordTimingDto[]
  ) => number
): ScheduledElementWindow[] {
  const count = elements.length;
  if (count === 0) return [];

  const desiredStarts = elements.map((el, i) =>
    resolveTrigger(el.triggerWord, i, count, tokens, wordTimings)
  );
  const idToIdx = new Map<string, number>();
  elements.forEach((el, idx) => {
    if (el.id && !el.targetId) idToIdx.set(el.id, idx);
  });

  // Order cleanly: base primitives ordered primarily by desired cue then original index,
  // with targetId overlays queued cleanly after their target dependency.
  const baseOrder = elements
    .map((_, idx) => idx)
    .filter((idx) => !elements[idx].targetId)
    .sort((a, b) => desiredStarts[a] - desiredStarts[b] || a - b);
  const overlayOrder = elements
    .map((_, idx) => idx)
    .filter((idx) => Boolean(elements[idx].targetId))
    .sort((a, b) => desiredStarts[a] - desiredStarts[b] || a - b);

  // Interleave each overlay right after its target (or append if independent)
  const ordered: number[] = [];
  const usedOverlays = new Set<number>();
  for (const bIdx of baseOrder) {
    ordered.push(bIdx);
    for (const oIdx of overlayOrder) {
      if (usedOverlays.has(oIdx)) continue;
      if (idToIdx.get(elements[oIdx].targetId!) === bIdx) {
        ordered.push(oIdx);
        usedOverlays.add(oIdx);
      }
    }
  }
  for (const oIdx of overlayOrder) {
    if (!usedOverlays.has(oIdx)) ordered.push(oIdx);
  }

  const liftGap = count > 1 ? Math.min(0.014, 0.12 / count) : 0;
  const maxTimeline = 0.94;
  const usableDrawBudget = Math.max(0.45, 0.88 - liftGap * Math.max(0, count - 1));
  const weights = ordered.map((idx) => estimateStrokeWeight(elements[idx]));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  const weightDenominator = Math.max(totalWeight, 4.2);
  const plannedSpans = ordered.map((_, seqPos) =>
    Math.max(0.032, usableDrawBudget * (weights[seqPos] / weightDenominator))
  );

  // Suffix sums reserve guaranteed non-overlapping budget so later elements never clip
  const remainingNeeded = new Array<number>(ordered.length).fill(0);
  for (let s = ordered.length - 1; s >= 0; s--) {
    const tail = s + 1 < ordered.length ? remainingNeeded[s + 1] + liftGap : 0;
    remainingNeeded[s] = plannedSpans[s] + tail;
  }

  const schedule = new Array<ScheduledElementWindow>(count);
  let cursor = 0;
  ordered.forEach((origIdx, seqPos) => {
    const desired = Math.max(0, Math.min(0.86, desiredStarts[origIdx] ?? 0));
    const maxSafeStart = Math.max(cursor, maxTimeline - remainingNeeded[seqPos]);
    const triggerRatio = Math.min(maxSafeStart, Math.max(cursor, desired));
    const maxAllowedSpan = Math.max(0.032, maxTimeline - triggerRatio - (remainingNeeded[seqPos] - plannedSpans[seqPos]));
    const animSpan = Math.min(plannedSpans[seqPos], maxAllowedSpan);
    schedule[origIdx] = { triggerRatio, animSpan };
    cursor = triggerRatio + animSpan + liftGap;
  });

  return schedule;
}

/**
 * Draws any rectangular shape strictly outline-first (`0..0.68`) followed by progressive
 * diagonal marker-hachure fill (`0.68..1.0`) when highlighted, returning exact active nib Tip.
 */
export function drawSketchFilledRect(
  ctx: CanvasRenderingContext2D,
  cacheKey: string,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  strokeColor: string,
  fillColor: string,
  highlighted: boolean,
  strokeWidth: number,
  roughness: number,
  seed: number,
  getDrawable: (k: string, build: () => Drawable) => Drawable,
  gen: { rectangle: (rx: number, ry: number, rw: number, rh: number, opts?: Record<string, unknown>) => Drawable }
): InkTip | null {
  const outlineEnd = highlighted ? 0.68 : 1.0;
  const outlineProg = Math.max(0, Math.min(1, p / outlineEnd));
  const outline = getDrawable(`${cacheKey}_ol`, () =>
    gen.rectangle(x, y, w, h, { roughness, seed })
  );
  const olTip = drawRoughDrawableProgressively(ctx, outline, outlineProg, strokeColor, strokeWidth);

  if (!highlighted || p <= outlineEnd) {
    return olTip;
  }

  const hatchProg = Math.max(0, Math.min(1, (p - outlineEnd) / (1 - outlineEnd)));
  const hatch = getDrawable(`${cacheKey}_ht`, () =>
    gen.rectangle(x + 3, y + 3, Math.max(6, w - 6), Math.max(6, h - 6), {
      fill: fillColor,
      fillStyle: 'hachure',
      fillWeight: 2.1,
      hachureAngle: -38,
      hachureGap: 8.5,
      roughness: 0.75,
      stroke: 'none',
      strokeWidth: 0,
      seed: seed + 17,
    })
  );
  ctx.save();
  ctx.globalAlpha *= 0.24;
  const hatchTip = drawRoughDrawableProgressively(ctx, hatch, hatchProg, fillColor, 2.2);
  ctx.restore();
  return hatchTip || olTip;
}

/**
 * Splits escaped or flattened single-line snippets across indented, width-safe lines so
 * code written onto the whiteboard never crushes horizontally on line 1.
 */
export function wrapCodeSnippetLines(rawText: string, maxChars = 72, maxLines = 6): string[] {
  const normalized = (rawText || '')
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .trim();
  if (!normalized) return [];

  let sourceLines = normalized.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
  if (sourceLines.length === 1 && sourceLines[0].length > maxChars) {
    sourceLines = sourceLines[0]
      .replace(/;\s+/g, ';\n')
      .replace(/\{\s+/g, '{\n  ')
      .replace(/\s*\}\s*/g, '\n}\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
  }

  const out: string[] = [];
  for (const rawLine of sourceLines) {
    let rem = rawLine;
    while (rem.length > maxChars && out.length < maxLines) {
      const slice = rem.slice(0, maxChars);
      let breakAt = Math.max(slice.lastIndexOf(' '), slice.lastIndexOf(','), slice.lastIndexOf(';'));
      if (breakAt < Math.floor(maxChars * 0.45)) breakAt = maxChars;
      out.push(rem.slice(0, breakAt).trimEnd());
      rem = `  ${rem.slice(breakAt).trimStart()}`;
    }
    if (rem.trim() && out.length < maxLines) {
      out.push(rem);
    }
    if (out.length >= maxLines) break;
  }
  return out;
}
