import React, { useState } from 'react';
import { BookmarkCheck, Loader2, Play, Sparkles } from 'lucide-react';
import api, { TeachingBoardLessonDto } from '../../services/api';
import { useSavedWhiteboards } from '../../hooks/useSavedWhiteboards';
import { WhiteboardVideoPlayer } from '../Common/WhiteboardVideoPlayer';

interface TeachingWhiteboardProps {
  courseId?: string;
  documentId: string;
  documentTitle: string;
  extractedText: string;
}

/**
 * PDF Studio-mode Video Whiteboard wrapper that generates AI lessons from PDF text,
 * supports instant loading of saved whiteboards without regenerating,
 * and delegates playback, voice alignment, PDF export, and WebM recording to WhiteboardVideoPlayer.
 */
export const TeachingWhiteboard: React.FC<TeachingWhiteboardProps> = ({
  courseId,
  documentId,
  documentTitle,
  extractedText,
}) => {
  const [topicFocus, setTopicFocus] = useState('');
  const [targetMinutes, setTargetMinutes] = useState(5);
  const [lesson, setLesson] = useState<TeachingBoardLessonDto | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOpeningSavedId, setIsOpeningSavedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { items: savedLessons, loadDetail } = useSavedWhiteboards({
    documentId,
    sourceType: 'PDF_LESSON',
    enabled: Boolean(documentId),
  });

  const handleOpenSaved = async (savedId: string) => {
    if (!savedId || isOpeningSavedId) return;
    setErrorMsg(null);
    setIsOpeningSavedId(savedId);
    try {
      const detail = await loadDetail(savedId);
      if (!detail?.lesson?.steps?.length) {
        setErrorMsg('Saved whiteboard could not be loaded.');
        return;
      }
      setLesson(detail.lesson);
      setActiveSavedId(detail.id);
      if (detail.topic) setTopicFocus(detail.topic);
    } finally {
      setIsOpeningSavedId(null);
    }
  };

  const handleGenerateLesson = async () => {
    const bodyText = extractedText?.trim() || `Explain key concepts from ${documentTitle}`;
    setErrorMsg(null);
    setIsGenerating(true);

    const res = await api.generateTeachingBoardLesson({
      title: documentTitle,
      content: bodyText,
      topic: topicFocus.trim() || undefined,
      targetMinutes,
    });

    setIsGenerating(false);
    if (!res || !res.steps || res.steps.length === 0) {
      setErrorMsg('Could not generate studio lesson cleanly. Please try again.');
      return;
    }
    setActiveSavedId(null);
    setLesson(res);
  };

  const headerControls = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '280px', flexWrap: 'wrap' }}>
      {savedLessons.length > 0 && (
        <select
          value={activeSavedId || ''}
          onChange={(e) => {
            if (e.target.value) void handleOpenSaved(e.target.value);
          }}
          aria-label="Open saved whiteboard for this PDF"
          title="Revisit a saved whiteboard without regenerating"
          style={{ backgroundColor: '#064E3B', border: '1px solid #10B981', borderRadius: '6px', padding: '5px 8px', fontSize: '11.5px', fontWeight: 600, color: '#D1FAE5', maxWidth: '210px', cursor: 'pointer' }}
        >
          <option value="">Saved ({savedLessons.length})...</option>
          {savedLessons.map((item) => (
            <option key={item.id} value={item.id} style={{ backgroundColor: '#0F172A', color: '#F8FAFC' }}>
              {item.title} ({item.stepCount} scenes)
            </option>
          ))}
        </select>
      )}
      <input
        type="text"
        value={topicFocus}
        onChange={(e) => setTopicFocus(e.target.value)}
        placeholder="Topic / chapter focus (optional)..."
        style={{ flex: 1, maxWidth: '240px', backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '6px', padding: '5px 10px', fontSize: '12px', color: '#F8FAFC', outline: 'none' }}
      />
      <select
        value={targetMinutes}
        onChange={(e) => setTargetMinutes(Number(e.target.value))}
        aria-label="Lesson duration"
        style={{ backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '6px', padding: '5px 8px', fontSize: '12px', color: '#E2E8F0' }}
      >
        <option value={4}>4 min</option>
        <option value={5}>5 min</option>
        <option value={6}>6 min</option>
        <option value={8}>8 min</option>
      </select>
      <button
        type="button"
        onClick={() => void handleGenerateLesson()}
        disabled={isGenerating}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '12px', fontWeight: 600, cursor: isGenerating ? 'wait' : 'pointer', opacity: isGenerating ? 0.75 : 1 }}
      >
        {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
        <span>{isGenerating ? 'Directing Studio...' : lesson ? 'Regenerate Lesson' : 'Generate Studio Lesson'}</span>
      </button>
    </div>
  );

  const emptyHero = (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '24px', textAlign: 'center', background: 'radial-gradient(circle at top, #FFFFFF 0%, #EEF2F6 80%)', overflowY: 'auto' }}>
      <Sparkles size={38} color="#2563EB" />
      <div style={{ fontSize: '19px', fontWeight: 700, color: '#0F172A' }}>Intuition-First Tablet Whiteboard</div>
      <div style={{ fontSize: '13px', color: '#475569', maxWidth: '520px', lineHeight: 1.55 }}>
        Turns <strong>{documentTitle}</strong> into a continuous human-drawn whiteboard lesson: single-stroke writing, live plots, node networks, and word-synced ink gestures on open paper. Powered by local Kokoro Studio voice with PDF & WebM export.
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '6px' }}>
        {savedLessons.length > 0 && (
          <button
            type="button"
            disabled={Boolean(isOpeningSavedId)}
            onClick={() => void handleOpenSaved(savedLessons[0].id)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: '#059669', color: '#FFFFFF', border: 'none', borderRadius: '7px', padding: '10px 18px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
          >
            {isOpeningSavedId === savedLessons[0].id ? <Loader2 size={15} className="animate-spin" /> : <BookmarkCheck size={15} />}
            <span>Resume Saved ({savedLessons[0].stepCount} scenes)</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleGenerateLesson()}
          disabled={isGenerating}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: '7px', padding: '10px 20px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
        >
          {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
          <span>{isGenerating ? 'Directing Ink & Script...' : 'Generate & Play Lesson'}</span>
        </button>
      </div>

      {savedLessons.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center', maxWidth: '560px', marginTop: '4px' }}>
          {savedLessons.slice(1, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={Boolean(isOpeningSavedId)}
              onClick={() => void handleOpenSaved(item.id)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '99px', padding: '4px 10px', fontSize: '11.5px', fontWeight: 600, color: '#0F172A', cursor: 'pointer' }}
            >
              <BookmarkCheck size={12} color="#059669" />
              <span>{item.topic || item.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <WhiteboardVideoPlayer
      lesson={lesson}
      title={documentTitle}
      dataId={documentId}
      headerLeft={headerControls}
      emptyState={emptyHero}
      errorMsg={errorMsg}
      onError={setErrorMsg}
      saveContext={{
        id: activeSavedId ?? undefined,
        courseId,
        documentId,
        sourceType: 'PDF_LESSON',
        topic: topicFocus.trim() || lesson?.topic,
      }}
      onSaved={(summary) => setActiveSavedId(summary.id)}
      autoPlayOnLessonChange
    />
  );
};

export default TeachingWhiteboard;
