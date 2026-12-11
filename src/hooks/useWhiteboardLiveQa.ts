import { useState, useRef, useEffect, useCallback } from 'react';
import api, {
  type TeachingBoardStepDto,
  type VoiceWordTimingDto,
  type WhiteboardStreamBeatEvent,
} from '../services/api';
import {
  decodeBase64ToBlobUrl,
  revokeVoiceSegments,
  type QueuedVoiceSegment,
} from '../utils/teachingVoiceClient';
import {
  appendQaStreamEvent,
  createQaStreamSession,
  type LiveQaStep,
  type QaStreamSessionState,
} from '../utils/whiteboardStreamingQa';

export interface QaResumeBookmark {
  stepIdx: number;
  audioMs?: number;
  stepProgress: number;
}

interface QaHookState {
  lessonKey: unknown;
  sessions: QaStreamSessionState[];
  segmentsByStep: Map<number, QueuedVoiceSegment[]>;
  isStreaming: boolean;
  streamComplete: boolean;
  error: string | null;
  bookmark: QaResumeBookmark | null;
}

const EMPTY_SEGMENTS: QueuedVoiceSegment[] = [];

function emptyState(lessonKey: unknown): QaHookState {
  return {
    lessonKey,
    sessions: [],
    segmentsByStep: new Map(),
    isStreaming: false,
    streamComplete: true,
    error: null,
    bookmark: null,
  };
}

/**
 * Orchestrates live streaming Q&A sessions against /api/teaching-board/ask-stream,
 * building incremental non-overlapping Q&A sheets and an ordered sentence audio queue
 * while preserving the learner's paused slide bookmark.
 */
