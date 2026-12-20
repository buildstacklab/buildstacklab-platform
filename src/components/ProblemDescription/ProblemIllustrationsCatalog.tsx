import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Image as ImageIcon,
  UploadCloud,
  Clipboard,
  Trash2,
  Download,
  Check,
  Copy,
  X,
  Edit2,
  CheckCircle2,
  Maximize2,
  Loader2,
  AlertCircle,
  FileText,
  Link2,
} from 'lucide-react';
import api, { CourseDocumentDto, ProblemIllustrationDto } from '../../services/api';
import { extractClipboardImages } from '../../utils/clipboardImages';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import ConfirmDialog from '../Modal/ConfirmDialog';
import AuthorizedImage from '../Common/AuthorizedImage';
import { IllustrationLightbox, isPdfAttachment } from './IllustrationLightbox';
import { PdfReaderModal } from '../PdfReader/PdfReaderModal';

interface ProblemIllustrationsCatalogProps {
  problemId: string;
  problemTitle?: string;
  onCountChange?: (count: number) => void;
  onFloatingChange?: (isFloating: boolean) => void;
}

function formatFileSize(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

export const ProblemIllustrationsCatalog: React.FC<ProblemIllustrationsCatalogProps> = React.memo(({
  problemId,
  problemTitle,
  onCountChange,
  onFloatingChange,
}) => {
  const [illustrations, setIllustrations] = useState<ProblemIllustrationDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitleText, setEditingTitleText] = useState('');
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [pdfPreviewItem, setPdfPreviewItem] = useState<ProblemIllustrationDto | null>(null);
  const [isFloatingWindow, setIsFloatingWindow] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProblemIllustrationDto | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [pdfUrlInput, setPdfUrlInput] = useState('');
  const [isImportingUrl, setIsImportingUrl] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const onCountChangeRef = useRef(onCountChange);
  const hasLoadedProblemIdRef = useRef<string | null>(null);

  const toast = useClipboardFeedback<string>(3000);
  const copied = useClipboardFeedback<string>(2000);

  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  }, [onCountChange]);

  useEffect(() => {
    onFloatingChange?.(Boolean(isFloatingWindow && previewIndex !== null));
  }, [isFloatingWindow, previewIndex, onFloatingChange]);

  const handleClosePreview = useCallback(() => {
    setPreviewIndex(null);
    setIsFloatingWindow(false);
    onFloatingChange?.(false);
  }, [onFloatingChange]);

  const loadIllustrations = useCallback(
    async (silent = false) => {
      if (!problemId) return;
      if (!silent && hasLoadedProblemIdRef.current !== problemId) setIsLoading(true);
      setUploadError(null);
      try {
        const list = await api.getProblemIllustrations(problemId);
        setIllustrations(list);
        hasLoadedProblemIdRef.current = problemId;
        onCountChangeRef.current?.(list.length);
      } catch (err) {
        console.error('Failed to load illustrations:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [problemId]
  );

  useEffect(() => {
    void loadIllustrations();
  }, [loadIllustrations]);

  const handleFileUpload = useCallback(
    async (files: FileList | File[], isPasted = false) => {
      if (!files || files.length === 0 || !problemId) return;
      setIsUploading(true);
      setUploadError(null);
      try {
        let uploadedCount = 0;
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
          if (!file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.svg') && !isPdf) {
            setUploadError(`File "${file.name}" is not supported (PNG, JPG, WEBP, SVG, GIF, or PDF required)`);
            continue;
          }
          await api.uploadProblemIllustration(problemId, file);
          uploadedCount++;
        }
        await loadIllustrations(true);
        if (uploadedCount > 0) {
          toast.trigger(isPasted ? 'Image pasted successfully' : `Uploaded ${uploadedCount} attachment${uploadedCount > 1 ? 's' : ''}`);
        }
      } catch (err: any) {
        setUploadError(err.message || 'Failed to upload attachment');
      } finally {
        setIsUploading(false);
      }
    },
    [problemId, loadIllustrations, toast]
  );

  const handleImportFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pdfUrlInput.trim();
    if (!trimmed || !problemId || isImportingUrl) return;
    setIsImportingUrl(true);
    setUploadError(null);
    try {
      await api.importProblemAttachmentFromUrl(problemId, trimmed);
      setPdfUrlInput('');
      setShowUrlInput(false);
      await loadIllustrations(true);
      toast.trigger('PDF downloaded and saved');
    } catch (err: any) {
      setUploadError(err.message || 'Failed to download PDF from URL');
    } finally {
      setIsImportingUrl(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    setUploadError(null);
    try {
      if (!navigator.clipboard?.read) {
        toast.trigger('Press Ctrl+V on your keyboard to paste the copied image');
        return;
      }
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type);
            const ext = type.split('/')[1]?.replace('+xml', '') || 'png';
            await handleFileUpload([new File([blob], `pasted_diagram_${Date.now()}.${ext}`, { type })], true);
            return;
          }
        }
      }
      setUploadError('No image found in your clipboard. Take a screenshot or copy an image first, then click Paste or press Ctrl+V.');
    } catch {
      toast.trigger('Press Ctrl+V on your keyboard to paste the copied image');
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const images = extractClipboardImages(e);
      if (images.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        void handleFileUpload(images, true);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileUpload]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await api.deleteProblemIllustration(problemId, deleteTarget.id);
    if (ok) {
      const nextList = illustrations.filter((item) => item.id !== deleteTarget.id);
      setIllustrations(nextList);
      onCountChange?.(nextList.length);
      if (previewIndex !== null) {
        if (nextList.length === 0) handleClosePreview();
        else if (previewIndex >= nextList.length) setPreviewIndex(nextList.length - 1);
      }
      toast.trigger('Illustration deleted');
    }
  };

  const handleSaveTitle = async (illustrationId: string) => {
    if (!editingTitleText.trim()) {
      setEditingId(null);
      return;
    }
    try {
      const updated = await api.updateProblemIllustrationTitle(problemId, illustrationId, editingTitleText.trim());
      setIllustrations((prev) => prev.map((item) => (item.id === illustrationId ? { ...item, title: updated.title } : item)));
    } catch (err) {
      console.error('Update title failed:', err);
    } finally {
      setEditingId(null);
    }
  };

  useEffect(() => {
    if (previewIndex === null || deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClosePreview();
      else if (e.key === 'ArrowRight') setPreviewIndex((prev) => (prev !== null && prev < illustrations.length - 1 ? prev + 1 : 0));
      else if (e.key === 'ArrowLeft') setPreviewIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : illustrations.length - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewIndex, illustrations.length, deleteTarget, handleClosePreview]);

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%', backgroundColor: '#FFFFFF', color: '#191919', overflowY: 'auto', position: 'relative', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOver(true); }}
      onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingOver(false);
        if (e.dataTransfer.files?.length) void handleFileUpload(e.dataTransfer.files, false);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml,image/gif,application/pdf,.pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) {
            void handleFileUpload(e.target.files, false);
            e.target.value = '';
          }
        }}
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FFFFFF', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ImageIcon size={15} color="#191919" />
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919', letterSpacing: '-0.01em' }}>
            Problem Attachments (Diagrams & PDFs)
          </span>
          <span className="pd-tab-badge">{illustrations.length}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button type="button" onClick={handlePasteFromClipboard} disabled={isUploading} title="Paste copied image from clipboard (or press Ctrl+V)" className="pic-primary-btn">
            {isUploading ? <Loader2 size={12} className="animate-spin" /> : <Clipboard size={12} />}
            <span>Paste Image</span>
            <kbd style={{ fontSize: '9px', padding: '1px 4px', borderRadius: '3px', backgroundColor: 'rgba(255, 255, 255, 0.2)', color: '#FFFFFF', fontFamily: "'JetBrains Mono', monospace", marginLeft: '2px' }}>
              Ctrl+V
            </kbd>
          </button>

          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploading || isImportingUrl} className="pic-secondary-btn">
            <UploadCloud size={12} color="#6B6966" />
            <span>Upload</span>
          </button>

          <button
            type="button"
            onClick={() => setShowUrlInput((prev) => !prev)}
            disabled={isUploading || isImportingUrl}
            className="pic-secondary-btn"
            title="Download and save a PDF from a URL"
          >
            <Link2 size={12} color="#6B6966" />
            <span>PDF URL</span>
          </button>
        </div>
      </div>

      {showUrlInput && (
        <form
          onSubmit={(e) => void handleImportFromUrl(e)}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FAFAF9', flexShrink: 0 }}
        >
          <Link2 size={13} color="#6B6966" style={{ flexShrink: 0 }} />
          <input
            type="url"
            value={pdfUrlInput}
            onChange={(e) => setPdfUrlInput(e.target.value)}
            placeholder="Paste direct PDF download link (https://...)"
            autoFocus
            required
            style={{ flex: 1, fontSize: '12px', padding: '6px 10px', borderRadius: '4px', border: '1px solid #D6D3CE', outline: 'none', backgroundColor: '#FFFFFF', color: '#191919' }}
          />
          <button type="submit" disabled={isImportingUrl || !pdfUrlInput.trim()} className="pic-primary-btn" style={{ padding: '6px 12px', fontSize: '11.5px' }}>
            {isImportingUrl ? <Loader2 size={12} className="animate-spin" /> : null}
            <span>{isImportingUrl ? 'Saving...' : 'Fetch & Save'}</span>
          </button>
          <button
            type="button"
            onClick={() => { setShowUrlInput(false); setPdfUrlInput(''); }}
            className="pic-secondary-btn"
            style={{ padding: '6px 10px', fontSize: '11.5px' }}
          >
            Cancel
          </button>
        </form>
      )}

      {toast.activeKey && (
        <div style={{ position: 'absolute', top: '52px', left: '50%', transform: 'translateX(-50%)', padding: '6px 14px', borderRadius: '20px', backgroundColor: '#191919', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)', zIndex: 100 }}>
          <CheckCircle2 size={13} color="#4ADE80" />
          <span>{toast.activeKey}</span>
        </div>
      )}

      {uploadError && (
        <div style={{ margin: '10px 16px 0 16px', padding: '8px 12px', borderRadius: '4px', backgroundColor: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '11.5px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertCircle size={13} color="#DC2626" />
            <span>{uploadError}</span>
          </div>
          <button type="button" onClick={() => setUploadError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#B91C1C', padding: 0 }}>
            <X size={12} />
          </button>
        </div>
      )}

      {isDraggingOver && (
        <div style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(255, 255, 255, 0.94)', border: '2px dashed #000000', zIndex: 50, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px', pointerEvents: 'none' }}>
          <UploadCloud size={36} color="#000000" />
          <span style={{ fontSize: '14px', fontWeight: 700, color: '#000000' }}>Drop image or PDF to upload</span>
          <span style={{ fontSize: '11.5px', color: '#6B6966' }}>Release to add to problem attachments</span>
        </div>
      )}

      <div style={{ flex: 1, padding: '16px', overflowY: 'auto' }}>
        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '200px', gap: '10px', color: '#6B6966' }}>
            <Loader2 size={20} className="animate-spin" color="#191919" />
            <span style={{ fontSize: '11.5px' }}>Loading illustration catalog...</span>
          </div>
        ) : illustrations.length === 0 ? (
          <div onClick={handlePasteFromClipboard} className="pic-drop-empty">
            <div style={{ width: '44px', height: '44px', borderRadius: '50%', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '12px', color: '#191919' }}>
              <Clipboard size={20} />
            </div>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: '#000000', margin: '0 0 5px 0' }}>No attachments yet</h3>
            <p style={{ fontSize: '12px', color: '#6B6966', margin: '0 0 16px 0', maxWidth: '320px', lineHeight: '1.5' }}>
              Attach algorithm diagrams, tree sketches, or reference PDFs to <strong>{problemTitle || 'this problem'}</strong>.
            </p>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <button type="button" onClick={(e) => { e.stopPropagation(); void handlePasteFromClipboard(); }} className="pic-primary-btn" style={{ padding: '6px 14px', fontSize: '12px' }}>
                <Clipboard size={12} />
                <span>Paste Image (Ctrl+V)</span>
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }} className="pic-secondary-btn" style={{ padding: '6px 12px', fontSize: '12px' }}>
                <UploadCloud size={12} color="#6B6966" />
                <span>Browse File</span>
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); setShowUrlInput(true); }} className="pic-secondary-btn" style={{ padding: '6px 12px', fontSize: '12px' }}>
                <Link2 size={12} color="#6B6966" />
                <span>PDF URL</span>
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '14px' }}>
            {illustrations.map((item, idx) => {
              const isPdf = isPdfAttachment(item);
              return (
              <div key={item.id} className="pic-card">
                <div
                  onClick={() => (isPdf ? setPdfPreviewItem(item) : setPreviewIndex(idx))}
                  className="pic-card-thumb"
                  title={isPdf ? 'Click to open in PDF Reader (with Split Whiteboard)' : 'Click to inspect full resolution'}
                >
                  {isPdf ? (
                    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '6px', backgroundColor: '#FEF2F2', color: '#B91C1C' }}>
                      <FileText size={32} strokeWidth={1.6} />
                      <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.06em', padding: '2px 7px', borderRadius: '4px', backgroundColor: '#FEE2E2', border: '1px solid #FECACA' }}>
                        PDF DOCUMENT
                      </span>
                    </div>
                  ) : (
                    <AuthorizedImage src={item.url} alt={item.title} loading="lazy" />
                  )}
                  <div style={{ position: 'absolute', top: '6px', right: '6px', padding: '2px 5px', borderRadius: '3px', backgroundColor: 'rgba(0, 0, 0, 0.75)', color: '#FFFFFF', fontSize: '9.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Maximize2 size={9} />
                    <span>View</span>
                  </div>
                </div>

                <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                  {editingId === item.id ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input
                        type="text"
                        value={editingTitleText}
                        onChange={(e) => setEditingTitleText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveTitle(item.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        style={{ flex: 1, fontSize: '11.5px', padding: '2px 5px', borderRadius: '3px', border: '1px solid #000000', outline: 'none' }}
                      />
                      <button type="button" onClick={() => void handleSaveTitle(item.id)} style={{ padding: '3px 5px', backgroundColor: '#000000', color: '#FFFFFF', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>
                        <Check size={10} />
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '4px' }}>
                      <h4
                        style={{ fontSize: '11.5px', fontWeight: 600, color: '#191919', margin: 0, lineHeight: '1.4', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer' }}
                        title={item.title}
                        onClick={() => { setEditingId(item.id); setEditingTitleText(item.title); }}
                      >
                        {item.title}
                      </h4>
                      <button type="button" onClick={() => { setEditingId(item.id); setEditingTitleText(item.title); }} title="Edit title" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8A8784', padding: '1px' }}>
                        <Edit2 size={10} />
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '10px', color: '#6B6966' }}>
                    <span>{formatFileSize(item.fileSize)}</span>
                    <span>{formatDate(item.createdAt)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px', borderTop: '1px solid #EAE7E3', backgroundColor: '#FAFAF9' }}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const md = isPdf ? `[${item.title}](${item.url})` : `![${item.title}](${item.url})`;
                      void copied.copy(md, item.id);
                    }}
                    title="Copy Markdown code"
                    className="pic-secondary-btn"
                    style={{ padding: '3px 6px', borderRadius: '3px', fontSize: '10px', color: copied.activeKey === item.id ? '#15803D' : '#4A4845' }}
                  >
                    {copied.activeKey === item.id ? <Check size={10} color="#15803D" /> : <Copy size={10} />}
                    <span>{copied.activeKey === item.id ? 'Copied' : 'Markdown'}</span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <button
                      type="button"
                      title={isPdf ? 'Download PDF' : 'Download image'}
                      onClick={(e) => {
                        e.stopPropagation();
                        void api.downloadAuthorizedFile(item.url, item.filename || `${item.title}.${isPdf ? 'pdf' : 'png'}`);
                      }}
                      style={{ padding: '3px 5px', borderRadius: '3px', border: '1px solid #E3E1DE', backgroundColor: '#FFFFFF', color: '#4A4845', display: 'flex', alignItems: 'center', cursor: 'pointer' }}
                    >
                      <Download size={11} />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(item);
                      }}
                      title="Delete illustration"
                      style={{ padding: '3px 5px', borderRadius: '3px', border: '1px solid #FECACA', backgroundColor: '#FEF2F2', color: '#DC2626', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {pdfPreviewItem && (
        <PdfReaderModal
          isOpen={true}
          onClose={() => setPdfPreviewItem(null)}
          directFileUrl={pdfPreviewItem.url}
          courseTitle={problemTitle}
          document={
            {
              id: pdfPreviewItem.id,
              courseId: '',
              title: pdfPreviewItem.title,
              filename: pdfPreviewItem.filename,
              contentType: pdfPreviewItem.contentType,
              fileSize: pdfPreviewItem.fileSize,
              createdAt: pdfPreviewItem.createdAt,
              extractedText: '',
            } as CourseDocumentDto
          }
        />
      )}

      {previewIndex !== null && illustrations[previewIndex] && (
        <IllustrationLightbox
          items={illustrations}
          previewIndex={previewIndex}
          isFloatingWindow={isFloatingWindow}
          onChangeIndex={setPreviewIndex}
          onToggleFloating={() => setIsFloatingWindow((p) => !p)}
          onRequestDelete={(item) => setDeleteTarget(item)}
          onClose={handleClosePreview}
          formatFileSize={formatFileSize}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Attachment?"
        icon={<Trash2 size={17} />}
        iconTone="danger"
        maxWidth={380}
        message={
          <>
            Are you sure you want to delete <strong style={{ color: '#191919' }}>"{deleteTarget?.title}"</strong>? This action cannot be undone.
          </>
        }
        highlightBox={
          deleteTarget && (
            <div style={{ width: '100%', height: '110px', borderRadius: '6px', backgroundColor: '#F7F6F5', border: '1px solid #EAE7E3', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {isPdfAttachment(deleteTarget) ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#B91C1C', fontSize: '12px', fontWeight: 600 }}>
                  <FileText size={22} />
                  <span>{deleteTarget.filename || `${deleteTarget.title}.pdf`}</span>
                </div>
              ) : (
                <AuthorizedImage src={deleteTarget.url} alt={deleteTarget.title} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
              )}
            </div>
          )
        }
        confirmLabel="Delete"
        confirmingLabel="Deleting..."
        confirmTone="danger"
      />
    </div>
  );
});

ProblemIllustrationsCatalog.displayName = 'ProblemIllustrationsCatalog';

export default ProblemIllustrationsCatalog;
