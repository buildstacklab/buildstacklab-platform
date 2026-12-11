import type { InkTip } from './handwritingInk';

export type HandSpriteMode = 'marker' | 'eraser';

export interface HandSpriteSpec {
  src: string;
  renderWidth: number;
  renderHeight: number;
  /** Normalized [0..1] X coordinate of nib/felt contact inside the sprite image. */
  anchorX: number;
  /** Normalized [0..1] Y coordinate of nib/felt contact inside the sprite image. */
  anchorY: number;
}

export const HAND_SPRITE_SPECS: Record<HandSpriteMode, HandSpriteSpec> = {
  marker: {
    src: '/assets/whiteboard/hand-marker.png',
    renderWidth: 450,
    renderHeight: 424,
    anchorX: 0.0143,
    anchorY: 0.0795,
  },
  eraser: {
    src: '/assets/whiteboard/hand-eraser.png',
    renderWidth: 405,
    renderHeight: 410,
    anchorX: 0.112,
    anchorY: 0.318,
  },
};

const loadedImages: Partial<Record<HandSpriteMode, HTMLImageElement>> = {};
const readyCallbacks = new Set<() => void>();
let loadStarted = false;

function allSpritesReady(): boolean {
  return (['marker', 'eraser'] as HandSpriteMode[]).every((mode) => isPhotoHandSpriteReady(mode));
}

/** Returns true when the requested decoded hand+forearm sprite image is ready for synchronous drawImage. */
export function isPhotoHandSpriteReady(mode: HandSpriteMode): boolean {
  const img = loadedImages[mode];
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

/**
 * Lazily preloads photographic transparent hand+forearm sprites and notifies callers
 * once decoding completes so paused initial frames redraw automatically.
 */
export function ensureWhiteboardHandSprites(onReady?: () => void): () => void {
  if (onReady) {
    if (allSpritesReady()) {
      onReady();
      return () => {};
    }
    readyCallbacks.add(onReady);
  }

  if (!loadStarted && typeof Image !== 'undefined') {
    loadStarted = true;
    (['marker', 'eraser'] as HandSpriteMode[]).forEach((mode) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        readyCallbacks.forEach((cb) => cb());
      };
      img.src = HAND_SPRITE_SPECS[mode].src;
      loadedImages[mode] = img;
    });
  }

  return () => {
    if (onReady) readyCallbacks.delete(onReady);
  };
}

/**
 * Computes pure transform geometry for anchoring a hand+forearm sprite so the marker nib
 * or felt eraser pad tracks `pt` with subtle natural wrist tilt and lift elevation.
 */
export function computePhotoHandPlacement(pt: InkTip, mode: HandSpriteMode, isActivelyWriting: boolean) {
  const spec = HAND_SPRITE_SPECS[mode];
  const isLifted = Boolean(pt.lifted) || !isActivelyWriting;
  const liftScale = isLifted ? 1.035 : 1.0;
  const drawW = spec.renderWidth * liftScale;
  const drawH = spec.renderHeight * liftScale;
  const rawAngle = pt.angle ?? 0;
  // Gentle clamped wrist micro-articulation keeps the forearm naturally grounded off-frame
  const wristTilt = mode === 'eraser' ? Math.sin(rawAngle) * 0.03 : Math.cos(rawAngle) * 0.042;
  return {
    drawX: -drawW * spec.anchorX,
    drawY: -drawH * spec.anchorY,
    drawW,
    drawH,
    wristTilt,
    isLifted,
  };
}

/**
 * Composites the photographic transparent hand+forearm sprite over `pt` when decoded.
 * Returns false in headless tests or before image decode completes so callers can fall back cleanly.
 */
export function drawPhotoHandSpriteCursor(
  ctx: CanvasRenderingContext2D,
  pt: InkTip,
  mode: HandSpriteMode,
  isPaper: boolean,
  isActivelyWriting: boolean
): boolean {
  const img = loadedImages[mode];
  if (!img || !img.complete || img.naturalWidth === 0) {
    ensureWhiteboardHandSprites();
    return false;
  }

  const place = computePhotoHandPlacement(pt, mode, isActivelyWriting);
  ctx.save();
  ctx.translate(pt.x, pt.y);
  if (place.isLifted) {
    ctx.translate(4, -5);
  }
  ctx.rotate(place.wristTilt);

  ctx.globalAlpha = place.isLifted ? 0.91 : 0.99;
  ctx.shadowColor = isPaper
    ? place.isLifted
      ? 'rgba(15, 23, 42, 0.22)'
      : 'rgba(15, 23, 42, 0.16)'
    : 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = place.isLifted ? 24 : 11;
  ctx.shadowOffsetX = place.isLifted ? 14 : 6;
  ctx.shadowOffsetY = place.isLifted ? 18 : 7;

  ctx.drawImage(img, place.drawX, place.drawY, place.drawW, place.drawH);
  ctx.restore();
  return true;
}
