import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Network,
  Cpu,
  Layers,
  Calculator,
  Sliders,
  Scale,
  Sparkles,
  Server,
  Database,
  ArrowRight,
  HardDrive,
  Activity,
  CheckCircle2,
  AlertCircle,
  Shield,
  Zap,
  Globe,
  FileText,
  UploadCloud,
  Eye,
  Trash2,
  Download,
  Search,
  Check,
  Copy,
  RotateCw,
  Play,
  Code2,
  AlertTriangle,
  XCircle,
  Terminal,
  Timer,
  Lock,
  X,
  Loader2,
  BookOpen,
  Clock,
  ChevronUp,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import TrackSidebar from '../Sidebar/TrackSidebar';
import LeetCodeEditor from '../CodeEditor/LeetCodeEditor';
import { PdfReaderModal } from '../PdfReader/PdfReaderModal';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import { useAuth } from '../../context/AuthContext';
import { safeStorageSet } from '../../utils/safeStorage';
import DeleteDocumentModal from '../Modal/DeleteDocumentModal';
import { useProblemTags } from '../../hooks/useProblemTags';
import ProblemTagBar from '../Common/ProblemTagBar';
import api, {
  ProblemDto,
  RunCodeResponseDto,
  SubmissionResponseDto,
  SubmissionRecordDto,
  UserStatsDto,
  CourseDocumentDto,
} from '../../services/api';

export interface ArchitectureNode {
  name: string;
  role: string;
  tech: string;
  icon?: string;
}

export interface KeyTradeoff {
  dimension: string;
  decision: string;
  rationale: string;
}

export interface DynamicSystemDesignBlueprint {
  id: string;
  title: string;
  scale: string;
  category: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  description: string;
  defaultDau: number;
  defaultReadsPerUser: number;
  defaultWritesPerUser: number;
  defaultPayloadKb: number;
  retentionYears: number;
  architectureNodes: ArchitectureNode[];
  keyTradeoffs: KeyTradeoff[];
  interviewChecklist: string[];
  documentId?: string;
  starterTemplates: Record<string, string>;
  testHarnessCode?: string;
}

const cleanLatexMath = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/\\(text|mathrm|mathbf)\{\s*([^}]+?)\s*\}/g, ' $2 ')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)')
    .replace(/\\lfloor\s*(.*?)\s*\\rfloor/g, 'floor($1)')
    .replace(/\\lceil\s*(.*?)\s*\\rceil/g, 'ceil($1)')
    .replace(/\\log\b/g, 'log')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\sum\b/g, '∑')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\le\b|\\leq\b/g, '<=')
    .replace(/\\ge\b|\\geq\b/g, '>=')
    .replace(/\\ne\b|\\neq\b/g, '!=')
    .replace(/\\times\b/g, '*')
    .replace(/\\cdot\b/g, '*')
    .replace(/\\approx\b/g, '~')
    .replace(/\\pm\b/g, '+/-')
    .replace(/\\to\b/g, '->')
    .replace(/\\mu\s*s?/g, 'us')
    .replace(/\\_/g, '_')
    .replace(/\\(\{|\})/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/ +/g, ' ')
    .replace(/ ([.,;:!?)])/g, '$1')
    .trim();
};

function mapProblemToBlueprint(p: ProblemDto): DynamicSystemDesignBlueprint {
  let scale = '100,000 QPS @ < 10ms P99';
  let defaultDau = 10000000;
  let defaultReadsPerUser = 20;
  let defaultWritesPerUser = 2;
  let defaultPayloadKb = 1.0;
  let retentionYears = 1;
  let architectureNodes: ArchitectureNode[] = [
    { name: 'Edge Gateway / CDN', role: 'Traffic routing & SSL Termination', tech: 'Envoy / Cloudflare', icon: 'Globe' },
    { name: 'App Tier Microservices', role: 'Stateless business logic fleet', tech: 'Go / Spring Boot', icon: 'Server' },
    { name: 'Distributed Cache', role: 'Ultra-low latency read caching', tech: 'Redis / Memcached', icon: 'Zap' },
    { name: 'Distributed Storage', role: 'Persistent data store with horizontal sharding', tech: 'PostgreSQL / ScyllaDB', icon: 'Database' },
  ];
  let keyTradeoffs: KeyTradeoff[] = [
    {
      dimension: 'Consistency vs Availability (CAP)',
      decision: 'Eventual Consistency (AP Model)',
      rationale: 'High availability ensures uninterrupted uptime; asynchronous sync reconciles records within milliseconds.',
    },
    {
      dimension: 'Synchronous REST vs Asynchronous Event-Driven',
      decision: 'Asynchronous Event-Driven (Kafka / RabbitMQ)',
      rationale: 'Decouples heavy writes from the request-response path, smoothing out peak traffic bursts.',
    },
  ];

  if (p.testHarnessCode) {
    try {
      const parsed = JSON.parse(p.testHarnessCode);
      if (parsed.scale) scale = parsed.scale;
      if (parsed.defaultDau) defaultDau = Number(parsed.defaultDau);
      if (parsed.defaultReadsPerUser) defaultReadsPerUser = Number(parsed.defaultReadsPerUser);
      if (parsed.defaultWritesPerUser) defaultWritesPerUser = Number(parsed.defaultWritesPerUser);
      if (parsed.defaultPayloadKb) defaultPayloadKb = Number(parsed.defaultPayloadKb);
      if (parsed.retentionYears) retentionYears = Number(parsed.retentionYears);
      if (Array.isArray(parsed.architectureNodes) && parsed.architectureNodes.length > 0) {
        architectureNodes = parsed.architectureNodes;
      }
      if (Array.isArray(parsed.keyTradeoffs) && parsed.keyTradeoffs.length > 0) {
        keyTradeoffs = parsed.keyTradeoffs;
      }
    } catch {
      // Not JSON or legacy format
    }
  }

  const interviewChecklist = (p.invariants && p.invariants.length > 0)
    ? p.invariants
    : [
        'Clarify functional & non-functional requirements (SLAs, throughput, latency)',
        'Estimate capacity: QPS, storage growth, ingress/egress bandwidth',
        'Define high-level API schema and data contracts',
        'Design database schema, partitioning key, and indexing strategy',
        'Identify single points of failure (SPOF) and bottleneck mitigation',
      ];

  return {
    id: p.id,
    title: cleanLatexMath(p.title),
    scale,
    category: p.category || 'Distributed Systems',
    difficulty: (p.difficulty as any) || 'MEDIUM',
    description: cleanLatexMath(p.description || ''),
    defaultDau,
    defaultReadsPerUser,
    defaultWritesPerUser,
    defaultPayloadKb,
    retentionYears,
    architectureNodes,
    keyTradeoffs,
    interviewChecklist: interviewChecklist.map(cleanLatexMath),
    documentId: p.documentId,
    starterTemplates: p.starterTemplates || {},
    testHarnessCode: p.testHarnessCode,
  };
}

interface SystemDesignWorkspaceProps {
  courseId?: string;
  onRefreshUserStats?: () => void;
  onProblemCountChange?: () => void;
  userStats?: UserStatsDto | null;
}

