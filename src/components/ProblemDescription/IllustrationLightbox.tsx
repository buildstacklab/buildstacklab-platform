import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ZoomOut,
  ZoomIn,
  Crosshair,
  RotateCcw,
  Maximize2,
  Minimize2,
  Download,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  FileText,
  Move,
} from 'lucide-react';
import api, { ProblemIllustrationDto } from '../../services/api';
import { useFloatingWindow } from '../../hooks/useFloatingWindow';
import AuthorizedImage from '../Common/AuthorizedImage';
import { InteractivePdfViewer, type SelectedTextCoords } from '../PdfReader/InteractivePdfViewer';
import { FloatingAiDefinitionCard } from '../PdfReader/FloatingAiDefinitionCard';
import { cleanSelectedTerm } from '../PdfReader/utils/selection';

export function isPdfAttachment(item?: Pick<ProblemIllustrationDto, 'contentType' | 'filename'> | null): boolean {
  if (!item) return false;
  return item.contentType?.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(item.filename || '');
}

interface IllustrationLightboxProps {
  items: ProblemIllustrationDto[];
  previewIndex: number;
  isFloatingWindow: boolean;
  onChangeIndex: (next: number) => void;
  onToggleFloating: () => void;
  onRequestDelete: (item: ProblemIllustrationDto) => void;
  onClose: () => void;
  formatFileSize: (bytes: number) => string;
}

const FLOAT_ORIGIN = { x: 60, y: 60 };

const CORNER_HANDLES = [
  { key: 'nw', cursor: 'nwse-resize', pos: { top: '-7px', left: '-7px' } },
  { key: 'ne', cursor: 'nesw-resize', pos: { top: '-7px', right: '-7px' } },
  { key: 'sw', cursor: 'nesw-resize', pos: { bottom: '-7px', left: '-7px' } },
  { key: 'se', cursor: 'nwse-resize', pos: { bottom: '-7px', right: '-7px' } },
] as const;

