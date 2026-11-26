import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
} from 'lucide-react';
import api, { CourseDocumentDto } from '../../services/api';
import { GroqWordExplainerSidebar } from './GroqWordExplainerSidebar';
import { InteractivePdfViewer } from './InteractivePdfViewer';
import { PdfWhiteboard } from './PdfWhiteboard';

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
  const [isAiPanelOpen, setIsAiPanelOpen] = useState<boolean>(true);
  const [selectedWord, setSelectedWord] = useState<string>('');
  const [selectedTrigger, setSelectedTrigger] = useState<{ word: string; context?: string; id: number } | null>(null);
  const [pdfViewerMode, setPdfViewerMode] = useState<'interactive' | 'native'>('interactive');
  const [floatingPill, setFloatingPill] = useState<{ word: string; x: number; y: number } | null>(null);

  const handleWordSelect = useCallback((word: string, context?: string) => {
    if (!word || word.trim().length < 2) return;
    const clean = word.replace(/^[^\w]+|[^\w]+$/g, '').trim();
    if (clean.length >= 2) {
      setSelectedWord(clean);
      setIsAiPanelOpen(true);
      setSelectedTrigger({ word: clean, context, id: Date.now() });
    }
  }, []);

  const handleViewerMouseUp = useCallback((e: React.MouseEvent) => {
    // If in interactive PDF mode, InteractivePdfViewer manages selection & micro-toolbar directly
    if (pdfViewerMode === 'interactive' && activeTab === 'pdf') {
      return;
    }

    // Check if user selected any text inside the reader
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setFloatingPill(null);
        return;
      }
      const raw = sel.toString().trim();
      const cleaned = raw.replace(/^[^\w]+|[^\w]+$/g, '').trim();
      if (cleaned && cleaned.length >= 2 && cleaned.length <= 60 && !cleaned.includes('\n')) {
        let ctx = '';
        try {
          ctx = sel.anchorNode?.textContent?.slice(0, 150) || '';
        } catch {}
        handleWordSelect(cleaned, ctx);

        const rect = sel.getRangeAt(0)?.getBoundingClientRect();
        if (rect && rect.top > 0) {
          setFloatingPill({
            word: cleaned,
            x: Math.min(window.innerWidth - 240, Math.max(20, rect.left)),
            y: Math.max(10, rect.top - 38),
          });
        }
      } else {
        setFloatingPill(null);
      }
    }, 30);
  }, [handleWordSelect]);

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
          backgroundColor: '#FFFFFF',
          borderRadius: isFullscreen ? '0' : '8px',
          border: isFullscreen ? 'none' : '1px solid #DCDAD6',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: isFullscreen ? 'none' : '0 25px 50px rgba(0, 0, 0, 0.25)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header (Coursera Style) */}
        <div
          style={{
            padding: '14px 20px',
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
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
                backgroundColor: '#FEF2F2',
                border: '1px solid #FEE2E2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <FileText size={18} color="#DC2626" />
            </div>

            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: '#0F172A',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '480px',
                }}
              >
                {document.title}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                {courseTitle && (
                  <span style={{ fontSize: '11px', color: '#64748B' }}>
                    {courseTitle}
                  </span>
                )}
                {coursePlatform && (
                  <span
                    style={{
                      fontSize: '10px',
                      color: '#191919',
                      backgroundColor: '#F7F6F5',
                      border: '1px solid #E3E1DE',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      fontWeight: 600,
                    }}
                  >
                    {coursePlatform}
                  </span>
                )}
                {formattedSize && (
                  <span style={{ fontSize: '10px', color: '#6B6966' }}>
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
              backgroundColor: '#F7F6F5',
              padding: '3px',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('pdf');
              }}
              style={{
                backgroundColor: activeTab === 'pdf' ? '#FFFFFF' : 'transparent',
                color: activeTab === 'pdf' ? '#000000' : '#6B6966',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: activeTab === 'pdf' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <BookOpen size={13} color={activeTab === 'pdf' ? '#000000' : '#6B6966'} />
              <span>PDF Viewer</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('whiteboard');
                setIsSplitView(false);
              }}
              style={{
                backgroundColor: activeTab === 'whiteboard' ? '#FFFFFF' : 'transparent',
                color: activeTab === 'whiteboard' ? '#000000' : '#6B6966',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: activeTab === 'whiteboard' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                transition: 'all 0.15s ease',
              }}
              title="Dedicated infinite whiteboard for this PDF with Night Mode"
            >
              <PenTool size={13} color={activeTab === 'whiteboard' ? '#000000' : '#6B6966'} />
              <span>Whiteboard</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('text');
                setIsSplitView(false);
              }}
              style={{
                backgroundColor: activeTab === 'text' ? '#FFFFFF' : 'transparent',
                color: activeTab === 'text' ? '#000000' : '#6B6966',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: activeTab === 'text' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              <FileCode size={13} color={activeTab === 'text' ? '#000000' : '#6B6966'} />
              <span>Study Notes</span>
            </button>
          </div>

          {/* Right actions: View mode, AI Glossary, Download, Open New Tab, Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {activeTab === 'pdf' && blobUrl && !fetchError && (
              <div
                style={{
                  display: 'flex',
                  backgroundColor: '#F7F6F5',
                  padding: '2px',
                  borderRadius: '4px',
                  border: '1px solid #E3E1DE',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPdfViewerMode('interactive')}
                  style={{
                    backgroundColor: pdfViewerMode === 'interactive' ? '#FFFFFF' : 'transparent',
                    color: pdfViewerMode === 'interactive' ? '#000000' : '#6B6966',
                    border: 'none',
                    borderRadius: '3px',
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: pdfViewerMode === 'interactive' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                  title="Interactive text selection mode - double-click or drag on any word to get instant meaning"
                >
                  Interactive
                </button>
                <button
                  type="button"
                  onClick={() => setPdfViewerMode('native')}
                  style={{
                    backgroundColor: pdfViewerMode === 'native' ? '#FFFFFF' : 'transparent',
                    color: pdfViewerMode === 'native' ? '#000000' : '#6B6966',
                    border: 'none',
                    borderRadius: '3px',
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: pdfViewerMode === 'native' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                  title="Browser native PDF plugin view"
                >
                  Native
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsAiPanelOpen(!isAiPanelOpen)}
              style={{
                backgroundColor: isAiPanelOpen ? '#F0EEEB' : '#FFFFFF',
                color: '#191919',
                border: '1px solid',
                borderColor: isAiPanelOpen ? '#191919' : '#E3E1DE',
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
              title="Toggle AI Technical Glossary & Reading Copilot"
            >
              <Sparkles size={14} color="#000000" />
              <span>AI Meaning</span>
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
                backgroundColor: isSplitView ? '#F0EEEB' : '#FFFFFF',
                color: '#191919',
                border: '1px solid',
                borderColor: isSplitView ? '#191919' : '#E3E1DE',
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
              <Columns size={14} color={isSplitView ? '#000000' : '#6B6966'} />
              <span>{isSplitView ? 'Exit Split' : 'Split View'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              style={{
                backgroundColor: isFullscreen ? '#F0EEEB' : '#FFFFFF',
                color: '#191919',
                border: '1px solid',
                borderColor: isFullscreen ? '#191919' : '#E3E1DE',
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
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            <a
              href={downloadUrl}
              download={document.filename || `${document.title}.pdf`}
              style={{
                backgroundColor: '#000000',
                color: '#FFFFFF',
                border: '1px solid #000000',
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
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
            >
              <Download size={14} />
              <span>Download</span>
            </a>

            <button
              type="button"
              onClick={() => window.open(blobUrl || fileUrl, '_blank')}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#1E293B',
                border: '1px solid #CBD5E1',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
              title="Open in new browser tab / window"
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8FAFC')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
            >
              <ExternalLink size={14} />
              <span>New Tab</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                backgroundColor: 'transparent',
                color: '#64748B',
                border: 'none',
                borderRadius: '4px',
                padding: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginLeft: '4px',
              }}
              title="Close viewer (Esc)"
              onMouseEnter={(e) => (e.currentTarget.style.color = '#0F172A')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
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
            backgroundColor: '#F8FAFC',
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
            {/* Floating Quick Action Pill (Cognition Black & White Theme) */}
            {floatingPill && (
              <div
                style={{
                  position: 'fixed',
                  left: floatingPill.x,
                  top: floatingPill.y,
                  zIndex: 10000,
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  borderRadius: '6px',
                  padding: '6px 12px',
                  fontSize: '11px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)',
                  cursor: 'pointer',
                  border: '1px solid #333333',
                  fontFamily: 'var(--font-sans, "Inter", sans-serif)',
                }}
                onClick={() => {
                  setIsAiPanelOpen(true);
                  handleWordSelect(floatingPill.word);
                  setFloatingPill(null);
                }}
                title="Click to view definition"
              >
                <Sparkles size={12} color="#FFFFFF" />
                <span>Explain "{floatingPill.word.length > 20 ? floatingPill.word.slice(0, 20) + '...' : floatingPill.word}"</span>
              </div>
            )}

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
                  /* SPLIT VIEW: PDF on left (50%), Whiteboard on right (50%) */
                  <div style={{ flex: 1, width: '100%', height: '100%', display: 'flex', flexDirection: 'row', overflow: 'hidden' }}>
                    <div style={{ flex: 1, height: '100%', borderRight: '1px solid #DCDAD6', position: 'relative', overflow: 'hidden' }}>
                      <InteractivePdfViewer
                        blobUrl={blobUrl}
                        onWordSelected={handleWordSelect}
                        documentTitle={document.title}
                        documentId={document.id}
                      />
                    </div>
                    <div style={{ flex: 1, height: '100%', position: 'relative', overflow: 'hidden' }}>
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
                  backgroundColor: '#FFFFFF',
                  borderBottom: '1px solid #E2E8F0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, maxWidth: '380px' }}>
                  <Search size={14} color="#64748B" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search within document notes..."
                    style={{
                      width: '100%',
                      backgroundColor: '#F1F5F9',
                      border: '1px solid #CBD5E1',
                      borderRadius: '4px',
                      padding: '5px 10px',
                      fontSize: '12px',
                      color: '#1E293B',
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
                        color: '#64748B',
                        cursor: 'pointer',
                        padding: '2px',
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '11px', color: '#64748B' }}>
                    {document.extractedText ? `${document.extractedText.length.toLocaleString()} characters` : '0 characters'}
                  </span>

                  <button
                    type="button"
                    onClick={handleCopyText}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #CBD5E1',
                      borderRadius: '4px',
                      color: '#1E293B',
                      padding: '5px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                    title="Copy document text to clipboard"
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8FAFC')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                  >
                    {copied ? <Check size={13} color="#059669" /> : <Copy size={13} />}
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
                    if (text && text.length >= 2 && text.length <= 60 && !text.includes('\n')) {
                      let ctx = '';
                      try {
                        ctx = sel.anchorNode?.textContent?.slice(0, 150) || '';
                      } catch {}
                      handleWordSelect(text, ctx);
                    }
                  }, 30);
                }}
                onDoubleClick={() => {
                  setTimeout(() => {
                    const sel = window.getSelection();
                    if (!sel || sel.isCollapsed) return;
                    const text = sel.toString().trim();
                    if (text && text.length >= 2 && text.length <= 60) {
                      handleWordSelect(text);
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

          {/* AI Reading Assistant Sidebar */}
          <GroqWordExplainerSidebar
            isOpen={isAiPanelOpen}
            onToggle={() => setIsAiPanelOpen(!isAiPanelOpen)}
            documentTitle={document.title}
            documentId={document.id}
            extractedText={document.extractedText}
            selectedTrigger={selectedTrigger}
            externalSelectedWord={selectedWord}
          />

          {/* Collapsed State Ribbon Button (Cognition Warm Stone Theme) */}
          {!isAiPanelOpen && (
            <button
              type="button"
              onClick={() => setIsAiPanelOpen(true)}
              style={{
                width: '32px',
                height: '100%',
                backgroundColor: '#F7F6F5',
                border: 'none',
                borderLeft: '1px solid #E3E1DE',
                color: '#191919',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                padding: '12px 4px',
                transition: 'background-color 0.15s',
              }}
              title="Expand AI Reading Copilot"
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F0EEEB')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#F7F6F5')}
            >
              <Sparkles size={14} color="#000000" />
              <span
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'mixed',
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                }}
              >
                AI Meaning
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default PdfReaderModal;
