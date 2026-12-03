import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Brain,
  CheckCircle2,
  XCircle,
  Code,
  ArrowRight,
  X,
  Check,
  Copy,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Zap,
  BookOpen,
  Search,
  Sparkles,
  RefreshCw,
  RotateCcw,
  Play,
  Pause,
  Layers,
  Eye,
  Maximize2,
  Minimize2,
  Move,
} from 'lucide-react';
import api, {
  SpatialMentalModelDto,
  SpatialMentalModelRequest,
  SpatialStageDto,
} from '../../services/api';
import { SpatialDiagramRenderer } from './SpatialDiagramRenderer';

interface StagePhaseMeta {
  title: string;
  shortTitle: string;
  color: string;
  border: string;
  bg: string;
}

const STAGE_PHASE_META: Record<string, StagePhaseMeta> = {
  ORIENTATION: {
    title: 'Scene 1 · Initial Setup',
    shortTitle: 'Setup',
    color: '#0369A1',
    border: '#BAE6FD',
    bg: '#F0F9FF',
  },
  FIRST_EVALUATION: {
    title: 'Scene 2 · First Check',
    shortTitle: 'First Check',
    color: '#B45309',
    border: '#FDE68A',
    bg: '#FFFBEB',
  },
  THE_MOVEMENT: {
    title: 'Scene 3 · Key Transition',
    shortTitle: 'Transition',
    color: '#B91C1C',
    border: '#FECACA',
    bg: '#FEF2F2',
  },
  THE_SNAP: {
    title: 'Scene 4 · Result Clicks',
    shortTitle: 'Resolution',
    color: '#047857',
    border: '#A7F3D0',
    bg: '#ECFDF5',
  },
  INVARIANT_TAKEAWAY: {
    title: 'Scene 5 · Core Rule',
    shortTitle: 'Core Rule',
    color: '#6D28D9',
    border: '#DDD6FE',
    bg: '#F5F3FF',
  },
};

function getStageMeta(stage: SpatialStageDto, idx: number): StagePhaseMeta {
  const base = STAGE_PHASE_META[stage.phase];
  const cleanTitle = stage.title?.trim();
  if (base) {
    return cleanTitle
      ? { ...base, title: `Scene ${idx + 1} · ${cleanTitle}`, shortTitle: cleanTitle }
      : base;
  }
  const readablePhase = cleanTitle || stage.phase.replace(/_/g, ' ');
  return {
    title: `Scene ${idx + 1} · ${readablePhase}`,
    shortTitle: readablePhase,
    color: '#191919',
    border: '#E3E1DE',
    bg: '#F7F6F5',
  };
}

export interface ExtractedTopicItem {
  title: string;
  snippet: string;
}

