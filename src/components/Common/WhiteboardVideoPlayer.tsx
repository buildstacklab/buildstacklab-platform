import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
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
  Database,
  Loader2,
  Radio,
  PanelRight,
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
} from 'lucide-react';
import api, {
  type SavedWhiteboardSourceType,
  type SavedWhiteboardSummaryDto,
  type TeachingBoardLessonDto,
  type TeachingBoardStepDto,
} from '../../services/api';
import { captureLessonThumbnail, renderLessonSceneSnapshots } from '../../utils/whiteboardSnapshot';
import { notifySavedWhiteboardsUpdated } from '../../hooks/useSavedWhiteboards';
import { WhiteboardPdfPreviewModal } from './WhiteboardPdfPreviewModal';
import { useTeachingVoicePlayback } from '../../hooks/useTeachingVoicePlayback';
import { useWhiteboardLiveQa } from '../../hooks/useWhiteboardLiveQa';
import { finalizeQaStepForSave } from '../../utils/whiteboardStreamingQa';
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
import { MarkerAudioFoley } from '../../utils/markerAudioFoley';

export interface WhiteboardSaveContext {
  id?: string;
  courseId?: string;
  documentId?: string;
  problemId?: string;
  sourceType?: SavedWhiteboardSourceType;
  topic?: string;
}

interface WhiteboardVideoPlayerProps {
  lesson: TeachingBoardLessonDto | null;
  title: string;
  dataId?: string;
  headerLeft?: React.ReactNode;
  emptyState?: React.ReactNode;
  errorMsg?: string | null;
  defaultOutlineOpen?: boolean;
  autoPlayOnLessonChange?: boolean;
  contentContext?: string;
  saveContext?: WhiteboardSaveContext;
  onSaved?: (summary: SavedWhiteboardSummaryDto) => void;
  onError?: (msg: string | null) => void;
}

const NIGHT_PEN_COLORS = ['#F8FAFC', '#60A5FA', '#4ADE80', '#FBBF24', '#F87171'];
const LIGHT_PEN_COLORS = ['#0F172A', '#2563EB', '#16A34A', '#D97706', '#DC2626'];

const CHROME_BG = '#0E0E11';
const CHROME_BAR_BG = '#141418';
const CHROME_BTN_BG = '#1C1C22';
const CHROME_BTN_BORDER = '#2A2A33';
const CHROME_DIVIDER = '#27272A';

