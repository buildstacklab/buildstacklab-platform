import { useState, useCallback, useEffect } from 'react';
import api, { ProblemDto, SubmissionRecordDto, SubmissionResponseDto, RunCodeResponseDto, TestCaseDto } from '../services/api';

interface UseProblemExecutionOptions {
  currentProblemId: string;
  problem: ProblemDto | null;
  language: string;
  code: string;
  testCases: TestCaseDto[];
  setTestCases: (cases: TestCaseDto[]) => void;
  setSubmissions: (subs: SubmissionRecordDto[]) => void;
  activeEditorRef: React.MutableRefObject<{ problemId: string; language: string }>;
  flushBeforeRun: (targetProbId: string, targetLang: string, targetCode: string) => void;
  fetchUserStats: () => Promise<void>;
  setLeftTab: (tab: 'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions') => void;
  initialSubmission?: SubmissionRecordDto | null;
}

function buildInitialResultFromSubmission(sub?: SubmissionRecordDto | null): SubmissionResponseDto | null {
  if (!sub) return null;
  return {
    submissionId: sub.id,
    problemId: sub.problemId,
    language: sub.language,
    status: sub.status as SubmissionResponseDto['status'],
    runtimeMs: sub.runtimeMs,
    memoryMb: sub.memoryMb,
    beatsRuntimePercentile: 0,
    beatsMemoryPercentile: 0,
    passedTestCases: sub.passedTestCases,
    totalTestCases: sub.totalTestCases,
    submittedAt: sub.submittedAt,
    compileError: sub.compileError,
    failedTestCaseInput: sub.failedTestCaseInput,
    failedTestCaseOutput: sub.failedTestCaseOutput,
    failedTestCaseExpected: sub.failedTestCaseExpected,
    testCaseResults: [],
  };
}

/**
 * Manages Run/Submit execution state, fallback error payloads, and test-case regeneration.
 */
