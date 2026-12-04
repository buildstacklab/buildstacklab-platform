import React from 'react';
import type { SpatialGridFrame } from '../../../../services/api';
import type { InspectHandler } from '../spatialTypes';
import { buildGridCellTooltip, getElementInspectProps, getStatePalette } from '../spatialPalettes';
import { ArrowMarkerDef, EmptyFrameNotice, SvgPillLabel } from '../svgPrimitives';

interface GridFrameViewProps {
  frame: SpatialGridFrame;
  svgIdPrefix: string;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}

export const GridFrameView: React.FC<GridFrameViewProps> = React.memo(
  ({ frame, svgIdPrefix, compact, onInspect, onClearInspect }) => {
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
              {Array.from({ length: colCount }, (_, c) => (
                <div
                  key={`ch-${c}`}
                  style={{ width: cellW, textAlign: 'center', fontSize: 10, fontWeight: 700, color: '#94a3b8', fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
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
                    style={{ width: rowHeaderW - gap, paddingRight: 4, textAlign: 'right', fontSize: 10, fontWeight: 700, color: '#94a3b8', fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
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
                      className="sd-inspectable"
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
            <svg width={gridW} height={gridH} viewBox={`0 0 ${gridW} ${gridH}`} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 4 }}>
              <defs>
                <ArrowMarkerDef id={markerId} color="#38bdf8" />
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
                return (
                  <g key={`ga-${idx}`}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#38bdf8" strokeWidth={2.2} markerEnd={`url(#${markerId})`} />
                    {arrow.label && (
                      <SvgPillLabel x={(x1 + x2) / 2} centerY={(y1 + y2) / 2} label={arrow.label} strokeColor="#38bdf8" fontSize={9} height={16} minWidth={28} />
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>
    );
  }
);

GridFrameView.displayName = 'GridFrameView';
