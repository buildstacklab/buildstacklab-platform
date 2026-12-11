import React, { useMemo, useState } from 'react';
import { Sparkles, Layers, Check, Copy, Play, Pause, ChevronLeft, ChevronRight, ShieldCheck, ArrowRight, Video, Loader2, BookmarkCheck } from 'lucide-react';
import api, { type SpatialMentalModelDto, type SpatialStageDto, type TeachingBoardLessonDto } from '../../../services/api';
import { useSavedWhiteboards } from '../../../hooks/useSavedWhiteboards';
import { buildMindsEyeDeepClassContext, spatialModelToTeachingLesson } from '../../../utils/spatialToWhiteboard';
import { WhiteboardVideoPlayer } from '../../Common/WhiteboardVideoPlayer';
import { SpatialDiagramRenderer } from '../SpatialDiagramRenderer';
import { getStageMeta } from './mindsEyeTopics';
import { SceneCard } from './SceneCard';

interface ScenePlayerStepProps {
  model: SpatialMentalModelDto;
  stages: SpatialStageDto[];
  courseId?: string;
  documentId?: string;
  problemId?: string;
  activeStageIdx: number;
  showAllScenes: boolean;
  isAutoPlaying: boolean;
  copiedStory: boolean;
  copiedActIndex: number | null;
  onToggleAllScenes: () => void;
  onSelectStage: (idx: number) => void;
  onToggleAutoPlay: () => void;
  onCopyStory: () => void;
  onCopyAct: (text: string, index: number) => void;
  onGoToProbe: () => void;
}

