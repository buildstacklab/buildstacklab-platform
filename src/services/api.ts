import {
  createBuildStackClient,
  FetchError,
  type Course as SdkCourse,
  type InitOverrideFunction,
  type Problem as SdkProblem,
  type TestCase as SdkTestCase,
} from '../sdk';
import type {
  AiDoubtChatRequest,
  AiDoubtChatResponse,
  AiWordExplanationDto,
  AiWordExplanationRequest,
  AskWhiteboardRequest,
  AuthResponseDto,
  BillingStatusDto,
  CodeDraftDto,
  CourseDocumentDto,
  CourseDto,
  CoursePageDto,
  GameIntuitionData,
  GenerateMoreProblemsOptions,
  ProblemDto,
  ProblemGenerationOptions,
  ProblemIllustrationDto,
  PublicSharedBoardDto,
  ResearchPaperGenerationOptions,
  RunCodeResponseDto,
  SaveWhiteboardRequest,
  SavedWhiteboardDetailDto,
  SavedWhiteboardSummaryDto,
  ShareStatusDto,
  SpatialMentalModelDto,
  SpatialMentalModelRequest,
  SubmissionRecordDto,
  SubmissionResponseDto,
  TeachingBoardLessonDto,
  TeachingBoardRequest,
  TeachingVoiceAlignedDto,
  TeachingVoiceCatalogDto,
  TeachingVoiceRequest,
  TestCaseDto,
  UserDto,
  UserStatsDto,
  UserTagsSnapshot,
  WhiteboardDto,
  WhiteboardStreamBeatEvent,
} from './apiTypes';
import { SseEventDecoder } from '../utils/teachingVoiceClient';

export type * from './apiTypes';

const ORIGIN_BASE = typeof window !== 'undefined' ? '' : 'http://localhost:8080';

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

const apiJsonFetch = async <T>(
  path: string,
  method: 'GET' | 'POST' | 'DELETE',
  body?: Record<string, unknown>,
  withAuth = true
): Promise<T> => {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (withAuth) {
    const token = readAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${ORIGIN_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : typeof data.message === 'string' ? data.message : `Request failed (${res.status})`);
  }
  return data as T;
};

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

const callNormalized = async <T>(op: Promise<unknown>): Promise<T> => normalizeDto<T>(await op);

