import React, { useState, useRef, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
import api, { WhiteboardDto } from '../../services/api';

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
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorIndicatorRef = useRef<HTMLDivElement>(null);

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

  // Resize handler
  const handleResize = useCallback(() => {
    const container = containerRef.current;
    const baseCanvas = baseCanvasRef.current;
    const liveCanvas = liveCanvasRef.current;
    if (!container || !baseCanvas || !liveCanvas) return;

    const rect = container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    baseCanvas.width = rect.width * dpr;
    baseCanvas.height = rect.height * dpr;
    baseCanvas.style.width = `${rect.width}px`;
    baseCanvas.style.height = `${rect.height}px`;

    liveCanvas.width = rect.width * dpr;
    liveCanvas.height = rect.height * dpr;
    liveCanvas.style.width = `${rect.width}px`;
    liveCanvas.style.height = `${rect.height}px`;

    redrawBaseCanvas();
  }, [redrawBaseCanvas]);

  useEffect(() => {
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [handleResize]);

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

      // Instant local persistence
      try {
        localStorage.setItem(getStorageKey(), json);
      } catch {}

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

  return (
    <div
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: isNightMode ? '#141416' : '#FFFFFF',
        position: 'relative',
        overflow: 'hidden',
        userSelect: 'none',
        fontFamily: 'var(--font-sans, "Inter", sans-serif)',
      }}
    >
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
          width: '100%',
          height: '100%',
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
      </div>
    </div>
  );
};

export default PdfWhiteboard;
