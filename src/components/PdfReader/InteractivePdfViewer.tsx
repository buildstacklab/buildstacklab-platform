import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  RotateCw,
  Search,
  X,
  Copy,
  Check,
  Highlighter,
  Volume2,
  BookOpen,
  Sparkles,
  Loader2,
  AlertCircle,
  LayoutGrid,
  Layers,
  SlidersHorizontal,
  FileText,
  Moon,
  Sun,
  Brain,
} from 'lucide-react';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
}

export interface SelectedTextCoords {
  x: number;
  y: number;
  rect?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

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

interface HighlightItem {
  id: string;
  text: string;
  page: number;
  color: string;
  createdAt: number;
}

export const InteractivePdfViewer: React.FC<InteractivePdfViewerProps> = ({
  blobUrl,
  onWordSelected,
  onOpenMindsEye,
  documentTitle,
  documentId,
}) => {
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.2);
  const [rotation, setRotation] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'continuous' | 'single'>('continuous');
  const [showThumbnails, setShowThumbnails] = useState<boolean>(true);
  const [isLoadingPdf, setIsLoadingPdf] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Floating Micro-Toolbar on text selection
  const [floatingSelection, setFloatingSelection] = useState<FloatingSelectionState | null>(null);
  const [copiedText, setCopiedText] = useState<boolean>(false);

