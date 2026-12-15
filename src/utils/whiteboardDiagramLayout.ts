import type { TeachingBoardElementDto } from '../services/apiTypes';
import {
  type InkTip,
  drawAlignedHandwrittenText,
  drawRoughDrawableProgressively,
  fitHandwrittenTextToHeight,
  getSharedRoughGenerator,
  measureHandwrittenText,
} from './handwritingInk';
import { allocSequentialSlot, allocWeightedSlot } from './sequentialStrokeHelper';
import {
  type DiagramAccentStyle,
  type DiagramBox,
  type DiagramPalette,
  clampDiagramValue,
  drawCaption,
  drawInkArrowHead,
  fitInkLabel,
  getCachedRoughDrawable,
  hashDiagramSeed,
  resolveStateAccent,
  traceRoundedRect,
} from './whiteboardDiagrams';

export type DiagramNodeShape =
  | 'box'
  | 'circle'
  | 'cylinder'
  | 'cloud'
  | 'diamond'
  | 'actor'
  | 'stack'
  | 'queue';

export interface DiagramNodeSpec {
  id: string;
  label: string;
  shape: DiagramNodeShape;
  group?: string;
  state: string;
}

export interface DiagramEdgeSpec {
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
  directed: boolean;
  bidirectional: boolean;
  state: string;
}

export interface PositionedDiagramNode extends DiagramNodeSpec {
  x: number;
  y: number;
  width: number;
  height: number;
  rank: number;
  order: number;
}

