import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  Terminal,
  ChevronUp,
  Play,
  CloudUpload,
  Zap,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { SubmissionResponseDto, RunCodeResponseDto, TestCaseDto } from '../../services/api';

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
  const [liveProgress, setLiveProgress] = useState<number>(0);

  const sampleCases = testCases.filter((tc) => tc.sample === true || tc.isSample === true);
  const activeSampleCases = sampleCases.length > 0
    ? sampleCases
    : (testCases.length > 0 ? testCases.slice(0, 4) : FALLBACK_CASES);

  const [selectedCaseIndex, setSelectedCaseIndex] = useState<number>(0);

  const allResults = submissionResult?.testCaseResults || [];
  const totalCasesCount = submissionResult?.totalTestCases || allResults.length || activeSampleCases.length;
  const passedCasesCount = submissionResult?.passedTestCases ?? allResults.filter((r) => r.passed).length;

  // Selected sample testcase to show details for
  const currentSampleCase = activeSampleCases[selectedCaseIndex] || activeSampleCases[0];

  const currentResult = submissionResult?.testCaseResults?.find(
    (res) => res.testCaseId === currentSampleCase?.id || res.input === currentSampleCase?.input
  );

  // Identify failing testcase if any
  const failedResult =
    allResults.find((res) => !res.passed) ||
    (submissionResult && 'failedTestCaseInput' in submissionResult && (submissionResult as any).failedTestCaseInput
      ? {
          input: (submissionResult as any).failedTestCaseInput,
          actualOutput: (submissionResult as any).failedTestCaseOutput,
          expectedOutput: (submissionResult as any).failedTestCaseExpected,
          passed: false,
          testCaseId: 'Failed Testcase',
        }
      : undefined);

  const isFailedHiddenCase =
    submissionResult?.status === 'WRONG_ANSWER' &&
    failedResult &&
    !activeSampleCases.some((c) => c.id === failedResult.testCaseId || c.input === failedResult.input);

  // When submission / run completes or is running, switch to execution output tab
  useEffect(() => {
    if (isRunning || hasRun) {
      setActiveTab('result');
    }
  }, [isRunning, hasRun]);

  // Live progress ticker animation during execution
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isRunning) {
      setLiveProgress(12);
      interval = setInterval(() => {
        setLiveProgress((prev) => {
          if (prev >= 92) return 92;
          const jump = Math.floor(Math.random() * 8) + 4;
          return Math.min(92, prev + jump);
        });
      }, 70);
    } else {
      setLiveProgress(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRunning]);

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      backgroundColor: '#FFFFFF',
      color: '#191919',
      fontSize: '13px',
      overflow: 'hidden',
    }}>
      {/* Top Console Tab Navigation */}
      <div style={{
        height: '38px',
        backgroundColor: '#F7F6F5',
        borderBottom: '1px solid #E3E1DE',
        display: 'flex',
        alignItems: 'center',
        padding: '0 8px',
        gap: '4px',
      }}>
        <button
          type="button"
          onClick={() => setActiveTab('testcase')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '7px 12px',
            fontSize: '12px',
            fontWeight: 600,
            color: activeTab === 'testcase' ? '#000000' : '#6B6966',
            backgroundColor: activeTab === 'testcase' ? '#FFFFFF' : 'transparent',
            border: 'none',
            borderBottom: activeTab === 'testcase' ? '2px solid #000000' : '2px solid transparent',
            borderRadius: '4px 4px 0 0',
            cursor: 'pointer',
          }}
        >
          <CheckSquare size={14} color={activeTab === 'testcase' ? '#000000' : '#6B6966'} />
          <span>Testcase Inputs</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('result')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '7px 12px',
            fontSize: '12px',
            fontWeight: 600,
            color: activeTab === 'result' ? '#000000' : '#6B6966',
            backgroundColor: activeTab === 'result' ? '#FFFFFF' : 'transparent',
            border: 'none',
            borderBottom: activeTab === 'result' ? '2px solid #000000' : '2px solid transparent',
            borderRadius: '4px 4px 0 0',
            cursor: 'pointer',
          }}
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
            style={{
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '4px 10px',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              color: '#191919',
              border: '1px solid #E3E1DE',
              fontSize: '11px',
              fontWeight: 500,
              cursor: isRegeneratingTestCases ? 'not-allowed' : 'pointer',
              transition: 'all 0.15s ease',
              marginRight: '4px',
            }}
            onMouseEnter={(e) => {
              if (!isRegeneratingTestCases) e.currentTarget.style.backgroundColor = '#F7F6F5';
            }}
            onMouseLeave={(e) => {
              if (!isRegeneratingTestCases) e.currentTarget.style.backgroundColor = '#FFFFFF';
            }}
          >
            <RotateCcw size={11} className={isRegeneratingTestCases ? "animate-spin" : ""} color="#6B6966" />
            <span>{isRegeneratingTestCases ? 'Regenerating...' : 'Regenerate Testcases'}</span>
          </button>
        )}
      </div>

      {/* Console Content Area */}
      <div style={{
        flex: 1,
        padding: '16px',
        overflowY: 'auto',
        backgroundColor: '#FFFFFF',
      }}>
        {activeTab === 'result' ? (
          <div>
            {/* 1. LIVE TESTING STREAMING STATE */}
            {isRunning ? (
              <div style={{
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                borderRadius: '6px',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
              }}>
                <div style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '6px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  {executionType === 'run' ? (
                    <Play size={16} fill="#000000" color="#000000" />
                  ) : (
                    <Zap size={16} color="#000000" />
                  )}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
                      {executionType === 'run'
                        ? `Running Code against Sample Cases (${activeSampleCases.length} cases)`
                        : 'Submitting Assignment'}
                    </span>
                    <span style={{
                      fontSize: '11px',
                      color: '#191919',
                      fontWeight: 600,
                      backgroundColor: '#EAE7E3',
                      padding: '1px 8px',
                      borderRadius: '4px',
                      border: '1px solid #E3E1DE',
                    }}>
                      {executionType === 'run' ? 'Running...' : 'Judging...'}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '2px', marginBottom: '8px' }}>
                    {executionType === 'run'
                      ? 'Compiling and evaluating against visible sample testcases...'
                      : 'Evaluating submission against full test suite...'}
                  </div>
                  <div style={{ height: '4px', backgroundColor: '#E3E1DE', borderRadius: '2px', overflow: 'hidden' }}>
                    <div style={{
                      height: '100%',
                      width: `${liveProgress}%`,
                      backgroundColor: '#000000',
                      borderRadius: '2px',
                      transition: 'width 70ms linear',
                    }} />
                  </div>
                </div>
              </div>
            ) : hasRun && submissionResult ? (
              /* 2. COMPLETED EXECUTION RESULTS */
              submissionResult.status === 'COMPILATION_ERROR' ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                    <XCircle size={16} color="#DC2626" />
                    <span style={{ fontSize: '13px', fontWeight: 600, color: '#DC2626' }}>
                      Compilation Error
                    </span>
                  </div>

                  <div style={{
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    borderRadius: '6px',
                    padding: '12px 14px',
                    fontFamily: "Consolas, Menlo, Monaco, 'Courier New', monospace",
                    fontSize: '13px',
                    lineHeight: '1.5',
                    color: '#DC2626',
                    whiteSpace: 'pre-wrap',
                    overflowX: 'auto',
                  }}>
                    {submissionResult.compileError || 'Compilation error in Java code'}
                  </div>
                </div>
              ) : submissionResult.status === 'RUNTIME_ERROR' ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <AlertTriangle size={16} color="#DC2626" />
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#DC2626' }}>
                        Runtime Exception
                      </span>
                    </div>
                    <span style={{ fontSize: '12px', color: '#6B6966' }}>
                      Execution Time: <span style={{ color: '#191919', fontWeight: 600 }}>{submissionResult?.runtimeMs != null ? `${submissionResult.runtimeMs} ms` : '1.0 ms'}</span>
                    </span>
                  </div>

                  <div style={{
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    borderRadius: '6px',
                    padding: '12px 14px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '13px',
                    lineHeight: '1.5',
                    color: '#DC2626',
                    whiteSpace: 'pre-wrap',
                    overflowX: 'auto',
                  }}>
                    {submissionResult.compileError || 'Runtime exception occurred during execution'}
                  </div>
                </div>
              ) : (
                <>
                  {/* STATUS CARD (Compact, clean font size) */}
                  <div style={{
                    backgroundColor: submissionResult.status === 'ACCEPTED' ? '#F0FDF4' : '#FEF2F2',
                    border: `1px solid ${submissionResult.status === 'ACCEPTED' ? '#BBF7D0' : '#FECACA'}`,
                    borderRadius: '6px',
                    padding: '10px 14px',
                    marginBottom: '14px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {submissionResult.status === 'ACCEPTED' ? (
                          <CheckCircle2 size={16} color="#059669" />
                        ) : (
                          <XCircle size={16} color="#DC2626" />
                        )}
                        <div>
                          <div style={{
                            fontSize: '13px',
                            fontWeight: 600,
                            color: submissionResult.status === 'ACCEPTED' ? '#059669' : '#DC2626',
                          }}>
                            {submissionResult.status === 'ACCEPTED'
                              ? executionType === 'submit'
                                ? `Passed (${passedCasesCount} / ${totalCasesCount} Testcases Passed)`
                                : `Passed (${passedCasesCount} / ${activeSampleCases.length} Sample Cases Passed)`
                              : executionType === 'submit'
                                ? `Wrong Answer (${passedCasesCount} / ${totalCasesCount} Passed)`
                                : `Check Failed (${passedCasesCount} / ${activeSampleCases.length} Passed)`}
                          </div>
                        </div>
                      </div>

                      {/* Performance metrics & Submissions tab shortcut */}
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

                    {/* Pass Rate Progress Bar */}
                    <div style={{ marginTop: '8px' }}>
                      <div style={{ height: '4px', backgroundColor: '#E3E1DE', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{
                          height: '100%',
                          width: `${Math.round((passedCasesCount / Math.max(1, totalCasesCount)) * 100)}%`,
                          backgroundColor: submissionResult.status === 'ACCEPTED' ? '#10B981' : '#EF4444',
                        }} />
                      </div>
                    </div>
                  </div>

                  {/* Single Failing Test Case Banner (LeetCode style: shows exact mismatch if failure occurs) */}
                  {submissionResult.status === 'WRONG_ANSWER' && failedResult && (
                    <div style={{
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FECACA',
                      borderRadius: '6px',
                      padding: '12px 14px',
                      marginBottom: '14px',
                      fontSize: '12px',
                    }}>
                      <div style={{ color: '#DC2626', fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AlertTriangle size={14} color="#DC2626" />
                        <span>Failing Test Case {isFailedHiddenCase ? '(Hidden Test Case)' : ''}</span>
                      </div>
                      <div style={{ color: '#6B6966', fontSize: '11px', marginBottom: '2px' }}>Input Parameters</div>
                      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', padding: '6px 10px', borderRadius: '4px', marginBottom: '6px', color: '#191919', fontFamily: "'JetBrains Mono', monospace" }}>
                        {failedResult.input}
                      </div>
                      <div style={{ color: '#6B6966', fontSize: '11px', marginBottom: '2px' }}>Your Output</div>
                      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #FECACA', padding: '6px 10px', borderRadius: '4px', color: '#DC2626', marginBottom: '6px', fontFamily: "'JetBrains Mono', monospace" }}>
                        {failedResult.actualOutput}
                      </div>
                      <div style={{ color: '#6B6966', fontSize: '11px', marginBottom: '2px' }}>Expected Output</div>
                      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', padding: '6px 10px', borderRadius: '4px', color: '#059669', fontFamily: "'JetBrains Mono', monospace" }}>
                        {failedResult.expectedOutput}
                      </div>
                    </div>
                  )}

                  {/* Sample Test Case Tabs (LeetCode Model: strictly sample cases 1..N) */}
                  <div style={{ display: 'flex', gap: '6px', marginBottom: '14px', flexWrap: 'wrap' }}>
                    {activeSampleCases.map((tc, idx) => {
                      const tcRes = submissionResult?.testCaseResults?.find(
                        (r) => r.testCaseId === tc.id || r.input === tc.input
                      );
                      const isSelected = selectedCaseIndex === idx;

                      return (
                        <button
                          key={tc.id || idx}
                          type="button"
                          onClick={() => setSelectedCaseIndex(idx)}
                          style={{
                            padding: '5px 12px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            border: isSelected ? '1px solid #000000' : '1px solid #E3E1DE',
                            backgroundColor: isSelected ? '#F7F6F5' : '#FFFFFF',
                            color: isSelected ? '#000000' : '#6B6966',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            transition: 'all 0.12s ease',
                          }}
                        >
                          {hasRun && tcRes && (
                            <span style={{
                              width: '7px',
                              height: '7px',
                              borderRadius: '50%',
                              backgroundColor: tcRes.passed ? '#10B981' : '#DC2626',
                              display: 'inline-block',
                            }} />
                          )}
                          <span>Case {idx + 1}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Sample Case Details (Input / Your Output / Expected) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                      <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Input Parameters</div>
                      <div style={{
                        backgroundColor: '#F7F6F5',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '13px',
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                        wordBreak: 'break-all',
                      }}>
                        {currentSampleCase?.input}
                      </div>
                    </div>

                    <div>
                      <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Your Output</div>
                      <div style={{
                        backgroundColor: '#F7F6F5',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '13px',
                        minHeight: '34px',
                        display: 'flex',
                        alignItems: 'center',
                        color: hasRun && currentResult
                          ? (currentResult.passed !== false ? '#059669' : '#DC2626')
                          : '#6B6966',
                        fontStyle: hasRun && currentResult ? 'normal' : 'italic',
                        fontWeight: hasRun && currentResult ? 600 : 400,
                        border: '1px solid #E3E1DE',
                        wordBreak: 'break-all',
                      }}>
                        {hasRun && currentResult ? currentResult.actualOutput : '(not evaluated yet)'}
                      </div>
                    </div>

                    <div>
                      <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Expected Output</div>
                      <div style={{
                        backgroundColor: '#F7F6F5',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '13px',
                        color: '#059669',
                        fontWeight: 600,
                        border: '1px solid #E3E1DE',
                        wordBreak: 'break-all',
                      }}>
                        {currentSampleCase?.expectedOutput}
                      </div>
                    </div>
                  </div>
                </>
              )
            ) : (
              /* 3. INITIAL EMPTY STATE */
              <div>
                <div style={{
                  backgroundColor: '#F7F6F5',
                  border: '1px solid #E3E1DE',
                  borderRadius: '6px',
                  padding: '14px 16px',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Zap size={16} color="#000000" />
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, color: '#191919', fontSize: '13px' }}>
                      Ready to execute test cases
                    </div>
                    <div style={{ fontSize: '12px', color: '#6B6966', marginTop: '2px' }}>
                      Click <strong>Run Code</strong> for fast sample validation, or <strong>Submit Assignment</strong> to evaluate against the full test suite.
                    </div>
                  </div>
                </div>

                {/* Case Tabs with subtle dots */}
                <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
                  {activeSampleCases.map((tc, idx) => {
                    const isSelected = selectedCaseIndex === idx;

                    return (
                      <button
                        key={tc.id || idx}
                        type="button"
                        onClick={() => setSelectedCaseIndex(idx)}
                        style={{
                          padding: '5px 12px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: isSelected ? '1px solid #000000' : '1px solid #E3E1DE',
                          backgroundColor: isSelected ? '#F7F6F5' : '#FFFFFF',
                          color: isSelected ? '#000000' : '#6B6966',
                          transition: 'all 0.12s ease',
                        }}
                      >
                        <span>Case {idx + 1}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Case Details */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Input Parameters</div>
                    <div style={{
                      backgroundColor: '#F7F6F5',
                      padding: '9px 12px',
                      borderRadius: '6px',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '13px',
                      color: '#191919',
                      border: '1px solid #E3E1DE',
                    }}>
                      {currentSampleCase?.input}
                    </div>
                  </div>

                  <div>
                    <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Expected Output</div>
                    <div style={{
                      backgroundColor: '#F7F6F5',
                      padding: '9px 12px',
                      borderRadius: '6px',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '13px',
                      color: '#059669',
                      fontWeight: 600,
                      border: '1px solid #E3E1DE',
                    }}>
                      {currentSampleCase?.expectedOutput}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* TESTCASE INPUTS TAB */
          <div>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
              {activeSampleCases.map((tc, idx) => {
                const isSelected = selectedCaseIndex === idx;
                return (
                  <button
                    key={tc.id || idx}
                    type="button"
                    onClick={() => setSelectedCaseIndex(idx)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: isSelected ? '1px solid #000000' : '1px solid #E3E1DE',
                      backgroundColor: isSelected ? '#F7F6F5' : '#FFFFFF',
                      color: isSelected ? '#000000' : '#6B6966',
                      transition: 'all 0.12s ease',
                    }}
                  >
                    Case {idx + 1}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Input Parameters</div>
                <div style={{
                  backgroundColor: '#F7F6F5',
                  padding: '9px 12px',
                  borderRadius: '6px',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '13px',
                  color: '#191919',
                  border: '1px solid #E3E1DE',
                }}>
                  {currentSampleCase?.input}
                </div>
              </div>

              <div>
                <div style={{ color: '#6B6966', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Expected Output</div>
                <div style={{
                  backgroundColor: '#F7F6F5',
                  padding: '9px 12px',
                  borderRadius: '6px',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '13px',
                  color: '#059669',
                  fontWeight: 600,
                  border: '1px solid #E3E1DE',
                }}>
                  {currentSampleCase?.expectedOutput}
                </div>
              </div>

              {currentSampleCase?.explanation && (
                <div style={{ fontSize: '12px', color: '#6B6966' }}>
                  <em>Note: {currentSampleCase.explanation}</em>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Console Bottom Action Footer: Run Code | Submit Assignment */}
      <div style={{
        height: '48px',
        backgroundColor: '#F7F6F5',
        borderTop: '1px solid #E3E1DE',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#6B6966', fontSize: '12px', fontWeight: 600 }}>
          <ChevronUp size={14} />
          <span>Console & Submissions</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: '#FFFFFF',
              color: '#191919',
              border: '1px solid #E3E1DE',
              borderRadius: '6px',
              padding: '6px 14px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: isRunning ? 'not-allowed' : 'pointer',
              opacity: isRunning ? 0.6 : 1,
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => !isRunning && (e.currentTarget.style.backgroundColor = '#F0EEEB')}
            onMouseLeave={(e) => !isRunning && (e.currentTarget.style.backgroundColor = '#FFFFFF')}
          >
            <Play size={12} fill="#000000" color="#000000" />
            <span>{isRunning && executionType === 'run' ? 'Running...' : 'Run Code'}</span>
          </button>

          <button
            type="button"
            onClick={onSubmit}
            disabled={isRunning}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: '1px solid #000000',
              borderRadius: '6px',
              padding: '6px 16px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: isRunning ? 'not-allowed' : 'pointer',
              opacity: isRunning ? 0.6 : 1,
              boxShadow: 'none',
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => !isRunning && (e.currentTarget.style.backgroundColor = '#262626')}
            onMouseLeave={(e) => !isRunning && (e.currentTarget.style.backgroundColor = '#000000')}
          >
            <CloudUpload size={13} color="#FFFFFF" />
            <span>{isRunning && executionType === 'submit' ? 'Submitting...' : 'Submit Assignment'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default TestcaseConsole;
