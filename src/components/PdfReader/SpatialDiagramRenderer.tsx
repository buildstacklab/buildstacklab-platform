import React, { useId, useState } from 'react';
import type {
  SpatialArrayCell,
  SpatialArrayFrame,
  SpatialBalanceFrame,
  SpatialCardItem,
  SpatialCardsFrame,
  SpatialCompositeFrame,
  SpatialGraphEdge,
  SpatialGraphNode,
  SpatialGridCell,
  SpatialGridFrame,
  SpatialStackFrame,
  SpatialStackItem,
  SpatialTimelineBar,
  SpatialTimelineFrame,
  SpatialTreeGraphFrame,
  SpatialVisualFrame,
  SpatialVisualState,
} from '../../services/api';

export interface SpatialDiagramRendererProps {
  frame?: SpatialVisualFrame | null;
  fallbackSvg?: string;
  stagePhase?: string;
  compact?: boolean;
}

interface StatePalette {
  bg: string;
  border: string;
  text: string;
  subtext: string;
  glow: string;
  dot: string;
  badgeBg: string;
  label: string;
  summary: string;
}

interface TooltipPayload {
  title: string;
  state?: SpatialVisualState;
  reason: string;
  tags: string[];
  anchorRect: { left: number; right: number; top: number; bottom: number; width: number };
}

type InspectHandler = (payload: TooltipPayload) => void;

const STATE_PALETTES: Record<string, StatePalette> = {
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

function getElementInspectProps(
  buildPayload: () => Omit<TooltipPayload, 'anchorRect'>,
  onInspect?: InspectHandler,
  onClearInspect?: () => void
) {
  if (!onInspect) return {};
  const emit = (el: Element | SVGElement) => {
    const r = el.getBoundingClientRect();
    onInspect({
      ...buildPayload(),
      anchorRect: {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        width: r.width,
      },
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

function buildArrayCellTooltip(
  cell: SpatialArrayCell,
  idx: number,
  frame: SpatialArrayFrame,
  pointersAtIdx: { name: string }[],
  inWindow: boolean,
  validWindow: number[] | null
): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(cell.state);
  const labelText = cell.label && cell.label.trim() ? cell.label.trim() : `idx ${idx}`;
  const title = `Position ${idx} (${labelText}) · Value: ${cell.value}`;

  const tags: string[] = [];
  pointersAtIdx.forEach((p) => tags.push(`Pointer: ${p.name}`));
  if (inWindow && validWindow) {
    tags.push(`Window [${validWindow[0]}..${validWindow[1]}]`);
  }

  const arcs = Array.isArray(frame.arcs) ? frame.arcs : [];
  const arcNotes: string[] = [];
  arcs.forEach((a) => {
    if (Math.round(a.from) === idx) {
      const lbl = a.label ? ` (${a.label})` : '';
      tags.push(`Out -> Pos ${a.to}${lbl}`);
      arcNotes.push(`Connects out to position ${a.to}${lbl}.`);
    }
    if (Math.round(a.to) === idx && Math.round(a.from) !== idx) {
      const lbl = a.label ? ` (${a.label})` : '';
      tags.push(`In <- Pos ${a.from}${lbl}`);
      arcNotes.push(`Updated from position ${a.from}${lbl}.`);
    }
  });

  const sentences: string[] = [];
  if (cell.reason && cell.reason.trim()) {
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

  return {
    title,
    state: cell.state,
    reason: sentences.join(' '),
    tags,
  };
}

function buildGridCellTooltip(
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
    if (Array.isArray(a.from) && a.from[0] === r && a.from[1] === c) {
      const lbl = a.label ? ` (${a.label})` : '';
      tags.push(`Out -> [${a.to[0]},${a.to[1]}]${lbl}`);
      arrowNotes.push(`Feeds into cell [${a.to[0]}, ${a.to[1]}]${lbl}.`);
    }
    if (Array.isArray(a.to) && a.to[0] === r && a.to[1] === c) {
      const lbl = a.label ? ` (${a.label})` : '';
      tags.push(`In <- [${a.from[0]},${a.from[1]}]${lbl}`);
      arrowNotes.push(`Computed from cell [${a.from[0]}, ${a.from[1]}]${lbl}.`);
    }
  });

  const reason =
    cell.reason && cell.reason.trim()
      ? cell.reason.trim()
      : [pal.summary, ...arrowNotes].join(' ');

  return {
    title: `Cell (${rLabel}, ${cLabel}) · Value: ${cell.value}`,
    state: cell.state,
    reason,
    tags,
  };
}

function buildNodeTooltip(
  node: SpatialGraphNode,
  edges: SpatialGraphEdge[]
): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(node.state);
  const tags: string[] = [];
  edges.forEach((e) => {
    if (e.from === node.id) {
      tags.push(`-> ${e.to}${e.label ? ` (${e.label})` : ''}`);
    } else if (e.to === node.id) {
      tags.push(`<- ${e.from}${e.label ? ` (${e.label})` : ''}`);
    }
  });
  const reason =
    node.reason && node.reason.trim()
      ? node.reason.trim()
      : `${pal.summary}${node.sublabel ? ` Role: ${node.sublabel}.` : ''}`;
  return {
    title: `Node ${node.label}${node.sublabel ? ` · ${node.sublabel}` : ''}`,
    state: node.state,
    reason,
    tags: tags.slice(0, 4),
  };
}

function buildStackItemTooltip(
  item: SpatialStackItem,
  idx: number,
  total: number,
  isIncoming: boolean
): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(item.state);
  const roleTag = isIncoming ? 'Incoming Candidate' : idx === total - 1 ? 'Top of Stack' : `Depth #${idx + 1}`;
  const defaultReason = isIncoming
    ? 'Waiting to enter from the top — compared against the current top item.'
    : pal.summary;
  return {
    title: `${roleTag}: ${item.label}`,
    state: item.state,
    reason: item.reason?.trim() || defaultReason,
    tags: [roleTag],
  };
}

function buildTimelineBarTooltip(bar: SpatialTimelineBar, unit?: string): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(bar.state);
  const rangeText =
    Math.abs(bar.end - bar.start) < 1e-6
      ? `@ ${bar.start}${unit || ''}`
      : `[${bar.start}${unit || ''} .. ${bar.end}${unit || ''}]`;
  return {
    title: `${bar.label} ${rangeText}`,
    state: bar.state,
    reason: bar.reason?.trim() || (bar.sublabel ? `${pal.summary} (${bar.sublabel})` : pal.summary),
    tags: bar.sublabel ? [bar.sublabel] : [],
  };
}

function buildCardTooltip(card: SpatialCardItem): Omit<TooltipPayload, 'anchorRect'> {
  const pal = getStatePalette(card.state);
  return {
    title: card.title,
    state: card.state,
    reason: card.reason?.trim() || pal.summary,
    tags: card.items?.length ? [`${card.items.length} item${card.items.length > 1 ? 's' : ''}`] : [],
  };
}

