import type {
  TeachingBoardElementDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
  WhiteboardStreamBeatEvent,
} from '../services/apiTypes';
import { STUDIO_SLIDE_WIDTH } from './teachingWhiteboard';
import {
  LEFT_ZONE_MAX_W,
  LEFT_ZONE_X,
  RIGHT_ZONE_X,
  SAFE_BOTTOM_Y,
  anchorLinkedArrow,
  anchorWorkedArrayPointer,
  estimateElementHeight,
  isFullWidthBand,
  isRightColumnNote,
  placeColumnElement,
} from './whiteboardChoreography';

export type LiveBoardElement = TeachingBoardElementDto & {
  _liveStartMs?: number;
  _liveEndMs?: number;
};

export type LiveQaStep = TeachingBoardStepDto & {
  _liveQaLayout?: boolean;
  _liveStreamDurationMs?: number;
};

export interface QaLayoutCursor {
  leftY: number;
  rightY: number;
  hasLeftVisual: boolean;
  hasRightNote: boolean;
  elementsById: Map<string, TeachingBoardElementDto>;
}

export interface QaStreamSessionState {
  step: LiveQaStep;
  timings: VoiceWordTimingDto[];
  totalDurationMs: number;
  beatCount: number;
  done: boolean;
  error?: string;
  layoutCursor: QaLayoutCursor;
}

function createInitialCursor(): QaLayoutCursor {
  return {
    leftY: 84,
    rightY: 88,
    hasLeftVisual: false,
    hasRightNote: false,
    elementsById: new Map(),
  };
}

/** Creates an empty live-streamed Q&A sheet ready to accumulate NDJSON SSE beats in O(1) per beat. */
export function createQaStreamSession(question: string, heading?: string): QaStreamSessionState {
  const cleanTitle = (heading || `Q: ${question.trim()}`).slice(0, 64);
  return {
    step: {
      heading: cleanTitle,
      narration: '',
      cueWords: [],
      elements: [
        {
          id: 'qa_heading',
          type: 'heading',
          zone: 'header',
          action: 'draw',
          text: cleanTitle,
          x: LEFT_ZONE_X,
          y: 24,
          color: 'amber',
          gesture: 'reveal',
        },
      ],
      durationSec: 4,
      _liveQaLayout: true,
      _liveStreamDurationMs: 1200,
    },
    timings: [],
    totalDurationMs: 0,
    beatCount: 0,
    done: false,
    layoutCursor: createInitialCursor(),
  };
}

/**
 * Places one newly arrived streaming element in O(1) without moving or mutating previously drawn
 * elements, supporting both visual-first and note-first answer streams without column overlaps.
 */
export function placeNextQaElement(
  rawEl: TeachingBoardElementDto,
  cursor: QaLayoutCursor
): TeachingBoardElementDto {
  const el: LiveBoardElement = { ...rawEl };
  const type = (el.type || 'handwrite').toLowerCase();

  if (type === 'heading') {
    el.x = LEFT_ZONE_X;
    el.y = 24;
    if (el.id) cursor.elementsById.set(el.id, el);
    return el;
  }

  if (type === 'pointer_move') {
    anchorWorkedArrayPointer(el, cursor.elementsById);
    return el;
  }

  if (type === 'arrow') {
    anchorLinkedArrow(el, cursor.elementsById);
    return el;
  }

  if (el.targetId) {
    return el;
  }

  // Strip incoming hint positions so progressive vertical cursor controls collision-free layout
  delete (el as { x?: number }).x;
  delete (el as { y?: number }).y;

  if (isFullWidthBand(el)) {
    const startFloor = Math.max(cursor.leftY, cursor.rightY);
    const nextY = placeColumnElement(el, LEFT_ZONE_X, STUDIO_SLIDE_WIDTH - LEFT_ZONE_X - 52, startFloor, 520) + 2;
    cursor.leftY = nextY;
    cursor.rightY = nextY;
  } else if (isRightColumnNote(el)) {
    const rightColW = STUDIO_SLIDE_WIDTH - RIGHT_ZONE_X - 52;
    if (cursor.hasLeftVisual || cursor.hasRightNote) {
      const rightEst = estimateElementHeight(el, rightColW);
      if (cursor.rightY + rightEst > SAFE_BOTTOM_Y && cursor.leftY + rightEst <= SAFE_BOTTOM_Y) {
        cursor.leftY = placeColumnElement(el, LEFT_ZONE_X, LEFT_ZONE_MAX_W, cursor.leftY);
      } else {
        cursor.rightY = placeColumnElement(el, RIGHT_ZONE_X, rightColW, cursor.rightY);
        cursor.hasRightNote = true;
      }
    } else {
      const leftEst = estimateElementHeight(el, 500);
      if (cursor.leftY > 96 && cursor.leftY + leftEst > SAFE_BOTTOM_Y - 40) {
        cursor.rightY = placeColumnElement(el, RIGHT_ZONE_X, rightColW, cursor.rightY);
        cursor.hasRightNote = true;
      } else {
        cursor.leftY = placeColumnElement(el, LEFT_ZONE_X, 500, cursor.leftY);
      }
    }
  } else {
    const startFloor = cursor.hasLeftVisual ? Math.max(cursor.leftY, cursor.rightY) : cursor.leftY;
    const nextY = placeColumnElement(el, LEFT_ZONE_X, LEFT_ZONE_MAX_W, startFloor) + 2;
    cursor.leftY = nextY;
    if (!cursor.hasLeftVisual) {
      cursor.hasLeftVisual = true;
      cursor.rightY = Math.max(cursor.rightY, startFloor);
    } else {
      cursor.rightY = Math.max(cursor.rightY, nextY);
    }
  }

  if (el.id) {
    cursor.elementsById.set(el.id, el);
  }
  return el;
}

