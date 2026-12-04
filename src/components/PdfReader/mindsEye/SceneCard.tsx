import React from 'react';
import { Check, Copy, Eye } from 'lucide-react';
import type { SpatialStageDto } from '../../../services/api';
import { SpatialDiagramRenderer } from '../SpatialDiagramRenderer';
import { formatStageText, getStageMeta } from './mindsEyeTopics';

interface SceneCardProps {
  stage: SpatialStageDto;
  index: number;
  compactDiagram: boolean;
  fallbackSvg?: string;
  copied: boolean;
  onCopyAct: (text: string, index: number) => void;
}

export const SceneCard: React.FC<SceneCardProps> = React.memo(
  ({ stage, index, compactDiagram, fallbackSvg, copied, onCopyAct }) => {
    const phaseInfo = getStageMeta(stage, index);
    const showVisualFrame = Boolean(stage.visualFrame || (index === 0 && fallbackSvg));

    return (
      <div className="me-scene-card" style={{ padding: compactDiagram ? '16px 18px' : '18px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <span
            style={{
              fontSize: '11.5px',
              fontWeight: 700,
              color: phaseInfo.color,
              backgroundColor: phaseInfo.bg,
              border: `1px solid ${phaseInfo.border}`,
              padding: '3px 10px',
              borderRadius: '5px',
              fontFamily: '"JetBrains Mono", monospace',
              letterSpacing: '0.01em',
            }}
          >
            {phaseInfo.title}
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {stage.actionHighlight && (
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#4B5563', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 8px', borderRadius: '5px' }}>
                {stage.actionHighlight}
              </span>
            )}
            <button
              type="button"
              onClick={() => onCopyAct(formatStageText(stage, phaseInfo.title), index)}
              className={`me-hdr-pill${copied ? ' is-copied' : ''}`}
              style={{ padding: '3px 8px', fontWeight: 500 }}
              title="Copy this scene"
            >
              {copied ? <Check size={11} color="#059669" /> : <Copy size={11} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {showVisualFrame && (
          <SpatialDiagramRenderer
            frame={stage.visualFrame}
            fallbackSvg={index === 0 ? fallbackSvg : undefined}
            stagePhase={stage.phase}
            compact={compactDiagram}
          />
        )}

        <p style={{ margin: 0, fontSize: '14px', color: '#191919', lineHeight: 1.68, whiteSpace: 'pre-line' }}>
          {stage.instruction}
        </p>

        {stage.mentalCue?.trim() && (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '7px', padding: '9px 12px' }}>
            <Eye size={14} color="#B45309" style={{ marginTop: 2, flexShrink: 0 }} />
            <div style={{ fontSize: '12.5px', color: '#78350F', lineHeight: 1.45 }}>
              <strong style={{ color: '#92400E' }}>Hold This Picture:</strong> {stage.mentalCue}
            </div>
          </div>
        )}
      </div>
    );
  }
);

SceneCard.displayName = 'SceneCard';
