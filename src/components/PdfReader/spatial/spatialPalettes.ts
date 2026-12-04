import type React from 'react';
import type {
  SpatialArrayCell,
  SpatialArrayFrame,
  SpatialCardItem,
  SpatialGraphEdge,
  SpatialGraphNode,
  SpatialGridCell,
  SpatialGridFrame,
  SpatialStackItem,
  SpatialTimelineBar,
  SpatialVisualFrame,
  SpatialVisualState,
} from '../../../services/api';
import type { InspectHandler, StatePalette, TooltipPayload } from './spatialTypes';

export const STATE_PALETTES: Record<string, StatePalette> = {
  start: {
    bg: 'rgba(245, 158, 11, 0.16)',
    border: '#f59e0b',
    text: '#fef3c7',
    subtext: '#fcd34d',
    glow: '0 0 0 1px rgba(245, 158, 11, 0.35), 0 4px 12px rgba(245, 158, 11, 0.18)',
    dot: '#fbbf24',
    badgeBg: 'rgba(180, 83, 9, 0.55)',
    label: 'Start',
    summary: 'Starting anchor or base value for this step.',
  },
  active: {
    bg: 'rgba(56, 189, 248, 0.18)',
    border: '#38bdf8',
    text: '#e0f2fe',
    subtext: '#7dd3fc',
    glow: '0 0 0 1px rgba(56, 189, 248, 0.45), 0 4px 14px rgba(56, 189, 248, 0.22)',
    dot: '#38bdf8',
    badgeBg: 'rgba(3, 105, 161, 0.6)',
    label: 'Active',
    summary: 'Currently being compared, checked, or updated right now.',
  },
  match: {
    bg: 'rgba(16, 185, 129, 0.18)',
    border: '#10b981',
    text: '#d1fae5',
    subtext: '#6ee7b7',
    glow: '0 0 0 1px rgba(16, 185, 129, 0.4), 0 4px 12px rgba(16, 185, 129, 0.2)',
    dot: '#34d399',
    badgeBg: 'rgba(4, 120, 87, 0.6)',
    label: 'Match',
    summary: 'Qualifies as a valid partial candidate or solved subproblem.',
  },
  goal: {
    bg: 'rgba(34, 197, 94, 0.24)',
    border: '#22c55e',
    text: '#dcfce7',
    subtext: '#86efac',
    glow: '0 0 0 1px rgba(34, 197, 94, 0.45), 0 4px 16px rgba(34, 197, 94, 0.25)',
    dot: '#4ade80',
    badgeBg: 'rgba(21, 128, 61, 0.65)',
    label: 'Answer',
    summary: 'Locked in as the target result or winning choice for this scene.',
  },
  blocked: {
    bg: 'rgba(239, 68, 68, 0.15)',
    border: '#ef4444',
    text: '#fee2e2',
    subtext: '#fca5a5',
    glow: 'none',
    dot: '#f87171',
    badgeBg: 'rgba(185, 28, 28, 0.55)',
    label: 'Skipped / Blocked',
    summary: 'Ruled out, blocked, or failed the condition here.',
  },
  dim: {
    bg: 'rgba(30, 41, 59, 0.42)',
    border: '#334155',
    text: '#64748b',
    subtext: '#475569',
    glow: 'none',
    dot: '#475569',
    badgeBg: 'rgba(30, 41, 59, 0.8)',
    label: 'Idle',
    summary: 'Already settled or outside the current active focus.',
  },
  normal: {
    bg: 'rgba(30, 41, 59, 0.85)',
    border: '#475569',
    text: '#f1f5f9',
    subtext: '#94a3b8',
    glow: 'none',
    dot: '#94a3b8',
    badgeBg: 'rgba(51, 65, 85, 0.7)',
    label: 'State',
    summary: 'Reference element held unchanged at this step.',
  },
};

export function getStatePalette(state?: SpatialVisualState): StatePalette {
  const key = (state || 'normal').toLowerCase().trim();
  return STATE_PALETTES[key] || STATE_PALETTES.normal;
}