export interface PositionedDiagramGroup {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiagramLayoutResult {
  caption: string;
  orientation: 'LR' | 'TB';
  nodes: PositionedDiagramNode[];
  edges: DiagramEdgeSpec[];
  groups: PositionedDiagramGroup[];
  byId: Map<string, PositionedDiagramNode>;
}

const VALID_SHAPES = new Set<DiagramNodeShape>([
  'box', 'circle', 'cylinder', 'cloud', 'diamond', 'actor', 'stack', 'queue',
]);

/** Computes clean border-to-border attachment coordinates between two rectangular element boxes. */
export function computeBorderAnchorPair(
  fromBox: DiagramBox,
  toBox: DiagramBox,
  pad = 4
): { x1: number; y1: number; x2: number; y2: number } {
  const cx1 = fromBox.x + fromBox.width * 0.5;
  const cy1 = fromBox.y + fromBox.height * 0.5;
  const cx2 = toBox.x + toBox.width * 0.5;
  const cy2 = toBox.y + toBox.height * 0.5;
  const dx = cx2 - cx1;
  const dy = cy2 - cy1;

  if (Math.hypot(dx, dy) < 1) {
    return { x1: cx1, y1: cy1, x2: cx2 + 1, y2: cy2 };
  }

  const exitBorder = (box: DiagramBox, vx: number, vy: number): { x: number; y: number } => {
    const cx = box.x + box.width * 0.5;
    const cy = box.y + box.height * 0.5;
    const tx = Math.abs(vx) > 1e-4 ? (box.width * 0.5 + pad) / Math.abs(vx) : Infinity;
    const ty = Math.abs(vy) > 1e-4 ? (box.height * 0.5 + pad) / Math.abs(vy) : Infinity;
    const t = Math.min(tx, ty, 1);
    return { x: cx + vx * t, y: cy + vy * t };
  };

  const start = exitBorder(fromBox, dx, dy);
  const end = exitBorder(toBox, -dx, -dy);
  return { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
}

/** Anchors a point onto a target box's nearest border when only one endpoint box is known. */
export function clampPointToBoxBorder(originX: number, originY: number, box: DiagramBox, pad = 4): { x: number; y: number } {
  const dummy: DiagramBox = { x: originX - 1, y: originY - 1, width: 2, height: 2 };
  const pair = computeBorderAnchorPair(dummy, box, pad);
  return { x: pair.x2, y: pair.y2 };
}

export function parseDiagramSpec(el: TeachingBoardElementDto): {
  caption: string;
  orientationHint: 'LR' | 'TB' | 'auto';
  groupLabels: Map<string, string>;
  nodes: DiagramNodeSpec[];
  edges: DiagramEdgeSpec[];
} {
  const caption = (el.text || '').trim();
  const hintRaw = (el.xLabel || '').trim().toUpperCase();
  const orientationHint = hintRaw === 'LR' ? 'LR' : hintRaw === 'TB' ? 'TB' : 'auto';

  const groupLabels = new Map<string, string>();
  (el.yLabel || '').split('|').map((s) => s.trim()).filter(Boolean).forEach((entry) => {
    const [gid, glbl] = entry.includes(':') ? entry.split(':') : [entry, entry];
    if (gid?.trim()) groupLabels.set(gid.trim(), (glbl || gid).trim());
  });

  const nodes: DiagramNodeSpec[] = (el.items || []).filter(Boolean).slice(0, 14).map((raw, idx) => {
    const parts = raw.split('|').map((p) => p.trim());
    if (parts.length === 1) {
      const lbl = parts[0];
      return { id: `n${idx}`, label: lbl, shape: 'box', state: el.activeIndices?.includes(idx) ? 'active' : 'normal' };
    }
    const id = parts[0] || `n${idx}`;
    const label = parts[1] || id;
    const rawShape = (parts[2] || 'box').toLowerCase() as DiagramNodeShape;
    const shape: DiagramNodeShape = VALID_SHAPES.has(rawShape) ? rawShape : 'box';
    const group = parts[3] || undefined;
    const state = parts[4] || (el.activeIndices?.includes(idx) ? 'active' : 'normal');
    return { id, label, shape, group, state };
  });

  if (nodes.length === 0) {
    nodes.push(
      { id: 'client', label: 'Client', shape: 'actor', state: 'normal' },
      { id: 'api', label: 'Gateway', shape: 'box', state: 'active' },
      { id: 'db', label: 'Store', shape: 'cylinder', state: 'goal' }
    );
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges: DiagramEdgeSpec[] = [];
  (el.layers || []).slice(0, 20).forEach((raw) => {
    const parts = raw.split('|').map((p) => p.trim());
    const link = parts[0] || '';
    const opMatch = link.match(/^(.+?)\s*(<->|-->|->|--)\s*(.+)$/);
    if (!opMatch) return;
    const from = opMatch[1].trim();
    const sym = opMatch[2];
    const to = opMatch[3].trim();
    if (!nodeIds.has(from) || !nodeIds.has(to)) return;
    const styleStr = (parts[2] || '').toLowerCase();
    edges.push({
      from,
      to,
      label: parts[1] || undefined,
      dashed: sym === '-->' || styleStr === 'dashed',
      directed: sym !== '--',
      bidirectional: sym === '<->',
      state: parts[3] || (styleStr === 'active' || styleStr === 'goal' ? styleStr : 'normal'),
    });
  });

  if (edges.length === 0 && nodes.length >= 2 && (el.items || []).length === 0) {
    edges.push(
      { from: 'client', to: 'api', label: 'HTTPS', dashed: false, directed: true, bidirectional: false, state: 'active' },
      { from: 'api', to: 'db', label: 'query', dashed: false, directed: true, bidirectional: false, state: 'normal' }
    );
  }

  return { caption, orientationHint, groupLabels, nodes, edges };
}

/** Deterministic O(V + E) topological layered + group-clustered node layout. */
export function computeDiagramLayout(
  el: TeachingBoardElementDto,
  x: number,
  y: number,
  w: number,
  h: number
): DiagramLayoutResult {
  const { caption, orientationHint, groupLabels, nodes, edges } = parseDiagramSpec(el);
  const hasGroups = nodes.some((n) => Boolean(n.group));
  const titleH = caption ? 24 : 4;
  const groupTopReserve = hasGroups ? 28 : 0;
  const groupSideReserve = hasGroups ? 10 : 0;
  const padX = 14 + groupSideReserve;
  const padY = 10;
  const availW = Math.max(120, w - padX * 2);
  const availH = Math.max(90, h - titleH - groupTopReserve - padY * 2 - groupSideReserve);

  // O(V + E) DFS back-edge removal + Kahn longest-path rank assignment
  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const inDeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  edges.forEach((e) => {
    if (e.from !== e.to) {
      adj.get(e.from)!.push(e.to);
      inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
    }
  });

  const rootsFirst = [...nodes].sort((a, b) => (inDeg.get(a.id) || 0) - (inDeg.get(b.id) || 0));
  const visited = new Set<string>();
  const onStack = new Set<string>();
  const dagAdj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const dagInDeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));

  const breakCycles = (u: string) => {
    visited.add(u);
    onStack.add(u);
    for (const v of adj.get(u) || []) {
      if (onStack.has(v)) continue;
      dagAdj.get(u)!.push(v);
      dagInDeg.set(v, (dagInDeg.get(v) || 0) + 1);
      if (!visited.has(v)) breakCycles(v);
    }
    onStack.delete(u);
  };
  rootsFirst.forEach((n) => {
    if (!visited.has(n.id)) breakCycles(n.id);
  });

  const rank = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const queue: string[] = [];
  nodes.forEach((n) => {
    if ((dagInDeg.get(n.id) || 0) === 0) queue.push(n.id);
  });

  let qHead = 0;
  while (qHead < queue.length) {
    const u = queue[qHead++];
    const curRank = rank.get(u) || 0;
    for (const v of dagAdj.get(u) || []) {
      rank.set(v, Math.max(rank.get(v) || 0, curRank + 1));
      const rem = (dagInDeg.get(v) || 0) - 1;
      dagInDeg.set(v, rem);
      if (rem === 0) queue.push(v);
    }
  }

  // Fallback to balanced grid if no edges exist and >= 4 nodes
  if (edges.length === 0 && nodes.length >= 4) {
    const cols = Math.ceil(Math.sqrt(nodes.length));
    nodes.forEach((n, idx) => {
      rank.set(n.id, Math.floor(idx / cols));
    });
  }

  const layers = new Map<number, DiagramNodeSpec[]>();
  nodes.forEach((n) => {
    const r = rank.get(n.id) || 0;
    const arr = layers.get(r) || [];
    arr.push(n);
    layers.set(r, arr);
  });
  const sortedRanks = Array.from(layers.keys()).sort((a, b) => a - b);
  sortedRanks.forEach((r) => {
    layers.get(r)!.sort((a, b) => (a.group || '').localeCompare(b.group || ''));
  });

  const numRanks = Math.max(1, sortedRanks.length);
  const maxPerRank = Math.max(1, ...sortedRanks.map((r) => layers.get(r)!.length));
  const orientation: 'LR' | 'TB' =
    orientationHint !== 'auto'
      ? orientationHint
      : (availW / Math.max(1, availH) > 1.48 && numRanks >= 2 && maxPerRank <= 3) || numRanks > maxPerRank + 1
        ? 'LR'
        : 'TB';

  const primarySlots = numRanks;
  const secondarySlots = maxPerRank;
  const slotH = orientation === 'LR' ? availH / secondarySlots : availH / primarySlots;
  let nodeW: number;
  let rankXs: number[] | null = null;
  if (orientation === 'LR') {
    const gap = primarySlots <= 1 ? 0 : clampDiagramValue(availW / (primarySlots * 2.7), 34, 72);
    nodeW = clampDiagramValue((availW - gap * Math.max(0, primarySlots - 1)) / primarySlots, 66, 156);
    const totalSpan = primarySlots * nodeW + Math.max(0, primarySlots - 1) * gap;
    const startX = x + padX + Math.max(0, (availW - totalSpan) * 0.5);
    rankXs = sortedRanks.map((_, rIdx) => startX + rIdx * (nodeW + gap) + nodeW * 0.5);
  } else {
    const slotW = availW / secondarySlots;
    nodeW = clampDiagramValue(slotW * 0.62, 72, 160);
  }
  const nodeH = clampDiagramValue(slotH * 0.62, 40, 74);

  const positioned: PositionedDiagramNode[] = [];
  const byId = new Map<string, PositionedDiagramNode>();
  sortedRanks.forEach((r, rIdx) => {
    const row = layers.get(r)!;
    row.forEach((node, idx) => {
      const centerFrac = (idx + 0.5) / row.length;
      const cx =
        orientation === 'LR'
          ? rankXs![rIdx]
          : x + padX + centerFrac * availW;
      const cy =
        orientation === 'LR'
          ? y + titleH + groupTopReserve + padY + centerFrac * availH
          : y + titleH + groupTopReserve + padY + ((rIdx + 0.5) / primarySlots) * availH;
      const pNode: PositionedDiagramNode = {
        ...node,
        x: cx - nodeW * 0.5,
        y: cy - nodeH * 0.5,
        width: nodeW,
        height: nodeH,
        rank: rIdx,
        order: idx,
      };
      positioned.push(pNode);
      byId.set(pNode.id, pNode);
    });
  });

  // Compute dashed group cluster bounding boxes cleanly with dedicated header headroom
  const groupMembers = new Map<string, PositionedDiagramNode[]>();
  positioned.forEach((n) => {
    if (!n.group) return;
    const arr = groupMembers.get(n.group) || [];
    arr.push(n);
    groupMembers.set(n.group, arr);
  });
  const groups: PositionedDiagramGroup[] = [];
  groupMembers.forEach((members, gid) => {
    const minX = Math.min(...members.map((m) => m.x)) - 8;
    const minY = Math.min(...members.map((m) => m.y)) - 22;
    const maxX = Math.max(...members.map((m) => m.x + m.width)) + 8;
    const maxY = Math.max(...members.map((m) => m.y + m.height)) + 8;
    const gx = Math.max(x + 4, minX);
    const gy = Math.max(y + titleH + 6, minY);
    const maxRight = Math.min(x + w - 4, maxX);
    const maxBottom = Math.min(y + h - 4, maxY);
    groups.push({
      id: gid,
      label: groupLabels.get(gid) || gid,
      x: gx,
      y: gy,
      width: Math.max(40, maxRight - gx),
      height: Math.max(36, maxBottom - gy),
    });
  });

  return { caption, orientation, nodes: positioned, edges, groups, byId };
}

type ShapeRenderer = (
  ctx: CanvasRenderingContext2D,
  node: PositionedDiagramNode,
  slot: number,
  seed: number,
  strokeColor: string,
  fillColor: string,
  palette: DiagramPalette
) => InkTip | null;

function fillShapeBackdrop(
  ctx: CanvasRenderingContext2D,
  traceFn: () => void,
  slot: number,
  bgFill: string,
  accentFill: string,
  tintAlpha = 0.24
): void {
  if (slot <= 0.12) return;
  const fade = Math.min(1, (slot - 0.12) / 0.45);
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.fillStyle = bgFill;
  traceFn();
  ctx.fill();
  ctx.globalAlpha *= tintAlpha;
  ctx.fillStyle = accentFill;
  traceFn();
  ctx.fill();
  ctx.restore();
}

const SHAPE_RENDERERS: Record<DiagramNodeShape, ShapeRenderer> = {
  box(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    fillShapeBackdrop(
      ctx,
      () => traceRoundedRect(ctx, node.x + 2, node.y + 2, node.width - 4, node.height - 4, 6),
      slot,
      palette.sectionBg,
      fillColor,
      0.25
    );
    const d = getCachedRoughDrawable(`dg_box_${seed}`, () =>
      gen.rectangle(node.x, node.y, node.width, node.height, { roughness: 0.72, seed })
    );
    return drawRoughDrawableProgressively(ctx, d, Math.min(1, slot / 0.72), strokeColor, 2.0);
  },

  circle(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const cx = node.x + node.width * 0.5;
    const cy = node.y + node.height * 0.5;
    const diam = Math.min(node.width, node.height);
    fillShapeBackdrop(
      ctx,
      () => {
        ctx.beginPath();
        ctx.arc(cx, cy, diam * 0.48, 0, Math.PI * 2);
      },
      slot,
      palette.sectionBg,
      fillColor,
      0.25
    );
    const d = getCachedRoughDrawable(`dg_cir_${seed}`, () =>
      gen.circle(cx, cy, diam, { roughness: 0.7, seed })
    );
    return drawRoughDrawableProgressively(ctx, d, Math.min(1, slot / 0.72), strokeColor, 2.0);
  },

  diamond(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const cx = node.x + node.width * 0.5;
    const cy = node.y + node.height * 0.5;
    const pts: [number, number][] = [
      [cx, node.y],
      [node.x + node.width, cy],
      [cx, node.y + node.height],
      [node.x, cy],
    ];
    fillShapeBackdrop(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        pts.slice(1).forEach(([px, py]) => ctx.lineTo(px, py));
        ctx.closePath();
      },
      slot,
      palette.sectionBg,
      fillColor,
      0.24
    );
    const d = getCachedRoughDrawable(`dg_dia_${seed}`, () =>
      gen.polygon(pts, { roughness: 0.65, seed })
    );
    return drawRoughDrawableProgressively(ctx, d, Math.min(1, slot / 0.72), strokeColor, 2.0);
  },

