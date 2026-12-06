import type {
  TeachingBoardElementDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../services/apiTypes';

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

export const STUDIO_SLIDE_WIDTH = 1120;
export const STUDIO_SLIDE_HEIGHT = 620;
export const STEP_BAND_HEIGHT = 620;
export const BOARD_CONTENT_WIDTH = 1120;

interface AccentStyle {
  stroke: string;
  fill: string;
  text: string;
}

interface Palette {
  bg: string;
  backdropInner: string;
  backdropOuter: string;
  grid: string;
  sectionBg: string;
  sectionBorder: string;
  footerBg: string;
  textPrimary: string;
  textSecondary: string;
  codeBg: string;
  codeText: string;
  codeDim: string;
  accents: Record<string, AccentStyle>;
}

const DARK_PALETTE: Palette = {
  bg: '#060B16',
  backdropInner: '#0F172A',
  backdropOuter: '#060B16',
  grid: 'rgba(148, 163, 184, 0.11)',
  sectionBg: 'rgba(13, 20, 36, 0.94)',
  sectionBorder: 'rgba(148, 163, 184, 0.22)',
  footerBg: 'rgba(15, 23, 42, 0.92)',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  codeBg: '#090F1D',
  codeText: '#86EFAC',
  codeDim: 'rgba(148, 163, 184, 0.36)',
  accents: {
    slate: { stroke: '#94A3B8', fill: 'rgba(148, 163, 184, 0.12)', text: '#E2E8F0' },
    blue: { stroke: '#60A5FA', fill: 'rgba(59, 130, 246, 0.14)', text: '#93C5FD' },
    green: { stroke: '#4ADE80', fill: 'rgba(34, 197, 94, 0.14)', text: '#86EFAC' },
    amber: { stroke: '#FBBF24', fill: 'rgba(245, 158, 11, 0.15)', text: '#FDE68A' },
    red: { stroke: '#F87171', fill: 'rgba(239, 68, 68, 0.16)', text: '#FCA5A5' },
    violet: { stroke: '#C084FC', fill: 'rgba(168, 85, 247, 0.15)', text: '#D8B4FE' },
  },
};

const LIGHT_PALETTE: Palette = {
  bg: '#F1F5F9',
  backdropInner: '#FFFFFF',
  backdropOuter: '#E2E8F0',
  grid: 'rgba(100, 116, 139, 0.18)',
  sectionBg: 'rgba(255, 255, 255, 0.97)',
  sectionBorder: 'rgba(148, 163, 184, 0.45)',
  footerBg: 'rgba(248, 250, 252, 0.96)',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  codeBg: '#0F172A',
  codeText: '#A7F3D0',
  codeDim: 'rgba(148, 163, 184, 0.42)',
  accents: {
    slate: { stroke: '#475569', fill: 'rgba(100, 116, 139, 0.10)', text: '#1E293B' },
    blue: { stroke: '#2563EB', fill: 'rgba(37, 99, 235, 0.10)', text: '#1D4ED8' },
    green: { stroke: '#16A34A', fill: 'rgba(22, 163, 74, 0.10)', text: '#15803D' },
    amber: { stroke: '#D97706', fill: 'rgba(217, 119, 6, 0.12)', text: '#B45309' },
    red: { stroke: '#DC2626', fill: 'rgba(220, 38, 38, 0.10)', text: '#B91C1C' },
    violet: { stroke: '#7C3AED', fill: 'rgba(124, 58, 237, 0.10)', text: '#6D28D9' },
  },
};

export interface WordSyncSnapshot {
  tokens: string[];
  activeWordIndex: number;
  effectiveRatio: number;
}

function cleanToken(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Resolves exact active spoken word and normalized timeline progress using ElevenLabs timestamps
 * when available, or proportional estimation when running browser speech / scrubbed timeline.
 */
export function computeActiveWordState(
  step: TeachingBoardStepDto | undefined,
  stepProgress: number,
  currentMs?: number,
  wordTimings?: VoiceWordTimingDto[]
): WordSyncSnapshot {
  const narration = step?.narration?.trim() || '';
  if (wordTimings && wordTimings.length > 0 && typeof currentMs === 'number' && currentMs >= 0) {
    const tokens = wordTimings.map((w) => w.word);
    const totalMs = Math.max(wordTimings[wordTimings.length - 1].endMs || 1, (step?.durationSec || 30) * 1000);
    let activeIdx = 0;
    for (let i = 0; i < wordTimings.length; i++) {
      if (currentMs >= wordTimings[i].startMs) {
        activeIdx = i;
      } else {
        break;
      }
    }
    return {
      tokens,
      activeWordIndex: activeIdx,
      effectiveRatio: Math.max(0, Math.min(1, currentMs / totalMs)),
    };
  }

  const tokens = narration ? narration.split(/\s+/).filter(Boolean) : [];
  const ratio = Math.max(0, Math.min(1, stepProgress));
  const activeWordIndex = tokens.length > 0
    ? Math.min(tokens.length - 1, Math.floor(ratio * tokens.length))
    : -1;
  return { tokens, activeWordIndex, effectiveRatio: ratio };
}

function resolveTriggerRatio(
  triggerWord: string | undefined,
  elIdx: number,
  count: number,
  tokens: string[],
  wordTimings?: VoiceWordTimingDto[]
): number {
  const cleanTrigger = triggerWord ? cleanToken(triggerWord) : '';
  if (cleanTrigger) {
    if (wordTimings && wordTimings.length > 0) {
      const totalMs = Math.max(1, wordTimings[wordTimings.length - 1].endMs);
      const hitIdx = wordTimings.findIndex((w) => {
        const cw = cleanToken(w.word);
        return cw === cleanTrigger || (cleanTrigger.length >= 4 && cw.includes(cleanTrigger));
      });
      if (hitIdx >= 0) {
        return Math.min(0.88, wordTimings[hitIdx].startMs / totalMs);
      }
    }
    if (tokens.length > 0) {
      const hitIdx = tokens.findIndex((t) => {
        const ct = cleanToken(t);
        return ct === cleanTrigger || (cleanTrigger.length >= 4 && ct.includes(cleanTrigger));
      });
      if (hitIdx >= 0) {
        return Math.min(0.86, hitIdx / tokens.length);
      }
    }
  }
  return elIdx === 0 ? 0 : Math.min(0.74, (elIdx / Math.max(1, count)) * 0.68);
}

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

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const rad = Math.min(r, safeW / 2, safeH / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + safeW - rad, y);
  ctx.quadraticCurveTo(x + safeW, y, x + safeW, y + rad);
  ctx.lineTo(x + safeW, y + safeH - rad);
  ctx.quadraticCurveTo(x + safeW, y + safeH, x + safeW - rad, y + safeH);
  ctx.lineTo(x + rad, y + safeH);
  ctx.quadraticCurveTo(x, y + safeH, x, y + safeH - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function sliceTypedText(text: string, revealRatio: number): string {
  if (revealRatio >= 0.99) return text;
  const len = Math.max(0, Math.floor(text.length * Math.max(0, revealRatio)));
  return text.slice(0, len);
}

function drawHeading(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  p: number,
  accent: AccentStyle
) {
  const label = sliceTypedText(el.text || '', p * 1.4);
  ctx.font = '700 24px Inter, system-ui, sans-serif';
  ctx.fillStyle = accent.text;
  ctx.fillText(label, x, y + 22);
  const lineW = Math.min(540, Math.max(150, ctx.measureText(el.text || '').width + 16)) * easeOutCubic(p * 1.35);
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 33);
  ctx.lineTo(x + lineW, y + 33);
  ctx.stroke();
}

function drawWorkedArray(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
) {
  drawRoundedRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = palette.footerBg;
  ctx.fill();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  if (el.text) {
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = accent.text;
    ctx.fillText(el.text, x + 16, y + 24, w - 32);
  }

  const cells = el.items && el.items.length > 0 ? el.items : ['2', '7', '11', '15'];
  const activeSet = new Set(el.activeIndices || []);
  const cellCount = cells.length;
  const gap = 10;
  const innerW = w - 32;
  const cellW = Math.min(82, Math.max(46, (innerW - gap * (cellCount - 1)) / cellCount));
  const totalRowW = cellCount * cellW + (cellCount - 1) * gap;
  const startX = x + Math.max(16, (w - totalRowW) / 2);
  const cellY = y + 48;
  const cellH = Math.min(56, Math.max(40, h - 78));

  cells.forEach((val, idx) => {
    const enterThreshold = (idx / Math.max(1, cellCount)) * 0.45;
    if (p < enterThreshold) return;
    const cellAlpha = Math.min(1, (p - enterThreshold) * 3.5);
    const cx = startX + idx * (cellW + gap);
    const isHighlighted = activeSet.has(idx) && p > 0.35;

    ctx.save();
    ctx.globalAlpha = cellAlpha;

    // Index label above each cell
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = isHighlighted ? accent.text : palette.textSecondary;
    ctx.textAlign = 'center';
    ctx.fillText(`[${idx}]`, cx + cellW / 2, cellY - 6);

    drawRoundedRectPath(ctx, cx, cellY, cellW, cellH, 8);
    ctx.fillStyle = isHighlighted ? accent.fill : palette.codeBg;
    ctx.fill();
    ctx.strokeStyle = isHighlighted ? accent.stroke : palette.sectionBorder;
    ctx.lineWidth = isHighlighted ? 2.4 : 1.2;
    ctx.stroke();

    ctx.font = isHighlighted ? '700 17px "JetBrains Mono", monospace' : '600 15px "JetBrains Mono", monospace';
    ctx.fillStyle = isHighlighted ? accent.text : palette.textPrimary;
    ctx.fillText(String(val), cx + cellW / 2, cellY + cellH / 2 + 6, cellW - 8);

    if (isHighlighted) {
      const py = cellY + cellH + 14;
      ctx.fillStyle = accent.stroke;
      ctx.beginPath();
      ctx.moveTo(cx + cellW / 2, py - 8);
      ctx.lineTo(cx + cellW / 2 - 5, py);
      ctx.lineTo(cx + cellW / 2 + 5, py);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  });
}

function drawCodeSpotlight(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
) {
  drawRoundedRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = palette.codeBg;
  ctx.fill();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Studio window header dots
  const dotColors = ['#EF4444', '#FBBF24', '#22C55E'];
  dotColors.forEach((dc, idx) => {
    ctx.fillStyle = dc;
    ctx.beginPath();
    ctx.arc(x + 16 + idx * 14, y + 15, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  const allLines = (el.text || '').split('\n');
  const activeLines = new Set(el.activeIndices || []);
  const hasSpotlight = activeLines.size > 0 && p > 0.3;
  const lineH = 22;

  allLines.forEach((rawLine, idx) => {
    const lineStart = 0.05 + idx * 0.12;
    if (p < lineStart) return;
    const ly = y + 40 + idx * lineH;
    if (ly > y + h - 10) return;

    const isSpotlight = !hasSpotlight || activeLines.has(idx);
    if (hasSpotlight && activeLines.has(idx)) {
      drawRoundedRectPath(ctx, x + 8, ly - 15, w - 16, lineH, 5);
      ctx.fillStyle = accent.fill;
      ctx.fill();
      ctx.fillStyle = accent.stroke;
      ctx.fillRect(x + 8, ly - 15, 3, lineH);
    }

    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(`${idx + 1}`, x + 18, ly);

    const typedLine = sliceTypedText(rawLine, Math.min(1, (p - lineStart) * 3));
    ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = isSpotlight ? palette.codeText : palette.codeDim;
    ctx.fillText(typedLine, x + 42, ly, w - 58);
  });
}

function drawPdfExcerpt(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
) {
  ctx.globalAlpha = easeOutCubic(p * 2);
  drawRoundedRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = palette.footerBg;
  ctx.fill();
  ctx.strokeStyle = palette.sectionBorder;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Document quote bookmark bar
  ctx.fillStyle = accent.stroke;
  ctx.fillRect(x + 1, y + 8, 4, h - 16);

  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = accent.text;
  ctx.fillText((el.text || 'FROM DOCUMENT').toUpperCase(), x + 16, y + 24, w - 32);

  const excerptText = (el.items && el.items.length > 0 ? el.items.join(' ') : '') || '';
  const visible = sliceTypedText(excerptText, Math.max(0, (p - 0.12) * 1.4));
  ctx.font = 'italic 500 14px Inter, system-ui, sans-serif';
  ctx.fillStyle = palette.textPrimary;
  wrapLines(ctx, `"${visible}"`, w - 36).slice(0, 4).forEach((ln, idx) => {
    ctx.fillText(ln, x + 16, y + 52 + idx * 21, w - 32);
  });
}

function drawPenCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle
) {
  const sweep = easeOutCubic(p) * Math.PI * 2.12;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.max(18, w / 2);
  const ry = Math.max(14, h / 2);

  ctx.save();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.shadowColor = accent.stroke;
  ctx.shadowBlur = 8;

  const steps = Math.max(8, Math.floor(42 * (sweep / (Math.PI * 2.12))));
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const theta = -Math.PI * 0.55 + (sweep * i) / steps;
    const wobble = 1 + 0.03 * Math.sin(theta * 3);
    const px = cx + rx * wobble * Math.cos(theta);
    const py = cy + ry * wobble * Math.sin(theta);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPenUnderline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  p: number,
  accent: AccentStyle
) {
  const reach = w * easeOutCubic(p);
  if (reach < 4) return;
  ctx.save();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.shadowColor = accent.stroke;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(x, y + 4);
  ctx.quadraticCurveTo(x + reach * 0.5, y - 2, x + reach, y + 3);
  ctx.stroke();
  ctx.restore();
}

function drawCallout(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: AccentStyle,
  palette: Palette
) {
  ctx.globalAlpha = easeOutCubic(p * 2);
  drawRoundedRectPath(ctx, x, y, w, Math.max(54, h), 10);
  ctx.fillStyle = accent.fill;
  ctx.fill();
  ctx.strokeStyle = accent.stroke;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = accent.stroke;
  ctx.beginPath();
  ctx.arc(x + 22, y + Math.max(54, h) / 2, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 15px Inter, system-ui, sans-serif';
  ctx.fillStyle = palette.textPrimary;
  const visible = sliceTypedText(el.text || '', Math.max(0.15, p * 1.25));
  wrapLines(ctx, visible, w - 58).slice(0, 2).forEach((ln, idx) => {
    ctx.fillText(ln, x + 40, y + 32 + idx * 21, w - 54);
  });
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
    drawHeading(ctx, el, x, y, p, accent);
  } else if (type === 'worked_array') {
    drawWorkedArray(ctx, el, x, y, w, h, p, accent, palette);
  } else if (type === 'code_spotlight' || type === 'code') {
    drawCodeSpotlight(ctx, el, x, y, w, h, p, accent, palette);
  } else if (type === 'pdf_excerpt') {
    drawPdfExcerpt(ctx, el, x, y, w, h, p, accent, palette);
  } else if (type === 'pen_circle') {
    drawPenCircle(ctx, x, y, w, h, p, accent);
  } else if (type === 'pen_underline') {
    drawPenUnderline(ctx, x, y, w, p, accent);
  } else if (type === 'callout' || type === 'highlight') {
    drawCallout(ctx, el, x, y, w, h, p, accent, palette);
  } else if (type === 'box') {
    const borderProg = Math.min(1, p * 1.8);
    drawRoundedRectPath(ctx, x, y, w, h, 10);
    ctx.globalAlpha = 0.25 + 0.75 * borderProg;
    ctx.fillStyle = accent.fill;
    ctx.fill();
    ctx.strokeStyle = accent.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (p > 0.2 && el.text) {
      ctx.globalAlpha = Math.min(1, (p - 0.2) * 3.2);
      ctx.font = '700 15px Inter, system-ui, sans-serif';
      ctx.fillStyle = accent.text;
      ctx.fillText(el.text, x + 14, y + 26, w - 28);
    }
    const items = el.items || [];
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.textPrimary;
    items.forEach((item, idx) => {
      const threshold = 0.28 + idx * 0.16;
      if (p > threshold) {
        ctx.globalAlpha = Math.min(1, (p - threshold) * 4);
        wrapLines(ctx, `• ${item}`, w - 28).slice(0, 2).forEach((ln, sub) => {
          ctx.fillText(ln, x + 14, y + 52 + idx * 24 + sub * 16, w - 28);
        });
      }
    });
  } else if (type === 'arrow') {
    const x2 = el.x2 ?? x + 120;
    const y2 = bandTop + (el.y2 ?? el.y ?? 120);
    const t = easeOutCubic(Math.min(1, p * 1.4));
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
  } else {
    const typed = sliceTypedText(el.text || '', p * 1.25);
    ctx.fillStyle = accent.stroke;
    ctx.beginPath();
    ctx.arc(x + 5, y + 10, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '500 15px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.textPrimary;
    wrapLines(ctx, typed, Math.max(320, BOARD_CONTENT_WIDTH - x - 64)).slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln, x + 18, y + 15 + idx * 22);
    });
  }

  ctx.restore();
}

function getElementPointerTip(
  el: TeachingBoardElementDto,
  bandTop: number,
  localProg: number
): { x: number; y: number } {
  const type = (el.type || '').toLowerCase();
  const x = el.x ?? 48;
  const y = bandTop + (el.y ?? 32);
  const w = el.width ?? 300;
  const h = el.height ?? 100;
  const p = easeOutCubic(Math.max(0, Math.min(1, localProg)));

  if (type === 'pen_circle') {
    const theta = -Math.PI * 0.55 + p * Math.PI * 2.12;
    return {
      x: x + w / 2 + Math.max(18, w / 2) * Math.cos(theta),
      y: y + h / 2 + Math.max(14, h / 2) * Math.sin(theta),
    };
  }
  if (type === 'pen_underline') {
    return { x: x + w * p, y: y + 3 };
  }
  if (type === 'arrow') {
    const x2 = el.x2 ?? x + 120;
    const y2 = bandTop + (el.y2 ?? el.y ?? 120);
    return { x: x + (x2 - x) * p, y: y + (y2 - y) * p };
  }
  if (type === 'code_spotlight' && el.activeIndices && el.activeIndices.length > 0) {
    return { x: x + Math.min(w - 24, 180 + p * 120), y: y + 36 + el.activeIndices[0] * 22 };
  }
  return { x: x + w * 0.45, y: y + Math.min(h * 0.5, 42) };
}

function drawLaserPointer(ctx: CanvasRenderingContext2D, pt: { x: number; y: number }) {
  ctx.save();
  const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, 18);
  grad.addColorStop(0, 'rgba(248, 113, 113, 0.95)');
  grad.addColorStop(0.35, 'rgba(239, 68, 68, 0.48)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function renderSingleStepSlide(
  ctx: CanvasRenderingContext2D,
  step: TeachingBoardStepDto,
  idx: number,
  totalSteps: number,
  bandTop: number,
  isActive: boolean,
  stepProg: number,
  tokens: string[],
  wordTimings: VoiceWordTimingDto[] | undefined,
  palette: Palette
) {
  const slideHeight = STEP_BAND_HEIGHT - 24;
  drawRoundedRectPath(ctx, 20, bandTop, BOARD_CONTENT_WIDTH - 40, slideHeight, 16);
  ctx.fillStyle = palette.sectionBg;
  ctx.fill();
  ctx.strokeStyle = isActive ? palette.accents.blue.stroke : palette.sectionBorder;
  ctx.lineWidth = isActive ? 2 : 1;
  ctx.stroke();

  // Top-right scene pill & concrete example badge
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.fillStyle = isActive ? palette.accents.blue.text : palette.textSecondary;
  ctx.textAlign = 'right';
  ctx.fillText(`SCENE ${idx + 1} / ${totalSteps}`, BOARD_CONTENT_WIDTH - 42, bandTop + 34);
  ctx.textAlign = 'left';

  if (step.workedExample) {
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = palette.accents.amber.text;
    ctx.fillText(step.workedExample, 68, bandTop + 20, 420);
  }

  const elements = step.elements || [];
  const count = Math.max(1, elements.length);
  let activeDrawingTip: { x: number; y: number } | null = null;
  let latestRevealedTip: { x: number; y: number } | null = null;

  elements.forEach((el, elIdx) => {
    const triggerRatio = resolveTriggerRatio(el.triggerWord, elIdx, count, tokens, wordTimings);
    const animSpan = el.type === 'heading' ? 0.14 : 0.2;
    const localProg = !isActive || stepProg >= 0.995
      ? 1
      : Math.max(0, Math.min(1, (stepProg - triggerRatio) / animSpan));

    drawStepElement(ctx, el, bandTop + 22, localProg, palette);

    if (isActive && stepProg > 0.02 && stepProg < 0.985 && localProg > 0) {
      const tip = getElementPointerTip(el, bandTop + 22, localProg);
      latestRevealedTip = tip;
      if (localProg < 1) {
        activeDrawingTip = tip;
      }
    }
  });
  const activeFocusTip = activeDrawingTip || latestRevealedTip;

  // Studio takeaway bar anchored at bottom of the slide
  if (step.takeaway && stepProg > 0.25) {
    const barY = bandTop + slideHeight - 62;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (stepProg - 0.25) * 2.5);
    drawRoundedRectPath(ctx, 44, barY, BOARD_CONTENT_WIDTH - 128, 42, 10);
    ctx.fillStyle = palette.footerBg;
    ctx.fill();
    ctx.strokeStyle = palette.accents.amber.stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '700 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.accents.amber.text;
    ctx.fillText('KEY TAKEAWAY', 60, barY + 25);

    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(step.takeaway, 168, barY + 25, BOARD_CONTENT_WIDTH - 270);
    ctx.restore();
  }

  if (activeFocusTip) {
    drawLaserPointer(ctx, activeFocusTip);
  }
}

export function renderTeachingBoardCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    steps: TeachingBoardStepDto[];
    activeStepIndex: number;
    stepProgress: number; // 0..1 within active step
    currentMs?: number;
    wordTimings?: VoiceWordTimingDto[];
    studioFrame?: boolean;
    userStrokes: TeachingStroke[];
    activeUserStroke: TeachingStroke | null;
    pan: { x: number; y: number };
    zoom: number;
    isNightMode: boolean;
  }
) {
  const palette = opts.isNightMode ? DARK_PALETTE : LIGHT_PALETTE;
  ctx.save();

  // Studio vignette gradient backdrop
  const bgGrad = ctx.createRadialGradient(width / 2, height / 2, 60, width / 2, height / 2, Math.max(width, height) * 0.78);
  bgGrad.addColorStop(0, palette.backdropInner);
  bgGrad.addColorStop(1, palette.backdropOuter);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(opts.pan.x, opts.pan.y);
  ctx.scale(opts.zoom, opts.zoom);

  // Subtle spatial coordinate grid in world space
  const gridSpacing = 32;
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

  const activeStep = opts.steps[opts.activeStepIndex];
  const syncState = computeActiveWordState(activeStep, opts.stepProgress, opts.currentMs, opts.wordTimings);

  if (opts.studioFrame && activeStep) {
    renderSingleStepSlide(
      ctx,
      activeStep,
      opts.activeStepIndex,
      opts.steps.length,
      14,
      true,
      syncState.effectiveRatio,
      syncState.tokens,
      opts.wordTimings,
      palette
    );
  } else {
    opts.steps.forEach((step, idx) => {
      if (idx > opts.activeStepIndex) return;
      const isActive = idx === opts.activeStepIndex;
      const bandTop = 20 + idx * STEP_BAND_HEIGHT;
      const prog = isActive ? syncState.effectiveRatio : 1;
      const tokens = isActive ? syncState.tokens : [];
      renderSingleStepSlide(
        ctx,
        step,
        idx,
        opts.steps.length,
        bandTop,
        isActive,
        prog,
        tokens,
        isActive ? opts.wordTimings : undefined,
        palette
      );
    });
  }

  // Learner freehand annotations layered cleanly on top
  const allStrokes = opts.activeUserStroke ? [...opts.userStrokes, opts.activeUserStroke] : opts.userStrokes;
  for (const s of allStrokes) {
    if (!s.points || s.points.length === 0) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = s.isEraser ? palette.sectionBg : s.color;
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
