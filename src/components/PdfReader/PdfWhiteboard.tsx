import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  PenTool,
  Highlighter,
  Eraser,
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
  Maximize2,
  Minimize2,
  Moon,
  Sun,
  FileText,
  Sparkles,
  Move,
  ExternalLink,
  X,
} from 'lucide-react';
import api, { WhiteboardDto } from '../../services/api';
import { safeStorageSet } from '../../utils/safeStorage';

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
  isNightMode?: boolean;
}

interface PdfWhiteboardProps {
  documentId: string;
  documentTitle?: string;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
  isFloating?: boolean;
  onToggleFloating?: () => void;
  hidePlaceholder?: boolean;
}

const LIGHT_COLORS = [
  { label: 'Charcoal', value: '#191919' },
  { label: 'Royal Blue', value: '#2563EB' },
  { label: 'Forest Green', value: '#16A34A' },
  { label: 'Crimson', value: '#DC2626' },
  { label: 'Purple', value: '#9333EA' },
  { label: 'Amber', value: '#D97706' },
];

const NIGHT_COLORS = [
  { label: 'White', value: '#F8FAFC' },
  { label: 'Electric Blue', value: '#60A5FA' },
  { label: 'Mint Green', value: '#4ADE80' },
  { label: 'Pastel Red', value: '#F87171' },
  { label: 'Neon Violet', value: '#C084FC' },
  { label: 'Warm Amber', value: '#FBBF24' },
];

const STROKE_WIDTHS = [
  { label: 'Fine', value: 2 },
  { label: 'Medium', value: 4 },
  { label: 'Bold', value: 8 },
];

const ERASER_SIZES = [
  { label: '16px', value: 16 },
  { label: '36px', value: 36 },
  { label: '72px', value: 72 },
  { label: '140px', value: 140 },
];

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
  if (lenSq === 0) return Math.hypot(px - x1, py - y1) <= radius;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY) <= radius;
}