export function getElementInspectProps(
  buildPayload: () => Omit<TooltipPayload, 'anchorRect'>,
  onInspect?: InspectHandler,
  onClearInspect?: () => void
) {
  if (!onInspect) return {};
  const emit = (el: Element | SVGElement) => {
    const r = el.getBoundingClientRect();
    onInspect({
      ...buildPayload(),
      anchorRect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width },
    });
  };
  return {
    tabIndex: 0,
    onMouseEnter: (e: React.MouseEvent<Element>) => emit(e.currentTarget),
    onMouseLeave: () => onClearInspect?.(),
    onFocus: (e: React.FocusEvent<Element>) => emit(e.currentTarget),
    onBlur: () => onClearInspect?.(),
    onClick: (e: React.MouseEvent<Element>) => emit(e.currentTarget),
  };
}

export function sanitizeSvgMarkup(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('<svg')) return null;
  return trimmed
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

function collectStatesInto(frame: SpatialVisualFrame, seen: Set<string>, depth = 0): void {
  if (depth > 2) return;
  const add = (st?: SpatialVisualState) => {
    const key = (st || '').toLowerCase().trim();
    if (key && key !== 'normal' && STATE_PALETTES[key]) seen.add(key);
  };

  switch (frame.kind) {
    case 'ARRAY':
      frame.cells?.forEach((c) => add(c.state));
      break;
    case 'GRID':
      frame.rows?.forEach((r) => r.forEach((c) => add(c.state)));
      break;
    case 'TREE':
    case 'GRAPH':
      frame.nodes?.forEach((n) => add(n.state));
      frame.edges?.forEach((e) => add(e.state));
      break;
    case 'STACK':
      frame.items?.forEach((it) => add(it.state));
      add(frame.incoming?.state);
      break;
    case 'BALANCE':
      seen.add(frame.passed ? 'goal' : 'active');
      break;
    case 'CARDS':
      frame.cards?.forEach((c) => add(c.state));
      break;
    case 'TIMELINE':
      frame.bars?.forEach((b) => add(b.state));
      break;
    case 'COMPOSITE':
      frame.frames?.forEach((sub) => collectStatesInto(sub, seen, depth + 1));
      break;
  }
}

export function collectStates(frame: SpatialVisualFrame): string[] {
  const seen = new Set<string>();
  collectStatesInto(frame, seen, 0);
  return Array.from(seen);
}

export function buildArrayCellTooltip(
  cell: SpatialArrayCell,
  idx: number,
  frame: SpatialArrayFrame,
  pointersAtIdx: { name: string }[],
  inWindow: boolean,
  validWindow: number[] | null
): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(cell.state);
  const labelText = cell.label?.trim() || `idx ${idx}`;
  const tags: string[] = pointersAtIdx.map((p) => `Pointer: ${p.name}`);
  if (inWindow && validWindow) tags.push(`Window [${validWindow[0]}..${validWindow[1]}]`);

  const arcNotes: string[] = [];
  (Array.isArray(frame.arcs) ? frame.arcs : []).forEach((a) => {
    const lbl = a.label ? ` (${a.label})` : '';
    if (Math.round(a.from) === idx) {
      tags.push(`Out -> Pos ${a.to}${lbl}`);
      arcNotes.push(`Connects out to position ${a.to}${lbl}.`);
    }
    if (Math.round(a.to) === idx && Math.round(a.from) !== idx) {
      tags.push(`In <- Pos ${a.from}${lbl}`);
      arcNotes.push(`Updated from position ${a.from}${lbl}.`);
    }
  });

  const sentences: string[] = [];
  if (cell.reason?.trim()) {
    sentences.push(cell.reason.trim());
  } else {
    sentences.push(pal.summary);
    if (pointersAtIdx.length > 0) {
      sentences.push(`Tracked by pointer${pointersAtIdx.length > 1 ? 's' : ''} ${pointersAtIdx.map((p) => p.name).join(', ')}.`);
    }
    if (inWindow && validWindow) {
      sentences.push(`Part of the current active slice [${validWindow[0]}..${validWindow[1]}].`);
    }
    arcNotes.forEach((n) => sentences.push(n));
  }

  return { title: `Position ${idx} (${labelText}) · Value: ${cell.value}`, state: cell.state, reason: sentences.join(' '), tags };
}

