import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  X,
  Brain,
  BookOpen,
  Code,
  ShieldCheck,
  Check,
  Copy,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Move,
  PenTool,
} from 'lucide-react';
import api, { SpatialMentalModelDto, SpatialMentalModelRequest } from '../../services/api';
import { useFloatingWindow } from '../../hooks/useFloatingWindow';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import { SegmentedTabs } from '../Common/SegmentedTabs';
import { ResizableSplitPane } from '../Common/ResizableSplitPane';
import Whiteboard from '../Common/Whiteboard';
import {
  EMPTY_REGENERATE_GUIDANCE,
  extractTopicsFromDocument,
  formatStoryText,
  hasCustomGuidance,
  type ExtractedTopicItem,
  type RegenerateGuidanceValues,
} from './mindsEye/mindsEyeTopics';
import { TopicChooserView } from './mindsEye/TopicChooserView';
import { ScenePlayerStep } from './mindsEye/ScenePlayerStep';
import { RealityProbeStep } from './mindsEye/RealityProbeStep';
import { CodeBridgeStep } from './mindsEye/CodeBridgeStep';
import { RegenerateGuidancePanel } from './mindsEye/RegenerateGuidancePanel';

export type { ExtractedTopicItem };

interface MindsEyeModalProps {
  selectedContent?: string;
  contextText?: string;
  documentTitle?: string;
  documentText?: string;
  courseId?: string;
  problemId?: string;
  documentId?: string;
  defaultWhiteboardOpen?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onOpenCodeEditor?: (codeSnippet?: string) => void;
}