  cylinder(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const { x, y, width, height } = node;
    const capH = Math.min(14, height * 0.26);
    const body = getCachedRoughDrawable(`dg_cyl_${seed}`, () =>
      gen.path(
        `M ${x} ${y + capH * 0.6} L ${x} ${y + height - capH * 0.5} C ${x} ${y + height + 3} ${x + width} ${y + height + 3} ${x + width} ${y + height - capH * 0.5} L ${x + width} ${y + capH * 0.6}`,
        { roughness: 0.6, seed }
      )
    );
    const topCap = getCachedRoughDrawable(`dg_cylt_${seed}`, () =>
      gen.ellipse(x + width * 0.5, y + capH * 0.6, width, capH, { roughness: 0.6, seed: seed + 3 })
    );
    fillShapeBackdrop(
      ctx,
      () => traceRoundedRect(ctx, x + 2, y + 4, width - 4, height - 6, 8),
      slot,
      palette.sectionBg,
      fillColor,
      0.24
    );
    const t1 = drawRoughDrawableProgressively(ctx, body, Math.min(1, slot / 0.68), strokeColor, 2.0);
    const t2 = slot > 0.35 ? drawRoughDrawableProgressively(ctx, topCap, Math.min(1, (slot - 0.35) / 0.55), strokeColor, 1.9) : null;
    return t2 || t1;
  },

