import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Image as ImageIcon,
  UploadCloud,
  Clipboard,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  Copy,
  ChevronLeft,
  ChevronRight,
  X,
  Edit2,
  CheckCircle2,
  Maximize2,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import api, { ProblemIllustrationDto } from '../../services/api';

interface ProblemIllustrationsCatalogProps {
  problemId: string;
  problemTitle?: string;
  onCountChange?: (count: number) => void;
}

export const ProblemIllustrationsCatalog: React.FC<ProblemIllustrationsCatalogProps> = ({
  problemId,
  problemTitle,
  onCountChange,
}) => {
  const [illustrations, setIllustrations] = useState<ProblemIllustrationDto[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Drag and drop state
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);

  // Inline editing title
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitleText, setEditingTitleText] = useState<string>('');

  // Copied markdown / link indicator
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Lightbox modal state
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1.0);

  // Custom Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<ProblemIllustrationDto | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Fetch illustrations
  const loadIllustrations = useCallback(async () => {
    if (!problemId) return;
    setIsLoading(true);
    setUploadError(null);
    try {
      const list = await api.getProblemIllustrations(problemId);
      setIllustrations(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      console.error('Failed to load illustrations:', err);
    } finally {
      setIsLoading(false);
    }
  }, [problemId, onCountChange]);

  useEffect(() => {
    loadIllustrations();
  }, [loadIllustrations]);

  // Upload handler
  const handleFileUpload = async (files: FileList | File[], isPasted: boolean = false) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    setUploadError(null);

    try {
      let uploadedCount = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.svg')) {
          setUploadError(`File "${file.name}" is not an image (PNG, JPG, WEBP, SVG, GIF required)`);
          continue;
        }
        await api.uploadProblemIllustration(problemId, file);
        uploadedCount++;
      }
      await loadIllustrations();
      if (uploadedCount > 0) {
        showToast(
          isPasted
            ? 'Image pasted successfully'
            : `Uploaded ${uploadedCount} illustration${uploadedCount > 1 ? 's' : ''}`
        );
      }
    } catch (err: any) {
      setUploadError(err.message || 'Failed to upload image illustration');
    } finally {
      setIsUploading(false);
    }
  };

  // Direct Click "Paste Image from Clipboard" handler using Clipboard API
  const handlePasteFromClipboard = async () => {
    setUploadError(null);
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        showToast('Press Ctrl+V on your keyboard to paste the copied image');
        return;
      }

      const clipboardItems = await navigator.clipboard.read();
      let foundImage = false;

      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            foundImage = true;
            const blob = await item.getType(type);
            const ext = type.split('/')[1]?.replace('+xml', '') || 'png';
            const file = new File([blob], `pasted_diagram_${Date.now()}.${ext}`, { type });
            await handleFileUpload([file], true);
            return;
          }
        }
      }

      if (!foundImage) {
        setUploadError('No image found in your clipboard. Take a screenshot or copy an image first, then click Paste or press Ctrl+V.');
      }
    } catch (err: any) {
      console.warn('Clipboard read error:', err);
      showToast('Press Ctrl+V on your keyboard to paste the copied image');
    }
  };

  // Keyboard Clipboard Paste (Ctrl+V / Cmd+V) Listener
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const files: File[] = [];
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
        for (let i = 0; i < e.clipboardData.files.length; i++) {
          const f = e.clipboardData.files[i];
          if (f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.svg')) {
            files.push(f);
          }
        }
      }
      if (files.length === 0 && e.clipboardData?.items) {
        for (let i = 0; i < e.clipboardData.items.length; i++) {
          const item = e.clipboardData.items[i];
          if (item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) files.push(f);
          }
        }
      }

      if (files.length > 0) {
        e.preventDefault();
        e.stopPropagation();

        const normalizedFiles = files.map((f, idx) => {
          const ext = f.type ? f.type.split('/')[1]?.replace('+xml', '') : 'png';
          const safeName = (!f.name || f.name === 'image.png' || f.name === 'blob')
            ? `screenshot_${Date.now()}_${idx + 1}.${ext || 'png'}`
            : f.name;
          return new File([f], safeName, { type: f.type || 'image/png' });
        });

        handleFileUpload(normalizedFiles, true);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [problemId, loadIllustrations]);

  // Drag and Drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files, false);
    }
  };

  // Request delete: Opens the custom confirmation modal (no native window.confirm alert)
  const handleRequestDelete = (item: ProblemIllustrationDto, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setDeleteTarget(item);
  };

  // Perform deletion when confirmed in modal
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const ok = await api.deleteProblemIllustration(problemId, deleteTarget.id);
      if (ok) {
        const nextList = illustrations.filter((item) => item.id !== deleteTarget.id);
        setIllustrations(nextList);
        onCountChange?.(nextList.length);
        if (previewIndex !== null) {
          if (nextList.length === 0) {
            setPreviewIndex(null);
          } else if (previewIndex >= nextList.length) {
            setPreviewIndex(nextList.length - 1);
          }
        }
        showToast('Illustration deleted');
        setDeleteTarget(null);
      }
    } catch (err: any) {
      console.error('Delete failed:', err);
      setUploadError(err.message || 'Failed to delete illustration');
    } finally {
      setIsDeleting(false);
    }
  };

  // Save updated title
  const handleSaveTitle = async (illustrationId: string) => {
    if (!editingTitleText.trim()) {
      setEditingId(null);
      return;
    }
    try {
      const updated = await api.updateProblemIllustrationTitle(problemId, illustrationId, editingTitleText.trim());
      setIllustrations((prev) =>
        prev.map((item) => (item.id === illustrationId ? { ...item, title: updated.title } : item))
      );
    } catch (err) {
      console.error('Update title failed:', err);
    } finally {
      setEditingId(null);
    }
  };

  // Copy Markdown
  const handleCopyMarkdown = (item: ProblemIllustrationDto, e: React.MouseEvent) => {
    e.stopPropagation();
    const md = `![${item.title}](${item.url})`;
    navigator.clipboard.writeText(md);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Lightbox & Modal keyboard navigation
  useEffect(() => {
    if (previewIndex === null && !deleteTarget) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteTarget) {
          if (!isDeleting) setDeleteTarget(null);
          return;
        }
        setPreviewIndex(null);
      } else if (e.key === 'Enter' && deleteTarget) {
        if (!isDeleting) handleConfirmDelete();
      } else if (e.key === 'ArrowRight' && !deleteTarget) {
        setPreviewIndex((prev) => (prev !== null && prev < illustrations.length - 1 ? prev + 1 : 0));
        setLightboxZoom(1.0);
      } else if (e.key === 'ArrowLeft' && !deleteTarget) {
        setPreviewIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : illustrations.length - 1));
        setLightboxZoom(1.0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewIndex, illustrations.length, deleteTarget, isDeleting]);

  const formatFileSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatDate = (iso: string): string => {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return '';
    }
  };

  const activePreviewItem = previewIndex !== null ? illustrations[previewIndex] : null;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        backgroundColor: '#FFFFFF',
        color: '#191919',
        overflowY: 'auto',
        position: 'relative',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden file input for Browse */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml,image/gif"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) {
            handleFileUpload(e.target.files, false);
            e.target.value = '';
          }
        }}
      />

      {/* Top Header / Actions Bar (Monochrome Product Theme) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          borderBottom: '1px solid #E3E1DE',
          backgroundColor: '#FFFFFF',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ImageIcon size={15} color="#191919" />
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919', letterSpacing: '-0.01em' }}>
            Problem Illustrations & Diagrams
          </span>
          <span
            style={{
              fontSize: '10px',
              fontWeight: 600,
              padding: '1px 6px',
              borderRadius: '10px',
              backgroundColor: '#EAE7E3',
              color: '#191919',
              border: '1px solid #E3E1DE',
              fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            {illustrations.length}
          </span>
        </div>

        {/* Action Buttons: Paste Image & Browse File */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {/* Primary Action: Paste Image from Clipboard */}
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            disabled={isUploading}
            title="Paste copied image from clipboard (or press Ctrl+V)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 11px',
              borderRadius: '4px',
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: '1px solid #000000',
              fontSize: '11.5px',
              fontWeight: 600,
              cursor: isUploading ? 'not-allowed' : 'pointer',
              opacity: isUploading ? 0.7 : 1,
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => {
              if (!isUploading) e.currentTarget.style.backgroundColor = '#262626';
            }}
            onMouseLeave={(e) => {
              if (!isUploading) e.currentTarget.style.backgroundColor = '#000000';
            }}
          >
            {isUploading ? <Loader2 size={12} className="animate-spin" /> : <Clipboard size={12} />}
            <span>Paste Image</span>
            <kbd
              style={{
                fontSize: '9px',
                padding: '1px 4px',
                borderRadius: '3px',
                backgroundColor: 'rgba(255, 255, 255, 0.2)',
                color: '#FFFFFF',
                fontFamily: "'JetBrains Mono', monospace",
                marginLeft: '2px',
              }}
            >
              Ctrl+V
            </kbd>
          </button>

          {/* Secondary Action: Browse File */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 10px',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              color: '#191919',
              border: '1px solid #E3E1DE',
              fontSize: '11.5px',
              fontWeight: 500,
              cursor: isUploading ? 'not-allowed' : 'pointer',
              opacity: isUploading ? 0.7 : 1,
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              if (!isUploading) e.currentTarget.style.backgroundColor = '#F7F6F5';
            }}
            onMouseLeave={(e) => {
              if (!isUploading) e.currentTarget.style.backgroundColor = '#FFFFFF';
            }}
          >
            <UploadCloud size={12} color="#6B6966" />
            <span>Upload</span>
          </button>
        </div>
      </div>

      {/* Floating Success Toast */}
      {toastMessage && (
        <div
          style={{
            position: 'absolute',
            top: '52px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 14px',
            borderRadius: '20px',
            backgroundColor: '#191919',
            color: '#FFFFFF',
            fontSize: '11.5px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            zIndex: 100,
          }}
        >
          <CheckCircle2 size={13} color="#4ADE80" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Error alert banner */}
      {uploadError && (
        <div
          style={{
            margin: '10px 16px 0 16px',
            padding: '8px 12px',
            borderRadius: '4px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#B91C1C',
            fontSize: '11.5px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertCircle size={13} color="#DC2626" />
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#B91C1C', padding: 0 }}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Drag & Drop Overlay Indicator (Monochrome Theme) */}
      {isDraggingOver && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(255, 255, 255, 0.94)',
            border: '2px dashed #000000',
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            pointerEvents: 'none',
          }}
        >
          <UploadCloud size={36} color="#000000" />
          <span style={{ fontSize: '14px', fontWeight: 700, color: '#000000' }}>Drop image to upload</span>
          <span style={{ fontSize: '11.5px', color: '#6B6966' }}>Release to add to illustrations</span>
        </div>
      )}

      {/* Content Area */}
      <div style={{ flex: 1, padding: '16px', overflowY: 'auto' }}>
        {isLoading ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              height: '200px',
              gap: '10px',
              color: '#6B6966',
            }}
          >
            <Loader2 size={20} className="animate-spin" color="#191919" />
            <span style={{ fontSize: '11.5px' }}>Loading illustration catalog...</span>
          </div>
        ) : illustrations.length === 0 ? (
          /* Empty State Drop & Paste Zone */
          <div
            onClick={handlePasteFromClipboard}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '40px 20px',
              borderRadius: '6px',
              border: '1px dashed #E3E1DE',
              backgroundColor: '#FAFAF9',
              cursor: 'pointer',
              textAlign: 'center',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#000000';
              e.currentTarget.style.backgroundColor = '#F7F6F5';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = '#E3E1DE';
              e.currentTarget.style.backgroundColor = '#FAFAF9';
            }}
          >
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                backgroundColor: '#FFFFFF',
                border: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '12px',
                color: '#191919',
              }}
            >
              <Clipboard size={20} />
            </div>
            <h3 style={{ fontSize: '13.5px', fontWeight: 600, color: '#000000', margin: '0 0 5px 0' }}>
              No illustrations attached yet
            </h3>
            <p style={{ fontSize: '12px', color: '#6B6966', margin: '0 0 16px 0', maxWidth: '320px', lineHeight: '1.5' }}>
              Attach algorithm diagrams, tree sketches, or recurrence illustrations to <strong>{problemTitle || 'this problem'}</strong>.
            </p>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePasteFromClipboard();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 14px',
                  borderRadius: '4px',
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Clipboard size={12} />
                <span>Paste Image (Ctrl+V)</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  backgroundColor: '#FFFFFF',
                  color: '#191919',
                  border: '1px solid #E3E1DE',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                <UploadCloud size={12} color="#6B6966" />
                <span>Browse File</span>
              </button>
            </div>
          </div>
        ) : (
          /* Illustrations Catalog Cards Grid */
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '14px',
            }}
          >
            {illustrations.map((item, idx) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: '6px',
                  border: '1px solid #E3E1DE',
                  backgroundColor: '#FFFFFF',
                  overflow: 'hidden',
                  transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                  position: 'relative',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#000000';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.06)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#E3E1DE';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                {/* Thumbnail Preview (Click opens lightbox) */}
                <div
                  onClick={() => {
                    setPreviewIndex(idx);
                    setLightboxZoom(1.0);
                  }}
                  style={{
                    height: '145px',
                    width: '100%',
                    backgroundColor: '#F7F6F5',
                    cursor: 'pointer',
                    position: 'relative',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderBottom: '1px solid #EAE7E3',
                  }}
                  title="Click to inspect full resolution"
                >
                  <img
                    src={item.url}
                    alt={item.title}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '100%',
                      objectFit: 'contain',
                      display: 'block',
                      transition: 'transform 0.2s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.03)')}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1.0)')}
                    loading="lazy"
                  />

                  {/* Hover Overlay Inspect Badge */}
                  <div
                    style={{
                      position: 'absolute',
                      top: '6px',
                      right: '6px',
                      padding: '2px 5px',
                      borderRadius: '3px',
                      backgroundColor: 'rgba(0, 0, 0, 0.75)',
                      color: '#FFFFFF',
                      fontSize: '9.5px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px',
                    }}
                  >
                    <Maximize2 size={9} />
                    <span>View</span>
                  </div>
                </div>

                {/* Card Info & Title */}
                <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                  {editingId === item.id ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input
                        type="text"
                        value={editingTitleText}
                        onChange={(e) => setEditingTitleText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveTitle(item.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        style={{
                          flex: 1,
                          fontSize: '11.5px',
                          padding: '2px 5px',
                          borderRadius: '3px',
                          border: '1px solid #000000',
                          outline: 'none',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveTitle(item.id)}
                        style={{
                          padding: '3px 5px',
                          backgroundColor: '#000000',
                          color: '#FFFFFF',
                          border: 'none',
                          borderRadius: '3px',
                          cursor: 'pointer',
                        }}
                      >
                        <Check size={10} />
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '4px' }}>
                      <h4
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: '#191919',
                          margin: 0,
                          lineHeight: '1.4',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                        }}
                        title={item.title}
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingTitleText(item.title);
                        }}
                      >
                        {item.title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingTitleText(item.title);
                        }}
                        title="Edit title"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#8A8784', padding: '1px' }}
                      >
                        <Edit2 size={10} />
                      </button>
                    </div>
                  )}

                  {/* Metadata Row */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '10px', color: '#6B6966' }}>
                    <span>{formatFileSize(item.fileSize)}</span>
                    <span>{formatDate(item.createdAt)}</span>
                  </div>
                </div>

                {/* Card Action Buttons Bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '5px 8px',
                    borderTop: '1px solid #EAE7E3',
                    backgroundColor: '#FAFAF9',
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => handleCopyMarkdown(item, e)}
                    title="Copy Markdown code"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 6px',
                      borderRadius: '3px',
                      border: '1px solid #E3E1DE',
                      backgroundColor: '#FFFFFF',
                      color: copiedId === item.id ? '#15803D' : '#4A4845',
                      fontSize: '10px',
                      fontWeight: 500,
                      cursor: 'pointer',
                    }}
                  >
                    {copiedId === item.id ? <Check size={10} color="#15803D" /> : <Copy size={10} />}
                    <span>{copiedId === item.id ? 'Copied' : 'Markdown'}</span>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <a
                      href={item.url}
                      download={item.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Download image"
                      style={{
                        padding: '3px 5px',
                        borderRadius: '3px',
                        border: '1px solid #E3E1DE',
                        backgroundColor: '#FFFFFF',
                        color: '#4A4845',
                        display: 'flex',
                        alignItems: 'center',
                        textDecoration: 'none',
                        fontSize: '10px',
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Download size={11} />
                    </a>

                    <button
                      type="button"
                      onClick={(e) => handleRequestDelete(item, e)}
                      title="Delete illustration"
                      style={{
                        padding: '3px 5px',
                        borderRadius: '3px',
                        border: '1px solid #FECACA',
                        backgroundColor: '#FEF2F2',
                        color: '#DC2626',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ================= LIGHTBOX PREVIEW MODAL (Dark Charcoal Theme) ================= */}
      {previewIndex !== null && activePreviewItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100000,
            backgroundColor: 'rgba(20, 20, 19, 0.94)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            flexDirection: 'column',
          }}
          onClick={() => setPreviewIndex(null)}
        >
          {/* Lightbox Topbar */}
          <div
            style={{
              padding: '10px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: 'rgba(26, 25, 23, 0.95)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
              color: '#FFFFFF',
              zIndex: 10,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <ImageIcon size={15} color="#FFFFFF" />
              <div>
                <h3 style={{ fontSize: '13px', fontWeight: 600, margin: 0, color: '#FFFFFF' }}>
                  {activePreviewItem.title}
                </h3>
                <span style={{ fontSize: '10.5px', color: '#A1A1AA' }}>
                  {activePreviewItem.filename} · {formatFileSize(activePreviewItem.fileSize)} ·{' '}
                  {formatDate(activePreviewItem.createdAt)}
                </span>
              </div>
            </div>

            {/* Lightbox Toolbar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {/* Zoom Out */}
              <button
                type="button"
                onClick={() => setLightboxZoom((prev) => Math.max(0.4, Math.round((prev - 0.2) * 10) / 10))}
                style={{
                  padding: '5px 7px',
                  borderRadius: '3px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
                title="Zoom out"
              >
                <ZoomOut size={13} />
              </button>

              <span style={{ fontSize: '11px', color: '#D4D4D8', minWidth: '36px', textAlign: 'center' }}>
                {Math.round(lightboxZoom * 100)}%
              </span>

              {/* Zoom In */}
              <button
                type="button"
                onClick={() => setLightboxZoom((prev) => Math.min(3.0, Math.round((prev + 0.2) * 10) / 10))}
                style={{
                  padding: '5px 7px',
                  borderRadius: '3px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
                title="Zoom in"
              >
                <ZoomIn size={13} />
              </button>

              {/* Reset Zoom */}
              <button
                type="button"
                onClick={() => setLightboxZoom(1.0)}
                style={{
                  padding: '5px 7px',
                  borderRadius: '3px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
                title="Reset zoom to 100%"
              >
                <RotateCcw size={13} />
              </button>

              <div style={{ width: '1px', height: '16px', backgroundColor: 'rgba(255, 255, 255, 0.15)', margin: '0 2px' }} />

              {/* Download */}
              <a
                href={activePreviewItem.url}
                download={activePreviewItem.filename}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 9px',
                  borderRadius: '3px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  textDecoration: 'none',
                  fontSize: '11px',
                  fontWeight: 500,
                }}
              >
                <Download size={12} />
                <span>Download</span>
              </a>

              {/* Delete from Lightbox */}
              <button
                type="button"
                onClick={() => handleRequestDelete(activePreviewItem)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 9px',
                  borderRadius: '3px',
                  backgroundColor: 'rgba(220, 38, 38, 0.2)',
                  border: '1px solid rgba(220, 38, 38, 0.4)',
                  color: '#FCA5A5',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 500,
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(220, 38, 38, 0.35)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(220, 38, 38, 0.2)')}
                title="Delete illustration"
              >
                <Trash2 size={12} />
                <span>Delete</span>
              </button>

              {/* Close */}
              <button
                type="button"
                onClick={() => setPreviewIndex(null)}
                style={{
                  padding: '5px 7px',
                  borderRadius: '3px',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  marginLeft: '4px',
                }}
                title="Close (Esc)"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Lightbox Center Image Viewport */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              padding: '20px',
            }}
          >
            {/* Left Prev Arrow */}
            {illustrations.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPreviewIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : illustrations.length - 1));
                  setLightboxZoom(1.0);
                }}
                style={{
                  position: 'absolute',
                  left: '16px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  padding: '8px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(26, 25, 23, 0.85)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  zIndex: 20,
                  transition: 'background-color 0.15s ease',
                }}
                title="Previous image (Left Arrow)"
              >
                <ChevronLeft size={18} />
              </button>
            )}

            {/* Center Zoomable Image */}
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '90vw',
                maxHeight: '82vh',
                overflow: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={activePreviewItem.url}
                alt={activePreviewItem.title}
                style={{
                  transform: `scale(${lightboxZoom})`,
                  transformOrigin: 'center center',
                  transition: 'transform 0.15s ease-out',
                  maxWidth: '100%',
                  maxHeight: '80vh',
                  objectFit: 'contain',
                  borderRadius: '4px',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                  userSelect: 'none',
                }}
              />
            </div>

            {/* Right Next Arrow */}
            {illustrations.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPreviewIndex((prev) => (prev !== null && prev < illustrations.length - 1 ? prev + 1 : 0));
                  setLightboxZoom(1.0);
                }}
                style={{
                  position: 'absolute',
                  right: '16px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  padding: '8px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(26, 25, 23, 0.85)',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  zIndex: 20,
                  transition: 'background-color 0.15s ease',
                }}
                title="Next image (Right Arrow)"
              >
                <ChevronRight size={18} />
              </button>
            )}
          </div>

          {/* Lightbox Footer Position */}
          <div
            style={{
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              color: '#A1A1AA',
              backgroundColor: 'rgba(26, 25, 23, 0.95)',
            }}
          >
            {previewIndex + 1} of {illustrations.length} illustrations
          </div>
        </div>
      )}

      {/* ================= CUSTOM CONFIRMATION MODAL ================= */}
      {deleteTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100010,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => {
            if (!isDeleting) setDeleteTarget(null);
          }}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E3E1DE',
              boxShadow: '0 20px 45px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.06)',
              width: '100%',
              maxWidth: '380px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  backgroundColor: '#FEE2E2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: '#DC2626',
                }}
              >
                <Trash2 size={17} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: '14.5px', fontWeight: 600, color: '#191919' }}>
                  Delete Illustration?
                </h3>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#6B6966', lineHeight: '1.45', wordBreak: 'break-word' }}>
                  Are you sure you want to delete <strong style={{ color: '#191919' }}>"{deleteTarget.title}"</strong>? This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#8A8784',
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  padding: '2px',
                  borderRadius: '3px',
                }}
                title="Cancel (Esc)"
              >
                <X size={15} />
              </button>
            </div>

            {/* Thumbnail Preview in Modal */}
            <div
              style={{
                width: '100%',
                height: '110px',
                borderRadius: '6px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #EAE7E3',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={deleteTarget.url}
                alt={deleteTarget.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                }}
              />
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', marginTop: '2px' }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                style={{
                  padding: '6px 14px',
                  borderRadius: '4px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: '#191919',
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  if (!isDeleting) e.currentTarget.style.backgroundColor = '#F7F6F5';
                }}
                onMouseLeave={(e) => {
                  if (!isDeleting) e.currentTarget.style.backgroundColor = '#FFFFFF';
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 16px',
                  borderRadius: '4px',
                  backgroundColor: '#DC2626',
                  border: '1px solid #DC2626',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#FFFFFF',
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  transition: 'background-color 0.15s ease',
                  opacity: isDeleting ? 0.75 : 1,
                }}
                onMouseEnter={(e) => {
                  if (!isDeleting) e.currentTarget.style.backgroundColor = '#B91C1C';
                }}
                onMouseLeave={(e) => {
                  if (!isDeleting) e.currentTarget.style.backgroundColor = '#DC2626';
                }}
              >
                {isDeleting && <Loader2 size={12} className="animate-spin" />}
                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProblemIllustrationsCatalog;
