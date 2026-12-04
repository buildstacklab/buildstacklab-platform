package com.leetcode.problem.config;

import com.leetcode.problem.model.*;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import com.leetcode.problem.service.CodeTemplateFormatter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Seeds the progressive TypeScript SDK Engineering curriculum modeled on BuildStackLab REST endpoints.
 */
@Component
public class SdkCurriculumSeeder {

    private static final Logger log = LoggerFactory.getLogger(SdkCurriculumSeeder.class);

    public static final String SDK_COURSE_ID = "course_sdk_engineering";
    public static final String SDK_DOC_ID = "doc_sdk_buildstacklab_curriculum";

    private final CourseRepository courseRepository;
    private final CourseDocumentRepository courseDocumentRepository;
    private final ProblemRepository problemRepository;
    private final TestCaseRepository testCaseRepository;

    public SdkCurriculumSeeder(CourseRepository courseRepository,
                               CourseDocumentRepository courseDocumentRepository,
                               ProblemRepository problemRepository,
                               TestCaseRepository testCaseRepository) {
        this.courseRepository = courseRepository;
        this.courseDocumentRepository = courseDocumentRepository;
        this.problemRepository = problemRepository;
        this.testCaseRepository = testCaseRepository;
    }

    public void seedIfEmpty() {
        if (courseRepository.existsById(SDK_COURSE_ID) || !problemRepository.findByTrack(TrackType.SDK).isEmpty()) {
            return;
        }

        Course sdkCourse = new Course(
                SDK_COURSE_ID,
                "TypeScript SDK Engineering (BuildStackLab)",
                "typescript-sdk-engineering-buildstacklab",
                "Design, build, test, and structure production TypeScript SDKs directly against BuildStackLab backend API contracts."
        );
        sdkCourse.setPlatform("BuildStackLab");
        sdkCourse.setUserId(null); // Public starter curriculum accessible to all learners
        courseRepository.save(sdkCourse);

        CourseDocument doc = new CourseDocument();
        doc.setId(SDK_DOC_ID);
        doc.setCourseId(SDK_COURSE_ID);
        doc.setTitle("BuildStackLab_TypeScript_SDK_Architecture_Guide.pdf");
        doc.setFilename("BuildStackLab_TypeScript_SDK_Architecture_Guide.pdf");
        doc.setTrack("SDK");
        doc.setStatus("READY");
        doc.setFileSize(248600L);
        doc.setProblemIds(List.of("sdk_1", "sdk_2", "sdk_3", "sdk_4", "sdk_5", "sdk_6"));
        courseDocumentRepository.save(doc);

        seedSdk1TransportCore();
        seedSdk2BearerAuth();
        seedSdk3ResilientErrors();
        seedSdk4MultipartResources();
        seedSdk5TypedClientFacade();
        seedSdk6PaginationAndDedupe();

        log.info("Seeded progressive TypeScript SDK Engineering curriculum (course: {}, labs: 6)", SDK_COURSE_ID);
    }

