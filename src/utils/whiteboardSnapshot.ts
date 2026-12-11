import type { TeachingBoardLessonDto } from '../services/apiTypes';
import {
  STUDIO_SLIDE_HEIGHT,
  STUDIO_SLIDE_WIDTH,
  renderTeachingBoardCanvas,
} from './teachingWhiteboard';

export const SNAPSHOT_WORLD_HEIGHT = STUDIO_SLIDE_HEIGHT + 24;

/** Sanitizes a lesson title into a safe `_whiteboard.pdf` download filename. */
export function sanitizeWhiteboardPdfFilename(title?: string): string {
  const base = (title || 'whiteboard_notes')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${base || 'whiteboard_notes'}_whiteboard.pdf`;
}

/**
 * Renders one whiteboard scene onto a supplied 2D canvas at completed ink progress (no cursor)
 * and encodes it as a compact JPEG data URL. Reusing a single canvas keeps memory O(1).
 */
export function renderLessonSceneDataUrl(
  canvas: HTMLCanvasElement,
  lesson: TeachingBoardLessonDto,
  stepIndex: number,
  width: number,
  quality = 0.86
): string | null {
  const steps = lesson.steps ?? [];
  if (stepIndex < 0 || stepIndex >= steps.length) return null;

  const zoom = width / STUDIO_SLIDE_WIDTH;
  const height = Math.round(SNAPSHOT_WORLD_HEIGHT * zoom);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  renderTeachingBoardCanvas(ctx, width, height, {
    steps,
    activeStepIndex: stepIndex,
    stepProgress: 1,
    studioFrame: true,
    continuousBoard: false,
    cursorStyle: 'none',
    userStrokes: [],
    activeUserStroke: null,
    pan: { x: 0, y: 0 },
    zoom,
    isNightMode: false,
  });

  try {
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  }
}

/** Captures all scene images for a lesson using a single reused offscreen canvas (O(S) time, O(1) DOM memory). */
export function renderLessonSceneSnapshots(
  lesson: TeachingBoardLessonDto,
  opts: { width?: number; quality?: number } = {}
): string[] {
  if (typeof document === 'undefined' || !lesson.steps?.length) return [];
  const canvas = document.createElement('canvas');
  const width = opts.width ?? 1344;
  const quality = opts.quality ?? 0.86;
  const out: string[] = [];
  for (let i = 0; i < lesson.steps.length; i += 1) {
    const url = renderLessonSceneDataUrl(canvas, lesson, i, width, quality);
    if (url) out.push(url);
  }
  canvas.width = 0;
  canvas.height = 0;
  return out;
}

/** Captures a compact Scene 1 JPEG thumbnail data URL for saved whiteboard library cards. */
export function captureLessonThumbnail(lesson: TeachingBoardLessonDto): string | undefined {
  if (typeof document === 'undefined' || !lesson.steps?.length) return undefined;
  const canvas = document.createElement('canvas');
  const url = renderLessonSceneDataUrl(canvas, lesson, 0, 480, 0.78);
  canvas.width = 0;
  canvas.height = 0;
  return url || undefined;
}