export function useWhiteboardLiveQa(lessonKey: unknown) {
  const [rawState, setRawState] = useState<QaHookState>(() => emptyState(lessonKey));
  const state = rawState.lessonKey === lessonKey ? rawState : emptyState(lessonKey);

  const abortRef = useRef<AbortController | null>(null);
  const allSegmentUrlsRef = useRef<QueuedVoiceSegment[]>([]);
  const sessionCountRef = useRef(0);

  useEffect(() => {
    sessionCountRef.current = state.sessions.length;
  }, [state.sessions.length]);

  const cleanupResources = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (allSegmentUrlsRef.current.length > 0) {
      revokeVoiceSegments(allSegmentUrlsRef.current);
      allSegmentUrlsRef.current = [];
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [lessonKey, cleanupResources]);

  const cancelStream = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRawState((prev) => ({
      ...prev,
      isStreaming: false,
      streamComplete: true,
    }));
  }, []);

  const clearBookmark = useCallback(() => {
    setRawState((prev) => ({
      ...prev,
      bookmark: null,
    }));
  }, []);

  const askQuestion = useCallback(
    async (params: {
      question: string;
      baseStepCount: number;
      title?: string;
      topic?: string;
      contentContext?: string;
      pausedStep?: TeachingBoardStepDto | null;
      bookmark?: QaResumeBookmark;
      voiceId?: string;
      speed?: number;
    }): Promise<number | null> => {
      const cleanQuestion = params.question.trim();
      if (!cleanQuestion) return null;

      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;

      const targetStepIdx = params.baseStepCount + sessionCountRef.current;
      sessionCountRef.current += 1;
      const initialSession = createQaStreamSession(cleanQuestion);

      setRawState((prev) => {
        const base = prev.lessonKey === lessonKey ? prev : emptyState(lessonKey);
        const nextMap = new Map(base.segmentsByStep);
        nextMap.set(targetStepIdx, []);
        return {
          lessonKey,
          sessions: [...base.sessions, initialSession],
          segmentsByStep: nextMap,
          isStreaming: true,
          streamComplete: false,
          error: null,
          bookmark: base.bookmark || params.bookmark || null,
        };
      });

      const handleEvent = (ev: WhiteboardStreamBeatEvent) => {
        if (ac.signal.aborted) return;

        let audioUrl: string | null = null;
        if (ev.audioBase64) {
          try {
            audioUrl = decodeBase64ToBlobUrl(ev.audioBase64, ev.mimeType || 'audio/mpeg');
          } catch {
            audioUrl = null;
          }
        }

        setRawState((prev) => {
          const base = prev.lessonKey === lessonKey ? prev : emptyState(lessonKey);
          const sessionArrIdx = targetStepIdx - params.baseStepCount;
          const currentSession = base.sessions[sessionArrIdx];
          if (!currentSession) return base;

          const prevEndMs = currentSession.totalDurationMs;
          const updatedSession = appendQaStreamEvent(currentSession, ev);
          const nextSessions = [...base.sessions];
          nextSessions[sessionArrIdx] = updatedSession;

          const nextMap = new Map(base.segmentsByStep);
          const existingSegs = nextMap.get(targetStepIdx) || [];
          const segEndMs = Math.max(prevEndMs + 400, updatedSession.totalDurationMs);

          let nextSegs = existingSegs;
          if (ev.speak || ev.element || audioUrl) {
            const newSeg: QueuedVoiceSegment = {
              beatIndex: ev.beatIndex ?? existingSegs.length,
              startMs: prevEndMs,
              endMs: segEndMs,
              speak: ev.speak || '',
              audioUrl,
              provider: ev.provider,
            };
            if (audioUrl) {
              allSegmentUrlsRef.current.push(newSeg);
            }
            nextSegs = [...existingSegs, newSeg];
            nextMap.set(targetStepIdx, nextSegs);
          }

          return {
            ...base,
            sessions: nextSessions,
            segmentsByStep: nextMap,
            isStreaming: ev.eventType === 'done' || ev.eventType === 'error' ? false : base.isStreaming,
            streamComplete: ev.eventType === 'done' || ev.eventType === 'error' ? true : base.streamComplete,
            error: ev.eventType === 'error' ? (ev.message || 'Live Q&A stream failed.') : base.error,
          };
        });
      };

      void api
        .streamWhiteboardAsk(
          {
            question: cleanQuestion,
            title: params.title,
            topic: params.topic,
            currentStepHeading: params.pausedStep?.heading,
            currentStepNarration: params.pausedStep?.narration,
            contentContext: params.contentContext,
            voiceId: params.voiceId,
            speed: params.speed ?? 1.0,
          },
          handleEvent,
          ac.signal
        )
        .then(() => {
          setRawState((prev) =>
            prev.lessonKey === lessonKey
              ? { ...prev, isStreaming: false, streamComplete: true }
              : prev
          );
        })
        .catch((err: unknown) => {
          if (ac.signal.aborted) return;
          const msg = err instanceof Error ? err.message : 'Could not stream live whiteboard answer.';
          setRawState((prev) =>
            prev.lessonKey === lessonKey
              ? { ...prev, isStreaming: false, streamComplete: true, error: msg }
              : prev
          );
        });

      return targetStepIdx;
    },
    [lessonKey]
  );

  const getSegmentsForStep = useCallback(
    (stepIdx: number): ReadonlyArray<QueuedVoiceSegment> =>
      state.segmentsByStep.get(stepIdx) || EMPTY_SEGMENTS,
    [state.segmentsByStep]
  );

  const getWordTimingsForStep = useCallback(
    (baseStepCount: number, stepIdx: number): VoiceWordTimingDto[] | undefined => {
      const qaIdx = stepIdx - baseStepCount;
      if (qaIdx < 0 || qaIdx >= state.sessions.length) return undefined;
      return state.sessions[qaIdx].timings;
    },
    [state.sessions]
  );

  const qaSteps: LiveQaStep[] = state.sessions.map((s) => s.step);

  return {
    qaSteps,
    isQaStreaming: state.isStreaming,
    qaStreamComplete: state.streamComplete,
    qaError: state.error,
    qaBookmark: state.bookmark,
    askQuestion,
    cancelStream,
    clearBookmark,
    getSegmentsForStep,
    getWordTimingsForStep,
  };
}
