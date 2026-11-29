import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  PenTool,
  Highlighter,
  Eraser,
  Brush,
  Scissors,
  Hand,
  RotateCcw,
  RotateCw,
  Trash2,
  Download,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ZoomIn,
  ZoomOut,
  ArrowUpToLine,
  Maximize2,
  Minimize2,
  Move,
  ExternalLink,
  X,
  FileEdit,
  Image as ImageIcon,
} from 'lucide-react';
import api, { ProblemDto, WhiteboardDto } from '../../services/api';

export interface StrokePoint {
  x: number;
  y: number;
}

export interface Stroke {
  points: StrokePoint[];
  color: string;
  width: number;
  isHighlighter?: boolean;
  isEraser?: boolean;
}

interface WhiteboardStoragePayload {
  strokes: Stroke[];
  pan?: { x: number; y: number };
  zoom?: number;
}

interface ProblemWhiteboardProps {
  problem?: ProblemDto | null;
  onSelectProblem?: (problemId: string) => void;
  isFloating?: boolean;
  onToggleFloating?: () => void;
  hidePlaceholder?: boolean;
  onOpenIllustrations?: () => void;
}

const COLORS = [
  { label: 'Black', value: '#191919' },
  { label: 'Blue', value: '#2563EB' },
  { label: 'Green', value: '#16A34A' },
  { label: 'Red', value: '#DC2626' },
  { label: 'Purple', value: '#9333EA' },
  { label: 'Orange', value: '#D97706' },
];

const STROKE_WIDTHS = [
  { label: 'Fine', value: 2 },
  { label: 'Medium', value: 4 },
  { label: 'Bold', value: 8 },
];

const ERASER_SIZES = [
  { label: '16px', value: 16, desc: 'Small (16px) - Fine precision' },
  { label: '36px', value: 36, desc: 'Medium (36px) - Standard erase' },
  { label: '72px', value: 72, desc: 'Large (72px) - Erase large area' },
  { label: '140px', value: 140, desc: 'Huge (140px) - Wipe huge space at once' },
];

// Helper: check if a point is close to a line segment
function isPointNearSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - x1, py - y1) <= radius;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY) <= radius;
}

// Helper: check if any part of a stroke collides with an eraser circle in world coordinates
function doesStrokeIntersectCircle(stroke: Stroke, cx: number, cy: number, radius: number): boolean {
  if (!stroke.points || stroke.points.length === 0) return false;
  const strokeEffectiveWidth = stroke.isEraser
    ? (stroke.width <= 8 ? stroke.width * 3 : stroke.width)
    : (stroke.isHighlighter ? stroke.width * 2.5 : stroke.width);
  const totalRadius = radius + strokeEffectiveWidth / 2;

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    return Math.hypot(cx - p.x, cy - p.y) <= totalRadius;
  }

  for (let i = 0; i < stroke.points.length - 1; i++) {
    const p1 = stroke.points[i];
    const p2 = stroke.points[i + 1];
    if (isPointNearSegment(cx, cy, p1.x, p1.y, p2.x, p2.y, totalRadius)) {
      return true;
    }
  }
  return false;
}

// Helper: parse both legacy Stroke[] array and new { strokes, pan, zoom } format
function parseWhiteboardPayload(raw: string): WhiteboardStoragePayload {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { strokes: parsed };
    }
    if (parsed && Array.isArray(parsed.strokes)) {
      return parsed;
    }
  } catch (e) {
    console.warn('Failed to parse whiteboard data:', e);
  }
  return { strokes: [] };
}