  cloud(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const { x, y, width: nw, height: nh } = node;
    const pathD = `M ${x + nw * 0.20} ${y + nh * 0.86} C ${x} ${y + nh * 0.86} ${x} ${y + nh * 0.40} ${x + nw * 0.20} ${y + nh * 0.34} C ${x + nw * 0.26} ${y + nh * 0.06} ${x + nw * 0.62} ${y + nh * 0.04} ${x + nw * 0.70} ${y + nh * 0.28} C ${x + nw * 0.98} ${y + nh * 0.24} ${x + nw} ${y + nh * 0.86} ${x + nw * 0.78} ${y + nh * 0.86} Z`;
    fillShapeBackdrop(
      ctx,
      () => traceRoundedRect(ctx, x + nw * 0.12, y + nh * 0.24, nw * 0.76, nh * 0.58, 14),
      slot,
      palette.sectionBg,
      fillColor,
      0.20
    );
    const d = getCachedRoughDrawable(`dg_cld_${seed}`, () => gen.path(pathD, { roughness: 0.55, seed }));
    return drawRoughDrawableProgressively(ctx, d, Math.min(1, slot / 0.75), strokeColor, 2.0);
  },

  actor(ctx, node, slot, seed, strokeColor, _fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const cx = node.x + node.width * 0.5;
    const bodyBottom = node.y + Math.max(24, node.height - 19);
    const figH = Math.max(20, bodyBottom - (node.y + 3));
    const r = Math.min(6, Math.max(4, figH * 0.19));
    const headCy = node.y + 3 + r;
    const torsoTop = headCy + r;
    const armY = torsoTop + figH * 0.15;
    const torsoBot = Math.max(armY + 4, bodyBottom - figH * 0.28);
    const armSpan = Math.min(12, Math.max(7, figH * 0.34));
    const legSpan = Math.min(9, Math.max(5, figH * 0.25));
    const head = getCachedRoughDrawable(`dg_acth_${seed}`, () => gen.circle(cx, headCy, r * 2, { roughness: 0.6, seed }));
    const stick = getCachedRoughDrawable(`dg_acts_${seed}`, () =>
      gen.path(
        `M ${cx} ${torsoTop} L ${cx} ${torsoBot} M ${cx - armSpan} ${armY} L ${cx + armSpan} ${armY} M ${cx} ${torsoBot} L ${cx - legSpan} ${bodyBottom} M ${cx} ${torsoBot} L ${cx + legSpan} ${bodyBottom}`,
        { roughness: 0.5, seed: seed + 1 }
      )
    );
    const t1 = drawRoughDrawableProgressively(ctx, head, Math.min(1, slot * 1.4), strokeColor, 1.9);
    const t2 = slot > 0.3 ? drawRoughDrawableProgressively(ctx, stick, (slot - 0.3) / 0.7, palette.textPrimary, 1.8) : null;
    return t2 || t1;
  },

