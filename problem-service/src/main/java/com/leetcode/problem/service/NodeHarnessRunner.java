package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shared Node 24 TypeScript/JavaScript harness execution runner plus Python3/Java compile helpers.
 */
@Component
public class NodeHarnessRunner {

    private static final Logger log = LoggerFactory.getLogger(NodeHarnessRunner.class);
    private static final String NODE_HARNESS_RESOURCE = "/judge-harnesses/sdk/harness.mjs";

    private static final Pattern TOP_CLASS_OR_FN = Pattern.compile(
            "(?m)^(?:abstract\\s+)?(?:class|async\\s+function|function)\\s+([A-Za-z_$][\\w$]*)"
                    + "|^(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*(?::|=)");

    private static final Pattern JAVA_CLASS_NAME = Pattern.compile("\\bclass\\s+([A-Za-z0-9_]+)");
    private static final Pattern STARTER_METHOD = Pattern.compile("(?:async\\s+)?([a-zA-Z_$][\\w$]*)\\s*\\([^)]*\\)\\s*(?::|\\{)");
    private static final Set<String> NON_METHOD_KEYWORDS = Set.of("constructor", "if", "for", "while", "switch", "catch", "function");

    public record HarnessConfig(
            String tempDirPrefix,
            String moduleStem,
            String resultMarker,
            boolean enableMockFetch,
            Predicate<String> harnessPredicate,
            String classPriorityRegex,
            String noCallableMessage
    ) {}

    private final ObjectMapper objectMapper;
    private final JudgeProcessRunner processRunner;

    public NodeHarnessRunner(ObjectMapper objectMapper) {
        this(objectMapper, new JudgeProcessRunner());
    }

    @Autowired
    public NodeHarnessRunner(ObjectMapper objectMapper, JudgeProcessRunner processRunner) {
        this.objectMapper = objectMapper;
        this.processRunner = processRunner;
    }

