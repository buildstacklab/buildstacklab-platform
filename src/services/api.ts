const getApiBase = () => {
  if (typeof window !== 'undefined') {
    // Relative path leverages Vite dev-server proxy and avoids CORS/hostname mismatches
    return '/api';
  }
  return 'http://localhost:8080/api';
};

const API_BASE = getApiBase();

export interface ProblemDto {
  id: string;
  title: string;
  slug: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  description: string;
  constraints: string[];
  track?: 'ALGORITHMS' | 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN';
  category?: string;
  invariants?: string[];
  testHarnessCode?: string;
  tags?: string[];
  starterTemplates: Record<string, string>;
  testCaseIds: string[];
  acceptanceRate?: number;
  totalSubmissions?: number;
  acceptedSubmissions?: number;
  courseId?: string;
  documentId?: string;
  gameIntuition?: string;
}

export interface WhiteboardDto {
  problemId: string;
  data: string;
  updatedAt: string;
}

export interface ProblemIllustrationDto {
  id: string;
  problemId: string;
  userId: string;
  title: string;
  filename: string;
  contentType: string;
  fileSize: number;
  s3Key: string;
  createdAt: string;
  url: string;
}

export interface AiWordExplanationDto {
  word: string;
  partOfSpeech?: string;
  shortDefinition: string;
  detailedExplanation: string;
  engineeringContext?: string;
  example?: string;
  relatedTerms?: string[];
}

export interface AiWordExplanationRequest {
  word: string;
  context?: string;
  documentTitle?: string;
}