    private void seedSdk1TransportCore() {
        saveLab(
                "sdk_1",
                "URL Builder & Transport Request Core",
                "sdk-url-builder-transport-core",
                Difficulty.EASY,
                "Transport Layer",
                """
                Build the foundational `BuildStackTransport` class that turns relative endpoint paths and query parameters into clean HTTP `fetch` requests against the BuildStackLab backend.

                ### Learning Objective
                Every clean SDK starts with a single shared transport layer (`request()`) so downstream resource modules never duplicate `baseUrl` concatenation, query encoding, JSON headers, or `204 No Content` handling.

                ### Requirements
                1. Implement `buildUrl(path: string, query?: Record<string, string | number | boolean | null | undefined>): string`:
                   - Normalize trailing slashes on `baseUrl` and leading slashes on `path` so joining produces exactly one `/`.
                   - Serialize defined (`!= null`, i.e. neither `null` nor `undefined`) query parameters via `URLSearchParams`.
                2. Implement `async request<T>(method: string, path: string, options?: { query?: Record<string, string | number | boolean | undefined>; body?: unknown }): Promise<T>`:
                   - Attach `'Content-Type': 'application/json'` and `JSON.stringify(options.body)` when `options.body !== undefined`.
                   - Throw an `Error` if `!res.ok`.
                   - Return `undefined as T` for `204` / empty responses, otherwise return parsed JSON (`await res.json()`).
                """,
                List.of(
                        "Normalize duplicate slashes between baseUrl and path",
                        "Omit undefined query values cleanly",
                        "Handle HTTP 204 No Content without calling res.json()"
                ),
                List.of(
                        "GET /api/problems?track=SDK&difficulty=EASY",
                        "POST /api/courses with Content-Type: application/json",
                        "DELETE /api/courses/{id} returning 204 No Content"
                ),
                null,
                """
                export interface TransportConfig {
                    baseUrl: string;
                }

                export interface RequestOptions {
                    query?: Record<string, string | number | boolean | null | undefined>;
                    body?: unknown;
                }

                export class BuildStackTransport {
                    private readonly baseUrl: string;

                    constructor(config: TransportConfig) {
                        this.baseUrl = config.baseUrl;
                    }

                    buildUrl(path: string, query?: Record<string, string | number | boolean | null | undefined>): string {
                        // TODO: Normalize slashes and serialize non-null/defined query parameters
                        return this.baseUrl + path;
                    }

                    async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
                        // TODO: Call fetch with JSON headers/body and handle 204/errors
                        void method;
                        void options;
                        return undefined as T;
                    }
                }
                """,
                """
                export class BuildStackTransport {
                    constructor(config) {
                        this.baseUrl = config.baseUrl;
                    }

                    buildUrl(path, query) {
                        // TODO: Normalize slashes and serialize non-null/defined query parameters
                        return this.baseUrl + path;
                    }

                    async request(method, path, options = {}) {
                        // TODO: Call fetch with JSON headers/body and handle 204/errors
                        return undefined;
                    }
                }
                """,
                List.of(
                        tc("sdk_1", 1,
                                "{\"method\":\"request\",\"args\":[\"GET\",\"/api/problems\",{\"query\":{\"track\":\"SDK\",\"difficulty\":\"EASY\",\"tag\":null}}],\"baseUrl\":\"https://api.buildstacklab.dev///\",\"mockResponse\":{\"status\":200,\"body\":[{\"id\":\"p1\"}]},\"expect\":{\"method\":\"GET\",\"urlEquals\":\"https://api.buildstacklab.dev/api/problems?track=SDK&difficulty=EASY\",\"result\":[{\"id\":\"p1\"}]}}",
                                "[{\"id\":\"p1\"}]", true,
                                "Joins baseUrl/path cleanly, encodes query params, omits null/undefined values"),
                        tc("sdk_1", 2,
                                "{\"method\":\"request\",\"args\":[\"POST\",\"api/courses\",{\"body\":{\"title\":\"SDK Track\"}}],\"baseUrl\":\"https://api.buildstacklab.dev\",\"mockResponse\":{\"status\":201,\"body\":{\"id\":\"c1\",\"title\":\"SDK Track\"}},\"expect\":{\"method\":\"POST\",\"urlContains\":\"/api/courses\",\"header\":{\"Content-Type\":\"application/json\"},\"bodyContains\":\"SDK Track\",\"result\":{\"id\":\"c1\",\"title\":\"SDK Track\"}}}",
                                "{\"id\":\"c1\",\"title\":\"SDK Track\"}", true,
                                "Serializes JSON body and sets Content-Type header"),
                        tc("sdk_1", 3,
                                "{\"method\":\"request\",\"args\":[\"DELETE\",\"/api/courses/c1\"],\"baseUrl\":\"https://api.buildstacklab.dev\",\"mockResponse\":{\"status\":204},\"expect\":{\"method\":\"DELETE\",\"urlContains\":\"/api/courses/c1\"}}",
                                "null", false,
                                "Handles HTTP 204 No Content without throwing JSON parse error")
                )
        );
    }

