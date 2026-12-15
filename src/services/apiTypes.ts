export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD';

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
  solvedCount?: number;
}

export interface CoursePageDto {
  items: CourseDto[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  hasMore: boolean;
  totalPdfs: number;
  totalAssignments: number;
  totalSolved: number;
}

export interface ProblemGenerationOptions {
  easyCount?: number;
  mediumCount?: number;
  hardCount?: number;
  superHardCount?: number;
  track?: string;
}

export interface GenerateMoreProblemsOptions extends ProblemGenerationOptions {
  focusHint?: string;
}

export interface ResearchPaperGenerationOptions extends ProblemGenerationOptions {
  files?: File[];
  file?: File | null;
  title?: string;
  author?: string;
  notes?: string;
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
  superHardSolved?: number;
  totalSuperHard?: number;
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
  plan?: 'FREE' | 'PRO' | string;
  aiLessonsUsed?: number;
  aiLessonsLimit?: number;
}

export interface BillingStatusDto {
  plan: 'FREE' | 'PRO' | string;
  aiLessonsUsed: number;
  aiLessonsLimit: number;
  providerConfigured: boolean;
  demoMode?: boolean;
  hasSubscription: boolean;
}

export interface ShareStatusDto {
  type: 'lesson' | 'canvas' | string;
  id: string;
  shareToken: string | null;
  isPublic: boolean;
}

export interface PublicSharedBoardDto {
  type: 'lesson' | 'canvas' | string;
  title: string;
  topic?: string | null;
  lesson?: TeachingBoardLessonDto | null;
  canvasData?: string | null;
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

export type UserTagsSnapshot = {
  tagsByProblem: Record<string, string[]>;
  availableTags: string[];
  systemTags?: string[];
};

export interface VoiceWordTimingDto {
  word: string;
  startMs: number;
  endMs: number;
}

export interface TeachingVoiceAlignedDto {
  audioBase64: string;
  mimeType: string;
  durationMs: number;
  cached: boolean;
  provider?: string;
  voiceId?: string;
  words: VoiceWordTimingDto[];
}

export interface TeachingVoiceOptionDto {
  id: string;
  label: string;
  provider: string;
  accent?: string;
  tone?: string;
}

export interface TeachingVoiceCatalogDto {
  available: boolean;
  activeProvider: string;
  defaultVoiceId: string;
  voices: TeachingVoiceOptionDto[];
}

export interface TeachingBoardRequest {
  title?: string;
  content: string;
  topic?: string;
  targetMinutes?: number;
}

export interface VectorOpDto {
  op?: string;
  d?: string;
  points?: number[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  text?: string;
  color?: string;
  colorMode?: string;
  fill?: boolean;
  dashed?: boolean;
  phase?: number;
}

export interface TeachingBoardElementDto {
  type?: string;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  x2?: number;
  y2?: number;
  color?: string;
  items?: string[];
  triggerWord?: string;
  gesture?: string;
  zone?: string;
  action?: string;
  icon?: string;
  activeIndices?: number[];
  id?: string;
  fromId?: string;
  targetId?: string;
  targetToken?: string;
  xLabel?: string;
  yLabel?: string;
  curve?: string;
  layers?: string[];
  vectorOps?: VectorOpDto[];
}

export interface TeachingBoardStepDto {
  stepNumber?: number;
  heading?: string;
  narration?: string;
  durationSec?: number;
  takeaway?: string;
  workedExample?: string;
  cueWords?: string[];
  keepPrevious?: boolean;
  sceneGroup?: string;
  elements?: TeachingBoardElementDto[];
}

export interface TeachingBoardLessonDto {
  title?: string;
  topic?: string;
  summary?: string;
  estimatedMinutes?: number;
  sourceMode?: string;
  concreteExample?: string;
  pedagogyMode?: string;
  steps?: TeachingBoardStepDto[];
}

export interface TeachingVoiceRequest {
  text: string;
  voiceId?: string;
  provider?: string;
  speed?: number;
}

export type SavedWhiteboardSourceType = 'PDF_LESSON' | 'MINDS_EYE' | 'CUSTOM' | (string & {});

export interface SavedWhiteboardSummaryDto {
  id: string;
  courseId?: string;
  documentId?: string;
  problemId?: string;
  sourceType: SavedWhiteboardSourceType;
  title: string;
  topic?: string;
  stepCount: number;
  estimatedMinutes: number;
  thumbnailDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedWhiteboardDetailDto extends SavedWhiteboardSummaryDto {
  lesson: TeachingBoardLessonDto;
}

export interface SaveWhiteboardRequest {
  id?: string;
  courseId?: string;
  documentId?: string;
  problemId?: string;
  sourceType?: SavedWhiteboardSourceType;
  title: string;
  topic?: string;
  thumbnailDataUrl?: string;
  lesson: TeachingBoardLessonDto;
}

export type { AskWhiteboardRequest, WhiteboardStreamBeatEvent } from '../sdk/generated/models';
