import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import api, {
  ProblemDto,
  TestCaseDto,
  SubmissionRecordDto,
  CodeDraftDto,
  UserDto,
} from '../services/api';
import { safeStorageSet } from '../utils/safeStorage';
import {
  readSelectedCourseId,
  readTrackLastProblemId,
  resolveSelectionFromItems,
} from '../utils/courseSelection';
import { useCourseScopedSelection } from './useCourseScopedSelection';
import { useCloudDraftFlush } from './useCodeDraftPersistence';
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
import { normalizeProblemTrack } from '../utils/labTracks';

const LEGACY_STUB_KEYS = ['twoSum', 'addTwoNumbers', 'lengthOfLongestSubstring', 'findMedianSortedArrays'];
const SUPPORTED_LANGUAGES = Object.keys(LEETCODE_LANGUAGES);

interface LoadedProblemState {
  problemId: string;
  problem: ProblemDto | null;
  testCases: TestCaseDto[];
  submissions: SubmissionRecordDto[];
  failed: boolean;
}

interface UseAlgoProblemSessionOptions {
  user: UserDto | null;
  userPrefix: string;
  activeCourseId: string;
  activeCourseIdRef: React.MutableRefObject<string>;
  problemsList: ProblemDto[];
  trackScopedProblems: ProblemDto[];
  isLoadingProblems: boolean;
}

/**
 * Coordinates problem selection, multi-source draft resolution, and code editor state.
 */