    private void seedSdk2BearerAuth() {
        saveLab(
                "sdk_2",
                "Bearer Auth Middleware & Session Interceptor",
                "sdk-bearer-auth-session-interceptor",
                Difficulty.EASY,
                "Authentication",
                """
                Implement `AuthenticatedSdkClient` to manage JWT Bearer injection and `401 Unauthorized` session callbacks cleanly across BuildStackLab routes.

                ### BuildStackLab Contract
                - Protected routes (e.g. `GET /api/auth/me`, `PUT /api/problems/{id}/draft`) expect `Authorization: Bearer <token>`.
                - Public routes (`POST /api/auth/login`, `POST /api/auth/signup`) must **not** leak stale session tokens when `skipAuth: true` is passed.

                ### Requirements
                1. Accept `{ baseUrl: string; getToken?: () => string | null; onUnauthorized?: () => void }`.
                2. Implement `async fetchJson<T>(path: string, init?: { method?: string; skipAuth?: boolean; body?: unknown }): Promise<T>`:
                   - Only read `getToken()` and attach `Authorization: Bearer <token>` when `!init?.skipAuth` and the token is non-empty.
                   - If `res.status === 401`, invoke `onUnauthorized?.()` and throw an `Error` with `status = 401`.
                   - Throw an `Error` with `status = res.status` for any other `!res.ok` response, otherwise return `await res.json()`.
                """,
                List.of(
                        "Keep auth token lookup injectable (works in browser and Node.js)",
                        "Never attach Authorization when skipAuth is true",
                        "Invoke onUnauthorized callback before throwing 401 error"
                ),
                List.of(
                        "GET /api/auth/me includes Authorization: Bearer <token>",
                        "POST /api/auth/login with skipAuth omits Authorization header",
                        "401 response attaches status=401 on thrown error"
                ),
                null,
                """
                export interface AuthClientConfig {
                    baseUrl: string;
                    getToken?: () => string | null;
                    onUnauthorized?: () => void;
                }

                export interface AuthRequestInit {
                    method?: string;
                    skipAuth?: boolean;
                    body?: unknown;
                }

                export class AuthenticatedSdkClient {
                    private readonly baseUrl: string;
                    private readonly getToken?: () => string | null;
                    private readonly onUnauthorized?: () => void;

                    constructor(config: AuthClientConfig) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.getToken = config.getToken;
                        this.onUnauthorized = config.onUnauthorized;
                    }

                    async fetchJson<T>(path: string, init: AuthRequestInit = {}): Promise<T> {
                        // TODO: Attach Bearer token unless skipAuth, handle 401 hook, parse JSON
                        void path;
                        void init;
                        return undefined as T;
                    }
                }
                """,
                """
                export class AuthenticatedSdkClient {
                    constructor(config) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.getToken = config.getToken;
                        this.onUnauthorized = config.onUnauthorized;
                    }

                    async fetchJson(path, init = {}) {
                        // TODO: Attach Bearer token unless skipAuth, handle 401 hook, parse JSON
                        return undefined;
                    }
                }
                """,
                List.of(
                        tc("sdk_2", 1,
                                "{\"method\":\"fetchJson\",\"args\":[\"/api/auth/me\"],\"token\":\"jwt_user_1\",\"mockResponse\":{\"status\":200,\"body\":{\"id\":\"usr_1\",\"email\":\"dev@buildstacklab.dev\"}},\"expect\":{\"method\":\"GET\",\"urlContains\":\"/api/auth/me\",\"header\":{\"Authorization\":\"Bearer jwt_user_1\"},\"result\":{\"id\":\"usr_1\",\"email\":\"dev@buildstacklab.dev\"}}}",
                                "{\"id\":\"usr_1\",\"email\":\"dev@buildstacklab.dev\"}", true,
                                "Attaches Authorization: Bearer <token> from getToken()"),
                        tc("sdk_2", 2,
                                "{\"method\":\"fetchJson\",\"args\":[\"/api/auth/login\",{\"method\":\"POST\",\"skipAuth\":true,\"body\":{\"email\":\"a@b.c\"}}],\"token\":\"stale_token\",\"mockResponse\":{\"status\":200,\"body\":{\"token\":\"fresh\"}},\"expect\":{\"method\":\"POST\",\"urlContains\":\"/api/auth/login\",\"noHeader\":\"Authorization\",\"result\":{\"token\":\"fresh\"}}}",
                                "{\"token\":\"fresh\"}", true,
                                "Omits Authorization header when skipAuth is true"),
                        tc("sdk_2", 3,
                                "{\"method\":\"fetchJson\",\"args\":[\"/api/courses\"],\"token\":\"expired_jwt\",\"mockResponse\":{\"status\":401,\"body\":{\"message\":\"Token expired\"}},\"expect\":{\"throws\":true,\"errorStatus\":401}}",
                                "Error(401)", false,
                                "Surfaces status 401 error on expired JWT")
                )
        );
    }