  // In-document Search
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchMatches, setSearchMatches] = useState<{ page: number; count: number }[]>([]);
  const [currentMatchIndex, setCurrentMatchIndex] = useState<number>(0);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  // Night Mode state (persisted in localStorage)
  const [isNightMode, setIsNightMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const stored = localStorage.getItem('pdf_viewer_night_mode');
    return stored === 'true';
  });

  const toggleNightMode = () => {
    const next = !isNightMode;
    setIsNightMode(next);
    try {
      localStorage.setItem('pdf_viewer_night_mode', String(next));
    } catch {}
  };

  // Highlights persistence
  const [highlights, setHighlights] = useState<HighlightItem[]>(() => {
    if (!documentId || typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem(`pdf_highlights_${documentId}`);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);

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

  // Save highlights to localStorage & dispatch event
  useEffect(() => {
    if (!documentId) return;
    try {
      localStorage.setItem(`pdf_highlights_${documentId}`, JSON.stringify(highlights));
      window.dispatchEvent(new CustomEvent('pdf-highlights-updated'));
    } catch {}
  }, [highlights, documentId]);

  // Two-way sync: listen to highlight changes from the sidebar
  useEffect(() => {
    if (!documentId || typeof window === 'undefined') return;
    const handleSync = () => {
      try {
        const stored = localStorage.getItem(`pdf_highlights_${documentId}`);
        if (stored) {
          setHighlights(JSON.parse(stored));
        } else {
          setHighlights([]);
        }
      } catch {}
    };
    window.addEventListener('pdf-highlights-updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('pdf-highlights-updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [documentId]);

  // Track which page is currently in view during scroll
  const handleScroll = useCallback(() => {
    if (!scrollContainerRef.current || viewMode !== 'continuous') return;
    const container = scrollContainerRef.current;
    const containerTop = container.scrollTop;
    const containerHeight = container.clientHeight;
    const midPoint = containerTop + containerHeight * 0.35;

    for (let i = 0; i < pageRefs.current.length; i++) {
      const el = pageRefs.current[i];
      if (el) {
        const top = el.offsetTop;
        const height = el.offsetHeight;
        if (midPoint >= top && midPoint <= top + height) {
          setCurrentPage(i + 1);
          break;
        }
      }
    }
  }, [viewMode]);

  // Smooth scroll to page
  const scrollToPage = useCallback((pageNum: number) => {
    const target = Math.max(1, Math.min(pageNum, numPages));
    setCurrentPage(target);

    if (viewMode === 'continuous') {
      const el = pageRefs.current[target - 1];
      if (el && scrollContainerRef.current) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [numPages, viewMode]);

  // Execute in-document text search across all pages
  const handleExecuteSearch = useCallback(
    async (queryText?: string) => {
      const q = (queryText !== undefined ? queryText : searchQuery).trim().toLowerCase();
      if (!q || !pdfDoc) {
        setSearchMatches([]);
        return;
      }

      setIsSearching(true);
      const matches: { page: number; count: number }[] = [];

      try {
        for (let i = 1; i <= numPages; i++) {
          const page = await pdfDoc.getPage(i);
          const textContent = await page.getTextContent();
          const pageString = textContent.items
            .map((item: any) => item.str || '')
            .join(' ')
            .toLowerCase();

          const count = pageString.split(q).length - 1;
          if (count > 0) {
            matches.push({ page: i, count });
          }
        }

        setSearchMatches(matches);
        setCurrentMatchIndex(0);
        if (matches.length > 0) {
          scrollToPage(matches[0].page);
        }
      } catch (err) {
        console.warn('Search execution failed:', err);
      } finally {
        setIsSearching(false);
      }
    },
    [pdfDoc, numPages, searchQuery, scrollToPage]
  );

  // In-document Ctrl+F shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Handle Text Selection anywhere on the document
  const handleMouseUp = useCallback(() => {
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setFloatingSelection(null);
        return;
      }

      const raw = sel.toString().trim();
      const cleaned = raw.replace(/^[^\w]+|[^\w]+$/g, '').trim();

      if (cleaned && cleaned.length >= 2 && cleaned.length <= 2000) {
        let ctx = '';
        try {
          const anchor = sel.anchorNode;
          if (anchor && anchor.parentElement) {
            ctx = anchor.parentElement.textContent?.slice(0, 1000) || '';
          } else if (anchor && anchor.textContent) {
            ctx = anchor.textContent.slice(0, 600);
          }
        } catch {}

        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();

        if (rect && rect.top > 0) {
          setFloatingSelection({
            text: cleaned,
            context: ctx,
            x: Math.min(window.innerWidth - 300, Math.max(20, rect.left + rect.width / 2 - 140)),
            y: Math.max(10, rect.top - 46),
          });

          // Trigger AI reading word copilot only for short words/terms (<= 60 chars)
          // Long selections (paragraphs/problem statements) are handled via the floating action bar
          if (cleaned.length <= 60 && !cleaned.includes('\n')) {
            onWordSelected(cleaned, ctx, {
              x: rect.left,
              y: rect.top,
              rect: {
                left: rect.left,
                top: rect.top,
                right: rect.right,
                bottom: rect.bottom,
                width: rect.width,
                height: rect.height,
              },
            });
          }
        }
      } else {
        setFloatingSelection(null);
      }
    }, 40);
  }, [onWordSelected]);

  // Floating Toolbar Actions
  const handleCopySelectedText = async () => {
    if (!floatingSelection) return;
    try {
      await navigator.clipboard.writeText(floatingSelection.text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {}
  };

  const handleHighlightSelectedText = () => {
    if (!floatingSelection) return;
    const newHighlight: HighlightItem = {
      id: `hl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      text: floatingSelection.text,
      page: currentPage,
      color: '#FEF08A', // soft pastel yellow
      createdAt: Date.now(),
    };
    setHighlights((prev) => [newHighlight, ...prev]);
    setFloatingSelection(null);
  };

  const handlePronounceSelectedText = () => {
    if (!floatingSelection || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(floatingSelection.text);
      utter.rate = 0.95;
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  // Zoom Helpers
  const handleZoomIn = () => {
    setScale((prev) => Math.min(3.0, Math.round((prev + 0.15) * 100) / 100));
  };

  const handleZoomOut = () => {
    setScale((prev) => Math.max(0.6, Math.round((prev - 0.15) * 100) / 100));
  };

  const handleFitWidth = () => {
    if (scrollContainerRef.current) {
      const availableWidth = scrollContainerRef.current.clientWidth - (showThumbnails ? 220 : 64);
      if (availableWidth > 300) {
        setScale(Math.round((availableWidth / 620) * 100) / 100);
      }
    }
  };

  const handleFitPage = () => {
    setScale(1.0);
  };

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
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
        <Loader2 size={34} className="animate-spin" color="#000000" />
        <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
          Loading document in high-fidelity reader...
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
        <div style={{ fontSize: '15px', fontWeight: 700 }}>Unable to render PDF</div>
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
        backgroundColor: isNightMode ? '#0F0F11' : '#EAE7E3',
        overflow: 'hidden',
        position: 'relative',
        fontFamily: 'var(--font-sans, "Inter", sans-serif)',
      }}
    >
      {/* 1. ADOBE-GRADE TOP TOOLBAR */}
      <div
        style={{
          height: '46px',
          padding: '0 16px',
          backgroundColor: isNightMode ? '#18181B' : '#FFFFFF',
          borderBottom: isNightMode ? '1px solid #27272A' : '1px solid #DCDAD6',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          gap: '12px',
          userSelect: 'none',
          boxShadow: isNightMode ? '0 1px 4px rgba(0, 0, 0, 0.4)' : '0 1px 3px rgba(0, 0, 0, 0.04)',
          zIndex: 15,
        }}
      >
        {/* Left: Sidebar Toggle & Document Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => setShowThumbnails(!showThumbnails)}
            style={{
              padding: '6px',
              backgroundColor: showThumbnails ? (isNightMode ? '#27272A' : '#F0EEEB') : 'transparent',
              border: '1px solid',
              borderColor: showThumbnails ? (isNightMode ? '#52525B' : '#191919') : (isNightMode ? '#3F3F46' : '#E3E1DE'),
              borderRadius: '4px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
            }}
            title={showThumbnails ? 'Hide page thumbnails' : 'Show page thumbnails'}
          >
            <LayoutGrid size={15} />
          </button>

          <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={15} color={isNightMode ? '#A1A1AA' : '#6B6966'} />
            <span
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: isNightMode ? '#F4F4F5' : '#191919',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '260px',
              }}
              title={documentTitle}
            >
              {documentTitle || 'Document'}
            </span>
          </div>
        </div>

        {/* Center: Floating Adobe-style Page Navigation Capsule */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            backgroundColor: isNightMode ? '#242428' : '#F7F6F5',
            padding: '3px 8px',
            borderRadius: '6px',
            border: isNightMode ? '1px solid #333338' : '1px solid #E3E1DE',
          }}
        >
          {/* Previous Page */}
          <button
            type="button"
            onClick={() => scrollToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            style={{
              padding: '4px 6px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '3px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: currentPage > 1 ? 'pointer' : 'default',
              opacity: currentPage > 1 ? 1 : 0.35,
              display: 'flex',
              alignItems: 'center',
            }}
            title="Previous page (Up arrow)"
          >
            <ChevronUp size={14} />
          </button>

          {/* Direct Page Input */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600 }}>
            <input
              type="text"
              value={currentPage}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (!isNaN(val)) scrollToPage(val);
              }}
              style={{
                width: '32px',
                textAlign: 'center',
                padding: '2px 0',
                fontSize: '11px',
                fontWeight: 600,
                border: isNightMode ? '1px solid #3F3F46' : '1px solid #DCDAD6',
                borderRadius: '3px',
                backgroundColor: isNightMode ? '#18181B' : '#FFFFFF',
                color: isNightMode ? '#F4F4F5' : '#191919',
                outline: 'none',
              }}
            />
            <span style={{ color: isNightMode ? '#A1A1AA' : '#6B6966' }}>/ {numPages}</span>
          </div>

          {/* Next Page */}
          <button
            type="button"
            onClick={() => scrollToPage(currentPage + 1)}
            disabled={currentPage >= numPages}
            style={{
              padding: '4px 6px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '3px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: currentPage < numPages ? 'pointer' : 'default',
              opacity: currentPage < numPages ? 1 : 0.35,
              display: 'flex',
              alignItems: 'center',
            }}
            title="Next page (Down arrow)"
          >
            <ChevronDown size={14} />
          </button>

          {/* Divider */}
          <div style={{ width: '1px', height: '16px', backgroundColor: isNightMode ? '#333338' : '#DCDAD6', margin: '0 4px' }} />

          {/* Zoom Out */}
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={scale <= 0.6}
            style={{
              padding: '4px 6px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '3px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: scale > 0.6 ? 'pointer' : 'default',
              opacity: scale > 0.6 ? 1 : 0.35,
              display: 'flex',
              alignItems: 'center',
            }}
            title="Zoom out"
          >
            <ZoomOut size={13} />
          </button>

          {/* Zoom Percentage */}
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: isNightMode ? '#F4F4F5' : '#191919',
              minWidth: '40px',
              textAlign: 'center',
            }}
          >
            {Math.round(scale * 100)}%
          </span>

          {/* Zoom In */}
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={scale >= 3.0}
            style={{
              padding: '4px 6px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '3px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: scale < 3.0 ? 'pointer' : 'default',
              opacity: scale < 3.0 ? 1 : 0.35,
              display: 'flex',
              alignItems: 'center',
            }}
            title="Zoom in"
          >
            <ZoomIn size={13} />
          </button>

          {/* Fit Width button */}
          <button
            type="button"
            onClick={handleFitWidth}
            style={{
              padding: '3px 7px',
              backgroundColor: isNightMode ? '#242428' : '#FFFFFF',
              border: isNightMode ? '1px solid #3F3F46' : '1px solid #DCDAD6',
              borderRadius: '3px',
              fontSize: '10px',
              fontWeight: 600,
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: 'pointer',
              marginLeft: '2px',
            }}
            title="Fit to width"
          >
            Fit
          </button>

          {/* Divider */}
          <div style={{ width: '1px', height: '16px', backgroundColor: isNightMode ? '#333338' : '#DCDAD6', margin: '0 4px' }} />

          {/* Rotate */}
          <button
            type="button"
            onClick={handleRotate}
            style={{
              padding: '4px 6px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '3px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Rotate 90 degrees"
          >
            <RotateCw size={13} />
          </button>
        </div>

        {/* Right: View Mode, Night Mode, Highlights & Search */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {/* Continuous vs Single page toggle */}
          <div
            style={{
              display: 'flex',
              backgroundColor: isNightMode ? '#242428' : '#F7F6F5',
              padding: '2px',
              borderRadius: '4px',
              border: isNightMode ? '1px solid #333338' : '1px solid #E3E1DE',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('continuous')}
              style={{
                padding: '3px 7px',
                backgroundColor: viewMode === 'continuous' ? (isNightMode ? '#3F3F46' : '#FFFFFF') : 'transparent',
                border: 'none',
                borderRadius: '3px',
                color: viewMode === 'continuous' ? (isNightMode ? '#FFFFFF' : '#000000') : (isNightMode ? '#A1A1AA' : '#6B6966'),
                cursor: 'pointer',
                fontSize: '10px',
                fontWeight: 600,
                boxShadow: viewMode === 'continuous' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
              title="Continuous vertical scroll (all pages)"
            >
              Scroll
            </button>
            <button
              type="button"
              onClick={() => setViewMode('single')}
              style={{
                padding: '3px 7px',
                backgroundColor: viewMode === 'single' ? (isNightMode ? '#3F3F46' : '#FFFFFF') : 'transparent',
                border: 'none',
                borderRadius: '3px',
                color: viewMode === 'single' ? (isNightMode ? '#FFFFFF' : '#000000') : (isNightMode ? '#A1A1AA' : '#6B6966'),
                cursor: 'pointer',
                fontSize: '10px',
                fontWeight: 600,
                boxShadow: viewMode === 'single' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
              title="Single page view"
            >
              Single
            </button>
          </div>

          {/* Quick Highlight Counter */}
          {highlights.length > 0 && (
            <span
              style={{
                fontSize: '10px',
                fontWeight: 600,
                color: isNightMode ? '#A1A1AA' : '#6B6966',
                backgroundColor: isNightMode ? '#242428' : '#F7F6F5',
                padding: '2px 6px',
                borderRadius: '3px',
                border: isNightMode ? '1px solid #333338' : '1px solid #E3E1DE',
              }}
              title={`${highlights.length} saved highlight${highlights.length > 1 ? 's' : ''}`}
            >
              {highlights.length} highlights
            </span>
          )}

          {/* Mind's Eye Guided Spatial Simulation Button directly on PDF Viewer Toolbar */}
          {onOpenMindsEye && (
            <button
              type="button"
              onClick={() => {
                const textToUse = floatingSelection?.text || '';
                const ctxToUse = floatingSelection?.context || '';
                onOpenMindsEye(textToUse, ctxToUse);
              }}
              style={{
                padding: '4px 10px',
                backgroundColor: isNightMode ? '#1E293B' : '#191919',
                border: '1px solid',
                borderColor: isNightMode ? '#38BDF8' : '#000000',
                borderRadius: '4px',
                color: isNightMode ? '#38BDF8' : '#FFFFFF',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '11px',
                fontWeight: 700,
                boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                transition: 'opacity 0.15s ease',
              }}
              title="Launch Mind's Eye Guided Spatial Simulation for this page/problem"
              onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.85')}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
            >
              <Brain size={13} color={isNightMode ? '#38BDF8' : '#FFFFFF'} />
              <span>Mind's Eye</span>
            </button>
          )}

          {/* Find in Document Button */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(!isSearchOpen)}
            style={{
              padding: '3px 8px',
              backgroundColor: isSearchOpen ? (isNightMode ? '#27272A' : '#F0EEEB') : (isNightMode ? '#18181B' : '#FFFFFF'),
              border: '1px solid',
              borderColor: isSearchOpen ? (isNightMode ? '#52525B' : '#191919') : (isNightMode ? '#3F3F46' : '#DCDAD6'),
              borderRadius: '4px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
              fontWeight: 600,
            }}
            title="Find in document (Ctrl+F)"
          >
            <Search size={12} />
            <span>Find</span>
          </button>

          {/* Night Mode Toggle Button (Eye Care) - Icon only to save space */}
          <button
            type="button"
            onClick={toggleNightMode}
            style={{
              width: '26px',
              height: '24px',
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
            {isNightMode ? <Sun size={13} color="#FBBF24" /> : <Moon size={13} />}
          </button>
        </div>
      </div>

      {/* Floating In-Document Search Dialog (Adobe Acrobat / Chrome style) */}
      {isSearchOpen && (
        <div
          style={{
            position: 'absolute',
            top: '52px',
            right: '20px',
            zIndex: 100,
            backgroundColor: isNightMode ? '#1E1E22' : '#FFFFFF',
            border: isNightMode ? '1px solid #3F3F46' : '1px solid #DCDAD6',
            borderRadius: '6px',
            boxShadow: isNightMode ? '0 8px 24px rgba(0, 0, 0, 0.6)' : '0 8px 24px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0,0,0,0.06)',
            padding: '6px 10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'fadeIn 0.15s ease',
          }}
        >
          <Search size={13} color={isNightMode ? '#A1A1AA' : '#6B6966'} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (e.shiftKey && searchMatches.length > 0) {
                  const nextIdx = (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
                  setCurrentMatchIndex(nextIdx);
                  scrollToPage(searchMatches[nextIdx].page);
                } else {
                  handleExecuteSearch();
                }
              } else if (e.key === 'Escape') {
                setIsSearchOpen(false);
              }
            }}
            placeholder="Find in document..."
            autoFocus
            style={{
              width: '180px',
              border: 'none',
              outline: 'none',
              fontSize: '12px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              fontWeight: 500,
              backgroundColor: 'transparent',
            }}
          />
          {isSearching && <Loader2 size={12} className="animate-spin" color={isNightMode ? '#FFFFFF' : '#191919'} />}
          {searchMatches.length > 0 && !isSearching && (
            <span style={{ fontSize: '11px', color: isNightMode ? '#A1A1AA' : '#6B6966', whiteSpace: 'nowrap' }}>
              {currentMatchIndex + 1} of {searchMatches.length} pages
            </span>
          )}
          {searchMatches.length === 0 && searchQuery.trim() && !isSearching && (
            <span style={{ fontSize: '11px', color: '#DC2626', whiteSpace: 'nowrap' }}>
              0 matches
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              if (searchMatches.length === 0) return;
              const nextIdx = (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
              setCurrentMatchIndex(nextIdx);
              scrollToPage(searchMatches[nextIdx].page);
            }}
            disabled={searchMatches.length === 0}
            style={{
              background: 'none',
              border: 'none',
              cursor: searchMatches.length > 0 ? 'pointer' : 'default',
              padding: '2px',
              color: searchMatches.length > 0 ? (isNightMode ? '#F4F4F5' : '#191919') : (isNightMode ? '#52525B' : '#DCDAD6'),
              display: 'flex',
              alignItems: 'center',
            }}
            title="Previous match (Shift+Enter)"
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (searchMatches.length === 0) return;
              const nextIdx = (currentMatchIndex + 1) % searchMatches.length;
              setCurrentMatchIndex(nextIdx);
              scrollToPage(searchMatches[nextIdx].page);
            }}
            disabled={searchMatches.length === 0}
            style={{
              background: 'none',
              border: 'none',
              cursor: searchMatches.length > 0 ? 'pointer' : 'default',
              padding: '2px',
              color: searchMatches.length > 0 ? (isNightMode ? '#F4F4F5' : '#191919') : (isNightMode ? '#52525B' : '#DCDAD6'),
              display: 'flex',
              alignItems: 'center',
            }}
            title="Next match (Enter)"
          >
            <ChevronDown size={14} />
          </button>
          <div style={{ width: '1px', height: '14px', backgroundColor: isNightMode ? '#3F3F46' : '#E3E1DE' }} />
          <button
            type="button"
            onClick={() => {
              setIsSearchOpen(false);
              setSearchQuery('');
              setSearchMatches([]);
            }}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '2px',
              color: isNightMode ? '#A1A1AA' : '#6B6966',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Close find bar (Esc)"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* 2. ADOBE-LEVEL SPLIT VIEW (Thumbnails Drawer + Main Document Canvas) */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {/* Left: Collapsible Page Thumbnails Rail */}
        {showThumbnails && (
          <div
            style={{
              width: '180px',
              height: '100%',
              backgroundColor: isNightMode ? '#18181B' : '#FFFFFF',
              borderRight: isNightMode ? '1px solid #27272A' : '1px solid #DCDAD6',
              overflowY: 'auto',
              padding: '14px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              flexShrink: 0,
              boxShadow: isNightMode ? '1px 0 4px rgba(0,0,0,0.4)' : '1px 0 4px rgba(0,0,0,0.03)',
            }}
          >
            <div
              style={{
                fontSize: '10px',
                fontWeight: 700,
                color: isNightMode ? '#A1A1AA' : '#6B6966',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '2px',
                paddingLeft: '4px',
              }}
            >
              Thumbnails ({numPages})
            </div>

            {Array.from({ length: numPages }, (_, i) => i + 1).map((pNum) => (
              <PdfThumbnailItem
                key={pNum}
                pdfDoc={pdfDoc}
                pageNumber={pNum}
                isSelected={currentPage === pNum}
                isNightMode={isNightMode}
                onClick={() => scrollToPage(pNum)}
              />
            ))}
          </div>
        )}

        {/* Center: Main Scrollable PDF Viewport */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          onMouseUp={handleMouseUp}
          style={{
            flex: 1,
            height: '100%',
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '28px 16px 60px 16px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '24px',
            backgroundColor: isNightMode ? '#0F0F11' : '#EAE7E3',
            scrollbarWidth: 'thin',
          }}
        >
          {viewMode === 'continuous' ? (
            // Continuous Scroll Mode (All pages in sequence)
            Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <PdfPageItem
                key={pageNum}
                ref={(el) => {
                  pageRefs.current[pageNum - 1] = el;
                }}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                scale={scale}
                rotation={rotation}
                isCurrentPage={currentPage === pageNum}
                isNightMode={isNightMode}
              />
            ))
          ) : (
            // Single Page Mode
            <PdfPageItem
              ref={(el) => {
                pageRefs.current[currentPage - 1] = el;
              }}
              pdfDoc={pdfDoc}
              pageNumber={currentPage}
              scale={scale}
              rotation={rotation}
              isCurrentPage={true}
              isNightMode={isNightMode}
            />
          )}
        </div>
      </div>

      {/* 3. SIGNATURE ADOBE FLOATING SELECTION ACTION BAR */}
      {floatingSelection && (
        <div
          style={{
            position: 'fixed',
            left: floatingSelection.x,
            top: floatingSelection.y,
            zIndex: 10000,
            backgroundColor: '#191919',
            color: '#FFFFFF',
            borderRadius: '6px',
            padding: '3px 6px',
            fontSize: '11px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.15)',
            border: '1px solid #333333',
            userSelect: 'none',
            animation: 'fadeIn 0.12s ease',
          }}
        >
          {/* Action 1: Define with AI Copilot */}
          <button
            type="button"
            onClick={() => {
              onWordSelected(floatingSelection.text, floatingSelection.context, {
                x: floatingSelection.x,
                y: floatingSelection.y,
              });
              setFloatingSelection(null);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              borderRadius: '4px',
              padding: '4px 8px',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#333333')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            title="Look up instant technical meaning"
          >
            <Sparkles size={12} color="#FFFFFF" />
            <span>Define</span>
          </button>

          {/* Action: Mind's Eye Spatial Simulation */}
          {onOpenMindsEye && (
            <>
              <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />
              <button
                type="button"
                onClick={() => {
                  onOpenMindsEye(floatingSelection.text, floatingSelection.context);
                  setFloatingSelection(null);
                }}
                style={{
                  background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.22), rgba(99, 102, 241, 0.22))',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#38BDF8',
                  borderRadius: '4px',
                  padding: '4px 8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(56, 189, 248, 0.35)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(56, 189, 248, 0.22)';
                }}
                title="Guided Spatial Simulation: close eyes and visualize this concept"
              >
                <Brain size={12} color="#38BDF8" />
                <span>Mind's Eye</span>
              </button>
            </>
          )}

          <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />

          {/* Action 2: Highlight */}
          <button
            type="button"
            onClick={handleHighlightSelectedText}
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              borderRadius: '4px',
              padding: '4px 7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#333333')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            title="Highlight quote in document"
          >
            <Highlighter size={12} color="#FDE047" />
            <span>Highlight</span>
          </button>

          <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />

          {/* Action 3: Copy */}
          <button
            type="button"
            onClick={handleCopySelectedText}
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              borderRadius: '4px',
              padding: '4px 7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#333333')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            title="Copy to clipboard"
          >
            {copiedText ? <Check size={12} color="#4ADE80" /> : <Copy size={12} />}
            <span>{copiedText ? 'Copied' : 'Copy'}</span>
          </button>

          <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />

          {/* Action 4: Pronounce */}
          <button
            type="button"
            onClick={handlePronounceSelectedText}
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              borderRadius: '4px',
              padding: '4px 7px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#333333')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            title="Pronounce aloud"
          >
            <Volume2 size={12} />
          </button>

          {/* Close */}
          <button
            type="button"
            onClick={() => setFloatingSelection(null)}
            style={{
              background: 'none',
              border: 'none',
              color: '#999999',
              borderRadius: '4px',
              padding: '4px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Dismiss"
          >
            <X size={11} />
          </button>
        </div>
      )}
    </div>
  );
};

// -----------------------------------------------------------------------------
// Sub-component: High-Fidelity Miniature Page Thumbnail with Crisp Canvas
// -----------------------------------------------------------------------------
const PdfThumbnailItem: React.FC<{
  pdfDoc: any;
  pageNumber: number;
  isSelected: boolean;
  isNightMode?: boolean;
  onClick: () => void;
}> = ({ pdfDoc, pageNumber, isSelected, isNightMode, onClick }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendered, setRendered] = useState<boolean>(false);

  useEffect(() => {
    let isCancelled = false;
    let renderTask: any = null;

    const renderThumbnail = async () => {
      if (!pdfDoc || !canvasRef.current || rendered) return;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (isCancelled) return;

        const unscaledViewport = page.getViewport({ scale: 1.0 });
        const targetWidth = 120;
        const thumbScale = targetWidth / unscaledViewport.width;
        const viewport = page.getViewport({ scale: thumbScale });

        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('2d');
        if (!context) return;

        // Render at 1.5x DPR for razor-sharp thumbnail rendering
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({ canvasContext: context, viewport });
        await renderTask.promise;
        if (!isCancelled) {
          setRendered(true);
        }
      } catch (e: any) {
        if (e?.name !== 'RenderingCancelledException') {
          // ignore thumbnail errors gracefully
        }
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
  }, [pdfDoc, pageNumber, rendered]);

  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '4px',
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          width: '128px',
          minHeight: '166px',
          backgroundColor: isNightMode ? '#1C1C1F' : '#FFFFFF',
          border: '2px solid',
          borderColor: isSelected
            ? (isNightMode ? '#60A5FA' : '#000000')
            : (isNightMode ? '#2E2E33' : '#E3E1DE'),
          borderRadius: '4px',
          boxShadow: isSelected
            ? '0 4px 14px rgba(0, 0, 0, 0.25)'
            : '0 1px 3px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          transition: 'all 0.15s ease',
          position: 'relative',
        }}
        onMouseEnter={(e) => {
          if (!isSelected) e.currentTarget.style.borderColor = isNightMode ? '#52525B' : '#999692';
        }}
        onMouseLeave={(e) => {
          if (!isSelected) e.currentTarget.style.borderColor = isNightMode ? '#2E2E33' : '#E3E1DE';
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            display: rendered ? 'block' : 'none',
            maxWidth: '100%',
            height: 'auto',
            filter: isNightMode ? 'invert(0.92) hue-rotate(180deg) brightness(0.95) contrast(0.95)' : 'none',
          }}
        />
        {!rendered && (
          <div style={{ textAlign: 'center', color: isNightMode ? '#71717A' : '#999692' }}>
            <FileText size={22} color={isSelected ? (isNightMode ? '#60A5FA' : '#000000') : (isNightMode ? '#71717A' : '#999692')} />
            <div style={{ fontSize: '9px', marginTop: '3px', fontWeight: 600 }}>Page {pageNumber}</div>
          </div>
        )}
      </div>
      <span
        style={{
          fontSize: '10px',
          fontWeight: 600,
          color: isSelected
            ? (isNightMode ? '#60A5FA' : '#000000')
            : (isNightMode ? '#A1A1AA' : '#6B6966'),
        }}
      >
        {pageNumber}
      </span>
    </div>
  );
};

// -----------------------------------------------------------------------------
// Sub-component: High-DPI Virtualized Page Item with Selectable HTML TextLayer
// -----------------------------------------------------------------------------
interface PdfPageItemProps {
  pdfDoc: any;
  pageNumber: number;
  scale: number;
  rotation: number;
  isCurrentPage: boolean;
  isNightMode?: boolean;
}

const PdfPageItem = React.forwardRef<HTMLDivElement, PdfPageItemProps>(
  ({ pdfDoc, pageNumber, scale, rotation, isCurrentPage, isNightMode }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const textLayerRef = useRef<HTMLDivElement>(null);
    const renderTaskRef = useRef<any>(null);

    const [isRendered, setIsRendered] = useState<boolean>(false);
    const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number }>({
      width: 612 * scale,
      height: 792 * scale,
    });

    const renderPage = useCallback(async () => {
      if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {}
        renderTaskRef.current = null;
      }

      try {
        const page = await pdfDoc.getPage(pageNumber);
        const viewport = page.getViewport({ scale, rotation });

        setPageDimensions({ width: viewport.width, height: viewport.height });

        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;

        // Retina / Hi-DPI scaling: 1.5x devicePixelRatio for razor-sharp math & code rendering
        const dpr = Math.min(2.5, (window.devicePixelRatio || 1) * 1.5);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        // 1. Render PDF Canvas
        const renderTask = page.render({
          canvasContext: context,
          viewport,
        });
        renderTaskRef.current = renderTask;
        await renderTask.promise;

        // 2. Render TextLayer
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
        setIsRendered(true);
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.warn(`Error rendering page ${pageNumber}:`, err);
        }
      } finally {
        renderTaskRef.current = null;
      }
    }, [pdfDoc, pageNumber, scale, rotation]);

    useEffect(() => {
      renderPage();
    }, [renderPage]);

    return (
      <div
        ref={ref}
        data-page-number={pageNumber}
        style={{
          position: 'relative',
          backgroundColor: isNightMode ? '#18181A' : '#FFFFFF',
          width: `${pageDimensions.width}px`,
          minHeight: `${pageDimensions.height}px`,
          boxShadow: isNightMode
            ? '0 6px 28px rgba(0, 0, 0, 0.6), 0 1px 4px rgba(0, 0, 0, 0.4)'
            : '0 4px 20px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08)',
          borderRadius: '3px',
          border: isNightMode ? '1px solid #27272A' : '1px solid #DCDAD6',
          marginBottom: '16px',
        }}
      >
        {/* Subtle Adobe-style page number watermark badge */}
        <div
          style={{
            position: 'absolute',
            top: '-18px',
            right: '4px',
            fontSize: '10px',
            fontWeight: 600,
            color: isNightMode ? '#71717A' : '#6B6966',
            userSelect: 'none',
          }}
        >
          Page {pageNumber}
        </div>

        {/* Crisp vector canvas with Eye-Care Night Mode Filter */}
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            filter: isNightMode ? 'invert(0.92) hue-rotate(180deg) brightness(0.95) contrast(0.95)' : 'none',
            borderRadius: '3px',
          }}
        />

        {/* Selectable transparent text layer */}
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
      </div>
    );
  }
);

PdfPageItem.displayName = 'PdfPageItem';

export default InteractivePdfViewer;
