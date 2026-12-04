import type { SpatialVisualState } from '../../../services/api';

export interface StatePalette {
  bg: string;
  border: string;
  text: string;
  subtext: string;
  glow: string;
  dot: string;
  badgeBg: string;
  label: string;
  summary: string;
}

export interface AnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
}

export interface TooltipPayload {
  title: string;
  state?: SpatialVisualState;
  reason: string;
  tags: string[];
  anchorRect: AnchorRect;
}

export type InspectHandler = (payload: TooltipPayload) => void;
