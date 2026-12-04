import { BuildStackTransport } from './transport';

const API_BASE = typeof window !== 'undefined' ? '/api' : 'http://localhost:8080/api';
const ORIGIN_BASE = typeof window !== 'undefined' ? '' : 'http://localhost:8080';

export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface ProblemDto {
  id: string;
  title: string;
  slug: string;
  difficulty: Difficulty;
  description: string;
  constraints: string[];
  track?: 'ALGORITHMS' | 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN' | 'SDK';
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
  logs?: string[];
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
  logs?: string[];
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

const transport = new BuildStackTransport({
  baseUrl: API_BASE,
  getDefaultHeaders: (opts) => (opts.skipAuth ? undefined : getAuthHeaders()),
});

const rootTransport = new BuildStackTransport({
  baseUrl: ORIGIN_BASE,
  getDefaultHeaders: (opts) => (opts.skipAuth ? undefined : getAuthHeaders()),
});

const authPost = async (path: string, body: unknown, fallbackError: string): Promise<AuthResponseDto> => {
  try {
    return await transport.request<AuthResponseDto>('POST', path, {
      body,
      skipAuth: true,
      fallbackError,
    });
  } catch (err: unknown) {
    if (err instanceof TypeError) {
      throw new Error('Unable to connect to authentication server. Please check your network connection.');
    }
    throw err;
  }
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
    return transport.request<UserDto>('GET', '/auth/me', {
      skipAuth: true,
      fallbackError: 'Failed to fetch authenticated user session',
      headers: { Authorization: `Bearer ${activeToken}` },
    });
  },

  // Problem & Testcase APIs
  getCourseTrackProblems: (courseId: string, track?: string): Promise<ProblemDto[]> =>
    transport.request('GET', `/courses/${encodeURIComponent(courseId)}/problems`, {
      query: track ? { track } : undefined,
      fallbackError: `Failed to fetch ${track || 'all'} problems for course ${courseId}`,
    }),

  getProblem: (problemId: string = '1'): Promise<ProblemDto> =>
    transport.request('GET', `/problems/${encodeURIComponent(problemId)}`, {
      fallbackError: `Failed to fetch problem ${problemId}`,
    }),

  createProblem: (problemData: Partial<ProblemDto>): Promise<ProblemDto> =>
    transport.request('POST', '/problems', {
      body: problemData,
      fallbackError: 'Failed to create problem',
    }),

  addTestCase: (problemId: string, testCase: Partial<TestCaseDto>): Promise<TestCaseDto> =>
    transport.request('POST', `/problems/${encodeURIComponent(problemId)}/testcases`, {
      body: testCase,
      fallbackError: `Failed to add testcase to problem ${problemId}`,
    }),

  getTestCases: (problemId: string = '1'): Promise<TestCaseDto[]> =>
    transport.request('GET', `/problems/${encodeURIComponent(problemId)}/testcases/samples`, {
      fallbackError: `Failed to fetch test cases for problem ${problemId}`,
    }),

  regenerateProblemTestCases: (problemId: string): Promise<TestCaseDto[]> =>
    transport.request('POST', `/problems/${encodeURIComponent(problemId)}/testcases/regenerate`, {
      fallbackError: 'Failed to regenerate test cases',
    }),

  // Code Execution & Submissions
  runCode: (problemId: string, language: string, code: string): Promise<RunCodeResponseDto> =>
    transport.request('POST', `/problems/${encodeURIComponent(problemId)}/run`, {
      body: { language, code },
      fallbackError: 'Run code execution failed',
    }),

  submitCode: (problemId: string, language: string, code: string): Promise<SubmissionResponseDto> =>
    transport.request('POST', '/submissions', {
      body: { problemId, language, code },
      fallbackError: 'Submission evaluation failed',
    }),

  getSubmissions: (problemId: string = '1', userId?: string): Promise<SubmissionRecordDto[]> =>
    transport.request('GET', `/problems/${encodeURIComponent(problemId)}/submissions`, {
      query: { userId },
      fallbackError: `Failed to fetch submissions for problem ${problemId}`,
    }),

  getUserStats: (userId?: string): Promise<UserStatsDto> =>
    transport.request('GET', '/users/stats', {
      query: { userId },
      fallbackError: 'Failed to fetch user statistics',
    }),

  // Course & Document Management APIs
  getCourses: (): Promise<CourseDto[]> =>
    transport.request('GET', '/courses', { fallbackError: 'Failed to fetch courses' }),

  createCourse: (course: Partial<CourseDto>): Promise<CourseDto> =>
    transport.request('POST', '/courses', {
      body: course,
      fallbackError: 'Failed to create course',
    }),

  updateCourse: (courseId: string, course: Partial<CourseDto>): Promise<CourseDto> =>
    transport.request('PUT', `/courses/${encodeURIComponent(courseId)}`, {
      body: course,
      fallbackError: `Failed to update course ${courseId}`,
    }),

  deleteCourse: (courseId: string): Promise<void> =>
    transport.request('DELETE', `/courses/${encodeURIComponent(courseId)}`, {
      fallbackError: `Failed to delete course ${courseId}`,
    }),

  getCourseDocuments: (courseId: string, track?: string): Promise<CourseDocumentDto[]> =>
    transport.request('GET', `/courses/${encodeURIComponent(courseId)}/documents`, {
      query: track ? { track } : undefined,
      fallbackError: `Failed to fetch documents for course ${courseId}`,
    }),

  deleteCourseDocument: (courseId: string, docId: string): Promise<void> =>
    transport.request('DELETE', `/courses/${encodeURIComponent(courseId)}/documents/${encodeURIComponent(docId)}`, {
      fallbackError: `Failed to delete document ${docId}`,
    }),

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
    return transport.request('POST', `/courses/${encodeURIComponent(courseId)}/documents`, {
      body: formData,
      fallbackError: 'Failed to upload document and generate AI problems',
    });
  },

  getDocumentFileUrl: (courseId: string, docId: string, download: boolean = false): string =>
    transport.buildUrl(
      `/courses/${encodeURIComponent(courseId)}/documents/${encodeURIComponent(docId)}/file`,
      download ? { download: true } : undefined
    ),

  // Cloud Code Drafts
  saveCodeDraft: (problemId: string, language: string, code: string, keepalive: boolean = false): Promise<CodeDraftDto | null> =>
    transport.tryRequest('PUT', `/problems/${encodeURIComponent(problemId)}/draft`, null, {
      body: { language, code },
      keepalive,
    }),

  getCodeDraft: (problemId: string, language?: string): Promise<CodeDraftDto | null> =>
    transport.tryRequest('GET', `/problems/${encodeURIComponent(problemId)}/draft`, null, {
      query: { language },
    }),

  deleteCodeDraft: async (problemId: string, language: string): Promise<void> => {
    await transport.tryRequest('DELETE', `/problems/${encodeURIComponent(problemId)}/draft`, null, {
      query: { language },
    });
  },

  // Dynamic Game Intuition
  getProblemGameIntuition: (problemId: string): Promise<GameIntuitionData> =>
    transport.request('GET', `/problems/${encodeURIComponent(problemId)}/game-intuition`, {
      fallbackError: 'Failed to load game intuition',
    }),

  regenerateGameIntuition: (problemId: string): Promise<GameIntuitionData> =>
    transport.request('POST', `/problems/${encodeURIComponent(problemId)}/game-intuition/regenerate`, {
      fallbackError: 'Failed to regenerate game intuition',
    }),

  // Cloud Whiteboards
  saveProblemWhiteboard: (problemId: string, data: string): Promise<WhiteboardDto | null> =>
    transport.tryRequest('PUT', `/problems/${encodeURIComponent(problemId)}/whiteboard`, null, {
      body: { data },
    }),

  getProblemWhiteboard: (problemId: string): Promise<WhiteboardDto | null> =>
    transport.tryRequest('GET', `/problems/${encodeURIComponent(problemId)}/whiteboard`, null),

  getAllWhiteboards: (): Promise<WhiteboardDto[]> =>
    transport.tryRequest('GET', '/problems/whiteboard/all', []),

  saveDocumentWhiteboard: (docId: string, data: string): Promise<WhiteboardDto | null> =>
    transport.tryRequest('PUT', `/courses/documents/${encodeURIComponent(docId)}/whiteboard`, null, {
      body: { data },
    }),

  getDocumentWhiteboard: (docId: string): Promise<WhiteboardDto | null> =>
    transport.tryRequest('GET', `/courses/documents/${encodeURIComponent(docId)}/whiteboard`, null),

  // Problem Tags
  getUserProblemTags: (): Promise<UserTagsSnapshot | null> =>
    transport.tryRequest('GET', '/problems/tags', null),

  setProblemTag: (problemId: string, tag: string, enabled: boolean): Promise<(UserTagsSnapshot & { problemId: string; tag: string; enabled: boolean }) | null> =>
    transport.tryRequest('PUT', `/problems/${encodeURIComponent(problemId)}/tags`, null, {
      body: { tag, enabled },
    }),

  deleteUserTagGlobally: (tag: string): Promise<(UserTagsSnapshot & { deletedTag: string }) | null> =>
    transport.tryRequest('DELETE', '/problems/tags', null, {
      query: { tag },
    }),

  // AI Endpoints
  defineWord: (req: AiWordExplanationRequest): Promise<AiWordExplanationDto | null> =>
    transport.tryRequest('POST', '/ai/define-word', null, { body: req }),

  askDoubt: (req: AiDoubtChatRequest): Promise<AiDoubtChatResponse | null> =>
    transport.tryRequest('POST', '/ai/ask-doubt', null, { body: req }),

  getSpatialMentalModel: (req: SpatialMentalModelRequest): Promise<SpatialMentalModelDto | null> =>
    transport.tryRequest('POST', '/ai/mental-model', null, { body: req }),

  // OpenAPI Contract Spec
  getOpenApiSpec: (): Promise<Record<string, unknown> | null> =>
    rootTransport.tryRequest<Record<string, unknown> | null>('GET', '/v3/api-docs', null),

  // Problem Illustrations
  getProblemIllustrations: (problemId: string): Promise<ProblemIllustrationDto[]> =>
    transport.tryRequest('GET', `/problems/${encodeURIComponent(problemId)}/illustrations`, []),

  uploadProblemIllustration: (problemId: string, file: File, title?: string): Promise<ProblemIllustrationDto> => {
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    return transport.request('POST', `/problems/${encodeURIComponent(problemId)}/illustrations`, {
      body: formData,
      fallbackError: 'Failed to upload illustration',
    });
  },

  updateProblemIllustrationTitle: (problemId: string, illustrationId: string, title: string): Promise<ProblemIllustrationDto> =>
    transport.request('PATCH', `/problems/${encodeURIComponent(problemId)}/illustrations/${encodeURIComponent(illustrationId)}`, {
      body: { title },
      fallbackError: 'Failed to update illustration title',
    }),

  deleteProblemIllustration: async (problemId: string, illustrationId: string): Promise<boolean> => {
    try {
      await transport.request('DELETE', `/problems/${encodeURIComponent(problemId)}/illustrations/${encodeURIComponent(illustrationId)}`);
      return true;
    } catch {
      return false;
    }
  },
};

export default api;