    private void seedSdk3ResilientErrors() {
        saveLab(
                "sdk_3",
                "Structured ApiError & Exponential Retry Backoff",
                "sdk-structured-apierror-retry-backoff",
                Difficulty.MEDIUM,
                "Resilience & Errors",
                """
                Production SDKs convert raw HTTP/text errors into typed exceptions and retry only transient failures.

                ### Requirements
                1. Define `export class ApiError extends Error` carrying `status: number` (and `this.name = 'ApiError'`).
                2. Implement `ResilientSdkClient` with `async execute<T>(path: string, options?: { method?: string; idempotencyKey?: string; maxRetries?: number }): Promise<T>`:
                   - Forward `Idempotency-Key` header if provided across every retry attempt.
                   - Retry on network exceptions (`fetch` throwing) and transient statuses (`429` or `>= 500`) up to `maxRetries` times (default `2`).
                   - **Do not retry** non-transient client errors (`400`, `401`, `403`, `404`, `422`): immediately parse `{ message, error }` from JSON (falling back to HTTP status text) and throw `ApiError(res.status, msg)`.
                """,
                List.of(
                        "Retry only network errors, HTTP 429, and HTTP 5xx",
                        "Fail fast (1 attempt) on 4xx client errors except 429",
                        "Preserve Idempotency-Key header across retries"
                ),
                List.of(
                        "Transient 503 -> 200 succeeds on second attempt",
                        "Network error recovers and sends Idempotency-Key",
                        "400 Bad Request fails in 1 call with parsed server message"
                ),
                null,
                """
                export class ApiError extends Error {
                    readonly status: number;

                    constructor(status: number, message: string) {
                        super(message);
                        this.name = 'ApiError';
                        this.status = status;
                    }
                }

                export interface ResilientOptions {
                    method?: string;
                    idempotencyKey?: string;
                    maxRetries?: number;
                }

                export class ResilientSdkClient {
                    private readonly baseUrl: string;

                    constructor(config: { baseUrl: string }) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                    }

                    async execute<T>(path: string, options: ResilientOptions = {}): Promise<T> {
                        // TODO: Implement retry loop for 429/5xx/network errors and structured ApiError parsing
                        void path;
                        void options;
                        return undefined as T;
                    }
                }
                """,
                """
                export class ApiError extends Error {
                    constructor(status, message) {
                        super(message);
                        this.name = 'ApiError';
                        this.status = status;
                    }
                }

                export class ResilientSdkClient {
                    constructor(config) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                    }

                    async execute(path, options = {}) {
                        // TODO: Implement retry loop for 429/5xx/network errors and structured ApiError parsing
                        return undefined;
                    }
                }
                """,
                List.of(
                        tc("sdk_3", 1,
                                "{\"method\":\"execute\",\"args\":[\"/api/courses\",{\"maxRetries\":2}],\"mockResponses\":[{\"status\":503,\"body\":{\"message\":\"Service unavailable\"}},{\"status\":200,\"body\":[{\"id\":\"c1\"}]}],\"expect\":{\"minCalls\":2,\"result\":[{\"id\":\"c1\"}]}}",
                                "[{\"id\":\"c1\"}]", true,
                                "Retries HTTP 503 transient failure and succeeds on 200"),
                        tc("sdk_3", 2,
                                "{\"method\":\"execute\",\"args\":[\"/api/submissions\",{\"method\":\"POST\",\"idempotencyKey\":\"idem_xyz\",\"maxRetries\":2}],\"mockResponses\":[{\"throwError\":\"ECONNRESET\"},{\"status\":200,\"body\":{\"submissionId\":\"sub_1\"}}],\"expect\":{\"minCalls\":2,\"header\":{\"Idempotency-Key\":\"idem_xyz\"},\"result\":{\"submissionId\":\"sub_1\"}}}",
                                "{\"submissionId\":\"sub_1\"}", true,
                                "Recovers from network error while preserving Idempotency-Key header"),
                        tc("sdk_3", 3,
                                "{\"method\":\"execute\",\"args\":[\"/api/problems\",{\"method\":\"POST\",\"maxRetries\":3}],\"mockResponses\":[{\"status\":400,\"body\":{\"message\":\"Problem title cannot be empty\"}}],\"expect\":{\"throws\":true,\"errorStatus\":400,\"errorMessageContains\":\"Problem title cannot be empty\",\"callCount\":1}}",
                                "ApiError(400)", false,
                                "Does not retry 400 Bad Request and surfaces backend message")
                )
        );
    }

