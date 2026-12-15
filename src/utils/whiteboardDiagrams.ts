import type { Drawable } from 'roughjs/bin/core';
import type { TeachingBoardElementDto } from '../services/apiTypes';
import { getActiveBoardRenderStyle } from './boardRenderStyle';
import {
  type InkTip,
  drawAlignedHandwrittenText,
  drawHandwrittenText,
  measureHandwrittenText,
} from './handwritingInk';
import { allocSequentialSlot } from './sequentialStrokeHelper';

export interface DiagramAccentStyle {
  stroke: string;
  fill: string;
  text: string;
}

export interface DiagramPalette {
  textPrimary: string;
  textSecondary: string;
  sectionBg: string;
  sectionBorder: string;
  isPaper: boolean;
  accents: Record<string, DiagramAccentStyle>;
}

export interface DiagramBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TreeNodeSpec {
  id: string;
  label: string;
  sublabel?: string;
  xPct?: number;
  yPct?: number;
  state: string;
}

export interface TreeEdgeSpec {
  from: string;
  to: string;
  label?: string;
  state: string;
  directed: boolean;
}

export interface PositionedTreeNode extends TreeNodeSpec {
  cx: number;
  cy: number;
  radius: number;
}

export interface BalanceSideSpec {
  title: string;
  count: number;
  items: string[];
}

export interface BalanceSpec {
  caption: string;
  left: BalanceSideSpec;
  right: BalanceSideSpec;
  verdict: string;
  passed: boolean;
}

export interface TimelineBarSpec {
  label: string;
  start: number;
  end: number;
  lane: number;
  state: string;
  sublabel?: string;
}

export interface TimelineMarkerSpec {
  at: number;
  label: string;
}

export interface TimelineSpec {
  caption: string;
  min: number;
  max: number;
  unit: string;
  bars: TimelineBarSpec[];
  markers: TimelineMarkerSpec[];
}

const SHARED_ROUGH_CACHE = new Map<string, Drawable>();

export function getCachedRoughDrawable(key: string, build: () => Drawable): Drawable {
  const scopedKey = `${getActiveBoardRenderStyle()}_${key}`;
  let hit = SHARED_ROUGH_CACHE.get(scopedKey);
  if (!hit) {
    if (SHARED_ROUGH_CACHE.size > 500) SHARED_ROUGH_CACHE.clear();
    hit = build();
    SHARED_ROUGH_CACHE.set(scopedKey, hit);
  }
  return hit;
}

export function hashDiagramSeed(str: string): number {
  let h = 17;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % 99991;
}

export function drawInkArrowHead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  angle: number,
  color: string,
  headLen = 8
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - headLen * Math.cos(angle - 0.42), tipY - headLen * Math.sin(angle - 0.42));
  ctx.lineTo(tipX - headLen * Math.cos(angle + 0.42), tipY - headLen * Math.sin(angle + 0.42));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function clampDiagramValue(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
}

function clamp(v: number, lo: number, hi: number): number {
  return clampDiagramValue(v, lo, hi);
}

export function resolveStateAccent(state: string, palette: DiagramPalette, fallback: DiagramAccentStyle): DiagramAccentStyle {
  const s = (state || '').toLowerCase();
  if (s === 'goal' || s === 'match') return palette.accents.green || fallback;
  if (s === 'blocked' || s === 'error') return palette.accents.red || fallback;
  if (s === 'active' || s === 'start' || s === 'current') return palette.accents.blue || fallback;
  if (s === 'warn' || s === 'pending') return palette.accents.amber || fallback;
  return fallback;
}

export function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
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

export function fitInkLabel(text: string, fontSize: number, maxW: number): string {
  if (!text || maxW <= 14) return '';
  if (measureHandwrittenText(text, fontSize, 2000, 'print').width <= maxW) return text;
  let cut = text.trim();
  while (cut.length > 2 && measureHandwrittenText(`${cut}...`, fontSize, 2000, 'print').width > maxW) {
    cut = cut.slice(0, -1).trimEnd();
  }
  return `${cut}...`;
}

