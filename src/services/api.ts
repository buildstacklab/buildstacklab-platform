const API_BASE = typeof window !== 'undefined' ? '/api' : 'http://localhost:8080/api';

export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface ProblemDto {
  id: string;
  title: string;
  slug: string;
  difficulty: Difficulty;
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

interface AiWordExplanationRequest {
  word: string;
  context?: string;
  documentTitle?: string;
}

export interface ChatMessageDto {
  role: 'user' | 'assistant';
  content: string;
}

interface AiDoubtChatRequest {
  word: string;
  context?: string;
  documentTitle?: string;
  question: string;
  history?: ChatMessageDto[];
}

interface AiDoubtChatResponse {
  reply: string;
}

interface SpatialComponentDto {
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

interface SpatialArrayPointer {
  index: number;
  name: string;
  color?: string;
}

interface SpatialArrayArc {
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

interface SpatialGridArrow {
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

interface SpatialStackRejected {
  label: string;
  reason?: string;
}

interface SpatialStackCapacity {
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

interface SpatialTimelineEvent {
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

interface SpatialPrimeDto {
  visualAnchor: string;
  geometrySummary: string;
  targetOrConstraint: string;
  components: SpatialComponentDto[];
  initialElements?: string[];
  svgVisual?: string;
}

interface SpatialAudioScriptDto {
  intro: string;
  stages: SpatialStageDto[];
  fullNarrationText: string;
}

interface SpatialRealityProbeDto {
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
}

interface SpatialCodeBridgeDto {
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
  gamePiece: { name?: string; title?: string; description: string };
  legalMoves: { name?: string; title?: string; description: string };
  winCondition: { name?: string; title?: string; description: string };
  revelation: { title: string; forwardTrap: string; backwardTrick: string };
  codeBlueprint: Array<{ phase: string; code: string }>;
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

interface AuthResponseDto {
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

export interface TestCaseResultDto {
  testCaseId: string;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  runtimeMs: number;
}

export interface RunCodeResponseDto {
  problemId: string;
  language: string;
  status: 'ACCEPTED' | 'WRONG_ANSWER' | 'RUNTIME_ERROR' | 'TIME_LIMIT_EXCEEDED' | 'COMPILATION_ERROR';
  runtimeMs: number;
  passedTestCases: number;
  totalTestCases: number;
  compileError?: string;
  testCaseResults: TestCaseResultDto[];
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
  testCaseResults: TestCaseResultDto[];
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

type UserTagsSnapshot = {
  tagsByProblem: Record<string, string[]>;
  availableTags: string[];
  systemTags?: string[];
};

const getAuthHeaders = (): Record<string, string> => {
  try {
    const token = localStorage.getItem('learning_auth_token');
    if (token) return { Authorization: `Bearer ${token}` };
  } catch {
    // LocalStorage unavailable
  }
  return {};
};

const parseError = async (res: Response, fallback: string): Promise<string> => {
  try {
    const errJson = await res.json();
    return errJson?.message || errJson?.error || fallback;
  } catch {
    try {
      const text = await res.text();
      return text || fallback;
    } catch {
      return fallback;
    }
  }
};

const buildHeaders = (body: unknown, isPublic = false, extraHeaders?: HeadersInit): HeadersInit => ({
  ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}),
  ...(!isPublic ? getAuthHeaders() : {}),
  ...extraHeaders,
});

const request = async <T>(
  path: string,
  fallbackError: string,
  init: RequestInit = {},
  isPublic = false
): Promise<T> => {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: buildHeaders(init.body, isPublic, init.headers),
  });
  if (!res.ok) throw new Error(await parseError(res, fallbackError));
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
};

const tryRequest = async <T>(path: string, fallback: T, init: RequestInit = {}): Promise<T> => {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: buildHeaders(init.body, false, init.headers),
    });
    if (!res.ok || res.status === 204) return fallback;
    const text = await res.text();
    return (text ? JSON.parse(text) : fallback) as T;
  } catch {
    return fallback;
  }
};

const authPost = async (path: string, body: unknown, fallbackError: string): Promise<AuthResponseDto> => {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Unable to connect to authentication server. Please check your network connection.');
  }
  if (!res.ok) throw new Error(await parseError(res, fallbackError));
  return res.json();
};

export const api = {
  // Authentication APIs
  signup: (fullName: string, email: string, password: string): Promise<AuthResponseDto> =>
    authPost('/auth/signup', { fullName, email, password }, 'Signup failed. Please try again.'),

  login: (email: string, password: string): Promise<AuthResponseDto> =>
    authPost('/auth/login', { email, password }, 'Invalid email or password.'),

  getCurrentUser: async (token?: string): Promise<UserDto> => {
    const activeToken = token || (typeof window !== 'undefined' ? localStorage.getItem('learning_auth_token') : null);
    if (!activeToken) throw new Error('No active session token');
    return request<UserDto>('/auth/me', 'Failed to fetch authenticated user session', {
      headers: { Authorization: `Bearer ${activeToken}` },
    }, true);
  },

  // Problem & Testcase APIs
  getCourseTrackProblems: (courseId: string, track: string = 'SYSTEMS'): Promise<ProblemDto[]> =>
    request(`/courses/${encodeURIComponent(courseId)}/problems?track=${encodeURIComponent(track)}`, `Failed to fetch ${track} problems for course ${courseId}`),

  getProblem: (problemId: string = '1'): Promise<ProblemDto> =>
    request(`/problems/${encodeURIComponent(problemId)}`, `Failed to fetch problem ${problemId}`),

  createProblem: (problemData: Partial<ProblemDto>): Promise<ProblemDto> =>
    request('/problems', 'Failed to create problem', { method: 'POST', body: JSON.stringify(problemData) }),

  addTestCase: (problemId: string, testCase: Partial<TestCaseDto>): Promise<TestCaseDto> =>
    request(`/problems/${encodeURIComponent(problemId)}/testcases`, `Failed to add testcase to problem ${problemId}`, { method: 'POST', body: JSON.stringify(testCase) }),

  getTestCases: (problemId: string = '1'): Promise<TestCaseDto[]> =>
    request(`/problems/${encodeURIComponent(problemId)}/testcases/samples`, `Failed to fetch test cases for problem ${problemId}`),

  regenerateProblemTestCases: (problemId: string): Promise<TestCaseDto[]> =>
    request(`/problems/${encodeURIComponent(problemId)}/testcases/regenerate`, 'Failed to regenerate test cases', { method: 'POST' }),

  // Code Execution & Submissions
  runCode: (problemId: string, language: string, code: string): Promise<RunCodeResponseDto> =>
    request(`/problems/${encodeURIComponent(problemId)}/run`, 'Run code execution failed', { method: 'POST', body: JSON.stringify({ language, code }) }),

  submitCode: (problemId: string, language: string, code: string): Promise<SubmissionResponseDto> =>
    request('/submissions', 'Submission evaluation failed', { method: 'POST', body: JSON.stringify({ problemId, language, code }) }),

  getSubmissions: (problemId: string = '1', userId?: string): Promise<SubmissionRecordDto[]> => {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return request(`/problems/${encodeURIComponent(problemId)}/submissions${qs}`, `Failed to fetch submissions for problem ${problemId}`);
  },

  getUserStats: (userId?: string): Promise<UserStatsDto> => {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return request(`/users/stats${qs}`, 'Failed to fetch user statistics');
  },

  // Course & Document Management APIs
  getCourses: (): Promise<CourseDto[]> =>
    request('/courses', 'Failed to fetch courses'),

  createCourse: (course: Partial<CourseDto>): Promise<CourseDto> =>
    request('/courses', 'Failed to create course', { method: 'POST', body: JSON.stringify(course) }),

  updateCourse: (courseId: string, course: Partial<CourseDto>): Promise<CourseDto> =>
    request(`/courses/${encodeURIComponent(courseId)}`, `Failed to update course ${courseId}`, { method: 'PUT', body: JSON.stringify(course) }),

  deleteCourse: (courseId: string): Promise<void> =>
    request(`/courses/${encodeURIComponent(courseId)}`, `Failed to delete course ${courseId}`, { method: 'DELETE' }),

  getCourseDocuments: (courseId: string, track?: string): Promise<CourseDocumentDto[]> => {
    const qs = track ? `?track=${encodeURIComponent(track)}` : '';
    return request(`/courses/${encodeURIComponent(courseId)}/documents${qs}`, `Failed to fetch documents for course ${courseId}`);
  },

  deleteCourseDocument: (courseId: string, docId: string): Promise<void> =>
    request(`/courses/${encodeURIComponent(courseId)}/documents/${encodeURIComponent(docId)}`, `Failed to delete document ${docId}`, { method: 'DELETE' }),

  uploadCourseDocument: (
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
    return request(`/courses/${encodeURIComponent(courseId)}/documents`, 'Failed to upload document and generate AI problems', { method: 'POST', body: formData });
  },

  getDocumentFileUrl: (courseId: string, docId: string, download: boolean = false): string =>
    `${API_BASE}/courses/${courseId}/documents/${docId}/file${download ? '?download=true' : ''}`,

  // Cloud Code Drafts
  saveCodeDraft: (problemId: string, language: string, code: string, keepalive: boolean = false): Promise<CodeDraftDto | null> =>
    tryRequest(`/problems/${encodeURIComponent(problemId)}/draft`, null, { method: 'PUT', body: JSON.stringify({ language, code }), keepalive }),

  getCodeDraft: (problemId: string, language?: string): Promise<CodeDraftDto | null> => {
    const qs = language ? `?language=${encodeURIComponent(language)}` : '';
    return tryRequest(`/problems/${encodeURIComponent(problemId)}/draft${qs}`, null);
  },

  deleteCodeDraft: async (problemId: string, language: string): Promise<void> => {
    await tryRequest(`/problems/${encodeURIComponent(problemId)}/draft?language=${encodeURIComponent(language)}`, null, { method: 'DELETE' });
  },

  // Dynamic Game Intuition
  getProblemGameIntuition: (problemId: string): Promise<GameIntuitionData> =>
    request(`/problems/${encodeURIComponent(problemId)}/game-intuition`, 'Failed to load game intuition'),

  regenerateGameIntuition: (problemId: string): Promise<GameIntuitionData> =>
    request(`/problems/${encodeURIComponent(problemId)}/game-intuition/regenerate`, 'Failed to regenerate game intuition', { method: 'POST' }),

  // Cloud Whiteboards
  saveProblemWhiteboard: (problemId: string, data: string): Promise<WhiteboardDto | null> =>
    tryRequest(`/problems/${encodeURIComponent(problemId)}/whiteboard`, null, { method: 'PUT', body: JSON.stringify({ data }) }),

  getProblemWhiteboard: (problemId: string): Promise<WhiteboardDto | null> =>
    tryRequest(`/problems/${encodeURIComponent(problemId)}/whiteboard`, null),

  getAllWhiteboards: (): Promise<WhiteboardDto[]> =>
    tryRequest('/problems/whiteboard/all', []),

  saveDocumentWhiteboard: (docId: string, data: string): Promise<WhiteboardDto | null> =>
    tryRequest(`/courses/documents/${encodeURIComponent(docId)}/whiteboard`, null, { method: 'PUT', body: JSON.stringify({ data }) }),

  getDocumentWhiteboard: (docId: string): Promise<WhiteboardDto | null> =>
    tryRequest(`/courses/documents/${encodeURIComponent(docId)}/whiteboard`, null),

  // Problem Tags
  getUserProblemTags: (): Promise<UserTagsSnapshot | null> =>
    tryRequest('/problems/tags', null),

  setProblemTag: (problemId: string, tag: string, enabled: boolean): Promise<(UserTagsSnapshot & { problemId: string; tag: string; enabled: boolean }) | null> =>
    tryRequest(`/problems/${encodeURIComponent(problemId)}/tags`, null, { method: 'PUT', body: JSON.stringify({ tag, enabled }) }),

  deleteUserTagGlobally: (tag: string): Promise<(UserTagsSnapshot & { deletedTag: string }) | null> =>
    tryRequest(`/problems/tags?tag=${encodeURIComponent(tag)}`, null, { method: 'DELETE' }),

  // AI Endpoints
  defineWord: (req: AiWordExplanationRequest): Promise<AiWordExplanationDto | null> =>
    tryRequest('/ai/define-word', null, { method: 'POST', body: JSON.stringify(req) }),

  askDoubt: (req: AiDoubtChatRequest): Promise<AiDoubtChatResponse | null> =>
    tryRequest('/ai/ask-doubt', null, { method: 'POST', body: JSON.stringify(req) }),

  getSpatialMentalModel: (req: SpatialMentalModelRequest): Promise<SpatialMentalModelDto | null> =>
    tryRequest('/ai/mental-model', null, { method: 'POST', body: JSON.stringify(req) }),

  // Problem Illustrations
  getProblemIllustrations: (problemId: string): Promise<ProblemIllustrationDto[]> =>
    tryRequest(`/problems/${encodeURIComponent(problemId)}/illustrations`, []),

  uploadProblemIllustration: (problemId: string, file: File, title?: string): Promise<ProblemIllustrationDto> => {
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    return request(`/problems/${encodeURIComponent(problemId)}/illustrations`, 'Failed to upload illustration', { method: 'POST', body: formData });
  },

  updateProblemIllustrationTitle: (problemId: string, illustrationId: string, title: string): Promise<ProblemIllustrationDto> =>
    request(`/problems/${encodeURIComponent(problemId)}/illustrations/${encodeURIComponent(illustrationId)}`, 'Failed to update illustration title', { method: 'PATCH', body: JSON.stringify({ title }) }),

  deleteProblemIllustration: async (problemId: string, illustrationId: string): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/problems/${encodeURIComponent(problemId)}/illustrations/${encodeURIComponent(illustrationId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },
};

export default api;