    private void seedSdk4MultipartResources() {
        saveLab(
                "sdk_4",
                "Multipart Document Upload & Resource Wrapper",
                "sdk-multipart-upload-resource-wrapper",
                Difficulty.MEDIUM,
                "Resource Modules",
                """
                Wrap BuildStackLab's course document & problem endpoints (`CourseController`) inside a clean `CourseSdkModule`.

                ### Endpoints Wrapped
                - `GET /api/courses/{courseId}/problems?track={track}`
                - `POST /api/courses/{courseId}/documents` (`multipart/form-data` fields: `file`, `title`, `track`, `easyCount`, `mediumCount`, `hardCount`)

                ### Requirements
                1. `listProblems(courseId: string, track?: string)`:
                   - URL-encode `courseId` via `encodeURIComponent(courseId)`.
                   - Append `?track=<encoded>` when `track` is supplied.
                2. `uploadDocument(courseId: string, opts: { fileName: string; content: string; title?: string; track?: string; easyCount?: number; mediumCount?: number; hardCount?: number })`:
                   - Construct a Web `FormData` payload appending `new Blob([opts.content], { type: 'application/pdf' })` as `'file'` (with `opts.fileName`) plus optional metadata fields (`title`, `track`, `easyCount`, `mediumCount`, `hardCount`).
                   - **Do NOT set `Content-Type` manually** so the runtime sets the multipart boundary header automatically.
                   - Throw an error with `.status = res.status` on non-2xx responses (e.g. `413 Payload Too Large`).
                """,
                List.of(
                        "Path parameters MUST use encodeURIComponent",
                        "Multipart uploads must omit explicit Content-Type header",
                        "Return parsed JSON on success and status-annotated error on failure"
                ),
                List.of(
                        "listProblems encodes slash/space characters in courseId",
                        "uploadDocument sends FormData with fileName and track=SDK",
                        "HTTP 413 rejects cleanly with error status 413"
                ),
                null,
                """
                export interface DocumentUploadInput {
                    fileName: string;
                    content: string;
                    title?: string;
                    track?: string;
                    easyCount?: number;
                    mediumCount?: number;
                    hardCount?: number;
                }

                export class CourseSdkModule {
                    private readonly baseUrl: string;

                    constructor(config: { baseUrl: string }) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                    }

                    async listProblems(courseId: string, track?: string): Promise<unknown[]> {
                        // TODO: Encode courseId, append optional track query, return JSON array
                        void courseId;
                        void track;
                        return [];
                    }

                    async uploadDocument(courseId: string, opts: DocumentUploadInput): Promise<unknown> {
                        // TODO: Build FormData and POST to /api/courses/{courseId}/documents without manual Content-Type
                        void courseId;
                        void opts;
                        return null;
                    }
                }
                """,
                """
                export class CourseSdkModule {
                    constructor(config) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                    }

                    async listProblems(courseId, track) {
                        // TODO: Encode courseId, append optional track query, return JSON array
                        return [];
                    }

                    async uploadDocument(courseId, opts) {
                        // TODO: Build FormData and POST to /api/courses/{courseId}/documents without manual Content-Type
                        return null;
                    }
                }
                """,
                List.of(
                        tc("sdk_4", 1,
                                "{\"method\":\"listProblems\",\"args\":[\"course sdk/1\",\"SDK\"],\"mockResponse\":{\"status\":200,\"body\":[{\"id\":\"sdk_1\"}]},\"expect\":{\"method\":\"GET\",\"urlContains\":\"/api/courses/course%20sdk%2F1/problems\",\"query\":{\"track\":\"SDK\"},\"result\":[{\"id\":\"sdk_1\"}]}}",
                                "[{\"id\":\"sdk_1\"}]", true,
                                "URL-encodes courseId path parameter and forwards ?track=SDK"),
                        tc("sdk_4", 2,
                                "{\"method\":\"uploadDocument\",\"args\":[\"c_1\",{\"fileName\":\"openapi_guide.pdf\",\"content\":\"OpenAPI 3.0 Spec\",\"title\":\"OpenAPI Guide\",\"track\":\"SDK\",\"easyCount\":2,\"mediumCount\":1}],\"mockResponse\":{\"status\":201,\"body\":{\"id\":\"doc_9\",\"status\":\"READY\"}},\"expect\":{\"method\":\"POST\",\"urlContains\":\"/api/courses/c_1/documents\",\"noHeader\":\"Content-Type\",\"bodyContains\":\"openapi_guide.pdf\",\"result\":{\"id\":\"doc_9\",\"status\":\"READY\"}}}",
                                "{\"id\":\"doc_9\",\"status\":\"READY\"}", true,
                                "Uploads FormData multipart payload without overriding Content-Type"),
                        tc("sdk_4", 3,
                                "{\"method\":\"uploadDocument\",\"args\":[\"c_1\",{\"fileName\":\"huge.pdf\",\"content\":\"x\"}],\"mockResponse\":{\"status\":413,\"body\":{\"message\":\"Payload too large\"}},\"expect\":{\"throws\":true,\"errorStatus\":413}}",
                                "Error(413)", false,
                                "Propagates 413 Payload Too Large as status-tagged error")
                )
        );
    }

