export interface StrokePoint {
  x: number;
  y: number;
}

export interface Stroke {
  points: StrokePoint[];
  color: string;
  width: number;
  isHighlighter?: boolean;
  isEraser?: boolean;
}

export interface WhiteboardStoragePayload {
  strokes: Stroke[];
  pan?: { x: number; y: number };
  zoom?: number;
  isNightMode?: boolean;
}

export type WhiteboardTool = 'pen' | 'highlighter' | 'eraser' | 'pan';
export type EraserMode = 'area' | 'stroke';
export type SaveStatus = 'saved' | 'saving' | 'error';

export const LIGHT_COLORS = [
  { label: 'Charcoal', value: '#191919' },
  { label: 'Blue', value: '#2563EB' },
  { label: 'Green', value: '#16A34A' },
  { label: 'Red', value: '#DC2626' },
  { label: 'Purple', value: '#9333EA' },
  { label: 'Orange', value: '#D97706' },
];

export const NIGHT_COLORS = [
  { label: 'White', value: '#F8FAFC' },
  { label: 'Electric Blue', value: '#60A5FA' },
  { label: 'Mint Green', value: '#4ADE80' },
  { label: 'Pastel Red', value: '#F87171' },
  { label: 'Neon Violet', value: '#C084FC' },
  { label: 'Warm Amber', value: '#FBBF24' },
];

export const STROKE_WIDTHS = [
  { label: 'Fine', value: 2 },
  { label: 'Medium', value: 4 },
  { label: 'Bold', value: 8 },
];

export const ERASER_SIZES = [
  { label: '16px', value: 16, desc: 'Small (16px) - Fine precision' },
  { label: '36px', value: 36, desc: 'Medium (36px) - Standard erase' },
  { label: '72px', value: 72, desc: 'Large (72px) - Erase large area' },
  { label: '140px', value: 140, desc: 'Huge (140px) - Wipe huge space at once' },
];

export function isPointNearSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1) <= radius;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)) <= radius;
}

export function doesStrokeIntersectCircle(stroke: Stroke, cx: number, cy: number, radius: number): boolean {
  if (!stroke.points || stroke.points.length === 0) return false;
  const effectiveWidth = stroke.isEraser
    ? stroke.width <= 8
      ? stroke.width * 3
      : stroke.width
    : stroke.isHighlighter
    ? stroke.width * 2.5
    : stroke.width;
  const totalRadius = radius + effectiveWidth / 2;

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    return Math.hypot(cx - p.x, cy - p.y) <= totalRadius;
  }
  for (let i = 0; i < stroke.points.length - 1; i++) {
    const p1 = stroke.points[i];
    const p2 = stroke.points[i + 1];
    if (isPointNearSegment(cx, cy, p1.x, p1.y, p2.x, p2.y, totalRadius)) return true;
  }
  return false;
}

export function parseWhiteboardPayload(raw: string): WhiteboardStoragePayload {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return { strokes: parsed };
    if (parsed && Array.isArray(parsed.strokes)) return parsed;
  } catch (e) {
    console.warn('Failed to parse whiteboard data:', e);
  }
  return { strokes: [] };
}

export function resolveStrokeColor(color: string, isNightMode: boolean): string {
  const upper = color.toUpperCase();
  if (isNightMode) {
    if (upper === '#191919' || upper === '#000000') return '#F8FAFC';
  } else {
    if (upper === '#F8FAFC' || upper === '#FFFFFF') return '#191919';
  }
  return color;
}

export function getStrokeStyle(stroke: Pick<Stroke, 'color' | 'width' | 'isEraser' | 'isHighlighter'>, isNightMode: boolean) {
  const bg = isNightMode ? '#141416' : '#FFFFFF';
  if (stroke.isEraser) {
    return {
      color: bg,
      width: stroke.width <= 8 ? stroke.width * 3 : stroke.width,
      alpha: 1.0,
    };
  }
  if (stroke.isHighlighter) {
    return {
      color: resolveStrokeColor(stroke.color, isNightMode),
      width: stroke.width * 2.5,
      alpha: 0.35,
    };
  }
  return {
    color: resolveStrokeColor(stroke.color, isNightMode),
    width: stroke.width,
    alpha: 1.0,
  };
}

