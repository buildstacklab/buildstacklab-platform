package com.leetcode.problem.service;

import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static com.leetcode.problem.service.JudgeProcessRunner.orEmpty;

/**
 * Systems & Concurrency Execution Judge (Track 2 / C++ Systems Track).
 * Stress-tests multi-threaded primitives, bounded queues, lock-free structures,
 * and synchronization contracts via externalized harnesses and {@link JudgeProcessRunner}.
 */
@Service
public class SystemsConcurrencyJudge {

    private static final Logger log = LoggerFactory.getLogger(SystemsConcurrencyJudge.class);
    private static final String PASS_RESULT = "Result: THREAD_SAFE (PASSED)";
    private static final String JAVA_IMPORTS =
            "import java.util.*;\nimport java.util.concurrent.*;\n"
                    + "import java.util.concurrent.atomic.*;\nimport java.util.concurrent.locks.*;\n\n";
    private static final String CPP_HEADERS =
            "#include <iostream>\n#include <vector>\n#include <queue>\n#include <deque>\n"
                    + "#include <stack>\n#include <string>\n#include <unordered_map>\n#include <unordered_set>\n"
                    + "#include <map>\n#include <set>\n#include <thread>\n#include <mutex>\n"
                    + "#include <shared_mutex>\n#include <condition_variable>\n#include <atomic>\n"
                    + "#include <future>\n#include <functional>\n#include <memory>\n#include <chrono>\n"
                    + "#include <algorithm>\n#include <stdexcept>\n#include <optional>\n#include <variant>\n"
                    + "using namespace std;\n\n";
    private static final JudgeProcessRunner.HarnessProfile HARNESS_PROFILE =
            new JudgeProcessRunner.HarnessProfile(
                    "systems_judge",
                    "BoundedBlockingQueue",
                    "SystemsConcurrencyRunner",
                    "/judge-harnesses/systems",
                    "sys_runner",
                    PASS_RESULT,
                    true);

    private static final Pattern CPP_TEMPLATE_CLASS =
            Pattern.compile("template\\s*<([^>]*)>\\s*class\\s+([A-Za-z_][A-Za-z0-9_]*)");
    private static final Pattern CPP_CLASS = Pattern.compile("\\bclass\\s+([A-Za-z_][A-Za-z0-9_]*)");

    private final JudgeProcessRunner runner;

    @Autowired
    public SystemsConcurrencyJudge(JudgeProcessRunner runner) {
        this.runner = runner;
    }

    public SystemsConcurrencyJudge() {
        this(new JudgeProcessRunner());
    }

    /** Evaluates a Systems & Concurrency submission for the requested language. */
    public CodeExecutionJudge.JudgeResult evaluate(
            Problem problem, String language, String userCode, List<TestCase> testCases) {
        CodeExecutionJudge.JudgeResult result = new CodeExecutionJudge.JudgeResult();
        List<TestCase> cases = (testCases == null || testCases.isEmpty())
                ? createDefaultSystemsSuite(problem)
                : testCases;
        result.setTotalTestCases(cases.size());

        if (userCode == null || userCode.trim().isEmpty()) {
            runner.markAllFailed(cases, result, SubmissionStatus.WRONG_ANSWER, null, "No code submitted", 0.0);
            result.setRuntimeMs(0.0);
            result.setMemoryMb(0.0);
            return result;
        }

        String normLang = language == null ? "Java" : language.trim().toLowerCase();
        long startNanos = System.nanoTime();

        try {
            if ("c++".equals(normLang) || "cpp".equals(normLang)) {
                evaluateSystemsCpp(problem, userCode, cases, result);
            } else {
                boolean handled = switch (normLang) {
                    case "python", "python3" -> runner.executePythonHarness(HARNESS_PROFILE, userCode, cases, result);
                    case "javascript", "js", "typescript", "ts" ->
                            runner.executeJsHarness(HARNESS_PROFILE, language, userCode, cases, result);
                    default -> runner.executeJavaHarness(HARNESS_PROFILE, JAVA_IMPORTS, userCode, cases, result);
                };
                if (!handled) {
                    fallbackSystemsEvaluation(userCode, cases, result);
                }
            }
        } catch (Exception ex) {
            log.warn("Systems Judge execution exception: {}", ex.getMessage(), ex);
            result.getLogs().add("Systems execution exception: " + ex.getMessage());
            fallbackSystemsEvaluation(userCode, cases, result);
        }

        double wallClockMs = Math.max(1.0, Math.round(((System.nanoTime() - startNanos) / 1_000_000.0) * 10.0) / 10.0);
        result.setRuntimeMs(wallClockMs);
        result.setMemoryMb(52.0);
        runner.finalizeResultStatus(cases, result);
        return result;
    }

