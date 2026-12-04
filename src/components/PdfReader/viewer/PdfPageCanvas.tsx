import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { FileText } from 'lucide-react';

interface PdfThumbnailItemProps {
  pdfDoc: any;
  pageNumber: number;
  isSelected: boolean;
  onSelect: (page: number) => void;
}

export const PdfThumbnailItem: React.FC<PdfThumbnailItemProps> = React.memo(
  ({ pdfDoc, pageNumber, isSelected, onSelect }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [hasCanvas, setHasCanvas] = useState(false);

    useEffect(() => {
      let isCancelled = false;
      let renderTask: any = null;
      setHasCanvas(false);

      const renderThumbnail = async () => {
        if (!pdfDoc || !canvasRef.current) return;
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (isCancelled || !canvasRef.current) return;

          const baseViewport = page.getViewport({ scale: 1.0 });
          const viewport = page.getViewport({ scale: 120 / baseViewport.width });
          const canvas = canvasRef.current;
          const context = canvas.getContext('2d');
          if (!context) return;

          const dpr = Math.min(2, window.devicePixelRatio || 1);
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          context.setTransform(dpr, 0, 0, dpr, 0, 0);

          renderTask = page.render({ canvasContext: context, viewport });
          await renderTask.promise;
          if (!isCancelled) setHasCanvas(true);
        } catch {
          // ignore cancelled thumbnail renders
        }
      };

      renderThumbnail();

      return () => {
        isCancelled = true;
        if (renderTask) {
          try {
            renderTask.cancel();
          } catch {}
        }
      };
    }, [pdfDoc, pageNumber]);

    return (
      <div
        onClick={() => onSelect(pageNumber)}
        className={`pdf-thumb-item${isSelected ? ' is-selected' : ''}`}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer' }}
      >
        <div className="pdf-thumb-box">
          <canvas
            ref={canvasRef}
            className="pdf-invert-surface"
            style={{ display: hasCanvas ? 'block' : 'none', maxWidth: '100%', height: 'auto' }}
          />
          {!hasCanvas && (
            <div style={{ textAlign: 'center', color: isSelected ? 'var(--pdf-thumb-sel)' : 'var(--pdf-muted)' }}>
              <FileText size={22} />
              <div style={{ fontSize: '9px', marginTop: '3px', fontWeight: 600 }}>Page {pageNumber}</div>
            </div>
          )}
        </div>
        <span style={{ fontSize: '10px', fontWeight: 600, color: isSelected ? 'var(--pdf-thumb-sel)' : 'var(--pdf-muted)' }}>
          {pageNumber}
        </span>
      </div>
    );
  }
);

PdfThumbnailItem.displayName = 'PdfThumbnailItem';

interface PdfPageItemProps {
  pdfDoc: any;
  pageNumber: number;
  scale: number;
  rotation: number;
  eager?: boolean;
  onRegisterRef?: (pageNumber: number, el: HTMLDivElement | null) => void;
}

export const PdfPageItem: React.FC<PdfPageItemProps> = React.memo(
  ({ pdfDoc, pageNumber, scale, rotation, eager = false, onRegisterRef }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const textLayerRef = useRef<HTMLDivElement>(null);
    const renderTaskRef = useRef<any>(null);
    const lastRenderSigRef = useRef<string>('');

    const [isNearViewport, setIsNearViewport] = useState<boolean>(eager || pageNumber <= 2);
    const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number }>(() => ({
      width: 612 * scale,
      height: 792 * scale,
    }));

    const assignRef = (el: HTMLDivElement | null) => {
      containerRef.current = el;
      onRegisterRef?.(pageNumber, el);
    };

    useEffect(() => {
      if (eager) {
        setIsNearViewport(true);
        return;
      }
      const el = containerRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setIsNearViewport(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setIsNearViewport(true);
          }
        },
        { rootMargin: '700px 0px' }
      );
      observer.observe(el);
      return () => observer.disconnect();
    }, [eager]);

    useEffect(() => {
      if (!isNearViewport || !pdfDoc || !canvasRef.current || !textLayerRef.current) return;

      const sig = `${scale}-${rotation}-${pageNumber}`;
      let isCancelled = false;

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {}
        renderTaskRef.current = null;
      }

      const renderPage = async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (isCancelled || !canvasRef.current || !textLayerRef.current) return;

          const viewport = page.getViewport({ scale, rotation });
          setPageDimensions({ width: viewport.width, height: viewport.height });

          const canvas = canvasRef.current;
          const context = canvas.getContext('2d');
          if (!context) return;

          const dpr = Math.min(2.5, (window.devicePixelRatio || 1) * 1.5);
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          context.setTransform(dpr, 0, 0, dpr, 0, 0);

          const renderTask = page.render({ canvasContext: context, viewport });
          renderTaskRef.current = renderTask;
          await renderTask.promise;
          if (isCancelled || !textLayerRef.current) return;

          const textLayerDiv = textLayerRef.current;
          textLayerDiv.innerHTML = '';
          textLayerDiv.style.width = `${Math.floor(viewport.width)}px`;
          textLayerDiv.style.height = `${Math.floor(viewport.height)}px`;
          textLayerDiv.style.setProperty('--scale-factor', `${scale}`);

          const textContent = await page.getTextContent();
          if (isCancelled) return;
          const textLayerTask = pdfjsLib.renderTextLayer({
            textContentSource: textContent,
            container: textLayerDiv,
            viewport,
            textDivs: [],
          });
          await textLayerTask.promise;
          lastRenderSigRef.current = sig;
        } catch (err: any) {
          if (err?.name !== 'RenderingCancelledException') {
            console.warn(`Error rendering page ${pageNumber}:`, err);
          }
        } finally {
          renderTaskRef.current = null;
        }
      };

      renderPage();

      return () => {
        isCancelled = true;
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {}
          renderTaskRef.current = null;
        }
      };
    }, [isNearViewport, pdfDoc, pageNumber, scale, rotation]);

    return (
      <div
        ref={assignRef}
        data-page-number={pageNumber}
        className="pdf-page-sheet"
        style={{ width: `${pageDimensions.width}px`, minHeight: `${pageDimensions.height}px` }}
      >
        <div
          style={{
            position: 'absolute',
            top: '-18px',
            right: '4px',
            fontSize: '10px',
            fontWeight: 600,
            color: 'var(--pdf-muted)',
            userSelect: 'none',
          }}
        >
          Page {pageNumber}
        </div>
        <canvas ref={canvasRef} className="pdf-invert-surface" style={{ display: 'block', borderRadius: '3px' }} />
        <div
          ref={textLayerRef}
          className="textLayer"
          style={{ position: 'absolute', top: 0, left: 0, overflow: 'hidden', pointerEvents: 'auto' }}
        />
      </div>
    );
  }
);

PdfPageItem.displayName = 'PdfPageItem';