const DiagramFloatingTooltip: React.FC<{ data: TooltipPayload }> = ({ data }) => {
  const pal = getStatePalette(data.state);
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const maxWidth = 290;
  const half = maxWidth / 2;
  const rawCenter = (data.anchorRect.left + data.anchorRect.right) / 2;
  const clampedLeft = Math.max(half + 12, Math.min(vw - half - 12, rawCenter));
  const showBelow = data.anchorRect.top < 140;

  return (
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        left: clampedLeft,
        top: showBelow ? data.anchorRect.bottom + 10 : data.anchorRect.top - 10,
        transform: showBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
        width: 'max-content',
        maxWidth,
        backgroundColor: '#020617',
        border: `1.5px solid ${pal.border}`,
        borderRadius: 9,
        padding: '9px 11px',
        boxShadow: '0 12px 28px rgba(2, 6, 23, 0.68)',
        pointerEvents: 'none',
        zIndex: 210000,
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 11.5, fontWeight: 800, color: '#f8fafc', fontFamily: 'var(--font-mono)' }}>
          {data.title}
        </span>
        <span
          style={{
            fontSize: 9.5,
            fontWeight: 800,
            color: pal.text,
            backgroundColor: pal.badgeBg,
            border: `1px solid ${pal.border}`,
            borderRadius: 999,
            padding: '1px 6px',
            whiteSpace: 'nowrap',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}
        >
          {pal.label}
        </span>
      </div>
      <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.45 }}>
        {data.reason}
      </div>
      {data.tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
          {data.tags.map((tag, idx) => (
            <span
              key={`tt-tag-${idx}`}
              style={{
                fontSize: 9.5,
                fontWeight: 700,
                color: '#7dd3fc',
                backgroundColor: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                borderRadius: 5,
                padding: '1px 6px',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

function getStatePalette(state?: SpatialVisualState): StatePalette {
  const key = (state || 'normal').toLowerCase().trim();
  return STATE_PALETTES[key] || STATE_PALETTES.normal;
}

function sanitizeSvgMarkup(raw?: string): string | null {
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
    if (key && key !== 'normal' && STATE_PALETTES[key]) {
      seen.add(key);
    }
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

function collectStates(frame: SpatialVisualFrame): string[] {
  const seen = new Set<string>();
  collectStatesInto(frame, seen, 0);
  return Array.from(seen);
}

/* -------------------------------------------------------------------------- */
/* 1. ARRAY / SEQUENCE VIEW                                                   */
/* -------------------------------------------------------------------------- */

const ArrayFrameView: React.FC<{
  frame: SpatialArrayFrame;
  svgIdPrefix: string;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, svgIdPrefix, compact, onInspect, onClearInspect }) => {
  const cells = Array.isArray(frame.cells) ? frame.cells : [];
  if (cells.length === 0) {
    return <EmptyFrameNotice message="No cells available for this sequence step." />;
  }

  const count = cells.length;
  const slotW = count <= 5 ? 88 : count <= 8 ? 72 : count <= 11 ? 60 : 52;
  const gap = 8;
  const padX = 16;
  const step = slotW + gap;
  const totalW = padX * 2 + count * slotW + Math.max(0, count - 1) * gap;
  const arcs = Array.isArray(frame.arcs) ? frame.arcs : [];
  const pointers = Array.isArray(frame.pointers) ? frame.pointers : [];
  const centerX = (idx: number) => padX + idx * step + slotW / 2;

  const pointersByIndex = new Map<number, typeof pointers>();
  pointers.forEach((p) => {
    const idx = Math.max(0, Math.min(count - 1, Math.round(p.index)));
    const bucket = pointersByIndex.get(idx) || [];
    bucket.push(p);
    pointersByIndex.set(idx, bucket);
  });

  const validWindow =
    Array.isArray(frame.windowRange) &&
    frame.windowRange.length === 2 &&
    Number.isFinite(frame.windowRange[0]) &&
    Number.isFinite(frame.windowRange[1])
      ? [
          Math.max(0, Math.min(count - 1, Math.min(frame.windowRange[0], frame.windowRange[1]))),
          Math.max(0, Math.min(count - 1, Math.max(frame.windowRange[0], frame.windowRange[1]))),
        ]
      : null;

  const arrowMarkerId = `${svgIdPrefix}-arr-arc`;

  return (
    <div style={{ width: '100%', overflowX: 'auto', paddingBottom: 4 }}>
      <div style={{ width: totalW, minWidth: '100%', margin: '0 auto', position: 'relative' }}>
        {arcs.length > 0 && (
          <svg
            width={totalW}
            height={54}
            viewBox={`0 0 ${totalW} 54`}
            style={{ display: 'block', margin: '0 auto', overflow: 'visible' }}
          >
            <defs>
              <marker
                id={arrowMarkerId}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
            </defs>
            {arcs.map((arc, idx) => {
              const fromIdx = Math.max(0, Math.min(count - 1, Math.round(arc.from)));
              const toIdx = Math.max(0, Math.min(count - 1, Math.round(arc.to)));
              const isSelf = fromIdx === toIdx;
              const x1 = centerX(fromIdx);
              const x2 = centerX(toIdx);
              const midX = (x1 + x2) / 2;
              const lift = isSelf ? 34 : Math.min(44, Math.max(20, Math.abs(x2 - x1) * 0.25));
              const ctrlY = 50 - lift;
              const pathD = isSelf
                ? `M ${x1 - 10} 49 C ${x1 - 18} 14, ${x1 + 18} 14, ${x1 + 10} 49`
                : `M ${x1} 49 Q ${midX} ${ctrlY} ${x2} 49`;
              return (
                <g key={`arc-${idx}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeDasharray={isSelf ? undefined : '4 3'}
                    markerEnd={`url(#${arrowMarkerId})`}
                  />
                  {arc.label && (
                    <g>
                      <rect
                        x={midX - Math.max(24, arc.label.length * 3.8)}
                        y={Math.max(2, (ctrlY + 49) / 2 - 14)}
                        width={Math.max(48, arc.label.length * 7.6)}
                        height={17}
                        rx={8}
                        fill="#0f172a"
                        stroke="#38bdf8"
                        strokeWidth={1}
                      />
                      <text
                        x={midX}
                        y={Math.max(13, (ctrlY + 49) / 2 - 2)}
                        textAnchor="middle"
                        fill="#e0f2fe"
                        fontSize={10}
                        fontWeight={700}
                        fontFamily="var(--font-mono)"
                      >
                        {arc.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* Window rail + cells row */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'stretch',
            gap,
            padding: `${validWindow ? 18 : 4}px ${padX}px 6px`,
          }}
        >
          {validWindow && (
            <div
              style={{
                position: 'absolute',
                left: padX + validWindow[0] * step - 5,
                width: (validWindow[1] - validWindow[0] + 1) * slotW + (validWindow[1] - validWindow[0]) * gap + 10,
                top: 2,
                bottom: 0,
                border: '1.5px dashed #38bdf8',
                borderRadius: 10,
                backgroundColor: 'rgba(56, 189, 248, 0.07)',
                pointerEvents: 'none',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: 2,
                  left: 8,
                  fontSize: 9,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  color: '#38bdf8',
                  textTransform: 'uppercase',
                }}
              >
                Active Window [{validWindow[0]}..{validWindow[1]}]
              </span>
            </div>
          )}

          {cells.map((cell, idx) => {
            const pal = getStatePalette(cell.state);
            const pointersHere = pointersByIndex.get(idx) || [];
            const inWindow = Boolean(validWindow && idx >= validWindow[0] && idx <= validWindow[1]);
            const hasArc = arcs.some((a) => Math.round(a.from) === idx || Math.round(a.to) === idx);
            const isHighlighted =
              (cell.state && cell.state.toLowerCase() !== 'normal') ||
              pointersHere.length > 0 ||
              inWindow ||
              hasArc ||
              Boolean(cell.reason);
            const inspectProps = getElementInspectProps(
              () => buildArrayCellTooltip(cell, idx, frame, pointersHere, inWindow, validWindow),
              onInspect,
              onClearInspect
            );
            return (
              <div
                key={`cell-${idx}`}
                {...inspectProps}
                style={{
                  width: slotW,
                  minHeight: compact ? 52 : 62,
                  flexShrink: 0,
                  borderRadius: 8,
                  border: `1.5px solid ${pal.border}`,
                  backgroundColor: pal.bg,
                  boxShadow: pal.glow,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '6px 4px',
                  position: 'relative',
                  zIndex: 1,
                  cursor: onInspect ? (isHighlighted ? 'help' : 'pointer') : 'default',
                  outline: 'none',
                  transition: 'transform 0.12s ease, box-shadow 0.12s ease',
                }}
              >
                {isHighlighted && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 5,
                      height: 5,
                      borderRadius: '50%',
                      backgroundColor: pal.dot,
                      opacity: 0.9,
                    }}
                  />
                )}
                {cell.label && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: pal.subtext,
                      fontFamily: 'var(--font-mono)',
                      marginBottom: 2,
                      textAlign: 'center',
                      lineHeight: 1.1,
                      wordBreak: 'break-word',
                    }}
                  >
                    {cell.label}
                  </span>
                )}
                <span
                  style={{
                    fontSize: count > 9 ? 13 : 15,
                    fontWeight: 800,
                    color: pal.text,
                    fontFamily: 'var(--font-mono)',
                    textAlign: 'center',
                    lineHeight: 1.15,
                    wordBreak: 'break-word',
                  }}
                >
                  {cell.value}
                </span>
              </div>
            );
          })}
        </div>

        {/* Aligned pointer badges under cells */}
        {pointers.length > 0 && (
          <div style={{ display: 'flex', gap, padding: `2px ${padX}px 0` }}>
            {cells.map((_, idx) => {
              const bucket = pointersByIndex.get(idx) || [];
              return (
                <div
                  key={`ptr-col-${idx}`}
                  style={{
                    width: slotW,
                    flexShrink: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  {bucket.length > 0 && (
                    <span style={{ fontSize: 11, color: bucket[0].color || '#38bdf8', lineHeight: 1, fontWeight: 800 }}>
                      ▲
                    </span>
                  )}
                  {bucket.map((ptr, pIdx) => (
                    <span
                      key={`ptr-${idx}-${pIdx}`}
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: '#0f172a',
                        backgroundColor: ptr.color || '#38bdf8',
                        borderRadius: 999,
                        padding: '2px 7px',
                        whiteSpace: 'nowrap',
                        fontFamily: 'var(--font-mono)',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                      }}
                    >
                      {ptr.name}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. GRID / MATRIX VIEW                                                      */
/* -------------------------------------------------------------------------- */

const GridFrameView: React.FC<{
  frame: SpatialGridFrame;
  svgIdPrefix: string;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, svgIdPrefix, compact, onInspect, onClearInspect }) => {
  const rows = Array.isArray(frame.rows) ? frame.rows : [];
  if (rows.length === 0) {
    return <EmptyFrameNotice message="No grid rows available for this step." />;
  }

  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const rowCount = rows.length;
  const hasRowHeaders = Array.isArray(frame.rowHeaders) && frame.rowHeaders.length > 0;
  const hasColHeaders = Array.isArray(frame.colHeaders) && frame.colHeaders.length > 0;

  const rowHeaderW = hasRowHeaders ? 64 : 0;
  const colHeaderH = hasColHeaders ? 24 : 0;
  const cellW = colCount <= 5 ? 68 : colCount <= 8 ? 54 : 44;
  const cellH = compact ? 40 : 48;
  const gap = 5;

  const gridW = rowHeaderW + colCount * cellW + Math.max(0, colCount - 1) * gap;
  const gridH = colHeaderH + rowCount * cellH + Math.max(0, rowCount - 1) * gap;

  const cellCenter = (r: number, c: number) => ({
    x: rowHeaderW + c * (cellW + gap) + cellW / 2,
    y: colHeaderH + r * (cellH + gap) + cellH / 2,
  });

  const arrows = Array.isArray(frame.arrows) ? frame.arrows : [];
  const markerId = `${svgIdPrefix}-grid-arrow`;

  return (
    <div style={{ width: '100%', overflowX: 'auto', display: 'flex', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: gridW, minHeight: gridH }}>
        {hasColHeaders && (
          <div style={{ display: 'flex', gap, marginLeft: rowHeaderW, height: colHeaderH, alignItems: 'center' }}>
            {Array.from({ length: colCount }).map((_, c) => (
              <div
                key={`ch-${c}`}
                style={{
                  width: cellW,
                  textAlign: 'center',
                  fontSize: 10,
                  fontWeight: 700,
                  color: '#94a3b8',
                  fontFamily: 'var(--font-mono)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {frame.colHeaders?.[c] ?? ''}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap }}>
          {rows.map((row, r) => (
            <div key={`gr-${r}`} style={{ display: 'flex', alignItems: 'center', gap }}>
              {hasRowHeaders && (
                <div
                  style={{
                    width: rowHeaderW - gap,
                    paddingRight: 4,
                    textAlign: 'right',
                    fontSize: 10,
                    fontWeight: 700,
                    color: '#94a3b8',
                    fontFamily: 'var(--font-mono)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {frame.rowHeaders?.[r] ?? ''}
                </div>
              )}
              {row.map((cell, c) => {
                const pal = getStatePalette(cell.state);
                const isBlocked = (cell.state || '').toLowerCase() === 'blocked';
                const inspectProps = getElementInspectProps(
                  () => buildGridCellTooltip(cell, r, c, frame),
                  onInspect,
                  onClearInspect
                );
                return (
                  <div
                    key={`gc-${r}-${c}`}
                    {...inspectProps}
                    style={{
                      width: cellW,
                      height: cellH,
                      borderRadius: 7,
                      border: `1.5px solid ${pal.border}`,
                      background: isBlocked
                        ? 'repeating-linear-gradient(135deg, rgba(239,68,68,0.16) 0 6px, rgba(15,23,42,0.75) 6px 12px)'
                        : pal.bg,
                      boxShadow: pal.glow,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 4,
                      fontSize: colCount > 7 ? 11 : 13,
                      fontWeight: 800,
                      color: pal.text,
                      fontFamily: 'var(--font-mono)',
                      textAlign: 'center',
                      cursor: onInspect ? 'help' : 'default',
                      outline: 'none',
                    }}
                  >
                    {cell.value}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {arrows.length > 0 && (
          <svg
            width={gridW}
            height={gridH}
            viewBox={`0 0 ${gridW} ${gridH}`}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 4 }}
          >
            <defs>
              <marker
                id={markerId}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
            </defs>
            {arrows.map((arrow, idx) => {
              if (!Array.isArray(arrow.from) || !Array.isArray(arrow.to)) return null;
              if (arrow.from[0] === arrow.to[0] && arrow.from[1] === arrow.to[1]) return null;
              const p1 = cellCenter(arrow.from[0], arrow.from[1]);
              const p2 = cellCenter(arrow.to[0], arrow.to[1]);
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const dist = Math.hypot(dx, dy) || 1;
              const pad = 12;
              const x1 = p1.x + (dx / dist) * pad;
              const y1 = p1.y + (dy / dist) * pad;
              const x2 = p2.x - (dx / dist) * pad;
              const y2 = p2.y - (dy / dist) * pad;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              return (
                <g key={`ga-${idx}`}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#38bdf8"
                    strokeWidth={2.2}
                    markerEnd={`url(#${markerId})`}
                  />
                  {arrow.label && (
                    <g>
                      <rect
                        x={mx - Math.max(14, arrow.label.length * 3.8)}
                        y={my - 9}
                        width={Math.max(28, arrow.label.length * 7.6)}
                        height={16}
                        rx={8}
                        fill="#0f172a"
                        stroke="#38bdf8"
                      />
                      <text
                        x={mx}
                        y={my + 2}
                        textAnchor="middle"
                        fill="#e0f2fe"
                        fontSize={9}
                        fontWeight={700}
                        fontFamily="var(--font-mono)"
                      >
                        {arrow.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. TREE / GRAPH VIEW                                                       */
/* -------------------------------------------------------------------------- */

interface PositionedNode extends SpatialGraphNode {
  px: number;
  py: number;
  boxW: number;
  boxH: number;
}

function layoutGraphNodes(
  nodes: SpatialGraphNode[],
  edges: SpatialGraphEdge[],
  kind: 'TREE' | 'GRAPH',
  canvasW: number,
  canvasH: number
): PositionedNode[] {
  if (nodes.length === 0) return [];

  const padX = 76;
  const padY = 44;
  const usableW = canvasW - padX * 2;
  const usableH = canvasH - padY * 2;

  const allHaveCoords = nodes.every(
    (n) => typeof n.x === 'number' && Number.isFinite(n.x) && typeof n.y === 'number' && Number.isFinite(n.y)
  );

  const rawCoords = new Map<string, { x: number; y: number }>();

  if (allHaveCoords) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.x as number);
      maxX = Math.max(maxX, n.x as number);
      minY = Math.min(minY, n.y as number);
      maxY = Math.max(maxY, n.y as number);
    });
    const treatAsPercent = minX >= 0 && maxX <= 100 && minY >= 0 && maxY <= 100;
    nodes.forEach((n) => {
      const rx = n.x as number;
      const ry = n.y as number;
      const nx = treatAsPercent
        ? padX + (rx / 100) * usableW
        : maxX === minX
        ? canvasW / 2
        : padX + ((rx - minX) / (maxX - minX)) * usableW;
      const ny = treatAsPercent
        ? padY + (ry / 100) * usableH
        : maxY === minY
        ? canvasH / 2
        : padY + ((ry - minY) / (maxY - minY)) * usableH;
      rawCoords.set(n.id, { x: nx, y: ny });
    });
  } else if (kind === 'TREE') {
    const inDeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
    const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
    edges.forEach((e) => {
      if (adj.has(e.from) && inDeg.has(e.to)) {
        adj.get(e.from)!.push(e.to);
        inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
      }
    });
    const roots = nodes.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id);
    if (roots.length === 0) roots.push(nodes[0].id);

    const depth = new Map<string, number>();
    const queue: string[] = [];
    roots.forEach((id) => {
      depth.set(id, 0);
      queue.push(id);
    });
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curD = depth.get(cur) || 0;
      for (const nxt of adj.get(cur) || []) {
        if (!depth.has(nxt)) {
          depth.set(nxt, curD + 1);
          queue.push(nxt);
        }
      }
    }
    let maxD = 0;
    nodes.forEach((n) => {
      if (!depth.has(n.id)) depth.set(n.id, 0);
      maxD = Math.max(maxD, depth.get(n.id) || 0);
    });
    const levels = new Map<number, SpatialGraphNode[]>();
    nodes.forEach((n) => {
      const d = depth.get(n.id) || 0;
      const list = levels.get(d) || [];
      list.push(n);
      levels.set(d, list);
    });
    levels.forEach((list, d) => {
      const y = maxD === 0 ? canvasH / 2 : padY + (d / maxD) * usableH;
      list.forEach((n, idx) => {
        const x =
          list.length === 1 ? canvasW / 2 : padX + ((idx + 0.5) / list.length) * usableW;
        rawCoords.set(n.id, { x, y });
      });
    });
  } else {
    const cx = canvasW / 2;
    const cy = canvasH / 2;
    const rx = usableW * 0.42;
    const ry = usableH * 0.42;
    nodes.forEach((n, idx) => {
      if (
        typeof n.x === 'number' &&
        Number.isFinite(n.x) &&
        typeof n.y === 'number' &&
        Number.isFinite(n.y)
      ) {
        rawCoords.set(n.id, {
          x: padX + (Math.max(0, Math.min(100, n.x)) / 100) * usableW,
          y: padY + (Math.max(0, Math.min(100, n.y)) / 100) * usableH,
        });
      } else if (nodes.length === 1) {
        rawCoords.set(n.id, { x: cx, y: cy });
      } else {
        const angle = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2;
        rawCoords.set(n.id, { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry });
      }
    });
  }

  return nodes.map((n) => {
    const pt = rawCoords.get(n.id) || { x: canvasW / 2, y: canvasH / 2 };
    const textLen = Math.max((n.label || '').length, (n.sublabel || '').length * 0.85);
    const boxW = Math.max(54, Math.min(148, textLen * 8.2 + 24));
    const boxH = n.sublabel ? 44 : 32;
    return {
      ...n,
      px: pt.x,
      py: pt.y,
      boxW,
      boxH,
    };
  });
}

const TreeGraphFrameView: React.FC<{
  frame: SpatialTreeGraphFrame;
  svgIdPrefix: string;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, svgIdPrefix, compact, onInspect, onClearInspect }) => {
  const nodes = Array.isArray(frame.nodes) ? frame.nodes : [];
  const edges = Array.isArray(frame.edges) ? frame.edges : [];
  if (nodes.length === 0) {
    return <EmptyFrameNotice message="No nodes available for this diagram." />;
  }

  const canvasW = 640;
  const canvasH = compact ? 250 : 290;
  const positioned = layoutGraphNodes(nodes, edges, frame.kind, canvasW, canvasH);
  const byId = new Map(positioned.map((n) => [n.id, n]));
  const markerDefaultId = `${svgIdPrefix}-edge-arrow`;
  const markerActiveId = `${svgIdPrefix}-edge-arrow-active`;
  const markerGoalId = `${svgIdPrefix}-edge-arrow-goal`;

  return (
    <svg
      viewBox={`0 0 ${canvasW} ${canvasH}`}
      style={{
        width: '100%',
        height: 'auto',
        maxHeight: compact ? 240 : 300,
        display: 'block',
        margin: '0 auto',
      }}
    >
      <defs>
        {[
          { id: markerDefaultId, color: '#64748b' },
          { id: markerActiveId, color: '#38bdf8' },
          { id: markerGoalId, color: '#22c55e' },
        ].map((m) => (
          <marker
            key={m.id}
            id={m.id}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={m.color} />
          </marker>
        ))}
      </defs>

      {/* Subtle blueprint dot matrix */}
      <g opacity={0.18}>
        {Array.from({ length: 15 }).map((_, gx) =>
          Array.from({ length: 7 }).map((__, gy) => (
            <circle key={`dot-${gx}-${gy}`} cx={40 + gx * 40} cy={25 + gy * 40} r={1} fill="#64748b" />
          ))
        )}
      </g>

      {/* Edges */}
      {edges.map((edge, idx) => {
        const src = byId.get(edge.from);
        const dst = byId.get(edge.to);
        if (!src || !dst) return null;

        const dx = dst.px - src.px;
        const dy = dst.py - src.py;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;

        const startTrim = Math.min(dist * 0.25, Math.abs(ux) * (src.boxW / 2) + Math.abs(uy) * (src.boxH / 2) * 0.5 + 4);
        const endTrim = Math.min(dist * 0.28, Math.abs(ux) * (dst.boxW / 2) + Math.abs(uy) * (dst.boxH / 2) * 0.5 + 8);
        const x1 = src.px + ux * startTrim;
        const y1 = src.py + uy * startTrim;
        const x2 = dst.px - ux * endTrim;
        const y2 = dst.py - uy * endTrim;

        const edgeState = (edge.state || '').toLowerCase();
        const strokeColor =
          edgeState === 'goal' || edgeState === 'match'
            ? '#22c55e'
            : edgeState === 'active' || edgeState === 'start'
            ? '#38bdf8'
            : edgeState === 'blocked'
            ? '#ef4444'
            : '#64748b';
        const markerId =
          edgeState === 'goal' || edgeState === 'match'
            ? markerGoalId
            : edgeState === 'active' || edgeState === 'start'
            ? markerActiveId
            : markerDefaultId;
        const isHighlighted = edgeState === 'active' || edgeState === 'goal' || edgeState === 'match';
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;

        return (
          <g key={`edge-${idx}`}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={strokeColor}
              strokeWidth={isHighlighted ? 2.6 : 1.75}
              strokeDasharray={edgeState === 'blocked' ? '5 4' : undefined}
              markerEnd={edge.directed === false ? undefined : `url(#${markerId})`}
            />
            {edge.label && (
              <g>
                <rect
                  x={mx - Math.max(16, edge.label.length * 3.8 + 6)}
                  y={my - 9}
                  width={Math.max(32, edge.label.length * 7.6 + 12)}
                  height={18}
                  rx={9}
                  fill="#0b1120"
                  stroke={strokeColor}
                  strokeWidth={1}
                />
                <text
                  x={mx}
                  y={my + 3.5}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize={10}
                  fontWeight={700}
                  fontFamily="var(--font-mono)"
                >
                  {edge.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {positioned.map((node) => {
        const pal = getStatePalette(node.state);
        const rx = node.px - node.boxW / 2;
        const ry = node.py - node.boxH / 2;
        const inspectProps = getElementInspectProps(
          () => buildNodeTooltip(node, edges),
          onInspect,
          onClearInspect
        );
        return (
          <g
            key={`node-${node.id}`}
            {...inspectProps}
            style={{ cursor: onInspect ? 'help' : 'default', outline: 'none' }}
          >
            <rect
              x={rx}
              y={ry}
              width={node.boxW}
              height={node.boxH}
              rx={10}
              fill="#0f172a"
              stroke={pal.border}
              strokeWidth={node.state && node.state !== 'normal' ? 2.2 : 1.5}
            />
            <rect
              x={rx}
              y={ry}
              width={node.boxW}
              height={node.boxH}
              rx={10}
              fill={pal.bg}
            />
            <text
              x={node.px}
              y={node.sublabel ? node.py - 3 : node.py + 4}
              textAnchor="middle"
              fill={pal.text}
              fontSize={12}
              fontWeight={800}
              fontFamily="var(--font-mono)"
            >
              {node.label}
            </text>
            {node.sublabel && (
              <text
                x={node.px}
                y={node.py + 13}
                textAnchor="middle"
                fill={pal.subtext}
                fontSize={10}
                fontWeight={600}
                fontFamily="var(--font-sans)"
              >
                {node.sublabel}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. STACK / KNAPSACK CONTAINER VIEW                                         */
/* -------------------------------------------------------------------------- */

const StackFrameView: React.FC<{
  frame: SpatialStackFrame;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, onInspect, onClearInspect }) => {
  const items = Array.isArray(frame.items) ? frame.items : [];
  const rejected = Array.isArray(frame.rejected) ? frame.rejected : [];
  const cap = frame.capacity;
  const pct =
    cap && cap.total > 0 ? Math.max(0, Math.min(100, (cap.used / cap.total) * 100)) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {cap && (
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid #334155',
            borderRadius: 8,
            padding: '8px 12px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
            <span>Container Capacity</span>
            <span style={{ fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>
              {cap.used} / {cap.total} {cap.unit || ''}
            </span>
          </div>
          <div style={{ height: 8, borderRadius: 999, backgroundColor: '#1e293b', overflow: 'hidden' }}>
            <div
              style={{
                width: `${pct ?? 0}%`,
                height: '100%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, #38bdf8, #10b981)',
                transition: 'width 0.25s ease',
              }}
            />
          </div>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 12,
          alignItems: 'start',
        }}
      >
        {/* Main container / stack */}
        <div
          style={{
            border: '2px solid #475569',
            borderTop: '2px dashed #38bdf8',
            borderRadius: '6px 6px 12px 12px',
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            padding: '10px 10px 12px',
            display: 'flex',
            flexDirection: 'column-reverse',
            gap: 6,
            minHeight: 110,
          }}
        >
          {items.length === 0 ? (
            <div style={{ textAlign: 'center', fontSize: 12, color: '#64748b', margin: 'auto 0' }}>
              Empty Container
            </div>
          ) : (
            items.map((item, idx) => {
              const pal = getStatePalette(item.state);
              const isTop = idx === items.length - 1;
              const inspectProps = getElementInspectProps(
                () => buildStackItemTooltip(item, idx, items.length, false),
                onInspect,
                onClearInspect
              );
              return (
                <div
                  key={`stk-${idx}`}
                  {...inspectProps}
                  style={{
                    border: `1.5px solid ${pal.border}`,
                    backgroundColor: pal.bg,
                    borderRadius: 7,
                    padding: '7px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    boxShadow: pal.glow,
                    cursor: onInspect ? 'help' : 'default',
                    outline: 'none',
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: pal.text, fontFamily: 'var(--font-mono)' }}>
                    {item.label}
                  </span>
                  {isTop && (
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 800,
                        letterSpacing: '0.06em',
                        padding: '2px 6px',
                        borderRadius: 999,
                        backgroundColor: pal.badgeBg,
                        color: pal.text,
                        textTransform: 'uppercase',
                      }}
                    >
                      Top / Latest
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Incoming / Rejected sidebar */}
        {(frame.incoming || rejected.length > 0) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {frame.incoming && (() => {
              const inc = frame.incoming;
              const incPal = getStatePalette(inc.state || 'active');
              const inspectProps = getElementInspectProps(
                () => buildStackItemTooltip(inc, 0, items.length, true),
                onInspect,
                onClearInspect
              );
              return (
                <div
                  {...inspectProps}
                  style={{
                    border: `1.5px solid ${incPal.border}`,
                    backgroundColor: incPal.bg,
                    borderRadius: 8,
                    padding: '9px 11px',
                    cursor: onInspect ? 'help' : 'default',
                    outline: 'none',
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 800, color: '#7dd3fc', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 4 }}>
                    Next Candidate
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc', fontFamily: 'var(--font-mono)' }}>
                    {inc.label}
                  </div>
                </div>
              );
            })()}

            {rejected.length > 0 && (
              <div
                style={{
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  borderRadius: 8,
                  padding: '9px 11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, color: '#fca5a5', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Removed / Skipped
                </div>
                {rejected.map((rej, idx) => (
                  <div key={`rej-${idx}`} style={{ fontSize: 11.5, color: '#fecaca', lineHeight: 1.35 }}>
                    <strong style={{ fontFamily: 'var(--font-mono)' }}>{rej.label}</strong>
                    {rej.reason ? ` — ${rej.reason}` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. BALANCE / PARTITION FULCRUM VIEW                                        */
/* -------------------------------------------------------------------------- */

const BalanceFrameView: React.FC<{ frame: SpatialBalanceFrame }> = ({ frame }) => {
  const diff = (frame.rightCount ?? 0) - (frame.leftCount ?? 0);
  const tiltDeg = frame.passed || diff === 0 ? 0 : Math.max(-9, Math.min(9, diff * 1.8));
  const statusColor = frame.passed ? '#22c55e' : '#f59e0b';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* SVG Balance Beam */}
      <svg viewBox="0 0 440 84" style={{ width: '100%', maxWidth: 440, height: 84, display: 'block', margin: '0 auto' }}>
        <g transform={`rotate(${tiltDeg} 220 42)`}>
          <line x1={65} y1={42} x2={375} y2={42} stroke={statusColor} strokeWidth={4} strokeLinecap="round" />
          <circle cx={65} cy={42} r={6} fill="#38bdf8" />
          <circle cx={375} cy={42} r={6} fill="#a855f7" />
          <rect x={42} y={14} width={46} height={20} rx={6} fill="#0f172a" stroke="#38bdf8" />
          <text x={65} y={28} textAnchor="middle" fill="#e0f2fe" fontSize={11} fontWeight={800} fontFamily="var(--font-mono)">
            {frame.leftCount}
          </text>
          <rect x={352} y={14} width={46} height={20} rx={6} fill="#0f172a" stroke="#a855f7" />
          <text x={375} y={28} textAnchor="middle" fill="#f3e8ff" fontSize={11} fontWeight={800} fontFamily="var(--font-mono)">
            {frame.rightCount}
          </text>
        </g>
        <polygon points="220,44 205,74 235,74" fill={statusColor} opacity={0.85} />
        <circle cx={220} cy={42} r={7} fill="#0f172a" stroke={statusColor} strokeWidth={3} />
      </svg>

      {/* Center Status Pill */}
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <span
          style={{
            padding: '4px 12px',
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 700,
            backgroundColor: frame.passed ? 'rgba(34, 197, 94, 0.18)' : 'rgba(245, 158, 11, 0.18)',
            border: `1px solid ${statusColor}`,
            color: frame.passed ? '#dcfce7' : '#fef3c7',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {frame.passed ? 'Balanced: ' : 'Testing Split: '}
          {frame.markerLabel}
        </span>
      </div>

      {/* Left / Right Pans */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        {[
          { title: frame.leftTitle, items: frame.leftItems, count: frame.leftCount, accent: '#38bdf8' },
          { title: frame.rightTitle, items: frame.rightItems, count: frame.rightCount, accent: '#a855f7' },
        ].map((side, sIdx) => (
          <div
            key={`bal-${sIdx}`}
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.78)',
              border: `1.5px solid ${side.accent}`,
              borderRadius: 10,
              padding: '10px 12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#e2e8f0' }}>{side.title}</span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#0f172a',
                  backgroundColor: side.accent,
                  borderRadius: 6,
                  padding: '2px 8px',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {side.count}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {(side.items || []).map((it, idx) => (
                <span
                  key={`bi-${sIdx}-${idx}`}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#cbd5e1',
                    backgroundColor: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: 6,
                    padding: '3px 7px',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {it}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. COMPARISON CARDS VIEW                                                   */
/* -------------------------------------------------------------------------- */

const CardsFrameView: React.FC<{
  frame: SpatialCardsFrame;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, onInspect, onClearInspect }) => {
  const cards = Array.isArray(frame.cards) ? frame.cards : [];
  if (cards.length === 0) {
    return <EmptyFrameNotice message="No comparison cards available for this step." />;
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
      {cards.map((card, idx) => {
        const pal = getStatePalette(card.state);
        const inspectProps = getElementInspectProps(
          () => buildCardTooltip(card),
          onInspect,
          onClearInspect
        );
        return (
          <div
            key={`sc-${idx}`}
            {...inspectProps}
            style={{
              borderRadius: 9,
              border: `1.5px solid ${pal.border}`,
              backgroundColor: pal.bg,
              boxShadow: pal.glow,
              padding: '10px 11px',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              cursor: onInspect ? 'help' : 'default',
              outline: 'none',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, color: pal.text, borderBottom: `1px solid ${pal.border}55`, paddingBottom: 5 }}>
              {card.title}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {(card.items || []).map((item, iIdx) => (
                <div
                  key={`sci-${idx}-${iIdx}`}
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: '#e2e8f0',
                    backgroundColor: 'rgba(15, 23, 42, 0.65)',
                    borderRadius: 5,
                    padding: '4px 7px',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.35,
                  }}
                >
                  {item}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const EmptyFrameNotice: React.FC<{ message: string }> = ({ message }) => (
  <div style={{ padding: '22px 12px', textAlign: 'center', fontSize: 12, color: '#94a3b8' }}>
    {message}
  </div>
);

/* -------------------------------------------------------------------------- */
/* 7. TIMELINE / INTERVALS / CONCURRENCY LANES VIEW                           */
/* -------------------------------------------------------------------------- */

function formatTickValue(val: number, unit?: string): string {
  const rounded = Math.abs(val - Math.round(val)) < 1e-6 ? String(Math.round(val)) : val.toFixed(1);
  return unit ? `${rounded}${unit}` : rounded;
}

const TimelineFrameView: React.FC<{
  frame: SpatialTimelineFrame;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, compact, onInspect, onClearInspect }) => {
  const bars = Array.isArray(frame.bars) ? frame.bars : [];
  const markers = Array.isArray(frame.markers) ? frame.markers : [];
  if (bars.length === 0 && markers.length === 0) {
    return <EmptyFrameNotice message="No timeline intervals or events available for this step." />;
  }

  let lo = typeof frame.min === 'number' && Number.isFinite(frame.min) ? frame.min : Infinity;
  let hi = typeof frame.max === 'number' && Number.isFinite(frame.max) ? frame.max : -Infinity;

  bars.forEach((b) => {
    const s = Number(b.start);
    const e = Number(b.end);
    if (Number.isFinite(s)) {
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
    }
    if (Number.isFinite(e)) {
      lo = Math.min(lo, e);
      hi = Math.max(hi, e);
    }
  });
  markers.forEach((m) => {
    const at = Number(m.at);
    if (Number.isFinite(at)) {
      lo = Math.min(lo, at);
      hi = Math.max(hi, at);
    }
  });

  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 10;
  } else if (hi <= lo) {
    lo -= 1;
    hi += 1;
  }

  const span = Math.max(1e-6, hi - lo);
  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - lo) / span) * 100));

  const hasExplicitLanes =
    (Array.isArray(frame.laneLabels) && frame.laneLabels.length > 0) ||
    bars.some((b) => typeof b.lane === 'number' && Number.isFinite(b.lane));

  const laneBuckets = new Map<number, SpatialTimelineBar[]>();
  bars.forEach((b, idx) => {
    const laneIdx =
      hasExplicitLanes && typeof b.lane === 'number' && Number.isFinite(b.lane) && b.lane >= 0
        ? Math.floor(b.lane)
        : idx;
    const list = laneBuckets.get(laneIdx) || [];
    list.push(b);
    laneBuckets.set(laneIdx, list);
  });

  const maxLaneFromLabels = Array.isArray(frame.laneLabels) ? frame.laneLabels.length : 0;
  const maxLaneFromBars = Array.from(laneBuckets.keys()).reduce((mx, k) => Math.max(mx, k + 1), 0);
  const laneCount = Math.max(1, maxLaneFromLabels, maxLaneFromBars);
  const laneKeys = Array.from({ length: laneCount }, (_, idx) => idx);
  const showLaneGutter = Array.isArray(frame.laneLabels) && frame.laneLabels.length > 0;

  const ticks = Array.from({ length: 5 }, (_, idx) => lo + (span * idx) / 4);
  const markerHeaderH = markers.length > 0 ? 28 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Marker labels strip */}
      {markers.length > 0 && (
        <div
          style={{
            position: 'relative',
            height: markerHeaderH,
            marginLeft: showLaneGutter ? 96 : 0,
            marginRight: 8,
          }}
        >
          {markers.map((m, mIdx) => {
            const pct = toPct(Number(m.at));
            const color = m.color || '#f59e0b';
            return (
              <div
                key={`mk-lbl-${mIdx}`}
                style={{
                  position: 'absolute',
                  left: `${pct}%`,
                  top: markers.length > 1 && mIdx % 2 === 1 ? 12 : 0,
                  transform: 'translateX(-50%)',
                  fontSize: 10,
                  fontWeight: 800,
                  color: '#0f172a',
                  backgroundColor: color,
                  borderRadius: 999,
                  padding: '2px 8px',
                  whiteSpace: 'nowrap',
                  fontFamily: 'var(--font-mono)',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
                  zIndex: 5,
                }}
              >
                {m.label}
              </div>
            );
          })}
        </div>
      )}

      {/* Lanes area */}
      <div style={{ display: 'flex', alignItems: 'stretch' }}>
        {showLaneGutter && (
          <div
            style={{
              width: 96,
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              paddingRight: 8,
            }}
          >
            {laneKeys.map((laneIdx) => (
              <div
                key={`ll-${laneIdx}`}
                style={{
                  minHeight: compact ? 32 : 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: '#94a3b8',
                  fontFamily: 'var(--font-mono)',
                  textAlign: 'right',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {frame.laneLabels?.[laneIdx] ?? `Lane ${laneIdx + 1}`}
              </div>
            ))}
          </div>
        )}

        <div
          style={{
            flex: 1,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            paddingRight: 8,
          }}
        >
          {/* Background vertical grid lines */}
          {ticks.map((t, idx) => (
            <div
              key={`tk-line-${idx}`}
              style={{
                position: 'absolute',
                left: `${toPct(t)}%`,
                top: 0,
                bottom: 0,
                width: 1,
                backgroundColor: 'rgba(51, 65, 85, 0.45)',
                pointerEvents: 'none',
              }}
            />
          ))}

          {/* Vertical markers spanning all lanes */}
          {markers.map((m, mIdx) => (
            <div
              key={`mk-line-${mIdx}`}
              style={{
                position: 'absolute',
                left: `${toPct(Number(m.at))}%`,
                top: -6,
                bottom: 0,
                width: 2,
                borderLeft: `2px dashed ${m.color || '#f59e0b'}`,
                pointerEvents: 'none',
                zIndex: 4,
              }}
            />
          ))}

          {laneKeys.map((laneIdx) => {
            const laneBars = laneBuckets.get(laneIdx) || [];
            return (
              <div
                key={`lane-${laneIdx}`}
                style={{
                  position: 'relative',
                  minHeight: compact ? 32 : 36,
                  borderRadius: 7,
                  backgroundColor: 'rgba(15, 23, 42, 0.55)',
                  border: '1px solid rgba(51, 65, 85, 0.45)',
                }}
              >
                {laneBars.map((bar, bIdx) => {
                  const s = Number(bar.start);
                  const e = Number(bar.end);
                  const sClamped = Math.min(s, e);
                  const eClamped = Math.max(s, e);
                  const leftPct = toPct(sClamped);
                  const rawWidthPct = toPct(eClamped) - leftPct;
                  const isMilestone = Math.abs(eClamped - sClamped) < 1e-6;
                  const pal = getStatePalette(bar.state);

                  if (isMilestone) {
                    const inspectProps = getElementInspectProps(
                      () => buildTimelineBarTooltip(bar, frame.unit),
                      onInspect,
                      onClearInspect
                    );
                    return (
                      <div
                        key={`bar-${laneIdx}-${bIdx}`}
                        {...inspectProps}
                        style={{
                          position: 'absolute',
                          left: `${leftPct}%`,
                          top: '50%',
                          transform: 'translate(-6px, -50%)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          zIndex: 3,
                          cursor: onInspect ? 'help' : 'default',
                          outline: 'none',
                        }}
                      >
                        <span
                          style={{
                            width: 12,
                            height: 12,
                            transform: 'rotate(45deg)',
                            backgroundColor: pal.border,
                            border: '2px solid #0f172a',
                            boxShadow: pal.glow,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: pal.text,
                            backgroundColor: '#0f172a',
                            border: `1px solid ${pal.border}`,
                            borderRadius: 5,
                            padding: '1px 6px',
                            whiteSpace: 'nowrap',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          {bar.label}
                          {bar.sublabel ? ` · ${bar.sublabel}` : ''}
                        </span>
                      </div>
                    );
                  }

                  const isNarrow = rawWidthPct < 14;
                  const safeWidthPct = Math.max(1.8, rawWidthPct);
                  const placeNarrowLeft = isNarrow && leftPct > 72;
                  const inspectProps = getElementInspectProps(
                    () => buildTimelineBarTooltip(bar, frame.unit),
                    onInspect,
                    onClearInspect
                  );

                  return (
                    <div
                      key={`bar-${laneIdx}-${bIdx}`}
                      {...inspectProps}
                      style={{
                        position: 'absolute',
                        left: `${leftPct}%`,
                        width: `${safeWidthPct}%`,
                        top: 4,
                        bottom: 4,
                        borderRadius: 6,
                        border: `1.5px solid ${pal.border}`,
                        backgroundColor: pal.bg,
                        boxShadow: pal.glow,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: isNarrow ? 'flex-start' : 'space-between',
                        padding: '0 8px',
                        gap: 6,
                        zIndex: 2,
                        cursor: onInspect ? 'help' : 'default',
                        outline: 'none',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: pal.text,
                          fontFamily: 'var(--font-mono)',
                          whiteSpace: 'nowrap',
                          ...(isNarrow
                            ? {
                                position: 'absolute',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                ...(placeNarrowLeft
                                  ? { right: 'calc(100% + 6px)' }
                                  : { left: 'calc(100% + 6px)' }),
                              }
                            : {}),
                        }}
                      >
                        {bar.label}
                      </span>
                      {!isNarrow && bar.sublabel && (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            color: pal.subtext,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {bar.sublabel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom numeric axis ruler */}
      <div
        style={{
          position: 'relative',
          height: 18,
          marginLeft: showLaneGutter ? 96 : 0,
          marginRight: 8,
          borderTop: '1px solid #334155',
        }}
      >
        {ticks.map((t, idx) => (
          <span
            key={`tick-${idx}`}
            style={{
              position: 'absolute',
              left: `${toPct(t)}%`,
              top: 3,
              transform:
                idx === 0 ? 'translateX(0)' : idx === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
              fontSize: 10,
              fontWeight: 600,
              color: '#94a3b8',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {formatTickValue(t, frame.unit)}
          </span>
        ))}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. COMPOSITE SPLIT-VIEW CONTAINER                                          */
/* -------------------------------------------------------------------------- */

const CompositeFrameView: React.FC<{
  frame: SpatialCompositeFrame;
  svgIdPrefix: string;
  compact?: boolean;
  depth: number;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, svgIdPrefix, compact, depth, onInspect, onClearInspect }) => {
  const subFrames = Array.isArray(frame.frames) ? frame.frames : [];
  if (subFrames.length === 0) {
    return <EmptyFrameNotice message="No sub-diagrams available for this split view." />;
  }
  if (depth >= 2) {
    return <EmptyFrameNotice message="Nested split depth limit reached." />;
  }

  const isStack = frame.layout === 'stack' || subFrames.length === 1;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: isStack ? '1fr' : 'repeat(auto-fit, minmax(270px, 1fr))',
        gap: 10,
        alignItems: 'stretch',
      }}
    >
      {subFrames.map((sub, idx) => (
        <div
          key={`comp-${idx}`}
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid #334155',
            borderRadius: 9,
            padding: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 6,
              borderBottom: '1px solid rgba(51, 65, 85, 0.55)',
              paddingBottom: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontSize: 9.5,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  padding: '2px 6px',
                  borderRadius: 4,
                  backgroundColor: 'rgba(56, 189, 248, 0.14)',
                  color: '#7dd3fc',
                }}
              >
                {sub.kind}
              </span>
              {sub.caption && (
                <span style={{ fontSize: 11.5, fontWeight: 600, color: '#e2e8f0' }}>{sub.caption}</span>
              )}
            </div>
            {sub.formula && (
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: '#fef08a',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {sub.formula}
              </span>
            )}
          </div>
          <VisualFrameBody
            frame={sub}
            svgIdPrefix={`${svgIdPrefix}-sub-${idx}`}
            compact={compact ?? true}
            depth={depth + 1}
            onInspect={onInspect}
            onClearInspect={onClearInspect}
          />
        </div>
      ))}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* SHARED FRAME DISPATCHER                                                    */
/* -------------------------------------------------------------------------- */

const VisualFrameBody: React.FC<{
  frame?: SpatialVisualFrame | null;
  fallbackSvg?: string | null;
  svgIdPrefix: string;
  compact?: boolean;
  depth?: number;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = ({ frame, fallbackSvg, svgIdPrefix, compact, depth = 0, onInspect, onClearInspect }) => {
  if (!frame) {
    if (fallbackSvg) {
      return (
        <div
          style={{ width: '100%', maxHeight: compact ? 220 : 280, overflow: 'hidden', display: 'flex', justifyContent: 'center' }}
          dangerouslySetInnerHTML={{ __html: fallbackSvg }}
        />
      );
    }
    return <EmptyFrameNotice message="Visualize the spatial state shown in the narration below." />;
  }

  switch (frame.kind) {
    case 'ARRAY':
      return (
        <ArrayFrameView
          frame={frame}
          svgIdPrefix={svgIdPrefix}
          compact={compact}
          onInspect={onInspect}
          onClearInspect={onClearInspect}
        />
      );
    case 'GRID':
      return (
        <GridFrameView
          frame={frame}
          svgIdPrefix={svgIdPrefix}
          compact={compact}
          onInspect={onInspect}
          onClearInspect={onClearInspect}
        />
      );
    case 'TREE':
    case 'GRAPH':
      return (
        <TreeGraphFrameView
          frame={frame}
          svgIdPrefix={svgIdPrefix}
          compact={compact}
          onInspect={onInspect}
          onClearInspect={onClearInspect}
        />
      );
    case 'STACK':
      return <StackFrameView frame={frame} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'BALANCE':
      return <BalanceFrameView frame={frame} />;
    case 'CARDS':
      return <CardsFrameView frame={frame} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'TIMELINE':
      return (
        <TimelineFrameView
          frame={frame}
          compact={compact}
          onInspect={onInspect}
          onClearInspect={onClearInspect}
        />
      );
    case 'COMPOSITE':
      return (
        <CompositeFrameView
          frame={frame}
          svgIdPrefix={svgIdPrefix}
          compact={compact}
          depth={depth}
          onInspect={onInspect}
          onClearInspect={onClearInspect}
        />
      );
    default:
      return fallbackSvg ? (
        <div dangerouslySetInnerHTML={{ __html: fallbackSvg }} />
      ) : (
        <EmptyFrameNotice message="Unsupported visual frame type." />
      );
  }
};

/* -------------------------------------------------------------------------- */
/* PUBLIC COMPONENT                                                           */
/* -------------------------------------------------------------------------- */

export const SpatialDiagramRenderer: React.FC<SpatialDiagramRendererProps> = ({
  frame,
  fallbackSvg,
  stagePhase,
  compact = false,
}) => {
  const svgIdPrefix = useId().replace(/:/g, '');
  const safeSvg = sanitizeSvgMarkup(fallbackSvg);
  const [hovered, setHovered] = useState<{ frameRef: SpatialVisualFrame; tip: TooltipPayload } | null>(null);

  const activeTip = frame && hovered?.frameRef === frame ? hovered.tip : null;
  const activeStates = frame ? collectStates(frame) : [];

  const handleInspect: InspectHandler = (tip) => {
    if (!frame) return;
    setHovered({ frameRef: frame, tip });
  };

  const handleClearInspect = () => {
    setHovered(null);
  };

  return (
    <div
      style={{
        background: 'radial-gradient(circle at top right, rgba(56,189,248,0.09), transparent 48%), linear-gradient(180deg, #0f172a 0%, #0b1120 100%)',
        border: '1px solid #263449',
        borderRadius: 12,
        padding: compact ? 12 : 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04), 0 6px 20px rgba(15, 23, 42, 0.12)',
      }}
    >
      {/* Diagram Header Strip */}
      {(frame?.caption || frame?.formula || stagePhase) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            borderBottom: '1px solid rgba(51, 65, 85, 0.65)',
            paddingBottom: 9,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                padding: '3px 8px',
                borderRadius: 6,
                backgroundColor: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#7dd3fc',
              }}
            >
              {frame?.kind || stagePhase || 'DIAGRAM'}
            </span>
            {frame?.caption && (
              <span style={{ fontSize: 12.5, fontWeight: 600, color: '#e2e8f0', lineHeight: 1.35 }}>
                {frame.caption}
              </span>
            )}
          </div>

          {frame?.formula && (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: '#fef08a',
                backgroundColor: 'rgba(234, 179, 8, 0.12)',
                border: '1px solid rgba(234, 179, 8, 0.32)',
                borderRadius: 6,
                padding: '3px 9px',
                fontFamily: 'var(--font-mono)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {frame.formula}
            </span>
          )}
        </div>
      )}

      {/* Visual Canvas */}
      <div>
        <VisualFrameBody
          frame={frame}
          fallbackSvg={safeSvg}
          svgIdPrefix={svgIdPrefix}
          compact={compact}
          onInspect={handleInspect}
          onClearInspect={handleClearInspect}
        />
      </div>

      {/* Contextual Color Legend + Interactive Hover Prompt */}
      {(activeStates.length > 0 || frame) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            borderTop: '1px solid rgba(51, 65, 85, 0.5)',
            paddingTop: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ fontSize: 11, color: activeTip ? '#e2e8f0' : '#64748b', flex: '1 1 200px', lineHeight: 1.35 }}>
            {activeTip ? (
              <span>
                <strong style={{ color: '#7dd3fc', fontFamily: 'var(--font-mono)' }}>{activeTip.title}:</strong>{' '}
                {activeTip.reason}
              </span>
            ) : (
              <span>Hover or tap any element to see why it is highlighted</span>
            )}
          </div>
          {activeStates.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'flex-end' }}>
              {activeStates.map((st) => {
                const pal = getStatePalette(st);
                return (
                  <div key={`leg-${st}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: pal.dot,
                        boxShadow: `0 0 6px ${pal.dot}`,
                      }}
                    />
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: '#94a3b8' }}>{pal.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTip && <DiagramFloatingTooltip data={activeTip} />}
    </div>
  );
};

export default SpatialDiagramRenderer;