export const SystemDesignWorkspace: React.FC<SystemDesignWorkspaceProps> = ({
  courseId,
  onRefreshUserStats,
  onProblemCountChange,
  userStats: propUserStats,
}) => {
  const [blueprints, setBlueprints] = useState<DynamicSystemDesignBlueprint[]>([]);
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string>(() => {
    try {
      return localStorage.getItem('learning_sysdesign_last_id') || '';
    } catch {
      return '';
    }
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'blueprint' | 'capacity' | 'tradeoffs' | 'lld' | 'submissions'>('blueprint');
  const [specTab, setSpecTab] = useState<'spec' | 'submissions'>('spec');
  const [submissions, setSubmissions] = useState<SubmissionRecordDto[]>([]);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState<boolean>(false);
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [copiedSubId, setCopiedSubId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedPdfDocId, setSelectedPdfDocId] = useState<string | null>(null);
  const [sysDocuments, setSysDocuments] = useState<CourseDocumentDto[]>([]);
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);

  // Ingest Modal state
  const [isIngestModalOpen, setIsIngestModalOpen] = useState<boolean>(false);
  const [ingestFile, setIngestFile] = useState<File | null>(null);
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(2);
  const [hardCount, setHardCount] = useState<number>(1);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [ingestStatusText, setIngestStatusText] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // LLD Code Editor & Execution State
  const { user } = useAuth();
  const userPrefix = user?.id || 'guest';
  const {
    availableTags,
    systemTags,
    selectedTagFilter,
    setSelectedTagFilter,
    getTagsForProblem,
    toggleTag,
    setProblemTag,
    deleteTagGlobally,
    isRevisit,
    toggleRevisit,
  } = useProblemTags();

  const getDraftKey = useCallback(
    (bpId: string, lang: string) => `learning_sysdesign_code_${userPrefix}_${bpId}_${lang}`,
    [userPrefix]
  );
  const getLangKey = useCallback(
    (bpId: string) => `learning_sysdesign_last_lang_${userPrefix}_${bpId}`,
    [userPrefix]
  );

  const [language, setLanguage] = useState<string>(() => {
    try {
      return localStorage.getItem('learning_sysdesign_lang') || 'Java';
    } catch {
      return 'Java';
    }
  });
  const [codeDrafts, setCodeDrafts] = useState<Record<string, string>>({});
  const [code, setCode] = useState<string>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<RunCodeResponseDto | null>(null);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResponseDto | null>(null);
  const [consoleTab, setConsoleTab] = useState<'verdict' | 'scenarios' | 'raw'>('verdict');

  // Interactive Capacity Math state
  const [dau, setDau] = useState<number>(20000000);
  const [readsPerUser, setReadsPerUser] = useState<number>(50);
  const [writesPerUser, setWritesPerUser] = useState<number>(5);
  const [payloadKb, setPayloadKb] = useState<number>(0.5);
  const [retentionYears, setRetentionYears] = useState<number>(1);

  // Fetch dynamic blueprints from backend
  const fetchSysDesignBlueprints = useCallback(async () => {
    const targetCourse = courseId || 'course_knowledgegraph';
    setIsLoading(true);
    try {
      const problems = await api.getCourseTrackProblems(targetCourse, 'SYS_DESIGN');
      if (problems && problems.length > 0) {
        const mapped = problems.map(mapProblemToBlueprint);
        setBlueprints(mapped);
        setSelectedBlueprintId((prev) => {
          if (prev && mapped.some((m) => m.id === prev)) return prev;
          return mapped[0].id;
        });
      } else {
        setBlueprints([]);
      }
    } catch (err) {
      console.warn('Failed to load dynamic system design blueprints from backend:', err);
    } finally {
      setIsLoading(false);
    }
  }, [courseId]);

  // Fetch documents for SYS_DESIGN track
  const fetchSysDocuments = useCallback(async () => {
    const targetCourse = courseId || 'course_knowledgegraph';
    try {
      const docs = await api.getCourseDocuments(targetCourse, 'SYS_DESIGN');
      setSysDocuments(docs || []);
    } catch (err) {
      console.warn('Could not load System Design literature documents:', err);
    }
  }, [courseId]);

  useEffect(() => {
    fetchSysDesignBlueprints();
    fetchSysDocuments();
  }, [fetchSysDesignBlueprints, fetchSysDocuments]);

  // Current selected blueprint
  const selectedBlueprint = useMemo(() => {
    if (blueprints.length === 0) return null;
    return blueprints.find((b) => b.id === selectedBlueprintId) || blueprints[0] || null;
  }, [blueprints, selectedBlueprintId]);

  // Document associated with current blueprint
  const currentBlueprintDoc = useMemo(() => {
    if (!selectedBlueprint?.documentId) return null;
    return sysDocuments.find((d) => d.id === selectedBlueprint.documentId) || null;
  }, [selectedBlueprint, sysDocuments]);

  // Synchronize capacity math and starter code when blueprint changes
  // Debounced cloud draft timer & active request tracking
  const debouncedDraftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<{ bpId: string; language: string; code: string } | null>(null);
  const activeEditorRef = useRef<{ bpId: string; language: string }>({ bpId: selectedBlueprintId, language });
  const hasEditedCurrentRef = useRef<boolean>(false);
  const [editorSaveStatus, setEditorSaveStatus] = useState<string>('Saved');

  useEffect(() => {
    activeEditorRef.current = { bpId: selectedBlueprint?.id || '', language };
  }, [selectedBlueprint?.id, language]);

  const flushPendingDraft = useCallback((useKeepalive: boolean = false) => {
    if (debouncedDraftTimerRef.current) {
      clearTimeout(debouncedDraftTimerRef.current);
      debouncedDraftTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (pending && pending.bpId) {
      pendingDraftRef.current = null;
      api.saveCodeDraft(pending.bpId, pending.language, pending.code, useKeepalive).then((saved) => {
        if (!useKeepalive) {
          setEditorSaveStatus(saved ? 'Saved' : 'Saved locally');
        }
      }).catch(() => {
        if (!useKeepalive) {
          setEditorSaveStatus('Saved locally');
        }
      });
    }
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => flushPendingDraft(true);
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      flushPendingDraft(true);
    };
  }, [flushPendingDraft]);

  useEffect(() => {
    hasEditedCurrentRef.current = false;
    if (selectedBlueprint) {
      setDau(selectedBlueprint.defaultDau);
      setReadsPerUser(selectedBlueprint.defaultReadsPerUser);
      setWritesPerUser(selectedBlueprint.defaultWritesPerUser);
      setPayloadKb(selectedBlueprint.defaultPayloadKb);
      setRetentionYears(selectedBlueprint.retentionYears);

      // Restore code draft from memory or persistent localStorage
      const draftKey = `${selectedBlueprint.id}:${language}`;
      const memDraft = codeDrafts[draftKey];
      let localDraft: string | null = null;
      try {
        localDraft = localStorage.getItem(getDraftKey(selectedBlueprint.id, language))
          || localStorage.getItem(`learning_sysdesign_code_${selectedBlueprint.id}_${language}`);
      } catch (e) {
        console.warn('LocalStorage read failed:', e);
      }

      const savedDraft = (memDraft && memDraft.trim()) ? memDraft : (localDraft && localDraft.trim() ? localDraft : undefined);

      if (savedDraft !== undefined) {
        setCode(savedDraft);
        setEditorSaveStatus('Saved');
        if (!memDraft) {
          setCodeDrafts((prev) => ({ ...prev, [draftKey]: savedDraft }));
        }
      } else {
        // Query cloud draft asynchronously if no local draft exists (e.g. Incognito)
        let isSubscribed = true;
        const bpId = selectedBlueprint.id;
        const currentLang = language;

        api.getCodeDraft(bpId, currentLang).then((cloudDraft) => {
          if (
            !isSubscribed ||
            activeEditorRef.current.bpId !== bpId ||
            activeEditorRef.current.language !== currentLang ||
            hasEditedCurrentRef.current
          ) {
            return;
          }
          if (cloudDraft && cloudDraft.code && cloudDraft.code.trim()) {
            setCode(cloudDraft.code);
            setEditorSaveStatus('Saved');
            setCodeDrafts((prev) => ({ ...prev, [draftKey]: cloudDraft.code }));
            try {
              localStorage.setItem(getDraftKey(bpId, currentLang), cloudDraft.code);
            } catch {}
            return;
          }

          // If no cloud draft, check past submissions for this blueprint
          const subForLang = submissions.find(
            (s) => s.language?.toLowerCase() === currentLang.toLowerCase() && s.code?.trim()
          );
          if (subForLang && subForLang.code?.trim()) {
            setCode(subForLang.code);
            setEditorSaveStatus('Saved');
            setCodeDrafts((prev) => ({ ...prev, [draftKey]: subForLang.code }));
            try {
              localStorage.setItem(getDraftKey(bpId, currentLang), subForLang.code);
            } catch {}
          } else {
            const starter = selectedBlueprint.starterTemplates?.[currentLang] ||
              selectedBlueprint.starterTemplates?.['Java'] ||
              selectedBlueprint.starterTemplates?.['Python3'] ||
              '// Write your low-level design implementation here';
            setCode(starter);
            setEditorSaveStatus('Saved');
            if (starter) {
              setCodeDrafts((prev) => ({ ...prev, [draftKey]: starter }));
            }
          }
        }).catch(() => {
          if (!isSubscribed || hasEditedCurrentRef.current) return;
          const subForLang = submissions.find(
            (s) => s.language?.toLowerCase() === currentLang.toLowerCase() && s.code?.trim()
          );
          if (subForLang && subForLang.code?.trim()) {
            setCode(subForLang.code);
            setCodeDrafts((prev) => ({ ...prev, [draftKey]: subForLang.code }));
          } else {
            const starter = selectedBlueprint.starterTemplates?.[currentLang] ||
              selectedBlueprint.starterTemplates?.['Java'] ||
              '// Write your low-level design implementation here';
            setCode(starter);
          }
        });

        return () => {
          isSubscribed = false;
        };
      }
    }
  }, [selectedBlueprint?.id, language, submissions, userPrefix]);

  const handleLanguageChange = (newLang: string) => {
    // 1. Save current code in drafts & localStorage before changing language
    if (selectedBlueprint && code) {
      const currentDraftKey = `${selectedBlueprint.id}:${language}`;
      setCodeDrafts((prev) => ({ ...prev, [currentDraftKey]: code }));
      safeStorageSet(getDraftKey(selectedBlueprint.id, language), code);
      if (!user?.id) {
        safeStorageSet(`learning_sysdesign_code_${selectedBlueprint.id}_${language}`, code);
      }
      pendingDraftRef.current = { bpId: selectedBlueprint.id, language, code };
    }
    flushPendingDraft(false);

    hasEditedCurrentRef.current = false;
    activeEditorRef.current = { bpId: selectedBlueprint?.id || '', language: newLang };
    setLanguage(newLang);
    safeStorageSet('learning_sysdesign_lang', newLang);
    if (selectedBlueprint) {
      safeStorageSet(getLangKey(selectedBlueprint.id), newLang);
    }

    // 2. Load draft or accurate template for target language immediately
    if (selectedBlueprint) {
      const targetBpId = selectedBlueprint.id;
      const targetDraftKey = `${targetBpId}:${newLang}`;
      const memDraft = codeDrafts[targetDraftKey];
      let localDraft: string | null = null;
      try {
        localDraft = localStorage.getItem(getDraftKey(targetBpId, newLang))
          || localStorage.getItem(`learning_sysdesign_code_${targetBpId}_${newLang}`);
      } catch {}

      const existing = (memDraft && memDraft.trim()) ? memDraft : (localDraft && localDraft.trim() ? localDraft : undefined);
      if (existing !== undefined) {
        setCode(existing);
        setEditorSaveStatus('Saved');
      } else {
        // Query cloud draft for new language
        api.getCodeDraft(targetBpId, newLang).then((cloudDraft) => {
          if (
            activeEditorRef.current.bpId !== targetBpId ||
            activeEditorRef.current.language !== newLang ||
            hasEditedCurrentRef.current
          ) {
            return;
          }
          if (cloudDraft && cloudDraft.code && cloudDraft.code.trim()) {
            setCode(cloudDraft.code);
            setEditorSaveStatus('Saved');
            setCodeDrafts((prev) => ({ ...prev, [targetDraftKey]: cloudDraft.code }));
            try {
              localStorage.setItem(getDraftKey(targetBpId, newLang), cloudDraft.code);
            } catch {}
          }
        }).catch(() => {});

        const starter = selectedBlueprint.starterTemplates?.[newLang] ||
          selectedBlueprint.starterTemplates?.['Java'] ||
          selectedBlueprint.starterTemplates?.['Python3'] ||
          '// Write your low-level design implementation here';
        setCode(starter);
        setEditorSaveStatus('Saved');
        if (starter) {
          setCodeDrafts((prev) => ({ ...prev, [targetDraftKey]: starter }));
        }
      }
    }
  };

  const handleCodeChange = (newCode: string) => {
    hasEditedCurrentRef.current = true;
    setCode(newCode);
    if (selectedBlueprint) {
      setEditorSaveStatus('Saving...');
      const draftKey = `${selectedBlueprint.id}:${language}`;
      setCodeDrafts((prev) => ({
        ...prev,
        [draftKey]: newCode,
      }));
      safeStorageSet(getDraftKey(selectedBlueprint.id, language), newCode);
      safeStorageSet(getLangKey(selectedBlueprint.id), language);
      if (!user?.id) {
        safeStorageSet(`learning_sysdesign_code_${selectedBlueprint.id}_${language}`, newCode);
      }

      pendingDraftRef.current = { bpId: selectedBlueprint.id, language, code: newCode };
      if (debouncedDraftTimerRef.current) {
        clearTimeout(debouncedDraftTimerRef.current);
      }
      debouncedDraftTimerRef.current = setTimeout(() => {
        flushPendingDraft(false);
      }, 600);
    }
  };

  const handleResetToStarter = () => {
    if (!selectedBlueprint) return;
    if (debouncedDraftTimerRef.current) {
      clearTimeout(debouncedDraftTimerRef.current);
      debouncedDraftTimerRef.current = null;
    }
    if (
      pendingDraftRef.current &&
      pendingDraftRef.current.bpId === selectedBlueprint.id &&
      pendingDraftRef.current.language === language
    ) {
      pendingDraftRef.current = null;
    }
    hasEditedCurrentRef.current = false;
    const starter = selectedBlueprint.starterTemplates?.[language] || '// Write your LLD implementation here';
    setCode(starter);
    setEditorSaveStatus('Reset');
    const draftKey = `${selectedBlueprint.id}:${language}`;
    setCodeDrafts((prev) => ({
      ...prev,
      [draftKey]: starter,
    }));
    try {
      localStorage.removeItem(getDraftKey(selectedBlueprint.id, language));
      localStorage.removeItem(`learning_sysdesign_code_${selectedBlueprint.id}_${language}`);
    } catch (e) {
      console.warn('LocalStorage cleanup failed:', e);
    }
    api.deleteCodeDraft(selectedBlueprint.id, language).catch(() => {});
  };

  // Run LLD Test Harness
  const handleRunLldTests = async () => {
    if (!selectedBlueprint || isRunning || isSubmitting) return;
    setIsRunning(true);
    setConsoleTab('verdict');
    try {
      const res = await api.runCode(selectedBlueprint.id, language, code);
      setRunResult(res);
    } catch (err: any) {
      setRunResult({
        problemId: selectedBlueprint.id,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        compileError: err?.message || 'Failed to execute LLD test runner',
        testCaseResults: [],
      });
    } finally {
      setIsRunning(false);
    }
  };

  const fetchSubmissions = useCallback(async () => {
    if (!selectedBlueprint?.id) return;
    setIsLoadingSubmissions(true);
    try {
      const list = await api.getSubmissions(selectedBlueprint.id);
      setSubmissions(list || []);
    } catch (err) {
      console.warn('Could not load submissions for blueprint:', err);
      setSubmissions([]);
    } finally {
      setIsLoadingSubmissions(false);
    }
  }, [selectedBlueprint?.id]);

  useEffect(() => {
    if (selectedBlueprint?.id) {
      fetchSubmissions();
    }
  }, [selectedBlueprint?.id, fetchSubmissions]);

  // Auto-expand newest submission when submissions list updates
  useEffect(() => {
    if (submissions && submissions.length > 0) {
      setExpandedSubId((prev) => {
        if (!prev || !submissions.some((s) => s.id === prev)) {
          return submissions[0].id;
        }
        return prev;
      });
    }
  }, [submissions]);

  const handleCopySubCode = (id: string, codeText: string) => {
    try {
      navigator.clipboard.writeText(codeText);
      setCopiedSubId(id);
      setTimeout(() => setCopiedSubId(null), 2000);
    } catch (e) {
      console.warn('Clipboard copy failed:', e);
    }
  };

  const handleRestoreCode = (codeText: string, lang?: string) => {
    const targetLang = lang || language;
    if (lang && lang !== language) {
      setLanguage(lang);
      try {
        localStorage.setItem('learning_sysdesign_lang', lang);
      } catch {}
    }
    setCode(codeText);
    if (selectedBlueprint) {
      const draftKey = `${selectedBlueprint.id}:${targetLang}`;
      setCodeDrafts((prev) => ({
        ...prev,
        [draftKey]: codeText,
      }));
      try {
        localStorage.setItem(getDraftKey(selectedBlueprint.id, targetLang), codeText);
        localStorage.setItem(`learning_sysdesign_code_${selectedBlueprint.id}_${targetLang}`, codeText);
      } catch (e) {
        console.warn('LocalStorage save failed:', e);
      }
      api.saveCodeDraft(selectedBlueprint.id, targetLang, codeText).catch(() => {});
    }
    setActiveTab('lld');
    setSpecTab('spec');
  };

  // Submit LLD Solution
  const handleSubmitLld = async () => {
    if (!selectedBlueprint || isRunning || isSubmitting) return;
    setIsSubmitting(true);
    setConsoleTab('scenarios');
    try {
      const res = await api.submitCode(selectedBlueprint.id, language, code);
      setSubmissionResult(res);
      await fetchSubmissions();
      onRefreshUserStats?.();
      if (res.status === 'ACCEPTED') {
        setSpecTab('submissions');
      }
    } catch (err: any) {
      setSubmissionResult({
        submissionId: 'err',
        problemId: selectedBlueprint.id,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0,
        memoryMb: 0,
        beatsRuntimePercentile: 0,
        beatsMemoryPercentile: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        submittedAt: new Date().toISOString(),
        compileError: err?.message || 'Failed to submit LLD solution',
        testCaseResults: [],
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Ingest System Design Paper
  const handleIngestSysDesignDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestFile) {
      alert('Please select a System Design PDF or whitepaper first.');
      return;
    }
    const targetCourse = courseId || 'course_knowledgegraph';
    setIsIngesting(true);
    setIngestStatusText('Reading distributed architecture & synthesizing HLD/LLD blueprints...');
    try {
      await api.uploadCourseDocument(targetCourse, ingestFile, ingestFile.name, {
        track: 'SYS_DESIGN',
        easyCount,
        mediumCount,
        hardCount,
      });
      setIngestStatusText('Blueprints synthesized! Refreshing syllabus...');
      await Promise.all([fetchSysDesignBlueprints(), fetchSysDocuments()]);
      onProblemCountChange?.();
      setIsIngestModalOpen(false);
      setIngestFile(null);
    } catch (err: any) {
      alert('Document ingestion failed: ' + (err?.message || 'Server error'));
    } finally {
      setIsIngesting(false);
      setIngestStatusText('');
    }
  };

  // Delete Document Modal State
  const [deleteDocModal, setDeleteDocModal] = useState<{
    isOpen: boolean;
    docId: string;
    docTitle: string;
  }>({
    isOpen: false,
    docId: '',
    docTitle: '',
  });

  // Delete Document
  const handleDeleteDocument = (docId: string, docTitle: string) => {
    setDeleteDocModal({
      isOpen: true,
      docId,
      docTitle,
    });
  };

  const handleConfirmDeleteDocument = async () => {
    const targetCourse = courseId || 'course_knowledgegraph';
    await api.deleteCourseDocument(targetCourse, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) {
      setReadingDoc(null);
    }
    if (selectedPdfDocId === deleteDocModal.docId) {
      setSelectedPdfDocId(null);
    }
    await Promise.all([fetchSysDesignBlueprints(), fetchSysDocuments()]);
    onProblemCountChange?.();
    onRefreshUserStats?.();
  };

  // Dynamic Categories from blueprints
  const categories = useMemo(() => {
    const set = new Set<string>();
    blueprints.forEach((b) => {
      if (b.category) set.add(b.category);
    });
    return Array.from(set);
  }, [blueprints]);

  // Filtered Blueprints list (PDF filter, search query, category)
  const filteredBlueprints = useMemo(() => {
    return blueprints.filter((b) => {
      // PDF Checkbox filter
      if (selectedPdfDocId && b.documentId !== selectedPdfDocId) {
        return false;
      }
      // Category filter
      if (selectedCategory !== 'ALL' && b.category !== selectedCategory) {
        return false;
      }
      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          b.title.toLowerCase().includes(q) ||
          b.category.toLowerCase().includes(q) ||
          b.scale.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [blueprints, selectedPdfDocId, selectedCategory, searchQuery]);

  const selectedPdfDoc = useMemo(() => {
    if (!selectedPdfDocId) return null;
    return sysDocuments.find((d) => d.id === selectedPdfDocId) || null;
  }, [selectedPdfDocId, sysDocuments]);

  // Live Math Calculations
  const totalDailyWrites = dau * writesPerUser;
  const totalDailyReads = dau * readsPerUser;
  const avgWriteQps = Math.round(totalDailyWrites / 86400);
  const peakWriteQps = Math.round(avgWriteQps * 2.5);
  const avgReadQps = Math.round(totalDailyReads / 86400);
  const peakReadQps = Math.round(avgReadQps * 2.5);

  const dailyIngestGb = (totalDailyWrites * payloadKb) / (1024 * 1024);
  const fiveYearStorageTb = (dailyIngestGb * 365 * retentionYears) / 1024;
  const ingressBandwidthMbps = ((avgWriteQps * payloadKb * 8) / 1024).toFixed(1);
  const egressBandwidthMbps = ((avgReadQps * payloadKb * 8) / 1024).toFixed(1);

  const renderSubmissionsHistory = () => (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Clock size={15} color="#000000" />
          <span style={{ fontSize: '13px', fontWeight: 800, color: '#191919' }}>
            Submission History ({submissions.length})
          </span>
        </div>
        <button
          type="button"
          onClick={fetchSubmissions}
          disabled={isLoadingSubmissions}
          style={{
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            color: '#191919',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: '11px',
            fontWeight: 600,
          }}
        >
          <RotateCw size={12} className={isLoadingSubmissions ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {isLoadingSubmissions ? (
        <div style={{ padding: '32px', textAlign: 'center', color: '#6B6966', fontSize: '12px' }}>
          <Loader2 size={18} className="animate-spin" style={{ margin: '0 auto 8px', color: '#000000' }} />
          Loading submission records...
        </div>
      ) : submissions.length === 0 ? (
        <div style={{ padding: '36px 16px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
          <Clock size={24} color="#94A3B8" style={{ margin: '0 auto 8px', opacity: 0.7 }} />
          <div style={{ fontWeight: 600, color: '#334155' }}>No submissions yet</div>
          <p style={{ margin: '4px 0 0', fontSize: '11px' }}>
            Click &quot;Submit LLD Solution&quot; in the code editor to test your component implementation against the judge.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {submissions.map((sub) => {
            const isAccepted = sub.status === 'ACCEPTED';
            const isExpanded = expandedSubId === sub.id;

            return (
              <div
                key={sub.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: isAccepted ? '1px solid #BBF7D0' : '1px solid #E2E8F0',
                  borderRadius: '6px',
                  overflow: 'hidden',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                }}
              >
                {/* Submission Header */}
                <div
                  onClick={() => setExpandedSubId(isExpanded ? null : sub.id)}
                  style={{
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    backgroundColor: isAccepted ? '#F0FDF4' : '#FAFAFA',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isAccepted ? (
                      <CheckCircle2 size={15} color="#059669" />
                    ) : (
                      <XCircle size={15} color="#DC2626" />
                    )}
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: isAccepted ? '#059669' : '#DC2626',
                      }}
                    >
                      {sub.status}
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748B' }}>
                      {sub.runtimeMs ? `${sub.runtimeMs} ms` : ''}
                    </span>
                    <span
                      style={{
                        fontSize: '10px',
                        padding: '1px 5px',
                        borderRadius: '3px',
                        backgroundColor: '#F1F5F9',
                        color: '#475569',
                        fontWeight: 600,
                      }}
                    >
                      {sub.language}
                    </span>
                    {sub.passedTestCases != null && sub.totalTestCases != null && (
                      <span style={{ fontSize: '11px', color: '#64748B' }}>
                        ({sub.passedTestCases}/{sub.totalTestCases})
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '11px', color: '#64748B', whiteSpace: 'nowrap' }}>
                      {new Date(sub.submittedAt || Date.now()).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {isExpanded ? <ChevronUp size={14} color="#64748B" /> : <ChevronDown size={14} color="#64748B" />}
                  </div>
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div style={{ padding: '10px 12px', borderTop: '1px solid #E2E8F0', fontSize: '11.5px' }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '8px',
                      }}
                    >
                      <span style={{ color: '#475569' }}>
                        Pass Rate: <strong>{sub.passedTestCases} / {sub.totalTestCases}</strong>
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {sub.code && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopySubCode(sub.id, sub.code || '')}
                              style={{
                                padding: '2px 8px',
                                backgroundColor: '#F1F5F9',
                                color: '#475569',
                                border: '1px solid #CBD5E1',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px',
                              }}
                            >
                              <Copy size={10} />
                              <span>{copiedSubId === sub.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRestoreCode(sub.code || '', sub.language)}
                              style={{
                                padding: '2px 8px',
                                backgroundColor: '#F7F6F5',
                                color: '#191919',
                                border: '1px solid #E3E1DE',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px',
                              }}
                            >
                              <RotateCcw size={10} />
                              <span>Restore in Editor</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Code Snippet Box */}
                    {sub.code && (
                      <pre
                        style={{
                          backgroundColor: '#0F172A',
                          color: '#E2E8F0',
                          padding: '8px 10px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          maxHeight: '180px',
                          overflowY: 'auto',
                          fontFamily: 'monospace',
                          margin: '6px 0',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {sub.code}
                      </pre>
                    )}

                    {/* Error / Compiler Diagnostics */}
                    {sub.compileError && (
                      <div
                        style={{
                          backgroundColor: '#FEF2F2',
                          border: '1px solid #FCA5A5',
                          borderRadius: '4px',
                          padding: '8px 10px',
                          color: '#991B1B',
                          fontSize: '11px',
                          fontFamily: 'monospace',
                          whiteSpace: 'pre-wrap',
                          marginTop: '6px',
                        }}
                      >
                        {sub.compileError}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div
      style={{
        display: 'flex',
        height: '100%',
        width: '100%',
        backgroundColor: '#F7F6F5',
        overflow: 'hidden',
      }}
    >
      {/* Reusable Sidenav: 320px width consistent with all tracks */}
      <TrackSidebar
        trackTitle="System Design HLD / LLD"
        trackSubtitle={`${blueprints.length} Distributed Blueprints & Math`}
        trackIcon={<Network size={16} color="#000000" />}
        trackBadge="Track 4"
        themeColor="#000000"
        themeBg="#F7F6F5"
        solvedCount={propUserStats ? (propUserStats.solvedProblems || []).filter((id) => blueprints.some((b) => b.id === id)).length : 0}
        totalCount={blueprints.length}
        showProgressBar={true}
        ingestButtonText="+ Ingest System Design Paper / PDF"
        onIngestClick={() => setIsIngestModalOpen(true)}
        documents={sysDocuments.map((doc) => ({
          id: doc.id,
          title: doc.title,
          filename: doc.filename,
          problemCount: doc.problemIds?.length || blueprints.filter((b) => b.documentId === doc.id).length || 0,
        }))}
        selectedDocIds={selectedPdfDocId ? [selectedPdfDocId] : []}
        onSelectedDocIdsChange={(docIds) => {
          setSelectedPdfDocId(docIds.length > 0 ? docIds[docIds.length - 1] : null);
        }}
        onReadDocument={(doc) => {
          const found = sysDocuments.find((d) => d.id === doc.id);
          if (found) setReadingDoc(found);
        }}
        onDownloadDocument={(doc) => {
          const targetCourse = courseId || 'course_knowledgegraph';
          const url = api.getDocumentFileUrl(targetCourse, doc.id, true);
          window.open(url, '_blank');
        }}
        onDeleteDocument={(docId, docTitle) => handleDeleteDocument(docId, docTitle)}
        activeFilter={selectedPdfDoc ? {
          docTitle: selectedPdfDoc.title,
          count: filteredBlueprints.length,
          onClear: () => setSelectedPdfDocId(null),
        } : undefined}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search blueprints, streaming, caches..."
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedTagFilter={selectedTagFilter}
        onSelectTagFilter={setSelectedTagFilter}
        availableTags={availableTags}
        revisitCount={blueprints.filter((b) => isRevisit(b.id)).length}
        onToggleItemRevisit={toggleRevisit}
        items={filteredBlueprints.map((b) => ({
          id: b.id,
          title: b.title,
          category: b.category,
          difficulty: b.difficulty,
          documentId: b.documentId,
          metaBadge: `Scale: ${b.scale}`,
          isSolved: propUserStats?.solvedProblems?.includes(b.id),
          isRevisit: isRevisit(b.id),
          tags: getTagsForProblem(b.id),
        }))}
        selectedItemId={selectedBlueprint?.id || ''}
        onSelectItem={(id) => {
          flushPendingDraft(false);
          setSelectedBlueprintId(id);
          try {
            localStorage.setItem('learning_sysdesign_last_id', id);
          } catch {}
        }}
        isLoading={isLoading}
        loadingMessage="Loading distributed blueprints..."
        emptyMessage="No blueprints match your filter."
        footerSlot={
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid #E3E1DE',
              backgroundColor: '#F7F6F5',
              fontSize: '11px',
              color: '#6B6966',
              lineHeight: 1.4,
              flexShrink: 0,
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px', color: '#191919' }}>
              <Sparkles size={12} color="#000000" />
              FAANG Staff Architect Tip
            </div>
            Always clarify whether the system prioritizes high availability (AP) or strict consistency (CP). Back-of-the-envelope math prevents hardware under-provisioning.
          </div>
        }
      />

      {/* Central Architecture Workspace (Standardized Layout) */}
      <div style={{ flex: 1, display: 'flex', padding: '8px', gap: '8px', backgroundColor: '#F7F6F5', overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '8px', color: '#6B6966' }}>
            <Loader2 size={24} className="animate-spin" color="#000000" />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading distributed architecture blueprint...</span>
          </div>
        ) : !selectedBlueprint ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '12px', color: '#64748B' }}>
            <Network size={36} color="#CBD5E1" />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>No Blueprints Available</div>
            <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '360px', textAlign: 'center', margin: 0 }}>
              Upload a system design paper or RFC in the sidebar to generate distributed architecture blueprints.
            </p>
            <button
              type="button"
              onClick={() => setIsIngestModalOpen(true)}
              style={{
                backgroundColor: '#000000',
                color: '#FFFFFF',
                border: '1px solid #000000',
                borderRadius: '6px',
                padding: '8px 16px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: 'none',
              }}
            >
              <Sparkles size={14} />
              <span>Ingest System Design Paper</span>
            </button>
          </div>
        ) : (
          <>
            {/* Column 2: System Specification & Checklist (46% width) */}
            <div
              style={{
                flex: '0 0 46%',
                height: '100%',
                borderRadius: '6px',
                overflow: 'hidden',
                backgroundColor: '#FFFFFF',
                border: '1px solid #E3E1DE',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {/* Column 2 Top Tab Navigation */}
              <div
                style={{
                  height: '40px',
                  backgroundColor: '#FFFFFF',
                  borderBottom: '1px solid #E3E1DE',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 8px',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setSpecTab('spec')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: specTab === 'spec' ? 600 : 500,
                      borderRadius: '4px',
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: specTab === 'spec' ? '#000000' : 'transparent',
                      color: specTab === 'spec' ? '#FFFFFF' : '#6B6966',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Network size={14} color={specTab === 'spec' ? '#FFFFFF' : '#6B6966'} />
                    <span>Specification</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSpecTab('submissions')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: specTab === 'submissions' ? 600 : 500,
                      borderRadius: '4px',
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: specTab === 'submissions' ? '#000000' : 'transparent',
                      color: specTab === 'submissions' ? '#FFFFFF' : '#6B6966',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Clock size={14} color={specTab === 'submissions' ? '#FFFFFF' : '#6B6966'} />
                    <span>Submissions</span>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        backgroundColor: specTab === 'submissions' ? '#333333' : '#EAE7E3',
                        color: specTab === 'submissions' ? '#FFFFFF' : '#6B6966',
                        padding: '1px 6px',
                        borderRadius: '10px',
                      }}
                    >
                      {submissions.length}
                    </span>
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingRight: '8px', flexWrap: 'wrap' }}>
                  <ProblemTagBar
                    appliedTags={getTagsForProblem(selectedBlueprint.id)}
                    availableTags={availableTags}
                    systemTags={systemTags}
                    onToggleTag={(tag) => toggleTag(selectedBlueprint.id, tag)}
                    onAddTag={(tag) => setProblemTag(selectedBlueprint.id, tag, true)}
                    onDeleteTagGlobally={deleteTagGlobally}
                  />
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#191919',
                      backgroundColor: '#F7F6F5',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      border: '1px solid #E3E1DE',
                    }}
                  >
                    HLD / LLD
                  </span>
                </div>
              </div>

              {specTab === 'spec' && (
                <div style={{ flex: 1, overflowY: 'auto', padding: '16px' }}>
                  <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                    {selectedBlueprint.title}
                  </h2>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
                    <div
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        backgroundColor: '#F7F6F5',
                        color: '#191919',
                        fontSize: '11px',
                        fontWeight: 700,
                        border: '1px solid #E3E1DE',
                      }}
                    >
                      Target Scale: {selectedBlueprint.scale}
                    </div>

                    <div
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        backgroundColor: '#F7F6F5',
                        color: '#6B6966',
                        fontSize: '11px',
                        fontWeight: 600,
                        border: '1px solid #E3E1DE',
                      }}
                    >
                      {selectedBlueprint.category}
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: '12.5px',
                      lineHeight: 1.6,
                      color: '#334155',
                      whiteSpace: 'pre-wrap',
                      marginBottom: '20px',
                    }}
                  >
                    {cleanLatexMath(selectedBlueprint.description)}
                  </div>

                  {/* Interview Checklist */}
                  <div
                    style={{
                      backgroundColor: '#F7F6F5',
                      border: '1px solid #E3E1DE',
                      borderRadius: '8px',
                      padding: '12px',
                      marginBottom: '16px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: '#0F172A',
                        marginBottom: '8px',
                      }}
                    >
                      <CheckCircle2 size={14} color="#000000" />
                      <span>Interview Defense Checklist</span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '11.5px', color: '#475569', lineHeight: 1.5 }}>
                      {selectedBlueprint.interviewChecklist.map((item, i) => (
                        <li key={i} style={{ marginBottom: '6px' }}>
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {specTab === 'submissions' && renderSubmissionsHistory()}
            </div>

            {/* Column 3: Interactive Workspace Tabs (HLD Topology, Capacity Math, Tradeoffs, LLD Code) */}
            <div
              style={{
                flex: '1 1 54%',
                height: '100%',
                borderRadius: '8px',
                overflow: 'hidden',
                backgroundColor: '#FFFFFF',
                border: '1px solid #E2E8F0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {/* Top Tab Bar */}
              <div
                style={{
                  height: '42px',
                  backgroundColor: '#FFFFFF',
                  borderBottom: '1px solid #E2E8F0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 14px',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab('blueprint')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: 'none',
                      backgroundColor: activeTab === 'blueprint' ? '#000000' : 'transparent',
                      color: activeTab === 'blueprint' ? '#FFFFFF' : '#6B6966',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Layers size={13} />
                    <span>Architecture Topology</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('capacity')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: 'none',
                      backgroundColor: activeTab === 'capacity' ? '#000000' : 'transparent',
                      color: activeTab === 'capacity' ? '#FFFFFF' : '#6B6966',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Calculator size={13} />
                    <span>Capacity Math</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('tradeoffs')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: 'none',
                      backgroundColor: activeTab === 'tradeoffs' ? '#000000' : 'transparent',
                      color: activeTab === 'tradeoffs' ? '#FFFFFF' : '#6B6966',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Scale size={13} />
                    <span>Trade-off Matrix</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('lld')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: 'none',
                      backgroundColor: activeTab === 'lld' ? '#000000' : 'transparent',
                      color: activeTab === 'lld' ? '#FFFFFF' : '#6B6966',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Code2 size={13} />
                    <span>LLD Code & Tests</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('submissions')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 10px',
                      borderRadius: '5px',
                      border: 'none',
                      backgroundColor: activeTab === 'submissions' ? '#000000' : 'transparent',
                      color: activeTab === 'submissions' ? '#FFFFFF' : '#6B6966',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Clock size={13} />
                    <span>Submissions</span>
                    {submissions.length > 0 && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          backgroundColor: activeTab === 'submissions' ? 'rgba(255, 255, 255, 0.25)' : '#E3E1DE',
                          color: activeTab === 'submissions' ? '#FFFFFF' : '#6B6966',
                          padding: '1px 5px',
                          borderRadius: '8px',
                        }}
                      >
                        {submissions.length}
                      </span>
                    )}
                  </button>
                </div>

                <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                  {activeTab === 'blueprint' && 'Visual Pipeline Flow'}
                  {activeTab === 'capacity' && 'Hardware Sizing Engine'}
                  {activeTab === 'tradeoffs' && 'CAP & Design Decisions'}
                  {activeTab === 'lld' && 'Low-Level Design Sandbox'}
                  {activeTab === 'submissions' && 'Submission History & Verifications'}
                </div>
              </div>

              {/* Tab 1: Architecture Topology */}
              {activeTab === 'blueprint' && (
                <div
                  style={{
                    flex: 1,
                    padding: '16px',
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px',
                  }}
                >
                  {/* Visual Pipeline Flow */}
                  <div
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      padding: '18px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', marginBottom: '14px' }}>
                      End-to-End Request Pipeline Flow
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: '14px',
                      }}
                    >
                      {selectedBlueprint.architectureNodes.map((node, nIdx) => (
                        <div
                          key={nIdx}
                          style={{
                            backgroundColor: '#F8FAFC',
                            border: '1.5px solid #E2E8F0',
                            borderRadius: '8px',
                            padding: '14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                            position: 'relative',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                color: '#191919',
                                backgroundColor: '#F7F6F5',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                border: '1px solid #E3E1DE',
                              }}
                            >
                              Tier {nIdx + 1}
                            </span>
                            <Server size={14} color="#64748B" />
                          </div>

                          <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                            {node.name}
                          </div>

                          <div style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.4 }}>
                            {node.role}
                          </div>

                          <div
                            style={{
                              marginTop: 'auto',
                              padding: '4px 8px',
                              backgroundColor: '#F7F6F5',
                              border: '1px solid #E3E1DE',
                              borderRadius: '4px',
                              fontSize: '10.5px',
                              fontWeight: 600,
                              color: '#191919',
                            }}
                          >
                            {node.tech}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Quick Metrics Bar */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, 1fr)',
                      gap: '12px',
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        padding: '12px 14px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Avg Read QPS</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>
                        {avgReadQps.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '10px', color: '#059669', fontWeight: 600, marginTop: '2px' }}>
                        Peak: {peakReadQps.toLocaleString()} QPS
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        padding: '12px 14px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Avg Write QPS</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>
                        {avgWriteQps.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 600, marginTop: '2px' }}>
                        Peak: {peakWriteQps.toLocaleString()} QPS
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        padding: '12px 14px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Daily Ingest</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>
                        {dailyIngestGb >= 1024
                          ? `${(dailyIngestGb / 1024).toFixed(1)} TB/day`
                          : `${dailyIngestGb.toFixed(1)} GB/day`}
                      </div>
                      <div style={{ fontSize: '10px', color: '#64748B', fontWeight: 600, marginTop: '2px' }}>
                        {retentionYears}-Year: {fiveYearStorageTb.toFixed(1)} TB
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        padding: '12px 14px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Throughput</div>
                      <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>
                        {egressBandwidthMbps} Mb/s
                      </div>
                      <div style={{ fontSize: '10px', color: '#0284C7', fontWeight: 600, marginTop: '2px' }}>
                        Ingress: {ingressBandwidthMbps} Mb/s
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Back-of-the-Envelope Capacity Estimator */}
              {activeTab === 'capacity' && (
                <div
                  style={{
                    flex: 1,
                    padding: '16px',
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px',
                  }}
                >
                  <div
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      padding: '16px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
                      <Calculator size={16} color="#000000" />
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                        Live Capacity & Scale Estimator
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '14px',
                      }}
                    >
                      {/* DAU */}
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '4px' }}>
                          Daily Active Users (DAU): {dau.toLocaleString()}
                        </label>
                        <input
                          type="range"
                          min="1000000"
                          max="500000000"
                          step="1000000"
                          value={dau}
                          onChange={(e) => setDau(Number(e.target.value))}
                          style={{ width: '100%', accentColor: '#000000' }}
                        />
                      </div>

                      {/* Reads / User */}
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '4px' }}>
                          Reads per User / Day: {readsPerUser}
                        </label>
                        <input
                          type="range"
                          min="1"
                          max="200"
                          value={readsPerUser}
                          onChange={(e) => setReadsPerUser(Number(e.target.value))}
                          style={{ width: '100%', accentColor: '#000000' }}
                        />
                      </div>

                      {/* Writes / User */}
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '4px' }}>
                          Writes per User / Day: {writesPerUser}
                        </label>
                        <input
                          type="range"
                          min="0.1"
                          max="50"
                          step="0.1"
                          value={writesPerUser}
                          onChange={(e) => setWritesPerUser(Number(e.target.value))}
                          style={{ width: '100%', accentColor: '#000000' }}
                        />
                      </div>

                      {/* Payload Size */}
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '4px' }}>
                          Average Payload Size: {payloadKb} KB
                        </label>
                        <input
                          type="range"
                          min="0.5"
                          max="50"
                          step="0.5"
                          value={payloadKb}
                          onChange={(e) => setPayloadKb(Number(e.target.value))}
                          style={{ width: '100%', accentColor: '#000000' }}
                        />
                      </div>

                      {/* Retention */}
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '4px' }}>
                          Data Retention: {retentionYears} Years
                        </label>
                        <input
                          type="range"
                          min="1"
                          max="10"
                          value={retentionYears}
                          onChange={(e) => setRetentionYears(Number(e.target.value))}
                          style={{ width: '100%', accentColor: '#000000' }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Calculations Breakdown */}
                  <div
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', marginBottom: '12px' }}>
                      Mathematical Derivation & Hardware Sizing
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontFamily: 'monospace', fontSize: '11.5px', color: '#334155' }}>
                      <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                        <strong>Total Daily Reads:</strong> {dau.toLocaleString()} DAU × {readsPerUser} reads ={' '}
                        <span style={{ color: '#059669', fontWeight: 700 }}>{totalDailyReads.toLocaleString()} reads/day</span>
                      </div>
                      <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                        <strong>Average Read QPS:</strong> {totalDailyReads.toLocaleString()} / 86,400s ={' '}
                        <span style={{ color: '#059669', fontWeight: 700 }}>{avgReadQps.toLocaleString()} QPS</span> (Peak 2.5×: {peakReadQps.toLocaleString()} QPS)
                      </div>
                      <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                        <strong>Average Write QPS:</strong> {totalDailyWrites.toLocaleString()} / 86,400s ={' '}
                        <span style={{ color: '#191919', fontWeight: 700 }}>{avgWriteQps.toLocaleString()} QPS</span> (Peak 2.5×: {peakWriteQps.toLocaleString()} QPS)
                      </div>
                      <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                        <strong>Daily Storage Growth:</strong> {totalDailyWrites.toLocaleString()} writes × {payloadKb} KB ={' '}
                        <span style={{ color: '#DC2626', fontWeight: 700 }}>{dailyIngestGb.toFixed(2)} GB / day</span>
                      </div>
                      <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                        <strong>5-Year Storage Capacity (with 3x replication):</strong> {(fiveYearStorageTb * 3).toFixed(2)} TB total raw disk required
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Trade-off Matrix */}
              {activeTab === 'tradeoffs' && (
                <div
                  style={{
                    flex: 1,
                    padding: '16px',
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                    Architectural Trade-offs & Decisions for {selectedBlueprint.title}
                  </div>

                  {selectedBlueprint.keyTradeoffs.map((to, i) => (
                    <div
                      key={i}
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        padding: '16px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                          {to.dimension}
                        </div>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: '#F7F6F5',
                            color: '#191919',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            border: '1px solid #E3E1DE',
                          }}
                        >
                          Decision: {to.decision}
                        </span>
                      </div>

                      <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.6 }}>
                        <strong>Engineering Rationale:</strong> {to.rationale}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Tab 4: LLD Code Implementation & Tests */}
              {activeTab === 'lld' && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', overflow: 'hidden', padding: '8px' }}>
                  {/* Top Editor Container */}
                  <div style={{ flex: '0 0 62%', backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', overflow: 'hidden' }}>
                    <LeetCodeEditor
                      code={code}
                      setCode={handleCodeChange}
                      language={language}
                      setLanguage={handleLanguageChange}
                      onResetToStarter={handleResetToStarter}
                      saveStatus={editorSaveStatus}
                      problemTitle={selectedBlueprint?.title}
                    />
                  </div>

                  {/* Bottom Test Runner Console */}
                  <div
                    style={{
                      flex: '1 1 38%',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                    }}
                  >
                    {/* Console Action Bar */}
                    <div
                      style={{
                        padding: '8px 14px',
                        borderBottom: '1px solid #E3E1DE',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: '#FAFAF9',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setConsoleTab('verdict')}
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: '4px',
                            border: 'none',
                            cursor: 'pointer',
                            backgroundColor: consoleTab === 'verdict' ? '#000000' : 'transparent',
                            color: consoleTab === 'verdict' ? '#FFFFFF' : '#6B6966',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          Execution Verdict
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsoleTab('scenarios')}
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: '4px',
                            border: 'none',
                            cursor: 'pointer',
                            backgroundColor: consoleTab === 'scenarios' ? '#000000' : 'transparent',
                            color: consoleTab === 'scenarios' ? '#FFFFFF' : '#6B6966',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          Test Scenarios
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsoleTab('raw')}
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: '4px',
                            border: 'none',
                            cursor: 'pointer',
                            backgroundColor: consoleTab === 'raw' ? '#000000' : 'transparent',
                            color: consoleTab === 'raw' ? '#FFFFFF' : '#6B6966',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          Raw Logs
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={handleRunLldTests}
                          disabled={isRunning || isSubmitting}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '5px 12px',
                            borderRadius: '6px',
                            border: '1px solid #E3E1DE',
                            backgroundColor: '#FFFFFF',
                            color: '#191919',
                            fontSize: '11.5px',
                            fontWeight: 500,
                            cursor: isRunning || isSubmitting ? 'not-allowed' : 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {isRunning ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} color="#191919" />}
                          <span>{isRunning ? 'Running...' : 'Run Tests'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSubmitLld}
                          disabled={isRunning || isSubmitting}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '5px 14px',
                            borderRadius: '6px',
                            border: '1px solid #000000',
                            backgroundColor: '#000000',
                            color: '#FFFFFF',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            cursor: isRunning || isSubmitting ? 'not-allowed' : 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {isSubmitting ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
                          <span>{isSubmitting ? 'Grading...' : 'Submit LLD'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Console Body */}
                    <div style={{ flex: 1, padding: '12px', overflowY: 'auto', backgroundColor: '#0F1117', color: '#ECEFF4', fontFamily: "'JetBrains Mono', monospace", fontSize: '11.5px' }}>
                      {consoleTab === 'verdict' && (
                        <div>
                          {runResult || submissionResult ? (
                            <div>
                              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px', color: (runResult?.status === 'ACCEPTED' || submissionResult?.status === 'ACCEPTED') ? '#34D399' : '#F87171' }}>
                                Status: {runResult?.status || submissionResult?.status}
                              </div>
                              <div style={{ color: '#94A3B8', marginBottom: '8px' }}>
                                Passed: {runResult?.passedTestCases ?? submissionResult?.passedTestCases ?? 0} / {runResult?.totalTestCases ?? submissionResult?.totalTestCases ?? 0} test cases | Runtime: {runResult?.runtimeMs ?? submissionResult?.runtimeMs ?? 0} ms
                              </div>
                              {(runResult?.compileError || submissionResult?.compileError) && (
                                <pre style={{ color: '#F87171', whiteSpace: 'pre-wrap', margin: 0 }}>
                                  {runResult?.compileError || submissionResult?.compileError}
                                </pre>
                              )}
                            </div>
                          ) : (
                            <div style={{ color: '#64748B' }}>
                              Click &quot;Run Engine Tests&quot; or &quot;Submit LLD Solution&quot; to test your low-level data structures and algorithmic efficiency against test scenarios.
                            </div>
                          )}
                        </div>
                      )}

                      {consoleTab === 'scenarios' && (
                        <div>
                          {((submissionResult?.testCaseResults || runResult?.testCaseResults) || []).length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              {(submissionResult?.testCaseResults || runResult?.testCaseResults || []).map((tc, idx) => (
                                <div key={idx} style={{ padding: '8px 10px', backgroundColor: '#1E293B', borderRadius: '4px' }}>
                                  <div style={{ fontWeight: 700, color: tc.passed ? '#34D399' : '#F87171' }}>
                                    Scenario #{idx + 1}: {tc.passed ? 'PASSED' : 'FAILED'}
                                  </div>
                                  <div style={{ fontSize: '10.5px', color: '#94A3B8', marginTop: '2px' }}>
                                    Input: {tc.input}
                                  </div>
                                  <div style={{ fontSize: '10.5px', color: '#94A3B8' }}>
                                    Expected: {tc.expectedOutput} | Actual: {tc.actualOutput}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div style={{ color: '#64748B' }}>No scenario breakdown available yet. Run or submit tests to view individual test case assertions.</div>
                          )}
                        </div>
                      )}

                      {consoleTab === 'raw' && (
                        <pre style={{ margin: 0, whiteSpace: 'pre-wrap', color: '#94A3B8' }}>
                          {JSON.stringify(submissionResult || runResult || { message: 'No execution logs recorded yet.' }, null, 2)}
                        </pre>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 5: Submissions View */}
              {activeTab === 'submissions' && (
                <div style={{ flex: 1, overflowY: 'auto', backgroundColor: '#FFFFFF', display: 'flex', flexDirection: 'column' }}>
                  {renderSubmissionsHistory()}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Ingest System Design Paper Modal */}
      {isIngestModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => !isIngesting && setIsIngestModalOpen(false)}
        >
          <div
            style={{
              width: '520px',
              maxWidth: '95vw',
              backgroundColor: '#FFFFFF',
              borderRadius: '10px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#F7F6F5', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Network size={20} color="#000000" />
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                    Ingest System Design Paper / Whitepaper
                  </h3>
                  <p style={{ fontSize: '11px', color: '#6B6966', margin: 0 }}>
                    Synthesize distributed architecture blueprints and HLD/LLD challenges via AI
                  </p>
                </div>
              </div>
              {!isIngesting && (
                <button
                  type="button"
                  onClick={() => setIsIngestModalOpen(false)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
                >
                  <X size={18} />
                </button>
              )}
            </div>

            {/* Modal Body */}
            <form onSubmit={handleIngestSysDesignDocument} style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* File Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed #E3E1DE',
                  borderRadius: '8px',
                  backgroundColor: ingestFile ? '#F7F6F5' : '#FFFFFF',
                  padding: '24px 16px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      const file = e.target.files[0];
                      if (!file.name.toLowerCase().endsWith('.pdf')) {
                        alert('Only PDF files are supported.');
                        return;
                      }
                      setIngestFile(file);
                    }
                  }}
                />

                {ingestFile ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', maxWidth: '100%', overflow: 'hidden', padding: '0 8px', boxSizing: 'border-box' }}>
                    <FileText size={28} color="#000000" />
                    <div
                      title={ingestFile.name}
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        color: '#1E293B',
                        maxWidth: '100%',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        boxSizing: 'border-box',
                      }}
                    >
                      {ingestFile.name}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      {(ingestFile.size / 1024).toFixed(1)} KB • Ready to extract System Design blueprints
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                    <UploadCloud size={30} color="#000000" />
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#1E293B' }}>
                      Choose a System Design PDF or whitepaper
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      Supports Dynamo, Spanner, Kafka, HLD architectures, or microservices whitepapers.
                    </div>
                  </div>
                )}
              </div>

              {/* Difficulty Distribution Selector */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '8px', display: 'block' }}>
                  Target Labs Distribution
                </label>
                <DifficultyMixSelector
                  easyCount={easyCount}
                  setEasyCount={setEasyCount}
                  mediumCount={mediumCount}
                  setMediumCount={setMediumCount}
                  hardCount={hardCount}
                  setHardCount={setHardCount}
                />
              </div>

              {/* Progress status if ingesting */}
              {isIngesting && (
                <div style={{ padding: '10px 14px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '8px', color: '#191919', fontSize: '12px' }}>
                  <Loader2 size={15} className="animate-spin" />
                  <span>{ingestStatusText || 'Extracting distributed architectures & generating blueprints...'}</span>
                </div>
              )}

              {/* Ingested Documents List */}
              {sysDocuments.length > 0 && (
                <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Ingested Literature in this Course ({sysDocuments.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '130px', overflowY: 'auto' }}>
                    {sysDocuments.map((doc) => (
                      <div
                        key={doc.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          backgroundColor: '#F8FAFC',
                          borderRadius: '6px',
                          border: '1px solid #E2E8F0',
                          fontSize: '11.5px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                          <FileText size={13} color="#000000" />
                          <span style={{ fontWeight: 600, color: '#1E293B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {doc.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteDocument(doc.id, doc.title)}
                          title="Delete document and its generated blueprints"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#94A3B8',
                            cursor: 'pointer',
                            padding: '2px',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.color = '#DC2626')}
                          onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setIsIngestModalOpen(false)}
                  disabled={isIngesting}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    backgroundColor: '#FFFFFF',
                    color: '#475569',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: isIngesting ? 'not-allowed' : 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!ingestFile || isIngesting}
                  style={{
                    padding: '7px 16px',
                    borderRadius: '6px',
                    border: '1px solid #000000',
                    backgroundColor: !ingestFile || isIngesting ? '#E3E1DE' : '#000000',
                    color: !ingestFile || isIngesting ? '#6B6966' : '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: !ingestFile || isIngesting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {isIngesting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{isIngesting ? 'Synthesizing Labs...' : 'Ingest & Generate Blueprints'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PDF Reader Modal */}
      <PdfReaderModal
        doc={readingDoc}
        isOpen={!!readingDoc}
        onClose={() => setReadingDoc(null)}
      />

      {/* Delete Document Confirmation Modal */}
      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={() => setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' })}
        onConfirm={handleConfirmDeleteDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName="System Design"
      />
    </div>
  );
};

export default SystemDesignWorkspace;
