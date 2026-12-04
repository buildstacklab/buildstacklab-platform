package com.leetcode.problem.service;

import com.leetcode.problem.config.SdkCurriculumSeeder;
import com.leetcode.problem.dto.RunCodeRequest;
import com.leetcode.problem.dto.RunCodeResponse;
import com.leetcode.problem.dto.SubmissionResponse;
import com.leetcode.problem.dto.SubmitCodeRequest;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:sdkcurriculumtestdb;DB_CLOSE_DELAY=-1")
class SdkCurriculumTest {

    @Autowired
    private CourseRepository courseRepository;

    @Autowired
    private ProblemRepository problemRepository;

    @Autowired
    private TestCaseRepository testCaseRepository;

    @Autowired
    private SdkEngineeringJudge sdkEngineeringJudge;

    @Autowired
    private ProblemService problemService;

    @Autowired
    private SubmissionService submissionService;

    private static final Map<String, String> REFERENCE_SOLUTIONS = Map.of(
            "sdk_1", """
                    export interface TransportConfig { baseUrl: string; }
                    export interface RequestOptions { query?: Record<string, string | number | boolean | null | undefined>; body?: unknown; }
                    export class BuildStackTransport {
                        private readonly baseUrl: string;
                        constructor(config: TransportConfig) { this.baseUrl = config.baseUrl.replace(/\\/+$/, ''); }
                        buildUrl(path: string, query?: Record<string, string | number | boolean | null | undefined>): string {
                            const cleanPath = path.replace(/^\\/+/, '');
                            const sp = new URLSearchParams();
                            if (query) {
                                for (const [k, v] of Object.entries(query)) {
                                    if (v !== undefined && v !== null) sp.append(k, String(v));
                                }
                            }
                            const qs = sp.toString();
                            return `${this.baseUrl}/${cleanPath}${qs ? '?' + qs : ''}`;
                        }
                        async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
                            const url = this.buildUrl(path, options.query);
                            const headers: Record<string, string> = {};
                            let body: string | undefined;
                            if (options.body !== undefined) {
                                headers['Content-Type'] = 'application/json';
                                body = JSON.stringify(options.body);
                            }
                            const res = await fetch(url, { method, headers, body });
                            if (!res.ok) throw new Error(`HTTP ${res.status}`);
                            if (res.status === 204) return undefined as T;
                            return (await res.json()) as T;
                        }
                    }
                    """,
            "sdk_2", """
                    export class AuthenticatedSdkClient {
                        private readonly baseUrl: string;
                        private readonly getToken?: () => string | null;
                        private readonly onUnauthorized?: () => void;
                        constructor(config: { baseUrl: string; getToken?: () => string | null; onUnauthorized?: () => void }) {
                            this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                            this.getToken = config.getToken;
                            this.onUnauthorized = config.onUnauthorized;
                        }
                        async fetchJson<T>(path: string, init: { method?: string; skipAuth?: boolean; body?: unknown } = {}): Promise<T> {
                            const headers: Record<string, string> = {};
                            if (!init.skipAuth) {
                                const token = this.getToken?.();
                                if (token) headers['Authorization'] = `Bearer ${token}`;
                            }
                            if (init.body !== undefined) headers['Content-Type'] = 'application/json';
                            const res = await fetch(`${this.baseUrl}${path}`, {
                                method: init.method || 'GET',
                                headers,
                                body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
                            });
                            if (!res.ok) {
                                if (res.status === 401) this.onUnauthorized?.();
                                const err = new Error(`HTTP ${res.status}`) as Error & { status: number };
                                err.status = res.status;
                                throw err;
                            }
                            return (await res.json()) as T;
                        }
                    }
                    """,
            "sdk_3", """
                    export class ApiError extends Error {
                        readonly status: number;
                        constructor(status: number, message: string) {
                            super(message);
                            this.name = 'ApiError';
                            this.status = status;
                        }
                    }
                    export class ResilientSdkClient {
                        private readonly baseUrl: string;
                        constructor(config: { baseUrl: string }) { this.baseUrl = config.baseUrl.replace(/\\/+$/, ''); }
                        async execute<T>(path: string, options: { method?: string; idempotencyKey?: string; maxRetries?: number } = {}): Promise<T> {
                            const maxRetries = options.maxRetries ?? 2;
                            const headers: Record<string, string> = {};
                            if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
                            let lastErr: unknown;
                            for (let attempt = 0; attempt <= maxRetries; attempt++) {
                                try {
                                    const res = await fetch(`${this.baseUrl}${path}`, { method: options.method || 'GET', headers });
                                    if (res.ok) return (await res.json()) as T;
                                    let msg = `HTTP ${res.status}`;
                                    try {
                                        const data = await res.json() as { message?: string; error?: string };
                                        msg = data.message || data.error || msg;
                                    } catch {}
                                    const err = new ApiError(res.status, msg);
                                    if (res.status !== 429 && res.status < 500) throw err;
                                    lastErr = err;
                                } catch (e) {
                                    if (e instanceof ApiError && e.status !== 429 && e.status < 500) throw e;
                                    lastErr = e;
                                }
                            }
                            throw lastErr;
                        }
                    }
                    """,
            "sdk_4", """
                    export class CourseSdkModule {
                        private readonly baseUrl: string;
                        constructor(config: { baseUrl: string }) { this.baseUrl = config.baseUrl.replace(/\\/+$/, ''); }
                        async listProblems(courseId: string, track?: string): Promise<unknown[]> {
                            const qs = track ? `?track=${encodeURIComponent(track)}` : '';
                            const res = await fetch(`${this.baseUrl}/api/courses/${encodeURIComponent(courseId)}/problems${qs}`);
                            if (!res.ok) { const e = new Error('HTTP ' + res.status) as Error & { status: number }; e.status = res.status; throw e; }
                            return (await res.json()) as unknown[];
                        }
                        async uploadDocument(courseId: string, opts: { fileName: string; content: string; title?: string; track?: string; easyCount?: number; mediumCount?: number; hardCount?: number }): Promise<unknown> {
                            const form = new FormData();
                            form.append('file', new Blob([opts.content], { type: 'application/pdf' }), opts.fileName);
                            if (opts.title) form.append('title', opts.title);
                            if (opts.track) form.append('track', opts.track);
                            if (opts.easyCount !== undefined) form.append('easyCount', String(opts.easyCount));
                            if (opts.mediumCount !== undefined) form.append('mediumCount', String(opts.mediumCount));
                            if (opts.hardCount !== undefined) form.append('hardCount', String(opts.hardCount));
                            const res = await fetch(`${this.baseUrl}/api/courses/${encodeURIComponent(courseId)}/documents`, { method: 'POST', body: form });
                            if (!res.ok) { const e = new Error('HTTP ' + res.status) as Error & { status: number }; e.status = res.status; throw e; }
                            return await res.json();
                        }
                    }
                    """,
            "sdk_5", """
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
                        constructor(config: { baseUrl: string; getToken?: () => string | null }) {
                            if (!config?.baseUrl) throw new Error('baseUrl is required');
                            this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                            this.getToken = config.getToken;
                            this.problems = {
                                run: (id, language, code) => this.request('POST', `/api/problems/${encodeURIComponent(id)}/run`, { language, code }),
                                saveDraft: (id, language, code) => this.request('PUT', `/api/problems/${encodeURIComponent(id)}/draft`, { language, code }),
                            };
                            this.submissions = {
                                submit: (problemId, language, code) => this.request('POST', '/api/submissions', { problemId, language, code }),
                            };
                        }
                        private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
                            const headers: Record<string, string> = {};
                            const token = this.getToken?.();
                            if (token) headers['Authorization'] = `Bearer ${token}`;
                            if (body !== undefined) headers['Content-Type'] = 'application/json';
                            const res = await fetch(`${this.baseUrl}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
                            if (!res.ok) { const e = new Error('HTTP ' + res.status) as Error & { status: number }; e.status = res.status; throw e; }
                            return (await res.json()) as T;
                        }
                    }
                    """,
            "sdk_6", """
                    export class PaginatedSdkFetcher {
                        private readonly baseUrl: string;
                        private readonly inFlight = new Map<string, Promise<unknown>>();
                        constructor(config: { baseUrl: string }) { this.baseUrl = config.baseUrl.replace(/\\/+$/, ''); }
                        async collectAllPages<T>(path: string): Promise<T[]> {
                            const out: T[] = [];
                            let cursor: string | null | undefined = null;
                            do {
                                const url = `${this.baseUrl}${path}${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`;
                                const res = await fetch(url);
                                if (!res.ok) throw new Error('HTTP ' + res.status);
                                const page = (await res.json()) as { items?: T[]; nextCursor?: string | null };
                                if (Array.isArray(page.items)) out.push(...page.items);
                                cursor = page.nextCursor;
                            } while (cursor);
                            return out;
                        }
                        async getWithDedupe<T>(path: string): Promise<T> {
                            const existing = this.inFlight.get(path) as Promise<T> | undefined;
                            if (existing) return existing;
                            const promise = (async () => {
                                const res = await fetch(`${this.baseUrl}${path}`);
                                if (!res.ok) throw new Error('HTTP ' + res.status);
                                return (await res.json()) as T;
                            })().finally(() => {
                                this.inFlight.delete(path);
                            });
                            this.inFlight.set(path, promise);
                            return promise;
                        }
                    }
                    """
    );