export function drawCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  p: number,
  palette: DiagramPalette
): InkTip | null {
  if (!text || p <= 0.01) return null;
  const res = drawHandwrittenText(ctx, text, x, y, p, {
    color: palette.textPrimary,
    fontSize: 13.5,
    maxWidth: 420,
    style: 'print',
    penWidth: 1.45,
  });
  return res.tip;
}

export function parseTreeGraphSpec(el: TeachingBoardElementDto): {
  caption: string;
  nodes: TreeNodeSpec[];
  edges: TreeEdgeSpec[];
} {
  const rawItems = (el.items || []).filter(Boolean).slice(0, 8);
  const nodes: TreeNodeSpec[] = rawItems.map((raw, idx) => {
    const parts = raw.split('|');
    if (parts.length === 1) {
      const lbl = parts[0].trim();
      return { id: lbl || `n${idx}`, label: lbl || `N${idx + 1}`, state: 'normal' };
    }
    const id = (parts[0] || `n${idx}`).trim();
    const label = (parts[1] || id).trim();
    const sublabel = parts[2]?.trim() || undefined;
    const xRaw = parts[3] !== undefined && parts[3].trim() !== '' ? Number(parts[3]) : Number.NaN;
    const yRaw = parts[4] !== undefined && parts[4].trim() !== '' ? Number(parts[4]) : Number.NaN;
    const state = (parts[5] || (el.activeIndices?.includes(idx) ? 'active' : 'normal')).trim();
    return {
      id,
      label,
      sublabel,
      xPct: Number.isFinite(xRaw) ? xRaw : undefined,
      yPct: Number.isFinite(yRaw) ? yRaw : undefined,
      state,
    };
  });

  if (nodes.length === 0) {
    nodes.push(
      { id: 'root', label: 'root', state: 'active' },
      { id: 'L', label: 'left', state: 'normal' },
      { id: 'R', label: 'right', state: 'goal' }
    );
  }

  const rawLayers = (el.layers || []).filter(Boolean).slice(0, 14);
  const edges: TreeEdgeSpec[] = [];
  rawLayers.forEach((raw) => {
    const parts = raw.split('|');
    const link = parts[0] || '';
    const arrow = link.includes('->') ? '->' : link.includes('--') ? '--' : '';
    if (!arrow) return;
    const [from, to] = link.split(arrow).map((s) => s.trim());
    if (!from || !to) return;
    edges.push({
      from,
      to,
      label: parts[1]?.trim() || undefined,
      state: parts[2]?.trim() || 'normal',
      directed: parts[3] ? parts[3].trim() !== '0' : arrow === '->',
    });
  });

  if (edges.length === 0 && nodes.length >= 2) {
    for (let i = 1; i < nodes.length; i++) {
      edges.push({ from: nodes[Math.floor((i - 1) / 2)].id, to: nodes[i].id, state: 'normal', directed: true });
    }
  }

  return { caption: el.text || 'Tree / Graph', nodes, edges };
}

