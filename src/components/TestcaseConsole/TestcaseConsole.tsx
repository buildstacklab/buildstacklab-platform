import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckSquare,
  Terminal,
  Play,
  CloudUpload,
  Zap,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { SubmissionResponseDto, RunCodeResponseDto, TestCaseDto, TestCaseResultDto } from '../../services/api';

interface TestcaseConsoleProps {
  onRun: () => void;
  onSubmit: () => void;
  hasRun: boolean;
  isRunning?: boolean;
  executionType?: 'run' | 'submit';
  submissionResult?: SubmissionResponseDto | RunCodeResponseDto | null;
  testCases?: TestCaseDto[];
  onRegenerateTestCases?: () => void;
  isRegeneratingTestCases?: boolean;
}

const FALLBACK_CASES: TestCaseDto[] = [
  { id: 'tc_1_1', problemId: '1', input: 'nums = [2,7,11,15], target = 9', expectedOutput: '[0,1]', sample: true },
  { id: 'tc_1_2', problemId: '1', input: 'nums = [3,2,4], target = 6', expectedOutput: '[1,2]', sample: true },
  { id: 'tc_1_3', problemId: '1', input: 'nums = [3,3], target = 6', expectedOutput: '[0,1]', sample: true },
];

const renderFieldBox = (label: string, value: React.ReactNode, variant?: 'error' | 'success') => (
  <div style={{ marginBottom: '12px' }}>
    <div style={{ fontSize: '11px', color: '#6B6966', fontWeight: 600, marginBottom: '4px' }}>{label}</div>
    <div className={`bsl-code-box${variant ? ` bsl-code-box--${variant}` : ''}`}>{value}</div>
  </div>
);

