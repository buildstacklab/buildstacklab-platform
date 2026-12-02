import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Database,
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Zap,
  Terminal,
  Layers,
  Sparkles,
  ShieldCheck,
  Code2,
  Table,
  Search,
  Cpu,
  FileText,
  Activity,
  ArrowRight,
  UploadCloud,
  X,
  Loader2,
  Check,
  ExternalLink,
  BookOpen,
  Sliders,
  ChevronRight,
  Flame,
  Trash2,
  Download,
  Eye,
  ChevronDown,
  ChevronUp,
  Copy,
  Clock,
  RotateCw,
} from 'lucide-react';
import LeetCodeEditor from '../CodeEditor/LeetCodeEditor';
import { PdfReaderModal } from '../PdfReader/PdfReaderModal';
import TrackSidebar from '../Sidebar/TrackSidebar';
import DeleteDocumentModal from '../Modal/DeleteDocumentModal';
import ResetCodeModal from '../Modal/ResetCodeModal';
import api, {
  ProblemDto,
  RunCodeResponseDto,
  SubmissionResponseDto,
  SubmissionRecordDto,
  UserStatsDto,
  CourseDocumentDto,
} from '../../services/api';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import { useAuth } from '../../context/AuthContext';
import { safeStorageSet } from '../../utils/safeStorage';
import { useProblemTags } from '../../hooks/useProblemTags';
import ProblemTagBar from '../Common/ProblemTagBar';

export interface DatabaseChallenge {
  id: string;
  title: string;
  slug?: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  category: 'Indexing & Storage' | 'Durability & ACID' | 'Caching & In-Memory' | 'Transaction Isolation' | 'Storage Engines' | 'Query Engine' | string;
  description: string;
  invariants: string[];
  sampleOutput?: string;
  testHarnessCode?: string;
  starterTemplates: Record<string, string>;
  isAiGenerated?: boolean;
  documentId?: string;
  courseId?: string;
}