export function useAlgoProblemSession({
  user,
  userPrefix,
  activeCourseId,
  activeCourseIdRef,
  problemsList,
  trackScopedProblems,
  isLoadingProblems,
}: UseAlgoProblemSessionOptions) {
  const {
    selectedId: currentProblemId,
    selectId: selectProblemId,
    clearSelectionInMemory,
  } = useCourseScopedSelection('algorithms', userPrefix, activeCourseId);

  const [loadedData, setLoadedData] = useState<LoadedProblemState | null>(null);
  const [language, setLanguage] = useState<string>('Java');
  const languageRef = useRef<string>(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const [code, setCode] = useState<string>('');
  const [leftTab, setLeftTab] = useState<
    'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions'
  >('description');

  const loadRequestIdRef = useRef<number>(0);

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

  const loadProblemData = useCallback(
    async (problemId: string, explicitLang?: string) => {
      const requestId = ++loadRequestIdRef.current;
      hasEditedCurrentRef.current = false;

      if (!problemId) {
        setLoadedData(null);
        setCode('');
        return;
      }

      try {
        const [probResult, tcResult, subResult, draftResult] = await Promise.allSettled([
          api.getProblem(problemId),
          api.getTestCases(problemId),
          api.getSubmissions(problemId),
          api.getCodeDraft(problemId, explicitLang),
        ]);

        if (requestId !== loadRequestIdRef.current) return;

        if (probResult.status !== 'fulfilled') {
          setLoadedData({ problemId, problem: null, testCases: [], submissions: [], failed: true });
          setCode('');
          return;
        }

        const fetched = probResult.value;
        const expectedCourseId = activeCourseIdRef.current;
        if (expectedCourseId && fetched.courseId && fetched.courseId !== expectedCourseId) {
          setLoadedData({ problemId, problem: null, testCases: [], submissions: [], failed: false });
          setCode('');
          return;
        }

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

        setLoadedData({
          problemId,
          problem: p,
          testCases: tcResult.status === 'fulfilled' ? tcResult.value : [],
          submissions: userSubs,
          failed: false,
        });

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
        if (requestId === loadRequestIdRef.current) {
          setLoadedData({ problemId, problem: null, testCases: [], submissions: [], failed: true });
        }
      }
    },
    [userPrefix, activeCourseIdRef, getDraftKey, getLangKey, selectProblemId, syncActiveEditor, hasEditedCurrentRef, setEditorSaveStatus]
  );

  // One-time cleanup of legacy stub localStorage entries + initial problem fetch on mount
  useEffect(() => {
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

    const initialCourseId = readSelectedCourseId(userPrefix);
    const initialProbId = readTrackLastProblemId('algorithms', userPrefix, initialCourseId);
    if (initialCourseId && initialProbId) {
      Promise.resolve().then(() => void loadProblemData(initialProbId));
    }
  }, [userPrefix, loadProblemData]);

  const problem = loadedData?.problemId === currentProblemId ? loadedData.problem : null;
  const testCases = useMemo(
    () => (loadedData?.problemId === currentProblemId ? loadedData.testCases : []),
    [loadedData, currentProblemId]
  );
  const submissions = useMemo(
    () => (loadedData?.problemId === currentProblemId ? loadedData.submissions : []),
    [loadedData, currentProblemId]
  );
  const selectedItem = problemsList.find((p) => p.id === currentProblemId);
  const selectedTrack = normalizeProblemTrack(selectedItem?.track);
  const isLoading = Boolean(
    currentProblemId &&
      selectedTrack === 'ALGORITHMS' &&
      loadedData?.problemId !== currentProblemId
  );

  const setTestCases = useCallback(
    (cases: TestCaseDto[]) => {
      setLoadedData((prev) => (prev ? { ...prev, testCases: cases } : prev));
    },
    []
  );

  const setSubmissions = useCallback(
    (subs: SubmissionRecordDto[]) => {
      setLoadedData((prev) => (prev ? { ...prev, submissions: subs } : prev));
    },
    []
  );

  const writeLocalDraft = useCallback(
    (probId: string, lang: string, codeText: string) => {
      writeStoredDraft(getDraftKey(probId, lang), codeText, { synced: false });
      safeStorageSet(getLangKey(probId), lang);
      if (userPrefix === 'guest') {
        writeStoredDraft(getLegacyDraftKey('', probId, lang), codeText, { synced: false });
        safeStorageSet(getLegacyLangKey('', probId), lang);
      }
    },
    [userPrefix, getDraftKey, getLangKey]
  );

  const persistCurrentDraftIfEdited = useCallback(
    (probId: string, lang: string, codeText: string, prob: ProblemDto | null) => {
      if (
        codeText &&
        probId &&
        prob?.id === probId &&
        hasEditedCurrentRef.current &&
        !isLegacyHardcodedTemplate(codeText, prob, lang) &&
        !isGenericDummyTemplate(codeText)
      ) {
        writeLocalDraft(probId, lang, codeText);
      }
    },
    [writeLocalDraft, hasEditedCurrentRef]
  );

  const handleSelectProblem = useCallback(
    (id: string, overrideCourseId?: string) => {
      const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
      if (!id) {
        flushPendingDraft(false);
        loadRequestIdRef.current++;
        hasEditedCurrentRef.current = false;
        selectProblemId('', targetCourse);
        setLoadedData(null);
        setCode('');
        return;
      }
      if (id === currentProblemId && (problem?.id === id || isLoading)) {
        return;
      }
      persistCurrentDraftIfEdited(currentProblemId, language, code, problem);
      flushPendingDraft(false);
      selectProblemId(id, targetCourse);
      const targetItem = problemsList.find((p) => p.id === id);
      if (!targetItem || normalizeProblemTrack(targetItem.track) === 'ALGORITHMS') {
        void loadProblemData(id);
      }
    },
    [
      activeCourseIdRef,
      flushPendingDraft,
      hasEditedCurrentRef,
      selectProblemId,
      currentProblemId,
      problem,
      isLoading,
      persistCurrentDraftIfEdited,
      language,
      code,
      problemsList,
      loadProblemData,
    ]
  );

  const resetSessionOnCourseChange = useCallback(() => {
    flushPendingDraft(false);
    loadRequestIdRef.current++;
    hasEditedCurrentRef.current = false;
    clearSelectionInMemory();
    setLoadedData(null);
    setCode('');
  }, [flushPendingDraft, hasEditedCurrentRef, clearSelectionInMemory]);

  const handleSelectRef = useRef(handleSelectProblem);
  const problemRef = useRef(problem);
  const isLoadingRef = useRef(isLoading);
  const failedForIdRef = useRef(false);
  useEffect(() => {
    handleSelectRef.current = handleSelectProblem;
    problemRef.current = problem;
    isLoadingRef.current = isLoading;
    failedForIdRef.current = Boolean(loadedData?.failed && loadedData.problemId === currentProblemId);
  });

  // Auto-select valid lab when catalog loads or track filter changes
  useEffect(() => {
    if (isLoadingProblems) return;
    if (trackScopedProblems.length === 0) {
      if (currentProblemId) {
        Promise.resolve().then(() => handleSelectRef.current(''));
      }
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
          handleSelectRef.current(wbMatch?.id || resolvedId);
        })
        .catch(() => {
          if (!cancelled) handleSelectRef.current(resolvedId);
        });
    } else if (
      resolvedId !== currentProblemId ||
      (resolvedIsAlgo && !problemRef.current && !isLoadingRef.current && !failedForIdRef.current)
    ) {
      Promise.resolve().then(() => {
        if (!cancelled) handleSelectRef.current(resolvedId);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [trackScopedProblems, isLoadingProblems, currentProblemId, activeCourseId, userPrefix]);

  const handleCodeChange = useCallback(
    (newCode: string) => {
      if (!currentProblemId || problem?.id !== currentProblemId) return;
      hasEditedCurrentRef.current = true;
      setCode(newCode);
      setEditorSaveStatus('Saving...');
      writeLocalDraft(currentProblemId, language, newCode);
      scheduleDraftSave(currentProblemId, language, newCode);
    },
    [currentProblemId, problem?.id, hasEditedCurrentRef, setEditorSaveStatus, writeLocalDraft, language, scheduleDraftSave]
  );

  const handleLanguageChange = useCallback(
    (newLang: string) => {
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
    },
    [
      currentProblemId,
      problem,
      code,
      hasEditedCurrentRef,
      language,
      getDraftKey,
      pendingDraftRef,
      flushPendingDraft,
      syncActiveEditor,
      getLangKey,
      user?.id,
      userPrefix,
      submissions,
      setEditorSaveStatus,
      activeEditorRef,
    ]
  );

  const handleResetToStarter = useCallback(() => {
    clearPendingDraft(currentProblemId, language);
    hasEditedCurrentRef.current = false;
    setCode(getAlgoStarterTemplate(problem, language));
    setEditorSaveStatus('Reset');
    removeDraftKeys('', userPrefix, currentProblemId, language);
    if (currentProblemId) api.deleteCodeDraft(currentProblemId, language).catch(() => {});
  }, [clearPendingDraft, currentProblemId, language, hasEditedCurrentRef, problem, setEditorSaveStatus, userPrefix]);

  const handleRestoreSubmissionCode = useCallback(
    (subCode: string, subLang: string) => {
      const targetProbId = currentProblemId;
      hasEditedCurrentRef.current = false;
      syncActiveEditor(targetProbId, subLang);
      setLanguage(subLang);
      setCode(subCode);
      setEditorSaveStatus('Saving...');
      if (targetProbId) {
        writeLocalDraft(targetProbId, subLang, subCode);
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
    [currentProblemId, getDraftKey, writeLocalDraft, syncActiveEditor, activeEditorRef, hasEditedCurrentRef, setEditorSaveStatus]
  );

  const flushBeforeRun = useCallback(
    (targetProbId: string, targetLang: string, targetCode: string) => {
      if (!targetProbId || problem?.id !== targetProbId) return;
      if (
        targetCode &&
        !isLegacyHardcodedTemplate(targetCode, problem, targetLang) &&
        !isGenericDummyTemplate(targetCode)
      ) {
        writeLocalDraft(targetProbId, targetLang, targetCode);
        pendingDraftRef.current = { problemId: targetProbId, language: targetLang, code: targetCode };
        flushPendingDraft(false);
      }
    },
    [problem, writeLocalDraft, pendingDraftRef, flushPendingDraft]
  );

  return {
    currentProblemId,
    problem,
    testCases,
    setTestCases,
    submissions,
    setSubmissions,
    isLoading,
    language,
    code,
    leftTab,
    setLeftTab,
    editorSaveStatus,
    activeEditorRef,
    flushPendingDraft,
    flushBeforeRun,
    handleSelectProblem,
    resetSessionOnCourseChange,
    handleCodeChange,
    handleLanguageChange,
    handleResetToStarter,
    handleRestoreSubmissionCode,
  };
}
