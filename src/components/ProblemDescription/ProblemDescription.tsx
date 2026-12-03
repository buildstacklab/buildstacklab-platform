import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  ChevronLeft,
  RotateCw,
  RotateCcw,
  AlertTriangle,
  Copy,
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
import { GameIntuitionView } from './GameIntuitionView';
import { ProblemWhiteboard } from './ProblemWhiteboard';
import { ProblemIllustrationsCatalog } from './ProblemIllustrationsCatalog';
import ProblemTagBar from '../Common/ProblemTagBar';

interface ProblemDescriptionProps {
  problem?: ProblemDto | null;
  isLoading?: boolean;
  submissions?: SubmissionRecordDto[];
  testCases?: TestCaseDto[];
  userStats?: UserStatsDto | null;
  onRefreshSubmissions?: () => void;
  onOpenMindsEye?: () => void;
  activeTab?: 'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions';
  onTabChange?: (tab: 'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions') => void;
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

export const ProblemDescription: React.FC<ProblemDescriptionProps> = React.memo(({
  problem,
  isLoading = false,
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
  const [internalTab, setInternalTab] = useState<'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions'>('description');
  const [isWhiteboardFloating, setIsWhiteboardFloating] = useState<boolean>(false);
  const [isIllustrationFloating, setIsIllustrationFloating] = useState<boolean>(false);
  const [illustrationCount, setIllustrationCount] = useState<number>(0);
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: 'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions') => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const handleIllustrationCountChange = useCallback((cnt: number) => {
    setIllustrationCount((prev) => (prev === cnt ? prev : cnt));
  }, []);

  // Horizontal scrollable tabs & vertical menu state
  const tabListRef = useRef<HTMLDivElement>(null);
  const tabMenuRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(false);
  const [isTabMenuOpen, setIsTabMenuOpen] = useState<boolean>(false);

  const checkScroll = useCallback(() => {
    if (!tabListRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = tabListRef.current;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 4);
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

  // Automatically scroll active tab into view whenever activeTab changes
  useEffect(() => {
    if (!tabListRef.current) return;
    const activeBtn = tabListRef.current.querySelector<HTMLElement>(`[data-tab="${activeTab}"]`);
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
    const timer = setTimeout(checkScroll, 350);
    return () => clearTimeout(timer);
  }, [activeTab, checkScroll]);

  // Horizontal mousewheel scrolling on tab list
  const handleTabWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (tabListRef.current && (e.deltaY !== 0 || e.deltaX !== 0)) {
      tabListRef.current.scrollLeft += e.deltaY !== 0 ? e.deltaY : e.deltaX;
      checkScroll();
    }
  };

  const scrollTabs = (direction: 'left' | 'right') => {
    if (!tabListRef.current) return;
    const offset = direction === 'left' ? -180 : 180;
    tabListRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    setTimeout(checkScroll, 250);
  };

  // Close vertical tab menu on click outside
  useEffect(() => {
    if (!isTabMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (tabMenuRef.current && !tabMenuRef.current.contains(e.target as Node)) {
        setIsTabMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isTabMenuOpen]);

  const tabItems: Array<{
    id: 'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions';
    label: string;
    icon: React.ComponentType<{ size?: number; color?: string; style?: React.CSSProperties }>;
    badge?: number;
    hasFloat?: boolean;
  }> = [
    { id: 'description', label: 'Instructions', icon: FileText },
    { id: 'whiteboard', label: 'Whiteboard', icon: PenTool, hasFloat: true },
    { id: 'illustrations', label: 'Illustrations', icon: ImageIcon, badge: illustrationCount > 0 ? illustrationCount : undefined },
    { id: 'game', label: 'Game Intuition', icon: Gamepad2 },
    { id: 'editorial', label: 'Editorial', icon: BookOpen },
    { id: 'solutions', label: 'Solutions', icon: FlaskConical },
    { id: 'submissions', label: 'Submissions', icon: Clock, badge: submissions.length > 0 ? submissions.length : undefined },
  ];

  // Load problem illustrations count for tab badge
  useEffect(() => {
    if (!problem?.id) {
      setIllustrationCount(0);
      return;
    }
    let isMounted = true;
    api.getProblemIllustrations(problem.id)
      .then((list) => {
        if (isMounted) {
          setIllustrationCount(list.length);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [problem?.id]);

  // Global clipboard paste listener: if user copies an image and presses Ctrl+V anywhere on problem, upload it
  useEffect(() => {
    if (!problem?.id) return;

    const handleGlobalPaste = async (e: ClipboardEvent) => {
      // If currently on illustrations tab, ProblemIllustrationsCatalog handles its own paste
      if (activeTab === 'illustrations') {
        return;
      }

      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const rawFiles: File[] = [];
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
        for (let i = 0; i < e.clipboardData.files.length; i++) {
          const f = e.clipboardData.files[i];
          if (f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.svg')) {
            rawFiles.push(f);
          }
        }
      }
      if (rawFiles.length === 0 && e.clipboardData?.items) {
        for (let i = 0; i < e.clipboardData.items.length; i++) {
          const item = e.clipboardData.items[i];
          if (item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) rawFiles.push(f);
          }
        }
      }

      if (rawFiles.length > 0) {
        e.preventDefault();
        try {
          for (let i = 0; i < rawFiles.length; i++) {
            const f = rawFiles[i];
            const ext = f.type ? f.type.split('/')[1]?.replace('+xml', '') : 'png';
            const safeName = (!f.name || f.name === 'image.png' || f.name === 'blob')
              ? `screenshot_${Date.now()}_${i + 1}.${ext || 'png'}`
              : f.name;
            const file = new File([f], safeName, { type: f.type || 'image/png' });
            await api.uploadProblemIllustration(problem.id, file);
          }
          const updatedList = await api.getProblemIllustrations(problem.id);
          setIllustrationCount(updatedList.length);
          setActiveTab('illustrations');
        } catch (err) {
          console.error('Failed to paste image:', err);
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [problem?.id, activeTab, setActiveTab]);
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
      {/* Tab Navigation Header (Cognition Style with Scroll & Vertical Menu) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: '40px',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #E3E1DE',
          padding: '0 4px',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        {/* Left Scroll Arrow Button */}
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollTabs('left')}
            title="Scroll tabs left"
            style={{
              height: '32px',
              width: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#FFFFFF',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              color: '#6B6966',
              flexShrink: 0,
              zIndex: 3,
              boxShadow: '2px 0 6px rgba(0,0,0,0.06)',
            }}
          >
            <ChevronLeft size={14} />
          </button>
        )}

        {/* Scrollable Tabs Track */}
        <div
          ref={tabListRef}
          onWheel={handleTabWheel}
          style={{
            display: 'flex',
            alignItems: 'center',
            flex: 1,
            height: '100%',
            overflowX: 'auto',
            overflowY: 'hidden',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            gap: '2px',
            padding: '0 4px',
          }}
        >
          {tabItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            if (tab.id === 'whiteboard') {
              return (
                <div key={tab.id} data-tab={tab.id} style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab('whiteboard')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '8px 9px',
                      fontSize: '12px',
                      fontWeight: isActive ? 600 : 500,
                      letterSpacing: '-0.01em',
                      color: isActive ? '#000000' : '#6B6966',
                      backgroundColor: 'transparent',
                      border: 'none',
                      borderBottom: isActive ? '2px solid #000000' : '2px solid transparent',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'color 0.15s ease',
                    }}
                  >
                    <Icon size={13} color={isActive ? '#000000' : '#6B6966'} />
                    <span>Whiteboard</span>
                    {isWhiteboardFloating && (
                      <span
                        style={{
                          fontSize: '9px',
                          fontWeight: 700,
                          padding: '1px 4px',
                          borderRadius: '3px',
                          backgroundColor: '#DBEAFE',
                          color: '#1D4ED8',
                          textTransform: 'uppercase',
                          letterSpacing: '0.02em',
                        }}
                      >
                        Float
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsWhiteboardFloating((prev) => !prev);
                    }}
                    title={isWhiteboardFloating ? 'Dock Whiteboard into panel' : 'Pop out Whiteboard into floating companion window'}
                    style={{
                      padding: '3px',
                      backgroundColor: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: isWhiteboardFloating ? '#2563EB' : '#94A3B8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '3px',
                      marginRight: '2px',
                    }}
                  >
                    {isWhiteboardFloating ? <Minimize2 size={11} /> : <ExternalLink size={11} />}
                  </button>
                </div>
              );
            }

            return (
              <React.Fragment key={tab.id}>
                <button
                  type="button"
                  data-tab={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '8px 10px',
                    fontSize: '12px',
                    fontWeight: isActive ? 600 : 500,
                    letterSpacing: '-0.01em',
                    color: isActive ? '#000000' : '#6B6966',
                    backgroundColor: 'transparent',
                    border: 'none',
                    borderBottom: isActive ? '2px solid #000000' : '2px solid transparent',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    transition: 'color 0.15s ease',
                  }}
                >
                  <Icon size={13} color={isActive ? '#000000' : '#6B6966'} />
                  <span>{tab.label}</span>
                  {tab.id === 'illustrations' && isIllustrationFloating && (
                    <span
                      style={{
                        fontSize: '9px',
                        fontWeight: 700,
                        padding: '1px 4px',
                        borderRadius: '3px',
                        backgroundColor: '#E0F2FE',
                        color: '#0284C7',
                        textTransform: 'uppercase',
                        letterSpacing: '0.02em',
                        marginLeft: '2px',
                      }}
                    >
                      Float
                    </span>
                  )}
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      style={{
                        backgroundColor: '#EAE7E3',
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                        fontSize: '10px',
                        padding: '1px 5px',
                        borderRadius: '10px',
                        fontWeight: 600,
                        fontFamily: "'JetBrains Mono', monospace",
                        marginLeft: '2px',
                      }}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>

                {tab.id === 'game' && onOpenMindsEye && (
                  <button
                    type="button"
                    onClick={onOpenMindsEye}
                    title="Activate Guided Spatial Simulation (Mind's Eye)"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 9px',
                      fontSize: '11px',
                      fontWeight: 600,
                      letterSpacing: '-0.01em',
                      color: '#B45309',
                      backgroundColor: '#FEF3C7',
                      borderRadius: '4px',
                      border: '1px solid #FDE68A',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      transition: 'all 0.15s ease',
                      margin: '0 2px',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#FDE68A';
                      e.currentTarget.style.borderColor = '#F59E0B';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#FEF3C7';
                      e.currentTarget.style.borderColor = '#FDE68A';
                    }}
                  >
                    <Brain size={12} color="#D97706" />
                    <span>Mind's Eye</span>
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Right Scroll Arrow Button */}
        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollTabs('right')}
            title="Scroll tabs right"
            style={{
              height: '32px',
              width: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#FFFFFF',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              color: '#6B6966',
              flexShrink: 0,
              zIndex: 3,
              boxShadow: '-2px 0 6px rgba(0,0,0,0.06)',
            }}
          >
            <ChevronRight size={14} />
          </button>
        )}

        {/* Vertical Tab Selector / All Tabs Dropdown */}
        <div ref={tabMenuRef} style={{ position: 'relative', height: '100%', display: 'flex', alignItems: 'center', paddingLeft: '4px', paddingRight: '4px' }}>
          <button
            type="button"
            onClick={() => setIsTabMenuOpen((prev) => !prev)}
            title="All Tabs (Vertical Selection Menu)"
            style={{
              height: '28px',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '0 7px',
              backgroundColor: isTabMenuOpen ? '#EAE8E5' : '#F7F6F5',
              border: '1px solid #E3E1DE',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '11px',
              fontWeight: 600,
              color: '#191919',
              flexShrink: 0,
              transition: 'background-color 0.12s ease',
            }}
            onMouseEnter={(e) => {
              if (!isTabMenuOpen) e.currentTarget.style.backgroundColor = '#EAE8E5';
            }}
            onMouseLeave={(e) => {
              if (!isTabMenuOpen) e.currentTarget.style.backgroundColor = '#F7F6F5';
            }}
          >
            <Layers size={13} color="#4A4845" />
            <ChevronDown size={11} color="#6B6966" style={{ transform: isTabMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
          </button>

          {/* Vertical Dropdown Menu */}
          {isTabMenuOpen && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 4px)',
                right: '4px',
                zIndex: 9999,
                width: '190px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #E3E1DE',
                borderRadius: '6px',
                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.05)',
                padding: '5px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                animation: 'fadeIn 0.12s ease',
              }}
            >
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
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsTabMenuOpen(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 8px',
                      borderRadius: '4px',
                      backgroundColor: isActive ? '#F7F6F5' : 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '12px',
                      fontWeight: isActive ? 600 : 500,
                      color: isActive ? '#000000' : '#4A4845',
                      textAlign: 'left',
                      transition: 'background-color 0.1s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#F0EEEB';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = isActive ? '#F7F6F5' : 'transparent';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Icon size={13} color={isActive ? '#000000' : '#6B6966'} />
                      <span>{tab.label}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {tab.badge !== undefined && tab.badge > 0 && (
                        <span
                          style={{
                            backgroundColor: '#EAE7E3',
                            color: '#191919',
                            fontSize: '10px',
                            padding: '0 5px',
                            borderRadius: '8px',
                            fontWeight: 600,
                            fontFamily: "'JetBrains Mono', monospace",
                          }}
                        >
                          {tab.badge}
                        </span>
                      )}
                      {isActive && <Check size={12} color="#000000" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Body */}
      <div style={{
        flex: 1,
        overflowY: (activeTab === 'whiteboard' || activeTab === 'illustrations') ? 'hidden' : 'auto',
        padding: (activeTab === 'whiteboard' || activeTab === 'illustrations') ? '0' : '20px 24px',
        lineHeight: '1.6',
        backgroundColor: '#FFFFFF',
        color: '#191919',
        display: 'flex',
        flexDirection: 'column',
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

              {onOpenMindsEye && (
                <button
                  type="button"
                  onClick={onOpenMindsEye}
                  title="Visualize spatial mental model and invariants before coding"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    backgroundColor: '#FFFBEB',
                    color: '#B45309',
                    border: '1px solid #FDE68A',
                    borderRadius: '4px',
                    padding: '3px 9px',
                    fontSize: '11px',
                    cursor: 'pointer',
                    fontWeight: 600,
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#FEF3C7';
                    e.currentTarget.style.borderColor = '#F59E0B';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#FFFBEB';
                    e.currentTarget.style.borderColor = '#FDE68A';
                  }}
                >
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
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>Examples</span>
                  {onRegenerateTestCases && (
                    <button
                      type="button"
                      onClick={onRegenerateTestCases}
                      disabled={isRegeneratingTestCases}
                      title="Verify problem constraints and regenerate accurate test cases with Groq AI"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '3px 8px',
                        borderRadius: '4px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E3E1DE',
                        color: '#4A4845',
                        fontSize: '11px',
                        fontWeight: 500,
                        cursor: isRegeneratingTestCases ? 'not-allowed' : 'pointer',
                        transition: 'all 0.15s ease',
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

        {/* Problem Whiteboard: remains mounted and interactive when floating across tab switches */}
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

        {/* Problem Illustrations & Diagrams Catalog: remains mounted and interactive when floating across tab switches */}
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

        {activeTab === 'game' && (
          <GameIntuitionView
            key={problem?.id || 'empty'}
            problem={problem}
            testCases={testCases}
          />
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
                          <span style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>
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
});

export default ProblemDescription;
