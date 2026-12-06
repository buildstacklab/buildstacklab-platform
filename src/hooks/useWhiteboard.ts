import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { WhiteboardDto } from '../services/api';
import { safeStorageSet } from '../utils/safeStorage';
import {
  StrokePoint,
  Stroke,
  WhiteboardStoragePayload,
  WhiteboardTool,
  EraserMode,
  SaveStatus,
  parseWhiteboardPayload,
  doesStrokeIntersectCircle,
  getStrokeStyle,
  renderStrokesToContext,
  computeStrokesBounds,
} from '../utils/whiteboard';

interface UseWhiteboardOptions {
  storageKey: string;
  entityKey: string;
  canSaveRemote: boolean;
  onLoadRemote?: () => Promise<WhiteboardDto | null>;
  onSaveRemote?: (payloadJson: string) => Promise<WhiteboardDto | null>;
  debounceMs?: number;
  isNightMode: boolean;
  onSyncNightMode?: (night: boolean) => void;
  showTopIndicator?: boolean;
  layoutKey?: string;
}

function readInitialLocalPayload(storageKey: string): WhiteboardStoragePayload | null {
  try {
    const local = localStorage.getItem(storageKey);
    if (!local) return null;
    const parsed = parseWhiteboardPayload(local);
    return parsed.strokes.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function useWhiteboard({
  storageKey,
  entityKey,
  canSaveRemote,
  onLoadRemote,
  onSaveRemote,
  debounceMs = 600,
  isNightMode,
  onSyncNightMode,
  showTopIndicator = false,
  layoutKey = '',
}: UseWhiteboardOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorIndicatorRef = useRef<HTMLDivElement>(null);

  const [initialLocal] = useState<WhiteboardStoragePayload | null>(() => readInitialLocalPayload(storageKey));

  const [activeTool, setActiveTool] = useState<WhiteboardTool>('pen');
  const [eraserMode, setEraserMode] = useState<EraserMode>('area');
  const [eraserSize, setEraserSize] = useState<number>(72);
  const [selectedColor, setSelectedColor] = useState<string>(isNightMode ? '#F8FAFC' : '#191919');
  const [strokeWidth, setStrokeWidth] = useState<number>(2);

  const [pan, setPan] = useState<{ x: number; y: number }>(() => initialLocal?.pan ?? { x: 0, y: 0 });
  const panRef = useRef<{ x: number; y: number }>(initialLocal?.pan ?? { x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(() => (typeof initialLocal?.zoom === 'number' ? initialLocal.zoom : 1.0));
  const zoomRef = useRef<number>(typeof initialLocal?.zoom === 'number' ? initialLocal.zoom : 1.0);
  const [viewportHeight, setViewportHeight] = useState<number>(600);

  const [isPanning, setIsPanning] = useState(false);
  const isPanningRef = useRef(false);
  const panStartPointerRef = useRef<StrokePoint | null>(null);
  const panStartOffsetRef = useRef<StrokePoint | null>(null);
  const isSpacePressedRef = useRef(false);
  const [isSpaceActive, setIsSpaceActive] = useState(false);

  const [strokes, setStrokes] = useState<Stroke[]>(() => initialLocal?.strokes ?? []);
  const strokesRef = useRef<Stroke[]>(initialLocal?.strokes ?? []);
  const undoStackRef = useRef<Stroke[][]>([]);
  const redoStackRef = useRef<Stroke[][]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef(false);
  const gestureStartStrokesRef = useRef<Stroke[] | null>(null);
  const hasErasedInGestureRef = useRef(false);
  const lastPointerPosRef = useRef<StrokePoint | null>(null);

  const [isDraggingScrollbar, setIsDraggingScrollbar] = useState(false);
  const scrollbarDragStartRef = useRef<{ startY: number; startPanY: number } | null>(null);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSaveJsonRef = useRef<string | null>(null);

  const onLoadRef = useRef(onLoadRemote);
  const onSaveRef = useRef(onSaveRemote);
  const onSyncNightRef = useRef(onSyncNightMode);
  const isNightRef = useRef(isNightMode);

  useEffect(() => {
    onLoadRef.current = onLoadRemote;
    onSaveRef.current = onSaveRemote;
    onSyncNightRef.current = onSyncNightMode;
    isNightRef.current = isNightMode;
  }, [onLoadRemote, onSaveRemote, onSyncNightMode, isNightMode]);

  const updateHistoryState = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const pushUndoState = useCallback((prevStrokes: Stroke[]) => {
    undoStackRef.current = [...undoStackRef.current, prevStrokes].slice(-30);
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, []);

  const getContentBounds = useCallback(() => {
    let maxY = 0;
    strokesRef.current.forEach((s) => s.points.forEach((p) => { if (p.y > maxY) maxY = p.y; }));
    const viewportHeight = containerRef.current?.clientHeight || 600;
    const currentScrollDepth = Math.max(0, -panRef.current.y);
    const totalContentHeight = Math.max(viewportHeight, maxY + 600, currentScrollDepth + viewportHeight + 600);
    return { maxY, viewportHeight, totalContentHeight };
  }, []);

  const redrawBaseCanvas = useCallback(
    (explicitStrokes?: Stroke[]) => {
      const canvas = baseCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || canvas.width === 0 || canvas.height === 0) return;

      const dpr = window.devicePixelRatio || 1;
      const night = isNightRef.current;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      const cssWidth = canvas.width / dpr;
      const cssHeight = canvas.height / dpr;
      const currentPan = panRef.current;
      const currentZoom = zoomRef.current;

      ctx.fillStyle = night ? '#141416' : '#FFFFFF';
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      const dotGap = 24 * currentZoom;
      const offsetX = ((currentPan.x % dotGap) + dotGap) % dotGap;
      const offsetY = ((currentPan.y % dotGap) + dotGap) % dotGap;
      const dotR = night ? Math.max(0.75, Math.min(1.5, currentZoom)) : Math.min(currentZoom, 1.2);
      ctx.fillStyle = night ? '#2B2B30' : '#E2E8F0';

      for (let x = offsetX - dotGap; x <= cssWidth + dotGap; x += dotGap) {
        for (let y = offsetY - dotGap; y <= cssHeight + dotGap; y += dotGap) {
          ctx.beginPath();
          ctx.arc(x, y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (showTopIndicator && currentPan.y >= -20 && currentPan.y <= cssHeight) {
        ctx.save();
        ctx.strokeStyle = night ? '#2B2B30' : '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, currentPan.y);
        ctx.lineTo(cssWidth, currentPan.y);
        ctx.stroke();
        ctx.fillStyle = '#94A3B8';
        ctx.font = '10px sans-serif';
        ctx.fillText('Top of Whiteboard', 14, Math.max(12, currentPan.y - 4));
        ctx.restore();
      }

      ctx.save();
      ctx.translate(currentPan.x, currentPan.y);
      ctx.scale(currentZoom, currentZoom);
      renderStrokesToContext(ctx, explicitStrokes ?? strokesRef.current, night);
      ctx.restore();
    },
    [showTopIndicator]
  );

  useEffect(() => {
    isNightRef.current = isNightMode;
    redrawBaseCanvas();
  }, [isNightMode, redrawBaseCanvas]);

  const autoFrameStrokes = useCallback(
    (strokeList: Stroke[]) => {
      const container = containerRef.current;
      if (!container || strokeList.length === 0) return;
      const { minX, minY, maxX, maxY } = computeStrokesBounds(strokeList);
      const width = Math.max(100, maxX - minX);
      const height = Math.max(100, maxY - minY);
      const padding = 60;
      const availW = Math.max(100, container.clientWidth - padding * 2);
      const availH = Math.max(100, container.clientHeight - padding * 2);

      if (minX >= 20 && minY >= 20 && maxX <= container.clientWidth - 20 && maxY <= container.clientHeight - 20) {
        redrawBaseCanvas(strokeList);
        return;
      }

      const fitZoom = Math.max(0.4, Math.min(1.0, Math.min(availW / width, availH / height)));
      const nextPan = {
        x: (container.clientWidth - width * fitZoom) / 2 - minX * fitZoom,
        y: Math.min(40, (container.clientHeight - height * fitZoom) / 2 - minY * fitZoom),
      };
      zoomRef.current = fitZoom;
      setZoom(fitZoom);
      panRef.current = nextPan;
      setPan(nextPan);
      redrawBaseCanvas(strokeList);
    },
    [redrawBaseCanvas]
  );

  useEffect(() => {
    const container = containerRef.current;
    const baseCanvas = baseCanvasRef.current;
    const liveCanvas = liveCanvasRef.current;
    if (!container || !baseCanvas || !liveCanvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const cssH = Math.max(Math.floor(rect.height || container.clientHeight), 300);
      const pixelW = Math.max(Math.floor(rect.width || container.clientWidth), 300) * dpr;
      const pixelH = cssH * dpr;
      setViewportHeight((prev) => (prev === cssH ? prev : cssH));

      let changed = false;
      if (baseCanvas.width !== pixelW || baseCanvas.height !== pixelH) {
        baseCanvas.width = pixelW;
        baseCanvas.height = pixelH;
        changed = true;
      }
      if (liveCanvas.width !== pixelW || liveCanvas.height !== pixelH) {
        liveCanvas.width = pixelW;
        liveCanvas.height = pixelH;
      }
      if (changed) redrawBaseCanvas();
    };

    resize();
    const rafId = requestAnimationFrame(resize);
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [redrawBaseCanvas, layoutKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = container.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const prevZoom = zoomRef.current;
        const prevPan = panRef.current;
        const worldX = (mouseX - prevPan.x) / prevZoom;
        const worldY = (mouseY - prevPan.y) / prevZoom;
        const nextZoom = Math.max(0.4, Math.min(2.5, prevZoom * (1 - e.deltaY * 0.002)));
        const nextPan = { x: mouseX - worldX * nextZoom, y: Math.min(40, mouseY - worldY * nextZoom) };
        zoomRef.current = nextZoom;
        setZoom(nextZoom);
        panRef.current = nextPan;
        setPan(nextPan);
      } else {
        const nextPan = { x: panRef.current.x - e.deltaX, y: Math.min(40, panRef.current.y - e.deltaY) };
        panRef.current = nextPan;
        setPan(nextPan);
      }
      redrawBaseCanvas();
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [redrawBaseCanvas]);

  const flushPendingSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    const json = pendingSaveJsonRef.current;
    if (json && canSaveRemote && onSaveRef.current) {
      pendingSaveJsonRef.current = null;
      onSaveRef.current(json).catch(() => {});
    }
  }, [canSaveRemote]);

  useEffect(() => {
    let isCancelled = false;

    const applyPayload = (payload: WhiteboardStoragePayload, frameIfMissingPan: boolean) => {
      strokesRef.current = payload.strokes;
      setStrokes(payload.strokes);
      if (typeof payload.isNightMode === 'boolean') onSyncNightRef.current?.(payload.isNightMode);
      if (payload.pan && typeof payload.pan.x === 'number' && typeof payload.pan.y === 'number') {
        panRef.current = payload.pan;
        setPan(payload.pan);
        if (typeof payload.zoom === 'number') {
          zoomRef.current = payload.zoom;
          setZoom(payload.zoom);
        }
        redrawBaseCanvas(payload.strokes);
      } else if (frameIfMissingPan && payload.strokes.length > 0) {
        autoFrameStrokes(payload.strokes);
      } else {
        if (typeof payload.zoom === 'number') {
          zoomRef.current = payload.zoom;
          setZoom(payload.zoom);
        }
        redrawBaseCanvas(payload.strokes);
      }
    };

    if (initialLocal && typeof initialLocal.isNightMode === 'boolean') {
      onSyncNightRef.current?.(initialLocal.isNightMode);
    }
    redrawBaseCanvas(strokesRef.current);

    if (canSaveRemote && onLoadRef.current) {
      onLoadRef
        .current()
        .then((res) => {
          if (isCancelled || !res?.data) return;
          const payload = parseWhiteboardPayload(res.data);
          if (payload.strokes.length > 0) {
            applyPayload(payload, true);
            safeStorageSet(storageKey, res.data, { maxChars: 180_000 });
          }
          setSaveStatus('saved');
        })
        .catch(() => {});
    }

    return () => {
      isCancelled = true;
      flushPendingSave();
    };
  }, [entityKey, storageKey, canSaveRemote, initialLocal, redrawBaseCanvas, autoFrameStrokes, flushPendingSave]);

  const persistStrokes = useCallback(
    (nextStrokes: Stroke[], nightOverride?: boolean) => {
      const payload: WhiteboardStoragePayload = {
        strokes: nextStrokes,
        pan: panRef.current,
        zoom: zoomRef.current,
        isNightMode: nightOverride ?? isNightRef.current,
      };
      const json = JSON.stringify(payload);
      safeStorageSet(storageKey, json, { maxChars: 180_000 });

      if (!canSaveRemote || !onSaveRef.current) return;
      setSaveStatus('saving');
      pendingSaveJsonRef.current = json;
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);

      saveTimeoutRef.current = setTimeout(async () => {
        pendingSaveJsonRef.current = null;
        try {
          const saved = await onSaveRef.current?.(json);
          setSaveStatus(saved ? 'saved' : 'error');
        } catch {
          setSaveStatus('error');
        }
      }, debounceMs);
    },
    [storageKey, canSaveRemote, debounceMs]
  );

  const updateCursorReticle = (screenX: number, screenY: number) => {
    const el = cursorIndicatorRef.current;
    if (!el) return;
    if (activeTool === 'eraser') {
      el.style.display = 'flex';
      el.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) translate(-50%, -50%)`;
    } else {
      el.style.display = 'none';
    }
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (e.clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  };

  const drawLive = (renderFn: (ctx: CanvasRenderingContext2D) => void) => {
    const liveCanvas = liveCanvasRef.current;
    const ctx = liveCanvas?.getContext('2d');
    if (!liveCanvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.translate(panRef.current.x, panRef.current.y);
    ctx.scale(zoomRef.current, zoomRef.current);
    renderFn(ctx);
    ctx.restore();
  };

  const drawLivePoint = (p: StrokePoint, stroke: Pick<Stroke, 'color' | 'width' | 'isEraser' | 'isHighlighter'>) =>
    drawLive((ctx) => {
      const spec = getStrokeStyle(stroke, isNightRef.current);
      ctx.fillStyle = spec.color;
      ctx.globalAlpha = spec.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, spec.width / 2, 0, Math.PI * 2);
      ctx.fill();
    });

  const drawLiveSegment = (
    p1: StrokePoint,
    p2: StrokePoint,
    p3: StrokePoint | null,
    stroke: Pick<Stroke, 'color' | 'width' | 'isEraser' | 'isHighlighter'>
  ) =>
    drawLive((ctx) => {
      const spec = getStrokeStyle(stroke, isNightRef.current);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = spec.color;
      ctx.lineWidth = spec.width;
      ctx.globalAlpha = spec.alpha;
      ctx.beginPath();
      if (p3) {
        ctx.moveTo((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
        ctx.quadraticCurveTo(p2.x, p2.y, (p2.x + p3.x) / 2, (p2.y + p3.y) / 2);
      } else {
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
      }
      ctx.stroke();
    });

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    if (activeTool === 'pan' || e.button === 1 || isSpacePressedRef.current) {
      isPanningRef.current = true;
      setIsPanning(true);
      panStartPointerRef.current = { x: e.clientX, y: e.clientY };
      panStartOffsetRef.current = { ...panRef.current };
      return;
    }

    isDrawingRef.current = true;
    const p = getPointerPos(e);
    lastPointerPosRef.current = p;
    const rect = e.currentTarget.getBoundingClientRect();
    updateCursorReticle(e.clientX - rect.left, e.clientY - rect.top);

    if (activeTool === 'eraser' && eraserMode === 'stroke') {
      gestureStartStrokesRef.current = [...strokesRef.current];
      hasErasedInGestureRef.current = false;
      const radius = Math.max(eraserSize / 2, 10);
      const remaining = strokesRef.current.filter((s) => !doesStrokeIntersectCircle(s, p.x, p.y, radius));
      if (remaining.length !== strokesRef.current.length) {
        strokesRef.current = remaining;
        setStrokes(remaining);
        hasErasedInGestureRef.current = true;
        redrawBaseCanvas(remaining);
      }
      return;
    }

    const newStroke: Stroke =
      activeTool === 'eraser'
        ? { points: [p], color: isNightRef.current ? '#141416' : '#FFFFFF', width: eraserSize, isEraser: true }
        : { points: [p], color: selectedColor, width: strokeWidth, isHighlighter: activeTool === 'highlighter', isEraser: false };

    currentStrokeRef.current = newStroke;
    drawLivePoint(p, newStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    updateCursorReticle(e.clientX - rect.left, e.clientY - rect.top);

    if (isPanningRef.current && panStartPointerRef.current && panStartOffsetRef.current) {
      e.preventDefault();
      const nextPan = {
        x: panStartOffsetRef.current.x + (e.clientX - panStartPointerRef.current.x),
        y: Math.min(40, panStartOffsetRef.current.y + (e.clientY - panStartPointerRef.current.y)),
      };
      panRef.current = nextPan;
      setPan(nextPan);
      redrawBaseCanvas();
      return;
    }

    if (!isDrawingRef.current) return;
    e.preventDefault();
    const p = getPointerPos(e);

    if (activeTool === 'eraser' && eraserMode === 'stroke') {
      const lastP = lastPointerPosRef.current || p;
      const dist = Math.hypot(p.x - lastP.x, p.y - lastP.y);
      const steps = Math.max(1, Math.min(Math.ceil(dist / 10), 12));
      const radius = Math.max(eraserSize / 2, 10);

      let list = strokesRef.current;
      let changed = false;
      for (let step = 1; step <= steps; step++) {
        const cx = lastP.x + (p.x - lastP.x) * (step / steps);
        const cy = lastP.y + (p.y - lastP.y) * (step / steps);
        const remaining = list.filter((s) => !doesStrokeIntersectCircle(s, cx, cy, radius));
        if (remaining.length !== list.length) {
          list = remaining;
          changed = true;
        }
      }
      if (changed) {
        hasErasedInGestureRef.current = true;
        strokesRef.current = list;
        setStrokes(list);
        redrawBaseCanvas(list);
      }
      lastPointerPosRef.current = p;
      return;
    }

    const stroke = currentStrokeRef.current;
    if (!stroke) return;
    const pts = stroke.points;
    const lastP = pts[pts.length - 1];
    if (lastP && Math.hypot(p.x - lastP.x, p.y - lastP.y) < 2.0) return;

    pts.push(p);
    if (pts.length >= 3) drawLiveSegment(pts[pts.length - 3], pts[pts.length - 2], p, stroke);
    else if (pts.length === 2) drawLiveSegment(pts[0], pts[1], null, stroke);
    lastPointerPosRef.current = p;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (isPanningRef.current) {
      isPanningRef.current = false;
      setIsPanning(false);
      panStartPointerRef.current = null;
      panStartOffsetRef.current = null;
      return;
    }

    if (!isDrawingRef.current) return;
    e.preventDefault();
    isDrawingRef.current = false;

    const liveCanvas = liveCanvasRef.current;
    const ctx = liveCanvas?.getContext('2d');
    if (liveCanvas && ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
    }

    if (activeTool === 'eraser' && eraserMode === 'stroke') {
      if (hasErasedInGestureRef.current && gestureStartStrokesRef.current) {
        pushUndoState(gestureStartStrokesRef.current);
        persistStrokes(strokesRef.current);
        hasErasedInGestureRef.current = false;
        gestureStartStrokesRef.current = null;
      }
      return;
    }

    if (currentStrokeRef.current?.points.length) {
      const finished = currentStrokeRef.current;
      currentStrokeRef.current = null;
      const prev = strokesRef.current;
      const next = [...prev, finished];
      pushUndoState(prev);
      strokesRef.current = next;
      setStrokes(next);
      persistStrokes(next);
      redrawBaseCanvas(next);
    } else {
      currentStrokeRef.current = null;
    }
  };

  const handleScrollbarThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingScrollbar(true);
    scrollbarDragStartRef.current = { startY: e.clientY, startPanY: panRef.current.y };
  };

  const handleScrollbarThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingScrollbar || !scrollbarDragStartRef.current) return;
    e.preventDefault();
    const { totalContentHeight, viewportHeight } = getContentBounds();
    const maxScroll = Math.max(0, totalContentHeight - viewportHeight);
    if (maxScroll <= 0) return;
    const trackHeight = Math.max(50, viewportHeight - 70);
    const thumbHeight = Math.max(28, (viewportHeight / totalContentHeight) * trackHeight);
    const avail = trackHeight - thumbHeight;
    if (avail <= 0) return;

    const newPanY = Math.min(40, scrollbarDragStartRef.current.startPanY - ((e.clientY - scrollbarDragStartRef.current.startY) / avail) * maxScroll);
    const nextPan = { ...panRef.current, y: newPanY };
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  const handleScrollbarThumbPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingScrollbar) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    setIsDraggingScrollbar(false);
    scrollbarDragStartRef.current = null;
  };

  const handleScrollbarTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { totalContentHeight, viewportHeight } = getContentBounds();
    const maxScroll = Math.max(0, totalContentHeight - viewportHeight);
    if (maxScroll <= 0) return;
    const progress = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const nextPan = { ...panRef.current, y: -(progress * maxScroll) };
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  const applyZoomAroundCenter = (targetZoom: number) => {
    const c = containerRef.current;
    const cx = c ? c.clientWidth / 2 : 300;
    const cy = c ? c.clientHeight / 2 : 200;
    const prevZoom = zoomRef.current;
    const worldX = (cx - panRef.current.x) / prevZoom;
    const worldY = (cy - panRef.current.y) / prevZoom;
    const nextPan = { x: cx - worldX * targetZoom, y: Math.min(40, cy - worldY * targetZoom) };
    zoomRef.current = targetZoom;
    setZoom(targetZoom);
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  const handleZoomStep = (delta: number) => applyZoomAroundCenter(Math.max(0.4, Math.min(2.5, zoomRef.current + delta)));
  const handleResetZoom = () => applyZoomAroundCenter(1.0);
  const handleScrollToTop = () => {
    const next = { x: 0, y: 0 };
    panRef.current = next;
    setPan(next);
    redrawBaseCanvas();
  };
  const handleFitAll = () => autoFrameStrokes(strokesRef.current);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current, strokesRef.current].slice(-30);
    updateHistoryState();
    strokesRef.current = previous;
    setStrokes(previous);
    persistStrokes(previous);
    redrawBaseCanvas(previous);
  }, [persistStrokes, redrawBaseCanvas, updateHistoryState]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current, strokesRef.current].slice(-30);
    updateHistoryState();
    strokesRef.current = next;
    setStrokes(next);
    persistStrokes(next);
    redrawBaseCanvas(next);
  }, [persistStrokes, redrawBaseCanvas, updateHistoryState]);

  const handleClearAll = () => {
    if (strokesRef.current.length === 0) return;
    if (window.confirm('Clear all whiteboard notes?')) {
      pushUndoState(strokesRef.current);
      strokesRef.current = [];
      setStrokes([]);
      persistStrokes([]);
      redrawBaseCanvas([]);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.code === 'Space' && !e.repeat) {
        isSpacePressedRef.current = true;
        setIsSpaceActive(true);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'p') setActiveTool('pen');
        else if (k === 'e') setActiveTool('eraser');
        else if (k === 'h') setActiveTool('pan');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
        setIsSpaceActive(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo]);

  const handleCanvasPointerEnter = useCallback(() => {
    if (cursorIndicatorRef.current && activeTool === 'eraser') {
      cursorIndicatorRef.current.style.display = 'flex';
    }
  }, [activeTool]);

  const handleCanvasPointerLeave = useCallback(() => {
    if (cursorIndicatorRef.current) {
      cursorIndicatorRef.current.style.display = 'none';
    }
  }, []);

  const maxStrokeY = useMemo(() => {
    let maxY = 0;
    for (const s of strokes) {
      for (const p of s.points) {
        if (p.y > maxY) maxY = p.y;
      }
    }
    return maxY;
  }, [strokes]);

  const currentScrollDepth = Math.max(0, -pan.y);
  const totalContentHeight = Math.max(viewportHeight, maxStrokeY + 600, currentScrollDepth + viewportHeight + 600);
  const maxScroll = Math.max(0, totalContentHeight - viewportHeight);
  const trackHeight = Math.max(50, viewportHeight - 70);
  const thumbHeight = Math.max(28, (viewportHeight / totalContentHeight) * trackHeight);
  const scrollRatio = maxScroll > 0 ? Math.min(1, Math.max(0, -pan.y / maxScroll)) : 0;
  const thumbTop = scrollRatio * (trackHeight - thumbHeight);

  const canvasCursor =
    activeTool === 'pan' || isSpaceActive ? (isPanning ? 'grabbing' : 'grab') : activeTool === 'eraser' ? 'none' : 'crosshair';

  return {
    containerRef,
    baseCanvasRef,
    liveCanvasRef,
    cursorIndicatorRef,
    activeTool,
    setActiveTool,
    eraserMode,
    setEraserMode,
    eraserSize,
    setEraserSize,
    selectedColor,
    setSelectedColor,
    strokeWidth,
    setStrokeWidth,
    zoom,
    strokes,
    canUndo,
    canRedo,
    saveStatus,
    isDraggingScrollbar,
    trackHeight,
    thumbHeight,
    thumbTop,
    canvasCursor,
    persistStrokes,
    handleCanvasPointerEnter,
    handleCanvasPointerLeave,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleScrollbarThumbPointerDown,
    handleScrollbarThumbPointerMove,
    handleScrollbarThumbPointerUp,
    handleScrollbarTrackClick,
    handleZoomStep,
    handleResetZoom,
    handleScrollToTop,
    handleFitAll,
    handleUndo,
    handleRedo,
    handleClearAll,
  };
}
