import React from 'react';
import {
  CheckCircle2,
  XCircle,
  ChevronRight,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  Check,
  RotateCw,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type { SubmissionRecordDto } from '../../services/api';

interface SubmissionsHistoryPanelProps {
  submissions: SubmissionRecordDto[];
  isLoading: boolean;
  expandedSubId: string | null;
  onToggleExpand: (id: string) => void;
  copiedSubId: string | null;
  onCopyCode: (id: string, code: string) => void;
  onRefresh?: () => void;
  onRestoreCode?: (code: string, language: string) => void;
  subtitleSubject?: string;
  emptyHint?: string;
  loadingLabel?: string;
  restoreLabel?: string;
  restoreDark?: boolean;
}

const STATUS_META: Record<string, { label: string; color: string }> = {
  ACCEPTED: { label: 'Accepted', color: '#059669' },
  COMPILATION_ERROR: { label: 'Compile Error', color: '#D97706' },
  RUNTIME_ERROR: { label: 'Runtime Error', color: '#DC2626' },
};

export const SubmissionsHistoryPanel: React.FC<SubmissionsHistoryPanelProps> = ({
  submissions,
  isLoading,
  expandedSubId,
  onToggleExpand,
  copiedSubId,
  onCopyCode,
  onRefresh,
  onRestoreCode,
  subtitleSubject = 'this challenge',
  emptyHint = 'Write your solution in the editor and submit to verify your implementation.',
  loadingLabel = 'Loading submissions...',
  restoreLabel = 'Restore in Editor',
  restoreDark = false,
}) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
      <div>
        <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', margin: 0 }}>Submission History</h3>
        <p style={{ fontSize: '11px', color: '#64748B', margin: '2px 0 0 0' }}>
          {submissions.length} {submissions.length === 1 ? 'submission' : 'submissions'} recorded for {subtitleSubject}
        </p>
      </div>
      {onRefresh && (
        <button type="button" onClick={onRefresh} disabled={isLoading} title="Refresh submissions" className="track-sub-refresh">
          <RotateCw size={11} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      )}
    </div>

    {isLoading && submissions.length === 0 ? (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '36px 0', gap: '8px', color: '#059669', fontSize: '12px' }}>
        <Loader2 size={16} className="animate-spin" />
        <span>{loadingLabel}</span>
      </div>
    ) : submissions.length === 0 ? (
      <div style={{ padding: '36px 16px', textAlign: 'center', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px dashed #CBD5E1' }}>
        <Clock size={28} color="#94A3B8" style={{ margin: '0 auto 8px auto', display: 'block' }} />
        <div style={{ fontSize: '13px', fontWeight: 700, color: '#1E293B', marginBottom: '4px' }}>No submissions yet</div>
        <div style={{ fontSize: '11px', color: '#64748B', maxWidth: '320px', margin: '0 auto', lineHeight: 1.4 }}>{emptyHint}</div>
      </div>
    ) : (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {submissions.map((sub) => {
          const isAccepted = sub.status === 'ACCEPTED';
          const isExpanded = expandedSubId === sub.id;
          const meta = STATUS_META[sub.status] || { label: 'Wrong Answer', color: '#DC2626' };

          return (
            <div key={sub.id} className="track-sub-card">
              <div
                onClick={() => onToggleExpand(sub.id)}
                className={`track-sub-card-head${isExpanded ? ' is-expanded' : ''}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {isExpanded ? <ChevronDown size={14} color="#64748B" /> : <ChevronRight size={14} color="#64748B" />}
                  {isAccepted ? <CheckCircle2 size={16} color="#059669" /> : <XCircle size={16} color={meta.color} />}
                  <span style={{ color: meta.color, fontWeight: 700, fontSize: '12px' }}>{meta.label}</span>
                  <span style={{ backgroundColor: '#F1F5F9', color: '#334155', padding: '2px 7px', borderRadius: '4px', fontSize: '10px', fontWeight: 600 }}>
                    {sub.language}
                  </span>
                  {sub.passedTestCases != null && sub.totalTestCases != null && (
                    <span
                      style={{
                        backgroundColor: isAccepted ? '#ECFDF5' : '#FEF2F2',
                        border: `1px solid ${isAccepted ? '#A7F3D0' : '#FECACA'}`,
                        color: isAccepted ? '#065F46' : '#DC2626',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 700,
                      }}
                    >
                      {sub.passedTestCases}/{sub.totalTestCases} Passed
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '11px', color: '#64748B' }}>
                  <span>{sub.runtimeMs} ms</span>
                  {sub.memoryMb != null && <span>{sub.memoryMb} MB</span>}
                  <span style={{ whiteSpace: 'nowrap' }}>
                    {new Date(sub.submittedAt).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              {isExpanded && (
                <div style={{ borderTop: '1px solid #E2E8F0', backgroundColor: '#F8FAFC', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {!isAccepted && sub.failedTestCaseInput && (
                    <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '6px', padding: '12px 14px', fontSize: '12px' }}>
                      <div style={{ color: '#DC2626', fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AlertTriangle size={14} color="#DC2626" />
                        <span>Failed Test Case Details</span>
                      </div>
                      <div style={{ color: '#64748B', fontSize: '11px', marginBottom: '2px' }}>Input Parameters</div>
                      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', padding: '6px 10px', borderRadius: '4px', marginBottom: '6px', color: '#0F172A', fontFamily: 'monospace' }}>
                        {sub.failedTestCaseInput}
                      </div>
                      {sub.failedTestCaseOutput && (
                        <>
                          <div style={{ color: '#64748B', fontSize: '11px', marginBottom: '2px' }}>Your Output</div>
                          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #FECACA', padding: '6px 10px', borderRadius: '4px', color: '#DC2626', marginBottom: '6px', fontFamily: 'monospace' }}>
                            {sub.failedTestCaseOutput}
                          </div>
                        </>
                      )}
                      {sub.failedTestCaseExpected && (
                        <>
                          <div style={{ color: '#64748B', fontSize: '11px', marginBottom: '2px' }}>Expected Output</div>
                          <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', padding: '6px 10px', borderRadius: '4px', color: '#059669', fontFamily: 'monospace' }}>
                            {sub.failedTestCaseExpected}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {sub.compileError && (
                    <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '6px', padding: '10px 12px' }}>
                      <div style={{ color: '#DC2626', fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>Error Output:</div>
                      <pre style={{ margin: 0, padding: '6px 8px', backgroundColor: '#FFFFFF', borderRadius: '4px', border: '1px solid #FECACA', fontSize: '11px', fontFamily: 'monospace', color: '#DC2626', whiteSpace: 'pre-wrap' }}>
                        {sub.compileError}
                      </pre>
                    </div>
                  )}

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontSize: '11px', fontWeight: 600 }}>
                        <Code2 size={13} />
                        <span>Submitted Code ({sub.language})</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button type="button" onClick={() => onCopyCode(sub.id, sub.code)} title="Copy submitted code" className="track-sub-refresh" style={{ padding: '2px 7px', borderRadius: '4px' }}>
                          {copiedSubId === sub.id ? <Check size={11} color="#059669" /> : <Copy size={11} />}
                          <span>{copiedSubId === sub.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        {onRestoreCode && (
                          <button
                            type="button"
                            onClick={() => onRestoreCode(sub.code, sub.language)}
                            title="Load this code into the editor"
                            style={{
                              backgroundColor: restoreDark ? '#000000' : '#ECFDF5',
                              border: `1px solid ${restoreDark ? '#000000' : '#A7F3D0'}`,
                              color: restoreDark ? '#FFFFFF' : '#059669',
                              borderRadius: '4px',
                              padding: '2px 7px',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            <RotateCw size={11} />
                            <span>{restoreLabel}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <pre className="track-sub-pre">{sub.code}</pre>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    )}
  </div>
);

export default SubmissionsHistoryPanel;
