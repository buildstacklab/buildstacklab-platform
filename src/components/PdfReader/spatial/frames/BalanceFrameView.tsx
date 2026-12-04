import React from 'react';
import type { SpatialBalanceFrame } from '../../../../services/api';

export const BalanceFrameView: React.FC<{ frame: SpatialBalanceFrame }> = React.memo(({ frame }) => {
  const diff = (frame.rightCount ?? 0) - (frame.leftCount ?? 0);
  const tiltDeg = frame.passed || diff === 0 ? 0 : Math.max(-9, Math.min(9, diff * 1.8));
  const statusColor = frame.passed ? '#22c55e' : '#f59e0b';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        {[
          { title: frame.leftTitle, items: frame.leftItems, count: frame.leftCount, accent: '#38bdf8' },
          { title: frame.rightTitle, items: frame.rightItems, count: frame.rightCount, accent: '#a855f7' },
        ].map((side, sIdx) => (
          <div key={`bal-${sIdx}`} style={{ backgroundColor: 'rgba(15, 23, 42, 0.78)', border: `1.5px solid ${side.accent}`, borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#e2e8f0' }}>{side.title}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', backgroundColor: side.accent, borderRadius: 6, padding: '2px 8px', fontFamily: 'var(--font-mono)' }}>
                {side.count}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {(side.items || []).map((it, idx) => (
                <span key={`bi-${sIdx}-${idx}`} style={{ fontSize: 11, fontWeight: 600, color: '#cbd5e1', backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: 6, padding: '3px 7px', fontFamily: 'var(--font-mono)' }}>
                  {it}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

BalanceFrameView.displayName = 'BalanceFrameView';