  stack(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const sliceH = Math.max(8, (node.height - 8) / 3);
    let tip: InkTip | null = null;
    for (let i = 0; i < 3; i++) {
      const sy = node.y + 2 + i * (sliceH + 2);
      fillShapeBackdrop(
        ctx,
        () => traceRoundedRect(ctx, node.x + 2, sy + 1, node.width - 4, Math.max(4, sliceH - 2), 2),
        slot,
        palette.sectionBg,
        fillColor,
        0.22
      );
      const d = getCachedRoughDrawable(`dg_stk_${seed}_${i}`, () =>
        gen.rectangle(node.x + 2, sy, node.width - 4, sliceH - 1, { roughness: 0.6, seed: seed + i })
      );
      tip = drawRoughDrawableProgressively(ctx, d, Math.min(1, slot / 0.78), strokeColor, 1.65) || tip;
    }
    return tip;
  },

  queue(ctx, node, slot, seed, strokeColor, fillColor, palette) {
    const gen = getSharedRoughGenerator();
    const { x, y, width, height } = node;
    const frame = getCachedRoughDrawable(`dg_que_${seed}`, () =>
      gen.path(`M ${x} ${y + 3} L ${x + width} ${y + 3} M ${x} ${y + height - 3} L ${x + width} ${y + height - 3} M ${x + width * 0.33} ${y + 4} L ${x + width * 0.33} ${y + height - 4} M ${x + width * 0.67} ${y + 4} L ${x + width * 0.67} ${y + height - 4}`, { roughness: 0.55, seed })
    );
    fillShapeBackdrop(
      ctx,
      () => traceRoundedRect(ctx, x + 2, y + 4, width - 4, Math.max(8, height - 8), 3),
      slot,
      palette.sectionBg,
      fillColor,
      0.22
    );
    return drawRoughDrawableProgressively(ctx, frame, Math.min(1, slot / 0.75), strokeColor, 1.9);
  },
};

/** Returns the safe interior text box for any diagram node shape so labels never collide with borders/lids. */
export function getShapeTextBounds(node: PositionedDiagramNode): {
  x: number;
  y: number;
  width: number;
  height: number;
  minFontSize: number;
} {
  if (node.shape === 'actor') {
    return {
      x: node.x + 4,
      y: node.y + Math.max(24, node.height - 17),
      width: Math.max(32, node.width - 8),
      height: 16,
      minFontSize: 9.5,
    };
  }
  if (node.shape === 'cylinder') {
    const capH = Math.min(14, node.height * 0.26);
    const topY = node.y + capH * 1.15;
    const botY = node.y + node.height - capH * 0.32;
    return {
      x: node.x + 6,
      y: topY,
      width: Math.max(28, node.width - 12),
      height: Math.max(15, botY - topY),
      minFontSize: 8.5,
    };
  }
  if (node.shape === 'cloud') {
    return {
      x: node.x + node.width * 0.16,
      y: node.y + node.height * 0.30,
      width: Math.max(28, node.width * 0.68),
      height: Math.max(16, node.height * 0.52),
      minFontSize: 8.5,
    };
  }
  if (node.shape === 'diamond') {
    return {
      x: node.x + node.width * 0.23,
      y: node.y + node.height * 0.24,
      width: Math.max(26, node.width * 0.54),
      height: Math.max(16, node.height * 0.52),
      minFontSize: 8.5,
    };
  }
  if (node.shape === 'circle') {
    const diam = Math.min(node.width, node.height);
    const bw = Math.max(26, diam * 0.74);
    const bh = Math.max(16, diam * 0.68);
    return {
      x: node.x + (node.width - bw) * 0.5,
      y: node.y + (node.height - bh) * 0.5,
      width: bw,
      height: bh,
      minFontSize: 8.5,
    };
  }
  return {
    x: node.x + 6,
    y: node.y + 4,
    width: Math.max(28, node.width - 12),
    height: Math.max(18, node.height - 8),
    minFontSize: 9,
  };
}

function boxOverlapsAny(
  bx: number,
  by: number,
  bw: number,
  bh: number,
  boxes: DiagramBox[],
  pad = 3
): boolean {
  return boxes.some(
    (n) =>
      bx < n.x + n.width + pad &&
      bx + bw > n.x - pad &&
      by < n.y + n.height + pad &&
      by + bh > n.y - pad
  );
}

