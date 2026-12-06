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
} from 'lucide-react';
import api, { TeachingBoardLessonDto, TeachingBoardStepDto } from '../../services/api';
import {
  BOARD_CONTENT_WIDTH,
  STEP_BAND_HEIGHT,
  TeachingStroke,
  TeachingTool,
  renderTeachingBoardCanvas,
} from '../../utils/teachingWhiteboard';

interface TeachingWhiteboardProps {
  documentId: string;
  documentTitle: string;
  extractedText: string;
}

const NIGHT_PEN_COLORS = ['#F8FAFC', '#60A5FA', '#4ADE80', '#FBBF24', '#F87171'];
const LIGHT_PEN_COLORS = ['#0F172A', '#2563EB', '#16A34A', '#D97706', '#DC2626'];

/**
 * Isolated experimental AI Teaching Whiteboard + Voice player for PDF lessons.
 * Leaves the Problem Description whiteboard (ProblemWhiteboard / Common/Whiteboard) completely untouched.
 */
export const TeachingWhiteboard: React.FC<TeachingWhiteboardProps> = ({
  documentId,
  documentTitle,
  extractedText,
}) => {
  const [topicFocus, setTopicFocus] = useState('');
  const [targetMinutes, setTargetMinutes] = useState(6);
  const [lesson, setLesson] = useState<TeachingBoardLessonDto | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [stepProgress, setStepProgress] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceEngineLabel, setVoiceEngineLabel] = useState<'ElevenLabs' | 'Browser Speech' | 'Silent'>('ElevenLabs');
  const [isNightMode, setIsNightMode] = useState(true);

  // Freehand overlay state so learners can annotate right over the AI teaching ink
  const [tool, setTool] = useState<TeachingTool>('pan');
  const [penColorIdx, setPenColorIdx] = useState(3);
  const [userStrokes, setUserStrokes] = useState<TeachingStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<TeachingStroke | null>(null);
  const [pan, setPan] = useState({ x: 24, y: 12 });
  const [zoom, setZoom] = useState(0.88);
  const [isRecording, setIsRecording] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<number, string>>(new Map());
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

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
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearCachedAudio = useCallback(() => {
    audioUrlCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
    audioUrlCacheRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      clearCachedAudio();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [stopAudioPlayback, clearCachedAudio]);

  // Smoothly frame active step band inside canvas viewport
  const focusStepCamera = useCallback(
    (idx: number) => {
      const wrap = containerRef.current;
      const cw = wrap ? wrap.clientWidth : 900;
      const fittedZoom = Math.min(1, Math.max(0.55, (cw - 48) / (BOARD_CONTENT_WIDTH + 40)));
      setZoom(fittedZoom);
      setPan({
        x: Math.max(12, (cw - BOARD_CONTENT_WIDTH * fittedZoom) / 2),
        y: 16 - idx * STEP_BAND_HEIGHT * fittedZoom,
      });
    },
    []
  );

  // Redraw canvas cleanly on any visual update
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
      userStrokes,
      activeUserStroke: activeStroke,
      pan,
      zoom,
      isNightMode,
    });
  }, [steps, activeStepIdx, stepProgress, userStrokes, activeStroke, pan, zoom, isNightMode]);

  useEffect(() => {
    const onResize = () => focusStepCamera(activeStepIdx);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeStepIdx, focusStepCamera]);

  const fetchStepAudioUrl = useCallback(
    async (idx: number, narration: string): Promise<string | null> => {
      const existing = audioUrlCacheRef.current.get(idx);
      if (existing) return existing;
      const blob = await api.synthesizeTeachingVoice({ text: narration });
      if (!blob || blob.size < 128) {
        return null;
      }
      const url = URL.createObjectURL(blob);
      audioUrlCacheRef.current.set(idx, url);
      return url;
    },
    []
  );

  // Synced Playback Engine: Audio + Progressive Chalk Ink Animation + Next-Step Prefetch
  useEffect(() => {
    if (!isPlaying || steps.length === 0) {
      stopAudioPlayback();
      return;
    }

    let cancelled = false;
    const current = steps[activeStepIdx];
    if (!current) {
      return;
    }

    focusStepCamera(activeStepIdx);

    const advanceToNext = () => {
      if (cancelled) return;
      if (activeStepIdx + 1 < steps.length) {
        setActiveStepIdx((i) => i + 1);
      } else {
        setStepProgress(1);
        setIsPlaying(false);
      }
    };

    const runSilentOrFallbackTimer = (durationMs: number, usingSpeech: boolean) => {
      const startTs = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const p = Math.max(0.02, Math.min(1, (now - startTs) / durationMs));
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
      const baseMs = Math.max(8000, (current.durationSec || 35) * 1000) / speed;

      // Prefetch next step's voiceover in background when ElevenLabs is enabled
      if (voiceEnabled && activeStepIdx + 1 < steps.length) {
        const nextNarr = steps[activeStepIdx + 1]?.narration;
        if (nextNarr) void fetchStepAudioUrl(activeStepIdx + 1, nextNarr);
      }

      if (!voiceEnabled || !current.narration) {
        setVoiceEngineLabel('Silent');
        runSilentOrFallbackTimer(baseMs, false);
        return;
      }

      const audioUrl = await fetchStepAudioUrl(activeStepIdx, current.narration);
      if (cancelled) return;

      if (audioUrl) {
        setVoiceEngineLabel('ElevenLabs');
        const audio = new Audio(audioUrl);
        audio.playbackRate = speed;
        audioRef.current = audio;

        const tickAudio = () => {
          if (cancelled) return;
          const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (current.durationSec || 35);
          const ratio = Math.min(1, audio.currentTime / Math.max(1, total * 0.92));
          setStepProgress(Math.max(0.03, ratio));
          if (!audio.paused && !audio.ended) {
            rafRef.current = requestAnimationFrame(tickAudio);
          }
        };

        audio.onended = advanceToNext;
        audio.onerror = () => advanceToNext();
        try {
          await audio.play();
          rafRef.current = requestAnimationFrame(tickAudio);
        } catch {
          runSilentOrFallbackTimer(baseMs, false);
        }
        return;
      }

      // Seamless Web Speech fallback when ElevenLabs key/quota is unavailable
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        setVoiceEngineLabel('Browser Speech');
        const utt = new SpeechSynthesisUtterance(current.narration);
        utt.rate = speed;
        utt.onend = advanceToNext;
        utt.onerror = advanceToNext;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utt);
        runSilentOrFallbackTimer(baseMs, true);
      } else {
        setVoiceEngineLabel('Silent');
        runSilentOrFallbackTimer(baseMs, false);
      }
    };

    void startStepPlayback();

    return () => {
      cancelled = true;
      stopAudioPlayback();
    };
  }, [isPlaying, activeStepIdx, steps, speed, voiceEnabled, fetchStepAudioUrl, focusStepCamera, stopAudioPlayback]);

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
      setErrorMsg('Could not generate teaching board lesson cleanly. Please try again.');
      return;
    }

    setLesson(res);
    setActiveStepIdx(0);
    setUserStrokes([]);
    focusStepCamera(0);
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
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const videoBlob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(videoBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(documentTitle || 'lesson').replace(/[^a-zA-Z0-9_-]/g, '_')}_whiteboard.webm`;
      a.click();
      URL.revokeObjectURL(url);
    };
    recorder.start(500);
    recorderRef.current = recorder;
    setIsRecording(true);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#0B1120', color: '#F8FAFC' }} data-document-id={documentId}>
      {/* Top Studio Generator & Annotation Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '8px 14px', backgroundColor: '#111827', borderBottom: '1px solid #1F2937' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '280px' }}>
          <input
            type="text"
            value={topicFocus}
            onChange={(e) => setTopicFocus(e.target.value)}
            placeholder="Topic / chapter focus (optional)..."
            style={{ flex: 1, maxWidth: '280px', backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '5px', padding: '5px 10px', fontSize: '12px', color: '#F8FAFC', outline: 'none' }}
          />
          <select
            value={targetMinutes}
            onChange={(e) => setTargetMinutes(Number(e.target.value))}
            aria-label="Lesson duration"
            style={{ backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', fontSize: '12px', color: '#E2E8F0' }}
          >
            <option value={4}>4 min</option>
            <option value={6}>6 min</option>
            <option value={8}>8 min</option>
          </select>
          <button
            type="button"
            onClick={() => void handleGenerateLesson()}
            disabled={isGenerating}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: '5px', padding: '6px 12px', fontSize: '12px', fontWeight: 600, cursor: isGenerating ? 'wait' : 'pointer', opacity: isGenerating ? 0.75 : 1 }}
          >
            {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>{isGenerating ? 'Synthesizing...' : lesson ? 'Regenerate Lesson' : 'Generate AI Lesson'}</span>
          </button>
        </div>

        {/* Drawing & Export Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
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
                width: '16px',
                height: '16px',
                borderRadius: '50%',
                backgroundColor: hex,
                border: penColorIdx === i ? '2px solid #FFFFFF' : '1px solid #475569',
                cursor: 'pointer',
                marginLeft: '2px',
              }}
            />
          ))}

          <button type="button" onClick={() => setUserStrokes([])} title="Clear annotations" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', cursor: 'pointer', marginLeft: '4px' }}>
            <Trash2 size={13} />
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(2, z + 0.12))} title="Zoom In" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', cursor: 'pointer' }}>
            <ZoomIn size={13} />
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.4, z - 0.12))} title="Zoom Out" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', cursor: 'pointer' }}>
            <ZoomOut size={13} />
          </button>
          <button type="button" onClick={() => focusStepCamera(activeStepIdx)} title="Recenter Step" style={{ backgroundColor: '#1E293B', color: '#94A3B8', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', cursor: 'pointer' }}>
            <RotateCcw size={13} />
          </button>
          <button type="button" onClick={() => setIsNightMode((n) => !n)} title="Toggle Chalkboard Theme" style={{ backgroundColor: '#1E293B', color: '#FBBF24', border: '1px solid #334155', borderRadius: '5px', padding: '5px 8px', cursor: 'pointer' }}>
            {isNightMode ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button
            type="button"
            onClick={handleToggleRecording}
            title={isRecording ? 'Stop & save WebM video' : 'Record whiteboard canvas to WebM'}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: isRecording ? '#DC2626' : '#1E293B', color: '#FFFFFF', border: '1px solid #334155', borderRadius: '5px', padding: '5px 9px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
          >
            {isRecording ? <Square size={12} /> : <Video size={13} />}
            <span>{isRecording ? 'Stop' : 'Record'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div style={{ padding: '6px 14px', backgroundColor: '#7F1D1D', color: '#FECACA', fontSize: '12px' }}>
          {errorMsg}
        </div>
      )}

      {/* Workspace Split: Animated Whiteboard Canvas + Step Outline / Subtitles */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        <div ref={containerRef} style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          {!lesson ? (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '24px', textAlign: 'center', background: 'radial-gradient(circle at top, #1E293B 0%, #0B1120 75%)' }}>
              <Sparkles size={36} color="#60A5FA" />
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#F8FAFC' }}>AI Chalkboard Video Studio (Prototype)</div>
              <div style={{ fontSize: '13px', color: '#94A3B8', maxWidth: '480px', lineHeight: 1.55 }}>
                Turns <strong>{documentTitle}</strong> into a narrated multi-step whiteboard lesson — drawing boxes, arrows, flow, and code live while speaking. Problem Description whiteboard stays completely unchanged.
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateLesson()}
                disabled={isGenerating}
                style={{ marginTop: '4px', display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: '#2563EB', color: '#FFFFFF', border: 'none', borderRadius: '6px', padding: '10px 18px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
                <span>{isGenerating ? 'Preparing Chalkboard...' : 'Generate & Play Lesson'}</span>
              </button>
            </div>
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

        {/* Right Side Outline & Voice Script */}
        {lesson && (
          <div style={{ width: '300px', backgroundColor: '#0F172A', borderLeft: '1px solid #1E293B', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '10px 12px', borderBottom: '1px solid #1E293B', fontSize: '12px', fontWeight: 700, color: '#E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{lesson.estimatedMinutes || 6} min • {lesson.sourceMode || 'AI'}</span>
              <span style={{ fontSize: '11px', color: '#60A5FA', fontWeight: 600 }}>{voiceEngineLabel}</span>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {steps.map((s, idx) => {
                const active = idx === activeStepIdx;
                return (
                  <button
                    key={`${idx}-${s.heading}`}
                    type="button"
                    onClick={() => {
                      stopAudioPlayback();
                      setActiveStepIdx(idx);
                      setStepProgress(1);
                      focusStepCamera(idx);
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: '6px',
                      backgroundColor: active ? 'rgba(37, 99, 235, 0.22)' : '#1E293B',
                      border: active ? '1px solid #3B82F6' : '1px solid #334155',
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

      {/* Bottom Video Playback Controls */}
      {lesson && activeStep && (
        <div style={{ padding: '8px 14px', backgroundColor: '#111827', borderTop: '1px solid #1F2937', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => {
                const prev = Math.max(0, activeStepIdx - 1);
                setActiveStepIdx(prev);
                focusStepCamera(prev);
              }}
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
              onClick={() => {
                const next = Math.min(steps.length - 1, activeStepIdx + 1);
                setActiveStepIdx(next);
                focusStepCamera(next);
              }}
              style={{ backgroundColor: '#1E293B', color: '#F8FAFC', border: '1px solid #334155', borderRadius: '5px', padding: '6px 8px', cursor: 'pointer', opacity: activeStepIdx >= steps.length - 1 ? 0.45 : 1 }}
            >
              <SkipForward size={14} />
            </button>
          </div>

          <div style={{ flex: 1, minWidth: '180px' }}>
            <div style={{ fontSize: '11px', color: '#CBD5E1', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Step {activeStepIdx + 1}/{steps.length}: {activeStep.heading}
            </div>
            <div style={{ height: '5px', backgroundColor: '#1E293B', borderRadius: '99px', overflow: 'hidden' }}>
              <div style={{ width: `${Math.round(stepProgress * 100)}%`, height: '100%', backgroundColor: '#3B82F6', transition: 'width 80ms linear' }} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
