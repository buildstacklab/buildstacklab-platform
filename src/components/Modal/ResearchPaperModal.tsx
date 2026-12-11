import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FilePlus2,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import ModalShell from './ModalShell';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import {
  LAB_TRACK_OPTIONS,
  LabTrackId,
  RESEARCH_PAPER_ACCEPT,
  RESEARCH_PAPER_EXTENSIONS,
} from '../../utils/labTracks';
import { extractClipboardImages } from '../../utils/clipboardImages';
import type { ResearchPaperGenerationOptions } from '../../services/api';

const MAX_ATTACHMENTS = 8;

interface ResearchPaperModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseTitle?: string;
  defaultAuthor?: string;
  initialTrack: LabTrackId;
  isGenerating: boolean;
  errorMessage?: string | null;
  onSubmit: (options: ResearchPaperGenerationOptions) => Promise<void> | void;
}

const isAllowedFile = (file: File): boolean => {
  const lower = file.name.toLowerCase();
  return (
    file.type.startsWith('image/') ||
    file.type === 'application/pdf' ||
    RESEARCH_PAPER_EXTENSIONS.some((ext) => lower.endsWith(ext))
  );
};

const ResearchPaperModalBody: React.FC<Omit<ResearchPaperModalProps, 'isOpen'>> = ({
  onClose,
  courseTitle,
  defaultAuthor,
  initialTrack,
  isGenerating,
  errorMessage,
  onSubmit,
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState<string>('');
  const [author, setAuthor] = useState<string>(defaultAuthor || '');
  const [track, setTrack] = useState<LabTrackId>(initialTrack);
  const [notes, setNotes] = useState<string>('');
  const [alsoGenerateLabs, setAlsoGenerateLabs] = useState<boolean>(true);
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(1);
  const [hardCount, setHardCount] = useState<number>(0);
  const [superHardCount, setSuperHardCount] = useState<number>(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const previewItems = useMemo(
    () =>
      files.map((file) => ({
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      })),
    [files]
  );

  useEffect(() => {
    return () => {
      previewItems.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, [previewItems]);

  const appendFiles = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return;
    const valid = incoming.filter(isAllowedFile);
    if (valid.length < incoming.length) {
      setLocalError(`Some files were skipped. Accepted: ${RESEARCH_PAPER_EXTENSIONS.join(', ')}`);
    } else {
      setLocalError(null);
    }
    if (valid.length === 0) return;

    setFiles((prev) => {
      const combined = [...prev, ...valid];
      if (combined.length > MAX_ATTACHMENTS) {
        setLocalError(`You can attach up to ${MAX_ATTACHMENTS} screenshots/documents per paper.`);
        return combined.slice(0, MAX_ATTACHMENTS);
      }
      return combined;
    });
  }, []);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isGenerating) return;
      const imgs = extractClipboardImages(e);
      if (imgs.length > 0) {
        e.preventDefault();
        appendFiles(imgs);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isGenerating, appendFiles]);

  const removeFileAt = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setLocalError(null);
  };

  const moveFile = (index: number, delta: number) => {
    setFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    if (files.length === 0 && !notes.trim()) {
      setLocalError('Please attach or paste at least one screenshot/PDF, or enter notes.');
      return;
    }
    setLocalError(null);
    await onSubmit({
      files,
      title,
      author,
      track,
      notes,
      easyCount: alsoGenerateLabs ? easyCount : 0,
      mediumCount: alsoGenerateLabs ? mediumCount : 0,
      hardCount: alsoGenerateLabs ? hardCount : 0,
      superHardCount: alsoGenerateLabs ? superHardCount : 0,
    });
  };

  const combinedError = localError || errorMessage;
  const totalKb = files.reduce((acc, f) => acc + f.size, 0) / 1024;

  return (
    <ModalShell
      isOpen
      onClose={onClose}
      disabled={isGenerating}
      maxWidth={580}
      zIndex={9999}
      titleId="generate-research-paper-modal-title"
      cardStyle={{ borderRadius: '10px', border: 'none' }}
    >
      <div className="bsl-modal-header">
        <div className="bsl-modal-header-left">
          <div className="bsl-modal-icon-badge bsl-modal-icon-badge--neutral">
            <FilePlus2 size={16} color="#000000" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h3 id="generate-research-paper-modal-title" className="bsl-modal-title">
              Generate Research Paper PDF
            </h3>
            <p className="bsl-modal-subtitle">
              Combine screenshots or PDFs into an IEEE research paper &amp; upload to{' '}
              <strong style={{ color: '#191919' }}>{courseTitle || 'this course'}</strong>
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} disabled={isGenerating} className="bsl-modal-close" aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="bsl-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
            <label className="bsl-label" style={{ marginBottom: 0 }}>
              Screenshots, PDFs, or Notes ({files.length}/{MAX_ATTACHMENTS} • supports Ctrl+V paste)
            </label>
            {files.length > 0 && (
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => {
                  setFiles([]);
                  setLocalError(null);
                }}
                style={{ background: 'none', border: 'none', color: '#6B6966', fontSize: '11px', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
              >
                Clear all ({totalKb.toFixed(0)} KB)
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={RESEARCH_PAPER_ACCEPT}
            style={{ display: 'none' }}
            onChange={(e) => {
              const selected = e.target.files ? Array.from(e.target.files) : [];
              appendFiles(selected);
              e.target.value = '';
            }}
          />

          <div
            onClick={() => !isGenerating && files.length === 0 && fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isGenerating) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (isGenerating) return;
              const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
              appendFiles(dropped);
            }}
            className={`track-dropzone${files.length > 0 ? ' has-file' : ''}`}
            style={{
              padding: files.length > 0 ? '10px' : '16px 14px',
              borderColor: isDragging ? '#000000' : undefined,
              backgroundColor: isDragging ? '#F7F6F5' : undefined,
              cursor: files.length === 0 ? 'pointer' : 'default',
            }}
          >
            {previewItems.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: '8px', maxHeight: '185px', overflowY: 'auto' }}>
                  {previewItems.map(({ file, previewUrl }, idx) => (
                    <div
                      key={`${file.name}-${file.size}-${idx}`}
                      style={{
                        border: '1px solid #E3E1DE',
                        borderRadius: '6px',
                        backgroundColor: '#FFFFFF',
                        padding: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        position: 'relative',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, color: '#6B6966' }}>
                        <span>#{idx + 1}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                          <button
                            type="button"
                            disabled={isGenerating || idx === 0}
                            onClick={() => moveFile(idx, -1)}
                            title="Move earlier"
                            aria-label={`Move attachment ${idx + 1} left`}
                            style={{ background: 'none', border: 'none', padding: '1px', cursor: idx === 0 ? 'default' : 'pointer', opacity: idx === 0 ? 0.3 : 0.8, color: '#191919' }}
                          >
                            <ArrowLeft size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={isGenerating || idx === previewItems.length - 1}
                            onClick={() => moveFile(idx, 1)}
                            title="Move later"
                            aria-label={`Move attachment ${idx + 1} right`}
                            style={{ background: 'none', border: 'none', padding: '1px', cursor: idx === previewItems.length - 1 ? 'default' : 'pointer', opacity: idx === previewItems.length - 1 ? 0.3 : 0.8, color: '#191919' }}
                          >
                            <ArrowRight size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => removeFileAt(idx)}
                            title="Remove"
                            aria-label={`Remove ${file.name}`}
                            style={{ background: 'none', border: 'none', padding: '1px', cursor: 'pointer', color: '#DC2626' }}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>

                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={file.name}
                          style={{ width: '100%', height: '60px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #EAE7E3' }}
                        />
                      ) : (
                        <div style={{ width: '100%', height: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7F6F5', borderRadius: '4px' }}>
                          <FileText size={22} color="#191919" />
                        </div>
                      )}

                      <div title={file.name} style={{ fontSize: '10.5px', fontWeight: 600, color: '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {file.name}
                      </div>
                    </div>
                  ))}

                  {files.length < MAX_ATTACHMENTS && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        border: '1px dashed #CBD5E1',
                        borderRadius: '6px',
                        backgroundColor: '#FAFAF9',
                        minHeight: '98px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        cursor: 'pointer',
                        color: '#4A4845',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      <Plus size={16} />
                      <span>Add More</span>
                      <span style={{ fontSize: '9.5px', color: '#8A8784' }}>or Ctrl+V</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                <UploadCloud size={26} color="#000000" />
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#191919' }}>
                  Click or drop multiple Screenshots / PDFs — or press Ctrl+V repeatedly
                </div>
                <div style={{ fontSize: '11px', color: '#6B6966' }}>
                  Attach problem statement, constraints, and code screenshots together (up to {MAX_ATTACHMENTS} files)
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <div>
            <label htmlFor="research-paper-title" className="bsl-label">Paper Title (optional)</label>
            <input
              id="research-paper-title"
              type="text"
              value={title}
              disabled={isGenerating}
              maxLength={180}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-generated if blank"
              className="bsl-input"
              style={{ width: '100%', padding: '7px 10px', fontSize: '12px' }}
            />
          </div>
          <div>
            <label htmlFor="research-paper-author" className="bsl-label">Author (optional)</label>
            <input
              id="research-paper-author"
              type="text"
              value={author}
              disabled={isGenerating}
              maxLength={80}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="BuildStackLab Researcher"
              className="bsl-input"
              style={{ width: '100%', padding: '7px 10px', fontSize: '12px' }}
            />
          </div>
        </div>

        <div>
          <label htmlFor="research-paper-track" className="bsl-label">Target Engineering Track</label>
          <select
            id="research-paper-track"
            value={track}
            disabled={isGenerating}
            onChange={(e) => setTrack(e.target.value as LabTrackId)}
            className="bsl-input"
            style={{ width: '100%', padding: '7px 10px', fontSize: '12px', fontWeight: 600, backgroundColor: '#FFFFFF' }}
          >
            {LAB_TRACK_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>{opt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="research-paper-notes" className="bsl-label">Focus Notes / Extra Context (optional)</label>
          <textarea
            id="research-paper-notes"
            value={notes}
            disabled={isGenerating}
            maxLength={1000}
            rows={2}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Combine problem statement + constraints, include state diagram & O(1) space Java code..."
            className="bsl-input"
            style={{ width: '100%', padding: '7px 10px', fontSize: '12px', resize: 'vertical', fontFamily: 'inherit' }}
          />
        </div>

        <div style={{ borderTop: '1px solid #E3E1DE', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 600, color: '#191919', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={alsoGenerateLabs}
              disabled={isGenerating}
              onChange={(e) => setAlsoGenerateLabs(e.target.checked)}
              style={{ accentColor: '#000000' }}
            />
            <span>Also generate interactive coding labs from the created research paper</span>
          </label>
          {alsoGenerateLabs && (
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
          )}
        </div>

        {isGenerating && (
          <div className="bsl-info-box" style={{ marginBottom: 0, backgroundColor: '#F7F6F5', color: '#191919', fontSize: '12px' }}>
            <Loader2 size={15} className="animate-spin" />
            <span>
              Extracting {files.length > 0 ? `${files.length} attachment${files.length > 1 ? 's' : ''}` : 'notes'}, synthesizing paper &amp; compiling PDF into course...
            </span>
          </div>
        )}

        {combinedError && (
          <div role="alert" className="bsl-banner bsl-banner--danger" style={{ fontSize: '12px' }}>
            {combinedError}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #E3E1DE', paddingTop: '12px' }}>
          <button type="button" onClick={onClose} disabled={isGenerating} className="bsl-btn bsl-btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={isGenerating} className="bsl-btn bsl-btn-primary">
            {isGenerating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            <span>{isGenerating ? 'Generating PDF...' : 'Generate & Upload PDF'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const ResearchPaperModal: React.FC<ResearchPaperModalProps> = ({ isOpen, ...props }) => {
  if (!isOpen) return null;
  return <ResearchPaperModalBody key={`${props.courseTitle || 'course'}-${props.initialTrack}`} {...props} />;
};

export default ResearchPaperModal;
