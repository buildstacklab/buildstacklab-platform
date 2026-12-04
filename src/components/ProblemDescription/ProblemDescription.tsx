import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  FileText,
  BookOpen,
  FlaskConical,
  Clock,
  CheckCircle2,
  Tag,
  Lightbulb,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Check,
  Gamepad2,
  PenTool,
  Brain,
  ExternalLink,
  Minimize2,
  Image as ImageIcon,
  Layers,
} from 'lucide-react';
import api, { ProblemDto, SubmissionRecordDto, TestCaseDto, UserStatsDto } from '../../services/api';
import { getDifficultyStyle } from '../../utils/badgeStyles';
import { extractClipboardImages } from '../../utils/clipboardImages';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import { SubmissionsHistoryPanel } from '../Common/SubmissionsHistoryPanel';
import ProblemTagBar from '../Common/ProblemTagBar';
import { FormattedDescription } from './FormattedDescription';
import { GameIntuitionView } from './GameIntuitionView';
import { ProblemWhiteboard } from './ProblemWhiteboard';
import { ProblemIllustrationsCatalog } from './ProblemIllustrationsCatalog';

type ProblemTabId = 'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions';

interface ProblemDescriptionProps {
  problem?: ProblemDto | null;
  isLoading?: boolean;
  submissions?: SubmissionRecordDto[];
  testCases?: TestCaseDto[];
  userStats?: UserStatsDto | null;
  onRefreshSubmissions?: () => void;
  onOpenMindsEye?: () => void;
  activeTab?: ProblemTabId;
  onTabChange?: (tab: ProblemTabId) => void;
  onRestoreCode?: (code: string, language: string) => void;
  onSelectProblem?: (problemId: string) => void;
  onRegenerateTestCases?: () => void;
  isRegeneratingTestCases?: boolean;
  appliedTags?: string[];
  availableTags?: string[];
  systemTags?: string[];
  onToggleTag?: (tag: string) => void;
  onAddTag?: (tag: string) => void;
  onDeleteTagGlobally?: (tag: string) => void;
}

const HINT_RULES: Array<{ keywords: string[]; hint: string }> = [
  { keywords: ['dynamic programming', 'dp'], hint: 'Identify overlapping subproblems and optimal substructure. Define your DP recurrence clearly and establish base cases.' },
  { keywords: ['graph', 'path', 'tree'], hint: 'Model the problem as a graph traversal (BFS / DFS / Adjacency List). Check transition constraints and track visited states to prevent cycles.' },
  { keywords: ['hash table', 'map'], hint: 'Consider using a hash map or frequency array to achieve O(1) average lookup times.' },
  { keywords: ['two pointers', 'sliding window'], hint: 'Maintain two pointer boundaries [left, right] and dynamically adjust them based on window validity.' },
];

function getProblemHint(tags?: string[]): string {
  if (tags?.length) {
    const tagStr = tags.join(' ').toLowerCase();
    const matched = HINT_RULES.find((r) => r.keywords.some((kw) => tagStr.includes(kw)));
    if (matched) return matched.hint;
  }
  return 'Carefully read the input formats, constraints, and sample testcases to identify edge cases and optimal time complexity.';
}