    @Test
    void seededCurriculumExistsAndAllSixLabsPassWithReferenceSolutions() {
        assertTrue(courseRepository.existsById(SdkCurriculumSeeder.SDK_COURSE_ID));
        List<Problem> sdkProblems = problemRepository.findByTrack(TrackType.SDK);
        assertEquals(6, sdkProblems.size());

        for (Problem p : sdkProblems) {
            List<TestCase> cases = testCaseRepository.findByProblemId(p.getId());
            assertFalse(cases.isEmpty(), "Missing test cases for " + p.getId());

            String starterTs = p.getStarterTemplates().get("TypeScript");
            assertNotNull(starterTs, "Missing TypeScript template for " + p.getId());
            assertTrue(starterTs.contains("\n"), "Starter template should be multi-line for " + p.getId());
            assertNotNull(p.getStarterTemplates().get("JavaScript"), "Missing JS template for " + p.getId());
            assertFalse(p.getStarterTemplates().containsKey("C++"), "SDK lab should not contain dummy C++ solve() stub");

            // Verify starter code compiles cleanly (does not throw COMPILATION_ERROR)
            CodeExecutionJudge.JudgeResult starterRes = sdkEngineeringJudge.evaluate(p, "TypeScript", starterTs, cases);
            assertNotEquals(SubmissionStatus.COMPILATION_ERROR, starterRes.getStatus(),
                    () -> "Starter failed to compile for " + p.getId() + ": " + starterRes.getCompileError());

            // Verify reference solution passes 100% of sample + hidden test cases
            String solution = REFERENCE_SOLUTIONS.get(p.getId());
            assertNotNull(solution, "Missing test reference solution for " + p.getId());
            CodeExecutionJudge.JudgeResult refRes = sdkEngineeringJudge.evaluate(p, "TypeScript", solution, cases);
            assertEquals(SubmissionStatus.ACCEPTED, refRes.getStatus(),
                    () -> "Reference solution failed for " + p.getId() + ": " + refRes.getTestCaseResults());
            assertEquals(cases.size(), refRes.getPassedTestCases());
        }
    }

    @Test
    void runCodeAndSubmitCodeExposeSdkHttpTraceLogs() {
        String code = REFERENCE_SOLUTIONS.get("sdk_1");

        RunCodeResponse runRes = problemService.runCode("sdk_1", new RunCodeRequest("TypeScript", code));
        assertEquals(SubmissionStatus.ACCEPTED, runRes.getStatus());
        assertNotNull(runRes.getLogs());
        assertFalse(runRes.getLogs().isEmpty(), "Expected HTTP trace logs in runCode response");
        assertTrue(runRes.getLogs().stream().anyMatch(l -> l.contains("/api/problems")),
                "Expected /api/problems request trace log, got: " + runRes.getLogs());

        SubmissionResponse subRes = submissionService.submitCode(new SubmitCodeRequest("sdk_1", "TypeScript", code));
        assertEquals(SubmissionStatus.ACCEPTED, subRes.getStatus());
        assertNotNull(subRes.getLogs());
        assertFalse(subRes.getLogs().isEmpty(), "Expected HTTP trace logs in submitCode response");
        assertEquals(3, subRes.getTotalTestCases());
        assertEquals(3, subRes.getPassedTestCases());
    }
}
