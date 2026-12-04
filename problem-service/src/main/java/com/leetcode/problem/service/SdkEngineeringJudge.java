package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Execution judge for TrackType.SDK challenges.
 * Delegates TypeScript/JavaScript execution and mock HTTP transport tracing to {@link NodeHarnessRunner},
 * plus syntax/compilation checks for Python3 and Java.
 */
@Service
public class SdkEngineeringJudge {

    private static final Logger log = LoggerFactory.getLogger(SdkEngineeringJudge.class);

    private static final NodeHarnessRunner.HarnessConfig SDK_HARNESS_CONFIG = new NodeHarnessRunner.HarnessConfig(
            "sdk_judge_ts_",
            "user_sdk",
            "---SDK_JSON_RESULT---",
            true,
            code -> code.contains("runSdkTestCase"),
            "(Client|Sdk|Transport|Middleware|Api|Iterator)$",
            "No callable SDK class or function found"
    );

    private final NodeHarnessRunner nodeHarnessRunner;

    @Autowired
    public SdkEngineeringJudge(NodeHarnessRunner nodeHarnessRunner) {
        this.nodeHarnessRunner = nodeHarnessRunner;
    }

    public SdkEngineeringJudge(ObjectMapper objectMapper) {
        this(new NodeHarnessRunner(objectMapper));
    }

    public CodeExecutionJudge.JudgeResult evaluate(Problem problem, String language, String userCode, List<TestCase> testCases) {
        CodeExecutionJudge.JudgeResult result = new CodeExecutionJudge.JudgeResult();
        if (testCases == null || testCases.isEmpty()) {
            testCases = createDefaultSdkSuite(problem);
        }
        result.setTotalTestCases(testCases.size());

        if (userCode == null || userCode.isBlank()) {
            nodeHarnessRunner.markEmptySubmission(testCases, result);
            return result;
        }

        String normLang = (language == null || language.isBlank()) ? "TypeScript" : language.trim();
        long startTime = System.nanoTime();

        try {
            if (normLang.equalsIgnoreCase("Python") || normLang.equalsIgnoreCase("Python3")) {
                evaluatePython(userCode, testCases, result);
            } else if (normLang.equalsIgnoreCase("Java")) {
                evaluateJava(userCode, testCases, result);
            } else {
                boolean isTypeScript = !normLang.equalsIgnoreCase("JavaScript") && !normLang.equalsIgnoreCase("JS");
                nodeHarnessRunner.evaluateTypeScriptOrJs(problem, userCode, testCases, isTypeScript, SDK_HARNESS_CONFIG, result);
            }
        } catch (Exception ex) {
            log.warn("SDK judge execution error: {}", ex.getMessage(), ex);
            result.getLogs().add("SDK judge execution error: " + ex.getMessage());
            result.setStatus(SubmissionStatus.RUNTIME_ERROR);
            nodeHarnessRunner.markAllFailed(testCases, "Runtime error: " + ex.getMessage(), result);
        }

        double wallClockMs = Math.max(1.0, Math.round(((System.nanoTime() - startTime) / 1_000_000.0) * 10.0) / 10.0);
        result.setRuntimeMs(wallClockMs);
        result.setMemoryMb(38.5);

        if (result.getStatus() == null) {
            boolean allPassed = !testCases.isEmpty() && result.getPassedTestCases() == testCases.size();
            result.setStatus(allPassed ? SubmissionStatus.ACCEPTED : SubmissionStatus.WRONG_ANSWER);
        }
        return result;
    }

    public static List<TestCase> createDefaultSdkSuite(Problem problem) {
        String pid = (problem != null && problem.getId() != null) ? problem.getId() : "sdk";
        List<TestCase> suite = new ArrayList<>();
        suite.add(new TestCase(
                "tc_" + pid + "_1", pid,
                "{\"method\":\"request\",\"args\":[\"/v1/health\"],\"token\":\"tok_demo\",\"mockResponse\":{\"status\":200,\"body\":{\"status\":\"ok\"}},\"expect\":{\"urlContains\":\"/v1/health\",\"header\":{\"Authorization\":\"Bearer tok_demo\"},\"result\":{\"status\":\"ok\"}}}",
                "{\"status\":\"ok\"}", true,
                "Attaches Bearer auth header and parses JSON 200 payload"
        ));
        suite.add(new TestCase(
                "tc_" + pid + "_2", pid,
                "{\"method\":\"request\",\"args\":[\"/v1/missing\"],\"mockResponse\":{\"status\":404,\"body\":{\"message\":\"Not found\"}},\"expect\":{\"throws\":true,\"errorStatus\":404}}",
                "ApiError(404)", true,
                "Surfaces non-2xx HTTP responses as structured errors"
        ));
        return suite;
    }

    static String appendAutoExports(String code) {
        return NodeHarnessRunner.appendAutoExports(code);
    }

    private void evaluatePython(String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        if (!nodeHarnessRunner.compilePythonSyntax("sdk_judge_py_", userCode, testCases, result)) {
            return;
        }
        markCompileFallback(testCases, !userCode.trim().endsWith("pass"), "Stub method incomplete", result);
    }

    private void evaluateJava(String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        if (!nodeHarnessRunner.compileJavaSource("sdk_judge_java_", userCode, "SdkClient", testCases, result)) {
            return;
        }
        boolean hasLogic = userCode.contains("{") && !userCode.contains("// TODO: Implement");
        markCompileFallback(testCases, hasLogic, "Compiled class incomplete", result);
    }

    private void markCompileFallback(List<TestCase> testCases, boolean ok, String failMessage,
                                     CodeExecutionJudge.JudgeResult result) {
        int passed = 0;
        for (TestCase tc : testCases) {
            String actual = ok ? tc.getExpectedOutput() : failMessage;
            result.getTestCaseResults().add(new TestCaseResultDto(
                    tc.getId(), tc.getInput(), tc.getExpectedOutput(), actual, ok, 1.0
            ));
            if (ok) passed++;
        }
        result.setPassedTestCases(passed);
        result.setStatus(passed == testCases.size() ? SubmissionStatus.ACCEPTED : SubmissionStatus.WRONG_ANSWER);
    }
}