/**
 * Appends a single WhiteboardStreamBeatEvent onto the session state, shifting word timings and
 * assigning immutable millisecond drawing windows so completed beats never rewind.
 */
export function appendQaStreamEvent(
  state: QaStreamSessionState,
  event: WhiteboardStreamBeatEvent
): QaStreamSessionState {
  if (event.eventType === 'error') {
    return {
      ...state,
      done: true,
      error: event.message || 'Live whiteboard Q&A stream interrupted.',
    };
  }

  const nextCursor: QaLayoutCursor = {
    ...state.layoutCursor,
    elementsById: new Map(state.layoutCursor.elementsById),
  };

  const beatStartMs = state.totalDurationMs;
  const rawSpeak = (event.speak || '').trim();
  const estMs = rawSpeak ? Math.max(1400, rawSpeak.split(/\s+/).length * 360) : 900;
  const beatDurMs = Math.max(600, event.durationMs || estMs);
  const beatEndMs = beatStartMs + beatDurMs;

  const shiftedWords: VoiceWordTimingDto[] = (event.words || []).map((w) => ({
    word: w.word,
    startMs: beatStartMs + (w.startMs || 0),
    endMs: beatStartMs + (w.endMs || 0),
  }));
  const nextTimings = shiftedWords.length > 0 ? [...state.timings, ...shiftedWords] : state.timings;

  const nextHeading = event.heading?.trim() ? event.heading.trim() : state.step.heading;
  const nextNarration = rawSpeak
    ? (state.step.narration ? `${state.step.narration} ${rawSpeak}` : rawSpeak)
    : state.step.narration;

  const nextElements: TeachingBoardElementDto[] = state.step.elements ? [...state.step.elements] : [];
  if (event.heading?.trim() && nextElements[0]?.type === 'heading') {
    nextElements[0] = {
      ...nextElements[0],
      text: nextHeading,
      _liveStartMs: 0,
      _liveEndMs: Math.min(900, beatDurMs * 0.7),
    } as LiveBoardElement;
  }

  if (event.element) {
    const elType = (event.element.type || '').toLowerCase();
    if (elType === 'heading') {
      if (event.element.text?.trim() && nextElements[0]?.type === 'heading') {
        nextElements[0] = {
          ...nextElements[0],
          text: event.element.text.trim(),
        };
      }
    } else {
      const placed = placeNextQaElement(event.element, nextCursor) as LiveBoardElement;
      const drawEndMs = Math.max(beatStartMs + 280, beatEndMs - 140);
      placed._liveStartMs = beatStartMs;
      placed._liveEndMs = drawEndMs;
      nextElements.push(placed);
    }
  }

  const cueSet = new Set(state.step.cueWords || []);
  const trigger = event.element?.triggerWord?.trim();
  if (trigger) cueSet.add(trigger);

  const nextTotalMs = event.speak || event.element ? beatEndMs : Math.max(state.totalDurationMs, 1200);
  const nextStep: LiveQaStep = {
    ...state.step,
    heading: nextHeading,
    narration: nextNarration,
    cueWords: Array.from(cueSet),
    elements: nextElements,
    durationSec: Math.max(4, Math.ceil(nextTotalMs / 1000)),
    _liveQaLayout: true,
    _liveStreamDurationMs: nextTotalMs,
  };

  return {
    step: nextStep,
    timings: nextTimings,
    totalDurationMs: nextTotalMs,
    beatCount: state.beatCount + 1,
    done: event.eventType === 'done' ? true : state.done,
    layoutCursor: nextCursor,
  };
}

/** Strips transient live streaming metadata so Q&A slides persist and export to PDF cleanly. */
export function finalizeQaStepForSave(step: LiveQaStep): TeachingBoardStepDto {
  const { _liveQaLayout: _lq, _liveStreamDurationMs: _ld, ...rest } = step;
  const cleanElements: TeachingBoardElementDto[] = (step.elements || []).map((el) => {
    const copy = { ...(el as LiveBoardElement) };
    delete copy._liveStartMs;
    delete copy._liveEndMs;
    return copy;
  });
  return {
    ...rest,
    elements: cleanElements,
  };
}