function chromeBtnStyle(
  variant: 'idle' | 'active-soft' | 'active-primary' = 'idle',
  disabled = false
): React.CSSProperties {
  const isPrimary = variant === 'active-primary';
  const isSoft = variant === 'active-soft';
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    backgroundColor: isPrimary ? '#FFFFFF' : isSoft ? '#27272A' : CHROME_BTN_BG,
    color: disabled ? '#52525B' : isPrimary ? '#000000' : isSoft ? '#FFFFFF' : '#E4E4E7',
    border: isPrimary
      ? '1px solid #FFFFFF'
      : isSoft
        ? '1px solid #52525B'
        : `1px solid ${CHROME_BTN_BORDER}`,
    borderRadius: '6px',
    padding: '5px 8px',
    fontSize: '11px',
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.55 : 1,
  };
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
export const WhiteboardVideoPlayer: React.FC<WhiteboardVideoPlayerProps> = ({
  lesson,
  title,
  dataId,
  headerLeft,
  emptyState,
  errorMsg: externalError,
  defaultOutlineOpen = true,
  autoPlayOnLessonChange = false,
  contentContext,
  saveContext,
  onSaved,
  onError,
}) => {
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [stepProgress, setStepProgress] = useState(1);
  const [currentAudioMs, setCurrentAudioMs] = useState<number | undefined>(undefined);

  const [speed, setSpeed] = useState(1);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [markerSfxEnabled, setMarkerSfxEnabled] = useState(true);
  const [subtitlesVisible, setSubtitlesVisible] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(defaultOutlineOpen);
  const [isNightMode, setIsNightMode] = useState(false);
  const [cursorStyle, setCursorStyle] = useState<BoardCursorStyle>('hand_marker');
  const [autoCamera, setAutoCamera] = useState(true);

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
  const [askBarOpen, setAskBarOpen] = useState(true);
  const [askInput, setAskInput] = useState('');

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
  const foleyRef = useRef<MarkerAudioFoley | null>(null);
  if (!foleyRef.current) {
    foleyRef.current = new MarkerAudioFoley();
  }

  const baseSteps: TeachingBoardStepDto[] = useMemo(() => lesson?.steps ?? [], [lesson]);
  const playerSessionKey = lesson ?? (dataId ? `empty:${dataId}` : null);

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
    if (lesson) {
      return qaSteps.length > 0 ? { ...lesson, steps: rawSteps } : lesson;
    }
    if (qaSteps.length === 0) return null;
    return {
      title: title || 'Live Whiteboard Q&A',
      topic: saveContext?.topic || title || 'Interactive Q&A',
      summary: 'Live streaming interactive whiteboard walkthrough',
      sourceMode: 'LIVE_QA',
      steps: rawSteps,
    };
  }, [lesson, qaSteps.length, rawSteps, title, saveContext?.topic]);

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
    animateCameraTo(getBoardOverviewRect(Math.max(1, rawSteps.length)), durationMs);
  }, [rawSteps.length, animateCameraTo]);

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
    toggleStudioVoice,
    voiceCatalogAvailable,
    activeProvider,
    voiceOptions,
    selectedVoiceId,
    selectVoicePreset,
    voiceEngineLabel,
    activeWordTimings,
    stepWordTimingsMap,
    clipCached,
    isSynthesizingVoice,
    stopAudioPlayback,
    attachCurrentAudioToRecorder,
  } = useTeachingVoicePlayback({
    lessonKey: playerSessionKey,
    steps: rawSteps,
    activeStepIdx,
    currentStepMs: currentAudioMs,
    isPlaying,
    speed,
    voiceEnabled,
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
    foleyRef.current?.detachExternalContext();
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
    const foley = foleyRef.current;
    const rootEl = playerRootRef.current;
    return () => {
      stopAudioPlayback();
      closeRecordAudioContext();
      foley?.dispose();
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
    foleyRef.current?.silence();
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

    const frame = renderTeachingBoardCanvas(ctx, width, height, {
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
    });
    if (isPlaying) {
      foleyRef.current?.update(frame.activeTip, frame.isActivelyWriting, markerSfxEnabled, performance.now());
    } else {
      foleyRef.current?.silence();
    }
  }, [steps, activeStepIdx, stepProgress, currentAudioMs, activeWordTimings, cursorStyle, isPlaying, markerSfxEnabled, userStrokes, activeStroke, pan, zoom, isNightMode, containerSize]);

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

  useEffect(() => {
    lastCamKeyRef.current = '';
    manualCamLockRef.current = false;
    const timer = window.setTimeout(() => focusStepCamera(activeStepIdx, true), 40);
    return () => window.clearTimeout(timer);
  }, [outlineOpen, subtitlesVisible, askBarOpen, isFullview, activeStepIdx, focusStepCamera]);

  useEffect(() => {
    if (!isPlaying || !autoCamera || manualCamLockRef.current) return;
    const cStep = compiled.steps[activeStepIdx];
    if (!cStep) return;
    const localMs = stepProgress * cStep.durationMs;
    const sample = sampleChoreographyAtTime(compiled, cStep.startMs + localMs);
    const focusRect = computeElementFocusRect(
      cStep.zoneRect,
      cStep.step,
      stepProgress,
      sample.activeAction?.elementId
    );
    const key = getCameraFocusKey(activeStepIdx, focusRect);
    if (key === lastCamKeyRef.current) return;
    lastCamKeyRef.current = key;
    animateCameraTo(focusRect, 950);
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

  const handleToggleRecording = () => {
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
        if (markerSfxEnabled) {
          foleyRef.current?.attachExternalContext(audioCtx, dest);
        }
        tracks.push(...dest.stream.getAudioTracks());
      } catch {}
    }

    const combinedStream = new MediaStream(tracks);
    const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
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
      const videoBlob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(videoBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(title || 'lesson').replace(/[^a-zA-Z0-9_-]/g, '_')}_studio.webm`;
      a.click();
      URL.revokeObjectURL(url);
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

  const handleExportPdf = async () => {
    const cleanLesson = buildSerializableLesson();
    if (!cleanLesson || !cleanLesson.steps?.length || isExportingPdf) return;
    setLocalError(null);
    onError?.(null);
    setIsExportingPdf(true);
    try {
      const sceneImages = renderLessonSceneSnapshots(cleanLesson);
      const blob = await api.exportWhiteboardPdf({
        title: cleanLesson.title || title,
        lesson: cleanLesson,
        sceneImages,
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
    if (markerSfxEnabled) foleyRef.current?.unlock();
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
    if (markerSfxEnabled) foleyRef.current?.unlock();
    setIsPlaying(true);
  };

  const selectStep = (idx: number) => {
    stopAudioPlayback();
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
        backgroundColor: CHROME_BG,
        color: '#F4F4F5',
        outline: 'none',
      }}
      data-document-id={dataId}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '8px 14px', backgroundColor: CHROME_BAR_BG, borderBottom: `1px solid ${CHROME_DIVIDER}` }}>
        {headerLeft || (
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#F4F4F5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '340px' }}>
            {effectiveLesson?.title || title}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
          {(
            [
              ['pan', Hand, 'Pan Canvas'],
              ['pen', PenTool, 'Annotate with Pen'],
              ['highlighter', Highlighter, 'Highlight'],
              ['eraser', Eraser, 'Erase Annotations'],
            ] as const
          ).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              title={label}
              style={chromeBtnStyle(tool === id ? 'active-primary' : 'idle')}
            >
              <Icon size={13} />
            </button>
          ))}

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
                border: penColorIdx === i ? '2px solid #FFFFFF' : '1px solid #52525B',
                cursor: 'pointer',
                marginLeft: '2px',
              }}
            />
          ))}

          <button type="button" onClick={() => setUserStrokes([])} title="Clear annotations" style={{ ...chromeBtnStyle('idle'), color: '#A1A1AA', padding: '5px 7px', marginLeft: '4px' }}>
            <Trash2 size={13} />
          </button>
          <button type="button" onClick={() => { manualCamLockRef.current = true; setZoom((z) => Math.min(2, z + 0.1)); }} title="Zoom In" style={{ ...chromeBtnStyle('idle'), color: '#A1A1AA', padding: '5px 7px' }}>
            <ZoomIn size={13} />
          </button>
          <button type="button" onClick={() => { manualCamLockRef.current = true; setZoom((z) => Math.max(0.2, z - 0.1)); }} title="Zoom Out" style={{ ...chromeBtnStyle('idle'), color: '#A1A1AA', padding: '5px 7px' }}>
            <ZoomOut size={13} />
          </button>
          <button type="button" onClick={() => { manualCamLockRef.current = false; lastCamKeyRef.current = ''; focusStepCamera(activeStepIdx, true); }} title="Recenter Active Zone" style={{ ...chromeBtnStyle('idle'), color: '#A1A1AA', padding: '5px 7px' }}>
            <RotateCcw size={13} />
          </button>
          {steps.length >= 1 && (
            <button type="button" onClick={() => { manualCamLockRef.current = true; focusBoardOverview(560); }} title="Fit Full Whiteboard Overview" style={{ ...chromeBtnStyle('idle'), color: '#A1A1AA', padding: '5px 7px' }}>
              <Scan size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullview}
            title={isFullview ? 'Exit Fullview (Esc / F)' : 'Expand Whiteboard to Fullview (F)'}
            style={{ ...chromeBtnStyle(isFullview ? 'active-primary' : 'idle'), fontSize: '10.5px' }}
          >
            {isFullview ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span>{isFullview ? 'Exit Fullview' : 'Fullview'}</span>
          </button>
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
            style={{ ...chromeBtnStyle(autoCamera ? 'active-soft' : 'idle'), fontSize: '10.5px' }}
          >
            {autoCamera ? 'Cam: Auto' : 'Cam: Fixed'}
          </button>
          <button
            type="button"
            onClick={() => setCursorStyle((c) => (c === 'hand_marker' ? 'stylus' : 'hand_marker'))}
            title={cursorStyle === 'hand_marker' ? 'Cursor: Vector Pencil (click for Pen Nib)' : 'Cursor: Fine Pen Nib (click for Vector Pencil)'}
            style={{ ...chromeBtnStyle(cursorStyle === 'hand_marker' ? 'active-soft' : 'idle'), fontSize: '10.5px' }}
          >
            {cursorStyle === 'hand_marker' ? 'Pencil' : 'Pen'}
          </button>
          <button type="button" onClick={() => setSubtitlesVisible((s) => !s)} title="Toggle Word-Synced Subtitles" style={{ ...chromeBtnStyle(subtitlesVisible ? 'active-soft' : 'idle'), padding: '5px 7px' }}>
            <Captions size={13} />
          </button>
          <button type="button" onClick={() => setOutlineOpen((o) => !o)} title="Toggle Lesson Script Drawer" style={{ ...chromeBtnStyle(outlineOpen ? 'active-soft' : 'idle'), padding: '5px 7px' }}>
            <PanelRight size={13} />
          </button>
          <button type="button" onClick={() => setIsNightMode((n) => !n)} title="Toggle Paper Ink / Chalkboard" style={{ ...chromeBtnStyle('idle'), color: '#FBBF24', padding: '5px 7px' }}>
            {isNightMode ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button
            type="button"
            disabled={!effectiveLesson || !effectiveLesson.steps?.length || isSavingLesson}
            onClick={() => void handleSaveLesson()}
            title={isLessonSaved ? 'Saved to your Whiteboards library (click to update)' : 'Save whiteboard so you can revisit without regenerating'}
            style={{
              ...chromeBtnStyle(isLessonSaved ? 'active-soft' : 'idle', !effectiveLesson || !effectiveLesson.steps?.length),
              padding: '5px 9px',
              cursor: !effectiveLesson || !effectiveLesson.steps?.length ? 'not-allowed' : isSavingLesson ? 'wait' : 'pointer',
            }}
          >
            {isSavingLesson ? <Loader2 size={12} className="animate-spin" /> : isLessonSaved ? <BookmarkCheck size={13} color="#10B981" /> : <Bookmark size={13} />}
            <span>{isSavingLesson ? 'Saving...' : isLessonSaved ? 'Saved' : 'Save'}</span>
          </button>
          <button
            type="button"
            disabled={!effectiveLesson || !effectiveLesson.steps?.length || isExportingPdf}
            onClick={() => void handleExportPdf()}
            title="Generate & View Readable Whiteboard Study PDF"
            style={{
              ...chromeBtnStyle('idle', !effectiveLesson || !effectiveLesson.steps?.length),
              padding: '5px 9px',
              cursor: !effectiveLesson || !effectiveLesson.steps?.length ? 'not-allowed' : isExportingPdf ? 'wait' : 'pointer',
            }}
          >
            {isExportingPdf ? <Loader2 size={12} className="animate-spin" /> : <FileText size={13} />}
            <span>{isExportingPdf ? 'Building PDF...' : 'PDF'}</span>
          </button>
          {!askBarOpen && qaBookmark && activeStepIdx >= baseSteps.length && (
            <button
              type="button"
              onClick={handleResumeFromBookmark}
              title="Return right to the paused timestamp in your lesson"
              style={{ ...chromeBtnStyle('active-soft'), padding: '5px 9px' }}
            >
              <CornerUpLeft size={12} />
              <span>Back to Slide {qaBookmark.stepIdx + 1}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAskBarOpen((prev) => {
                const next = !prev;
                if (next) window.requestAnimationFrame(() => askInputRef.current?.focus());
                return next;
              });
            }}
            title="Toggle Live Ask Teacher Q&A Bar"
            style={{
              ...chromeBtnStyle(askBarOpen ? 'active-primary' : isQaStreaming ? 'active-soft' : 'idle'),
              padding: '5px 9px',
            }}
          >
            <MessageSquare size={13} />
            <span>{isQaStreaming ? 'Streaming Q&A...' : 'Ask Teacher'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleRecording}
            title={isRecording ? 'Stop & save 60fps WebM studio video (with narration audio)' : 'Record 60fps Studio Canvas + Narration Audio to WebM'}
            style={{
              ...chromeBtnStyle('idle'),
              backgroundColor: isRecording ? '#DC2626' : CHROME_BTN_BG,
              borderColor: isRecording ? '#EF4444' : CHROME_BTN_BORDER,
              color: '#FFFFFF',
              padding: '5px 9px',
            }}
          >
            {isRecording ? <Square size={12} /> : <Video size={13} />}
            <span>{isRecording ? `Stop (${formatDurationClock(recElapsedSec * 1000)})` : 'Export WebM'}</span>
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
          {!effectiveLesson ? (
            emptyState || null
          ) : (
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ width: '100%', height: '100%', display: 'block', cursor: tool === 'pan' ? 'grab' : 'crosshair', touchAction: 'none' }}
            />
          )}
        </div>

        {effectiveLesson && outlineOpen && (
          <div style={{ width: '296px', backgroundColor: CHROME_BAR_BG, borderLeft: `1px solid ${CHROME_DIVIDER}`, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '10px 12px', borderBottom: `1px solid ${CHROME_DIVIDER}`, fontSize: '11px', fontWeight: 700, color: '#F4F4F5', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
              <span>{effectiveLesson.estimatedMinutes || 5} min • {effectiveLesson.sourceMode || 'AI'}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {isSynthesizingVoice && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '2px 6px', borderRadius: '99px', backgroundColor: '#27272A', color: '#E4E4E7', border: '1px solid #3F3F46', fontSize: '10px' }}>
                    <Loader2 size={10} className="animate-spin" /> Synthesizing
                  </span>
                )}
                {!isSynthesizingVoice && clipCached && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '2px 6px', borderRadius: '99px', backgroundColor: '#1C1C22', color: '#4ADE80', border: '1px solid #27272A', fontSize: '10px' }}>
                    <Database size={10} /> Cached
                  </span>
                )}
                <span style={{ color: '#D4D4D8' }}>{voiceEngineLabel}</span>
              </div>
            </div>

            {effectiveLesson.concreteExample && (
              <div style={{ padding: '6px 12px', borderBottom: `1px solid ${CHROME_DIVIDER}`, fontSize: '11px', color: '#FDE68A', backgroundColor: 'rgba(245, 158, 11, 0.08)' }}>
                Trace: <code style={{ fontFamily: 'monospace' }}>{effectiveLesson.concreteExample}</code>
              </div>
            )}

            <div style={{ flex: 1, overflowY: 'auto', padding: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {steps.map((s, idx) => {
                const active = idx === activeStepIdx;
                return (
                  <button
                    key={`${idx}-${s.heading}`}
                    type="button"
                    onClick={() => selectStep(idx)}
                    style={{
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: '7px',
                      backgroundColor: active ? '#27272A' : '#18181D',
                      border: active ? '1px solid #71717A' : `1px solid ${CHROME_DIVIDER}`,
                      color: '#F4F4F5',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 700, color: active ? '#FFFFFF' : '#E4E4E7', marginBottom: '4px' }}>
                      {s.heading}
                    </div>
                    <div style={{ fontSize: '11px', color: '#A1A1AA', lineHeight: 1.45 }}>
                      {s.narration}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {effectiveLesson && subtitlesVisible && subtitleWindow.words.length > 0 && (
        <div
          style={{
            padding: '5px 14px',
            backgroundColor: isNightMode ? CHROME_BAR_BG : '#F7F6F5',
            borderTop: isNightMode ? `1px solid ${CHROME_DIVIDER}` : '1px solid #E3E1DE',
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
                    ? (isNightMode ? '#FFFFFF' : '#000000')
                    : isCue
                      ? (isNightMode ? '#FBBF24' : '#92400E')
                      : (isNightMode ? '#A1A1AA' : '#4B5563'),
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
            padding: '7px 14px',
            backgroundColor: CHROME_BAR_BG,
            borderTop: `1px solid ${CHROME_DIVIDER}`,
          }}
        >
          <MessageSquare size={14} color="#A1A1AA" style={{ flexShrink: 0 }} />
          <input
            ref={askInputRef}
            type="text"
            value={askInput}
            onChange={(e) => setAskInput(e.target.value)}
            placeholder="Ask a live question — teacher draws & explains it on the whiteboard right away..."
            aria-label="Ask live whiteboard question"
            style={{
              flex: 1,
              minWidth: '220px',
              backgroundColor: CHROME_BTN_BG,
              border: `1px solid ${CHROME_BTN_BORDER}`,
              borderRadius: '6px',
              padding: '6px 10px',
              fontSize: '12px',
              color: '#F4F4F5',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={!askInput.trim() || isQaStreaming}
            style={{
              ...chromeBtnStyle('active-primary', !askInput.trim() || isQaStreaming),
              padding: '6px 12px',
            }}
          >
            {isQaStreaming ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
            <span>{isQaStreaming ? 'Explaining Live...' : 'Ask Live'}</span>
          </button>
          {isQaStreaming && (
            <button
              type="button"
              onClick={cancelStream}
              style={{
                ...chromeBtnStyle('idle'),
                backgroundColor: '#DC2626',
                borderColor: '#EF4444',
                color: '#FFFFFF',
                padding: '6px 10px',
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
              style={{ ...chromeBtnStyle('active-soft'), padding: '6px 10px' }}
            >
              <CornerUpLeft size={12} />
              <span>Back to Slide {qaBookmark.stepIdx + 1}</span>
            </button>
          )}
        </form>
      )}

      {effectiveLesson && activeStep && (
        <div style={{ padding: '8px 14px', backgroundColor: CHROME_BAR_BG, borderTop: `1px solid ${CHROME_DIVIDER}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => selectStep(Math.max(0, activeStepIdx - 1))}
              style={{ ...chromeBtnStyle('idle', activeStepIdx === 0), padding: '6px 8px', opacity: activeStepIdx === 0 ? 0.45 : 1 }}
            >
              <SkipBack size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !isPlaying;
                if (next && markerSfxEnabled) foleyRef.current?.unlock();
                else foleyRef.current?.silence();
                setIsPlaying(next);
              }}
              style={{ ...chromeBtnStyle('active-primary'), padding: '6px 14px', fontSize: '12px', gap: '5px' }}
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              disabled={activeStepIdx >= steps.length - 1}
              onClick={() => selectStep(Math.min(steps.length - 1, activeStepIdx + 1))}
              style={{ ...chromeBtnStyle('idle', activeStepIdx >= steps.length - 1), padding: '6px 8px', opacity: activeStepIdx >= steps.length - 1 ? 0.45 : 1 }}
            >
              <SkipForward size={14} />
            </button>
          </div>

          <div style={{ flex: 1, minWidth: '220px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', color: '#D4D4D8', marginBottom: '3px' }}>
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Scene {activeStepIdx + 1}/{steps.length}: {activeStep.heading}
                {activeSample.totalActions > 0 && activeSample.activeAction && (
                  <span style={{ color: '#A1A1AA', marginLeft: '8px' }}>
                    • Action {activeSample.actionIndex + 1}/{activeSample.totalActions} ({activeSample.activeAction.label})
                  </span>
                )}
              </span>
              <span style={{ fontFamily: 'monospace', fontSize: '10.5px', color: '#A1A1AA', flexShrink: 0 }}>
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
              style={{ width: '100%', accentColor: '#FFFFFF', height: '5px', cursor: 'pointer', display: 'block' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={toggleStudioVoice}
              title={voiceCatalogAvailable
                ? 'Toggle neural studio narration with word-level alignment and WebM audio export (local Kokoro / ElevenLabs). Off uses browser speech.'
                : 'Try backend Studio Voice (Kokoro / ElevenLabs) with browser speech fallback.'}
              style={{ ...chromeBtnStyle(studioVoiceEnabled ? 'active-soft' : 'idle'), padding: '5px 10px' }}
            >
              <Radio size={12} />
              <span>
                {studioVoiceEnabled
                  ? activeProvider === 'kokoro'
                    ? 'Kokoro Studio On'
                    : 'Studio Voice On'
                  : 'Browser Speech'}
              </span>
            </button>
            {studioVoiceEnabled && voiceOptions.length > 0 && (
              <select
                value={selectedVoiceId}
                onChange={(e) => selectVoicePreset(e.target.value)}
                aria-label="Studio voice preset"
                title="Select local Kokoro neural narrator voice"
                style={{ backgroundColor: CHROME_BTN_BG, border: `1px solid ${CHROME_BTN_BORDER}`, borderRadius: '6px', padding: '5px 8px', fontSize: '11px', color: '#E4E4E7', maxWidth: '175px' }}
              >
                {voiceOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !markerSfxEnabled;
                if (next) foleyRef.current?.unlock();
                else foleyRef.current?.silence();
                setMarkerSfxEnabled(next);
              }}
              title="Toggle subtle dry-erase marker & felt eraser sound texture"
              style={{ ...chromeBtnStyle(markerSfxEnabled ? 'active-soft' : 'idle'), color: markerSfxEnabled ? '#FFFFFF' : '#71717A' }}
            >
              <span>{markerSfxEnabled ? 'Pen SFX On' : 'SFX Off'}</span>
            </button>
            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              style={{ ...chromeBtnStyle(voiceEnabled ? 'active-soft' : 'idle'), color: voiceEnabled ? '#FFFFFF' : '#A1A1AA', padding: '5px 10px' }}
            >
              {voiceEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>{voiceEnabled ? 'Voice On' : 'Muted'}</span>
            </button>
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Playback speed"
              style={{ backgroundColor: CHROME_BTN_BG, border: `1px solid ${CHROME_BTN_BORDER}`, borderRadius: '6px', padding: '5px 8px', fontSize: '11px', color: '#E4E4E7' }}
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