interface DatabaseEnginesWorkspaceProps {
  courseId?: string;
  onRefreshUserStats?: () => void;
  onProblemCountChange?: () => void;
  userStats?: UserStatsDto | null;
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

const isGenericDummyTemplate = (codeStr: string | null | undefined, javaTmpl?: string): boolean => {
  if (!codeStr || !codeStr.trim()) return true;
  if (
    (/\bint\s+solve\s*\(\s*\)/.test(codeStr) ||
      /\bfunction\s+solve\s*\(\s*\)/.test(codeStr) ||
      /\bvar\s+solve\s*=\s*function/.test(codeStr)) &&
    (codeStr.includes('Write your solution here') || codeStr.includes('return 0;'))
  ) {
    return true;
  }
  return false;
};

const getAccurateDatabaseStarterTemplate = (challenge: DatabaseChallenge | null, targetLang: string): string => {
  if (!challenge) return '';

  const templates = challenge.starterTemplates || {};
  const normTarget = targetLang.toLowerCase();

  // 1. Try finding template in challenge
  let foundKey = Object.keys(templates).find((k) => k.toLowerCase() === normTarget);
  if (!foundKey) {
    if (normTarget === 'javascript' || normTarget === 'js') {
      foundKey = Object.keys(templates).find((k) => k.toLowerCase() === 'javascript' || k.toLowerCase() === 'js');
    } else if (normTarget === 'typescript' || normTarget === 'ts') {
      foundKey = Object.keys(templates).find((k) => k.toLowerCase() === 'typescript' || k.toLowerCase() === 'ts');
    }
  }

  const current = foundKey ? templates[foundKey] : undefined;
  const javaCode = templates['Java'] || templates['java'];

  if (current && current.trim() && !isGenericDummyTemplate(current, javaCode)) {
    return current;
  }

  const title = (challenge.title || '').toLowerCase();
  const slug = (challenge.slug || '').toLowerCase();

  // 2. Exact ES6 class definitions for Database & Storage Engine challenges
  if (normTarget === 'javascript' || normTarget === 'js') {
    if (title.includes('index-free') || title.includes('adjacency') || slug.includes('ifa')) {
      return `class NodeRecord {
    constructor(nodeId) {
        this.nodeId = nodeId;
        this.firstOutEdgeOffset = -1;
        this.firstInEdgeOffset = -1;
    }
}

class EdgeRecord {
    constructor(edgeId, src, dst) {
        this.edgeId = edgeId;
        this.sourceNodeId = src;
        this.targetNodeId = dst;
        this.nextOutEdgeOffset = -1;
        this.prevOutEdgeOffset = -1;
        this.nextInEdgeOffset = -1;
        this.prevInEdgeOffset = -1;
    }
}

class IndexFreeAdjacencyStore {
    constructor() {
        // TODO: Declare physical storage buffers and offset tracking
    }

    allocateNode(nodeId) {
        // TODO: Implement node allocation
        return false;
    }

    allocateEdge(edgeId, srcNodeId, dstNodeId) {
        // TODO: Implement edge allocation and pointer wiring
        return false;
    }

    traverseOutgoing(nodeId) {
        // TODO: Traverse outgoing edges via direct pointer dereferencing
        return [];
    }

    deleteEdge(edgeId) {
        // TODO: Splice edge out of doubly-linked adjacency chains
        return false;
    }
}`;
    }

    if (title.includes('strict two-phase') || title.includes('ss2pl') || title.includes('concurrency manager')) {
      return `const LockMode = {
    SHARED: 'SHARED',
    EXCLUSIVE: 'EXCLUSIVE'
};

class SS2PLConcurrencyManager {
    constructor() {
        // TODO: Define lock table, transaction state tables, and wait-for graph structures
    }

    beginTx() {
        // TODO: Allocate monotonically increasing tx_id
        return 0;
    }

    acquireLock(txId, resourceId, mode) {
        // TODO: Check compatibility, manage upgrade, detect deadlocks in wait-for graph
        return false;
    }

    commitTx(txId) {
        // TODO: Release all held locks at EOT and wake eligible waiting transactions
    }

    abortTx(txId) {
        // TODO: Abort transaction, release all locks, prune wait-for graph
    }
}`;
    }

    if (title.includes('write-ahead logging') || title.includes('wal') || title.includes('aries')) {
      if (title.includes('append-only') || title.includes('walrecovery')) {
        return `class WALRecovery {
    constructor() {
        this.nextLsn = 0;
        this.checkpointLsn = 0;
        // TODO: In-memory log representation
    }

    appendLog(record) {
        // TODO: assign LSN, append to log, optionally flush
    }

    checkpoint() {
        // TODO: record checkpoint LSN and possibly truncate log
    }

    crashAndRecover() {
        // TODO: simulate crash and run ARIES analysis, redo, undo
    }

    execute() {
        // TODO: driver that performs updates, crashes, recovers, and verifies state
        return false;
    }
}`;
      }
      return `const RecordType = {
    BEGIN: 'BEGIN',
    UPDATE: 'UPDATE',
    COMMIT: 'COMMIT',
    ABORT: 'ABORT',
    CLR: 'CLR',
    CHECKPOINT: 'CHECKPOINT'
};

class LogRecord {
    constructor(lsn, prevLsn, txId, type, pageId = null, beforeImg = null, afterImg = null, undoNextLsn = -1) {
        this.lsn = lsn;
        this.prevLsn = prevLsn;
        this.txId = txId;
        this.type = type;
        this.pageId = pageId;
        this.beforeImage = beforeImg;
        this.afterImage = afterImg;
        this.undoNextLsn = undoNextLsn;
    }
}

class AriesRecoveryEngine {
    constructor() {
        // TODO: Declare WAL log buffer, Dirty Page Table (DPT), Transaction Table (TT), and Page Store
    }

    appendLogRecord(txId, type, pageId, beforeImg, afterImg) {
        // TODO: Append record with monotonically increasing LSN and update TT
        return -1;
    }

    flushLog(upToLsn) {
        // TODO: Persist log records up to specified LSN
    }

    writePage(pageId, content, pageLsn) {
        // TODO: Enforce WAL invariant: pageLsn <= flushedLsn before persisting page
    }

    recover() {
        // TODO: Execute 3-phase ARIES recovery: Analysis, Redo (Repeating History), Undo (with CLRs)
    }
}`;
    }

    if (title.includes('b+ tree') || title.includes('bplus') || title.includes('index storage')) {
      return `class Entry {
    constructor(key, value) {
        this.key = key;
        this.value = value;
    }
}

class BPlusTreeEngine {
    constructor(order = 4) {
        this.order = order;
        // TODO: Initialize root leaf page
    }

    insert(key, value) {
        // TODO: Implement insert with page split propagation
        return false;
    }

    search(key) {
        // TODO: Implement O(log N) point search
        return null;
    }

    rangeScan(startKey, endKey) {
        // TODO: Find starting leaf via binary search, then follow leaf pointers
        return [];
    }
}`;
    }

    if (title.includes('buffer pool') || title.includes('clock eviction')) {
      return `class BufferPool {
    constructor(capacity) {
        this.capacity = capacity;
        // TODO: initialize frame table, clock hand, and simulated disk store
    }

    fetchPage(pageId) {
        // TODO: locate page in pool or load from disk, apply CLOCK eviction if needed
        return null;
    }

    unpinPage(pageId, isDirty) {
        // TODO: decrement pin count and set dirty flag if applicable
    }

    execute() {
        // TODO: driver that validates invariants under load
        return false;
    }
}`;
    }
  }

  // 3. Dynamic synthesis from Java class
  if (javaCode) {
    const classMatch = javaCode.match(/public\s+class\s+([a-zA-Z0-9_]+)/) || javaCode.match(/class\s+([a-zA-Z0-9_]+)/);
    if (classMatch) {
      const clsName = classMatch[1];
      const methodRegex = /public\s+(?:static\s+)?([\w<>\[\]]+)\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/g;
      const methods: string[] = [];
      let m;
      while ((m = methodRegex.exec(javaCode)) !== null) {
        const retType = m[1];
        const mName = m[2];
        const rawParams = m[3];
        if (mName === clsName) continue;
        const params = rawParams
          ? rawParams.split(',').map((p) => p.trim().split(/\s+/).pop() || '').filter(Boolean).join(', ')
          : '';
        const defRet = retType === 'void' ? 'return;' : retType === 'boolean' ? 'return false;' : retType.includes('[]') || retType.includes('List') ? 'return [];' : retType === 'String' ? 'return null;' : 'return 0;';
        methods.push(`    ${mName}(${params}) {\n        // TODO: Implement ${mName}\n        ${defRet}\n    }`);
      }

      if (methods.length > 0) {
        return `class ${clsName} {\n    constructor() {\n        // TODO: Initialize data structures\n    }\n\n${methods.join('\n\n')}\n}`;
      }
    }
  }

  return current || '';
};

export const DatabaseEnginesWorkspace: React.FC<DatabaseEnginesWorkspaceProps> = ({
  courseId,
  onRefreshUserStats,
  onProblemCountChange,
  userStats: propUserStats,
}) => {
  const [challenges, setChallenges] = useState<DatabaseChallenge[]>([]);
  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      return localStorage.getItem('learning_db_last_id') || '';
    } catch {
      return '';
    }
  });
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoadingProblems, setIsLoadingProblems] = useState<boolean>(true);

  // Submissions & User Stats Tracking
  const [submissions, setSubmissions] = useState<SubmissionRecordDto[]>([]);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState<boolean>(false);
  const [internalUserStats, setInternalUserStats] = useState<UserStatsDto | null>(null);
  const [specTab, setSpecTab] = useState<'spec' | 'invariants' | 'submissions'>('spec');
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [copiedSubId, setCopiedSubId] = useState<string | null>(null);

  const handleCopySubCode = (id: string, codeText: string) => {
    try {
      navigator.clipboard.writeText(codeText);
      setCopiedSubId(id);
      setTimeout(() => setCopiedSubId(null), 2000);
    } catch (e) {
      console.warn('Clipboard copy failed:', e);
    }
  };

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

  const currentUserStats = propUserStats || internalUserStats;

  // Editor language & code
  const { user } = useAuth();
  const userPrefix = user?.id || 'guest';

  const getDraftKey = useCallback(
    (challengeId: string, lang: string) => `learning_db_code_${userPrefix}_${challengeId}_${lang}`,
    [userPrefix]
  );
  const getLangKey = useCallback(
    (challengeId: string) => `learning_db_last_lang_${userPrefix}_${challengeId}`,
    [userPrefix]
  );

  const [language, setLanguage] = useState<string>(() => {
    try {
      return localStorage.getItem('learning_db_lang') || 'Java';
    } catch {
      return 'Java';
    }
  });

  // Drafts keyed by `problemId:language`
  const [codeDrafts, setCodeDrafts] = useState<Record<string, string>>({});
  const [code, setCode] = useState<string>('');
  const [isResetModalOpen, setIsResetModalOpen] = useState<boolean>(false);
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

  // Execution states
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<RunCodeResponseDto | null>(null);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResponseDto | null>(null);
  const [lastAction, setLastAction] = useState<'run' | 'submit' | null>(null);
  const [consoleTab, setConsoleTab] = useState<'verdict' | 'scenarios' | 'raw'>('verdict');

  // DB Literature Ingestion Modal State
  const [isIngestModalOpen, setIsIngestModalOpen] = useState<boolean>(false);
  const [ingestFile, setIngestFile] = useState<File | null>(null);
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(2);
  const [hardCount, setHardCount] = useState<number>(1);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [ingestStatusText, setIngestStatusText] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 1. Fetch Dynamic Problems from Backend
  const fetchDatabaseProblems = async () => {
    setIsLoadingProblems(true);
    try {
      let problems: ProblemDto[] = [];
      if (courseId) {
        try {
          problems = await api.getCourseTrackProblems(courseId, 'DATABASE');
        } catch {
          problems = [];
        }
      } else {
        problems = await api.getProblems({ track: 'DATABASE' });
      }

      if (problems && problems.length > 0) {
        const mapped: DatabaseChallenge[] = problems.map((p) => {
          return {
            id: p.id,
            title: cleanLatexMath(p.title),
            slug: p.slug,
            difficulty: p.difficulty,
            category: p.category || 'Indexing & Storage',
            description: cleanLatexMath(p.description),
            invariants: (p.invariants || []).map(cleanLatexMath),
            sampleOutput: p.testHarnessCode || undefined,
            testHarnessCode: p.testHarnessCode,
            starterTemplates: p.starterTemplates || {},
            isAiGenerated: true,
            documentId: p.documentId,
            courseId: p.courseId,
          };
        });

        setChallenges(mapped);
        setSelectedId((prev) => {
          if (prev && mapped.some((m) => m.id === prev)) {
            return prev;
          }
          return mapped[0]?.id || '';
        });
      } else {
        setChallenges([]);
        setSelectedId('');
      }
    } catch (err) {
      console.warn('Could not load dynamic database problems:', err);
      setChallenges([]);
      setSelectedId('');
    } finally {
      setIsLoadingProblems(false);
    }
  };

  const [dbDocuments, setDbDocuments] = useState<CourseDocumentDto[]>([]);
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);

  const fetchDbDocuments = async () => {
    try {
      const targetCourse = courseId || 'course_knowledgegraph';
      const docs = await api.getCourseDocuments(targetCourse, 'DATABASE');
      setDbDocuments(docs);
    } catch (err) {
      console.warn('Could not load Database documents:', err);
    }
  };

  useEffect(() => {
    fetchDatabaseProblems();
    fetchDbDocuments();
  }, [courseId]);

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

  const handleDeleteDbDocument = (doc: CourseDocumentDto) => {
    setDeleteDocModal({
      isOpen: true,
      docId: doc.id,
      docTitle: doc.title,
    });
  };

  const handleConfirmDeleteDbDocument = async () => {
    const targetCourse = courseId || 'course_knowledgegraph';
    await api.deleteCourseDocument(targetCourse, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) {
      setReadingDoc(null);
    }
    await fetchDbDocuments();
    await fetchDatabaseProblems();
    if (onProblemCountChange) onProblemCountChange();
  };

  const currentChallenge = useMemo(() => {
    if (challenges.length === 0) return null;
    return challenges.find((ch) => ch.id === selectedId) || challenges[0] || null;
  }, [challenges, selectedId]);

  // Fetch submission history for current challenge
  const fetchSubmissions = async () => {
    if (!currentChallenge?.id) {
      setSubmissions([]);
      return;
    }
    setIsLoadingSubmissions(true);
    try {
      const list = await api.getSubmissions(currentChallenge.id);
      setSubmissions(list || []);
    } catch (err) {
      console.warn('Could not load submissions for challenge:', err);
      setSubmissions([]);
    } finally {
      setIsLoadingSubmissions(false);
    }
  };

  const fetchUserStats = async () => {
    try {
      const stats = await api.getUserStats();
      setInternalUserStats(stats);
    } catch (err) {
      console.warn('Could not load user stats:', err);
    }
  };

  useEffect(() => {
    fetchSubmissions();
  }, [currentChallenge?.id]);

  useEffect(() => {
    if (!propUserStats) {
      fetchUserStats();
    }
  }, [propUserStats]);

  // Solved labs count
  const solvedLabsCount = useMemo(() => {
    if (!currentUserStats?.solvedProblemIds) return 0;
    return challenges.filter((ch) => currentUserStats.solvedProblemIds.includes(ch.id)).length;
  }, [challenges, currentUserStats]);

  // Restore code from previous submission into editor
  // Debounced cloud draft timer & active request tracking
  const debouncedDraftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<{ challengeId: string; language: string; code: string } | null>(null);
  const activeEditorRef = useRef<{ challengeId: string; language: string }>({ challengeId: selectedId, language });
  const hasEditedCurrentRef = useRef<boolean>(false);
  const [editorSaveStatus, setEditorSaveStatus] = useState<string>('Saved');

  useEffect(() => {
    activeEditorRef.current = { challengeId: currentChallenge?.id || '', language };
  }, [currentChallenge?.id, language]);

  const flushPendingDraft = useCallback((useKeepalive: boolean = false) => {
    if (debouncedDraftTimerRef.current) {
      clearTimeout(debouncedDraftTimerRef.current);
      debouncedDraftTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (pending && pending.challengeId) {
      pendingDraftRef.current = null;
      api.saveCodeDraft(pending.challengeId, pending.language, pending.code, useKeepalive).then((saved) => {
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

  const handleRestoreCode = (restoredCode: string, restoredLang?: string) => {
    const targetLang = restoredLang || language;
    hasEditedCurrentRef.current = false;
    setCode(restoredCode);
    setEditorSaveStatus('Saving...');
    if (restoredLang && restoredLang !== language) {
      handleLanguageChange(restoredLang);
    }
    if (currentChallenge) {
      const draftKey = `${currentChallenge.id}:${targetLang}`;
      setCodeDrafts((prev) => ({ ...prev, [draftKey]: restoredCode }));
      try {
        localStorage.setItem(getDraftKey(currentChallenge.id, targetLang), restoredCode);
        localStorage.setItem(`learning_db_code_${currentChallenge.id}_${targetLang}`, restoredCode);
      } catch (e) {
        console.warn('LocalStorage save failed:', e);
      }
      pendingDraftRef.current = { challengeId: currentChallenge.id, language: targetLang, code: restoredCode };
      flushPendingDraft(false);
    }
  };

  // Sync editor code whenever currentChallenge or language changes
  useEffect(() => {
    hasEditedCurrentRef.current = false;
    if (!currentChallenge) {
      setCode('');
      return;
    }
    const draftKey = `${currentChallenge.id}:${language}`;
    const memDraft = codeDrafts[draftKey];
    let localSavedCode: string | null = null;
    try {
      localSavedCode = localStorage.getItem(getDraftKey(currentChallenge.id, language))
        || localStorage.getItem(`learning_db_code_${currentChallenge.id}_${language}`);
    } catch (e) {
      console.warn('LocalStorage read failed:', e);
    }

    const savedDraft = (memDraft && memDraft.trim()) ? memDraft : (localSavedCode && localSavedCode.trim() ? localSavedCode : undefined);
    const javaCode = currentChallenge.starterTemplates?.['Java'] || currentChallenge.starterTemplates?.['java'];

    if (savedDraft !== undefined && !isGenericDummyTemplate(savedDraft, javaCode)) {
      setCode(savedDraft);
      setEditorSaveStatus('Saved');
      if (!memDraft) {
        setCodeDrafts((prev) => ({ ...prev, [draftKey]: savedDraft }));
      }
    } else {
      // Check cloud draft asynchronously if no local draft exists (e.g. Incognito)
      let isSubscribed = true;
      const challengeId = currentChallenge.id;
      const currentLang = language;

      api.getCodeDraft(challengeId, currentLang).then((cloudDraft) => {
        if (
          !isSubscribed ||
          activeEditorRef.current.challengeId !== challengeId ||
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
            localStorage.setItem(getDraftKey(challengeId, currentLang), cloudDraft.code);
          } catch {}
          return;
        }

        // If no cloud draft, check previous submission for this lab & language
        const subForLang = submissions.find(
          (s) => s.language?.toLowerCase() === currentLang.toLowerCase() && s.code?.trim()
        );
        if (subForLang && subForLang.code?.trim()) {
          setCode(subForLang.code);
          setEditorSaveStatus('Saved');
          setCodeDrafts((prev) => ({ ...prev, [draftKey]: subForLang.code }));
          try {
            localStorage.setItem(getDraftKey(challengeId, currentLang), subForLang.code);
          } catch {}
        } else {
          const template = getAccurateDatabaseStarterTemplate(currentChallenge, currentLang);
          setCode(template);
          setEditorSaveStatus('Saved');
          if (template) {
            setCodeDrafts((prev) => ({ ...prev, [draftKey]: template }));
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
          const template = getAccurateDatabaseStarterTemplate(currentChallenge, currentLang);
          setCode(template);
        }
      });

      return () => {
        isSubscribed = false;
      };
    }
  }, [currentChallenge?.id, language, submissions, userPrefix]);

  // Save drafts to memory, persistent localStorage, and cloud (debounced)
  const handleCodeChange = (newCode: string) => {
    hasEditedCurrentRef.current = true;
    setCode(newCode);
    if (currentChallenge?.id) {
      setEditorSaveStatus('Saving...');
      const draftKey = `${currentChallenge.id}:${language}`;
      setCodeDrafts((prev) => ({ ...prev, [draftKey]: newCode }));
      safeStorageSet(getDraftKey(currentChallenge.id, language), newCode);
      safeStorageSet(getLangKey(currentChallenge.id), language);
      if (!user?.id) {
        safeStorageSet(`learning_db_code_${currentChallenge.id}_${language}`, newCode);
      }

      pendingDraftRef.current = { challengeId: currentChallenge.id, language, code: newCode };
      if (debouncedDraftTimerRef.current) {
        clearTimeout(debouncedDraftTimerRef.current);
      }
      debouncedDraftTimerRef.current = setTimeout(() => {
        flushPendingDraft(false);
      }, 600);
    }
  };

  const handleLanguageChange = (newLang: string) => {
    // 1. Save current code in drafts & localStorage before changing language
    if (currentChallenge && code && !isGenericDummyTemplate(code, currentChallenge.starterTemplates?.['Java'])) {
      const currentDraftKey = `${currentChallenge.id}:${language}`;
      setCodeDrafts((prev) => ({ ...prev, [currentDraftKey]: code }));
      safeStorageSet(getDraftKey(currentChallenge.id, language), code);
      if (!user?.id) {
        safeStorageSet(`learning_db_code_${currentChallenge.id}_${language}`, code);
      }
      pendingDraftRef.current = { challengeId: currentChallenge.id, language, code };
    }
    flushPendingDraft(false);

    hasEditedCurrentRef.current = false;
    activeEditorRef.current = { challengeId: currentChallenge?.id || '', language: newLang };
    setLanguage(newLang);
    safeStorageSet('learning_db_lang', newLang);
    if (currentChallenge) {
      safeStorageSet(getLangKey(currentChallenge.id), newLang);
    }

    // 2. Load draft or accurate template for target language immediately!
    if (currentChallenge) {
      const targetChallengeId = currentChallenge.id;
      const targetDraftKey = `${targetChallengeId}:${newLang}`;
      const memDraft = codeDrafts[targetDraftKey];
      let localDraft: string | null = null;
      try {
        localDraft = localStorage.getItem(getDraftKey(targetChallengeId, newLang))
          || localStorage.getItem(`learning_db_code_${targetChallengeId}_${newLang}`);
      } catch {}

      const existing = (memDraft && memDraft.trim()) ? memDraft : (localDraft && localDraft.trim() ? localDraft : undefined);
      const javaCode = currentChallenge.starterTemplates?.['Java'] || currentChallenge.starterTemplates?.['java'];

      if (existing !== undefined && !isGenericDummyTemplate(existing, javaCode)) {
        setCode(existing);
        setEditorSaveStatus('Saved');
      } else {
        // Query cloud draft for new language
        api.getCodeDraft(targetChallengeId, newLang).then((cloudDraft) => {
          if (
            activeEditorRef.current.challengeId !== targetChallengeId ||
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
              localStorage.setItem(getDraftKey(targetChallengeId, newLang), cloudDraft.code);
            } catch {}
          }
        }).catch(() => {});

        const template = getAccurateDatabaseStarterTemplate(currentChallenge, newLang);
        setCode(template);
        setEditorSaveStatus('Saved');
        if (template) {
          setCodeDrafts((prev) => ({ ...prev, [targetDraftKey]: template }));
        }
      }
    }
  };

  const handleResetToStarter = () => {
    if (!currentChallenge) return;
    if (debouncedDraftTimerRef.current) {
      clearTimeout(debouncedDraftTimerRef.current);
      debouncedDraftTimerRef.current = null;
    }
    if (
      pendingDraftRef.current &&
      pendingDraftRef.current.challengeId === currentChallenge.id &&
      pendingDraftRef.current.language === language
    ) {
      pendingDraftRef.current = null;
    }
    hasEditedCurrentRef.current = false;
    const template = getAccurateDatabaseStarterTemplate(currentChallenge, language);
    setCode(template);
    setEditorSaveStatus('Reset');
    const draftKey = `${currentChallenge.id}:${language}`;
    setCodeDrafts((prev) => ({ ...prev, [draftKey]: template }));
    try {
      localStorage.removeItem(getDraftKey(currentChallenge.id, language));
      localStorage.removeItem(`learning_db_code_${currentChallenge.id}_${language}`);
    } catch (e) {
      console.warn('LocalStorage cleanup failed:', e);
    }
    api.deleteCodeDraft(currentChallenge.id, language).catch(() => {});
  };

  // Run engine sample tests
  const handleRunSampleTests = async () => {
    if (!currentChallenge || isRunning || isSubmitting) return;
    setIsRunning(true);
    setRunResult(null);
    setSubmissionResult(null);
    setLastAction('run');
    setConsoleTab('verdict');

    try {
      const res = await api.runCode(currentChallenge.id, language, code);
      setRunResult(res);
    } catch (err: any) {
      setRunResult({
        status: 'COMPILATION_ERROR',
        runtimeMs: 0,
        memoryMb: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        compileError: err?.message || 'Code execution failed or connection timed out.',
        testCaseResults: [],
        logs: [],
      });
    } finally {
      setIsRunning(false);
    }
  };

  // Submit engine implementation against judge
  const handleSubmitChallenge = async () => {
    if (!currentChallenge || isRunning || isSubmitting) return;
    setIsSubmitting(true);
    setRunResult(null);
    setSubmissionResult(null);
    setLastAction('submit');
    setConsoleTab('verdict');

    try {
      const res = await api.submitCode(currentChallenge.id, language, code);
      setSubmissionResult(res);
      await fetchSubmissions();
      if (onRefreshUserStats) onRefreshUserStats();
      await fetchUserStats();
      if (res.status === 'ACCEPTED') {
        setSpecTab('submissions');
      }
    } catch (err: any) {
      setSubmissionResult({
        id: 'err_' + Date.now(),
        problemId: currentChallenge.id,
        status: 'COMPILATION_ERROR',
        runtimeMs: 0,
        memoryMb: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        compileError: err?.message || 'Submission failed or connection timed out.',
        testCaseResults: [],
        createdAt: new Date().toISOString(),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Ingest DB Literature
  const handleIngestSubmit = async () => {
    if (!ingestFile) return;
    setIsIngesting(true);
    setIngestStatusText('Analyzing storage paper and generating engine challenges...');

    try {
      const targetCourse = courseId || 'course_knowledgegraph';
      const docTitle = ingestFile.name.replace(/\.[^/.]+$/, '');

      await api.uploadCourseDocument(
        targetCourse,
        ingestFile,
        docTitle,
        {
          easyCount,
          mediumCount,
          hardCount,
          track: 'DATABASE',
        }
      );

      setIngestStatusText('Success! Refreshing challenge directory...');
      await fetchDatabaseProblems();
      await fetchDbDocuments();
      if (onProblemCountChange) onProblemCountChange();

      setTimeout(() => {
        setIsIngestModalOpen(false);
        setIngestFile(null);
        setIngestStatusText('');
        setIsIngesting(false);
      }, 700);
    } catch (err: any) {
      console.error('Ingestion failed:', err);
      alert(`Ingestion failed: ${err.message || 'Unknown error'}`);
      setIsIngesting(false);
      setIngestStatusText('');
    }
  };

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>();
    challenges.forEach((ch) => {
      if (ch.category) set.add(ch.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [challenges]);

  // Filtered challenges
  const filteredChallenges = useMemo(() => {
    return challenges.filter((ch) => {
      const matchCat = selectedCategory === 'ALL' || ch.category === selectedCategory;
      const matchSearch =
        searchQuery.trim() === '' ||
        ch.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ch.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [challenges, selectedCategory, searchQuery]);

  const getDifficultyColor = (diff: string) => {
    switch (diff) {
      case 'EASY':
        return '#059669';
      case 'MEDIUM':
        return '#D97706';
      case 'HARD':
        return '#DC2626';
      default:
        return '#64748B';
    }
  };

  const activeResult = submissionResult || runResult;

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
      {/* ============================================================== */}
      {/* Reusable Sidenav: Database & Storage Labs Syllabus */}
      <TrackSidebar
        trackTitle="Storage Engines"
        trackSubtitle="B+ Tree indexing, ARIES write-ahead logging, and Index-Free Adjacency graph engines."
        trackIcon={<Database size={16} color="#000000" />}
        trackBadge="Track 3"
        themeColor="#000000"
        themeBg="#F7F6F5"
        solvedCount={solvedLabsCount}
        totalCount={challenges.length}
        showProgressBar={true}
        ingestButtonText="+ Ingest DB / Storage Literature"
        onIngestClick={() => setIsIngestModalOpen(true)}
        documents={dbDocuments.map((doc) => ({
          id: doc.id,
          title: doc.title,
          filename: doc.filename,
          problemCount: doc.problems?.length || doc.problemIds?.length || challenges.filter((c) => c.documentId === doc.id).length || 0,
        }))}
        onReadDocument={(doc) => {
          const found = dbDocuments.find((d) => d.id === doc.id);
          if (found) setReadingDoc(found);
        }}
        onDownloadDocument={(doc) => {
          const targetCourse = courseId || "course_knowledgegraph";
          const url = api.getDocumentFileUrl(targetCourse, doc.id, true);
          window.open(url, "_blank");
        }}
        onDeleteDocument={(docId) => {
          const found = dbDocuments.find((d) => d.id === docId);
          if (found) handleDeleteDbDocument(found);
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search labs, B+ Trees, WAL..."
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedTagFilter={selectedTagFilter}
        onSelectTagFilter={setSelectedTagFilter}
        availableTags={availableTags}
        revisitCount={challenges.filter((ch) => isRevisit(ch.id)).length}
        onToggleItemRevisit={toggleRevisit}
        items={filteredChallenges.map((ch) => ({
          id: ch.id,
          title: ch.title,
          category: ch.category,
          difficulty: ch.difficulty,
          isSolved: currentUserStats?.solvedProblemIds?.includes(ch.id),
          isRevisit: isRevisit(ch.id),
          tags: getTagsForProblem(ch.id),
          documentId: ch.documentId,
        }))}
        selectedItemId={selectedId}
        onSelectItem={(id) => {
          flushPendingDraft(false);
          setSelectedId(id);
          try {
            localStorage.setItem('learning_db_last_id', id);
          } catch {}
        }}
        isLoading={isLoadingProblems}
        loadingMessage="Loading Storage Engine track..."
        emptyMessage={
          challenges.length === 0
            ? "No storage engine labs available yet. Ingest literature above to generate dynamic labs."
            : "No labs match your filter."
        }
      />

      {/* ============================================================== */}
      {/* Central Problem & Code Workspace (Standardized Layout)         */}
      {/* ============================================================== */}
      <div style={{ flex: 1, display: 'flex', padding: '8px', gap: '8px', backgroundColor: '#F7F6F5', overflow: 'hidden' }}>
        {isLoadingProblems ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '8px', color: '#6B6966' }}>
            <Loader2 size={24} className="animate-spin" color="#000000" />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading Storage Engine track...</span>
          </div>
        ) : !currentChallenge ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '12px', color: '#64748B' }}>
            <Database size={36} color="#CBD5E1" />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>No Storage Engine Labs Available</div>
            <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '360px', textAlign: 'center', margin: 0 }}>
              Upload a database paper or textbook chapter in the sidebar to generate dynamic storage engine labs.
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
              <span>Ingest DB Literature</span>
            </button>
          </div>
        ) : (
          <>
            {/* COLUMN 2: Challenge Specification, Invariants & Submissions */}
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
        {/* Top Spec Navigation Bar */}
        <div
          style={{
            height: '40px',
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #E3E1DE',
            display: 'flex',
            alignItems: 'center',
            padding: '0 8px',
            gap: '4px',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setSpecTab('spec')}
            style={{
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
            Specification
          </button>
          <button
            type="button"
            onClick={() => setSpecTab('invariants')}
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: specTab === 'invariants' ? 600 : 500,
              borderRadius: '4px',
              border: 'none',
              cursor: 'pointer',
              backgroundColor: specTab === 'invariants' ? '#000000' : 'transparent',
              color: specTab === 'invariants' ? '#FFFFFF' : '#6B6966',
              transition: 'all 0.15s ease',
            }}
          >
            Storage Invariants & ACID
          </button>
          <button
            type="button"
            onClick={() => setSpecTab('submissions')}
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: specTab === 'submissions' ? 600 : 500,
              borderRadius: '4px',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              backgroundColor: specTab === 'submissions' ? '#000000' : 'transparent',
              color: specTab === 'submissions' ? '#FFFFFF' : '#6B6966',
              transition: 'all 0.15s ease',
            }}
          >
            <span>Submissions</span>
            {submissions.length > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  backgroundColor: specTab === 'submissions' ? '#059669' : '#E2E8F0',
                  color: specTab === 'submissions' ? '#FFFFFF' : '#475569',
                  borderRadius: '10px',
                  padding: '1px 6px',
                  fontWeight: 700,
                }}
              >
                {submissions.length}
              </span>
            )}
          </button>
        </div>

        {/* Tab 1: Specification */}
        {specTab === 'spec' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
            {currentChallenge ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: getDifficultyColor(currentChallenge.difficulty),
                      backgroundColor: `${getDifficultyColor(currentChallenge.difficulty)}14`,
                      padding: '2px 8px',
                      borderRadius: '4px',
                    }}
                  >
                    {currentChallenge.difficulty}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#059669',
                      backgroundColor: '#ECFDF5',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      border: '1px solid #A7F3D0',
                    }}
                  >
                    {currentChallenge.category}
                  </span>
                  <ProblemTagBar
                    appliedTags={getTagsForProblem(currentChallenge.id)}
                    availableTags={availableTags}
                    systemTags={systemTags}
                    onToggleTag={(tag) => toggleTag(currentChallenge.id, tag)}
                    onAddTag={(tag) => setProblemTag(currentChallenge.id, tag, true)}
                    onDeleteTagGlobally={deleteTagGlobally}
                  />
                </div>

                <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', marginBottom: '12px' }}>
                  {currentChallenge.title}
                </h2>

                <div
                  style={{
                    fontSize: '13px',
                    lineHeight: 1.65,
                    color: '#334155',
                    whiteSpace: 'pre-wrap',
                    marginBottom: '20px',
                  }}
                >
                  {currentChallenge.description}
                </div>

                {/* Storage Invariants Highlight Box */}
                {currentChallenge.invariants && currentChallenge.invariants.length > 0 && (
                  <div
                    style={{
                      backgroundColor: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      padding: '12px 14px',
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
                      <ShieldCheck size={14} color="#000000" />
                      <span>Storage Invariants & ACID Contract</span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#191919', lineHeight: 1.55 }}>
                      {currentChallenge.invariants.map((inv, i) => (
                        <li key={i} style={{ marginBottom: '4px' }}>
                          {inv}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div style={{ padding: '32px', textAlign: 'center', color: '#6B6966', fontSize: '13px' }}>
                Select a database lab from the left directory.
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Storage Invariants & ACID Rules */}
        {specTab === 'invariants' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
              <ShieldCheck size={16} color="#000000" />
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#191919' }}>
                Engine Rules & ACID Invariants
              </span>
            </div>

            {currentChallenge?.invariants && currentChallenge.invariants.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {currentChallenge.invariants.map((inv, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '12px',
                      backgroundColor: '#F7F6F5',
                      border: '1px solid #E3E1DE',
                      borderRadius: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                      <CheckCircle2 size={15} color="#000000" style={{ marginTop: '2px', flexShrink: 0 }} />
                      <div style={{ fontSize: '12.5px', color: '#191919', lineHeight: 1.5, fontWeight: 500 }}>
                        {inv}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
                No explicit invariants specified for this challenge.
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Submissions History */}
        {specTab === 'submissions' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={14} color="#059669" />
                <span style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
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
                  color: '#059669',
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
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
                <Loader2 size={16} className="animate-spin" style={{ margin: '0 auto 6px', color: '#059669' }} />
                Loading submission records...
              </div>
            ) : submissions.length === 0 ? (
              <div style={{ padding: '28px 16px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
                <Clock size={20} color="#94A3B8" style={{ margin: '0 auto 6px', opacity: 0.7 }} />
                <div style={{ fontWeight: 600, color: '#334155' }}>No submissions yet</div>
                <p style={{ margin: '4px 0 0', fontSize: '11px' }}>
                  Click "Submit Engine" in the code editor to verify your storage engine implementation against the judge.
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
                      {/* Submission Summary Header */}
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
                          {sub.passedTestCases != null && sub.totalTestCases != null && (
                            <span style={{ fontSize: '11px', color: '#64748B' }}>
                              ({sub.passedTestCases}/{sub.totalTestCases})
                            </span>
                          )}
                          <span style={{ fontSize: '11px', color: '#64748B' }}>
                            {sub.runtimeMs ? `${sub.runtimeMs} ms` : ''}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '11px', color: '#64748B', whiteSpace: 'nowrap' }}>
                            {new Date(sub.createdAt || sub.submittedAt || Date.now()).toLocaleString('en-US', {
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
                                      backgroundColor: '#ECFDF5',
                                      color: '#059669',
                                      border: '1px solid #A7F3D0',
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
                                maxHeight: '160px',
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
        )}
      </div>

        {/* ============================================================== */}
        {/* COLUMN 3: Real Code Workbench & Test Results Console           */}
        {/* ============================================================== */}
        <div
          style={{
            flex: '1 1 54%',
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            gap: '8px',
            overflow: 'hidden',
          }}
        >
          {/* Top Sub-Panel: Monaco Code Editor */}
          <div
            style={{
              flex: '0 0 64%',
              borderRadius: '8px',
              overflow: 'hidden',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Top Workbench Bar */}
            <div
              style={{
                height: '40px',
                backgroundColor: '#FFFFFF',
                borderBottom: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 16px',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '3px 8px',
                    borderRadius: '4px',
                    backgroundColor: '#F7F6F5',
                    border: '1px solid #E3E1DE',
                    color: '#191919',
                    fontSize: '11.5px',
                    fontWeight: 600,
                  }}
                >
                  <Code2 size={13} />
                  <span>Storage Engine Code Workbench</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(true)}
                  title="Reset to starter boilerplate"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '5px 10px',
                    backgroundColor: '#FFFFFF',
                    color: '#6B6966',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>

                <button
                  type="button"
                  onClick={handleRunSampleTests}
                  disabled={isRunning || isSubmitting || !currentChallenge}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 12px',
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: 500,
                    cursor: isRunning || isSubmitting ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {isRunning ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} color="#191919" />}
                  <span>{isRunning ? 'Executing...' : 'Run Engine Tests'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSubmitChallenge}
                  disabled={isRunning || isSubmitting || !currentChallenge}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 16px',
                    backgroundColor: '#000000',
                    color: '#FFFFFF',
                    border: '1px solid #000000',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: isRunning || isSubmitting ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {isSubmitting ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
                  <span>{isSubmitting ? 'Evaluating...' : 'Submit Engine'}</span>
                </button>
              </div>
            </div>

            {/* Monaco Code Editor */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                backgroundColor: '#FFFFFF',
                overflow: 'hidden',
              }}
            >
              <LeetCodeEditor
                code={code}
                setCode={handleCodeChange}
                language={language}
                setLanguage={handleLanguageChange}
                onResetToStarter={handleResetToStarter}
                saveStatus={editorSaveStatus}
                problemTitle={currentChallenge?.title}
              />
            </div>
          </div>

          {/* Test Console Bottom Section */}
          <div
            style={{
              flex: '1 1 36%',
              borderRadius: '8px',
              overflow: 'hidden',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
          {/* Console Header Tabs */}
          <div
            style={{
              padding: '6px 14px',
              backgroundColor: '#FAFCFF',
              borderBottom: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Terminal size={13} color="#000000" />
              <button
                type="button"
                onClick={() => setConsoleTab('verdict')}
                style={{
                  border: 'none',
                  background: 'none',
                  fontSize: '11.5px',
                  fontWeight: consoleTab === 'verdict' ? 700 : 500,
                  color: consoleTab === 'verdict' ? '#000000' : '#64748B',
                  cursor: 'pointer',
                  padding: '2px 6px',
                }}
              >
                Engine Verdict
              </button>
              <button
                type="button"
                onClick={() => setConsoleTab('scenarios')}
                style={{
                  border: 'none',
                  background: 'none',
                  fontSize: '11.5px',
                  fontWeight: consoleTab === 'scenarios' ? 700 : 500,
                  color: consoleTab === 'scenarios' ? '#000000' : '#64748B',
                  cursor: 'pointer',
                  padding: '2px 6px',
                }}
              >
                Invariants & Scenarios
              </button>
            </div>

            {activeResult && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: activeResult.status === 'ACCEPTED' ? '#059669' : '#DC2626',
                    backgroundColor: activeResult.status === 'ACCEPTED' ? '#ECFDF5' : '#FEF2F2',
                    padding: '2px 8px',
                    borderRadius: '4px',
                  }}
                >
                  {activeResult.status}
                </span>
                {activeResult.runtimeMs !== undefined && (
                  <span style={{ fontSize: '11px', color: '#64748B' }}>
                    {activeResult.runtimeMs} ms
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Console Output Body */}
          <div
            style={{
              flex: 1,
              backgroundColor: '#0F172A',
              padding: '12px 16px',
              fontFamily: 'monospace',
              fontSize: '11.5px',
              color: '#E2E8F0',
              overflowY: 'auto',
              whiteSpace: 'pre-wrap',
              lineHeight: 1.55,
            }}
          >
            {isRunning || isSubmitting ? (
              <div style={{ color: '#34D399', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Loader2 size={14} className="animate-spin" />
                <span>
                  {isRunning
                    ? 'Compiling storage engine primitives and running test harnesses...'
                    : 'Stress testing transactions, page splits, and crash recovery durability...'}
                </span>
              </div>
            ) : activeResult ? (
              consoleTab === 'verdict' ? (
                <div>
                  <div
                    style={{
                      color: activeResult.status === 'ACCEPTED' ? '#34D399' : '#F87171',
                      fontWeight: 700,
                      marginBottom: '8px',
                      fontSize: '13px',
                    }}
                  >
                    {activeResult.status === 'ACCEPTED'
                      ? '✓ ALL STORAGE INVARIANTS & ACID CHECKS VERIFIED (PASSED)'
                      : `✗ ${activeResult.status}: TESTCASE OR COMPILATION FAILURE`}
                  </div>

                  <div style={{ color: '#94A3B8', marginBottom: '8px' }}>
                    Passed: {activeResult.passedTestCases} / {activeResult.totalTestCases} test cases
                    {activeResult.runtimeMs ? ` | Runtime: ${activeResult.runtimeMs} ms` : ''}
                    {activeResult.memoryMb ? ` | Memory: ${activeResult.memoryMb} MB` : ''}
                  </div>

                  {activeResult.compileError && (
                    <div
                      style={{
                        backgroundColor: '#450A0A',
                        border: '1px solid #7F1D1D',
                        borderRadius: '4px',
                        padding: '10px 12px',
                        color: '#FCA5A5',
                        marginTop: '8px',
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: '4px' }}>Diagnostic Details:</div>
                      {activeResult.compileError}
                    </div>
                  )}

                  {activeResult.testCaseResults && activeResult.testCaseResults.length > 0 && (
                    <div style={{ marginTop: '12px' }}>
                      <div style={{ fontWeight: 700, color: '#CBD5E1', marginBottom: '6px' }}>
                        Scenario Breakdown:
                      </div>
                      {activeResult.testCaseResults.map((tc, idx) => (
                        <div
                          key={tc.testCaseId || idx}
                          style={{
                            padding: '6px 8px',
                            backgroundColor: '#1E293B',
                            borderRadius: '4px',
                            marginBottom: '4px',
                            borderLeft: tc.passed ? '3px solid #34D399' : '3px solid #F87171',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#94A3B8' }}>
                            <span>Test Scenario #{idx + 1}</span>
                            <span style={{ color: tc.passed ? '#34D399' : '#F87171', fontWeight: 700 }}>
                              {tc.passed ? 'PASSED' : 'FAILED'}
                            </span>
                          </div>
                          <div style={{ color: '#E2E8F0', marginTop: '2px' }}>Input: {tc.input}</div>
                          <div style={{ color: '#38BDF8' }}>Expected: {tc.expectedOutput}</div>
                          <div style={{ color: tc.passed ? '#34D399' : '#FCA5A5' }}>
                            Actual: {tc.actualOutput || 'None'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Invariants & Scenarios Tab */
                <div>
                  <div style={{ fontWeight: 700, color: '#34D399', marginBottom: '8px' }}>
                    Engine Test Runner Specification:
                  </div>
                  <div style={{ color: '#CBD5E1', marginBottom: '12px' }}>
                    {currentChallenge?.testHarnessCode ||
                      'Operations: 10,000 writes, 50,000 range scans\nCrash Recovery: VERIFIED (0 corruption)\nResult: ACID_VERIFIED (PASSED)'}
                  </div>
                </div>
              )
            ) : (
              <div style={{ color: '#64748B' }}>
                Click "Run Engine Tests" or "Submit Engine" to compile your storage code against the judge.
              </div>
            )}
          </div>
        </div>
      </div>
          </>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODAL: Ingest Database / Storage Literature (Papers/Chapters)   */}
      {/* ============================================================== */}
      {isIngestModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '10px',
              width: '520px',
              maxWidth: '92vw',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#FAFCFF',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '6px',
                    backgroundColor: '#F7F6F5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '1px solid #E3E1DE',
                  }}
                >
                  <Database size={16} color="#000000" />
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#191919' }}>
                    Ingest DB / Storage Literature
                  </div>
                  <div style={{ fontSize: '11px', color: '#6B6966' }}>
                    Generate dynamic B+ Tree, WAL, and engine labs from literature
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !isIngesting && setIsIngestModalOpen(false)}
                disabled={isIngesting}
                style={{
                  border: 'none',
                  background: 'none',
                  cursor: isIngesting ? 'not-allowed' : 'pointer',
                  color: '#94A3B8',
                  padding: '4px',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* File Upload Area */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#191919', marginBottom: '6px' }}>
                  Upload Paper or Textbook Chapter (.pdf)
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '2px dashed #E3E1DE',
                    borderRadius: '8px',
                    padding: '20px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    backgroundColor: ingestFile ? '#F7F6F5' : '#FFFFFF',
                    transition: 'all 0.15s ease',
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
                  <UploadCloud
                    size={28}
                    color="#000000"
                    style={{ margin: '0 auto 6px' }}
                  />
                  {ingestFile ? (
                    <div style={{ maxWidth: '100%', overflow: 'hidden', padding: '0 8px' }}>
                      <div
                        title={ingestFile.name}
                        style={{
                          fontSize: '13px',
                          fontWeight: 700,
                          color: '#191919',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '100%',
                        }}
                      >
                        {ingestFile.name}
                      </div>
                      <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '2px' }}>
                        {(ingestFile.size / 1024).toFixed(1)} KB - Click to replace
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
                        Click to select document or paper PDF
                      </div>
                      <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '2px' }}>
                        Supports PDF database papers, book chapters, or engine notes
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Difficulty Mix Selector */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#191919', marginBottom: '6px' }}>
                  Challenge Difficulty Distribution
                </label>
                <DifficultyMixSelector
                  easyCount={easyCount}
                  setEasyCount={setEasyCount}
                  mediumCount={mediumCount}
                  setMediumCount={setMediumCount}
                  hardCount={hardCount}
                  setHardCount={setHardCount}
                  maxTotal={8}
                />
              </div>

              {/* Status / Progress info */}
              {isIngesting && (
                <div
                  style={{
                    padding: '10px 12px',
                    backgroundColor: '#F7F6F5',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    color: '#191919',
                    fontSize: '12px',
                  }}
                >
                  <Loader2 size={16} className="animate-spin" />
                  <span>{ingestStatusText || 'Ingesting paper and extracting storage engine concepts...'}</span>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '12px 18px',
                borderTop: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: '8px',
                backgroundColor: '#F7F6F5',
              }}
            >
              <button
                type="button"
                onClick={() => setIsIngestModalOpen(false)}
                disabled={isIngesting}
                style={{
                  padding: '7px 14px',
                  backgroundColor: '#FFFFFF',
                  color: '#191919',
                  border: '1px solid #E3E1DE',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: isIngesting ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleIngestSubmit}
                disabled={!ingestFile || isIngesting}
                style={{
                  padding: '7px 18px',
                  backgroundColor: !ingestFile || isIngesting ? '#E3E1DE' : '#000000',
                  color: !ingestFile || isIngesting ? '#6B6966' : '#FFFFFF',
                  border: '1px solid #000000',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: !ingestFile || isIngesting ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: 'none',
                }}
              >
                {isIngesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{isIngesting ? 'Generating Labs...' : 'Ingest & Generate Labs'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Built-in PDF Reader Modal */}
      {readingDoc && (
        <PdfReaderModal
          isOpen={Boolean(readingDoc)}
          onClose={() => setReadingDoc(null)}
          documentId={readingDoc.id}
          documentTitle={readingDoc.title}
        />
      )}

      {/* Delete Document Confirmation Modal */}
      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={() => setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' })}
        onConfirm={handleConfirmDeleteDbDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName="Database & Storage Engines"
      />

      {/* Reset Code Confirmation Modal */}
      <ResetCodeModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirm={handleResetToStarter}
        language={language}
        targetName={currentChallenge?.title}
      />
    </div>
  );
};

export default DatabaseEnginesWorkspace;
