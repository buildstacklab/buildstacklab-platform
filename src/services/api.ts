import {
  createBuildStackClient,
  FetchError,
  type Course as SdkCourse,
  type InitOverrideFunction,
  type Problem as SdkProblem,
  type TestCase as SdkTestCase,
} from '../sdk';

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

const readAuthToken = (): string | null => {
  try {
    return localStorage.getItem('learning_auth_token');
  } catch {
    return null;
  }
};

/** Shared OpenAPI-generated TypeScript SDK client used by the frontend app. */
export const sdkClient = createBuildStackClient({
  baseUrl: ORIGIN_BASE,
  token: readAuthToken,
});

/**
 * Recursively converts OpenAPI-decoded Date/Set instances back to JSON-compatible
 * ISO-8601 strings and arrays so existing React components and utilities work seamlessly.
 */
const normalizeDto = <T>(value: unknown): T => {
  if (value instanceof Date) {
    return value.toISOString() as unknown as T;
  }
  if (value instanceof Set) {
    return Array.from(value, (item) => normalizeDto(item)) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeDto(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = entry === undefined ? undefined : normalizeDto(entry);
    }
    return out as T;
  }
  return value as T;
};

const withoutAuthInit: InitOverrideFunction = async ({ init }) => {
  const headers = { ...(init.headers as Record<string, string> | undefined) };
  delete headers.Authorization;
  delete headers.authorization;
  return { ...init, headers };
};

const toSdkCourse = (course: Partial<CourseDto>): SdkCourse => {
  const { createdAt, ...rest } = course;
  return {
    ...rest,
    ...(createdAt ? { createdAt: new Date(createdAt) } : {}),
  } as SdkCourse;
};

const authRequest = async (operation: () => Promise<unknown>): Promise<AuthResponseDto> => {
  try {
    return normalizeDto<AuthResponseDto>(await operation());
  } catch (err: unknown) {
    if (err instanceof TypeError || err instanceof FetchError) {
      throw new Error('Unable to connect to authentication server. Please check your network connection.');
    }
    throw err;
  }
};

