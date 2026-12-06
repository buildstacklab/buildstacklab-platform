import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Sparkles,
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
  Loader2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Captions,
  Database,
  Radio,
  PanelRight,
} from 'lucide-react';
import api, {
  TeachingBoardLessonDto,
  TeachingBoardStepDto,
  VoiceWordTimingDto,
} from '../../services/api';
import {
  STUDIO_SLIDE_HEIGHT,
  STUDIO_SLIDE_WIDTH,
  TeachingStroke,
  TeachingTool,
  computeActiveWordState,
  renderTeachingBoardCanvas,
} from '../../utils/teachingWhiteboard';

interface TeachingWhiteboardProps {
  documentId: string;
  documentTitle: string;
  extractedText: string;
}

interface CachedAlignedClip {
  url: string;
  words: VoiceWordTimingDto[];
  durationMs: number;
  cached: boolean;
}

const NIGHT_PEN_COLORS = ['#F8FAFC', '#60A5FA', '#4ADE80', '#FBBF24', '#F87171'];
const LIGHT_PEN_COLORS = ['#0F172A', '#2563EB', '#16A34A', '#D97706', '#DC2626'];

function decodeBase64ToObjectUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/mpeg' }));
}

/**
 * Isolated DeepLearning.AI Studio-mode Video Whiteboard & Aligned Voice Player for PDF lessons.
 * Leaves ProblemWhiteboard / Common Whiteboard completely untouched.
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

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [stepProgress, setStepProgress] = useState(1);
  const [currentAudioMs, setCurrentAudioMs] = useState<number | undefined>(undefined);
  const [activeWordTimings, setActiveWordTimings] = useState<VoiceWordTimingDto[]>([]);
  const [clipCached, setClipCached] = useState(false);

  const [speed, setSpeed] = useState(1);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [hdVoiceEnabled, setHdVoiceEnabled] = useState(false);
  const [subtitlesVisible, setSubtitlesVisible] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState<'Browser Speech' | 'ElevenLabs HD' | 'Silent'>('Browser Speech');
  const [isNightMode, setIsNightMode] = useState(false);

  const [tool, setTool] = useState<TeachingTool>('pan');
  const [penColorIdx, setPenColorIdx] = useState(1);
  const [userStrokes, setUserStrokes] = useState<TeachingStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<TeachingStroke | null>(null);
  const [pan, setPan] = useState({ x: 24, y: 12 });
  const [zoom, setZoom] = useState(0.84);
  const [isRecording, setIsRecording] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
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

  const steps: TeachingBoardStepDto[] = useMemo(() => lesson?.steps ?? [], [lesson]);
  const activeStep = steps[activeStepIdx] || null;
  const activePalette = isNightMode ? NIGHT_PEN_COLORS : LIGHT_PEN_COLORS;
  const activePenColor = activePalette[penColorIdx % activePalette.length];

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
  }, []);

  const clearCachedAudio = useCallback(() => {
    alignedClipCacheRef.current.forEach((clip) => URL.revokeObjectURL(clip.url));
    alignedClipCacheRef.current.clear();
  }, []);

  const closeRecordAudioContext = useCallback(() => {
    recordAudioDestRef.current = null;
    if (recordAudioCtxRef.current) {
      void recordAudioCtxRef.current.close().catch(() => {});
      recordAudioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      clearCachedAudio();
      closeRecordAudioContext();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [stopAudioPlayback, clearCachedAudio, closeRecordAudioContext]);

  /** Centers single 16:9 Studio slide cleanly inside the canvas container. */
  const focusStepCamera = useCallback(() => {
    const wrap = containerRef.current;
    const cw = wrap ? wrap.clientWidth : 960;
    const ch = wrap ? wrap.clientHeight : 600;
    const fitW = (cw - 32) / STUDIO_SLIDE_WIDTH;
    const fitH = (ch - 28) / STUDIO_SLIDE_HEIGHT;
    const fittedZoom = Math.min(1.05, Math.max(0.42, Math.min(fitW, fitH)));
    setZoom(fittedZoom);
    setPan({
      x: Math.max(8, (cw - STUDIO_SLIDE_WIDTH * fittedZoom) / 2),
      y: Math.max(4, (ch - STUDIO_SLIDE_HEIGHT * fittedZoom) / 2 - 8),
    });
  }, []);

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

    renderTeachingBoardCanvas(ctx, width, height, {
      steps,
      activeStepIndex: activeStepIdx,
      stepProgress,
      currentMs: currentAudioMs,
      wordTimings: activeWordTimings,
      studioFrame: true,
      userStrokes,
      activeUserStroke: activeStroke,
      pan,
      zoom,
      isNightMode,
    });
  }, [steps, activeStepIdx, stepProgress, currentAudioMs, activeWordTimings, userStrokes, activeStroke, pan, zoom, isNightMode]);

  useEffect(() => {
    const onResize = () => focusStepCamera();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [focusStepCamera]);

  useEffect(() => {
    const timer = window.setTimeout(focusStepCamera, 30);
    return () => window.clearTimeout(timer);
  }, [outlineOpen, focusStepCamera]);

  /** Fetches on-demand HD audio + word alignment ONLY for the active slide (zero speculative prefetch). */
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

    // Compatibility fallback if legacy /voice returns raw MP3 without JSON alignment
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
      focusStepCamera();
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

          // Route audio through recording destination node when WebM recording is active
          if (recordAudioCtxRef.current && recordAudioDestRef.current && !routedAudioElsRef.current.has(audio)) {
            try {
              if (recordAudioCtxRef.current.state === 'suspended') {
                await recordAudioCtxRef.current.resume();
              }
              routedAudioElsRef.current.add(audio);
              const src = recordAudioCtxRef.current.createMediaElementSource(audio);
              src.connect(recordAudioDestRef.current);
              src.connect(recordAudioCtxRef.current.destination);
            } catch {
              // Fallback safely if browser blocks Web Audio routing
            }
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
          } catch {
            // Fall through cleanly to free browser speech if autoplay blocked
          }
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
  }, [
    isPlaying,
    activeStepIdx,
    steps,
    speed,
    voiceEnabled,
    hdVoiceEnabled,
    fetchStepAlignedClip,
    focusStepCamera,
    stopAudioPlayback,
  ]);

  const handleGenerateLesson = async () => {
    const bodyText = extractedText?.trim() || `Explain key concepts from ${documentTitle}`;
    stopAudioPlayback();
    clearCachedAudio();
    setIsPlaying(false);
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
    setActiveStepIdx(0);
    setStepProgress(0.02);
    setActiveWordTimings([]);
    setUserStrokes([]);
    focusStepCamera();
    setIsPlaying(true);
  };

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
      setErrorMsg('Browser MediaRecorder capture is not supported in this browser.');
      return;
    }

    recordedChunksRef.current = [];
    const videoStream = canvas.captureStream(30);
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
        tracks.push(...dest.stream.getAudioTracks());
      } catch {
        // Proceed with video-only track if Web Audio initialization is restricted
      }
    }

    const combinedStream = new MediaStream(tracks);
    const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    const recorder = new MediaRecorder(combinedStream, { mimeType: preferredMime });
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const videoBlob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(videoBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(documentTitle || 'lesson').replace(/[^a-zA-Z0-9_-]/g, '_')}_studio.webm`;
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
    focusStepCamera();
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#060B16', color: '#F8FAFC' }} data-document-id={documentId}>
      {/* Top Studio Controls Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '8px 14px', backgroundColor: '#0F172A', borderBottom: '1px solid #1E293B' }}>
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

        {/* Drawing & Studio Tools */}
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
          <button type="button" onClick={() => setZoom((z) => Math.min(2, z + 0.1))} title="Zoom In" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <ZoomIn size={13} />
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.4, z - 0.1))} title="Zoom Out" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <ZoomOut size={13} />
          </button>
          <button type="button" onClick={focusStepCamera} title="Recenter Studio Frame" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 7px', cursor: 'pointer' }}>
            <RotateCcw size={13} />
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
            title={isRecording ? 'Stop & save WebM studio video (with narration audio)' : 'Record Studio Canvas + Narration Audio to WebM'}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: isRecording ? '#DC2626' : '#1E293B', color: '#FFFFFF', border: '1px solid #334155', borderRadius: '5px', padding: '5px 9px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
          >
            {isRecording ? <Square size={12} /> : <Video size={13} />}
            <span>{isRecording ? 'Stop Rec' : 'Export WebM'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: '6px 14px', backgroundColor: '#7F1D1D', color: '#FECACA', fontSize: '12px' }}>
          {errorMsg}
        </div>
      )}

      {/* Main Studio Stage + Synced Scene Script */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        <div ref={containerRef} style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          {!lesson ? (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '24px', textAlign: 'center', background: isNightMode ? 'radial-gradient(circle at top, #172554 0%, #060B16 72%)' : 'radial-gradient(circle at top, #FFFFFF 0%, #EEF2F6 80%)' }}>
              <Sparkles size={38} color={isNightMode ? '#60A5FA' : '#2563EB'} />
              <div style={{ fontSize: '19px', fontWeight: 700, color: isNightMode ? '#F8FAFC' : '#0F172A' }}>Intuition-First Tablet Whiteboard</div>
              <div style={{ fontSize: '13px', color: isNightMode ? '#94A3B8' : '#475569', maxWidth: '520px', lineHeight: 1.55 }}>
                Turns <strong>{documentTitle}</strong> into an interactive Andrew Ng-style lesson: single-stroke human writing, live plots, node networks, and word-synced ink gestures on open paper. Free browser speech by default; opt into ElevenLabs HD anytime.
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
          ) : (
            <>
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ width: '100%', height: '100%', display: 'block', cursor: tool === 'pan' ? 'grab' : 'crosshair', touchAction: 'none' }}
              />

              {/* Floating Live Word-Synced Subtitle Pill */}
              {subtitlesVisible && subtitleWindow.words.length > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    bottom: '14px',
                    transform: 'translateX(-50%)',
                    maxWidth: '84%',
                    padding: '7px 15px',
                    borderRadius: '10px',
                    backgroundColor: isNightMode ? 'rgba(6, 11, 22, 0.86)' : 'rgba(255, 255, 255, 0.94)',
                    border: isNightMode ? '1px solid rgba(96, 165, 250, 0.35)' : '1px solid rgba(148, 163, 184, 0.45)',
                    backdropFilter: 'blur(6px)',
                    textAlign: 'center',
                    fontSize: '14px',
                    lineHeight: 1.45,
                    pointerEvents: 'none',
                    boxShadow: isNightMode ? '0 8px 24px rgba(0, 0, 0, 0.45)' : '0 6px 20px rgba(15, 23, 42, 0.12)',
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
            </>
          )}
        </div>

        {/* Right Scene Script & Quota Telemetry Panel */}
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

      {/* Bottom Video Studio Transport Controls */}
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
              onClick={() => setIsPlaying((p) => !p)}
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

          <div style={{ flex: 1, minWidth: '180px' }}>
            <div style={{ fontSize: '11px', color: '#CBD5E1', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Scene {activeStepIdx + 1}/{steps.length}: {activeStep.heading}
            </div>
            <div style={{ height: '5px', backgroundColor: '#1E293B', borderRadius: '99px', overflow: 'hidden' }}>
              <div style={{ width: `${Math.round(stepProgress * 100)}%`, height: '100%', backgroundColor: '#3B82F6', transition: 'width 80ms linear' }} />
            </div>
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

export default TeachingWhiteboard;
