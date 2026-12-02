import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Cpu,
  Lock,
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
  Timer,
  Activity,
  UploadCloud,
  FileText,
  Search,
  Filter,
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
import api, {
  ProblemDto,
  RunCodeResponseDto,
  SubmissionResponseDto,
  SubmissionRecordDto,
  UserStatsDto,
  CourseDto,
  CourseDocumentDto,
} from '../../services/api';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import { useAuth } from '../../context/AuthContext';
import { safeStorageSet } from '../../utils/safeStorage';
import { useProblemTags } from '../../hooks/useProblemTags';
import ProblemTagBar from '../Common/ProblemTagBar';

export interface SystemsChallenge {
  id: string;
  title: string;
  slug?: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  category: 'Concurrency' | 'Memory Management' | 'Kernel Primitives' | 'I/O & Scheduling' | string;
  description: string;
  invariants: string[];
  sampleOutput?: string;
  testHarnessCode?: string;
  starterTemplates: Record<string, string>;
  isAiGenerated?: boolean;
  documentId?: string;
  courseId?: string;
}

interface SystemsInternalsWorkspaceProps {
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

const getAccurateSystemsStarterTemplate = (challenge: SystemsChallenge | null, targetLang: string): string => {
  if (!challenge) return '';

  const templates = challenge.starterTemplates || {};
  const normTarget = targetLang.toLowerCase();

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

  // 1. TypeScript Templates
  if (normTarget === 'typescript' || normTarget === 'ts') {
    if (title.includes('token bucket') || title.includes('rate limiter')) {
      return `class TraverserRateLimiter {
    capacity: number;
    refillRatePerSec: number;
    tokens: number;
    lastRefillTimestamp: number;

    constructor(capacity: number, refillRatePerSec: number) {
        this.capacity = capacity;
        this.refillRatePerSec = refillRatePerSec;
        this.tokens = capacity;
        this.lastRefillTimestamp = Date.now();
    }

    tryAcquire(tokens: number): boolean {
        // TODO: Refill tokens based on elapsed time and attempt acquisition
        return false;
    }

    acquire(tokens: number): void {
        // TODO: Implement acquire with condition waiting
    }
}`;
    }

    if (title.includes('bounded') && (title.includes('queue') || title.includes('pipeline'))) {
      return `class BoundedStageQueue<T = any> {
    capacity: number;
    queue: T[];

    constructor(capacity: number) {
        this.capacity = capacity;
        this.queue = [];
    }

    put(item: T): void {
        // TODO: Enqueue item, wait/block if capacity full
    }

    take(): T | null {
        // TODO: Dequeue item, wait/block if empty
        return null;
    }

    offer(item: T, timeoutMs: number): boolean {
        // TODO: Attempt enqueue with timeout
        return false;
    }

    poll(timeoutMs: number): T | null {
        // TODO: Attempt dequeue with timeout
        return null;
    }

    size(): number {
        return this.queue.length;
    }
}`;
    }

    if (title.includes('lru') || title.includes('cache')) {
      return `class ConcurrentGraphRecordLRUCache<K = any, V = any> {
    capacity: number;
    cache: Map<K, V>;

    constructor(capacity: number) {
        this.capacity = capacity;
        this.cache = new Map();
    }

    get(key: K): V | null {
        // TODO: Retrieve value and mark as most recently used
        return null;
    }

    put(key: K, value: V): void {
        // TODO: Insert/update value and evict LRU entry if exceeding capacity
    }

    remove(key: K): boolean {
        // TODO: Remove entry
        return false;
    }

    size(): number {
        return this.cache.size;
    }
}`;
    }

    if (title.includes('work-stealing') || title.includes('deque')) {
      return `class LockFreeWorkStealingDeque<T = any> {
    tasks: T[];

    constructor(capacity?: number) {
        this.tasks = [];
    }

    pushBottom(task: T): void {
        // TODO: Owner thread pushes task to bottom
    }

    popBottom(): T | null {
        // TODO: Owner thread pops task from bottom
        return null;
    }

    stealTop(): T | null {
        // TODO: Thief thread steals task from top
        return null;
    }
}`;
    }

    if (title.includes('runqueue') || title.includes('scheduler') || title.includes('priority')) {
      return `class Task {
    taskId: number;
    priority: number;

    constructor(taskId: number, priority: number) {
        this.taskId = taskId;
        this.priority = priority;
    }
}

class ConcurrentPriorityQueue {
    capacity: number;

    constructor(capacity?: number) {
        this.capacity = capacity || 1000;
    }

    insert(taskId: number, priority: number): void {
        // TODO: Insert task ordered by priority
    }

    extractMin(): number {
        // TODO: Extract highest priority task
        return 0;
    }

    size(): number {
        return 0;
    }
}`;
    }

    if (title.includes('atomic') || title.includes('counter')) {
      return `class AtomicCounter {
    value: number;

    constructor(initialValue: number = 0) {
        this.value = initialValue;
    }

    increment(): void {
        this.value++;
    }

    decrement(): void {
        this.value--;
    }

    get(): number {
        return this.value;
    }
}`;
    }

    if (title.includes('bounded') || title.includes('blocking')) {
      return `class BoundedBlockingQueue<T = any> {
    capacity: number;

    constructor(capacity: number) {
        this.capacity = capacity;
    }

    enqueue(item: T): void {
        // TODO: Enqueue item thread-safely
    }

    dequeue(): T | null {
        // TODO: Dequeue item thread-safely
        return null;
    }

    size(): number {
        return 0;
    }
}`;
    }
  }

  // 2. JavaScript Templates
  if (normTarget === 'javascript' || normTarget === 'js') {
    if (title.includes('token bucket') || title.includes('rate limiter')) {
      return `class TraverserRateLimiter {
    constructor(capacity, refillRatePerSec) {
        this.capacity = capacity;
        this.refillRatePerSec = refillRatePerSec;
        this.tokens = capacity;
        this.lastRefillTimestamp = Date.now();
    }

    tryAcquire(tokens) {
        // TODO: Refill tokens based on elapsed time and attempt acquisition
        return false;
    }

    acquire(tokens) {
        // TODO: Implement acquire with condition waiting
    }
}`;
    }

    if (title.includes('bounded') && (title.includes('queue') || title.includes('pipeline'))) {
      return `class BoundedStageQueue {
    constructor(capacity) {
        this.capacity = capacity;
        this.queue = [];
    }

    put(item) {
        // TODO: Enqueue item, wait/block if capacity full
    }

    take() {
        // TODO: Dequeue item, wait/block if empty
        return null;
    }

    offer(item, timeoutMs) {
        // TODO: Attempt enqueue with timeout
        return false;
    }

    poll(timeoutMs) {
        // TODO: Attempt dequeue with timeout
        return null;
    }

    size() {
        return this.queue.length;
    }
}`;
    }

    if (title.includes('lru') || title.includes('cache')) {
      return `class ConcurrentGraphRecordLRUCache {
    constructor(capacity) {
        this.capacity = capacity;
        this.cache = new Map();
    }

    get(key) {
        // TODO: Retrieve value and mark as most recently used
        return null;
    }

    put(key, value) {
        // TODO: Insert/update value and evict LRU entry if exceeding capacity
    }

    remove(key) {
        // TODO: Remove entry
        return false;
    }

    size() {
        return this.cache.size;
    }
}`;
    }

    if (title.includes('work-stealing') || title.includes('deque')) {
      return `class LockFreeWorkStealingDeque {
    constructor() {
        this.tasks = [];
    }

    pushBottom(task) {
        // TODO: Owner thread pushes task to bottom
    }

    popBottom() {
        // TODO: Owner thread pops task from bottom
        return null;
    }

    stealTop() {
        // TODO: Thief thread steals task from top
        return null;
    }
}`;
    }

    if (title.includes('runqueue') || title.includes('scheduler') || title.includes('priority')) {
      return `class Task {
    constructor(taskId, priority) {
        this.taskId = taskId;
        this.priority = priority;
    }
}

class ConcurrentPriorityQueue {
    constructor(capacity) {
        this.capacity = capacity || 1000;
    }

    insert(taskId, priority) {
        // TODO: Insert task ordered by priority
    }

    extractMin() {
        // TODO: Extract highest priority task
        return 0;
    }

    size() {
        return 0;
    }
}`;
    }

    if (title.includes('atomic') || title.includes('counter')) {
      return `class AtomicCounter {
    constructor(initialValue = 0) {
        this.value = initialValue;
    }

    increment() {
        this.value++;
    }

    decrement() {
        this.value--;
    }

    get() {
        return this.value;
    }
}`;
    }

    if (title.includes('bounded') || title.includes('blocking')) {
      return `class BoundedBlockingQueue {
    constructor(capacity) {
        this.capacity = capacity;
    }

    enqueue(item) {
        // TODO: Enqueue item thread-safely
    }

    dequeue() {
        // TODO: Dequeue item thread-safely
        return null;
    }

    size() {
        return 0;
    }
}`;
    }
  }

  // 3. Dynamic synthesis from Java class
  if (javaCode) {
    const classMatch = javaCode.match(/public\s+class\s+([a-zA-Z0-9_]+)/) || javaCode.match(/class\s+([a-zA-Z0-9_]+)/);
    if (classMatch) {
      const clsName = classMatch[1];
      const isTs = normTarget === 'typescript' || normTarget === 'ts';
      const methodRegex = /public\s+(?:static\s+)?([\w<>\[\]]+)\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/g;
      const methods: string[] = [];
      let m;
      const typeMap: Record<string, string> = {
        int: 'number', long: 'number', double: 'number', float: 'number',
        boolean: 'boolean', void: 'void', String: 'string', char: 'string',
        'int[]': 'number[]', 'long[]': 'number[]', 'String[]': 'string[]',
      };

      while ((m = methodRegex.exec(javaCode)) !== null) {
        const retType = m[1];
        const mName = m[2];
        const rawParams = m[3];
        if (mName === clsName) continue;

        let params = '';
        if (rawParams && rawParams.trim()) {
          params = rawParams.split(',').map((p) => {
            const parts = p.trim().split(/\s+/);
            const pType = parts[0];
            const pName = parts[parts.length - 1];
            return isTs ? `${pName}: ${typeMap[pType] || 'any'}` : pName;
          }).join(', ');
        }

        const tsRet = isTs ? `: ${typeMap[retType] || 'any'}` : '';
        const defRet = retType === 'void' ? 'return;' : retType === 'boolean' ? 'return false;' : retType.includes('[]') || retType.includes('List') ? 'return [];' : retType === 'String' ? 'return null;' : 'return 0;';
        methods.push(`    ${mName}(${params})${tsRet} {\n        // TODO: Implement ${mName}\n        ${defRet}\n    }`);
      }

      if (methods.length > 0) {
        return `class ${clsName} {\n    constructor() {\n        // TODO: Initialize concurrency structures\n    }\n\n${methods.join('\n\n')}\n}`;
      }
    }
  }

  return current || '';
};

export const SystemsInternalsWorkspace: React.FC<SystemsInternalsWorkspaceProps> = ({
  courseId,
  onRefreshUserStats,
  onProblemCountChange,
  userStats: propUserStats,
}) => {
  const [challenges, setChallenges] = useState<SystemsChallenge[]>([]);
  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      return localStorage.getItem('learning_systems_last_id') || '';
    } catch {
      return '';
    }
  });
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoadingProblems, setIsLoadingProblems] = useState<boolean>(true);

  // Submissions & User Stats Tracking (identical to Algorithmic Foundations)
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
    (challengeId: string, lang: string) => `learning_systems_code_${userPrefix}_${challengeId}_${lang}`,
    [userPrefix]
  );
  const getLangKey = useCallback(
    (challengeId: string) => `learning_systems_last_lang_${userPrefix}_${challengeId}`,
    [userPrefix]
  );

  const [language, setLanguage] = useState<string>(() => {
    try {
      return localStorage.getItem('learning_systems_lang') || 'Java';
    } catch {
      return 'Java';
    }
  });

  // Drafts keyed by `problemId:language`
  const [codeDrafts, setCodeDrafts] = useState<Record<string, string>>({});
  const [code, setCode] = useState<string>('');

  // Execution states
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [runResult, setRunResult] = useState<RunCodeResponseDto | null>(null);
  const [submissionResult, setSubmissionResult] = useState<SubmissionResponseDto | null>(null);
  const [lastAction, setLastAction] = useState<'run' | 'submit' | null>(null);
  const [consoleTab, setConsoleTab] = useState<'verdict' | 'scenarios' | 'raw'>('verdict');

  // OS Ingestion Modal State
  const [isIngestModalOpen, setIsIngestModalOpen] = useState<boolean>(false);
  const [ingestFile, setIngestFile] = useState<File | null>(null);
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(2);
  const [hardCount, setHardCount] = useState<number>(1);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [ingestStatusText, setIngestStatusText] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 1. Fetch Dynamic Problems from Backend (SYS-101 / SYS-102)
  const fetchSystemsProblems = async () => {
    setIsLoadingProblems(true);
    try {
      let problems: ProblemDto[] = [];
      if (courseId) {
        try {
          problems = await api.getCourseTrackProblems(courseId, 'SYSTEMS');
        } catch {
          problems = [];
        }
      } else {
        problems = await api.getProblems({ track: 'SYSTEMS' });
      }

      if (problems && problems.length > 0) {
        const mapped: SystemsChallenge[] = problems.map((p) => {
          return {
            id: p.id,
            title: cleanLatexMath(p.title),
            slug: p.slug,
            difficulty: p.difficulty,
            category: p.category || 'General',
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
      console.warn('Could not load dynamic systems problems:', err);
      setChallenges([]);
      setSelectedId('');
    } finally {
      setIsLoadingProblems(false);
    }
  };

  const [osDocuments, setOsDocuments] = useState<CourseDocumentDto[]>([]);
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);

  const fetchOsDocuments = async () => {
    try {
      const targetCourse = courseId || 'course_knowledgegraph';
      const docs = await api.getCourseDocuments(targetCourse, 'SYSTEMS');
      setOsDocuments(docs);
    } catch (err) {
      console.warn('Could not load OS documents:', err);
    }
  };

  useEffect(() => {
    fetchSystemsProblems();
    fetchOsDocuments();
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

  const handleDeleteOsDocument = (docId: string, docTitle: string) => {
    setDeleteDocModal({
      isOpen: true,
      docId,
      docTitle,
    });
  };

  const handleConfirmDeleteOsDocument = async () => {
    const targetCourse = courseId || 'course_knowledgegraph';
    await api.deleteCourseDocument(targetCourse, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) {
      setReadingDoc(null);
    }
    await Promise.all([fetchSystemsProblems(), fetchOsDocuments()]);
    onProblemCountChange?.();
    onRefreshUserStats?.();
  };

  // Current selected challenge
  const currentChallenge = useMemo(() => {
    if (challenges.length === 0) return null;
    return challenges.find((ch) => ch.id === selectedId) || challenges[0] || null;
  }, [challenges, selectedId]);

  // Document associated with current challenge
  const currentChallengeDoc = useMemo(() => {
    if (!currentChallenge?.documentId) return null;
    return osDocuments.find((d) => d.id === currentChallenge.documentId) || null;
  }, [currentChallenge, osDocuments]);

  // Fetch submission history for current challenge (identical to Algorithmic Foundations)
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

  // Restore code from previous submission into editor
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
        localStorage.setItem(`learning_systems_code_${currentChallenge.id}_${targetLang}`, restoredCode);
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
        || localStorage.getItem(`learning_systems_code_${currentChallenge.id}_${language}`);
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
          const template = getAccurateSystemsStarterTemplate(currentChallenge, currentLang);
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
          const template = getAccurateSystemsStarterTemplate(currentChallenge, currentLang);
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
        safeStorageSet(`learning_systems_code_${currentChallenge.id}_${language}`, newCode);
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
        safeStorageSet(`learning_systems_code_${currentChallenge.id}_${language}`, code);
      }
      pendingDraftRef.current = { challengeId: currentChallenge.id, language, code };
    }
    flushPendingDraft(false);

    hasEditedCurrentRef.current = false;
    activeEditorRef.current = { challengeId: currentChallenge?.id || '', language: newLang };
    setLanguage(newLang);
    safeStorageSet('learning_systems_lang', newLang);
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
          || localStorage.getItem(`learning_systems_code_${targetChallengeId}_${newLang}`);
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

        const template = getAccurateSystemsStarterTemplate(currentChallenge, newLang);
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
    const template = getAccurateSystemsStarterTemplate(currentChallenge, language);
    setCode(template);
    setEditorSaveStatus('Reset');
    const draftKey = `${currentChallenge.id}:${language}`;
    setCodeDrafts((prev) => ({ ...prev, [draftKey]: template }));
    try {
      localStorage.removeItem(getDraftKey(currentChallenge.id, language));
      localStorage.removeItem(`learning_systems_code_${currentChallenge.id}_${language}`);
    } catch (e) {
      console.warn('LocalStorage cleanup failed:', e);
    }
    api.deleteCodeDraft(currentChallenge.id, language).catch(() => {});
  };

  // 2. Concurrency Test Execution (Run Code - Sample Tests)
  const handleRunSampleTests = async () => {
    if (!currentChallenge || isRunning || isSubmitting) return;
    setIsRunning(true);
    setLastAction('run');
    setConsoleTab('verdict');

    try {
      const result = await api.runCode(currentChallenge.id, language, code);
      setRunResult(result);
    } catch (err: any) {
      setRunResult({
        problemId: currentChallenge.id,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        compileError: err?.message || 'Failed to execute concurrency test runner',
        testCaseResults: [],
      });
    } finally {
      setIsRunning(false);
    }
  };

  // 3. Concurrency Stress Test Submission (Full Suite & Persistence)
  const handleSubmitChallenge = async () => {
    if (!currentChallenge || isRunning || isSubmitting) return;
    setIsSubmitting(true);
    setLastAction('submit');
    setConsoleTab('scenarios');

    try {
      const result = await api.submitCode(currentChallenge.id, language, code);
      setSubmissionResult(result);
      await Promise.all([fetchSubmissions(), fetchUserStats()]);
      onRefreshUserStats?.();
      setSpecTab('submissions');
    } catch (err: any) {
      setSubmissionResult({
        submissionId: 'err',
        problemId: currentChallenge.id,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0,
        memoryMb: 0,
        beatsRuntimePercentile: 0,
        beatsMemoryPercentile: 0,
        passedTestCases: 0,
        totalTestCases: 0,
        submittedAt: new Date().toISOString(),
        compileError: err?.message || 'Failed to grade submission on judge',
        testCaseResults: [],
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // 4. OS PDF Ingestion Handler
  const handleIngestOsDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestFile) {
      alert('Please select an OS PDF or syllabus document first.');
      return;
    }
    const targetCourse = courseId || 'course_knowledgegraph';
    setIsIngesting(true);
    setIngestStatusText('Reading kernel concepts & extracting concurrency invariants...');

    try {
      await api.uploadCourseDocument(targetCourse, ingestFile, ingestFile.name, {
        track: 'SYSTEMS',
        easyCount,
        mediumCount,
        hardCount,
      });

      setIngestStatusText('Labs synthesized! Refreshing syllabus...');
      await fetchSystemsProblems();

      // Select newly generated problem if available
      setIsIngestModalOpen(false);
      setIngestFile(null);
    } catch (err: any) {
      alert('Document ingestion failed: ' + (err?.message || 'Server error'));
    } finally {
      setIsIngesting(false);
      setIngestStatusText('');
    }
  };

  // Filtered challenges list
  const filteredChallenges = useMemo(() => {
    return challenges.filter((ch) => {
      const matchesCategory =
        selectedCategory === 'ALL' ||
        ch.category.toLowerCase().includes(selectedCategory.toLowerCase());
      const matchesSearch =
        !searchQuery.trim() ||
        ch.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ch.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [challenges, selectedCategory, searchQuery]);

  // Dynamically derive categories from loaded challenges
  const categories = useMemo(() => {
    const set = new Set<string>();
    challenges.forEach((ch) => {
      if (ch.category && ch.category.trim()) {
        set.add(ch.category.trim());
      }
    });
    return ['ALL', ...Array.from(set)];
  }, [challenges]);

  // Reset selected category to ALL if current filter is not in derived categories
  useEffect(() => {
    if (selectedCategory !== 'ALL' && !categories.includes(selectedCategory)) {
      setSelectedCategory('ALL');
    }
  }, [categories, selectedCategory]);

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

  const activeResult = lastAction === 'submit' ? submissionResult : runResult;

  return (
    <div style={{ flex: 1, display: 'flex', height: '100%', minHeight: 0, overflow: 'hidden', backgroundColor: '#F7F6F5' }}>
      {/* Reusable Sidenav: Systems Labs Syllabus */}
      <TrackSidebar
        trackTitle="OS & Systems Internals"
        trackSubtitle="Multi-threaded race conditions, kernel locks, virtual memory & deadlock detection."
        trackIcon={<Cpu size={16} color="#000000" />}
        trackBadge="Track 2"
        themeColor="#000000"
        themeBg="#F7F6F5"
        solvedCount={solvedLabsCount}
        totalCount={challenges.length}
        showProgressBar={true}
        ingestButtonText="+ Ingest OS Paper / Chapter"
        onIngestClick={() => setIsIngestModalOpen(true)}
        documents={osDocuments.map((doc) => ({
          id: doc.id,
          title: doc.title,
          filename: doc.filename,
          problemCount: doc.problems?.length || doc.problemIds?.length || challenges.filter((c) => c.documentId === doc.id).length || 0,
        }))}
        onReadDocument={(doc) => {
          const found = osDocuments.find((d) => d.id === doc.id);
          if (found) setReadingDoc(found);
        }}
        onDownloadDocument={(doc) => {
          const url = courseId ? api.getDocumentFileUrl(courseId, doc.id, true) : "#";
          window.open(url, "_blank");
        }}
        onDeleteDocument={(docId, docTitle) => handleDeleteOsDocument(docId, docTitle)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search labs, mutexes, caches..."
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
            localStorage.setItem('learning_systems_last_id', id);
          } catch {}
        }}
        isLoading={isLoadingProblems}
        loadingMessage="Loading Systems track..."
        emptyMessage={
          challenges.length === 0
            ? "No systems labs available yet. Ingest an OS paper above to generate dynamic labs."
            : "No systems labs match your search filter."
        }
      />

      {/* Main Systems Workspace: Specification + Concurrency Runner */}
      {currentChallenge ? (
        <div style={{ flex: 1, display: 'flex', padding: '8px', gap: '8px', overflow: 'hidden' }}>
        {/* Left: Spec Card */}
        <div
          style={{
            flex: '0 0 46%',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E3E1DE',
            borderRadius: '6px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Top Tabs: Specification | Kernel Invariants | Submissions */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              borderBottom: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              padding: '0 8px',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={() => setSpecTab('spec')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 14px',
                fontSize: '12px',
                fontWeight: specTab === 'spec' ? 600 : 500,
                color: specTab === 'spec' ? '#000000' : '#6B6966',
                background: 'none',
                border: 'none',
                borderBottom: specTab === 'spec' ? '2px solid #000000' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <FileText size={13} color={specTab === 'spec' ? '#000000' : '#6B6966'} />
              <span>Specification</span>
            </button>

            <button
              type="button"
              onClick={() => setSpecTab('invariants')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 14px',
                fontSize: '12px',
                fontWeight: specTab === 'invariants' ? 600 : 500,
                color: specTab === 'invariants' ? '#000000' : '#6B6966',
                background: 'none',
                border: 'none',
                borderBottom: specTab === 'invariants' ? '2px solid #000000' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <ShieldCheck size={13} color={specTab === 'invariants' ? '#000000' : '#6B6966'} />
              <span>Kernel Invariants</span>
            </button>

            <button
              type="button"
              onClick={() => setSpecTab('submissions')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 14px',
                fontSize: '12px',
                fontWeight: specTab === 'submissions' ? 600 : 500,
                color: specTab === 'submissions' ? '#000000' : '#6B6966',
                background: 'none',
                border: 'none',
                borderBottom: specTab === 'submissions' ? '2px solid #000000' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Clock size={13} color={specTab === 'submissions' ? '#000000' : '#6B6966'} />
              <span>Submissions</span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  backgroundColor: specTab === 'submissions' ? '#000000' : '#EAE7E3',
                  color: specTab === 'submissions' ? '#FFFFFF' : '#6B6966',
                  padding: '1px 6px',
                  borderRadius: '10px',
                }}
              >
                {submissions.length}
              </span>
            </button>
          </div>

          {/* Tab Content Body */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '18px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            {specTab === 'spec' && (
              <>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px' }}>
                      {currentChallenge.category}
                    </span>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: currentChallenge.difficulty === 'HARD' ? '#DC2626' : currentChallenge.difficulty === 'MEDIUM' ? '#D97706' : '#10B981' }}>
                      {currentChallenge.difficulty}
                    </span>
                    {currentChallenge.isAiGenerated && (
                      <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <Sparkles size={10} color="#000000" /> Synthesized from OS Textbook
                      </span>
                    )}
                    <ProblemTagBar
                      appliedTags={getTagsForProblem(currentChallenge.id)}
                      availableTags={availableTags}
                      systemTags={systemTags}
                      onToggleTag={(tag) => toggleTag(currentChallenge.id, tag)}
                      onAddTag={(tag) => setProblemTag(currentChallenge.id, tag, true)}
                      onDeleteTagGlobally={deleteTagGlobally}
                    />
                  </div>

                  <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: 0, letterSpacing: '-0.3px' }}>
                    {currentChallenge.title}
                  </h2>
                </div>

                {/* Formatted Problem Description */}
                <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                  {currentChallenge.description}
                </div>

                {/* Concurrency Invariants & Guarantees */}
                {currentChallenge.invariants && currentChallenge.invariants.length > 0 && (
                  <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                      <ShieldCheck size={16} color="#000000" />
                      <h4 style={{ fontSize: '12px', fontWeight: 700, color: '#191919', margin: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Kernel Invariants & Guarantees
                      </h4>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                      {currentChallenge.invariants.map((inv, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '11px', color: '#191919' }}>
                          <span style={{ color: '#000000', fontWeight: 800 }}>•</span>
                          <span>{inv}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Baseline Expected Benchmark Output */}
                {currentChallenge.sampleOutput && (
                  <div>
                    <h4 style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Target Stress Test Benchmark
                    </h4>
                    <pre
                      style={{
                        backgroundColor: '#F7F6F5',
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                        borderRadius: '6px',
                        padding: '10px 12px',
                        fontSize: '11px',
                        fontFamily: "'JetBrains Mono', monospace",
                        margin: 0,
                        overflowX: 'auto',
                      }}
                    >
                      {currentChallenge.sampleOutput}
                    </pre>
                  </div>
                )}
              </>
            )}

            {specTab === 'invariants' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid #E3E1DE' }}>
                  <div style={{ padding: '8px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '8px' }}>
                    <ShieldCheck size={20} color="#000000" />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#191919', margin: 0 }}>
                      Kernel Invariants & Memory Ordering
                    </h3>
                    <p style={{ fontSize: '11px', color: '#6B6966', margin: '2px 0 0 0' }}>
                      Strict concurrency guarantees verified during stress-testing under multi-threaded execution.
                    </p>
                  </div>
                </div>

                {currentChallenge.invariants && currentChallenge.invariants.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {currentChallenge.invariants.map((inv, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          backgroundColor: '#F7F6F5',
                          border: '1px solid #E3E1DE',
                          borderRadius: '6px',
                          padding: '10px 12px',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            color: '#191919',
                            backgroundColor: '#FFFFFF',
                            border: '1px solid #E3E1DE',
                            padding: '2px 6px',
                            borderRadius: '4px',
                            flexShrink: 0,
                          }}
                        >
                          INV #{i + 1}
                        </span>
                        <span style={{ fontSize: '12px', color: '#191919', lineHeight: 1.5, fontWeight: 500 }}>
                          {inv}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: '#6B6966', fontStyle: 'italic', padding: '12px', textAlign: 'center' }}>
                    No specific formal invariants declared for this problem. Adhere to standard reentrancy and thread safety rules.
                  </div>
                )}

                {currentChallenge.sampleOutput && (
                  <div>
                    <h4 style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Stress Test Invariant Baseline
                    </h4>
                    <pre
                      style={{
                        backgroundColor: '#0F172A',
                        color: '#34D399',
                        borderRadius: '6px',
                        padding: '10px 12px',
                        fontSize: '11px',
                        fontFamily: 'monospace',
                        margin: 0,
                        overflowX: 'auto',
                      }}
                    >
                      {currentChallenge.sampleOutput}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {specTab === 'submissions' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px', borderBottom: '1px solid #E2E8F0' }}>
                  <div>
                    <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                      Submission History
                    </h3>
                    <p style={{ fontSize: '11px', color: '#64748B', margin: '2px 0 0 0' }}>
                      {submissions.length} {submissions.length === 1 ? 'submission' : 'submissions'} recorded for this systems lab
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={fetchSubmissions}
                    disabled={isLoadingSubmissions}
                    title="Refresh submissions"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #CBD5E1',
                      borderRadius: '5px',
                      padding: '4px 9px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#475569',
                      cursor: isLoadingSubmissions ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <RotateCw size={11} className={isLoadingSubmissions ? 'animate-spin' : ''} />
                    <span>Refresh</span>
                  </button>
                </div>

                {isLoadingSubmissions && submissions.length === 0 ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '36px 0', gap: '8px', color: '#059669', fontSize: '12px' }}>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Loading submissions...</span>
                  </div>
                ) : submissions.length === 0 ? (
                  <div
                    style={{
                      padding: '36px 16px',
                      textAlign: 'center',
                      backgroundColor: '#F8FAFC',
                      borderRadius: '8px',
                      border: '1px dashed #CBD5E1',
                    }}
                  >
                    <Clock size={28} color="#94A3B8" style={{ margin: '0 auto 8px auto', display: 'block' }} />
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#1E293B', marginBottom: '4px' }}>
                      No submissions yet
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B', maxWidth: '320px', margin: '0 auto', lineHeight: 1.4 }}>
                      Write your concurrent code solution in the editor and click <strong>Submit Challenge</strong> to stress test your implementation against the OS judge.
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {submissions.map((sub) => {
                      const isAccepted = sub.status === 'ACCEPTED';
                      const isExpanded = expandedSubId === sub.id;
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
                            onClick={() => setExpandedSubId((prev) => (prev === sub.id ? null : sub.id))}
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
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {isExpanded ? <ChevronDown size={14} color="#64748B" /> : <ChevronRight size={14} color="#64748B" />}
                              {isAccepted ? (
                                <CheckCircle2 size={16} color="#059669" />
                              ) : (
                                <XCircle size={16} color={statusColor} />
                              )}
                              <span style={{ color: statusColor, fontWeight: 700, fontSize: '12px' }}>
                                {statusLabel}
                              </span>
                              <span style={{ backgroundColor: '#F1F5F9', color: '#334155', padding: '2px 7px', borderRadius: '4px', fontSize: '10px', fontWeight: 600 }}>
                                {sub.language}
                              </span>
                              {sub.passedTestCases != null && sub.totalTestCases != null && (
                                <span style={{
                                  backgroundColor: isAccepted ? '#ECFDF5' : '#FEF2F2',
                                  border: `1px solid ${isAccepted ? '#A7F3D0' : '#FECACA'}`,
                                  color: isAccepted ? '#065F46' : '#DC2626',
                                  padding: '2px 6px',
                                  borderRadius: '4px',
                                  fontSize: '10px',
                                  fontWeight: 700,
                                }}>
                                  {sub.passedTestCases}/{sub.totalTestCases} Passed
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '11px', color: '#64748B' }}>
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

                          {isExpanded && (
                            <div
                              style={{
                                borderTop: '1px solid #E2E8F0',
                                backgroundColor: '#F8FAFC',
                                padding: '12px 14px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '10px',
                              }}
                            >
                              {/* Compile / Error Details if any */}
                              {sub.compileError && (
                                <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '6px', padding: '10px 12px' }}>
                                  <div style={{ color: '#DC2626', fontSize: '11px', fontWeight: 700, marginBottom: '4px' }}>
                                    Judge Error Output:
                                  </div>
                                  <pre style={{ margin: 0, padding: '6px 8px', backgroundColor: '#FFFFFF', borderRadius: '4px', border: '1px solid #FECACA', fontSize: '11px', fontFamily: 'monospace', color: '#DC2626', whiteSpace: 'pre-wrap' }}>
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
                                      onClick={() => handleCopySubCode(sub.id, sub.code)}
                                      title="Copy submitted code"
                                      style={{
                                        backgroundColor: '#FFFFFF',
                                        border: '1px solid #CBD5E1',
                                        color: '#475569',
                                        borderRadius: '4px',
                                        padding: '2px 7px',
                                        fontSize: '11px',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '3px',
                                      }}
                                    >
                                      {copiedSubId === sub.id ? <Check size={11} color="#059669" /> : <Copy size={11} />}
                                      <span>{copiedSubId === sub.id ? 'Copied' : 'Copy'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRestoreCode(sub.code, sub.language)}
                                      title="Load this code into the editor"
                                      style={{
                                        backgroundColor: '#ECFDF5',
                                        border: '1px solid #A7F3D0',
                                        color: '#059669',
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
                                      <span>Restore in Editor</span>
                                    </button>
                                  </div>
                                </div>
                                <pre
                                  style={{
                                    margin: 0,
                                    padding: '10px 12px',
                                    backgroundColor: '#0F172A',
                                    color: '#E2E8F0',
                                    borderRadius: '6px',
                                    fontSize: '11px',
                                    fontFamily: 'monospace',
                                    maxHeight: '260px',
                                    overflowY: 'auto',
                                    whiteSpace: 'pre',
                                    lineHeight: 1.45,
                                  }}
                                >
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

        {/* Right: Code Editor & Multi-Threaded Stress Test Console */}
        <div style={{ flex: '1 1 54%', display: 'flex', flexDirection: 'column', gap: '8px', overflow: 'hidden' }}>
          {/* Top Code Editor */}
          <div style={{ flex: '0 0 64%', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '6px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)', overflow: 'hidden' }}>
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

          {/* Bottom Concurrency Test Console */}
          <div
            style={{
              flex: '1 1 36%',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '6px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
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
              {/* Tab Selector */}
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
                  Stress Scenarios ({activeResult?.passedTestCases || 0}/{activeResult?.totalTestCases || 0})
                </button>
              </div>

              {/* Action Buttons: Run (Sample) & Submit (Full Stress) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleRunSampleTests}
                  disabled={isRunning || isSubmitting}
                  style={{
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    padding: '5px 12px',
                    fontSize: '11.5px',
                    fontWeight: 500,
                    cursor: isRunning || isSubmitting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    transition: 'background-color 0.15s ease',
                  }}
                >
                  <Play size={11} className={isRunning ? 'animate-spin' : ''} color="#191919" />
                  <span>{isRunning ? 'Running...' : 'Run Tests'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSubmitChallenge}
                  disabled={isRunning || isSubmitting}
                  style={{
                    backgroundColor: '#000000',
                    color: '#FFFFFF',
                    border: '1px solid #000000',
                    borderRadius: '6px',
                    padding: '5px 14px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: isRunning || isSubmitting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'background-color 0.15s ease',
                  }}
                >
                  <Zap size={11} className={isSubmitting ? 'animate-spin' : ''} />
                  <span>{isSubmitting ? 'Evaluating Suite...' : 'Submit Challenge'}</span>
                </button>
              </div>
            </div>

            {/* Console Output Screen */}
            <div
              style={{
                flex: 1,
                backgroundColor: '#0F1117',
                padding: '12px 14px',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11.5px',
                color: '#ECEFF4',
                overflowY: 'auto',
                lineHeight: 1.5,
              }}
            >
              {isRunning || isSubmitting ? (
                <div style={{ color: '#34D399', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Spawning 8 to 32 concurrent OS worker threads on Linux kernel...</span>
                  </div>
                  <div>• Verifying mutual exclusion invariant & lock acquisitions</div>
                  <div>• Running deadlock detector watchdog timeout (3000ms max)</div>
                  <div>• Stress testing data consistency under high contention</div>
                </div>
              ) : activeResult ? (
                <div>
                  {/* Status Banner */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '10px',
                      paddingBottom: '8px',
                      borderBottom: '1px solid #1E293B',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {activeResult.status === 'ACCEPTED' ? (
                        <CheckCircle2 size={16} color="#34D399" />
                      ) : (
                        <XCircle size={16} color="#F87171" />
                      )}
                      <span
                        style={{
                          fontSize: '13px',
                          fontWeight: 800,
                          color: activeResult.status === 'ACCEPTED' ? '#34D399' : '#F87171',
                        }}
                      >
                        {activeResult.status === 'ACCEPTED'
                          ? 'THREAD_SAFE (ALL INVARIANTS VERIFIED)'
                          : activeResult.status}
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
                      {lastAction === 'submit' && submissionResult?.beatsRuntimePercentile !== undefined && (
                        <span style={{ color: '#38BDF8' }}>
                          Percentile: {submissionResult.beatsRuntimePercentile}%
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compile Error View */}
                  {activeResult.compileError && (
                    <pre style={{ color: '#F87171', whiteSpace: 'pre-wrap', margin: '0 0 10px 0' }}>
                      {activeResult.compileError}
                    </pre>
                  )}

                  {/* Scenario View */}
                  {consoleTab === 'scenarios' && activeResult.testCaseResults && activeResult.testCaseResults.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {activeResult.testCaseResults.map((tc, i) => (
                        <div
                          key={i}
                          style={{
                            padding: '6px 8px',
                            borderRadius: '4px',
                            backgroundColor: tc.passed ? '#064E3B33' : '#7F1D1D33',
                            border: tc.passed ? '1px solid #065F46' : '1px solid #991B1B',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span style={{ fontWeight: 700, color: tc.passed ? '#34D399' : '#F87171' }}>
                              Scenario #{i + 1} ({tc.testCaseId})
                            </span>
                            <span style={{ color: '#94A3B8' }}>{tc.runtimeMs} ms</span>
                          </div>
                          <div style={{ color: '#CBD5E1', fontSize: '10px', marginTop: '2px' }}>
                            Input: {tc.input}
                          </div>
                          <div style={{ color: tc.passed ? '#A7F3D0' : '#FECACA', fontSize: '10px' }}>
                            Verdict: {tc.actualOutput}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    /* Dynamic Verdict Terminal Text */
                    <div style={{ color: activeResult.status === 'ACCEPTED' ? '#34D399' : '#FCA5A5' }}>
                      {activeResult.status === 'ACCEPTED' ? (
                        <>
                          <div style={{ fontWeight: 700 }}>
                            [AUTOGRADER SUCCESS] All concurrent test cases completed cleanly.
                          </div>
                          <div>• Test scenarios passed: {activeResult.passedTestCases} / {activeResult.totalTestCases}</div>
                          <div>• Total runtime: {activeResult.runtimeMs} ms</div>
                          {activeResult.testCaseResults && activeResult.testCaseResults.length > 0 && (
                            <div style={{ color: '#94A3B8', marginTop: '4px' }}>
                              Switch to "Stress Scenarios" tab above to view individual testcase breakdowns.
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div style={{ fontWeight: 700 }}>
                            [EXECUTION FAILED] {activeResult.status}
                          </div>
                          <div>• Test scenarios passed: {activeResult.passedTestCases} / {activeResult.totalTestCases}</div>
                          <div>• Total runtime: {activeResult.runtimeMs} ms</div>
                          {activeResult.compileError ? (
                            <pre style={{ color: '#F87171', whiteSpace: 'pre-wrap', margin: '6px 0 0 0', fontFamily: 'monospace' }}>
                              {activeResult.compileError}
                            </pre>
                          ) : activeResult.testCaseResults?.[0]?.actualOutput ? (
                            <div style={{ marginTop: '4px', color: '#F87171' }}>
                              Details: {activeResult.testCaseResults.find((t) => !t.passed)?.actualOutput || activeResult.testCaseResults[0].actualOutput}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ color: '#64748B', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div>Ready for concurrency testing.</div>
                  <div>• Click "Run Tests" to evaluate against sample scenarios.</div>
                  <div>• Click "Submit Challenge" to execute full verification suite.</div>
                  <div>Supports Java 21, Python 3, and modern C++20.</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: '#64748B' }}>
          {isLoadingProblems ? (
            <>
              <Loader2 size={24} className="animate-spin" color="#000000" />
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading Systems Internals problems...</span>
            </>
          ) : (
            <>
              <Cpu size={36} color="#CBD5E1" />
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>No Systems Problems Available</div>
              <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '360px', textAlign: 'center', margin: 0 }}>
                Upload an OS syllabus or paper in the sidebar to automatically synthesize multi-threaded labs and concurrency challenges.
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
                <span>Ingest OS Paper</span>
              </button>

              {osDocuments.length > 0 && (
                <div style={{ marginTop: '16px', width: '380px', maxWidth: '90%' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', marginBottom: '8px', textAlign: 'center' }}>
                    Uploaded Literature ({osDocuments.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {osDocuments.map((doc) => (
                      <div
                        key={doc.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          backgroundColor: '#FFFFFF',
                          borderRadius: '6px',
                          border: '1px solid #E3E1DE',
                          fontSize: '11px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', flex: 1, minWidth: 0 }}>
                          <FileText size={13} color="#000000" style={{ flexShrink: 0 }} />
                          <span style={{ fontWeight: 600, color: '#1E293B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {doc.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteOsDocument(doc.id, doc.title)}
                          title={`Delete "${doc.title}" and remove its generated labs`}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#94A3B8',
                            cursor: 'pointer',
                            padding: '3px 5px',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            transition: 'color 0.15s ease',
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
            </>
          )}
        </div>
      )}

      {/* OS PDF Ingestion Modal (SYS-104) */}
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
                <Cpu size={20} color="#000000" />
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#191919', margin: 0 }}>
                    Ingest OS Paper or Chapter
                  </h3>
                  <p style={{ fontSize: '11px', color: '#6B6966', margin: 0 }}>
                    Synthesize dynamic multi-threaded labs and concurrency invariants via AI
                  </p>
                </div>
              </div>
              {!isIngesting && (
                <button
                  type="button"
                  onClick={() => setIsIngestModalOpen(false)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6B6966' }}
                >
                  <X size={18} />
                </button>
              )}
            </div>

            {/* Modal Body */}
            <form onSubmit={handleIngestOsDocument} style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                        color: '#191919',
                        maxWidth: '100%',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        boxSizing: 'border-box',
                      }}
                    >
                      {ingestFile.name}
                    </div>
                    <div style={{ fontSize: '11px', color: '#6B6966' }}>
                      {(ingestFile.size / 1024).toFixed(1)} KB • Ready to extract OS topics
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                    <UploadCloud size={30} color="#000000" />
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#191919' }}>
                      Choose an OS PDF, paper or chapter
                    </div>
                    <div style={{ fontSize: '11px', color: '#6B6966' }}>
                      Supports OSTEP, Tanenbaum, Linux kernel architecture, or custom lecture slides.
                    </div>
                  </div>
                )}
              </div>

              {/* Difficulty Distribution Selector */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#191919', marginBottom: '8px', display: 'block' }}>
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
                  <span>{ingestStatusText || 'Extracting OS kernel primitives & generating multi-threaded labs...'}</span>
                </div>
              )}

              {/* Currently Ingested OS Documents List with Delete option */}
              {osDocuments.length > 0 && (
                <div style={{ borderTop: '1px solid #E3E1DE', paddingTop: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Ingested OS Literature in this Course ({osDocuments.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '130px', overflowY: 'auto' }}>
                    {osDocuments.map((doc) => (
                      <div
                        key={doc.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          backgroundColor: '#F7F6F5',
                          borderRadius: '6px',
                          border: '1px solid #E3E1DE',
                          fontSize: '11px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                          <FileText size={14} color="#000000" style={{ flexShrink: 0 }} />
                          <span style={{ fontWeight: 600, color: '#191919', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {doc.title}
                          </span>
                          <span style={{ fontSize: '10px', color: '#6B6966', flexShrink: 0 }}>
                            ({doc.problems?.length || doc.problemIds?.length || 0} labs)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteOsDocument(doc.id, doc.title)}
                          title="Delete this OS paper and remove its generated labs"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#94A3B8',
                            cursor: 'pointer',
                            padding: '3px',
                            borderRadius: '4px',
                            display: 'flex',
                            alignItems: 'center',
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

              {/* Footer Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  disabled={isIngesting}
                  onClick={() => setIsIngestModalOpen(false)}
                  style={{
                    padding: '8px 16px',
                    backgroundColor: '#F7F6F5',
                    color: '#191919',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: isIngesting ? 'not-allowed' : 'pointer',
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isIngesting || !ingestFile}
                  style={{
                    padding: '8px 18px',
                    backgroundColor: isIngesting || !ingestFile ? '#E3E1DE' : '#000000',
                    color: isIngesting || !ingestFile ? '#6B6966' : '#FFFFFF',
                    border: '1px solid #000000',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: isIngesting || !ingestFile ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: 'none',
                  }}
                >
                  {isIngesting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{isIngesting ? 'Synthesizing Labs...' : 'Extract & Generate Labs'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PDF Reader & Download Modal */}
      <PdfReaderModal
        isOpen={Boolean(readingDoc)}
        onClose={() => setReadingDoc(null)}
        document={readingDoc}
        courseTitle={courseId || 'OS & Systems Internals'}
        coursePlatform="BuildStackLab"
      />

      {/* Delete Document Confirmation Modal */}
      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={() => setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' })}
        onConfirm={handleConfirmDeleteOsDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName="OS & Systems Internals"
      />
    </div>
  );
};

export default SystemsInternalsWorkspace;
