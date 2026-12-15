import { useState, useRef, useEffect, useCallback } from 'react';
import api, {
  type TeachingBoardStepDto,
  type TeachingVoiceCatalogDto,
  type TeachingVoiceOptionDto,
  type VoiceWordTimingDto,
} from '../services/api';
import {
  VoiceClipCache,
  buildVoiceClipCacheKey,
  decodeBase64ToBlobUrl,
  findQueuedSegmentAtMs,
  resolveResumeStartMs,
  resolveVoicePlaybackRoute,
  type CachedAlignedClip,
  type QueuedVoiceSegment,
} from '../utils/teachingVoiceClient';

/** Waits for metadata so HTMLAudioElement seeks reliably to a paused/scrubbed slide offset. */
async function seekAudioToResumeMs(audio: HTMLAudioElement, targetMs: number | undefined): Promise<number> {
  if (audio.readyState < 1) {
    await new Promise<void>((resolve) => {
      const done = () => {
        audio.removeEventListener('loadedmetadata', done);
        audio.removeEventListener('error', done);
        resolve();
      };
      audio.addEventListener('loadedmetadata', done, { once: true });
      audio.addEventListener('error', done, { once: true });
    });
  }
  const durationMs =
    Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : 0;
  const startMs = durationMs > 0 ? resolveResumeStartMs(targetMs, durationMs) : Math.max(0, targetMs ?? 0);
  if (startMs > 0) {
    try {
      audio.currentTime = startMs / 1000;
    } catch {}
  }
  return durationMs;
}

const STORAGE_VOICE_KEY = 'learning_studio_voice_id';

function readStoredVoiceId(): string {
  try {
    return localStorage.getItem(STORAGE_VOICE_KEY) || '';
  } catch {
    return '';
  }
}

interface UseTeachingVoicePlaybackOptions {
  lessonKey: unknown;
  steps: TeachingBoardStepDto[];
  activeStepIdx: number;
  currentStepMs?: number;
  isPlaying: boolean;
  speed: number;
  liveQaSegments?: ReadonlyArray<QueuedVoiceSegment>;
  liveQaStreamComplete?: boolean;
  liveQaWordTimings?: VoiceWordTimingDto[];
  onAudioTick: (currentMs: number, progress: number) => void;
  onStepComplete: () => void;
  getRecordingGraph: () => { ctx: AudioContext | null; dest: MediaStreamAudioDestinationNode | null };
}

/**
 * Manages local Kokoro / ElevenLabs neural TTS playback, look-ahead next-step prefetching,
 * word-level alignment timings, WebM audio graph routing, live beat queue playback, and browser fallback.
 */
