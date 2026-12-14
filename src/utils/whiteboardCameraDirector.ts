import type { TeachingBoardElementDto, TeachingBoardStepDto } from '../services/apiTypes';
import type { BoardRect } from './teachingWhiteboard';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function findFocusElement(
  elements: TeachingBoardElementDto[],
  elementId?: string
): TeachingBoardElementDto | undefined {
  if (!elementId) return undefined;
  const hit = elements.find((el, idx) => el.id === elementId || `__idx_${idx}` === elementId);
  if (!hit) return undefined;
  if (hit.targetId) {
    const base = elements.find((el) => el.id === hit.targetId);
    if (base) return base;
  }
  return hit;
}

function isColumnRightElement(el: TeachingBoardElementDto): boolean {
  const z = (el.zone || '').toLowerCase();
  if (z === 'right_notes') return true;
  if (z === 'left_visual' || z === 'bottom_code') return false;
  return (el.x ?? 48) + (el.width ?? 340) * 0.5 >= 520;
}

/**
 * Computes a calm, studio-grade macro-region camera framing rect (Zone Establishing ->
 * Left Visual Close-Up -> Right Notes Close-Up -> Bottom Wide -> Zone Reveal) without jitter.
 */
export function computeElementFocusRect(
  zoneRect: BoardRect,
  step: TeachingBoardStepDto | undefined,
  stepProgress: number,
  activeElementId?: string,
  fallbackElementId?: string
): BoardRect {
  const elements = step?.elements || [];
  if (stepProgress <= 0.10 || stepProgress >= 0.87 || elements.length <= 2) {
    return zoneRect;
  }

  const targetEl = findFocusElement(elements, activeElementId) || findFocusElement(elements, fallbackElementId);
  if (!targetEl) {
    return zoneRect;
  }

  const type = (targetEl.type || '').toLowerCase();
  const elY = targetEl.y ?? 32;
  const elW = targetEl.width ?? 340;
  const elH = targetEl.height ?? (type === 'heading' ? 42 : 130);

  // Keep full zone framed while writing heading so context never jumps prematurely
  if (type === 'heading' || elY < 72) {
    return zoneRect;
  }

  const isBottomOrWide = (targetEl.zone || '').toLowerCase() === 'bottom_code' || elW >= 560;
  if (isBottomOrWide) {
    const closeW = Math.min(zoneRect.width - 20, Math.max(820, elW + 96));
    const closeH = Math.min(zoneRect.height - 20, Math.max(320, elH + 140));
    const cy = zoneRect.y + 22 + elY + elH * 0.5;
    const minY = (targetEl.zone || '').toLowerCase() === 'bottom_code' ? zoneRect.y + 84 : zoneRect.y + 8;
    return {
      x: zoneRect.x + Math.round((zoneRect.width - closeW) * 0.5),
      y: clamp(Math.round(cy - closeH * 0.5), minY, zoneRect.y + zoneRect.height - closeH - 4),
      width: closeW,
      height: closeH,
    };
  }

  const isRightColumn = isColumnRightElement(targetEl);
  let colBottom = elY + elH + 22;
  for (const el of elements) {
    const t = (el.type || '').toLowerCase();
    if (t === 'heading' || el.targetId || t === 'arrow' || t === 'pointer_move') continue;
    const w = el.width ?? 340;
    if ((el.zone || '').toLowerCase() === 'bottom_code' || w >= 560) continue;
    if (isColumnRightElement(el) !== isRightColumn) continue;
    const h = el.height ?? (t === 'handwrite' ? 40 : 140);
    colBottom = Math.max(colBottom, (el.y ?? 92) + h + 22);
  }

  const closeW = Math.min(zoneRect.width - 32, isRightColumn ? 630 : 650);
  const closeH = Math.min(zoneRect.height - 8, Math.max(360, Math.round(colBottom + 44)));
  const focusY = zoneRect.y + 4;
  const focusX = isRightColumn
    ? zoneRect.x + zoneRect.width - closeW - 12
    : zoneRect.x + 12;

  return { x: focusX, y: focusY, width: closeW, height: closeH };
}

/** Quantizes camera focus into coarse macro buckets (left / right / bottom / zone) to eliminate jitter. */
export function getCameraFocusKey(stepIndex: number, rect: BoardRect): string {
  return `s${stepIndex}_${Math.round(rect.x / 160)}_${Math.round(rect.y / 140)}_${Math.round(rect.width / 140)}_${Math.round(rect.height / 140)}`;
}
