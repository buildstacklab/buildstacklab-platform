import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';
import { Loader2, AlertCircle } from 'lucide-react';
import { extractTextSelection, type SelectedTextPosition } from './utils/selection';
import { useSpeechSynthesis } from './utils/speech';
import { usePdfHighlights } from '../../hooks/usePdfHighlights';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import { PdfToolbar } from './viewer/PdfToolbar';
import { PdfSearchBar } from './viewer/PdfSearchBar';
import { PdfSelectionBar } from './viewer/PdfSelectionBar';
import { PdfThumbnailItem, PdfPageItem } from './viewer/PdfPageCanvas';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
}

export type SelectedTextCoords = SelectedTextPosition;

interface InteractivePdfViewerProps {
  blobUrl: string;
  onWordSelected: (word: string, context?: string, position?: SelectedTextCoords) => void;
  onOpenMindsEye?: (content: string, context?: string) => void;
  documentTitle?: string;
  documentId?: string;
}

interface FloatingSelectionState {
  text: string;
  context: string;
  x: number;
  y: number;
}

const clampScale = (next: number) => Math.min(3.0, Math.max(0.5, Math.round(next * 100) / 100));

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let pos = 0;
  while ((pos = haystack.indexOf(needle, pos)) !== -1) {
    count++;
    pos += needle.length;
  }
  return count;
}