export function computeTreeGraphLayout(
  nodes: TreeNodeSpec[],
  edges: TreeEdgeSpec[],
  x: number,
  y: number,
  w: number,
  h: number
): PositionedTreeNode[] {
  const captionH = 26;
  const r = clamp(Math.min(w / Math.max(4, nodes.length * 2.1), h / 5.4), 16, 24);
  const padX = x + r + 14;
  const padY = y + captionH + r + 10;
  const usableW = Math.max(40, w - (r + 14) * 2);
  const usableH = Math.max(40, h - captionH - r * 2 - 22);

  const hasCoords = nodes.every((n) => typeof n.xPct === 'number' && typeof n.yPct === 'number');
  if (hasCoords && nodes.length > 0) {
    const xs = nodes.map((n) => n.xPct as number);
    const ys = nodes.map((n) => n.yPct as number);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    return nodes.map((n) => ({
      ...n,
      radius: r,
      cx: padX + (spanX > 1 ? ((n.xPct! - minX) / spanX) * usableW : usableW * 0.5),
      cy: padY + (spanY > 1 ? ((n.yPct! - minY) / spanY) * usableH : usableH * 0.45),
    }));
  }

  // BFS depth fallback so arbitrary trees/DAGs lay out cleanly by level
  const inDegree = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  edges.forEach((e) => {
    if (adj.has(e.from) && inDegree.has(e.to)) {
      adj.get(e.from)!.push(e.to);
      inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
    }
  });
  const roots = nodes.filter((n) => (inDegree.get(n.id) || 0) === 0);
  const queue = (roots.length > 0 ? roots : [nodes[0]]).map((n) => ({ id: n.id, depth: 0 }));
  const depthMap = new Map<string, number>();
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (depthMap.has(cur.id)) continue;
    depthMap.set(cur.id, cur.depth);
    (adj.get(cur.id) || []).forEach((nxt) => {
      if (!depthMap.has(nxt)) queue.push({ id: nxt, depth: cur.depth + 1 });
    });
  }
  nodes.forEach((n, idx) => {
    if (!depthMap.has(n.id)) depthMap.set(n.id, Math.min(2, idx));
  });

  const maxDepth = Math.max(1, ...Array.from(depthMap.values()));
  const levels = new Map<number, TreeNodeSpec[]>();
  nodes.forEach((n) => {
    const d = depthMap.get(n.id) || 0;
    const list = levels.get(d) || [];
    list.push(n);
    levels.set(d, list);
  });

  const posById = new Map<string, PositionedTreeNode>();
  levels.forEach((lvlNodes, d) => {
    const cy = padY + (maxDepth === 0 ? 0.4 : d / maxDepth) * usableH;
    lvlNodes.forEach((n, idx) => {
      const frac = lvlNodes.length === 1 ? 0.5 : idx / (lvlNodes.length - 1);
      const cx = padX + frac * usableW;
      posById.set(n.id, { ...n, cx, cy, radius: r });
    });
  });

  return nodes.map((n) => posById.get(n.id)!);
}