export interface ChatMessageDto {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiDoubtChatRequest {
  word: string;
  context?: string;
  documentTitle?: string;
  question: string;
  history?: ChatMessageDto[];
}

export interface AiDoubtChatResponse {
  reply: string;
}

export interface SpatialComponentDto {
  name: string;
  symbol: string;
  initialPosition: string;
  color?: string;
}

export type SpatialVisualState =
  | 'normal'
  | 'start'
  | 'active'
  | 'match'
  | 'goal'
  | 'blocked'
  | 'dim'
  | (string & {});

export interface SpatialArrayCell {
  label?: string;
  value: string;
  state?: SpatialVisualState;
  reason?: string;
}

export interface SpatialArrayPointer {
  index: number;
  name: string;
  color?: string;
}

export interface SpatialArrayArc {
  from: number;
  to: number;
  label?: string;
}

export interface SpatialArrayFrame {
  kind: 'ARRAY';
  caption?: string;
  formula?: string;
  cells: SpatialArrayCell[];
  pointers?: SpatialArrayPointer[];
  windowRange?: [number, number];
  arcs?: SpatialArrayArc[];
}

export interface SpatialGridCell {
  value: string;
  state?: SpatialVisualState;
  reason?: string;
}

export interface SpatialGridArrow {
  from: [number, number];
  to: [number, number];
  label?: string;
}

export interface SpatialGridFrame {
  kind: 'GRID';
  caption?: string;
  formula?: string;
  rowHeaders?: string[];
  colHeaders?: string[];
  rows: SpatialGridCell[][];
  arrows?: SpatialGridArrow[];
}

export interface SpatialGraphNode {
  id: string;
  label: string;
  sublabel?: string;
  x?: number;
  y?: number;
  state?: SpatialVisualState;
  reason?: string;
}

export interface SpatialGraphEdge {
  from: string;
  to: string;
  label?: string;
  state?: SpatialVisualState;
  directed?: boolean;
}

export interface SpatialTreeGraphFrame {
  kind: 'TREE' | 'GRAPH';
  caption?: string;
  formula?: string;
  nodes: SpatialGraphNode[];
  edges: SpatialGraphEdge[];
}

export interface SpatialStackItem {
  label: string;
  state?: SpatialVisualState;
  reason?: string;
}

export interface SpatialStackRejected {
  label: string;
  reason?: string;
}

export interface SpatialStackCapacity {
  used: number;
  total: number;
  unit?: string;
}

export interface SpatialStackFrame {
  kind: 'STACK';
  caption?: string;
  formula?: string;
  items: SpatialStackItem[];
  incoming?: SpatialStackItem;
  rejected?: SpatialStackRejected[];
  capacity?: SpatialStackCapacity;
}

export interface SpatialBalanceFrame {
  kind: 'BALANCE';
  caption?: string;
  formula?: string;
  leftTitle: string;
  leftItems: string[];
  leftCount: number;
  rightTitle: string;
  rightItems: string[];
  rightCount: number;
  markerLabel: string;
  passed: boolean;
}

export interface SpatialCardItem {
  title: string;
  items: string[];
  state?: SpatialVisualState;
  reason?: string;
}

export interface SpatialCardsFrame {
  kind: 'CARDS';
  caption?: string;
  formula?: string;
  cards: SpatialCardItem[];
}

export interface SpatialTimelineBar {
  id?: string;
  label: string;
  start: number;
  end: number;
  lane?: number;
  state?: SpatialVisualState;
  sublabel?: string;
  reason?: string;
}

export interface SpatialTimelineEvent {
  at: number;
  label: string;
  color?: string;
}

export interface SpatialTimelineFrame {
  kind: 'TIMELINE';
  caption?: string;
  formula?: string;
  min?: number;
  max?: number;
  unit?: string;
  laneLabels?: string[];
  bars: SpatialTimelineBar[];
  markers?: SpatialTimelineEvent[];
}

export interface SpatialCompositeFrame {
  kind: 'COMPOSITE';
  caption?: string;
  formula?: string;
  layout?: 'split' | 'stack';
  frames: SpatialVisualFrame[];
}

export type SpatialVisualFrame =
  | SpatialArrayFrame
  | SpatialGridFrame
  | SpatialTreeGraphFrame
  | SpatialStackFrame
  | SpatialBalanceFrame
  | SpatialCardsFrame
  | SpatialTimelineFrame
  | SpatialCompositeFrame;

export interface SpatialStageDto {
  phase: string;
  title?: string;
  instruction: string;
  mentalCue?: string;
  durationSeconds: number;
  actionHighlight?: string;
  visualFrame?: SpatialVisualFrame;
}

export interface SpatialPrimeDto {
  visualAnchor: string;
  geometrySummary: string;
  targetOrConstraint: string;
  components: SpatialComponentDto[];
  initialElements?: string[];
  svgVisual?: string;
}

export interface SpatialAudioScriptDto {
  intro: string;
  stages: SpatialStageDto[];
  fullNarrationText: string;
}

export interface SpatialRealityProbeDto {
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
}

export interface SpatialCodeBridgeDto {
  invariantSummary: string;
  timeComplexity: string;
  spaceComplexity: string;
  starterSnippet: string;
}

export interface SpatialMentalModelDto {
  topic: string;
  archetype: 'ARRAY_TRACK' | 'STACK_VERTICAL' | 'TREE_HIERARCHY' | 'GRID_MATRIX' | 'GRAPH_NETWORK' | 'CONCURRENCY_PIPELINE' | string;
  spatialPrime: SpatialPrimeDto;
  audioScript: SpatialAudioScriptDto;
  realityProbe: SpatialRealityProbeDto;
  codeBridge: SpatialCodeBridgeDto;
}

export interface SpatialMentalModelRequest {
  content: string;
  context?: string;
  documentTitle?: string;
  forceRegenerate?: boolean;
}

export interface GameIntuitionData {
  gameTitle: string;
  gameArchetype: 'PLATFORMER' | 'CHESS' | 'CATERPILLAR' | 'CINEMA_QUEUE' | 'KNAPSACK' | 'RACETRACK' | 'HIGHER_LOWER' | 'PUZZLE' | string;
  tagline: string;
  gamePiece: {
    name?: string;
    title?: string;
    description: string;
  };
  legalMoves: {
    name?: string;
    title?: string;
    description: string;
  };
  winCondition: {
    name?: string;
    title?: string;
    description: string;
  };
  revelation: {
    title: string;
    forwardTrap: string;
    backwardTrick: string;
  };
  codeBlueprint: Array<{
    phase: string;
    code: string;
  }>;
  simulationConfig?: {
    type?: string;
    defaultN?: number;
    defaultK?: number;
    nLabel?: string;
    kLabel?: string;
  };
}

export interface CourseDto {
  id: string;
  title: string;
  platform: string;
  description?: string;
  createdAt?: string;
  documentCount?: number;
  problemCount?: number;
}

export interface ProblemGenerationOptions {
  easyCount?: number;
  mediumCount?: number;
  hardCount?: number;
  track?: string;
}

export interface CourseDocumentDto {
  id: string;
  courseId: string;
  title: string;
  filename: string;
  fileSize?: number;
  extractedSummary?: string;
  status: 'UPLOADED' | 'GENERATING' | 'READY' | 'FAILED';
  uploadedAt: string;
  problemIds: string[];
  problems?: ProblemDto[];
  track?: string;
}

export interface UserStatsDto {
  userId: string;
  totalProblems: number;
  solvedCount: number;
  easySolved: number;
  totalEasy: number;
  mediumSolved: number;
  totalMedium: number;
  hardSolved: number;
  totalHard: number;
  solvedProblemIds: string[];
  attemptedProblemIds: string[];
  totalSubmissions: number;
  acceptedSubmissions: number;
  overallAcceptanceRate: number;
}

export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  role: 'LEARNER' | 'INSTRUCTOR' | 'ADMIN' | string;
  avatarUrl?: string | null;
}