function drawDiagramEdge(
  ctx: CanvasRenderingContext2D,
  edge: DiagramEdgeSpec,
  from: PositionedDiagramNode,
  to: PositionedDiagramNode,
  orientation: 'LR' | 'TB',
  slot: number,
  edgeAccent: DiagramAccentStyle,
  palette: DiagramPalette,
  allNodes: PositionedDiagramNode[],
  placedLabelBoxes: DiagramBox[],
  bounds: { x: number; y: number; width: number; height: number },
  pairOffset = 0
): InkTip | null {
  const isActive = edge.state === 'active' || edge.state === 'goal' || edge.state === 'match';
  const stroke = isActive ? edgeAccent.stroke : palette.textSecondary;

  let sx: number;
  let sy: number;
  let ex: number;
  let ey: number;
  let ctrlX: number;
  let ctrlY: number;

  if (from.id === to.id) {
    sx = from.x + from.width * 0.3;
    sy = from.y - 2;
    ex = from.x + from.width * 0.7;
    ey = from.y - 2;
    ctrlX = from.x + from.width * 0.5;
    ctrlY = from.y - 34;
  } else {
    const anchor = computeBorderAnchorPair(from, to, 3);
    sx = anchor.x1;
    sy = anchor.y1;
    ex = anchor.x2;
    ey = anchor.y2;
    const isBackEdge = from.rank >= to.rank;
    const rankSpan = Math.abs(to.rank - from.rank);
    const mx = (sx + ex) * 0.5;
    const my = (sy + ey) * 0.5;
    const baseArch = isBackEdge ? 38 : rankSpan > 1 ? 26 : Math.min(16, Math.hypot(ex - sx, ey - sy) * 0.08);
    const arch = baseArch + pairOffset * 20;
    ctrlX = orientation === 'LR' ? mx : mx + (isBackEdge ? 42 : pairOffset * 18);
    ctrlY = orientation === 'LR' ? my + (isBackEdge ? 40 : -arch) : my - arch * 0.5;
  }

  const endAt = clampDiagramValue(slot, 0, 1);
  const steps = Math.max(4, Math.round(16 * endAt));
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = isActive ? 2.2 : 1.7;
  ctx.lineCap = 'round';
  if (edge.dashed) ctx.setLineDash([6, 4]);

  ctx.beginPath();
  ctx.moveTo(sx, sy);
  let lastX = sx;
  let lastY = sy;
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * endAt;
    const omt = 1 - t;
    const px = omt * omt * sx + 2 * omt * t * ctrlX + t * t * ex;
    const py = omt * omt * sy + 2 * omt * t * ctrlY + t * t * ey;
    ctx.lineTo(px, py);
    lastX = px;
    lastY = py;
  }
  ctx.stroke();
  ctx.setLineDash([]);

  const endAngle = Math.atan2(ey - ctrlY, ex - ctrlX);
  if (edge.directed && slot > 0.7) {
    drawInkArrowHead(ctx, lastX, lastY, endAngle, stroke, 7.5);
  }
  if (edge.bidirectional && slot > 0.7) {
    drawInkArrowHead(ctx, sx, sy, Math.atan2(sy - ctrlY, sx - ctrlX), stroke, 7);
  }

  const spanDist = Math.hypot(ex - sx, ey - sy);
  if (edge.label && slot > 0.55 && spanDist >= 22) {
    // Give short spans enough horizontal room and slightly smaller ink for longer words (e.g. "expansion") so labels don't clip.
    const labelFs = edge.label.length > 8 || spanDist < 72 ? 8.5 : 9.5;
    const maxLblW = Math.min(132, Math.max(84, spanDist + 28));
    const lbl = fitInkLabel(edge.label, labelFs, maxLblW);
    const dims = measureHandwrittenText(lbl, labelFs, maxLblW, 'print');
    const pillW = Math.max(22, Math.min(maxLblW + 6, dims.width + 8));
    const pillH = Math.max(14, Math.min(20, dims.height + 2));
    const tCandidates = [0.5, 0.36, 0.64, 0.28, 0.72];
    const dyCandidates = [-pillH * 0.5 - 2, -pillH - 7, 5, -pillH - 18, 16];
    let bestPos: { x: number; y: number } | null = null;

    for (const tc of tCandidates) {
      const omt = 1 - tc;
      const px = omt * omt * sx + 2 * omt * tc * ctrlX + tc * tc * ex;
      const py = omt * omt * sy + 2 * omt * tc * ctrlY + tc * tc * ey;
      const candX = clampDiagramValue(px - pillW * 0.5, bounds.x + 2, bounds.x + bounds.width - pillW - 2);
      for (const dy of dyCandidates) {
        const candY = clampDiagramValue(py + dy, bounds.y + 18, bounds.y + bounds.height - pillH - 2);
        if (
          !boxOverlapsAny(candX, candY, pillW, pillH, allNodes, 6) &&
          !boxOverlapsAny(candX, candY, pillW, pillH, placedLabelBoxes, 4)
        ) {
          bestPos = { x: candX, y: candY };
          break;
        }
      }
      if (bestPos) break;
    }

    if (bestPos) {
      placedLabelBoxes.push({ x: bestPos.x, y: bestPos.y, width: pillW, height: pillH });
      traceRoundedRect(ctx, bestPos.x, bestPos.y, pillW, pillH, 4);
      ctx.fillStyle = palette.sectionBg;
      ctx.fill();
      drawAlignedHandwrittenText(ctx, lbl, bestPos.x, bestPos.y + 1, clampDiagramValue((slot - 0.55) / 0.45, 0, 1), {
        color: isActive ? edgeAccent.text : palette.textSecondary,
        fontSize: labelFs,
        maxWidth: pillW,
        style: 'print',
        penWidth: 1.15,
        align: 'center',
      });
    }
  }
  ctx.restore();

  return { x: lastX, y: lastY, angle: endAngle };
}
/**
 * Renders a backend-hydrated Lucide/Tabler SVG icon (normalized to a 28x28 space)
 * centered in the upper portion of a diagram node, leaving room below for the node label.
 *
 * Contract: `TeachingBoardService.java` attaches icon strokes to `el.vectorOps` and tags
 * each stroke with `op.text === node.id`. When no strokes match a node, the caller falls
 * back to `SHAPE_RENDERERS[node.shape]`.
 */
