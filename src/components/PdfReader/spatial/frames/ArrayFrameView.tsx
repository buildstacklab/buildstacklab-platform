import React from 'react';
import type { SpatialArrayFrame } from '../../../../services/api';
import type { InspectHandler } from '../spatialTypes';
import { buildArrayCellTooltip, getElementInspectProps, getStatePalette } from '../spatialPalettes';
import { ArrowMarkerDef, EmptyFrameNotice, SvgPillLabel } from '../svgPrimitives';

interface ArrayFrameViewProps {
  frame: SpatialArrayFrame;
  svgIdPrefix: string;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}

export const ArrayFrameView: React.FC<ArrayFrameViewProps> = React.memo(
  ({ frame, svgIdPrefix, compact, onInspect, onClearInspect }) => {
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

    const arcAttachedSet = new Set<number>();
    arcs.forEach((a) => {
      arcAttachedSet.add(Math.round(a.from));
      arcAttachedSet.add(Math.round(a.to));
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
            <svg width={totalW} height={54} viewBox={`0 0 ${totalW} 54`} style={{ display: 'block', margin: '0 auto', overflow: 'visible' }}>
              <defs>
                <ArrowMarkerDef id={arrowMarkerId} color="#38bdf8" />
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
                      <SvgPillLabel
                        x={midX}
                        centerY={Math.max(10, (ctrlY + 49) / 2 - 5)}
                        label={arc.label}
                        strokeColor="#38bdf8"
                        minWidth={48}
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          )}

          <div style={{ position: 'relative', display: 'flex', alignItems: 'stretch', gap, padding: `${validWindow ? 18 : 4}px ${padX}px 6px` }}>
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
                <span style={{ position: 'absolute', top: 2, left: 8, fontSize: 9, fontWeight: 800, letterSpacing: '0.06em', color: '#38bdf8', textTransform: 'uppercase' }}>
                  Active Window [{validWindow[0]}..{validWindow[1]}]
                </span>
              </div>
            )}

            {cells.map((cell, idx) => {
              const pal = getStatePalette(cell.state);
              const pointersHere = pointersByIndex.get(idx) || [];
              const inWindow = Boolean(validWindow && idx >= validWindow[0] && idx <= validWindow[1]);
              const isHighlighted =
                (cell.state && cell.state.toLowerCase() !== 'normal') ||
                pointersHere.length > 0 ||
                inWindow ||
                arcAttachedSet.has(idx) ||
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
                  className="sd-inspectable"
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
                  }}
                >
                  {isHighlighted && (
                    <span
                      aria-hidden="true"
                      style={{ position: 'absolute', top: 4, right: 4, width: 5, height: 5, borderRadius: '50%', backgroundColor: pal.dot, opacity: 0.9 }}
                    />
                  )}
                  {cell.label && (
                    <span style={{ fontSize: 10, fontWeight: 600, color: pal.subtext, fontFamily: 'var(--font-mono)', marginBottom: 2, textAlign: 'center', lineHeight: 1.1, wordBreak: 'break-word' }}>
                      {cell.label}
                    </span>
                  )}
                  <span style={{ fontSize: count > 9 ? 13 : 15, fontWeight: 800, color: pal.text, fontFamily: 'var(--font-mono)', textAlign: 'center', lineHeight: 1.15, wordBreak: 'break-word' }}>
                    {cell.value}
                  </span>
                </div>
              );
            })}
          </div>

          {pointers.length > 0 && (
            <div style={{ display: 'flex', gap, padding: `2px ${padX}px 0` }}>
              {cells.map((_, idx) => {
                const bucket = pointersByIndex.get(idx) || [];
                return (
                  <div key={`ptr-col-${idx}`} style={{ width: slotW, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                    {bucket.length > 0 && (
                      <span style={{ fontSize: 11, color: bucket[0].color || '#38bdf8', lineHeight: 1, fontWeight: 800 }}>▲</span>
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
  }
);

ArrayFrameView.displayName = 'ArrayFrameView';