    private void seedSdk5TypedClientFacade() {
        String harness = """
                export async function runSdkTestCase(userMod, tc, httpState) {
                    const Client = userMod.BuildStackLabClient || userMod.default;
                    if (typeof Client !== 'function') {
                        return { passed: false, actual: 'Missing exported class BuildStackLabClient' };
                    }
                    const client = new Client({ baseUrl: 'https://api.buildstacklab.dev/', getToken: () => 'jwt_sdk_5' });
                    if (tc.id === 'tc_sdk_5_1') {
                        httpState.queue.push({ status: 200, body: { status: 'ACCEPTED', passedTestCases: 3 } });
                        const res = await client.problems.run('prob/1', 'TypeScript', 'class A {}');
                        const req = httpState.requests[0];
                        const ok = req && req.method === 'POST'
                            && req.url.endsWith('/api/problems/prob%2F1/run')
                            && req.headers['authorization'] === 'Bearer jwt_sdk_5'
                            && req.body.includes('"language":"TypeScript"')
                            && res?.status === 'ACCEPTED';
                        return { passed: Boolean(ok), actual: JSON.stringify({ req: req?.method + ' ' + req?.url, res }) };
                    }
                    if (tc.id === 'tc_sdk_5_2') {
                        httpState.queue.push({ status: 200, body: { problemId: 'prob_1', language: 'TypeScript', code: 'v1' } });
                        const res = await client.problems.saveDraft('prob_1', 'TypeScript', 'v1');
                        const req = httpState.requests[0];
                        const ok = req && req.method === 'PUT'
                            && req.url.endsWith('/api/problems/prob_1/draft')
                            && req.body.includes('"code":"v1"')
                            && res?.problemId === 'prob_1';
                        return { passed: Boolean(ok), actual: JSON.stringify({ req: req?.method + ' ' + req?.url, res }) };
                    }
                    if (tc.id === 'tc_sdk_5_3') {
                        httpState.queue.push({ status: 422, body: { message: 'Validation failed' } });
                        try {
                            await client.submissions.submit('prob_1', 'TypeScript', '');
                            return { passed: false, actual: 'Expected 422 error to be thrown' };
                        } catch (err) {
                            const req = httpState.requests[0];
                            const ok = req?.method === 'POST' && req?.url.endsWith('/api/submissions') && err?.status === 422;
                            return { passed: Boolean(ok), actual: `status=${err?.status}, url=${req?.url}` };
                        }
                    }
                    return { passed: false, actual: 'Unknown test id' };
                }
                """;
        saveLab(
                "sdk_5",
                "Typed Resource Client & Code Execution Facade",
                "sdk-typed-resource-client-facade",
                Difficulty.HARD,
                "SDK Architecture",
                """
                Compose a clean, ergonomic top-level `BuildStackLabClient` SDK exposing modular namespaces (`client.problems` and `client.submissions`) backed by a **single** shared transport method.

                ### Requirements
                1. Validate that `config.baseUrl` is a non-empty string in `constructor` (throw an `Error` if missing).
                2. Expose `readonly problems` with:
                   - `run(problemId: string, language: string, code: string)` → `POST /api/problems/{encodeURIComponent(problemId)}/run`
                   - `saveDraft(problemId: string, language: string, code: string)` → `PUT /api/problems/{encodeURIComponent(problemId)}/draft`
                3. Expose `readonly submissions` with:
                   - `submit(problemId: string, language: string, code: string)` → `POST /api/submissions` with `{ problemId, language, code }`
                4. Inject `Authorization: Bearer <token>` on every call when `getToken?.()` returns a token, and throw status-tagged errors on non-2xx responses.
                """,
                List.of(
                        "Single shared transport function (no duplicated fetch logic per resource)",
                        "Validate required client configuration on construction",
                        "Consistent URL encoding and Bearer header propagation"
                ),
                List.of(
                        "client.problems.run hits POST /api/problems/{id}/run",
                        "client.problems.saveDraft hits PUT /api/problems/{id}/draft",
                        "client.submissions.submit rejects with status=422 on invalid payload"
                ),
                harness,
                """
                export interface SdkConfig {
                    baseUrl: string;
                    getToken?: () => string | null;
                }

                export class BuildStackLabClient {
                    private readonly baseUrl: string;
                    private readonly getToken?: () => string | null;

                    readonly problems: {
                        run: (problemId: string, language: string, code: string) => Promise<unknown>;
                        saveDraft: (problemId: string, language: string, code: string) => Promise<unknown>;
                    };

                    readonly submissions: {
                        submit: (problemId: string, language: string, code: string) => Promise<unknown>;
                    };

                    constructor(config: SdkConfig) {
                        // TODO: Validate config.baseUrl and initialize resource namespaces over one shared request() helper
                        this.baseUrl = (config?.baseUrl || '').replace(/\\/+$/, '');
                        this.getToken = config?.getToken;
                        this.problems = {
                            run: async () => undefined,
                            saveDraft: async () => undefined,
                        };
                        this.submissions = {
                            submit: async () => undefined,
                        };
                    }

                    private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
                        // TODO: Implement shared transport with Bearer auth and status error handling
                        void method;
                        void path;
                        void body;
                        return undefined as T;
                    }
                }
                """,
                """
                export class BuildStackLabClient {
                    constructor(config) {
                        // TODO: Validate config.baseUrl and initialize resource namespaces over one shared request() helper
                        this.baseUrl = (config?.baseUrl || '').replace(/\\/+$/, '');
                        this.getToken = config?.getToken;
                        this.problems = {
                            run: async () => undefined,
                            saveDraft: async () => undefined,
                        };
                        this.submissions = {
                            submit: async () => undefined,
                        };
                    }

                    async request(method, path, body) {
                        // TODO: Implement shared transport with Bearer auth and status error handling
                        return undefined;
                    }
                }
                """,
                List.of(
                        tc("sdk_5", 1, "problems.run('prob/1', 'TypeScript', 'class A {}')", "POST /api/problems/prob%2F1/run -> ACCEPTED", true,
                                "Executes run endpoint with URL encoding, Bearer auth, and JSON body"),
                        tc("sdk_5", 2, "problems.saveDraft('prob_1', 'TypeScript', 'v1')", "PUT /api/problems/prob_1/draft", true,
                                "Persists problem draft cleanly through problems resource namespace"),
                        tc("sdk_5", 3, "submissions.submit('prob_1', 'TypeScript', '') -> 422", "status=422", false,
                                "Routes submit through submissions namespace and propagates HTTP 422 error")
                )
        );
    }

