import { drawHandwrittenText } from './handwritingInk';

const GRAIN_TILE_SIZE = 192;
let cachedLightGrainCanvas: HTMLCanvasElement | null | undefined;
let cachedDarkGrainCanvas: HTMLCanvasElement | null | undefined;
const patternCache = new WeakMap<CanvasRenderingContext2D, { light?: CanvasPattern | null; dark?: CanvasPattern | null }>();

function hashNoise(idx: number): number {
  let x = (idx + 1) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

function buildGrainTileCanvas(isPaper: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = isPaper ? cachedLightGrainCanvas : cachedDarkGrainCanvas;
  if (cached !== undefined) return cached;

  const tile = document.createElement('canvas');
  tile.width = GRAIN_TILE_SIZE;
  tile.height = GRAIN_TILE_SIZE;
  const tCtx = tile.getContext('2d');
  if (!tCtx) {
    if (isPaper) cachedLightGrainCanvas = null;
    else cachedDarkGrainCanvas = null;
    return null;
  }

  // Deterministic paper tooth & subtle horizontal whiteboard enamel streaks
  const speckCount = 1150;
  for (let i = 0; i < speckCount; i++) {
    const x = Math.floor(hashNoise(i * 3) * GRAIN_TILE_SIZE);
    const y = Math.floor(hashNoise(i * 3 + 1) * GRAIN_TILE_SIZE);
    const alpha = 0.012 + hashNoise(i * 3 + 2) * 0.022;
    tCtx.fillStyle = isPaper
      ? `rgba(110, 96, 74, ${alpha.toFixed(3)})`
      : `rgba(148, 163, 184, ${(alpha * 0.85).toFixed(3)})`;
    tCtx.fillRect(x, y, i % 7 === 0 ? 2 : 1, 1);
  }

  for (let s = 0; s < 36; s++) {
    const sx = Math.floor(hashNoise(9000 + s * 3) * GRAIN_TILE_SIZE);
    const sy = Math.floor(hashNoise(9000 + s * 3 + 1) * GRAIN_TILE_SIZE);
    const len = 8 + Math.floor(hashNoise(9000 + s * 3 + 2) * 18);
    tCtx.strokeStyle = isPaper ? 'rgba(130, 114, 88, 0.018)' : 'rgba(226, 232, 240, 0.014)';
    tCtx.lineWidth = 0.8;
    tCtx.beginPath();
    tCtx.moveTo(sx, sy);
    tCtx.lineTo(sx + len, sy + (s % 2 === 0 ? 0.6 : -0.6));
    tCtx.stroke();
  }

  if (isPaper) cachedLightGrainCanvas = tile;
  else cachedDarkGrainCanvas = tile;
  return tile;
}

function getGrainPattern(ctx: CanvasRenderingContext2D, isPaper: boolean): CanvasPattern | null {
  if (typeof ctx.createPattern !== 'function') return null;
  let entry = patternCache.get(ctx);
  if (!entry) {
    entry = {};
    patternCache.set(ctx, entry);
  }
  const existing = isPaper ? entry.light : entry.dark;
  if (existing !== undefined) return existing;
  const tile = buildGrainTileCanvas(isPaper);
  const pattern = tile ? ctx.createPattern(tile, 'repeat') : null;
  if (isPaper) entry.light = pattern;
  else entry.dark = pattern;
  return pattern;
}

/**
 * Paints a continuous physical paper / dry-erase enamel whiteboard surface with subtle
 * directional studio lighting and cached micro-grain (omits SaaS dots during video playback).
 */
export function renderPhysicalBoardBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    backdropInner: string;
    backdropOuter: string;
    gridColor: string;
    pan: { x: number; y: number };
    zoom: number;
    isPaper: boolean;
    showReferenceGrid: boolean;
  }
) {
  const lightCenterX = width * 0.38;
  const lightCenterY = height * 0.34;
  const bgGrad = ctx.createRadialGradient(
    lightCenterX,
    lightCenterY,
    Math.min(width, height) * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.86
  );
  bgGrad.addColorStop(0, opts.backdropInner);
  bgGrad.addColorStop(1, opts.backdropOuter);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const grain = getGrainPattern(ctx, opts.isPaper);
  if (grain) {
    ctx.save();
    ctx.translate(opts.pan.x, opts.pan.y);
    ctx.scale(opts.zoom, opts.zoom);
    ctx.fillStyle = grain;
    const invZoom = 1 / Math.max(0.15, opts.zoom);
    const wx = -opts.pan.x * invZoom;
    const wy = -opts.pan.y * invZoom;
    ctx.fillRect(wx, wy, width * invZoom, height * invZoom);
    ctx.restore();
  }

  if (opts.showReferenceGrid) {
    ctx.save();
    ctx.translate(opts.pan.x, opts.pan.y);
    ctx.scale(opts.zoom, opts.zoom);
    const gridSpacing = 32;
    const startWorldX = Math.floor(-opts.pan.x / opts.zoom / gridSpacing) * gridSpacing - gridSpacing;
    const startWorldY = Math.floor(-opts.pan.y / opts.zoom / gridSpacing) * gridSpacing - gridSpacing;
    const endWorldX = startWorldX + width / opts.zoom + gridSpacing * 3;
    const endWorldY = startWorldY + height / opts.zoom + gridSpacing * 3;
    ctx.fillStyle = opts.gridColor;
    for (let gx = startWorldX; gx <= endWorldX; gx += gridSpacing) {
      for (let gy = startWorldY; gy <= endWorldY; gy += gridSpacing) {
        ctx.fillRect(gx - 0.7, gy - 0.7, 1.4, 1.4);
      }
    }
    ctx.restore();
  }
}

/**
 * Renders subtle hand-sketched margin framing for a continuous board beat (no dashboard
 * card box or UI chrome, keeping ink anchored directly on the unified whiteboard sheet).
 */
export function drawSeamlessZoneMargin(
  ctx: CanvasRenderingContext2D,
  idx: number,
  bandTop: number,
  slideHeight: number,
  contentWidth: number,
  zoneGap: number,
  isPaper: boolean,
  isContinuousBoard: boolean
) {
  ctx.save();
  if (isContinuousBoard && (idx + 1) % 3 !== 0) {
    const foldX = contentWidth + Math.round(zoneGap * 0.45);
    ctx.strokeStyle = isPaper ? 'rgba(130, 114, 88, 0.16)' : 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(foldX, bandTop + 18);
    ctx.lineTo(foldX, bandTop + slideHeight - 18);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.globalAlpha = isPaper ? 0.44 : 0.52;
  drawHandwrittenText(ctx, `#${idx + 1}`, contentWidth - 78, bandTop + 16, 1, {
    color: isPaper ? '#64748B' : '#94A3B8',
    fontSize: 15,
    maxWidth: 64,
    style: 'print',
    penWidth: 2.0,
  });
  ctx.restore();
}