export const MindsEyeModal: React.FC<MindsEyeModalProps> = ({
  selectedContent = '',
  contextText = '',
  documentTitle,
  documentText = '',
  courseId,
  problemId,
  documentId,
  defaultWhiteboardOpen = false,
  isOpen,
  onClose,
  onOpenCodeEditor,
}) => {
  const autoKey = isOpen && selectedContent.trim() ? `${documentTitle || ''}\0${selectedContent}\0${contextText}` : '';
  const [autoResult, setAutoResult] = useState<{ key: string; model: SpatialMentalModelDto | null } | null>(null);
  const [manualTopic, setManualTopic] = useState<{ content: string; context: string; isSelecting: boolean; model: SpatialMentalModelDto | null; loading: boolean } | null>(null);
  const [topicSearchQuery, setTopicSearchQuery] = useState('');
  const [currentStep, setCurrentStep] = useState<'1' | '2' | '3'>('1');
  const [showContextScope, setShowContextScope] = useState(false);
  const [showRegeneratePanel, setShowRegeneratePanel] = useState(false);
  const [regenGuidance, setRegenGuidance] = useState<RegenerateGuidanceValues>(EMPTY_REGENERATE_GUIDANCE);

  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [showAllScenes, setShowAllScenes] = useState(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hasAnsweredProbe, setHasAnsweredProbe] = useState(false);
  const [showWhiteboard, setShowWhiteboard] = useState(defaultWhiteboardOpen);
  const nightStorageKey = documentId ? 'pdf_whiteboard_night_mode' : 'mindseye_whiteboard_night_mode';
  const [isWbNightMode, setIsWbNightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(nightStorageKey) === 'true';
    } catch {
      return false;
    }
  });

  const requestSeqRef = useRef(0);
  const fw = useFloatingWindow({ centered: true, minWidth: 480, minHeight: 380 });
  const feedback = useClipboardFeedback<'story' | 'code' | number>(2000);

  const isSelectingTopic = manualTopic ? manualTopic.isSelecting : !selectedContent.trim();
  const activeContent = manualTopic ? manualTopic.content : selectedContent;
  const activeContext = manualTopic ? manualTopic.context : contextText;
  const model = manualTopic ? manualTopic.model : (autoResult?.key === autoKey ? autoResult.model : null);
  const loading = manualTopic ? manualTopic.loading : Boolean(autoKey && autoResult?.key !== autoKey);

  const setIsSelectingTopic = (selecting: boolean) =>
    setManualTopic((prev) => ({
      content: prev?.content ?? activeContent,
      context: prev?.context ?? activeContext,
      isSelecting: selecting,
      model: prev?.model ?? model,
      loading: false,
    }));

  const detectedTopics = useMemo(() => extractTopicsFromDocument(documentText, documentTitle), [documentText, documentTitle]);
  const filteredTopics = useMemo(() => {
    const q = topicSearchQuery.trim().toLowerCase();
    if (!q) return detectedTopics;
    return detectedTopics.filter((t) => t.title.toLowerCase().includes(q) || t.snippet.toLowerCase().includes(q));
  }, [detectedTopics, topicSearchQuery]);

  const loadModelForTopic = useCallback(
    (
      topicTitle: string,
      topicContext?: string,
      forceRegenerate = false,
      guidance?: RegenerateGuidanceValues
    ) => {
      const seq = ++requestSeqRef.current;
      setShowRegeneratePanel(false);
      setCurrentStep('1');
      setActiveStageIdx(0);
      setIsAutoPlaying(false);
      setSelectedOption(null);
      setHasAnsweredProbe(false);
      setManualTopic({
        content: topicTitle,
        context: topicContext || '',
        isSelecting: false,
        model: null,
        loading: true,
      });

      const req: SpatialMentalModelRequest = {
        content: topicTitle,
        context: topicContext || '',
        documentTitle,
        forceRegenerate,
        ...(guidance?.userFeedback.trim() ? { userFeedback: guidance.userFeedback.trim() } : {}),
        ...(guidance?.customInput.trim() ? { customInput: guidance.customInput.trim() } : {}),
        ...(guidance?.preferredVisualKind && guidance.preferredVisualKind !== 'AUTO'
          ? { preferredVisualKind: guidance.preferredVisualKind }
          : {}),
        ...(guidance?.focusMode && guidance.focusMode !== 'BALANCED'
          ? { focusMode: guidance.focusMode }
          : {}),
      };

      api
        .getSpatialMentalModel(req)
        .then((data) => {
          if (requestSeqRef.current !== seq) return;
          setManualTopic((prev) => ({
            content: topicTitle,
            context: topicContext || '',
            isSelecting: false,
            model: data ?? prev?.model ?? null,
            loading: false,
          }));
        })
        .catch((err) => {
          if (requestSeqRef.current !== seq) return;
          console.warn('Mental model load error:', err);
          setManualTopic((prev) => ({
            content: topicTitle,
            context: topicContext || '',
            isSelecting: false,
            model: prev?.model ?? null,
            loading: false,
          }));
        });
    },
    [documentTitle]
  );

  const stages = useMemo(() => model?.audioScript?.stages ?? [], [model]);

  useEffect(() => {
    if (!autoKey) return;
    let cancelled = false;
    const seq = ++requestSeqRef.current;
    api
      .getSpatialMentalModel({
        content: selectedContent,
        context: contextText || '',
        documentTitle,
        forceRegenerate: false,
      })
      .then((data) => {
        if (cancelled || requestSeqRef.current !== seq) return;
        setAutoResult({ key: autoKey, model: data ?? null });
      })
      .catch((err) => {
        if (cancelled || requestSeqRef.current !== seq) return;
        console.warn('Mental model load error:', err);
        setAutoResult({ key: autoKey, model: null });
      });
    return () => {
      cancelled = true;
    };
  }, [autoKey, selectedContent, contextText, documentTitle]);

  const effectiveAutoPlay =
    isOpen && isAutoPlaying && currentStep === '1' && !showAllScenes && stages.length > 1 && activeStageIdx < stages.length - 1;

  useEffect(() => {
    if (!effectiveAutoPlay) return;
    const sec = stages[activeStageIdx]?.durationSeconds || 5;
    const delayMs = Math.max(3200, Math.min(7000, sec * 1000));
    const timer = window.setTimeout(() => {
      const nextIdx = Math.min(stages.length - 1, activeStageIdx + 1);
      setActiveStageIdx(nextIdx);
      if (nextIdx >= stages.length - 1) setIsAutoPlaying(false);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [effectiveAutoPlay, activeStageIdx, stages]);

  useEffect(() => {
    if (!isOpen || isSelectingTopic || loading || currentStep !== '1' || showAllScenes || stages.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setActiveStageIdx((prev) => Math.min(stages.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        setActiveStageIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSelectingTopic, loading, currentStep, showAllScenes, stages.length]);

  const handleCopyStory = useCallback(() => {
    const text = formatStoryText(model);
    if (text) feedback.copy(text, 'story');
  }, [model, feedback]);

  const handleCopyAct = useCallback(
    (text: string, index: number) => {
      feedback.copy(text, index);
    },
    [feedback]
  );

  const handleSelectStage = useCallback((idx: number) => {
    setIsAutoPlaying(false);
    setActiveStageIdx(idx);
  }, []);

  const handleToggleWhiteboard = useCallback(() => {
    const next = !showWhiteboard;
    setShowWhiteboard(next);
    if (next) fw.expandTo(1180, 740);
  }, [showWhiteboard, fw]);

  const handleToggleWbNightMode = useCallback(() => {
    setIsWbNightMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(nightStorageKey, String(next));
      } catch {}
      return next;
    });
  }, [nightStorageKey]);

  const handleSyncWbNightMode = useCallback(
    (night: boolean) => {
      setIsWbNightMode(night);
      try {
        localStorage.setItem(nightStorageKey, String(night));
      } catch {}
    },
    [nightStorageKey]
  );

  const handleLoadWbRemote = useCallback(() => {
    if (problemId) return api.getProblemWhiteboard(problemId);
    if (documentId) return api.getDocumentWhiteboard(documentId);
    return Promise.resolve(null);
  }, [problemId, documentId]);

  const handleSaveWbRemote = useCallback(
    (json: string) => {
      if (problemId) return api.saveProblemWhiteboard(problemId, json);
      if (documentId) return api.saveDocumentWhiteboard(documentId, json);
      return Promise.resolve(null);
    },
    [problemId, documentId]
  );

  if (!isOpen) return null;

  const copiedStory = feedback.activeKey === 'story';
  const copiedCode = feedback.activeKey === 'code';
  const copiedActIndex = typeof feedback.activeKey === 'number' ? feedback.activeKey : null;
  const wbLabelSource = documentTitle || activeContent || 'mindseye';
  const wbEntityKey = problemId
    ? problemId
    : documentId
    ? `pdf:${documentId}`
    : `mindseye:${wbLabelSource.slice(0, 64)}`;
  const wbStorageKey = problemId
    ? `learning_whiteboard_${problemId}`
    : documentId
    ? `pdf_whiteboard_${documentId}`
    : `mindseye_whiteboard_${wbLabelSource.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)}`;
  const wbFileSlug = wbLabelSource.replace(/[^a-zA-Z0-9_-]/g, '_') || 'mindseye';

  const simulationPane = isSelectingTopic ? (
    <TopicChooserView
      topics={filteredTopics}
      searchQuery={topicSearchQuery}
      selectedContent={selectedContent}
      contextText={contextText}
      documentText={documentText}
      onSearchChange={setTopicSearchQuery}
      onSelectTopic={(topicTitle, topicCtx) => {
        setRegenGuidance(EMPTY_REGENERATE_GUIDANCE);
        loadModelForTopic(topicTitle, topicCtx);
      }}
    />
  ) : (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <SegmentedTabs
        className="seg-tabs seg-tabs--stepper"
        activeId={currentStep}
        onChange={(step) => !loading && setCurrentStep(step)}
        items={[
          { id: '1', label: '1. Mental Story', icon: <BookOpen size={13} />, disabled: loading },
          { id: '2', label: '2. Reality Probe', icon: <ShieldCheck size={13} />, disabled: loading },
          { id: '3', label: '3. Code Bridge', icon: <Code size={13} />, disabled: loading },
        ]}
      />

      <div style={{ backgroundColor: '#F7F6F5', borderBottom: '1px solid #E3E1DE', padding: '8px 20px', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', userSelect: 'none' }} onClick={() => setShowContextScope((p) => !p)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#191919', minWidth: 0 }}>
            <BookOpen size={13} color="#6B6966" />
            <span style={{ fontWeight: 600 }}>Active Topic:</span>
            <span style={{ color: '#000000', fontWeight: 600, maxWidth: '420px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              "{activeContent}"
            </span>
          </div>
          <button type="button" style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '11px', fontWeight: 600, flexShrink: 0 }}>
            <span>{showContextScope ? 'Hide Full Context' : 'Expanded Context (+2,500 chars)'}</span>
            {showContextScope ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {showContextScope && (
          <div style={{ marginTop: '6px', padding: '10px 12px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '6px', fontSize: '11px', color: '#4B4845', maxHeight: '120px', overflowY: 'auto', lineHeight: 1.5, fontFamily: '"JetBrains Mono", monospace' }}>
            <div style={{ fontWeight: 700, color: '#191919', marginBottom: '4px' }}>Textbook Context Fed to AI Simulation Engine:</div>
            {activeContext || activeContent}
          </div>
        )}
      </div>

      {showRegeneratePanel && (
        <RegenerateGuidancePanel
          values={regenGuidance}
          loading={loading}
          onChange={setRegenGuidance}
          onSubmit={() => loadModelForTopic(activeContent, activeContext, true, regenGuidance)}
          onReset={() => setRegenGuidance(EMPTY_REGENERATE_GUIDANCE)}
          onClose={() => setShowRegeneratePanel(false)}
        />
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', gap: '14px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '50%', border: '3px solid #E3E1DE', borderTopColor: '#191919', animation: 'spin 1s linear infinite' }} />
            <p style={{ fontSize: '14px', fontWeight: 600, color: '#191919', margin: 0 }}>
              {hasCustomGuidance(regenGuidance)
                ? 'Regenerating Spatial Model with Your Guidance...'
                : 'Synthesizing Spatial Problem Model with Groq...'}
            </p>
            <p style={{ fontSize: '12px', color: '#6B6966', margin: 0, textAlign: 'center', maxWidth: '440px' }}>
              Reconstructing physical coordinates, invariant rules, and visual mental simulation for "{activeContent.slice(0, 40)}".
            </p>
          </div>
        ) : model ? (
          <>
            {currentStep === '1' && (
              <ScenePlayerStep
                model={model}
                stages={stages}
                courseId={courseId}
                documentId={documentId}
                problemId={problemId}
                activeStageIdx={activeStageIdx}
                showAllScenes={showAllScenes}
                isAutoPlaying={isAutoPlaying}
                copiedStory={copiedStory}
                copiedActIndex={copiedActIndex}
                onToggleAllScenes={() => setShowAllScenes((p) => !p)}
                onSelectStage={handleSelectStage}
                onToggleAutoPlay={() => {
                  if (!isAutoPlaying && activeStageIdx >= stages.length - 1) setActiveStageIdx(0);
                  setIsAutoPlaying((p) => !p);
                }}
                onCopyStory={handleCopyStory}
                onCopyAct={handleCopyAct}
                onGoToProbe={() => setCurrentStep('2')}
              />
            )}

            {currentStep === '2' && (
              <RealityProbeStep
                probe={model.realityProbe}
                selectedOption={selectedOption}
                hasAnswered={hasAnsweredProbe}
                onSelectOption={(idx) => {
                  setSelectedOption(idx);
                  setHasAnsweredProbe(true);
                }}
                onNextStep={() => setCurrentStep('3')}
              />
            )}

            {currentStep === '3' && (
              <CodeBridgeStep
                codeBridge={model.codeBridge}
                copiedCode={copiedCode}
                onCopyCode={() => model.codeBridge?.starterSnippet && feedback.copy(model.codeBridge.starterSnippet, 'code')}
                onClose={onClose}
                onOpenCodeEditor={onOpenCodeEditor}
              />
            )}
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#6B6966' }}>No mental model data available.</div>
        )}
      </div>
    </div>
  );

  return (
    <div className="me-overlay">
      <div
        className="me-window"
        style={{
          left: `${fw.isMaximized ? 0 : fw.position.x}px`,
          top: `${fw.isMaximized ? 0 : fw.position.y}px`,
          width: fw.isMaximized ? '100vw' : `${fw.size.width}px`,
          height: fw.isMaximized ? '100vh' : `${fw.size.height}px`,
          borderRadius: fw.isMaximized ? '0px' : '10px',
          userSelect: fw.isDragging || fw.isResizing ? 'none' : 'auto',
        }}
      >
        <div
          onMouseDown={fw.handleHeaderMouseDown}
          className="me-header"
          style={{ cursor: fw.isMaximized ? 'default' : fw.isDragging ? 'grabbing' : 'grab' }}
          title={fw.isMaximized ? undefined : 'Click and drag anywhere on this header to reposition the window'}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '6px', backgroundColor: '#191919', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Brain size={18} color="#FFFFFF" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#000000', letterSpacing: '-0.01em' }}>
                  Mind's Eye: Spatial Simulation
                </h2>
                {!fw.isMaximized && (
                  <span style={{ fontSize: '10px', fontWeight: 600, padding: '1px 5px', borderRadius: '3px', backgroundColor: '#ECEAE7', color: '#8A8784', display: 'inline-flex', alignItems: 'center', gap: '3px' }} title="Drag header to move window">
                    <Move size={10} /> Drag
                  </span>
                )}
                {model?.archetype && !isSelectingTopic && (
                  <span style={{ fontSize: '11px', fontWeight: 600, padding: '1px 6px', borderRadius: '4px', backgroundColor: '#F0EEEB', color: '#191919', border: '1px solid #E3E1DE', fontFamily: '"JetBrains Mono", monospace' }}>
                    {model.archetype}
                  </span>
                )}
              </div>
              <p style={{ margin: 0, fontSize: '12px', color: '#6B6966' }}>
                Internalize algorithmic state transitions in your mind before writing code
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {model?.audioScript && !isSelectingTopic && (
              <button
                type="button"
                onClick={handleCopyStory}
                className={`me-hdr-pill${copiedStory ? ' is-copied' : ''}`}
                title="Copy the complete mental simulation story to clipboard"
              >
                {copiedStory ? <Check size={12} color="#059669" /> : <Copy size={12} color="#6B6966" />}
                <span>{copiedStory ? 'Story Copied!' : 'Copy Story'}</span>
              </button>
            )}

            {!isSelectingTopic && activeContent.trim() && (
              <button
                type="button"
                disabled={loading}
                onClick={() => setShowRegeneratePanel((p) => !p)}
                className={`me-hdr-pill${showRegeneratePanel ? ' is-active' : ''}`}
                style={{ color: loading ? '#999692' : undefined, cursor: loading ? 'not-allowed' : 'pointer' }}
                title="Describe what was missing or specify a custom input to regenerate the visual"
              >
                <RotateCcw size={12} color={showRegeneratePanel ? '#0369A1' : '#6B6966'} />
                <span>Regenerate</span>
                {showRegeneratePanel ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
              </button>
            )}

            {!isSelectingTopic && (
              <button
                type="button"
                onClick={() => {
                  setShowRegeneratePanel(false);
                  setRegenGuidance(EMPTY_REGENERATE_GUIDANCE);
                  setIsSelectingTopic(true);
                }}
                className="me-hdr-pill"
                title="Choose another topic from this document"
              >
                <RefreshCw size={12} color="#6B6966" />
                <span>Switch Topic</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleWhiteboard}
              className={`me-hdr-pill${showWhiteboard ? ' is-active' : ''}`}
              title={showWhiteboard ? 'Close split-view whiteboard notes' : 'Open split-view whiteboard notes alongside simulation'}
            >
              <PenTool size={12} color={showWhiteboard ? '#0369A1' : '#6B6966'} />
              <span>Whiteboard</span>
            </button>

            <button type="button" onClick={fw.handleToggleMaximize} style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer', padding: '4px', borderRadius: '4px', display: 'flex' }} title={fw.isMaximized ? 'Restore window size' : 'Fullscreen'}>
              {fw.isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>

            <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer', padding: '4px', borderRadius: '4px', display: 'flex' }} title="Close modal">
              <X size={18} />
            </button>
          </div>
        </div>

        <ResizableSplitPane
          direction="horizontal"
          defaultRatio={56}
          minRatio={30}
          maxRatio={75}
          storageKey="mindseye_whiteboard_split_ratio"
          showSecond={showWhiteboard}
          style={{ flex: 1, minHeight: 0 }}
          firstPane={simulationPane}
          secondPane={
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', borderLeft: '1px solid #E3E1DE' }}>
              <Whiteboard
                entityKey={wbEntityKey}
                storageKey={wbStorageKey}
                floatingTitle={`${wbLabelSource} · Whiteboard`}
                exportFilename={`${wbFileSlug}_whiteboard.png`}
                canSaveRemote={Boolean(problemId || documentId)}
                onLoadRemote={handleLoadWbRemote}
                onSaveRemote={handleSaveWbRemote}
                debounceMs={600}
                themeMode={problemId ? 'light' : 'toggleable'}
                isNightMode={problemId ? false : isWbNightMode}
                onToggleNightMode={problemId ? undefined : handleToggleWbNightMode}
                onSyncNightMode={problemId ? undefined : handleSyncWbNightMode}
                showTopIndicator={!documentId}
                dockedBorderRadius="0px"
                allowPopOut={false}
                toolbarRightSlot={
                  <button
                    type="button"
                    onClick={() => setShowWhiteboard(false)}
                    title="Hide split-view whiteboard"
                    className="wb-icon-btn"
                  >
                    <X size={12} />
                    <span>Hide</span>
                  </button>
                }
              />
            </div>
          }
        />

        {!fw.isMaximized && (
          <>
            <div onMouseDown={fw.handleResizeMouseDown('e')} style={{ position: 'absolute', right: 0, top: '48px', bottom: '16px', width: '6px', cursor: 'ew-resize', zIndex: 40 }} title="Drag to resize width" />
            <div onMouseDown={fw.handleResizeMouseDown('s')} style={{ position: 'absolute', left: '16px', right: '16px', bottom: 0, height: '6px', cursor: 'ns-resize', zIndex: 40 }} title="Drag to resize height" />
            <div
              onMouseDown={fw.handleResizeMouseDown('se')}
              style={{ position: 'absolute', right: '2px', bottom: '2px', width: '18px', height: '18px', cursor: 'nwse-resize', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end', padding: '3px', zIndex: 50, opacity: 0.5 }}
              title="Click and drag corner to resize"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M9 1L1 9M9 5L5 9M9 9L9 9" stroke="#8A8784" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default MindsEyeModal;
