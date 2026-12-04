import React from 'react';
import type { SpatialStackFrame } from '../../../../services/api';
import type { InspectHandler } from '../spatialTypes';
import { buildStackItemTooltip, getElementInspectProps, getStatePalette } from '../spatialPalettes';

interface StackFrameViewProps {
  frame: SpatialStackFrame;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}

export const StackFrameView: React.FC<StackFrameViewProps> = React.memo(
  ({ frame, onInspect, onClearInspect }) => {
    const items = Array.isArray(frame.items) ? frame.items : [];
    const rejected = Array.isArray(frame.rejected) ? frame.rejected : [];
    const cap = frame.capacity;
    const pct = cap && cap.total > 0 ? Math.max(0, Math.min(100, (cap.used / cap.total) * 100)) : null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {cap && (
          <div style={{ backgroundColor: 'rgba(15, 23, 42, 0.85)', border: '1px solid #334155', borderRadius: 8, padding: '8px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#cbd5e1' }}>
              <span>Container Capacity</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>
                {cap.used} / {cap.total} {cap.unit || ''}
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 999, backgroundColor: '#1e293b', overflow: 'hidden' }}>
              <div style={{ width: `${pct ?? 0}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, #38bdf8, #10b981)', transition: 'width 0.25s ease' }} />
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, alignItems: 'start' }}>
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
              <div style={{ textAlign: 'center', fontSize: 12, color: '#64748b', margin: 'auto 0' }}>Empty Container</div>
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
                    className="sd-inspectable"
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
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: pal.text, fontFamily: 'var(--font-mono)' }}>{item.label}</span>
                    {isTop && (
                      <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.06em', padding: '2px 6px', borderRadius: 999, backgroundColor: pal.badgeBg, color: pal.text, textTransform: 'uppercase' }}>
                        Top / Latest
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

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
                    className="sd-inspectable"
                    style={{ border: `1.5px solid ${incPal.border}`, backgroundColor: incPal.bg, borderRadius: 8, padding: '9px 11px', cursor: onInspect ? 'help' : 'default' }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 800, color: '#7dd3fc', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 4 }}>
                      Next Candidate
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc', fontFamily: 'var(--font-mono)' }}>{inc.label}</div>
                  </div>
                );
              })()}

              {rejected.length > 0 && (
                <div style={{ border: '1px solid rgba(239, 68, 68, 0.45)', backgroundColor: 'rgba(239, 68, 68, 0.08)', borderRadius: 8, padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 5 }}>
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
  }
);

StackFrameView.displayName = 'StackFrameView';