export function drawTreeGraphPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: DiagramAccentStyle,
  palette: DiagramPalette
): { box: DiagramBox; tip: InkTip | null } {
  const { caption, nodes, edges } = parseTreeGraphSpec(el);
  const laidOut = computeTreeGraphLayout(nodes, edges, x, y, w, h);
  const byId = new Map(laidOut.map((n) => [n.id, n]));
  let tip: InkTip | null = null;

  drawCaption(ctx, caption, x + 4, y, Math.min(1, p / 0.14), palette);

  const nodePhase = clamp((p - 0.1) / 0.5, 0, 1);
  const edgePhase = clamp((p - 0.58) / 0.42, 0, 1);

  if (edgePhase > 0.005) {
    edges.forEach((edge, idx) => {
      const a = byId.get(edge.from);
      const b = byId.get(edge.to);
      if (!a || !b) return;
      const slot = allocSequentialSlot(edgePhase, idx, Math.max(1, edges.length));
      if (slot <= 0.005) return;

      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const sx = a.cx + ux * (a.radius + 2);
      const sy = a.cy + uy * (a.radius + 2);
      const ex = b.cx - ux * (b.radius + 4);
      const ey = b.cy - uy * (b.radius + 4);
      const curX = sx + (ex - sx) * slot;
      const curY = sy + (ey - sy) * slot;

      const edgeAccent = resolveStateAccent(edge.state, palette, accent);
      const isActive = edge.state === 'active' || edge.state === 'goal' || edge.state === 'match';

      ctx.save();
      ctx.strokeStyle = isActive ? edgeAccent.stroke : palette.textSecondary;
      ctx.lineWidth = isActive ? 2.4 : 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      if (edge.directed && slot > 0.72) {
        drawInkArrowHead(
          ctx,
          curX,
          curY,
          Math.atan2(ey - sy, ex - sx),
          isActive ? edgeAccent.stroke : palette.textSecondary,
          8
        );
      }

      if (edge.label && slot > 0.55) {
        const lblProg = clamp((slot - 0.55) / 0.45, 0, 1);
        const mx = (sx + ex) * 0.5;
        const my = (sy + ey) * 0.5 - 10;
        const lblW = Math.max(24, measureHandwrittenText(edge.label, 11.5, 96, 'print').width + 10);
        traceRoundedRect(ctx, mx - lblW * 0.5, my - 9, lblW, 18, 4);
        ctx.fillStyle = palette.sectionBg;
        ctx.fill();
        drawAlignedHandwrittenText(ctx, edge.label, mx - lblW * 0.5, my - 7, lblProg, {
          color: isActive ? edgeAccent.text : palette.textSecondary,
          fontSize: 11.5,
          maxWidth: lblW,
          style: 'print',
          penWidth: 1.2,
          align: 'center',
        });
      }
      ctx.restore();
      tip = { x: curX, y: curY, angle: Math.atan2(ey - sy, ex - sx) };
    });
  }

  laidOut.forEach((node, idx) => {
    const slot = allocSequentialSlot(nodePhase, idx, Math.max(1, laidOut.length));
    if (slot <= 0.005) return;
    const nodeAcc = resolveStateAccent(node.state, palette, accent);
    const isDim = node.state === 'dim';
    const isEmphasized = node.state !== 'normal' && !isDim;
    const arcProg = clamp(slot / 0.65, 0, 1);

    ctx.save();
    ctx.globalAlpha *= isDim ? 0.55 : clamp(slot * 1.6, 0.25, 1);
    ctx.fillStyle = isEmphasized ? nodeAcc.fill : palette.sectionBg;
    ctx.beginPath();
    ctx.arc(node.cx, node.cy, node.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isEmphasized ? nodeAcc.stroke : palette.textPrimary;
    ctx.lineWidth = isEmphasized ? 2.5 : 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(node.cx, node.cy, node.radius, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * arcProg);
    ctx.stroke();

    if (slot > 0.45) {
      const txtProg = clamp((slot - 0.45) / 0.45, 0, 1);
      const lblFont = node.label.length > 5 ? 11.5 : 13;
      const lblMaxW = node.radius * 1.8;
      const fitLbl = fitInkLabel(node.label, lblFont, lblMaxW);
      const nRes = drawAlignedHandwrittenText(ctx, fitLbl, node.cx - lblMaxW * 0.5, node.cy - lblFont * 0.55, txtProg, {
        color: isEmphasized ? nodeAcc.text : palette.textPrimary,
        fontSize: lblFont,
        maxWidth: lblMaxW,
        style: 'print',
        penWidth: 1.35,
        align: 'center',
      });
      if (nRes.tip) tip = nRes.tip;

      if (node.sublabel) {
        const subW = node.radius * 2.8;
        drawAlignedHandwrittenText(ctx, fitInkLabel(node.sublabel, 11, subW), node.cx - subW * 0.5, node.cy + node.radius + 5, txtProg, {
          color: palette.textSecondary,
          fontSize: 11,
          maxWidth: subW,
          style: 'print',
          penWidth: 1.15,
          align: 'center',
        });
      }
    }
    ctx.restore();

    if (nodePhase > 0 && edgePhase <= 0.01) {
      const ang = -Math.PI * 0.5 + Math.PI * 2 * arcProg;
      tip = { x: node.cx + Math.cos(ang) * node.radius, y: node.cy + Math.sin(ang) * node.radius, angle: ang + 1.2 };
    }
  });

  return { box: { x, y, width: w, height: h }, tip };
}

export function parseBalanceSpec(el: TeachingBoardElementDto): BalanceSpec {
  const parseSide = (raw: string | undefined, fallbackTitle: string): BalanceSideSpec => {
    const parts = (raw || '').split('|');
    return {
      title: (parts[0] || fallbackTitle).trim(),
      count: Number.isFinite(Number(parts[1])) ? Number(parts[1]) : 0,
      items: (parts[2] || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 3),
    };
  };
  const items = el.items || [];
  const verdictParts = (items[2] || '').split('|');
  const passed = verdictParts[1] !== undefined ? verdictParts[1].trim() === '1' : el.color === 'green';
  return {
    caption: el.text || 'Balance Check',
    left: parseSide(items[0], 'Left'),
    right: parseSide(items[1], 'Right'),
    verdict: (verdictParts[0] || (passed ? 'Balanced' : 'Imbalanced')).trim(),
    passed,
  };
}

export function drawBalanceScalePrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: DiagramAccentStyle,
  palette: DiagramPalette
): { box: DiagramBox; tip: InkTip | null } {
  const spec = parseBalanceSpec(el);
  const statusAccent = spec.passed ? palette.accents.green || accent : palette.accents.amber || accent;
  const cx = x + w * 0.5;
  const pivotY = y + 66;
  const baseY = y + h - 22;
  const armHalf = Math.min(156, w * 0.34);
  const targetTilt = spec.passed ? 0 : spec.right.count > spec.left.count ? 0.13 : -0.13;
  const beamProg = clamp((p - 0.18) / 0.3, 0, 1);
  const tilt = targetTilt * beamProg;

  drawCaption(ctx, spec.caption, x + 4, y, Math.min(1, p / 0.18), palette);

  // Fulcrum post & base
  const postProg = clamp(p / 0.25, 0, 1);
  ctx.save();
  ctx.strokeStyle = palette.textSecondary;
  ctx.fillStyle = palette.sectionBg;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, baseY);
  ctx.lineTo(cx, baseY - (baseY - pivotY) * postProg);
  ctx.moveTo(cx - 42, baseY);
  ctx.lineTo(cx + 42, baseY);
  ctx.stroke();

  if (p > 0.2) {
    const leftEnd = { x: cx - Math.cos(tilt) * armHalf, y: pivotY - Math.sin(tilt) * armHalf };
    const rightEnd = { x: cx + Math.cos(tilt) * armHalf, y: pivotY + Math.sin(tilt) * armHalf };

    ctx.strokeStyle = palette.textPrimary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftEnd.x, leftEnd.y);
    ctx.lineTo(rightEnd.x, rightEnd.y);
    ctx.stroke();

    ctx.fillStyle = statusAccent.stroke;
    ctx.beginPath();
    ctx.arc(cx, pivotY, 5.5, 0, Math.PI * 2);
    ctx.fill();

    if (p > 0.45) {
      const panAlpha = clamp((p - 0.45) / 0.35, 0, 1);
      ctx.save();
      ctx.globalAlpha *= panAlpha;
      const sides = [
        { side: spec.left, end: leftEnd },
        { side: spec.right, end: rightEnd },
      ];
      sides.forEach(({ side, end }) => {
        const panW = Math.min(148, w * 0.34);
        const panY = end.y + 40;
        ctx.strokeStyle = palette.textSecondary;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - panW * 0.32, panY);
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x + panW * 0.32, panY);
        ctx.stroke();

        traceRoundedRect(ctx, end.x - panW * 0.5, panY, panW, 56, 10);
        ctx.fillStyle = spec.passed ? (palette.accents.green?.fill || accent.fill) : palette.sectionBg;
        ctx.fill();
        ctx.strokeStyle = statusAccent.stroke;
        ctx.lineWidth = 2;
        ctx.stroke();

        const panTitle = fitInkLabel(`${side.title} (${side.count})`, 12, panW - 14);
        drawAlignedHandwrittenText(ctx, panTitle, end.x - (panW - 14) * 0.5, panY + 8, panAlpha, {
          color: palette.textPrimary,
          fontSize: 12,
          maxWidth: panW - 14,
          style: 'print',
          penWidth: 1.3,
          align: 'center',
        });

        if (side.items.length > 0) {
          const itemsStr = fitInkLabel(side.items.join(', '), 11, panW - 14);
          drawAlignedHandwrittenText(ctx, itemsStr, end.x - (panW - 14) * 0.5, panY + 29, panAlpha, {
            color: palette.textSecondary,
            fontSize: 11,
            maxWidth: panW - 14,
            style: 'print',
            penWidth: 1.15,
            align: 'center',
          });
        }
      });
      ctx.restore();
    }

    if (p > 0.8) {
      const pillProg = clamp((p - 0.8) / 0.2, 0, 1);
      ctx.save();
      const vW = measureHandwrittenText(spec.verdict, 12, 180, 'print').width;
      const pillW = Math.min(200, Math.max(96, vW + 32));
      traceRoundedRect(ctx, cx - pillW * 0.5, baseY - 34, pillW, 24, 12);
      ctx.fillStyle = statusAccent.fill;
      ctx.fill();
      ctx.strokeStyle = statusAccent.stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      drawAlignedHandwrittenText(ctx, fitInkLabel(spec.verdict, 12, pillW - 12), cx - (pillW - 12) * 0.5, baseY - 30, pillProg, {
        color: statusAccent.text,
        fontSize: 12,
        maxWidth: pillW - 12,
        style: 'print',
        penWidth: 1.3,
        align: 'center',
      });
      ctx.restore();
    }
  }
  ctx.restore();

  const tip: InkTip | null = p > 0.05 && p < 0.99 ? { x: cx + (p - 0.5) * armHalf, y: pivotY + 24, angle: tilt } : null;
  return { box: { x, y, width: w, height: h }, tip };
}

