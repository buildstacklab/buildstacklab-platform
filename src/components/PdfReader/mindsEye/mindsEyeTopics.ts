import type { SpatialMentalModelDto, SpatialStageDto } from '../../../services/api';

export interface StagePhaseMeta {
  title: string;
  shortTitle: string;
  color: string;
  border: string;
  bg: string;
}

export interface ExtractedTopicItem {
  title: string;
  snippet: string;
}

export interface RegenerateGuidanceValues {
  userFeedback: string;
  customInput: string;
  preferredVisualKind: string;
  focusMode: string;
}

export const EMPTY_REGENERATE_GUIDANCE: RegenerateGuidanceValues = {
  userFeedback: '',
  customInput: '',
  preferredVisualKind: 'AUTO',
  focusMode: 'BALANCED',
};

export function hasCustomGuidance(values: RegenerateGuidanceValues): boolean {
  return Boolean(
    values.userFeedback.trim() ||
      values.customInput.trim() ||
      values.preferredVisualKind !== 'AUTO' ||
      values.focusMode !== 'BALANCED'
  );
}

export function toggleSuggestionInText(currentText: string, chip: string): string {
  const parts = currentText
    .split(/[;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const existsIdx = parts.findIndex((p) => p.toLowerCase() === chip.toLowerCase());
  if (existsIdx >= 0) {
    parts.splice(existsIdx, 1);
  } else {
    parts.push(chip);
  }
  return parts.join('; ');
}

const STAGE_PHASE_META: Record<string, StagePhaseMeta> = {
  ORIENTATION: { title: 'Scene 1 · Initial Setup', shortTitle: 'Setup', color: '#0369A1', border: '#BAE6FD', bg: '#F0F9FF' },
  FIRST_EVALUATION: { title: 'Scene 2 · First Check', shortTitle: 'First Check', color: '#B45309', border: '#FDE68A', bg: '#FFFBEB' },
  THE_MOVEMENT: { title: 'Scene 3 · Key Transition', shortTitle: 'Transition', color: '#B91C1C', border: '#FECACA', bg: '#FEF2F2' },
  THE_SNAP: { title: 'Scene 4 · Result Clicks', shortTitle: 'Resolution', color: '#047857', border: '#A7F3D0', bg: '#ECFDF5' },
  INVARIANT_TAKEAWAY: { title: 'Scene 5 · Core Rule', shortTitle: 'Core Rule', color: '#6D28D9', border: '#DDD6FE', bg: '#F5F3FF' },
};

const CORE_FALLBACK_TOPICS: ExtractedTopicItem[] = [
  { title: 'Sliding Window Dynamic Frame', snippet: 'Continuous subarray exploration with boundary expansion and contraction.' },
  { title: 'Monotonic Stack Reduction', snippet: 'Vertical stack maintenance for next greater or smaller elements.' },
  { title: 'Binary Search Tree Navigation', snippet: 'Logarithmic search space partitioning based on key invariants.' },
];

export function getStageMeta(stage: SpatialStageDto, idx: number): StagePhaseMeta {
  const base = STAGE_PHASE_META[stage.phase];
  const cleanTitle = stage.title?.trim();
  if (base) {
    return cleanTitle ? { ...base, title: `Scene ${idx + 1} · ${cleanTitle}`, shortTitle: cleanTitle } : base;
  }
  const readablePhase = cleanTitle || stage.phase.replace(/_/g, ' ');
  return {
    title: `Scene ${idx + 1} · ${readablePhase}`,
    shortTitle: readablePhase,
    color: '#191919',
    border: '#E3E1DE',
    bg: '#F7F6F5',
  };
}

export function formatStageText(stage: SpatialStageDto, title: string): string {
  const block: string[] = [title];
  if (stage.actionHighlight?.trim()) block.push(stage.actionHighlight.trim());
  if (stage.instruction?.trim()) block.push(stage.instruction.trim());
  if (stage.mentalCue?.trim()) block.push(`Key Picture: ${stage.mentalCue.trim()}`);
  return block.join('\n');
}

export function formatStoryText(model: SpatialMentalModelDto | null): string {
  if (!model?.audioScript) return '';
  if (model.audioScript.stages?.length) {
    return model.audioScript.stages
      .map((stage, idx) => formatStageText(stage, getStageMeta(stage, idx).title))
      .join('\n\n')
      .trim();
  }
  return model.audioScript.fullNarrationText?.trim() || '';
}

export function extractTopicsFromDocument(text: string, defaultTitle?: string): ExtractedTopicItem[] {
  if (!text || !text.trim()) {
    return [
      { title: defaultTitle || 'Two Pointers & Inward Convergence', snippet: 'Sorted array convergence algorithm to meet target constraints.' },
      ...CORE_FALLBACK_TOPICS,
    ];
  }

  const lines = text.split('\n');
  const topics: ExtractedTopicItem[] = [];
  const seen = new Set<string>();
  let runningOffset = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const offset = runningOffset;
    runningOffset += line.length + 1;

    const rawLine = line.trim();
    if (!rawLine || rawLine.startsWith('```') || rawLine.startsWith('$$') || rawLine.startsWith('`')) continue;

    const headerMatch = rawLine.match(/^#{1,3}\s+(.+)$/);
    if (headerMatch) {
      const clean = headerMatch[1].replace(/[*_`]/g, '').trim();
      const lower = clean.toLowerCase();
      if (
        clean.length >= 4 &&
        clean.length < 90 &&
        !lower.includes('about this guide') &&
        !lower.includes('abstract') &&
        !lower.includes('table of contents') &&
        !lower.includes('compendium') &&
        !seen.has(lower)
      ) {
        seen.add(lower);
        topics.push({ title: clean, snippet: text.slice(offset, offset + 1800) });
      }
      continue;
    }

    const problemMatch = rawLine.match(/^(?:Problem\s+\d+|Topic\s+\d+|Chapter\s+\d+|\d+\.\s+[A-Z])[:\s]+(.+)$/i);
    if (problemMatch) {
      const clean = rawLine.replace(/[*_`#]/g, '').trim();
      const lower = clean.toLowerCase();
      if (clean.length >= 5 && clean.length < 90 && !seen.has(lower)) {
        seen.add(lower);
        topics.push({ title: clean, snippet: text.slice(offset, offset + 1800) });
      }
    }
  }

  if (topics.length === 0) {
    return [
      { title: defaultTitle || 'Algorithmic Problem Invariant', snippet: text.slice(0, 1800) },
      { title: 'Two Pointers & Inward Convergence', snippet: 'Sorted array convergence algorithm to meet target constraints.' },
      ...CORE_FALLBACK_TOPICS,
    ];
  }

  return topics;
}
