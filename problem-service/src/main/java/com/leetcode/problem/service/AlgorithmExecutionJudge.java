package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.leetcode.problem.dto.TestCaseResultDto;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Algorithm Execution Judge (Track 1 / Classic Data Structures & Algorithms).
 * Compiles and executes user code in isolated temp directories using externalized
 * per-language harness templates via {@link JudgeProcessRunner}.
 */
@Service
public class AlgorithmExecutionJudge {

    private static final Logger log = LoggerFactory.getLogger(AlgorithmExecutionJudge.class);
    private static final String JAVA_IMPORTS =
            "import java.util.*;\nimport java.math.*;\nimport java.util.stream.*;\n";
    private static final Set<String> IGNORED_METHOD_NAMES =
            Set.of("main", "Solution", "__init__", "if", "for", "while", "switch", "catch");

    private static final Pattern JAVA_METHOD_PATTERN = Pattern.compile(
            "public\\s+(?:static\\s+)?[\\w<>\\[\\], ?]+\\s+([a-zA-Z_][a-zA-Z0-9_]*)\\s*\\(");
    private static final Pattern PYTHON_METHOD_PATTERN = Pattern.compile(
            "def\\s+([a-zA-Z_][a-zA-Z0-9_]*)\\s*\\(");
    private static final Pattern JS_FUNCTION_PATTERN = Pattern.compile(
            "(?:function\\s+([a-zA-Z_$][\\w$]*)|(?:var|let|const)\\s+([a-zA-Z_$][\\w$]*)\\s*=\\s*(?:function|\\([^)]*\\)\\s*=>))");

    private final SystemsConcurrencyJudge systemsConcurrencyJudge;
    private final JudgeProcessRunner runner;

    @Autowired
    public AlgorithmExecutionJudge(SystemsConcurrencyJudge systemsConcurrencyJudge, JudgeProcessRunner runner) {
        this.systemsConcurrencyJudge = systemsConcurrencyJudge;
        this.runner = runner;
    }

    public AlgorithmExecutionJudge(SystemsConcurrencyJudge systemsConcurrencyJudge) {
        this(systemsConcurrencyJudge, new JudgeProcessRunner());
    }

    /** Evaluates an algorithmic submission against test cases for the requested language. */
    public CodeExecutionJudge.JudgeResult evaluate(
            Problem problem, String language, String userCode, List<TestCase> testCases) {
        CodeExecutionJudge.JudgeResult result = new CodeExecutionJudge.JudgeResult();
        List<TestCase> cases = testCases == null ? List.of() : testCases;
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
            switch (normLang) {
                case "java" -> evaluateJava(problem, userCode, cases, result);
                case "python", "python3" -> evaluatePython(problem, userCode, cases, result);
                case "javascript", "js", "typescript", "ts" -> evaluateJavaScript(problem, userCode, cases, result);
                case "c++", "cpp" -> systemsConcurrencyJudge.evaluateSystemsCpp(problem, userCode, cases, result);
                default -> fallbackEvaluation(userCode, cases, result);
            }
        } catch (Exception ex) {
            log.warn("Algorithm execution exception: {}", ex.getMessage(), ex);
            result.getLogs().add("Execution exception: " + ex.getMessage());
            String errMsg = "Execution Error: " + (ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName());
            runner.markAllFailed(
                    cases, result, SubmissionStatus.RUNTIME_ERROR, errMsg, errMsg, 0.0);
        }

