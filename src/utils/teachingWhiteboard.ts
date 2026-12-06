import type { TeachingBoardElementDto, TeachingBoardStepDto } from '../services/apiTypes';

export interface TeachingPoint {
  x: number;
  y: number;
}

export interface TeachingStroke {
  points: TeachingPoint[];
  color: string;
  width: number;
  isHighlighter?: boolean;
  isEraser?: boolean;
}

export type TeachingTool = 'pan' | 'pen' | 'highlighter' | 'eraser';

export const STEP_BAND_HEIGHT = 480;
export const BOARD_CONTENT_WIDTH = 1040;

interface Palette {
  bg: string;
  grid: string;
  sectionBg: string;
  sectionBorder: string;
  textPrimary: string;
  textSecondary: string;
  codeBg: string;
  codeText: string;
  accents: Record<string, { stroke: string; fill: string; text: string }>;
}

const DARK_PALETTE: Palette = {
  bg: '#0B1120',
  grid: 'rgba(148, 163, 184, 0.14)',
  sectionBg: 'rgba(15, 23, 42, 0.72)',
  sectionBorder: 'rgba(148, 163, 184, 0.22)',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  codeBg: '#111827',
  codeText: '#86EFAC',
  accents: {
    slate: { stroke: '#94A3B8', fill: 'rgba(148, 163, 184, 0.12)', text: '#E2E8F0' },
    blue: { stroke: '#60A5FA', fill: 'rgba(59, 130, 246, 0.14)', text: '#93C5FD' },
    green: { stroke: '#4ADE80', fill: 'rgba(34, 197, 94, 0.14)', text: '#86EFAC' },
    amber: { stroke: '#FBBF24', fill: 'rgba(245, 158, 11, 0.14)', text: '#FDE68A' },
    red: { stroke: '#F87171', fill: 'rgba(239, 68, 68, 0.14)', text: '#FCA5A5' },
    violet: { stroke: '#C084FC', fill: 'rgba(168, 85, 247, 0.14)', text: '#D8B4FE' },
  },
};

const LIGHT_PALETTE: Palette = {
  bg: '#FFFFFF',
  grid: 'rgba(148, 163, 184, 0.25)',
  sectionBg: 'rgba(248, 250, 252, 0.88)',
  sectionBorder: 'rgba(203, 213, 225, 0.9)',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  codeBg: '#0F172A',
  codeText: '#A7F3D0',
  accents: {
    slate: { stroke: '#475569', fill: 'rgba(100, 116, 139, 0.10)', text: '#1E293B' },
    blue: { stroke: '#2563EB', fill: 'rgba(37, 99, 235, 0.10)', text: '#1D4ED8' },
    green: { stroke: '#16A34A', fill: 'rgba(22, 163, 74, 0.10)', text: '#15803D' },
    amber: { stroke: '#D97706', fill: 'rgba(217, 119, 6, 0.12)', text: '#B45309' },
    red: { stroke: '#DC2626', fill: 'rgba(220, 38, 38, 0.10)', text: '#B91C1C' },
    violet: { stroke: '#7C3AED', fill: 'rgba(124, 58, 237, 0.10)', text: '#6D28D9' },
  },
};

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [];
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function sliceTypedText(text: string, revealRatio: number): string {
  if (revealRatio >= 0.99) return text;
  const len = Math.max(0, Math.floor(text.length * Math.max(0, revealRatio)));
  return text.slice(0, len);
}