export function buildGridCellTooltip(
  cell: SpatialGridCell,
  r: number,
  c: number,
  frame: SpatialGridFrame
): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(cell.state);
  const rLabel = frame.rowHeaders?.[r] ?? `row ${r}`;
  const cLabel = frame.colHeaders?.[c] ?? `col ${c}`;
  const tags: string[] = [];
  const arrowNotes: string[] = [];

  (frame.arrows || []).forEach((a) => {
    const lbl = a.label ? ` (${a.label})` : '';
    if (Array.isArray(a.from) && a.from[0] === r && a.from[1] === c) {
      tags.push(`Out -> [${a.to[0]},${a.to[1]}]${lbl}`);
      arrowNotes.push(`Feeds into cell [${a.to[0]}, ${a.to[1]}]${lbl}.`);
    }
    if (Array.isArray(a.to) && a.to[0] === r && a.to[1] === c) {
      tags.push(`In <- [${a.from[0]},${a.from[1]}]${lbl}`);
      arrowNotes.push(`Computed from cell [${a.from[0]}, ${a.from[1]}]${lbl}.`);
    }
  });

  return {
    title: `Cell (${rLabel}, ${cLabel}) · Value: ${cell.value}`,
    state: cell.state,
    reason: cell.reason?.trim() || [pal.summary, ...arrowNotes].join(' '),
    tags,
  };
}

export function buildNodeTooltip(node: SpatialGraphNode, edges: SpatialGraphEdge[]): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(node.state);
  const tags: string[] = [];
  edges.forEach((e) => {
    if (e.from === node.id) tags.push(`-> ${e.to}${e.label ? ` (${e.label})` : ''}`);
    else if (e.to === node.id) tags.push(`<- ${e.from}${e.label ? ` (${e.label})` : ''}`);
  });
  return {
    title: `Node ${node.label}${node.sublabel ? ` · ${node.sublabel}` : ''}`,
    state: node.state,
    reason: node.reason?.trim() || `${pal.summary}${node.sublabel ? ` Role: ${node.sublabel}.` : ''}`,
    tags: tags.slice(0, 4),
  };
}

export function buildStackItemTooltip(
  item: SpatialStackItem,
  idx: number,
  total: number,
  isIncoming: boolean
): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(item.state);
  const roleTag = isIncoming ? 'Incoming Candidate' : idx === total - 1 ? 'Top of Stack' : `Depth #${idx + 1}`;
  const defaultReason = isIncoming ? 'Waiting to enter from the top — compared against the current top item.' : pal.summary;
  return { title: `${roleTag}: ${item.label}`, state: item.state, reason: item.reason?.trim() || defaultReason, tags: [roleTag] };
}

export function buildTimelineBarTooltip(bar: SpatialTimelineBar, unit?: string): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(bar.state);
  const u = unit || '';
  const rangeText = Math.abs(bar.end - bar.start) < 1e-6 ? `@ ${bar.start}${u}` : `[${bar.start}${u} .. ${bar.end}${u}]`;
  return {
    title: `${bar.label} ${rangeText}`,
    state: bar.state,
    reason: bar.reason?.trim() || (bar.sublabel ? `${pal.summary} (${bar.sublabel})` : pal.summary),
    tags: bar.sublabel ? [bar.sublabel] : [],
  };
}

export function buildCardTooltip(card: SpatialCardItem): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(card.state);
  return {
    title: card.title,
    state: card.state,
    reason: card.reason?.trim() || pal.summary,
    tags: card.items?.length ? [`${card.items.length} item${card.items.length > 1 ? 's' : ''}`] : [],
  };
}