    private void seedSdk6PaginationAndDedupe() {
        String harness = """
                export async function runSdkTestCase(userMod, tc, httpState) {
                    const Fetcher = userMod.PaginatedSdkFetcher || userMod.default;
                    if (typeof Fetcher !== 'function') {
                        return { passed: false, actual: 'Missing exported class PaginatedSdkFetcher' };
                    }
                    const fetcher = new Fetcher({ baseUrl: 'https://api.buildstacklab.dev' });
                    if (tc.id === 'tc_sdk_6_1') {
                        httpState.queue.push(
                            { status: 200, body: { items: [1, 2], nextCursor: 'c2' } },
                            { status: 200, body: { items: [3, 4], nextCursor: 'c3' } },
                            { status: 200, body: { items: [5], nextCursor: null } }
                        );
                        const items = await fetcher.collectAllPages('/api/problems');
                        const ok = httpState.requests.length === 3
                            && httpState.requests[1].url.includes('cursor=c2')
                            && httpState.requests[2].url.includes('cursor=c3')
                            && JSON.stringify(items) === '[1,2,3,4,5]';
                        return { passed: Boolean(ok), actual: JSON.stringify({ calls: httpState.requests.length, items }) };
                    }
                    if (tc.id === 'tc_sdk_6_2') {
                        httpState.queue.push(
                            { status: 200, body: [{ id: 'c1' }] },
                            { status: 200, body: [{ id: 'should_not_be_called' }] }
                        );
                        const [a, b] = await Promise.all([
                            fetcher.getWithDedupe('/api/courses'),
                            fetcher.getWithDedupe('/api/courses')
                        ]);
                        const ok = httpState.requests.length === 1 && JSON.stringify(a) === '[{"id":"c1"}]' && JSON.stringify(b) === '[{"id":"c1"}]';
                        return { passed: Boolean(ok), actual: JSON.stringify({ calls: httpState.requests.length, a, b }) };
                    }
                    if (tc.id === 'tc_sdk_6_3') {
                        httpState.queue.push(
                            { throwError: 'Network blip' },
                            { status: 200, body: { recovered: true } }
                        );
                        let firstFailed = false;
                        try { await fetcher.getWithDedupe('/api/courses'); } catch { firstFailed = true; }
                        const second = await fetcher.getWithDedupe('/api/courses');
                        const ok = firstFailed && httpState.requests.length === 2 && second?.recovered === true;
                        return { passed: Boolean(ok), actual: JSON.stringify({ firstFailed, calls: httpState.requests.length, second }) };
                    }
                    return { passed: false, actual: 'Unknown test id' };
                }
                """;
        saveLab(
                "sdk_6",
                "Cursor Pagination & In-Flight Request Deduplication",
                "sdk-cursor-pagination-inflight-deduplication",
                Difficulty.HARD,
                "Performance & Streaming",
                """
                Optimize high-throughput SDK clients with cursor pagination and O(1) in-flight `GET` request coalescing.

                ### Requirements
                1. `async collectAllPages<T>(path: string): Promise<T[]>`:
                   - Fetch `${baseUrl}${path}`, appending `?cursor=${encodeURIComponent(cursor)}` on subsequent requests while `page.nextCursor` is truthy.
                   - Accumulate and return flattened `items` in order in `O(N)` time.
                2. `async getWithDedupe<T>(path: string): Promise<T>`:
                   - If a `GET` request for `path` is already in-flight, return the existing `Promise` so `Promise.all` bursts trigger **only 1 HTTP request**.
                   - Always clean up the in-flight map entry inside `finally` so completed or failed requests don't stick forever.
                """,
                List.of(
                        "Walk cursor pages sequentially without duplicating array copies (O(N))",
                        "Coalesce concurrent identical in-flight GET calls via Map<string, Promise<unknown>>",
                        "Always clear in-flight entry in finally block on both success and failure"
                ),
                List.of(
                        "3 cursor pages aggregate into 5 items in exact order",
                        "Concurrent Promise.all bursts issue 1 underlying fetch call",
                        "Failed request clears pending cache so retry succeeds"
                ),
                harness,
                """
                export interface CursorPage<T> {
                    items: T[];
                    nextCursor?: string | null;
                }

                export class PaginatedSdkFetcher {
                    private readonly baseUrl: string;
                    private readonly inFlight = new Map<string, Promise<unknown>>();

                    constructor(config: { baseUrl: string }) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                    }

                    async collectAllPages<T>(path: string): Promise<T[]> {
                        // TODO: Loop while nextCursor is present and collect items in O(N)
                        void path;
                        return [];
                    }

                    async getWithDedupe<T>(path: string): Promise<T> {
                        // TODO: Share in-flight promise by path and clean up in finally
                        void path;
                        return undefined as T;
                    }
                }
                """,
                """
                export class PaginatedSdkFetcher {
                    constructor(config) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.inFlight = new Map();
                    }

                    async collectAllPages(path) {
                        // TODO: Loop while nextCursor is present and collect items in O(N)
                        return [];
                    }

                    async getWithDedupe(path) {
                        // TODO: Share in-flight promise by path and clean up in finally
                        return undefined;
                    }
                }
                """,
                List.of(
                        tc("sdk_6", 1, "collectAllPages('/api/problems') across 3 cursor pages", "[1,2,3,4,5]", true,
                                "Follows nextCursor across 3 pages cleanly"),
                        tc("sdk_6", 2, "Promise.all([getWithDedupe('/api/courses'), getWithDedupe('/api/courses')])", "calls=1", true,
                                "Deduplicates concurrent identical GET calls into 1 network request"),
                        tc("sdk_6", 3, "Retry after transient error on getWithDedupe('/api/courses')", "calls=2, recovered=true", false,
                                "Evicts failed promise in finally so subsequent retry succeeds")
                )
        );
    }

