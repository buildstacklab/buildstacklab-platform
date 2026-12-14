import React from 'react';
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
  Moon,
  Sun,
} from 'lucide-react';
import type { WhiteboardDto } from '../../services/api';
import { useFloatingWindow } from '../../hooks/useFloatingWindow';
import { useWhiteboard } from '../../hooks/useWhiteboard';
import {
  LIGHT_COLORS,
  NIGHT_COLORS,
  STROKE_WIDTHS,
  ERASER_SIZES,
  exportWhiteboardToPng,
} from '../../utils/whiteboard';

interface WhiteboardProps {
  entityKey: string;
  storageKey: string;
  floatingTitle: string;
  exportFilename: string;
  canSaveRemote: boolean;
  onLoadRemote?: () => Promise<WhiteboardDto | null>;
  onSaveRemote?: (payloadJson: string) => Promise<WhiteboardDto | null>;
  debounceMs?: number;
  themeMode?: 'light' | 'toggleable';
  isNightMode?: boolean;
  onToggleNightMode?: () => void;
  onSyncNightMode?: (night: boolean) => void;
  showTopIndicator?: boolean;
  minDockedHeight?: number | string;
  dockedBorderRadius?: string;
  toolbarRightSlot?: React.ReactNode;
  topBanner?: React.ReactNode;
  isFloating?: boolean;
  onToggleFloating?: () => void;
  allowPopOut?: boolean;
  readOnly?: boolean;
  hidePlaceholder?: boolean;
  placeholderDescription?: string;
}

