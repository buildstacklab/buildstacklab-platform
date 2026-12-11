import type { InkTip } from './handwritingInk';

export type VectorCursorTool = 'pencil' | 'eraser';

export interface VectorPencilPlacement {
  tool: VectorCursorTool;
  tilt: number;
  isLifted: boolean;
  offsetX: number;
  offsetY: number;
  alpha: number;
}

/**
 * Computes pure vector geometry for a lightweight mechanical pencil / studio eraser cursor
 * anchored strictly at `(pt.x, pt.y)` with no external bitmap images.
 */
export function computeVectorPencilPlacement(
  pt: InkTip,
  isActivelyWriting: boolean
): VectorPencilPlacement {
  const tool: VectorCursorTool = pt.tool === 'eraser' ? 'eraser' : 'pencil';
  const isLifted = Boolean(pt.lifted) || !isActivelyWriting;
  const rawAngle = pt.angle ?? 0;
  const tilt =
    tool === 'eraser'
      ? -Math.PI * 0.2 + Math.sin(rawAngle) * 0.08
      : -Math.PI * 0.29 + Math.cos(rawAngle) * 0.11;
  return {
    tool,
    tilt,
    isLifted,
    offsetX: isLifted ? 3 : 0,
    offsetY: isLifted ? -4 : 0,
    alpha: isLifted ? 0.56 : 0.96,
  };
}

/**
 * Draws a crisp vector pencil (or studio eraser block when `pt.tool === 'eraser'`)
 * directly onto a 2D canvas without importing any external images.
 */
export function drawVectorPencilCursor(
  ctx: CanvasRenderingContext2D,
  pt: InkTip,
  isPaper: boolean,
  isActivelyWriting = true
): void {
  const place = computeVectorPencilPlacement(pt, isActivelyWriting);
  ctx.save();
  ctx.translate(pt.x + place.offsetX, pt.y + place.offsetY);
  ctx.rotate(place.tilt);
  ctx.globalAlpha *= place.alpha;

  if (place.tool === 'eraser') {
    ctx.fillStyle = isPaper ? '#F8FAFC' : '#E2E8F0';
    ctx.strokeStyle = isPaper ? '#475569' : '#94A3B8';
    ctx.lineWidth = 1.4;
    ctx.fillRect(0, -8, 28, 16);

    ctx.fillStyle = isPaper ? '#FDA4AF' : '#F472B6';
    ctx.fillRect(0, -8, 8, 16);

    ctx.fillStyle = isPaper ? '#1D4ED8' : '#3B82F6';
    ctx.fillRect(10, -8, 12, 16);

    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(28, -8);
    ctx.lineTo(28, 8);
    ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Fine sharpened wood cone (3 -> 12px) and graphite lead tip (0 -> 4px)
  ctx.fillStyle = isPaper ? '#E7C99B' : '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(12, -3.4);
  ctx.lineTo(12, 3.4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isPaper ? '#18181B' : '#93C5FD';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(4.2, -1.2);
  ctx.lineTo(4.2, 1.2);
  ctx.closePath();
  ctx.fill();

  // Hexagonal matte pencil body (12 -> 56px)
  ctx.fillStyle = isPaper ? '#F59E0B' : '#3B82F6';
  ctx.fillRect(12, -3.4, 44, 6.8);

  ctx.fillStyle = isPaper ? '#FBBF24' : '#60A5FA';
  ctx.fillRect(12, -3.4, 44, 2.2);

  ctx.fillStyle = isPaper ? '#D97706' : '#1D4ED8';
  ctx.fillRect(12, 1.4, 44, 2.0);

  // Subtle brass ferrule & pink cap eraser (56 -> 68px)
  ctx.fillStyle = isPaper ? '#94A3B8' : '#CBD5E1';
  ctx.fillRect(56, -3.5, 5, 7.0);

  ctx.fillStyle = isPaper ? '#FB7185' : '#F472B6';
  ctx.fillRect(61, -3.2, 6, 6.4);

  ctx.restore();
}