    private void saveLab(String id, String title, String slug, Difficulty difficulty, String category,
                         String description, List<String> constraints, List<String> invariants,
                         String testHarnessCode, String tsTemplate, String jsTemplate, List<TestCase> cases) {
        Problem p = new Problem(id, title, slug, difficulty, description);
        p.setTrack(TrackType.SDK);
        p.setCategory(category);
        p.setCourseId(SDK_COURSE_ID);
        p.setDocumentId(SDK_DOC_ID);
        p.setConstraints(constraints);
        p.setInvariants(invariants);
        p.setTestHarnessCode(testHarnessCode);

        Map<String, String> templates = new LinkedHashMap<>();
        templates.put("TypeScript", CodeTemplateFormatter.formatTemplate(tsTemplate, "TypeScript"));
        templates.put("JavaScript", CodeTemplateFormatter.formatTemplate(jsTemplate, "JavaScript"));
        p.setStarterTemplates(templates);
        p.setTestCaseIds(cases.stream().map(TestCase::getId).toList());

        problemRepository.save(p);
        testCaseRepository.saveAll(cases);
    }

    private static TestCase tc(String problemId, int index, String input, String expected, boolean sample, String explanation) {
        return new TestCase("tc_" + problemId + "_" + index, problemId, input, expected, sample, explanation);
    }
}
