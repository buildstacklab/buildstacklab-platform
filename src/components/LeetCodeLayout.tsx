import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import LeetCodeNavbar from './Navbar/LeetCodeNavbar';
import ProblemDescription from './ProblemDescription/ProblemDescription';
import LeetCodeEditor from './CodeEditor/LeetCodeEditor';
import TestcaseConsole from './TestcaseConsole/TestcaseConsole';
import ProblemCatalogModal from './ProblemCatalog/ProblemCatalogModal';
import CreateProblemModal from './ProblemCatalog/CreateProblemModal';
import TrackSidebar from './Sidebar/TrackSidebar';
import PdfReaderModal from './PdfReader/PdfReaderModal';
import { MindsEyeModal } from './PdfReader/MindsEyeModal';
import DeleteDocumentModal from './Modal/DeleteDocumentModal';
import DocumentIngestModal from './Modal/DocumentIngestModal';
import ConfirmDialog from './Modal/ConfirmDialog';
import CourseFormModal from './Modal/CourseFormModal';
import ResizableSplitPane from './Common/ResizableSplitPane';
import CourseraHomePage from './Home/CourseraHomePage';
import SystemsInternalsWorkspace from './Tracks/SystemsInternalsWorkspace';
import DatabaseEnginesWorkspace from './Tracks/DatabaseEnginesWorkspace';
import SystemDesignWorkspace from './Tracks/SystemDesignWorkspace';
import SdkEngineeringWorkspace from './Tracks/SdkEngineeringWorkspace';
import {
  LAB_TRACK_OPTIONS,
  LabTrackId,
  HostedTrackWorkspaceProps,
  normalizeProblemTrack,
  getLabTrackMeta,
  filterProblemsForLabFilter,
  countProblemsByTrack,
} from '../utils/labTracks';

