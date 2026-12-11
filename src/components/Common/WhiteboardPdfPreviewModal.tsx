import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, X } from 'lucide-react';
import { InteractivePdfViewer, type SelectedTextCoords } from '../PdfReader/InteractivePdfViewer';
import { FloatingAiDefinitionCard } from '../PdfReader/FloatingAiDefinitionCard';
import { cleanSelectedTerm } from '../PdfReader/utils/selection';
import { sanitizeWhiteboardPdfFilename } from '../../utils/whiteboardSnapshot';

interface WhiteboardPdfPreviewModalProps {
  isOpen: boolean;
  title: string;
  pdfBlob: Blob | null;
  onClose: () => void;
}

/**
 * In-app modal reader for exported Whiteboard Study Guide PDFs, reusing InteractivePdfViewer
 * with clean blob lifecycle cleanup and 1-click download.
 */
export const WhiteboardPdfPreviewModal: React.FC<WhiteboardPdfPreviewModalProps> = ({
  isOpen,
  title,
  pdfBlob,
  onClose,
}) => {
  const [urlState, setUrlState] = useState<{ blob: Blob; url: string } | null>(null);
  const [floatingCard, setFloatingCard] = useState<{
    word: string;
    context?: string;
    position: SelectedTextCoords | null;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !pdfBlob) return;
    let mounted = true;
    let created: string | null = null;
    queueMicrotask(() => {
      if (!mounted) return;
      created = URL.createObjectURL(pdfBlob);
      setUrlState({ blob: pdfBlob, url: created });
    });
    return () => {
      mounted = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [isOpen, pdfBlob]);

  const blobUrl = isOpen && pdfBlob && urlState?.blob === pdfBlob ? urlState.url : null;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen || !pdfBlob || !blobUrl) return null;

  const filename = sanitizeWhiteboardPdfFilename(title);

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.click();
  };

  return (
    <div
      className="pdf-modal-backdrop is-fullscreen"
      style={{ zIndex: 100020 }}
      onClick={onClose}
    >
      <div
        className="pdf-modal-shell is-fullscreen"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pdf-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div className="pdf-doc-badge">
              <FileText size={18} color="#60A5FA" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="pdf-doc-title" title={title}>
                {title || 'Whiteboard Study Guide'} — PDF
              </div>
              <div style={{ fontSize: '11px', color: '#94A3B8' }}>
                Generated whiteboard diagrams + searchable study notes
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleDownload}
              className="pdf-hdr-btn pdf-hdr-btn--solid"
              title="Download Whiteboard PDF"
            >
              <Download size={14} />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.open(blobUrl, '_blank', 'noopener,noreferrer')}
              className="pdf-hdr-btn"
              title="Open PDF in new browser tab"
            >
              <ExternalLink size={14} />
              <span>New Tab</span>
            </button>
            <button type="button" onClick={onClose} className="pdf-hdr-close" title="Close PDF reader (Esc)">
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', overflow: 'hidden' }}>
          <InteractivePdfViewer
            blobUrl={blobUrl}
            documentTitle={title}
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
              documentTitle={title}
              position={floatingCard.position}
              onClose={() => setFloatingCard(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default WhiteboardPdfPreviewModal;