export function extractTopicsFromDocument(text: string, defaultTitle?: string): ExtractedTopicItem[] {
  if (!text || !text.trim()) {
    return [
      { title: defaultTitle || 'Two Pointers & Inward Convergence', snippet: 'Sorted array convergence algorithm to meet target constraints.' },
      { title: 'Sliding Window Dynamic Frame', snippet: 'Continuous subarray exploration with boundary expansion and contraction.' },
      { title: 'Monotonic Stack Reduction', snippet: 'Vertical stack maintenance for next greater or smaller elements.' },
      { title: 'Binary Search Tree Navigation', snippet: 'Logarithmic search space partitioning based on key invariants.' },
    ];
  }

  const lines = text.split('\n');
  const topics: ExtractedTopicItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;
    if (rawLine.startsWith('```') || rawLine.startsWith('$$') || rawLine.startsWith('`')) continue;

    // 1. Markdown headers (#, ##, ###)
    const headerMatch = rawLine.match(/^#{1,3}\s+(.+)$/);
    if (headerMatch) {
      const clean = headerMatch[1].replace(/[*_`]/g, '').trim();
      const lower = clean.toLowerCase();
      if (
        clean.length >= 4 &&
        clean.length < 90 &&
        !lower.includes('about this guide') &&
        !lower.includes('abstract') &&
        !lower.includes('table of contents') &&
        !lower.includes('compendium')
      ) {
        if (!seen.has(lower)) {
          seen.add(lower);
          const offset = text.indexOf(lines[i]);
          const snippet = text.slice(offset, offset + 1800);
          topics.push({ title: clean, snippet });
        }
      }
      continue;
    }

    // 2. Problem / Topic / Chapter headings: "Problem 1:", "Topic 2:", "1. Fast Power"
    const problemMatch = rawLine.match(/^(?:Problem\s+\d+|Topic\s+\d+|Chapter\s+\d+|\d+\.\s+[A-Z])[:\s]+(.+)$/i);
    if (problemMatch) {
      const clean = rawLine.replace(/[*_`#]/g, '').trim();
      const lower = clean.toLowerCase();
      if (clean.length >= 5 && clean.length < 90 && !seen.has(lower)) {
        seen.add(lower);
        const offset = text.indexOf(lines[i]);
        const snippet = text.slice(offset, offset + 1800);
        topics.push({ title: clean, snippet });
      }
    }
  }

  if (topics.length === 0) {
    topics.push(
      { title: defaultTitle || 'Algorithmic Problem Invariant', snippet: text.slice(0, 1800) },
      { title: 'Two Pointers & Inward Convergence', snippet: 'Sorted array convergence algorithm to meet target constraints.' },
      { title: 'Sliding Window Dynamic Frame', snippet: 'Continuous subarray exploration with boundary expansion and contraction.' },
      { title: 'Monotonic Stack Reduction', snippet: 'Vertical stack maintenance for next greater or smaller elements.' },
      { title: 'Binary Search Tree Navigation', snippet: 'Logarithmic search space partitioning based on key invariants.' }
    );
  }

  return topics;
}

interface MindsEyeModalProps {
  selectedContent?: string;
  contextText?: string;
  documentTitle?: string;
  documentText?: string;
  isOpen: boolean;
  onClose: () => void;
  onOpenCodeEditor?: (codeSnippet?: string) => void;
}

export const MindsEyeModal: React.FC<MindsEyeModalProps> = ({
  selectedContent = '',
  contextText = '',
  documentTitle,
  documentText = '',
  isOpen,
  onClose,
  onOpenCodeEditor,
}) => {
  // Navigation / Stage Flow:
  // 1: Mental Story (Sensory Mental Simulation)
  // 2: Reality Probe (Active Retrieval Question)
  // 3: Code Bridge (Transcription & Invariant)
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Active topic being simulated
  const [activeContent, setActiveContent] = useState<string>(selectedContent);
  const [activeContext, setActiveContext] = useState<string>(contextText);

  // Topic Chooser / Switcher state
  const [isSelectingTopic, setIsSelectingTopic] = useState<boolean>(!selectedContent.trim());
  const [topicSearchQuery, setTopicSearchQuery] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(false);
  const [model, setModel] = useState<SpatialMentalModelDto | null>(null);
  const [showContextScope, setShowContextScope] = useState<boolean>(false);

  // Interactive Scene Player state
  const [activeStageIdx, setActiveStageIdx] = useState<number>(0);
  const [showAllScenes, setShowAllScenes] = useState<boolean>(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  // Reality Probe state
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hasAnsweredProbe, setHasAnsweredProbe] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedStory, setCopiedStory] = useState<boolean>(false);
  const [copiedActIndex, setCopiedActIndex] = useState<number | null>(null);

  // Extract detected topics from document
  const detectedTopics = useMemo(() => {
    return extractTopicsFromDocument(documentText, documentTitle);
  }, [documentText, documentTitle]);

  // Filtered topics based on search query
  const filteredTopics = useMemo(() => {
    if (!topicSearchQuery.trim()) return detectedTopics;
    const q = topicSearchQuery.toLowerCase();
    return detectedTopics.filter(
      (t) => t.title.toLowerCase().includes(q) || t.snippet.toLowerCase().includes(q)
    );
  }, [detectedTopics, topicSearchQuery]);

  // Fetch or generate model function
  const loadModelForTopic = useCallback(
    (topicTitle: string, topicContext?: string, forceRegenerate = false) => {
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setLoading(true);
      setCurrentStep(1);
      setActiveStageIdx(0);
      setIsAutoPlaying(false);
      setSelectedOption(null);
      setHasAnsweredProbe(false);
      setIsSelectingTopic(false);
      setActiveContent(topicTitle);
      setActiveContext(topicContext || '');

      const req: SpatialMentalModelRequest = {
        content: topicTitle,
        context: topicContext || '',
        documentTitle: documentTitle,
        forceRegenerate,
      };

      api
        .getSpatialMentalModel(req)
        .then((data) => {
          if (requestSeqRef.current !== seq) return;
          if (data) {
            setModel(data);
          }
          setLoading(false);
        })
        .catch((err) => {
          if (requestSeqRef.current !== seq) return;
          console.warn('Mental model load error:', err);
          setLoading(false);
        });
    },
    [documentTitle]
  );

  const stages = useMemo(() => model?.audioScript?.stages ?? [], [model?.audioScript?.stages]);

  // Initialize on modal open
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (selectedContent.trim()) {
      loadModelForTopic(selectedContent, contextText);
    } else {
      setIsSelectingTopic(true);
    }
  }, [isOpen, selectedContent, contextText, loadModelForTopic]);

  const effectiveAutoPlay =
    isOpen &&
    isAutoPlaying &&
    currentStep === 1 &&
    !showAllScenes &&
    stages.length > 1 &&
    activeStageIdx < stages.length - 1;

  // Auto-play progression across visual scenes
  useEffect(() => {
    if (!effectiveAutoPlay) {
      return;
    }
    const sec = stages[activeStageIdx]?.durationSeconds || 5;
    const delayMs = Math.max(3200, Math.min(7000, sec * 1000));
    const timer = window.setTimeout(() => {
      const nextIdx = Math.min(stages.length - 1, activeStageIdx + 1);
      setActiveStageIdx(nextIdx);
      if (nextIdx >= stages.length - 1) {
        setIsAutoPlaying(false);
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [effectiveAutoPlay, activeStageIdx, stages]);

  // Keyboard navigation (Left/Right arrows) inside Scene Player
  useEffect(() => {
    if (!isOpen || isSelectingTopic || loading || currentStep !== 1 || showAllScenes || stages.length <= 1) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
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
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSelectingTopic, loading, currentStep, showAllScenes, stages.length]);

  // ================= FLOATING WINDOW DYNAMICS (Draggable, Resizable, Non-blocking) =================
  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 60, y: 40 };
    const initialW = Math.min(880, Math.max(520, window.innerWidth - 60));
    const initialH = Math.min(720, Math.max(460, window.innerHeight - 80));
    return {
      x: Math.max(20, Math.round((window.innerWidth - initialW) / 2)),
      y: Math.max(20, Math.round((window.innerHeight - initialH) / 2)),
    };
  });

  const [size, setSize] = useState<{ width: number; height: number }>(() => {
    if (typeof window === 'undefined') return { width: 880, height: 720 };
    return {
      width: Math.min(880, Math.max(520, window.innerWidth - 60)),
      height: Math.min(720, Math.max(460, window.innerHeight - 80)),
    };
  });

  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [preMaximizeState, setPreMaximizeState] = useState<{ position: { x: number; y: number }; size: { width: number; height: number } } | null>(null);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isResizing, setIsResizing] = useState<'se' | 'e' | 's' | null>(null);

  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0,
    mouseY: 0,
    startX: 0,
    startY: 0,
  });

  const resizeStartRef = useRef<{ mouseX: number; mouseY: number; startW: number; startH: number }>({
    mouseX: 0,
    mouseY: 0,
    startW: 0,
    startH: 0,
  });

  // Header Drag Handling
  const handleHeaderMouseDown = (e: React.MouseEvent) => {
    if (isMaximized) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input') || target.closest('select') || target.closest('a')) {
      return;
    }

    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: position.x,
      startY: position.y,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      const newX = Math.max(0, Math.min(window.innerWidth - 140, dragStartRef.current.startX + deltaX));
      const newY = Math.max(0, Math.min(window.innerHeight - 60, dragStartRef.current.startY + deltaY));
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Resizing Handling
  const handleResizeMouseDown = (direction: 'se' | 'e' | 's') => (e: React.MouseEvent) => {
    if (isMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(direction);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startW: size.width,
      startH: size.height,
    };
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - resizeStartRef.current.mouseX;
      const deltaY = e.clientY - resizeStartRef.current.mouseY;

      setSize((prev) => {
        let newW = prev.width;
        let newH = prev.height;

        if (isResizing === 'se' || isResizing === 'e') {
          newW = Math.max(480, Math.min(window.innerWidth - position.x - 10, resizeStartRef.current.startW + deltaX));
        }
        if (isResizing === 'se' || isResizing === 's') {
          newH = Math.max(380, Math.min(window.innerHeight - position.y - 10, resizeStartRef.current.startH + deltaY));
        }

        return { width: newW, height: newH };
      });
    };

    const handleMouseUp = () => {
      setIsResizing(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, position]);

  // Maximize / Restore Toggle
  const handleToggleMaximize = () => {
    if (!isMaximized) {
      setPreMaximizeState({ position, size });
      setIsMaximized(true);
    } else {
      if (preMaximizeState) {
        setPosition(preMaximizeState.position);
        setSize(preMaximizeState.size);
      }
      setIsMaximized(false);
    }
  };

  const handleCopyCode = async () => {
    if (!model?.codeBridge?.starterSnippet) return;
    try {
      await navigator.clipboard.writeText(model.codeBridge.starterSnippet);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  const getFullStoryText = useCallback((): string => {
    if (!model?.audioScript) return '';

    const sections: string[] = [];

    if (model.audioScript.stages && model.audioScript.stages.length > 0) {
      model.audioScript.stages.forEach((stage, idx) => {
        const meta = getStageMeta(stage, idx);
        const block: string[] = [meta.title];
        if (stage.actionHighlight && stage.actionHighlight.trim()) {
          block.push(stage.actionHighlight.trim());
        }
        if (stage.instruction && stage.instruction.trim()) {
          block.push(stage.instruction.trim());
        }
        if (stage.mentalCue && stage.mentalCue.trim()) {
          block.push(`Key Picture: ${stage.mentalCue.trim()}`);
        }
        sections.push(block.join('\n'));
      });
    } else if (model.audioScript.fullNarrationText) {
      sections.push(model.audioScript.fullNarrationText.trim());
    }

    return sections.join('\n\n').trim();
  }, [model]);

  const handleCopyStory = async () => {
    const text = getFullStoryText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStory(true);
      setTimeout(() => setCopiedStory(false), 2000);
    } catch (err) {
      console.error('Failed to copy story to clipboard:', err);
    }
  };

  const handleCopyAct = async (stage: SpatialStageDto, actTitle: string, index: number) => {
    const block: string[] = [actTitle];
    if (stage.actionHighlight && stage.actionHighlight.trim()) {
      block.push(stage.actionHighlight.trim());
    }
    if (stage.instruction && stage.instruction.trim()) {
      block.push(stage.instruction.trim());
    }
    if (stage.mentalCue && stage.mentalCue.trim()) {
      block.push(`Key Picture: ${stage.mentalCue.trim()}`);
    }
    const text = block.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedActIndex(index);
      setTimeout(() => setCopiedActIndex(null), 2000);
    } catch (err) {
      console.error('Failed to copy act to clipboard:', err);
    }
  };

  const renderSceneCard = (stage: SpatialStageDto, sIdx: number, compactDiagram: boolean) => {
    const phaseInfo = getStageMeta(stage, sIdx);
    const showVisualFrame = Boolean(stage.visualFrame || (sIdx === 0 && model?.spatialPrime?.svgVisual));

    return (
      <div
        key={`scene-${sIdx}`}
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E3E1DE',
          borderRadius: '10px',
          padding: compactDiagram ? '16px 18px' : '18px 20px',
          boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <span
            style={{
              fontSize: '11.5px',
              fontWeight: 700,
              color: phaseInfo.color,
              backgroundColor: phaseInfo.bg,
              border: `1px solid ${phaseInfo.border}`,
              padding: '3px 10px',
              borderRadius: '5px',
              fontFamily: '"JetBrains Mono", monospace',
              letterSpacing: '0.01em',
            }}
          >
            {phaseInfo.title}
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {stage.actionHighlight && (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#4B5563',
                  backgroundColor: '#F7F6F5',
                  border: '1px solid #E3E1DE',
                  padding: '2px 8px',
                  borderRadius: '5px',
                }}
              >
                {stage.actionHighlight}
              </span>
            )}
            <button
              type="button"
              onClick={() => handleCopyAct(stage, phaseInfo.title, sIdx)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                fontSize: '11px',
                fontWeight: 500,
                color: copiedActIndex === sIdx ? '#059669' : '#6B6966',
                backgroundColor: copiedActIndex === sIdx ? '#ECFDF5' : '#F7F6F5',
                border: `1px solid ${copiedActIndex === sIdx ? '#A7F3D0' : '#E3E1DE'}`,
                borderRadius: '5px',
                cursor: 'pointer',
                transition: 'all 0.12s ease',
              }}
              title="Copy this scene"
            >
              {copiedActIndex === sIdx ? <Check size={11} color="#059669" /> : <Copy size={11} />}
              <span>{copiedActIndex === sIdx ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {showVisualFrame && (
          <SpatialDiagramRenderer
            frame={stage.visualFrame}
            fallbackSvg={sIdx === 0 ? model?.spatialPrime?.svgVisual : undefined}
            stagePhase={stage.phase}
            compact={compactDiagram}
          />
        )}

        <p
          style={{
            margin: 0,
            fontSize: '14px',
            color: '#191919',
            lineHeight: 1.68,
            whiteSpace: 'pre-line',
          }}
        >
          {stage.instruction}
        </p>

        {stage.mentalCue && stage.mentalCue.trim() && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              backgroundColor: '#FFFBEB',
              border: '1px solid #FDE68A',
              borderRadius: '7px',
              padding: '9px 12px',
            }}
          >
            <Eye size={14} color="#B45309" style={{ marginTop: 2, flexShrink: 0 }} />
            <div style={{ fontSize: '12.5px', color: '#78350F', lineHeight: 1.45 }}>
              <strong style={{ color: '#92400E' }}>Hold This Picture:</strong> {stage.mentalCue}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (!isOpen) return null;

  const currentLeft = isMaximized ? 10 : position.x;
  const currentTop = isMaximized ? 10 : position.y;
  const currentWidth = isMaximized ? 'calc(100vw - 20px)' : `${size.width}px`;
  const currentHeight = isMaximized ? 'calc(100vh - 20px)' : `${size.height}px`;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        pointerEvents: 'none', // Crucial: lets clicks pass to PDF reader, code editor, problem view underneath
      }}
    >
      <div
        style={{
          position: 'fixed',
          left: `${currentLeft}px`,
          top: `${currentTop}px`,
          width: currentWidth,
          height: currentHeight,
          backgroundColor: '#FFFFFF',
          border: '1px solid #D6D3D1',
          boxShadow: '0 20px 50px -10px rgba(0, 0, 0, 0.28), 0 0 0 1px rgba(0, 0, 0, 0.08)',
          borderRadius: isMaximized ? '0px' : '10px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#191919',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          pointerEvents: 'auto', // Modal content is fully interactive
          userSelect: isDragging || isResizing ? 'none' : 'auto',
          animation: 'fadeIn 0.15s ease',
        }}
      >
        {/* Cognition Warm Header with Drag Support */}
        <div
          onMouseDown={handleHeaderMouseDown}
          style={{
            padding: '12px 18px',
            borderBottom: '1px solid #E3E1DE',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#F7F6F5',
            cursor: isMaximized ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: 'none',
            flexShrink: 0,
          }}
          title={isMaximized ? undefined : 'Click and drag anywhere on this header to reposition the window'}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '6px',
                backgroundColor: '#191919',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Brain size={18} color="#FFFFFF" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#000000', letterSpacing: '-0.01em' }}>
                  Mind's Eye: Spatial Simulation
                </h2>
                {!isMaximized && (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      padding: '1px 5px',
                      borderRadius: '3px',
                      backgroundColor: '#ECEAE7',
                      color: '#8A8784',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      userSelect: 'none',
                    }}
                    title="Drag header to move window"
                  >
                    <Move size={10} /> Drag
                  </span>
                )}
                {model?.archetype && !isSelectingTopic && (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '1px 6px',
                      borderRadius: '4px',
                      backgroundColor: '#F0EEEB',
                      color: '#191919',
                      border: '1px solid #E3E1DE',
                      fontFamily: '"JetBrains Mono", monospace',
                    }}
                  >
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
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 10px',
                  borderRadius: '5px',
                  backgroundColor: copiedStory ? '#ECFDF5' : '#FFFFFF',
                  border: `1px solid ${copiedStory ? '#A7F3D0' : '#E3E1DE'}`,
                  color: copiedStory ? '#059669' : '#191919',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.12s ease',
                }}
                onMouseEnter={(e) => {
                  if (!copiedStory) e.currentTarget.style.backgroundColor = '#F0EEEB';
                }}
                onMouseLeave={(e) => {
                  if (!copiedStory) e.currentTarget.style.backgroundColor = '#FFFFFF';
                }}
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
                onClick={() => loadModelForTopic(activeContent, activeContext, true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 10px',
                  borderRadius: '5px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  color: loading ? '#999692' : '#191919',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  transition: 'background-color 0.12s ease',
                }}
                onMouseEnter={(e) => {
                  if (!loading) e.currentTarget.style.backgroundColor = '#F0EEEB';
                }}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                title="Generate a fresh visual walkthrough bypassing cache"
              >
                <RotateCcw size={12} color="#6B6966" />
                <span>Regenerate</span>
              </button>
            )}

            {!isSelectingTopic && (
              <button
                type="button"
                onClick={() => setIsSelectingTopic(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 10px',
                  borderRadius: '5px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  color: '#191919',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'background-color 0.12s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F0EEEB')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                title="Choose another topic from this document"
              >
                <RefreshCw size={12} color="#6B6966" />
                <span>Switch Topic</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleMaximize}
              style={{
                background: 'none',
                border: 'none',
                color: '#6B6966',
                cursor: 'pointer',
                padding: '4px',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
              title={isMaximized ? 'Restore window size' : 'Maximize window'}
            >
              {isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>

            <button
              onClick={onClose}
              style={{
                background: 'none',
                border: 'none',
                color: '#6B6966',
                cursor: 'pointer',
                padding: '4px',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
              title="Close modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* ================= TOPIC CHOOSER VIEW ================= */}
        {isSelectingTopic ? (
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <h3 style={{ margin: '0 0 4px 0', fontSize: '17px', fontWeight: 700, color: '#000000' }}>
                Select a Topic to Simulate in Your Mind
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#6B6966' }}>
                Choose any specific problem detected in this document, or enter a custom algorithmic pattern.
              </p>
            </div>

            {/* Search & Custom Input Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                borderRadius: '6px',
                padding: '8px 12px',
              }}
            >
              <Search size={15} color="#8A8784" />
              <input
                type="text"
                placeholder="Search detected problems or type any topic (e.g. Tower of Hanoi, Two Pointers, Fast Power)..."
                value={topicSearchQuery}
                onChange={(e) => setTopicSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && topicSearchQuery.trim()) {
                    loadModelForTopic(topicSearchQuery.trim(), documentText?.slice(0, 2500) || '');
                  }
                }}
                style={{
                  flex: 1,
                  background: 'none',
                  border: 'none',
                  outline: 'none',
                  fontSize: '13px',
                  color: '#191919',
                  fontFamily: 'inherit',
                }}
              />
              {topicSearchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => loadModelForTopic(topicSearchQuery.trim(), documentText?.slice(0, 2500) || '')}
                  style={{
                    padding: '4px 10px',
                    backgroundColor: '#000000',
                    border: 'none',
                    borderRadius: '4px',
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Simulate "{topicSearchQuery.trim().slice(0, 20)}"
                </button>
              )}
            </div>

            {/* Current Highlight Quick Pill (if text was selected) */}
            {selectedContent.trim() && (
              <div
                style={{
                  backgroundColor: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '6px',
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <Sparkles size={14} color="#16A34A" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#16A34A', textTransform: 'uppercase' }}>
                      Currently Highlighted Text in PDF
                    </div>
                    <div style={{ fontSize: '12px', color: '#166534', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      "{selectedContent}"
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => loadModelForTopic(selectedContent, contextText)}
                  style={{
                    flexShrink: 0,
                    padding: '6px 12px',
                    backgroundColor: '#16A34A',
                    border: 'none',
                    borderRadius: '4px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Simulate Highlighted Text
                </button>
              </div>
            )}

            {/* List of Detected Topics */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#8A8784', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Detected Topics in this Document ({filteredTopics.length})
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))',
                  gap: '10px',
                }}
              >
                {filteredTopics.map((topic, tIdx) => (
                  <div
                    key={tIdx}
                    onClick={() => loadModelForTopic(topic.title, topic.snippet)}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E1DE',
                      borderRadius: '8px',
                      padding: '12px 14px',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '8px',
                      transition: 'all 0.12s ease',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = '#191919';
                      e.currentTarget.style.backgroundColor = '#F7F6F5';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = '#E3E1DE';
                      e.currentTarget.style.backgroundColor = '#FFFFFF';
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '4px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#000000', lineHeight: 1.3 }}>
                          {topic.title}
                        </span>
                        <ChevronRight size={14} color="#8A8784" style={{ flexShrink: 0, marginTop: '2px' }} />
                      </div>
                      <p
                        style={{
                          margin: 0,
                          fontSize: '12px',
                          color: '#6B6966',
                          lineHeight: 1.4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {topic.snippet.replace(/^[#\s]+/, '').slice(0, 140)}...
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#191919',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                        }}
                      >
                        Simulate <ArrowRight size={11} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Cognitive Stepper Bar (Cognition Warm Tone) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                backgroundColor: '#FFFFFF',
                borderBottom: '1px solid #ECEAE7',
                padding: '8px 20px',
                gap: '8px',
              }}
            >
              {[
                { step: 1, label: '1. Mental Story', icon: BookOpen },
                { step: 2, label: '2. Reality Probe', icon: ShieldCheck },
                { step: 3, label: '3. Code Bridge', icon: Code },
              ].map((item) => {
                const Icon = item.icon;
                const isActive = currentStep === item.step;
                const isCompleted = currentStep > item.step;
                return (
                  <button
                    key={item.step}
                    onClick={() => !loading && setCurrentStep(item.step as 1 | 2 | 3)}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '6px 10px',
                      borderRadius: '5px',
                      border: isActive ? '1px solid #191919' : '1px solid transparent',
                      backgroundColor: isActive ? '#F7F6F5' : isCompleted ? '#F0FDF4' : 'transparent',
                      color: isActive ? '#000000' : isCompleted ? '#059669' : '#8A8784',
                      fontSize: '12px',
                      fontWeight: isActive ? 700 : 500,
                      cursor: loading ? 'default' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Icon size={13} />
                    <span>{item.label}</span>
                    {isCompleted && <Check size={12} style={{ marginLeft: '2px' }} />}
                  </button>
                );
              })}
            </div>

            {/* Context Disclosure Banner */}
            <div
              style={{
                backgroundColor: '#F7F6F5',
                borderBottom: '1px solid #E3E1DE',
                padding: '8px 20px',
                fontSize: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
                onClick={() => setShowContextScope(!showContextScope)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#191919' }}>
                  <BookOpen size={13} color="#6B6966" />
                  <span style={{ fontWeight: 600 }}>Active Topic:</span>
                  <span style={{ color: '#000000', fontWeight: 600, maxWidth: '420px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    "{activeContent}"
                  </span>
                </div>
                <button
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#6B6966',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2px',
                    fontSize: '11px',
                    fontWeight: 600,
                  }}
                >
                  <span>{showContextScope ? 'Hide Full Context' : 'Expanded Context (+2,500 chars)'}</span>
                  {showContextScope ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>

              {showContextScope && (
                <div
                  style={{
                    marginTop: '6px',
                    padding: '10px 12px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    fontSize: '11px',
                    color: '#4B4845',
                    maxHeight: '120px',
                    overflowY: 'auto',
                    lineHeight: 1.5,
                    fontFamily: '"JetBrains Mono", monospace',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#191919', marginBottom: '4px' }}>
                    Textbook Context Fed to AI Simulation Engine:
                  </div>
                  {activeContext || activeContent}
                </div>
              )}
            </div>

            {/* Body Content */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
              {loading ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '60px 20px',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      border: '3px solid #E3E1DE',
                      borderTopColor: '#191919',
                      animation: 'spin 1s linear infinite',
                    }}
                  />
                  <p style={{ fontSize: '14px', fontWeight: 600, color: '#191919', margin: 0 }}>
                    Synthesizing Spatial Problem Model with Groq...
                  </p>
                  <p style={{ fontSize: '12px', color: '#6B6966', margin: 0, textAlign: 'center', maxWidth: '440px' }}>
                    Reconstructing physical coordinates, invariant rules, and visual mental simulation for "{activeContent.slice(0, 40)}".
                  </p>
                </div>
              ) : model ? (
                <>
                  {/* ================= STEP 1: INTERACTIVE VISUAL WALKTHROUGH ================= */}
                  {currentStep === 1 && (() => {
                    const hasStages = stages.length > 0;
                    const clampedStageIdx = hasStages ? Math.min(activeStageIdx, stages.length - 1) : 0;
                    const activeStage = hasStages ? stages[clampedStageIdx] : null;
                    const components = model.spatialPrime?.components || [];

                    return (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          padding: '6px 0 24px 0',
                          width: '100%',
                          maxWidth: '820px',
                          margin: '0 auto',
                          gap: '14px',
                        }}
                      >
                        {/* Header & Spatial Prime Anchor Strip */}
                        <div
                          style={{
                            width: '100%',
                            backgroundColor: '#F7F6F5',
                            border: '1px solid #E3E1DE',
                            borderRadius: '10px',
                            padding: '15px 18px',
                            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  color: '#000000',
                                  backgroundColor: '#EAE8E5',
                                  padding: '2px 8px',
                                  borderRadius: '4px',
                                  letterSpacing: '0.04em',
                                  textTransform: 'uppercase',
                                }}
                              >
                                <Sparkles size={12} color="#191919" /> Step-by-Step Visual Simulation
                              </span>
                              {model.archetype && (
                                <span style={{ fontSize: '11px', color: '#6B6966', fontWeight: 600 }}>
                                  {model.archetype.replace(/_/g, ' ')}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => setShowAllScenes((prev) => !prev)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '5px 10px',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  color: '#191919',
                                  backgroundColor: showAllScenes ? '#EAE8E5' : '#FFFFFF',
                                  border: '1px solid #D1CFCA',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                }}
                                title="Switch between Scene Player and All Scenes view"
                              >
                                <Layers size={12} />
                                <span>{showAllScenes ? 'Movie Mode' : 'All Scenes'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={handleCopyStory}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '5px 10px',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  color: copiedStory ? '#059669' : '#191919',
                                  backgroundColor: copiedStory ? '#ECFDF5' : '#FFFFFF',
                                  border: `1px solid ${copiedStory ? '#A7F3D0' : '#D1CFCA'}`,
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                }}
                                title="Copy the complete walkthrough"
                              >
                                {copiedStory ? <Check size={12} color="#059669" /> : <Copy size={12} color="#191919" />}
                                <span>{copiedStory ? 'Copied!' : 'Copy'}</span>
                              </button>
                            </div>
                          </div>

                          <p
                            style={{
                              margin: 0,
                              fontSize: '13.5px',
                              color: '#191919',
                              lineHeight: 1.55,
                              fontWeight: 500,
                            }}
                          >
                            {model.audioScript?.intro ||
                              'Step through each picture below to watch how the inputs change into the final answer.'}
                          </p>

                          {(model.spatialPrime?.visualAnchor || model.spatialPrime?.targetOrConstraint || components.length > 0) && (
                            <div
                              style={{
                                borderTop: '1px solid #E3E1DE',
                                paddingTop: '10px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '8px',
                              }}
                            >
                              {model.spatialPrime?.visualAnchor && (
                                <div style={{ fontSize: '12.5px', color: '#374151', lineHeight: 1.45 }}>
                                  <strong style={{ color: '#000000' }}>Mental Picture:</strong>{' '}
                                  {model.spatialPrime.visualAnchor}
                                  {model.spatialPrime.targetOrConstraint ? (
                                    <span style={{ color: '#6B6966' }}> — Goal: {model.spatialPrime.targetOrConstraint}</span>
                                  ) : null}
                                </div>
                              )}
                              {components.length > 0 && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                  {components.map((comp, cIdx) => (
                                    <span
                                      key={`comp-${cIdx}`}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        fontSize: '11px',
                                        backgroundColor: '#FFFFFF',
                                        border: '1px solid #E3E1DE',
                                        borderRadius: '6px',
                                        padding: '3px 8px',
                                        color: '#191919',
                                      }}
                                    >
                                      <strong
                                        style={{
                                          color: comp.color || '#0369A1',
                                          fontFamily: '"JetBrains Mono", monospace',
                                        }}
                                      >
                                        {comp.symbol}
                                      </strong>
                                      <span style={{ fontWeight: 600 }}>{comp.name}</span>
                                      {comp.initialPosition && (
                                        <span style={{ color: '#6B6966' }}>({comp.initialPosition})</span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Interactive Movie Player OR All Scenes View */}
                        {hasStages ? (
                          showAllScenes ? (
                            <div
                              style={{
                                width: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '14px',
                                marginBottom: '6px',
                              }}
                            >
                              {stages.map((stage, sIdx) => renderSceneCard(stage, sIdx, true))}
                            </div>
                          ) : (
                            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              {/* Scene Scrubber Bar */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  flexWrap: 'wrap',
                                  gap: '8px',
                                  backgroundColor: '#FFFFFF',
                                  border: '1px solid #E3E1DE',
                                  borderRadius: '8px',
                                  padding: '8px 12px',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  {stages.map((st, idx) => {
                                    const meta = getStageMeta(st, idx);
                                    const isCurrent = idx === clampedStageIdx;
                                    return (
                                      <button
                                        key={`tab-${idx}`}
                                        type="button"
                                        onClick={() => {
                                          setIsAutoPlaying(false);
                                          setActiveStageIdx(idx);
                                        }}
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
                                  onClick={() => {
                                    if (!isAutoPlaying && clampedStageIdx >= stages.length - 1) {
                                      setActiveStageIdx(0);
                                    }
                                    setIsAutoPlaying((prev) => !prev);
                                  }}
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

                              {/* Current Scene Card */}
                              {activeStage && renderSceneCard(activeStage, clampedStageIdx, false)}

                              {/* Scene Stepper Buttons */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '10px',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <button
                                  type="button"
                                  disabled={clampedStageIdx === 0}
                                  onClick={() => {
                                    setIsAutoPlaying(false);
                                    setActiveStageIdx((prev) => Math.max(0, prev - 1));
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '8px 14px',
                                    borderRadius: '6px',
                                    backgroundColor: '#FFFFFF',
                                    border: '1px solid #D1CFCA',
                                    color: clampedStageIdx === 0 ? '#B5B3AF' : '#191919',
                                    fontSize: '12.5px',
                                    fontWeight: 600,
                                    cursor: clampedStageIdx === 0 ? 'not-allowed' : 'pointer',
                                  }}
                                >
                                  <ChevronLeft size={14} />
                                  <span>Previous Scene</span>
                                </button>

                                <span style={{ fontSize: '12px', color: '#6B6966', fontWeight: 600 }}>
                                  Scene {clampedStageIdx + 1} of {stages.length} (Use ← / → keys)
                                </span>

                                {clampedStageIdx < stages.length - 1 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsAutoPlaying(false);
                                      setActiveStageIdx((prev) => Math.min(stages.length - 1, prev + 1));
                                    }}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      padding: '8px 18px',
                                      borderRadius: '6px',
                                      backgroundColor: '#000000',
                                      border: 'none',
                                      color: '#FFFFFF',
                                      fontSize: '12.5px',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <span>Next Scene</span>
                                    <ChevronRight size={14} />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCurrentStep(2)}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      padding: '8px 18px',
                                      borderRadius: '6px',
                                      backgroundColor: '#059669',
                                      border: 'none',
                                      color: '#FFFFFF',
                                      fontSize: '12.5px',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <ShieldCheck size={14} />
                                    <span>Test Understanding</span>
                                    <ArrowRight size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        ) : (
                          model.audioScript?.fullNarrationText && (
                            <div
                              style={{
                                width: '100%',
                                backgroundColor: '#FFFFFF',
                                border: '1px solid #E3E1DE',
                                borderRadius: '8px',
                                padding: '18px 20px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '12px',
                              }}
                            >
                              {model.spatialPrime?.svgVisual && (
                                <SpatialDiagramRenderer
                                  fallbackSvg={model.spatialPrime.svgVisual}
                                  stagePhase="VISUAL"
                                />
                              )}
                              <div
                                style={{
                                  fontSize: '14px',
                                  color: '#191919',
                                  lineHeight: 1.75,
                                  whiteSpace: 'pre-line',
                                }}
                              >
                                {model.audioScript.fullNarrationText}
                              </div>
                            </div>
                          )
                        )}

                        {/* Direct Reality Probe CTA (always accessible) */}
                        <button
                          type="button"
                          onClick={() => setCurrentStep(2)}
                          style={{
                            marginTop: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '10px 24px',
                            borderRadius: '6px',
                            backgroundColor: '#000000',
                            border: 'none',
                            color: '#FFFFFF',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            transition: 'opacity 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.88')}
                          onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                        >
                          <ShieldCheck size={15} />
                          <span>I Have Visualized This → Test with Reality Probe</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    );
                  })()}

                  {/* ================= STEP 2: REALITY PROBE ================= */}
                  {currentStep === 2 && (
                    <div>
                      <div style={{ marginBottom: '16px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '11px',
                            color: '#059669',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          <ShieldCheck size={13} /> Step 2: Active Retrieval Verification
                        </span>
                        <h3 style={{ margin: '4px 0 0 0', fontSize: '18px', fontWeight: 700, color: '#000000' }}>
                          Verify Your Internal Simulation
                        </h3>
                        <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#6B6966' }}>
                          Testing whether the state invariant was recorded in your mind's eye.
                        </p>
                      </div>

                      <div
                        style={{
                          backgroundColor: '#FFFFFF',
                          border: '1px solid #E3E1DE',
                          borderRadius: '8px',
                          padding: '20px',
                          marginBottom: '18px',
                        }}
                      >
                        <h4
                          style={{
                            margin: '0 0 14px 0',
                            fontSize: '15px',
                            fontWeight: 600,
                            color: '#000000',
                            lineHeight: 1.5,
                          }}
                        >
                          {model.realityProbe.question}
                        </h4>

                        {/* Options */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {model.realityProbe.options.map((opt, optIdx) => {
                            const isSelected = selectedOption === optIdx;
                            const isCorrect = optIdx === model.realityProbe.correctOptionIndex;

                            let borderStyle = '1px solid #E3E1DE';
                            let bgStyle = '#FFFFFF';
                            let textColor = '#191919';

                            if (hasAnsweredProbe) {
                              if (isCorrect) {
                                borderStyle = '1px solid #059669';
                                bgStyle = '#F0FDF4';
                                textColor = '#065F46';
                              } else if (isSelected && !isCorrect) {
                                borderStyle = '1px solid #DC2626';
                                bgStyle = '#FEF2F2';
                                textColor = '#991B1B';
                              }
                            } else if (isSelected) {
                              borderStyle = '1px solid #000000';
                              bgStyle = '#F7F6F5';
                            }

                            return (
                              <button
                                key={optIdx}
                                onClick={() => {
                                  setSelectedOption(optIdx);
                                  setHasAnsweredProbe(true);
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  textAlign: 'left',
                                  padding: '12px 16px',
                                  borderRadius: '6px',
                                  border: borderStyle,
                                  backgroundColor: bgStyle,
                                  color: textColor,
                                  fontSize: '13px',
                                  fontWeight: isSelected ? 600 : 500,
                                  cursor: hasAnsweredProbe ? 'default' : 'pointer',
                                  transition: 'all 0.12s ease',
                                }}
                              >
                                <span>{opt}</span>
                                {hasAnsweredProbe && isCorrect && <CheckCircle2 size={16} color="#059669" />}
                                {hasAnsweredProbe && isSelected && !isCorrect && (
                                  <XCircle size={16} color="#DC2626" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Feedback Box */}
                        {hasAnsweredProbe && (
                          <div
                            style={{
                              marginTop: '16px',
                              padding: '12px 14px',
                              borderRadius: '6px',
                              backgroundColor:
                                selectedOption === model.realityProbe.correctOptionIndex
                                  ? '#F0FDF4'
                                  : '#FFFBEB',
                              border:
                                selectedOption === model.realityProbe.correctOptionIndex
                                  ? '1px solid #BBF7D0'
                                  : '1px solid #FDE68A',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontWeight: 700,
                                fontSize: '12px',
                                color:
                                  selectedOption === model.realityProbe.correctOptionIndex
                                    ? '#059669'
                                    : '#D97706',
                                marginBottom: '4px',
                              }}
                            >
                              <Zap size={13} />
                              {selectedOption === model.realityProbe.correctOptionIndex
                                ? 'Mental Simulation Verified!'
                                : 'Physical Invariant Breakdown'}
                            </div>
                            <p style={{ margin: 0, fontSize: '12px', color: '#374151', lineHeight: 1.5 }}>
                              {model.realityProbe.explanation}
                            </p>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
                        <button
                          onClick={() => setCurrentStep(3)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '10px 20px',
                            borderRadius: '6px',
                            backgroundColor: '#000000',
                            border: 'none',
                            color: '#FFFFFF',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <Code size={15} />
                          <span>Transcribe to Code</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ================= STEP 3: CODE BRIDGE ================= */}
                  {currentStep === 3 && (
                    <div>
                      <div style={{ marginBottom: '16px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '11px',
                            color: '#000000',
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          <Code size={13} /> Step 3: Mental Model Transcription
                        </span>
                        <h3 style={{ margin: '4px 0 0 0', fontSize: '18px', fontWeight: 700, color: '#000000' }}>
                          From Mind's Eye to Clean Code
                        </h3>
                        <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#6B6966' }}>
                          Writing syntax is now effortless transcription of the validated mental machine.
                        </p>
                      </div>

                      {/* Complexity Cards */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                          gap: '10px',
                          marginBottom: '14px',
                        }}
                      >
                        <div
                          style={{
                            backgroundColor: '#F7F6F5',
                            padding: '12px 14px',
                            borderRadius: '6px',
                            border: '1px solid #E3E1DE',
                          }}
                        >
                          <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 700 }}>TIME COMPLEXITY</div>
                          <div style={{ fontSize: '16px', fontWeight: 700, color: '#000000', marginTop: '2px', fontFamily: '"JetBrains Mono", monospace' }}>
                            {model.codeBridge.timeComplexity}
                          </div>
                        </div>

                        <div
                          style={{
                            backgroundColor: '#F7F6F5',
                            padding: '12px 14px',
                            borderRadius: '6px',
                            border: '1px solid #E3E1DE',
                          }}
                        >
                          <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 700 }}>SPACE COMPLEXITY</div>
                          <div style={{ fontSize: '16px', fontWeight: 700, color: '#000000', marginTop: '2px', fontFamily: '"JetBrains Mono", monospace' }}>
                            {model.codeBridge.spaceComplexity}
                          </div>
                        </div>

                        <div
                          style={{
                            backgroundColor: '#F7F6F5',
                            padding: '12px 14px',
                            borderRadius: '6px',
                            border: '1px solid #E3E1DE',
                            gridColumn: 'span 2',
                          }}
                        >
                          <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 700 }}>CORE INVARIANT</div>
                          <code
                            style={{
                              display: 'block',
                              fontSize: '11px',
                              color: '#191919',
                              marginTop: '2px',
                              fontFamily: '"JetBrains Mono", monospace',
                            }}
                          >
                            {model.codeBridge.invariantSummary}
                          </code>
                        </div>
                      </div>

                      {/* Code Snippet Box */}
                      <div
                        style={{
                          backgroundColor: '#191919',
                          border: '1px solid #2B2A27',
                          borderRadius: '8px',
                          overflow: 'hidden',
                          marginBottom: '18px',
                        }}
                      >
                        <div
                          style={{
                            padding: '6px 14px',
                            backgroundColor: '#262626',
                            borderBottom: '1px solid #383838',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span style={{ fontSize: '11px', fontWeight: 600, color: '#A3A3A3', fontFamily: '"JetBrains Mono", monospace' }}>
                            SYNTHESIZED IMPLEMENTATION
                          </span>
                          <button
                            onClick={handleCopyCode}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: copiedCode ? '#34D399' : '#D4D4D4',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '11px',
                              fontWeight: 600,
                            }}
                          >
                            {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        <pre
                          style={{
                            margin: 0,
                            padding: '16px',
                            fontSize: '12px',
                            color: '#F5F5F5',
                            fontFamily: '"JetBrains Mono", monospace',
                            lineHeight: 1.6,
                            overflowX: 'auto',
                          }}
                        >
                          {model.codeBridge.starterSnippet}
                        </pre>
                      </div>

                      {/* Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
                        <button
                          onClick={onClose}
                          style={{
                            padding: '9px 16px',
                            borderRadius: '6px',
                            backgroundColor: '#FFFFFF',
                            border: '1px solid #E3E1DE',
                            color: '#191919',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Back to Problem / Document
                        </button>

                        {onOpenCodeEditor && (
                          <button
                            onClick={() => {
                              onOpenCodeEditor(model.codeBridge.starterSnippet);
                              onClose();
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '9px 18px',
                              borderRadius: '6px',
                              backgroundColor: '#000000',
                              border: 'none',
                              color: '#FFFFFF',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <Code size={14} />
                            <span>Launch in Code Editor</span>
                            <ChevronRight size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#6B6966' }}>
                  No mental model data available.
                </div>
              )}
            </div>
          </>
        )}

        {/* ================= RESIZE HANDLES (Active when window is not maximized) ================= */}
        {!isMaximized && (
          <>
            {/* Right edge resize strip */}
            <div
              onMouseDown={handleResizeMouseDown('e')}
              style={{
                position: 'absolute',
                right: 0,
                top: '48px',
                bottom: '16px',
                width: '6px',
                cursor: 'ew-resize',
                zIndex: 40,
              }}
              title="Drag to resize width"
            />
            {/* Bottom edge resize strip */}
            <div
              onMouseDown={handleResizeMouseDown('s')}
              style={{
                position: 'absolute',
                left: '16px',
                right: '16px',
                bottom: 0,
                height: '6px',
                cursor: 'ns-resize',
                zIndex: 40,
              }}
              title="Drag to resize height"
            />
            {/* Bottom-right diagonal corner grip handle */}
            <div
              onMouseDown={handleResizeMouseDown('se')}
              style={{
                position: 'absolute',
                right: '2px',
                bottom: '2px',
                width: '18px',
                height: '18px',
                cursor: 'nwse-resize',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'flex-end',
                padding: '3px',
                zIndex: 50,
                opacity: 0.5,
                transition: 'opacity 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.5')}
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
