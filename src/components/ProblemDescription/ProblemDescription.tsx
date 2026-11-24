import React, { useState, useEffect } from 'react';
import {
  FileText,
  BookOpen,
  FlaskConical,
  Clock,
  CheckCircle2,
  XCircle,
  Tag,
  Lock,
  Lightbulb,
  Code2,
  ChevronDown,
  ChevronRight,
  RotateCw,
  AlertTriangle,
  Copy,
  Check,
} from 'lucide-react';
import { ProblemDto, SubmissionRecordDto, TestCaseDto, UserStatsDto } from '../../services/api';

interface ProblemDescriptionProps {
  problem?: ProblemDto | null;
  isLoading?: boolean;
  submissions?: SubmissionRecordDto[];
  testCases?: TestCaseDto[];
  userStats?: UserStatsDto | null;
  onRefreshSubmissions?: () => void;
  activeTab?: 'description' | 'editorial' | 'solutions' | 'submissions';
  onTabChange?: (tab: 'description' | 'editorial' | 'solutions' | 'submissions') => void;
  onRestoreCode?: (code: string, language: string) => void;
}

export const ProblemDescription: React.FC<ProblemDescriptionProps> = ({
  problem,
  isLoading = false,
  submissions = [],
  testCases = [],
  userStats,
  onRefreshSubmissions,
  activeTab: controlledTab,
  onTabChange,
  onRestoreCode,
}) => {
  const [internalTab, setInternalTab] = useState<'description' | 'editorial' | 'solutions' | 'submissions'>('description');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: 'description' | 'editorial' | 'solutions' | 'submissions') => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const [expandedSubmissionId, setExpandedSubmissionId] = useState<string | null>(null);
  const [copiedSubId, setCopiedSubId] = useState<string | null>(null);
  const [showTopics, setShowTopics] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);

  // Auto-expand newest submission when submissions change
  useEffect(() => {
    if (submissions && submissions.length > 0) {
      setExpandedSubmissionId((prev) => {
        if (!prev || !submissions.some((s) => s.id === prev)) {
          return submissions[0].id;
        }
        return prev;
      });
    }
  }, [submissions]);

  const handleCopyCode = (id: string, codeText: string) => {
    try {
      navigator.clipboard.writeText(codeText);
      setCopiedSubId(id);
      setTimeout(() => setCopiedSubId(null), 2000);
    } catch (e) {
      console.warn('Clipboard copy failed:', e);
    }
  };

  const getDifficultyBadge = (difficulty?: string) => {
    const diff = (difficulty || 'EASY').toUpperCase();
    if (diff === 'EASY') {
      return { bg: '#F0FDF4', color: '#15803D', border: '#BBF7D0', label: 'Easy' };
    } else if (diff === 'MEDIUM') {
      return { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A', label: 'Medium' };
    } else {
      return { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA', label: 'Hard' };
    }
  };

  const badge = getDifficultyBadge(problem?.difficulty);

  const toggleExpand = (id: string) => {
    setExpandedSubmissionId((prev) => (prev === id ? null : id));
  };

  // Helper: Format math formulas from LaTeX syntax to clean unicode / readable math
  const formatMathText = (latex: string): string => {
    return latex
      .replace(/\\Delta/g, 'Δ')
      .replace(/\\cdot/g, ' × ')
      .replace(/\\times/g, ' × ')
      .replace(/\\log_2\((.*?)\)/g, 'log₂($1)')
      .replace(/\\log_2/g, 'log₂')
      .replace(/\\lfloor\s*(.*?)\s*\\rfloor/g, 'floor($1)')
      .replace(/\\lfloor/g, 'floor(')
      .replace(/\\rfloor/g, ')')
      .replace(/\\text\{([^}]+)\}/g, '$1')
      .replace(/\\mathrm\{([^}]+)\}/g, '$1')
      .replace(/\\mathbf\{([^}]+)\}/g, '$1')
      .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)')
      .replace(/\\sum_\{([^}]+)\}\^\{([^}]+)\}/g, '∑($1 to $2)')
      .replace(/\\sum/g, '∑')
      .replace(/\\le/g, '≤')
      .replace(/\\ge/g, '≥')
      .replace(/\\ne/g, '≠')
      .replace(/\\in/g, '∈')
      .replace(/\\alpha/g, 'α')
      .replace(/\\beta/g, 'β')
      .replace(/\\lambda/g, 'λ')
      .replace(/\\to/g, '→')
      .replace(/\\xrightarrow\{([^}]+)\}/g, ' ──[$1]──> ')
      .replace(/\\/g, '');
  };

  // Helper: Format inline markdown (`code`, $math$, **bold**, *italic*)
  const renderInlineMarkdown = (text: string): React.ReactNode[] => {
    const normalized = text
      .replace(/<code>(.*?)<\/code>/gi, '`$1`')
      .replace(/<strong>(.*?)<\/strong>/gi, '**$1**')
      .replace(/<b>(.*?)<\/b>/gi, '**$1**')
      .replace(/<em>(.*?)<\/em>/gi, '*$1*')
      .replace(/<i>(.*?)<\/i>/gi, '*$1*');

    // Tokenize: block math ($$...$$), inline math ($...$), code (`...`), bold (**...**), italic (*...*)
    const tokenRegex = /(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
    const parts = normalized.split(tokenRegex);

    return parts.map((part, index) => {
      // 1. Block Math: $$...$$
      if (part.startsWith('$$') && part.endsWith('$$') && part.length >= 4) {
        const mathContent = part.slice(2, -2).trim();
        return (
          <div
            key={index}
            style={{
              margin: '12px auto',
              padding: '8px 16px',
              backgroundColor: '#F7F6F5',
              border: '1px solid #E3E1DE',
              borderRadius: '6px',
              textAlign: 'center',
              color: '#191919',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '13px',
              fontWeight: 600,
              letterSpacing: '0.3px',
              width: 'fit-content',
              maxWidth: '100%',
              overflowX: 'auto',
            }}
          >
            {formatMathText(mathContent)}
          </div>
        );
      }

      // 2. Inline Math: $...$
      if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
        const mathContent = part.slice(1, -1).trim();
        return (
          <span
            key={index}
            style={{
              color: '#191919',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '12.5px',
              fontWeight: 600,
              padding: '1px 5px',
              backgroundColor: '#F0EEEB',
              borderRadius: '4px',
              border: '1px solid #E3E1DE',
              display: 'inline-block',
              margin: '0 2px',
            }}
          >
            {formatMathText(mathContent)}
          </span>
        );
      }

      // 3. Inline Code: `...`
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return (
          <code
            key={index}
            style={{
              backgroundColor: '#F0EEEB',
              padding: '2px 6px',
              borderRadius: '4px',
              color: '#191919',
              border: '1px solid #E3E1DE',
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '12px',
              fontWeight: 500,
            }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }

      // 4. Bold: **...**
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        return (
          <strong key={index} style={{ color: '#000000', fontWeight: 600 }}>
            {renderInlineMarkdown(part.slice(2, -2))}
          </strong>
        );
      }

      // 5. Italic: *...*
      if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        return (
          <em key={index} style={{ color: '#6B6966' }}>
            {renderInlineMarkdown(part.slice(1, -1))}
          </em>
        );
      }

      return part;
    });
  };

  // Helper: Format multi-line / multi-paragraph problem descriptions
  const renderDescription = (rawText?: string) => {
    if (!rawText || !rawText.trim()) {
      return (
        <div style={{ color: '#8a8a8a', fontStyle: 'italic', marginBottom: '20px' }}>
          No description provided for this problem.
        </div>
      );
    }

    const paragraphs = rawText.split(/\n\s*\n/).filter((p) => p.trim().length > 0);

    return (
      <div style={{ color: '#191919', fontSize: '13.5px', marginBottom: '24px' }}>
        {paragraphs.map((para, pIdx) => {
          const lines = para.split('\n');
          return (
            <p
              key={pIdx}
              style={{
                margin: pIdx === paragraphs.length - 1 ? 0 : '0 0 14px 0',
                lineHeight: '1.65',
              }}
            >
              {lines.map((line, lIdx) => (
                <React.Fragment key={lIdx}>
                  {lIdx > 0 && <br />}
                  {renderInlineMarkdown(line)}
                </React.Fragment>
              ))}
            </p>
          );
        })}
      </div>
    );
  };

  // Filter sample testcases for the Examples section
  const sampleTestCases = (testCases || []).filter(
    (tc) => tc.sample === true || tc.isSample === true
  );
  const displayExamples =
    sampleTestCases.length > 0 ? sampleTestCases : (testCases || []).slice(0, 3);

  // Dynamic algorithm hint
  const getProblemHint = () => {
    if (problem?.tags && problem.tags.length > 0) {
      const tagStr = problem.tags.join(' ').toLowerCase();
      if (tagStr.includes('dynamic programming') || tagStr.includes('dp')) {
        return 'Identify overlapping subproblems and optimal substructure. Define your DP recurrence clearly and establish base cases.';
      }
      if (tagStr.includes('graph') || tagStr.includes('path') || tagStr.includes('tree')) {
        return 'Model the problem as a graph traversal (BFS / DFS / Adjacency List). Check transition constraints and track visited states to prevent cycles.';
      }
      if (tagStr.includes('hash table') || tagStr.includes('map')) {
        return 'Consider using a hash map or frequency array to achieve O(1) average lookup times.';
      }
      if (tagStr.includes('two pointers') || tagStr.includes('sliding window')) {
        return 'Maintain two pointer boundaries [left, right] and dynamically adjust them based on window validity.';
      }
    }
    return 'Carefully read the input formats, constraints, and sample testcases to identify edge cases and optimal time complexity.';
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      backgroundColor: '#FFFFFF',
      color: '#191919',
      borderRight: 'none',
      fontSize: '13px',
      overflow: 'hidden',
      fontFamily: "'Inter', sans-serif",
    }}>
      {/* Tab Navigation Header (Cognition Style) */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        height: '40px',
        backgroundColor: '#FFFFFF',
        borderBottom: '1px solid #E3E1DE',
        padding: '0 12px',
        gap: '4px',
      }}>
        <button
          type="button"
          onClick={() => setActiveTab('description')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: activeTab === 'description' ? 600 : 500,
            letterSpacing: '-0.01em',
            color: activeTab === 'description' ? '#000000' : '#6B6966',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'description' ? '2px solid #000000' : '2px solid transparent',
            cursor: 'pointer',
            transition: 'color 0.15s ease',
          }}
        >
          <FileText size={13} color={activeTab === 'description' ? '#000000' : '#6B6966'} />
          <span>Instructions</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('editorial')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: activeTab === 'editorial' ? 600 : 500,
            letterSpacing: '-0.01em',
            color: activeTab === 'editorial' ? '#000000' : '#6B6966',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'editorial' ? '2px solid #000000' : '2px solid transparent',
            cursor: 'pointer',
            transition: 'color 0.15s ease',
          }}
        >
          <BookOpen size={13} color={activeTab === 'editorial' ? '#000000' : '#6B6966'} />
          <span>Editorial</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('solutions')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: activeTab === 'solutions' ? 600 : 500,
            letterSpacing: '-0.01em',
            color: activeTab === 'solutions' ? '#000000' : '#6B6966',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'solutions' ? '2px solid #000000' : '2px solid transparent',
            cursor: 'pointer',
            transition: 'color 0.15s ease',
          }}
        >
          <FlaskConical size={13} color={activeTab === 'solutions' ? '#000000' : '#6B6966'} />
          <span>Solutions</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('submissions')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: activeTab === 'submissions' ? 600 : 500,
            letterSpacing: '-0.01em',
            color: activeTab === 'submissions' ? '#000000' : '#6B6966',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'submissions' ? '2px solid #000000' : '2px solid transparent',
            cursor: 'pointer',
            position: 'relative',
            transition: 'color 0.15s ease',
          }}
        >
          <Clock size={13} color={activeTab === 'submissions' ? '#000000' : '#6B6966'} />
          <span>Submissions</span>
          {submissions.length > 0 && (
            <span style={{
              backgroundColor: '#EAE7E3',
              color: '#191919',
              border: '1px solid #E3E1DE',
              fontSize: '10px',
              padding: '1px 5px',
              borderRadius: '10px',
              marginLeft: '2px',
              fontWeight: 600,
              fontFamily: "'JetBrains Mono', monospace",
            }}>
              {submissions.length}
            </span>
          )}
        </button>
      </div>

      {/* Main Content Body */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '20px 24px',
        lineHeight: '1.6',
        backgroundColor: '#FFFFFF',
        color: '#191919',
      }}>
        {activeTab === 'description' && (
          <div>
            {/* Title & Solved Status */}
            {(() => {
              const isSolved = Boolean(
                (userStats && problem && userStats.solvedProblemIds?.includes(problem.id)) ||
                submissions.some((s) => s.status === 'ACCEPTED')
              );

              return (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                  <h1 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: '#000000', letterSpacing: '-0.02em', fontFamily: "'Inter', sans-serif" }}>
                    {problem ? problem.title : 'No Assignment Selected'}
                  </h1>
                  {isSolved && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      backgroundColor: '#F0FDF4',
                      border: '1px solid #BBF7D0',
                      color: '#15803D',
                      padding: '3px 9px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: 600,
                      letterSpacing: '-0.01em',
                    }}>
                      <CheckCircle2 size={12} color="#15803D" />
                      <span>Solved</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Badges / Metadata Row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
              <span style={{
                backgroundColor: badge.bg,
                color: badge.color,
                border: `1px solid ${badge.border}`,
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '4px',
                letterSpacing: '-0.01em',
              }}>
                {badge.label}
              </span>

              {/* Acceptance Rate Badge */}
              <span style={{
                backgroundColor: '#F7F6F5',
                color: '#6B6966',
                border: '1px solid #E3E1DE',
                fontSize: '11px',
                fontWeight: 500,
                padding: '2px 8px',
                borderRadius: '4px',
                letterSpacing: '-0.01em',
              }}>
                Acceptance: <strong style={{ color: '#191919' }}>{problem?.acceptanceRate != null ? `${problem.acceptanceRate.toFixed(1)}%` : '—'}</strong>
              </span>

              <button
                type="button"
                onClick={() => setShowTopics((prev) => !prev)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '4px',
                  backgroundColor: showTopics ? '#000000' : '#F7F6F5',
                  color: showTopics ? '#FFFFFF' : '#191919',
                  border: showTopics ? '1px solid #000000' : '1px solid #E3E1DE',
                  borderRadius: '4px', padding: '3px 8px',
                  fontSize: '11px', cursor: 'pointer',
                  fontWeight: 500,
                  transition: 'all 0.15s ease',
                }}
              >
                <Tag size={12} color={showTopics ? '#FFFFFF' : '#6B6966'} />
                <span>Topics{problem?.tags && problem.tags.length > 0 ? ` (${problem.tags.length})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHint((prev) => !prev)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '4px',
                  backgroundColor: showHint ? '#000000' : '#F7F6F5',
                  color: showHint ? '#FFFFFF' : '#191919',
                  border: showHint ? '1px solid #000000' : '1px solid #E3E1DE',
                  borderRadius: '4px', padding: '3px 8px',
                  fontSize: '11px', cursor: 'pointer',
                  fontWeight: 500,
                  transition: 'all 0.15s ease',
                }}
              >
                <Lightbulb size={12} color={showHint ? '#FFFFFF' : '#6B6966'} />
                <span>Hint</span>
              </button>
            </div>

            {/* Expanded Topics Tags */}
            {showTopics && problem?.tags && problem.tags.length > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
                {problem.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    style={{
                      backgroundColor: '#EAE7E3',
                      color: '#191919',
                      borderRadius: '4px',
                      padding: '3px 8px',
                      fontSize: '11px',
                      fontWeight: 500,
                      border: '1px solid #E3E1DE',
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {/* Expanded Hint Box */}
            {showHint && (
              <div
                style={{
                  backgroundColor: '#F7F6F5',
                  border: '1px solid #E3E1DE',
                  borderRadius: '6px',
                  padding: '12px 14px',
                  marginBottom: '16px',
                  fontSize: '12.5px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, marginBottom: '4px', color: '#000000' }}>
                  <Lightbulb size={13} color="#000000" />
                  <span>Instructor Hint</span>
                </div>
                <div style={{ color: '#191919', lineHeight: '1.5' }}>
                  {getProblemHint()}
                </div>
              </div>
            )}

            {/* Dynamic Problem Statement */}
            {renderDescription(problem?.description)}

            {/* Dynamic Examples from Sample Test Cases */}
            {displayExamples.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                {displayExamples.map((tc, idx) => (
                  <div key={tc.id || idx} style={{ marginBottom: '16px' }}>
                    <div style={{ fontWeight: 600, color: '#000000', marginBottom: '6px', fontSize: '12.5px' }}>
                      Example {idx + 1}:
                    </div>
                    <div
                      style={{
                        backgroundColor: '#F7F6F5',
                        border: '1px solid #E3E1DE',
                        borderLeft: '3px solid #000000',
                        padding: '10px 14px',
                        borderRadius: '0 6px 6px 0',
                        fontSize: '12.5px',
                        fontFamily: "'JetBrains Mono', monospace",
                      }}
                    >
                      <div style={{ marginBottom: '4px', wordBreak: 'break-word' }}>
                        <strong style={{ color: '#6B6966' }}>Input: </strong>
                        <span style={{ color: '#191919' }}>{tc.input}</span>
                      </div>
                      <div style={{ marginBottom: tc.explanation ? '4px' : '0', wordBreak: 'break-word' }}>
                        <strong style={{ color: '#6B6966' }}>Output: </strong>
                        <span style={{ color: '#191919' }}>{tc.expectedOutput}</span>
                      </div>
                      {tc.explanation && (
                        <div style={{ wordBreak: 'break-word' }}>
                          <strong style={{ color: '#6B6966' }}>Explanation: </strong>
                          <span style={{ color: '#4A4845' }}>{tc.explanation}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Dynamic Constraints */}
            {problem?.constraints && problem.constraints.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ fontWeight: 600, color: '#000000', marginBottom: '8px', fontSize: '13px' }}>Constraints:</div>
                <ul style={{ margin: 0, paddingLeft: '20px', color: '#191919', fontSize: '12.5px' }}>
                  {problem.constraints.map((c, idx) => (
                    <li key={idx} style={{ marginBottom: '5px' }}>
                      <code
                        style={{
                          backgroundColor: '#F0EEEB',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          color: '#191919',
                          border: '1px solid #E3E1DE',
                          fontFamily: "'JetBrains Mono', monospace",
                          fontWeight: 500,
                        }}
                      >
                        {c}
                      </code>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {activeTab === 'editorial' && (
          <div style={{ padding: '4px 0' }}>
            <h2 style={{ fontSize: '15px', color: '#000000', marginBottom: '12px', fontWeight: 600 }}>
              {problem ? `${problem.title} - Editorial Approach` : 'Editorial Approach'}
            </h2>
            <div style={{ color: '#191919', fontSize: '13px', lineHeight: '1.6' }}>
              <p style={{ marginBottom: '10px' }}>
                <strong style={{ color: '#000000' }}>Optimal Algorithmic Strategy:</strong>
              </p>
              <p style={{ marginBottom: '10px', color: '#4A4845' }}>
                Analyze the input constraints and target boundaries. Determine whether a linear <code>O(N)</code>, log-linear <code>O(N log N)</code>, or polynomial approach is required to satisfy execution time limits without exceeding memory budgets.
              </p>
              {problem?.tags && problem.tags.length > 0 && (
                <div style={{ marginBottom: '10px', padding: '10px 12px', backgroundColor: '#F7F6F5', borderRadius: '6px', border: '1px solid #E3E1DE' }}>
                  <span style={{ color: '#6B6966', fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Recommended Patterns:</span>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {problem.tags.map((tag) => (
                      <span key={tag} style={{ backgroundColor: '#EAE7E3', color: '#191919', fontSize: '11px', fontWeight: 500, padding: '2px 8px', borderRadius: '4px', border: '1px solid #E3E1DE' }}>
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <p style={{ margin: 0, color: '#4A4845' }}>
                Break the implementation down into:
                <br />1. Input format parsing and state initialization.
                <br />2. Core algorithmic transformation adhering to all constraints.
                <br />3. Edge case validation (empty inputs, single elements, extreme boundaries).
              </p>
            </div>
          </div>
        )}

        {activeTab === 'solutions' && (
          <div style={{ padding: '4px 0' }}>
            <h2 style={{ fontSize: '15px', color: '#000000', marginBottom: '12px', fontWeight: 600 }}>
              {problem ? `${problem.title} - Solution Approaches` : 'Solution Approaches'}
            </h2>
            <div style={{ color: '#191919', fontSize: '13px', lineHeight: '1.6' }}>
              <p style={{ marginBottom: '10px' }}>
                <strong style={{ color: '#000000' }}>1. Optimal Verified Solution</strong>:
                <br />
                <span style={{ color: '#4A4845', fontSize: '12px' }}>
                  Target time complexity matching constraints, utilizing efficient memory structures and minimal allocation overhead.
                </span>
              </p>
              <p style={{ marginBottom: '10px' }}>
                <strong style={{ color: '#000000' }}>2. Idiomatic Multi-Language Support</strong>:
                <br />
                <span style={{ color: '#4A4845', fontSize: '12px' }}>
                  Solutions can be implemented in {problem?.starterTemplates ? Object.keys(problem.starterTemplates).join(', ') : 'Java, Python3, JavaScript'} using clean OOP patterns.
                </span>
              </p>
              <p style={{ margin: 0 }}>
                <strong style={{ color: '#000000' }}>3. Test Case Validation</strong>:
                <br />
                <span style={{ color: '#4A4845', fontSize: '12px' }}>
                  Run your code against all sample test cases before submitting to ensure correctness and adherence to return types.
                </span>
              </p>
            </div>
          </div>
        )}

        {activeTab === 'submissions' && (
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <h2 style={{ fontSize: '15px', color: '#000000', margin: 0, fontWeight: 600 }}>
                Submissions ({submissions.length})
              </h2>
              {onRefreshSubmissions && (
                <button
                  type="button"
                  onClick={onRefreshSubmissions}
                  title="Refresh Submissions"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    color: '#191919',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCw size={12} />
                  <span>Refresh</span>
                </button>
              )}
            </div>

            {submissions.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '30px 16px',
                color: '#64748B',
                backgroundColor: '#F8FAFC',
                borderRadius: '8px',
                border: '1px dashed #CBD5E1',
              }}>
                <Clock size={28} style={{ marginBottom: '8px', opacity: 0.6 }} />
                <p style={{ margin: 0, fontSize: '13px' }}>No submissions yet for this problem.</p>
                <p style={{ margin: '4px 0 0 0', fontSize: '11px' }}>Click "Run" or "Submit" to evaluate code and track your progress.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {submissions.map((sub) => {
                  const isAccepted = sub.status === 'ACCEPTED';
                  const isExpanded = expandedSubmissionId === sub.id;
                  const statusLabel =
                    sub.status === 'ACCEPTED'
                      ? 'Accepted'
                      : sub.status === 'COMPILATION_ERROR'
                      ? 'Compile Error'
                      : sub.status === 'RUNTIME_ERROR'
                      ? 'Runtime Error'
                      : 'Wrong Answer';
                  const statusColor =
                    sub.status === 'ACCEPTED'
                      ? '#059669'
                      : sub.status === 'COMPILATION_ERROR'
                      ? '#D97706'
                      : '#DC2626';

                  return (
                    <div
                      key={sub.id}
                      style={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '6px',
                        overflow: 'hidden',
                        transition: 'border-color 0.15s ease',
                      }}
                    >
                      <div
                        onClick={() => toggleExpand(sub.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 14px',
                          cursor: 'pointer',
                          userSelect: 'none',
                          backgroundColor: isExpanded ? '#F8FAFC' : '#FFFFFF',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          {isExpanded ? <ChevronDown size={14} color="#64748B" /> : <ChevronRight size={14} color="#64748B" />}
                          {isAccepted ? (
                            <CheckCircle2 size={16} color="#059669" />
                          ) : (
                            <XCircle size={16} color={statusColor} />
                          )}
                          <span style={{
                            color: statusColor,
                            fontWeight: 700,
                            fontSize: '13px',
                          }}>
                            {statusLabel}
                          </span>
                          <span style={{
                            backgroundColor: '#F1F5F9',
                            color: '#334155',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}>
                            {sub.language}
                          </span>
                          {sub.passedTestCases != null && sub.totalTestCases != null && (
                            <span style={{
                              backgroundColor: isAccepted ? '#ECFDF5' : '#FEF2F2',
                              border: `1px solid ${isAccepted ? '#A7F3D0' : '#FECACA'}`,
                              color: isAccepted ? '#065F46' : '#DC2626',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 700,
                            }}>
                              {sub.passedTestCases}/{sub.totalTestCases} Passed
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '12px', color: '#64748B' }}>
                          <span>{sub.runtimeMs} ms</span>
                          <span>{sub.memoryMb} MB</span>
                          <span style={{ fontSize: '11px' }}>
                            {new Date(sub.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </div>
                      </div>

                      {/* Expandable Submission Details (LeetCode Style) */}
                      {isExpanded && (
                        <div style={{
                          borderTop: '1px solid #E2E8F0',
                          backgroundColor: '#F8FAFC',
                          padding: '14px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '12px',
                        }}>
                          {/* Top Status & Metrics Card */}
                          <div style={{
                            backgroundColor: '#FFFFFF',
                            border: `1px solid ${isAccepted ? '#BBF7D0' : '#FECACA'}`,
                            borderRadius: '6px',
                            padding: '12px 14px',
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {isAccepted ? (
                                  <CheckCircle2 size={18} color="#059669" />
                                ) : (
                                  <XCircle size={18} color={statusColor} />
                                )}
                                <div>
                                  <div style={{ fontSize: '14px', fontWeight: 700, color: statusColor }}>
                                    {statusLabel}
                                  </div>
                                  {sub.passedTestCases != null && sub.totalTestCases != null && (
                                    <div style={{ fontSize: '11px', color: '#64748B', marginTop: '1px' }}>
                                      {sub.passedTestCases} / {sub.totalTestCases} Testcases Passed
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
                                <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', padding: '3px 8px', borderRadius: '4px' }}>
                                  <span style={{ color: '#64748B' }}>Runtime: </span>
                                  <strong style={{ color: '#0F172A' }}>{sub.runtimeMs} ms</strong>
                                </div>
                                <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', padding: '3px 8px', borderRadius: '4px' }}>
                                  <span style={{ color: '#64748B' }}>Memory: </span>
                                  <strong style={{ color: '#0F172A' }}>{sub.memoryMb} MB</strong>
                                </div>
                              </div>
                            </div>

                            {/* Pass rate bar */}
                            {sub.passedTestCases != null && sub.totalTestCases != null && (
                              <div style={{ marginTop: '10px' }}>
                                <div style={{ height: '4px', backgroundColor: '#E2E8F0', borderRadius: '2px', overflow: 'hidden' }}>
                                  <div style={{
                                    height: '100%',
                                    width: `${Math.round((sub.passedTestCases / Math.max(1, sub.totalTestCases)) * 100)}%`,
                                    backgroundColor: isAccepted ? '#10B981' : '#EF4444',
                                  }} />
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Failing Testcase Details if Wrong Answer */}
                          {!isAccepted && sub.failedTestCaseInput && (
                            <div style={{
                              backgroundColor: '#FEF2F2',
                              border: '1px solid #FECACA',
                              borderRadius: '6px',
                              padding: '12px 14px',
                              fontSize: '12px',
                            }}>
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

                          {/* Compile Error Details */}
                          {sub.compileError && (
                            <div style={{
                              backgroundColor: '#FEF2F2',
                              border: '1px solid #FECACA',
                              borderRadius: '6px',
                              padding: '12px 14px',
                            }}>
                              <div style={{ color: '#DC2626', fontSize: '11px', fontWeight: 600, marginBottom: '4px' }}>
                                Error Output:
                              </div>
                              <pre style={{
                                margin: 0,
                                padding: '8px 10px',
                                backgroundColor: '#FFFFFF',
                                borderRadius: '4px',
                                border: '1px solid #FECACA',
                                fontSize: '12px',
                                fontFamily: "Consolas, Menlo, Monaco, 'Courier New', monospace",
                                color: '#DC2626',
                                whiteSpace: 'pre-wrap',
                              }}>
                                {sub.compileError}
                              </pre>
                            </div>
                          )}

                          {/* Submitted Code Block */}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#64748B', fontSize: '11px', fontWeight: 600 }}>
                                <Code2 size={13} />
                                <span>Submitted Code ({sub.language})</span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleCopyCode(sub.id, sub.code)}
                                  title="Copy submitted code"
                                  style={{
                                    backgroundColor: '#FFFFFF',
                                    border: '1px solid #CBD5E1',
                                    color: '#475569',
                                    borderRadius: '4px',
                                    padding: '2px 8px',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                  }}
                                >
                                  {copiedSubId === sub.id ? <Check size={11} color="#059669" /> : <Copy size={11} />}
                                  <span>{copiedSubId === sub.id ? 'Copied' : 'Copy'}</span>
                                </button>
                                {onRestoreCode && (
                                  <button
                                    type="button"
                                    onClick={() => onRestoreCode(sub.code, sub.language)}
                                    title="Load this code into the editor"
                                    style={{
                                      backgroundColor: '#000000',
                                      border: '1px solid #000000',
                                      color: '#FFFFFF',
                                      borderRadius: '4px',
                                      padding: '2px 8px',
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                    }}
                                  >
                                    <RotateCw size={11} />
                                    <span>Load into Editor</span>
                                  </button>
                                )}
                              </div>
                            </div>
                            <pre style={{
                              margin: 0,
                              padding: '10px 12px',
                              backgroundColor: '#0F1117',
                              borderRadius: '6px',
                              border: '1px solid #1E222D',
                              fontSize: '12px',
                              fontFamily: "'JetBrains Mono', monospace",
                              color: '#F8F9FA',
                              overflowX: 'auto',
                              maxHeight: '260px',
                            }}>
                              {sub.code}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ProblemDescription;
