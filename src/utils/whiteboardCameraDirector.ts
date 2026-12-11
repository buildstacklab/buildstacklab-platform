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
 * Computes a calm close-up virtual camera framing rect for the actively drawing element
 * inside a zone, pulling smoothly back to the full zone at the opening and closing beats.
 */
export function computeElementFocusRect(
  zoneRect: BoardRect,
  step: TeachingBoardStepDto | undefined,
  stepProgress: number,
  activeElementId?: string
): BoardRect {
  const elements = step?.elements || [];
  if (stepProgress <= 0.04 || stepProgress >= 0.88 || elements.length === 0) {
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

  if (type === 'heading' || elY < 80) {
    return {
      x: zoneRect.x + 24,
      y: zoneRect.y + 6,
      width: Math.min(zoneRect.width - 40, 880),
      height: Math.min(zoneRect.height - 20, 410),
    };
  }

  const isBottomOrWide = (targetEl.zone || '').toLowerCase() === 'bottom_code' || elW >= 560;
  if (isBottomOrWide) {
    const closeW = Math.min(zoneRect.width - 32, 1020);
    const closeH = Math.min(zoneRect.height - 24, 430);
    const cy = zoneRect.y + 22 + elY + elH * 0.5;
    return {
      x: zoneRect.x + Math.round((zoneRect.width - closeW) * 0.5),
      y: clamp(Math.round(cy - closeH * 0.48), zoneRect.y + 8, zoneRect.y + zoneRect.height - closeH - 8),
      width: closeW,
      height: closeH,
    };
  }

  const isRightColumn = (targetEl.zone || '').toLowerCase() === 'right_notes' || elX + elW * 0.5 >= 520;
  const closeW = Math.min(zoneRect.width - 40, 720);
  const closeH = Math.min(zoneRect.height - 24, 440);
  const centerY = 22 + elY + elH * 0.5;
  const upperY = zoneRect.y + 12;
  const lowerY = zoneRect.y + Math.max(12, zoneRect.height - closeH - 12);
  const focusY = centerY >= zoneRect.height * 0.55 ? lowerY : upperY;
  const focusX = isRightColumn
    ? zoneRect.x + zoneRect.width - closeW - 24
    : zoneRect.x + 18;

  return { x: focusX, y: focusY, width: closeW, height: closeH };
}

/** Quantizes a close-up camera rectangle into coarse region buckets to eliminate micro-jitter. */
export function getCameraFocusKey(stepIndex: number, rect: BoardRect): string {
  return `s${stepIndex}_${Math.round(rect.x / 96)}_${Math.round(rect.y / 120)}_${Math.round(rect.width / 96)}`;
}
