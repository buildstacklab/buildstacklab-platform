import React from 'react';
import { UploadCloud, FileText, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import ModalShell from './ModalShell';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import type { CourseDocumentDto } from '../../services/api';

interface DocumentIngestModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  dropzoneLabel?: string;
  dropzoneTitle: string;
  dropzoneHint: string;
  accept?: string;
  acceptedExtensions?: string[];
  readySubtitle: string;
  difficultyLabel: string;
  loadingFallbackText: string;
  submitLabel: string;
  submittingLabel: string;
  documents?: CourseDocumentDto[];
  documentsHeading?: string;
  docCountUnit?: string;
  deleteTooltip?: string;
  onGenerateMoreProblems?: (doc: CourseDocumentDto) => void;
  onDeleteDocument?: (docId: string, docTitle: string) => void;
  ingestFile: File | null;
  setIngestFile: (file: File | null) => void;
  easyCount: number;
  setEasyCount: (n: number) => void;
  mediumCount: number;
  setMediumCount: (n: number) => void;
  hardCount: number;
  setHardCount: (n: number) => void;
  superHardCount?: number;
  setSuperHardCount?: (n: number) => void;
  isIngesting: boolean;
  ingestStatusText: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  extraFields?: React.ReactNode;
  onSubmit: (e?: React.FormEvent) => void;
}

export const DocumentIngestModal: React.FC<DocumentIngestModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  dropzoneLabel,
  dropzoneTitle,
  dropzoneHint,
  accept = '.pdf,application/pdf',
  acceptedExtensions = ['.pdf'],
  readySubtitle,
  difficultyLabel,
  loadingFallbackText,
  submitLabel,
  submittingLabel,
  documents = [],
  documentsHeading,
  docCountUnit = 'labs',
  deleteTooltip = 'Delete document and generated items',
  onGenerateMoreProblems,
  onDeleteDocument,
  ingestFile,
  setIngestFile,
  easyCount,
  setEasyCount,
  mediumCount,
  setMediumCount,
  hardCount,
  setHardCount,
  superHardCount,
  setSuperHardCount,
  isIngesting,
  ingestStatusText,
  fileInputRef,
  extraFields,
  onSubmit,
}) => (
  <ModalShell
    isOpen={isOpen}
    onClose={onClose}
    disabled={isIngesting}
    maxWidth={520}
    zIndex={9999}
    cardStyle={{ borderRadius: '10px', border: 'none' }}
  >
    <div className="bsl-modal-header">
      <div className="bsl-modal-header-left">
        <div className="bsl-modal-icon-badge bsl-modal-icon-badge--neutral">
          {icon}
        </div>
        <div style={{ minWidth: 0 }}>
          <h3 className="bsl-modal-title">{title}</h3>
          <p className="bsl-modal-subtitle">{subtitle}</p>
        </div>
      </div>
      <button type="button" onClick={onClose} disabled={isIngesting} className="bsl-modal-close" aria-label="Close">
        <X size={18} />
      </button>
    </div>

    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e);
      }}
      className="bsl-modal-body"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <div>
        {dropzoneLabel && <label className="bsl-label">{dropzoneLabel}</label>}
        <div
          onClick={() => fileInputRef.current?.click()}
          className={`track-dropzone${ingestFile ? ' has-file' : ''}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={accept}
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const lower = file.name.toLowerCase();
              if (!acceptedExtensions.some((ext) => lower.endsWith(ext))) {
                alert(`Supported file types: ${acceptedExtensions.join(', ')}`);
                return;
              }
              setIngestFile(file);
            }}
          />

          {ingestFile ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', maxWidth: '100%', overflow: 'hidden', padding: '0 8px' }}>
              <FileText size={28} color="#000000" />
              <div
                title={ingestFile.name}
                style={{ fontSize: '13px', fontWeight: 700, color: '#191919', maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {ingestFile.name}
              </div>
              <div style={{ fontSize: '11px', color: '#6B6966' }}>
                {(ingestFile.size / 1024).toFixed(1)} KB • {readySubtitle}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
              <UploadCloud size={28} color="#000000" />
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#191919' }}>{dropzoneTitle}</div>
              <div style={{ fontSize: '11px', color: '#6B6966' }}>{dropzoneHint}</div>
            </div>
          )}
        </div>
      </div>

      {extraFields}

      <div>
        <label className="bsl-label">{difficultyLabel}</label>
        <DifficultyMixSelector
          easyCount={easyCount}
          setEasyCount={setEasyCount}
          mediumCount={mediumCount}
          setMediumCount={setMediumCount}
          hardCount={hardCount}
          setHardCount={setHardCount}
          superHardCount={superHardCount}
          setSuperHardCount={setSuperHardCount}
        />
      </div>

      {isIngesting && (
        <div className="bsl-info-box" style={{ marginBottom: 0, backgroundColor: '#F7F6F5', color: '#191919', fontSize: '12px' }}>
          <Loader2 size={15} className="animate-spin" />
          <span>{ingestStatusText || loadingFallbackText}</span>
        </div>
      )}

      {(onDeleteDocument || onGenerateMoreProblems) && documents.length > 0 && (
        <div style={{ borderTop: '1px solid #E3E1DE', paddingTop: '12px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', marginBottom: '6px' }}>
            {documentsHeading || 'Ingested Literature in this Course'} ({documents.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '130px', overflowY: 'auto' }}>
            {documents.map((doc) => (
              <div key={doc.id} className="track-doc-chip">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                  <FileText size={14} color="#000000" style={{ flexShrink: 0 }} />
                  <span style={{ fontWeight: 600, color: '#191919', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {doc.title}
                  </span>
                  <span style={{ fontSize: '10px', color: '#6B6966', flexShrink: 0 }}>
                    ({doc.problems?.length || doc.problemIds?.length || 0} {docCountUnit})
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  {onGenerateMoreProblems && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGenerateMoreProblems(doc);
                      }}
                      title="Generate more distinct problems from this document"
                      className="track-icon-btn"
                    >
                      <Sparkles size={13} />
                    </button>
                  )}
                  {onDeleteDocument && (
                    <button
                      type="button"
                      onClick={() => onDeleteDocument(doc.id, doc.title)}
                      title={deleteTooltip}
                      className="track-icon-btn track-icon-btn--danger"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #E3E1DE', paddingTop: '14px' }}>
        <button type="button" onClick={onClose} disabled={isIngesting} className="bsl-btn bsl-btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={isIngesting || !ingestFile} className="bsl-btn bsl-btn-primary">
          {isIngesting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          <span>{isIngesting ? submittingLabel : submitLabel}</span>
        </button>
      </div>
    </form>
  </ModalShell>
);

export default DocumentIngestModal;