function drawStepElement(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  bandTop: number,
  progress: number,
  palette: Palette
) {
  if (progress <= 0.01) return;

  const p = Math.min(1, Math.max(0, progress));
  const type = (el.type || 'bullet').toLowerCase();
  const accent = palette.accents[(el.color || 'blue').toLowerCase()] || palette.accents.blue;
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  const w = el.width ?? 320;
  const h = el.height ?? 100;

  ctx.save();

  if (type === 'heading') {
    const label = sliceTypedText(el.text || '', p * 1.25);
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillStyle = accent.text;
    ctx.fillText(label, x, y + 20);
    const lineW = Math.min(480, Math.max(140, ctx.measureText(el.text || '').width + 16)) * Math.min(1, p * 1.4);
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(x + lineW, y + 30);
    ctx.stroke();
  } else if (type === 'highlight') {
    const sweep = Math.min(1, p * 1.4);
    drawRoundedRectPath(ctx, x, y, w * sweep, Math.max(46, h), 8);
    ctx.fillStyle = accent.fill;
    ctx.fill();
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (p > 0.2) {
      ctx.font = '600 15px Inter, system-ui, sans-serif';
      ctx.fillStyle = accent.text;
      const lines = wrapLines(ctx, el.text || '', w - 28).slice(0, 2);
      lines.forEach((line, idx) => ctx.fillText(line, x + 14, y + 28 + idx * 20));
    }
  } else if (type === 'box') {
    const borderProg = Math.min(1, p * 1.8);
    drawRoundedRectPath(ctx, x, y, w, h, 10);
    ctx.globalAlpha = 0.25 + 0.75 * borderProg;
    ctx.fillStyle = accent.fill;
    ctx.fill();
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (p > 0.22 && el.text) {
      ctx.globalAlpha = Math.min(1, (p - 0.22) * 3);
      ctx.font = '700 15px Inter, system-ui, sans-serif';
      ctx.fillStyle = accent.text;
      ctx.fillText(el.text, x + 14, y + 26, w - 28);
    }

    const items = el.items || [];
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.textPrimary;
    items.forEach((item, idx) => {
      const threshold = 0.32 + idx * 0.18;
      if (p > threshold) {
        ctx.globalAlpha = Math.min(1, (p - threshold) * 4);
        const clipped = wrapLines(ctx, `• ${item}`, w - 28).slice(0, 2);
        clipped.forEach((ln, sub) => {
          ctx.fillText(ln, x + 14, y + 52 + idx * 24 + sub * 16, w - 28);
        });
      }
    });
  } else if (type === 'arrow') {
    const x2 = el.x2 ?? x + 120;
    const y2 = bandTop + (el.y2 ?? el.y ?? 120);
    const t = Math.min(1, p * 1.4);
    const curX = x + (x2 - x) * t;
    const curY = y + (y2 - y) * t;

    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(curX, curY);
    ctx.stroke();

    if (t > 0.85) {
      const angle = Math.atan2(y2 - y, x2 - x);
      const headLen = 11;
      ctx.beginPath();
      ctx.moveTo(curX, curY);
      ctx.lineTo(curX - headLen * Math.cos(angle - Math.PI / 6), curY - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(curX, curY);
      ctx.lineTo(curX - headLen * Math.cos(angle + Math.PI / 6), curY - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }

    if (el.text && p > 0.45) {
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.fillStyle = accent.text;
      ctx.textAlign = 'center';
      ctx.fillText(el.text, (x + x2) / 2, (y + y2) / 2 - 10);
    }
  } else if (type === 'code') {
    drawRoundedRectPath(ctx, x, y, w, h, 8);
    ctx.fillStyle = palette.codeBg;
    ctx.fill();
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const rawLines = (el.text || '').split('\n');
    const typed = sliceTypedText(rawLines.join('\n'), Math.max(0, (p - 0.1) * 1.15));
    const lines = typed.split('\n');
    ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = palette.codeText;
    lines.forEach((line, idx) => {
      if (24 + idx * 19 < h - 8) {
        ctx.fillText(line, x + 16, y + 26 + idx * 19, w - 32);
      }
    });
  } else {
    // bullet
    const typed = sliceTypedText(el.text || '', p * 1.2);
    ctx.fillStyle = accent.stroke;
    ctx.beginPath();
    ctx.arc(x + 5, y + 10, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '500 15px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.textPrimary;
    const lines = wrapLines(ctx, typed, Math.max(320, BOARD_CONTENT_WIDTH - x - 40)).slice(0, 3);
    lines.forEach((ln, idx) => ctx.fillText(ln, x + 18, y + 15 + idx * 22));
  }

  ctx.restore();
}

export function renderTeachingBoardCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    steps: TeachingBoardStepDto[];
    activeStepIndex: number;
    stepProgress: number; // 0..1 within active step
    userStrokes: TeachingStroke[];
    activeUserStroke: TeachingStroke | null;
    pan: { x: number; y: number };
    zoom: number;
    isNightMode: boolean;
  }
) {
  const palette = opts.isNightMode ? DARK_PALETTE : LIGHT_PALETTE;
  ctx.save();
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle spatial dot grid in world space
  ctx.save();
  ctx.translate(opts.pan.x, opts.pan.y);
  ctx.scale(opts.zoom, opts.zoom);

  const gridSpacing = 28;
  const startWorldX = Math.floor(-opts.pan.x / opts.zoom / gridSpacing) * gridSpacing - gridSpacing;
  const startWorldY = Math.floor(-opts.pan.y / opts.zoom / gridSpacing) * gridSpacing - gridSpacing;
  const endWorldX = startWorldX + width / opts.zoom + gridSpacing * 3;
  const endWorldY = startWorldY + height / opts.zoom + gridSpacing * 3;

  ctx.fillStyle = palette.grid;
  for (let gx = startWorldX; gx <= endWorldX; gx += gridSpacing) {
    for (let gy = startWorldY; gy <= endWorldY; gy += gridSpacing) {
      ctx.fillRect(gx - 0.8, gy - 0.8, 1.6, 1.6);
    }
  }

  // Render completed steps + progressive active step
  opts.steps.forEach((step, idx) => {
    if (idx > opts.activeStepIndex) return;

    const bandTop = 28 + idx * STEP_BAND_HEIGHT;
    const isActive = idx === opts.activeStepIndex;
    const bandHeight = STEP_BAND_HEIGHT - 28;

    drawRoundedRectPath(ctx, 20, bandTop, BOARD_CONTENT_WIDTH, bandHeight, 12);
    ctx.fillStyle = palette.sectionBg;
    ctx.fill();
    ctx.strokeStyle = isActive ? palette.accents.blue.stroke : palette.sectionBorder;
    ctx.lineWidth = isActive ? 2 : 1;
    ctx.stroke();

    // Small step badge on top-right
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = isActive ? palette.accents.blue.text : palette.textSecondary;
    ctx.textAlign = 'right';
    ctx.fillText(`STEP ${idx + 1} / ${opts.steps.length}`, BOARD_CONTENT_WIDTH - 6, bandTop + 26);
    ctx.textAlign = 'left';

    const elements = step.elements || [];
    const stepProg = idx < opts.activeStepIndex ? 1 : opts.stepProgress;
    const count = Math.max(1, elements.length);
    elements.forEach((el, elIdx) => {
      const start = (elIdx / count) * 0.72;
      const span = 0.28 + (1 / count) * 0.35;
      const localProg = idx < opts.activeStepIndex ? 1 : (stepProg - start) / span;
      drawStepElement(ctx, el, bandTop + 16, localProg, palette);
    });
  });

  // Render learner's freehand annotations layered cleanly on top
  const allStrokes = opts.activeUserStroke ? [...opts.userStrokes, opts.activeUserStroke] : opts.userStrokes;
  for (const s of allStrokes) {
    if (!s.points || s.points.length === 0) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.isEraser ? palette.bg : s.color;
    ctx.globalAlpha = s.isHighlighter ? 0.34 : 1;
    ctx.lineWidth = s.isEraser ? s.width * 2.5 : s.isHighlighter ? s.width * 2.4 : s.width;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}
