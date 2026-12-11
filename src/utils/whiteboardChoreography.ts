import type {
  TeachingBoardElementDto,
  TeachingBoardLessonDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../services/apiTypes';
import { buildHandwrittenLayout, measureHandwrittenText } from './handwritingInk';
import {
  type BoardRect,
  STEP_BAND_HEIGHT,
  STUDIO_SLIDE_WIDTH,
  chooseAnnotationInkStyle,
  getBoardZoneRect,
} from './teachingWhiteboard';
import { computeStepElementSchedule, computeWorkedArrayGeometry } from './sequentialStrokeHelper';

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

const LEFT_ZONE_X = 48;
const LEFT_ZONE_MAX_W = 476;
const RIGHT_ZONE_X = 554;
const SAFE_BOTTOM_Y = STEP_BAND_HEIGHT - 84;

function cleanToken(w: string): string {
  return (w || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function estimateElementHeight(el: TeachingBoardElementDto, maxWidth: number): number {
  const type = (el.type || '').toLowerCase();
  if (type === 'heading') return 42;
  if (type === 'handwrite' || type === 'callout' || type === 'highlight') {
    const fontSz = type === 'handwrite' ? 20 : 19;
    const text = el.text || '';
    const boxW = Math.min(maxWidth, el.width ?? maxWidth);
    const pad = type === 'handwrite' ? 0 : 20;
    const dims = measureHandwrittenText(text, fontSz, Math.max(120, boxW - pad), chooseAnnotationInkStyle(text));
    return Math.max(34, dims.height + (type === 'handwrite' ? 8 : 20));
  }
  if (type === 'worked_array') return Math.max(128, Math.min(180, el.height ?? 148));
  if (type === 'sketch') return Math.max(110, Math.min(180, el.height ?? 140));
  if (type === 'table') {
    const rows = Math.min(6, Math.max(2, el.items?.length || 3));
    return Math.max(120, Math.min(240, el.height ?? 42 + rows * 34));
  }
  if (type === 'tree_graph' || type === 'balance_scale') {
    return Math.max(185, Math.min(250, el.height ?? 220));
  }
  if (type === 'timeline_bars') {
    const bars = Math.min(5, Math.max(2, el.items?.length || 3));
    return Math.max(145, Math.min(240, el.height ?? 68 + bars * 32));
  }
  if (type === 'code_spotlight' || type === 'code') {
    const lines = Math.min(8, Math.max(2, (el.text || '').split('\n').length));
    return Math.max(100, Math.min(220, el.height ?? 52 + lines * 22));
  }
  return Math.max(72, Math.min(220, el.height ?? 130));
}

function isFullWidthBand(el: TeachingBoardElementDto): boolean {
  const z = (el.zone || '').toLowerCase();
  if (z === 'bottom_code') return true;
  if (z === 'left_visual' || z === 'right_notes') return false;
  const type = (el.type || '').toLowerCase();
  return (el.width ?? 0) >= 600 || type === 'code_spotlight';
}

function isRightColumnNote(el: TeachingBoardElementDto): boolean {
  const z = (el.zone || '').toLowerCase();
  if (z === 'right_notes') return true;
  if (z === 'left_visual' || z === 'bottom_code') return false;
  if (el.x !== undefined && el.x > 0) return el.x >= 480;
  const type = (el.type || '').toLowerCase();
  return type === 'handwrite' || type === 'callout' || type === 'highlight' || type === 'bullet';
}

function placeColumnElement(
  el: TeachingBoardElementDto,
  targetX: number,
  maxW: number,
  cursorY: number,
  minW = 220
): number {
  const w = Math.min(maxW, Math.max(minW, el.width ?? maxW));
  let h = estimateElementHeight(el, w);
  const startFloor = Math.min(cursorY, SAFE_BOTTOM_Y - 52);
  const desiredY = el.y && el.y >= 84 ? el.y : startFloor;
  const y = Math.min(Math.max(desiredY, startFloor), Math.max(startFloor, SAFE_BOTTOM_Y - h));
  if (y + h > SAFE_BOTTOM_Y) {
    h = Math.max(48, SAFE_BOTTOM_Y - y);
  }
  el.x = targetX;
  el.width = w;
  el.y = y;
  el.height = h;
  return y + h + 12;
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
      const targetX = Math.max(LEFT_ZONE_X, Math.min(80, el.x ?? LEFT_ZONE_X));
      const nextY = placeColumnElement(el, targetX, STUDIO_SLIDE_WIDTH - targetX - 52, Math.max(leftCursorY, rightCursorY), 520) + 2;
      leftCursorY = nextY;
      rightCursorY = nextY;
      if (el.id) byId.set(el.id, el);
      continue;
    }

    if (isRightColumnNote(el)) {
      const targetX = hasLeftVisual ? Math.max(RIGHT_ZONE_X, el.x ?? RIGHT_ZONE_X) : Math.max(LEFT_ZONE_X, el.x ?? LEFT_ZONE_X);
      rightCursorY = placeColumnElement(el, targetX, STUDIO_SLIDE_WIDTH - targetX - 52, rightCursorY);
    } else {
      const targetX = Math.max(LEFT_ZONE_X, Math.min(120, el.x ?? LEFT_ZONE_X));
      leftCursorY = placeColumnElement(el, targetX, LEFT_ZONE_MAX_W, leftCursorY) + 2;
    }
    if (el.id) byId.set(el.id, el);
  }

  // Anchor pointer_move coordinates dynamically onto measured worked_array cell geometry
  for (const el of resolved) {
    if ((el.type || '').toLowerCase() !== 'pointer_move' || !el.targetId) continue;
    const target = byId.get(el.targetId);
    if (!target || (target.type || '').toLowerCase() !== 'worked_array') continue;
    const cells = target.items || [];
    const geom = computeWorkedArrayGeometry(
      target.x ?? LEFT_ZONE_X,
      target.y ?? 84,
      target.width ?? LEFT_ZONE_MAX_W,
      target.height ?? 148,
      cells.length
    );
    const fromIdx = Math.min(geom.cellCount - 1, Math.max(0, Number(el.layers?.[0] ?? 0)));
    const toIdx = Math.min(geom.cellCount - 1, Math.max(0, Number(el.layers?.[1] ?? fromIdx)));
    const x1 = geom.startX + fromIdx * (geom.cellW + geom.gap) + geom.cellW * 0.5;
    const x2 = geom.startX + toIdx * (geom.cellW + geom.gap) + geom.cellW * 0.5;
    const anchorY = (target.y ?? 84) + 52 + geom.cellH + 18;
    el.x = x1;
    el.x2 = x2;
    el.y = anchorY;
    el.y2 = anchorY;
  }

  return resolved;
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

  if (type === 'handwrite' || type === 'callout' || type === 'highlight') {
    const text = el.text || '';
    const fontSize = type === 'handwrite' ? 20 : 19;
    const maxW = type === 'handwrite' ? (el.width ?? 320) : Math.max(120, (el.width ?? 320) - 20);
    const layout = buildHandwrittenLayout(text, fontSize, maxW, chooseAnnotationInkStyle(text));
    if (layout.words.length > 0 && layout.totalTime > 0) {
      layout.words.forEach((w, wIdx) => {
        pushSlice('handwrite_word', `write "${w.text}"`, w.tStart / layout.totalTime, w.tEnd / layout.totalTime, wIdx);
      });
      return out;
    }
    pushSlice('handwrite_word', `write "${text.slice(0, 24)}"`, 0, 1, 0);
    return out;
  }

  if (type === 'worked_array') {
    const cells = el.items && el.items.length > 0 ? el.items : ['0', '1', '2', '3'];
    const n = Math.min(8, cells.length);
    for (let i = 0; i < n; i++) {
      pushSlice('draw_cell', `cell [${i}] = ${cells[i]}`, (i / n) * 0.72, ((i + 0.9) / n) * 0.72, i);
    }
    (el.activeIndices || []).forEach((ai, idx) => {
      pushSlice('highlight_cell', `focus [${ai}]`, 0.74 + idx * 0.12, 0.85 + idx * 0.12, n + idx);
    });
    return out;
  }

  if (type === 'table') {
    const rows = Math.min(6, Math.max(2, el.items?.length || 3));
    pushSlice('draw_table_line', 'table grid', 0, 0.34, 0);
    for (let r = 0; r < rows; r++) {
      pushSlice('draw_table_row', `row ${r + 1}`, 0.34 + (r / rows) * 0.66, 0.34 + ((r + 1) / rows) * 0.66, r + 1);
    }
    return out;
  }

  if (type === 'flow') {
    const stages = Math.min(4, Math.max(2, el.items?.length || 3));
    for (let i = 0; i < stages; i++) {
      pushSlice('draw_flow_stage', `stage ${el.items?.[i] || i + 1}`, i / stages, (i + 0.92) / stages, i);
    }
    return out;
  }

  if (type === 'network_graph') {
    const layers = el.layers && el.layers.length >= 2 ? el.layers.slice(0, 4) : ['x1,x2', 'h1,h2', 'y'];
    layers.forEach((l, i) => {
      pushSlice('draw_node', `layer ${i + 1}: ${l}`, (i / layers.length) * 0.5, ((i + 1) / layers.length) * 0.5, i);
    });
    pushSlice('draw_edge', 'connect layers', 0.5, 1.0, layers.length);
    return out;
  }

  if (type === 'tree_graph') {
    pushSlice('draw_node', el.text || 'plot nodes', 0, 0.56, 0);
    pushSlice('draw_edge', 'connect edges', 0.56, 1.0, 1);
    return out;
  }

  if (type === 'balance_scale') {
    pushSlice('draw_box', 'draw scale beam & pans', 0, 0.72, 0);
    pushSlice('highlight_cell', el.text || 'balance verdict', 0.72, 1.0, 1);
    return out;
  }

  if (type === 'timeline_bars') {
    const bars = Math.min(5, Math.max(2, el.items?.length || 3));
    for (let i = 0; i < bars; i++) {
      pushSlice('draw_flow_stage', `interval ${i + 1}`, i / bars, (i + 0.92) / bars, i);
    }
    return out;
  }

  if (type === 'plot') {
    pushSlice('draw_plot_axes', 'sketch axes', 0, 0.35, 0);
    pushSlice('draw_plot_point', 'plot sample points', 0.35, 0.62, 1);
    pushSlice('draw_plot_curve', `draw ${el.curve || 'curve'}`, 0.62, 1, 2);
    return out;
  }

  if (type === 'code_spotlight' || type === 'code') {
    const lines = Math.min(6, Math.max(1, (el.text || '').split('\n').length));
    for (let i = 0; i < lines; i++) {
      pushSlice('type_code_line', `code line ${i + 1}`, i / lines, (i + 1) / lines, i);
    }
    return out;
  }

  if (type === 'sketch') {
    const iconName = el.icon || 'illustration';
    pushSlice('draw_box', `sketch ${iconName} contour`, 0, 0.55, 0);
    pushSlice('draw_box', `shade ${iconName}`, 0.55, 0.85, 1);
    pushSlice('handwrite_word', `label ${iconName}`, 0.85, 1.0, 2);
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
 * Compiles high-level lesson steps into a dense, deterministic, collision-free
 * 80-150 micro-action timeline mapped onto continuous virtual whiteboard zones.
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
    const timings = stepWordTimings?.get(stepIndex);
    const timedMs = timings && timings.length > 0 ? timings[timings.length - 1].endMs : 0;
    const durationMs = Math.max(7500, timedMs || (rawStep.durationSec || 35) * 1000);
    const resolvedElements = resolveZoneLayout(rawStep.elements || []);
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
      if (item.triggerRatio > lastEndRatio + 0.025) {
        addAction({
          id: `s${stepIndex}_glide_${item.idx}`,
          stepIndex,
          kind: 'glide_pen',
          label: 'move pen',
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