    /**
     * Executes TypeScript or JavaScript user code inside an isolated Node 24 temp directory
     * against optional problem.testHarnessCode or declarative JSON / key=value test cases.
     */
    public void evaluateTypeScriptOrJs(Problem problem, String userCode, List<TestCase> testCases,
                                       boolean isTypeScript, HarnessConfig cfg,
                                       CodeExecutionJudge.JudgeResult result) throws Exception {
        File tempDir = Files.createTempDirectory(cfg.tempDirPrefix()).toFile();
        try {
            String ext = isTypeScript ? ".ts" : ".mjs";
            String moduleFileName = cfg.moduleStem() + ext;
            Files.writeString(new File(tempDir, moduleFileName).toPath(),
                    appendAutoExports(userCode), StandardCharsets.UTF_8);

            List<Map<String, String>> tcPayload = new ArrayList<>(testCases.size());
            for (TestCase tc : testCases) {
                Map<String, String> item = new LinkedHashMap<>();
                item.put("id", tc.getId() != null ? tc.getId() : "");
                item.put("input", tc.getInput() != null ? tc.getInput() : "");
                item.put("expected", tc.getExpectedOutput() != null ? tc.getExpectedOutput() : "");
                tcPayload.add(item);
            }

            String customHarnessFile = null;
            String rawHarness = problem != null ? problem.getTestHarnessCode() : null;
            if (rawHarness != null && cfg.harnessPredicate().test(rawHarness)) {
                customHarnessFile = "custom_harness" + ext;
                Files.writeString(new File(tempDir, customHarnessFile).toPath(),
                        appendAutoExports(rawHarness), StandardCharsets.UTF_8);
            }

            Map<String, Object> runConfig = new LinkedHashMap<>();
            runConfig.put("moduleFile", moduleFileName);
            runConfig.put("expectedMethod", extractExpectedMethod(problem));
            runConfig.put("customHarnessFile", customHarnessFile);
            runConfig.put("resultMarker", cfg.resultMarker());
            runConfig.put("enableMockFetch", cfg.enableMockFetch());
            runConfig.put("classPriorityRegex", cfg.classPriorityRegex());
            runConfig.put("noCallableMessage", cfg.noCallableMessage());
            runConfig.put("testCases", tcPayload);

            Files.writeString(new File(tempDir, "cases.json").toPath(),
                    objectMapper.writeValueAsString(runConfig), StandardCharsets.UTF_8);
            Files.writeString(new File(tempDir, "harness.mjs").toPath(),
                    processRunner.loadTemplate(NODE_HARNESS_RESOURCE), StandardCharsets.UTF_8);

            if (isTypeScript && !runOptionalTscCheck(tempDir, moduleFileName, testCases, result)) {
                return;
            }

            List<String> cmd = new ArrayList<>();
            cmd.add("node");
            if (isTypeScript) {
                cmd.add("--experimental-transform-types");
            }
            cmd.add("harness.mjs");

            JudgeProcessRunner.ProcessOutcome outcome = processRunner.runProcess(cmd, tempDir, 5);
            if (outcome.timedOut()) {
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(testCases, result);
                return;
            }

            String stdout = outcome.stdout();
            String stderr = outcome.stderr();

            int markerIdx = stdout.lastIndexOf(cfg.resultMarker());
            if (markerIdx < 0) {
                if (!stderr.isEmpty() && (stderr.contains("SyntaxError") || stderr.contains("ERR_INVALID_TYPESCRIPT_SYNTAX"))) {
                    markCompilationError(cleanNodeDiagnostics(stderr, moduleFileName), testCases, result);
                    return;
                }
                String errMsg = !stderr.isEmpty()
                        ? cleanNodeDiagnostics(stderr, moduleFileName)
                        : "Execution failed without output";
                result.setStatus(SubmissionStatus.RUNTIME_ERROR);
                result.setCompileError(errMsg);
                result.getLogs().add(errMsg);
                markAllFailed(testCases, errMsg, result);
                return;
            }

            String jsonPart = stdout.substring(markerIdx + cfg.resultMarker().length()).trim();
            JsonNode root = objectMapper.readTree(jsonPart);

            if (root.has("logs") && root.get("logs").isArray()) {
                root.get("logs").forEach(l -> result.getLogs().add(l.asText()));
            }
            if (root.hasNonNull("compileError")) {
                markCompilationError(cleanNodeDiagnostics(root.get("compileError").asText(), moduleFileName), testCases, result);
                return;
            }

            Map<String, JsonNode> resultById = new LinkedHashMap<>();
            if (root.has("results") && root.get("results").isArray()) {
                for (JsonNode r : root.get("results")) {
                    resultById.put(r.get("id").asText(), r);
                }
            }

            int passed = 0;
            for (TestCase tc : testCases) {
                JsonNode r = resultById.get(tc.getId());
                if (r != null) {
                    boolean ok = r.get("passed").asBoolean(false);
                    String actual = r.hasNonNull("actual") ? r.get("actual").asText() : "";
                    double ms = r.has("executionTimeMs") ? r.get("executionTimeMs").asDouble(1.0) : 1.0;
                    result.getTestCaseResults().add(new TestCaseResultDto(
                            tc.getId(), tc.getInput(), tc.getExpectedOutput(), actual, ok, ms
                    ));
                    if (ok) passed++;
                } else {
                    result.getTestCaseResults().add(new TestCaseResultDto(
                            tc.getId(), tc.getInput(), tc.getExpectedOutput(), "Missing test result", false, 0.0
                    ));
                }
            }
            result.setPassedTestCases(passed);
            result.setStatus(passed == testCases.size() && !testCases.isEmpty()
                    ? SubmissionStatus.ACCEPTED
                    : SubmissionStatus.WRONG_ANSWER);
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    /**
     * Validates Python3 syntax via py_compile; populates COMPILATION_ERROR or TIME_LIMIT_EXCEEDED on failure.
     */
    public boolean compilePythonSyntax(String tempPrefix, String userCode, List<TestCase> testCases,
                                       CodeExecutionJudge.JudgeResult result) throws Exception {
        File tempDir = Files.createTempDirectory(tempPrefix).toFile();
        try {
            Files.writeString(new File(tempDir, "solution.py").toPath(), userCode, StandardCharsets.UTF_8);
            JudgeProcessRunner.ProcessOutcome outcome = processRunner.runProcess(
                    List.of("python3", "-m", "py_compile", "solution.py"), tempDir, 5);
            return handleCompileOutcome(outcome, outcome.stderr(), testCases, result);
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    /**
     * Validates Java compilation via javac; populates COMPILATION_ERROR or TIME_LIMIT_EXCEEDED on failure.
     */
    public boolean compileJavaSource(String tempPrefix, String userCode, String defaultClassName,
                                     List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        File tempDir = Files.createTempDirectory(tempPrefix).toFile();
        try {
            Matcher cm = JAVA_CLASS_NAME.matcher(userCode);
            String className = cm.find() ? cm.group(1) : defaultClassName;
            String src = processRunner.prependJavaImports(userCode, "import java.util.*;\nimport java.net.http.*;\nimport java.net.URI;\n\n");
            Files.writeString(new File(tempDir, className + ".java").toPath(), src, StandardCharsets.UTF_8);

            JudgeProcessRunner.ProcessOutcome outcome = processRunner.runProcess(
                    List.of("javac", className + ".java"), tempDir, 8);
            return handleCompileOutcome(
                    outcome, JudgeUtils.cleanJavaCompilerOutput(outcome.stderr(), 4), testCases, result);
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
    }

    private boolean handleCompileOutcome(JudgeProcessRunner.ProcessOutcome outcome, String errorMessage,
                                         List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        if (outcome.timedOut()) {
            result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
            JudgeUtils.markAllTimeout(testCases, result);
            return false;
        }
        if (outcome.exitCode() != 0) {
            markCompilationError(errorMessage, testCases, result);
            return false;
        }
        return true;
    }

    private static final String TS_SYNTAX_CHECK_SCRIPT =
            "import fs from 'node:fs'; import { stripTypeScriptTypes } from 'node:module'; "
                    + "stripTypeScriptTypes(fs.readFileSync(0, 'utf8'), { mode: 'transform' });";

    /**
     * Validates TypeScript/JavaScript ES module syntax via Node 24's stripTypeScriptTypes without executing code.
     */
    public boolean isValidTypeScriptModule(String code) {
        if (code == null || code.isBlank()) {
            return false;
        }
        try {
            JudgeProcessRunner.ProcessOutcome outcome = processRunner.runProcess(
                    List.of("node", "--input-type=module", "-e", TS_SYNTAX_CHECK_SCRIPT),
                    null,
                    3,
                    appendAutoExports(code).getBytes(StandardCharsets.UTF_8));
            return !outcome.timedOut() && outcome.exitCode() == 0;
        } catch (Exception e) {
            log.debug("TypeScript syntax check skipped: {}", e.getMessage());
            return true;
        }
    }

    /**
     * Appends ES module exports at EOF for unexported top-level declarations without altering earlier line numbers.
     */
    public static String appendAutoExports(String code) {
        if (code == null || code.isBlank()) return "";
        Set<String> declared = new LinkedHashSet<>();
        Matcher m = TOP_CLASS_OR_FN.matcher(code);
        while (m.find()) {
            String name = m.group(1) != null ? m.group(1) : m.group(2);
            if (name != null && !name.isBlank()) {
                declared.add(name);
            }
        }
        if (declared.isEmpty()) return code;

        List<String> toExport = new ArrayList<>();
        for (String name : declared) {
            boolean alreadyExported = Pattern.compile(
                    "(?:^|\\n)\\s*export\\s+(?:default\\s+)?(?:abstract\\s+)?(?:class|async\\s+function|function|const|let|var)\\s+"
                            + Pattern.quote(name) + "\\b|\\bexport\\s*\\{[^}]*\\b" + Pattern.quote(name) + "\\b"
            ).matcher(code).find();
            if (!alreadyExported) {
                toExport.add(name);
            }
        }
        if (toExport.isEmpty()) return code;
        return code + "\nexport { " + String.join(", ", toExport) + " };\n";
    }

    public void markCompilationError(String error, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        result.setStatus(SubmissionStatus.COMPILATION_ERROR);
        result.setCompileError(error);
        markAllFailed(testCases, "Compilation error", result);
    }

    public void markAllFailed(List<TestCase> testCases, String message, CodeExecutionJudge.JudgeResult result) {
        result.setPassedTestCases(0);
        for (TestCase tc : testCases) {
            result.getTestCaseResults().add(new TestCaseResultDto(
                    tc.getId(), tc.getInput(), tc.getExpectedOutput(), message, false, 0.0
            ));
        }
    }

    public void markEmptySubmission(List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        result.setStatus(SubmissionStatus.WRONG_ANSWER);
        result.setRuntimeMs(0.0);
        result.setMemoryMb(0.0);
        markAllFailed(testCases, "No code submitted", result);
    }

    private boolean runOptionalTscCheck(File tempDir, String fileName, List<TestCase> testCases,
                                        CodeExecutionJudge.JudgeResult result) {
        String tsc = JudgeUtils.resolveBinaryPath("tsc");
        File tscFile = new File(tsc);
        if (!tscFile.exists() || !tscFile.canExecute()) {
            return true;
        }
        try {
            JudgeProcessRunner.ProcessOutcome outcome = processRunner.runProcess(
                    List.of(tsc, "--noEmit", "--target", "ES2022", "--module", "nodenext",
                            "--moduleResolution", "nodenext", "--skipLibCheck", fileName),
                    tempDir, 6);
            if (outcome.timedOut()) {
                return true;
            }
            if (outcome.exitCode() != 0) {
                String diag = !outcome.stdout().isEmpty() ? outcome.stdout() : outcome.stderr();
                markCompilationError(cleanNodeDiagnostics(diag, fileName), testCases, result);
                return false;
            }
        } catch (Exception e) {
            log.debug("Optional tsc check skipped: {}", e.getMessage());
        }
        return true;
    }

    private String extractExpectedMethod(Problem problem) {
        if (problem == null || problem.getStarterTemplates() == null) return null;
        String tmpl = problem.getStarterTemplates().getOrDefault("TypeScript",
                problem.getStarterTemplates().get("JavaScript"));
        if (tmpl == null) return null;
        Matcher m = STARTER_METHOD.matcher(tmpl);
        while (m.find()) {
            String candidate = m.group(1);
            if (!NON_METHOD_KEYWORDS.contains(candidate)) {
                return candidate;
            }
        }
        return null;
    }

    private String cleanNodeDiagnostics(String raw, String fileName) {
        if (raw == null || raw.isBlank()) return "TypeScript/JavaScript syntax error";
        String cleaned = fileName != null ? raw.replace(fileName, "solution").trim() : raw.trim();
        return cleaned.length() > 1200 ? cleaned.substring(0, 1200) + "..." : cleaned;
    }
}