const WhiteboardCanvas: React.FC<WhiteboardProps> = ({
  entityKey,
  storageKey,
  floatingTitle,
  exportFilename,
  canSaveRemote,
  onLoadRemote,
  onSaveRemote,
  debounceMs = 600,
  themeMode = 'light',
  isNightMode = false,
  onToggleNightMode,
  onSyncNightMode,
  showTopIndicator = false,
  minDockedHeight,
  dockedBorderRadius = '6px',
  toolbarRightSlot,
  topBanner,
  isFloating,
  onToggleFloating,
  allowPopOut = true,
  readOnly = false,
  hidePlaceholder = false,
  placeholderDescription = 'The scratchpad is floating freely on your screen so you can sketch notes alongside your workspace.',
}) => {
  const fw = useFloatingWindow({ isFloating, onToggleFloating });
  const layoutKey = `${fw.floating}-${fw.isMaximized}-${fw.size.width}x${fw.size.height}`;

  const wb = useWhiteboard({
    storageKey,
    entityKey,
    canSaveRemote,
    onLoadRemote,
    onSaveRemote,
    debounceMs,
    isNightMode,
    onSyncNightMode,
    showTopIndicator,
    layoutKey,
  });
  const {
    containerRef,
    baseCanvasRef,
    liveCanvasRef,
    cursorIndicatorRef,
    canvasCursor,
    handleCanvasPointerEnter,
    handleCanvasPointerLeave,
  } = wb;

  const palette = isNightMode ? NIGHT_COLORS : LIGHT_COLORS;

  React.useEffect(() => {
    if (readOnly && wb.activeTool !== 'pan') {
      wb.setActiveTool('pan');
    }
  }, [readOnly, wb]);

  const tools: Array<{
    id: 'pen' | 'highlighter' | 'eraser' | 'pan';
    label: string;
    icon: React.ReactNode;
    title: string;
  }> = readOnly
    ? [{ id: 'pan', label: 'Pan', icon: <Hand size={12} />, title: 'Hand / Pan (H) - Drag to navigate' }]
    : [
        { id: 'pen', label: 'Pen', icon: <PenTool size={12} />, title: 'Pen (P) - Write with touchpad or stylus' },
        { id: 'highlighter', label: 'Highlighter', icon: <Highlighter size={12} />, title: 'Highlighter' },
        { id: 'eraser', label: 'Eraser', icon: <Eraser size={12} />, title: 'Eraser (E) - Area brush or stroke delete' },
        { id: 'pan', label: 'Pan', icon: <Hand size={12} />, title: 'Hand / Pan (H) - Drag to navigate (or Space+drag)' },
      ];

  const handleToggleNight = () => {
    if (!onToggleNightMode) return;
    const nextNight = !isNightMode;
    wb.setSelectedColor(nextNight ? '#F8FAFC' : '#191919');
    onToggleNightMode();
    wb.persistStrokes(wb.strokes, nextNight);
  };

  const whiteboardInner = (
    <div
      className={`wb-root${isNightMode ? ' wb-night' : ''}`}
      style={{ borderRadius: fw.floating ? (fw.isMaximized ? '0px' : '8px') : dockedBorderRadius }}
    >
      {fw.floating && (
        <div
          onMouseDown={fw.handleHeaderMouseDown}
          className="wb-floating-header"
          style={{ cursor: fw.isMaximized ? 'default' : fw.isDragging ? 'grabbing' : 'grab' }}
          title={fw.isMaximized ? undefined : 'Click and drag header to reposition'}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PenTool size={13} color="#F4F4F5" />
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#F8FAFC' }}>{floatingTitle}</span>
            {!fw.isMaximized && (
              <span style={{ fontSize: '10px', fontWeight: 600, padding: '1px 5px', borderRadius: '3px', backgroundColor: '#334155', color: '#94A3B8', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                <Move size={10} /> Drag
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              onClick={() => fw.setFloating(false)}
              style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '4px', backgroundColor: '#334155', border: '1px solid #475569', color: '#E2E8F0', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
              title="Dock whiteboard back into panel"
            >
              <Minimize2 size={11} />
              <span>Dock</span>
            </button>
            <button
              type="button"
              onClick={fw.handleToggleMaximize}
              style={{ padding: '4px', borderRadius: '4px', backgroundColor: 'transparent', border: 'none', color: '#94A3B8', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              title={fw.isMaximized ? 'Restore window size' : 'Maximize window'}
            >
              {fw.isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
        </div>
      )}

      {wb.strokes.length === 0 && topBanner}

      <div
        ref={containerRef}
        onPointerEnter={handleCanvasPointerEnter}
        onPointerLeave={handleCanvasPointerLeave}
        className="wb-canvas-area"
        style={{ cursor: canvasCursor }}
      >
        <div className="wb-toolbar">
        <div className="wb-toolbar-group">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => wb.setActiveTool(t.id)}
              title={t.title}
              className={`wb-tool-btn${wb.activeTool === t.id ? ' is-active' : ''}`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {wb.activeTool === 'pan' ? (
          <div style={{ fontSize: '11px', color: '#64748B' }}>
            Swipe 2 fingers on touchpad or drag to scroll infinite board
          </div>
        ) : wb.activeTool !== 'eraser' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {palette.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => wb.setSelectedColor(c.value)}
                  title={c.label}
                  className={`wb-swatch${wb.selectedColor.toUpperCase() === c.value.toUpperCase() ? ' is-selected' : ''}`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              {STROKE_WIDTHS.map((sw) => (
                <button
                  key={sw.value}
                  type="button"
                  onClick={() => wb.setStrokeWidth(sw.value)}
                  title={`${sw.label} Stroke (${sw.value}px)`}
                  className={`wb-size-btn${wb.strokeWidth === sw.value ? ' is-active' : ''}`}
                >
                  {sw.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div className="wb-segmented">
              <button
                type="button"
                onClick={() => wb.setEraserMode('area')}
                title="Area Brush: Sweep to erase canvas space"
                className={`wb-segmented-btn${wb.eraserMode === 'area' ? ' is-active' : ''}`}
              >
                <Brush size={11} />
                <span>Area</span>
              </button>
              <button
                type="button"
                onClick={() => wb.setEraserMode('stroke')}
                title="Stroke Delete: Tap or drag through any stroke to delete it"
                className={`wb-segmented-btn${wb.eraserMode === 'stroke' ? ' is-active' : ''}`}
              >
                <Scissors size={11} />
                <span>Stroke</span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
              <span style={{ fontSize: '11px', color: '#8C8984', marginRight: '2px', fontWeight: 500 }}>Size:</span>
              {ERASER_SIZES.map((es) => (
                <button
                  key={es.value}
                  type="button"
                  onClick={() => wb.setEraserSize(es.value)}
                  title={es.desc}
                  className={`wb-size-btn${wb.eraserSize === es.value ? ' is-active' : ''}`}
                >
                  {es.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          {!readOnly && (
            <>
              <button type="button" onClick={wb.handleUndo} disabled={!wb.canUndo} title="Undo (Ctrl+Z)" className="wb-icon-btn">
                <RotateCcw size={12} />
              </button>
              <button type="button" onClick={wb.handleRedo} disabled={!wb.canRedo} title="Redo (Ctrl+Y)" className="wb-icon-btn">
                <RotateCw size={12} />
              </button>
              <button
                type="button"
                onClick={wb.handleClearAll}
                disabled={wb.strokes.length === 0}
                title="Clear entire whiteboard"
                className="wb-icon-btn wb-icon-btn--danger"
              >
                <Trash2 size={12} />
              </button>
              <button
                type="button"
                onClick={() => exportWhiteboardToPng(wb.strokes, exportFilename, isNightMode)}
                disabled={wb.strokes.length === 0}
                title="Download full whiteboard as PNG"
                className="wb-icon-btn"
              >
                <Download size={12} />
              </button>
            </>
          )}

          {themeMode === 'toggleable' && (
            <button
              type="button"
              onClick={handleToggleNight}
              title={isNightMode ? 'Switch to light board' : 'Switch to dark board'}
              className="wb-icon-btn"
            >
              {isNightMode ? <Sun size={12} color="#FBBF24" /> : <Moon size={12} />}
            </button>
          )}

          {toolbarRightSlot}

          {allowPopOut && (
            <button
              type="button"
              onClick={() => fw.setFloating(!fw.floating)}
              title={fw.floating ? 'Dock whiteboard into panel' : 'Pop out whiteboard into floating window'}
              className={`wb-popout-btn${fw.floating ? ' is-floating' : ''}`}
            >
              {fw.floating ? <Minimize2 size={12} /> : <ExternalLink size={12} />}
              <span>{fw.floating ? 'Dock' : 'Pop out'}</span>
            </button>
          )}

          <div
            title={
              wb.saveStatus === 'saving'
                ? 'Saving notes to database...'
                : wb.saveStatus === 'error'
                ? 'Cloud save failed (saved locally)'
                : 'All notes saved to database'
            }
            className={`wb-sync-badge${wb.saveStatus === 'saving' ? ' is-saving' : wb.saveStatus === 'error' ? ' is-error' : ''}`}
          >
            {wb.saveStatus === 'saving' ? (
              <Loader2 size={12} className="animate-spin" color="#D97706" />
            ) : wb.saveStatus === 'error' ? (
              <AlertCircle size={12} color="#B91C1C" />
            ) : (
              <CheckCircle2 size={12} color="#15803D" />
            )}
          </div>
        </div>
        </div>

        <canvas ref={baseCanvasRef} className="wb-canvas-layer" />
        <canvas
          ref={liveCanvasRef}
          onPointerDown={wb.handlePointerDown}
          onPointerMove={wb.handlePointerMove}
          onPointerUp={wb.handlePointerUp}
          onPointerCancel={wb.handlePointerUp}
          className="wb-canvas-live"
        />

        <div
          onClick={wb.handleScrollbarTrackClick}
          title="Drag to scroll whiteboard vertically"
          style={{
            position: 'absolute',
            top: '12px',
            right: '4px',
            width: '6px',
            height: `${wb.trackHeight}px`,
            backgroundColor: isNightMode ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)',
            borderRadius: '3px',
            cursor: 'pointer',
            zIndex: 15,
          }}
        >
          <div
            onPointerDown={wb.handleScrollbarThumbPointerDown}
            onPointerMove={wb.handleScrollbarThumbPointerMove}
            onPointerUp={wb.handleScrollbarThumbPointerUp}
            onPointerCancel={wb.handleScrollbarThumbPointerUp}
            style={{
              position: 'absolute',
              top: `${wb.thumbTop}px`,
              left: 0,
              width: '100%',
              height: `${wb.thumbHeight}px`,
              backgroundColor: wb.isDraggingScrollbar ? '#475569' : '#94A3B8',
              borderRadius: '3px',
              cursor: 'grab',
              transition: wb.isDraggingScrollbar ? 'none' : 'top 0.04s ease',
            }}
          />
        </div>

        <div
          ref={cursorIndicatorRef}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${wb.eraserSize * wb.zoom}px`,
            height: `${wb.eraserSize * wb.zoom}px`,
            borderRadius: '50%',
            border: wb.eraserMode === 'stroke' ? '1.5px dashed #DC2626' : '1.5px solid #475569',
            backgroundColor: wb.eraserMode === 'stroke' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(148, 163, 184, 0.22)',
            boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.6), inset 0 0 0 1px rgba(255, 255, 255, 0.3)',
            pointerEvents: 'none',
            zIndex: 30,
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            willChange: 'transform',
          }}
        >
          <div
            style={{
              width: '3px',
              height: '3px',
              borderRadius: '50%',
              backgroundColor: wb.eraserMode === 'stroke' ? '#DC2626' : '#334155',
            }}
          />
        </div>

        <div className="wb-zoom-dock">
          <button type="button" onClick={wb.handleScrollToTop} title="Scroll to top of notes" className="wb-zoom-btn">
            <ArrowUpToLine size={12} />
            <span>Top</span>
          </button>
          <div style={{ width: '1px', height: '14px', backgroundColor: 'var(--wb-border)', margin: '0 2px' }} />
          <button type="button" onClick={() => wb.handleZoomStep(-0.15)} title="Zoom out" className="wb-zoom-btn" style={{ padding: '3px 5px' }}>
            <ZoomOut size={12} />
          </button>
          <button type="button" onClick={wb.handleResetZoom} title="Reset zoom to 100%" className="wb-zoom-btn" style={{ fontWeight: 600, minWidth: '38px', justifyContent: 'center' }}>
            {Math.round(wb.zoom * 100)}%
          </button>
          <button type="button" onClick={() => wb.handleZoomStep(0.15)} title="Zoom in" className="wb-zoom-btn" style={{ padding: '3px 5px' }}>
            <ZoomIn size={12} />
          </button>
          {wb.strokes.length > 0 && (
            <>
              <div style={{ width: '1px', height: '14px', backgroundColor: 'var(--wb-border)', margin: '0 2px' }} />
              <button type="button" onClick={wb.handleFitAll} title="Fit all notes to screen" className="wb-zoom-btn">
                <Maximize2 size={11} />
                <span>Fit</span>
              </button>
            </>
          )}
        </div>
      </div>

      {fw.floating && !fw.isMaximized && (
        <>
          <div
            onMouseDown={fw.handleResizeMouseDown('e')}
            style={{ position: 'absolute', right: 0, top: '40px', bottom: '16px', width: '6px', cursor: 'ew-resize', zIndex: 40 }}
            title="Drag to resize width"
          />
          <div
            onMouseDown={fw.handleResizeMouseDown('s')}
            style={{ position: 'absolute', left: '16px', right: '16px', bottom: 0, height: '6px', cursor: 'ns-resize', zIndex: 40 }}
            title="Drag to resize height"
          />
          <div
            onMouseDown={fw.handleResizeMouseDown('se')}
            style={{ position: 'absolute', right: '2px', bottom: '2px', width: '18px', height: '18px', cursor: 'nwse-resize', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', padding: '3px', zIndex: 50, opacity: 0.7 }}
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

  if (fw.floating) {
    const portalContent = (
      <div className="wb-floating-backdrop">
        <div
          className="wb-floating-window"
          style={{
            left: `${fw.isMaximized ? 10 : fw.position.x}px`,
            top: `${fw.isMaximized ? 10 : fw.position.y}px`,
            width: fw.isMaximized ? 'calc(100vw - 20px)' : `${fw.size.width}px`,
            height: fw.isMaximized ? 'calc(100vh - 20px)' : `${fw.size.height}px`,
            borderRadius: fw.isMaximized ? '0px' : '8px',
            boxShadow: fw.isMaximized
              ? '0 10px 40px rgba(0, 0, 0, 0.45)'
              : '0 20px 50px -10px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(0, 0, 0, 0.12)',
            userSelect: fw.isDragging || fw.isResizing ? 'none' : 'auto',
          }}
        >
          {whiteboardInner}
        </div>
      </div>
    );

    return (
      <>
        {!hidePlaceholder && (
          <div className="wb-placeholder">
            <div style={{ width: '44px', height: '44px', borderRadius: '50%', backgroundColor: '#F0EEEB', border: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px', color: '#000000' }}>
              <PenTool size={20} />
            </div>
            <h3 style={{ fontSize: '14px', fontWeight: 600, color: '#000000', margin: '0 0 6px 0' }}>Whiteboard is Floating</h3>
            <p style={{ fontSize: '12px', color: '#6B6966', margin: '0 0 16px 0', maxWidth: '280px', lineHeight: 1.5 }}>
              {placeholderDescription}
            </p>
            <button
              type="button"
              onClick={() => fw.setFloating(false)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '6px', backgroundColor: '#000000', color: '#FFFFFF', border: '1px solid #000000', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
            >
              <Minimize2 size={13} />
              <span>Dock Back Into Panel</span>
            </button>
          </div>
        )}
        {typeof document !== 'undefined' && createPortal(portalContent, document.body)}
      </>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: minDockedHeight,
        backgroundColor: isNightMode ? '#141416' : '#FFFFFF',
        borderRadius: dockedBorderRadius,
        overflow: 'hidden',
      }}
    >
      {whiteboardInner}
    </div>
  );
};

export const Whiteboard: React.FC<WhiteboardProps> = (props) => (
  <WhiteboardCanvas key={`${props.entityKey}:${props.storageKey}`} {...props} />
);

export default Whiteboard;
