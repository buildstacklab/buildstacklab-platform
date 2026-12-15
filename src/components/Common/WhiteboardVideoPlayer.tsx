import React, { useState, useRef, useEffect, useCallback, useMemo, useImperativeHandle } from 'react';
import {
  type BoardRenderStyle,
  setActiveBoardRenderStyle,
} from '../../utils/boardRenderStyle';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Moon,
  Sun,
  PenTool,
  Highlighter,
  Eraser,
  Hand,
  Trash2,
  Video,
  Square,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Captions,
  Loader2,
  Maximize2,
  Minimize2,
  Scan,
  FileText,
  Bookmark,
  BookmarkCheck,
  MessageSquare,
  Send,
  CornerUpLeft,
  X,
  ChevronDown,
  Download,
  Image,
} from 'lucide-react';
import api, {
  type SavedWhiteboardSourceType,
  type SavedWhiteboardSummaryDto,
  type TeachingBoardLessonDto,
  type TeachingBoardStepDto,
} from '../../services/api';
import {
  captureLessonThumbnail,
  exportAllScenesZip,
  exportSceneImage,
  renderLessonSceneSnapshots,
  sanitizeWhiteboardAssetFilename,
  triggerBlobDownload,
  type SnapshotImageFormat,
} from '../../utils/whiteboardSnapshot';
import { notifySavedWhiteboardsUpdated } from '../../hooks/useSavedWhiteboards';
import { WhiteboardPdfPreviewModal } from './WhiteboardPdfPreviewModal';
import { useTeachingVoicePlayback } from '../../hooks/useTeachingVoicePlayback';
import { useWhiteboardLiveQa } from '../../hooks/useWhiteboardLiveQa';
import { finalizeQaStepForSave } from '../../utils/whiteboardStreamingQa';
import { preloadHeroImages } from '../../utils/whiteboardVectorScene';
import {
  BoardCamera,
  BoardCursorStyle,
  BoardRect,
  TeachingStroke,
  TeachingTool,
  computeActiveWordState,
  computeCameraForTarget,
  getBoardOverviewRect,
  getBoardZoneRect,
  interpolateCamera,
  renderTeachingBoardCanvas,
} from '../../utils/teachingWhiteboard';
import {
  compileLessonChoreography,
  sampleChoreographyAtTime,
} from '../../utils/whiteboardChoreography';
import { computeElementFocusRect, getCameraFocusKey } from '../../utils/whiteboardCameraDirector';

export interface WhiteboardSaveContext {
  id?: string;
  courseId?: string;
  documentId?: string;
  problemId?: string;
  sourceType?: SavedWhiteboardSourceType;
  topic?: string;
}

export interface WhiteboardPlayerHandle {
  togglePlay: () => void;
  saveLesson: () => void;
  openExportMenu: () => void;
  exportPdf: (mode?: 'STUDY' | 'SCENES_ONLY') => void;
  exportImages: (format: 'png' | 'jpg', scope: 'current' | 'all') => void;
  recordVideo: (format: 'mp4' | 'webm') => void;
}

interface WhiteboardVideoPlayerProps {
  lesson: TeachingBoardLessonDto | null;
  title: string;
  dataId?: string;
  headerLeft?: React.ReactNode;
  emptyState?: React.ReactNode;
  errorMsg?: string | null;
  autoPlayOnLessonChange?: boolean;
  readOnly?: boolean;
  contentContext?: string;
  saveContext?: WhiteboardSaveContext;
  actionRef?: React.RefObject<WhiteboardPlayerHandle | null>;
  onSaved?: (summary: SavedWhiteboardSummaryDto) => void;
  onError?: (msg: string | null) => void;
}

const NIGHT_PEN_COLORS = ['#F8FAFC', '#60A5FA', '#4ADE80', '#FBBF24', '#F87171'];
const LIGHT_PEN_COLORS = ['#0F172A', '#2563EB', '#16A34A', '#D97706', '#DC2626'];

const CHROME_BG = '#0E0E11';
const CHROME_DIVIDER = '#27272A';

function chromeBtnStyle(
  variant: 'idle' | 'active-soft' | 'active-primary' = 'idle',
  disabled = false,
  night = false
): React.CSSProperties {
  const isPrimary = variant === 'active-primary';
  const isSoft = variant === 'active-soft';
  if (night) {
    return {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      backgroundColor: isPrimary ? '#F8FAFC' : isSoft ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)',
      color: disabled ? '#52525B' : isPrimary ? '#0F172A' : isSoft ? '#FFFFFF' : '#E4E4E7',
      border: isPrimary
        ? '1px solid #F8FAFC'
        : isSoft
          ? '1px solid rgba(255,255,255,0.22)'
          : '1px solid rgba(255,255,255,0.1)',
      borderRadius: '8px',
      padding: '5px 8px',
      fontSize: '11.5px',
      fontWeight: 600,
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.55 : 1,
      transition: 'background-color 0.12s, border-color 0.12s',
    };
  }
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    backgroundColor: isPrimary ? '#191919' : isSoft ? 'rgba(55,53,47,0.08)' : 'rgba(255,255,255,0.85)',
    color: disabled ? '#A1A1AA' : isPrimary ? '#FFFFFF' : '#191919',
    border: isPrimary
      ? '1px solid #191919'
      : isSoft
        ? '1px solid rgba(55,53,47,0.18)'
        : '1px solid rgba(55,53,47,0.1)',
    borderRadius: '8px',
    padding: '5px 8px',
    fontSize: '11.5px',
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.55 : 1,
    transition: 'background-color 0.12s, border-color 0.12s',
  };
}

function pickRecordingMime(preferred: 'mp4' | 'webm'): { mime: string; ext: 'mp4' | 'webm' } {
  if (preferred === 'mp4') {
    const mp4Candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1',
      'video/mp4',
    ];
    for (const mime of mp4Candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return { mime, ext: 'mp4' };
    }
  }
  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of webmCandidates) {
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext: 'webm' };
  }
  return { mime: 'video/webm', ext: 'webm' };
}

function formatDurationClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Reusable continuous multi-zone whiteboard movie player with aligned voice narration,
 * smooth virtual camera gliding, 80-120 micro-action scrubber, and WebM video export.
 */
