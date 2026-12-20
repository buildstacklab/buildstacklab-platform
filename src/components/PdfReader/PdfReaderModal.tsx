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
  Video,
} from 'lucide-react';
import api, { CourseDocumentDto } from '../../services/api';
import { FloatingAiDefinitionCard, SelectedTextPosition } from './FloatingAiDefinitionCard';
import { InteractivePdfViewer } from './InteractivePdfViewer';
import { PdfWhiteboard } from './PdfWhiteboard';
import { TeachingWhiteboard } from './TeachingWhiteboard';
import { MindsEyeModal } from './MindsEyeModal';
import { ResizableSplitPane } from '../Common/ResizableSplitPane';
import { SegmentedTabs } from '../Common/SegmentedTabs';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import { appendPdfHighlight } from '../../hooks/usePdfHighlights';
import { cleanSelectedTerm, extractTextSelection } from './utils/selection';

interface PdfReaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: CourseDocumentDto | null;
  directFileUrl?: string;
  courseTitle?: string;
  coursePlatform?: string;
}

export const PdfReaderModal: React.FC<PdfReaderModalProps> = ({
  isOpen,
  onClose,
  document: doc,
  directFileUrl,
  courseTitle,
  coursePlatform,
}) => {
  const [tabState, setTabState] = useState<{ docId?: string; tab: 'pdf' | 'whiteboard' | 'teach' | 'text' }>({
    docId: doc?.id,
    tab: 'pdf',
  });
  const [isSplitView, setIsSplitView] = useState(false);
  const [fetchState, setFetchState] = useState<{
    key: string;
    blobUrl: string | null;
    error: string | null;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedWord, setSelectedWord] = useState('');
  const [pdfViewerMode, setPdfViewerMode] = useState<'interactive' | 'native'>('interactive');
  const [floatingCard, setFloatingCard] = useState<{ word: string; context?: string; position: SelectedTextPosition | null } | null>(null);
  const [mindsEyeTarget, setMindsEyeTarget] = useState<{ content: string; context?: string } | null>(null);

  const fileUrl = useMemo(
    () => directFileUrl || (doc ? api.getDocumentFileUrl(doc.courseId, doc.id, false) : ''),
    [directFileUrl, doc]
  );
  const downloadUrl = useMemo(
    () => directFileUrl || (doc ? api.getDocumentFileUrl(doc.courseId, doc.id, true) : ''),
    [directFileUrl, doc]
  );
  const fetchKey = isOpen && doc && fileUrl ? `${doc.id}:${fileUrl}` : '';
  const activeFetch = fetchKey && fetchState?.key === fetchKey ? fetchState : null;
  const blobUrl = activeFetch?.blobUrl ?? null;
  const fetchError = activeFetch?.error ?? null;
  const isLoading = Boolean(fetchKey && !activeFetch);
  const activeTab =
    tabState.docId === doc?.id
      ? tabState.tab
      : fetchError && doc?.extractedText
      ? 'text'
      : 'pdf';
  const setActiveTab = useCallback(
    (tab: 'pdf' | 'whiteboard' | 'teach' | 'text') => setTabState({ docId: doc?.id, tab }),
    [doc?.id]
  );

  const { activeKey: copiedNotes, copy } = useClipboardFeedback<boolean>(2000);

  const handleOpenMindsEye = useCallback(
    (content: string, immediateContext?: string) => {
      let enrichedContext = immediateContext || '';
      if (doc?.extractedText) {
        const fullText = doc.extractedText;
        const cleanContent = content.trim();
        const searchTarget = cleanContent.length > 40 ? cleanContent.slice(0, 40) : cleanContent;
        const idx = fullText.toLowerCase().indexOf(searchTarget.toLowerCase());
        enrichedContext =
          idx !== -1
            ? fullText.slice(Math.max(0, idx - 1200), Math.min(fullText.length, idx + cleanContent.length + 1800))
            : (immediateContext ? `${immediateContext}\n\n` : '') + fullText.slice(0, 2500);
      }
      setMindsEyeTarget({ content, context: enrichedContext });
    },
    [doc]
  );

  const handleWordSelect = useCallback((word: string, context?: string, position?: SelectedTextPosition) => {
    const clean = cleanSelectedTerm(word);
    if (clean.length >= 2) {
      setSelectedWord(clean);
      setFloatingCard({ word: clean, context, position: position || null });
    }
  }, []);

  const handleCardHighlight = useCallback(
    (textToHighlight: string) => {
      appendPdfHighlight(doc?.id, textToHighlight, 1);
    },
    [doc?.id]
  );

  const handleViewerMouseUp = useCallback(() => {
    if (pdfViewerMode === 'interactive' && activeTab === 'pdf') return;
    window.setTimeout(() => {
      const hit = extractTextSelection({ minLength: 2, maxLength: 80, allowNewlines: false, contextMaxLength: 150 });
      if (hit) handleWordSelect(hit.text, hit.context || undefined, hit.position);
    }, 30);
  }, [handleWordSelect, pdfViewerMode, activeTab]);

  const handleCloseFloatingCard = useCallback(() => setFloatingCard(null), []);
  const handleCloseMindsEye = useCallback(() => setMindsEyeTarget(null), []);
  const handleCloseSplit = useCallback(() => setIsSplitView(false), []);

  useEffect(() => {
    if (!fetchKey) return;

    const controller = new AbortController();
    let isMounted = true;
    let createdUrl: string | null = null;

    api
      .fetchAuthorizedBlob(fileUrl, controller.signal)
      .then((blob) => {
        createdUrl = URL.createObjectURL(blob);
        if (!isMounted) {
          URL.revokeObjectURL(createdUrl);
          createdUrl = null;
          return;
        }
        setFetchState({ key: fetchKey, blobUrl: createdUrl, error: null });
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('Failed to fetch PDF blob, will offer fallback text mode:', err);
        setFetchState({ key: fetchKey, blobUrl: null, error: err.message || 'Failed to load PDF' });
      });

    return () => {
      isMounted = false;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
        createdUrl = null;
      }
    };
  }, [fetchKey, fileUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        if (isFullscreen) setIsFullscreen(false);
        else onClose();
      } else if (e.key === 'f' || e.key === 'F') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFullscreen, onClose]);

  const filteredLines = useMemo(() => {
    if (activeTab !== 'text' || !doc?.extractedText) return [];
    const lines = doc.extractedText.split('\n');
    const q = searchQuery.trim().toLowerCase();
    return q ? lines.filter((l) => l.toLowerCase().includes(q)) : lines;
  }, [activeTab, doc, searchQuery]);

  if (!isOpen || !doc) return null;

  const formattedSize = doc.fileSize
    ? doc.fileSize > 1024 * 1024
      ? `${(doc.fileSize / (1024 * 1024)).toFixed(1)} MB`
      : `${(doc.fileSize / 1024).toFixed(1)} KB`
    : '';

  const handleTabChange = (tab: 'pdf' | 'whiteboard' | 'teach' | 'text') => {
    setActiveTab(tab);
    if (tab !== 'pdf') setIsSplitView(false);
  };

  return (
    <div className={`pdf-modal-backdrop${isFullscreen ? ' is-fullscreen' : ''}`} onClick={onClose}>
      <div className={`pdf-modal-shell${isFullscreen ? ' is-fullscreen' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="pdf-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
            <div className="pdf-doc-badge">
              <FileText size={18} color="#F87171" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="pdf-doc-title" title={doc.title}>
                {doc.title}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                {courseTitle && <span style={{ fontSize: '11px', color: '#94A3B8' }}>{courseTitle}</span>}
                {coursePlatform && <span className="pdf-platform-pill">{coursePlatform}</span>}
                {formattedSize && <span style={{ fontSize: '10px', color: '#71717A' }}>• {formattedSize}</span>}
              </div>
            </div>
          </div>

          <SegmentedTabs
            className="seg-tabs seg-tabs--dark"
            activeId={activeTab}
            onChange={handleTabChange}
            items={[
              { id: 'pdf', label: 'PDF Viewer', icon: <BookOpen size={13} /> },
              {
                id: 'whiteboard',
                label: 'Whiteboard',
                icon: <PenTool size={13} />,
                title: 'Dedicated infinite whiteboard for this PDF with Night Mode',
              },
              {
                id: 'teach',
                label: 'AI Lesson',
                icon: <Video size={13} />,
                title: 'Narrated AI Whiteboard Lesson + Voice Studio',
              },
              { id: 'text', label: 'Study Notes', icon: <FileCode size={13} /> },
            ]}
          />

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {activeTab === 'pdf' && blobUrl && !fetchError && (
              <SegmentedTabs
                className="seg-tabs seg-tabs--dark seg-tabs--compact"
                activeId={pdfViewerMode}
                onChange={setPdfViewerMode}
                items={[
                  {
                    id: 'interactive',
                    label: 'Interactive',
                    title: 'Interactive text selection mode - double-click or drag on any word to get instant meaning',
                  },
                  { id: 'native', label: 'Native', title: 'Browser native PDF plugin view' },
                ]}
              />
            )}

            <button
              type="button"
              onClick={() => (floatingCard ? setFloatingCard(null) : setFloatingCard({ word: selectedWord || 'WAL', position: null }))}
              className={`pdf-hdr-btn pdf-hdr-btn--ai${floatingCard ? ' is-active' : ''}`}
              title="Toggle AI Technical Meaning Card (Dark Mode)"
            >
              <Sparkles size={14} color={floatingCard ? '#FBBF24' : '#94A3B8'} />
              <span>AI Meaning</span>
            </button>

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
              className={`pdf-hdr-btn pdf-hdr-btn--primary${isSplitView ? ' is-active' : ''}`}
              title={isSplitView ? 'Exit Split View (Show full PDF)' : 'Split View: Read PDF and sketch on Whiteboard side-by-side'}
            >
              <Columns size={14} color={isSplitView ? '#FFFFFF' : '#94A3B8'} />
              <span>{isSplitView ? 'Exit Split' : 'Split View'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((p) => !p)}
              className={`pdf-hdr-btn pdf-hdr-btn--dark-active${isFullscreen ? ' is-active' : ''}`}
              title={isFullscreen ? 'Exit Fullscreen Reading Mode (F / Esc)' : 'Enter Edge-to-Edge Fullscreen Reading Mode (F)'}
            >
              {isFullscreen ? <Minimize2 size={14} color="#FFFFFF" /> : <Maximize2 size={14} color="#94A3B8" />}
              <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const fname = doc.filename || `${doc.title}.pdf`;
                if (blobUrl) api.triggerBlobDownload(blobUrl, fname);
                else void api.downloadAuthorizedFile(downloadUrl, fname);
              }}
              className="pdf-hdr-btn pdf-hdr-btn--solid"
              title="Download original PDF file"
            >
              <Download size={14} />
              <span>Download</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (blobUrl) window.open(blobUrl, '_blank', 'noopener,noreferrer');
                else void api.openAuthorizedFileInNewTab(fileUrl);
              }}
              className="pdf-hdr-btn"
              title="Open in new browser tab / window"
            >
              <ExternalLink size={14} />
              <span>New Tab</span>
            </button>

            <button type="button" onClick={onClose} className="pdf-hdr-close" title="Close viewer (Esc)">
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, width: '100%', height: '100%', backgroundColor: '#0E0E11', position: 'relative', display: 'flex', overflow: 'hidden' }}>
          <div style={{ flex: 1, height: '100%', position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onMouseUp={handleViewerMouseUp}>
            {activeTab === 'pdf' && (
              <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative' }}>
                {isLoading ? (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: '#64748B', backgroundColor: '#FFFFFF' }}>
                    <Loader2 size={32} className="animate-spin" color="#000000" />
                    <span style={{ fontSize: '13px', fontWeight: 500 }}>Loading course document...</span>
                  </div>
                ) : fetchError ? (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', color: '#191919', backgroundColor: '#FFFFFF', padding: '24px', textAlign: 'center' }}>
                    <AlertCircle size={40} color="#DC2626" />
                    <div style={{ fontSize: '16px', fontWeight: 700 }}>Unable to load PDF directly</div>
                    <div style={{ fontSize: '13px', color: '#6B6966', maxWidth: '440px' }}>
                      {fetchError}. You can switch to the <strong>Study Notes & Text</strong> tab to read the complete contents, or download the file directly.
                    </div>
                    <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setActiveTab('text')}
                        style={{ backgroundColor: '#000000', color: '#FFFFFF', border: 'none', borderRadius: '4px', padding: '8px 16px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Read Study Notes Instead
                      </button>
                      <button
                        type="button"
                        onClick={() => void api.downloadAuthorizedFile(downloadUrl, doc.filename || `${doc.title}.pdf`)}
                        style={{ backgroundColor: '#F7F6F5', color: '#191919', border: '1px solid #E3E1DE', borderRadius: '4px', padding: '8px 16px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Download PDF File
                      </button>
                    </div>
                  </div>
                ) : blobUrl ? (
                  pdfViewerMode === 'interactive' || isSplitView ? (
                    <ResizableSplitPane
                      direction="horizontal"
                      defaultRatio={50}
                      minRatio={20}
                      maxRatio={80}
                      storageKey="pdf_whiteboard_split_ratio"
                      showSecond={isSplitView}
                      style={{ height: '100%' }}
                      firstPane={
                        <InteractivePdfViewer
                          blobUrl={blobUrl}
                          onWordSelected={handleWordSelect}
                          onOpenMindsEye={handleOpenMindsEye}
                          documentTitle={doc.title}
                          documentId={doc.id}
                        />
                      }
                      secondPane={
                        <PdfWhiteboard
                          documentId={doc.id}
                          documentTitle={doc.title}
                          isSplitView={true}
                          onToggleSplitView={handleCloseSplit}
                        />
                      }
                    />
                  ) : (
                    <object data={blobUrl} type="application/pdf" style={{ width: '100%', height: '100%', border: 'none', display: 'block', backgroundColor: '#F7F6F5' }}>
                      <iframe src={blobUrl} title={doc.title} style={{ width: '100%', height: '100%', border: 'none', backgroundColor: '#F7F6F5' }}>
                        <div style={{ padding: '30px', textAlign: 'center', color: '#191919', backgroundColor: '#FFFFFF' }}>
                          Your browser does not support embedding PDFs directly.
                          <div style={{ marginTop: '10px' }}>
                            <a href={downloadUrl} download={doc.filename || `${doc.title}.pdf`} style={{ color: '#000000', fontWeight: 600 }}>
                              Click here to download the PDF
                            </a>
                          </div>
                        </div>
                      </iframe>
                    </object>
                  )
                ) : null}
              </div>
            )}

            {activeTab === 'whiteboard' && (
              <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
                <PdfWhiteboard documentId={doc.id} documentTitle={doc.title} isSplitView={false} />
              </div>
            )}

            {activeTab === 'teach' && (
              <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
                <TeachingWhiteboard
                  courseId={doc.courseId}
                  documentId={doc.id}
                  documentTitle={doc.title}
                  extractedText={doc.extractedText || ''}
                />
              </div>
            )}

            {activeTab === 'text' && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#F8FAFC' }}>
                <div style={{ padding: '10px 20px', backgroundColor: '#141418', borderBottom: '1px solid #232328', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, maxWidth: '380px' }}>
                    <Search size={14} color="#94A3B8" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search within document notes..."
                      style={{ width: '100%', backgroundColor: '#1C1C22', border: '1px solid #2A2A33', borderRadius: '4px', padding: '5px 10px', fontSize: '12px', color: '#F4F4F5', outline: 'none' }}
                    />
                    {searchQuery && (
                      <button type="button" onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '2px' }}>
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: '#94A3B8' }}>
                      {doc.extractedText ? `${doc.extractedText.length.toLocaleString()} characters` : '0 characters'}
                    </span>
                    <button
                      type="button"
                      onClick={() => doc.extractedText && copy(doc.extractedText, true)}
                      className="pdf-hdr-btn"
                      title="Copy document text to clipboard"
                    >
                      {copiedNotes ? <Check size={13} color="#10B981" /> : <Copy size={13} />}
                      <span>{copiedNotes ? 'Copied!' : 'Copy Notes'}</span>
                    </button>
                  </div>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', padding: '28px 36px', lineHeight: '1.75', color: '#334155', fontSize: '14px', fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>
                  {doc.extractedText ? (
                    <div className="pdf-notes-page">
                      {searchQuery.trim() ? (
                        <div>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: '#191919', marginBottom: '14px' }}>
                            Found {filteredLines.length} matching lines for "{searchQuery}":
                          </div>
                          {filteredLines.map((line, idx) => (
                            <div key={idx} style={{ padding: '4px 0', borderBottom: '1px solid #F1F5F9', fontFamily: 'ui-monospace, monospace', fontSize: '13px', color: '#0F172A' }}>
                              {line}
                            </div>
                          ))}
                        </div>
                      ) : (
                        doc.extractedText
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

          {floatingCard && (
            <FloatingAiDefinitionCard
              word={floatingCard.word}
              context={floatingCard.context}
              documentTitle={doc.title}
              position={floatingCard.position}
              onClose={handleCloseFloatingCard}
              onHighlight={handleCardHighlight}
              onOpenMindsEye={handleOpenMindsEye}
            />
          )}

          {mindsEyeTarget && (
            <MindsEyeModal
              courseId={doc.courseId}
              documentId={doc.id}
              selectedContent={mindsEyeTarget.content}
              contextText={mindsEyeTarget.context}
              documentTitle={doc.title}
              documentText={doc.extractedText || ''}
              isOpen={true}
              onClose={handleCloseMindsEye}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default PdfReaderModal;
