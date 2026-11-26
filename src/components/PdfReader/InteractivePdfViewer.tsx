import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

// Configure local high-performance Web Worker
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
}

interface InteractivePdfViewerProps {
  blobUrl: string;
  onWordSelected: (word: string, context?: string) => void;
  documentTitle?: string;
}

export const InteractivePdfViewer: React.FC<InteractivePdfViewerProps> = ({
  blobUrl,
  onWordSelected,
  documentTitle,
}) => {
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.25);
  const [isLoadingPdf, setIsLoadingPdf] = useState<boolean>(true);
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<any>(null);

  // Load PDF Document
  useEffect(() => {
    if (!blobUrl) return;

    let isMounted = true;
    setIsLoadingPdf(true);
    setError(null);

    const loadingTask = pdfjsLib.getDocument({
      url: blobUrl,
      cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
      cMapPacked: true,
    });

    loadingTask.promise
      .then((doc) => {
        if (!isMounted) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setIsLoadingPdf(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Failed to parse PDF document:', err);
        setError(err.message || 'Failed to load PDF');
        setIsLoadingPdf(false);
      });

    return () => {
      isMounted = false;
      loadingTask.destroy();
    };
  }, [blobUrl]);

  // Render current page canvas + selectable text layer
  const renderCurrentPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

    // Cancel in-flight render task if user switched page or zoomed quickly
    if (renderTaskRef.current) {
      try {
        renderTaskRef.current.cancel();
      } catch {}
      renderTaskRef.current = null;
    }

    setIsRenderingPage(true);

    try {
      const page = await pdfDoc.getPage(currentPage);
      const viewport = page.getViewport({ scale });

      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      if (!context) return;

      // Handle HiDPI / Retina displays crisply
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Render PDF graphics to Canvas
      const renderTask = page.render({
        canvasContext: context,
        viewport,
      });
      renderTaskRef.current = renderTask;
      await renderTask.promise;

      // 2. Render Selectable HTML TextLayer
      const textLayerDiv = textLayerRef.current;
      textLayerDiv.innerHTML = '';
      textLayerDiv.style.width = `${Math.floor(viewport.width)}px`;
      textLayerDiv.style.height = `${Math.floor(viewport.height)}px`;
      textLayerDiv.style.setProperty('--scale-factor', `${scale}`);

      const textContent = await page.getTextContent();
      const textLayerTask = pdfjsLib.renderTextLayer({
        textContentSource: textContent,
        container: textLayerDiv,
        viewport,
        textDivs: [],
      });

      await textLayerTask.promise;
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.warn('Page render error:', err);
      }
    } finally {
      setIsRenderingPage(false);
      renderTaskRef.current = null;
    }
  }, [pdfDoc, currentPage, scale]);

  useEffect(() => {
    renderCurrentPage();
  }, [renderCurrentPage]);

  // Handle Text Selection / Double Click on the PDF
  const handleTextSelection = useCallback(() => {
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;

      const raw = sel.toString().trim();
      const cleaned = raw.replace(/^[^\w]+|[^\w]+$/g, '').trim();

      if (cleaned && cleaned.length >= 2 && cleaned.length <= 60 && !cleaned.includes('\n')) {
        let context = '';
        try {
          const anchor = sel.anchorNode;
          if (anchor && anchor.textContent) {
            context = anchor.textContent.slice(0, 150);
          }
        } catch {}
        onWordSelected(cleaned, context);
      }
    }, 30);
  }, [onWordSelected]);

  // Page Navigation Handlers
  const handlePrevPage = () => {
    if (currentPage > 1) {
      setCurrentPage((prev) => prev - 1);
    }
  };

  const handleNextPage = () => {
    if (currentPage < numPages) {
      setCurrentPage((prev) => prev + 1);
    }
  };

  const handleZoomIn = () => {
    setScale((prev) => Math.min(2.5, Math.round((prev + 0.15) * 100) / 100));
  };

  const handleZoomOut = () => {
    setScale((prev) => Math.max(0.7, Math.round((prev - 0.15) * 100) / 100));
  };

  const handleFitWidth = () => {
    if (containerRef.current) {
      const availableWidth = containerRef.current.clientWidth - 48;
      if (availableWidth > 300) {
        setScale(Math.round((availableWidth / 620) * 100) / 100);
      }
    }
  };

  if (isLoadingPdf) {
    return (
      <div
        style={{
          flex: 1,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          color: '#6B6966',
          backgroundColor: '#F7F6F5',
        }}
      >
        <Loader2 size={32} className="animate-spin" color="#000000" />
        <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
          Initializing Interactive PDF Reader...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          flex: 1,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          color: '#191919',
          backgroundColor: '#FFFFFF',
          padding: '24px',
        }}
      >
        <AlertCircle size={40} color="#DC2626" />
        <div style={{ fontSize: '15px', fontWeight: 700 }}>Unable to render interactive PDF</div>
        <div style={{ fontSize: '12px', color: '#6B6966', maxWidth: '400px', textAlign: 'center' }}>
          {error}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        flex: 1,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#F7F6F5',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Top Toolbar (Page Controls & Zoom) */}
      <div
        style={{
          height: '42px',
          padding: '0 16px',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E3E1DE',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          gap: '12px',
          userSelect: 'none',
        }}
      >
        {/* Left: Page Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={currentPage <= 1 || isRenderingPage}
            style={{
              padding: '4px 8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              cursor: currentPage > 1 ? 'pointer' : 'default',
              opacity: currentPage > 1 ? 1 : 0.4,
              color: '#191919',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Previous page"
          >
            <ChevronLeft size={15} />
          </button>

          <span style={{ fontSize: '12px', fontWeight: 600, color: '#191919' }}>
            Page {currentPage} of {numPages}
          </span>

          <button
            type="button"
            onClick={handleNextPage}
            disabled={currentPage >= numPages || isRenderingPage}
            style={{
              padding: '4px 8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              cursor: currentPage < numPages ? 'pointer' : 'default',
              opacity: currentPage < numPages ? 1 : 0.4,
              color: '#191919',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Next page"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        {/* Center: Live Text Selection Hint */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11px',
            color: '#6B6966',
            backgroundColor: '#F7F6F5',
            padding: '3px 10px',
            borderRadius: '12px',
            border: '1px solid #E3E1DE',
          }}
        >
          <Sparkles size={11} color="#000000" />
          <span>Select any text or double-click to get instant meaning</span>
        </div>

        {/* Right: Zoom Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={scale <= 0.7 || isRenderingPage}
            style={{
              padding: '4px 8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              cursor: scale > 0.7 ? 'pointer' : 'default',
              opacity: scale > 0.7 ? 1 : 0.4,
              color: '#191919',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>

          <span style={{ fontSize: '11px', fontWeight: 600, color: '#191919', minWidth: '38px', textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={scale >= 2.5 || isRenderingPage}
            style={{
              padding: '4px 8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              cursor: scale < 2.5 ? 'pointer' : 'default',
              opacity: scale < 2.5 ? 1 : 0.4,
              color: '#191919',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>

          <button
            type="button"
            onClick={handleFitWidth}
            style={{
              padding: '4px 8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              cursor: 'pointer',
              color: '#191919',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
              fontWeight: 600,
            }}
            title="Fit to width"
          >
            <Maximize2 size={12} />
            <span>Fit</span>
          </button>
        </div>
      </div>

      {/* Main PDF Scrollable Document Canvas View */}
      <div
        ref={containerRef}
        onMouseUp={handleTextSelection}
        onDoubleClick={handleTextSelection}
        style={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'auto',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          backgroundColor: '#F7F6F5',
        }}
      >
        {/* Rendered PDF Page with Overlay TextLayer */}
        <div
          style={{
            position: 'relative',
            backgroundColor: '#FFFFFF',
            boxShadow: '0 4px 20px rgba(0, 0, 0, 0.08)',
            border: '1px solid #E3E1DE',
            borderRadius: '2px',
          }}
        >
          {/* PDF Visual Canvas */}
          <canvas ref={canvasRef} style={{ display: 'block' }} />

          {/* Selectable Transparent HTML Text Layer Overlay */}
          <div
            ref={textLayerRef}
            className="textLayer"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              overflow: 'hidden',
              pointerEvents: 'auto',
            }}
          />

          {/* Subtle loading spinner when switching pages */}
          {isRenderingPage && (
            <div
              style={{
                position: 'absolute',
                top: '12px',
                right: '12px',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                borderRadius: '50%',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
              }}
            >
              <Loader2 size={16} className="animate-spin" color="#000000" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default InteractivePdfViewer;
