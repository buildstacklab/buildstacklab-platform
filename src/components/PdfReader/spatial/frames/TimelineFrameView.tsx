import React from 'react';
import type { SpatialTimelineBar, SpatialTimelineFrame } from '../../../../services/api';
import type { InspectHandler } from '../spatialTypes';
import { buildTimelineBarTooltip, getElementInspectProps, getStatePalette } from '../spatialPalettes';
import { EmptyFrameNotice } from '../svgPrimitives';

interface TimelineFrameViewProps {
  frame: SpatialTimelineFrame;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}

function formatTickValue(val: number, unit?: string): string {
  const rounded = Math.abs(val - Math.round(val)) < 1e-6 ? String(Math.round(val)) : val.toFixed(1);
  return unit ? `${rounded}${unit}` : rounded;
}

export const TimelineFrameView: React.FC<TimelineFrameViewProps> = React.memo(
  ({ frame, compact, onInspect, onClearInspect }) => {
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
        hasExplicitLanes && typeof b.lane === 'number' && Number.isFinite(b.lane) && b.lane >= 0 ? Math.floor(b.lane) : idx;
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

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {markers.length > 0 && (
          <div style={{ position: 'relative', height: 28, marginLeft: showLaneGutter ? 96 : 0, marginRight: 8 }}>
            {markers.map((m, mIdx) => (
              <div
                key={`mk-lbl-${mIdx}`}
                style={{
                  position: 'absolute',
                  left: `${toPct(Number(m.at))}%`,
                  top: markers.length > 1 && mIdx % 2 === 1 ? 12 : 0,
                  transform: 'translateX(-50%)',
                  fontSize: 10,
                  fontWeight: 800,
                  color: '#0f172a',
                  backgroundColor: m.color || '#f59e0b',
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
            ))}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          {showLaneGutter && (
            <div style={{ width: 96, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 8 }}>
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

          <div style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 8 }}>
            {ticks.map((t, idx) => (
              <div key={`tk-line-${idx}`} style={{ position: 'absolute', left: `${toPct(t)}%`, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(51, 65, 85, 0.45)', pointerEvents: 'none' }} />
            ))}
            {markers.map((m, mIdx) => (
              <div key={`mk-line-${mIdx}`} style={{ position: 'absolute', left: `${toPct(Number(m.at))}%`, top: -6, bottom: 0, width: 2, borderLeft: `2px dashed ${m.color || '#f59e0b'}`, pointerEvents: 'none', zIndex: 4 }} />
            ))}

            {laneKeys.map((laneIdx) => {
              const laneBars = laneBuckets.get(laneIdx) || [];
              return (
                <div key={`lane-${laneIdx}`} style={{ position: 'relative', minHeight: compact ? 32 : 36, borderRadius: 7, backgroundColor: 'rgba(15, 23, 42, 0.55)', border: '1px solid rgba(51, 65, 85, 0.45)' }}>
                  {laneBars.map((bar, bIdx) => {
                    const s = Number(bar.start);
                    const e = Number(bar.end);
                    const sClamped = Math.min(s, e);
                    const eClamped = Math.max(s, e);
                    const leftPct = toPct(sClamped);
                    const rawWidthPct = toPct(eClamped) - leftPct;
                    const isMilestone = Math.abs(eClamped - sClamped) < 1e-6;
                    const pal = getStatePalette(bar.state);
                    const inspectProps = getElementInspectProps(() => buildTimelineBarTooltip(bar, frame.unit), onInspect, onClearInspect);

                    if (isMilestone) {
                      return (
                        <div
                          key={`bar-${laneIdx}-${bIdx}`}
                          {...inspectProps}
                          className="sd-inspectable"
                          style={{ position: 'absolute', left: `${leftPct}%`, top: '50%', transform: 'translate(-6px, -50%)', display: 'inline-flex', alignItems: 'center', gap: 6, zIndex: 3, cursor: onInspect ? 'help' : 'default' }}
                        >
                          <span style={{ width: 12, height: 12, transform: 'rotate(45deg)', backgroundColor: pal.border, border: '2px solid #0f172a', boxShadow: pal.glow, flexShrink: 0 }} />
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: pal.text, backgroundColor: '#0f172a', border: `1px solid ${pal.border}`, borderRadius: 5, padding: '1px 6px', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)' }}>
                            {bar.label}
                            {bar.sublabel ? ` · ${bar.sublabel}` : ''}
                          </span>
                        </div>
                      );
                    }

                    const isNarrow = rawWidthPct < 14;
                    const safeWidthPct = Math.max(1.8, rawWidthPct);
                    const placeNarrowLeft = isNarrow && leftPct > 72;

                    return (
                      <div
                        key={`bar-${laneIdx}-${bIdx}`}
                        {...inspectProps}
                        className="sd-inspectable"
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
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            color: pal.text,
                            fontFamily: 'var(--font-mono)',
                            whiteSpace: 'nowrap',
                            ...(isNarrow ? { position: 'absolute', top: '50%', transform: 'translateY(-50%)', ...(placeNarrowLeft ? { right: 'calc(100% + 6px)' } : { left: 'calc(100% + 6px)' }) } : {}),
                          }}
                        >
                          {bar.label}
                        </span>
                        {!isNarrow && bar.sublabel && (
                          <span style={{ fontSize: 10, fontWeight: 600, color: pal.subtext, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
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

        <div style={{ position: 'relative', height: 18, marginLeft: showLaneGutter ? 96 : 0, marginRight: 8, borderTop: '1px solid #334155' }}>
          {ticks.map((t, idx) => (
            <span
              key={`tick-${idx}`}
              style={{
                position: 'absolute',
                left: `${toPct(t)}%`,
                top: 3,
                transform: idx === 0 ? 'translateX(0)' : idx === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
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
  }
);

TimelineFrameView.displayName = 'TimelineFrameView';