const tryNormalize = <T>(op: () => Promise<unknown>, fallback: T): Promise<T> =>
  sdkClient.tryCall(async () => {
    const raw = await op();
    return raw ? normalizeDto<T>(raw) : fallback;
  }, fallback);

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
    return callNormalized<UserDto>(sdkClient.getCurrentUser(activeToken));
  },

  // Problem & Testcase APIs
  getCourseTrackProblems: (courseId: string, track?: string): Promise<ProblemDto[]> =>
    callNormalized<ProblemDto[]>(sdkClient.courses.getCourseProblems({ id: courseId, track })),

  getProblem: (problemId: string = '1'): Promise<ProblemDto> =>
    callNormalized<ProblemDto>(sdkClient.problems.getProblemById({ id: problemId })),

  createProblem: (problemData: Partial<ProblemDto>): Promise<ProblemDto> =>
    callNormalized<ProblemDto>(sdkClient.problems.createProblem({ problem: problemData as SdkProblem })),

  addTestCase: (problemId: string, testCase: Partial<TestCaseDto>): Promise<TestCaseDto> =>
    callNormalized<TestCaseDto>(sdkClient.testCases.addTestCase({ problemId, testCase: testCase as SdkTestCase })),

  getTestCases: (problemId: string = '1'): Promise<TestCaseDto[]> =>
    callNormalized<TestCaseDto[]>(sdkClient.testCases.getSampleTestCases({ problemId })),

  regenerateProblemTestCases: (problemId: string): Promise<TestCaseDto[]> =>
    callNormalized<TestCaseDto[]>(sdkClient.testCases.regenerateTestCases({ problemId })),

  // Code Execution & Submissions
  runCode: (problemId: string, language: string, code: string): Promise<RunCodeResponseDto> =>
    callNormalized<RunCodeResponseDto>(
      sdkClient.problems.runCode({ id: problemId, runCodeRequest: { language, code } })
    ),

  submitCode: (problemId: string, language: string, code: string): Promise<SubmissionResponseDto> =>
    callNormalized<SubmissionResponseDto>(
      sdkClient.submissions.submitCode({ submitCodeRequest: { problemId, language, code } })
    ),

  getSubmissions: (problemId: string = '1', userId?: string): Promise<SubmissionRecordDto[]> =>
    callNormalized<SubmissionRecordDto[]>(sdkClient.submissions.getSubmissionsByProblemId({ problemId, userId })),

  getUserStats: (userId?: string): Promise<UserStatsDto> =>
    callNormalized<UserStatsDto>(sdkClient.submissions.getUserStats({ userId })),

  // Course & Document Management APIs
  getCourses: (): Promise<CourseDto[]> => callNormalized<CourseDto[]>(sdkClient.courses.getAllCourses()),

  getCoursesPaged: (params?: { page?: number; size?: number; q?: string }): Promise<CoursePageDto> =>
    callNormalized<CoursePageDto>(
      sdkClient.courses.getCoursesPaged({
        page: params?.page,
        size: params?.size,
        q: params?.q?.trim() ? params.q.trim() : undefined,
      })
    ),

  createCourse: (course: Partial<CourseDto>): Promise<CourseDto> =>
    callNormalized<CourseDto>(sdkClient.courses.createCourse({ course: toSdkCourse(course) })),

  updateCourse: (courseId: string, course: Partial<CourseDto>): Promise<CourseDto> =>
    callNormalized<CourseDto>(sdkClient.courses.updateCourse({ id: courseId, course: toSdkCourse(course) })),

  deleteCourse: (courseId: string): Promise<void> => sdkClient.courses.deleteCourse({ id: courseId }),

  getCourseDocuments: (courseId: string, track?: string): Promise<CourseDocumentDto[]> =>
    callNormalized<CourseDocumentDto[]>(sdkClient.courses.getCourseDocuments({ id: courseId, track })),

  deleteCourseDocument: (courseId: string, docId: string): Promise<void> =>
    sdkClient.courses.deleteDocument({ id: courseId, docId }),

  uploadCourseDocument: (
    courseId: string,
    file: File,
    title?: string,
    options?: ProblemGenerationOptions
  ): Promise<CourseDocumentDto> =>
    callNormalized<CourseDocumentDto>(
      sdkClient.courses.uploadDocument({
        id: courseId,
        file,
        title,
        track: options?.track,
        easyCount: options?.easyCount,
        mediumCount: options?.mediumCount,
        hardCount: options?.hardCount,
        superHardCount: options?.superHardCount,
      })
    ),

  generateCourseResearchPaper: (
    courseId: string,
    options: ResearchPaperGenerationOptions
  ): Promise<CourseDocumentDto> => {
    const mergedFiles = [
      ...(options.files ?? []),
      ...(options.file ? [options.file] : []),
    ];
    return callNormalized<CourseDocumentDto>(
      sdkClient.courses.generateResearchPaper({
        id: courseId,
        files: mergedFiles.length > 0 ? mergedFiles : undefined,
        title: options.title?.trim() ? options.title.trim() : undefined,
        author: options.author?.trim() ? options.author.trim() : undefined,
        track: options.track,
        notes: options.notes?.trim() ? options.notes.trim() : undefined,
        easyCount: options.easyCount ?? 0,
        mediumCount: options.mediumCount ?? 0,
        hardCount: options.hardCount ?? 0,
        superHardCount: options.superHardCount ?? 0,
      })
    );
  },

  generateMoreDocumentProblems: (
    courseId: string,
    docId: string,
    options: GenerateMoreProblemsOptions
  ): Promise<CourseDocumentDto> =>
    callNormalized<CourseDocumentDto>(
      sdkClient.courses.generateMoreProblems({
        id: courseId,
        docId,
        generateMoreProblemsRequest: {
          track: options.track,
          easyCount: options.easyCount ?? 0,
          mediumCount: options.mediumCount ?? 0,
          hardCount: options.hardCount ?? 0,
          superHardCount: options.superHardCount ?? 0,
          focusHint: options.focusHint?.trim() ? options.focusHint.trim() : undefined,
        },
      })
    ),

  getDocumentFileUrl: (courseId: string, docId: string, download: boolean = false): string =>
    sdkClient.buildUrl(
      `/api/courses/${encodeURIComponent(courseId)}/documents/${encodeURIComponent(docId)}/file`,
      download ? { download: true } : undefined
    ),

  fetchAuthorizedBlob: async (url: string, signal?: AbortSignal): Promise<Blob> => {
    const headers: Record<string, string> = {};
    const token = readAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(url, { headers, signal });
    if (!res.ok) {
      throw new Error(`Server returned HTTP ${res.status}: ${res.statusText}`);
    }
    return await res.blob();
  },

  triggerBlobDownload: (blobUrl: string, filename: string): void => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  },

  downloadAuthorizedFile: async (url: string, filename: string): Promise<void> => {
    const blob = await api.fetchAuthorizedBlob(url);
    const objectUrl = URL.createObjectURL(blob);
    try {
      api.triggerBlobDownload(objectUrl, filename);
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
    }
  },

  openAuthorizedFileInNewTab: async (url: string): Promise<void> => {
    const blob = await api.fetchAuthorizedBlob(url);
    const objectUrl = URL.createObjectURL(blob);
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  },

  // Cloud Code Drafts
  saveCodeDraft: (
    problemId: string,
    language: string,
    code: string,
    keepalive: boolean = false
  ): Promise<CodeDraftDto | null> =>
    tryNormalize(
      () =>
        sdkClient.problems.saveDraft(
          { id: problemId, codeDraftRequest: { language, code } },
          keepalive ? { keepalive: true } : undefined
        ),
      null
    ),

  getCodeDraft: (problemId: string, language?: string): Promise<CodeDraftDto | null> =>
    tryNormalize(() => sdkClient.problems.getDraft({ id: problemId, language }), null),

  deleteCodeDraft: (problemId: string, language: string): Promise<void> =>
    sdkClient.tryCall(() => sdkClient.problems.deleteDraft({ id: problemId, language }), undefined),

  // Dynamic Game Intuition
  getProblemGameIntuition: async (problemId: string): Promise<GameIntuitionData> =>
    (await sdkClient.problems.getGameIntuition({ id: problemId })) as GameIntuitionData,

  regenerateGameIntuition: async (problemId: string): Promise<GameIntuitionData> =>
    (await sdkClient.problems.regenerateGameIntuition({ id: problemId })) as GameIntuitionData,

  // Cloud Whiteboards
  saveProblemWhiteboard: (problemId: string, data: string): Promise<WhiteboardDto | null> =>
    tryNormalize(() => sdkClient.problems.saveWhiteboard({ id: problemId, problemWhiteboardRequest: { data } }), null),

  getProblemWhiteboard: (problemId: string): Promise<WhiteboardDto | null> =>
    tryNormalize(() => sdkClient.problems.getWhiteboard({ id: problemId }), null),

  getAllWhiteboards: (): Promise<WhiteboardDto[]> =>
    tryNormalize(() => sdkClient.problems.getAllWhiteboards(), []),

  deleteProblemWhiteboard: (problemId: string): Promise<boolean> =>
    sdkClient.tryCall(async () => {
      await sdkClient.problems.deleteWhiteboard({ id: problemId });
      return true;
    }, false),

  saveDocumentWhiteboard: (docId: string, data: string): Promise<WhiteboardDto | null> =>
    tryNormalize(() => sdkClient.courses.saveDocumentWhiteboard({ docId, problemWhiteboardRequest: { data } }), null),

  getDocumentWhiteboard: (docId: string): Promise<WhiteboardDto | null> =>
    tryNormalize(() => sdkClient.courses.getDocumentWhiteboard({ docId }), null),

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
    sdkClient.tryCall(async () => await sdkClient.ai.generateMentalModel({ spatialMentalModelRequest: req }), null),

  generateTeachingBoardLesson: (req: TeachingBoardRequest): Promise<TeachingBoardLessonDto | null> =>
    sdkClient.tryCall(async () => await sdkClient.teachingBoard.generateTeachingBoardLesson({ teachingBoardRequest: req }), null),

  // Throws normalized BuildStackApiError (401/402/429/500) so Studio UI shows the real failure reason.
  generateTeachingBoardLessonStrict: (req: TeachingBoardRequest): Promise<TeachingBoardLessonDto> =>
    callNormalized<TeachingBoardLessonDto>(sdkClient.teachingBoard.generateTeachingBoardLesson({ teachingBoardRequest: req })),

  streamWhiteboardAsk: async (
    req: AskWhiteboardRequest,
    onEvent: (event: WhiteboardStreamBeatEvent) => void,
    signal?: AbortSignal
  ): Promise<void> => {
    const token = readAuthToken();
    const res = await fetch(`${ORIGIN_BASE}/api/teaching-board/ask-stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(req),
      signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`Live whiteboard stream failed (HTTP ${res.status})`);
    }
    const reader = res.body.getReader();
    const textDecoder = new TextDecoder('utf-8');
    const sseDecoder = new SseEventDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseDecoder.feed(textDecoder.decode(value, { stream: true }), onEvent);
    }
    const tail = textDecoder.decode();
    if (tail) sseDecoder.feed(tail, onEvent);
    sseDecoder.flush(onEvent);
  },

  getTeachingVoiceCatalog: (): Promise<TeachingVoiceCatalogDto | null> =>
    sdkClient.tryCall(async () => {
      const res = await sdkClient.teachingBoard.getTeachingVoiceCatalog();
      return res ? normalizeDto<TeachingVoiceCatalogDto>(res) : null;
    }, null),

  synthesizeTeachingVoice: (req: TeachingVoiceRequest): Promise<Blob | null> =>
    sdkClient.tryCall(async () => (await sdkClient.teachingBoard.synthesizeTeachingVoice({ teachingVoiceRequest: req })) ?? null, null),

  synthesizeAlignedTeachingVoice: (req: TeachingVoiceRequest): Promise<TeachingVoiceAlignedDto | null> =>
    sdkClient.tryCall(async () => {
      const res = await sdkClient.teachingBoard.synthesizeAlignedTeachingVoice({ teachingVoiceRequest: req });
      return res ? normalizeDto<TeachingVoiceAlignedDto>(res) : null;
    }, null),

  // Saved AI Whiteboards
  listSavedWhiteboards: (filters?: {
    documentId?: string;
    problemId?: string;
    sourceType?: string;
  }): Promise<SavedWhiteboardSummaryDto[]> =>
    tryNormalize(
      () =>
        sdkClient.teachingBoard.listSavedWhiteboards({
          documentId: filters?.documentId,
          problemId: filters?.problemId,
          sourceType: filters?.sourceType,
        }),
      []
    ),

  getSavedWhiteboard: (id: string): Promise<SavedWhiteboardDetailDto | null> =>
    tryNormalize(() => sdkClient.teachingBoard.getSavedWhiteboard({ id }), null),

  saveWhiteboardLesson: (req: SaveWhiteboardRequest): Promise<SavedWhiteboardSummaryDto> =>
    callNormalized<SavedWhiteboardSummaryDto>(
      sdkClient.teachingBoard.saveWhiteboardLesson({ saveWhiteboardRequest: req })
    ),

  deleteSavedWhiteboard: (id: string): Promise<boolean> =>
    sdkClient.tryCall(async () => {
      await sdkClient.teachingBoard.deleteSavedWhiteboard({ id });
      return true;
    }, false),

  exportWhiteboardPdf: (req: {
    title?: string;
    lesson: TeachingBoardLessonDto;
    sceneImages?: string[];
    mode?: 'STUDY' | 'SCENES_ONLY';
  }): Promise<Blob | null> =>
    sdkClient.tryCall(
      async () =>
        (await sdkClient.teachingBoard.exportWhiteboardPdf({
          exportWhiteboardPdfRequest: req,
        })) ?? null,
      null
    ),

  getSavedWhiteboardPdf: (id: string): Promise<Blob | null> =>
    sdkClient.tryCall(
      async () => (await sdkClient.teachingBoard.getSavedWhiteboardPdf({ id })) ?? null,
      null
    ),

  // OpenAPI Contract Spec
  getOpenApiSpec: (): Promise<Record<string, unknown> | null> => sdkClient.getOpenApiSpec(),

  // Problem Illustrations
  getProblemIllustrations: (problemId: string): Promise<ProblemIllustrationDto[]> =>
    tryNormalize(() => sdkClient.illustrations.getIllustrations({ problemId }), []),

  uploadProblemIllustration: (problemId: string, file: File, title?: string): Promise<ProblemIllustrationDto> =>
    callNormalized<ProblemIllustrationDto>(sdkClient.illustrations.uploadIllustration({ problemId, file, title })),

  importProblemAttachmentFromUrl: (problemId: string, url: string, title?: string): Promise<ProblemIllustrationDto> =>
    apiJsonFetch<ProblemIllustrationDto>(
      `/api/problems/${encodeURIComponent(problemId)}/illustrations/from-url`,
      'POST',
      { url, title }
    ),

  updateProblemIllustrationTitle: (
    problemId: string,
    illustrationId: string,
    title: string
  ): Promise<ProblemIllustrationDto> =>
    callNormalized<ProblemIllustrationDto>(
      sdkClient.illustrations.updateTitle({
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

  // Billing & Dodo Payments Subscriptions
  getBillingStatus: (): Promise<BillingStatusDto> =>
    apiJsonFetch<BillingStatusDto>('/api/billing/status', 'GET'),

  createCheckoutSession: (returnOrigin: string): Promise<{ url: string }> =>
    apiJsonFetch<{ url: string }>('/api/billing/checkout', 'POST', { returnOrigin }),

  createBillingPortalSession: (returnOrigin: string): Promise<{ url: string }> =>
    apiJsonFetch<{ url: string }>('/api/billing/portal', 'POST', { returnOrigin }),

  // Public Board Sharing
  getShareStatus: (type: 'lesson' | 'canvas', id: string): Promise<ShareStatusDto> =>
    apiJsonFetch<ShareStatusDto>(`/api/share/${type}/${encodeURIComponent(id)}/status`, 'GET'),

  enableBoardShare: (type: 'lesson' | 'canvas', id: string): Promise<ShareStatusDto> =>
    apiJsonFetch<ShareStatusDto>(`/api/share/${type}/${encodeURIComponent(id)}`, 'POST'),

  revokeBoardShare: (type: 'lesson' | 'canvas', id: string): Promise<ShareStatusDto> =>
    apiJsonFetch<ShareStatusDto>(`/api/share/${type}/${encodeURIComponent(id)}`, 'DELETE'),

  getPublicSharedBoard: (token: string): Promise<PublicSharedBoardDto> =>
    apiJsonFetch<PublicSharedBoardDto>(`/api/share/${encodeURIComponent(token)}`, 'GET', undefined, false),
};

export default api;
