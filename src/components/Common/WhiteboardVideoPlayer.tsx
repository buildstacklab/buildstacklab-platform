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
  Radio,
  PanelRight,
  Maximize2,
} from 'lucide-react';
import api, {
  TeachingBoardLessonDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../../services/api';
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
import { ensureWhiteboardHandSprites } from '../../utils/whiteboardHandSprites';
import { MarkerAudioFoley } from '../../utils/markerAudioFoley';

interface WhiteboardVideoPlayerProps {
  lesson: TeachingBoardLessonDto | null;
  title: string;
  dataId?: string;
  headerLeft?: React.ReactNode;
  emptyState?: React.ReactNode;
  errorMsg?: string | null;
  defaultOutlineOpen?: boolean;
  autoPlayOnLessonChange?: boolean;
  onError?: (msg: string | null) => void;
}

interface CachedAlignedClip {
  url: string;
  words: VoiceWordTimingDto[];
  durationMs: number;
  cached: boolean;
}

const NIGHT_PEN_COLORS = ['#F8FAFC', '#60A5FA', '#4ADE80', '#FBBF24', '#F87171'];
const LIGHT_PEN_COLORS = ['#0F172A', '#2563EB', '#16A34A', '#D97706', '#DC2626'];

function formatDurationClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function decodeBase64ToObjectUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/mpeg' }));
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
  onError,
}) => {
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [stepProgress, setStepProgress] = useState(1);
  const [currentAudioMs, setCurrentAudioMs] = useState<number | undefined>(undefined);
  const [activeWordTimings, setActiveWordTimings] = useState<VoiceWordTimingDto[]>([]);
  const [clipCached, setClipCached] = useState(false);

  const [speed, setSpeed] = useState(1);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [markerSfxEnabled, setMarkerSfxEnabled] = useState(true);
  const [hdVoiceEnabled, setHdVoiceEnabled] = useState(false);
  const [subtitlesVisible, setSubtitlesVisible] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(defaultOutlineOpen);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState<'Browser Speech' | 'ElevenLabs HD' | 'Silent'>('Browser Speech');
  const [isNightMode, setIsNightMode] = useState(false);
  const [cursorStyle, setCursorStyle] = useState<BoardCursorStyle>('hand_marker');
  const [autoCamera, setAutoCamera] = useState(true);
  const [handSpriteRev, setHandSpriteRev] = useState(0);

  const [tool, setTool] = useState<TeachingTool>('pan');
  const [penColorIdx, setPenColorIdx] = useState(1);
  const [userStrokes, setUserStrokes] = useState<TeachingStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<TeachingStroke | null>(null);
  const [pan, setPan] = useState({ x: 24, y: 12 });
  const [zoom, setZoom] = useState(0.84);
  const [isRecording, setIsRecording] = useState(false);
  const [recElapsedSec, setRecElapsedSec] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<BoardCamera>({ pan: { x: 24, y: 12 }, zoom: 0.84 });
  const cameraRafRef = useRef<number | null>(null);
  const manualCamLockRef = useRef(false);
  const lastCamKeyRef = useRef('');
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const routedAudioElsRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());
  const alignedClipCacheRef = useRef<Map<number, CachedAlignedClip>>(new Map());
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordAudioCtxRef = useRef<AudioContext | null>(null);
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const foleyRef = useRef<MarkerAudioFoley | null>(null);
  if (!foleyRef.current) {
    foleyRef.current = new MarkerAudioFoley();
  }

  const compiled = useMemo(() => compileLessonChoreography(lesson), [lesson]);
  const steps: TeachingBoardStepDto[] = useMemo(
    () => (compiled.steps.length > 0 ? compiled.steps.map((cs) => cs.step) : lesson?.steps ?? []),
    [compiled, lesson]
  );
  const activeStep = steps[activeStepIdx] || null;
  const compiledActiveStep = compiled.steps[activeStepIdx];
  const globalCurrentMs = useMemo(() => {
    if (!compiledActiveStep) return 0;
    const local = typeof currentAudioMs === 'number' ? currentAudioMs : stepProgress * compiledActiveStep.durationMs;
    return compiledActiveStep.startMs + Math.max(0, Math.min(compiledActiveStep.durationMs, local));
  }, [compiledActiveStep, currentAudioMs, stepProgress]);
  const activeSample = useMemo(
    () => sampleChoreographyAtTime(compiled, globalCurrentMs),
    [compiled, globalCurrentMs]
  );
  const activePalette = isNightMode ? NIGHT_PEN_COLORS : LIGHT_PEN_COLORS;
  const activePenColor = activePalette[penColorIdx % activePalette.length];
  const errorMsg = externalError ?? localError;

  const stopAudioPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (utteranceRef.current) {
      utteranceRef.current.onend = null;
      utteranceRef.current.onerror = null;
      utteranceRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    foleyRef.current?.silence();
  }, []);

  const clearCachedAudio = useCallback(() => {
    alignedClipCacheRef.current.forEach((clip) => URL.revokeObjectURL(clip.url));
    alignedClipCacheRef.current.clear();
  }, []);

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

  useEffect(() => ensureWhiteboardHandSprites(() => setHandSpriteRev((v) => v + 1)), []);

  useEffect(() => {
    const foley = foleyRef.current;
    return () => {
      stopAudioPlayback();
      clearCachedAudio();
      closeRecordAudioContext();
      foley?.dispose();
      if (cameraRafRef.current !== null) {
        cancelAnimationFrame(cameraRafRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [stopAudioPlayback, clearCachedAudio, closeRecordAudioContext]);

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
    const total = Math.max(1, totalOverride ?? steps.length);
    animateCameraTo(getBoardZoneRect(stepIndex, total), animate ? 480 : 0);
  }, [activeStepIdx, steps.length, animateCameraTo]);

  const focusBoardOverview = useCallback((durationMs = 560) => {
    animateCameraTo(getBoardOverviewRect(Math.max(1, steps.length)), durationMs);
  }, [steps.length, animateCameraTo]);

  // Reset cleanly whenever a new lesson object loads
  useEffect(() => {
    stopAudioPlayback();
    clearCachedAudio();
    setActiveStepIdx(0);
    setStepProgress(lesson ? 0.02 : 1);
    setCurrentAudioMs(undefined);
    setActiveWordTimings([]);
    setUserStrokes([]);
    if (lesson?.steps?.length) {
      focusStepCamera(0, false, lesson.steps.length);
      setIsPlaying(autoPlayOnLessonChange);
    } else {
      setIsPlaying(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);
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
  }, [steps, activeStepIdx, stepProgress, currentAudioMs, activeWordTimings, cursorStyle, handSpriteRev, isPlaying, markerSfxEnabled, userStrokes, activeStroke, pan, zoom, isNightMode]);

  useEffect(() => {
    const onResize = () => focusStepCamera(activeStepIdx, false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [focusStepCamera, activeStepIdx]);

  useEffect(() => {
    lastCamKeyRef.current = '';
    manualCamLockRef.current = false;
    const timer = window.setTimeout(() => focusStepCamera(activeStepIdx, true), 30);
    return () => window.clearTimeout(timer);
  }, [outlineOpen, activeStepIdx, focusStepCamera]);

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
    animateCameraTo(focusRect, 720);
  }, [isPlaying, autoCamera, activeStepIdx, stepProgress, compiled, animateCameraTo]);

  const fetchStepAlignedClip = useCallback(async (idx: number, narration: string): Promise<CachedAlignedClip | null> => {
    const memHit = alignedClipCacheRef.current.get(idx);
    if (memHit) return { ...memHit, cached: true };

    const aligned = await api.synthesizeAlignedTeachingVoice({ text: narration });
    if (aligned && aligned.audioBase64) {
      const clip: CachedAlignedClip = {
        url: decodeBase64ToObjectUrl(aligned.audioBase64, aligned.mimeType || 'audio/mpeg'),
        words: aligned.words || [],
        durationMs: aligned.durationMs || 35000,
        cached: Boolean(aligned.cached),
      };
      alignedClipCacheRef.current.set(idx, clip);
      return clip;
    }

    const blob = await api.synthesizeTeachingVoice({ text: narration });
    if (blob && blob.size >= 128) {
      const clip: CachedAlignedClip = {
        url: URL.createObjectURL(blob),
        words: [],
        durationMs: 35000,
        cached: false,
      };
      alignedClipCacheRef.current.set(idx, clip);
      return clip;
    }
    return null;
  }, []);

  useEffect(() => {
    if (!isPlaying || steps.length === 0) {
      stopAudioPlayback();
      return;
    }

    let cancelled = false;
    const current = steps[activeStepIdx];
    if (!current) return;

    const advanceToNext = () => {
      if (cancelled) return;
      if (activeStepIdx + 1 < steps.length) {
        setActiveStepIdx((i) => i + 1);
      } else {
        setStepProgress(1);
        setIsPlaying(false);
        if (steps.length > 1) {
          focusBoardOverview(850);
        }
      }
    };

    const runTimedAnimation = (durationMs: number, usingSpeech: boolean) => {
      const startTs = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTs;
        const p = Math.max(0.02, Math.min(1, elapsed / durationMs));
        setCurrentAudioMs(elapsed);
        setStepProgress(p);
        if (p < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else if (!usingSpeech) {
          advanceToNext();
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    };

    const startStepPlayback = async () => {
      setStepProgress(0.02);
      setCurrentAudioMs(0);
      setActiveWordTimings([]);
      setClipCached(false);
      const baseMs = Math.max(7500, (current.durationSec || 35) * 1000) / speed;

      if (!voiceEnabled || !current.narration) {
        setVoiceEngineLabel('Silent');
        runTimedAnimation(baseMs, false);
        return;
      }

      if (hdVoiceEnabled) {
        const clip = await fetchStepAlignedClip(activeStepIdx, current.narration);
        if (cancelled) return;

        if (clip) {
          setVoiceEngineLabel('ElevenLabs HD');
          setClipCached(clip.cached);
          setActiveWordTimings(clip.words);

          const audio = new Audio(clip.url);
          audio.playbackRate = speed;
          audioRef.current = audio;

          if (recordAudioCtxRef.current && recordAudioDestRef.current && !routedAudioElsRef.current.has(audio)) {
            try {
              if (recordAudioCtxRef.current.state === 'suspended') {
                await recordAudioCtxRef.current.resume();
              }
              routedAudioElsRef.current.add(audio);
              const src = recordAudioCtxRef.current.createMediaElementSource(audio);
              src.connect(recordAudioDestRef.current);
              src.connect(recordAudioCtxRef.current.destination);
            } catch {}
          }

          const tickAudio = () => {
            if (cancelled) return;
            const ms = audio.currentTime * 1000;
            const totalMs = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : clip.durationMs;
            setCurrentAudioMs(ms);
            setStepProgress(Math.max(0.02, Math.min(1, ms / Math.max(1000, totalMs * 0.94))));
            if (!audio.paused && !audio.ended) {
              rafRef.current = requestAnimationFrame(tickAudio);
            }
          };

          audio.onended = advanceToNext;
          audio.onerror = () => advanceToNext();
          try {
            await audio.play();
            rafRef.current = requestAnimationFrame(tickAudio);
            return;
          } catch {}
        }
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        setVoiceEngineLabel('Browser Speech');
        const utt = new SpeechSynthesisUtterance(current.narration);
        utt.rate = speed;
        utt.onend = advanceToNext;
        utt.onerror = advanceToNext;
        utteranceRef.current = utt;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utt);
        runTimedAnimation(baseMs, true);
      } else {
        setVoiceEngineLabel('Silent');
        runTimedAnimation(baseMs, false);
      }
    };

    void startStepPlayback();

    return () => {
      cancelled = true;
      stopAudioPlayback();
    };
  }, [isPlaying, activeStepIdx, steps, speed, voiceEnabled, hdVoiceEnabled, fetchStepAlignedClip, focusBoardOverview, stopAudioPlayback]);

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
        if (audioRef.current && !routedAudioElsRef.current.has(audioRef.current)) {
          routedAudioElsRef.current.add(audioRef.current);
          const src = audioCtx.createMediaElementSource(audioRef.current);
          src.connect(dest);
          src.connect(audioCtx.destination);
        }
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#060B16', color: '#F8FAFC' }} data-document-id={dataId}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '8px 14px', backgroundColor: '#0F172A', borderBottom: '1px solid #1E293B' }}>
        {headerLeft || (
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#E2E8F0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '340px' }}>
            {lesson?.title || title}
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
              style={{
                backgroundColor: tool === id ? '#2563EB' : '#1E293B',
                color: '#F8FAFC',
                border: '1px solid #334155',
                borderRadius: '5px',
                padding: '5px 8px',
                cursor: 'pointer',
              }}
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
                border: penColorIdx === i ? '2px solid #FFFFFF' : '1px solid #475569',
                cursor: 'pointer',
                marginLeft: '2px',
              }}
            />
          ))}

          <button type="button" onClick={() => setUserStrokes([])} title="Clear annotations" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer', marginLeft: '4px' }}>
            <Trash2 size={13} />
          </button>
          <button type="button" onClick={() => { manualCamLockRef.current = true; setZoom((z) => Math.min(2, z + 0.1)); }} title="Zoom In" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <ZoomIn size={13} />
          </button>
          <button type="button" onClick={() => { manualCamLockRef.current = true; setZoom((z) => Math.max(0.2, z - 0.1)); }} title="Zoom Out" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <ZoomOut size={13} />
          </button>
          <button type="button" onClick={() => { manualCamLockRef.current = false; lastCamKeyRef.current = ''; focusStepCamera(activeStepIdx, true); }} title="Recenter Active Zone" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <RotateCcw size={13} />
          </button>
          {steps.length > 1 && (
            <button type="button" onClick={() => { manualCamLockRef.current = true; focusBoardOverview(560); }} title="Zoom Out to Full Whiteboard Overview" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
              <Maximize2 size={13} />
            </button>
          )}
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
            style={{ backgroundColor: autoCamera ? '#1E3A8A' : '#1E293B', color: autoCamera ? '#93C5FD' : '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
          >
            {autoCamera ? 'Cam: Auto' : 'Cam: Fixed'}
          </button>
          <button
            type="button"
            onClick={() => setCursorStyle((c) => (c === 'hand_marker' ? 'stylus' : 'hand_marker'))}
            title={cursorStyle === 'hand_marker' ? 'Cursor: Human Hand + Marker (click for Stylus)' : 'Cursor: Tablet Stylus (click for Hand + Marker)'}
            style={{ backgroundColor: cursorStyle === 'hand_marker' ? '#1E3A8A' : '#1E293B', color: cursorStyle === 'hand_marker' ? '#93C5FD' : '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
          >
            {cursorStyle === 'hand_marker' ? 'Hand' : 'Stylus'}
          </button>
          <button type="button" onClick={() => setSubtitlesVisible((s) => !s)} title="Toggle Word-Synced Subtitles" style={{ backgroundColor: subtitlesVisible ? '#1E3A8A' : '#1E293B', color: subtitlesVisible ? '#93C5FD' : '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <Captions size={13} />
          </button>
          <button type="button" onClick={() => setOutlineOpen((o) => !o)} title="Toggle Lesson Script Drawer" style={{ backgroundColor: outlineOpen ? '#1E3A8A' : '#1E293B', color: outlineOpen ? '#93C5FD' : '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <PanelRight size={13} />
          </button>
          <button type="button" onClick={() => setIsNightMode((n) => !n)} title="Toggle Paper Ink / Chalkboard" style={{ backgroundColor: '#1E293B', color: '#FBBF24', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            {isNightMode ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button
            type="button"
            onClick={handleToggleRecording}
            title={isRecording ? 'Stop & save 60fps WebM studio video (with narration audio)' : 'Record 60fps Studio Canvas + Narration Audio to WebM'}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: isRecording ? '#DC2626' : '#1E293B', color: '#FFFFFF', border: '1px solid #334155', borderRadius: '5px', padding: '5px 9px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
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
          {!lesson ? (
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

        {lesson && outlineOpen && (
          <div style={{ width: '296px', backgroundColor: '#0B1222', borderLeft: '1px solid #1E293B', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '10px 12px', borderBottom: '1px solid #1E293B', fontSize: '11px', fontWeight: 700, color: '#E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
              <span>{lesson.estimatedMinutes || 5} min • {lesson.sourceMode || 'AI'}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {clipCached && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '2px 6px', borderRadius: '99px', backgroundColor: 'rgba(22, 163, 74, 0.2)', color: '#4ADE80', fontSize: '10px' }}>
                    <Database size={10} /> Cached
                  </span>
                )}
                <span style={{ color: '#60A5FA' }}>{voiceEngineLabel}</span>
              </div>
            </div>

            {lesson.concreteExample && (
              <div style={{ padding: '6px 12px', borderBottom: '1px solid #1E293B', fontSize: '11px', color: '#FDE68A', backgroundColor: 'rgba(245, 158, 11, 0.08)' }}>
                Trace: <code style={{ fontFamily: 'monospace' }}>{lesson.concreteExample}</code>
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
                      backgroundColor: active ? 'rgba(37, 99, 235, 0.2)' : '#111A2E',
                      border: active ? '1px solid #3B82F6' : '1px solid #1E293B',
                      color: '#F8FAFC',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '12px', fontWeight: 700, color: active ? '#93C5FD' : '#E2E8F0', marginBottom: '4px' }}>
                      {s.heading}
                    </div>
                    <div style={{ fontSize: '11px', color: '#94A3B8', lineHeight: 1.45 }}>
                      {s.narration}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {lesson && subtitlesVisible && subtitleWindow.words.length > 0 && (
        <div
          style={{
            padding: '5px 14px',
            backgroundColor: isNightMode ? '#091122' : '#F8FAFC',
            borderTop: isNightMode ? '1px solid #1E293B' : '1px solid #E2E8F0',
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
                    ? (isNightMode ? '#38BDF8' : '#1D4ED8')
                    : isCue
                      ? (isNightMode ? '#FBBF24' : '#B45309')
                      : (isNightMode ? '#E2E8F0' : '#1E293B'),
                  textDecoration: isActiveWord ? 'underline' : 'none',
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      )}

      {lesson && activeStep && (
        <div style={{ padding: '8px 14px', backgroundColor: '#0F172A', borderTop: '1px solid #1E293B', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => selectStep(Math.max(0, activeStepIdx - 1))}
              style={{ backgroundColor: '#1E293B', color: '#F8FAFC', border: '1px solid #334155', borderRadius: '5px', padding: '6px 8px', cursor: 'pointer', opacity: activeStepIdx === 0 ? 0.45 : 1 }}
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
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', backgroundColor: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: '5px', padding: '6px 14px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              disabled={activeStepIdx >= steps.length - 1}
              onClick={() => selectStep(Math.min(steps.length - 1, activeStepIdx + 1))}
              style={{ backgroundColor: '#1E293B', color: '#F8FAFC', border: '1px solid #334155', borderRadius: '5px', padding: '6px 8px', cursor: 'pointer', opacity: activeStepIdx >= steps.length - 1 ? 0.45 : 1 }}
            >
              <SkipForward size={14} />
            </button>
          </div>

          <div style={{ flex: 1, minWidth: '220px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', color: '#CBD5E1', marginBottom: '3px' }}>
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Scene {activeStepIdx + 1}/{steps.length}: {activeStep.heading}
                {activeSample.totalActions > 0 && activeSample.activeAction && (
                  <span style={{ color: '#60A5FA', marginLeft: '8px' }}>
                    • Action {activeSample.actionIndex + 1}/{activeSample.totalActions} ({activeSample.activeAction.label})
                  </span>
                )}
              </span>
              <span style={{ fontFamily: 'monospace', fontSize: '10.5px', color: '#94A3B8', flexShrink: 0 }}>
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
              style={{ width: '100%', accentColor: '#3B82F6', height: '5px', cursor: 'pointer', display: 'block' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setHdVoiceEnabled((h) => !h)}
              title="Opt-in ElevenLabs HD studio narration + word timestamps (cached on disk). Browser voice stays free."
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                backgroundColor: hdVoiceEnabled ? 'rgba(37, 99, 235, 0.25)' : '#1E293B',
                color: hdVoiceEnabled ? '#93C5FD' : '#94A3B8',
                border: hdVoiceEnabled ? '1px solid #3B82F6' : '1px solid #334155',
                borderRadius: '5px',
                padding: '5px 10px',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Radio size={12} />
              <span>{hdVoiceEnabled ? 'HD Voice On' : 'HD Voice Off (Free)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !markerSfxEnabled;
                if (next) foleyRef.current?.unlock();
                else foleyRef.current?.silence();
                setMarkerSfxEnabled(next);
              }}
              title="Toggle subtle dry-erase marker & felt eraser sound texture"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#1E293B', color: markerSfxEnabled ? '#93C5FD' : '#64748B', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', fontSize: '11px', cursor: 'pointer' }}
            >
              <span>{markerSfxEnabled ? 'Pen SFX On' : 'SFX Off'}</span>
            </button>
            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#1E293B', color: voiceEnabled ? '#4ADE80' : '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 10px', fontSize: '11px', cursor: 'pointer' }}
            >
              {voiceEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>{voiceEnabled ? 'Voice On' : 'Muted'}</span>
            </button>
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Playback speed"
              style={{ backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', fontSize: '11px', color: '#E2E8F0' }}
            >
              <option value={0.75}>0.75x</option>
              <option value={1}>1x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
};

export default WhiteboardVideoPlayer;
