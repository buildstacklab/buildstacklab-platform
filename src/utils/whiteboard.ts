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
