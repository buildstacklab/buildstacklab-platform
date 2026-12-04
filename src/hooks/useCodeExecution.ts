import { useState, useEffect, useCallback } from 'react';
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
  const [runResult, setRunResult] = useState<RunCodeResponseDto | null>(null);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResponseDto | null>(null);
  const [lastAction, setLastAction] = useState<'run' | 'submit' | null>(null);
  const [consoleTab, setConsoleTab] = useState<'verdict' | 'scenarios' | 'raw'>('verdict');

  useEffect(() => {
    setRunResult(null);
    setSubmissionResult(null);
    setLastAction(null);
  }, [problemId]);

  const handleRun = useCallback(async () => {
    if (!problemId || isRunning || isSubmitting) return;
    onBeforeExecute?.();
    setIsRunning(true);
    setRunResult(null);
    setSubmissionResult(null);
    setLastAction('run');
    setConsoleTab('verdict');

    try {
      const result = await api.runCode(problemId, language, code);
      setRunResult(result);
    } catch (err: unknown) {
      setRunResult({
        problemId,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        compileError: err instanceof Error ? err.message : runErrorFallback,
        testCaseResults: [],
      });
    } finally {
      setIsRunning(false);
    }
  }, [problemId, language, code, isRunning, isSubmitting, onBeforeExecute, runErrorFallback]);

  const handleSubmit = useCallback(async () => {
    if (!problemId || isRunning || isSubmitting) return;
    onBeforeExecute?.();
    setIsSubmitting(true);
    setRunResult(null);
    setSubmissionResult(null);
    setLastAction('submit');
    setConsoleTab(defaultSubmitTab);

    try {
      const result = await api.submitCode(problemId, language, code);
      setSubmissionResult(result);
      await onAfterSubmit?.(result);
    } catch (err: unknown) {
      setSubmissionResult({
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
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [problemId, language, code, isRunning, isSubmitting, onBeforeExecute, defaultSubmitTab, onAfterSubmit, submitErrorFallback]);

  const clearResults = useCallback(() => {
    setRunResult(null);
    setSubmissionResult(null);
    setLastAction(null);
  }, []);

  const activeResult = lastAction === 'submit' ? submissionResult : runResult || submissionResult;

  return {
    isRunning,
    isSubmitting,
    runResult,
    submissionResult,
    lastAction,
    consoleTab,
    setConsoleTab,
    activeResult,
    handleRun,
    handleSubmit,
    clearResults,
  };
}