export const ProblemWhiteboard: React.FC<ProblemWhiteboardProps> = ({
  problem,
  onSelectProblem,
  isFloating: isFloatingProp,
  onToggleFloating,
  hidePlaceholder = false,
  onOpenIllustrations,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null); // Layer 1: Base static canvas (grid + committed strokes)
  const liveCanvasRef = useRef<HTMLCanvasElement>(null); // Layer 2: Live stroke overlay canvas (120fps incremental draw)
  const cursorIndicatorRef = useRef<HTMLDivElement>(null); // Direct DOM cursor (0 React re-renders)

  // Floating Window State (Draggable, Resizable, Non-blocking)
  const [internalFloating, setInternalFloating] = useState<boolean>(false);
  const floating = isFloatingProp !== undefined ? isFloatingProp : internalFloating;
  const setFloating = (val: boolean) => {
    setInternalFloating(val);
    if (onToggleFloating) onToggleFloating();
  };

  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 80, y: 70 };
    const defaultW = Math.min(740, Math.max(480, Math.round(window.innerWidth * 0.48)));
    const defaultX = Math.max(20, window.innerWidth - defaultW - 30);
    return { x: defaultX, y: 70 };
  });

  const [size, setSize] = useState<{ width: number; height: number }>(() => {
    if (typeof window === 'undefined') return { width: 700, height: 560 };
    return {
      width: Math.min(740, Math.max(480, Math.round(window.innerWidth * 0.48))),
      height: Math.min(680, Math.max(380, Math.round(window.innerHeight * 0.72))),
    };
  });

  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [preMaximizeState, setPreMaximizeState] = useState<{ position: { x: number; y: number }; size: { width: number; height: number } } | null>(null);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isResizing, setIsResizing] = useState<'se' | 'e' | 's' | null>(null);

  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0,
    mouseY: 0,
    startX: 0,
    startY: 0,
  });

  const resizeStartRef = useRef<{ mouseX: number; mouseY: number; startW: number; startH: number }>({
    mouseX: 0,
    mouseY: 0,
    startW: 0,
    startH: 0,
  });

  // Header Drag Handling
  const handleHeaderMouseDown = (e: React.MouseEvent) => {
    if (isMaximized) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input') || target.closest('select') || target.closest('a')) {
      return;
    }

    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: position.x,
      startY: position.y,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      const newX = Math.max(0, Math.min(window.innerWidth - 140, dragStartRef.current.startX + deltaX));
      const newY = Math.max(0, Math.min(window.innerHeight - 60, dragStartRef.current.startY + deltaY));
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Resizing Handling
  const handleResizeMouseDown = (direction: 'se' | 'e' | 's') => (e: React.MouseEvent) => {
    if (isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(direction);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startW: size.width,
      startH: size.height,
    };
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - resizeStartRef.current.mouseX;
      const deltaY = e.clientY - resizeStartRef.current.mouseY;

      setSize((prev) => {
        let newW = prev.width;
        let newH = prev.height;

        if (isResizing === 'se' || isResizing === 'e') {
          newW = Math.max(440, Math.min(window.innerWidth - position.x - 10, resizeStartRef.current.startW + deltaX));
        }
        if (isResizing === 'se' || isResizing === 's') {
          newH = Math.max(340, Math.min(window.innerHeight - position.y - 10, resizeStartRef.current.startH + deltaY));
        }

        return { width: newW, height: newH };
      });
    };

    const handleMouseUp = () => {
      setIsResizing(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, position]);

  const handleToggleMaximize = () => {
    if (!isMaximized) {
      setPreMaximizeState({ position, size });
      setIsMaximized(true);
    } else {
      if (preMaximizeState) {
        setPosition(preMaximizeState.position);
        setSize(preMaximizeState.size);
      }
      setIsMaximized(false);
    }
  };

  // Drawing tools state
  const [activeTool, setActiveTool] = useState<'pen' | 'highlighter' | 'eraser' | 'pan'>('pen');
  const [eraserMode, setEraserMode] = useState<'area' | 'stroke'>('area');
  const [eraserSize, setEraserSize] = useState<number>(72);
  const [selectedColor, setSelectedColor] = useState<string>('#191919');
  const [strokeWidth, setStrokeWidth] = useState<number>(2);

  // Infinite Canvas Pan & Zoom state
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1.0);
  const zoomRef = useRef<number>(1.0);

  // Pan gesture tracking (Hand tool, Spacebar + drag, or Middle mouse)
  const isPanningRef = useRef<boolean>(false);
  const panStartPointerRef = useRef<{ x: number; y: number } | null>(null);
  const panStartOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const isSpacePressedRef = useRef<boolean>(false);
  const [isSpaceActive, setIsSpaceActive] = useState<boolean>(false);

  // Strokes state & synchronous ref (world coordinates)
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const strokesRef = useRef<Stroke[]>([]);

  // Snapshot-based Undo / Redo history
  const undoStackRef = useRef<Stroke[][]>([]);
  const redoStackRef = useRef<Stroke[][]>([]);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);

  // Active in-progress stroke & gesture tracking
  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const gestureStartStrokesRef = useRef<Stroke[] | null>(null);
  const hasErasedInGestureRef = useRef<boolean>(false);
  const lastPointerPosRef = useRef<StrokePoint | null>(null);

  // Scrollbar drag tracking
  const [isDraggingScrollbar, setIsDraggingScrollbar] = useState<boolean>(false);
  const scrollbarDragStartRef = useRef<{ startY: number; startPanY: number } | null>(null);

  // Cloud sync status
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Multi-problem notes discovery
  const [otherNotes, setOtherNotes] = useState<WhiteboardDto[]>([]);

  const getStorageKey = useCallback(() => {
    return `learning_whiteboard_${problem?.id || 'scratchpad'}`;
  }, [problem?.id]);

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

  // Compute total content bounds for vertical scrollbar
  const getContentBounds = useCallback(() => {
    let maxY = 0;
    strokesRef.current.forEach((s) => {
      s.points.forEach((p) => {
        if (p.y > maxY) maxY = p.y;
      });
    });
    const container = containerRef.current;
    const viewportHeight = container ? container.clientHeight : 600;
    const currentScrollDepth = Math.max(0, -panRef.current.y);
    const totalContentHeight = Math.max(
      viewportHeight,
      maxY + 600,
      currentScrollDepth + viewportHeight + 600
    );
    return {
      maxY,
      viewportHeight,
      totalContentHeight,
    };
  }, []);

  // Redraw the base canvas (Layer 1): dot grid + all finalized strokes
  const redrawBaseCanvas = useCallback((explicitStrokes?: Stroke[]) => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    if (width === 0 || height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.scale(dpr, dpr);

    const cssWidth = width / dpr;
    const cssHeight = height / dpr;

    // 1. Solid background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    const currentPan = panRef.current;
    const currentZoom = zoomRef.current;

    // 2. Seamless Infinite Engineering Dot Grid (modulo wrapping)
    const dotGap = 24 * currentZoom;
    const offsetX = ((currentPan.x % dotGap) + dotGap) % dotGap;
    const offsetY = ((currentPan.y % dotGap) + dotGap) % dotGap;

    ctx.fillStyle = '#E2E8F0';
    for (let x = offsetX - dotGap; x <= cssWidth + dotGap; x += dotGap) {
      for (let y = offsetY - dotGap; y <= cssHeight + dotGap; y += dotGap) {
        ctx.beginPath();
        ctx.arc(x, y, 1 * Math.min(currentZoom, 1.2), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Top of Whiteboard indicator line (world origin Y = 0)
    const screenY0 = 0 * currentZoom + currentPan.y;
    if (screenY0 >= -20 && screenY0 <= cssHeight) {
      ctx.save();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, screenY0);
      ctx.lineTo(cssWidth, screenY0);
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.font = '10px sans-serif';
      ctx.fillText('Top of Whiteboard', 14, Math.max(12, screenY0 - 4));
      ctx.restore();
    }

    // 4. Render all finalized strokes in World Space
    ctx.save();
    ctx.translate(currentPan.x, currentPan.y);
    ctx.scale(currentZoom, currentZoom);

    const strokeList = explicitStrokes ?? strokesRef.current;

    strokeList.forEach((stroke) => {
      if (!stroke.points || stroke.points.length === 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      let effectiveWidth = stroke.width;
      if (stroke.isEraser) {
        ctx.strokeStyle = '#FFFFFF';
        effectiveWidth = stroke.width <= 8 ? stroke.width * 3 : stroke.width;
        ctx.lineWidth = effectiveWidth;
        ctx.globalAlpha = 1.0;
      } else if (stroke.isHighlighter) {
        ctx.strokeStyle = stroke.color;
        effectiveWidth = stroke.width * 2.5;
        ctx.lineWidth = effectiveWidth;
        ctx.globalAlpha = 0.35;
      } else {
        ctx.strokeStyle = stroke.color;
        effectiveWidth = stroke.width;
        ctx.lineWidth = effectiveWidth;
        ctx.globalAlpha = 1.0;
      }

      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.arc(p.x, p.y, effectiveWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
      } else {
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length - 1; i++) {
          const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
          const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
        }
        const last = stroke.points[stroke.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }

      ctx.restore();
    });

    ctx.restore();
  }, []);

  // Auto-frames strokes so they are always centered and visible on screen
  const autoFrameStrokes = useCallback((strokeList: Stroke[]) => {
    const container = containerRef.current;
    if (!container || strokeList.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    strokeList.forEach((s) => {
      s.points.forEach((p) => {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      });
    });

    const width = Math.max(100, maxX - minX);
    const height = Math.max(100, maxY - minY);
    const padding = 60;
    const availW = Math.max(100, container.clientWidth - padding * 2);
    const availH = Math.max(100, container.clientHeight - padding * 2);

    // If all strokes already comfortably fit inside viewport at (0, 0), no pan offset needed
    if (minX >= 20 && minY >= 20 && maxX <= container.clientWidth - 20 && maxY <= container.clientHeight - 20) {
      redrawBaseCanvas(strokeList);
      return;
    }

    const fitZoom = Math.max(0.4, Math.min(1.0, Math.min(availW / width, availH / height)));
    const nextPanX = (container.clientWidth - width * fitZoom) / 2 - minX * fitZoom;
    const nextPanY = Math.min(40, (container.clientHeight - height * fitZoom) / 2 - minY * fitZoom);

    const nextPan = { x: nextPanX, y: nextPanY };
    zoomRef.current = fitZoom;
    setZoom(fitZoom);
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas(strokeList);
  }, [redrawBaseCanvas]);

  // Handle ResizeObserver for responsive full-size canvases
  useEffect(() => {
    const container = containerRef.current;
    const baseCanvas = baseCanvasRef.current;
    const liveCanvas = liveCanvasRef.current;
    if (!container || !baseCanvas || !liveCanvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.max(Math.floor(rect.width || container.clientWidth), 300);
      const targetH = Math.max(Math.floor(rect.height || container.clientHeight), 300);

      const pixelW = targetW * dpr;
      const pixelH = targetH * dpr;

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

      if (changed) {
        redrawBaseCanvas();
      }
    };

    resize();
    const rafId = requestAnimationFrame(resize);
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [redrawBaseCanvas, floating, isMaximized, size]);

  // Non-passive wheel listener for smooth Touchpad 2-finger scroll and pinch-to-zoom
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        // Pinch-to-zoom or Ctrl+Wheel zoom towards pointer
        const rect = container.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const prevZoom = zoomRef.current;
        const prevPan = panRef.current;

        const worldX = (mouseX - prevPan.x) / prevZoom;
        const worldY = (mouseY - prevPan.y) / prevZoom;

        const zoomDelta = -e.deltaY * 0.002;
        const nextZoom = Math.max(0.4, Math.min(2.5, prevZoom * (1 + zoomDelta)));

        const nextPanX = mouseX - worldX * nextZoom;
        const nextPanY = Math.min(40, mouseY - worldY * nextZoom);

        zoomRef.current = nextZoom;
        setZoom(nextZoom);
        panRef.current = { x: nextPanX, y: nextPanY };
        setPan({ x: nextPanX, y: nextPanY });
      } else {
        // Normal 2-finger touchpad scroll
        const nextY = Math.min(40, panRef.current.y - e.deltaY);
        const nextX = panRef.current.x - e.deltaX;
        const next = { x: nextX, y: nextY };
        panRef.current = next;
        setPan(next);
      }
      redrawBaseCanvas();
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheel);
    };
  }, [redrawBaseCanvas]);

  // Load strokes from localStorage & DB on problem mount
  useEffect(() => {
    let isCancelled = false;
    const key = getStorageKey();

    // Reset undo/redo & pan on problem switch
    undoStackRef.current = [];
    redoStackRef.current = [];
    setCanUndo(false);
    setCanRedo(false);
    panRef.current = { x: 0, y: 0 };
    setPan({ x: 0, y: 0 });
    zoomRef.current = 1.0;
    setZoom(1.0);

    // 1. Instant local storage load
    try {
      const local = localStorage.getItem(key);
      if (local) {
        const payload = parseWhiteboardPayload(local);
        if (payload.strokes.length > 0) {
          setStrokes(payload.strokes);
          strokesRef.current = payload.strokes;
          if (payload.pan) {
            panRef.current = payload.pan;
            setPan(payload.pan);
          }
          if (payload.zoom) {
            zoomRef.current = payload.zoom;
            setZoom(payload.zoom);
          }
          redrawBaseCanvas(payload.strokes);
        }
      }
    } catch (e) {
      console.warn('Failed to parse local whiteboard strokes:', e);
    }

    // 2. Cloud DB fetch
    if (problem?.id) {
      api.getProblemWhiteboard(problem.id)
        .then((res) => {
          if (isCancelled || !res || !res.data) return;
          const payload = parseWhiteboardPayload(res.data);
          if (payload.strokes.length > 0) {
            setStrokes(payload.strokes);
            strokesRef.current = payload.strokes;

            if (payload.pan && typeof payload.pan.x === 'number' && typeof payload.pan.y === 'number') {
              panRef.current = payload.pan;
              setPan(payload.pan);
              if (typeof payload.zoom === 'number') {
                zoomRef.current = payload.zoom;
                setZoom(payload.zoom);
              }
              redrawBaseCanvas(payload.strokes);
            } else {
              // Auto-frame so all strokes are guaranteed centered and visible
              autoFrameStrokes(payload.strokes);
            }

            try {
              localStorage.setItem(key, res.data);
            } catch {}
          }
        })
        .catch(() => {});
    }

    // 3. Discover any other problems with notes to make them accessible
    api.getAllWhiteboards().then((all) => {
      if (isCancelled || !Array.isArray(all)) return;
      const others = all.filter((wb) => wb.problemId !== problem?.id && wb.data && wb.data.length > 10);
      setOtherNotes(others);
    }).catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, [problem?.id, getStorageKey, redrawBaseCanvas, autoFrameStrokes]);

  // Debounced DB persistence whenever strokes change
  const persistStrokes = useCallback(
    (newStrokes: Stroke[]) => {
      const key = getStorageKey();
      const payload: WhiteboardStoragePayload = {
        strokes: newStrokes,
        pan: panRef.current,
        zoom: zoomRef.current,
      };
      const json = JSON.stringify(payload);

      try {
        localStorage.setItem(key, json);
      } catch (e) {
        console.warn('LocalStorage whiteboard save failed:', e);
      }

      if (!problem?.id) return;

      setSaveStatus('saving');
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }

      saveTimeoutRef.current = setTimeout(async () => {
        try {
          await api.saveProblemWhiteboard(problem.id, json);
          setSaveStatus('saved');
        } catch (err) {
          console.warn('Cloud whiteboard save failed:', err);
          setSaveStatus('error');
        }
      }, 700);
    },
    [problem?.id, getStorageKey]
  );

  // Immediate flush on unmount to never lose pending notes
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        if (problem?.id && strokesRef.current.length > 0) {
          const payload: WhiteboardStoragePayload = {
            strokes: strokesRef.current,
            pan: panRef.current,
            zoom: zoomRef.current,
          };
          api.saveProblemWhiteboard(problem.id, JSON.stringify(payload)).catch(() => {});
        }
      }
    };
  }, [problem?.id]);

  // Direct DOM cursor reticle update (ZERO React re-renders)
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

  // Convert Screen coordinates to World coordinates
  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    return {
      x: (screenX - panRef.current.x) / zoomRef.current,
      y: (screenY - panRef.current.y) / zoomRef.current,
    };
  };

  // Incremental live drawing primitives (O(1) drawing on live canvas)
  const drawLivePoint = (p: StrokePoint, width: number, color: string, isEraser = false, isHighlighter = false) => {
    const liveCanvas = liveCanvasRef.current;
    if (!liveCanvas) return;
    const ctx = liveCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const currentPan = panRef.current;
    const currentZoom = zoomRef.current;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.translate(currentPan.x, currentPan.y);
    ctx.scale(currentZoom, currentZoom);

    let effectiveWidth = width;
    if (isEraser) {
      ctx.fillStyle = '#FFFFFF';
      effectiveWidth = width <= 8 ? width * 3 : width;
    } else if (isHighlighter) {
      ctx.fillStyle = color;
      effectiveWidth = width * 2.5;
      ctx.globalAlpha = 0.35;
    } else {
      ctx.fillStyle = color;
      effectiveWidth = width;
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, effectiveWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawLiveSegment = (
    p1: StrokePoint,
    p2: StrokePoint,
    p3: StrokePoint | null,
    width: number,
    color: string,
    isEraser = false,
    isHighlighter = false
  ) => {
    const liveCanvas = liveCanvasRef.current;
    if (!liveCanvas) return;
    const ctx = liveCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const currentPan = panRef.current;
    const currentZoom = zoomRef.current;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.translate(currentPan.x, currentPan.y);
    ctx.scale(currentZoom, currentZoom);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    let effectiveWidth = width;
    if (isEraser) {
      ctx.strokeStyle = '#FFFFFF';
      effectiveWidth = width <= 8 ? width * 3 : width;
    } else if (isHighlighter) {
      ctx.strokeStyle = color;
      effectiveWidth = width * 2.5;
      ctx.globalAlpha = 0.35;
    } else {
      ctx.strokeStyle = color;
      effectiveWidth = width;
    }
    ctx.lineWidth = effectiveWidth;

    if (p3) {
      const mid1X = (p1.x + p2.x) / 2;
      const mid1Y = (p1.y + p2.y) / 2;
      const mid2X = (p2.x + p3.x) / 2;
      const mid2Y = (p2.y + p3.y) / 2;
      ctx.beginPath();
      ctx.moveTo(mid1X, mid1Y);
      ctx.quadraticCurveTo(p2.x, p2.y, mid2X, mid2Y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    const isPanAction =
      activeTool === 'pan' ||
      e.button === 1 || // Middle mouse button
      isSpacePressedRef.current;

    if (isPanAction) {
      isPanningRef.current = true;
      panStartPointerRef.current = { x: e.clientX, y: e.clientY };
      panStartOffsetRef.current = { ...panRef.current };
      return;
    }

    isDrawingRef.current = true;
    const p = getPointerPos(e);
    lastPointerPosRef.current = p;

    const rect = e.currentTarget.getBoundingClientRect();
    updateCursorReticle(e.clientX - rect.left, e.clientY - rect.top);

    if (activeTool === 'eraser') {
      if (eraserMode === 'stroke') {
        gestureStartStrokesRef.current = [...strokesRef.current];
        hasErasedInGestureRef.current = false;

        const eraserRadius = Math.max(eraserSize / 2, 10);
        const remaining = strokesRef.current.filter(
          (s) => !doesStrokeIntersectCircle(s, p.x, p.y, eraserRadius)
        );
        if (remaining.length !== strokesRef.current.length) {
          strokesRef.current = remaining;
          setStrokes(remaining);
          hasErasedInGestureRef.current = true;
          redrawBaseCanvas(remaining);
        }
      } else {
        currentStrokeRef.current = {
          points: [p],
          color: '#FFFFFF',
          width: eraserSize,
          isEraser: true,
        };
        drawLivePoint(p, eraserSize, '#FFFFFF', true);
      }
    } else {
      const isHighlighter = activeTool === 'highlighter';
      currentStrokeRef.current = {
        points: [p],
        color: selectedColor,
        width: strokeWidth,
        isHighlighter,
        isEraser: false,
      };
      drawLivePoint(p, strokeWidth, selectedColor, false, isHighlighter);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    updateCursorReticle(e.clientX - rect.left, e.clientY - rect.top);

    // Active Panning gesture
    if (isPanningRef.current && panStartPointerRef.current && panStartOffsetRef.current) {
      e.preventDefault();
      const dx = e.clientX - panStartPointerRef.current.x;
      const dy = e.clientY - panStartPointerRef.current.y;
      const nextY = Math.min(40, panStartOffsetRef.current.y + dy);
      const nextX = panStartOffsetRef.current.x + dx;
      const nextPan = { x: nextX, y: nextY };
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
      const eraserRadius = Math.max(eraserSize / 2, 10);

      let currentList = strokesRef.current;
      let changed = false;

      for (let step = 1; step <= steps; step++) {
        const checkX = lastP.x + (p.x - lastP.x) * (step / steps);
        const checkY = lastP.y + (p.y - lastP.y) * (step / steps);
        const remaining = currentList.filter(
          (s) => !doesStrokeIntersectCircle(s, checkX, checkY, eraserRadius)
        );
        if (remaining.length !== currentList.length) {
          currentList = remaining;
          changed = true;
        }
      }

      if (changed) {
        hasErasedInGestureRef.current = true;
        strokesRef.current = currentList;
        setStrokes(currentList);
        redrawBaseCanvas(currentList);
      }
      lastPointerPosRef.current = p;
      return;
    }

    const stroke = currentStrokeRef.current;
    if (!stroke) return;

    const pts = stroke.points;
    const lastP = pts[pts.length - 1];

    // High-performance Touchpad Filter: prune micro sub-pixel noise (< 2.0px)
    if (lastP && Math.hypot(p.x - lastP.x, p.y - lastP.y) < 2.0) {
      return;
    }

    pts.push(p);

    // Incremental draw: O(1) instantaneous frame update
    if (pts.length >= 3) {
      drawLiveSegment(
        pts[pts.length - 3],
        pts[pts.length - 2],
        p,
        stroke.width,
        stroke.color,
        stroke.isEraser,
        stroke.isHighlighter
      );
    } else if (pts.length === 2) {
      drawLiveSegment(
        pts[0],
        pts[1],
        null,
        stroke.width,
        stroke.color,
        stroke.isEraser,
        stroke.isHighlighter
      );
    }
    lastPointerPosRef.current = p;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (isPanningRef.current) {
      isPanningRef.current = false;
      panStartPointerRef.current = null;
      panStartOffsetRef.current = null;
      return;
    }

    if (!isDrawingRef.current) return;
    e.preventDefault();
    isDrawingRef.current = false;

    // Clear live overlay canvas
    const liveCanvas = liveCanvasRef.current;
    if (liveCanvas) {
      const ctx = liveCanvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
      }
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

    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 0) {
      const finishedStroke = currentStrokeRef.current;
      currentStrokeRef.current = null;
      const prevStrokes = strokesRef.current;
      const nextStrokes = [...prevStrokes, finishedStroke];

      pushUndoState(prevStrokes);
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      persistStrokes(nextStrokes);
      redrawBaseCanvas(nextStrokes);
    } else {
      currentStrokeRef.current = null;
    }
  };

  // Vertical scrollbar dragging handlers
  const handleScrollbarThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingScrollbar(true);
    scrollbarDragStartRef.current = {
      startY: e.clientY,
      startPanY: panRef.current.y,
    };
  };

  const handleScrollbarThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingScrollbar || !scrollbarDragStartRef.current) return;
    e.preventDefault();
    const { totalContentHeight, viewportHeight } = getContentBounds();
    const maxScroll = Math.max(0, totalContentHeight - viewportHeight);
    if (maxScroll <= 0) return;

    const trackHeight = Math.max(50, viewportHeight - 70);
    const thumbHeight = Math.max(28, (viewportHeight / totalContentHeight) * trackHeight);
    const availableTrack = trackHeight - thumbHeight;
    if (availableTrack <= 0) return;

    const deltaY = e.clientY - scrollbarDragStartRef.current.startY;
    const scrollDelta = (deltaY / availableTrack) * maxScroll;
    const newPanY = Math.min(40, scrollbarDragStartRef.current.startPanY - scrollDelta);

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
    const clickY = e.clientY - rect.top;
    const trackHeight = rect.height;
    const { totalContentHeight, viewportHeight } = getContentBounds();
    const maxScroll = Math.max(0, totalContentHeight - viewportHeight);
    if (maxScroll <= 0) return;

    const progress = Math.max(0, Math.min(1, clickY / trackHeight));
    const targetScrollY = progress * maxScroll;
    const nextPan = { ...panRef.current, y: -targetScrollY };
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  // Zoom dock actions
  const handleZoomStep = (delta: number) => {
    const container = containerRef.current;
    const cx = container ? container.clientWidth / 2 : 300;
    const cy = container ? container.clientHeight / 2 : 200;
    const prevZoom = zoomRef.current;
    const nextZoom = Math.max(0.4, Math.min(2.5, prevZoom + delta));
    const worldX = (cx - panRef.current.x) / prevZoom;
    const worldY = (cy - panRef.current.y) / prevZoom;
    const nextPanX = cx - worldX * nextZoom;
    const nextPanY = Math.min(40, cy - worldY * nextZoom);
    const nextPan = { x: nextPanX, y: nextPanY };

    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  const handleResetZoom = () => {
    const container = containerRef.current;
    const cx = container ? container.clientWidth / 2 : 300;
    const cy = container ? container.clientHeight / 2 : 200;
    const prevZoom = zoomRef.current;
    const nextZoom = 1.0;
    const worldX = (cx - panRef.current.x) / prevZoom;
    const worldY = (cy - panRef.current.y) / prevZoom;
    const nextPanX = cx - worldX * nextZoom;
    const nextPanY = Math.min(40, cy - worldY * nextZoom);
    const nextPan = { x: nextPanX, y: nextPanY };

    zoomRef.current = 1.0;
    setZoom(1.0);
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  const handleScrollToTop = () => {
    const nextPan = { x: 0, y: 0 };
    panRef.current = nextPan;
    setPan(nextPan);
    redrawBaseCanvas();
  };

  const handleFitAll = () => {
    autoFrameStrokes(strokesRef.current);
  };

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, undoStackRef.current.length - 1);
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
    redoStackRef.current = redoStackRef.current.slice(0, redoStackRef.current.length - 1);
    undoStackRef.current = [...undoStackRef.current, strokesRef.current].slice(-30);
    updateHistoryState();

    strokesRef.current = next;
    setStrokes(next);
    persistStrokes(next);
    redrawBaseCanvas(next);
  }, [persistStrokes, redrawBaseCanvas, updateHistoryState]);

  const handleClearAll = () => {
    if (strokesRef.current.length === 0) return;
    if (window.confirm('Clear all whiteboard notes for this problem?')) {
      pushUndoState(strokesRef.current);
      strokesRef.current = [];
      setStrokes([]);
      persistStrokes([]);
      redrawBaseCanvas([]);
    }
  };

  // Full export: renders all strokes across the entire infinite board into a crisp PNG
  const handleDownload = () => {
    const strokeList = strokesRef.current;
    if (strokeList.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    strokeList.forEach((s) => {
      s.points.forEach((p) => {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      });
    });

    const padding = 50;
    const exportW = Math.max(400, Math.ceil(maxX - minX + padding * 2));
    const exportH = Math.max(400, Math.ceil(maxY - minY + padding * 2));

    const offscreen = document.createElement('canvas');
    offscreen.width = exportW;
    offscreen.height = exportH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    // Background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, exportW, exportH);

    // Grid
    ctx.fillStyle = '#E2E8F0';
    const dotGap = 24;
    for (let x = dotGap; x < exportW; x += dotGap) {
      for (let y = dotGap; y < exportH; y += dotGap) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(padding - minX, padding - minY);

    strokeList.forEach((stroke) => {
      if (!stroke.points || stroke.points.length === 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      let effectiveWidth = stroke.width;
      if (stroke.isEraser) {
        ctx.strokeStyle = '#FFFFFF';
        effectiveWidth = stroke.width <= 8 ? stroke.width * 3 : stroke.width;
        ctx.lineWidth = effectiveWidth;
        ctx.globalAlpha = 1.0;
      } else if (stroke.isHighlighter) {
        ctx.strokeStyle = stroke.color;
        effectiveWidth = stroke.width * 2.5;
        ctx.lineWidth = effectiveWidth;
        ctx.globalAlpha = 0.35;
      } else {
        ctx.strokeStyle = stroke.color;
        effectiveWidth = stroke.width;
        ctx.lineWidth = effectiveWidth;
        ctx.globalAlpha = 1.0;
      }

      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.arc(p.x, p.y, effectiveWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
      } else {
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length - 1; i++) {
          const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
          const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
        }
        const last = stroke.points[stroke.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }

      ctx.restore();
    });

    ctx.restore();

    const url = offscreen.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${problem?.title ? problem.title.replace(/[^a-zA-Z0-9_-]/g, '_') : 'notes'}_whiteboard.png`;
    a.click();
  };

  // Keyboard shortcuts: Ctrl+Z (Undo), Ctrl+Y (Redo), Space (Pan), P, H, E
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        isSpacePressedRef.current = true;
        setIsSpaceActive(true);
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key.toLowerCase() === 'p') setActiveTool('pen');
        else if (e.key.toLowerCase() === 'e') setActiveTool('eraser');
        else if (e.key.toLowerCase() === 'h') setActiveTool('pan');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
        setIsSpaceActive(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [handleUndo, handleRedo]);

  // Compute scrollbar thumb dimensions
  const { totalContentHeight, viewportHeight } = getContentBounds();
  const maxScroll = Math.max(0, totalContentHeight - viewportHeight);
  const trackHeight = Math.max(50, viewportHeight - 70);
  const thumbHeight = Math.max(28, (viewportHeight / totalContentHeight) * trackHeight);
  const scrollRatio = maxScroll > 0 ? Math.min(1, Math.max(0, -pan.y / maxScroll)) : 0;
  const thumbTop = scrollRatio * (trackHeight - thumbHeight);

  // Dynamic canvas cursor
  const canvasCursor =
    activeTool === 'pan' || isSpaceActive
      ? isPanningRef.current
        ? 'grabbing'
        : 'grab'
      : activeTool === 'eraser'
      ? 'none'
      : 'crosshair';

  const whiteboardInner = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        height: '100%',
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: floating ? (isMaximized ? '0px' : '8px') : '6px',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* If floating, Draggable Title Header */}
      {floating && (
        <div
          onMouseDown={handleHeaderMouseDown}
          style={{
            padding: '7px 12px',
            backgroundColor: '#1E293B',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: isMaximized ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: 'none',
            borderBottom: '1px solid #334155',
            flexShrink: 0,
          }}
          title={isMaximized ? undefined : 'Click and drag anywhere on this header to reposition the window'}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PenTool size={13} color="#38BDF8" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#F8FAFC' }}>
              {problem?.title ? `${problem.title} · Whiteboard` : 'Scratchpad Whiteboard'}
            </span>
            {!isMaximized && (
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  padding: '1px 5px',
                  borderRadius: '3px',
                  backgroundColor: '#334155',
                  color: '#94A3B8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                }}
              >
                <Move size={10} /> Drag
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {/* Dock Back Button */}
            <button
              type="button"
              onClick={() => setFloating(false)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                borderRadius: '4px',
                backgroundColor: '#334155',
                border: '1px solid #475569',
                color: '#E2E8F0',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              title="Dock whiteboard back into left tab"
            >
              <Minimize2 size={11} />
              <span>Dock</span>
            </button>

            {/* Maximize Toggle */}
            <button
              type="button"
              onClick={handleToggleMaximize}
              style={{
                padding: '4px',
                borderRadius: '4px',
                backgroundColor: 'transparent',
                border: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title={isMaximized ? 'Restore window size' : 'Maximize window'}
            >
              {isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
        </div>
      )}

      {/* Sleek Minimalist Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          borderBottom: '1px solid #E3E1DE',
          backgroundColor: '#FFFFFF',
          flexWrap: 'wrap',
          gap: '8px',
          flexShrink: 0,
        }}
      >
        {/* Tool Selector: Pen, Highlighter, Eraser, Pan */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => setActiveTool('pen')}
            title="Pen (P) - Write with touchpad or stylus"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 9px',
              fontSize: '11.5px',
              fontWeight: 600,
              borderRadius: '5px',
              border: activeTool === 'pen' ? '1px solid #000000' : '1px solid #E3E1DE',
              backgroundColor: activeTool === 'pen' ? '#000000' : '#FFFFFF',
              color: activeTool === 'pen' ? '#FFFFFF' : '#4A4845',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <PenTool size={12} />
            <span>Pen</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('highlighter')}
            title="Highlighter"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 9px',
              fontSize: '11.5px',
              fontWeight: 600,
              borderRadius: '5px',
              border: activeTool === 'highlighter' ? '1px solid #000000' : '1px solid #E3E1DE',
              backgroundColor: activeTool === 'highlighter' ? '#000000' : '#FFFFFF',
              color: activeTool === 'highlighter' ? '#FFFFFF' : '#4A4845',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <Highlighter size={12} />
            <span>Highlighter</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('eraser')}
            title="Eraser (E) - Area brush or stroke delete"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 9px',
              fontSize: '11.5px',
              fontWeight: 600,
              borderRadius: '5px',
              border: activeTool === 'eraser' ? '1px solid #000000' : '1px solid #E3E1DE',
              backgroundColor: activeTool === 'eraser' ? '#000000' : '#FFFFFF',
              color: activeTool === 'eraser' ? '#FFFFFF' : '#4A4845',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <Eraser size={12} />
            <span>Eraser</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTool('pan')}
            title="Hand / Pan (H) - Drag to navigate (or use touchpad 2-finger scroll / Space+drag)"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 9px',
              fontSize: '11.5px',
              fontWeight: 600,
              borderRadius: '5px',
              border: activeTool === 'pan' ? '1px solid #000000' : '1px solid #E3E1DE',
              backgroundColor: activeTool === 'pan' ? '#000000' : '#FFFFFF',
              color: activeTool === 'pan' ? '#FFFFFF' : '#4A4845',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <Hand size={12} />
            <span>Pan</span>
          </button>
        </div>

        {/* Dynamic Center Options: Pen/Highlighter vs Eraser vs Pan */}
        {activeTool === 'pan' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#64748B' }}>
            <span>💡 Swipe 2 fingers on touchpad or drag to scroll infinite board</span>
          </div>
        ) : activeTool !== 'eraser' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Color Palette */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {COLORS.map((c) => {
                const isSelected = selectedColor === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setSelectedColor(c.value)}
                    title={c.label}
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '50%',
                      backgroundColor: c.value,
                      border: isSelected ? '2px solid #000000' : '1px solid #CBD5E1',
                      outline: isSelected ? '2px solid #E3E1DE' : 'none',
                      cursor: 'pointer',
                      padding: 0,
                      transition: 'transform 0.1s ease',
                      transform: isSelected ? 'scale(1.15)' : 'scale(1)',
                    }}
                  />
                );
              })}
            </div>

            {/* Stroke Width Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              {STROKE_WIDTHS.map((sw) => {
                const isSelected = strokeWidth === sw.value;
                return (
                  <button
                    key={sw.value}
                    type="button"
                    onClick={() => setStrokeWidth(sw.value)}
                    title={`${sw.label} Stroke (${sw.value}px)`}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: isSelected ? 600 : 500,
                      backgroundColor: isSelected ? '#F0EEEB' : '#FFFFFF',
                      color: isSelected ? '#000000' : '#6B6966',
                      border: isSelected ? '1px solid #D5D2CD' : '1px solid transparent',
                      cursor: 'pointer',
                    }}
                  >
                    {sw.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Eraser Mode: Area Brush vs Whole Stroke */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                backgroundColor: '#F3F2EE',
                padding: '2px',
                borderRadius: '6px',
              }}
            >
              <button
                type="button"
                onClick={() => setEraserMode('area')}
                title="Area Brush: Sweep to erase canvas space"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 8px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: eraserMode === 'area' ? 600 : 500,
                  backgroundColor: eraserMode === 'area' ? '#FFFFFF' : 'transparent',
                  color: eraserMode === 'area' ? '#000000' : '#64748B',
                  border: eraserMode === 'area' ? '1px solid #D5D2CD' : '1px solid transparent',
                  boxShadow: eraserMode === 'area' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.1s ease',
                }}
              >
                <Brush size={11} />
                <span>Area</span>
              </button>

              <button
                type="button"
                onClick={() => setEraserMode('stroke')}
                title="Stroke Delete: Tap or drag through any stroke to delete it completely"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 8px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: eraserMode === 'stroke' ? 600 : 500,
                  backgroundColor: eraserMode === 'stroke' ? '#FFFFFF' : 'transparent',
                  color: eraserMode === 'stroke' ? '#000000' : '#64748B',
                  border: eraserMode === 'stroke' ? '1px solid #D5D2CD' : '1px solid transparent',
                  boxShadow: eraserMode === 'stroke' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.1s ease',
                }}
              >
                <Scissors size={11} />
                <span>Stroke</span>
              </button>
            </div>

            {/* Configurable Eraser Size Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
              <span style={{ fontSize: '11px', color: '#8C8984', marginRight: '2px', fontWeight: 500 }}>
                Size:
              </span>
              {ERASER_SIZES.map((es) => {
                const isSelected = eraserSize === es.value;
                return (
                  <button
                    key={es.value}
                    type="button"
                    onClick={() => setEraserSize(es.value)}
                    title={es.desc}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: isSelected ? 600 : 500,
                      backgroundColor: isSelected ? '#191919' : '#FFFFFF',
                      color: isSelected ? '#FFFFFF' : '#4A4845',
                      border: isSelected ? '1px solid #191919' : '1px solid #E3E1DE',
                      cursor: 'pointer',
                      transition: 'all 0.1s ease',
                    }}
                  >
                    {es.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* History & Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            style={{
              padding: '4px 6px',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: !canUndo ? '#CBD5E1' : '#4A4845',
              cursor: !canUndo ? 'not-allowed' : 'pointer',
            }}
          >
            <RotateCcw size={12} />
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            style={{
              padding: '4px 6px',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: !canRedo ? '#CBD5E1' : '#4A4845',
              cursor: !canRedo ? 'not-allowed' : 'pointer',
            }}
          >
            <RotateCw size={12} />
          </button>

          <button
            type="button"
            onClick={handleClearAll}
            disabled={strokes.length === 0}
            title="Clear entire whiteboard"
            style={{
              padding: '4px 6px',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: strokes.length === 0 ? '#CBD5E1' : '#B91C1C',
              cursor: strokes.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            <Trash2 size={12} />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Download Notes as full-canvas PNG image"
            style={{
              padding: '4px 6px',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: '#4A4845',
              cursor: 'pointer',
            }}
          >
            <Download size={12} />
          </button>

          {/* Problem Illustrations Shortcut */}
          {onOpenIllustrations && (
            <button
              type="button"
              onClick={onOpenIllustrations}
              title="View & manage problem illustrations / diagrams"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 7px',
                borderRadius: '4px',
                border: '1px solid #E3E1DE',
                backgroundColor: '#FFFFFF',
                color: '#4A4845',
                cursor: 'pointer',
                fontSize: '11px',
                fontWeight: 500,
                transition: 'all 0.15s ease',
              }}
            >
              <ImageIcon size={12} color="#4A4845" />
              <span>Diagrams</span>
            </button>
          )}

          {/* Pop Out / Dock Toggle Button */}
          <button
            type="button"
            onClick={() => setFloating(!floating)}
            title={floating ? 'Dock whiteboard into panel' : 'Pop out whiteboard into floating draggable companion window'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 8px',
              borderRadius: '4px',
              border: '1px solid',
              borderColor: floating ? '#3B82F6' : '#E3E1DE',
              backgroundColor: floating ? '#EFF6FF' : '#FFFFFF',
              color: floating ? '#1D4ED8' : '#4A4845',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 600,
              transition: 'all 0.15s ease',
            }}
          >
            {floating ? <Minimize2 size={12} /> : <ExternalLink size={12} />}
            <span>{floating ? 'Dock' : 'Pop out'}</span>
          </button>

          {/* Cloud Sync Status Icon (Fixed 24x24 size, zero layout shift) */}
          <div
            title={
              saveStatus === 'saving'
                ? 'Saving notes to database...'
                : saveStatus === 'error'
                ? 'Cloud save failed (saved locally)'
                : 'All notes saved to database'
            }
            style={{
              width: '24px',
              minWidth: '24px',
              maxWidth: '24px',
              height: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '5px',
              backgroundColor:
                saveStatus === 'saving'
                  ? '#FFFBEB'
                  : saveStatus === 'error'
                  ? '#FEF2F2'
                  : '#F0FDF4',
              border:
                saveStatus === 'saving'
                  ? '1px solid #FDE68A'
                  : saveStatus === 'error'
                  ? '1px solid #FECACA'
                  : '1px solid #BBF7D0',
              marginLeft: '2px',
              flexShrink: 0,
              transition: 'background-color 0.15s ease, border-color 0.15s ease',
            }}
          >
            {saveStatus === 'saving' ? (
              <Loader2 size={12} className="animate-spin" color="#D97706" />
            ) : saveStatus === 'error' ? (
              <AlertCircle size={12} color="#B91C1C" />
            ) : (
              <CheckCircle2 size={12} color="#15803D" />
            )}
          </div>
        </div>
      </div>

      {/* Discovery banner if other problems have notes but current problem has none */}
      {strokes.length === 0 && otherNotes.length > 0 && (
        <div
          style={{
            padding: '4px 12px',
            backgroundColor: '#F8FAFC',
            borderBottom: '1px solid #E2E8F0',
            fontSize: '11px',
            color: '#475569',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <FileEdit size={12} color="#2563EB" />
            <span>
              You have whiteboard notes saved on {otherNotes.length} other problem{otherNotes.length > 1 ? 's' : ''}.
            </span>
          </div>
          {onSelectProblem && otherNotes[0] && (
            <button
              type="button"
              onClick={() => onSelectProblem(otherNotes[0].problemId)}
              style={{
                background: 'none',
                border: 'none',
                color: '#2563EB',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: '11px',
                textDecoration: 'underline',
                padding: 0,
              }}
            >
              Open Recent Notes
            </button>
          )}
        </div>
      )}

      {/* Dual-Canvas Drawing Area (Zero Lag 120fps) */}
      <div
        ref={containerRef}
        onPointerEnter={() => {
          if (cursorIndicatorRef.current && activeTool === 'eraser') {
            cursorIndicatorRef.current.style.display = 'flex';
          }
        }}
        onPointerLeave={() => {
          if (cursorIndicatorRef.current) {
            cursorIndicatorRef.current.style.display = 'none';
          }
        }}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          position: 'relative',
          overflow: 'hidden',
          cursor: canvasCursor,
          touchAction: 'none',
        }}
      >
        {/* Layer 1: Base static canvas (dot grid + finalized strokes) */}
        <canvas
          ref={baseCanvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            display: 'block',
            pointerEvents: 'none',
          }}
        />

        {/* Layer 2: Live overlay canvas (captures pointer events & renders active stroke instantly) */}
        <canvas
          ref={liveCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            display: 'block',
            touchAction: 'none',
          }}
        />

        {/* Interactive Vertical Scrollbar */}
        <div
          onClick={handleScrollbarTrackClick}
          title="Drag to scroll whiteboard vertically"
          style={{
            position: 'absolute',
            top: '12px',
            right: '4px',
            width: '6px',
            height: `${trackHeight}px`,
            backgroundColor: 'rgba(0, 0, 0, 0.04)',
            borderRadius: '3px',
            cursor: 'pointer',
            zIndex: 15,
            transition: 'background-color 0.15s ease',
          }}
        >
          <div
            onPointerDown={handleScrollbarThumbPointerDown}
            onPointerMove={handleScrollbarThumbPointerMove}
            onPointerUp={handleScrollbarThumbPointerUp}
            onPointerCancel={handleScrollbarThumbPointerUp}
            style={{
              position: 'absolute',
              top: `${thumbTop}px`,
              left: 0,
              width: '100%',
              height: `${thumbHeight}px`,
              backgroundColor: isDraggingScrollbar ? '#475569' : '#94A3B8',
              borderRadius: '3px',
              cursor: 'grab',
              transition: isDraggingScrollbar ? 'none' : 'top 0.04s ease',
            }}
          />
        </div>

        {/* Dynamic Hardware-Accelerated Eraser Reticle (0 React re-renders) */}
        <div
          ref={cursorIndicatorRef}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${eraserSize * zoom}px`,
            height: `${eraserSize * zoom}px`,
            borderRadius: '50%',
            border: eraserMode === 'stroke' ? '1.5px dashed #DC2626' : '1.5px solid #475569',
            backgroundColor:
              eraserMode === 'stroke' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(148, 163, 184, 0.22)',
            boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.6), inset 0 0 0 1px rgba(255, 255, 255, 0.3)',
            pointerEvents: 'none',
            zIndex: 30,
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            willChange: 'transform',
          }}
        >
          {/* Center reticle dot */}
          <div
            style={{
              width: '3px',
              height: '3px',
              borderRadius: '50%',
              backgroundColor: eraserMode === 'stroke' ? '#DC2626' : '#334155',
            }}
          />
        </div>

        {/* Sleek Floating Navigation & Zoom Dock (Bottom-Right) */}
        <div
          style={{
            position: 'absolute',
            bottom: '12px',
            right: '18px',
            display: 'flex',
            alignItems: 'center',
            gap: '3px',
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            backdropFilter: 'blur(8px)',
            padding: '3px 6px',
            borderRadius: '6px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
            zIndex: 20,
            fontSize: '11px',
            userSelect: 'none',
          }}
        >
          {/* Jump to Top Button */}
          <button
            type="button"
            onClick={handleScrollToTop}
            title="Scroll to top of notes"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
              padding: '3px 6px',
              borderRadius: '4px',
              border: 'none',
              backgroundColor: 'transparent',
              color: '#475569',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            <ArrowUpToLine size={12} />
            <span>Top</span>
          </button>

          <div style={{ width: '1px', height: '14px', backgroundColor: '#E2E8F0', margin: '0 2px' }} />

          {/* Zoom Out */}
          <button
            type="button"
            onClick={() => handleZoomStep(-0.15)}
            title="Zoom out"
            style={{
              padding: '3px 5px',
              borderRadius: '4px',
              border: 'none',
              backgroundColor: 'transparent',
              color: '#475569',
              cursor: 'pointer',
            }}
          >
            <ZoomOut size={12} />
          </button>

          {/* Reset Zoom */}
          <button
            type="button"
            onClick={handleResetZoom}
            title="Reset zoom to 100%"
            style={{
              padding: '3px 5px',
              borderRadius: '4px',
              border: 'none',
              backgroundColor: 'transparent',
              color: '#334155',
              fontWeight: 600,
              fontSize: '11px',
              cursor: 'pointer',
              minWidth: '38px',
              textAlign: 'center',
            }}
          >
            {Math.round(zoom * 100)}%
          </button>

          {/* Zoom In */}
          <button
            type="button"
            onClick={() => handleZoomStep(0.15)}
            title="Zoom in"
            style={{
              padding: '3px 5px',
              borderRadius: '4px',
              border: 'none',
              backgroundColor: 'transparent',
              color: '#475569',
              cursor: 'pointer',
            }}
          >
            <ZoomIn size={12} />
          </button>

          {/* Fit all notes into view */}
          {strokes.length > 0 && (
            <>
              <div style={{ width: '1px', height: '14px', backgroundColor: '#E2E8F0', margin: '0 2px' }} />
              <button
                type="button"
                onClick={handleFitAll}
                title="Fit all notes to screen"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: '3px 6px',
                  borderRadius: '4px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#475569',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                <Maximize2 size={11} />
                <span>Fit</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Resize Handles (Active only when floating and not maximized) */}
      {floating && !isMaximized && (
        <>
          {/* Right edge resize strip */}
          <div
            onMouseDown={handleResizeMouseDown('e')}
            style={{
              position: 'absolute',
              right: 0,
              top: '40px',
              bottom: '16px',
              width: '6px',
              cursor: 'ew-resize',
              zIndex: 40,
            }}
            title="Drag to resize width"
          />
          {/* Bottom edge resize strip */}
          <div
            onMouseDown={handleResizeMouseDown('s')}
            style={{
              position: 'absolute',
              left: '16px',
              right: '16px',
              bottom: 0,
              height: '6px',
              cursor: 'ns-resize',
              zIndex: 40,
            }}
            title="Drag to resize height"
          />
          {/* Bottom-right corner resize grip */}
          <div
            onMouseDown={handleResizeMouseDown('se')}
            style={{
              position: 'absolute',
              right: '2px',
              bottom: '2px',
              width: '18px',
              height: '18px',
              cursor: 'nwse-resize',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'flex-end',
              padding: '3px',
              zIndex: 50,
              opacity: 0.6,
              transition: 'opacity 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
            onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.6')}
            title="Click and drag corner to resize"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M9 1L1 9M9 5L5 9M9 9L9 9" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
        </>
      )}
    </div>
  );

  if (floating) {
    const currentLeft = isMaximized ? 10 : position.x;
    const currentTop = isMaximized ? 10 : position.y;
    const currentWidth = isMaximized ? 'calc(100vw - 20px)' : `${size.width}px`;
    const currentHeight = isMaximized ? 'calc(100vh - 20px)' : `${size.height}px`;

    const floatingWindow = (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99990,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            position: 'fixed',
            left: `${currentLeft}px`,
            top: `${currentTop}px`,
            width: currentWidth,
            height: currentHeight,
            pointerEvents: 'auto',
            backgroundColor: '#FFFFFF',
            borderRadius: isMaximized ? '0px' : '8px',
            boxShadow: isMaximized
              ? '0 10px 40px rgba(0, 0, 0, 0.45)'
              : '0 20px 50px -10px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(0, 0, 0, 0.12)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 99991,
            userSelect: isDragging ? 'none' : 'auto',
          }}
        >
          {whiteboardInner}
        </div>
      </div>
    );

    return (
      <>
        {!hidePlaceholder && (
          <div
            style={{
              height: '100%',
              minHeight: '260px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#F8FAFC',
              borderRadius: '6px',
              border: '2px dashed #CBD5E1',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                backgroundColor: '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '12px',
                color: '#2563EB',
              }}
            >
              <PenTool size={20} />
            </div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#0F172A', margin: '0 0 6px 0' }}>
              Whiteboard is Floating
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '0 0 16px 0', maxWidth: '280px', lineHeight: '1.5' }}>
              The scratchpad is floating freely on your screen so you can sketch logic right next to your code editor.
            </p>
            <button
              type="button"
              onClick={() => setFloating(false)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 14px',
                borderRadius: '5px',
                backgroundColor: '#2563EB',
                color: '#FFFFFF',
                border: 'none',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 1px 3px rgba(37, 99, 235, 0.2)',
              }}
            >
              <Minimize2 size={13} />
              <span>Dock Back Into Panel</span>
            </button>
          </div>
        )}

        {typeof document !== 'undefined' && createPortal(floatingWindow, document.body)}
      </>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: '480px',
        backgroundColor: '#FFFFFF',
        borderRadius: '6px',
        overflow: 'hidden',
      }}
    >
      {whiteboardInner}
    </div>
  );
};

export default ProblemWhiteboard;
