package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SdkEngineeringJudgeTest {

    private final SdkEngineeringJudge judge = new SdkEngineeringJudge(new ObjectMapper());

    private Problem createSdkProblem(String id, String tsTemplate) {
        Problem p = new Problem(id, "SDK Lab", "sdk-lab-" + id, Difficulty.EASY, "Build an SDK client.");
        p.setTrack(TrackType.SDK);
        p.setStarterTemplates(Map.of("TypeScript", tsTemplate));
        return p;
    }

    @Test
    void typescriptSdkPassesBearerAuthQueryAndJsonParsing() {
        String tsCode = """
                interface ClientConfig {
                    baseUrl: string;
                    getToken?: () => string;
                }

                class ApiError extends Error {
                    status: number;
                    constructor(status: number, message: string) {
                        super(message);
                        this.name = 'ApiError';
                        this.status = status;
                    }
                }

                class BuildStackSdk {
                    private baseUrl: string;
                    private getToken?: () => string;

                    constructor(config: ClientConfig) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.getToken = config.getToken;
                    }

                    async getProblems<T>(query: Record<string, string>): Promise<T> {
                        const qs = new URLSearchParams(query).toString();
                        const headers: Record<string, string> = {};
                        const token = this.getToken?.();
                        if (token) {
                            headers['Authorization'] = `Bearer ${token}`;
                        }
                        const res = await fetch(`${this.baseUrl}/api/problems?${qs}`, { headers });
                        if (!res.ok) {
                            throw new ApiError(res.status, `HTTP ${res.status}`);
                        }
                        return (await res.json()) as T;
                    }
                }
                """;

        Problem prob = createSdkProblem("auth_query", tsCode);
        List<TestCase> cases = List.of(
                new TestCase("tc1", prob.getId(),
                        "{\"method\":\"getProblems\",\"args\":[{\"track\":\"SDK\"}],\"token\":\"tok_abc\",\"mockResponse\":{\"status\":200,\"body\":[{\"id\":\"p1\"}]},\"expect\":{\"method\":\"GET\",\"urlContains\":\"/api/problems\",\"query\":{\"track\":\"SDK\"},\"header\":{\"Authorization\":\"Bearer tok_abc\"},\"result\":[{\"id\":\"p1\"}]}}",
                        "[{\"id\":\"p1\"}]", true, "Auth header + query serialization"),
                new TestCase("tc2", prob.getId(),
                        "{\"method\":\"getProblems\",\"args\":[{\"track\":\"SDK\"}],\"mockResponse\":{\"status\":404,\"body\":{\"error\":\"Not found\"}},\"expect\":{\"throws\":true,\"errorStatus\":404}}",
                        "ApiError(404)", true, "Maps 404 to ApiError")
        );

        CodeExecutionJudge.JudgeResult res = judge.evaluate(prob, "TypeScript", tsCode, cases);
        assertEquals(SubmissionStatus.ACCEPTED, res.getStatus(), () -> "Logs: " + res.getLogs() + ", results: " + res.getTestCaseResults());
        assertEquals(2, res.getPassedTestCases());
        assertFalse(res.getLogs().isEmpty(), "Expected HTTP trace logs");
        assertTrue(res.getLogs().get(0).contains("GET https://api.buildstacklab.test/api/problems?track=SDK"));
    }

    @Test
    void typescriptRetryMiddlewareSupportsParameterPropertiesAndBackoff() {
        String tsCode = """
                export class RetryClient {
                    constructor(private readonly baseUrl: string) {}

                    async fetchWithRetry(path: string, maxRetries: number = 2): Promise<unknown> {
                        let lastErr: unknown = null;
                        for (let attempt = 0; attempt <= maxRetries; attempt++) {
                            const res = await fetch(`${this.baseUrl}${path}`);
                            if (res.ok) {
                                return await res.json();
                            }
                            if (res.status < 500 && res.status !== 429) {
                                const err = new Error(`HTTP ${res.status}`) as Error & { status: number };
                                err.status = res.status;
                                throw err;
                            }
                            lastErr = new Error(`HTTP ${res.status}`);
                        }
                        throw lastErr;
                    }
                }
                """;

        Problem prob = createSdkProblem("retry", tsCode);
        List<TestCase> cases = List.of(
                new TestCase("tc_retry_1", prob.getId(),
                        "{\"method\":\"fetchWithRetry\",\"args\":[\"/v1/courses\",2],\"mockResponses\":[{\"status\":503},{\"status\":200,\"body\":{\"ok\":true}}],\"expect\":{\"minCalls\":2,\"result\":{\"ok\":true}}}",
                        "{\"ok\":true}", true, "Retries 503 and returns 200"),
                new TestCase("tc_retry_2", prob.getId(),
                        "{\"method\":\"fetchWithRetry\",\"args\":[\"/v1/courses\",2],\"mockResponses\":[{\"status\":400}],\"expect\":{\"throws\":true,\"errorStatus\":400,\"callCount\":1}}",
                        "Error(400)", true, "Does not retry 400 Bad Request")
        );

        CodeExecutionJudge.JudgeResult res = judge.evaluate(prob, "TypeScript", tsCode, cases);
        assertEquals(SubmissionStatus.ACCEPTED, res.getStatus(), () -> "Results: " + res.getTestCaseResults());
        assertEquals(2, res.getPassedTestCases());
    }

    @Test
    void typescriptSyntaxErrorReportsCompilationError() {
        String brokenTs = "export class Broken { run(x: ): number { return 1; } }";
        Problem prob = createSdkProblem("syntax_err", brokenTs);
        CodeExecutionJudge.JudgeResult res = judge.evaluate(prob, "TypeScript", brokenTs, SdkEngineeringJudge.createDefaultSdkSuite(prob));

        assertEquals(SubmissionStatus.COMPILATION_ERROR, res.getStatus());
        assertNotNull(res.getCompileError());
        assertEquals(0, res.getPassedTestCases());
    }

    @Test
    void customHarnessAndKeyValFallbackExecuteCleanly() {
        String tsCode = """
                export function buildEndpointUrl(baseUrl: string, path: string): string {
                    return baseUrl.replace(/\\/+$/, '') + '/' + path.replace(/^\\/+/, '');
                }
                """;
        Problem prob = createSdkProblem("url_join", tsCode);
        List<TestCase> cases = List.of(
                new TestCase("tc_kv", prob.getId(),
                        "baseUrl = \"https://api.example.com/\", path = \"/v1/courses\"",
                        "\"https://api.example.com/v1/courses\"", true, "Joins slashes cleanly")
        );
        CodeExecutionJudge.JudgeResult kvRes = judge.evaluate(prob, "TypeScript", tsCode, cases);
        assertEquals(SubmissionStatus.ACCEPTED, kvRes.getStatus());

        prob.setTestHarnessCode("""
                export async function runSdkTestCase(mod: { buildEndpointUrl: (a: string, b: string) => string }, tc: { expected: string }) {
                    const actual = mod.buildEndpointUrl('https://x.dev/', '/sdk');
                    return { passed: actual === 'https://x.dev/sdk', actual };
                }
                """);
        CodeExecutionJudge.JudgeResult harnessRes = judge.evaluate(prob, "TypeScript", tsCode, List.of(
                new TestCase("tc_custom", prob.getId(), "ignored", "https://x.dev/sdk", true, "Custom TS harness")
        ));
        assertEquals(SubmissionStatus.ACCEPTED, harnessRes.getStatus());
    }

    @Test
    void pythonAndJavaCompilationErrorsHandledCleanly() {
        Problem prob = createSdkProblem("py_java_err", "export class Sdk {}");
        CodeExecutionJudge.JudgeResult pyRes = judge.evaluate(prob, "Python3", "def broken(:\n    pass", List.of(
                new TestCase("tc_py", prob.getId(), "x = 1", "1", true, "Syntax error")
        ));
        assertEquals(SubmissionStatus.COMPILATION_ERROR, pyRes.getStatus());

        CodeExecutionJudge.JudgeResult javaRes = judge.evaluate(prob, "Java", "public class Sdk { int x = ; }", List.of(
                new TestCase("tc_java", prob.getId(), "x = 1", "1", true, "Compile error")
        ));
        assertEquals(SubmissionStatus.COMPILATION_ERROR, javaRes.getStatus());
    }

    @Test
    void ephemeralSuiteAndCodeExecutionFacadeDispatchSdkCleanly() {
        Problem prob = createSdkProblem("dispatch", "export class ApiClient { async request(p: string) { const r = await fetch(p); return r.json(); } }");
        EphemeralTestCaseGenerator eph = new EphemeralTestCaseGenerator();
        List<TestCase> suite = eph.generateSuite(prob, List.of(), 100);
        assertEquals(2, suite.size());

        CodeExecutionJudge facade = new CodeExecutionJudge(null, null, null, null, judge);
        CodeExecutionJudge.JudgeResult res = facade.evaluate(prob, "TypeScript", """
                export class ApiClient {
                    async request(path: string, init: { headers?: Record<string, string> } = {}) {
                        const headers: Record<string, string> = { Authorization: 'Bearer tok_demo', ...(init.headers || {}) };
                        const res = await fetch('https://api.buildstacklab.test' + path, { headers });
                        if (!res.ok) {
                            const err: Error & { status?: number } = new Error('HTTP ' + res.status);
                            err.name = 'ApiError';
                            err.status = res.status;
                            throw err;
                        }
                        return await res.json();
                    }
                }
                """, suite);
        assertEquals(SubmissionStatus.ACCEPTED, res.getStatus());
        assertEquals(2, res.getPassedTestCases());
    }
}