export function parseTimelineSpec(el: TeachingBoardElementDto): TimelineSpec {
  const axisParts = (el.xLabel || '').split('|');
  const bars: TimelineBarSpec[] = (el.items || []).filter(Boolean).slice(0, 5).map((raw, idx) => {
    const parts = raw.split('|');
    const start = Number(parts[1]);
    const end = Number(parts[2]);
    return {
      label: (parts[0] || `Task ${idx + 1}`).trim(),
      start: Number.isFinite(start) ? start : idx * 2,
      end: Number.isFinite(end) ? end : idx * 2 + 2,
      lane: Number.isFinite(Number(parts[3])) ? Math.max(0, Math.min(3, Number(parts[3]))) : idx % 3,
      state: (parts[4] || 'active').trim(),
      sublabel: parts[5]?.trim() || undefined,
    };
  });

  const allStarts = bars.map((b) => b.start);
  const allEnds = bars.map((b) => b.end);
  const minVal = Number.isFinite(Number(axisParts[0])) && axisParts[0] !== '' ? Number(axisParts[0]) : Math.min(0, ...allStarts);
  const rawMax = Number.isFinite(Number(axisParts[1])) && axisParts[1] !== '' ? Number(axisParts[1]) : Math.max(1, ...allEnds);
  const markers: TimelineMarkerSpec[] = (el.layers || []).filter(Boolean).slice(0, 4).map((raw) => {
    const parts = raw.split('|');
    return { at: Number(parts[0]) || 0, label: (parts[1] || '').trim() };
  });

  return {
    caption: el.text || 'Timeline',
    min: minVal,
    max: Math.max(minVal + 1, rawMax),
    unit: (axisParts[2] || '').trim(),
    bars,
    markers,
  };
}