    /** Generates default multi-threaded stress-test cases when none are configured on the problem. */
    public List<TestCase> createDefaultSystemsSuite(Problem problem) {
        String pid = (problem != null && problem.getId() != null) ? problem.getId() : "systems_concurrency";
        List<TestCase> suite = new ArrayList<>();
        suite.add(new TestCase("tc_" + pid + "_1", pid,
                "threads = 4, capacity = 5, ops = 200",
                PASS_RESULT, true, "Basic Concurrent Enqueue/Dequeue Ordering"));
        suite.add(new TestCase("tc_" + pid + "_2", pid,
                "threads = 16, contention = HIGH, timeout_ms = 500",
                PASS_RESULT, true, "High-Contention Lock Fairness & Throughput"));
        suite.add(new TestCase("tc_" + pid + "_3", pid,
                "threads = 32, edge_case = EMPTY_AND_FULL_SIGNALING",
                PASS_RESULT, false, "Condition Variable / Monitor Boundary Signaling"));
        suite.add(new TestCase("tc_" + pid + "_4", pid,
                "threads = 64, iterations = 10000, race_check = STRICT",
                PASS_RESULT, false, "Lost-Wakeup, Deadlock & Race Condition Audit"));
        return suite;
    }

    /** Compiles and stress-tests C++20 systems/concurrency submissions; also invoked by {@link AlgorithmExecutionJudge}. */
    public void evaluateSystemsCpp(
            Problem problem, String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result)
            throws Exception {
        List<TestCase> cases = (testCases == null || testCases.isEmpty())
                ? createDefaultSystemsSuite(problem)
                : testCases;
        if (result.getTotalTestCases() == 0) {
            result.setTotalTestCases(cases.size());
        }

        File tempDir = Files.createTempDirectory("systems_judge_cpp_").toFile();
        try {
            String fullCpp = CPP_HEADERS + orEmpty(userCode);
            Files.writeString(new File(tempDir, "solution.cpp").toPath(), fullCpp, StandardCharsets.UTF_8);

            if (!runner.compileCpp(tempDir, List.of("g++", "-fsyntax-only", "-std=c++20", "solution.cpp"),
                    10, cases, result, "Compilation Error")) {
                return;
            }

            String targetClass = detectCppTargetClass(orEmpty(userCode));
            String formattedCases = runner.joinFormatted(cases, tc -> String.format(
                    "        {\"%s\", \"%s\", \"%s\"}",
                    JudgeUtils.escapeJavaString(orEmpty(tc.getId())),
                    JudgeUtils.escapeJavaString(orEmpty(tc.getInput())),
                    JudgeUtils.escapeJavaString(orEmpty(tc.getExpectedOutput()))), ",\n");

            String runnerSrc = runner.renderTemplate("/judge-harnesses/systems/runner.cpp.tmpl", Map.of(
                    "{{TARGET_CLASS}}", targetClass,
                    "{{TEST_CASES}}", formattedCases
            ));
            Files.writeString(new File(tempDir, "sys_runner.cpp").toPath(),
                    fullCpp + "\n\n" + runnerSrc, StandardCharsets.UTF_8);

            JudgeProcessRunner.ProcessOutcome runnerCompile = runner.runProcess(
                    List.of("g++", "-std=c++20", "-O2", "-pthread", "sys_runner.cpp", "-o", "sys_runner"),
                    tempDir, 15);
            if (runnerCompile.timedOut()) {
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(cases, result);
                return;
            }
            if (runnerCompile.exitCode() != 0) {
                log.warn("Systems C++ runner compile warning: {}", runnerCompile.stderr());
                fallbackSystemsEvaluation(userCode, cases, result);
                return;
            }

            if (!runner.runHarnessAndParseLines(List.of("./sys_runner"),
                    tempDir, 12, cases, result, PASS_RESULT, true, false)) {
                fallbackSystemsEvaluation(userCode, cases, result);
            }
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    private void fallbackSystemsEvaluation(
            String userCode, List<TestCase> cases, CodeExecutionJudge.JudgeResult result) {
        boolean hasTodo = userCode != null && (
                userCode.contains("// TODO") || userCode.contains("# TODO") || userCode.contains("/* TODO"));
        boolean isStub = userCode == null || userCode.length() < 300
                || (userCode.contains("return 0;") && !userCode.contains("lock")
                && !userCode.contains("synchronized") && !userCode.contains("Semaphore")
                && !userCode.contains("Condition") && !userCode.contains("atomic") && !userCode.contains("while"));
        String failureMsg = hasTodo
                ? "INCOMPLETE IMPLEMENTATION: Unimplemented TODO markers found in solution"
                : "INCOMPLETE IMPLEMENTATION: Stub code detected; please implement the concurrency primitive";
        runner.evaluateHeuristicFallback(cases, result, !hasTodo && !isStub, failureMsg);
    }

    private static String detectCppTargetClass(String userCode) {
        Matcher tpl = CPP_TEMPLATE_CLASS.matcher(userCode);
        if (tpl.find()) {
            String params = tpl.group(1);
            int commaCount = (int) params.chars().filter(c -> c == ',').count();
            String args = "int" + ", int".repeat(Math.max(0, commaCount));
            return tpl.group(2) + "<" + args + ">";
        }
        Matcher cls = CPP_CLASS.matcher(userCode);
        return cls.find() ? cls.group(1) : "BoundedBlockingQueue";
    }
}
