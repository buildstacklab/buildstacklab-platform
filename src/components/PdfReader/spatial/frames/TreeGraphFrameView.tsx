import React, { useMemo } from 'react';
import type { SpatialTreeGraphFrame } from '../../../../services/api';
import type { InspectHandler } from '../spatialTypes';
import { buildNodeTooltip, getElementInspectProps, getStatePalette } from '../spatialPalettes';
import { layoutGraphNodes } from '../graphLayout';
import { ArrowMarkerDef, EmptyFrameNotice, SvgPillLabel } from '../svgPrimitives';

interface TreeGraphFrameViewProps {
  frame: SpatialTreeGraphFrame;
  svgIdPrefix: string;
  compact?: boolean;
  onInspect?: InspectHandler;
  onClearInspect?: () => void;
}

export const TreeGraphFrameView: React.FC<TreeGraphFrameViewProps> = React.memo(
  ({ frame, svgIdPrefix, compact, onInspect, onClearInspect }) => {
    const nodes = useMemo(() => (Array.isArray(frame.nodes) ? frame.nodes : []), [frame.nodes]);
    const edges = useMemo(() => (Array.isArray(frame.edges) ? frame.edges : []), [frame.edges]);
    const canvasW = 640;
    const canvasH = compact ? 250 : 290;

    const { positioned, byId } = useMemo(() => {
      const pos = layoutGraphNodes(nodes, edges, frame.kind, canvasW, canvasH);
      return { positioned: pos, byId: new Map(pos.map((n) => [n.id, n])) };
    }, [nodes, edges, frame.kind, canvasH]);

    if (nodes.length === 0) {
      return <EmptyFrameNotice message="No nodes available for this diagram." />;
    }

    const markerDefaultId = `${svgIdPrefix}-edge-arrow`;
    const markerActiveId = `${svgIdPrefix}-edge-arrow-active`;
    const markerGoalId = `${svgIdPrefix}-edge-arrow-goal`;
    const dotPatternId = `${svgIdPrefix}-blueprint-dots`;

    return (
      <svg viewBox={`0 0 ${canvasW} ${canvasH}`} style={{ width: '100%', height: 'auto', maxHeight: compact ? 240 : 300, display: 'block', margin: '0 auto' }}>
        <defs>
          <ArrowMarkerDef id={markerDefaultId} color="#64748b" refX={9} />
          <ArrowMarkerDef id={markerActiveId} color="#38bdf8" refX={9} />
          <ArrowMarkerDef id={markerGoalId} color="#22c55e" refX={9} />
          <pattern id={dotPatternId} x={0} y={0} width={40} height={40} patternUnits="userSpaceOnUse">
            <circle cx={20} cy={20} r={1} fill="#64748b" />
          </pattern>
        </defs>

        <rect x={0} y={0} width={canvasW} height={canvasH} fill={`url(#${dotPatternId})`} opacity={0.18} />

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
                <SvgPillLabel
                  x={(x1 + x2) / 2}
                  centerY={(y1 + y2) / 2}
                  label={edge.label}
                  strokeColor={strokeColor}
                  fillColor="#0b1120"
                  textColor="#f8fafc"
                  height={18}
                  extraPad={12}
                />
              )}
            </g>
          );
        })}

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
            <g key={`node-${node.id}`} {...inspectProps} className="sd-inspectable" style={{ cursor: onInspect ? 'help' : 'default' }}>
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
              <rect x={rx} y={ry} width={node.boxW} height={node.boxH} rx={10} fill={pal.bg} />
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
                <text x={node.px} y={node.py + 13} textAnchor="middle" fill={pal.subtext} fontSize={10} fontWeight={600} fontFamily="var(--font-sans)">
                  {node.sublabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
  }
);

TreeGraphFrameView.displayName = 'TreeGraphFrameView';