export function useProblemExecution({
  currentProblemId,
  problem,
  language,
  code,
  testCases,
  setTestCases,
  setSubmissions,
  activeEditorRef,
  flushBeforeRun,
  fetchUserStats,
  setLeftTab,
  initialSubmission,
}: UseProblemExecutionOptions) {
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isRegeneratingTestCases, setIsRegeneratingTestCases] = useState<boolean>(false);
  const [isRegenerateModalOpen, setIsRegenerateModalOpen] = useState<boolean>(false);
  const [regenerateToast, setRegenerateToast] = useState<string | null>(null);

  const [execState, setExecState] = useState<{
    problemId: string;
    hasRun: boolean;
    executionType: 'run' | 'submit';
    result: SubmissionResponseDto | RunCodeResponseDto | null;
  }>({
    problemId: currentProblemId,
    hasRun: Boolean(initialSubmission),
    executionType: 'run',
    result: buildInitialResultFromSubmission(initialSubmission),
  });

  // Reset local run banner when loaded submission state arrives/clears on problem switch
  const [prevInitSubId, setPrevInitSubId] = useState<string | undefined>(initialSubmission?.id);
  const [prevProblemId, setPrevProblemId] = useState<string>(currentProblemId);
  if (currentProblemId !== prevProblemId || initialSubmission?.id !== prevInitSubId) {
    setPrevProblemId(currentProblemId);
    setPrevInitSubId(initialSubmission?.id);
    setExecState({
      problemId: currentProblemId,
      hasRun: Boolean(initialSubmission),
      executionType: initialSubmission ? 'submit' : 'run',
      result: buildInitialResultFromSubmission(initialSubmission),
    });
  }

  useEffect(() => {
    if (!regenerateToast) return;
    const timer = window.setTimeout(() => setRegenerateToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [regenerateToast]);

  const mapFallbackCases = useCallback(
    (errMsg: string) =>
      testCases.map((tc) => ({
        testCaseId: tc.id,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        actualOutput: `Error: ${errMsg}`,
        passed: false,
        runtimeMs: 0,
      })),
    [testCases]
  );

  const refreshSubmissions = useCallback(
    async (targetProblemId?: string | unknown) => {
      const probId = typeof targetProblemId === 'string' && targetProblemId ? targetProblemId : currentProblemId;
      if (!probId) return;
      try {
        const list = await api.getSubmissions(probId);
        if (activeEditorRef.current.problemId === probId) {
          setSubmissions(list);
        }
      } catch (err) {
        console.warn('Failed to refresh submissions:', err);
      }
    },
    [currentProblemId, activeEditorRef, setSubmissions]
  );

  const handleRun = useCallback(async () => {
    const targetProbId = currentProblemId;
    const targetLang = language;
    const targetCode = code;
    if (!targetProbId) return;

    setIsRunning(true);
    setExecState({ problemId: targetProbId, hasRun: true, executionType: 'run', result: null });
    try {
      flushBeforeRun(targetProbId, targetLang, targetCode);
      const res = await api.runCode(targetProbId, targetLang, targetCode);
      if (activeEditorRef.current.problemId === targetProbId) {
        setExecState({ problemId: targetProbId, hasRun: true, executionType: 'run', result: res });
      }
    } catch (err) {
      if (activeEditorRef.current.problemId === targetProbId) {
        const errMsg = err instanceof Error ? err.message : 'Execution error';
        setExecState({
          problemId: targetProbId,
          hasRun: true,
          executionType: 'run',
          result: {
            problemId: targetProbId,
            language: targetLang,
            status: 'RUNTIME_ERROR',
            runtimeMs: 0,
            passedTestCases: 0,
            totalTestCases: testCases.length || 1,
            testCaseResults: mapFallbackCases(errMsg),
          },
        });
      }
    } finally {
      setIsRunning(false);
    }
  }, [currentProblemId, language, code, testCases.length, activeEditorRef, flushBeforeRun, mapFallbackCases]);

  const handleSubmit = useCallback(async () => {
    const targetProbId = currentProblemId;
    const targetLang = language;
    const targetCode = code;
    if (!targetProbId) return;

    setIsRunning(true);
    setExecState({ problemId: targetProbId, hasRun: true, executionType: 'submit', result: null });
    try {
      flushBeforeRun(targetProbId, targetLang, targetCode);
      const res = await api.submitCode(targetProbId, targetLang, targetCode);
      if (activeEditorRef.current.problemId === targetProbId) {
        setExecState({ problemId: targetProbId, hasRun: true, executionType: 'submit', result: res });
        setLeftTab('submissions');
      }
      await Promise.all([refreshSubmissions(targetProbId), fetchUserStats()]);
    } catch (err) {
      if (activeEditorRef.current.problemId === targetProbId) {
        const errMsg = err instanceof Error ? err.message : 'Submission failed';
        setExecState({
          problemId: targetProbId,
          hasRun: true,
          executionType: 'submit',
          result: {
            submissionId: 'sub_' + Date.now(),
            problemId: targetProbId,
            language: targetLang,
            status: 'RUNTIME_ERROR',
            runtimeMs: 0,
            memoryMb: 0,
            beatsRuntimePercentile: 0,
            beatsMemoryPercentile: 0,
            passedTestCases: 0,
            totalTestCases: testCases.length || 1,
            submittedAt: new Date().toISOString(),
            testCaseResults: mapFallbackCases(errMsg),
          },
        });
        setLeftTab('submissions');
      }
    } finally {
      setIsRunning(false);
    }
  }, [currentProblemId, language, code, testCases.length, activeEditorRef, flushBeforeRun, refreshSubmissions, fetchUserStats, mapFallbackCases, setLeftTab]);

  const problemId = problem?.id;
  const handleConfirmRegenerateTestCases = useCallback(async () => {
    if (!problemId) return;
    setIsRegeneratingTestCases(true);
    try {
      const freshCases = await api.regenerateProblemTestCases(problemId);
      setTestCases(freshCases);
      setExecState({ problemId, hasRun: false, executionType: 'run', result: null });
      setRegenerateToast(`Successfully regenerated and verified ${freshCases.length} test cases!`);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to regenerate test cases');
    } finally {
      setIsRegeneratingTestCases(false);
    }
  }, [problemId, setTestCases]);

  const scoped = execState.problemId === currentProblemId ? execState : null;

  return {
    isRunning,
    hasRun: scoped?.hasRun ?? false,
    executionType: scoped?.executionType ?? 'run',
    submissionResult: scoped?.result ?? null,
    isRegeneratingTestCases,
    isRegenerateModalOpen,
    setIsRegenerateModalOpen,
    regenerateToast,
    handleRun,
    handleSubmit,
    handleConfirmRegenerateTestCases,
    refreshSubmissions,
  };
}
