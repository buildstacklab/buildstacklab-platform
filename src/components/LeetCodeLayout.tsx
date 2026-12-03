import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import LeetCodeNavbar from './Navbar/LeetCodeNavbar';
import ProblemDescription from './ProblemDescription/ProblemDescription';
import LeetCodeEditor, { LEETCODE_LANGUAGES } from './CodeEditor/LeetCodeEditor';
import TestcaseConsole from './TestcaseConsole/TestcaseConsole';
import ProblemCatalogModal from './ProblemCatalog/ProblemCatalogModal';
import CreateProblemModal from './ProblemCatalog/CreateProblemModal';
import TrackSidebar from './Sidebar/TrackSidebar';
import PdfReaderModal from './PdfReader/PdfReaderModal';
import { MindsEyeModal } from './PdfReader/MindsEyeModal';
import DeleteDocumentModal from './Modal/DeleteDocumentModal';
import { DifficultyMixSelector } from './Common/DifficultyMixSelector';
import CourseraHomePage from './Home/CourseraHomePage';
import EngineeringTrackBar, { EngineeringTrack } from './Navbar/EngineeringTrackBar';
import SystemsInternalsWorkspace from './Tracks/SystemsInternalsWorkspace';
import DatabaseEnginesWorkspace from './Tracks/DatabaseEnginesWorkspace';
import SystemDesignWorkspace from './Tracks/SystemDesignWorkspace';
import {
  Code2,
  GraduationCap,
  Sparkles,
  UploadCloud,
  X,
  Loader2,
  FileText,
  CheckCircle2,
  RotateCcw,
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
  ProblemGenerationOptions,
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

function formatMindsEyeProblemContext(targetProblem: ProblemDto, cases: TestCaseDto[]) {
  const constraintsText = Array.isArray(targetProblem.constraints)
    ? targetProblem.constraints.filter(Boolean).join('\n')
    : String(targetProblem.constraints || '');
  const safeConstraints = constraintsText.trim() || 'Standard algorithmic constraints apply.';

  const matchingCases = cases.filter((tc) => !tc.problemId || tc.problemId === targetProblem.id);
  const sampleOnly = matchingCases.filter((tc) => tc.sample || tc.isSample);
  const pickedCases = (sampleOnly.length > 0 ? sampleOnly : matchingCases).slice(0, 3);
  const examplesBlock = pickedCases
    .map((tc, idx) => {
      const lines = [
        `Example ${idx + 1}:`,
        `Input: ${tc.input}`,
        `Expected Output: ${tc.expectedOutput}`,
      ];
      if (tc.explanation && tc.explanation.trim()) {
        lines.push(`Explanation: ${tc.explanation.trim()}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');

  const tagsText = (targetProblem.tags || []).join(', ') || 'Algorithms';
  const examplesSection = examplesBlock ? `\n\nSample Examples:\n${examplesBlock}` : '';

  return {
    contextText: `Problem: ${targetProblem.title}\nDifficulty: ${targetProblem.difficulty || 'Medium'}\n\nDescription:\n${targetProblem.description || ''}${examplesSection}\n\nConstraints:\n${safeConstraints}\n\nTags:\n${tagsText}`,
    documentText: `# ${targetProblem.title}\n\n${targetProblem.description || ''}${examplesBlock ? `\n\n## Sample Examples\n${examplesBlock}` : ''}\n\n## Constraints\n${safeConstraints}`,
  };
}

// Stale / mismatched template detector that prevents cross-problem code leakage without ever wiping real user code
const isLegacyHardcodedTemplate = (codeStr: string | null | undefined, prob?: ProblemDto | null, lang?: string): boolean => {
  if (!codeStr || !codeStr.trim()) return false;
  if (!prob) return false;

  const probSlug = (prob.slug || '').toLowerCase();
  const probTitle = (prob.title || '').toLowerCase();
  const templates = prob.starterTemplates || {};
  const probContextText = `${probSlug} ${probTitle} ${(prob.description || '').toLowerCase()} ${JSON.stringify(templates).toLowerCase()}`;

  // 1. Check legacy hardcoded signatures from old static seed problems
  const legacySignatures = [
    { pattern: /\btwoSum\b/, matchKey: 'two-sum', altKey: 'two sum' },
    { pattern: /\baddTwoNumbers\b/, matchKey: 'add-two-numbers', altKey: 'add two numbers' },
    { pattern: /\bListNode\b/, matchKey: 'listnode', altKey: 'linked list' },
    { pattern: /\blengthOfLongestSubstring\b/, matchKey: 'longest-substring', altKey: 'longest substring' },
    { pattern: /\bfindMedianSortedArrays\b/, matchKey: 'median-of-two-sorted-arrays', altKey: 'median of two sorted' },
  ];

  for (const sig of legacySignatures) {
    if (sig.pattern.test(codeStr)) {
      const isExpectedForProblem =
        probContextText.includes(sig.matchKey) ||
        probContextText.includes(sig.altKey);
      if (!isExpectedForProblem) {
        return true;
      }
    }
  }

  // 2. Generic dummy parameterless solve() template leaking into parameterized problems
  if ((/\bint\s+solve\s*\(\s*\)/.test(codeStr) || /\bfunction\s+solve\s*\(\s*\)/.test(codeStr)) &&
      (codeStr.includes('Write your solution here') || codeStr.includes('return 0;'))) {
    const refTmpl = templates['Java'] || templates['JavaScript'] || templates['TypeScript'] || templates['Python3'] || '';
    if (refTmpl && !/\b(solve|function)\s*\(\s*\)/.test(refTmpl)) {
      return true;
    }
  }

  // 3. Detect cross-problem starter template mismatch ONLY when the code is an untouched empty starter stub
  const targetLang = lang || 'Java';
  const expectedTmpl = templates[targetLang];

  if (expectedTmpl) {
    if (targetLang === 'Java' || targetLang === 'C++') {
      const cleanBody = codeStr
        .replace(/#include\s*<[^>]+>/g, '')
        .replace(/using\s+namespace\s+\w+\s*;/g, '')
        .replace(/class\s+\w+[\s\S]*?\{/, '')
        .replace(/(?:public:|private:|protected:)/g, '')
        .replace(/(?:public\s+|private\s+|protected\s+)?(?:static\s+)?[\w<>\[\],\s]+\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*\{/, '')
        .replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, '')
        .replace(/return0;|returnfalse;|returntrue;|returnnull;|return"";|return\{\};|return\[\];|return;/g, '')
        .replace(/\}|;/g, '');

      if (cleanBody.length === 0) {
        const expectedJavaMatch = expectedTmpl.match(/(?:public\s+)?(?:static\s+)?[\w<>\[\]]+\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
        const codeJavaMatch = codeStr.match(/(?:public\s+)?(?:static\s+)?[\w<>\[\]]+\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);

        if (expectedJavaMatch && codeJavaMatch) {
          const expParams = expectedJavaMatch[2].trim().split(/\s*,\s*/).filter(Boolean);
          const codeParams = codeJavaMatch[2].trim().split(/\s*,\s*/).filter(Boolean);
          if (expParams.length !== codeParams.length || expectedJavaMatch[1] !== codeJavaMatch[1]) {
            return true;
          }
        }
      }
    } else if (targetLang === 'Python3') {
      const cleanPyBody = codeStr
        .replace(/class\s+\w+.*?:/g, '')
        .replace(/def\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*(?:->[^:]+)?:/g, '')
        .replace(/#.*/g, '')
        .replace(/\s+/g, '')
        .replace(/pass|return0|returnNone|returnFalse|returnTrue|return\[\]|return\{\}|return""|return''/g, '');

      if (cleanPyBody.length === 0) {
        const expectedPyMatch = expectedTmpl.match(/def\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
        const codePyMatch = codeStr.match(/def\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
        if (expectedPyMatch && codePyMatch) {
          const expParams = expectedPyMatch[2].replace(/\bself\s*,?\s*/, '').trim().split(/\s*,\s*/).filter(Boolean);
          const codeParams = codePyMatch[2].replace(/\bself\s*,?\s*/, '').trim().split(/\s*,\s*/).filter(Boolean);
          if (expParams.length !== codeParams.length || expectedPyMatch[1] !== codePyMatch[1]) {
            return true;
          }
        }
      }
    }
  }

  return false;
};

const isGenericDummyTemplate = (codeStr: string | null | undefined): boolean => {
  if (!codeStr || !codeStr.trim()) return false;
  return (
    (/\bint\s+solve\s*\(\s*\)/.test(codeStr) || /\bfunction\s+solve\s*\(\s*\)/.test(codeStr)) &&
    codeStr.includes('Write your solution here')
  );
};

const getAccurateStarterTemplate = (prob: ProblemDto | null, targetLang: string): string => {
  if (!prob) return LEETCODE_LANGUAGES[targetLang as keyof typeof LEETCODE_LANGUAGES] || '';

  const templates = prob.starterTemplates || {};
  const current = templates[targetLang];
  if (current && current.trim() && !isGenericDummyTemplate(current)) {
    return current;
  }

  const javaCode = templates['Java'];
  const jsCode = templates['JavaScript'];

  // Try extracting signature from Java
  if (javaCode) {
    const javaMatch = javaCode.match(/public\s+(?:static\s+)?([\w<>\[\]]+)\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
    if (javaMatch) {
      const retType = javaMatch[1].trim();
      const methodName = javaMatch[2].trim();
      const rawParams = javaMatch[3].trim();

      const paramsList: { type: string; name: string }[] = [];
      if (rawParams) {
        rawParams.split(',').forEach((p) => {
          const parts = p.trim().split(/\s+/);
          if (parts.length >= 2) {
            paramsList.push({ type: parts[0].trim(), name: parts[1].trim() });
          }
        });
      }

      if (targetLang === 'C++') {
        const typeMapCppRet: Record<string, string> = {
          int: 'int', long: 'long long', double: 'double', float: 'float',
          boolean: 'bool', void: 'void', String: 'string', char: 'char',
          'int[]': 'vector<int>', 'int[][]': 'vector<vector<int>>',
          'String[]': 'vector<string>', 'char[]': 'vector<char>',
          'List<Integer>': 'vector<int>', 'List<String>': 'vector<string>',
          ListNode: 'ListNode*', TreeNode: 'TreeNode*',
        };
        const typeMapCppParam: Record<string, string> = {
          int: 'int', long: 'long long', double: 'double', float: 'float',
          boolean: 'bool', String: 'string', char: 'char',
          'int[]': 'vector<int>&', 'int[][]': 'vector<vector<int>>&',
          'String[]': 'vector<string>&', 'char[]': 'vector<char>&',
          'List<Integer>': 'vector<int>&', 'List<String>': 'vector<string>&',
          ListNode: 'ListNode*', TreeNode: 'TreeNode*',
        };

        const cppRet = typeMapCppRet[retType] || retType;
        const cppParams = paramsList.map((p) => `${typeMapCppParam[p.type] || p.type + '&'} ${p.name}`).join(', ');
        const cppDefaultRet = ['int', 'long long', 'double', 'float'].includes(cppRet)
          ? 'return 0;'
          : cppRet === 'bool'
          ? 'return false;'
          : cppRet === 'string'
          ? 'return "";'
          : cppRet.includes('vector')
          ? 'return {};'
          : cppRet.includes('*')
          ? 'return nullptr;'
          : 'return;';

        return `#include <vector>\n#include <string>\n#include <unordered_map>\n#include <algorithm>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    ${cppRet} ${methodName}(${cppParams}) {\n        // Write your solution here\n        ${cppDefaultRet}\n    }\n};`;
      }

      if (targetLang === 'TypeScript') {
        const typeMapTs: Record<string, string> = {
          int: 'number', long: 'number', double: 'number', float: 'number',
          boolean: 'boolean', void: 'void', String: 'string', char: 'string',
          'int[]': 'number[]', 'int[][]': 'number[][]',
          'String[]': 'string[]', 'char[]': 'string[]',
          'List<Integer>': 'number[]', 'List<String>': 'string[]',
          ListNode: 'ListNode | null', TreeNode: 'TreeNode | null',
        };
        const tsRet = typeMapTs[retType] || 'any';
        const tsParams = paramsList.map((p) => `${p.name}: ${typeMapTs[p.type] || 'any'}`).join(', ');
        const tsDefaultRet = tsRet === 'number'
          ? 'return 0;'
          : tsRet === 'boolean'
          ? 'return false;'
          : tsRet === 'string'
          ? 'return "";'
          : tsRet.includes('[]')
          ? 'return [];'
          : tsRet.includes('null')
          ? 'return null;'
          : 'return;';

        return `function ${methodName}(${tsParams}): ${tsRet} {\n    // Write your solution here\n    ${tsDefaultRet}\n};`;
      }

      if (targetLang === 'JavaScript') {
        const jsParams = paramsList.map((p) => p.name).join(', ');
        return `var ${methodName} = function(${jsParams}) {\n    // Write your solution here\n    return 0;\n};`;
      }
    }
  }

  // If JS exists and target is TypeScript:
  if (jsCode && targetLang === 'TypeScript') {
    const jsMatch = jsCode.match(/(?:var|function|let|const)\s+([a-zA-Z0-9_]+)\s*=\s*(?:function)?\s*\(([^)]*)\)/)
      || jsCode.match(/function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
    if (jsMatch) {
      const methodName = jsMatch[1].trim();
      const rawParams = jsMatch[2].trim();
      const tsParams = rawParams ? rawParams.split(',').map((p) => `${p.trim()}: any`).join(', ') : '';
      return `function ${methodName}(${tsParams}): any {\n    // Write your solution here\n    return 0;\n};`;
    }
  }

  return LEETCODE_LANGUAGES[targetLang as keyof typeof LEETCODE_LANGUAGES] || '';
};

export const LeetCodeLayout: React.FC = () => {
  const { user } = useAuth();
  const userPrefix = user?.id ? user.id : 'guest';
  // Navigation View: 'home' for Coursera dashboard, 'workspace' for coding lab
  const [viewMode, setViewMode] = useState<'home' | 'workspace'>(() => {
    try {
      return (localStorage.getItem('learning_view_mode') as 'home' | 'workspace') || 'home';
    } catch {
      return 'home';
    }
  });
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    const uPrefix = user?.id ? user.id : 'guest';
    return readSelectedCourseId(uPrefix);
  });

  const handleViewModeChange = (mode: 'home' | 'workspace') => {
    flushPendingDraft(false);
    setViewMode(mode);
    try {
      localStorage.setItem('learning_view_mode', mode);
    } catch (e) {
      console.warn('LocalStorage save failed:', e);
    }
  };

  const [activeTrack, setActiveTrack] = useState<EngineeringTrack>(() => {
    try {
      return (localStorage.getItem('learning_active_track') as EngineeringTrack) || 'algorithms';
    } catch {
      return 'algorithms';
    }
  });

  const [isLoadingProblems, setIsLoadingProblems] = useState<boolean>(true);

  const handleSelectTrack = (track: EngineeringTrack) => {
    flushPendingDraft(false);
    setActiveTrack(track);
    try {
      localStorage.setItem('learning_active_track', track);
    } catch (e) {
      console.warn('LocalStorage save failed:', e);
    }
    if (track === 'algorithms') {
      setIsLoadingProblems(true);
      fetchProblemsCatalog();
      fetchAlgoDocuments();
    }
  };

  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState<number>(0);
  const fetchCourses = useCallback(async () => {
    try {
      const list = await api.getCourses();
      setCourses(list);
      if (list.length > 0) {
        const exists = list.some((c) => c.id === selectedCourseId);
        if (!exists) {
          const validId = list[0].id;
          setSelectedCourseId(validId);
          writeSelectedCourseId(userPrefix, validId);
        }
      } else {
        // User has no courses (e.g. deleted all courses)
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

  // Modals for PROD-103
  const [isCatalogOpen, setIsCatalogOpen] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [mindsEyeLaunch, setMindsEyeLaunch] = useState<{
    problem: ProblemDto;
    sampleCases: TestCaseDto[];
  } | null>(null);

  const [language, setLanguage] = useState<string>('Java');
  const [code, setCode] = useState<string>('');
  const [hasRun, setHasRun] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [executionType, setExecutionType] = useState<'run' | 'submit'>('run');
  const [leftTab, setLeftTab] = useState<'description' | 'whiteboard' | 'illustrations' | 'game' | 'editorial' | 'solutions' | 'submissions'>('description');
  const [submissionResult, setSubmissionResult] = useState<SubmissionResponseDto | RunCodeResponseDto | null>(null);

  // Test cases regeneration state
  const [isRegeneratingTestCases, setIsRegeneratingTestCases] = useState<boolean>(false);
  const [isRegenerateModalOpen, setIsRegenerateModalOpen] = useState<boolean>(false);
  const [regenerateToast, setRegenerateToast] = useState<string | null>(null);

  const handleOpenRegenerateModal = useCallback(() => {
    if (!problem?.id) return;
    setIsRegenerateModalOpen(true);
  }, [problem?.id]);

  const openMindsEyeForProblem = useCallback(
    async (targetProblem: ProblemDto) => {
      const existing =
        targetProblem.id === problem?.id
          ? testCases.filter((tc) => !tc.problemId || tc.problemId === targetProblem.id)
          : [];
      if (existing.length > 0) {
        setMindsEyeLaunch({ problem: targetProblem, sampleCases: existing });
        return;
      }
      try {
        const fetched = await api.getTestCases(targetProblem.id);
        setMindsEyeLaunch({ problem: targetProblem, sampleCases: fetched || [] });
      } catch {
        setMindsEyeLaunch({ problem: targetProblem, sampleCases: [] });
      }
    },
    [problem?.id, testCases]
  );

  const handleOpenMindsEye = useCallback(() => {
    if (problem) {
      void openMindsEyeForProblem(problem);
    }
  }, [problem, openMindsEyeForProblem]);

  const mindsEyePayload = useMemo(() => {
    if (!mindsEyeLaunch) return null;
    return formatMindsEyeProblemContext(mindsEyeLaunch.problem, mindsEyeLaunch.sampleCases);
  }, [mindsEyeLaunch]);

  const handleConfirmRegenerateTestCases = useCallback(async () => {
    if (!problem?.id) return;
    setIsRegenerateModalOpen(false);
    setIsRegeneratingTestCases(true);
    try {
      const freshCases = await api.regenerateProblemTestCases(problem.id);
      setTestCases(freshCases);
      setSubmissionResult(null);
      setHasRun(false);
      setRegenerateToast(`Successfully regenerated and verified ${freshCases.length} test cases!`);
      setTimeout(() => setRegenerateToast(null), 4000);
    } catch (err: any) {
      console.error('Failed to regenerate test cases:', err);
      alert(err.message || 'Failed to regenerate test cases');
    } finally {
      setIsRegeneratingTestCases(false);
    }
  }, [problem?.id]);

  // Sidebar Collapse / Expand state (persisted across sessions)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('learning_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = useCallback((collapsed: boolean) => {
    setIsSidebarCollapsed(collapsed);
    try {
      localStorage.setItem('learning_sidebar_collapsed', String(collapsed));
      window.dispatchEvent(new Event('sidebar-collapse-toggle'));
    } catch {}
  }, []);

  // Listen to sidebar-collapse-toggle events across all tracks and components
  useEffect(() => {
    const handleSync = () => {
      try {
        const val = localStorage.getItem('learning_sidebar_collapsed') === 'true';
        setIsSidebarCollapsed(val);
      } catch {}
    };
    window.addEventListener('sidebar-collapse-toggle', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('sidebar-collapse-toggle', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // Keyboard shortcut Ctrl+B / Cmd+B to toggle sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleSidebar(!isSidebarCollapsed);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSidebarCollapsed, handleToggleSidebar]);

  // User-scoped localStorage keys to prevent cross-account code leakage (AUTH-105)
  const getDraftKey = useCallback(
    (probId: string, lang: string) => `learning_code_${userPrefix}_${probId}_${lang}`,
    [userPrefix]
  );
  const getLangKey = useCallback(
    (probId: string) => `learning_last_lang_${userPrefix}_${probId}`,
    [userPrefix]
  );

  // Debounced cloud draft timer & active request tracking
  const debouncedDraftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<{ problemId: string; language: string; code: string } | null>(null);
  const loadRequestIdRef = useRef<number>(0);
  const activeEditorRef = useRef<{ problemId: string; language: string }>({ problemId: currentProblemId, language });
  const hasEditedCurrentRef = useRef<boolean>(false);
  const [editorSaveStatus, setEditorSaveStatus] = useState<string>('Saved');

  useEffect(() => {
    activeEditorRef.current = { problemId: currentProblemId, language };
  }, [currentProblemId, language]);

  const flushPendingDraft = useCallback((useKeepalive: boolean = false) => {
    if (debouncedDraftTimerRef.current) {
      clearTimeout(debouncedDraftTimerRef.current);
      debouncedDraftTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (pending && pending.problemId) {
      pendingDraftRef.current = null;
      api.saveCodeDraft(pending.problemId, pending.language, pending.code, useKeepalive).then((saved) => {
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

  // Flush pending cloud drafts when navigating away, closing tab, or refreshing
  useEffect(() => {
    const handleBeforeUnload = () => {
      flushPendingDraft(true);
    };
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      flushPendingDraft(true);
    };
  }, [flushPendingDraft]);

  // Auto-save code edits to localStorage on every change and persist debounced to cloud
  const handleCodeChange = (newCode: string) => {
    hasEditedCurrentRef.current = true;
    setCode(newCode);
    if (currentProblemId) {
      setEditorSaveStatus('Saving...');
      safeStorageSet(getDraftKey(currentProblemId, language), newCode);
      safeStorageSet(getLangKey(currentProblemId), language);
      if (!user?.id) {
        safeStorageSet(`learning_code_${currentProblemId}_${language}`, newCode);
        safeStorageSet(`learning_last_lang_${currentProblemId}`, language);
      }

      pendingDraftRef.current = { problemId: currentProblemId, language, code: newCode };
      if (debouncedDraftTimerRef.current) {
        clearTimeout(debouncedDraftTimerRef.current);
      }
      debouncedDraftTimerRef.current = setTimeout(() => {
        flushPendingDraft(false);
      }, 600);
    }
  };

  // Algorithmic Foundations Track state (unified with other tracks)
  const [algoSearchQuery, setAlgoSearchQuery] = useState<string>('');
  const [algoSelectedCategory, setAlgoSelectedCategory] = useState<string>('ALL');
  const [algoDocuments, setAlgoDocuments] = useState<CourseDocumentDto[]>([]);
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);

  // Ingestion Modal State
  const [isAlgoIngestModalOpen, setIsAlgoIngestModalOpen] = useState<boolean>(false);
  const [algoIngestFile, setAlgoIngestFile] = useState<File | null>(null);
  const [algoEasyCount, setAlgoEasyCount] = useState<number>(1);
  const [algoMediumCount, setAlgoMediumCount] = useState<number>(2);
  const [algoHardCount, setAlgoHardCount] = useState<number>(1);
  const [isAlgoIngesting, setIsAlgoIngesting] = useState<boolean>(false);
  const [algoIngestStatusText, setAlgoIngestStatusText] = useState<string>('');
  const algoFileInputRef = useRef<HTMLInputElement>(null);

  // Fetch full problem list for catalog navigation (scoped strictly to ALGORITHMS track)
  const fetchProblemsCatalog = useCallback(async (overrideCourseId?: string) => {
    setIsLoadingProblems(true);
    try {
      let list: ProblemDto[] = [];
      const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
      if (targetCourse) {
        try {
          list = await api.getCourseTrackProblems(targetCourse, 'ALGORITHMS');
        } catch {
          list = [];
        }
      } else {
        // If user has no courses or none selected, do not leak other users' course problems!
        list = [];
      }
      setProblemsList(list || []);
    } catch (err) {
      console.warn('Failed to fetch problems catalog:', err);
      setProblemsList([]);
    } finally {
      setIsLoadingProblems(false);
    }
  }, []);

  const fetchAlgoDocuments = useCallback(async (overrideCourseId?: string) => {
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    if (!targetCourse) {
      setAlgoDocuments([]);
      return;
    }
    try {
      const docs = await api.getCourseDocuments(targetCourse, 'ALGORITHMS');
      setAlgoDocuments(docs);
    } catch (err) {
      console.warn('Could not load Algorithms documents:', err);
    }
  }, []);

  useEffect(() => {
    fetchAlgoDocuments();
  }, [fetchAlgoDocuments, activeCourseId, sidebarRefreshKey]);

  const handleSelectCourse = useCallback((courseId: string) => {
    flushPendingDraft(false);
    activeCourseIdRef.current = courseId;
    setSelectedCourseId(courseId);
    writeSelectedCourseId(userPrefix, courseId);

    // Clear active problem state immediately so stale items from previous courses never linger
    loadRequestIdRef.current++;
    hasEditedCurrentRef.current = false;
    clearSelectionInMemory();
    setProblem(null);
    setTestCases([]);
    setSubmissions([]);
    setSubmissionResult(null);
    setHasRun(false);
    setCode('');
    setAlgoDocuments([]);
    setProblemsList([]);
    setIsLoadingProblems(true);
    setSidebarRefreshKey((k) => k + 1);
  }, [flushPendingDraft, userPrefix, clearSelectionInMemory]);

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

  const handleDeleteAlgoDocument = (docId: string, docTitle: string) => {
    setDeleteDocModal({
      isOpen: true,
      docId,
      docTitle,
    });
  };

  const handleConfirmDeleteAlgoDocument = async () => {
    const targetCourse = activeCourseIdRef.current;
    if (!targetCourse) return;
    await api.deleteCourseDocument(targetCourse, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) {
      setReadingDoc(null);
    }
    await fetchAlgoDocuments();
    await fetchProblemsCatalog();
    await fetchUserStats();
    setSidebarRefreshKey((k) => k + 1);
  };

  const algoCategories = useMemo(() => {
    const set = new Set<string>();
    problemsList.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [problemsList]);

  const filteredAlgoProblems = useMemo(() => {
    return problemsList.filter((p) => {
      const matchCat = algoSelectedCategory === 'ALL' || p.category === algoSelectedCategory;
      const matchSearch =
        algoSearchQuery.trim() === '' ||
        p.title.toLowerCase().includes(algoSearchQuery.toLowerCase()) ||
        (p.description || '').toLowerCase().includes(algoSearchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [problemsList, algoSelectedCategory, algoSearchQuery]);

  const solvedAlgoCount = useMemo(() => {
    if (!userStats?.solvedProblemIds) return 0;
    return problemsList.filter((p) => userStats.solvedProblemIds.includes(p.id)).length;
  }, [problemsList, userStats]);

  const {
    availableTags,
    systemTags,
    selectedTagFilter: algoTagFilter,
    setSelectedTagFilter: setAlgoTagFilter,
    getTagsForProblem,
    toggleTag,
    setProblemTag,
    deleteTagGlobally,
  } = useProblemTags();

  // Fetch aggregated user stats (PROD-202)
  const fetchUserStats = useCallback(async () => {
    try {
      const stats = await api.getUserStats();
      setUserStats(stats);
    } catch (err) {
      console.warn('Failed to fetch user stats:', err);
    }
  }, []);

  const [systemsCount, setSystemsCount] = useState<number>(0);
  const [databaseCount, setDatabaseCount] = useState<number>(0);
  const [sysDesignCount, setSysDesignCount] = useState<number>(0);

  const fetchTrackCount = useCallback(
    async (track: 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN', setter: (n: number) => void) => {
      if (!selectedCourseId) {
        setter(0);
        return;
      }
      try {
        const list = await api.getCourseTrackProblems(selectedCourseId, track).catch(() => []);
        setter(list.length);
      } catch (e) {
        console.warn(`Failed to fetch ${track} count:`, e);
      }
    },
    [selectedCourseId]
  );

  useEffect(() => {
    fetchTrackCount('SYSTEMS', setSystemsCount);
    fetchTrackCount('DATABASE', setDatabaseCount);
    fetchTrackCount('SYS_DESIGN', setSysDesignCount);
  }, [fetchTrackCount, selectedCourseId, sidebarRefreshKey]);

  // Load problem details, test cases, and submissions for a given problemId
  // Always prioritizes the user's latest saved/submitted code!
  const loadProblemData = useCallback(async (problemId: string, currentLang?: string) => {
    const requestId = ++loadRequestIdRef.current;
    hasEditedCurrentRef.current = false;

    if (!problemId) {
      setProblem(null);
      setTestCases([]);
      setSubmissions([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setHasRun(false);
    setSubmissionResult(null);

    try {
      const [probResult, tcResult, subResult] = await Promise.allSettled([
        api.getProblem(problemId),
        api.getTestCases(problemId),
        api.getSubmissions(problemId),
      ]);

      if (requestId !== loadRequestIdRef.current) return;

      let p: ProblemDto | null = null;
      if (probResult.status === 'fulfilled') {
        const fetched = probResult.value;
        const expectedCourseId = activeCourseIdRef.current;
        if (expectedCourseId && fetched.courseId && fetched.courseId !== expectedCourseId) {
          // Guard against cross-course stale problem leakage
          setProblem(null);
          setTestCases([]);
          setSubmissions([]);
          setIsLoading(false);
          return;
        }
        p = fetched;
        setProblem(p);
      } else {
        setProblem(null);
      }

      const userSubs: SubmissionRecordDto[] = subResult.status === 'fulfilled' ? subResult.value : [];
      setSubmissions(userSubs);

      // Reconstruct and restore the user's latest submission result into the console
      if (userSubs.length > 0) {
        const latestSub = userSubs[0];
        setSubmissionResult({
          submissionId: latestSub.id,
          problemId: latestSub.problemId,
          language: latestSub.language,
          status: latestSub.status as any,
          runtimeMs: latestSub.runtimeMs,
          memoryMb: latestSub.memoryMb,
          beatsRuntimePercentile: 0.0,
          beatsMemoryPercentile: 0.0,
          passedTestCases: latestSub.passedTestCases,
          totalTestCases: latestSub.totalTestCases,
          submittedAt: latestSub.submittedAt,
          compileError: latestSub.compileError,
          failedTestCaseInput: latestSub.failedTestCaseInput,
          failedTestCaseOutput: latestSub.failedTestCaseOutput,
          failedTestCaseExpected: latestSub.failedTestCaseExpected,
          testCaseResults: [],
        });
        setHasRun(true);
        setExecutionType('submit');
      } else {
        setSubmissionResult(null);
        setHasRun(false);
      }

      if (tcResult.status === 'fulfilled') {
        setTestCases(tcResult.value);
      } else {
        setTestCases([]);
      }

      if (!p) {
        setIsLoading(false);
        return;
      }

      // 1. Language Resolution
      const savedLastLang = localStorage.getItem(getLangKey(problemId))
        || localStorage.getItem(`learning_last_lang_${problemId}`);
      let resolvedLang = currentLang || savedLastLang || language || 'Java';

      // If user has past submissions and no language was explicitly passed, prefer language of latest submission
      if (!currentLang && !savedLastLang && userSubs.length > 0 && userSubs[0].language) {
        resolvedLang = userSubs[0].language;
      }

      // 2. Code Resolution:
      // A) Check user's localStorage draft/saved code for (problemId + resolvedLang)
      let localSavedCode = localStorage.getItem(getDraftKey(problemId, resolvedLang))
        || localStorage.getItem(`learning_code_${problemId}_${resolvedLang}`);

      // If saved draft contains stale legacy template from an old/deleted problem, discard it
      if (localSavedCode && isLegacyHardcodedTemplate(localSavedCode, p, resolvedLang)) {
        try {
          localStorage.removeItem(getDraftKey(problemId, resolvedLang));
          localStorage.removeItem(`learning_code_${problemId}_${resolvedLang}`);
        } catch (e) {
          console.warn('LocalStorage cleanup failed:', e);
        }
        localSavedCode = null;
      }

      let validDraft = (localSavedCode && localSavedCode.trim()) ? localSavedCode : null;

      // If no local draft exists (e.g. Incognito window or new device), query cloud draft
      if (!validDraft) {
        try {
          const cloudDraft = await api.getCodeDraft(problemId, resolvedLang);
          if (requestId !== loadRequestIdRef.current) return;
          if (cloudDraft && cloudDraft.code && cloudDraft.code.trim()) {
            if (isLegacyHardcodedTemplate(cloudDraft.code, p, resolvedLang)) {
              api.deleteCodeDraft(problemId, resolvedLang).catch(() => {});
            } else {
              validDraft = cloudDraft.code;
              safeStorageSet(getDraftKey(problemId, resolvedLang), cloudDraft.code);
            }
          }
        } catch (e) {
          console.warn('Failed to fetch cloud draft:', e);
        }
      }

      if (requestId !== loadRequestIdRef.current) return;

      // B) Latest submission for this problem in resolvedLang
      const latestSubForLang = userSubs.find(
        (s) => s.language?.toLowerCase() === resolvedLang.toLowerCase() && s.code?.trim() && !isLegacyHardcodedTemplate(s.code, p, resolvedLang)
      );

      // C) Latest submission for this problem in ANY language (if no explicit language set)
      const latestAnySub = userSubs.find((s) => s.code?.trim() && !isLegacyHardcodedTemplate(s.code, p, s.language));

      let resolvedCode = '';

      if (validDraft && !isGenericDummyTemplate(validDraft) && !isLegacyHardcodedTemplate(validDraft, p, resolvedLang)) {
        resolvedCode = validDraft;
      } else if (latestSubForLang && latestSubForLang.code?.trim()) {
        resolvedCode = latestSubForLang.code;
        safeStorageSet(getDraftKey(problemId, resolvedLang), latestSubForLang.code);
      } else if (!currentLang && !savedLastLang && latestAnySub && latestAnySub.code?.trim()) {
        resolvedLang = latestAnySub.language || resolvedLang;
        resolvedCode = latestAnySub.code;
        safeStorageSet(getDraftKey(problemId, resolvedLang), latestAnySub.code);
      } else {
        resolvedCode = getAccurateStarterTemplate(p, resolvedLang);
      }

      if (!hasEditedCurrentRef.current) {
        setLanguage(resolvedLang);
        setCode(resolvedCode);
        setEditorSaveStatus('Saved');
        safeStorageSet(`learning_last_lang_${problemId}`, resolvedLang);
        safeStorageSet(getLangKey(problemId), resolvedLang);
      }
      selectProblemId(problemId, p.courseId || activeCourseIdRef.current);
    } catch (err) {
      console.error(`Failed to load problem ${problemId} data from backend:`, err);
    } finally {
      if (requestId === loadRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [language, getDraftKey, getLangKey, selectProblemId]);

  const prevUserIdRef = useRef<string | undefined>(user?.id);

  // Initial mount: prune oversized whiteboard caches, purge stale stubs, load catalog & last problem
  useEffect(() => {
    evictWhiteboardCaches({ onlyOversized: true });
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('learning_code_')) {
          const val = localStorage.getItem(key) || '';
          // Only purge genuinely unedited generic parameterless dummy templates or old seed stubs
          if (
            (val.includes('twoSum') && val.includes('Write your solution here')) ||
            (val.includes('addTwoNumbers') && val.includes('Write your solution here')) ||
            (val.includes('lengthOfLongestSubstring') && val.includes('Write your solution here')) ||
            (val.includes('findMedianSortedArrays') && val.includes('Write your solution here'))
          ) {
            keysToRemove.push(key);
          }
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.warn('LocalStorage cleanup failed:', e);
    }

    fetchCourses();
    fetchProblemsCatalog();
    fetchUserStats();
    const initialCourseId = readSelectedCourseId(userPrefix);
    const initialProbId = readTrackLastProblemId('algorithms', userPrefix, initialCourseId);
    if (initialCourseId && initialProbId) {
      loadProblemData(initialProbId);
    } else {
      setIsLoading(false);
    }
  }, []);

  // Re-fetch stats, catalog, and current problem ONLY when user login/logout state actually changes
  useEffect(() => {
    if (prevUserIdRef.current === user?.id) {
      return;
    }
    prevUserIdRef.current = user?.id;
    const uPrefix = user?.id ? user.id : 'guest';
    const savedCourseId = readSelectedCourseId(uPrefix);
    activeCourseIdRef.current = savedCourseId;
    setSelectedCourseId(savedCourseId);
    setProblem(null);
    setTestCases([]);
    setSubmissions([]);
    setSubmissionResult(null);
    setHasRun(false);
    fetchCourses();
    fetchUserStats();
    const savedProbId = readTrackLastProblemId('algorithms', uPrefix, savedCourseId);
    if (savedCourseId && savedProbId) {
      loadProblemData(savedProbId);
    } else {
      setIsLoading(false);
    }
  }, [user?.id, fetchCourses, fetchUserStats, loadProblemData]);

  // Sync problem catalog whenever courses list or active course changes
  useEffect(() => {
    fetchProblemsCatalog();
  }, [courses, selectedCourseId, fetchProblemsCatalog]);

  // Switch to selected problem
  const handleSelectProblem = (id: string, overrideCourseId?: string) => {
    const targetCourse = overrideCourseId !== undefined ? overrideCourseId : activeCourseIdRef.current;
    if (!id) {
      flushPendingDraft(false);
      loadRequestIdRef.current++;
      selectProblemId('', targetCourse);
      setProblem(null);
      setTestCases([]);
      setSubmissions([]);
      setSubmissionResult(null);
      setHasRun(false);
      setIsLoading(false);
      return;
    }

    if (code && currentProblemId && !isLegacyHardcodedTemplate(code, problem, language)) {
      safeStorageSet(getDraftKey(currentProblemId, language), code);
      safeStorageSet(getLangKey(currentProblemId), language);
    }
    flushPendingDraft(false);
    selectProblemId(id, targetCourse);
    loadProblemData(id);
  };

  // Reconcile selected algorithm problem with active course catalog (clears when empty)
  useEffect(() => {
    if (isLoadingProblems) return;

    if (problemsList.length === 0) {
      if (currentProblemId || problem) {
        handleSelectProblem('');
      }
      return;
    }

    const savedId = readTrackLastProblemId('algorithms', userPrefix, activeCourseId);
    const resolvedId = resolveSelectionFromItems(problemsList, currentProblemId, savedId);

    if (!currentProblemId && !savedId) {
      // In incognito or fresh browser session: check if user has existing whiteboard notes
      api.getAllWhiteboards().then((wbs) => {
        const wbMatch = wbs && wbs.length > 0
          ? problemsList.find((p) => p.id === wbs[0].problemId)
          : undefined;
        handleSelectProblem(wbMatch?.id || resolvedId);
      }).catch(() => {
        handleSelectProblem(resolvedId);
      });
    } else if (resolvedId !== currentProblemId || (!problem && !isLoading)) {
      handleSelectProblem(resolvedId);
    }
  }, [problemsList, isLoadingProblems, currentProblemId, activeCourseId, userPrefix]);

  const handleStartAlgoIngestion = async () => {
    if (!algoIngestFile || isAlgoIngesting) return;
    const targetCourse = activeCourseIdRef.current;
    if (!targetCourse) {
      alert('Please select or create a course before ingesting literature.');
      return;
    }
    setIsAlgoIngesting(true);
    setAlgoIngestStatusText('Analyzing algorithm literature and synthesizing coding challenges...');

    try {
      const docTitle = algoIngestFile.name.replace(/\.[^/.]+$/, '');

      await api.uploadCourseDocument(
        targetCourse,
        algoIngestFile,
        docTitle,
        {
          easyCount: algoEasyCount,
          mediumCount: algoMediumCount,
          hardCount: algoHardCount,
          track: 'ALGORITHMS',
        }
      );

      setAlgoIngestStatusText('Success! Refreshing challenge directory...');
      await fetchProblemsCatalog();
      await fetchAlgoDocuments();
      await fetchUserStats();
      setSidebarRefreshKey((k) => k + 1);

      // Select first newly generated problem
      const updatedDocs = await api.getCourseDocuments(targetCourse, 'ALGORITHMS');
      const newlyGenerated = updatedDocs.find((d) => d.title === docTitle)?.problems || [];
      if (newlyGenerated.length > 0) {
        handleSelectProblem(newlyGenerated[0].id, targetCourse);
      }

      setTimeout(() => {
        setIsAlgoIngestModalOpen(false);
        setAlgoIngestFile(null);
        setAlgoIngestStatusText('');
        setIsAlgoIngesting(false);
      }, 700);
    } catch (err: any) {
      console.error('Ingestion failed:', err);
      alert(`Ingestion failed: ${err.message || 'Unknown error'}`);
      setIsAlgoIngesting(false);
      setAlgoIngestStatusText('');
    }
  };

  // Previous problem button
  const handlePrevProblem = () => {
    if (problemsList.length === 0) return;
    const currentIndex = problemsList.findIndex((p) => p.id === currentProblemId);
    const prevIndex = (currentIndex - 1 + problemsList.length) % problemsList.length;
    const targetId = problemsList[prevIndex].id;
    handleSelectProblem(targetId);
  };

  // Next problem button
  const handleNextProblem = () => {
    if (problemsList.length === 0) return;
    const currentIndex = problemsList.findIndex((p) => p.id === currentProblemId);
    const nextIndex = (currentIndex + 1) % problemsList.length;
    const targetId = problemsList[nextIndex].id;
    handleSelectProblem(targetId);
  };

  // Shuffle / Random problem
  const handleRandomProblem = () => {
    if (problemsList.length <= 1) return;
    const otherProblems = problemsList.filter((p) => p.id !== currentProblemId);
    const randomChoice = otherProblems[Math.floor(Math.random() * otherProblems.length)];
    if (randomChoice) {
      handleSelectProblem(randomChoice.id);
    }
  };

  // Callback when a new problem is created via CreateProblemModal
  const handleProblemCreated = (newProblem: ProblemDto) => {
    fetchProblemsCatalog();
    fetchUserStats();
    handleSelectProblem(newProblem.id);
  };

  // Refresh submission records from database
  const refreshSubmissions = useCallback(async () => {
    if (!currentProblemId) return;
    try {
      const latest = await api.getSubmissions(currentProblemId);
      setSubmissions(latest);
    } catch (err) {
      console.warn('Failed to refresh submissions:', err);
    }
  }, [currentProblemId]);

  // Change language and preserve/restore code for that language
  const handleLanguageChange = (newLang: string) => {
    // Persist code for current language first if not stale legacy template
    if (code && !isLegacyHardcodedTemplate(code, problem, language)) {
      safeStorageSet(getDraftKey(currentProblemId, language), code);
      if (currentProblemId) {
        pendingDraftRef.current = { problemId: currentProblemId, language, code };
      }
    }
    flushPendingDraft(false);

    hasEditedCurrentRef.current = false;
    activeEditorRef.current = { problemId: currentProblemId, language: newLang };
    setLanguage(newLang);
    safeStorageSet(getLangKey(currentProblemId), newLang);
    if (!user?.id) {
      safeStorageSet(`learning_last_lang_${currentProblemId}`, newLang);
    }

    // 1. Check user-scoped localStorage for this language
    const localSaved = localStorage.getItem(getDraftKey(currentProblemId, newLang))
      || localStorage.getItem(`learning_code_${currentProblemId}_${newLang}`);

    if (localSaved && (isLegacyHardcodedTemplate(localSaved, problem, newLang) || isGenericDummyTemplate(localSaved))) {
      try {
        localStorage.removeItem(getDraftKey(currentProblemId, newLang));
        localStorage.removeItem(`learning_code_${currentProblemId}_${newLang}`);
      } catch (e) {
        console.warn('LocalStorage cleanup failed:', e);
      }
    } else if (localSaved && localSaved.trim()) {
      setCode(localSaved);
      setEditorSaveStatus('Saved');
      return;
    }

    // 2. Query cloud draft if not in local storage (e.g. Incognito)
    const targetProbId = currentProblemId;
    if (targetProbId) {
      api.getCodeDraft(targetProbId, newLang).then((cloudDraft) => {
        if (
          activeEditorRef.current.problemId !== targetProbId ||
          activeEditorRef.current.language !== newLang ||
          hasEditedCurrentRef.current
        ) {
          return;
        }
        if (cloudDraft && cloudDraft.code && cloudDraft.code.trim()) {
          if (isLegacyHardcodedTemplate(cloudDraft.code, problem, newLang)) {
            api.deleteCodeDraft(targetProbId, newLang).catch(() => {});
          } else {
            setCode(cloudDraft.code);
            setEditorSaveStatus('Saved');
            safeStorageSet(getDraftKey(targetProbId, newLang), cloudDraft.code);
          }
        }
      }).catch(() => {});
    }

    // 3. Check previous submissions for this language
    const subForLang = submissions.find(
      (s) => s.language?.toLowerCase() === newLang.toLowerCase() && s.code?.trim() && !isLegacyHardcodedTemplate(s.code, problem, newLang)
    );
    if (subForLang && subForLang.code?.trim()) {
      setCode(subForLang.code);
      setEditorSaveStatus('Saved');
      safeStorageSet(getDraftKey(currentProblemId, newLang), subForLang.code);
      return;
    }

    // 4. Fallback to accurate starter template
    const template = getAccurateStarterTemplate(problem, newLang);
    setCode(template);
    setEditorSaveStatus('Saved');
  };

  // Reset code to clean starter template (confirmed via ResetCodeModal in LeetCodeEditor)
  const handleResetToStarter = () => {
    if (debouncedDraftTimerRef.current) {
      clearTimeout(debouncedDraftTimerRef.current);
      debouncedDraftTimerRef.current = null;
    }
    if (
      pendingDraftRef.current &&
      pendingDraftRef.current.problemId === currentProblemId &&
      pendingDraftRef.current.language === language
    ) {
      pendingDraftRef.current = null;
    }
    hasEditedCurrentRef.current = false;
    const template = getAccurateStarterTemplate(problem, language);
    setCode(template);
    setEditorSaveStatus('Reset');
    try {
      localStorage.removeItem(getDraftKey(currentProblemId, language));
      localStorage.removeItem(`learning_code_${currentProblemId}_${language}`);
    } catch (e) {
      console.warn('LocalStorage cleanup failed:', e);
    }
    if (currentProblemId) {
      api.deleteCodeDraft(currentProblemId, language).catch(() => {});
    }
  };

  // Restore historical submission code into the active editor
  const handleRestoreSubmissionCode = useCallback((subCode: string, subLang: string) => {
    setLanguage(subLang);
    setCode(subCode);
    safeStorageSet(getDraftKey(currentProblemId, subLang), subCode);
    safeStorageSet(getLangKey(currentProblemId), subLang);
    if (currentProblemId) {
      api.saveCodeDraft(currentProblemId, subLang, subCode).catch(() => {});
    }
  }, [currentProblemId, getDraftKey, getLangKey]);

  // Trigger Run Code (PROD-102): Evaluates ONLY sample test cases. Zero database writes.
  const handleRun = async () => {
    setExecutionType('run');
    setIsRunning(true);
    setHasRun(true);
    setSubmissionResult(null);
    try {
      safeStorageSet(getDraftKey(currentProblemId, language), code);
      safeStorageSet(getLangKey(currentProblemId), language);
      if (currentProblemId) {
        pendingDraftRef.current = { problemId: currentProblemId, language, code };
        flushPendingDraft(false);
      }
      const response = await api.runCode(currentProblemId, language, code);
      setSubmissionResult(response);
    } catch (err) {
      console.error('Backend run failed:', err);
      const errMsg = err instanceof Error ? err.message : 'Execution error';
      setSubmissionResult({
        problemId: currentProblemId,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0.0,
        passedTestCases: 0,
        totalTestCases: (testCases && testCases.length) ? testCases.length : 1,
        testCaseResults: testCases.map(tc => ({
          testCaseId: tc.id,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: `Error: ${errMsg}`,
          passed: false,
          runtimeMs: 0.0,
        })),
      });
    } finally {
      setIsRunning(false);
    }
  };

  // Trigger Submit Code (PROD-102): Full evaluation against all test cases + permanent database tracking
  const handleSubmit = async () => {
    setExecutionType('submit');
    setIsRunning(true);
    setHasRun(true);
    setSubmissionResult(null);
    try {
      safeStorageSet(getDraftKey(currentProblemId, language), code);
      safeStorageSet(getLangKey(currentProblemId), language);
      if (currentProblemId) {
        pendingDraftRef.current = { problemId: currentProblemId, language, code };
        flushPendingDraft(false);
      }
      const response = await api.submitCode(currentProblemId, language, code);
      setSubmissionResult(response);
      await Promise.all([
        refreshSubmissions(),
        fetchUserStats(),
      ]);
      setLeftTab('submissions');
    } catch (err) {
      console.error('Backend evaluation failed:', err);
      const errMsg = err instanceof Error ? err.message : 'Submission failed';
      setSubmissionResult({
        submissionId: 'sub_' + Date.now(),
        problemId: currentProblemId,
        language,
        status: 'RUNTIME_ERROR',
        runtimeMs: 0.0,
        memoryMb: 0.0,
        beatsRuntimePercentile: 0.0,
        beatsMemoryPercentile: 0.0,
        passedTestCases: 0,
        totalTestCases: (testCases && testCases.length) ? testCases.length : 1,
        submittedAt: new Date().toISOString(),
        testCaseResults: testCases.map(tc => ({
          testCaseId: tc.id,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: `Error: ${errMsg}`,
          passed: false,
          runtimeMs: 0.0,
        })),
      });
      setHasRun(true);
      setLeftTab('submissions');
    } finally {
      setIsRunning(false);
    }
  };

  // If user is on the Coursera Home Page
  if (viewMode === 'home') {
    return (
      <CourseraHomePage
        onSelectCourse={async (courseId) => {
          handleSelectCourse(courseId);
          handleViewModeChange('workspace');
          // Refresh courses, target course catalog, and stats immediately
          await fetchCourses();
          await fetchProblemsCatalog(courseId);
          await fetchUserStats();
          setSidebarRefreshKey((k) => k + 1);

          // Auto-select saved or first problem of target course, or keep empty if none exist
          try {
            const docs = await api.getCourseDocuments(courseId);
            const probs = docs.flatMap((d) => d.problems || []);
            const savedId = readTrackLastProblemId('algorithms', userPrefix, courseId);
            const nextId = resolveSelectionFromItems(probs, savedId);
            handleSelectProblem(nextId, courseId);
          } catch (e) {
            console.warn('Failed to auto-select problem for course:', e);
            handleSelectProblem('', courseId);
          }
        }}
        userStats={userStats}
        onRefreshStats={() => {
          fetchUserStats();
          fetchProblemsCatalog();
        }}
      />
    );
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100vh',
      width: '100vw',
      backgroundColor: '#F5F7FA',
      color: '#1E293B',
      overflow: 'hidden',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    }}>
      {/* 1. Top Navbar */}
      <LeetCodeNavbar
        onRun={handleRun}
        onSubmit={handleSubmit}
        isRunning={isRunning}
        executionType={executionType}
        onOpenMindsEye={handleOpenMindsEye}
        onOpenProblemCatalog={() => setIsCatalogOpen(true)}
        onPrevProblem={handlePrevProblem}
        onNextProblem={handleNextProblem}
        onRandomProblem={handleRandomProblem}
        onBackToHome={() => handleViewModeChange('home')}
        currentProblemTitle={problem?.title}
        userStats={userStats}
        isCurrentProblemSolved={Boolean(userStats?.solvedProblemIds?.includes(currentProblemId))}
        hasActiveEditor={Boolean(problem && activeTrack === 'algorithms')}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={handleToggleSidebar}
      />

      {/* 2. Horizontal Engineering Track Bar (4 Pillars) */}
      <EngineeringTrackBar
        activeTrack={activeTrack}
        onSelectTrack={handleSelectTrack}
        algorithmsCount={problemsList.length}
        systemsCount={systemsCount}
        databaseCount={databaseCount}
        sysDesignCount={sysDesignCount}
      />

      {/* 3. Main Workspace: Switches according to activeTrack */}
      <div style={{
        flex: 1,
        minHeight: 0,
        height: 'calc(100vh - 52px - 46px)',
        display: 'flex',
        backgroundColor: '#F7F6F5',
        overflow: 'hidden',
      }}>
        {activeTrack === 'algorithms' ? (
          <>
            {/* Reusable Sidenav: Algorithmic Foundations Track */}
            <TrackSidebar
              isCollapsed={isSidebarCollapsed}
              onToggleCollapse={handleToggleSidebar}
              trackTitle="Algorithmic Foundations"
              trackSubtitle="Graph theory, dynamic programming, divide & conquer, and core data structures."
              trackIcon={<Code2 size={15} color="#000000" />}
              trackBadge="Track 1"
              themeColor="#000000"
              themeBg="#F7F6F5"
              solvedCount={solvedAlgoCount}
              totalCount={problemsList.length}
              showProgressBar={true}
              ingestButtonText="+ Ingest Algorithm Paper / PDF"
              onIngestClick={() => setIsAlgoIngestModalOpen(true)}
              documents={algoDocuments.map((doc) => ({
                id: doc.id,
                title: doc.title,
                filename: doc.filename,
                problemCount:
                  doc.problems?.length ||
                  doc.problemIds?.length ||
                  problemsList.filter((p) => p.documentId === doc.id).length ||
                  0,
              }))}
              onReadDocument={(doc) => {
                const found = algoDocuments.find((d) => d.id === doc.id);
                if (found) setReadingDoc(found);
              }}
              onDownloadDocument={(doc) => {
                const targetCourse = activeCourseIdRef.current;
                if (!targetCourse) return;
                const url = api.getDocumentFileUrl(targetCourse, doc.id, true);
                window.open(url, '_blank');
              }}
              onDeleteDocument={(docId, docTitle) => handleDeleteAlgoDocument(docId, docTitle)}
              searchQuery={algoSearchQuery}
              onSearchChange={setAlgoSearchQuery}
              searchPlaceholder="Search problems, graphs, DP, trees..."
              categories={algoCategories}
              selectedCategory={algoSelectedCategory}
              onSelectCategory={setAlgoSelectedCategory}
              selectedTagFilter={algoTagFilter}
              onSelectTagFilter={setAlgoTagFilter}
              availableTags={availableTags}
              items={filteredAlgoProblems.map((p) => ({
                id: p.id,
                title: p.title,
                category: p.category,
                difficulty: p.difficulty,
                isSolved: userStats?.solvedProblemIds?.includes(p.id),
                tags: getTagsForProblem(p.id),
                documentId: p.documentId,
              }))}
              selectedItemId={currentProblemId}
              onSelectItem={handleSelectProblem}
              isLoading={isLoadingProblems}
              loadingMessage="Loading Algorithm challenges..."
              emptyMessage={
                problemsList.length === 0
                  ? "No algorithm problems available yet. Ingest a paper above to generate dynamic challenges."
                  : "No algorithm problems match your filter."
              }
              headerSlot={
                courses.length > 0 ? (
                  <div
                    style={{
                      padding: '8px 12px',
                      borderBottom: '1px solid #E3E1DE',
                      backgroundColor: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexShrink: 0,
                    }}
                  >
                    <GraduationCap size={14} color="#6B6966" style={{ flexShrink: 0 }} />
                    <select
                      value={selectedCourseId || (activeCourse ? activeCourse.id : '')}
                      onChange={(e) => handleSelectCourse(e.target.value)}
                      style={{
                        flex: 1,
                        fontSize: '11px',
                        fontWeight: 600,
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                        borderRadius: '6px',
                        padding: '4px 6px',
                        backgroundColor: '#F7F6F5',
                        outline: 'none',
                        cursor: 'pointer',
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        fontFamily: "'Inter', sans-serif",
                      }}
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id} style={{ backgroundColor: '#FFFFFF', color: '#191919' }}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null
              }
            />

            {/* Central Problem & Code Workspace */}
            {isLoadingProblems || (isLoading && !problem) ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  backgroundColor: '#F7F6F5',
                  color: '#6B6966',
                }}
              >
                <Loader2 size={24} className="animate-spin" color="#000000" />
                <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading Algorithmic Foundations challenges...</span>
              </div>
            ) : !problem ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '12px',
                  backgroundColor: '#F7F6F5',
                  color: '#64748B',
                }}
              >
                <Code2 size={36} color="#CBD5E1" />
                <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>
                  No Algorithm Problems Available
                </div>
                <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '360px', textAlign: 'center', margin: 0 }}>
                  Upload lecture slides or a problem sheet in the sidebar to automatically synthesize algorithmic challenges.
                </p>
                <button
                  type="button"
                  onClick={() => setIsAlgoIngestModalOpen(true)}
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
                  <span>Ingest Algorithm Paper</span>
                </button>
              </div>
            ) : (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  padding: '8px',
                  gap: '8px',
                  backgroundColor: '#F7F6F5',
                  overflow: 'hidden',
                }}
              >
                {/* Left Side: Problem Description Panel */}
                <div
                  style={{
                    flex: '0 0 46%',
                    height: '100%',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
                  }}
                >
                  <ProblemDescription
                    problem={problem}
                    isLoading={isLoading}
                    submissions={submissions}
                    testCases={testCases}
                    userStats={userStats}
                    onRefreshSubmissions={refreshSubmissions}
                    onOpenMindsEye={handleOpenMindsEye}
                    activeTab={leftTab}
                    onTabChange={setLeftTab}
                    onRestoreCode={handleRestoreSubmissionCode}
                    onSelectProblem={handleSelectProblem}
                    onRegenerateTestCases={handleOpenRegenerateModal}
                    isRegeneratingTestCases={isRegeneratingTestCases}
                    appliedTags={getTagsForProblem(problem?.id)}
                    availableTags={availableTags}
                    systemTags={systemTags}
                    onToggleTag={problem?.id ? (tag) => toggleTag(problem.id, tag) : undefined}
                    onAddTag={problem?.id ? (tag) => setProblemTag(problem.id, tag, true) : undefined}
                    onDeleteTagGlobally={deleteTagGlobally}
                  />
                </div>

                {/* Right Side: Split into Editor (Top 64%) and Testcase Console (Bottom 36%) */}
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
                  {/* Top Sub-Panel: Code Editor */}
                  <div
                    style={{
                      flex: '0 0 64%',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E1DE',
                      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
                    }}
                  >
                    <LeetCodeEditor
                      code={code}
                      setCode={handleCodeChange}
                      language={language}
                      setLanguage={handleLanguageChange}
                      onResetToStarter={handleResetToStarter}
                      saveStatus={editorSaveStatus}
                      problemTitle={problem?.title}
                    />
                  </div>

                  {/* Bottom Sub-Panel: Testcase / Test Result Console */}
                  <div
                    style={{
                      flex: '1 1 36%',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E1DE',
                      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
                    }}
                  >
                    <TestcaseConsole
                      onRun={handleRun}
                      onSubmit={handleSubmit}
                      hasRun={hasRun}
                      isRunning={isRunning}
                      executionType={executionType}
                      submissionResult={submissionResult}
                      testCases={testCases}
                      onRegenerateTestCases={handleOpenRegenerateModal}
                      isRegeneratingTestCases={isRegeneratingTestCases}
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        ) : activeTrack === 'systems' ? (
          <SystemsInternalsWorkspace
            courseId={selectedCourseId}
            onRefreshUserStats={fetchUserStats}
            onProblemCountChange={() => fetchTrackCount('SYSTEMS', setSystemsCount)}
            userStats={userStats}
          />
        ) : activeTrack === 'database' ? (
          <DatabaseEnginesWorkspace
            courseId={selectedCourseId}
            onRefreshUserStats={fetchUserStats}
            onProblemCountChange={() => fetchTrackCount('DATABASE', setDatabaseCount)}
            userStats={userStats}
          />
        ) : (
          <SystemDesignWorkspace
            courseId={selectedCourseId}
            onRefreshUserStats={fetchUserStats}
            onProblemCountChange={() => fetchTrackCount('SYS_DESIGN', setSysDesignCount)}
            userStats={userStats}
          />
        )}
      </div>

      {/* PROD-103 & PROD-202 Problem Catalog Modal */}
      <ProblemCatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        problems={problemsList}
        currentProblemId={currentProblemId}
        userStats={userStats}
        onSelectProblem={handleSelectProblem}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onOpenMindsEye={(p) => {
          void openMindsEyeForProblem(p);
        }}
      />

      {/* PROD-103 Create Problem Modal */}
      <CreateProblemModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onProblemCreated={handleProblemCreated}
      />

      {/* ============================================================== */}
      {/* MODAL: Ingest Algorithm Literature (Papers / Lecture Notes)     */}
      {/* ============================================================== */}
      {isAlgoIngestModalOpen && (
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
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    backgroundColor: '#F7F6F5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '1px solid #E3E1DE',
                  }}
                >
                  <Code2 size={16} color="#000000" />
                </div>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: '#000000' }}>
                    Ingest Algorithm Literature
                  </div>
                  <div style={{ fontSize: '11px', color: '#6B6966' }}>
                    Generate dynamic coding assignments and algorithmic challenges
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !isAlgoIngesting && setIsAlgoIngestModalOpen(false)}
                disabled={isAlgoIngesting}
                style={{
                  border: 'none',
                  background: 'none',
                  cursor: isAlgoIngesting ? 'not-allowed' : 'pointer',
                  color: '#8A8784',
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
                  Upload Lecture Notes or Paper (.pdf)
                </label>
                <div
                  onClick={() => algoFileInputRef.current?.click()}
                  style={{
                    border: '1px dashed #D8D5D0',
                    borderRadius: '8px',
                    padding: '20px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    backgroundColor: algoIngestFile ? '#F0EEEB' : '#F7F6F5',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <input
                    ref={algoFileInputRef}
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
                        setAlgoIngestFile(file);
                      }
                    }}
                  />
                  <UploadCloud
                    size={28}
                    color={algoIngestFile ? '#000000' : '#8A8784'}
                    style={{ margin: '0 auto 6px' }}
                  />
                  {algoIngestFile ? (
                    <div style={{ maxWidth: '100%', overflow: 'hidden', padding: '0 8px' }}>
                      <div
                        title={algoIngestFile.name}
                        style={{
                          fontSize: '13px',
                          fontWeight: 600,
                          color: '#000000',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '100%',
                        }}
                      >
                        {algoIngestFile.name}
                      </div>
                      <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '2px' }}>
                        {(algoIngestFile.size / 1024).toFixed(1)} KB - Click to replace
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
                        Click to select lecture notes PDF
                      </div>
                      <div style={{ fontSize: '11px', color: '#8A8784', marginTop: '2px' }}>
                        Supports PDF algorithm papers, notes, or chapter slides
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
                  easyCount={algoEasyCount}
                  setEasyCount={setAlgoEasyCount}
                  mediumCount={algoMediumCount}
                  setMediumCount={setAlgoMediumCount}
                  hardCount={algoHardCount}
                  setHardCount={setAlgoHardCount}
                  maxTotal={8}
                />
              </div>

              {/* Status / Progress info */}
              {isAlgoIngesting && (
                <div
                  style={{
                    padding: '10px 12px',
                    backgroundColor: '#F7F6F5',
                    border: '1px solid #E3E1DE',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    color: '#000000',
                    fontSize: '12px',
                  }}
                >
                  <Loader2 size={16} className="animate-spin" />
                  <span>{algoIngestStatusText || 'Ingesting paper and extracting algorithmic concepts...'}</span>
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
                backgroundColor: '#FAFAF9',
              }}
            >
              <button
                type="button"
                onClick={() => setIsAlgoIngestModalOpen(false)}
                disabled={isAlgoIngesting}
                style={{
                  padding: '7px 14px',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: '#191919',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  borderRadius: '6px',
                  cursor: isAlgoIngesting ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStartAlgoIngestion}
                disabled={!algoIngestFile || isAlgoIngesting}
                style={{
                  padding: '7px 16px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#FFFFFF',
                  backgroundColor: !algoIngestFile || isAlgoIngesting ? '#A8A59F' : '#000000',
                  border: '1px solid #000000',
                  borderRadius: '6px',
                  cursor: !algoIngestFile || isAlgoIngesting ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                }}
              >
                {isAlgoIngesting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{isAlgoIngesting ? 'Synthesizing...' : 'Start AI Synthesis'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Reading Modal */}
      {readingDoc && (
        <PdfReaderModal
          isOpen={true}
          document={readingDoc}
          courseTitle={activeCourse?.title || 'Algorithmic Foundations'}
          coursePlatform={activeCourse?.platform || 'BuildStackLab'}
          onClose={() => setReadingDoc(null)}
        />
      )}

      {/* Mind's Eye Guided Spatial Simulation Modal for Problems */}
      {mindsEyeLaunch && mindsEyePayload && (
        <MindsEyeModal
          isOpen={true}
          onClose={() => setMindsEyeLaunch(null)}
          selectedContent={mindsEyeLaunch.problem.title}
          contextText={mindsEyePayload.contextText}
          documentTitle={mindsEyeLaunch.problem.title}
          documentText={mindsEyePayload.documentText}
          onOpenCodeEditor={(snippet) => {
            if (snippet && snippet.trim()) {
              handleCodeChange(snippet);
            }
          }}
        />
      )}

      {/* Delete Document Confirmation Modal */}
      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={() => setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' })}
        onConfirm={handleConfirmDeleteAlgoDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName="Algorithmic Foundations"
      />

      {/* Confirmation Modal for AI Test Case Regeneration */}
      {isRegenerateModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100020,
            backgroundColor: 'rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => {
            if (!isRegeneratingTestCases) setIsRegenerateModalOpen(false);
          }}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '8px',
              border: '1px solid #E3E1DE',
              boxShadow: '0 20px 45px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.06)',
              width: '100%',
              maxWidth: '430px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '50%',
                  backgroundColor: '#F3F4F6',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  color: '#191919',
                }}
              >
                <RotateCcw size={18} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#191919' }}>
                  Regenerate Testcases?
                </h3>
                <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#6B6966', lineHeight: '1.45' }}>
                  Groq AI will re-evaluate <strong style={{ color: '#191919' }}>"{problem?.title}"</strong>, strictly verify function parameter names, simulate canonical logic, and generate fresh, 100% verified sample and hidden test cases.
                </p>
                <p style={{ margin: '6px 0 0 0', fontSize: '11px', color: '#8A8784' }}>
                  Existing test cases for this problem will be cleanly replaced in the database and console.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRegenerateModalOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#8A8784',
                  cursor: 'pointer',
                  padding: '2px',
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setIsRegenerateModalOpen(false)}
                style={{
                  padding: '6px 14px',
                  borderRadius: '4px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: '#191919',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRegenerateTestCases}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 16px',
                  borderRadius: '4px',
                  backgroundColor: '#000000',
                  border: '1px solid #000000',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                <RotateCcw size={12} />
                <span>Regenerate Testcases</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Success Toast */}
      {regenerateToast && (
        <div
          style={{
            position: 'fixed',
            top: '56px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '7px 16px',
            borderRadius: '20px',
            backgroundColor: '#191919',
            color: '#FFFFFF',
            fontSize: '12px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 6px 16px rgba(0,0,0,0.2)',
            zIndex: 100030,
          }}
        >
          <CheckCircle2 size={14} color="#4ADE80" />
          <span>{regenerateToast}</span>
        </div>
      )}
    </div>
  );
};

export default LeetCodeLayout;