function drawNodeSvgIcon(
  ctx: CanvasRenderingContext2D,
  ops: NonNullable<TeachingBoardElementDto['vectorOps']>,
  node: PositionedDiagramNode,
  slot: number,
  strokeColor: string
): void {
  const iconSize = Math.min(30, Math.max(20, node.height - 20));
  const scale = iconSize / 28;
  const ox = node.x + (node.width - iconSize) * 0.5;
  const oy = node.y + 2;

  ctx.save();
  ctx.globalAlpha *= Math.min(1, slot * 1.4);
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.9 / scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const op of ops) {
    const px = op.x ?? 0;
    const py = op.y ?? 0;
    if (op.op === 'path' && op.d) {
      ctx.stroke(new Path2D(op.d));
    } else if (op.op === 'circle') {
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1, (op.w ?? 4) * 0.5), 0, Math.PI * 2);
      ctx.stroke();
    } else if (op.op === 'rect') {
      ctx.strokeRect(px, py, op.w ?? 4, op.h ?? 4);
    } else if (op.op === 'line') {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(op.x2 ?? px, op.y2 ?? py);
      ctx.stroke();
    }
  } 
  ctx.restore();
}

/**
 * Progressive Ink Renderer for auto-laid-out `diagram` primitives:
 * supports 8 node shapes, dashed group containers, O(V+E) topological routing, and curved back-edges.
 */
