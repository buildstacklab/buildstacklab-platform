import { useState, useRef, useEffect, useCallback, useMemo, useId } from 'react';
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
  computeContentBounds,
  computeZoomTransform,
  computeAutoFrameTransform,
  eraseStrokesAlongSegment,
  drawWhiteboardFrame,
  drawLiveStrokePoint,
  drawLiveStrokeSegment,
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
  const instanceId = useId();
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

  const getContentBounds = useCallback(
    () => computeContentBounds(strokesRef.current, containerRef.current?.clientHeight || 600, panRef.current.y),
    []
  );

  const redrawBaseCanvas = useCallback(
    (explicitStrokes?: Stroke[]) => {
      const canvas = baseCanvasRef.current;
      if (!canvas) return;
      drawWhiteboardFrame(
        canvas,
        explicitStrokes ?? strokesRef.current,
        panRef.current,
        zoomRef.current,
        isNightRef.current,
        showTopIndicator
      );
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
      const transform = computeAutoFrameTransform(strokeList, container.clientWidth, container.clientHeight);
      if (!transform) {
        redrawBaseCanvas(strokeList);
        return;
      }
      zoomRef.current = transform.zoom;
      setZoom(transform.zoom);
      panRef.current = transform.pan;
      setPan(transform.pan);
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
        const nextZoom = Math.max(0.4, Math.min(2.5, zoomRef.current * (1 - e.deltaY * 0.002)));
        const next = computeZoomTransform(
          e.clientX - rect.left,
          e.clientY - rect.top,
          panRef.current,
          zoomRef.current,
          nextZoom
        );
        zoomRef.current = next.zoom;
        setZoom(next.zoom);
        panRef.current = next.pan;
        setPan(next.pan);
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

  useEffect(() => {
    const handleSiblingSync = (e: Event) => {
      const detail = (e as CustomEvent<{ storageKey?: string; sourceId?: string; json?: string }>).detail;
      if (!detail || detail.storageKey !== storageKey || detail.sourceId === instanceId || !detail.json) return;
      const parsed = parseWhiteboardPayload(detail.json);
      strokesRef.current = parsed.strokes;
      setStrokes(parsed.strokes);
      if (typeof parsed.isNightMode === 'boolean') onSyncNightRef.current?.(parsed.isNightMode);
      redrawBaseCanvas(parsed.strokes);
    };
    window.addEventListener('bsl-whiteboard-sync', handleSiblingSync);
    return () => window.removeEventListener('bsl-whiteboard-sync', handleSiblingSync);
  }, [storageKey, instanceId, redrawBaseCanvas]);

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
      window.dispatchEvent(
        new CustomEvent('bsl-whiteboard-sync', {
          detail: { storageKey, sourceId: instanceId, json },
        })
      );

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
    [storageKey, instanceId, canSaveRemote, debounceMs]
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
      const { nextStrokes, changed } = eraseStrokesAlongSegment(strokesRef.current, p, p, eraserSize);
      if (changed) {
        strokesRef.current = nextStrokes;
        setStrokes(nextStrokes);
        hasErasedInGestureRef.current = true;
        redrawBaseCanvas(nextStrokes);
      }
      return;
    }

    const newStroke: Stroke =
      activeTool === 'eraser'
        ? { points: [p], color: isNightRef.current ? '#141416' : '#FFFFFF', width: eraserSize, isEraser: true }
        : { points: [p], color: selectedColor, width: strokeWidth, isHighlighter: activeTool === 'highlighter', isEraser: false };

    currentStrokeRef.current = newStroke;
    if (liveCanvasRef.current) {
      drawLiveStrokePoint(liveCanvasRef.current, panRef.current, zoomRef.current, p, newStroke, isNightRef.current);
    }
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
      const { nextStrokes, changed } = eraseStrokesAlongSegment(strokesRef.current, lastP, p, eraserSize);
      if (changed) {
        hasErasedInGestureRef.current = true;
        strokesRef.current = nextStrokes;
        setStrokes(nextStrokes);
        redrawBaseCanvas(nextStrokes);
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
    if (liveCanvasRef.current) {
      if (pts.length >= 3) {
        drawLiveStrokeSegment(liveCanvasRef.current, panRef.current, zoomRef.current, pts[pts.length - 3], pts[pts.length - 2], p, stroke, isNightRef.current);
      } else if (pts.length === 2) {
        drawLiveStrokeSegment(liveCanvasRef.current, panRef.current, zoomRef.current, pts[0], pts[1], null, stroke, isNightRef.current);
      }
    }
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
    const next = computeZoomTransform(
      c ? c.clientWidth / 2 : 300,
      c ? c.clientHeight / 2 : 200,
      panRef.current,
      zoomRef.current,
      targetZoom
    );
    zoomRef.current = next.zoom;
    setZoom(next.zoom);
    panRef.current = next.pan;
    setPan(next.pan);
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