const HERO_DEMO_LESSON: TeachingBoardLessonDto = {
  title: 'Heat Pump Loop (Hybrid Canvas Demo)',
  topic: 'Thermodynamics & Heat Transfer',
  summary: 'Style-locked cutaway illustration with multiply paper blending and animated flow particles.',
  sourceMode: 'DEMO',
  steps: [
    {
      stepNumber: 1,
      heading: 'How a Heat Pump Moves Thermal Energy',
      narration: 'Cool refrigerant absorbs outdoor heat in the evaporator, gets compressed to high pressure, and releases warmth indoors before expanding back.',
      durationSec: 18,
      takeaway: 'COP = Qout / Pin > 1 because the loop moves existing heat rather than creating it.',
      cueWords: ['evaporator', 'compressed', 'warmth'],
      keepPrevious: false,
      elements: [
        { id: 'h1', type: 'heading', zone: 'header', action: 'draw', text: 'How a Heat Pump Moves Thermal Energy', x: 48, y: 26, color: 'slate', triggerWord: '', gesture: 'reveal' },
        {
          id: 'vis1',
          type: 'vector_scene',
          zone: 'left_visual',
          action: 'draw',
          text: 'Vapor-Compression Loop',
          color: 'blue',
          triggerWord: 'evaporator',
          gesture: 'sketch',
          vectorOps: [
            { op: 'hero_image', text: '/test-assets/heat_pump_loop.webp', x: 56, y: 28, w: 288, h: 216, phase: 0 },
            { op: 'curve', x: 108, y: 148, x2: 172, y2: 146, color: 'red', phase: 1 },
            { op: 'curve', x: 172, y: 146, x2: 236, y2: 148, color: 'amber', phase: 1 },
            { op: 'curve', x: 236, y: 148, x2: 273, y2: 148, color: 'blue', phase: 2 },
            { op: 'pulse', x: 108, y: 148, w: 34, color: 'amber', phase: 1 },
            { op: 'pulse', x: 172, y: 146, w: 34, color: 'red', phase: 1 },
            { op: 'pulse', x: 236, y: 148, w: 30, color: 'blue', phase: 2 },
            { op: 'pulse', x: 273, y: 148, w: 34, color: 'blue', phase: 2 },
            { op: 'text', x: 56, y: 14, text: 'Compressor -> Condenser (High P)', color: 'red', phase: 1 },
            { op: 'text', x: 56, y: 262, text: 'Expansion Valve -> Evaporator (Low P)', color: 'blue', phase: 2 },
          ],
        },
        { id: 'n1', type: 'handwrite', zone: 'right_notes', action: 'draw', text: 'Evaporator: absorbs outdoor heat', color: 'blue', triggerWord: 'evaporator', gesture: 'write' },
        { id: 'n2', type: 'handwrite', zone: 'right_notes', action: 'draw', text: 'Compressor: raises P & temp', color: 'amber', triggerWord: 'compressed', gesture: 'write' },
        { id: 'n3', type: 'handwrite', zone: 'right_notes', action: 'draw', text: 'Condenser: releases indoor warmth', color: 'red', triggerWord: 'warmth', gesture: 'write' },
      ],
    },
  ],
};

