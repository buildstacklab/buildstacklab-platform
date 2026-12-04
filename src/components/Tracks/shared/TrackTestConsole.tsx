import React from 'react';
import { Play, Zap, Loader2, CheckCircle2, XCircle, Timer, RotateCcw } from 'lucide-react';
import type { RunCodeResponseDto, SubmissionResponseDto } from '../../../services/api';

interface TrackTestConsoleProps {
  consoleTab: 'verdict' | 'scenarios' | 'raw';
  onTabChange: (tab: 'verdict' | 'scenarios' | 'raw') => void;
  showRawTab?: boolean;
  isRunning: boolean;
  isSubmitting: boolean;
  hasTarget: boolean;
  activeResult: RunCodeResponseDto | SubmissionResponseDto | null;
  lastAction: 'run' | 'submit' | null;
  onRun: () => void;
  onSubmit: () => void;
  onRegenerateTestCases?: () => void;
  isRegeneratingTestCases?: boolean;
  runLabel?: string;
  runningLabel?: string;
  submitLabel?: string;
  submittingLabel?: string;
  scenariosTabLabel?: string;
  acceptedHeadline?: string;
  loadingSteps?: string[];
  emptyLines?: string[];
  harnessSpecText?: string;
}

export const TrackTestConsole: React.FC<TrackTestConsoleProps> = ({
  consoleTab,
  onTabChange,
  showRawTab = false,
  isRunning,
  isSubmitting,
  hasTarget,
  activeResult,
  lastAction,
  onRun,
  onSubmit,
  onRegenerateTestCases,
  isRegeneratingTestCases = false,
  runLabel = 'Run Tests',
  runningLabel = 'Running...',
  submitLabel = 'Submit Challenge',
  submittingLabel = 'Evaluating...',
  scenariosTabLabel,
  acceptedHeadline = 'ALL INVARIANTS VERIFIED (PASSED)',
  loadingSteps = ['Compiling implementation and running test harnesses...'],
  emptyLines = ['Click "Run Tests" or "Submit Challenge" to evaluate your implementation.'],
  harnessSpecText,
}) => {
  const busy = isRunning || isSubmitting;
  const subResult = activeResult as SubmissionResponseDto | null;

  return (
    <div className="track-panel-card" style={{ flex: 1 }}>
      <div className="track-console-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => onTabChange('verdict')}
            className={`track-tab-btn track-tab-btn--pill${consoleTab === 'verdict' ? ' is-active' : ''}`}
            style={{ fontSize: '11px', padding: '4px 10px' }}
          >
            Execution Verdict
          </button>
          <button
            type="button"
            onClick={() => onTabChange('scenarios')}
            className={`track-tab-btn track-tab-btn--pill${consoleTab === 'scenarios' ? ' is-active' : ''}`}
            style={{ fontSize: '11px', padding: '4px 10px' }}
          >
            {scenariosTabLabel || `Test Scenarios (${activeResult?.passedTestCases || 0}/${activeResult?.totalTestCases || 0})`}
          </button>
          {showRawTab && (
            <button
              type="button"
              onClick={() => onTabChange('raw')}
              className={`track-tab-btn track-tab-btn--pill${consoleTab === 'raw' ? ' is-active' : ''}`}
              style={{ fontSize: '11px', padding: '4px 10px' }}
            >
              Raw Logs{activeResult?.logs?.length ? ` (${activeResult.logs.length})` : ''}
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onRegenerateTestCases && (
            <button
              type="button"
              onClick={onRegenerateTestCases}
              disabled={busy || isRegeneratingTestCases || !hasTarget}
              className="cognition-btn-secondary"
              style={{ fontSize: '11.5px', padding: '5px 10px', gap: '5px' }}
              title="Regenerate test suite for this lab"
            >
              <RotateCcw size={11} className={isRegeneratingTestCases ? 'animate-spin' : ''} color="#191919" />
              <span>{isRegeneratingTestCases ? 'Regenerating...' : 'Regenerate Tests'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRun}
            disabled={busy || !hasTarget}
            className="cognition-btn-secondary"
            style={{ fontSize: '11.5px', padding: '5px 12px', gap: '5px' }}
          >
            {isRunning ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} color="#191919" />}
            <span>{isRunning ? runningLabel : runLabel}</span>
          </button>

          <button
            type="button"
            onClick={onSubmit}
            disabled={busy || !hasTarget}
            className="cognition-btn-primary"
            style={{ fontSize: '11.5px', padding: '5px 14px', gap: '6px' }}
          >
            {isSubmitting ? <Loader2 size={11} className="animate-spin" /> : <Zap size={11} />}
            <span>{isSubmitting ? submittingLabel : submitLabel}</span>
          </button>
        </div>
      </div>

      <div className="track-console-body">
        {busy ? (
          <div style={{ color: '#34D399', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Loader2 size={13} className="animate-spin" />
              <span>{loadingSteps[0]}</span>
            </div>
            {loadingSteps.slice(1).map((step, i) => (
              <div key={i}>• {step}</div>
            ))}
          </div>
        ) : activeResult ? (
          consoleTab === 'raw' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {activeResult.logs && activeResult.logs.length > 0 && (
                <div style={{ backgroundColor: '#0B1120', border: '1px solid #1E293B', borderRadius: '6px', padding: '8px 10px' }}>
                  <div style={{ fontSize: '10px', fontWeight: 700, color: '#38BDF8', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    HTTP / Runtime Trace ({activeResult.logs.length})
                  </div>
                  {activeResult.logs.map((line, i) => (
                    <div key={i} style={{ fontSize: '11px', color: '#E2E8F0', fontFamily: 'monospace', lineHeight: 1.5 }}>
                      {line}
                    </div>
                  ))}
                </div>
              )}
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', color: '#94A3B8' }}>
                {JSON.stringify(activeResult, null, 2)}
              </pre>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid #1E293B', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {activeResult.status === 'ACCEPTED' ? <CheckCircle2 size={16} color="#34D399" /> : <XCircle size={16} color="#F87171" />}
                  <span style={{ fontSize: '13px', fontWeight: 800, color: activeResult.status === 'ACCEPTED' ? '#34D399' : '#F87171' }}>
                    {activeResult.status === 'ACCEPTED' ? acceptedHeadline : activeResult.status}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#94A3B8', fontSize: '11px' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Timer size={12} />
                    {activeResult.runtimeMs} ms
                  </span>
                  <span>
                    Passed: {activeResult.passedTestCases} / {activeResult.totalTestCases}
                  </span>
                  {lastAction === 'submit' && subResult?.beatsRuntimePercentile !== undefined && (
                    <span style={{ color: '#38BDF8' }}>Percentile: {subResult.beatsRuntimePercentile}%</span>
                  )}
                </div>
              </div>

              {activeResult.compileError && (
                <pre style={{ color: '#F87171', whiteSpace: 'pre-wrap', margin: '0 0 10px 0' }}>{activeResult.compileError}</pre>
              )}

              {consoleTab === 'scenarios' ? (
                activeResult.testCaseResults?.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {activeResult.testCaseResults.map((tc, i) => (
                      <div
                        key={tc.testCaseId || i}
                        style={{
                          padding: '6px 8px',
                          borderRadius: '4px',
                          backgroundColor: tc.passed ? '#064E3B33' : '#7F1D1D33',
                          border: tc.passed ? '1px solid #065F46' : '1px solid #991B1B',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontWeight: 700, color: tc.passed ? '#34D399' : '#F87171' }}>
                            Scenario #{i + 1}{tc.testCaseId ? ` (${tc.testCaseId})` : ''}
                          </span>
                          <span style={{ color: '#94A3B8' }}>{tc.runtimeMs} ms</span>
                        </div>
                        <div style={{ color: '#CBD5E1', fontSize: '10px', marginTop: '2px' }}>Input: {tc.input}</div>
                        <div style={{ color: '#38BDF8', fontSize: '10px' }}>Expected: {tc.expectedOutput}</div>
                        <div style={{ color: tc.passed ? '#A7F3D0' : '#FECACA', fontSize: '10px' }}>Actual: {tc.actualOutput || 'None'}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ color: '#CBD5E1' }}>
                    {harnessSpecText || 'No scenario breakdown available yet for this run.'}
                  </div>
                )
              ) : (
                <div style={{ color: activeResult.status === 'ACCEPTED' ? '#34D399' : '#FCA5A5' }}>
                  <div style={{ fontWeight: 700 }}>
                    {activeResult.status === 'ACCEPTED'
                      ? '[AUTOGRADER SUCCESS] All test cases completed cleanly.'
                      : `[EXECUTION FAILED] ${activeResult.status}`}
                  </div>
                  <div>• Test scenarios passed: {activeResult.passedTestCases} / {activeResult.totalTestCases}</div>
                  <div>• Total runtime: {activeResult.runtimeMs} ms</div>
                  {activeResult.status !== 'ACCEPTED' && activeResult.testCaseResults?.[0]?.actualOutput && !activeResult.compileError && (
                    <div style={{ marginTop: '4px', color: '#F87171' }}>
                      Details: {activeResult.testCaseResults.find((t) => !t.passed)?.actualOutput || activeResult.testCaseResults[0].actualOutput}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        ) : (
          <div style={{ color: '#64748B', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {emptyLines.map((line, idx) => (
              <div key={idx}>{idx === 0 ? line : `• ${line}`}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default TrackTestConsole;