export function drawTimelineBarsPrimitive(
  ctx: CanvasRenderingContext2D,
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  accent: DiagramAccentStyle,
  palette: DiagramPalette
): { box: DiagramBox; tip: InkTip | null } {
  const spec = parseTimelineSpec(el);
  const trackX = x + 10;
  const trackW = Math.max(80, w - 20);
  const trackTop = y + 34;
  const trackBottom = y + h - 28;
  const laneCount = Math.max(1, Math.min(4, Math.max(...spec.bars.map((b) => b.lane + 1), 1)));
  const laneH = (trackBottom - trackTop) / laneCount;
  const span = Math.max(1, spec.max - spec.min);
  let tip: InkTip | null = null;

  drawCaption(ctx, spec.caption, x + 4, y, Math.min(1, p / 0.16), palette);

  ctx.save();
  const axisAlpha = clamp(p / 0.25, 0, 1);
  ctx.globalAlpha *= axisAlpha;

  // Axis baseline & 3 clean ticks
  ctx.strokeStyle = palette.sectionBorder;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(trackX, trackBottom);
  ctx.lineTo(trackX + trackW, trackBottom);
  ctx.stroke();

  const ticks = [spec.min, Math.round((spec.min + spec.max) * 0.5), spec.max];
  ticks.forEach((val, idx) => {
    const tx = trackX + ((val - spec.min) / span) * trackW;
    const tickTxt = `${val}${spec.unit ? ` ${spec.unit}` : ''}`;
    const tickW = 64;
    const drawX = idx === 0 ? tx : idx === 2 ? tx - tickW : tx - tickW * 0.5;
    drawAlignedHandwrittenText(ctx, tickTxt, drawX, trackBottom + 5, axisAlpha, {
      color: palette.textSecondary,
      fontSize: 11.5,
      maxWidth: tickW,
      style: 'print',
      penWidth: 1.2,
      align: idx === 0 ? 'left' : idx === 2 ? 'right' : 'center',
    });
  });

  // Progressive interval bars
  const barPhase = clamp((p - 0.18) / 0.68, 0, 1);
  spec.bars.forEach((bar, idx) => {
    const slot = allocSequentialSlot(barPhase, idx, Math.max(1, spec.bars.length));
    if (slot <= 0.005) return;
    const bx = trackX + clamp((bar.start - spec.min) / span, 0, 1) * trackW;
    const fullBw = Math.max(28, clamp((bar.end - bar.start) / span, 0.06, 1) * trackW);
    const curBw = fullBw * slot;
    const by = trackTop + bar.lane * laneH + Math.max(4, laneH * 0.16);
    const bh = Math.max(22, Math.min(34, laneH * 0.68));
    const barAcc = resolveStateAccent(bar.state, palette, accent);

    traceRoundedRect(ctx, bx, by, curBw, bh, 7);
    ctx.fillStyle = bar.state === 'dim' ? palette.sectionBg : barAcc.fill;
    ctx.fill();
    ctx.strokeStyle = barAcc.stroke;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    if (slot > 0.35 && curBw > 34) {
      const labelTxt = bar.sublabel ? `${bar.label} - ${bar.sublabel}` : bar.label;
      const fitted = fitInkLabel(labelTxt, 12, curBw - 14);
      const bRes = drawHandwrittenText(ctx, fitted, bx + 8, by + Math.max(3, bh * 0.5 - 8), clamp((slot - 0.35) / 0.65, 0, 1), {
        color: palette.textPrimary,
        fontSize: 12,
        maxWidth: Math.max(24, curBw - 14),
        style: 'print',
        penWidth: 1.25,
      });
      if (bRes.tip) tip = bRes.tip;
    }

    if (!tip) tip = { x: bx + curBw, y: by + bh * 0.5, angle: 0 };
  });

  // Event markers
  if (p > 0.82 && spec.markers.length > 0) {
    const markProg = clamp((p - 0.82) / 0.18, 0, 1);
    ctx.save();
    spec.markers.forEach((m) => {
      const mx = trackX + clamp((m.at - spec.min) / span, 0, 1) * trackW;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = palette.accents.red?.stroke || accent.stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(mx, trackTop - 4);
      ctx.lineTo(mx, trackBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      if (m.label) {
        drawAlignedHandwrittenText(ctx, fitInkLabel(m.label, 11, 80), mx - 40, trackTop - 20, markProg, {
          color: palette.accents.red?.text || accent.text,
          fontSize: 11,
          maxWidth: 80,
          style: 'print',
          penWidth: 1.2,
          align: 'center',
        });
      }
    });
    ctx.restore();
  }
  ctx.restore();

  return { box: { x, y, width: w, height: h }, tip };
}