export const ProblemDescription: React.FC<ProblemDescriptionProps> = React.memo(({
  problem,
  isLoading: _isLoading = false,
  submissions = [],
  testCases = [],
  userStats,
  onRefreshSubmissions,
  onOpenMindsEye,
  activeTab: controlledTab,
  onTabChange,
  onRestoreCode,
  onSelectProblem,
  onRegenerateTestCases,
  isRegeneratingTestCases = false,
  appliedTags = [],
  availableTags = [],
  systemTags,
  onToggleTag,
  onAddTag,
  onDeleteTagGlobally,
}) => {
  const [internalTab, setInternalTab] = useState<ProblemTabId>('description');
  const [isWhiteboardFloating, setIsWhiteboardFloating] = useState(false);
  const [isIllustrationFloating, setIsIllustrationFloating] = useState(false);
  const [illustrationCount, setIllustrationCount] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isTabMenuOpen, setIsTabMenuOpen] = useState(false);
  const [expandedSubmissionId, setExpandedSubmissionId] = useState<string | null>(() => submissions[0]?.id ?? null);
  const [showTopics, setShowTopics] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const tabListRef = useRef<HTMLDivElement>(null);
  const tabMenuRef = useRef<HTMLDivElement>(null);
  const copied = useClipboardFeedback<string>(2000);

  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = useCallback(
    (tab: ProblemTabId) => {
      setInternalTab(tab);
      onTabChange?.(tab);
    },
    [onTabChange]
  );

  const handleIllustrationCountChange = useCallback((cnt: number) => {
    setIllustrationCount((prev) => (prev === cnt ? prev : cnt));
  }, []);

  const checkScroll = useCallback(() => {
    const el = tabListRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);

  useEffect(() => {
    checkScroll();
    const el = tabListRef.current;
    if (!el) return;
    el.addEventListener('scroll', checkScroll, { passive: true });
    window.addEventListener('resize', checkScroll);
    return () => {
      el.removeEventListener('scroll', checkScroll);
      window.removeEventListener('resize', checkScroll);
    };
  }, [checkScroll, illustrationCount, submissions.length]);

  useEffect(() => {
    const activeBtn = tabListRef.current?.querySelector<HTMLElement>(`[data-tab="${activeTab}"]`);
    activeBtn?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    const timer = window.setTimeout(checkScroll, 350);
    return () => window.clearTimeout(timer);
  }, [activeTab, checkScroll]);

  useEffect(() => {
    if (!isTabMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (tabMenuRef.current && !tabMenuRef.current.contains(e.target as Node)) setIsTabMenuOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [isTabMenuOpen]);

  useEffect(() => {
    const problemId = problem?.id;
    if (!problemId) return;
    let mounted = true;
    api
      .getProblemIllustrations(problemId)
      .then((list) => {
        if (mounted) setIllustrationCount(list.length);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [problem?.id]);

  useEffect(() => {
    const problemId = problem?.id;
    if (!problemId) return;
    const handleGlobalPaste = async (e: ClipboardEvent) => {
      if (activeTab === 'illustrations') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const files = extractClipboardImages(e);
      if (files.length === 0) return;
      e.preventDefault();
      try {
        for (const file of files) await api.uploadProblemIllustration(problemId, file);
        const updated = await api.getProblemIllustrations(problemId);
        setIllustrationCount(updated.length);
        setActiveTab('illustrations');
      } catch (err) {
        console.error('Failed to paste image:', err);
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [problem?.id, activeTab, setActiveTab]);

  const effectiveExpandedSubId =
    expandedSubmissionId && submissions.some((s) => s.id === expandedSubmissionId)
      ? expandedSubmissionId
      : submissions[0]?.id ?? null;

  const badge = getDifficultyStyle(problem?.difficulty);
  const displayExamples = useMemo(() => {
    const samples = (testCases || []).filter((tc) => tc.sample === true || tc.isSample === true);
    return samples.length > 0 ? samples : (testCases || []).slice(0, 3);
  }, [testCases]);

  const tabItems: Array<{
    id: ProblemTabId;
    label: string;
    icon: React.ComponentType<{ size?: number; color?: string }>;
    badge?: number;
  }> = [
    { id: 'description', label: 'Instructions', icon: FileText },
    { id: 'whiteboard', label: 'Whiteboard', icon: PenTool },
    { id: 'illustrations', label: 'Illustrations', icon: ImageIcon, badge: problem?.id && illustrationCount > 0 ? illustrationCount : undefined },
    { id: 'game', label: 'Game Intuition', icon: Gamepad2 },
    { id: 'editorial', label: 'Editorial', icon: BookOpen },
    { id: 'solutions', label: 'Solutions', icon: FlaskConical },
    { id: 'submissions', label: 'Submissions', icon: Clock, badge: submissions.length > 0 ? submissions.length : undefined },
  ];

  const isSolved = Boolean((userStats && problem && userStats.solvedProblemIds?.includes(problem.id)) || submissions.some((s) => s.status === 'ACCEPTED'));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#FFFFFF', color: '#191919', fontSize: '13px', overflow: 'hidden', fontFamily: "'Inter', sans-serif" }}>
      <div style={{ display: 'flex', alignItems: 'center', height: '40px', backgroundColor: '#FFFFFF', borderBottom: '1px solid #E3E1DE', padding: '0 4px', position: 'relative', flexShrink: 0 }}>
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => { tabListRef.current?.scrollBy({ left: -180, behavior: 'smooth' }); window.setTimeout(checkScroll, 250); }}
            title="Scroll tabs left"
            style={{ height: '32px', width: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', border: 'none', borderRadius: '4px', cursor: 'pointer', color: '#6B6966', flexShrink: 0, zIndex: 3, boxShadow: '2px 0 6px rgba(0,0,0,0.06)' }}
          >
            <ChevronLeft size={14} />
          </button>
        )}

        <div
          ref={tabListRef}
          onWheel={(e) => {
            if (tabListRef.current && (e.deltaY !== 0 || e.deltaX !== 0)) {
              tabListRef.current.scrollLeft += e.deltaY !== 0 ? e.deltaY : e.deltaX;
              checkScroll();
            }
          }}
          style={{ display: 'flex', alignItems: 'center', flex: 1, height: '100%', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', gap: '2px', padding: '0 4px' }}
        >
          {tabItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <React.Fragment key={tab.id}>
                <div data-tab={tab.id} style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`pd-tab-btn${isActive ? ' is-active' : ''}`}
                    style={tab.id === 'whiteboard' ? { padding: '8px 9px' } : undefined}
                  >
                    <Icon size={13} color={isActive ? '#000000' : '#6B6966'} />
                    <span>{tab.label}</span>
                    {tab.id === 'whiteboard' && isWhiteboardFloating && (
                      <span style={{ fontSize: '9px', fontWeight: 700, padding: '1px 4px', borderRadius: '3px', backgroundColor: '#DBEAFE', color: '#1D4ED8', textTransform: 'uppercase' }}>
                        Float
                      </span>
                    )}
                    {tab.id === 'illustrations' && isIllustrationFloating && (
                      <span style={{ fontSize: '9px', fontWeight: 700, padding: '1px 4px', borderRadius: '3px', backgroundColor: '#E0F2FE', color: '#0284C7', textTransform: 'uppercase', marginLeft: '2px' }}>
                        Float
                      </span>
                    )}
                    {tab.badge !== undefined && tab.badge > 0 && <span className="pd-tab-badge">{tab.badge}</span>}
                  </button>

                  {tab.id === 'whiteboard' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsWhiteboardFloating((prev) => !prev);
                      }}
                      title={isWhiteboardFloating ? 'Dock Whiteboard into panel' : 'Pop out Whiteboard into floating companion window'}
                      style={{ padding: '3px', backgroundColor: 'transparent', border: 'none', cursor: 'pointer', color: isWhiteboardFloating ? '#2563EB' : '#94A3B8', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '3px', marginRight: '2px' }}
                    >
                      {isWhiteboardFloating ? <Minimize2 size={11} /> : <ExternalLink size={11} />}
                    </button>
                  )}
                </div>

                {tab.id === 'game' && onOpenMindsEye && (
                  <button type="button" onClick={onOpenMindsEye} title="Activate Guided Spatial Simulation (Mind's Eye)" className="pd-mindseye-btn" style={{ margin: '0 2px' }}>
                    <Brain size={12} color="#D97706" />
                    <span>Mind's Eye</span>
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {canScrollRight && (
          <button
            type="button"
            onClick={() => { tabListRef.current?.scrollBy({ left: 180, behavior: 'smooth' }); window.setTimeout(checkScroll, 250); }}
            title="Scroll tabs right"
            style={{ height: '32px', width: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', border: 'none', borderRadius: '4px', cursor: 'pointer', color: '#6B6966', flexShrink: 0, zIndex: 3, boxShadow: '-2px 0 6px rgba(0,0,0,0.06)' }}
          >
            <ChevronRight size={14} />
          </button>
        )}

        <div ref={tabMenuRef} style={{ position: 'relative', height: '100%', display: 'flex', alignItems: 'center', padding: '0 4px' }}>
          <button type="button" onClick={() => setIsTabMenuOpen((prev) => !prev)} title="All Tabs (Vertical Selection Menu)" className={`pd-menu-btn${isTabMenuOpen ? ' is-open' : ''}`}>
            <Layers size={13} color="#4A4845" />
            <ChevronDown size={11} color="#6B6966" style={{ transform: isTabMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
          </button>

          {isTabMenuOpen && (
            <div style={{ position: 'absolute', top: 'calc(100% + 4px)', right: '4px', zIndex: 9999, width: '190px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '6px', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.05)', padding: '5px', display: 'flex', flexDirection: 'column', gap: '2px', animation: 'fadeIn 0.12s ease' }}>
              <div style={{ padding: '4px 8px 6px', fontSize: '10px', fontWeight: 700, color: '#8A8784', textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1px solid #F0EEEB', marginBottom: '2px' }}>
                Jump to Tab
              </div>
              {tabItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => { setActiveTab(tab.id); setIsTabMenuOpen(false); }}
                    className={`pd-menu-item${isActive ? ' is-active' : ''}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Icon size={13} color={isActive ? '#000000' : '#6B6966'} />
                      <span>{tab.label}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {tab.badge !== undefined && tab.badge > 0 && <span className="pd-tab-badge">{tab.badge}</span>}
                      {isActive && <Check size={12} color="#000000" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: activeTab === 'whiteboard' || activeTab === 'illustrations' ? 'hidden' : 'auto', padding: activeTab === 'whiteboard' || activeTab === 'illustrations' ? '0' : '20px 24px', lineHeight: '1.6', backgroundColor: '#FFFFFF', color: '#191919', display: 'flex', flexDirection: 'column' }}>
        {activeTab === 'description' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <h1 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: '#000000', letterSpacing: '-0.02em', fontFamily: "'Inter', sans-serif" }}>
                {problem ? problem.title : 'No Assignment Selected'}
              </h1>
              {isSolved && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', color: '#15803D', padding: '3px 9px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
                  <CheckCircle2 size={12} color="#15803D" />
                  <span>Solved</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
              <span style={{ backgroundColor: badge.bg, color: badge.text, border: `1px solid ${badge.border}`, fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px' }}>
                {badge.label}
              </span>
              <span style={{ backgroundColor: '#F7F6F5', color: '#6B6966', border: '1px solid #E3E1DE', fontSize: '11px', fontWeight: 500, padding: '2px 8px', borderRadius: '4px' }}>
                Acceptance: <strong style={{ color: '#191919' }}>{problem?.acceptanceRate != null ? `${problem.acceptanceRate.toFixed(1)}%` : '—'}</strong>
              </span>

              {onOpenMindsEye && (
                <button type="button" onClick={onOpenMindsEye} title="Visualize spatial mental model and invariants before coding" className="pd-mindseye-btn" style={{ padding: '3px 9px', gap: '4px' }}>
                  <Brain size={12} color="#D97706" />
                  <span>Mind's Eye Simulation</span>
                </button>
              )}

              {onToggleTag && onAddTag && problem && (
                <ProblemTagBar
                  appliedTags={appliedTags}
                  availableTags={availableTags}
                  systemTags={systemTags}
                  onToggleTag={onToggleTag}
                  onAddTag={onAddTag}
                  onDeleteTagGlobally={onDeleteTagGlobally}
                />
              )}

              <button type="button" onClick={() => setShowTopics((prev) => !prev)} className={`pd-chip-btn${showTopics ? ' is-active' : ''}`}>
                <Tag size={12} color={showTopics ? '#FFFFFF' : '#6B6966'} />
                <span>Topics{problem?.tags?.length ? ` (${problem.tags.length})` : ''}</span>
              </button>

              <button type="button" onClick={() => setShowHint((prev) => !prev)} className={`pd-chip-btn${showHint ? ' is-active' : ''}`}>
                <Lightbulb size={12} color={showHint ? '#FFFFFF' : '#6B6966'} />
                <span>Hint</span>
              </button>
            </div>

            {showTopics && problem?.tags && problem.tags.length > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
                {problem.tags.map((tag, idx) => (
                  <span key={idx} style={{ backgroundColor: '#EAE7E3', color: '#191919', borderRadius: '4px', padding: '3px 8px', fontSize: '11px', fontWeight: 500, border: '1px solid #E3E1DE' }}>
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {showHint && (
              <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '12px 14px', marginBottom: '16px', fontSize: '12.5px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, marginBottom: '4px', color: '#000000' }}>
                  <Lightbulb size={13} color="#000000" />
                  <span>Instructor Hint</span>
                </div>
                <div style={{ color: '#191919', lineHeight: '1.5' }}>{getProblemHint(problem?.tags)}</div>
              </div>
            )}

            <FormattedDescription text={problem?.description} />

            {displayExamples.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>Examples</span>
                  {onRegenerateTestCases && (
                    <button type="button" onClick={onRegenerateTestCases} disabled={isRegeneratingTestCases} title="Verify problem constraints and regenerate accurate test cases with Groq AI" className="pd-regen-btn">
                      <RotateCcw size={11} className={isRegeneratingTestCases ? 'animate-spin' : ''} color="#6B6966" />
                      <span>{isRegeneratingTestCases ? 'Regenerating...' : 'Regenerate Testcases'}</span>
                    </button>
                  )}
                </div>
                {displayExamples.map((tc, idx) => (
                  <div key={tc.id || idx} style={{ marginBottom: '16px' }}>
                    <div style={{ fontWeight: 600, color: '#000000', marginBottom: '6px', fontSize: '12.5px' }}>Example {idx + 1}:</div>
                    <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderLeft: '3px solid #000000', padding: '10px 14px', borderRadius: '0 6px 6px 0', fontSize: '12.5px', fontFamily: "'JetBrains Mono', monospace" }}>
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

            {problem?.constraints && problem.constraints.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ fontWeight: 600, color: '#000000', marginBottom: '8px', fontSize: '13px' }}>Constraints:</div>
                <ul style={{ margin: 0, paddingLeft: '20px', color: '#191919', fontSize: '12.5px' }}>
                  {problem.constraints.map((c, idx) => (
                    <li key={idx} style={{ marginBottom: '5px' }}>
                      <code className="pd-inline-code">{c}</code>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {(activeTab === 'whiteboard' || isWhiteboardFloating) && (
          <div style={{ display: activeTab === 'whiteboard' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%' }}>
            <ProblemWhiteboard
              key={problem?.id || 'empty'}
              problem={problem}
              onSelectProblem={onSelectProblem}
              isFloating={isWhiteboardFloating}
              onToggleFloating={() => setIsWhiteboardFloating((prev) => !prev)}
              hidePlaceholder={activeTab !== 'whiteboard'}
              onOpenIllustrations={() => setActiveTab('illustrations')}
            />
          </div>
        )}

        {(activeTab === 'illustrations' || isIllustrationFloating) && problem && (
          <div style={{ display: activeTab === 'illustrations' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%' }}>
            <ProblemIllustrationsCatalog
              key={problem.id}
              problemId={problem.id}
              problemTitle={problem.title}
              onCountChange={handleIllustrationCountChange}
              onFloatingChange={setIsIllustrationFloating}
            />
          </div>
        )}

        {activeTab === 'game' && <GameIntuitionView key={problem?.id || 'empty'} problem={problem} testCases={testCases} />}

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
            <SubmissionsHistoryPanel
              submissions={submissions}
              isLoading={false}
              expandedSubId={effectiveExpandedSubId}
              onToggleExpand={(id) => setExpandedSubmissionId((prev) => (prev === id ? null : id))}
              copiedSubId={copied.activeKey}
              onCopyCode={(id, code) => void copied.copy(code, id)}
              onRefresh={onRefreshSubmissions}
              onRestoreCode={onRestoreCode}
              subtitleSubject={problem?.title || 'this problem'}
              emptyHint='Click "Run" or "Submit" to evaluate code and track your progress.'
              restoreLabel="Load into Editor"
              restoreDark
            />
          </div>
        )}
      </div>
    </div>
  );
});

ProblemDescription.displayName = 'ProblemDescription';

export default ProblemDescription;
