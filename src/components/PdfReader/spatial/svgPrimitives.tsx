import React from 'react';
import type { TooltipPayload } from './spatialTypes';
import { getStatePalette } from './spatialPalettes';

export const EmptyFrameNotice: React.FC<{ message: string }> = ({ message }) => (
  <div style={{ padding: '22px 12px', textAlign: 'center', fontSize: 12, color: '#94a3b8' }}>
    {message}
  </div>
);

export const ArrowMarkerDef: React.FC<{ id: string; color: string; refX?: number }> = ({
  id,
  color,
  refX = 8,
}) => (
  <marker
    id={id}
    viewBox="0 0 10 10"
    refX={refX}
    refY="5"
    markerWidth="6"
    markerHeight="6"
    orient="auto-start-reverse"
  >
    <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
  </marker>
);

export const SvgPillLabel: React.FC<{
  x: number;
  centerY: number;
  label: string;
  strokeColor: string;
  fillColor?: string;
  textColor?: string;
  fontSize?: number;
  height?: number;
  minWidth?: number;
  extraPad?: number;
}> = ({
  x,
  centerY,
  label,
  strokeColor,
  fillColor = '#0f172a',
  textColor = '#e0f2fe',
  fontSize = 10,
  height = 17,
  minWidth = 32,
  extraPad = 0,
}) => {
  const width = Math.max(minWidth, label.length * 7.6 + extraPad);
  return (
    <g>
      <rect
        x={x - width / 2}
        y={centerY - height / 2}
        width={width}
        height={height}
        rx={height / 2}
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth={1}
      />
      <text
        x={x}
        y={centerY + fontSize * 0.35}
        textAnchor="middle"
        fill={textColor}
        fontSize={fontSize}
        fontWeight={700}
        fontFamily="var(--font-mono)"
      >
        {label}
      </text>
    </g>
  );
};

export const DiagramFloatingTooltip: React.FC<{ data: TooltipPayload }> = ({ data }) => {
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
      <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.45 }}>{data.reason}</div>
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
