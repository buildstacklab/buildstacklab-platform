import React, { useState } from 'react';
import { Loader2, Play, Sparkles } from 'lucide-react';
import api, { TeachingBoardLessonDto } from '../../services/api';
import { WhiteboardVideoPlayer } from '../Common/WhiteboardVideoPlayer';

interface TeachingWhiteboardProps {
  documentId: string;
  documentTitle: string;
  extractedText: string;
}

/**
 * PDF Studio-mode Video Whiteboard wrapper that generates AI lessons from PDF text
 * and delegates playback, voice alignment, and WebM recording to WhiteboardVideoPlayer.
 */
export const TeachingWhiteboard: React.FC<TeachingWhiteboardProps> = ({
  documentId,
  documentTitle,
  extractedText,
}) => {
  const [topicFocus, setTopicFocus] = useState('');
  const [targetMinutes, setTargetMinutes] = useState(5);
  const [lesson, setLesson] = useState<TeachingBoardLessonDto | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    setLesson(res);
  };

  const headerControls = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '280px' }}>
      <input
        type="text"
        value={topicFocus}
        onChange={(e) => setTopicFocus(e.target.value)}
        placeholder="Topic / chapter focus (optional)..."
        style={{ flex: 1, maxWidth: '260px', backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '6px', padding: '5px 10px', fontSize: '12px', color: '#F8FAFC', outline: 'none' }}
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
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '24px', textAlign: 'center', background: 'radial-gradient(circle at top, #FFFFFF 0%, #EEF2F6 80%)' }}>
      <Sparkles size={38} color="#2563EB" />
      <div style={{ fontSize: '19px', fontWeight: 700, color: '#0F172A' }}>Intuition-First Tablet Whiteboard</div>
      <div style={{ fontSize: '13px', color: '#475569', maxWidth: '520px', lineHeight: 1.55 }}>
        Turns <strong>{documentTitle}</strong> into a continuous human-drawn whiteboard lesson: single-stroke writing, live plots, node networks, and word-synced ink gestures on open paper. Powered by local Kokoro Studio voice with WebM audio capture and browser speech fallback.
      </div>
      <button
        type="button"
        onClick={() => void handleGenerateLesson()}
        disabled={isGenerating}
        style={{ marginTop: '6px', display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: '7px', padding: '10px 20px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
      >
        {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
        <span>{isGenerating ? 'Directing Ink & Script...' : 'Generate & Play Lesson'}</span>
      </button>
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
      autoPlayOnLessonChange
    />
  );
};

export default TeachingWhiteboard;