export const IllustrationLightbox: React.FC<IllustrationLightboxProps> = ({
  items,
  previewIndex,
  isFloatingWindow,
  onChangeIndex,
  onToggleFloating,
  onRequestDelete,
  onClose,
  formatFileSize,
}) => {
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [activeHandle, setActiveHandle] = useState<string | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [floatingCard, setFloatingCard] = useState<{
    word: string;
    context?: string;
    position: SelectedTextCoords | null;
  } | null>(null);

  const imageRef = useRef<HTMLImageElement>(null);
  const panStartRef = useRef({ x: 0, y: 0 });
  const pointerOriginRef = useRef({ x: 0, y: 0 });
  const hasMovedRef = useRef(false);
  const resizeOriginRef = useRef({ centerX: 0, centerY: 0, initialDist: 20, initialScale: 1.0 });

  const fw = useFloatingWindow({
    isFloating: isFloatingWindow,
    initialWidth: 620,
    initialHeight: 480,
    minWidth: 340,
    minHeight: 260,
    initialPosition: FLOAT_ORIGIN,
  });

  const activeItem = items[previewIndex];
  const activeIsPdf = isPdfAttachment(activeItem);

  useEffect(() => {
    if (!activeItem || !activeIsPdf) {
      setPdfBlobUrl(null);
      return;
    }
    const controller = new AbortController();
    let createdUrl: string | null = null;
    let active = true;
    setPdfBlobUrl(null);

    api
      .fetchAuthorizedBlob(activeItem.url, controller.signal)
      .then((blob) => {
        const typedBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        createdUrl = URL.createObjectURL(typedBlob);
        if (!active) {
          URL.revokeObjectURL(createdUrl);
          createdUrl = null;
          return;
        }
        setPdfBlobUrl(createdUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [activeItem, activeIsPdf]);

  if (!activeItem || typeof document === 'undefined') return null;

  const resetTransform = () => {
    setPan({ x: 0, y: 0 });
    setZoom(1.0);
  };

  const stepIndex = (delta: -1 | 1) => {
    const next = delta > 0 ? (previewIndex < items.length - 1 ? previewIndex + 1 : 0) : previewIndex > 0 ? previewIndex - 1 : items.length - 1;
    onChangeIndex(next);
    resetTransform();
  };

  const onPanDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.resize-handle, button, a')) return;
    e.preventDefault();
    setIsPanning(true);
    hasMovedRef.current = false;
    pointerOriginRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPanMove = (e: React.PointerEvent) => {
    if (!isPanning) return;
    e.preventDefault();
    if (Math.hypot(e.clientX - pointerOriginRef.current.x, e.clientY - pointerOriginRef.current.y) > 4) {
      hasMovedRef.current = true;
    }
    setPan({ x: e.clientX - panStartRef.current.x, y: e.clientY - panStartRef.current.y });
  };

  const onPanUp = (e: React.PointerEvent) => {
    if (!isPanning) return;
    setIsPanning(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const onCornerDown = (key: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!imageRef.current) return;
    const r = imageRef.current.getBoundingClientRect();
    const centerX = r.left + r.width / 2;
    const centerY = r.top + r.height / 2;
    resizeOriginRef.current = {
      centerX,
      centerY,
      initialDist: Math.max(20, Math.hypot(e.clientX - centerX, e.clientY - centerY)),
      initialScale: zoom,
    };
    setActiveHandle(key);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onCornerMove = (e: React.PointerEvent) => {
    if (!activeHandle) return;
    e.preventDefault();
    e.stopPropagation();
    const { centerX, centerY, initialDist, initialScale } = resizeOriginRef.current;
    const ratio = Math.hypot(e.clientX - centerX, e.clientY - centerY) / initialDist;
    setZoom(Math.min(5.0, Math.max(0.25, Math.round(initialScale * ratio * 50) / 50)));
  };

  const onCornerUp = (e: React.PointerEvent) => {
    if (!activeHandle) return;
    setActiveHandle(null);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: isFloatingWindow ? 'auto' : 0,
        top: isFloatingWindow ? `${fw.position.y}px` : 0,
        left: isFloatingWindow ? `${fw.position.x}px` : 0,
        width: isFloatingWindow ? `${fw.size.width}px` : '100vw',
        height: isFloatingWindow ? `${fw.size.height}px` : '100vh',
        zIndex: 100000,
        backgroundColor: isFloatingWindow ? '#18181B' : 'rgba(18, 18, 17, 0.94)',
        backdropFilter: isFloatingWindow ? 'none' : 'blur(8px)',
        borderRadius: isFloatingWindow ? '8px' : '0',
        boxShadow: isFloatingWindow ? '0 25px 65px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.18)' : 'none',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
      onClick={() => {
        if (!isFloatingWindow && !hasMovedRef.current) onClose();
      }}
    >
      <div
        onMouseDown={isFloatingWindow ? fw.handleHeaderMouseDown : undefined}
        style={{
          padding: '10px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'rgba(26, 25, 23, 0.96)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          color: '#FFFFFF',
          zIndex: 30,
          cursor: isFloatingWindow ? (fw.isDragging ? 'grabbing' : 'grab') : 'default',
          userSelect: 'none',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          {isFloatingWindow ? (
            <Move size={14} color="#38BDF8" style={{ flexShrink: 0 }} />
          ) : activeIsPdf ? (
            <FileText size={15} color="#F87171" style={{ flexShrink: 0 }} />
          ) : (
            <ImageIcon size={15} color="#FFFFFF" style={{ flexShrink: 0 }} />
          )}
          <div style={{ minWidth: 0 }}>
            <h3 style={{ fontSize: '13px', fontWeight: 600, margin: 0, color: '#FFFFFF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeItem.title}
            </h3>
            <span style={{ fontSize: '10.5px', color: '#A1A1AA' }}>
              {activeItem.filename} · {formatFileSize(activeItem.fileSize)}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
          {!activeIsPdf && (
            <>
              <button type="button" onClick={() => setZoom((z) => Math.max(0.25, Math.round((z - 0.2) * 10) / 10))} className="pic-lb-btn" title="Zoom out">
                <ZoomOut size={13} />
              </button>
              <span style={{ fontSize: '11px', color: '#D4D4D8', minWidth: '38px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(5.0, Math.round((z + 0.2) * 10) / 10))} className="pic-lb-btn" title="Zoom in">
                <ZoomIn size={13} />
              </button>
              <button type="button" onClick={() => setPan({ x: 0, y: 0 })} className="pic-lb-btn" style={{ color: pan.x !== 0 || pan.y !== 0 ? '#38BDF8' : '#D4D4D8' }} title="Center image position">
                <Crosshair size={12} />
                <span>Center</span>
              </button>
              <button type="button" onClick={resetTransform} className="pic-lb-btn" title="Reset zoom and position (1:1)">
                <RotateCcw size={12} />
                <span>1:1</span>
              </button>
              <div style={{ width: '1px', height: '16px', backgroundColor: 'rgba(255, 255, 255, 0.15)', margin: '0 2px' }} />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              onToggleFloating();
              resetTransform();
            }}
            className="pic-lb-btn"
            style={isFloatingWindow ? { backgroundColor: 'rgba(56, 189, 248, 0.2)', borderColor: '#38BDF8', color: '#38BDF8' } : undefined}
            title={isFloatingWindow ? 'Switch to Fullscreen Lightbox' : 'Switch to Floating Window (drag & resize side-by-side)'}
          >
            {isFloatingWindow ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
            <span>{isFloatingWindow ? 'Full View' : 'Floating'}</span>
          </button>
          <button
            type="button"
            onClick={() => void api.downloadAuthorizedFile(activeItem.url, activeItem.filename || `${activeItem.title}.png`)}
            className="pic-lb-btn"
            style={{ fontWeight: 500 }}
          >
            <Download size={12} />
            <span>Save</span>
          </button>
          <button type="button" onClick={() => onRequestDelete(activeItem)} className="pic-lb-btn pic-lb-del" title="Delete illustration">
            <Trash2 size={12} />
          </button>
          <button type="button" onClick={onClose} className="pic-lb-btn" style={{ marginLeft: '2px' }} title="Close (Esc)">
            <X size={14} />
          </button>
        </div>
      </div>

      <div
        onWheel={
          activeIsPdf
            ? undefined
            : (e) => {
                e.preventDefault();
                e.stopPropagation();
                setZoom((z) => Math.min(5.0, Math.max(0.25, Math.round((z + (e.deltaY < 0 ? 0.15 : -0.15)) * 20) / 20)));
              }
        }
        onPointerDown={activeIsPdf ? undefined : onPanDown}
        onPointerMove={activeIsPdf ? undefined : onPanMove}
        onPointerUp={activeIsPdf ? undefined : onPanUp}
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          display: 'flex',
          alignItems: activeIsPdf ? 'stretch' : 'center',
          justifyContent: activeIsPdf ? 'stretch' : 'center',
          overflow: 'hidden',
          padding: activeIsPdf ? 0 : '24px',
          cursor: activeIsPdf ? 'default' : isPanning ? 'grabbing' : 'grab',
          userSelect: activeIsPdf ? 'text' : 'none',
          touchAction: activeIsPdf ? 'auto' : 'none',
          backgroundColor: isFloatingWindow ? '#121214' : 'transparent',
        }}
      >
        {items.length > 1 && (
          <button type="button" onClick={(e) => { e.stopPropagation(); stepIndex(-1); }} className="pic-lb-nav" style={{ left: '16px' }} title="Previous image (Left Arrow)">
            <ChevronLeft size={18} />
          </button>
        )}

        {activeIsPdf ? (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              position: 'relative',
              display: 'flex',
              overflow: 'hidden',
              backgroundColor: '#F7F6F5',
            }}
          >
            {pdfBlobUrl ? (
              <>
                <InteractivePdfViewer
                  blobUrl={pdfBlobUrl}
                  documentTitle={activeItem.title}
                  documentId={activeItem.id}
                  onWordSelected={(word, context, position) => {
                    const clean = cleanSelectedTerm(word);
                    if (clean.length >= 2) {
                      setFloatingCard({ word: clean, context, position: position || null });
                    }
                  }}
                />
                {floatingCard && (
                  <FloatingAiDefinitionCard
                    word={floatingCard.word}
                    context={floatingCard.context}
                    documentTitle={activeItem.title}
                    position={floatingCard.position}
                    onClose={() => setFloatingCard(null)}
                  />
                )}
              </>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', color: '#6B6966' }}>
                Loading PDF...
              </div>
            )}
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={resetTransform}
            style={{ position: 'relative', transform: `translate(${pan.x}px, ${pan.y}px)`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', transition: isPanning || activeHandle ? 'none' : 'transform 0.1s ease-out' }}
          >
            <div style={{ position: 'relative', transform: `scale(${zoom})`, transformOrigin: 'center center', transition: activeHandle ? 'none' : 'transform 0.12s ease-out', display: 'inline-block' }}>
              <AuthorizedImage
                ref={imageRef}
                src={activeItem.url}
                alt={activeItem.title}
                draggable={false}
                style={{ maxWidth: isFloatingWindow ? '100%' : '84vw', maxHeight: isFloatingWindow ? '100%' : '75vh', objectFit: 'contain', borderRadius: '4px', boxShadow: '0 25px 65px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.18)', display: 'block', pointerEvents: 'none' }}
              />
              <div style={{ position: 'absolute', inset: '-2px', border: '1.5px dashed rgba(56, 189, 248, 0.65)', borderRadius: '5px', pointerEvents: 'none' }} />

              {CORNER_HANDLES.map(({ key, cursor, pos }) => (
                <div
                  key={key}
                  className="resize-handle"
                  onPointerDown={(e) => onCornerDown(key, e)}
                  onPointerMove={onCornerMove}
                  onPointerUp={onCornerUp}
                  style={{
                    position: 'absolute',
                    ...pos,
                    width: '14px',
                    height: '14px',
                    backgroundColor: activeHandle === key ? '#38BDF8' : '#FFFFFF',
                    border: '2px solid #0284C7',
                    borderRadius: '3px',
                    cursor,
                    zIndex: 25,
                    boxShadow: '0 2px 6px rgba(0,0,0,0.6)',
                    transform: `scale(${1 / Math.max(0.5, Math.min(2.5, zoom))})`,
                    transformOrigin: 'center center',
                    touchAction: 'none',
                  }}
                  title="Drag corner to resize image"
                />
              ))}

              {(activeHandle || zoom !== 1.0) && (
                <div style={{ position: 'absolute', bottom: '-28px', left: '50%', transform: 'translateX(-50%)', backgroundColor: 'rgba(0, 0, 0, 0.85)', color: '#38BDF8', padding: '2px 8px', borderRadius: '10px', fontSize: '10px', fontWeight: 600, whiteSpace: 'nowrap', pointerEvents: 'none', border: '1px solid rgba(56, 189, 248, 0.4)' }}>
                  {Math.round(zoom * 100)}%
                </div>
              )}
            </div>
          </div>
        )}

        {items.length > 1 && (
          <button type="button" onClick={(e) => { e.stopPropagation(); stepIndex(1); }} className="pic-lb-nav" style={{ right: '16px' }} title="Next image (Right Arrow)">
            <ChevronRight size={18} />
          </button>
        )}

        {!isFloatingWindow && !activeIsPdf && (
          <div style={{ position: 'absolute', bottom: '16px', left: '50%', transform: 'translateX(-50%)', backgroundColor: 'rgba(26, 25, 23, 0.88)', backdropFilter: 'blur(6px)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '20px', padding: '5px 14px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#D4D4D8', pointerEvents: 'none', zIndex: 15, boxShadow: '0 4px 12px rgba(0,0,0,0.4)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#38BDF8' }}>
              <Move size={12} /> Drag to pan
            </span>
            <span style={{ color: 'rgba(255,255,255,0.2)' }}>•</span>
            <span>Drag corners or wheel to resize</span>
            <span style={{ color: 'rgba(255,255,255,0.2)' }}>•</span>
            <span>Double-click to reset</span>
          </div>
        )}
      </div>

      <div style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#A1A1AA', backgroundColor: 'rgba(26, 25, 23, 0.96)', borderTop: '1px solid rgba(255, 255, 255, 0.08)', position: 'relative' }}>
        <div>{previewIndex + 1} of {items.length} illustrations</div>
        {isFloatingWindow && <span style={{ fontSize: '10.5px', color: '#71717A' }}>Drag topbar to move · Drag corner to resize</span>}
        {isFloatingWindow && (
          <div onMouseDown={fw.handleResizeMouseDown('se')} style={{ position: 'absolute', right: 0, bottom: 0, width: '18px', height: '18px', cursor: 'nwse-resize', zIndex: 40, display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', padding: '3px' }} title="Drag to resize window">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M9 1L1 9M9 5L5 9M9 9L9 9" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
