import { useState, useCallback } from 'react';
import api, { RunCodeResponseDto, SubmissionResponseDto } from '../services/api';

interface UseCodeExecutionOptions {
  problemId?: string;
  language: string;
  code: string;
  onBeforeExecute?: () => void;
  onAfterSubmit?: (res: SubmissionResponseDto) => Promise<void> | void;
  runErrorFallback?: string;
  submitErrorFallback?: string;
  defaultSubmitTab?: 'verdict' | 'scenarios';
}

interface ScopedExecutionState {
  problemId?: string;
  runResult: RunCodeResponseDto | null;
  submissionResult: SubmissionResponseDto | null;
  lastAction: 'run' | 'submit' | null;
  consoleTab: 'verdict' | 'scenarios' | 'raw';
}

export function useCodeExecution({
  problemId,
  language,
  code,
  onBeforeExecute,
  onAfterSubmit,
  runErrorFallback = 'Failed to execute test runner',
  submitErrorFallback = 'Failed to grade submission on judge',
  defaultSubmitTab = 'verdict',
}: UseCodeExecutionOptions) {
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [execState, setExecState] = useState<ScopedExecutionState>({
    problemId,
    runResult: null,
    submissionResult: null,
    lastAction: null,
    consoleTab: 'verdict',
  });

  const current =
    execState.problemId === problemId
      ? execState
      : { problemId, runResult: null, submissionResult: null, lastAction: null, consoleTab: 'verdict' as const };

  const setConsoleTab = useCallback(
    (next: 'verdict' | 'scenarios' | 'raw') => {
      setExecState((prev) =>
        prev.problemId === problemId
          ? { ...prev, consoleTab: next }
          : { problemId, runResult: null, submissionResult: null, lastAction: null, consoleTab: next }
      );
    },
    [problemId]
  );

  const handleRun = useCallback(async () => {
    if (!problemId || isRunning || isSubmitting) return;
    onBeforeExecute?.();
    setIsRunning(true);
    setExecState({
      problemId,
      runResult: null,
      submissionResult: null,
      lastAction: 'run',
      consoleTab: 'verdict',
    });

    try {
      const result = await api.runCode(problemId, language, code);
      setExecState((prev) => ({
        problemId,
        runResult: result,
        submissionResult: prev.problemId === problemId ? prev.submissionResult : null,
        lastAction: 'run',
        consoleTab: 'verdict',
      }));
    } catch (err: unknown) {
      setExecState((prev) => ({
        problemId,
        runResult: {
          problemId,
          language,
          status: 'RUNTIME_ERROR',
          runtimeMs: 0,
          passedTestCases: 0,
          totalTestCases: 0,
          compileError: err instanceof Error ? err.message : runErrorFallback,
          testCaseResults: [],
        },
        submissionResult: prev.problemId === problemId ? prev.submissionResult : null,
        lastAction: 'run',
        consoleTab: 'verdict',
      }));
    } finally {
      setIsRunning(false);
    }
  }, [problemId, language, code, isRunning, isSubmitting, onBeforeExecute, runErrorFallback]);

  const handleSubmit = useCallback(async () => {
    if (!problemId || isRunning || isSubmitting) return;
    onBeforeExecute?.();
    setIsSubmitting(true);
    setExecState({
      problemId,
      runResult: null,
      submissionResult: null,
      lastAction: 'submit',
      consoleTab: defaultSubmitTab,
    });

    try {
      const result = await api.submitCode(problemId, language, code);
      setExecState({
        problemId,
        runResult: null,
        submissionResult: result,
        lastAction: 'submit',
        consoleTab: defaultSubmitTab,
      });
      await onAfterSubmit?.(result);
    } catch (err: unknown) {
      setExecState({
        problemId,
        runResult: null,
        submissionResult: {
          submissionId: 'err_' + Date.now(),
          problemId,
          language,
          status: 'RUNTIME_ERROR',
          runtimeMs: 0,
          memoryMb: 0,
          beatsRuntimePercentile: 0,
          beatsMemoryPercentile: 0,
          passedTestCases: 0,
          totalTestCases: 0,
          submittedAt: new Date().toISOString(),
          compileError: err instanceof Error ? err.message : submitErrorFallback,
          testCaseResults: [],
        },
        lastAction: 'submit',
        consoleTab: defaultSubmitTab,
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [problemId, language, code, isRunning, isSubmitting, onBeforeExecute, defaultSubmitTab, onAfterSubmit, submitErrorFallback]);

  const clearResults = useCallback(() => {
    setExecState({
      problemId,
      runResult: null,
      submissionResult: null,
      lastAction: null,
      consoleTab: 'verdict',
    });
  }, [problemId]);

  const activeResult =
    current.lastAction === 'submit' ? current.submissionResult : current.runResult || current.submissionResult;

  return {
    isRunning,
    isSubmitting,
    runResult: current.runResult,
    submissionResult: current.submissionResult,
    lastAction: current.lastAction,
    consoleTab: current.consoleTab,
    setConsoleTab,
    activeResult,
    handleRun,
    handleSubmit,
    clearResults,
  };
}