export const api = {
  // Authentication APIs
  signup: (fullName: string, email: string, password: string): Promise<AuthResponseDto> =>
    authRequest(() => sdkClient.auth.signup({ signUpRequest: { fullName, email, password } }, withoutAuthInit)),

  login: (email: string, password: string): Promise<AuthResponseDto> =>
    authRequest(() => sdkClient.auth.login({ loginRequest: { email, password } }, withoutAuthInit)),

  getCurrentUser: async (token?: string): Promise<UserDto> => {
    const activeToken = token || readAuthToken();
    if (!activeToken) throw new Error('No active session token');
    return normalizeDto<UserDto>(await sdkClient.getCurrentUser(activeToken));
  },

  // Problem & Testcase APIs
  getCourseTrackProblems: async (courseId: string, track?: string): Promise<ProblemDto[]> =>
    normalizeDto<ProblemDto[]>(await sdkClient.courses.getCourseProblems({ id: courseId, track })),

  getProblem: async (problemId: string = '1'): Promise<ProblemDto> =>
    normalizeDto<ProblemDto>(await sdkClient.problems.getProblemById({ id: problemId })),

  createProblem: async (problemData: Partial<ProblemDto>): Promise<ProblemDto> =>
    normalizeDto<ProblemDto>(await sdkClient.problems.createProblem({ problem: problemData as SdkProblem })),

  addTestCase: async (problemId: string, testCase: Partial<TestCaseDto>): Promise<TestCaseDto> =>
    normalizeDto<TestCaseDto>(
      await sdkClient.testCases.addTestCase({ problemId, testCase: testCase as SdkTestCase })
    ),

  getTestCases: async (problemId: string = '1'): Promise<TestCaseDto[]> =>
    normalizeDto<TestCaseDto[]>(await sdkClient.testCases.getSampleTestCases({ problemId })),

  regenerateProblemTestCases: async (problemId: string): Promise<TestCaseDto[]> =>
    normalizeDto<TestCaseDto[]>(await sdkClient.testCases.regenerateTestCases({ problemId })),

  // Code Execution & Submissions
  runCode: async (problemId: string, language: string, code: string): Promise<RunCodeResponseDto> =>
    normalizeDto<RunCodeResponseDto>(
      await sdkClient.problems.runCode({ id: problemId, runCodeRequest: { language, code } })
    ),

  submitCode: async (problemId: string, language: string, code: string): Promise<SubmissionResponseDto> =>
    normalizeDto<SubmissionResponseDto>(
      await sdkClient.submissions.submitCode({ submitCodeRequest: { problemId, language, code } })
    ),

  getSubmissions: async (problemId: string = '1', userId?: string): Promise<SubmissionRecordDto[]> =>
    normalizeDto<SubmissionRecordDto[]>(
      await sdkClient.submissions.getSubmissionsByProblemId({ problemId, userId })
    ),

  getUserStats: async (userId?: string): Promise<UserStatsDto> =>
    normalizeDto<UserStatsDto>(await sdkClient.submissions.getUserStats({ userId })),

  // Course & Document Management APIs
  getCourses: async (): Promise<CourseDto[]> =>
    normalizeDto<CourseDto[]>(await sdkClient.courses.getAllCourses()),

  createCourse: async (course: Partial<CourseDto>): Promise<CourseDto> =>
    normalizeDto<CourseDto>(await sdkClient.courses.createCourse({ course: toSdkCourse(course) })),

  updateCourse: async (courseId: string, course: Partial<CourseDto>): Promise<CourseDto> =>
    normalizeDto<CourseDto>(
      await sdkClient.courses.updateCourse({ id: courseId, course: toSdkCourse(course) })
    ),

  deleteCourse: (courseId: string): Promise<void> =>
    sdkClient.courses.deleteCourse({ id: courseId }),

  getCourseDocuments: async (courseId: string, track?: string): Promise<CourseDocumentDto[]> =>
    normalizeDto<CourseDocumentDto[]>(await sdkClient.courses.getCourseDocuments({ id: courseId, track })),

  deleteCourseDocument: (courseId: string, docId: string): Promise<void> =>
    sdkClient.courses.deleteDocument({ id: courseId, docId }),

  uploadCourseDocument: async (
    courseId: string,
    file: File,
    title?: string,
    options?: ProblemGenerationOptions
  ): Promise<CourseDocumentDto> =>
    normalizeDto<CourseDocumentDto>(
      await sdkClient.courses.uploadDocument({
        id: courseId,
        file,
        title,
        track: options?.track,
        easyCount: options?.easyCount,
        mediumCount: options?.mediumCount,
        hardCount: options?.hardCount,
      })
    ),

  getDocumentFileUrl: (courseId: string, docId: string, download: boolean = false): string =>
    sdkClient.buildUrl(
      `/api/courses/${encodeURIComponent(courseId)}/documents/${encodeURIComponent(docId)}/file`,
      download ? { download: true } : undefined
    ),

  // Cloud Code Drafts
  saveCodeDraft: (
    problemId: string,
    language: string,
    code: string,
    keepalive: boolean = false
  ): Promise<CodeDraftDto | null> =>
    sdkClient.tryCall(
      async () =>
        normalizeDto<CodeDraftDto>(
          await sdkClient.problems.saveDraft(
            { id: problemId, codeDraftRequest: { language, code } },
            keepalive ? { keepalive: true } : undefined
          )
        ),
      null
    ),

  getCodeDraft: (problemId: string, language?: string): Promise<CodeDraftDto | null> =>
    sdkClient.tryCall(async () => {
      const draft = await sdkClient.problems.getDraft({ id: problemId, language });
      return draft ? normalizeDto<CodeDraftDto>(draft) : null;
    }, null),

  deleteCodeDraft: (problemId: string, language: string): Promise<void> =>
    sdkClient.tryCall(() => sdkClient.problems.deleteDraft({ id: problemId, language }), undefined),

  // Dynamic Game Intuition
  getProblemGameIntuition: async (problemId: string): Promise<GameIntuitionData> =>
    (await sdkClient.problems.getGameIntuition({ id: problemId })) as GameIntuitionData,

  regenerateGameIntuition: async (problemId: string): Promise<GameIntuitionData> =>
    (await sdkClient.problems.regenerateGameIntuition({ id: problemId })) as GameIntuitionData,

  // Cloud Whiteboards
  saveProblemWhiteboard: (problemId: string, data: string): Promise<WhiteboardDto | null> =>
    sdkClient.tryCall(
      async () =>
        normalizeDto<WhiteboardDto>(
          await sdkClient.problems.saveWhiteboard({ id: problemId, problemWhiteboardRequest: { data } })
        ),
      null
    ),

  getProblemWhiteboard: (problemId: string): Promise<WhiteboardDto | null> =>
    sdkClient.tryCall(async () => {
      const wb = await sdkClient.problems.getWhiteboard({ id: problemId });
      return wb ? normalizeDto<WhiteboardDto>(wb) : null;
    }, null),

  getAllWhiteboards: (): Promise<WhiteboardDto[]> =>
    sdkClient.tryCall(async () => normalizeDto<WhiteboardDto[]>(await sdkClient.problems.getAllWhiteboards()), []),

  saveDocumentWhiteboard: (docId: string, data: string): Promise<WhiteboardDto | null> =>
    sdkClient.tryCall(
      async () =>
        normalizeDto<WhiteboardDto>(
          await sdkClient.courses.saveDocumentWhiteboard({ docId, problemWhiteboardRequest: { data } })
        ),
      null
    ),

  getDocumentWhiteboard: (docId: string): Promise<WhiteboardDto | null> =>
    sdkClient.tryCall(async () => {
      const wb = await sdkClient.courses.getDocumentWhiteboard({ docId });
      return wb ? normalizeDto<WhiteboardDto>(wb) : null;
    }, null),

  // Problem Tags
  getUserProblemTags: (): Promise<UserTagsSnapshot | null> =>
    sdkClient.tryCall(() => sdkClient.problems.getAllUserTags() as Promise<UserTagsSnapshot>, null),

  setProblemTag: (
    problemId: string,
    tag: string,
    enabled: boolean
  ): Promise<(UserTagsSnapshot & { problemId: string; tag: string; enabled: boolean }) | null> =>
    sdkClient.tryCall(
      () =>
        sdkClient.problems.setProblemTag({
          id: problemId,
          problemTagRequest: { tag, enabled },
        }) as Promise<UserTagsSnapshot & { problemId: string; tag: string; enabled: boolean }>,
      null
    ),

  deleteUserTagGlobally: (tag: string): Promise<(UserTagsSnapshot & { deletedTag: string }) | null> =>
    sdkClient.tryCall(
      () =>
        sdkClient.problems.deleteUserTagGlobally({ tag }) as Promise<
          UserTagsSnapshot & { deletedTag: string }
        >,
      null
    ),

  // AI Endpoints
  defineWord: (req: AiWordExplanationRequest): Promise<AiWordExplanationDto | null> =>
    sdkClient.tryCall(async () => await sdkClient.ai.defineWord({ aiWordExplanationRequest: req }), null),

  askDoubt: (req: AiDoubtChatRequest): Promise<AiDoubtChatResponse | null> =>
    sdkClient.tryCall(async () => await sdkClient.ai.askDoubt({ aiDoubtChatRequest: req }), null),

  getSpatialMentalModel: (req: SpatialMentalModelRequest): Promise<SpatialMentalModelDto | null> =>
    sdkClient.tryCall(
      async () => await sdkClient.ai.generateMentalModel({ spatialMentalModelRequest: req }),
      null
    ),

  // OpenAPI Contract Spec
  getOpenApiSpec: (): Promise<Record<string, unknown> | null> => sdkClient.getOpenApiSpec(),

  // Problem Illustrations
  getProblemIllustrations: (problemId: string): Promise<ProblemIllustrationDto[]> =>
    sdkClient.tryCall(
      async () =>
        normalizeDto<ProblemIllustrationDto[]>(await sdkClient.illustrations.getIllustrations({ problemId })),
      []
    ),

  uploadProblemIllustration: async (
    problemId: string,
    file: File,
    title?: string
  ): Promise<ProblemIllustrationDto> =>
    normalizeDto<ProblemIllustrationDto>(
      await sdkClient.illustrations.uploadIllustration({ problemId, file, title })
    ),

  updateProblemIllustrationTitle: async (
    problemId: string,
    illustrationId: string,
    title: string
  ): Promise<ProblemIllustrationDto> =>
    normalizeDto<ProblemIllustrationDto>(
      await sdkClient.illustrations.updateTitle({
        problemId,
        illustrationId,
        titleUpdateRequest: { title },
      })
    ),

  deleteProblemIllustration: (problemId: string, illustrationId: string): Promise<boolean> =>
    sdkClient.tryCall(async () => {
      await sdkClient.illustrations.deleteIllustration({ problemId, illustrationId });
      return true;
    }, false),
};

export default api;