export const TestcaseConsole: React.FC<TestcaseConsoleProps> = ({
  onRun,
  onSubmit,
  hasRun,
  isRunning = false,
  executionType = 'run',
  submissionResult,
  testCases = [],
  onRegenerateTestCases,
  isRegeneratingTestCases = false,
}) => {
  const [activeTab, setActiveTab] = useState<'testcase' | 'result'>('result');
  const [prevRunning, setPrevRunning] = useState<boolean>(isRunning);
  const [prevHasRun, setPrevHasRun] = useState<boolean>(hasRun);
  const [liveProgress, setLiveProgress] = useState<number>(0);
  const [selectedCaseIndex, setSelectedCaseIndex] = useState<number>(0);

  if (isRunning !== prevRunning) {
    setPrevRunning(isRunning);
    if (isRunning) setActiveTab('result');
  }
  if (hasRun !== prevHasRun) {
    setPrevHasRun(hasRun);
    if (hasRun) setActiveTab('result');
  }

  const activeSampleCases = useMemo(() => {
    const samples = testCases.filter((tc) => tc.sample === true || tc.isSample === true);
    if (samples.length > 0) return samples;
    return testCases.length > 0 ? testCases.slice(0, 4) : FALLBACK_CASES;
  }, [testCases]);

  const allResults = useMemo(() => submissionResult?.testCaseResults || [], [submissionResult?.testCaseResults]);
  const totalCasesCount = submissionResult?.totalTestCases || allResults.length || activeSampleCases.length;
  const passedCasesCount = submissionResult?.passedTestCases ?? allResults.filter((r) => r.passed).length;

  const { byId, byInput } = useMemo(() => {
    const idMap = new Map<string, TestCaseResultDto>();
    const inputMap = new Map<string, TestCaseResultDto>();
    for (const res of allResults) {
      if (res.testCaseId && !idMap.has(res.testCaseId)) idMap.set(res.testCaseId, res);
      if (res.input && !inputMap.has(res.input)) inputMap.set(res.input, res);
    }
    return { byId: idMap, byInput: inputMap };
  }, [allResults]);

  const lookupResult = (tc?: TestCaseDto) =>
    tc ? byId.get(tc.id) ?? (tc.input ? byInput.get(tc.input) : undefined) : undefined;

  const currentSampleCase = activeSampleCases[selectedCaseIndex] || activeSampleCases[0];
  const currentResult = lookupResult(currentSampleCase);

  const failedResult = useMemo(() => {
    const direct = allResults.find((res) => !res.passed);
    if (direct) return direct;
    const legacy = submissionResult as (SubmissionResponseDto & {
      failedTestCaseInput?: string;
      failedTestCaseOutput?: string;
      failedTestCaseExpected?: string;
    }) | null | undefined;
    if (legacy?.failedTestCaseInput) {
      return {
        input: legacy.failedTestCaseInput,
        actualOutput: legacy.failedTestCaseOutput,
        expectedOutput: legacy.failedTestCaseExpected,
        passed: false,
        testCaseId: 'Failed Testcase',
      };
    }
    return undefined;
  }, [allResults, submissionResult]);

  const isFailedHiddenCase = Boolean(
    submissionResult?.status === 'WRONG_ANSWER' &&
    failedResult &&
    !activeSampleCases.some((c) => c.id === failedResult.testCaseId || c.input === failedResult.input)
  );

  const displayedProgress = isRunning ? Math.max(12, liveProgress) : 0;

  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(() => {
      setLiveProgress((prev) => {
        const base = prev < 12 ? 12 : prev;
        return base >= 92 ? 92 : Math.min(92, base + Math.floor(Math.random() * 8) + 4);
      });
    }, 70);
    return () => {
      clearInterval(interval);
      setLiveProgress(0);
    };
  }, [isRunning]);

  const renderCaseTabs = (showResultIcons: boolean) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
      {activeSampleCases.map((tc, idx) => {
        const res = showResultIcons ? lookupResult(tc) : undefined;
        return (
          <button
            key={tc.id || idx}
            type="button"
            onClick={() => setSelectedCaseIndex(idx)}
            className={`bsl-case-tab${selectedCaseIndex === idx ? ' is-active' : ''}`}
          >
            {res && (
              res.passed ? <CheckCircle2 size={12} color="#10B981" /> : <XCircle size={12} color="#DC2626" />
            )}
            <span>Case {idx + 1}</span>
          </button>
        );
      })}
    </div>
  );

  const renderErrorPanel = (title: string, icon: React.ReactNode, message: string, runtimeMs?: number) => (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', marginBottom: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {icon}
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#DC2626' }}>{title}</span>
        </div>
        {runtimeMs !== undefined && (
          <span style={{ fontSize: '12px', color: '#6B6966' }}>
            Execution Time:{' '}
            <span style={{ color: '#191919', fontWeight: 600 }}>
              {runtimeMs != null ? `${runtimeMs} ms` : '1.0 ms'}
            </span>
          </span>
        )}
      </div>
      <div className="bsl-error-pre">{message}</div>
    </div>
  );

  const isAccepted = submissionResult?.status === 'ACCEPTED';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#FFFFFF', color: '#191919', fontSize: '13px', overflow: 'hidden' }}>
      <div style={{ height: '38px', backgroundColor: '#F7F6F5', borderBottom: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', padding: '0 8px', gap: '4px' }}>
        <button
          type="button"
          onClick={() => setActiveTab('testcase')}
          className={`bsl-console-tab${activeTab === 'testcase' ? ' is-active' : ''}`}
        >
          <CheckSquare size={14} color={activeTab === 'testcase' ? '#000000' : '#6B6966'} />
          <span>Testcase Inputs</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('result')}
          className={`bsl-console-tab${activeTab === 'result' ? ' is-active' : ''}`}
        >
          <Terminal size={14} color={activeTab === 'result' ? '#000000' : '#6B6966'} />
          <span>Execution Output</span>
        </button>

        {onRegenerateTestCases && (
          <button
            type="button"
            onClick={onRegenerateTestCases}
            disabled={isRegeneratingTestCases}
            title="Verify problem constraints and regenerate accurate test cases with Groq AI"
            className="cognition-btn-secondary"
            style={{ marginLeft: 'auto', marginRight: '4px', padding: '4px 10px', fontSize: '11px', gap: '5px' }}
          >
            <RotateCcw size={11} className={isRegeneratingTestCases ? 'animate-spin' : ''} color="#6B6966" />
            <span>{isRegeneratingTestCases ? 'Regenerating...' : 'Regenerate Testcases'}</span>
          </button>
        )}
      </div>

      <div style={{ flex: 1, padding: '16px', overflowY: 'auto', backgroundColor: '#FFFFFF' }}>
        {activeTab === 'result' ? (
          <div>
            {isRunning ? (
              <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '34px', height: '34px', borderRadius: '6px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {executionType === 'run' ? <Play size={16} fill="#000000" color="#000000" /> : <Zap size={16} color="#000000" />}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
                      {executionType === 'run' ? `Running Code against Sample Cases (${activeSampleCases.length} cases)` : 'Submitting Assignment'}
                    </span>
                    <span style={{ fontSize: '11px', color: '#191919', fontWeight: 600, backgroundColor: '#EAE7E3', padding: '1px 8px', borderRadius: '4px', border: '1px solid #E3E1DE' }}>
                      {executionType === 'run' ? 'Running...' : 'Judging...'}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '2px', marginBottom: '8px' }}>
                    {executionType === 'run' ? 'Compiling and evaluating against visible sample testcases...' : 'Evaluating submission against full test suite...'}
                  </div>
                  <div style={{ height: '4px', backgroundColor: '#E3E1DE', borderRadius: '2px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${displayedProgress}%`, backgroundColor: '#000000', borderRadius: '2px', transition: 'width 70ms linear' }} />
                  </div>
                </div>
              </div>
            ) : hasRun && submissionResult ? (
              submissionResult.status === 'COMPILATION_ERROR' ? (
                renderErrorPanel('Compilation Error', <XCircle size={16} color="#DC2626" />, submissionResult.compileError || 'Compilation error in Java code')
              ) : submissionResult.status === 'RUNTIME_ERROR' ? (
                renderErrorPanel(
                  'Runtime Exception',
                  <AlertTriangle size={16} color="#DC2626" />,
                  submissionResult.compileError ||
                    submissionResult.testCaseResults?.[0]?.actualOutput ||
                    submissionResult.logs?.[0] ||
                    'Runtime exception occurred during execution',
                  submissionResult.runtimeMs
                )
              ) : (
                <>
                  <div style={{
                    backgroundColor: isAccepted ? '#F0FDF4' : '#FEF2F2',
                    border: `1px solid ${isAccepted ? '#BBF7D0' : '#FECACA'}`,
                    borderRadius: '6px',
                    padding: '10px 14px',
                    marginBottom: '14px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {isAccepted ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color="#DC2626" />}
                        <span style={{ fontSize: '13px', fontWeight: 600, color: isAccepted ? '#059669' : '#DC2626' }}>
                          {isAccepted
                            ? executionType === 'submit'
                              ? `Passed (${passedCasesCount} / ${totalCasesCount} Testcases Passed)`
                              : `Passed (${passedCasesCount} / ${activeSampleCases.length} Sample Cases Passed)`
                            : executionType === 'submit'
                              ? `Wrong Answer (${passedCasesCount} / ${totalCasesCount} Passed)`
                              : `Check Failed (${passedCasesCount} / ${activeSampleCases.length} Passed)`}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
                        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', padding: '3px 8px', borderRadius: '4px' }}>
                          <span style={{ color: '#6B6966' }}>Runtime: </span>
                          <strong style={{ color: '#191919' }}>{submissionResult.runtimeMs} ms</strong>
                        </div>
                        {'memoryMb' in submissionResult && submissionResult.memoryMb && (
                          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', padding: '3px 8px', borderRadius: '4px' }}>
                            <span style={{ color: '#6B6966' }}>Memory: </span>
                            <strong style={{ color: '#191919' }}>{submissionResult.memoryMb} MB</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '8px', height: '4px', backgroundColor: '#E3E1DE', borderRadius: '2px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${Math.round((passedCasesCount / Math.max(1, totalCasesCount)) * 100)}%`, backgroundColor: isAccepted ? '#10B981' : '#EF4444' }} />
                    </div>
                  </div>

                  {submissionResult.status === 'WRONG_ANSWER' && failedResult && (
                    <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '6px', padding: '12px 14px', marginBottom: '14px', fontSize: '12px' }}>
                      <div style={{ color: '#DC2626', fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AlertTriangle size={14} color="#DC2626" />
                        <span>Failing Test Case {isFailedHiddenCase ? '(Hidden Test Case)' : ''}</span>
                      </div>
                      {renderFieldBox('Input Parameters', failedResult.input)}
                      {renderFieldBox('Your Output', failedResult.actualOutput, 'error')}
                      {renderFieldBox('Expected Output', failedResult.expectedOutput, 'success')}
                    </div>
                  )}

                  {renderCaseTabs(true)}
                  {renderFieldBox('Input Parameters', currentResult?.input || currentSampleCase?.input || '—')}
                  {currentResult && renderFieldBox(
                    'Your Output',
                    currentResult.actualOutput || '(no output)',
                    currentResult.passed ? undefined : 'error'
                  )}
                  {renderFieldBox('Expected Output', currentResult?.expectedOutput || currentSampleCase?.expectedOutput || '—', 'success')}
                </>
              )
            ) : (
              <div>
                <div className="bsl-info-note">
                  <Play size={16} color="#000000" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#191919', marginBottom: '3px' }}>
                      Ready for Code Verification
                    </div>
                    <div style={{ fontSize: '12px', color: '#6B6966', lineHeight: 1.5 }}>
                      Sample cases will appear below for this assignment. Click{' '}
                      <strong style={{ color: '#000000' }}>Run Code</strong> to test against visible cases or{' '}
                      <strong style={{ color: '#000000' }}>Submit Assignment</strong> to run the full hidden suite.
                    </div>
                  </div>
                </div>
                {renderCaseTabs(false)}
                {renderFieldBox('Input Parameters', currentSampleCase?.input || '—')}
                {renderFieldBox('Expected Output', currentSampleCase?.expectedOutput || '—', 'success')}
              </div>
            )}
          </div>
        ) : (
          <div>
            {renderCaseTabs(false)}
            {renderFieldBox('Input Parameters', currentSampleCase?.input || '—')}
            {renderFieldBox('Expected Output', currentSampleCase?.expectedOutput || '—', 'success')}
            {currentSampleCase?.explanation && renderFieldBox('Explanation', currentSampleCase.explanation)}
          </div>
        )}
      </div>

      <div className="bsl-console-footer">
        <div style={{ fontSize: '12px', color: '#6B6966' }}>Execution Console</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            className="cognition-btn-secondary"
            style={{ opacity: isRunning ? 0.6 : 1, cursor: isRunning ? 'not-allowed' : 'pointer' }}
          >
            <Play size={13} fill="currentColor" />
            <span>{isRunning && executionType === 'run' ? 'Running...' : 'Run Code'}</span>
          </button>

          <button
            type="button"
            onClick={onSubmit}
            disabled={isRunning}
            className="cognition-btn-primary"
            style={{ opacity: isRunning ? 0.6 : 1, cursor: isRunning ? 'not-allowed' : 'pointer' }}
          >
            <CloudUpload size={14} />
            <span>{isRunning && executionType === 'submit' ? 'Submitting...' : 'Submit Assignment'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default TestcaseConsole;