export function useTeachingVoicePlayback({
  lessonKey,
  steps,
  activeStepIdx,
  currentStepMs,
  isPlaying,
  speed,
  liveQaSegments,
  liveQaStreamComplete = false,
  liveQaWordTimings,
  onAudioTick,
  onStepComplete,
  getRecordingGraph,
}: UseTeachingVoicePlaybackOptions) {
  const [voiceCatalog, setVoiceCatalog] = useState<TeachingVoiceCatalogDto | null>(null);
  const [catalogResolved, setCatalogResolved] = useState(false);
  const [studioVoiceEnabled, setStudioVoiceEnabled] = useState(false);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => readStoredVoiceId());
  const [clipMeta, setClipMeta] = useState<{
    lessonKey: unknown;
    stepIdx: number;
    words: VoiceWordTimingDto[];
  }>({ lessonKey: null, stepIdx: -1, words: [] });
  const [stepTimingsState, setStepTimingsState] = useState<{
    lessonKey: unknown;
    byStep: Map<number, VoiceWordTimingDto[]>;
  }>({ lessonKey: null, byStep: new Map() });

  const userToggledStudioRef = useRef(false);
  const clipCacheRef = useRef<VoiceClipCache | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const routedAudioElsRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());
  const rafRef = useRef<number | null>(null);

  const onAudioTickRef = useRef(onAudioTick);
  const onStepCompleteRef = useRef(onStepComplete);
  const getRecordingGraphRef = useRef(getRecordingGraph);
  const resumeMsRef = useRef<number | undefined>(currentStepMs);
  const liveQaSegmentsRef = useRef<ReadonlyArray<QueuedVoiceSegment>>(liveQaSegments || []);
  const liveQaCompleteRef = useRef(Boolean(liveQaStreamComplete));
  const wakeLiveQueueRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onAudioTickRef.current = onAudioTick;
    onStepCompleteRef.current = onStepComplete;
    getRecordingGraphRef.current = getRecordingGraph;
  }, [onAudioTick, onStepComplete, getRecordingGraph]);

  useEffect(() => {
    resumeMsRef.current = currentStepMs;
  }, [currentStepMs]);

  useEffect(() => {
    liveQaSegmentsRef.current = liveQaSegments || [];
    liveQaCompleteRef.current = Boolean(liveQaStreamComplete);
    wakeLiveQueueRef.current?.();
  }, [liveQaSegments, liveQaStreamComplete]);

  const getClipCache = useCallback((): VoiceClipCache => {
    if (!clipCacheRef.current) {
      clipCacheRef.current = new VoiceClipCache(24);
    }
    return clipCacheRef.current;
  }, []);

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

  const routeAudioElementToGraph = useCallback(
    async (audio: HTMLAudioElement, ctx: AudioContext | null, dest: MediaStreamAudioDestinationNode | null) => {
      if (!ctx || !dest || routedAudioElsRef.current.has(audio)) return;
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        routedAudioElsRef.current.add(audio);
        const src = ctx.createMediaElementSource(audio);
        src.connect(dest);
        src.connect(ctx.destination);
      } catch {}
    },
    []
  );

  const attachCurrentAudioToRecorder = useCallback(
    (ctx: AudioContext, dest: MediaStreamAudioDestinationNode) => {
      if (audioRef.current) {
        void routeAudioElementToGraph(audioRef.current, ctx, dest);
      }
    },
    [routeAudioElementToGraph]
  );

  // Discover available backend TTS provider (local Kokoro / ElevenLabs) once on mount
  useEffect(() => {
    let active = true;
    void api.getTeachingVoiceCatalog().then((catalog) => {
      if (!active) return;
      if (catalog) {
        setVoiceCatalog(catalog);
        if (catalog.available) {
          // Audio temporarily sunset: keep studioVoiceEnabled=false until TTS latency/sync is polished.
          const presets = catalog.voices || [];
          setSelectedVoiceId((prev) => {
            if (prev && presets.some((v) => v.id === prev)) return prev;
            return catalog.defaultVoiceId || presets[0]?.id || '';
          });
        }
      }
      setCatalogResolved(true);
    }).catch(() => {
      if (!active) return;
      setCatalogResolved(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Reset cached blob URLs cleanly when switching lessons
  useEffect(() => {
    stopAudioPlayback();
    getClipCache().clear();
  }, [lessonKey, stopAudioPlayback, getClipCache]);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      getClipCache().clear();
    };
  }, [stopAudioPlayback, getClipCache]);

  const fetchStepClip = useCallback(
    async (idx: number, narration: string, voiceOverride?: string): Promise<CachedAlignedClip | null> => {
      const voiceId = voiceOverride ?? (selectedVoiceId || voiceCatalog?.defaultVoiceId || '');
      const cacheKey = buildVoiceClipCacheKey(idx, voiceId, narration);
      const cache = getClipCache();

      return cache.getOrFetch(cacheKey, async () => {
        const clippedText = narration.trim().slice(0, 2500);
        if (!clippedText) return null;
        const req = {
          text: clippedText,
          voiceId: voiceId || undefined,
          provider: 'auto',
          speed: 1.0,
        };
        const aligned = await api.synthesizeAlignedTeachingVoice(req);
        if (aligned && aligned.audioBase64) {
          return {
            url: decodeBase64ToBlobUrl(aligned.audioBase64, aligned.mimeType || 'audio/mpeg'),
            words: aligned.words || [],
            durationMs: aligned.durationMs || 35000,
            cached: Boolean(aligned.cached),
            provider: aligned.provider,
            voiceId: aligned.voiceId || voiceId,
          };
        }
        const blob = await api.synthesizeTeachingVoice(req);
        if (blob && blob.size >= 128) {
          return {
            url: URL.createObjectURL(blob),
            words: [],
            durationMs: 35000,
            cached: false,
            provider: voiceCatalog?.activeProvider || 'kokoro',
            voiceId,
          };
        }
        return null;
      });
    },
    [selectedVoiceId, voiceCatalog, getClipCache]
  );

  const activeStep = steps[activeStepIdx] as (TeachingBoardStepDto & { _liveQaLayout?: boolean }) | undefined;
  const isLiveQaStep = Boolean(activeStep?._liveQaLayout);
  const staticNarration = isLiveQaStep ? '' : (activeStep?.narration || '');
  const staticDurationSec = isLiveQaStep ? 0 : (activeStep?.durationSec || 35);
  const currentStepKey = staticNarration
    ? buildVoiceClipCacheKey(activeStepIdx, selectedVoiceId || voiceCatalog?.defaultVoiceId || '', staticNarration)
    : '';

  // Eagerly warm Scene 0 audio as soon as the catalog and lesson are ready so playback starts faster.
  useEffect(() => {
    if (!catalogResolved || !studioVoiceEnabled || !voiceCatalog?.available) return;
    const first = steps[0] as (TeachingBoardStepDto & { _liveQaLayout?: boolean }) | undefined;
    if (!first?._liveQaLayout && first?.narration) {
      void fetchStepClip(0, first.narration);
    }
  }, [catalogResolved, studioVoiceEnabled, voiceCatalog, steps, fetchStepClip]);

  // Look-ahead prefetch for next 2 static scenes (paused cleanly while live Q&A stream is synthesizing)
  useEffect(() => {
    if (!isPlaying || !studioVoiceEnabled || (isLiveQaStep && !liveQaStreamComplete)) return;
    for (const offset of [1, 2]) {
      const idx = activeStepIdx + offset;
      const step = steps[idx];
      if (step?.narration) {
        void fetchStepClip(idx, step.narration);
      }
    }
  }, [isPlaying, studioVoiceEnabled, isLiveQaStep, liveQaStreamComplete, activeStepIdx, steps, fetchStepClip]);

  // Live queued sentence-clip scheduler (keeps playing beat 0 audio smoothly while beats 1..N arrive)
  useEffect(() => {
    if (!isPlaying || !isLiveQaStep) {
      wakeLiveQueueRef.current = null;
      return;
    }

    let cancelled = false;

    const getTotalMs = (segs: ReadonlyArray<QueuedVoiceSegment>): number =>
      segs.length > 0 ? Math.max(800, segs[segs.length - 1].endMs) : 1200;

    const playFromOffset = (playheadMs: number) => {
      if (cancelled) return;
      wakeLiveQueueRef.current = null;

      const segs = liveQaSegmentsRef.current;
      const segIdx = findQueuedSegmentAtMs(segs, playheadMs);
      if (segIdx === -1) {
        if (liveQaCompleteRef.current) {
          onAudioTickRef.current(getTotalMs(segs), 1);
          onStepCompleteRef.current();
        } else {
          wakeLiveQueueRef.current = () => playFromOffset(playheadMs);
        }
        return;
      }

      const seg = segs[segIdx];
      const clampedStart = Math.max(seg.startMs, Math.min(seg.endMs, playheadMs));
      const beatOffsetMs = clampedStart - seg.startMs;

      const advanceFromSegmentEnd = () => {
        if (!cancelled) {
          playFromOffset(seg.endMs);
        }
      };

      const startTimedBeat = () => {
        const startTs = performance.now();
        const tick = (now: number) => {
          if (cancelled) return;
          const elapsed = Math.min(seg.endMs, clampedStart + (now - startTs) * speed);
          const totalMs = Math.max(seg.endMs, getTotalMs(liveQaSegmentsRef.current));
          onAudioTickRef.current(elapsed, Math.max(0.02, Math.min(1, elapsed / totalMs)));
          if (elapsed < seg.endMs) {
            rafRef.current = requestAnimationFrame(tick);
          } else {
            advanceFromSegmentEnd();
          }
        };
        rafRef.current = requestAnimationFrame(tick);
      };

      const tryStudioClip = async () => {
        if (!studioVoiceEnabled || !seg.audioUrl) return false;
        const audio = new Audio(seg.audioUrl);
        audio.playbackRate = speed;
        audioRef.current = audio;

        const { ctx, dest } = getRecordingGraphRef.current();
        await routeAudioElementToGraph(audio, ctx, dest);
        await seekAudioToResumeMs(audio, beatOffsetMs);
        if (cancelled) return true;

        const tickBeatAudio = () => {
          if (cancelled) return;
          const localAudioMs = audio.currentTime * 1000;
          const globalBeatMs = Math.min(seg.endMs, seg.startMs + localAudioMs);
          const totalMs = Math.max(seg.endMs, getTotalMs(liveQaSegmentsRef.current));
          onAudioTickRef.current(globalBeatMs, Math.max(0.02, Math.min(1, globalBeatMs / totalMs)));
          if (!audio.paused && !audio.ended) {
            rafRef.current = requestAnimationFrame(tickBeatAudio);
          }
        };

        audio.onended = advanceFromSegmentEnd;
        audio.onerror = advanceFromSegmentEnd;
        try {
          await audio.play();
          rafRef.current = requestAnimationFrame(tickBeatAudio);
          return true;
        } catch {
          return false;
        }
      };

      void (async () => {
        const playedStudio = await tryStudioClip();
        if (cancelled || playedStudio) return;
        startTimedBeat();
      })();
    };

    const initialSegs = liveQaSegmentsRef.current;
    const totalNow = getTotalMs(initialSegs);
    const startMs =
      liveQaCompleteRef.current && initialSegs.length > 0
        ? resolveResumeStartMs(resumeMsRef.current, totalNow)
        : Math.max(0, resumeMsRef.current ?? 0);
    playFromOffset(startMs);

    return () => {
      cancelled = true;
      wakeLiveQueueRef.current = null;
      stopAudioPlayback();
    };
  }, [
    lessonKey,
    isPlaying,
    isLiveQaStep,
    activeStepIdx,
    speed,
    studioVoiceEnabled,
    voiceCatalog,
    routeAudioElementToGraph,
    stopAudioPlayback,
  ]);

  // Drive active static step playback (Studio Kokoro/ElevenLabs audio -> timed animation)
  useEffect(() => {
    if (!isPlaying || isLiveQaStep || !staticNarration) {
      if (!isPlaying && !isLiveQaStep) {
        stopAudioPlayback();
      }
      return;
    }

    let cancelled = false;
    const route = resolveVoicePlaybackRoute({
      hasNarration: Boolean(staticNarration),
      catalogResolved,
      studioVoiceEnabled,
    });
    if (route === 'wait_catalog') {
      return;
    }

    const runTimedAnimation = (mediaDurationMs: number, startOffsetMs = 0) => {
      const startTs = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const elapsed = Math.min(mediaDurationMs, startOffsetMs + (now - startTs) * speed);
        const p = Math.max(0.02, Math.min(1, elapsed / mediaDurationMs));
        onAudioTickRef.current(elapsed, p);
        if (p < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          onStepCompleteRef.current();
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    };

    const startPlayback = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const mediaDurationMs = Math.max(7500, staticDurationSec * 1000);
      const initialResumeMs = resolveResumeStartMs(resumeMsRef.current, mediaDurationMs);
      if (initialResumeMs === 0) {
        onAudioTickRef.current(0, 0.02);
      }
      setClipMeta((prev) =>
        prev.lessonKey === lessonKey && prev.stepIdx === activeStepIdx
          ? prev
          : { lessonKey, stepIdx: activeStepIdx, words: [] }
      );

      if (route === 'silent') {
        runTimedAnimation(mediaDurationMs, initialResumeMs);
        return;
      }

      if (route === 'studio') {
        const clip = await fetchStepClip(activeStepIdx, staticNarration);
        if (cancelled) return;

        if (clip) {
          setClipMeta({
            lessonKey,
            stepIdx: activeStepIdx,
            words: clip.words,
          });
          if (clip.words.length > 0) {
            setStepTimingsState((prev) => {
              const base = prev.lessonKey === lessonKey ? prev.byStep : new Map<number, VoiceWordTimingDto[]>();
              if (base.get(activeStepIdx) === clip.words) return prev;
              const next = new Map(base);
              next.set(activeStepIdx, clip.words);
              return { lessonKey, byStep: next };
            });
          }

          const audio = new Audio(clip.url);
          audio.playbackRate = speed;
          audioRef.current = audio;

          const { ctx, dest } = getRecordingGraphRef.current();
          await routeAudioElementToGraph(audio, ctx, dest);
          const measuredDurationMs = await seekAudioToResumeMs(audio, resumeMsRef.current);
          if (cancelled) return;

          const totalMs = measuredDurationMs > 0 ? measuredDurationMs : clip.durationMs;
          const startMs = resolveResumeStartMs(resumeMsRef.current, totalMs);
          if (startMs > 0) {
            onAudioTickRef.current(startMs, Math.max(0.02, Math.min(1, startMs / Math.max(1000, totalMs))));
          }

          const tickAudio = () => {
            if (cancelled) return;
            const ms = audio.currentTime * 1000;
            onAudioTickRef.current(ms, Math.max(0.02, Math.min(1, ms / Math.max(1000, totalMs))));
            if (!audio.paused && !audio.ended) {
              rafRef.current = requestAnimationFrame(tickAudio);
            }
          };

          audio.onended = () => {
            if (!cancelled) onStepCompleteRef.current();
          };
          audio.onerror = () => {
            if (!cancelled) onStepCompleteRef.current();
          };
          try {
            await audio.play();
            rafRef.current = requestAnimationFrame(tickAudio);
            return;
          } catch {}
        }
      }

      runTimedAnimation(mediaDurationMs, initialResumeMs);
    };

    void startPlayback();

    return () => {
      cancelled = true;
      stopAudioPlayback();
    };
  }, [
    lessonKey,
    isPlaying,
    isLiveQaStep,
    activeStepIdx,
    staticNarration,
    staticDurationSec,
    speed,
    catalogResolved,
    studioVoiceEnabled,
    selectedVoiceId,
    currentStepKey,
    voiceCatalog,
    fetchStepClip,
    routeAudioElementToGraph,
    stopAudioPlayback,
  ]);

  const toggleStudioVoice = useCallback(() => {
    userToggledStudioRef.current = true;
    setStudioVoiceEnabled((prev) => !prev);
  }, []);

  const selectVoicePreset = useCallback((voiceId: string) => {
    setSelectedVoiceId(voiceId);
    try {
      localStorage.setItem(STORAGE_VOICE_KEY, voiceId);
    } catch {}
  }, []);

  const stepWordTimingsMap = stepTimingsState.lessonKey === lessonKey ? stepTimingsState.byStep : undefined;
  const activeWordTimings = isLiveQaStep && liveQaWordTimings
    ? liveQaWordTimings
    : clipMeta.lessonKey === lessonKey && clipMeta.stepIdx === activeStepIdx
      ? clipMeta.words
      : [];
  const voiceOptions: TeachingVoiceOptionDto[] = voiceCatalog?.voices || [];

  return {
    studioVoiceEnabled,
    toggleStudioVoice,
    voiceCatalogAvailable: Boolean(voiceCatalog?.available),
    activeProvider: voiceCatalog?.activeProvider || 'kokoro',
    voiceOptions,
    selectedVoiceId,
    selectVoicePreset,
    activeWordTimings,
    stepWordTimingsMap,
    stopAudioPlayback,
    attachCurrentAudioToRecorder,
  };
}