export function drawDiagramPrimitive(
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
  const layout = computeDiagramLayout(el, x, y, w, h);
  const seed = hashDiagramSeed(`dgm_${layout.caption}_${layout.nodes.length}_${layout.edges.length}`);
  const gen = getSharedRoughGenerator();
  let tip: InkTip | null = null;

  if (layout.caption) {
    const cTip = drawCaption(ctx, fitInkLabel(layout.caption, 13.5, Math.max(96, w - 12)), x + 4, y, Math.min(1, p / 0.14), palette);
    if (cTip) tip = cTip;
  }

  const weights = [
    layout.groups.length > 0 ? 0.14 : 0.01,
    0.50,
    layout.edges.length > 0 ? 0.36 : 0.01,
  ] as const;
  const placedLabelBoxes: DiagramBox[] = [];

  const groupProg = allocWeightedSlot(p, 0, weights);
  if (layout.groups.length > 0 && groupProg > 0.01) {
    layout.groups.forEach((grp, idx) => {
      const slot = allocSequentialSlot(groupProg, idx, layout.groups.length);
      if (slot <= 0.005) return;
      ctx.save();
      ctx.setLineDash([7, 5]);
      const rectDraw = getCachedRoughDrawable(`dgrp_${seed}_${grp.id}`, () =>
        gen.rectangle(grp.x, grp.y, grp.width, grp.height, { roughness: 0.45, seed: seed + idx * 11 })
      );
      tip = drawRoughDrawableProgressively(ctx, rectDraw, slot, palette.textSecondary, 1.35) || tip;
      ctx.setLineDash([]);
      if (slot > 0.45) {
        const captionOffset = layout.caption ? 24 : 4;
        const maxTagW = Math.min(w - 12, Math.max(grp.width - 8, 150));
        const grpLbl = fitInkLabel(grp.label, 9.5, maxTagW);
        const grpDims = measureHandwrittenText(grpLbl, 9.5, maxTagW, 'print');
        const tagW = Math.min(maxTagW + 8, Math.max(36, grpDims.width + 10));
        const tagH = 15;
        const tagX = clampDiagramValue(grp.x + 5, x + 4, x + w - tagW - 4);
        const nonMembers = layout.nodes.filter((n) => n.group !== grp.id);
        const rawTagY = Math.max(y + captionOffset, grp.y - 8);
        const tagY = [rawTagY, grp.y - 11, grp.y + 1].find((cy) => !boxOverlapsAny(tagX, cy, tagW, tagH, nonMembers, 2)) ?? rawTagY;
        placedLabelBoxes.push({ x: tagX, y: tagY, width: tagW, height: tagH });
        traceRoundedRect(ctx, tagX, tagY, tagW, tagH, 3);
        ctx.fillStyle = palette.sectionBg;
        ctx.fill();
        drawAlignedHandwrittenText(ctx, grpLbl, tagX + 3, tagY + 1, 1, {
          color: palette.textSecondary, fontSize: 9.5, maxWidth: tagW - 6, style: 'print', penWidth: 1.1, align: 'left',
        });
      }
      ctx.restore();
    });
  }

  const nodeProg = allocWeightedSlot(p, 1, weights);
  if (nodeProg > 0.005) {
    layout.nodes.forEach((node, idx) => {
      const slot = allocSequentialSlot(nodeProg, idx, layout.nodes.length);
      if (slot <= 0.005) return;
      const nAcc = resolveStateAccent(node.state, palette, accent);
      const isEmph = node.state !== 'normal' && node.state !== 'dim';
      const stroke = isEmph ? nAcc.stroke : palette.textPrimary;

      const nodeIconOps = (el.vectorOps || []).filter((op) => op.text === node.id);
      const hasIcon = nodeIconOps.length > 0;

      if (hasIcon) {
        drawNodeSvgIcon(ctx, nodeIconOps, node, slot, stroke);
      } else {
        const renderer = SHAPE_RENDERERS[node.shape] || SHAPE_RENDERERS.box;
        tip = renderer(ctx, node, slot, seed + idx * 19, stroke, nAcc.fill, palette) || tip;
      }

      if (slot > 0.42) {
        const lblProg = clampDiagramValue((slot - 0.42) / 0.58, 0, 1);
        const safeBox = hasIcon
          ? {
              x: node.x + 2,
              y: node.y + Math.max(24, node.height - 20),
              width: Math.max(32, node.width - 4),
              // Allow 2-line wrapping on narrow icon nodes so 2-word labels don't collide with sibling nodes.
              height: node.width < 110 ? 24 : 16,
              minFontSize: 8.5,
            }
          : getShapeTextBounds(node);
        const baseFs = (hasIcon || node.shape === 'actor') ? 11.5 : Math.min(13, Math.max(10, safeBox.height * 0.34));
        let chosenFs = baseFs;
        let fitted = fitHandwrittenTextToHeight(
          node.label,
          safeBox.width,
          safeBox.height,
          baseFs,
          'print',
          safeBox.minFontSize
        );
        chosenFs = fitted.fontSize;
        while (fitted.width > safeBox.width + 0.5 && chosenFs > safeBox.minFontSize) {
          chosenFs = Math.max(safeBox.minFontSize, Math.round((chosenFs - 0.75) * 4) / 4);
          const d = measureHandwrittenText(node.label, chosenFs, safeBox.width, 'print');
          fitted = { fontSize: chosenFs, width: d.width, height: d.height };
          if (chosenFs <= safeBox.minFontSize) break;
        }
        const fitsBox = fitted.width <= safeBox.width + 1 && fitted.height <= safeBox.height + 2;
        const displayText = fitsBox ? node.label : fitInkLabel(node.label, fitted.fontSize, safeBox.width);
        const renderDims = displayText === node.label
          ? fitted
          : measureHandwrittenText(displayText, fitted.fontSize, safeBox.width, 'print');
        const labelY = (hasIcon || node.shape === 'actor')
          ? safeBox.y
          : safeBox.y + Math.max(0, (safeBox.height - renderDims.height) * 0.5);
        const res = drawAlignedHandwrittenText(ctx, displayText, safeBox.x, labelY, lblProg, {
          color: isEmph ? nAcc.text : palette.textPrimary,
          fontSize: fitted.fontSize,
          maxWidth: safeBox.width,
          style: 'print',
          penWidth: 1.25,
          align: 'center',
        });
        if (res.tip) tip = res.tip;
      }
    });
  }

  const edgeProg = allocWeightedSlot(p, 2, weights);
  if (edgeProg > 0.005 && layout.edges.length > 0) {
    const pairCounts = new Map<string, number>();
    const bounds = { x, y, width: w, height: h };
    layout.edges.forEach((edge, idx) => {
      const from = layout.byId.get(edge.from);
      const to = layout.byId.get(edge.to);
      if (!from || !to) return;
      const slot = allocSequentialSlot(edgeProg, idx, layout.edges.length);
      if (slot <= 0.005) return;
      const key = from.id < to.id ? `${from.id}:${to.id}` : `${to.id}:${from.id}`;
      const seen = pairCounts.get(key) || 0;
      pairCounts.set(key, seen + 1);
      const pairOffset = seen === 0 ? 0 : seen % 2 === 1 ? Math.ceil(seen / 2) : -Math.ceil(seen / 2);
      const eAcc = resolveStateAccent(edge.state, palette, accent);
      tip = drawDiagramEdge(
        ctx, edge, from, to, layout.orientation, slot, eAcc, palette, layout.nodes, placedLabelBoxes, bounds, pairOffset
      ) || tip;
    });
  }

  return { box: { x, y, width: w, height: h }, tip };
}