function doesStrokeIntersectCircle(stroke: Stroke, cx: number, cy: number, radius: number): boolean {
  if (!stroke.points || stroke.points.length === 0) return false;
  const strokeEffectiveWidth = stroke.isEraser
    ? stroke.width * 2
    : stroke.isHighlighter
    ? stroke.width * 2.5
    : stroke.width;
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

export const PdfWhiteboard: React.FC<PdfWhiteboardProps> = ({
  documentId,
  documentTitle,
  isSplitView,
  onToggleSplitView,
  isFloating: isFloatingProp,
  onToggleFloating,
  hidePlaceholder = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorIndicatorRef = useRef<HTMLDivElement>(null);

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

  // Night Mode state (defaults to dark for comfortable reading/sketching)
  const [isNightMode, setIsNightMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const stored = localStorage.getItem('pdf_whiteboard_night_mode');
    return stored !== null ? stored === 'true' : true;
  });

  // Tools state
  const [activeTool, setActiveTool] = useState<'pen' | 'highlighter' | 'eraser' | 'pan'>('pen');
  const [eraserMode, setEraserMode] = useState<'area' | 'stroke'>('area');
  const [eraserSize, setEraserSize] = useState<number>(48);
  const [selectedColor, setSelectedColor] = useState<string>(isNightMode ? '#F8FAFC' : '#191919');
  const [strokeWidth, setStrokeWidth] = useState<number>(2);

  // Infinite Canvas Pan & Zoom
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1.0);
  const zoomRef = useRef<number>(1.0);

  // Gestures
  const isPanningRef = useRef<boolean>(false);
  const panStartPointerRef = useRef<{ x: number; y: number } | null>(null);
  const panStartOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const isSpacePressedRef = useRef<boolean>(false);

  // Strokes state
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const strokesRef = useRef<Stroke[]>([]);

  // History stack
  const undoStackRef = useRef<Stroke[][]>([]);
  const redoStackRef = useRef<Stroke[][]>([]);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);

  // Drawing state
  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const gestureStartStrokesRef = useRef<Stroke[] | null>(null);
  const hasErasedInGestureRef = useRef<boolean>(false);
  const lastPointerPosRef = useRef<StrokePoint | null>(null);

  // Cloud sync
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const getStorageKey = useCallback(() => {
    return `pdf_whiteboard_${documentId}`;
  }, [documentId]);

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

  // Redraw static base canvas
  const redrawBaseCanvas = useCallback(
    (explicitStrokes?: Stroke[]) => {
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

      // 1. Background Fill
      ctx.fillStyle = isNightMode ? '#141416' : '#FFFFFF';
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      const currentPan = panRef.current;
      const currentZoom = zoomRef.current;

      // 2. Modulo Dot Grid
      const baseGridSize = 24;
      const scaledGrid = baseGridSize * currentZoom;
      ctx.fillStyle = isNightMode ? '#2B2B30' : '#E2E0DC';

      const startX = ((currentPan.x % scaledGrid) + scaledGrid) % scaledGrid;
      const startY = ((currentPan.y % scaledGrid) + scaledGrid) % scaledGrid;
      const dotRadius = Math.max(0.75, Math.min(1.5, 1.0 * currentZoom));

      for (let x = startX; x < cssWidth; x += scaledGrid) {
        for (let y = startY; y < cssHeight; y += scaledGrid) {
          ctx.beginPath();
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Render Committed Strokes in World Coordinates
      const toRender = explicitStrokes !== undefined ? explicitStrokes : strokesRef.current;
      if (!toRender || toRender.length === 0) return;

      ctx.save();
      ctx.translate(currentPan.x, currentPan.y);
      ctx.scale(currentZoom, currentZoom);

      for (const stroke of toRender) {
        if (!stroke.points || stroke.points.length === 0) continue;

        ctx.beginPath();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        let strokeColor = stroke.color;
        // Invert default black/white strokes when toggling night mode
        if (isNightMode && (strokeColor === '#191919' || strokeColor === '#000000')) {
          strokeColor = '#F8FAFC';
        } else if (!isNightMode && (strokeColor === '#F8FAFC' || strokeColor === '#FFFFFF')) {
          strokeColor = '#191919';
        }

        if (stroke.isHighlighter) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = stroke.width * 2.8;
          ctx.globalAlpha = 0.35;
        } else {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = stroke.width;
          ctx.globalAlpha = 1.0;
        }

        if (stroke.points.length === 1) {
          ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
          for (let i = 1; i < stroke.points.length; i++) {
            const p1 = stroke.points[i - 1];
            const p2 = stroke.points[i];
            const midX = (p1.x + p2.x) / 2;
            const midY = (p1.y + p2.y) / 2;
            ctx.quadraticCurveTo(p1.x, p1.y, midX, midY);
          }
          const last = stroke.points[stroke.points.length - 1];
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
      }

      ctx.restore();
    },
    [isNightMode]
  );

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

    const onWinResize = () => resize();
    window.addEventListener('resize', onWinResize);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onWinResize);
    };
  }, [redrawBaseCanvas, floating, isMaximized, size]);

  // Redraw when night mode toggles
  useEffect(() => {
    redrawBaseCanvas();
  }, [isNightMode, redrawBaseCanvas]);

  // Synchronize with database and Backblaze B2
  const persistWhiteboard = useCallback(
    (strokesToSave: Stroke[]) => {
      setSaveStatus('saving');
      const payload: WhiteboardStoragePayload = {
        strokes: strokesToSave,
        pan: panRef.current,
        zoom: zoomRef.current,
        isNightMode,
      };
      const json = JSON.stringify(payload);

      // Instant local persistence (capped so large whiteboards don't exhaust 5MB quota)
      safeStorageSet(getStorageKey(), json, { maxChars: 180_000 });

      // Debounced cloud persistence to DB & Backblaze B2
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(async () => {
        try {
          const res = await api.saveDocumentWhiteboard(documentId, json);
          setSaveStatus(res ? 'saved' : 'error');
        } catch {
          setSaveStatus('error');
        }
      }, 500);
    },
    [documentId, getStorageKey, isNightMode]
  );

  // Load saved whiteboard notes (Local -> Database -> Backblaze B2 Cloud)
  useEffect(() => {
    let isMounted = true;

    // 1. Instant local render
    const local = localStorage.getItem(getStorageKey());
    if (local) {
      try {
        const parsed = JSON.parse(local);
        const loadedStrokes = Array.isArray(parsed) ? parsed : parsed.strokes || [];
        strokesRef.current = loadedStrokes;
        setStrokes(loadedStrokes);
        if (parsed.pan) {
          panRef.current = parsed.pan;
          setPan(parsed.pan);
        }
        if (parsed.zoom) {
          zoomRef.current = parsed.zoom;
          setZoom(parsed.zoom);
        }
        redrawBaseCanvas(loadedStrokes);
      } catch {}
    }

    // 2. Authoritative cloud fetch from backend (restores across incognito / new sessions)
    api
      .getDocumentWhiteboard(documentId)
      .then((dto: WhiteboardDto | null) => {
        if (!isMounted || !dto || !dto.data) return;
        try {
          const parsed = JSON.parse(dto.data);
          const cloudStrokes = Array.isArray(parsed) ? parsed : parsed.strokes || [];
          strokesRef.current = cloudStrokes;
          setStrokes(cloudStrokes);
          if (parsed.pan) {
            panRef.current = parsed.pan;
            setPan(parsed.pan);
          }
          if (parsed.zoom) {
            zoomRef.current = parsed.zoom;
            setZoom(parsed.zoom);
          }
          redrawBaseCanvas(cloudStrokes);
          setSaveStatus('saved');
        } catch {}
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [documentId, getStorageKey, redrawBaseCanvas]);

  // Coordinate conversion: Viewport -> World
  const screenToWorld = useCallback((screenX: number, screenY: number): StrokePoint => {
    return {
      x: (screenX - panRef.current.x) / zoomRef.current,
      y: (screenY - panRef.current.y) / zoomRef.current,
    };
  }, []);

  // Eraser collision execution
  const executeAreaEraser = useCallback(
    (worldPoint: StrokePoint) => {
      const radiusInWorld = eraserSize / (2 * zoomRef.current);
      const current = strokesRef.current;
      const surviving = current.filter(
        (s) => !doesStrokeIntersectCircle(s, worldPoint.x, worldPoint.y, radiusInWorld)
      );

      if (surviving.length !== current.length) {
        hasErasedInGestureRef.current = true;
        strokesRef.current = surviving;
        setStrokes(surviving);
        redrawBaseCanvas(surviving);
      }
    },
    [eraserSize, redrawBaseCanvas]
  );

  // Pointer Down
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    // Pan with Hand tool, Middle mouse, or Spacebar
    if (activeTool === 'pan' || e.button === 1 || isSpacePressedRef.current) {
      isPanningRef.current = true;
      panStartPointerRef.current = { x: e.clientX, y: e.clientY };
      panStartOffsetRef.current = { ...panRef.current };
      return;
    }

    if (e.button !== 0) return;

    const worldPoint = screenToWorld(screenX, screenY);
    gestureStartStrokesRef.current = [...strokesRef.current];
    hasErasedInGestureRef.current = false;
    isDrawingRef.current = true;
    lastPointerPosRef.current = worldPoint;

    if (activeTool === 'eraser') {
      executeAreaEraser(worldPoint);
      return;
    }

    // New Stroke
    const newStroke: Stroke = {
      points: [worldPoint],
      color: selectedColor,
      width: strokeWidth,
      isHighlighter: activeTool === 'highlighter',
    };
    currentStrokeRef.current = newStroke;

    // Draw initial dot on Live Canvas
    const liveCanvas = liveCanvasRef.current;
    if (liveCanvas) {
      const ctx = liveCanvas.getContext('2d');
      if (ctx) {
        const dpr = window.devicePixelRatio || 1;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        ctx.translate(panRef.current.x, panRef.current.y);
        ctx.scale(zoomRef.current, zoomRef.current);

        ctx.fillStyle = selectedColor;
        ctx.globalAlpha = activeTool === 'highlighter' ? 0.35 : 1.0;
        ctx.beginPath();
        ctx.arc(worldPoint.x, worldPoint.y, (newStroke.width * (activeTool === 'highlighter' ? 2.8 : 1)) / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };

  // Pointer Move (Incremental 120fps live rendering)
  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    // Update custom eraser/cursor indicator
    const cursor = cursorIndicatorRef.current;
    if (cursor) {
      cursor.style.transform = `translate3d(${screenX}px, ${screenY}px, 0)`;
    }

    // Handle Active Pan
    if (isPanningRef.current && panStartPointerRef.current && panStartOffsetRef.current) {
      const dx = e.clientX - panStartPointerRef.current.x;
      const dy = e.clientY - panStartPointerRef.current.y;
      const newPan = {
        x: panStartOffsetRef.current.x + dx,
        y: panStartOffsetRef.current.y + dy,
      };
      panRef.current = newPan;
      setPan(newPan);
      redrawBaseCanvas();
      return;
    }

    if (!isDrawingRef.current) return;

    const worldPoint = screenToWorld(screenX, screenY);

    if (activeTool === 'eraser') {
      executeAreaEraser(worldPoint);
      return;
    }

    const stroke = currentStrokeRef.current;
    if (!stroke) return;

    stroke.points.push(worldPoint);

    // Incremental draw on Live Canvas
    const liveCanvas = liveCanvasRef.current;
    if (liveCanvas && stroke.points.length >= 2) {
      const ctx = liveCanvas.getContext('2d');
      if (ctx) {
        const dpr = window.devicePixelRatio || 1;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        ctx.translate(panRef.current.x, panRef.current.y);
        ctx.scale(zoomRef.current, zoomRef.current);

        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width * (stroke.isHighlighter ? 2.8 : 1);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = stroke.isHighlighter ? 0.35 : 1.0;

        const p1 = stroke.points[stroke.points.length - 2];
        const p2 = stroke.points[stroke.points.length - 1];

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  // Pointer Up / Leave
  const handlePointerUp = () => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      persistWhiteboard(strokesRef.current);
      return;
    }

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    // Clear live canvas
    const liveCanvas = liveCanvasRef.current;
    if (liveCanvas) {
      const ctx = liveCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
      }
    }

    if (activeTool === 'eraser') {
      if (hasErasedInGestureRef.current && gestureStartStrokesRef.current) {
        pushUndoState(gestureStartStrokesRef.current);
        persistWhiteboard(strokesRef.current);
      }
      return;
    }

    const stroke = currentStrokeRef.current;
    if (stroke && stroke.points.length > 0) {
      if (gestureStartStrokesRef.current) {
        pushUndoState(gestureStartStrokesRef.current);
      }
      const updated = [...strokesRef.current, stroke];
      strokesRef.current = updated;
      setStrokes(updated);
      redrawBaseCanvas(updated);
      persistWhiteboard(updated);
      currentStrokeRef.current = null;
    }
  };

  // Undo / Redo
  const handleUndo = () => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current.pop()!;
    redoStackRef.current.push([...strokesRef.current]);
    strokesRef.current = prev;
    setStrokes(prev);
    updateHistoryState();
    redrawBaseCanvas(prev);
    persistWhiteboard(prev);
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push([...strokesRef.current]);
    strokesRef.current = next;
    setStrokes(next);
    updateHistoryState();
    redrawBaseCanvas(next);
    persistWhiteboard(next);
  };

  // Clear Canvas
  const handleClear = () => {
    if (strokesRef.current.length === 0) return;
    if (window.confirm('Clear all drawings and notes for this PDF whiteboard?')) {
      pushUndoState([...strokesRef.current]);
      strokesRef.current = [];
      setStrokes([]);
      redrawBaseCanvas([]);
      persistWhiteboard([]);
    }
  };

  // Zoom Helpers
  const handleZoomIn = () => {
    const next = Math.min(2.5, Math.round((zoomRef.current + 0.15) * 100) / 100);
    zoomRef.current = next;
    setZoom(next);
    redrawBaseCanvas();
  };

  const handleZoomOut = () => {
    const next = Math.max(0.4, Math.round((zoomRef.current - 0.15) * 100) / 100);
    zoomRef.current = next;
    setZoom(next);
    redrawBaseCanvas();
  };

  const handleResetView = () => {
    panRef.current = { x: 0, y: 0 };
    zoomRef.current = 1.0;
    setPan({ x: 0, y: 0 });
    setZoom(1.0);
    redrawBaseCanvas();
  };

  // Night Mode Toggle
  const toggleNightMode = () => {
    const next = !isNightMode;
    setIsNightMode(next);
    setSelectedColor(next ? '#F8FAFC' : '#191919');
    try {
      localStorage.setItem('pdf_whiteboard_night_mode', String(next));
    } catch {}
  };

  // Download snapshot as PNG
  const handleDownloadSnapshot = () => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    try {
      const link = document.createElement('a');
      link.download = `${documentTitle || 'document'}_whiteboard_notes.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch {}
  };

  const activeColors = isNightMode ? NIGHT_COLORS : LIGHT_COLORS;

  const whiteboardInner = (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: isNightMode ? '#141416' : '#FFFFFF',
        borderRadius: floating ? (isMaximized ? '0px' : '8px') : '0px',
        position: 'relative',
        overflow: 'hidden',
        userSelect: 'none',
        fontFamily: 'var(--font-sans, "Inter", sans-serif)',
      }}
    >
      {/* If floating, Draggable Title Header */}
      {floating && (
        <div
          onMouseDown={handleHeaderMouseDown}
          style={{
            padding: '7px 12px',
            backgroundColor: isNightMode ? '#18181B' : '#1E293B',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: isMaximized ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: 'none',
            borderBottom: isNightMode ? '1px solid #27272A' : '1px solid #334155',
            flexShrink: 0,
          }}
          title={isMaximized ? undefined : 'Click and drag anywhere on this header to reposition the window'}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PenTool size={13} color="#38BDF8" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#F8FAFC' }}>
              {documentTitle ? `${documentTitle} · Whiteboard` : 'PDF Study Whiteboard'}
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
              title="Dock whiteboard back into panel"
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

      {/* 1. TOP WHITEBOARD TOOLBAR */}
      <div
        style={{
          height: '46px',
          padding: '0 14px',
          backgroundColor: isNightMode ? '#1A1A1E' : '#FFFFFF',
          borderBottom: '1px solid',
          borderColor: isNightMode ? '#2B2B30' : '#E3E1DE',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          gap: '10px',
          zIndex: 10,
          boxShadow: isNightMode ? '0 1px 4px rgba(0,0,0,0.4)' : '0 1px 3px rgba(0,0,0,0.04)',
        }}
      >
        {/* Left: Tools Selection (Pen, Highlighter, Eraser, Pan) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {/* Pen */}
          <button
            type="button"
            onClick={() => setActiveTool('pen')}
            style={{
              padding: '6px 10px',
              backgroundColor: activeTool === 'pen' ? (isNightMode ? '#27272A' : '#F0EEEB') : 'transparent',
              border: '1px solid',
              borderColor: activeTool === 'pen' ? (isNightMode ? '#52525B' : '#191919') : 'transparent',
              borderRadius: '4px',
              color: isNightMode ? '#FFFFFF' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11px',
              fontWeight: 600,
            }}
            title="Pen (P)"
          >
            <PenTool size={13} color={activeTool === 'pen' ? selectedColor : (isNightMode ? '#A1A1AA' : '#6B6966')} />
            <span>Pen</span>
          </button>

          {/* Highlighter */}
          <button
            type="button"
            onClick={() => setActiveTool('highlighter')}
            style={{
              padding: '6px 10px',
              backgroundColor: activeTool === 'highlighter' ? (isNightMode ? '#27272A' : '#F0EEEB') : 'transparent',
              border: '1px solid',
              borderColor: activeTool === 'highlighter' ? (isNightMode ? '#52525B' : '#191919') : 'transparent',
              borderRadius: '4px',
              color: isNightMode ? '#FFFFFF' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11px',
              fontWeight: 600,
            }}
            title="Highlighter (H)"
          >
            <Highlighter size={13} color="#EAB308" />
            <span>Highlighter</span>
          </button>

          {/* Eraser */}
          <button
            type="button"
            onClick={() => setActiveTool('eraser')}
            style={{
              padding: '6px 10px',
              backgroundColor: activeTool === 'eraser' ? (isNightMode ? '#27272A' : '#F0EEEB') : 'transparent',
              border: '1px solid',
              borderColor: activeTool === 'eraser' ? (isNightMode ? '#52525B' : '#191919') : 'transparent',
              borderRadius: '4px',
              color: isNightMode ? '#FFFFFF' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11px',
              fontWeight: 600,
            }}
            title="Area Eraser (E)"
          >
            <Eraser size={13} color={activeTool === 'eraser' ? '#DC2626' : (isNightMode ? '#A1A1AA' : '#6B6966')} />
            <span>Eraser</span>
          </button>

          {/* Pan / Hand tool */}
          <button
            type="button"
            onClick={() => setActiveTool('pan')}
            style={{
              padding: '6px 8px',
              backgroundColor: activeTool === 'pan' ? (isNightMode ? '#27272A' : '#F0EEEB') : 'transparent',
              border: '1px solid',
              borderColor: activeTool === 'pan' ? (isNightMode ? '#52525B' : '#191919') : 'transparent',
              borderRadius: '4px',
              color: isNightMode ? '#FFFFFF' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Pan / Hand tool (Space + Drag)"
          >
            <Hand size={13} color={isNightMode ? '#A1A1AA' : '#6B6966'} />
          </button>

          {/* Divider */}
          <div style={{ width: '1px', height: '18px', backgroundColor: isNightMode ? '#2B2B30' : '#E3E1DE', margin: '0 4px' }} />

          {/* Color Palette */}
          {activeTool !== 'eraser' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              {activeColors.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setSelectedColor(c.value)}
                  style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '50%',
                    backgroundColor: c.value,
                    border: selectedColor === c.value ? '2px solid #3B82F6' : '1px solid rgba(0,0,0,0.15)',
                    cursor: 'pointer',
                    outline: 'none',
                    transform: selectedColor === c.value ? 'scale(1.2)' : 'scale(1)',
                    transition: 'transform 0.15s ease',
                  }}
                  title={c.label}
                />
              ))}
            </div>
          )}

          {/* Eraser Size Selector */}
          {activeTool === 'eraser' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
              {ERASER_SIZES.map((sz) => (
                <button
                  key={sz.value}
                  type="button"
                  onClick={() => setEraserSize(sz.value)}
                  style={{
                    padding: '2px 6px',
                    fontSize: '10px',
                    fontWeight: 600,
                    borderRadius: '3px',
                    backgroundColor: eraserSize === sz.value ? (isNightMode ? '#3F3F46' : '#EAE7E3') : 'transparent',
                    color: isNightMode ? '#FFFFFF' : '#191919',
                    border: '1px solid',
                    borderColor: eraserSize === sz.value ? (isNightMode ? '#71717A' : '#191919') : 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Center: Stroke Width & Zoom */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {activeTool !== 'eraser' && (
            <div
              style={{
                display: 'flex',
                backgroundColor: isNightMode ? '#242428' : '#F7F6F5',
                padding: '2px',
                borderRadius: '4px',
                border: '1px solid',
                borderColor: isNightMode ? '#2F2F35' : '#E3E1DE',
              }}
            >
              {STROKE_WIDTHS.map((sw) => (
                <button
                  key={sw.value}
                  type="button"
                  onClick={() => setStrokeWidth(sw.value)}
                  style={{
                    padding: '2px 7px',
                    fontSize: '10px',
                    fontWeight: 600,
                    backgroundColor: strokeWidth === sw.value ? (isNightMode ? '#3F3F46' : '#FFFFFF') : 'transparent',
                    color: strokeWidth === sw.value ? (isNightMode ? '#FFFFFF' : '#000000') : (isNightMode ? '#A1A1AA' : '#6B6966'),
                    border: 'none',
                    borderRadius: '3px',
                    cursor: 'pointer',
                  }}
                >
                  {sw.label}
                </button>
              ))}
            </div>
          )}

          {/* Zoom Out */}
          <button
            type="button"
            onClick={handleZoomOut}
            style={{
              padding: '4px',
              backgroundColor: 'transparent',
              border: 'none',
              color: isNightMode ? '#A1A1AA' : '#6B6966',
              cursor: 'pointer',
            }}
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>
          <span style={{ fontSize: '11px', fontWeight: 600, color: isNightMode ? '#D4D4D8' : '#191919', minWidth: '34px', textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          {/* Zoom In */}
          <button
            type="button"
            onClick={handleZoomIn}
            style={{
              padding: '4px',
              backgroundColor: 'transparent',
              border: 'none',
              color: isNightMode ? '#A1A1AA' : '#6B6966',
              cursor: 'pointer',
            }}
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>
        </div>

        {/* Right Actions: Night Mode Toggle, Undo, Redo, Clear, Save Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {/* Night Mode Toggle - Icon only to save maximum horizontal space */}
          <button
            type="button"
            onClick={toggleNightMode}
            style={{
              width: '26px',
              height: '26px',
              padding: 0,
              backgroundColor: isNightMode ? '#27272A' : '#F7F6F5',
              border: '1px solid',
              borderColor: isNightMode ? '#3F3F46' : '#E3E1DE',
              borderRadius: '4px',
              color: isNightMode ? '#FBBF24' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
              flexShrink: 0,
            }}
            title={isNightMode ? 'Switch to Light Mode' : 'Switch to Night Mode (Eye Care)'}
          >
            {isNightMode ? <Sun size={13} /> : <Moon size={13} />}
          </button>

          {/* Undo */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            style={{
              padding: '5px',
              backgroundColor: 'transparent',
              border: 'none',
              color: isNightMode ? '#D4D4D8' : '#191919',
              cursor: canUndo ? 'pointer' : 'default',
              opacity: canUndo ? 1 : 0.35,
            }}
            title="Undo (Ctrl+Z)"
          >
            <RotateCcw size={14} />
          </button>

          {/* Redo */}
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            style={{
              padding: '5px',
              backgroundColor: 'transparent',
              border: 'none',
              color: isNightMode ? '#D4D4D8' : '#191919',
              cursor: canRedo ? 'pointer' : 'default',
              opacity: canRedo ? 1 : 0.35,
            }}
            title="Redo (Ctrl+Y)"
          >
            <RotateCw size={14} />
          </button>

          {/* Clear */}
          <button
            type="button"
            onClick={handleClear}
            style={{
              padding: '5px',
              backgroundColor: 'transparent',
              border: 'none',
              color: '#DC2626',
              cursor: 'pointer',
            }}
            title="Clear whiteboard"
          >
            <Trash2 size={14} />
          </button>

          {/* Download Snapshot */}
          <button
            type="button"
            onClick={handleDownloadSnapshot}
            style={{
              padding: '5px',
              backgroundColor: 'transparent',
              border: 'none',
              color: isNightMode ? '#A1A1AA' : '#6B6966',
              cursor: 'pointer',
            }}
            title="Download whiteboard image (PNG)"
          >
            <Download size={14} />
          </button>

          {/* Pop Out / Dock Toggle Button */}
          <button
            type="button"
            onClick={() => setFloating(!floating)}
            title={floating ? 'Dock whiteboard into panel' : 'Pop out whiteboard into floating draggable window'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 8px',
              borderRadius: '4px',
              border: '1px solid',
              borderColor: floating ? '#3B82F6' : (isNightMode ? '#3F3F46' : '#E3E1DE'),
              backgroundColor: floating ? (isNightMode ? '#1E3A8A' : '#EFF6FF') : (isNightMode ? '#27272A' : '#FFFFFF'),
              color: floating ? '#60A5FA' : (isNightMode ? '#E4E4E7' : '#4A4845'),
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 600,
              transition: 'all 0.15s ease',
            }}
          >
            {floating ? <Minimize2 size={12} /> : <ExternalLink size={12} />}
            <span>{floating ? 'Dock' : 'Pop out'}</span>
          </button>

          {/* Cloud Sync Status Icon - Fixed 24x24 size, zero layout shift */}
          <div
            title={
              saveStatus === 'saving'
                ? 'Syncing whiteboard strokes to B2 Cloud & database...'
                : saveStatus === 'error'
                ? 'Cloud save failed (saved in local cache)'
                : 'All whiteboard strokes safely saved to B2 Cloud'
            }
            style={{
              width: '24px',
              minWidth: '24px',
              maxWidth: '24px',
              height: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '4px',
              backgroundColor: isNightMode
                ? saveStatus === 'saving'
                  ? '#2D2817'
                  : saveStatus === 'error'
                  ? '#351B1B'
                  : '#152E20'
                : saveStatus === 'saving'
                ? '#FFFBEB'
                : saveStatus === 'error'
                ? '#FEF2F2'
                : '#F0FDF4',
              border: '1px solid',
              borderColor: isNightMode
                ? saveStatus === 'saving'
                  ? '#5B4715'
                  : saveStatus === 'error'
                  ? '#5C1D1D'
                  : '#16532E'
                : saveStatus === 'saving'
                ? '#FDE68A'
                : saveStatus === 'error'
                ? '#FECACA'
                : '#BBF7D0',
              marginLeft: '2px',
              flexShrink: 0,
              transition: 'background-color 0.15s ease, border-color 0.15s ease',
            }}
          >
            {saveStatus === 'saving' ? (
              <Loader2 size={12} className="animate-spin" color={isNightMode ? '#FBBF24' : '#D97706'} />
            ) : saveStatus === 'error' ? (
              <AlertCircle size={12} color="#DC2626" />
            ) : (
              <CheckCircle2 size={12} color="#16A34A" />
            )}
          </div>
        </div>
      </div>

      {/* 2. INFINITE DUAL-CANVAS DRAWING AREA */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          position: 'relative',
          overflow: 'hidden',
          cursor: activeTool === 'pan' ? 'grab' : activeTool === 'eraser' ? 'none' : 'crosshair',
        }}
      >
        {/* Layer 1: Base Canvas (Grid + Committed Strokes) */}
        <canvas
          ref={baseCanvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            display: 'block',
          }}
        />

        {/* Layer 2: Live Incremental Stroke Canvas (120fps) */}
        <canvas
          ref={liveCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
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

        {/* Eraser Visual Circle Cursor */}
        {activeTool === 'eraser' && (
          <div
            ref={cursorIndicatorRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${eraserSize}px`,
              height: `${eraserSize}px`,
              marginLeft: `-${eraserSize / 2}px`,
              marginTop: `-${eraserSize / 2}px`,
              borderRadius: '50%',
              border: isNightMode ? '1.5px solid #F87171' : '1.5px solid #DC2626',
              backgroundColor: isNightMode ? 'rgba(248, 113, 113, 0.15)' : 'rgba(220, 38, 38, 0.12)',
              pointerEvents: 'none',
              zIndex: 30,
              willChange: 'transform',
            }}
          />
        )}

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
                <path d="M9 1L1 9M9 5L5 9M9 9L9 9" stroke={isNightMode ? '#94A3B8' : '#64748B'} strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          </>
        )}
      </div>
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
            backgroundColor: isNightMode ? '#141416' : '#FFFFFF',
            borderRadius: isMaximized ? '0px' : '8px',
            boxShadow: isMaximized
              ? '0 10px 40px rgba(0, 0, 0, 0.5)'
              : '0 20px 50px -10px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(0, 0, 0, 0.15)',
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
              backgroundColor: isNightMode ? '#18181B' : '#F8FAFC',
              borderRadius: '6px',
              border: isNightMode ? '2px dashed #27272A' : '2px dashed #CBD5E1',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                backgroundColor: isNightMode ? '#27272A' : '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '12px',
                color: '#38BDF8',
              }}
            >
              <PenTool size={20} />
            </div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, color: isNightMode ? '#F8FAFC' : '#0F172A', margin: '0 0 6px 0' }}>
              Whiteboard is Floating
            </h3>
            <p style={{ fontSize: '12px', color: isNightMode ? '#94A3B8' : '#64748B', margin: '0 0 16px 0', maxWidth: '280px', lineHeight: '1.5' }}>
              The whiteboard is floating freely so you can sketch notes while reading the PDF side-by-side.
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
              <span>Dock Back</span>
            </button>
          </div>
        )}

        {typeof document !== 'undefined' && createPortal(floatingWindow, document.body)}
      </>
    );
  }

  return whiteboardInner;
};

export default PdfWhiteboard;
