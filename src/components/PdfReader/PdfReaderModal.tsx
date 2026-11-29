import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  X,
  Download,
  ExternalLink,
  FileText,
  BookOpen,
  Copy,
  Check,
  Search,
  Loader2,
  AlertCircle,
  FileCode,
  Sparkles,
  Maximize2,
  Minimize2,
  PenTool,
  Columns,
  Brain,
} from 'lucide-react';
import api, { CourseDocumentDto } from '../../services/api';
import { FloatingAiDefinitionCard, SelectedTextPosition } from './FloatingAiDefinitionCard';
import { InteractivePdfViewer } from './InteractivePdfViewer';
import { PdfWhiteboard } from './PdfWhiteboard';
import { MindsEyeModal } from './MindsEyeModal';

interface PdfReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: CourseDocumentDto | null;
  courseTitle?: string;
  coursePlatform?: string;
}

export const PdfReaderModal: React.FC<PdfReaderModalProps> = ({
  isOpen,
  onClose,
  document,
  courseTitle,
  coursePlatform,
}) => {
  const [activeTab, setActiveTab] = useState<'pdf' | 'whiteboard' | 'text'>('pdf');
  const [isSplitView, setIsSplitView] = useState<boolean>(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [selectedWord, setSelectedWord] = useState<string>('');
  const [pdfViewerMode, setPdfViewerMode] = useState<'interactive' | 'native'>('interactive');

  // Floating AI Definition Card State (Dark Mode, placed beside selected text)
  const [floatingCard, setFloatingCard] = useState<{
    word: string;
    context?: string;
    position: SelectedTextPosition | null;
  } | null>(null);

  // Mind's Eye Guided Spatial Simulation Modal State
  const [mindsEyeTarget, setMindsEyeTarget] = useState<{
    content: string;
    context?: string;
  } | null>(null);

  // Context-enriching Mind's Eye opener (Expands 2 sentences into the full problem statement)
  const handleOpenMindsEye = useCallback((content: string, immediateContext?: string) => {
    let enrichedContext = immediateContext || '';
    if (document?.extractedText) {
      const fullText = document.extractedText;
      const cleanContent = content.trim();
      const searchTarget = cleanContent.length > 40 ? cleanContent.slice(0, 40) : cleanContent;
      const idx = fullText.toLowerCase().indexOf(searchTarget.toLowerCase());
      if (idx !== -1) {
        // Expand window: 1200 chars before (catches problem title/description) + 1800 chars after (examples/constraints)
        const start = Math.max(0, idx - 1200);
        const end = Math.min(fullText.length, idx + cleanContent.length + 1800);
        enrichedContext = fullText.slice(start, end);
      } else {
        enrichedContext = (immediateContext ? immediateContext + '\n\n' : '') + fullText.slice(0, 2500);
      }
    }

    setMindsEyeTarget({
      content,
      context: enrichedContext,
    });
  }, [document?.extractedText]);

  // Split View Resizer: Draggable split ratio (20% to 80%, default 50%)
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('pdf_whiteboard_split_ratio');
      if (saved) {
        const val = parseFloat(saved);
        if (!isNaN(val) && val >= 20 && val <= 80) return val;
      }
    } catch {}
    return 50;
  });
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  // Handle Splitter Dragging
  const handleSplitMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingSplit(true);
  };

  useEffect(() => {
    if (!isDraggingSplit) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPercent = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(80, Math.max(20, Math.round(rawPercent * 10) / 10));
      setSplitRatio(clamped);
    };

    const handleMouseUp = () => {
      setIsDraggingSplit(false);
      try {
        localStorage.setItem('pdf_whiteboard_split_ratio', splitRatio.toString());
      } catch {}
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplit, splitRatio]);

  const handleWordSelect = useCallback(
    (word: string, context?: string, position?: SelectedTextPosition) => {
      if (!word || word.trim().length < 2) return;
      const clean = word.replace(/^[^\w]+|[^\w]+$/g, '').trim();
      if (clean.length >= 2) {
        setSelectedWord(clean);
        setFloatingCard({
          word: clean,
          context,
          position: position || null,
        });
      }
    },
    []
  );

  const handleCardHighlight = useCallback(
    (textToHighlight: string) => {
      if (!document?.id) return;
      try {
        const key = `pdf_highlights_${document.id}`;
        const stored = localStorage.getItem(key);
        const existing = stored ? JSON.parse(stored) : [];
        const newHighlight = {
          id: `hl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          text: textToHighlight,
          page: 1,
          color: '#FEF08A',
          createdAt: Date.now(),
        };
        localStorage.setItem(key, JSON.stringify([newHighlight, ...existing]));
        window.dispatchEvent(new CustomEvent('pdf-highlights-updated'));
      } catch {}
    },
    [document?.id]
  );

  const handleViewerMouseUp = useCallback(
    (e: React.MouseEvent) => {
      // If in interactive PDF mode, InteractivePdfViewer manages selection coordinates directly
      if (pdfViewerMode === 'interactive' && activeTab === 'pdf') {
        return;
      }

      // Check if user selected any text inside the reader or study notes tab
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) return;
        const raw = sel.toString().trim();
        const cleaned = raw.replace(/^[^\w]+|[^\w]+$/g, '').trim();
        if (cleaned && cleaned.length >= 2 && cleaned.length <= 80 && !cleaned.includes('\n\n')) {
          let ctx = '';
          try {
            ctx = sel.anchorNode?.textContent?.slice(0, 150) || '';
          } catch {}

          const range = sel.getRangeAt(0);
          const rect = range?.getBoundingClientRect();

          handleWordSelect(
            cleaned,
            ctx,
            rect
              ? {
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
                }
              : undefined
          );
        }
      }, 30);
    },
    [handleWordSelect, pdfViewerMode, activeTab]
  );

  const fileUrl = useMemo(() => {
    if (!document) return '';
    return api.getDocumentFileUrl(document.courseId, document.id, false);
  }, [document]);

  const downloadUrl = useMemo(() => {
    if (!document) return '';
    return api.getDocumentFileUrl(document.courseId, document.id, true);
  }, [document]);

  // Fetch the PDF as a Blob to create a same-origin blob: URL
  useEffect(() => {
    if (!isOpen || !document || !fileUrl) {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        setBlobUrl(null);
      }
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setFetchError(null);

    fetch(fileUrl)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Server returned HTTP ${res.status}: ${res.statusText}`);
        }
        return res.blob();
      })
      .then((blob) => {
        if (!isMounted) return;
        const objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Failed to fetch PDF blob, will offer fallback text mode:', err);
        setFetchError(err.message || 'Failed to load PDF');
        setIsLoading(false);
        if (document.extractedText) {
          setActiveTab('text');
        }
      });

    return () => {
      isMounted = false;
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [isOpen, document?.id, fileUrl]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if (e.key === 'Escape') {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      }

      if (e.key === 'f' || e.key === 'F') {
        const target = e.target as HTMLElement;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isFullscreen, onClose]);

  if (!isOpen || !document) return null;

  const handleCopyText = async () => {
    if (!document.extractedText) return;
    try {
      await navigator.clipboard.writeText(document.extractedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      console.warn('Failed to copy to clipboard', e);
    }
  };

  const formattedSize = document.fileSize
    ? document.fileSize > 1024 * 1024
      ? `${(document.fileSize / (1024 * 1024)).toFixed(1)} MB`
      : `${(document.fileSize / 1024).toFixed(1)} KB`
    : '';

  const textLines = (document.extractedText || '').split('\n');
  const filteredLines = searchQuery.trim()
    ? textLines.filter((l) => l.toLowerCase().includes(searchQuery.toLowerCase()))
    : textLines;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isFullscreen ? '0' : '16px',
        boxSizing: 'border-box',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: isFullscreen ? '100vw' : '96vw',
          height: isFullscreen ? '100vh' : '96vh',
          backgroundColor: '#0E0E11',
          borderRadius: isFullscreen ? '0' : '8px',
          border: isFullscreen ? 'none' : '1px solid #27272A',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: isFullscreen ? 'none' : '0 25px 60px rgba(0, 0, 0, 0.7)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header (Dark Mode) */}
        <div
          style={{
            padding: '12px 20px',
            backgroundColor: '#141418',
            borderBottom: '1px solid #232328',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
            gap: '12px',
          }}
        >
          {/* Left info: Icon, title, badges */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '6px',
                backgroundColor: '#271717',
                border: '1px solid #451D1D',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <FileText size={18} color="#F87171" />
            </div>

            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: '#F4F4F5',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '480px',
                  letterSpacing: '-0.01em',
                }}
                title={document.title}
              >
                {document.title}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                {courseTitle && (
                  <span style={{ fontSize: '11px', color: '#94A3B8' }}>
                    {courseTitle}
                  </span>
                )}
                {coursePlatform && (
                  <span
                    style={{
                      fontSize: '10px',
                      color: '#D4D4D8',
                      backgroundColor: '#1E1E24',
                      border: '1px solid #2E2E38',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      fontWeight: 600,
                    }}
                  >
                    {coursePlatform}
                  </span>
                )}
                {formattedSize && (
                  <span style={{ fontSize: '10px', color: '#71717A' }}>
                    • {formattedSize}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Center: Tab Switcher (PDF View vs Whiteboard vs Text / Study Notes) */}
          <div
            style={{
              display: 'flex',
              backgroundColor: '#1C1C22',
              padding: '3px',
              borderRadius: '6px',
              border: '1px solid #2A2A33',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('pdf');
              }}
              style={{
                backgroundColor: activeTab === 'pdf' ? '#2A2A36' : 'transparent',
                color: activeTab === 'pdf' ? '#FFFFFF' : '#94A3B8',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: activeTab === 'pdf' ? '0 1px 3px rgba(0,0,0,0.4)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <BookOpen size={13} color={activeTab === 'pdf' ? '#FFFFFF' : '#94A3B8'} />
              <span>PDF Viewer</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('whiteboard');
                setIsSplitView(false);
              }}
              style={{
                backgroundColor: activeTab === 'whiteboard' ? '#2A2A36' : 'transparent',
                color: activeTab === 'whiteboard' ? '#FFFFFF' : '#94A3B8',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: activeTab === 'whiteboard' ? '0 1px 3px rgba(0,0,0,0.4)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title="Dedicated infinite whiteboard for this PDF with Night Mode"
            >
              <PenTool size={13} color={activeTab === 'whiteboard' ? '#FFFFFF' : '#94A3B8'} />
              <span>Whiteboard</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('text');
                setIsSplitView(false);
              }}
              style={{
                backgroundColor: activeTab === 'text' ? '#2A2A36' : 'transparent',
                color: activeTab === 'text' ? '#FFFFFF' : '#94A3B8',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: activeTab === 'text' ? '0 1px 3px rgba(0,0,0,0.4)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <FileCode size={13} color={activeTab === 'text' ? '#FFFFFF' : '#94A3B8'} />
              <span>Study Notes</span>
            </button>

            {/* Mind's Eye Guided Spatial Simulation Tab Button */}
            <button
              type="button"
              onClick={() => {
                // If user selected a specific phrase or word, pass it;
                // Otherwise pass empty string so MindsEyeModal opens the Topic Chooser for the user to pick any topic!
                const topicContent = selectedWord ? selectedWord : '';
                handleOpenMindsEye(topicContent, document.extractedText || '');
              }}
              style={{
                backgroundColor: mindsEyeTarget ? 'rgba(56, 189, 248, 0.25)' : 'rgba(56, 189, 248, 0.12)',
                color: '#38BDF8',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
              title="Launch Mind's Eye Guided Spatial Simulation for this problem/topic"
            >
              <Brain size={14} color="#38BDF8" />
              <span>Mind's Eye</span>
            </button>
          </div>

          {/* Right actions: View mode, AI Glossary, Split View, Fullscreen, Download, Open New Tab, Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {activeTab === 'pdf' && blobUrl && !fetchError && (
              <div
                style={{
                  display: 'flex',
                  backgroundColor: '#1C1C22',
                  padding: '2px',
                  borderRadius: '4px',
                  border: '1px solid #2A2A33',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPdfViewerMode('interactive')}
                  style={{
                    backgroundColor: pdfViewerMode === 'interactive' ? '#2A2A36' : 'transparent',
                    color: pdfViewerMode === 'interactive' ? '#FFFFFF' : '#94A3B8',
                    border: 'none',
                    borderRadius: '3px',
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: pdfViewerMode === 'interactive' ? '0 1px 2px rgba(0,0,0,0.4)' : 'none',
                  }}
                  title="Interactive text selection mode - double-click or drag on any word to get instant meaning"
                >
                  Interactive
                </button>
                <button
                  type="button"
                  onClick={() => setPdfViewerMode('native')}
                  style={{
                    backgroundColor: pdfViewerMode === 'native' ? '#2A2A36' : 'transparent',
                    color: pdfViewerMode === 'native' ? '#FFFFFF' : '#94A3B8',
                    border: 'none',
                    borderRadius: '3px',
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: pdfViewerMode === 'native' ? '0 1px 2px rgba(0,0,0,0.4)' : 'none',
                  }}
                  title="Browser native PDF plugin view"
                >
                  Native
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (floatingCard) {
                  setFloatingCard(null);
                } else {
                  setFloatingCard({
                    word: selectedWord || 'WAL',
                    position: null,
                  });
                }
              }}
              style={{
                backgroundColor: floatingCard ? '#282834' : '#1C1C22',
                color: floatingCard ? '#FBBF24' : '#E2E8F0',
                border: '1px solid',
                borderColor: floatingCard ? '#FBBF24' : '#2A2A33',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
              title="Toggle AI Technical Meaning Card (Dark Mode)"
            >
              <Sparkles size={14} color={floatingCard ? '#FBBF24' : '#94A3B8'} />
              <span>AI Meaning</span>
            </button>

            {/* Mind's Eye Guided Spatial Simulation Button */}
            <button
              type="button"
              onClick={() => {
                const topicContent = selectedWord || document.title || 'Algorithmic Problem';
                handleOpenMindsEye(topicContent, document.extractedText?.slice(0, 2500) || '');
              }}
              style={{
                backgroundColor: '#1C1C22',
                color: '#38BDF8',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
              title="Launch Mind's Eye Spatial Simulation for this topic / problem"
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#252530')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#1C1C22')}
            >
              <Brain size={14} color="#38BDF8" />
              <span>Mind's Eye</span>
            </button>

            {/* Split Screen Toggle (Read PDF + Sketch on Whiteboard) */}
            <button
              type="button"
              onClick={() => {
                if (!isSplitView) {
                  setIsSplitView(true);
                  setActiveTab('pdf');
                } else {
                  setIsSplitView(false);
                }
              }}
              style={{
                backgroundColor: isSplitView ? '#2563EB' : '#1C1C22',
                color: isSplitView ? '#FFFFFF' : '#E2E8F0',
                border: '1px solid',
                borderColor: isSplitView ? '#3B82F6' : '#2A2A33',
                borderRadius: '4px',
                padding: '6px 11px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                transition: 'all 0.15s ease',
              }}
              title={isSplitView ? 'Exit Split View (Show full PDF)' : 'Split View: Read PDF and sketch on Whiteboard side-by-side'}
            >
              <Columns size={14} color={isSplitView ? '#FFFFFF' : '#94A3B8'} />
              <span>{isSplitView ? 'Exit Split' : 'Split View'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              style={{
                backgroundColor: isFullscreen ? '#2A2A36' : '#1C1C22',
                color: isFullscreen ? '#FFFFFF' : '#E2E8F0',
                border: '1px solid',
                borderColor: isFullscreen ? '#3F3F4E' : '#2A2A33',
                borderRadius: '4px',
                padding: '6px 11px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                transition: 'all 0.15s ease',
              }}
              title={isFullscreen ? 'Exit Fullscreen Reading Mode (F / Esc)' : 'Enter Edge-to-Edge Fullscreen Reading Mode (F)'}
            >
              {isFullscreen ? <Minimize2 size={14} color="#FFFFFF" /> : <Maximize2 size={14} color="#94A3B8" />}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            <a
              href={downloadUrl}
              download={document.filename || `${document.title}.pdf`}
              style={{
                backgroundColor: '#27272A',
                color: '#FFFFFF',
                border: '1px solid #3F3F46',
                borderRadius: '4px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                textDecoration: 'none',
                boxShadow: 'none',
                transition: 'background-color 0.15s',
              }}
              title="Download original PDF file"
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#3F3F46')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#27272A')}
            >
              <Download size={14} />
              <span>Download</span>
            </a>

            <button
              type="button"
              onClick={() => window.open(blobUrl || fileUrl, '_blank')}
              style={{
                backgroundColor: '#1C1C22',
                color: '#E2E8F0',
                border: '1px solid #2A2A33',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                transition: 'background-color 0.15s',
              }}
              title="Open in new browser tab / window"
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#2A2A36')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#1C1C22')}
            >
              <ExternalLink size={14} />
              <span>New Tab</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                backgroundColor: 'transparent',
                color: '#94A3B8',
                border: 'none',
                borderRadius: '4px',
                padding: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginLeft: '4px',
                transition: 'all 0.15s',
              }}
              title="Close viewer (Esc)"
              onMouseEnter={(e) => {
                e.currentTarget.style.color = '#FFFFFF';
                e.currentTarget.style.backgroundColor = '#2A2A36';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = '#94A3B8';
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div
          style={{
            flex: 1,
            width: '100%',
            height: '100%',
            backgroundColor: '#0E0E11',
            position: 'relative',
            display: 'flex',
            flexDirection: 'row',
            overflow: 'hidden',
          }}
        >
          {/* Main Viewer Area (PDF / Text) */}
          <div
            style={{
              flex: 1,
              height: '100%',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onMouseUp={handleViewerMouseUp}
          >

            {/* TAB 1: PDF VIEWER */}
          {activeTab === 'pdf' && (
            <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative' }}>
              {isLoading ? (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '12px',
                    color: '#64748B',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <Loader2 size={32} className="animate-spin" color="#000000" />
                  <span style={{ fontSize: '13px', fontWeight: 500 }}>Loading course document...</span>
                </div>
              ) : fetchError ? (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '14px',
                    color: '#191919',
                    backgroundColor: '#FFFFFF',
                    padding: '24px',
                    textAlign: 'center',
                  }}
                >
                  <AlertCircle size={40} color="#DC2626" />
                  <div style={{ fontSize: '16px', fontWeight: 700 }}>Unable to load PDF directly</div>
                  <div style={{ fontSize: '13px', color: '#6B6966', maxWidth: '440px' }}>
                    {fetchError}. You can switch to the <strong>Study Notes & Text</strong> tab to read the complete contents, or download the file directly.
                  </div>
                  <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setActiveTab('text')}
                      style={{
                        backgroundColor: '#000000',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '4px',
                        padding: '8px 16px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Read Study Notes Instead
                    </button>
                    <a
                      href={downloadUrl}
                      download={document.filename || `${document.title}.pdf`}
                      style={{
                        backgroundColor: '#F7F6F5',
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                        borderRadius: '4px',
                        padding: '8px 16px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        textDecoration: 'none',
                      }}
                    >
                      Download PDF File
                    </a>
                  </div>
                </div>
              ) : blobUrl ? (
                isSplitView ? (
                  /* SPLIT VIEW: Resizable PDF on left, Draggable Divider, Whiteboard on right */
                  <div
                    ref={splitContainerRef}
                    style={{
                      flex: 1,
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'row',
                      overflow: 'hidden',
                      position: 'relative',
                      userSelect: isDraggingSplit ? 'none' : 'auto',
                    }}
                  >
                    {/* Left Pane: PDF Viewer */}
                    <div
                      style={{
                        width: `calc(${splitRatio}% - 4px)`,
                        height: '100%',
                        position: 'relative',
                        overflow: 'hidden',
                        pointerEvents: isDraggingSplit ? 'none' : 'auto',
                      }}
                    >
                      <InteractivePdfViewer
                        blobUrl={blobUrl}
                        onWordSelected={handleWordSelect}
                        onOpenMindsEye={handleOpenMindsEye}
                        documentTitle={document.title}
                        documentId={document.id}
                      />
                    </div>

                    {/* Draggable Divider Bar */}
                    <div
                      onMouseDown={handleSplitMouseDown}
                      onDoubleClick={() => setSplitRatio(50)}
                      title="Drag to resize PDF / Whiteboard split ratio (Double-click to reset 50/50)"
                      style={{
                        width: '8px',
                        height: '100%',
                        cursor: 'col-resize',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isDraggingSplit ? '#27272A' : '#18181D',
                        borderLeft: '1px solid #27272A',
                        borderRight: '1px solid #27272A',
                        zIndex: 20,
                        position: 'relative',
                        flexShrink: 0,
                        transition: isDraggingSplit ? 'none' : 'background-color 0.15s ease',
                      }}
                    >
                      {/* Visual Grip Handle */}
                      <div
                        style={{
                          width: '4px',
                          height: '32px',
                          borderRadius: '2px',
                          backgroundColor: isDraggingSplit ? '#3B82F6' : '#52525B',
                          transition: 'background-color 0.15s ease',
                        }}
                      />
                    </div>

                    {/* Right Pane: Whiteboard */}
                    <div
                      style={{
                        width: `calc(${100 - splitRatio}% - 4px)`,
                        height: '100%',
                        position: 'relative',
                        overflow: 'hidden',
                        pointerEvents: isDraggingSplit ? 'none' : 'auto',
                      }}
                    >
                      <PdfWhiteboard
                        documentId={document.id}
                        documentTitle={document.title}
                        isSplitView={true}
                        onToggleSplitView={() => setIsSplitView(false)}
                      />
                    </div>
                  </div>
                ) : (
                  /* SINGLE VIEW: PDF 100% */
                  pdfViewerMode === 'interactive' ? (
                    <InteractivePdfViewer
                      blobUrl={blobUrl}
                      onWordSelected={handleWordSelect}
                      onOpenMindsEye={handleOpenMindsEye}
                      documentTitle={document.title}
                      documentId={document.id}
                    />
                  ) : (
                    <object
                      data={blobUrl}
                      type="application/pdf"
                      style={{
                        width: '100%',
                        height: '100%',
                        border: 'none',
                        display: 'block',
                        backgroundColor: '#F7F6F5',
                      }}
                    >
                      <iframe
                        src={blobUrl}
                        title={document.title}
                        style={{
                          width: '100%',
                          height: '100%',
                          border: 'none',
                          backgroundColor: '#F7F6F5',
                        }}
                      >
                        <div
                          style={{
                            padding: '30px',
                            textAlign: 'center',
                            color: '#191919',
                            backgroundColor: '#FFFFFF',
                          }}
                        >
                          Your browser does not support embedding PDFs directly.
                          <div style={{ marginTop: '10px' }}>
                            <a
                              href={downloadUrl}
                              download={document.filename || `${document.title}.pdf`}
                              style={{ color: '#000000', fontWeight: 600 }}
                            >
                              Click here to download the PDF
                            </a>
                          </div>
                        </div>
                      </iframe>
                    </object>
                  )
                )
              ) : null}
            </div>
          )}

          {/* TAB 2: DEDICATED FULL-CANVAS WHITEBOARD */}
          {activeTab === 'whiteboard' && (
            <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
              <PdfWhiteboard
                documentId={document.id}
                documentTitle={document.title}
                isSplitView={false}
              />
            </div>
          )}

          {/* TAB 2: STUDY NOTES & EXTRACTED TEXT */}
          {activeTab === 'text' && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                backgroundColor: '#F8FAFC',
              }}
            >
              {/* Text toolbar */}
              <div
                style={{
                  padding: '10px 20px',
                  backgroundColor: '#141418',
                  borderBottom: '1px solid #232328',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, maxWidth: '380px' }}>
                  <Search size={14} color="#94A3B8" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search within document notes..."
                    style={{
                      width: '100%',
                      backgroundColor: '#1C1C22',
                      border: '1px solid #2A2A33',
                      borderRadius: '4px',
                      padding: '5px 10px',
                      fontSize: '12px',
                      color: '#F4F4F5',
                      outline: 'none',
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '2px',
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '11px', color: '#94A3B8' }}>
                    {document.extractedText ? `${document.extractedText.length.toLocaleString()} characters` : '0 characters'}
                  </span>

                  <button
                    type="button"
                    onClick={handleCopyText}
                    style={{
                      backgroundColor: '#1C1C22',
                      border: '1px solid #2A2A33',
                      borderRadius: '4px',
                      color: '#E2E8F0',
                      padding: '5px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                    title="Copy document text to clipboard"
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#2A2A36')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#1C1C22')}
                  >
                    {copied ? <Check size={13} color="#10B981" /> : <Copy size={13} />}
                    <span>{copied ? 'Copied!' : 'Copy Notes'}</span>
                  </button>
                </div>
              </div>

              {/* Text content view */}
              <div
                onMouseUp={() => {
                  setTimeout(() => {
                    const sel = window.getSelection();
                    if (!sel || sel.isCollapsed) return;
                    const text = sel.toString().trim();
                    if (text && text.length >= 2 && text.length <= 80 && !text.includes('\n\n')) {
                      let ctx = '';
                      try {
                        ctx = sel.anchorNode?.textContent?.slice(0, 150) || '';
                      } catch {}
                      const range = sel.getRangeAt(0);
                      const rect = range?.getBoundingClientRect();
                      handleWordSelect(
                        text,
                        ctx,
                        rect
                          ? {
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
                            }
                          : undefined
                      );
                    }
                  }, 30);
                }}
                onDoubleClick={() => {
                  setTimeout(() => {
                    const sel = window.getSelection();
                    if (!sel || sel.isCollapsed) return;
                    const text = sel.toString().trim();
                    if (text && text.length >= 2 && text.length <= 80) {
                      const range = sel.getRangeAt(0);
                      const rect = range?.getBoundingClientRect();
                      handleWordSelect(
                        text,
                        undefined,
                        rect
                          ? {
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
                            }
                          : undefined
                      );
                    }
                  }, 30);
                }}
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  padding: '28px 36px',
                  lineHeight: '1.75',
                  color: '#334155',
                  fontSize: '14px',
                  fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                }}
              >
                {document.extractedText ? (
                  <div
                    style={{
                      maxWidth: '920px',
                      margin: '0 auto',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      padding: '32px 40px',
                      whiteSpace: 'pre-wrap',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                    }}
                  >
                    {searchQuery.trim() ? (
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: '#191919', marginBottom: '14px' }}>
                          Found {filteredLines.length} matching lines for "{searchQuery}":
                        </div>
                        {filteredLines.map((line, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: '4px 0',
                              borderBottom: '1px solid #F1F5F9',
                              fontFamily: 'ui-monospace, monospace',
                              fontSize: '13px',
                              color: '#0F172A',
                            }}
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    ) : (
                      document.extractedText
                    )}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '60px 20px', color: '#64748B' }}>
                    No extracted text notes available for this document.
                  </div>
                )}
              </div>
            </div>
          )}
          </div>

          {/* Floating Dark Mode AI Meaning Card directly beside selected text in PDF */}
          {floatingCard && (
            <FloatingAiDefinitionCard
              word={floatingCard.word}
              context={floatingCard.context}
              documentTitle={document.title}
              position={floatingCard.position}
              onClose={() => setFloatingCard(null)}
              onHighlight={handleCardHighlight}
              onOpenMindsEye={handleOpenMindsEye}
            />
          )}

          {/* Mind's Eye Guided Spatial Simulation Modal */}
          {mindsEyeTarget && (
            <MindsEyeModal
              selectedContent={mindsEyeTarget.content}
              contextText={mindsEyeTarget.context}
              documentTitle={document?.title}
              documentText={document?.extractedText || ''}
              isOpen={true}
              onClose={() => setMindsEyeTarget(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default PdfReaderModal;