export const InteractivePdfViewer: React.FC<InteractivePdfViewerProps> = ({
  blobUrl,
  onWordSelected,
  onOpenMindsEye,
  documentTitle,
  documentId,
}) => {
  const [docState, setDocState] = useState<{
    blobUrl: string;
    pdfDoc: any;
    numPages: number;
    error: string | null;
  } | null>(null);
  const [pageState, setPageState] = useState<{ blobUrl: string; page: number }>({ blobUrl, page: 1 });
  const [scale, setScale] = useState(1.2);
  const [rotation, setRotation] = useState(0);
  const [viewMode, setViewMode] = useState<'continuous' | 'single'>('continuous');
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [floatingSelection, setFloatingSelection] = useState<FloatingSelectionState | null>(null);

  const activeDoc = docState?.blobUrl === blobUrl ? docState : null;
  const pdfDoc = activeDoc?.pdfDoc ?? null;
  const numPages = activeDoc?.numPages ?? 0;
  const error = activeDoc?.error ?? null;
  const isLoadingPdf = Boolean(blobUrl && !activeDoc);
  const currentPage = pageState.blobUrl === blobUrl ? pageState.page : 1;
  const setCurrentPage = useCallback(
    (page: number) => setPageState({ blobUrl, page }),
    [blobUrl]
  );

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<{ page: number; count: number }[]>([]);
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [isSearching, setIsSearching] = useState(false);

  const [isNightMode, setIsNightMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('pdf_viewer_night_mode') === 'true';
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);
  const searchSeqRef = useRef<number>(0);

  const { highlights, addHighlight } = usePdfHighlights(documentId);
  const { copy, activeKey } = useClipboardFeedback<boolean>(1800);
  const { speak } = useSpeechSynthesis();

  const toggleNightMode = () => {
    const next = !isNightMode;
    setIsNightMode(next);
    try {
      localStorage.setItem('pdf_viewer_night_mode', String(next));
    } catch {}
  };

  useEffect(() => {
    if (!blobUrl) return;
    let isMounted = true;

    const loadingTask = pdfjsLib.getDocument({
      url: blobUrl,
      cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
      cMapPacked: true,
    });

    loadingTask.promise
      .then((doc) => {
        if (!isMounted) return;
        setDocState({ blobUrl, pdfDoc: doc, numPages: doc.numPages, error: null });
        setPageState({ blobUrl, page: 1 });
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Failed to parse PDF document:', err);
        setDocState({ blobUrl, pdfDoc: null, numPages: 0, error: err.message || 'Failed to load PDF' });
      });

    return () => {
      isMounted = false;
      loadingTask.destroy();
    };
  }, [blobUrl]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    };
  }, []);

  const handleScroll = useCallback(() => {
    if (viewMode !== 'continuous' || scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const container = scrollContainerRef.current;
      if (!container) return;
      const midPoint = container.scrollTop + container.clientHeight * 0.35;
      for (let i = 0; i < pageRefs.current.length; i++) {
        const el = pageRefs.current[i];
        if (el && midPoint >= el.offsetTop && midPoint <= el.offsetTop + el.offsetHeight) {
          setCurrentPage(i + 1);
          break;
        }
      }
    });
  }, [viewMode, setCurrentPage]);

  const scrollToPage = useCallback(
    (pageNum: number) => {
      const target = Math.max(1, Math.min(pageNum, numPages));
      setCurrentPage(target);
      if (viewMode === 'continuous') {
        const el = pageRefs.current[target - 1];
        if (el && scrollContainerRef.current) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [numPages, viewMode, setCurrentPage]
  );

  const registerPageRef = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    pageRefs.current[pageNum - 1] = el;
  }, []);

  const handleExecuteSearch = useCallback(
    async (queryText?: string) => {
      const q = (queryText !== undefined ? queryText : searchQuery).trim().toLowerCase();
      if (!q || !pdfDoc) {
        setSearchMatches([]);
        return;
      }

      const seq = ++searchSeqRef.current;
      setIsSearching(true);
      const matches: { page: number; count: number }[] = [];

      try {
        for (let i = 1; i <= numPages; i++) {
          if (searchSeqRef.current !== seq) return;
          const page = await pdfDoc.getPage(i);
          const textContent = await page.getTextContent();
          const pageString = textContent.items.map((item: any) => item.str || '').join(' ').toLowerCase();
          const count = countOccurrences(pageString, q);
          if (count > 0) matches.push({ page: i, count });
        }

        if (searchSeqRef.current !== seq) return;
        setSearchMatches(matches);
        setCurrentMatchIndex(0);
        if (matches.length > 0) scrollToPage(matches[0].page);
      } catch (err) {
        console.warn('Search execution failed:', err);
      } finally {
        if (searchSeqRef.current === seq) setIsSearching(false);
      }
    },
    [pdfDoc, numPages, searchQuery, scrollToPage]
  );

  const handleStepMatch = useCallback(
    (delta: -1 | 1) => {
      if (searchMatches.length === 0) return;
      const nextIdx = (currentMatchIndex + delta + searchMatches.length) % searchMatches.length;
      setCurrentMatchIndex(nextIdx);
      scrollToPage(searchMatches[nextIdx].page);
    },
    [searchMatches, currentMatchIndex, scrollToPage]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'f') {
        e.preventDefault();
        setIsSearchOpen(true);
      } else if (key === '=' || key === '+') {
        e.preventDefault();
        setScale((p) => clampScale(p + 0.15));
      } else if (key === '-' || key === '_') {
        e.preventDefault();
        setScale((p) => clampScale(p - 0.15));
      } else if (key === '0') {
        e.preventDefault();
        setScale(1.2);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Support Chrome-style Ctrl+Wheel and trackpad pinch-to-zoom inside the PDF viewport.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const step = Math.abs(e.deltaY) < 10 ? 0.08 : 0.15;
      setScale((p) => clampScale(p + (e.deltaY < 0 ? step : -step)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [pdfDoc, viewMode]);

  const handleMouseUp = useCallback(() => {
    window.setTimeout(() => {
      const hit = extractTextSelection({ minLength: 2, maxLength: 2000, allowNewlines: true, contextMaxLength: 1000 });
      if (!hit || !hit.position?.rect || hit.position.rect.top <= 0) {
        setFloatingSelection(null);
        return;
      }
      const { rect } = hit.position;
      setFloatingSelection({
        text: hit.text,
        context: hit.context,
        x: Math.min(window.innerWidth - 300, Math.max(20, rect.left + rect.width / 2 - 140)),
        y: Math.max(10, rect.top - 46),
      });

      if (hit.text.length <= 60 && !hit.text.includes('\n')) {
        onWordSelected(hit.text, hit.context, hit.position);
      }
    }, 40);
  }, [onWordSelected]);

  const handleFitWidth = () => {
    if (!scrollContainerRef.current) return;
    const availableWidth = scrollContainerRef.current.clientWidth - (showThumbnails ? 220 : 64);
    if (availableWidth > 300) {
      setScale(Math.round((availableWidth / 620) * 100) / 100);
    }
  };

  if (isLoadingPdf) {
    return (
      <div style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: '#6B6966', backgroundColor: '#F7F6F5' }}>
        <Loader2 size={34} className="animate-spin" color="#000000" />
        <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>Loading document in high-fidelity reader...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', color: '#191919', backgroundColor: '#FFFFFF', padding: '24px' }}>
        <AlertCircle size={40} color="#DC2626" />
        <div style={{ fontSize: '15px', fontWeight: 700 }}>Unable to render PDF</div>
        <div style={{ fontSize: '12px', color: '#6B6966', maxWidth: '400px', textAlign: 'center' }}>{error}</div>
      </div>
    );
  }

  return (
    <div className={`pdf-viewer${isNightMode ? ' is-night' : ''}`}>
      <PdfToolbar
        documentTitle={documentTitle}
        currentPage={currentPage}
        numPages={numPages}
        scale={scale}
        viewMode={viewMode}
        showThumbnails={showThumbnails}
        isSearchOpen={isSearchOpen}
        isNightMode={isNightMode}
        highlightsCount={highlights.length}
        onToggleThumbnails={() => setShowThumbnails((p) => !p)}
        onGoToPage={scrollToPage}
        onZoomIn={() => setScale((p) => clampScale(p + 0.15))}
        onZoomOut={() => setScale((p) => clampScale(p - 0.15))}
        onFitWidth={handleFitWidth}
        onRotate={() => setRotation((p) => (p + 90) % 360)}
        onChangeViewMode={setViewMode}
        onToggleSearch={() => setIsSearchOpen((p) => !p)}
        onToggleNightMode={toggleNightMode}
      />

      {isSearchOpen && (
        <PdfSearchBar
          query={searchQuery}
          matches={searchMatches}
          currentMatchIndex={currentMatchIndex}
          isSearching={isSearching}
          onQueryChange={setSearchQuery}
          onSearch={() => handleExecuteSearch()}
          onStepMatch={handleStepMatch}
          onClose={() => {
            setIsSearchOpen(false);
            setSearchQuery('');
            setSearchMatches([]);
          }}
        />
      )}

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {showThumbnails && (
          <div className="pdf-thumbs-rail">
            <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--pdf-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px', paddingLeft: '4px' }}>
              Thumbnails ({numPages})
            </div>
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pNum) => (
              <PdfThumbnailItem key={pNum} pdfDoc={pdfDoc} pageNumber={pNum} isSelected={currentPage === pNum} onSelect={scrollToPage} />
            ))}
          </div>
        )}

        <div ref={scrollContainerRef} onScroll={handleScroll} onMouseUp={handleMouseUp} className="pdf-viewport">
          {viewMode === 'continuous' ? (
            Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <PdfPageItem
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                scale={scale}
                rotation={rotation}
                onRegisterRef={registerPageRef}
              />
            ))
          ) : (
            <PdfPageItem
              pdfDoc={pdfDoc}
              pageNumber={currentPage}
              scale={scale}
              rotation={rotation}
              eager
              onRegisterRef={registerPageRef}
            />
          )}
        </div>
      </div>

      {floatingSelection && (
        <PdfSelectionBar
          x={floatingSelection.x}
          y={floatingSelection.y}
          copiedText={Boolean(activeKey)}
          showMindsEye={Boolean(onOpenMindsEye)}
          onDefine={() => {
            onWordSelected(floatingSelection.text, floatingSelection.context, { x: floatingSelection.x, y: floatingSelection.y });
            setFloatingSelection(null);
          }}
          onMindsEye={() => {
            onOpenMindsEye?.(floatingSelection.text, floatingSelection.context);
            setFloatingSelection(null);
          }}
          onHighlight={() => {
            addHighlight(floatingSelection.text, currentPage);
            setFloatingSelection(null);
          }}
          onCopy={() => copy(floatingSelection.text, true)}
          onPronounce={() => speak(floatingSelection.text, 0.95)}
          onDismiss={() => setFloatingSelection(null)}
        />
      )}
    </div>
  );
};

export default InteractivePdfViewer;