export const ScenePlayerStep: React.FC<ScenePlayerStepProps> = ({
  model,
  stages,
  courseId,
  documentId,
  problemId,
  activeStageIdx,
  showAllScenes,
  isAutoPlaying,
  copiedStory,
  copiedActIndex,
  onToggleAllScenes,
  onSelectStage,
  onToggleAutoPlay,
  onCopyStory,
  onCopyAct,
  onGoToProbe,
}) => {
  const [whiteboardMovieMode, setWhiteboardMovieMode] = useState(false);
  const [deepLessonOverride, setDeepLessonOverride] = useState<{ topicKey: string; lesson: TeachingBoardLessonDto; savedId?: string } | null>(null);
  const [isGeneratingDeepClass, setIsGeneratingDeepClass] = useState(false);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const hasStages = stages.length > 0;
  const clampedStageIdx = hasStages ? Math.min(activeStageIdx, stages.length - 1) : 0;
  const activeStage = hasStages ? stages[clampedStageIdx] : null;
  const components = model.spatialPrime?.components || [];
  const topicKey = `${model.topic || ''}::${stages.length}`;

  const { items: savedMindsEyeBoards, loadDetail } = useSavedWhiteboards({
    problemId,
    documentId: problemId ? undefined : documentId,
    sourceType: 'MINDS_EYE',
    enabled: Boolean(problemId || documentId),
  });

  const deepClassContext = useMemo(() => buildMindsEyeDeepClassContext(model), [model]);
  const baseWhiteboardLesson = useMemo(
    () => (whiteboardMovieMode ? spatialModelToTeachingLesson(model) : null),
    [whiteboardMovieMode, model]
  );
  const activeOverride =
    deepLessonOverride && deepLessonOverride.topicKey === topicKey ? deepLessonOverride : null;
  const whiteboardLesson = activeOverride ? activeOverride.lesson : baseWhiteboardLesson;

  const handleOpenSavedBoard = async (savedId: string) => {
    if (!savedId || isLoadingSaved) return;
    setIsLoadingSaved(true);
    try {
      const detail = await loadDetail(savedId);
      if (detail?.lesson?.steps?.length) {
        if (isAutoPlaying) onToggleAutoPlay();
        setWhiteboardMovieMode(true);
        setDeepLessonOverride({ topicKey, lesson: detail.lesson, savedId: detail.id });
      }
    } finally {
      setIsLoadingSaved(false);
    }
  };

  const handleGenerateDeepClass = async () => {
    setIsGeneratingDeepClass(true);
    const res = await api.generateTeachingBoardLesson({
      title: model.topic || 'Deep Concept Walkthrough',
      topic: model.archetype ? model.archetype.replace(/_/g, ' ') : model.topic,
      content: buildMindsEyeDeepClassContext(model),
      targetMinutes: 6,
    });
    setIsGeneratingDeepClass(false);
    if (res && res.steps && res.steps.length > 0) {
      setDeepLessonOverride({ topicKey, lesson: res });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '6px 0 24px 0', width: '100%', maxWidth: whiteboardMovieMode ? '100%' : '820px', margin: '0 auto', gap: '14px' }}>
      <div style={{ width: '100%', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '10px', padding: '15px 18px', boxShadow: '0 1px 2px rgba(0,0,0,0.03)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: 700, color: '#000000', backgroundColor: '#EAE8E5', padding: '2px 8px', borderRadius: '4px', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              <Sparkles size={12} color="#191919" /> Step-by-Step Visual Simulation
            </span>
            {model.archetype && (
              <span style={{ fontSize: '11px', color: '#6B6966', fontWeight: 600 }}>{model.archetype.replace(/_/g, ' ')}</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {savedMindsEyeBoards.length > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '2px 6px' }}>
                <BookmarkCheck size={12} color="#059669" />
                <select
                  value={activeOverride?.savedId || ''}
                  disabled={isLoadingSaved}
                  onChange={(e) => {
                    if (e.target.value) void handleOpenSavedBoard(e.target.value);
                  }}
                  aria-label="Open saved Mind's Eye whiteboard"
                  title="Open a saved whiteboard without regenerating"
                  style={{ background: 'transparent', border: 'none', fontSize: '11.5px', fontWeight: 600, color: '#191919', cursor: 'pointer', outline: 'none', maxWidth: '170px' }}
                >
                  <option value="">Saved ({savedMindsEyeBoards.length})...</option>
                  {savedMindsEyeBoards.map((sb) => (
                    <option key={sb.id} value={sb.id}>
                      {sb.title} ({sb.stepCount} scenes)
                    </option>
                  ))}
                </select>
              </div>
            )}
            {hasStages && (
              <button
                type="button"
                onClick={() => {
                  if (!whiteboardMovieMode && isAutoPlaying) onToggleAutoPlay();
                  setWhiteboardMovieMode((v) => !v);
                }}
                className="me-hdr-pill"
                style={{
                  padding: '5px 10px',
                  fontSize: '11.5px',
                  borderRadius: '6px',
                  backgroundColor: whiteboardMovieMode ? '#000000' : '#FFFFFF',
                  color: whiteboardMovieMode ? '#FFFFFF' : '#191919',
                  borderColor: whiteboardMovieMode ? '#000000' : '#E3E1DE',
                }}
                title="Watch this mental model as an animated whiteboard video with voice"
              >
                <Video size={12} />
                <span>{whiteboardMovieMode ? 'Diagram Cards' : 'Whiteboard Video'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setWhiteboardMovieMode(false);
                onToggleAllScenes();
              }}
              className="me-hdr-pill"
              style={{ padding: '5px 10px', fontSize: '11.5px', borderRadius: '6px', backgroundColor: !whiteboardMovieMode && showAllScenes ? '#EAE8E5' : '#FFFFFF', borderColor: '#D1CFCA' }}
              title="Switch between Scene Player and All Scenes view"
            >
              <Layers size={12} />
              <span>{showAllScenes ? 'Movie Mode' : 'All Scenes'}</span>
            </button>

            <button
              type="button"
              onClick={onCopyStory}
              className={`me-hdr-pill${copiedStory ? ' is-copied' : ''}`}
              style={{ padding: '5px 10px', fontSize: '11.5px', borderRadius: '6px' }}
              title="Copy the complete walkthrough"
            >
              {copiedStory ? <Check size={12} color="#059669" /> : <Copy size={12} color="#191919" />}
              <span>{copiedStory ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: '13.5px', color: '#191919', lineHeight: 1.55, fontWeight: 500 }}>
          {model.audioScript?.intro || 'Step through each picture below to watch how the inputs change into the final answer.'}
        </p>

        {(model.spatialPrime?.visualAnchor || model.spatialPrime?.targetOrConstraint || components.length > 0) && (
          <div style={{ borderTop: '1px solid #E3E1DE', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {model.spatialPrime?.visualAnchor && (
              <div style={{ fontSize: '12.5px', color: '#374151', lineHeight: 1.45 }}>
                <strong style={{ color: '#000000' }}>Mental Picture:</strong> {model.spatialPrime.visualAnchor}
                {model.spatialPrime.targetOrConstraint ? <span style={{ color: '#6B6966' }}> — Goal: {model.spatialPrime.targetOrConstraint}</span> : null}
              </div>
            )}
            {components.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {components.map((comp, cIdx) => (
                  <span key={`comp-${cIdx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '3px 8px', color: '#191919' }}>
                    <strong style={{ color: comp.color || '#0369A1', fontFamily: '"JetBrains Mono", monospace' }}>{comp.symbol}</strong>
                    <span style={{ fontWeight: 600 }}>{comp.name}</span>
                    {comp.initialPosition && <span style={{ color: '#6B6966' }}>({comp.initialPosition})</span>}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {whiteboardMovieMode && whiteboardLesson ? (
        <div style={{ width: '100%', height: 'clamp(480px, 70vh, 760px)', borderRadius: '10px', overflow: 'hidden', border: '1px solid #27272A', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.14)' }}>
          <WhiteboardVideoPlayer
            lesson={whiteboardLesson}
            title={model.topic || 'Minds Eye'}
            contentContext={deepClassContext}
            headerLeft={(
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#F4F4F5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '240px' }}>
                  {whiteboardLesson.title || model.topic}
                </span>
                <button
                  type="button"
                  disabled={isGeneratingDeepClass}
                  onClick={() => void handleGenerateDeepClass()}
                  title="Generate a full 6-minute multi-step AI classroom lecture on this topic"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#FFFFFF', color: '#000000', border: '1px solid #FFFFFF', borderRadius: '6px', padding: '4px 9px', fontSize: '11px', fontWeight: 600, cursor: isGeneratingDeepClass ? 'wait' : 'pointer', opacity: isGeneratingDeepClass ? 0.75 : 1 }}
                >
                  {isGeneratingDeepClass ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                  <span>{isGeneratingDeepClass ? 'Building Deep Class...' : 'Deep AI Class (6m)'}</span>
                </button>
              </div>
            )}
            defaultOutlineOpen={false}
            saveContext={{
              id: activeOverride?.savedId,
              courseId,
              documentId,
              problemId,
              sourceType: 'MINDS_EYE',
              topic: model.topic || whiteboardLesson.topic,
            }}
            onSaved={(summary) => {
              setDeepLessonOverride({ topicKey, lesson: whiteboardLesson, savedId: summary.id });
            }}
            autoPlayOnLessonChange
          />
        </div>
      ) : hasStages ? (
        showAllScenes ? (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '6px' }}>
            {stages.map((stage, sIdx) => (
              <SceneCard
                key={`scene-${sIdx}`}
                stage={stage}
                index={sIdx}
                compactDiagram
                fallbackSvg={model.spatialPrime?.svgVisual}
                copied={copiedActIndex === sIdx}
                onCopyAct={onCopyAct}
              />
            ))}
          </div>
        ) : (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '8px', padding: '8px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {stages.map((st, idx) => {
                  const meta = getStageMeta(st, idx);
                  const isCurrent = idx === clampedStageIdx;
                  return (
                    <button
                      key={`tab-${idx}`}
                      type="button"
                      onClick={() => onSelectStage(idx)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        border: isCurrent ? '1px solid #000000' : '1px solid #E3E1DE',
                        backgroundColor: isCurrent ? '#000000' : '#F7F6F5',
                        color: isCurrent ? '#FFFFFF' : '#4B5563',
                        fontSize: '11.5px',
                        fontWeight: isCurrent ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{idx + 1}.</span>
                      <span>{meta.shortTitle}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onToggleAutoPlay}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: `1px solid ${isAutoPlaying ? '#0284C7' : '#D1CFCA'}`,
                  backgroundColor: isAutoPlaying ? '#E0F2FE' : '#FFFFFF',
                  color: isAutoPlaying ? '#0369A1' : '#191919',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isAutoPlaying ? <Pause size={12} /> : <Play size={12} />}
                <span>{isAutoPlaying ? 'Pause' : 'Auto-Play'}</span>
              </button>
            </div>

            {activeStage && (
              <SceneCard
                stage={activeStage}
                index={clampedStageIdx}
                compactDiagram={false}
                fallbackSvg={model.spatialPrime?.svgVisual}
                copied={copiedActIndex === clampedStageIdx}
                onCopyAct={onCopyAct}
              />
            )}

            <div className="me-nav-bar">
              <button
                type="button"
                className="me-nav-btn"
                disabled={clampedStageIdx === 0}
                onClick={() => onSelectStage(Math.max(0, clampedStageIdx - 1))}
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>

              <div className="me-nav-meta">
                <div className="me-nav-dots" role="tablist" aria-label="Scene progress">
                  {stages.map((st, idx) => (
                    <button
                      key={`dot-${idx}`}
                      type="button"
                      onClick={() => onSelectStage(idx)}
                      className={`me-nav-dot${idx === clampedStageIdx ? ' is-active' : ''}`}
                      title={`Scene ${idx + 1}: ${getStageMeta(st, idx).shortTitle}`}
                      aria-label={`Jump to Scene ${idx + 1} of ${stages.length}`}
                      aria-current={idx === clampedStageIdx ? 'step' : undefined}
                    />
                  ))}
                </div>
                <span>
                  {clampedStageIdx + 1} / {stages.length}
                </span>
                <span
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  title="Use Left / Right arrow keys to step between scenes"
                >
                  <kbd className="me-kbd">←</kbd>
                  <kbd className="me-kbd">→</kbd>
                </span>
              </div>

              {clampedStageIdx < stages.length - 1 ? (
                <button
                  type="button"
                  className="me-nav-btn me-nav-btn--primary"
                  onClick={() => onSelectStage(Math.min(stages.length - 1, clampedStageIdx + 1))}
                >
                  <span>Next Scene</span>
                  <ChevronRight size={14} />
                </button>
              ) : (
                <button type="button" className="me-nav-btn me-nav-btn--probe" onClick={onGoToProbe}>
                  <ShieldCheck size={15} />
                  <span>Test with Reality Probe</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>

            {clampedStageIdx < stages.length - 1 && (
              <button type="button" className="me-skip-link" onClick={onGoToProbe}>
                <ShieldCheck size={13} />
                <span>Already visualized it? Jump to Reality Probe</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>
        )
      ) : (
        model.audioScript?.fullNarrationText && (
          <div style={{ width: '100%', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '8px', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {model.spatialPrime?.svgVisual && <SpatialDiagramRenderer fallbackSvg={model.spatialPrime.svgVisual} stagePhase="VISUAL" />}
            <div style={{ fontSize: '14px', color: '#191919', lineHeight: 1.75, whiteSpace: 'pre-line' }}>
              {model.audioScript.fullNarrationText}
            </div>
          </div>
        )
      )}

      {(showAllScenes || !hasStages) && (
        <button type="button" className="me-nav-btn me-nav-btn--probe" onClick={onGoToProbe} style={{ marginTop: 4 }}>
          <ShieldCheck size={15} />
          <span>Test with Reality Probe</span>
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  );
};
