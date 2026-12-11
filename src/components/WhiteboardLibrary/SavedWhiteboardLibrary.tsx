import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Brain,
  Clock,
  FileText,
  Layers,
  Loader2,
  Play,
  Search,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import api, {
  type SavedWhiteboardDetailDto,
  type SavedWhiteboardSummaryDto,
} from '../../services/api';
import { useSavedWhiteboards } from '../../hooks/useSavedWhiteboards';
import { renderLessonSceneSnapshots } from '../../utils/whiteboardSnapshot';
import { WhiteboardVideoPlayer } from '../Common/WhiteboardVideoPlayer';
import { WhiteboardPdfPreviewModal } from '../Common/WhiteboardPdfPreviewModal';
import ConfirmDialog from '../Modal/ConfirmDialog';

type SourceFilter = 'ALL' | 'MINDS_EYE' | 'PDF_LESSON';

const SOURCE_META: Record<string, { label: string; bg: string; color: string; border: string }> = {
  MINDS_EYE: { label: "Mind's Eye", bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' },
  PDF_LESSON: { label: 'PDF Lesson', bg: '#F7F6F5', color: '#191919', border: '#E3E1DE' },
  CUSTOM: { label: 'Whiteboard', bg: '#F0EEEB', color: '#191919', border: '#E3E1DE' },
};

function formatRelativeDate(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface SavedWhiteboardLibraryProps {
  externalSearch?: string;
  hideSearchBar?: boolean;
  itemsOverride?: SavedWhiteboardSummaryDto[];
  isLoadingOverride?: boolean;
  onLoadDetailOverride?: (id: string) => Promise<SavedWhiteboardDetailDto | null>;
  onRemoveOverride?: (id: string) => Promise<boolean>;
}

/**
 * Dedicated gallery for revisiting saved AI whiteboards, watching in fullview without
 * regenerating, and reading/downloading generated whiteboard study PDFs.
 */
export const SavedWhiteboardLibrary: React.FC<SavedWhiteboardLibraryProps> = ({
  externalSearch,
  hideSearchBar = false,
  itemsOverride,
  isLoadingOverride,
  onLoadDetailOverride,
  onRemoveOverride,
}) => {
  const ownHook = useSavedWhiteboards({ enabled: itemsOverride === undefined });
  const items = itemsOverride ?? ownHook.items;
  const isLoading = isLoadingOverride ?? ownHook.isLoading;
  const loadDetail = onLoadDetailOverride ?? ownHook.loadDetail;
  const remove = onRemoveOverride ?? ownHook.remove;

  const [localSearch, setLocalSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [busyAction, setBusyAction] = useState<{ id: string; mode: 'watch' | 'pdf' } | null>(null);
  const [activePlayerDetail, setActivePlayerDetail] = useState<SavedWhiteboardDetailDto | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ title: string; blob: Blob } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedWhiteboardSummaryDto | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveQuery = (externalSearch !== undefined ? externalSearch : localSearch).trim().toLowerCase();

  const { filteredItems, counts } = useMemo(() => {
    let mindsEye = 0;
    let pdfLesson = 0;
    const out: SavedWhiteboardSummaryDto[] = [];
    for (const item of items) {
      if (item.sourceType === 'MINDS_EYE') mindsEye += 1;
      else if (item.sourceType === 'PDF_LESSON') pdfLesson += 1;

      if (sourceFilter !== 'ALL' && item.sourceType !== sourceFilter) continue;
      if (effectiveQuery) {
        const hay = `${item.title || ''} ${item.topic || ''}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) continue;
      }
      out.push(item);
    }
    return {
      filteredItems: out,
      counts: { ALL: items.length, MINDS_EYE: mindsEye, PDF_LESSON: pdfLesson },
    };
  }, [items, sourceFilter, effectiveQuery]);

  useEffect(() => {
    if (!activePlayerDetail || pdfPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePlayerDetail(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePlayerDetail, pdfPreview]);

  const handleWatch = async (item: SavedWhiteboardSummaryDto) => {
    if (busyAction) return;
    setErrorMsg(null);
    setBusyAction({ id: item.id, mode: 'watch' });
    try {
      const detail = await loadDetail(item.id);
      if (!detail?.lesson?.steps?.length) {
        setErrorMsg('Could not load saved whiteboard lesson.');
        return;
      }
      setActivePlayerDetail(detail);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenPdf = async (item: SavedWhiteboardSummaryDto) => {
    if (busyAction) return;
    setErrorMsg(null);
    setBusyAction({ id: item.id, mode: 'pdf' });
    try {
      const detail = await loadDetail(item.id);
      if (!detail?.lesson?.steps?.length) {
        setErrorMsg('Could not load saved whiteboard for PDF export.');
        return;
      }
      const sceneImages = renderLessonSceneSnapshots(detail.lesson);
      const blob = await api.exportWhiteboardPdf({
        title: detail.title,
        lesson: detail.lesson,
        sceneImages,
      });
      if (!blob) {
        setErrorMsg('Failed to build whiteboard PDF.');
        return;
      }
      setPdfPreview({ title: detail.title, blob });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E3E1DE',
          borderRadius: '10px',
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Video size={18} color="#000000" />
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#000000' }}>
              Saved Whiteboards Studio
            </h2>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                backgroundColor: '#F0EEEB',
                color: '#191919',
                border: '1px solid #E3E1DE',
                borderRadius: '99px',
                padding: '1px 8px',
              }}
            >
              {items.length} Saved
            </span>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#6B6966' }}>
            Revisit saved Mind's Eye & PDF whiteboard videos in fullview or export readable study PDFs without regenerating.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {(
            [
              ['ALL', 'All', counts.ALL],
              ['MINDS_EYE', "Mind's Eye", counts.MINDS_EYE],
              ['PDF_LESSON', 'PDF Lessons', counts.PDF_LESSON],
            ] as const
          ).map(([id, label, count]) => {
            const active = sourceFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSourceFilter(id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 12px',
                  borderRadius: '99px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  backgroundColor: active ? '#000000' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#6B6966',
                  border: active ? '1px solid #000000' : '1px solid #E3E1DE',
                }}
              >
                <span>{label}</span>
                <span style={{ opacity: 0.78, fontSize: '11px' }}>{count}</span>
              </button>
            );
          })}

          {!hideSearchBar && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                borderRadius: '6px',
                padding: '6px 10px',
                width: '230px',
              }}
            >
              <Search size={13} color="#6B6966" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search saved whiteboards..."
                style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: '12px', color: '#191919', width: '100%' }}
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={() => setLocalSearch('')}
                  style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer', padding: 0 }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: '8px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            fontSize: '12.5px',
            fontWeight: 500,
          }}
        >
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '56px 20px', gap: '10px', color: '#475569' }}>
          <Loader2 size={20} className="animate-spin" />
          <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading saved whiteboards...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px dashed #CBD5E1',
            borderRadius: '12px',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <Bookmark size={32} color="#94A3B8" />
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>
            {items.length === 0 ? 'No Saved Whiteboards Yet' : 'No Whiteboards Match Your Filter'}
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: '#64748B', maxWidth: '460px', lineHeight: 1.55 }}>
            {items.length === 0
              ? "Open any PDF's AI Lesson tab or Mind's Eye Whiteboard Video and click Save. Your generated whiteboards will appear here for instant replay and PDF reading."
              : 'Try clearing the search query or switching to All whiteboards.'}
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
            gap: '20px',
          }}
        >
          {filteredItems.map((item) => {
            const meta = SOURCE_META[item.sourceType] || SOURCE_META.CUSTOM;
            const isBusyWatch = busyAction?.id === item.id && busyAction.mode === 'watch';
            const isBusyPdf = busyAction?.id === item.id && busyAction.mode === 'pdf';
            return (
              <div
                key={item.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div
                  onClick={() => void handleWatch(item)}
                  style={{
                    position: 'relative',
                    aspectRatio: '16 / 9',
                    backgroundColor: '#F8F5EE',
                    borderBottom: '1px solid #E3E1DE',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  title="Click to watch whiteboard in Fullview"
                >
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', color: '#64748B' }}>
                      {item.sourceType === 'MINDS_EYE' ? <Brain size={28} /> : <Sparkles size={28} />}
                      <span style={{ fontSize: '11.5px', fontWeight: 600 }}>{item.stepCount} Whiteboard Scenes</span>
                    </div>
                  )}

                  <span
                    style={{
                      position: 'absolute',
                      top: '10px',
                      left: '10px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '99px',
                      backgroundColor: meta.bg,
                      color: meta.color,
                      border: `1px solid ${meta.border}`,
                    }}
                  >
                    {meta.label}
                  </span>

                  <span
                    style={{
                      position: 'absolute',
                      bottom: '10px',
                      right: '10px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(14, 14, 17, 0.86)',
                      color: '#F4F4F5',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <Layers size={11} />
                    <span>{item.stepCount} scenes</span>
                  </span>
                </div>

                <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                  <div style={{ flex: 1 }}>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: '14.5px',
                        fontWeight: 700,
                        color: '#000000',
                        lineHeight: 1.35,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                      title={item.title}
                    >
                      {item.title}
                    </h3>
                    {item.topic && item.topic !== item.title && (
                      <div style={{ fontSize: '12px', color: '#6B6966', marginTop: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.topic}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px', fontSize: '11px', color: '#6B6966' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={11} /> ~{item.estimatedMinutes} min
                      </span>
                      {item.updatedAt && <span>• {formatRelativeDate(item.updatedAt)}</span>}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '8px', borderTop: '1px solid #F0EEEB' }}>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleWatch(item)}
                      style={{
                        flex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        backgroundColor: '#000000',
                        color: '#FFFFFF',
                        border: '1px solid #000000',
                        borderRadius: '6px',
                        padding: '7px 12px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: busyAction ? 'wait' : 'pointer',
                      }}
                    >
                      {isBusyWatch ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                      <span>Watch Fullview</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleOpenPdf(item)}
                      title="Open & Download Whiteboard Study PDF"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        backgroundColor: '#FFFFFF',
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                        borderRadius: '6px',
                        padding: '7px 11px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: busyAction ? 'wait' : 'pointer',
                      }}
                    >
                      {isBusyPdf ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                      <span>PDF</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => setDeleteTarget(item)}
                      title="Delete saved whiteboard"
                      aria-label={`Delete ${item.title}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: '#FFFFFF',
                        color: '#6B6966',
                        border: '1px solid #E3E1DE',
                        borderRadius: '6px',
                        padding: '7px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activePlayerDetail && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 99990,
            backgroundColor: '#0E0E11',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <WhiteboardVideoPlayer
            lesson={activePlayerDetail.lesson}
            title={activePlayerDetail.title}
            dataId={activePlayerDetail.id}
            autoPlayOnLessonChange
            saveContext={{
              id: activePlayerDetail.id,
              courseId: activePlayerDetail.courseId,
              documentId: activePlayerDetail.documentId,
              problemId: activePlayerDetail.problemId,
              sourceType: activePlayerDetail.sourceType,
              topic: activePlayerDetail.topic,
            }}
            headerLeft={(
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => setActivePlayerDetail(null)}
                  title="Close player (Esc)"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    backgroundColor: '#1C1C22',
                    color: '#F4F4F5',
                    border: '1px solid #2A2A33',
                    borderRadius: '6px',
                    padding: '5px 9px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <X size={13} />
                  <span>Close</span>
                </button>
                <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#F4F4F5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '300px' }}>
                  {activePlayerDetail.title}
                </span>
              </div>
            )}
          />
        </div>
      )}

      <WhiteboardPdfPreviewModal
        isOpen={Boolean(pdfPreview)}
        title={pdfPreview?.title || 'Whiteboard Study Guide'}
        pdfBlob={pdfPreview?.blob ?? null}
        onClose={() => setPdfPreview(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await remove(deleteTarget.id);
          }
        }}
        title="Delete Saved Whiteboard?"
        subtitle={deleteTarget?.title}
        icon={<Trash2 size={18} color="#DC2626" />}
        message="This will remove the saved whiteboard lesson from your library. You can regenerate a new one anytime."
        confirmLabel="Delete Whiteboard"
        confirmingLabel="Deleting..."
      />
    </div>
  );
};

export default SavedWhiteboardLibrary;
