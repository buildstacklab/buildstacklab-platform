import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  PenTool,
  Highlighter,
  Eraser,
  RotateCcw,
  RotateCw,
  Trash2,
  Download,
  CheckCircle2,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import api, { ProblemDto } from '../../services/api';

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

interface ProblemWhiteboardProps {
  problem?: ProblemDto | null;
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

export const ProblemWhiteboard: React.FC<ProblemWhiteboardProps> = ({ problem }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Drawing tools state
  const [activeTool, setActiveTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [selectedColor, setSelectedColor] = useState<string>('#191919');
  const [strokeWidth, setStrokeWidth] = useState<number>(2);

  // Strokes history & undo/redo
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const strokesRef = useRef<Stroke[]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[][]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  // Cloud sync status
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const getStorageKey = useCallback(() => {
    return `learning_whiteboard_${problem?.id || 'scratchpad'}`;
  }, [problem?.id]);

  // Redraw the entire canvas: draws finalized strokes + any in-flight active stroke
  const redrawCanvas = useCallback((explicitStrokes?: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    if (width === 0 || height === 0) return;

    // Reset transform & clear
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Apply High-DPI scale
    const dpr = window.devicePixelRatio || 1;
    ctx.scale(dpr, dpr);

    const cssWidth = width / dpr;
    const cssHeight = height / dpr;

    // 1. Draw subtle engineering dot grid
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    ctx.fillStyle = '#E2E8F0';
    const dotGap = 22;
    for (let x = dotGap; x < cssWidth; x += dotGap) {
      for (let y = dotGap; y < cssHeight; y += dotGap) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Draw all finalized strokes + active in-progress stroke
    const strokeList = explicitStrokes ?? strokesRef.current;
    const allStrokes = currentStrokeRef.current ? [...strokeList, currentStrokeRef.current] : strokeList;

    allStrokes.forEach((stroke) => {
      if (!stroke.points || stroke.points.length === 0) return;

      ctx.save();
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.isEraser) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = stroke.width * 3;
      } else if (stroke.isHighlighter) {
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width * 2.5;
        ctx.globalAlpha = 0.35;
      } else {
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width;
        ctx.globalAlpha = 1.0;
      }

      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.arc(p.x, p.y, stroke.width / 2, 0, Math.PI * 2);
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
  }, []);

  // Sync strokesRef and trigger redraw whenever strokes state changes
  useEffect(() => {
    strokesRef.current = strokes;
    redrawCanvas(strokes);
  }, [strokes, redrawCanvas]);

  // Handle ResizeObserver for responsive full-size canvas
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.max(Math.floor(rect.width), 300);
      const targetH = Math.max(Math.floor(rect.height), 400);

      if (canvas.width !== targetW * dpr || canvas.height !== targetH * dpr) {
        canvas.width = targetW * dpr;
        canvas.height = targetH * dpr;
        canvas.style.width = `${targetW}px`;
        canvas.style.height = `${targetH}px`;
        redrawCanvas();
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, [redrawCanvas]);

  // Load strokes from localStorage & DB on problem mount
  useEffect(() => {
    let isCancelled = false;
    const key = getStorageKey();

    // 1. Instant local storage load
    try {
      const local = localStorage.getItem(key);
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setStrokes(parsed);
          strokesRef.current = parsed;
          redrawCanvas(parsed);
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
          try {
            const parsed = JSON.parse(res.data);
            if (Array.isArray(parsed)) {
              setStrokes(parsed);
              strokesRef.current = parsed;
              redrawCanvas(parsed);
              try {
                localStorage.setItem(key, res.data);
              } catch {}
            }
          } catch (e) {
            console.warn('Failed to parse DB whiteboard data:', e);
          }
        })
        .catch(() => {
          // ignore
        });
    }

    return () => {
      isCancelled = true;
    };
  }, [problem?.id, getStorageKey, redrawCanvas]);

  // Debounced DB persistence whenever strokes change
  const persistStrokes = useCallback(
    (newStrokes: Stroke[]) => {
      const key = getStorageKey();
      const json = JSON.stringify(newStrokes);

      // Local storage instant write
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

  // Pointer event handlers (Touchpad & Stylus & Mouse)
  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    isDrawingRef.current = true;
    const p = getPointerPos(e);

    const isHighlighter = activeTool === 'highlighter';
    const isEraser = activeTool === 'eraser';

    currentStrokeRef.current = {
      points: [p],
      color: selectedColor,
      width: strokeWidth,
      isHighlighter,
      isEraser,
    };

    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    e.preventDefault();

    const p = getPointerPos(e);
    const points = currentStrokeRef.current.points;
    const lastP = points[points.length - 1];

    // Threshold filtering to reduce noise & improve curve smoothness
    if (lastP && Math.hypot(p.x - lastP.x, p.y - lastP.y) < 1.2) {
      return;
    }

    points.push(p);

    // Throttled 60fps render
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        redrawCanvas();
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    isDrawingRef.current = false;

    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 0) {
      const finishedStroke = currentStrokeRef.current;
      currentStrokeRef.current = null;
      const nextStrokes = [...strokesRef.current, finishedStroke];

      // CRUCIAL: Immediately update synchronous ref BEFORE asynchronous state & redraw!
      strokesRef.current = nextStrokes;
      setStrokes(nextStrokes);
      setRedoStack([]);
      persistStrokes(nextStrokes);
      redrawCanvas(nextStrokes);
    } else {
      currentStrokeRef.current = null;
      redrawCanvas();
    }
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    const last = strokes[strokes.length - 1];
    const remaining = strokes.slice(0, strokes.length - 1);
    strokesRef.current = remaining;
    setStrokes(remaining);
    setRedoStack((prev) => [...prev, [last]]);
    persistStrokes(remaining);
    redrawCanvas(remaining);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const lastRedo = redoStack[redoStack.length - 1];
    const newRedoStack = redoStack.slice(0, redoStack.length - 1);
    const nextStrokes = [...strokes, ...lastRedo];
    strokesRef.current = nextStrokes;
    setStrokes(nextStrokes);
    setRedoStack(newRedoStack);
    persistStrokes(nextStrokes);
    redrawCanvas(nextStrokes);
  };

  const handleClearAll = () => {
    if (strokes.length === 0) return;
    if (window.confirm('Clear all whiteboard notes for this problem?')) {
      setRedoStack((prev) => [...prev, strokes]);
      strokesRef.current = [];
      setStrokes([]);
      persistStrokes([]);
      redrawCanvas([]);
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${problem?.title ? problem.title.replace(/[^a-zA-Z0-9_-]/g, '_') : 'notes'}_whiteboard.png`;
    a.click();
  };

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
        {/* Tool Selector: Pen, Highlighter, Eraser */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            onClick={() => setActiveTool('pen')}
            title="Pen (Write with touchpad or stylus)"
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
            title="Eraser"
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
        </div>

        {/* Color Palette (Active if not Eraser) */}
        {activeTool !== 'eraser' && (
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
        )}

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

        {/* History & Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            title="Undo (Ctrl+Z)"
            style={{
              padding: '4px 6px',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: strokes.length === 0 ? '#CBD5E1' : '#4A4845',
              cursor: strokes.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            <RotateCcw size={12} />
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            style={{
              padding: '4px 6px',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: redoStack.length === 0 ? '#CBD5E1' : '#4A4845',
              cursor: redoStack.length === 0 ? 'not-allowed' : 'pointer',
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
            title="Download Notes as PNG image"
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

      {/* Drawing Canvas Area */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          width: '100%',
          height: '100%',
          position: 'relative',
          overflow: 'hidden',
          cursor: activeTool === 'eraser' ? 'crosshair' : 'crosshair',
          touchAction: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            display: 'block',
            touchAction: 'none',
          }}
        />
      </div>
    </div>
  );
};

export default ProblemWhiteboard;