        double wallClockMs = Math.max(1.0, Math.round(((System.nanoTime() - startNanos) / 1_000_000.0) * 10.0) / 10.0);
        if (result.getRuntimeMs() <= 0.0) {
            result.setRuntimeMs(wallClockMs);
        }
        result.setMemoryMb(32.5);
        return result;
    }

    private void evaluateJava(
            Problem problem, String userCode, List<TestCase> cases, CodeExecutionJudge.JudgeResult result)
            throws Exception {
        File tempDir = Files.createTempDirectory("algo_judge_java_").toFile();
        try {
            String stripped = userCode.replaceAll("(?s)/\\*.*?\\*/", "").replaceAll("(?m)//.*$", "");
            List<String> filesToCompile = new ArrayList<>();

            if (!stripped.contains("class ListNode")) {
                Files.writeString(new File(tempDir, "ListNode.java").toPath(),
                        runner.loadTemplate("/judge-harnesses/algo/ListNode.java.tmpl"), StandardCharsets.UTF_8);
                filesToCompile.add("ListNode.java");
            }
            if (!stripped.contains("class TreeNode")) {
                Files.writeString(new File(tempDir, "TreeNode.java").toPath(),
                        runner.loadTemplate("/judge-harnesses/algo/TreeNode.java.tmpl"), StandardCharsets.UTF_8);
                filesToCompile.add("TreeNode.java");
            }

            String solutionSrc = runner.prependJavaImports(userCode, JAVA_IMPORTS);
            Files.writeString(new File(tempDir, "Solution.java").toPath(), solutionSrc, StandardCharsets.UTF_8);
            filesToCompile.add("Solution.java");

            String expectedMethod = extractMethodName(problem, "Java");
            String runnerSrc = runner.renderTemplate("/judge-harnesses/algo/UniversalRunner.java.tmpl", Map.of(
                    "{{EXPECTED_METHOD}}",
                    expectedMethod != null ? "\"" + JudgeUtils.escapeJavaString(expectedMethod) + "\"" : "null",
                    "{{TEST_IDS}}",
                    runner.joinLiterals(cases, TestCase::getId,
                            s -> "\"" + JudgeUtils.escapeJavaString(orEmpty(s)) + "\"", "        ", ",\n"),
                    "{{TEST_INPUTS}}",
                    runner.joinLiterals(cases, TestCase::getInput,
                            s -> "\"" + JudgeUtils.escapeJavaString(orEmpty(s)) + "\"", "        ", ",\n"),
                    "{{TEST_EXPECTED}}",
                    runner.joinLiterals(cases, TestCase::getExpectedOutput,
                            s -> "\"" + JudgeUtils.escapeJavaString(orEmpty(s)) + "\"", "        ", ",\n")
            ));
            Files.writeString(new File(tempDir, "UniversalRunner.java").toPath(), runnerSrc, StandardCharsets.UTF_8);
            filesToCompile.add("UniversalRunner.java");

            int preImportLines = runner.countLines(JAVA_IMPORTS);
            if (!runner.compileJava(tempDir, filesToCompile, 10, preImportLines, cases, result, false)) {
                return;
            }

            runHarnessAndCollect(List.of("java", "-cp", ".", "UniversalRunner"), tempDir, cases, result, "Java");
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    private void evaluatePython(
            Problem problem, String userCode, List<TestCase> cases, CodeExecutionJudge.JudgeResult result)
            throws Exception {
        File tempDir = Files.createTempDirectory("algo_judge_py_").toFile();
        try {
            Files.writeString(new File(tempDir, "user_solution.py").toPath(), userCode, StandardCharsets.UTF_8);
            JudgeProcessRunner.ProcessOutcome syntaxCheck =
                    runner.runProcess(List.of("python3", "-m", "py_compile", "user_solution.py"), tempDir, 6);
            if (syntaxCheck.timedOut()) {
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(cases, result);
                return;
            }
            if (syntaxCheck.exitCode() != 0) {
                runner.markAllFailed(cases, result, SubmissionStatus.COMPILATION_ERROR,
                        syntaxCheck.stderr().isEmpty() ? "Python syntax error" : syntaxCheck.stderr(),
                        "Compilation Error", 0.0);
                return;
            }

            String expectedMethod = extractMethodName(problem, "Python");
            String formattedCases = runner.joinFormatted(cases, tc -> String.format(
                    "  {'id': %s, 'input': %s, 'expected': %s},",
                    JudgeUtils.escapePythonString(orEmpty(tc.getId())),
                    JudgeUtils.escapePythonString(orEmpty(tc.getInput())),
                    JudgeUtils.escapePythonString(orEmpty(tc.getExpectedOutput()))), "\n");

            String runnerSrc = runner.renderTemplate("/judge-harnesses/algo/runner.py.tmpl", Map.of(
                    "{{USER_CODE}}", userCode,
                    "{{TEST_CASES}}", formattedCases,
                    "{{EXPECTED_METHOD}}",
                    expectedMethod != null ? JudgeUtils.escapePythonString(expectedMethod) : "None"
            ));
            Files.writeString(new File(tempDir, "runner.py").toPath(), runnerSrc, StandardCharsets.UTF_8);

            runHarnessAndCollect(List.of("python3", "runner.py"), tempDir, cases, result, "Python");
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    private void evaluateJavaScript(
            Problem problem, String userCode, List<TestCase> cases, CodeExecutionJudge.JudgeResult result)
            throws Exception {
        File tempDir = Files.createTempDirectory("algo_judge_js_").toFile();
        try {
            String jsCode = stripTypeScriptAnnotations(userCode);
            Files.writeString(new File(tempDir, "user_solution.js").toPath(), jsCode, StandardCharsets.UTF_8);
            JudgeProcessRunner.ProcessOutcome syntaxCheck =
                    runner.runProcess(List.of("node", "--check", "user_solution.js"), tempDir, 6);
            if (syntaxCheck.timedOut()) {
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(cases, result);
                return;
            }
            if (syntaxCheck.exitCode() != 0) {
                runner.markAllFailed(cases, result, SubmissionStatus.COMPILATION_ERROR,
                        syntaxCheck.stderr().isEmpty() ? "JavaScript syntax error" : syntaxCheck.stderr(),
                        "Compilation Error", 0.0);
                return;
            }

            String expectedMethod = extractMethodName(problem, "JavaScript");
            String formattedCases = runner.joinFormatted(cases, tc -> String.format(
                    "  { id: %s, input: %s, expected: %s },",
                    JudgeUtils.escapeJsString(orEmpty(tc.getId())),
                    JudgeUtils.escapeJsString(orEmpty(tc.getInput())),
                    JudgeUtils.escapeJsString(orEmpty(tc.getExpectedOutput()))), "\n");

            String runnerSrc = runner.renderTemplate("/judge-harnesses/algo/runner.js.tmpl", Map.of(
                    "{{USER_CODE}}", jsCode,
                    "{{TEST_CASES}}", formattedCases,
                    "{{EXPECTED_METHOD}}",
                    expectedMethod != null ? JudgeUtils.escapeJsString(expectedMethod) : "null"
            ));
            Files.writeString(new File(tempDir, "runner.js").toPath(), runnerSrc, StandardCharsets.UTF_8);

            runHarnessAndCollect(List.of("node", "runner.js"), tempDir, cases, result, "JavaScript");
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    private void runHarnessAndCollect(
            List<String> cmd, File workDir, List<TestCase> cases, CodeExecutionJudge.JudgeResult result, String label)
            throws Exception {
        JudgeProcessRunner.ProcessOutcome outcome = runner.runProcess(cmd, workDir, 10);
        if (outcome.timedOut()) {
            result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
            JudgeUtils.markAllTimeout(cases, result);
            return;
        }
        if (!parseTestResultsJson(outcome.stdout(), cases, result)) {
            String err = outcome.stderr().isEmpty()
                    ? label + " runtime error (exit code " + outcome.exitCode() + ")"
                    : outcome.stderr();
            runner.markAllFailed(cases, result, SubmissionStatus.RUNTIME_ERROR, err, "Runtime Error: " + err, 0.0);
        }
    }

    private boolean parseTestResultsJson(
            String stdout, List<TestCase> cases, CodeExecutionJudge.JudgeResult result) {
        if (stdout == null || stdout.isBlank()) {
            return false;
        }
        String[] lines = stdout.split("\n");
        JsonNode arrayNode = null;
        for (int i = lines.length - 1; i >= 0; i--) {
            String trimmed = lines[i].trim();
            if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
                try {
                    JsonNode candidate = runner.getObjectMapper().readTree(trimmed);
                    if (candidate.isArray()) {
                        arrayNode = candidate;
                        break;
                    }
                } catch (Exception ignored) {
                    // Continue scanning earlier lines for JSON array output.
                }
            }
        }
        if (arrayNode == null) {
            return false;
        }

        Map<String, TestCaseResultDto> byId = new HashMap<>();
        for (JsonNode item : arrayNode) {
            String id = item.hasNonNull("id") ? item.get("id").asText()
                    : (item.hasNonNull("testId") ? item.get("testId").asText() : "");
            boolean passed = item.path("passed").asBoolean(false);
            String actual = item.hasNonNull("actual") ? item.get("actual").asText()
                    : (item.hasNonNull("actualOutput") ? item.get("actualOutput").asText() : "");
            if (actual.isEmpty() && item.hasNonNull("error")) {
                actual = item.get("error").asText();
            }
            double timeMs = item.has("timeMs") ? item.get("timeMs").asDouble()
                    : (item.has("runtimeMs") ? item.get("runtimeMs").asDouble() : 1.0);
            byId.put(id, new TestCaseResultDto(id, "", "", actual, passed, timeMs));
        }

        int passedCount = 0;
        for (TestCase tc : cases) {
            TestCaseResultDto dto = byId.get(tc.getId());
            if (dto != null) {
                dto.setInput(tc.getInput());
                dto.setExpectedOutput(tc.getExpectedOutput());
                result.getTestCaseResults().add(dto);
                if (dto.isPassed()) {
                    passedCount++;
                }
            } else {
                result.getTestCaseResults().add(new TestCaseResultDto(
                        tc.getId(), tc.getInput(), tc.getExpectedOutput(), "Missing result", false, 0.0));
            }
        }

        result.setPassedTestCases(passedCount);
        result.setStatus(passedCount == cases.size() && !cases.isEmpty()
                ? SubmissionStatus.ACCEPTED
                : SubmissionStatus.WRONG_ANSWER);
        return true;
    }

    private String extractMethodName(Problem problem, String language) {
        if (problem == null || problem.getStarterTemplates() == null) {
            return null;
        }
        String template = findStarterTemplate(problem.getStarterTemplates(), language);
        if (template == null || template.isBlank()) {
            return null;
        }
        Matcher matcher;
        if ("Python".equalsIgnoreCase(language)) {
            matcher = PYTHON_METHOD_PATTERN.matcher(template);
        } else if ("JavaScript".equalsIgnoreCase(language)) {
            matcher = JS_FUNCTION_PATTERN.matcher(template);
        } else {
            matcher = JAVA_METHOD_PATTERN.matcher(template);
        }
        while (matcher.find()) {
            String candidate = matcher.group(1) != null ? matcher.group(1)
                    : (matcher.groupCount() >= 2 ? matcher.group(2) : null);
            if (candidate != null && !IGNORED_METHOD_NAMES.contains(candidate)) {
                return candidate;
            }
        }
        return null;
    }

    private static String findStarterTemplate(Map<String, String> templates, String language) {
        for (Map.Entry<String, String> entry : templates.entrySet()) {
            if (entry.getKey().equalsIgnoreCase(language)) {
                return entry.getValue();
            }
        }
        if ("Python".equalsIgnoreCase(language)) {
            for (Map.Entry<String, String> entry : templates.entrySet()) {
                if (entry.getKey().equalsIgnoreCase("Python3")) {
                    return entry.getValue();
                }
            }
        } else if ("JavaScript".equalsIgnoreCase(language)) {
            for (Map.Entry<String, String> entry : templates.entrySet()) {
                if (entry.getKey().equalsIgnoreCase("TypeScript")) {
                    return entry.getValue();
                }
            }
        }
        return null;
    }

    private static String stripTypeScriptAnnotations(String code) {
        return code
                .replaceAll("(?m)^\\s*(?:interface|type)\\s+[A-Za-z_][\\w]*[^{;]*(?:\\{[^}]*\\}|=[^;]+;?)\\s*$", "")
                .replaceAll(":\\s*(?:number|string|boolean|void|any|unknown|never|object|ListNode|TreeNode)(?:\\[\\])*(?:\\s*\\|\\s*(?:number|string|boolean|null|undefined))?", "")
                .replaceAll("\\bas\\s+(?:number|string|boolean|any|unknown|ListNode|TreeNode)(?:\\[\\])?", "");
    }

    private void fallbackEvaluation(String userCode, List<TestCase> cases, CodeExecutionJudge.JudgeResult result) {
        boolean hasLogic = userCode.length() > 30 && !userCode.contains("TODO");
        runner.markAllFailed(cases, result, SubmissionStatus.WRONG_ANSWER, null,
                hasLogic ? "Unsupported language runtime" : "Incomplete solution", 1.0);
    }

    private static String orEmpty(String s) {
        return s == null ? "" : s;
    }
}