export interface AuthResponseDto {
  token: string;
  user: UserDto;
  message?: string;
}

export interface TestCaseDto {
  id: string;
  problemId: string;
  input: string;
  expectedOutput: string;
  explanation?: string;
  sample?: boolean;
  isSample?: boolean;
}

export interface RunCodeResponseDto {
  problemId: string;
  language: string;
  status: 'ACCEPTED' | 'WRONG_ANSWER' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED' | 'COMPILATION_ERROR';
  runtimeMs: number;
  passedTestCases: number;
  totalTestCases: number;
  compileError?: string;
  testCaseResults: {
    testCaseId: string;
    input: string;
    expectedOutput: string;
    actualOutput: string;
    passed: boolean;
    runtimeMs: number;
  }[];
}

export interface SubmissionResponseDto {
  submissionId: string;
  problemId: string;
  language: string;
  status: 'ACCEPTED' | 'WRONG_ANSWER' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED' | 'COMPILATION_ERROR';
  runtimeMs: number;
  memoryMb: number;
  beatsRuntimePercentile: number;
  beatsMemoryPercentile: number;
  passedTestCases: number;
  totalTestCases: number;
  submittedAt: string;
  compileError?: string;
  failedTestCaseInput?: string;
  failedTestCaseOutput?: string;
  failedTestCaseExpected?: string;
  testCaseResults: {
    testCaseId: string;
    input: string;
    expectedOutput: string;
    actualOutput: string;
    passed: boolean;
    runtimeMs: number;
  }[];
}

export interface SubmissionRecordDto {
  id: string;
  problemId: string;
  language: string;
  code: string;
  status: string;
  runtimeMs: number;
  memoryMb: number;
  passedTestCases: number;
  totalTestCases: number;
  submittedAt: string;
  compileError?: string;
  failedTestCaseInput?: string;
  failedTestCaseOutput?: string;
  failedTestCaseExpected?: string;
}

export interface CodeDraftDto {
  problemId: string;
  language: string;
  code: string;
  updatedAt?: string;
}

