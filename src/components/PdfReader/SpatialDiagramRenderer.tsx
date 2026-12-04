import React, { useCallback, useId, useMemo, useState } from 'react';
import type { SpatialCompositeFrame, SpatialVisualFrame } from '../../services/api';
import type { InspectHandler, TooltipPayload } from './spatial/spatialTypes';
import { collectStates, getStatePalette, sanitizeSvgMarkup } from './spatial/spatialPalettes';
import { DiagramFloatingTooltip, EmptyFrameNotice } from './spatial/svgPrimitives';
import { ArrayFrameView } from './spatial/frames/ArrayFrameView';
import { GridFrameView } from './spatial/frames/GridFrameView';
import { TreeGraphFrameView } from './spatial/frames/TreeGraphFrameView';
import { StackFrameView } from './spatial/frames/StackFrameView';
import { BalanceFrameView } from './spatial/frames/BalanceFrameView';
import { CardsFrameView } from './spatial/frames/CardsFrameView';
import { TimelineFrameView } from './spatial/frames/TimelineFrameView';

export interface SpatialDiagramRendererProps {
  frame?: SpatialVisualFrame | null;
  fallbackSvg?: string;
  stagePhase?: string;
  compact?: boolean;
}

const VisualFrameBody: React.FC<{
  frame?: SpatialVisualFrame | null;
  fallbackSvg?: string | null;
  svgIdPrefix: string;
  compact?: boolean;
  depth?: number;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}> = React.memo(({ frame, fallbackSvg, svgIdPrefix, compact, depth = 0, onInspect, onClearInspect }) => {
  if (!frame) {
    return fallbackSvg ? (
      <div style={{ width: '100%', maxHeight: compact ? 220 : 280, overflow: 'hidden', display: 'flex', justifyContent: 'center' }} dangerouslySetInnerHTML={{ __html: fallbackSvg }} />
    ) : (
      <EmptyFrameNotice message="Visualize the spatial state shown in the narration below." />
    );
  }

  switch (frame.kind) {
    case 'ARRAY':
      return <ArrayFrameView frame={frame} svgIdPrefix={svgIdPrefix} compact={compact} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'GRID':
      return <GridFrameView frame={frame} svgIdPrefix={svgIdPrefix} compact={compact} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'TREE':
    case 'GRAPH':
      return <TreeGraphFrameView frame={frame} svgIdPrefix={svgIdPrefix} compact={compact} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'STACK':
      return <StackFrameView frame={frame} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'BALANCE':
      return <BalanceFrameView frame={frame} />;
    case 'CARDS':
      return <CardsFrameView frame={frame} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'TIMELINE':
      return <TimelineFrameView frame={frame} compact={compact} onInspect={onInspect} onClearInspect={onClearInspect} />;
    case 'COMPOSITE': {
      const compFrame = frame as SpatialCompositeFrame;
      const subFrames = Array.isArray(compFrame.frames) ? compFrame.frames : [];
      if (subFrames.length === 0) return <EmptyFrameNotice message="No sub-diagrams available for this split view." />;
      if (depth >= 2) return <EmptyFrameNotice message="Nested split depth limit reached." />;
      const isStack = compFrame.layout === 'stack' || subFrames.length === 1;
      return (
        <div style={{ display: 'grid', gridTemplateColumns: isStack ? '1fr' : 'repeat(auto-fit, minmax(270px, 1fr))', gap: 10, alignItems: 'stretch' }}>
          {subFrames.map((sub, idx) => (
            <div key={`comp-${idx}`} style={{ backgroundColor: 'rgba(15, 23, 42, 0.72)', border: '1px solid #334155', borderRadius: 9, padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, borderBottom: '1px solid rgba(51, 65, 85, 0.55)', paddingBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '2px 6px', borderRadius: 4, backgroundColor: 'rgba(56, 189, 248, 0.14)', color: '#7dd3fc' }}>
                    {sub.kind}
                  </span>
                  {sub.caption && <span style={{ fontSize: 11.5, fontWeight: 600, color: '#e2e8f0' }}>{sub.caption}</span>}
                </div>
                {sub.formula && <span style={{ fontSize: 10.5, fontWeight: 700, color: '#fef08a', fontFamily: 'var(--font-mono)' }}>{sub.formula}</span>}
              </div>
              <VisualFrameBody frame={sub} svgIdPrefix={`${svgIdPrefix}-sub-${idx}`} compact={compact ?? true} depth={depth + 1} onInspect={onInspect} onClearInspect={onClearInspect} />
            </div>
          ))}
        </div>
      );
    }
    default:
      return fallbackSvg ? <div dangerouslySetInnerHTML={{ __html: fallbackSvg }} /> : <EmptyFrameNotice message="Unsupported visual frame type." />;
  }
});

VisualFrameBody.displayName = 'VisualFrameBody';

export const SpatialDiagramRenderer: React.FC<SpatialDiagramRendererProps> = ({
  frame,
  fallbackSvg,
  stagePhase,
  compact = false,
}) => {
  const svgIdPrefix = useId().replace(/:/g, '');
  const safeSvg = useMemo(() => sanitizeSvgMarkup(fallbackSvg), [fallbackSvg]);
  const activeStates = useMemo(() => (frame ? collectStates(frame) : []), [frame]);
  const [hovered, setHovered] = useState<{ frameRef: SpatialVisualFrame; tip: TooltipPayload } | null>(null);

  const activeTip = frame && hovered?.frameRef === frame ? hovered.tip : null;

  const handleInspect: InspectHandler = useCallback(
    (tip) => {
      if (frame) setHovered({ frameRef: frame, tip });
    },
    [frame]
  );

  const handleClearInspect = useCallback(() => {
    setHovered(null);
  }, []);

  return (
    <div className="sd-container" style={{ padding: compact ? 12 : 16 }}>
      {(frame?.caption || frame?.formula || stagePhase) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid rgba(51, 65, 85, 0.65)', paddingBottom: 9 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', padding: '3px 8px', borderRadius: 6, backgroundColor: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#7dd3fc' }}>
              {frame?.kind || stagePhase || 'DIAGRAM'}
            </span>
            {frame?.caption && <span style={{ fontSize: 12.5, fontWeight: 600, color: '#e2e8f0', lineHeight: 1.35 }}>{frame.caption}</span>}
          </div>

          {frame?.formula && (
            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#fef08a', backgroundColor: 'rgba(234, 179, 8, 0.12)', border: '1px solid rgba(234, 179, 8, 0.32)', borderRadius: 6, padding: '3px 9px', fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {frame.formula}
            </span>
          )}
        </div>
      )}

      <div>
        <VisualFrameBody frame={frame} fallbackSvg={safeSvg} svgIdPrefix={svgIdPrefix} compact={compact} onInspect={handleInspect} onClearInspect={handleClearInspect} />
      </div>

      {(activeStates.length > 0 || frame) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, borderTop: '1px solid rgba(51, 65, 85, 0.5)', paddingTop: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 11, color: activeTip ? '#e2e8f0' : '#64748b', flex: '1 1 200px', lineHeight: 1.35 }}>
            {activeTip ? (
              <span>
                <strong style={{ color: '#7dd3fc', fontFamily: 'var(--font-mono)' }}>{activeTip.title}:</strong> {activeTip.reason}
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
                    <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: pal.dot, boxShadow: `0 0 6px ${pal.dot}` }} />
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