export function renderStrokesToContext(ctx: CanvasRenderingContext2D, strokes: Stroke[], isNightMode: boolean) {
  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length === 0) continue;
    const spec = getStrokeStyle(stroke, isNightMode);
    ctx.save();
    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = spec.color;
    ctx.fillStyle = spec.color;
    ctx.lineWidth = spec.width;
    ctx.globalAlpha = spec.alpha;

    if (stroke.points.length === 1) {
      const p = stroke.points[0];
      ctx.arc(p.x, p.y, spec.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length - 1; i++) {
        const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
        const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function computeStrokesBounds(strokes: Stroke[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  return { minX, minY, maxX, maxY };
}

export function exportWhiteboardToPng(strokes: Stroke[], filename: string, isNightMode: boolean) {
  if (strokes.length === 0) return;
  const { minX, minY, maxX, maxY } = computeStrokesBounds(strokes);
  const padding = 50;
  const exportW = Math.max(400, Math.ceil(maxX - minX + padding * 2));
  const exportH = Math.max(400, Math.ceil(maxY - minY + padding * 2));

  const offscreen = document.createElement('canvas');
  offscreen.width = exportW;
  offscreen.height = exportH;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = isNightMode ? '#141416' : '#FFFFFF';
  ctx.fillRect(0, 0, exportW, exportH);

  ctx.fillStyle = isNightMode ? '#2B2B30' : '#E2E8F0';
  const dotGap = 24;
  for (let x = dotGap; x < exportW; x += dotGap) {
    for (let y = dotGap; y < exportH; y += dotGap) {
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(padding - minX, padding - minY);
  renderStrokesToContext(ctx, strokes, isNightMode);
  ctx.restore();

  const a = document.createElement('a');
  a.href = offscreen.toDataURL('image/png');
  a.download = filename;
  a.click();
}

export function computeContentBounds(strokes: Stroke[], viewportHeight: number, panY: number) {
  let maxY = 0;
  for (const s of strokes) {
    for (const p of s.points) {
      if (p.y > maxY) maxY = p.y;
    }
  }
  const currentScrollDepth = Math.max(0, -panY);
  const totalContentHeight = Math.max(viewportHeight, maxY + 600, currentScrollDepth + viewportHeight + 600);
  return { maxY, viewportHeight, totalContentHeight };
}

export function computeZoomTransform(
  anchorX: number,
  anchorY: number,
  prevPan: StrokePoint,
  prevZoom: number,
  targetZoom: number
): { zoom: number; pan: StrokePoint } {
  const worldX = (anchorX - prevPan.x) / prevZoom;
  const worldY = (anchorY - prevPan.y) / prevZoom;
  return {
    zoom: targetZoom,
    pan: { x: anchorX - worldX * targetZoom, y: Math.min(40, anchorY - worldY * targetZoom) },
  };
}

export function computeAutoFrameTransform(
  strokeList: Stroke[],
  clientWidth: number,
  clientHeight: number
): { zoom: number; pan: StrokePoint } | null {
  if (strokeList.length === 0) return null;
  const { minX, minY, maxX, maxY } = computeStrokesBounds(strokeList);
  if (minX >= 20 && minY >= 20 && maxX <= clientWidth - 20 && maxY <= clientHeight - 20) {
    return null;
  }
  const width = Math.max(100, maxX - minX);
  const height = Math.max(100, maxY - minY);
  const padding = 60;
  const availW = Math.max(100, clientWidth - padding * 2);
  const availH = Math.max(100, clientHeight - padding * 2);
  const fitZoom = Math.max(0.4, Math.min(1.0, Math.min(availW / width, availH / height)));
  return {
    zoom: fitZoom,
    pan: {
      x: (clientWidth - width * fitZoom) / 2 - minX * fitZoom,
      y: Math.min(40, (clientHeight - height * fitZoom) / 2 - minY * fitZoom),
    },
  };
}

export function eraseStrokesAlongSegment(
  strokes: Stroke[],
  from: StrokePoint,
  to: StrokePoint,
  eraserSize: number
): { nextStrokes: Stroke[]; changed: boolean } {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.min(Math.ceil(dist / 10), 12));
  const radius = Math.max(eraserSize / 2, 10);

  let list = strokes;
  let changed = false;
  for (let step = 1; step <= steps; step++) {
    const cx = from.x + (to.x - from.x) * (step / steps);
    const cy = from.y + (to.y - from.y) * (step / steps);
    const remaining = list.filter((s) => !doesStrokeIntersectCircle(s, cx, cy, radius));
    if (remaining.length !== list.length) {
      list = remaining;
      changed = true;
    }
  }
  return { nextStrokes: list, changed };
}

export function drawWhiteboardFrame(
  canvas: HTMLCanvasElement,
  strokes: Stroke[],
  pan: StrokePoint,
  zoom: number,
  isNightMode: boolean,
  showTopIndicator: boolean
) {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return;

  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(dpr, dpr);

  const cssWidth = canvas.width / dpr;
  const cssHeight = canvas.height / dpr;

  ctx.fillStyle = isNightMode ? '#141416' : '#FFFFFF';
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  const dotGap = 24 * zoom;
  const offsetX = ((pan.x % dotGap) + dotGap) % dotGap;
  const offsetY = ((pan.y % dotGap) + dotGap) % dotGap;
  const dotR = isNightMode ? Math.max(0.75, Math.min(1.5, zoom)) : Math.min(zoom, 1.2);
  ctx.fillStyle = isNightMode ? '#2B2B30' : '#E2E8F0';

  for (let x = offsetX - dotGap; x <= cssWidth + dotGap; x += dotGap) {
    for (let y = offsetY - dotGap; y <= cssHeight + dotGap; y += dotGap) {
      ctx.beginPath();
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (showTopIndicator && pan.y >= -20 && pan.y <= cssHeight) {
    ctx.save();
    ctx.strokeStyle = isNightMode ? '#2B2B30' : '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, pan.y);
    ctx.lineTo(cssWidth, pan.y);
    ctx.stroke();
    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px sans-serif';
    ctx.fillText('Top of Whiteboard', 14, Math.max(12, pan.y - 4));
    ctx.restore();
  }

  ctx.save();
  ctx.translate(pan.x, pan.y);
  ctx.scale(zoom, zoom);
  renderStrokesToContext(ctx, strokes, isNightMode);
  ctx.restore();
}

function withLiveCanvasTransform(
  canvas: HTMLCanvasElement,
  pan: StrokePoint,
  zoom: number,
  draw: (ctx: CanvasRenderingContext2D) => void
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  ctx.translate(pan.x, pan.y);
  ctx.scale(zoom, zoom);
  draw(ctx);
  ctx.restore();
}

export function drawLiveStrokePoint(
  canvas: HTMLCanvasElement,
  pan: StrokePoint,
  zoom: number,
  p: StrokePoint,
  stroke: Pick<Stroke, 'color' | 'width' | 'isEraser' | 'isHighlighter'>,
  isNightMode: boolean
) {
  withLiveCanvasTransform(canvas, pan, zoom, (ctx) => {
    const spec = getStrokeStyle(stroke, isNightMode);
    ctx.fillStyle = spec.color;
    ctx.globalAlpha = spec.alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, spec.width / 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function drawLiveStrokeSegment(
  canvas: HTMLCanvasElement,
  pan: StrokePoint,
  zoom: number,
  p1: StrokePoint,
  p2: StrokePoint,
  p3: StrokePoint | null,
  stroke: Pick<Stroke, 'color' | 'width' | 'isEraser' | 'isHighlighter'>,
  isNightMode: boolean
) {
  withLiveCanvasTransform(canvas, pan, zoom, (ctx) => {
    const spec = getStrokeStyle(stroke, isNightMode);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = spec.color;
    ctx.lineWidth = spec.width;
    ctx.globalAlpha = spec.alpha;
    ctx.beginPath();
    if (p3) {
      ctx.moveTo((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      ctx.quadraticCurveTo(p2.x, p2.y, (p2.x + p3.x) / 2, (p2.y + p3.y) / 2);
    } else {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();
  });
}
