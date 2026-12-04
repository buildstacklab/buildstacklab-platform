import React from 'react';
import type { SpatialCardsFrame } from '../../../../services/api';
import type { InspectHandler } from '../spatialTypes';
import { buildCardTooltip, getElementInspectProps, getStatePalette } from '../spatialPalettes';
import { EmptyFrameNotice } from '../svgPrimitives';

interface CardsFrameViewProps {
  frame: SpatialCardsFrame;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}

export const CardsFrameView: React.FC<CardsFrameViewProps> = React.memo(
  ({ frame, onInspect, onClearInspect }) => {
    const cards = Array.isArray(frame.cards) ? frame.cards : [];
    if (cards.length === 0) {
      return <EmptyFrameNotice message="No comparison cards available for this step." />;
    }

    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {cards.map((card, idx) => {
          const pal = getStatePalette(card.state);
          const inspectProps = getElementInspectProps(() => buildCardTooltip(card), onInspect, onClearInspect);
          return (
            <div
              key={`sc-${idx}`}
              {...inspectProps}
              className="sd-inspectable"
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
  }
);

CardsFrameView.displayName = 'CardsFrameView';
