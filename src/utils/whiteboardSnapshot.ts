import type { TeachingBoardLessonDto } from '../services/apiTypes';
import {
  STUDIO_SLIDE_HEIGHT,
  STUDIO_SLIDE_WIDTH,
  renderTeachingBoardCanvas,
} from './teachingWhiteboard';

export const SNAPSHOT_WORLD_HEIGHT = STUDIO_SLIDE_HEIGHT + 24;

export type SnapshotImageFormat = 'png' | 'jpg';

const IMAGE_MIME: Record<SnapshotImageFormat, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
};

/** Sanitizes a lesson title into a safe base filename. */
export function sanitizeWhiteboardBaseFilename(title?: string): string {
  const base = (title || 'whiteboard_notes')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return base || 'whiteboard_notes';
}

/** Sanitizes a lesson title into a safe `_whiteboard.pdf` download filename. */
export function sanitizeWhiteboardPdfFilename(title?: string): string {
  return `${sanitizeWhiteboardBaseFilename(title)}_whiteboard.pdf`;
}

/** Builds a safe download filename for a scene image or scenes archive. */
export function sanitizeWhiteboardAssetFilename(
  title: string | undefined,
  suffix: string
): string {
  return `${sanitizeWhiteboardBaseFilename(title)}_${suffix}`;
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
  quality = 0.86,
  format: SnapshotImageFormat = 'jpg',
  isNightMode = false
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
    isNightMode,
  });

  try {
    return canvas.toDataURL(IMAGE_MIME[format], quality);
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

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** Builds a valid STORE-mode ZIP archive in O(total bytes) with zero external dependencies. */
export function buildUncompressedZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const sum = crc32(entry.data);
    const size = entry.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    parts.push(local, entry.data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);

    offset += local.length + size;
  }

  let cdSize = 0;
  for (const cd of central) cdSize += cd.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  for (const c of central) { out.set(c, pos); pos += c.length; }
  out.set(eocd, pos);
  return out;
}

/** Exports a single whiteboard scene as a PNG or JPG Blob. */
export function exportSceneImage(
  lesson: TeachingBoardLessonDto,
  stepIndex: number,
  format: SnapshotImageFormat,
  opts: { width?: number; quality?: number; isNightMode?: boolean; title?: string } = {}
): { blob: Blob; filename: string } | null {
  if (typeof document === 'undefined' || !lesson.steps?.length) return null;
  const canvas = document.createElement('canvas');
  const url = renderLessonSceneDataUrl(
    canvas,
    lesson,
    stepIndex,
    opts.width ?? 1600,
    opts.quality ?? 0.92,
    format,
    opts.isNightMode ?? false
  );
  canvas.width = 0;
  canvas.height = 0;
  if (!url) return null;
  const bytes = dataUrlToBytes(url);
  return {
    blob: new Blob([bytes.buffer as ArrayBuffer], { type: IMAGE_MIME[format] }),
    filename: sanitizeWhiteboardAssetFilename(opts.title || lesson.title, `scene_${stepIndex + 1}.${format}`),
  };
}

/** Exports all whiteboard scenes as PNG or JPG images bundled in a single ZIP archive. */
export function exportAllScenesZip(
  lesson: TeachingBoardLessonDto,
  format: SnapshotImageFormat,
  opts: { width?: number; quality?: number; isNightMode?: boolean; title?: string } = {}
): { blob: Blob; filename: string } | null {
  if (typeof document === 'undefined' || !lesson.steps?.length) return null;
  const canvas = document.createElement('canvas');
  const width = opts.width ?? 1600;
  const quality = opts.quality ?? 0.9;
  const night = opts.isNightMode ?? false;
  const entries: Array<{ name: string; data: Uint8Array }> = [];

  for (let i = 0; i < lesson.steps.length; i += 1) {
    const url = renderLessonSceneDataUrl(canvas, lesson, i, width, quality, format, night);
    if (url) {
      entries.push({ name: `scene_${String(i + 1).padStart(2, '0')}.${format}`, data: dataUrlToBytes(url) });
    }
  }
  canvas.width = 0;
  canvas.height = 0;
  if (!entries.length) return null;

  const zipBytes = buildUncompressedZip(entries);
  return {
    blob: new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }),
    filename: sanitizeWhiteboardAssetFilename(opts.title || lesson.title, `scenes_${format}.zip`),
  };
}

/** Triggers a browser file download for a generated Blob and revokes its object URL safely. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
