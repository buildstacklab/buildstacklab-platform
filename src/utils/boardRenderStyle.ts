/**
 * Shared rendering style tokens (`sketch` vs `enterprise`) orthogonal to Paper Ink / Chalkboard themes.
 * Uses a single active style context + cached 24x24 offscreen dot-grid tile for O(1) frame rendering.
 */

export type BoardRenderStyle = 'sketch' | 'enterprise';

export const ENTERPRISE_FONT_STACK = "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

let activeBoardRenderStyle: BoardRenderStyle = 'sketch';

export function getActiveBoardRenderStyle(): BoardRenderStyle {
  return activeBoardRenderStyle;
}

export function setActiveBoardRenderStyle(style: BoardRenderStyle): void {
  activeBoardRenderStyle = style;
}

export function isEnterpriseBoardStyle(): boolean {
  return activeBoardRenderStyle === 'enterprise';
}

const DOT_TILE_CACHE = new Map<string, HTMLCanvasElement>();

function getDotGridTile(isPaper: boolean): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = isPaper ? 'paper' : 'dark';
  const existing = DOT_TILE_CACHE.get(key);
  if (existing) return existing;

  const tile = document.createElement('canvas');
  tile.width = 24;
  tile.height = 24;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = isPaper ? 'rgba(100, 116, 139, 0.22)' : 'rgba(148, 163, 184, 0.16)';
  tctx.beginPath();
  tctx.arc(12, 12, 1.05, 0, Math.PI * 2);
  tctx.fill();
  DOT_TILE_CACHE.set(key, tile);
  return tile;
}

/** Paints a clean matte backdrop with a subtle 24px dot-grid pattern in O(1) using an offscreen tile. */
export function drawEnterpriseDotGridBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isPaper: boolean,
  pan: { x: number; y: number },
  zoom: number
): void {
  ctx.save();
  ctx.fillStyle = isPaper ? '#F8FAFC' : '#0F172A';
  ctx.fillRect(0, 0, width, height);

  const tile = getDotGridTile(isPaper);
  if (tile && typeof ctx.createPattern === 'function') {
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern) {
      if (typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
        const s = Math.max(0.5, Math.min(2, zoom));
        pattern.setTransform(new DOMMatrix().translate(pan.x, pan.y).scale(s, s));
      }
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
  }
  ctx.restore();
}

export function wrapEnterpriseLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  maxWidth: number
): { lines: string[]; width: number; height: number; lineHeight: number } {
  const clean = (text || '').trim();
  const lineHeight = Math.round(fontSize * 1.35);
  if (!clean) return { lines: [], width: 0, height: lineHeight, lineHeight };

  const safeMaxW = Math.max(36, maxWidth);
  const measure = (s: string): number =>
    typeof ctx.measureText === 'function' ? ctx.measureText(s).width : s.length * fontSize * 0.54;

  ctx.save();
  ctx.font = `500 ${fontSize}px ${ENTERPRISE_FONT_STACK}`;
  const paragraphs = clean.split(/\n+/);
  const lines: string[] = [];
  let maxLineW = 0;

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/);
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (current && measure(candidate) > safeMaxW) {
        lines.push(current);
        maxLineW = Math.max(maxLineW, measure(current));
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) {
      lines.push(current);
      maxLineW = Math.max(maxLineW, measure(current));
    }
  }
  ctx.restore();

  return {
    lines,
    width: Math.min(safeMaxW, maxLineW),
    height: Math.max(lineHeight, lines.length * lineHeight),
    lineHeight,
  };
}

/** Renders crisp sans-serif text with smooth clip-wipe reveal in Enterprise mode. */
export function drawEnterpriseTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  progress: number,
  opts: {
    color: string;
    fontSize?: number;
    maxWidth?: number;
    align?: 'left' | 'center' | 'right';
    weight?: number;
  }
): { width: number; height: number; tip: null } {
  const fontSize = opts.fontSize ?? 20;
  const maxWidth = opts.maxWidth ?? 680;
  const clamped = Math.max(0, Math.min(1, progress));
  const { lines, width, height, lineHeight } = wrapEnterpriseLines(ctx, text, fontSize, maxWidth);

  if (clamped <= 0.005 || lines.length === 0) {
    return { width, height, tip: null };
  }

  ctx.save();
  ctx.font = `${opts.weight ?? 500} ${fontSize}px ${ENTERPRISE_FONT_STACK}`;
  ctx.fillStyle = opts.color;
  ctx.textBaseline = 'top';
  ctx.globalAlpha *= Math.min(1, clamped * 2.2);

  const align = opts.align ?? 'left';
  if (typeof ctx.fillText === 'function') {
    lines.forEach((line, idx) => {
      const lineProg = Math.max(0, Math.min(1, (clamped * lines.length) - idx));
      if (lineProg <= 0.01) return;
      const ly = y + idx * lineHeight;
      const lw = typeof ctx.measureText === 'function' ? ctx.measureText(line).width : line.length * fontSize * 0.54;
      const lx =
        align === 'center'
          ? x + Math.max(0, (maxWidth - lw) * 0.5)
          : align === 'right'
            ? x + Math.max(0, maxWidth - lw)
            : x;
      ctx.save();
      ctx.globalAlpha *= Math.min(1, lineProg * 1.4);
      ctx.fillText(line, lx, ly);
      ctx.restore();
    });
  }
  ctx.restore();
  return { width, height, tip: null };
}