const HOSTED_TRACK_WORKSPACES: Partial<Record<LabTrackId, React.ComponentType<HostedTrackWorkspaceProps>>> = {
  SYSTEMS: SystemsInternalsWorkspace,
  DATABASE: DatabaseEnginesWorkspace,
  SYS_DESIGN: SystemDesignWorkspace,
  SDK: SdkEngineeringWorkspace,
};
import {
  Code2,
  GraduationCap,
  Sparkles,
  Loader2,
  CheckCircle2,
  RotateCcw,
  Pencil,
} from 'lucide-react';
import api, {
  ProblemDto,
  TestCaseDto,
  SubmissionResponseDto,
  RunCodeResponseDto,
  SubmissionRecordDto,
  UserStatsDto,
  CourseDto,
  CourseDocumentDto,
  CodeDraftDto,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { safeStorageSet, evictWhiteboardCaches } from '../utils/safeStorage';
import {
  readSelectedCourseId,
  writeSelectedCourseId,
  readTrackLastProblemId,
  resolveSelectionFromItems,
} from '../utils/courseSelection';
import { useCourseScopedSelection } from '../hooks/useCourseScopedSelection';
import { useProblemTags } from '../hooks/useProblemTags';
import { useSidebarCollapse } from '../hooks/useSidebarCollapse';
import { useMindsEyeLaunch } from '../hooks/useMindsEyeLaunch';
import { useCloudDraftFlush } from '../hooks/useCodeDraftPersistence';
import { buildDocProblemCountMap } from '../hooks/useTrackCatalog';
import {
  LEETCODE_LANGUAGES,
  getAlgoStarterTemplate,
  isGenericDummyTemplate,
  isLegacyHardcodedTemplate,
} from '../utils/starterTemplates';
import {
  StoredDraft,
  getScopedDraftKey,
  getLegacyDraftKey,
  getScopedLangKey,
  getLegacyLangKey,
  readScopedStoredDraft,
  readScopedLastLang,
  writeStoredDraft,
  markStoredDraftSynced,
  removeDraftKeys,
  resolveLatestProblemCode,
  parseTimestampMs,
} from '../utils/codeDraftStorage';

const LEGACY_STUB_KEYS = ['twoSum', 'addTwoNumbers', 'lengthOfLongestSubstring', 'findMedianSortedArrays'];
const SUPPORTED_LANGUAGES = Object.keys(LEETCODE_LANGUAGES);

export const LeetCodeLayout: React.FC = () => {
  const { user } = useAuth();
  const userPrefix = user?.id ? user.id : 'guest';

  const [viewMode, setViewMode] = useState<'home' | 'workspace'>(() => {
    try {
      return (localStorage.getItem('learning_view_mode') as 'home' | 'workspace') || 'home';
    } catch {
      return 'home';
    }
  });
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => readSelectedCourseId(userPrefix));
  const [labTrackFilter, setLabTrackFilter] = useState<'ALL' | LabTrackId>(() => {
    try {
      const raw = localStorage.getItem('learning_lab_track_filter');
      if (raw && (raw === 'ALL' || LAB_TRACK_OPTIONS.some((t) => t.id === raw))) {
        return raw as 'ALL' | LabTrackId;
      }
      return 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [ingestTrack, setIngestTrack] = useState<LabTrackId>('ALGORITHMS');
  const [isLoadingProblems, setIsLoadingProblems] = useState<boolean>(true);
  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState<number>(0);

  const fetchCourses = useCallback(async () => {
    try {
      const list = await api.getCourses();
      setCourses(list);
      if (list.length > 0) {
        if (!list.some((c) => c.id === selectedCourseId)) {
          setSelectedCourseId(list[0].id);
          writeSelectedCourseId(userPrefix, list[0].id);
        }
      } else {
        setSelectedCourseId('');
        writeSelectedCourseId(userPrefix, '');
      }
    } catch (e) {
      console.warn('Failed to fetch courses in layout:', e);
    }
  }, [selectedCourseId, userPrefix]);

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
  const activeCourseId = selectedCourseId || activeCourse?.id || '';
  const activeCourseIdRef = useRef<string>(activeCourseId);
  useEffect(() => {
    activeCourseIdRef.current = activeCourseId;
  }, [activeCourseId]);

  const [problemsList, setProblemsList] = useState<ProblemDto[]>([]);
  const {
    selectedId: currentProblemId,
    selectId: selectProblemId,
    clearSelectionInMemory,
  } = useCourseScopedSelection('algorithms', userPrefix, activeCourseId);

  const [problem, setProblem] = useState<ProblemDto | null>(null);
  const [testCases, setTestCases] = useState<TestCaseDto[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecordDto[]>([]);
  const [userStats, setUserStats] = useState<UserStatsDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [isCatalogOpen, setIsCatalogOpen] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [editingCourse, setEditingCourse] = useState<CourseDto | null>(null);

  const [language, setLanguage] = useState<string>('Java');
  const languageRef = useRef<string>(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);
  const [code, setCode] = useState<string>('');
  const [hasRun, setHasRun] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [executionType, setExecutionType] = useState<'run' | 'submit'>('run');
  const [leftTab, setLeftTab] = useState<'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions'>('description');
  const [submissionResult, setSubmissionResult] = useState<SubmissionResponseDto | RunCodeResponseDto | null>(null);

  const [isRegeneratingTestCases, setIsRegeneratingTestCases] = useState<boolean>(false);
  const [isRegenerateModalOpen, setIsRegenerateModalOpen] = useState<boolean>(false);
  const [regenerateToast, setRegenerateToast] = useState<string | null>(null);

  const mindsEye = useMindsEyeLaunch(problem?.id, testCases);
  const { isCollapsed: isSidebarCollapsed, setCollapsed: handleToggleSidebar } = useSidebarCollapse({
    enableKeyboardShortcut: true,
  });

  const loadRequestIdRef = useRef<number>(0);
  const catalogRequestIdRef = useRef<number>(0);
  const lastCatalogCourseRef = useRef<string | null>(null);
  const failedProblemIdRef = useRef<string>('');

  const getDraftKey = useCallback(
    (probId: string, lang: string) => getScopedDraftKey('', userPrefix, probId, lang),
    [userPrefix]
  );
  const getLangKey = useCallback(
    (probId: string) => getScopedLangKey('', userPrefix, probId),
    [userPrefix]
  );

  const handleCloudDraftSaved = useCallback(
    (saved: CodeDraftDto) => {
      markStoredDraftSynced(getDraftKey(saved.problemId, saved.language), saved.code, saved.updatedAt);
    },
    [getDraftKey]
  );

  const {
    pendingDraftRef,
    activeEditorRef,
    hasEditedCurrentRef,
    editorSaveStatus,
    setEditorSaveStatus,
    syncActiveEditor,
    flushPendingDraft,
    scheduleDraftSave,
    clearPendingDraft,
  } = useCloudDraftFlush(currentProblemId, language, handleCloudDraftSaved);

  useEffect(() => {
    syncActiveEditor(currentProblemId, language);
  }, [currentProblemId, language, syncActiveEditor]);

  const handleViewModeChange = (mode: 'home' | 'workspace') => {
    flushPendingDraft(false);
    setViewMode(mode);
    safeStorageSet('learning_view_mode', mode);
  };

  const handleCodeChange = (newCode: string) => {
    if (!currentProblemId || problem?.id !== currentProblemId) return;
    hasEditedCurrentRef.current = true;
    setCode(newCode);
    setEditorSaveStatus('Saving...');
    writeStoredDraft(getDraftKey(currentProblemId, language), newCode, { synced: false });
    safeStorageSet(getLangKey(currentProblemId), language);
    if (!user?.id) {
      writeStoredDraft(getLegacyDraftKey('', currentProblemId, language), newCode, { synced: false });
      safeStorageSet(getLegacyLangKey('', currentProblemId), language);
    }
    scheduleDraftSave(currentProblemId, language, newCode);
  };

  const [algoSearchQuery, setAlgoSearchQuery] = useState<string>('');
  const [algoSelectedCategory, setAlgoSelectedCategory] = useState<string>('ALL');
  const [courseDocuments, setCourseDocuments] = useState<CourseDocumentDto[]>([]);
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);

  const [isAlgoIngestModalOpen, setIsAlgoIngestModalOpen] = useState<boolean>(false);
  const [algoIngestFile, setAlgoIngestFile] = useState<File | null>(null);
  const [algoEasyCount, setAlgoEasyCount] = useState<number>(1);
  const [algoMediumCount, setAlgoMediumCount] = useState<number>(2);
  const [algoHardCount, setAlgoHardCount] = useState<number>(1);
  const [isAlgoIngesting, setIsAlgoIngesting] = useState<boolean>(false);
  const [algoIngestStatusText, setAlgoIngestStatusText] = useState<string>('');
  const algoFileInputRef = useRef<HTMLInputElement>(null);

  const openIngestModal = useCallback((preferredTrack?: LabTrackId) => {
    setIngestTrack(preferredTrack || (labTrackFilter !== 'ALL' ? labTrackFilter : 'ALGORITHMS'));
    setIsAlgoIngestModalOpen(true);
  }, [labTrackFilter]);

  const fetchProblemsCatalog = useCallback(async (overrideCourseId?: string) => {
    const reqId = ++catalogRequestIdRef.current;
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    lastCatalogCourseRef.current = targetCourse;
    setIsLoadingProblems(true);
    try {
      const list = targetCourse ? await api.getCourseTrackProblems(targetCourse, '').catch(() => []) : [];
      if (reqId === catalogRequestIdRef.current) {
        setProblemsList(list || []);
      }
    } catch (err) {
      console.warn('Failed to fetch problems catalog:', err);
      if (reqId === catalogRequestIdRef.current) setProblemsList([]);
    } finally {
      if (reqId === catalogRequestIdRef.current) setIsLoadingProblems(false);
    }
  }, []);

  const fetchCourseDocuments = useCallback(async (overrideCourseId?: string) => {
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    if (!targetCourse) {
      setCourseDocuments([]);
      return;
    }
    try {
      const docs = await api.getCourseDocuments(targetCourse, '');
      setCourseDocuments(docs);
    } catch (err) {
      console.warn('Could not load course documents:', err);
    }
  }, []);

  const handleSelectLabTrackFilter = (next: 'ALL' | LabTrackId) => {
    flushPendingDraft(false);
    setLabTrackFilter(next);
    setAlgoSelectedCategory('ALL');
    safeStorageSet('learning_lab_track_filter', next);
  };

  useEffect(() => {
    void fetchCourseDocuments();
  }, [fetchCourseDocuments, activeCourseId, sidebarRefreshKey]);

  const handleSelectCourse = useCallback(
    (courseId: string) => {
      flushPendingDraft(false);
      activeCourseIdRef.current = courseId;
      setSelectedCourseId(courseId);
      writeSelectedCourseId(userPrefix, courseId);

      loadRequestIdRef.current++;
      hasEditedCurrentRef.current = false;
      failedProblemIdRef.current = '';
      clearSelectionInMemory();
      setProblem(null);
      setTestCases([]);
      setSubmissions([]);
      setSubmissionResult(null);
      setHasRun(false);
      setCode('');
      setCourseDocuments([]);
      setProblemsList([]);
      setLabTrackFilter('ALL');
      safeStorageSet('learning_lab_track_filter', 'ALL');
      setAlgoSelectedCategory('ALL');
      setIsLoadingProblems(true);
      setSidebarRefreshKey((k) => k + 1);
      void fetchProblemsCatalog(courseId);
    },
    [flushPendingDraft, userPrefix, clearSelectionInMemory, hasEditedCurrentRef, fetchProblemsCatalog]
  );

  const [deleteDocModal, setDeleteDocModal] = useState<{ isOpen: boolean; docId: string; docTitle: string }>({
    isOpen: false,
    docId: '',
    docTitle: '',
  });

  const handleConfirmDeleteDocument = async () => {
    const targetCourse = activeCourseIdRef.current;
    if (!targetCourse) return;
    await api.deleteCourseDocument(targetCourse, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) setReadingDoc(null);
    await Promise.all([fetchCourseDocuments(), fetchProblemsCatalog(), fetchUserStats()]);
    setSidebarRefreshKey((k) => k + 1);
  };

  const trackCounts = useMemo(() => countProblemsByTrack(problemsList), [problemsList]);

  const trackScopedProblems = useMemo(
    () => filterProblemsForLabFilter(problemsList, labTrackFilter),
    [problemsList, labTrackFilter]
  );

  const labCategories = useMemo(() => {
    const set = new Set<string>();
    trackScopedProblems.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [trackScopedProblems]);

  const filteredSidebarProblems = useMemo(() => {
    const q = algoSearchQuery.trim().toLowerCase();
    return trackScopedProblems.filter((p) => {
      if (algoSelectedCategory !== 'ALL' && p.category !== algoSelectedCategory) return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    });
  }, [trackScopedProblems, algoSelectedCategory, algoSearchQuery]);

  const selectedCatalogItem = useMemo(
    () => problemsList.find((p) => p.id === currentProblemId) || null,
    [problemsList, currentProblemId]
  );
  const selectedTrack: LabTrackId = normalizeProblemTrack(selectedCatalogItem?.track);

  const docProblemCounts = useMemo(() => buildDocProblemCountMap(problemsList), [problemsList]);
  const solvedSet = useMemo(() => new Set(userStats?.solvedProblemIds || []), [userStats?.solvedProblemIds]);
  const solvedTrackCount = useMemo(
    () => trackScopedProblems.reduce((acc, p) => acc + (solvedSet.has(p.id) ? 1 : 0), 0),
    [trackScopedProblems, solvedSet]
  );

  const tags = useProblemTags();

  const fetchUserStats = useCallback(async () => {
    try {
      const stats = await api.getUserStats();
      setUserStats(stats);
    } catch (err) {
      console.warn('Failed to fetch user stats:', err);
    }
  }, []);

  const loadProblemData = useCallback(
    async (problemId: string, explicitLang?: string) => {
      const requestId = ++loadRequestIdRef.current;
      hasEditedCurrentRef.current = false;

      if (!problemId) {
        setProblem(null);
        setTestCases([]);
        setSubmissions([]);
        setSubmissionResult(null);
        setHasRun(false);
        setCode('');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setHasRun(false);
      setSubmissionResult(null);

      try {
        const [probResult, tcResult, subResult, draftResult] = await Promise.allSettled([
          api.getProblem(problemId),
          api.getTestCases(problemId),
          api.getSubmissions(problemId),
          api.getCodeDraft(problemId, explicitLang),
        ]);

        if (requestId !== loadRequestIdRef.current) return;

        if (probResult.status !== 'fulfilled') {
          failedProblemIdRef.current = problemId;
          setProblem(null);
          setTestCases([]);
          setSubmissions([]);
          setCode('');
          return;
        }

        const fetched = probResult.value;
        const expectedCourseId = activeCourseIdRef.current;
        if (expectedCourseId && fetched.courseId && fetched.courseId !== expectedCourseId) {
          setProblem(null);
          setTestCases([]);
          setSubmissions([]);
          setCode('');
          return;
        }

        failedProblemIdRef.current = '';
        const p = fetched;
        const userSubs: SubmissionRecordDto[] = subResult.status === 'fulfilled' ? subResult.value : [];
        const cloudDraft = draftResult.status === 'fulfilled' ? draftResult.value : null;

        const allowLegacy = userPrefix === 'guest';
        const savedLastLang = readScopedLastLang('', userPrefix, allowLegacy, problemId);
        const localDraftsByLang: Record<string, StoredDraft | null> = {};
        const langsToScan = explicitLang ? [explicitLang] : SUPPORTED_LANGUAGES;
        for (const lang of langsToScan) {
          localDraftsByLang[lang] = readScopedStoredDraft('', userPrefix, allowLegacy, problemId, lang);
        }

        const resolved = resolveLatestProblemCode({
          problem: p,
          languages: SUPPORTED_LANGUAGES,
          explicitLang,
          savedLastLang,
          fallbackLang: languageRef.current || 'Java',
          localDraftsByLang,
          cloudDraft,
          submissions: userSubs,
          getStarterTemplate: getAlgoStarterTemplate,
          isInvalidTemplate: isLegacyHardcodedTemplate,
          onPurgeInvalidLocal: (lang) => removeDraftKeys('', userPrefix, problemId, lang),
          onPurgeInvalidCloud: (lang) => {
            api.deleteCodeDraft(problemId, lang).catch(() => {});
          },
        });

        if (resolved.source === 'cloud' && cloudDraft) {
          writeStoredDraft(getDraftKey(problemId, resolved.language), resolved.code, {
            updatedAt: parseTimestampMs(cloudDraft.updatedAt) || Date.now(),
            synced: true,
          });
        } else if (resolved.source === 'submission') {
          const matchingSub = userSubs.find(
            (s) => s.language?.toLowerCase() === resolved.language.toLowerCase() && s.code === resolved.code
          );
          writeStoredDraft(getDraftKey(problemId, resolved.language), resolved.code, {
            updatedAt: parseTimestampMs(matchingSub?.submittedAt) || Date.now(),
            synced: true,
          });
        }

        setProblem(p);
        setTestCases(tcResult.status === 'fulfilled' ? tcResult.value : []);
        setSubmissions(userSubs);

        if (userSubs.length > 0) {
          const latest = userSubs[0];
          setSubmissionResult({
            submissionId: latest.id,
            problemId: latest.problemId,
            language: latest.language,
            status: latest.status as SubmissionResponseDto['status'],
            runtimeMs: latest.runtimeMs,
            memoryMb: latest.memoryMb,
            beatsRuntimePercentile: 0,
            beatsMemoryPercentile: 0,
            passedTestCases: latest.passedTestCases,
            totalTestCases: latest.totalTestCases,
            submittedAt: latest.submittedAt,
            compileError: latest.compileError,
            failedTestCaseInput: latest.failedTestCaseInput,
            failedTestCaseOutput: latest.failedTestCaseOutput,
            failedTestCaseExpected: latest.failedTestCaseExpected,
            testCaseResults: [],
          });
          setHasRun(true);
          setExecutionType('submit');
        } else {
          setSubmissionResult(null);
          setHasRun(false);
        }

        syncActiveEditor(problemId, resolved.language);
        hasEditedCurrentRef.current = false;
        setLanguage(resolved.language);
        setCode(resolved.code);
        setEditorSaveStatus('Saved');
        if (resolved.source !== 'starter') {
          safeStorageSet(getLangKey(problemId), resolved.language);
          if (userPrefix === 'guest') safeStorageSet(getLegacyLangKey('', problemId), resolved.language);
        }
        selectProblemId(problemId, p.courseId || activeCourseIdRef.current);
      } catch (err) {
        console.error(`Failed to load problem ${problemId} data from backend:`, err);
      } finally {
        if (requestId === loadRequestIdRef.current) setIsLoading(false);
      }
    },
    [userPrefix, getDraftKey, getLangKey, selectProblemId, syncActiveEditor, hasEditedCurrentRef, setEditorSaveStatus]
  );

  const prevUserIdRef = useRef<string | undefined>(user?.id);

  useEffect(() => {
    evictWhiteboardCaches({ onlyOversized: true });
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith('learning_code_')) {
          const val = localStorage.getItem(key) || '';
          if (val.includes('Write your solution here') && LEGACY_STUB_KEYS.some((k) => val.includes(k))) {
            keysToRemove.push(key);
          }
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {}

    void fetchCourses();
    void fetchProblemsCatalog();
    void fetchUserStats();
    const initialCourseId = readSelectedCourseId(userPrefix);
    const initialProbId = readTrackLastProblemId('algorithms', userPrefix, initialCourseId);
    if (initialCourseId && initialProbId) {
      void loadProblemData(initialProbId);
    } else {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (prevUserIdRef.current === user?.id) return;
    prevUserIdRef.current = user?.id;
    const uPrefix = user?.id ? user.id : 'guest';
    const savedCourseId = readSelectedCourseId(uPrefix);
    activeCourseIdRef.current = savedCourseId;
    lastCatalogCourseRef.current = null;
    failedProblemIdRef.current = '';
    hasEditedCurrentRef.current = false;
    setSelectedCourseId(savedCourseId);
    setProblem(null);
    setTestCases([]);
    setSubmissions([]);
    setSubmissionResult(null);
    setHasRun(false);
    setCode('');
    void fetchCourses();
    void fetchUserStats();
    const savedProbId = readTrackLastProblemId('algorithms', uPrefix, savedCourseId);
    if (savedCourseId && savedProbId) {
      void loadProblemData(savedProbId);
    } else {
      setIsLoading(false);
    }
  }, [user?.id, fetchCourses, fetchUserStats, loadProblemData, hasEditedCurrentRef]);

  useEffect(() => {
    if (activeCourseId !== lastCatalogCourseRef.current) {
      void fetchProblemsCatalog(activeCourseId);
    }
  }, [activeCourseId, fetchProblemsCatalog]);

  const handleSelectProblem = (id: string, overrideCourseId?: string) => {
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    if (!id) {
      flushPendingDraft(false);
      loadRequestIdRef.current++;
      hasEditedCurrentRef.current = false;
      selectProblemId('', targetCourse);
      setProblem(null);
      setTestCases([]);
      setSubmissions([]);
      setSubmissionResult(null);
      setHasRun(false);
      setCode('');
      setIsLoading(false);
      return;
    }
    if (id === currentProblemId && (problem?.id === id || isLoading)) {
      return;
    }
    if (
      code &&
      currentProblemId &&
      problem?.id === currentProblemId &&
      hasEditedCurrentRef.current &&
      !isLegacyHardcodedTemplate(code, problem, language) &&
      !isGenericDummyTemplate(code)
    ) {
      writeStoredDraft(getDraftKey(currentProblemId, language), code, { synced: false });
      safeStorageSet(getLangKey(currentProblemId), language);
      if (!user?.id) {
        writeStoredDraft(getLegacyDraftKey('', currentProblemId, language), code, { synced: false });
        safeStorageSet(getLegacyLangKey('', currentProblemId), language);
      }
    }
    flushPendingDraft(false);
    selectProblemId(id, targetCourse);
    const targetItem = problemsList.find((p) => p.id === id);
    if (!targetItem || normalizeProblemTrack(targetItem.track) === 'ALGORITHMS') {
      void loadProblemData(id);
    } else {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isLoadingProblems) return;
    if (trackScopedProblems.length === 0) {
      if (currentProblemId || problem) handleSelectProblem('');
      return;
    }
    const savedId = readTrackLastProblemId('algorithms', userPrefix, activeCourseId);
    const resolvedId = resolveSelectionFromItems(trackScopedProblems, currentProblemId, savedId);
    const resolvedItem = trackScopedProblems.find((p) => p.id === resolvedId);
    const resolvedIsAlgo = !resolvedItem || normalizeProblemTrack(resolvedItem.track) === 'ALGORITHMS';

    let cancelled = false;
    if (!currentProblemId && !savedId) {
      api
        .getAllWhiteboards()
        .then((wbs) => {
          if (cancelled) return;
          const wbMatch = wbs?.length ? trackScopedProblems.find((p) => p.id === wbs[0].problemId) : undefined;
          handleSelectProblem(wbMatch?.id || resolvedId);
        })
        .catch(() => {
          if (!cancelled) handleSelectProblem(resolvedId);
        });
    } else if (
      resolvedId !== currentProblemId ||
      (resolvedIsAlgo && !problem && !isLoading && failedProblemIdRef.current !== resolvedId)
    ) {
      handleSelectProblem(resolvedId);
    }
    return () => {
      cancelled = true;
    };
  }, [trackScopedProblems, isLoadingProblems, currentProblemId, activeCourseId, userPrefix]);

  const handleStartUnifiedIngestion = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!algoIngestFile || isAlgoIngesting) return;
    const targetCourse = activeCourseIdRef.current;
    if (!targetCourse) {
      alert('Please select or create a course before ingesting literature.');
      return;
    }
    const chosenMeta = getLabTrackMeta(ingestTrack);
    setIsAlgoIngesting(true);
    setAlgoIngestStatusText(`Generating ${chosenMeta.shortLabel} labs from your document...`);

    try {
      const docTitle = algoIngestFile.name.replace(/\.[^/.]+$/, '');
      await api.uploadCourseDocument(targetCourse, algoIngestFile, docTitle, {
        easyCount: algoEasyCount,
        mediumCount: algoMediumCount,
        hardCount: algoHardCount,
        track: ingestTrack,
      });

      setAlgoIngestStatusText('Success! Refreshing labs directory...');
      await Promise.all([fetchProblemsCatalog(), fetchCourseDocuments(), fetchUserStats()]);
      setSidebarRefreshKey((k) => k + 1);

      const updatedDocs = await api.getCourseDocuments(targetCourse, ingestTrack);
      const newlyGenerated = updatedDocs.find((d) => d.title === docTitle)?.problems || [];
      if (labTrackFilter !== 'ALL' && labTrackFilter !== ingestTrack) {
        setLabTrackFilter(ingestTrack);
        safeStorageSet('learning_lab_track_filter', ingestTrack);
      }
      if (newlyGenerated.length > 0) handleSelectProblem(newlyGenerated[0].id, targetCourse);

      setTimeout(() => {
        setIsAlgoIngestModalOpen(false);
        setAlgoIngestFile(null);
        setAlgoIngestStatusText('');
        setIsAlgoIngesting(false);
      }, 700);
    } catch (err: unknown) {
      console.error('Ingestion failed:', err);
      alert(`Ingestion failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setIsAlgoIngesting(false);
      setAlgoIngestStatusText('');
    }
  };

  const stepProblem = (delta: number) => {
    if (trackScopedProblems.length === 0) return;
    const idx = trackScopedProblems.findIndex((p) => p.id === currentProblemId);
    const nextIdx = (idx + delta + trackScopedProblems.length) % trackScopedProblems.length;
    handleSelectProblem(trackScopedProblems[nextIdx].id);
  };

  const handleRandomProblem = () => {
    if (trackScopedProblems.length <= 1) return;
    const others = trackScopedProblems.filter((p) => p.id !== currentProblemId);
    const pick = others[Math.floor(Math.random() * others.length)];
    if (pick) handleSelectProblem(pick.id);
  };

  const handleProblemCreated = (newProblem: ProblemDto) => {
    void fetchProblemsCatalog();
    void fetchUserStats();
    handleSelectProblem(newProblem.id);
  };

  const refreshSubmissions = useCallback(
    async (targetProblemId?: string | unknown) => {
      const probId = typeof targetProblemId === 'string' && targetProblemId ? targetProblemId : currentProblemId;
      if (!probId) return;
      try {
        const list = await api.getSubmissions(probId);
        if (activeEditorRef.current.problemId === probId) {
          setSubmissions(list);
        }
      } catch (err) {
        console.warn('Failed to refresh submissions:', err);
      }
    },
    [currentProblemId, activeEditorRef]
  );

  const handleLanguageChange = (newLang: string) => {
    const targetProbId = currentProblemId;
    const targetProblem = problem;
    if (
      code &&
      targetProbId &&
      targetProblem?.id === targetProbId &&
      hasEditedCurrentRef.current &&
      !isLegacyHardcodedTemplate(code, targetProblem, language) &&
      !isGenericDummyTemplate(code)
    ) {
      writeStoredDraft(getDraftKey(targetProbId, language), code, { synced: false });
      pendingDraftRef.current = { problemId: targetProbId, language, code };
    }
    flushPendingDraft(false);

    hasEditedCurrentRef.current = false;
    syncActiveEditor(targetProbId, newLang);
    setLanguage(newLang);
    if (targetProbId) {
      safeStorageSet(getLangKey(targetProbId), newLang);
      if (!user?.id) safeStorageSet(getLegacyLangKey('', targetProbId), newLang);
    }

    const allowLegacy = !user?.id;
    const localForLang = targetProbId ? readScopedStoredDraft('', userPrefix, allowLegacy, targetProbId, newLang) : null;
    const initial = targetProblem
      ? resolveLatestProblemCode({
          problem: targetProblem,
          languages: SUPPORTED_LANGUAGES,
          explicitLang: newLang,
          localDraftsByLang: { [newLang]: localForLang },
          submissions,
          getStarterTemplate: getAlgoStarterTemplate,
          isInvalidTemplate: isLegacyHardcodedTemplate,
          onPurgeInvalidLocal: (lang) => {
            if (targetProbId) removeDraftKeys('', userPrefix, targetProbId, lang);
          },
        })
      : { language: newLang, code: getAlgoStarterTemplate(null, newLang), source: 'starter' as const };

    setCode(initial.code);
    setEditorSaveStatus('Saved');

    if (targetProbId && targetProblem) {
      api
        .getCodeDraft(targetProbId, newLang)
        .then((cloudDraft) => {
          if (
            activeEditorRef.current.problemId !== targetProbId ||
            activeEditorRef.current.language !== newLang ||
            hasEditedCurrentRef.current
          ) {
            return;
          }
          const reconciled = resolveLatestProblemCode({
            problem: targetProblem,
            languages: SUPPORTED_LANGUAGES,
            explicitLang: newLang,
            localDraftsByLang: { [newLang]: localForLang },
            cloudDraft,
            submissions,
            getStarterTemplate: getAlgoStarterTemplate,
            isInvalidTemplate: isLegacyHardcodedTemplate,
            onPurgeInvalidCloud: (lang) => {
              api.deleteCodeDraft(targetProbId, lang).catch(() => {});
            },
          });
          if (reconciled.code !== initial.code) {
            setCode(reconciled.code);
            setEditorSaveStatus('Saved');
          }
          if (reconciled.source === 'cloud' && cloudDraft) {
            writeStoredDraft(getDraftKey(targetProbId, newLang), reconciled.code, {
              updatedAt: parseTimestampMs(cloudDraft.updatedAt) || Date.now(),
              synced: true,
            });
          }
        })
        .catch(() => {});
    }
  };

  const handleResetToStarter = () => {
    clearPendingDraft(currentProblemId, language);
    hasEditedCurrentRef.current = false;
    setCode(getAlgoStarterTemplate(problem, language));
    setEditorSaveStatus('Reset');
    removeDraftKeys('', userPrefix, currentProblemId, language);
    if (currentProblemId) api.deleteCodeDraft(currentProblemId, language).catch(() => {});
  };

  const handleRestoreSubmissionCode = useCallback(
    (subCode: string, subLang: string) => {
      const targetProbId = currentProblemId;
      hasEditedCurrentRef.current = false;
      syncActiveEditor(targetProbId, subLang);
      setLanguage(subLang);
      setCode(subCode);
      setEditorSaveStatus('Saving...');
      if (targetProbId) {
        writeStoredDraft(getDraftKey(targetProbId, subLang), subCode, { synced: false });
        safeStorageSet(getLangKey(targetProbId), subLang);
        if (userPrefix === 'guest') {
          writeStoredDraft(getLegacyDraftKey('', targetProbId, subLang), subCode, { synced: false });
          safeStorageSet(getLegacyLangKey('', targetProbId), subLang);
        }
        api
          .saveCodeDraft(targetProbId, subLang, subCode)
          .then((saved) => {
            if (saved) markStoredDraftSynced(getDraftKey(saved.problemId, saved.language), saved.code, saved.updatedAt);
            if (activeEditorRef.current.problemId === targetProbId) {
              setEditorSaveStatus(saved ? 'Saved' : 'Saved locally');
            }
          })
          .catch(() => {
            if (activeEditorRef.current.problemId === targetProbId) {
              setEditorSaveStatus('Saved locally');
            }
          });
      }
    },
    [currentProblemId, userPrefix, getDraftKey, getLangKey, syncActiveEditor, activeEditorRef, hasEditedCurrentRef, setEditorSaveStatus]
  );

  const mapExecutionFallbackCases = (errMsg: string) =>
    testCases.map((tc) => ({
      testCaseId: tc.id,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      actualOutput: `Error: ${errMsg}`,
      passed: false,
      runtimeMs: 0,
    }));

  const flushBeforeRun = (targetProbId: string, targetLang: string, targetCode: string) => {
    if (!targetProbId || problem?.id !== targetProbId) return;
    if (
      targetCode &&
      !isLegacyHardcodedTemplate(targetCode, problem, targetLang) &&
      !isGenericDummyTemplate(targetCode)
    ) {
      writeStoredDraft(getDraftKey(targetProbId, targetLang), targetCode, { synced: false });
      safeStorageSet(getLangKey(targetProbId), targetLang);
      if (!user?.id) {
        writeStoredDraft(getLegacyDraftKey('', targetProbId, targetLang), targetCode, { synced: false });
        safeStorageSet(getLegacyLangKey('', targetProbId), targetLang);
      }
      pendingDraftRef.current = { problemId: targetProbId, language: targetLang, code: targetCode };
      flushPendingDraft(false);
    }
  };

  const handleRun = async () => {
    const targetProbId = currentProblemId;
    const targetLang = language;
    const targetCode = code;
    if (!targetProbId) return;
    setExecutionType('run');
    setIsRunning(true);
    setHasRun(true);
    setSubmissionResult(null);
    try {
      flushBeforeRun(targetProbId, targetLang, targetCode);
      const res = await api.runCode(targetProbId, targetLang, targetCode);
      if (activeEditorRef.current.problemId === targetProbId) {
        setSubmissionResult(res);
      }
    } catch (err) {
      if (activeEditorRef.current.problemId === targetProbId) {
        const errMsg = err instanceof Error ? err.message : 'Execution error';
        setSubmissionResult({
          problemId: targetProbId,
          language: targetLang,
          status: 'RUNTIME_ERROR',
          runtimeMs: 0,
          passedTestCases: 0,
          totalTestCases: testCases.length || 1,
          testCaseResults: mapExecutionFallbackCases(errMsg),
        });
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async () => {
    const targetProbId = currentProblemId;
    const targetLang = language;
    const targetCode = code;
    if (!targetProbId) return;
    setExecutionType('submit');
    setIsRunning(true);
    setHasRun(true);
    setSubmissionResult(null);
    try {
      flushBeforeRun(targetProbId, targetLang, targetCode);
      const res = await api.submitCode(targetProbId, targetLang, targetCode);
      if (activeEditorRef.current.problemId === targetProbId) {
        setSubmissionResult(res);
        setLeftTab('submissions');
      }
      await Promise.all([refreshSubmissions(targetProbId), fetchUserStats()]);
    } catch (err) {
      if (activeEditorRef.current.problemId === targetProbId) {
        const errMsg = err instanceof Error ? err.message : 'Submission failed';
        setSubmissionResult({
          submissionId: 'sub_' + Date.now(),
          problemId: targetProbId,
          language: targetLang,
          status: 'RUNTIME_ERROR',
          runtimeMs: 0,
          memoryMb: 0,
          beatsRuntimePercentile: 0,
          beatsMemoryPercentile: 0,
          passedTestCases: 0,
          totalTestCases: testCases.length || 1,
          submittedAt: new Date().toISOString(),
          testCaseResults: mapExecutionFallbackCases(errMsg),
        });
        setHasRun(true);
        setLeftTab('submissions');
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleConfirmRegenerateTestCases = useCallback(async () => {
    if (!problem?.id) return;
    setIsRegeneratingTestCases(true);
    try {
      const freshCases = await api.regenerateProblemTestCases(problem.id);
      setTestCases(freshCases);
      setSubmissionResult(null);
      setHasRun(false);
      setRegenerateToast(`Successfully regenerated and verified ${freshCases.length} test cases!`);
      setTimeout(() => setRegenerateToast(null), 4000);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to regenerate test cases');
    } finally {
      setIsRegeneratingTestCases(false);
    }
  }, [problem?.id]);

  if (viewMode === 'home') {
    return (
      <CourseraHomePage
        onSelectCourse={async (courseId) => {
          handleSelectCourse(courseId);
          handleViewModeChange('workspace');
          await Promise.all([fetchCourses(), fetchUserStats()]);
          setSidebarRefreshKey((k) => k + 1);
        }}
        userStats={userStats}
        onCoursesChanged={fetchCourses}
        onRefreshStats={() => {
          void fetchUserStats();
          void fetchProblemsCatalog();
        }}
      />
    );
  }

  const ingestMeta = getLabTrackMeta(ingestTrack);
  const HostedWorkspace = HOSTED_TRACK_WORKSPACES[selectedTrack];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw', backgroundColor: '#F5F7FA', color: '#1E293B', overflow: 'hidden', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" }}>
      <LeetCodeNavbar
        onRun={handleRun}
        onSubmit={handleSubmit}
        isRunning={isRunning}
        executionType={executionType}
        onOpenMindsEye={() => {
          if (problem) void mindsEye.openMindsEye(problem);
        }}
        onOpenProblemCatalog={() => setIsCatalogOpen(true)}
        onPrevProblem={() => stepProblem(-1)}
        onNextProblem={() => stepProblem(1)}
        onRandomProblem={handleRandomProblem}
        onBackToHome={() => handleViewModeChange('home')}
        currentProblemTitle={selectedCatalogItem?.title || problem?.title}
        userStats={userStats}
        isCurrentProblemSolved={solvedSet.has(currentProblemId)}
        hasActiveEditor={Boolean(problem && selectedCatalogItem && selectedTrack === 'ALGORITHMS')}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={handleToggleSidebar}
      />

      <div style={{ flex: 1, minHeight: 0, height: 'calc(100vh - 52px)', display: 'flex', backgroundColor: '#F7F6F5', overflow: 'hidden' }}>
        <TrackSidebar
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
          trackTitle="Engineering Labs"
          trackSubtitle={
            labTrackFilter === 'ALL'
              ? 'All ingested PDFs & labs across DSA, Systems, Database, SysDesign & SDK.'
              : getLabTrackMeta(labTrackFilter).description
          }
          trackIcon={<Sparkles size={15} color="#000000" />}
          trackBadge={labTrackFilter === 'ALL' ? 'Unified' : getLabTrackMeta(labTrackFilter).badge}
          solvedCount={solvedTrackCount}
          totalCount={trackScopedProblems.length}
          showProgressBar={true}
          ingestButtonText="+ Ingest PDF / Spec"
          onIngestClick={() => openIngestModal()}
          documents={courseDocuments.map((doc) => ({
            id: doc.id,
            title: doc.title,
            filename: doc.filename,
            problemCount: doc.problems?.length || doc.problemIds?.length || docProblemCounts.get(doc.id) || 0,
          }))}
          onReadDocument={(doc) => {
            const found = courseDocuments.find((d) => d.id === doc.id);
            if (found) setReadingDoc(found);
          }}
          onDownloadDocument={(doc) => {
            if (activeCourseIdRef.current) window.open(api.getDocumentFileUrl(activeCourseIdRef.current, doc.id, true), '_blank');
          }}
          onDeleteDocument={(docId, docTitle) => setDeleteDocModal({ isOpen: true, docId, docTitle })}
          searchQuery={algoSearchQuery}
          onSearchChange={setAlgoSearchQuery}
          searchPlaceholder="Search labs across all tracks..."
          trackFilter={{
            options: [
              { id: 'ALL', label: 'All', count: problemsList.length },
              ...LAB_TRACK_OPTIONS.map((t) => ({
                id: t.id,
                label: t.shortLabel,
                count: trackCounts[t.id],
              })),
            ],
            selected: labTrackFilter,
            onSelect: (id) => handleSelectLabTrackFilter(id as 'ALL' | LabTrackId),
          }}
          categories={labCategories}
          selectedCategory={algoSelectedCategory}
          onSelectCategory={setAlgoSelectedCategory}
          selectedTagFilter={tags.selectedTagFilter}
          onSelectTagFilter={tags.setSelectedTagFilter}
          availableTags={tags.availableTags}
          items={filteredSidebarProblems.map((p) => ({
            id: p.id,
            title: p.title,
            category: p.category,
            difficulty: p.difficulty,
            metaBadge: labTrackFilter === 'ALL' ? getLabTrackMeta(p.track).badge : undefined,
            isSolved: solvedSet.has(p.id),
            tags: tags.getTagsForProblem(p.id),
            documentId: p.documentId,
          }))}
          selectedItemId={currentProblemId}
          onSelectItem={handleSelectProblem}
          isLoading={isLoadingProblems}
          loadingMessage="Loading Engineering Labs..."
          emptyMessage={
            trackScopedProblems.length === 0
              ? 'No labs in this filter yet. Ingest a PDF or spec above and select a Lab Type.'
              : 'No labs match your filter.'
          }
          headerSlot={
            courses.length > 0 ? (
              <div style={{ padding: '8px 12px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                <GraduationCap size={14} color="#6B6966" style={{ flexShrink: 0 }} />
                <select
                  value={selectedCourseId || activeCourse?.id || ''}
                  onChange={(e) => handleSelectCourse(e.target.value)}
                  style={{ flex: 1, fontSize: '11px', fontWeight: 600, color: '#191919', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '4px 6px', backgroundColor: '#F7F6F5', outline: 'none', cursor: 'pointer', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id} style={{ backgroundColor: '#FFFFFF', color: '#191919' }}>
                      {c.title}
                    </option>
                  ))}
                </select>
                {activeCourse && (
                  <button
                    type="button"
                    onClick={() => setEditingCourse(activeCourse)}
                    title={`Edit course (${activeCourse.platform || 'BuildStackLab'})`}
                    aria-label={`Edit ${activeCourse.title}`}
                    className="track-course-edit-btn"
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </div>
            ) : null
          }
        />

        {isLoadingProblems || (selectedTrack === 'ALGORITHMS' && Boolean(selectedCatalogItem) && isLoading && !problem) ? (
          <div className="track-empty-state">
            <Loader2 size={24} className="animate-spin" color="#000000" />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading Engineering Labs...</span>
          </div>
        ) : !selectedCatalogItem ? (
          <div className="track-empty-state">
            <Code2 size={36} color="#CBD5E1" />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>
              {labTrackFilter === 'ALL'
                ? 'No Engineering Labs in This Course Yet'
                : `No ${getLabTrackMeta(labTrackFilter).shortLabel} Labs in This Course Yet`}
            </div>
            <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '400px', margin: 0 }}>
              Upload a PDF, RFC, design doc, or OpenAPI spec and choose your Lab Type (DSA, Systems, Database, System Design, or SDK).
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" onClick={() => openIngestModal()} className="bsl-btn bsl-btn-primary" style={{ padding: '8px 16px', fontSize: '12px' }}>
                <Sparkles size={14} />
                <span>Ingest PDF / Spec</span>
              </button>
              {selectedCourseId !== 'course_sdk_engineering' && courses.some((c) => c.id === 'course_sdk_engineering') && (
                <button
                  type="button"
                  onClick={() => handleSelectCourse('course_sdk_engineering')}
                  className="bsl-btn bsl-btn-secondary"
                  style={{ padding: '8px 14px', fontSize: '12px' }}
                >
                  <span>Open Built-in SDK Curriculum</span>
                </button>
              )}
            </div>
          </div>
        ) : HostedWorkspace ? (
          <HostedWorkspace
            key={`hosted_${selectedTrack}_${selectedCourseId}`}
            hideSidebar
            externalSelectedItemId={selectedCatalogItem.id}
            externalProblems={problemsList}
            courseId={selectedCourseId}
            courseTitle={activeCourse?.title}
            coursePlatform={activeCourse?.platform}
            onRefreshUserStats={fetchUserStats}
            onProblemCountChange={() => void fetchProblemsCatalog()}
            onSelectStarterCourse={handleSelectCourse}
            userStats={userStats}
          />
        ) : problem ? (
          <div className="track-workspace-main">
            <ResizableSplitPane
              direction="horizontal"
              defaultRatio={46}
              storageKey="split_algo_main"
              firstPane={
                <div className="track-panel-card">
                  <ProblemDescription
                    problem={problem}
                    isLoading={isLoading}
                    submissions={submissions}
                    testCases={testCases}
                    userStats={userStats}
                    onRefreshSubmissions={refreshSubmissions}
                    onOpenMindsEye={() => void mindsEye.openMindsEye(problem)}
                    activeTab={leftTab}
                    onTabChange={setLeftTab}
                    onRestoreCode={handleRestoreSubmissionCode}
                    onSelectProblem={handleSelectProblem}
                    onRegenerateTestCases={() => problem?.id && setIsRegenerateModalOpen(true)}
                    isRegeneratingTestCases={isRegeneratingTestCases}
                    appliedTags={tags.getTagsForProblem(problem?.id)}
                    availableTags={tags.availableTags}
                    systemTags={tags.systemTags}
                    onToggleTag={problem?.id ? (tag) => tags.toggleTag(problem.id, tag) : undefined}
                    onAddTag={problem?.id ? (tag) => tags.setProblemTag(problem.id, tag, true) : undefined}
                    onDeleteTagGlobally={tags.deleteTagGlobally}
                  />
                </div>
              }
              secondPane={
                <ResizableSplitPane
                  direction="vertical"
                  defaultRatio={64}
                  storageKey="split_algo_editor"
                  firstPane={
                    <div className="track-panel-card">
                      <LeetCodeEditor
                        key={problem?.id || currentProblemId}
                        code={code}
                        setCode={handleCodeChange}
                        language={language}
                        setLanguage={handleLanguageChange}
                        onResetToStarter={handleResetToStarter}
                        saveStatus={isLoading && problem?.id !== currentProblemId ? 'Loading...' : editorSaveStatus}
                        problemTitle={problem?.title}
                        readOnly={isLoading && problem?.id !== currentProblemId}
                      />
                    </div>
                  }
                  secondPane={
                    <div className="track-panel-card">
                      <TestcaseConsole
                        onRun={handleRun}
                        onSubmit={handleSubmit}
                        hasRun={hasRun}
                        isRunning={isRunning}
                        executionType={executionType}
                        submissionResult={submissionResult}
                        testCases={testCases}
                        onRegenerateTestCases={() => problem?.id && setIsRegenerateModalOpen(true)}
                        isRegeneratingTestCases={isRegeneratingTestCases}
                      />
                    </div>
                  }
                />
              }
            />
          </div>
        ) : null}
      </div>

      <ProblemCatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        problems={problemsList}
        currentProblemId={currentProblemId}
        userStats={userStats}
        onSelectProblem={handleSelectProblem}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onOpenMindsEye={(p) => void mindsEye.openMindsEye(p)}
      />

      <CreateProblemModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onProblemCreated={handleProblemCreated}
      />

      <DocumentIngestModal
        isOpen={isAlgoIngestModalOpen}
        onClose={() => setIsAlgoIngestModalOpen(false)}
        title="Ingest Literature / Spec into Labs"
        subtitle="Select your target Lab Type and upload a PDF, spec, or technical guide"
        icon={<Sparkles size={16} color="#000000" />}
        dropzoneLabel="Upload Paper, RFC, OpenAPI Spec, or Guide"
        dropzoneTitle="Click to select a PDF, Markdown, YAML, JSON, or TXT file"
        dropzoneHint={ingestMeta.defaultSubtitle}
        accept={ingestMeta.accept}
        acceptedExtensions={ingestMeta.extensions}
        readySubtitle="Click to replace"
        difficultyLabel="Lab Difficulty Distribution"
        loadingFallbackText={`Synthesizing ${ingestMeta.shortLabel} labs from your document...`}
        submitLabel={`Generate ${ingestMeta.shortLabel} Labs`}
        submittingLabel="Synthesizing..."
        documents={courseDocuments}
        documentsHeading="Ingested Literature & Specs in this Course"
        docCountUnit="labs"
        onDeleteDocument={(docId, docTitle) => setDeleteDocModal({ isOpen: true, docId, docTitle })}
        ingestFile={algoIngestFile}
        setIngestFile={setAlgoIngestFile}
        easyCount={algoEasyCount}
        setEasyCount={setAlgoEasyCount}
        mediumCount={algoMediumCount}
        setMediumCount={setAlgoMediumCount}
        hardCount={algoHardCount}
        setHardCount={setAlgoHardCount}
        isIngesting={isAlgoIngesting}
        ingestStatusText={algoIngestStatusText}
        fileInputRef={algoFileInputRef}
        extraFields={
          <div>
            <label htmlFor="ingest-lab-type-select" className="bsl-label">
              Lab Type
            </label>
            <select
              id="ingest-lab-type-select"
              value={ingestTrack}
              onChange={(e) => setIngestTrack(e.target.value as LabTrackId)}
              disabled={isAlgoIngesting}
              className="bsl-input"
              style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px', fontWeight: 600, backgroundColor: '#FFFFFF' }}
            >
              {LAB_TRACK_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p style={{ margin: '5px 0 0 0', fontSize: '11px', color: '#6B6966', lineHeight: 1.4 }}>
              {ingestMeta.description}
            </p>
          </div>
        }
        onSubmit={handleStartUnifiedIngestion}
      />

      {readingDoc && (
        <PdfReaderModal
          isOpen={true}
          document={readingDoc}
          courseTitle={activeCourse?.title || 'Engineering Labs'}
          coursePlatform={activeCourse?.platform || 'BuildStackLab'}
          onClose={() => setReadingDoc(null)}
        />
      )}

      {mindsEye.mindsEyeLaunch && mindsEye.mindsEyePayload && (
        <MindsEyeModal
          isOpen={true}
          onClose={mindsEye.closeMindsEye}
          selectedContent={mindsEye.mindsEyeLaunch.problem.title}
          contextText={mindsEye.mindsEyePayload.contextText}
          documentTitle={mindsEye.mindsEyeLaunch.problem.title}
          documentText={mindsEye.mindsEyePayload.documentText}
          onOpenCodeEditor={(snippet) => {
            if (snippet?.trim()) handleCodeChange(snippet);
          }}
        />
      )}

      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={() => setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' })}
        onConfirm={handleConfirmDeleteDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName="Engineering Labs"
      />

      <ConfirmDialog
        isOpen={isRegenerateModalOpen}
        onClose={() => setIsRegenerateModalOpen(false)}
        onConfirm={handleConfirmRegenerateTestCases}
        title="Regenerate Testcases?"
        icon={<RotateCcw size={18} />}
        iconTone="neutral"
        message={
          <>
            Groq AI will re-evaluate <strong style={{ color: '#191919' }}>"{problem?.title}"</strong>, strictly verify function parameter names, simulate canonical logic, and generate fresh, 100% verified sample and hidden test cases.
          </>
        }
        warningText="Existing test cases for this problem will be cleanly replaced in the database and console."
        warningTone="warning"
        confirmLabel="Regenerate Testcases"
        confirmingLabel="Regenerating..."
        confirmIcon={<RotateCcw size={12} />}
        confirmTone="primary"
      />

      <CourseFormModal
        isOpen={Boolean(editingCourse)}
        onClose={() => setEditingCourse(null)}
        initialCourse={editingCourse}
        onSubmit={async (data) => {
          if (!editingCourse) return;
          const updated = await api.updateCourse(editingCourse.id, data);
          setCourses((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
        }}
      />

      {regenerateToast && (
        <div style={{ position: 'fixed', top: '56px', left: '50%', transform: 'translateX(-50%)', padding: '7px 16px', borderRadius: '20px', backgroundColor: '#191919', color: '#FFFFFF', fontSize: '12px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 6px 16px rgba(0,0,0,0.2)', zIndex: 100030 }}>
          <CheckCircle2 size={14} color="#4ADE80" />
          <span>{regenerateToast}</span>
        </div>
      )}
    </div>
  );
};

export default LeetCodeLayout;
