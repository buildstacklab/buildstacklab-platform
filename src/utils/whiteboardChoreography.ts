import type {
  TeachingBoardElementDto,
  TeachingBoardLessonDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../services/apiTypes';
import { fitHandwrittenTextToHeight, measureHandwrittenText } from './handwritingInk';
import {
  type BoardRect,
  STEP_BAND_HEIGHT,
  STUDIO_SLIDE_WIDTH,
  chooseAnnotationInkStyle,
  computeTableLayout,
  getBoardZoneRect,
} from './teachingWhiteboard';
import { computeStepElementSchedule, computeWorkedArrayGeometry, wrapCodeSnippetLines } from './sequentialStrokeHelper';
import { computeBorderAnchorPair } from './whiteboardDiagramLayout';

export type MicroActionKind =
  | 'pan_camera'
  | 'draw_heading'
  | 'draw_cell'
  | 'highlight_cell'
  | 'handwrite_word'
  | 'draw_table_line'
  | 'draw_table_row'
  | 'draw_flow_stage'
  | 'draw_node'
  | 'draw_edge'
  | 'draw_plot_axes'
  | 'draw_plot_point'
  | 'draw_plot_curve'
  | 'type_code_line'
  | 'pen_circle'
  | 'pen_underline'
  | 'strike_out'
  | 'erase_rect'
  | 'pointer_move'
  | 'draw_arrow'
  | 'draw_box'
  | 'glide_pen'
  | 'beat_pause';

export interface MicroAction {
  id: string;
  stepIndex: number;
  kind: MicroActionKind;
  label: string;
  elementId?: string;
  startRatio: number;
  endRatio: number;
  globalStartMs: number;
  globalEndMs: number;
}

export interface CompiledStep {
  stepIndex: number;
  step: TeachingBoardStepDto;
  zoneRect: BoardRect;
  startMs: number;
  endMs: number;
  durationMs: number;
  actions: MicroAction[];
}

export interface CompiledChoreography {
  steps: CompiledStep[];
  allActions: MicroAction[];
  totalDurationMs: number;
}

export interface ChoreographySample {
  stepIndex: number;
  stepProgress: number;
  localMs: number;
  actionIndex: number;
  activeAction: MicroAction | null;
  totalActions: number;
}

export const LEFT_ZONE_X = 48;
export const LEFT_ZONE_MAX_W = 516;
export const RIGHT_ZONE_X = 588;
export const SAFE_BOTTOM_Y = STEP_BAND_HEIGHT - 84;

function cleanToken(w: string): string {
  return (w || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function positiveDim(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function estimateElementHeight(el: TeachingBoardElementDto, maxWidth: number): number {
  const type = (el.type || '').toLowerCase();
  const explicitW = positiveDim(el.width);
  const explicitH = positiveDim(el.height);
  if (type === 'heading') return 42;
  if (type === 'handwrite' || type === 'callout' || type === 'highlight') {
    const fontSz = type === 'handwrite' ? 20 : 19;
    const text = el.text || '';
    const boxW = explicitW !== undefined ? Math.min(maxWidth, explicitW) : maxWidth;
    const pad = type === 'handwrite' ? 0 : 20;
    const dims = measureHandwrittenText(text, fontSz, Math.max(120, boxW - pad), chooseAnnotationInkStyle(text));
    return Math.max(34, dims.height + (type === 'handwrite' ? 8 : 20));
  }
  if (type === 'worked_array') {
    const titleH = el.text ? measureHandwrittenText(el.text, 14.5, Math.max(120, maxWidth - 24), 'print').height : 0;
    const minH = titleH > 0 ? Math.ceil(titleH) + 114 : 128;
    return Math.max(minH, Math.min(200, explicitH ?? minH));
  }
  if (type === 'sketch') return Math.max(110, Math.min(180, explicitH ?? 140));
  if (type === 'table') {
    const tbl = computeTableLayout(el, maxWidth);
    return Math.max(120, Math.min(280, Math.max(explicitH ?? 0, tbl.totalHeight + 6)));
  }
  if (type === 'tree_graph' || type === 'balance_scale') {
    return Math.max(185, Math.min(250, explicitH ?? 220));
  }
  if (type === 'timeline_bars') {
    const bars = Math.min(5, Math.max(2, el.items?.length || 3));
    return Math.max(145, Math.min(240, explicitH ?? 68 + bars * 32));
  }
  if (type === 'vector_scene') {
    return Math.max(220, Math.min(340, explicitH ?? 280));
  }
  if (type === 'grid_matrix') {
    const rows = Math.min(8, Math.max(2, el.items?.length || 3));
    return Math.max(195, Math.min(330, explicitH ?? 78 + rows * 40));
  }
  if (type === 'math_plot') {
    return Math.max(220, Math.min(330, explicitH ?? 275));
  }
  if (type === 'diagram') {
    const itemCount = el.items?.length ?? 0;
    const denseH = itemCount >= 5 ? 360 : itemCount >= 4 ? 335 : 295;
    return Math.max(220, Math.min(375, explicitH ?? denseH));
  }
  if (type === 'code_spotlight' || type === 'code') {
    const lines = Math.min(6, Math.max(2, wrapCodeSnippetLines(el.text || '', 72, 6).length));
    return Math.max(108, Math.min(220, explicitH ?? 32 + lines * 26));
  }
  return Math.max(72, Math.min(220, explicitH ?? 130));
}

export function isFullWidthBand(el: TeachingBoardElementDto): boolean {
  const z = (el.zone || '').toLowerCase();
  if (z === 'bottom_code') return true;
  if (z === 'right_notes') return false;
  const type = (el.type || '').toLowerCase();
  if (type === 'code_spotlight') return true;
  if ((el.width ?? 0) >= 600) return true;
  return type === 'diagram' && (el.items?.length ?? 0) >= 6 && z !== 'left_visual';
}

export function isRightColumnNote(el: TeachingBoardElementDto): boolean {
  const z = (el.zone || '').toLowerCase();
  if (z === 'right_notes') return true;
  if (z === 'left_visual' || z === 'bottom_code') return false;
  if (el.x !== undefined && el.x > 0) return el.x >= 480;
  const type = (el.type || '').toLowerCase();
  return type === 'handwrite' || type === 'callout' || type === 'highlight' || type === 'bullet';
}

export function placeColumnElement(
  el: TeachingBoardElementDto,
  targetX: number,
  maxW: number,
  cursorY: number,
  minW = 220,
  bottomFloorY = SAFE_BOTTOM_Y
): number {
  const type = (el.type || '').toLowerCase();
  const isTextNote = type === 'handwrite' || type === 'callout' || type === 'highlight';
  const isRichVisual =
    type === 'diagram' ||
    type === 'vector_scene' ||
    type === 'grid_matrix' ||
    type === 'math_plot' ||
    type === 'table' ||
    type === 'tree_graph' ||
    type === 'timeline_bars';
  const explicitW = positiveDim(el.width);
  let w = isRichVisual ? maxW : Math.min(maxW, Math.max(minW, explicitW ?? maxW));
  let h = estimateElementHeight({ ...el, width: w, height: undefined }, w);
  if (isTextNote && w < maxW && h > 72) {
    w = maxW;
    h = estimateElementHeight({ ...el, width: w, height: undefined }, w);
  }

  // Strictly monotonic vertical cursor so stacked elements never inherit stale server gaps or overflow bottomFloorY
  const startFloor = cursorY;
  const y = startFloor;
  if (y + h > bottomFloorY && startFloor < bottomFloorY - 36) {
    const remainingH = Math.max(34, bottomFloorY - y);
    if (isTextNote) {
      const text = el.text || '';
      const pad = type === 'handwrite' ? 0 : 24;
      const baseFs = type === 'handwrite' ? 20 : 19;
      const chromePad = type === 'handwrite' ? 8 : 20;
      const fitted = fitHandwrittenTextToHeight(
        text,
        Math.max(120, w - pad),
        Math.max(24, remainingH - chromePad),
        baseFs,
        chooseAnnotationInkStyle(text)
      );
      h = Math.max(34, Math.min(remainingH, fitted.height + chromePad));
    } else {
      h = Math.max(48, remainingH);
    }
  }

  el.x = targetX;
  el.width = w;
  el.y = y;
  el.height = h;
  return y + h + 10;
}

/**
 * Resolves element positions inside a 1120x620 zone using measured ink/box dimensions so
 * left visuals, right derivation notes, and bottom wide bands never collide or clip.
 */
export function resolveZoneLayout(elements: TeachingBoardElementDto[]): TeachingBoardElementDto[] {
  if (!elements || elements.length === 0) return [];

  const resolved: TeachingBoardElementDto[] = elements.map((e) => ({ ...e }));
  const byId = new Map<string, TeachingBoardElementDto>();
  let leftCursorY = 84;
  let rightCursorY = 92;

  const hasLeftVisual = resolved.some((el) => {
    const t = (el.type || '').toLowerCase();
    return t !== 'heading' && !el.targetId && !isFullWidthBand(el) && !isRightColumnNote(el);
  });

  const columnElements: TeachingBoardElementDto[] = [];
  const fullWidthElements: TeachingBoardElementDto[] = [];

  for (const el of resolved) {
    const type = (el.type || '').toLowerCase();
    if (el.targetId || type === 'arrow' || type === 'pointer_move') continue;

    if (type === 'heading') {
      el.x = 48;
      el.y = 24;
      if (el.id) byId.set(el.id, el);
      continue;
    }

    if (isFullWidthBand(el)) {
      fullWidthElements.push(el);
    } else {
      columnElements.push(el);
    }
  }

  const colBottomFloor = fullWidthElements.length > 0 ? SAFE_BOTTOM_Y - 126 : SAFE_BOTTOM_Y;
  const leftRightEdge = LEFT_ZONE_X + LEFT_ZONE_MAX_W;
  for (const el of columnElements) {
    if (isRightColumnNote(el)) {
      const targetX = hasLeftVisual ? Math.max(RIGHT_ZONE_X, el.x ?? RIGHT_ZONE_X) : Math.max(LEFT_ZONE_X, el.x ?? LEFT_ZONE_X);
      rightCursorY = placeColumnElement(el, targetX, STUDIO_SLIDE_WIDTH - targetX - 52, rightCursorY, 220, colBottomFloor);
    } else {
      const targetX = Math.max(LEFT_ZONE_X, Math.min(96, el.x ?? LEFT_ZONE_X));
      leftCursorY = placeColumnElement(el, targetX, Math.max(220, leftRightEdge - targetX), leftCursorY, 220, colBottomFloor) + 2;
    }
    if (el.id) byId.set(el.id, el);
  }

  for (const el of fullWidthElements) {
    const targetX = Math.max(LEFT_ZONE_X, Math.min(80, el.x ?? LEFT_ZONE_X));
    const nextY = placeColumnElement(el, targetX, STUDIO_SLIDE_WIDTH - targetX - 52, Math.max(leftCursorY, rightCursorY), 520) + 2;
    leftCursorY = nextY;
    rightCursorY = nextY;
    if (el.id) byId.set(el.id, el);
  }

  // Anchor pointer_move and ID-linked arrow coordinates dynamically onto laid-out boxes
  for (const el of resolved) {
    anchorWorkedArrayPointer(el, byId);
    anchorLinkedArrow(el, byId);
  }

  return resolved;
}

/** Shared pointer_move anchoring helper reused by static zone layout and live Q&A streams. */
export function anchorWorkedArrayPointer(
  el: TeachingBoardElementDto,
  byId: Map<string, TeachingBoardElementDto>
): void {
  if ((el.type || '').toLowerCase() !== 'pointer_move' || !el.targetId) return;
  const target = byId.get(el.targetId);
  if (!target || (target.type || '').toLowerCase() !== 'worked_array') return;
  const cells = target.items || [];
  const targetW = target.width ?? LEFT_ZONE_MAX_W;
  const titleH = target.text
    ? measureHandwrittenText(target.text, 14.5, Math.max(120, targetW - 24), 'print').height
    : 0;
  const geom = computeWorkedArrayGeometry(
    target.x ?? LEFT_ZONE_X,
    target.y ?? 84,
    targetW,
    target.height ?? 148,
    cells.length,
    titleH
  );
  const fromIdx = Math.min(geom.cellCount - 1, Math.max(0, Number(el.layers?.[0] ?? 0)));
  const toIdx = Math.min(geom.cellCount - 1, Math.max(0, Number(el.layers?.[1] ?? fromIdx)));
  const anchorY = geom.cellY + geom.cellH + 18;
  el.x = geom.startX + fromIdx * (geom.cellW + geom.gap) + geom.cellW * 0.5;
  el.x2 = geom.startX + toIdx * (geom.cellW + geom.gap) + geom.cellW * 0.5;
  el.y = anchorY;
  el.y2 = anchorY;
}

/** Shared fromId -> targetId arrow anchoring helper reused by static zone layout and live Q&A streams. */
export function anchorLinkedArrow(
  el: TeachingBoardElementDto,
  byId: Map<string, TeachingBoardElementDto>
): void {
  if ((el.type || '').toLowerCase() !== 'arrow' || (!el.fromId && !el.targetId)) return;
  const fromEl = el.fromId ? byId.get(el.fromId) : undefined;
  const toEl = el.targetId ? byId.get(el.targetId) : undefined;
  if (!fromEl || !toEl) return;
  const pair = computeBorderAnchorPair(
    { x: fromEl.x ?? 48, y: fromEl.y ?? 84, width: fromEl.width ?? 220, height: fromEl.height ?? 100 },
    { x: toEl.x ?? 554, y: toEl.y ?? 92, width: toEl.width ?? 220, height: toEl.height ?? 100 },
    5
  );
  el.x = Math.round(pair.x1);
  el.y = Math.round(pair.y1);
  el.x2 = Math.round(pair.x2);
  el.y2 = Math.round(pair.y2);
}

function resolveWordTriggerRatio(
  triggerWord: string | undefined,
  elIdx: number,
  count: number,
  tokens: string[],
  timings?: VoiceWordTimingDto[]
): number {
  const cleanTrigger = cleanToken(triggerWord || '');
  if (cleanTrigger) {
    if (timings && timings.length > 0) {
      const totalMs = Math.max(1, timings[timings.length - 1].endMs);
      const hit = timings.findIndex((w) => {
        const cw = cleanToken(w.word);
        return cw === cleanTrigger || (cleanTrigger.length >= 4 && cw.includes(cleanTrigger));
      });
      if (hit >= 0) return Math.min(0.86, timings[hit].startMs / totalMs);
    }
    if (tokens.length > 0) {
      const hit = tokens.findIndex((t) => {
        const ct = cleanToken(t);
        return ct === cleanTrigger || (cleanTrigger.length >= 4 && ct.includes(cleanTrigger));
      });
      if (hit >= 0) return Math.min(0.84, hit / tokens.length);
    }
  }
  return elIdx === 0 ? 0.04 : Math.min(0.76, (elIdx / Math.max(1, count)) * 0.7);
}

function expandElementToMicroActions(
  el: TeachingBoardElementDto,
  elIdx: number,
  stepIndex: number,
  startRatio: number,
  spanRatio: number
): Omit<MicroAction, 'globalStartMs' | 'globalEndMs'>[] {
  const type = (el.type || 'bullet').toLowerCase();
  const idBase = `s${stepIndex}_e${elIdx}_${el.id || type}`;
  const out: Omit<MicroAction, 'globalStartMs' | 'globalEndMs'>[] = [];
  const pushSlice = (kind: MicroActionKind, label: string, relStart: number, relEnd: number, subIdx: number) => {
    const sr = Math.min(0.99, startRatio + spanRatio * relStart);
    const er = Math.min(0.995, Math.max(sr + 0.005, startRatio + spanRatio * relEnd));
    out.push({ id: `${idBase}_${subIdx}`, stepIndex, kind, label, elementId: el.id || `__idx_${elIdx}`, startRatio: sr, endRatio: er });
  };

  if (type === 'heading') {
    pushSlice('draw_heading', el.text || 'Heading', 0, 1, 0);
    return out;
  }

  if (type === 'handwrite' || type === 'callout' || type === 'highlight' || type === 'pdf_excerpt') {
    const raw = (el.text || '').trim();
    const short = raw.length > 32 ? `${raw.slice(0, 29)}...` : raw;
    pushSlice('handwrite_word', short || 'note', 0, 1, 0);
    return out;
  }

  if (type === 'worked_array') {
    const hasFocus = Boolean(el.activeIndices && el.activeIndices.length > 0);
    pushSlice('draw_cell', `trace ${el.text || 'array'}`, 0, hasFocus ? 0.72 : 1, 0);
    if (hasFocus) {
      pushSlice('highlight_cell', `focus [${el.activeIndices!.join(',')}]`, 0.72, 1, 1);
    }
    return out;
  }

  if (type === 'table') {
    pushSlice('draw_table_row', `table: ${el.text || 'summary'}`, 0, 1, 0);
    return out;
  }

  if (type === 'flow') {
    pushSlice('draw_flow_stage', `flow: ${el.text || 'stages'}`, 0, 1, 0);
    return out;
  }

  if (type === 'network_graph' || type === 'tree_graph' || type === 'diagram') {
    pushSlice('draw_node', el.text || 'plot nodes', 0, 0.56, 0);
    pushSlice('draw_edge', 'connect edges', 0.56, 1.0, 1);
    return out;
  }

  if (type === 'balance_scale') {
    pushSlice('draw_box', 'draw scale & weights', 0, 0.72, 0);
    pushSlice('highlight_cell', el.text || 'balance verdict', 0.72, 1.0, 1);
    return out;
  }

  if (type === 'timeline_bars') {
    pushSlice('draw_flow_stage', `timeline: ${el.text || 'intervals'}`, 0, 1, 0);
    return out;
  }

  if (type === 'plot' || type === 'math_plot') {
    pushSlice('draw_plot_curve', `plot ${el.curve || 'curve'}`, 0, 1, 0);
    return out;
  }

  if (type === 'grid_matrix') {
    const hasArrows = Boolean(el.layers && el.layers.length > 0);
    pushSlice('draw_table_row', `grid: ${el.text || 'matrix'}`, 0, hasArrows ? 0.72 : 1, 0);
    if (hasArrows) {
      pushSlice('draw_edge', 'trace transitions', 0.72, 1, 1);
    }
    return out;
  }

  if (type === 'code_spotlight' || type === 'code') {
    const firstLine = (el.text || '').split('\n').find((l) => l.trim())?.trim() || 'snippet';
    const label = firstLine.length > 28 ? `${firstLine.slice(0, 25)}...` : firstLine;
    pushSlice('type_code_line', `code: ${label}`, 0, 1, 0);
    return out;
  }

  if (type === 'sketch') {
    pushSlice('draw_box', `sketch ${el.icon || 'illustration'}`, 0, 1, 0);
    return out;
  }

  if (type === 'vector_scene') {
    const hasDetails = (el.vectorOps || []).some((op) => (op.phase ?? 0) > 0);
    pushSlice('draw_box', `sketch ${el.text || 'vector scene'}`, 0, hasDetails ? 0.62 : 1, 0);
    if (hasDetails) {
      pushSlice('highlight_cell', 'label & annotate scene', 0.62, 1, 1);
    }
    return out;
  }

  const singleMap: Record<string, MicroActionKind> = {
    pen_circle: 'pen_circle',
    pen_underline: 'pen_underline',
    strike_out: 'strike_out',
    erase_rect: 'erase_rect',
    pointer_move: 'pointer_move',
    arrow: 'draw_arrow',
    box: 'draw_box',
  };
  pushSlice(singleMap[type] || 'draw_box', `${type}${el.targetToken ? ` "${el.targetToken}"` : ''}`, 0, 1, 0);
  return out;
}

/**
 * Compiles high-level lesson steps into a deterministic, calm milestone timeline (~25-55 beat actions)
 * mapped onto continuous virtual whiteboard zones without noisy per-word HUD ticks.
 */
export function compileLessonChoreography(
  lesson: TeachingBoardLessonDto | null | undefined,
  stepWordTimings?: Map<number, VoiceWordTimingDto[]>
): CompiledChoreography {
  const rawSteps = lesson?.steps ?? [];
  if (rawSteps.length === 0) {
    return { steps: [], allActions: [], totalDurationMs: 0 };
  }

  const compiledSteps: CompiledStep[] = [];
  const allActions: MicroAction[] = [];
  let globalCursorMs = 0;

  rawSteps.forEach((rawStep, stepIndex) => {
    const liveMeta = rawStep as TeachingBoardStepDto & {
      _liveQaLayout?: boolean;
      _liveStreamDurationMs?: number;
    };
    const timings = stepWordTimings?.get(stepIndex);
    const timedMs = timings && timings.length > 0 ? timings[timings.length - 1].endMs : 0;
    const durationMs = typeof liveMeta._liveStreamDurationMs === 'number'
      ? Math.max(500, liveMeta._liveStreamDurationMs)
      : Math.max(7500, timedMs || (rawStep.durationSec || 35) * 1000);
    const rawElements = rawStep.elements || [];
    const withHeading =
      !liveMeta._liveQaLayout &&
      rawStep.heading &&
      !rawElements.some((e) => (e.type || '').toLowerCase() === 'heading')
        ? [{ id: `auto_h_${stepIndex}`, type: 'heading', zone: 'header', text: rawStep.heading, color: 'slate' }, ...rawElements]
        : rawElements;
    const resolvedElements = liveMeta._liveQaLayout
      ? rawElements
      : resolveZoneLayout(withHeading);
    const resolvedStep: TeachingBoardStepDto = { ...rawStep, elements: resolvedElements };
    const zoneRect = getBoardZoneRect(stepIndex, rawSteps.length);
    const tokens = timings && timings.length > 0
      ? timings.map((w) => w.word)
      : (rawStep.narration || '').split(/\s+/).filter(Boolean);

    const stepActions: MicroAction[] = [];
    const addAction = (a: Omit<MicroAction, 'globalStartMs' | 'globalEndMs'>) => {
      const globalStartMs = globalCursorMs + Math.round(a.startRatio * durationMs);
      const globalEndMs = globalCursorMs + Math.round(a.endRatio * durationMs);
      const full: MicroAction = { ...a, globalStartMs, globalEndMs: Math.max(globalStartMs + 40, globalEndMs) };
      stepActions.push(full);
    };

    addAction({
      id: `s${stepIndex}_pan`,
      stepIndex,
      kind: 'pan_camera',
      label: `Focus Zone ${stepIndex + 1}`,
      startRatio: 0,
      endRatio: 0.04,
    });

    const windows = computeStepElementSchedule(resolvedElements, tokens, timings, resolveWordTriggerRatio);
    const scheduled = resolvedElements
      .map((el, idx) => {
        const w = windows[idx] || { triggerRatio: 0, animSpan: 0.14 };
        const triggerRatio = Math.min(0.95, 0.04 + w.triggerRatio * 0.94);
        const span = Math.max(0.025, w.animSpan * 0.94);
        return { el, idx, triggerRatio, span };
      })
      .sort((a, b) => a.triggerRatio - b.triggerRatio || a.idx - b.idx);

    let lastEndRatio = 0.04;
    for (const item of scheduled) {
      if (item.triggerRatio > lastEndRatio + 0.14) {
        addAction({
          id: `s${stepIndex}_glide_${item.idx}`,
          stepIndex,
          kind: 'glide_pen',
          label: 'pause for emphasis',
          startRatio: lastEndRatio,
          endRatio: item.triggerRatio,
        });
      }
      const expanded = expandElementToMicroActions(item.el, item.idx, stepIndex, item.triggerRatio, item.span);
      expanded.forEach(addAction);
      lastEndRatio = Math.max(lastEndRatio, Math.min(0.95, item.triggerRatio + item.span));
    }

    if (lastEndRatio < 0.98) {
      addAction({
        id: `s${stepIndex}_pause`,
        stepIndex,
        kind: 'beat_pause',
        label: rawStep.takeaway ? 'key takeaway beat' : 'absorb beat',
        startRatio: lastEndRatio,
        endRatio: 1,
      });
    }

    stepActions.sort((a, b) => a.startRatio - b.startRatio);
    stepActions.forEach((a) => allActions.push(a));

    compiledSteps.push({
      stepIndex,
      step: resolvedStep,
      zoneRect,
      startMs: globalCursorMs,
      endMs: globalCursorMs + durationMs,
      durationMs,
      actions: stepActions,
    });

    globalCursorMs += durationMs;
  });

  return {
    steps: compiledSteps,
    allActions,
    totalDurationMs: globalCursorMs,
  };
}

/** Binary-searches the unified lesson timeline to resolve exact step, progress, and active micro-action. */
export function sampleChoreographyAtTime(
  compiled: CompiledChoreography,
  globalMs: number
): ChoreographySample {
  if (compiled.steps.length === 0 || compiled.totalDurationMs <= 0) {
    return { stepIndex: 0, stepProgress: 0, localMs: 0, actionIndex: 0, activeAction: null, totalActions: 0 };
  }

  const clampedMs = Math.max(0, Math.min(compiled.totalDurationMs, globalMs));
  let lo = 0;
  let hi = compiled.steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (clampedMs >= compiled.steps[mid].endMs) lo = mid + 1;
    else hi = mid;
  }

  const step = compiled.steps[lo];
  const localMs = Math.max(0, Math.min(step.durationMs, clampedMs - step.startMs));
  const stepProgress = Math.max(0.02, Math.min(1, localMs / Math.max(1, step.durationMs)));

  let actionIndex = 0;
  if (compiled.allActions.length > 0) {
    let aLo = 0;
    let aHi = compiled.allActions.length - 1;
    while (aLo < aHi) {
      const mid = (aLo + aHi + 1) >> 1;
      if (compiled.allActions[mid].globalStartMs <= clampedMs) aLo = mid;
      else aHi = mid - 1;
    }
    actionIndex = aLo;
  }

  return {
    stepIndex: lo,
    stepProgress,
    localMs,
    actionIndex,
    activeAction: compiled.allActions[actionIndex] || null,
    totalActions: compiled.allActions.length,
  };
}