// Helper to attach JWT Bearer token if user is authenticated
export const getAuthHeaders = (): Record<string, string> => {
  try {
    const token = localStorage.getItem('learning_auth_token');
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch (e) {
    // LocalStorage unavailable
  }
  return {};
};

export const api = {
  // Authentication APIs (AUTH-102 & AUTH-104)
  signup: async (fullName: string, email: string, password: string): Promise<AuthResponseDto> => {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password }),
      });
    } catch (netErr: any) {
      throw new Error('Unable to connect to authentication server. Please check your network connection.');
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Signup failed. Please try again.');
    }
    return res.json();
  },

  login: async (email: string, password: string): Promise<AuthResponseDto> => {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
    } catch (netErr: any) {
      throw new Error('Unable to connect to authentication server. Please check your network connection.');
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Invalid email or password.');
    }
    return res.json();
  },

  getCurrentUser: async (token?: string): Promise<UserDto> => {
    const activeToken = token || (typeof window !== 'undefined' ? localStorage.getItem('learning_auth_token') : null);
    if (!activeToken) throw new Error('No active session token');

    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    if (!res.ok) throw new Error('Failed to fetch authenticated user session');
    return res.json();
  },

  // List all problems with optional difficulty, tag, search, track, or courseId filters (PROD-103 & SYS-101)
  getProblems: async (params?: { difficulty?: string; tag?: string; search?: string; track?: string; courseId?: string }): Promise<ProblemDto[]> => {
    const query = new URLSearchParams();
    if (params?.difficulty) query.append('difficulty', params.difficulty);
    if (params?.tag) query.append('tag', params.tag);
    if (params?.search) query.append('search', params.search);
    if (params?.track) query.append('track', params.track);
    if (params?.courseId) query.append('courseId', params.courseId);
    const qs = query.toString() ? `?${query.toString()}` : '';
    const res = await fetch(`${API_BASE}/problems${qs}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Failed to fetch problem catalog');
    return res.json();
  },

  // Fetch problems by Track (SYS-101: SYSTEMS, DATABASE, SYS_DESIGN, ALGORITHMS)
  getTrackProblems: async (track: string = 'SYSTEMS'): Promise<ProblemDto[]> => {
    const res = await fetch(`${API_BASE}/problems/track/${encodeURIComponent(track)}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to fetch problems for track ${track}`);
    return res.json();
  },

  // Fetch problems by Course and Track (SYS-101)
  getCourseTrackProblems: async (courseId: string, track: string = 'SYSTEMS'): Promise<ProblemDto[]> => {
    const res = await fetch(`${API_BASE}/courses/${encodeURIComponent(courseId)}/problems?track=${encodeURIComponent(track)}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to fetch ${track} problems for course ${courseId}`);
    return res.json();
  },

  // Fetch problem description and metadata by ID
  getProblem: async (problemId: string = '1'): Promise<ProblemDto> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to fetch problem ${problemId}`);
    return res.json();
  },

  // Create new problem (PROD-103)
  createProblem: async (problemData: Partial<ProblemDto>): Promise<ProblemDto> => {
    const res = await fetch(`${API_BASE}/problems`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(problemData),
    });
    if (!res.ok) throw new Error('Failed to create problem');
    return res.json();
  },

  // Update existing problem (PROD-103)
  updateProblem: async (problemId: string, problemData: Partial<ProblemDto>): Promise<ProblemDto> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(problemData),
    });
    if (!res.ok) throw new Error(`Failed to update problem ${problemId}`);
    return res.json();
  },

  // Delete problem and cascade delete testcases/submissions (PROD-103)
  deleteProblem: async (problemId: string): Promise<void> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`Failed to delete problem ${problemId}`);
  },

  // Add testcase to problem (PROD-103)
  addTestCase: async (problemId: string, testCase: Partial<TestCaseDto>): Promise<TestCaseDto> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/testcases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testCase),
    });
    if (!res.ok) throw new Error(`Failed to add testcase to problem ${problemId}`);
    return res.json();
  },

  // Update existing testcase (PROD-103)
  updateTestCase: async (testCaseId: string, testCase: Partial<TestCaseDto>): Promise<TestCaseDto> => {
    const res = await fetch(`${API_BASE}/testcases/${testCaseId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testCase),
    });
    if (!res.ok) throw new Error(`Failed to update testcase ${testCaseId}`);
    return res.json();
  },

  // Delete testcase by ID (PROD-103)
  deleteTestCase: async (testCaseId: string): Promise<void> => {
    const res = await fetch(`${API_BASE}/testcases/${testCaseId}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`Failed to delete testcase ${testCaseId}`);
  },

  // Fetch sample test cases attached to problem ID (Public for editor console)
  getTestCases: async (problemId: string = '1'): Promise<TestCaseDto[]> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/testcases/samples`);
    if (!res.ok) throw new Error(`Failed to fetch test cases for problem ${problemId}`);
    return res.json();
  },

  // Fetch all test cases including hidden grading cases (Admin / Judge inspection)
  getAllTestCases: async (problemId: string = '1'): Promise<TestCaseDto[]> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/testcases`);
    if (!res.ok) throw new Error(`Failed to fetch all test cases for problem ${problemId}`);
    return res.json();
  },

  // Regenerate verified test cases alone for a problem with AI
  regenerateProblemTestCases: async (problemId: string): Promise<TestCaseDto[]> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/testcases/regenerate`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) {
      let msg = 'Failed to regenerate test cases';
      try {
        const errJson = await res.json();
        msg = errJson.message || errJson.error || msg;
      } catch {
        const text = await res.text();
        if (text) msg = text;
      }
      throw new Error(msg);
    }
    return res.json();
  },

  // Run code against sample test cases (Fast debug, no database write)
  runCode: async (problemId: string, language: string, code: string): Promise<RunCodeResponseDto> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language, code }),
    });
    if (!res.ok) throw new Error('Run code execution failed');
    return res.json();
  },

  // Submit code for full evaluation and persistent database tracking
  submitCode: async (problemId: string, language: string, code: string): Promise<SubmissionResponseDto> => {
    const res = await fetch(`${API_BASE}/submissions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ problemId, language, code }),
    });
    if (!res.ok) throw new Error('Submission evaluation failed');
    return res.json();
  },

  // Get submission history for a problem (scopes to authenticated user or passed userId)
  getSubmissions: async (problemId: string = '1', userId?: string): Promise<SubmissionRecordDto[]> => {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    const res = await fetch(`${API_BASE}/problems/${problemId}/submissions${qs}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to fetch submissions for problem ${problemId}`);
    return res.json();
  },

  // Get aggregated user statistics (scopes to authenticated user or passed userId)
  getUserStats: async (userId?: string): Promise<UserStatsDto> => {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    const res = await fetch(`${API_BASE}/users/stats${qs}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Failed to fetch user statistics');
    return res.json();
  },

  // Course & Document Management APIs
  getCourses: async (): Promise<CourseDto[]> => {
    const res = await fetch(`${API_BASE}/courses`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Failed to fetch courses');
    return res.json();
  },

  createCourse: async (course: Partial<CourseDto>): Promise<CourseDto> => {
    const res = await fetch(`${API_BASE}/courses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(course),
    });
    if (!res.ok) throw new Error('Failed to create course');
    return res.json();
  },

  deleteCourse: async (courseId: string): Promise<void> => {
    const res = await fetch(`${API_BASE}/courses/${courseId}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to delete course ${courseId}`);
  },

  getCourseDocuments: async (courseId: string, track?: string): Promise<CourseDocumentDto[]> => {
    const qs = track ? `?track=${encodeURIComponent(track)}` : '';
    const res = await fetch(`${API_BASE}/courses/${courseId}/documents${qs}`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to fetch documents for course ${courseId}`);
    return res.json();
  },

  deleteCourseDocument: async (courseId: string, docId: string): Promise<void> => {
    const res = await fetch(`${API_BASE}/courses/${courseId}/documents/${docId}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error(`Failed to delete document ${docId}`);
  },

  uploadCourseDocument: async (
    courseId: string,
    file: File,
    title?: string,
    options?: ProblemGenerationOptions
  ): Promise<CourseDocumentDto> => {
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    if (options?.track) formData.append('track', options.track);
    if (options?.easyCount !== undefined) formData.append('easyCount', String(options.easyCount));
    if (options?.mediumCount !== undefined) formData.append('mediumCount', String(options.mediumCount));
    if (options?.hardCount !== undefined) formData.append('hardCount', String(options.hardCount));

    const res = await fetch(`${API_BASE}/courses/${courseId}/documents`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
      body: formData,
    });
    if (!res.ok) throw new Error('Failed to upload document and generate AI problems');
    return res.json();
  },

  regenerateDocumentProblems: async (
    courseId: string,
    docId: string,
    options?: ProblemGenerationOptions
  ): Promise<CourseDocumentDto> => {
    const params = new URLSearchParams();
    if (options?.track) params.append('track', options.track);
    if (options?.easyCount !== undefined) params.append('easyCount', String(options.easyCount));
    if (options?.mediumCount !== undefined) params.append('mediumCount', String(options.mediumCount));
    if (options?.hardCount !== undefined) params.append('hardCount', String(options.hardCount));
    const qs = params.toString() ? `?${params.toString()}` : '';

    const res = await fetch(`${API_BASE}/courses/${courseId}/documents/${docId}/regenerate${qs}`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Failed to regenerate problems');
    return res.json();
  },

  getDocumentFileUrl: (courseId: string, docId: string, download: boolean = false): string => {
    return `${API_BASE}/courses/${courseId}/documents/${docId}/file${download ? '?download=true' : ''}`;
  },

  // Cloud Code Drafts (Multi-device & Incognito persistence)
  saveCodeDraft: async (
    problemId: string,
    language: string,
    code: string,
    keepalive: boolean = false
  ): Promise<CodeDraftDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ language, code }),
        keepalive,
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  getCodeDraft: async (problemId: string, language: string): Promise<CodeDraftDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/draft?language=${encodeURIComponent(language)}`, {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok || res.status === 204) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  deleteCodeDraft: async (problemId: string, language: string): Promise<void> => {
    try {
      await fetch(`${API_BASE}/problems/${problemId}/draft?language=${encodeURIComponent(language)}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
    } catch {
      // ignore
    }
  },

  // Dynamic Game Intuition (Persistent DB backing)
  getProblemGameIntuition: async (problemId: string): Promise<GameIntuitionData> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/game-intuition`, {
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Failed to load game intuition');
    return res.json();
  },

  regenerateGameIntuition: async (problemId: string): Promise<GameIntuitionData> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/game-intuition/regenerate`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
    });
    if (!res.ok) throw new Error('Failed to regenerate game intuition');
    return res.json();
  },

  // Cloud Whiteboard (Touchpad handwritten notes persisted in DB)
  saveProblemWhiteboard: async (problemId: string, data: string): Promise<WhiteboardDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/whiteboard`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ data }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  getProblemWhiteboard: async (problemId: string): Promise<WhiteboardDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/whiteboard`, {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok || res.status === 204) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  getAllWhiteboards: async (): Promise<WhiteboardDto[]> => {
    try {
      const res = await fetch(`${API_BASE}/problems/whiteboard/all`, {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  deleteProblemWhiteboard: async (problemId: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/whiteboard`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  // Per-user System & Custom Problem Tags (Persisted in SQL DB & Backblaze B2 Cloud)
  getUserProblemTags: async (): Promise<{
    tagsByProblem: Record<string, string[]>;
    availableTags: string[];
    systemTags?: string[];
  } | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/tags`, {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  setProblemTag: async (
    problemId: string,
    tag: string,
    enabled: boolean
  ): Promise<{
    problemId: string;
    tag: string;
    enabled: boolean;
    tagsByProblem: Record<string, string[]>;
    availableTags: string[];
    systemTags?: string[];
  } | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${encodeURIComponent(problemId)}/tags`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ tag, enabled }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  deleteUserTagGlobally: async (
    tag: string
  ): Promise<{
    deletedTag: string;
    tagsByProblem: Record<string, string[]>;
    availableTags: string[];
    systemTags?: string[];
  } | null> => {
    try {
      const res = await fetch(`${API_BASE}/problems/tags?tag=${encodeURIComponent(tag)}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  // Dedicated PDF Document Whiteboard (Per-document scratchpad persisted in DB & B2 Cloud)
  saveDocumentWhiteboard: async (docId: string, data: string): Promise<WhiteboardDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/courses/documents/${docId}/whiteboard`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ data }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  getDocumentWhiteboard: async (docId: string): Promise<WhiteboardDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/courses/documents/${docId}/whiteboard`, {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok || res.status === 204) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  deleteDocumentWhiteboard: async (docId: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/courses/documents/${docId}/whiteboard`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  defineWord: async (req: AiWordExplanationRequest): Promise<AiWordExplanationDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/ai/define-word`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(req),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  askDoubt: async (req: AiDoubtChatRequest): Promise<AiDoubtChatResponse | null> => {
    try {
      const res = await fetch(`${API_BASE}/ai/ask-doubt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(req),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  getSpatialMentalModel: async (req: SpatialMentalModelRequest): Promise<SpatialMentalModelDto | null> => {
    try {
      const res = await fetch(`${API_BASE}/ai/mental-model`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(req),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  // Problem Illustrations & Diagrams Catalog (Persisted in DB & Backblaze B2)
  getProblemIllustrations: async (problemId: string): Promise<ProblemIllustrationDto[]> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/illustrations`, {
        headers: { ...getAuthHeaders() },
      });
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  uploadProblemIllustration: async (problemId: string, file: File, title?: string): Promise<ProblemIllustrationDto> => {
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);

    const res = await fetch(`${API_BASE}/problems/${problemId}/illustrations`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
      body: formData,
    });
    if (!res.ok) {
      let errMessage = 'Failed to upload illustration';
      try {
        const errJson = await res.json();
        errMessage = errJson.message || errJson.error || errMessage;
      } catch {
        try {
          const errText = await res.text();
          if (errText) errMessage = errText;
        } catch {
          // ignore
        }
      }
      throw new Error(errMessage);
    }
    return res.json();
  },

  updateProblemIllustrationTitle: async (problemId: string, illustrationId: string, title: string): Promise<ProblemIllustrationDto> => {
    const res = await fetch(`${API_BASE}/problems/${problemId}/illustrations/${illustrationId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) throw new Error('Failed to update illustration title');
    return res.json();
  },

  deleteProblemIllustration: async (problemId: string, illustrationId: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${problemId}/illustrations/${illustrationId}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders() },
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  getIllustrationRawUrl: (problemId: string, illustrationId: string): string => {
    return `${API_BASE}/problems/${problemId}/illustrations/${illustrationId}/raw`;
  },
};

export default api;