export const WhiteboardVideoPlayer: React.FC<WhiteboardVideoPlayerProps> = ({
  lesson,
  title,
  dataId,
  headerLeft,
  emptyState,
  errorMsg: externalError,
  autoPlayOnLessonChange = false,
  readOnly = false,
  contentContext,
  saveContext,
  actionRef,
  onSaved,
  onError,
}) => {
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [stepProgress, setStepProgress] = useState(1);
  const [currentAudioMs, setCurrentAudioMs] = useState<number | undefined>(undefined);

  const [speed, setSpeed] = useState(1);
  const [subtitlesVisible, setSubtitlesVisible] = useState(true);
  const [isNightMode, setIsNightMode] = useState(true);
  const [renderStyle, setRenderStyle] = useState<BoardRenderStyle>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('bsl_wb_render_style') === 'enterprise'
        ? 'enterprise'
        : 'sketch';
    } catch {
      return 'sketch';
    }
  });
  const [cursorStyle, setCursorStyle] = useState<BoardCursorStyle>('hand_marker');
  const [autoCamera, setAutoCamera] = useState(false);

  const [tool, setTool] = useState<TeachingTool>('pan');
  const [penColorIdx, setPenColorIdx] = useState(1);
  const [userStrokes, setUserStrokes] = useState<TeachingStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<TeachingStroke | null>(null);
  const [pan, setPan] = useState({ x: 24, y: 12 });
  const [zoom, setZoom] = useState(0.84);
  const [isRecording, setIsRecording] = useState(false);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfPreviewBlob, setPdfPreviewBlob] = useState<Blob | null>(null);
  const [isSavingLesson, setIsSavingLesson] = useState(false);
  const [savedLessonRef, setSavedLessonRef] = useState<{ key: unknown; id: string } | null>(null);
  const [isFullview, setIsFullview] = useState(false);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [askBarOpen] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const askInputRef = useRef<HTMLInputElement | null>(null);
  const wasNativeFullscreenRef = useRef(false);
  const prevContainerSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<BoardCamera>({ pan: { x: 24, y: 12 }, zoom: 0.84 });
  const cameraRafRef = useRef<number | null>(null);
  const manualCamLockRef = useRef(false);
  const lastCamKeyRef = useRef('');
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordAudioCtxRef = useRef<AudioContext | null>(null);
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const isHeroDemo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === 'hero';
  const activeSourceLesson = isHeroDemo ? HERO_DEMO_LESSON : lesson;
  const baseSteps: TeachingBoardStepDto[] = useMemo(() => activeSourceLesson?.steps ?? [], [activeSourceLesson]);
  const playerSessionKey = activeSourceLesson ?? (dataId ? `empty:${dataId}` : null);

  const {
    qaSteps,
    isQaStreaming,
    qaStreamComplete,
    qaError,
    qaBookmark,
    askQuestion,
    cancelStream,
    clearBookmark,
    getSegmentsForStep,
    getWordTimingsForStep,
  } = useWhiteboardLiveQa(playerSessionKey);

  const rawSteps: TeachingBoardStepDto[] = useMemo(
    () => (qaSteps.length > 0 ? [...baseSteps, ...qaSteps] : baseSteps),
    [baseSteps, qaSteps]
  );

  const effectiveLesson: TeachingBoardLessonDto | null = useMemo(() => {
    if (activeSourceLesson) {
      return qaSteps.length > 0 ? { ...activeSourceLesson, steps: rawSteps } : activeSourceLesson;
    }
    if (qaSteps.length === 0) return null;
    return {
      title: title || 'Live Whiteboard Q&A',
      topic: saveContext?.topic || title || 'Interactive Q&A',
      summary: 'Live streaming interactive whiteboard walkthrough',
      sourceMode: 'LIVE_QA',
      steps: rawSteps,
    };
  }, [activeSourceLesson, qaSteps.length, rawSteps, title, saveContext?.topic]);

  const animateCameraTo = useCallback((targetRect: BoardRect, durationMs = 460) => {
    const wrap = containerRef.current;
    const cw = wrap ? wrap.clientWidth : 960;
    const ch = wrap ? wrap.clientHeight : 600;
    const goal = computeCameraForTarget(cw, ch, targetRect, 24);
    if (cameraRafRef.current !== null) {
      cancelAnimationFrame(cameraRafRef.current);
      cameraRafRef.current = null;
    }
    if (durationMs <= 0) {
      cameraRef.current = goal;
      setZoom(goal.zoom);
      setPan(goal.pan);
      return;
    }
    const startCam = cameraRef.current;
    const startTs = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const next = interpolateCamera(startCam, goal, t);
      cameraRef.current = next;
      setZoom(next.zoom);
      setPan(next.pan);
      if (t < 1) {
        cameraRafRef.current = requestAnimationFrame(tick);
      } else {
        cameraRafRef.current = null;
      }
    };
    cameraRafRef.current = requestAnimationFrame(tick);
  }, []);

  const focusStepCamera = useCallback((stepIndex = activeStepIdx, animate = true, totalOverride?: number) => {
    const total = Math.max(1, totalOverride ?? rawSteps.length);
    animateCameraTo(getBoardZoneRect(stepIndex, total), animate ? 480 : 0);
  }, [activeStepIdx, rawSteps.length, animateCameraTo]);

  const focusBoardOverview = useCallback((durationMs = 560) => {
    const total = Math.max(1, rawSteps.length);
    const rendered = Math.min(total, Math.max(1, activeStepIdx + 1));
    animateCameraTo(getBoardOverviewRect(total, rendered), durationMs);
  }, [rawSteps.length, activeStepIdx, animateCameraTo]);

  const enterFullview = useCallback(() => {
    setIsFullview(true);
    const rootEl = playerRootRef.current;
    if (rootEl && typeof rootEl.requestFullscreen === 'function' && document.fullscreenElement !== rootEl) {
      void rootEl.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitFullview = useCallback(() => {
    setIsFullview(false);
    wasNativeFullscreenRef.current = false;
    if (typeof document !== 'undefined' && document.fullscreenElement === playerRootRef.current) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const toggleFullview = useCallback(() => {
    if (isFullview) exitFullview();
    else enterFullview();
  }, [isFullview, enterFullview, exitFullview]);

  const handleAudioTick = useCallback((ms: number, progress: number) => {
    setCurrentAudioMs(ms);
    setStepProgress(progress);
  }, []);

  const handleStepComplete = useCallback(() => {
    if (activeStepIdx + 1 < rawSteps.length) {
      setActiveStepIdx((i) => i + 1);
      setCurrentAudioMs(undefined);
      setStepProgress(0.02);
    } else {
      setStepProgress(1);
      setIsPlaying(false);
      if (rawSteps.length > 1) {
        focusBoardOverview(850);
      }
    }
  }, [activeStepIdx, rawSteps.length, focusBoardOverview]);

  const getRecordingGraph = useCallback(
    () => ({ ctx: recordAudioCtxRef.current, dest: recordAudioDestRef.current }),
    []
  );

  const activeLiveSegments = useMemo(
    () => getSegmentsForStep(activeStepIdx),
    [getSegmentsForStep, activeStepIdx]
  );
  const activeLiveWordTimings = useMemo(
    () => getWordTimingsForStep(baseSteps.length, activeStepIdx),
    [getWordTimingsForStep, baseSteps.length, activeStepIdx]
  );

  const {
    studioVoiceEnabled,
    selectedVoiceId,
    activeWordTimings,
    stepWordTimingsMap,
    stopAudioPlayback,
    attachCurrentAudioToRecorder,
  } = useTeachingVoicePlayback({
    lessonKey: playerSessionKey,
    steps: rawSteps,
    activeStepIdx,
    currentStepMs: currentAudioMs,
    isPlaying,
    speed,
    liveQaSegments: activeLiveSegments,
    liveQaStreamComplete: qaStreamComplete,
    liveQaWordTimings: activeLiveWordTimings,
    onAudioTick: handleAudioTick,
    onStepComplete: handleStepComplete,
    getRecordingGraph,
  });

  const compiled = useMemo(
    () => compileLessonChoreography(effectiveLesson, stepWordTimingsMap),
    [effectiveLesson, stepWordTimingsMap]
  );
  const steps: TeachingBoardStepDto[] = useMemo(
    () => (compiled.steps.length > 0 ? compiled.steps.map((cs) => cs.step) : rawSteps),
    [compiled, rawSteps]
  );
  const activeStep = steps[activeStepIdx] || null;
  const compiledActiveStep = compiled.steps[activeStepIdx];
  const globalCurrentMs = useMemo(() => {
    if (!compiledActiveStep) return 0;
    const local = typeof currentAudioMs === 'number' ? currentAudioMs : stepProgress * compiledActiveStep.durationMs;
    const clampedLocal = Math.max(0, Math.min(compiledActiveStep.durationMs, local));
    const maxOffset = activeStepIdx < compiled.steps.length - 1 ? Math.max(0, compiledActiveStep.durationMs - 1) : compiledActiveStep.durationMs;
    return compiledActiveStep.startMs + Math.min(maxOffset, clampedLocal);
  }, [compiledActiveStep, currentAudioMs, stepProgress, activeStepIdx, compiled.steps.length]);
  const activeSample = useMemo(
    () => sampleChoreographyAtTime(compiled, globalCurrentMs),
    [compiled, globalCurrentMs]
  );
  const activePalette = isNightMode ? NIGHT_PEN_COLORS : LIGHT_PEN_COLORS;
  const activePenColor = activePalette[penColorIdx % activePalette.length];
  const errorMsg = externalError ?? qaError ?? localError;

  const closeRecordAudioContext = useCallback(() => {
    recordAudioDestRef.current = null;
    if (recordAudioCtxRef.current) {
      void recordAudioCtxRef.current.close().catch(() => {});
      recordAudioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isRecording) {
      setRecElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => setRecElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    cameraRef.current = { pan, zoom };
  }, [pan, zoom]);

  // Camera, playback, and voice hooks declared cleanly above.

  useEffect(() => {
    const rootEl = playerRootRef.current;
    return () => {
      stopAudioPlayback();
      closeRecordAudioContext();
      if (cameraRafRef.current !== null) {
        cancelAnimationFrame(cameraRafRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      if (typeof document !== 'undefined' && rootEl && document.fullscreenElement === rootEl) {
        void document.exitFullscreen?.().catch(() => {});
      }
    };
  }, [stopAudioPlayback, closeRecordAudioContext]);

  // Reset cleanly whenever a new lesson object loads
  useEffect(() => {
    stopAudioPlayback();
    manualCamLockRef.current = false;
    lastCamKeyRef.current = '';
    prevStepCamIdxRef.current = 0;
    setActiveStepIdx(0);
    setStepProgress(lesson ? 0.02 : 1);
    setCurrentAudioMs(undefined);
    setUserStrokes([]);
    setPdfPreviewBlob(null);
    if (lesson?.steps?.length) {
      focusStepCamera(0, false, lesson.steps.length);
      setIsPlaying(autoPlayOnLessonChange);
    } else {
      setIsPlaying(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerSessionKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(320, containerSize.width || container.clientWidth);
    const height = Math.max(320, containerSize.height || container.clientHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderTeachingBoardCanvas(ctx, width, height, {
      steps,
      activeStepIndex: activeStepIdx,
      stepProgress,
      currentMs: currentAudioMs,
      wordTimings: activeWordTimings,
      continuousBoard: true,
      cursorStyle,
      userStrokes,
      activeUserStroke: activeStroke,
      pan,
      zoom,
      isNightMode,
      renderStyle,
    });
  }, [steps, activeStepIdx, stepProgress, currentAudioMs, activeWordTimings, cursorStyle, userStrokes, activeStroke, pan, zoom, isNightMode, renderStyle, containerSize]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      setContainerSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      const rootEl = playerRootRef.current;
      if (!rootEl) return;
      if (document.fullscreenElement === rootEl) {
        wasNativeFullscreenRef.current = true;
        setIsFullview(true);
      } else if (wasNativeFullscreenRef.current) {
        wasNativeFullscreenRef.current = false;
        setIsFullview(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pdfPreviewBlob) return;
      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      );
      if (isFullview && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        exitFullview();
        return;
      }
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        const rootEl = playerRootRef.current;
        if (isFullview || (effectiveLesson && rootEl && rootEl.contains(document.activeElement))) {
          e.preventDefault();
          e.stopPropagation();
          toggleFullview();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isFullview, effectiveLesson, pdfPreviewBlob, exitFullview, toggleFullview]);

  useEffect(() => {
    const prev = prevContainerSizeRef.current;
    prevContainerSizeRef.current = containerSize;
    if (containerSize.width <= 0 || containerSize.height <= 0) return;
    const widthChanged = prev.width !== containerSize.width;
    const largeHeightJump = Math.abs(prev.height - containerSize.height) > 48;
    if (!manualCamLockRef.current && (!isPlaying || !autoCamera || widthChanged || largeHeightJump)) {
      focusStepCamera(activeStepIdx, false);
    }
  }, [containerSize, isPlaying, autoCamera, activeStepIdx, focusStepCamera]);

  const prevStepCamIdxRef = useRef<number>(0);

  useEffect(() => {
    lastCamKeyRef.current = '';
    if (!manualCamLockRef.current && (!isPlaying || !autoCamera)) {
      const timer = window.setTimeout(() => focusStepCamera(activeStepIdx, true), 40);
      return () => window.clearTimeout(timer);
    }
  }, [subtitlesVisible, askBarOpen, isFullview, isPlaying, autoCamera, activeStepIdx, focusStepCamera]);

  useEffect(() => {
    if (!isPlaying || !autoCamera || manualCamLockRef.current) return;
    const cStep = compiled.steps[activeStepIdx];
    if (!cStep) return;
    const localMs = Math.min(cStep.durationMs - 1, Math.max(0, stepProgress * cStep.durationMs));
    const sample = sampleChoreographyAtTime(compiled, cStep.startMs + localMs);
    let fallbackElId: string | undefined;
    if (!sample.activeAction?.elementId) {
      for (let i = cStep.actions.length - 1; i >= 0; i--) {
        const a = cStep.actions[i];
        if (a.elementId && a.startRatio <= stepProgress) {
          fallbackElId = a.elementId;
          break;
        }
      }
    }
    const focusRect = computeElementFocusRect(
      cStep.zoneRect,
      cStep.step,
      stepProgress,
      sample.activeAction?.elementId,
      fallbackElId
    );
    const key = getCameraFocusKey(activeStepIdx, focusRect);
    if (key === lastCamKeyRef.current) return;
    const stepChanged = prevStepCamIdxRef.current !== activeStepIdx;
    prevStepCamIdxRef.current = activeStepIdx;
    lastCamKeyRef.current = key;
    animateCameraTo(focusRect, stepChanged ? 1150 : 880);
  }, [isPlaying, autoCamera, activeStepIdx, stepProgress, compiled, animateCameraTo]);

  // Audio synthesis & playback delegated to useTeachingVoicePlayback hook above.

  const toWorldPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left - pan.x) / zoom,
      y: (e.clientY - rect.top - pan.y) / zoom,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === 'pan' || e.button === 1) {
      manualCamLockRef.current = true;
      dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      return;
    }
    const pt = toWorldPoint(e);
    setActiveStroke({
      points: [pt],
      color: activePenColor,
      width: tool === 'eraser' ? 14 : 3,
      isHighlighter: tool === 'highlighter',
      isEraser: tool === 'eraser',
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStartRef.current) {
      setPan({
        x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
        y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
      });
      return;
    }
    if (activeStroke) {
      const pt = toWorldPoint(e);
      setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
    }
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    if (activeStroke) {
      setUserStrokes((prev) => [...prev, activeStroke]);
      setActiveStroke(null);
    }
  };

  const handleToggleRecording = (preferredFormat: 'mp4' | 'webm' = 'mp4') => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      const msg = 'Browser MediaRecorder capture is not supported in this browser.';
      setLocalError(msg);
      onError?.(msg);
      return;
    }

    recordedChunksRef.current = [];
    const videoStream = canvas.captureStream(60);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    if (typeof AudioContext !== 'undefined') {
      try {
        const audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        recordAudioCtxRef.current = audioCtx;
        recordAudioDestRef.current = dest;
        attachCurrentAudioToRecorder(audioCtx, dest);
        tracks.push(...dest.stream.getAudioTracks());
      } catch {}
    }

    const combinedStream = new MediaStream(tracks);
    const { mime: preferredMime, ext } = pickRecordingMime(preferredFormat);
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, { mimeType: preferredMime, videoBitsPerSecond: 4_500_000 });
    } catch {
      recorder = new MediaRecorder(combinedStream, { mimeType: preferredMime });
    }
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const videoBlob = new Blob(recordedChunksRef.current, { type: `video/${ext}` });
      triggerBlobDownload(videoBlob, sanitizeWhiteboardAssetFilename(effectiveLesson?.title || title, `studio.${ext}`));
      closeRecordAudioContext();
    };
    recorder.start(500);
    recorderRef.current = recorder;
    setIsRecording(true);
  };

  const buildSerializableLesson = (): TeachingBoardLessonDto | null => {
    if (!effectiveLesson || !effectiveLesson.steps?.length) return null;
    if (qaSteps.length === 0) return effectiveLesson;
    return {
      ...effectiveLesson,
      steps: effectiveLesson.steps.map((st, idx) =>
        idx >= baseSteps.length ? finalizeQaStepForSave(st) : st
      ),
    };
  };

  const handleExportPdf = async (mode: 'STUDY' | 'SCENES_ONLY' = 'STUDY') => {
    const cleanLesson = buildSerializableLesson();
    if (!cleanLesson || !cleanLesson.steps?.length || isExportingPdf) return;
    setLocalError(null);
    onError?.(null);
    setIsExportingPdf(true);
    try {
      await preloadHeroImages(cleanLesson.steps);
      const sceneImages = renderLessonSceneSnapshots(cleanLesson);
      const blob = await api.exportWhiteboardPdf({
        title: cleanLesson.title || title,
        lesson: cleanLesson,
        sceneImages,
        mode,
      });
      if (!blob) {
        const msg = 'Could not generate whiteboard PDF. Please try again.';
        setLocalError(msg);
        onError?.(msg);
        return;
      }
      setPdfPreviewBlob(blob);
    } finally {
      setIsExportingPdf(false);
    }
  };

  useImperativeHandle(actionRef, () => ({
    togglePlay: () => setIsPlaying((prev) => !prev),
    saveLesson: () => {
      void handleSaveLesson();
    },
    openExportMenu: () => setExportMenuOpen(true),
    exportPdf: (mode: 'STUDY' | 'SCENES_ONLY' = 'STUDY') => {
      void handleExportPdf(mode);
    },
    exportImages: (format: 'png' | 'jpg', scope: 'current' | 'all') => {
      handleExportImages(format, scope);
    },
    recordVideo: (format: 'mp4' | 'webm') => {
      handleToggleRecording(format);
    },
  }));

  const handleExportImages = (format: SnapshotImageFormat, scope: 'current' | 'all') => {
    const cleanLesson = buildSerializableLesson();
    if (!cleanLesson || !cleanLesson.steps?.length) return;
    const opts = { isNightMode, title: cleanLesson.title || title };
    setActiveBoardRenderStyle(renderStyle);
    const result =
      scope === 'current'
        ? exportSceneImage(cleanLesson, activeStepIdx, format, opts)
        : exportAllScenesZip(cleanLesson, format, opts);
    if (!result) {
      const msg = `Could not export ${format.toUpperCase()} image.`;
      setLocalError(msg);
      onError?.(msg);
      return;
    }
    triggerBlobDownload(result.blob, result.filename);
  };

  const activeSavedKey = lesson ?? (effectiveLesson ? (dataId ? `standalone_qa:${dataId}` : 'standalone_qa') : null);
  const activeSavedId =
    activeSavedKey && savedLessonRef?.key === activeSavedKey
      ? savedLessonRef.id
      : saveContext?.id || undefined;
  const isLessonSaved = Boolean(
    activeSavedKey && ((savedLessonRef && savedLessonRef.key === activeSavedKey) || saveContext?.id)
  );

  const handleSaveLesson = async () => {
    const cleanLesson = buildSerializableLesson();
    if (!activeSavedKey || !cleanLesson || !cleanLesson.steps?.length || isSavingLesson) return;
    setLocalError(null);
    onError?.(null);
    setIsSavingLesson(true);
    try {
      const thumbnailDataUrl = captureLessonThumbnail(cleanLesson);
      const summary = await api.saveWhiteboardLesson({
        id: activeSavedId,
        courseId: saveContext?.courseId,
        documentId: saveContext?.documentId,
        problemId: saveContext?.problemId,
        sourceType: saveContext?.sourceType || 'CUSTOM',
        title: (cleanLesson.title || title || 'Saved Whiteboard').trim(),
        topic: saveContext?.topic || cleanLesson.topic,
        thumbnailDataUrl,
        lesson: cleanLesson,
      });
      setSavedLessonRef({ key: activeSavedKey, id: summary.id });
      notifySavedWhiteboardsUpdated();
      onSaved?.(summary);
    } catch {
      const msg = 'Could not save whiteboard lesson. Please try again.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setIsSavingLesson(false);
    }
  };

  const handleAskLiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = askInput.trim();
    if (!q || isQaStreaming) return;

    stopAudioPlayback();
    const hasBaseLesson = Boolean(lesson && baseSteps.length > 0);
    const pausedBookmark = hasBaseLesson
      ? {
          stepIdx: Math.min(activeStepIdx, Math.max(0, baseSteps.length - 1)),
          audioMs: activeStepIdx < baseSteps.length ? currentAudioMs : undefined,
          stepProgress: activeStepIdx < baseSteps.length ? stepProgress : 0.02,
        }
      : undefined;
    const pausedStep = pausedBookmark ? baseSteps[pausedBookmark.stepIdx] || activeStep : activeStep;
    setAskInput('');

    const qaStepIdx = await askQuestion({
      question: q,
      baseStepCount: baseSteps.length,
      title: lesson?.title || title,
      topic: saveContext?.topic || lesson?.topic,
      contentContext,
      pausedStep,
      bookmark: pausedBookmark,
      voiceId: studioVoiceEnabled ? selectedVoiceId : undefined,
      speed,
    });
    if (qaStepIdx !== null) {
      manualCamLockRef.current = false;
      lastCamKeyRef.current = '';
      setActiveStepIdx(qaStepIdx);
      setCurrentAudioMs(0);
      setStepProgress(0.02);
      setIsPlaying(true);
      focusStepCamera(qaStepIdx, true, qaStepIdx + 1);
    }
  };

  const handleResumeFromBookmark = () => {
    if (!qaBookmark) return;
    cancelStream();
    stopAudioPlayback();
    const targetIdx = Math.max(0, Math.min(baseSteps.length - 1, qaBookmark.stepIdx));
    setActiveStepIdx(targetIdx);
    setCurrentAudioMs(qaBookmark.audioMs);
    setStepProgress(qaBookmark.stepProgress);
    clearBookmark();
    manualCamLockRef.current = false;
    lastCamKeyRef.current = '';
    focusStepCamera(targetIdx, true, rawSteps.length);
    setIsPlaying(true);
  };

  const selectStep = (idx: number) => {
    stopAudioPlayback();
    setIsPlaying(false);
    manualCamLockRef.current = false;
    lastCamKeyRef.current = '';
    setActiveStepIdx(idx);
    setStepProgress(1);
    setCurrentAudioMs(undefined);
    focusStepCamera(idx, true);
  };

  const handleScrubGlobalTime = (targetGlobalMs: number) => {
    if (compiled.steps.length === 0) return;
    stopAudioPlayback();
    setIsPlaying(false);
    const sample = sampleChoreographyAtTime(compiled, targetGlobalMs);
    setActiveStepIdx(sample.stepIndex);
    setStepProgress(sample.stepProgress);
    setCurrentAudioMs(sample.localMs);
    focusStepCamera(sample.stepIndex, true);
  };

  const subtitleWindow = useMemo(() => {
    if (!activeStep) return { words: [] as string[], activeOffset: -1, startIdx: 0 };
    const snap = computeActiveWordState(activeStep, stepProgress, currentAudioMs, activeWordTimings);
    if (snap.tokens.length === 0) return { words: [] as string[], activeOffset: -1, startIdx: 0 };
    const idx = Math.max(0, snap.activeWordIndex);
    const startIdx = Math.max(0, idx - 6);
    const endIdx = Math.min(snap.tokens.length, idx + 10);
    return {
      words: snap.tokens.slice(startIdx, endIdx),
      activeOffset: idx - startIdx,
      startIdx,
    };
  }, [activeStep, stepProgress, currentAudioMs, activeWordTimings]);

  const btnStyle = (
    variant: 'idle' | 'active-soft' | 'active-primary' = 'idle',
    disabled = false
  ) => chromeBtnStyle(variant, disabled, isNightMode);

  return (
    <div
      ref={playerRootRef}
      tabIndex={-1}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: isFullview ? '100vh' : '100%',
        width: isFullview ? '100vw' : '100%',
        position: isFullview ? 'fixed' : 'relative',
        inset: isFullview ? 0 : undefined,
        zIndex: isFullview ? 100000 : undefined,
        backgroundColor: isNightMode ? CHROME_BG : '#F7F7F5',
        color: isNightMode ? '#F4F4F5' : '#191919',
        outline: 'none',
      }}
      data-document-id={dataId}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: '8px 14px',
          backgroundColor: isNightMode ? 'rgba(20, 20, 24, 0.88)' : 'rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(12px)',
          borderBottom: isNightMode ? `1px solid ${CHROME_DIVIDER}` : '1px solid rgba(55, 53, 47, 0.09)',
          position: 'relative',
          zIndex: 30,
        }}
      >
        {headerLeft || (
          <div style={{ fontSize: '13px', fontWeight: 600, color: isNightMode ? '#F4F4F5' : '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '360px' }}>
            {effectiveLesson?.title || title}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {!askBarOpen && qaBookmark && activeStepIdx >= baseSteps.length && (
            <button
              type="button"
              onClick={handleResumeFromBookmark}
              title="Return right to the paused timestamp in your lesson"
              style={{ ...btnStyle('active-soft'), padding: '5px 9px' }}
            >
              <CornerUpLeft size={12} />
              <span>Back to Slide {qaBookmark.stepIdx + 1}</span>
            </button>
          )}
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={!effectiveLesson || !effectiveLesson.steps?.length || isSavingLesson}
                onClick={() => void handleSaveLesson()}
                title={isLessonSaved ? 'Saved to your Whiteboards library (click to update)' : 'Save whiteboard so you can revisit without regenerating'}
                style={{
                  ...btnStyle(isLessonSaved ? 'active-soft' : 'idle', !effectiveLesson || !effectiveLesson.steps?.length),
                  padding: '5px 10px',
                  cursor: !effectiveLesson || !effectiveLesson.steps?.length ? 'not-allowed' : isSavingLesson ? 'wait' : 'pointer',
                }}
              >
                {isSavingLesson ? <Loader2 size={12} className="animate-spin" /> : isLessonSaved ? <BookmarkCheck size={13} color="#10B981" /> : <Bookmark size={13} />}
                <span>{isSavingLesson ? 'Saving...' : isLessonSaved ? 'Saved' : 'Save'}</span>
              </button>

              {isRecording ? (
                <button
                  type="button"
                  onClick={() => handleToggleRecording()}
                  title="Stop & save 60fps studio video (with narration audio)"
                  style={{
                    ...btnStyle('idle'),
                    backgroundColor: '#DC2626',
                    borderColor: '#EF4444',
                    color: '#FFFFFF',
                    padding: '5px 10px',
                  }}
                >
                  <Square size={12} />
                  <span>Stop ({formatDurationClock(recElapsedSec * 1000)})</span>
                </button>
              ) : (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen((o) => !o)}
                    title="Export PDF or Record WebM"
                    style={{ ...btnStyle(exportMenuOpen ? 'active-soft' : 'idle'), padding: '5px 10px' }}
                  >
                    <Download size={13} />
                    <span>Export</span>
                    <ChevronDown size={12} />
                  </button>
                  {exportMenuOpen && (
                    <div className={`wb-export-menu${isNightMode ? ' is-night' : ''}`}>
                      <button
                        type="button"
                        className="wb-export-menu-item"
                        disabled={!effectiveLesson || !effectiveLesson.steps?.length || isExportingPdf}
                        onClick={() => {
                          setExportMenuOpen(false);
                          void handleExportPdf('STUDY');
                        }}
                      >
                        {isExportingPdf ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                        <span>{isExportingPdf ? 'Building PDF...' : 'Study PDF'}</span>
                      </button>
                      <button
                        type="button"
                        className="wb-export-menu-item"
                        disabled={!effectiveLesson || !effectiveLesson.steps?.length || isExportingPdf}
                        onClick={() => {
                          setExportMenuOpen(false);
                          void handleExportPdf('SCENES_ONLY');
                        }}
                      >
                        {isExportingPdf ? <Loader2 size={13} className="animate-spin" /> : <Scan size={13} />}
                        <span>{isExportingPdf ? 'Building PDF...' : 'Scenes Only PDF'}</span>
                      </button>
                      <div style={{ height: '1px', margin: '3px 6px', background: isNightMode ? 'rgba(255,255,255,0.1)' : 'rgba(55,53,47,0.08)' }} />
                      {(
                        [
                          ['png', 'current', `Scene ${activeStepIdx + 1} (PNG)`],
                          ['jpg', 'current', `Scene ${activeStepIdx + 1} (JPG)`],
                          ['png', 'all', 'All Scenes ZIP (PNG)'],
                          ['jpg', 'all', 'All Scenes ZIP (JPG)'],
                        ] as const
                      ).map(([fmt, scope, label]) => (
                        <button
                          key={`${fmt}-${scope}`}
                          type="button"
                          className="wb-export-menu-item"
                          disabled={!effectiveLesson || !effectiveLesson.steps?.length}
                          onClick={() => {
                            setExportMenuOpen(false);
                            handleExportImages(fmt, scope);
                          }}
                        >
                          <Image size={13} />
                          <span>{label}</span>
                        </button>
                      ))}
                      <div style={{ height: '1px', margin: '3px 6px', background: isNightMode ? 'rgba(255,255,255,0.1)' : 'rgba(55,53,47,0.08)' }} />
                      {(
                        [
                          ['mp4', 'Record MP4 Video'],
                          ['webm', 'Record WebM Video'],
                        ] as const
                      ).map(([fmt, label]) => (
                        <button
                          key={fmt}
                          type="button"
                          className="wb-export-menu-item"
                          onClick={() => {
                            setExportMenuOpen(false);
                            handleToggleRecording(fmt);
                          }}
                        >
                          <Video size={13} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <button
            type="button"
            onClick={toggleFullview}
            title={isFullview ? 'Exit Fullview (Esc / F)' : 'Expand Whiteboard to Fullview (F)'}
            style={{ ...btnStyle(isFullview ? 'active-primary' : 'idle'), padding: '5px 8px' }}
          >
            {isFullview ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: '6px 14px', backgroundColor: '#7F1D1D', color: '#FECACA', fontSize: '12px' }}>
          {errorMsg}
        </div>
      )}

      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        <div ref={containerRef} style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          {effectiveLesson && (
            <div className={`wb-floating-dock${isNightMode ? ' is-night' : ''}`} role="toolbar" aria-label="Whiteboard drawing and camera tools">
              {(
                readOnly
                  ? ([['pan', Hand, 'Pan Canvas']] as const)
                  : ([
                      ['pan', Hand, 'Pan Canvas'],
                      ['pen', PenTool, 'Annotate with Pen'],
                      ['highlighter', Highlighter, 'Highlight'],
                      ['eraser', Eraser, 'Erase Annotations'],
                    ] as const)
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTool(id)}
                  title={label}
                  style={{ ...btnStyle(tool === id ? 'active-primary' : 'idle'), borderRadius: '999px', padding: '5px 7px' }}
                >
                  <Icon size={13} />
                </button>
              ))}

              {!readOnly && (
                <>
                  <span className="wb-dock-divider" />

                  {activePalette.map((hex, i) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setPenColorIdx(i)}
                      title="Pen color"
                      style={{
                        width: '15px',
                        height: '15px',
                        borderRadius: '50%',
                        backgroundColor: hex,
                        border: penColorIdx === i
                          ? (isNightMode ? '2px solid #FFFFFF' : '2px solid #191919')
                          : '1px solid rgba(100,116,139,0.45)',
                        cursor: 'pointer',
                        margin: '0 1px',
                      }}
                    />
                  ))}

                  <button type="button" onClick={() => setUserStrokes([])} title="Clear annotations" style={{ ...btnStyle('idle'), borderRadius: '999px', padding: '5px 7px', borderColor: 'transparent', backgroundColor: 'transparent' }}>
                    <Trash2 size={13} />
                  </button>
                </>
              )}

              <span className="wb-dock-divider" />

              <button type="button" onClick={() => { manualCamLockRef.current = true; setZoom((z) => Math.min(2, z + 0.1)); }} title="Zoom In" style={{ ...btnStyle('idle'), borderRadius: '999px', padding: '5px 7px', borderColor: 'transparent', backgroundColor: 'transparent' }}>
                <ZoomIn size={13} />
              </button>
              <button type="button" onClick={() => { manualCamLockRef.current = true; setZoom((z) => Math.max(0.2, z - 0.1)); }} title="Zoom Out" style={{ ...btnStyle('idle'), borderRadius: '999px', padding: '5px 7px', borderColor: 'transparent', backgroundColor: 'transparent' }}>
                <ZoomOut size={13} />
              </button>
              <button type="button" onClick={() => { manualCamLockRef.current = false; lastCamKeyRef.current = ''; focusStepCamera(activeStepIdx, true); }} title="Recenter Active Zone" style={{ ...btnStyle('idle'), borderRadius: '999px', padding: '5px 7px', borderColor: 'transparent', backgroundColor: 'transparent' }}>
                <RotateCcw size={13} />
              </button>
              {steps.length >= 1 && (
                <button type="button" onClick={() => { manualCamLockRef.current = true; focusBoardOverview(560); }} title="Fit Full Whiteboard Overview" style={{ ...btnStyle('idle'), borderRadius: '999px', padding: '5px 7px', borderColor: 'transparent', backgroundColor: 'transparent' }}>
                  <Scan size={13} />
                </button>
              )}

              <span className="wb-dock-divider" />

              <button
                type="button"
                onClick={() => {
                  manualCamLockRef.current = false;
                  lastCamKeyRef.current = '';
                  setAutoCamera((prev) => {
                    if (prev) focusStepCamera(activeStepIdx, true);
                    return !prev;
                  });
                }}
                title={autoCamera ? 'Auto Camera Tracking: glides smoothly onto active diagram parts' : 'Fixed Camera: stays wide on active zone'}
                style={{ ...btnStyle(autoCamera ? 'active-soft' : 'idle'), borderRadius: '999px', fontSize: '10.5px', padding: '4px 8px' }}
              >
                {autoCamera ? 'Cam: Auto' : 'Cam: Fixed'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRenderStyle((prev) => {
                    const next: BoardRenderStyle = prev === 'sketch' ? 'enterprise' : 'sketch';
                    try {
                      window.localStorage.setItem('bsl_wb_render_style', next);
                    } catch {
                      // Ignore storage errors in restricted browsing modes.
                    }
                    return next;
                  });
                }}
                title={renderStyle === 'enterprise' ? 'Style: Enterprise Clean (click for Sketch)' : 'Style: Sketch Handwritten (click for Enterprise Clean)'}
                style={{ ...btnStyle(renderStyle === 'enterprise' ? 'active-soft' : 'idle'), borderRadius: '999px', fontSize: '10.5px', padding: '4px 8px' }}
              >
                {renderStyle === 'enterprise' ? 'Enterprise' : 'Sketch'}
              </button>
              <button
                type="button"
                onClick={() => setCursorStyle((c) => (c === 'hand_marker' ? 'stylus' : 'hand_marker'))}
                title={cursorStyle === 'hand_marker' ? 'Cursor: Vector Pencil (click for Pen Nib)' : 'Cursor: Fine Pen Nib (click for Vector Pencil)'}
                style={{ ...btnStyle(cursorStyle === 'hand_marker' ? 'active-soft' : 'idle'), borderRadius: '999px', fontSize: '10.5px', padding: '4px 8px' }}
              >
                {cursorStyle === 'hand_marker' ? 'Pencil' : 'Pen'}
              </button>
              <button type="button" onClick={() => setSubtitlesVisible((s) => !s)} title="Toggle Word-Synced Subtitles" style={{ ...btnStyle(subtitlesVisible ? 'active-soft' : 'idle'), borderRadius: '999px', padding: '5px 7px' }}>
                <Captions size={13} />
              </button>
              <button type="button" onClick={() => setIsNightMode((n) => !n)} title="Toggle Paper Ink / Chalkboard" style={{ ...btnStyle('idle'), borderRadius: '999px', color: isNightMode ? '#FBBF24' : '#D97706', padding: '5px 7px', borderColor: 'transparent', backgroundColor: 'transparent' }}>
                {isNightMode ? <Sun size={13} /> : <Moon size={13} />}
              </button>
            </div>
          )}
          {!effectiveLesson ? (
            emptyState || null
          ) : (
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={(e) => {
                if (!e.ctrlKey && Math.abs(e.deltaY) < 1) return;
                manualCamLockRef.current = true;
                const rect = e.currentTarget.getBoundingClientRect();
                const sx = e.clientX - rect.left;
                const sy = e.clientY - rect.top;
                const factor = e.deltaY < 0 ? 1.08 : 0.92;
                setZoom((prevZoom) => {
                  const nextZoom = Math.max(0.22, Math.min(2.4, prevZoom * factor));
                  const ratio = nextZoom / prevZoom;
                  setPan((prevPan) => ({
                    x: sx - (sx - prevPan.x) * ratio,
                    y: sy - (sy - prevPan.y) * ratio,
                  }));
                  return nextZoom;
                });
              }}
              style={{ width: '100%', height: '100%', display: 'block', cursor: tool === 'pan' ? 'grab' : 'crosshair', touchAction: 'none' }}
            />
          )}
        </div>

      </div>

      {effectiveLesson && subtitlesVisible && subtitleWindow.words.length > 0 && (
        <div
          style={{
            padding: '5px 14px',
            backgroundColor: isNightMode ? 'rgba(20, 20, 24, 0.88)' : 'rgba(251, 251, 250, 0.92)',
            borderTop: isNightMode ? `1px solid ${CHROME_DIVIDER}` : '1px solid rgba(55, 53, 47, 0.08)',
            textAlign: 'center',
            fontSize: '13px',
            lineHeight: 1.4,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {subtitleWindow.words.map((word, wIdx) => {
            const isActiveWord = wIdx === subtitleWindow.activeOffset;
            const isCue = (activeStep?.cueWords || []).some(
              (c) => c.toLowerCase() === word.toLowerCase().replace(/[^a-z0-9]/g, '')
            );
            return (
              <span
                key={`${subtitleWindow.startIdx + wIdx}-${word}`}
                style={{
                  marginRight: '5px',
                  fontWeight: isActiveWord ? 700 : isCue ? 600 : 400,
                  color: isActiveWord
                    ? (isNightMode ? '#FFFFFF' : '#191919')
                    : isCue
                      ? (isNightMode ? '#FBBF24' : '#92400E')
                      : (isNightMode ? '#A1A1AA' : '#5C5A55'),
                  textDecoration: isActiveWord ? 'underline' : 'none',
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      )}

      {askBarOpen && (
        <form
          onSubmit={(e) => void handleAskLiveSubmit(e)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            padding: '8px 14px',
            backgroundColor: isNightMode ? 'rgba(20, 20, 24, 0.92)' : 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(12px)',
            borderTop: isNightMode ? `1px solid ${CHROME_DIVIDER}` : '1px solid rgba(55, 53, 47, 0.09)',
          }}
        >
          <MessageSquare size={14} color={isNightMode ? '#A1A1AA' : '#787774'} style={{ flexShrink: 0 }} />
          <input
            ref={askInputRef}
            type="text"
            value={askInput}
            disabled
            onChange={(e) => setAskInput(e.target.value)}
            placeholder="Ask Board live Q&A is currently in Beta..."
            aria-label="Ask Board live question (Beta - disabled)"
            title="Ask Live is currently in Beta and disabled in this release."
            style={{
              flex: 1,
              minWidth: '220px',
              backgroundColor: isNightMode ? 'rgba(255,255,255,0.06)' : '#F7F7F5',
              border: isNightMode ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(55, 53, 47, 0.12)',
              borderRadius: '999px',
              padding: '6px 14px',
              fontSize: '12.5px',
              color: isNightMode ? '#F4F4F5' : '#191919',
              outline: 'none',
              opacity: 0.6,
              cursor: 'not-allowed',
            }}
          />
          <button
            type="submit"
            disabled
            title="Ask Live is currently in Beta and disabled in this release."
            style={{
              ...btnStyle('idle', true),
              borderRadius: '999px',
              padding: '6px 14px',
            }}
          >
            <Send size={12} />
            <span>Ask Live (Beta)</span>
          </button>
          {isQaStreaming && (
            <button
              type="button"
              onClick={cancelStream}
              style={{
                ...btnStyle('idle'),
                backgroundColor: '#DC2626',
                borderColor: '#EF4444',
                color: '#FFFFFF',
                borderRadius: '999px',
                padding: '6px 12px',
              }}
            >
              <X size={12} />
              <span>Stop</span>
            </button>
          )}
          {qaBookmark && activeStepIdx >= baseSteps.length && (
            <button
              type="button"
              onClick={handleResumeFromBookmark}
              title="Return right to the paused timestamp in your lesson"
              style={{ ...btnStyle('active-soft'), borderRadius: '999px', padding: '6px 12px' }}
            >
              <CornerUpLeft size={12} />
              <span>Back to Slide {qaBookmark.stepIdx + 1}</span>
            </button>
          )}
        </form>
      )}

      {effectiveLesson && activeStep && (
        <div
          style={{
            padding: '8px 14px',
            backgroundColor: isNightMode ? 'rgba(20, 20, 24, 0.92)' : 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(12px)',
            borderTop: isNightMode ? `1px solid ${CHROME_DIVIDER}` : '1px solid rgba(55, 53, 47, 0.09)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => selectStep(Math.max(0, activeStepIdx - 1))}
              style={{ ...btnStyle('idle', activeStepIdx === 0), borderRadius: '999px', padding: '6px 8px', opacity: activeStepIdx === 0 ? 0.45 : 1 }}
            >
              <SkipBack size={13} />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((prev) => !prev)}
              style={{ ...btnStyle('active-primary'), borderRadius: '999px', padding: '6px 14px', fontSize: '12px', gap: '5px' }}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              disabled={activeStepIdx >= steps.length - 1}
              onClick={() => selectStep(Math.min(steps.length - 1, activeStepIdx + 1))}
              style={{ ...btnStyle('idle', activeStepIdx >= steps.length - 1), borderRadius: '999px', padding: '6px 8px', opacity: activeStepIdx >= steps.length - 1 ? 0.45 : 1 }}
            >
              <SkipForward size={13} />
            </button>
          </div>

          <div style={{ flex: 1, minWidth: '220px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11.5px', color: isNightMode ? '#D4D4D8' : '#37352F', marginBottom: '3px' }}>
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500 }}>
                Scene {activeStepIdx + 1}/{steps.length}: {activeStep.heading}
                {activeSample.totalActions > 0 && activeSample.activeAction && (
                  <span style={{ color: isNightMode ? '#A1A1AA' : '#787774', marginLeft: '8px', fontWeight: 400 }}>
                    • Action {activeSample.actionIndex + 1}/{activeSample.totalActions} ({activeSample.activeAction.label})
                  </span>
                )}
              </span>
              <span style={{ fontFamily: 'monospace', fontSize: '10.5px', color: isNightMode ? '#A1A1AA' : '#787774', flexShrink: 0 }}>
                {formatDurationClock(globalCurrentMs)} / {formatDurationClock(compiled.totalDurationMs)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(1, compiled.totalDurationMs)}
              value={Math.min(compiled.totalDurationMs, Math.round(globalCurrentMs))}
              onChange={(e) => handleScrubGlobalTime(Number(e.target.value))}
              aria-label="Scrub whiteboard video timeline"
              style={{ width: '100%', accentColor: isNightMode ? '#F8FAFC' : '#191919', height: '4px', cursor: 'pointer', display: 'block' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Playback speed"
              style={{ ...btnStyle('idle'), borderRadius: '999px', padding: '5px 10px' }}
            >
              <option value={0.75}>0.75x</option>
              <option value={1}>1x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
            </select>
          </div>
        </div>
      )}

      <WhiteboardPdfPreviewModal
        isOpen={Boolean(pdfPreviewBlob)}
        title={effectiveLesson?.title || title}
        pdfBlob={pdfPreviewBlob}
        onClose={() => setPdfPreviewBlob(null)}
      />
    </div>
  );
};

export default WhiteboardVideoPlayer;
