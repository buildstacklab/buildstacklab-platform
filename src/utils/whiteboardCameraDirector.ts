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

/**
 * Computes a calm, stable macro-region camera framing rect (Zone Overview -> Left Visual ->
 * Right Notes -> Bottom Code) to eliminate rapid per-element camera thrashing.
 */
export function computeElementFocusRect(
  zoneRect: BoardRect,
  step: TeachingBoardStepDto | undefined,
  stepProgress: number,
  activeElementId?: string
): BoardRect {
  const elements = step?.elements || [];
  if (stepProgress <= 0.05 || stepProgress >= 0.87 || elements.length <= 2) {
    return zoneRect;
  }

  const targetEl = findFocusElement(elements, activeElementId);
  if (!targetEl) {
    return zoneRect;
  }

  const type = (targetEl.type || '').toLowerCase();
  const elX = targetEl.x ?? 48;
  const elY = targetEl.y ?? 32;
  const elW = targetEl.width ?? 340;
  const elH = targetEl.height ?? (type === 'heading' ? 42 : 130);

  // Keep full zone framed while writing heading so context never jumps prematurely
  if (type === 'heading' || elY < 72) {
    return zoneRect;
  }

  const isBottomOrWide = (targetEl.zone || '').toLowerCase() === 'bottom_code' || elW >= 560;
  if (isBottomOrWide) {
    const closeW = Math.min(zoneRect.width - 24, 1040);
    const closeH = Math.min(zoneRect.height - 16, 460);
    const cy = zoneRect.y + 22 + elY + elH * 0.5;
    return {
      x: zoneRect.x + Math.round((zoneRect.width - closeW) * 0.5),
      y: clamp(Math.round(cy - closeH * 0.5), zoneRect.y + 8, zoneRect.y + zoneRect.height - closeH - 8),
      width: closeW,
      height: closeH,
    };
  }

  const isRightColumn = (targetEl.zone || '').toLowerCase() === 'right_notes' || elX + elW * 0.5 >= 520;
  const closeW = Math.min(zoneRect.width - 32, 760);
  const closeH = Math.min(zoneRect.height - 16, 540);
  const focusY = zoneRect.y + Math.round((zoneRect.height - closeH) * 0.5);
  const focusX = isRightColumn
    ? zoneRect.x + zoneRect.width - closeW - 20
    : zoneRect.x + 16;

  return { x: focusX, y: focusY, width: closeW, height: closeH };
}

/** Quantizes camera focus into coarse macro buckets (left / right / bottom / zone) to eliminate jitter. */
export function getCameraFocusKey(stepIndex: number, rect: BoardRect): string {
  return `s${stepIndex}_${Math.round(rect.x / 180)}_${Math.round(rect.y / 160)}_${Math.round(rect.width / 160)}`;
}
