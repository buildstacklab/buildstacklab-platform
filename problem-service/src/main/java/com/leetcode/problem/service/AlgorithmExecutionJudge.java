package com.leetcode.problem.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Universal Algorithmic Execution Judge (Algorithmic Foundations Track)
 * 
 * Dynamically discovers method signatures, reflects on Solution class,
 * parses testcase inputs into target types (primitives, arrays, strings, ListNode, TreeNode),
 * executes the code with isolated wall-clock limits, and verifies output against expected values.
 * 
 * Supports: Java 21, Python 3, Node.js (JavaScript/TypeScript), C++.
 */
@Service
public class AlgorithmExecutionJudge {

    private static final Logger log = LoggerFactory.getLogger(AlgorithmExecutionJudge.class);
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final SystemsConcurrencyJudge systemsConcurrencyJudge;

    public AlgorithmExecutionJudge(SystemsConcurrencyJudge systemsConcurrencyJudge) {
        this.systemsConcurrencyJudge = systemsConcurrencyJudge;
    }

    public CodeExecutionJudge.JudgeResult evaluate(Problem problem, String language, String userCode, List<TestCase> testCases) {
        CodeExecutionJudge.JudgeResult result = new CodeExecutionJudge.JudgeResult();
        result.setTotalTestCases(testCases != null ? testCases.size() : 0);

        if (userCode == null || userCode.trim().isEmpty()) {
            result.setStatus(SubmissionStatus.WRONG_ANSWER);
            result.setRuntimeMs(0.0);
            result.setMemoryMb(0.0);
            result.setPassedTestCases(0);
            if (testCases != null) {
                for (TestCase tc : testCases) {
                    result.getTestCaseResults().add(new TestCaseResultDto(
                            tc.getId(), tc.getInput(), tc.getExpectedOutput(), "No code submitted", false, 0.0
                    ));
                }
            }
            return result;
        }

        String normLang = (language == null) ? "Java" : language.trim();
        long startTime = System.nanoTime();

        try {
            if (normLang.equalsIgnoreCase("Python") || normLang.equalsIgnoreCase("Python3")) {
                evaluatePython(problem, userCode, testCases, result);
            } else if (normLang.equalsIgnoreCase("JavaScript") || normLang.equalsIgnoreCase("JS") || normLang.equalsIgnoreCase("TypeScript") || normLang.equalsIgnoreCase("TS")) {
                evaluateJavaScript(problem, userCode, testCases, result);
            } else if (normLang.equalsIgnoreCase("C++") || normLang.equalsIgnoreCase("CPP")) {
                evaluateCpp(problem, userCode, testCases, result);
            } else {
                // Default to Java evaluation
                evaluateJava(problem, userCode, testCases, result);
            }
        } catch (Exception ex) {
            log.error("Judge execution exception: {}", ex.getMessage(), ex);
            result.getLogs().add("Execution error: " + ex.getMessage());
            result.setCompileError(ex.getMessage() != null ? ex.getMessage() : "Execution error");
            fallbackEvaluation(problem, userCode, testCases, result);
        }

        long elapsedNanos = System.nanoTime() - startTime;
        double wallClockMs = Math.max(1.0, Math.round((elapsedNanos / 1_000_000.0) * 10.0) / 10.0);
        result.setRuntimeMs(wallClockMs);
        result.setMemoryMb(44.8);

        // Compute overall verdict
        if (result.getStatus() == null) {
            if (result.getPassedTestCases() == testCases.size() && testCases.size() > 0) {
                result.setStatus(SubmissionStatus.ACCEPTED);
            } else {
                result.setStatus(SubmissionStatus.WRONG_ANSWER);
            }
        }

        return result;
    }

    // ==========================================
    // 1. UNIVERSAL JAVA EXECUTION
    // ==========================================
    private void evaluateJava(Problem problem, String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        File tempDir = Files.createTempDirectory("java_judge_").toFile();
        File solFile = new File(tempDir, "Solution.java");
        File runnerFile = new File(tempDir, "UniversalRunner.java");

        try {
            // Strip comments first so we don't mistake commented-out documentation (e.g. /* public class ListNode */)
            // for actual class definitions
            String codeWithoutComments = userCode
                    .replaceAll("/\\*[\\s\\S]*?\\*/", "")
                    .replaceAll("//.*", "");
            boolean definesListNode = Pattern.compile("\\bclass\\s+ListNode\\b").matcher(codeWithoutComments).find();
            boolean definesTreeNode = Pattern.compile("\\bclass\\s+TreeNode\\b").matcher(codeWithoutComments).find();

            // Write helper ListNode and TreeNode if not already declared in userCode
            if (!definesListNode) {
                File listNodeFile = new File(tempDir, "ListNode.java");
                String listNodeCode = """
                        import java.util.*;
                        public class ListNode {
                            public int val;
                            public ListNode next;
                            public ListNode() {}
                            public ListNode(int val) { this.val = val; }
                            public ListNode(int val, ListNode next) { this.val = val; this.next = next; }
                            public static ListNode fromArray(int[] arr) {
                                if (arr == null || arr.length == 0) return null;
                                ListNode dummy = new ListNode(0);
                                ListNode cur = dummy;
                                for (int v : arr) {
                                    cur.next = new ListNode(v);
                                    cur = cur.next;
                                }
                                return dummy.next;
                            }
                            public String toListString() {
                                List<Integer> list = new ArrayList<>();
                                ListNode cur = this;
                                int count = 0;
                                while (cur != null && count < 2000) {
                                    list.add(cur.val);
                                    cur = cur.next;
                                    count++;
                                }
                                return list.toString();
                            }
                        }
                        """;
                Files.writeString(listNodeFile.toPath(), listNodeCode);
            }

            if (!definesTreeNode) {
                File treeNodeFile = new File(tempDir, "TreeNode.java");
                String treeNodeCode = """
                        public class TreeNode {
                            public int val;
                            public TreeNode left;
                            public TreeNode right;
                            public TreeNode() {}
                            public TreeNode(int val) { this.val = val; }
                            public TreeNode(int val, TreeNode left, TreeNode right) {
                                this.val = val;
                                this.left = left;
                                this.right = right;
                            }
                        }
                        """;
                Files.writeString(treeNodeFile.toPath(), treeNodeCode);
            }

            // In Java, all imports must be at the very top of the compilation unit.
            StringBuilder userImports = new StringBuilder();
            StringBuilder userBody = new StringBuilder();

            for (String line : userCode.split("\n")) {
                String trimmed = line.trim();
                if (trimmed.startsWith("import ")) {
                    userImports.append(trimmed).append("\n");
                } else if (trimmed.startsWith("package ")) {
                    // Ignore package declarations in single-file runner
                } else {
                    userBody.append(line).append("\n");
                }
            }

            // Write Solution.java directly with standard library imports
            StringBuilder solContent = new StringBuilder();
            solContent.append("import java.util.*;\n");
            solContent.append("import java.util.stream.*;\n");
            solContent.append("import java.math.*;\n");
            int preImportLines = 3;
            solContent.append(userImports);
            solContent.append(userBody);

            Files.writeString(solFile.toPath(), solContent.toString());

            // Phase 1: Compile Solution.java with javac to capture exact compiler errors
            ProcessBuilder javacPb = new ProcessBuilder(resolveBinaryPath("javac"), "-cp", ".", "Solution.java");
            javacPb.directory(tempDir);
            Process javacProc = javacPb.start();

            boolean javacFinished = javacProc.waitFor(6, TimeUnit.SECONDS);
            if (!javacFinished) {
                javacProc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                markAllTimeout(testCases, result);
                return;
            }

            if (javacProc.exitValue() != 0) {
                String stderr = new String(javacProc.getErrorStream().readAllBytes()).trim();
                String cleanedDiag = cleanJavaCompilerOutput(stderr, preImportLines);
                result.setStatus(SubmissionStatus.COMPILATION_ERROR);
                result.setCompileError(cleanedDiag);
                result.setPassedTestCases(0);
                return;
            }

            // Extract method name hint from problem if available
            String expectedMethod = extractMethodName(problem, "Java");

            // Phase 2: Build UniversalRunner.java
            StringBuilder harness = new StringBuilder();
            harness.append("import java.util.*;\n");
            harness.append("import java.lang.reflect.*;\n");
            harness.append("import java.util.regex.*;\n\n");
            harness.append("public class UniversalRunner {\n");

            // Embed test case data
            harness.append("    private static final String EXPECTED_METHOD = ").append(expectedMethod != null ? "\"" + expectedMethod + "\"" : "null").append(";\n");

            harness.append("    private static final String[] TEST_IDS = {\n");
            for (int i = 0; i < testCases.size(); i++) {
                harness.append("        \"").append(escapeJavaString(testCases.get(i).getId())).append("\"");
                if (i < testCases.size() - 1) harness.append(",");
                harness.append("\n");
            }
            harness.append("    };\n\n");

            harness.append("    private static final String[] TEST_INPUTS = {\n");
            for (int i = 0; i < testCases.size(); i++) {
                harness.append("        \"").append(escapeJavaString(testCases.get(i).getInput())).append("\"");
                if (i < testCases.size() - 1) harness.append(",");
                harness.append("\n");
            }
            harness.append("    };\n\n");

            harness.append("    private static final String[] TEST_EXPECTED = {\n");
            for (int i = 0; i < testCases.size(); i++) {
                harness.append("        \"").append(escapeJavaString(testCases.get(i).getExpectedOutput())).append("\"");
                if (i < testCases.size() - 1) harness.append(",");
                harness.append("\n");
            }
            harness.append("    };\n\n");

            // Embed parser and reflection runner logic
            harness.append("""
                public static List<String> parseInputValues(String input) {
                    List<String> values = new ArrayList<>();
                    if (input == null || input.trim().isEmpty()) return values;
                    Pattern p = Pattern.compile("\\\\b[a-zA-Z0-9_]+\\\\s*=\\\\s*");
                    Matcher m = p.matcher(input);
                    List<Integer> valStarts = new ArrayList<>();
                    List<Integer> varStarts = new ArrayList<>();
                    while (m.find()) {
                        varStarts.add(m.start());
                        valStarts.add(m.end());
                    }
                    if (valStarts.isEmpty()) {
                        values.add(input.trim());
                        return values;
                    }
                    for (int i = 0; i < valStarts.size(); i++) {
                        int start = valStarts.get(i);
                        int end = (i + 1 < varStarts.size()) ? varStarts.get(i + 1) : input.length();
                        String rawVal = input.substring(start, end).trim();
                        if (rawVal.endsWith(",")) {
                            rawVal = rawVal.substring(0, rawVal.length() - 1).trim();
                        }
                        values.add(rawVal);
                    }
                    return values;
                }

                public static Object convertArg(String raw, Class<?> targetType) {
                    if (raw == null) return null;
                    raw = raw.trim();
                    if (targetType == String.class) {
                        if (raw.startsWith("\\\"") && raw.endsWith("\\\"") && raw.length() >= 2) {
                            return raw.substring(1, raw.length() - 1);
                        }
                        return raw;
                    }
                    if (targetType == int.class || targetType == Integer.class) {
                        return Integer.parseInt(raw);
                    }
                    if (targetType == long.class || targetType == Long.class) {
                        return Long.parseLong(raw);
                    }
                    if (targetType == boolean.class || targetType == Boolean.class) {
                        return Boolean.parseBoolean(raw);
                    }
                    if (targetType == double.class || targetType == Double.class) {
                        return Double.parseDouble(raw);
                    }
                    if (targetType == float.class || targetType == Float.class) {
                        return Float.parseFloat(raw);
                    }
                    if (targetType == char.class || targetType == Character.class) {
                        String c = raw.replace("'", "").replace("\\\"", "");
                        return c.isEmpty() ? ' ' : c.charAt(0);
                    }
                    if (targetType == int[].class) {
                        String clean = raw.replaceAll("[\\\\[\\\\]\\\\s]", "");
                        if (clean.isEmpty()) return new int[0];
                        String[] parts = clean.split(",");
                        int[] arr = new int[parts.length];
                        for (int i = 0; i < parts.length; i++) arr[i] = Integer.parseInt(parts[i].trim());
                        return arr;
                    }
                    if (targetType == long[].class) {
                        String clean = raw.replaceAll("[\\\\[\\\\]\\\\s]", "");
                        if (clean.isEmpty()) return new long[0];
                        String[] parts = clean.split(",");
                        long[] arr = new long[parts.length];
                        for (int i = 0; i < parts.length; i++) arr[i] = Long.parseLong(parts[i].trim());
                        return arr;
                    }
                    if (targetType == double[].class) {
                        String clean = raw.replaceAll("[\\\\[\\\\]\\\\s]", "");
                        if (clean.isEmpty()) return new double[0];
                        String[] parts = clean.split(",");
                        double[] arr = new double[parts.length];
                        for (int i = 0; i < parts.length; i++) arr[i] = Double.parseDouble(parts[i].trim());
                        return arr;
                    }
                    if (targetType == String[].class) {
                        String clean = raw.trim();
                        if (clean.startsWith("[") && clean.endsWith("]")) {
                            clean = clean.substring(1, clean.length() - 1);
                        }
                        if (clean.trim().isEmpty()) return new String[0];
                        String[] parts = clean.split(",");
                        String[] arr = new String[parts.length];
                        for (int i = 0; i < parts.length; i++) {
                            String p = parts[i].trim();
                            if (p.startsWith("\\\"") && p.endsWith("\\\"") && p.length() >= 2) {
                                p = p.substring(1, p.length() - 1);
                            }
                            arr[i] = p;
                        }
                        return arr;
                    }
                    if (targetType == int[][].class) {
                        String clean = raw.trim();
                        if (clean.startsWith("[") && clean.endsWith("]")) {
                            clean = clean.substring(1, clean.length() - 1).trim();
                        }
                        if (clean.isEmpty()) return new int[0][0];
                        List<int[]> rows = new ArrayList<>();
                        int idx = 0;
                        while (idx < clean.length()) {
                            int open = clean.indexOf('[', idx);
                            if (open == -1) break;
                            int close = clean.indexOf(']', open);
                            if (close == -1) break;
                            String inner = clean.substring(open + 1, close).trim();
                            if (inner.isEmpty()) {
                                rows.add(new int[0]);
                            } else {
                                String[] parts = inner.split(",");
                                int[] row = new int[parts.length];
                                for (int i = 0; i < parts.length; i++) {
                                    row[i] = Integer.parseInt(parts[i].trim());
                                }
                                rows.add(row);
                            }
                            idx = close + 1;
                        }
                        return rows.toArray(new int[rows.size()][]);
                    }
                    if (targetType == double[][].class) {
                        String clean = raw.trim();
                        if (clean.startsWith("[") && clean.endsWith("]")) {
                            clean = clean.substring(1, clean.length() - 1).trim();
                        }
                        if (clean.isEmpty()) return new double[0][0];
                        List<double[]> rows = new ArrayList<>();
                        int idx = 0;
                        while (idx < clean.length()) {
                            int open = clean.indexOf('[', idx);
                            if (open == -1) break;
                            int close = clean.indexOf(']', open);
                            if (close == -1) break;
                            String inner = clean.substring(open + 1, close).trim();
                            if (inner.isEmpty()) {
                                rows.add(new double[0]);
                            } else {
                                String[] parts = inner.split(",");
                                double[] row = new double[parts.length];
                                for (int i = 0; i < parts.length; i++) {
                                    row[i] = Double.parseDouble(parts[i].trim());
                                }
                                rows.add(row);
                            }
                            idx = close + 1;
                        }
                        return rows.toArray(new double[rows.size()][]);
                    }
                    if (targetType == String[][].class) {
                        String clean = raw.trim();
                        if (clean.startsWith("[") && clean.endsWith("]")) {
                            clean = clean.substring(1, clean.length() - 1).trim();
                        }
                        if (clean.isEmpty()) return new String[0][0];
                        List<String[]> rows = new ArrayList<>();
                        int idx = 0;
                        while (idx < clean.length()) {
                            int open = clean.indexOf('[', idx);
                            if (open == -1) break;
                            int close = clean.indexOf(']', open);
                            if (close == -1) break;
                            String inner = clean.substring(open + 1, close).trim();
                            if (inner.isEmpty()) {
                                rows.add(new String[0]);
                            } else {
                                String[] parts = inner.split(",");
                                String[] row = new String[parts.length];
                                for (int i = 0; i < parts.length; i++) {
                                    String p = parts[i].trim();
                                    if (p.startsWith("\\\"") && p.endsWith("\\\"") && p.length() >= 2) {
                                        p = p.substring(1, p.length() - 1);
                                    }
                                    row[i] = p;
                                }
                                rows.add(row);
                            }
                            idx = close + 1;
                        }
                        return rows.toArray(new String[rows.size()][]);
                    }
                    if (targetType == ListNode.class) {
                        String clean = raw.replaceAll("[\\\\[\\\\]\\\\s]", "");
                        if (clean.isEmpty()) return null;
                        String[] parts = clean.split(",");
                        int[] arr = new int[parts.length];
                        for (int i = 0; i < parts.length; i++) arr[i] = Integer.parseInt(parts[i].trim());
                        return ListNode.fromArray(arr);
                    }
                    return raw;
                }

                public static String serializeResult(Object res, Object[] argsToPass, Method m) {
                    if (m.getReturnType() == void.class) {
                        if (argsToPass != null && argsToPass.length > 0) {
                            return serializeResult(argsToPass[0], null, m);
                        }
                        return "void";
                    }
                    if (res == null) return "null";
                    if (res instanceof int[][]) return Arrays.deepToString((int[][]) res);
                    if (res instanceof double[][]) return Arrays.deepToString((double[][]) res);
                    if (res instanceof String[][]) return Arrays.deepToString((String[][]) res);
                    if (res instanceof char[][]) return Arrays.deepToString((char[][]) res);
                    if (res instanceof int[]) return Arrays.toString((int[]) res);
                    if (res instanceof long[]) return Arrays.toString((long[]) res);
                    if (res instanceof double[]) return Arrays.toString((double[]) res);
                    if (res instanceof boolean[]) return Arrays.toString((boolean[]) res);
                    if (res instanceof String[]) return Arrays.toString((String[]) res);
                    if (res instanceof char[]) return new String((char[]) res);
                    if (res instanceof Object[]) return Arrays.deepToString((Object[]) res);
                    if (res instanceof ListNode) return ((ListNode) res).toListString();
                    return String.valueOf(res);
                }

                public static boolean compareResult(String actual, String expected) {
                    if (actual == null && expected == null) return true;
                    if (actual == null || expected == null) return false;
                    String a = actual.replaceAll("\\\\s", "");
                    String e = expected.replaceAll("\\\\s", "");
                    if (a.equalsIgnoreCase(e)) return true;
                    try {
                        double dActual = Double.parseDouble(a);
                        double dExpected = Double.parseDouble(e);
                        if (Math.abs(dActual - dExpected) < 1e-4) return true;
                    } catch (Exception ignored) {}
                    if (a.startsWith("[") && a.endsWith("]") && e.startsWith("[") && e.endsWith("]")) {
                        String[] aParts = a.substring(1, a.length() - 1).split(",");
                        String[] eParts = e.substring(1, e.length() - 1).split(",");
                        if (aParts.length == eParts.length) {
                            boolean allMatch = true;
                            for (int i = 0; i < aParts.length; i++) {
                                String ap = aParts[i].trim();
                                String ep = eParts[i].trim();
                                if (ap.equalsIgnoreCase(ep)) continue;
                                try {
                                    double da = Double.parseDouble(ap);
                                    double de = Double.parseDouble(ep);
                                    if (Math.abs(da - de) < 1e-4) continue;
                                } catch (Exception ignored) {}
                                allMatch = false;
                                break;
                            }
                            if (allMatch) return true;
                            Arrays.sort(aParts);
                            Arrays.sort(eParts);
                            if (Arrays.equals(aParts, eParts)) return true;
                        }
                    }
                    return false;
                }

                private static String escapeJson(String s) {
                    if (s == null) return "";
                    return s.replace("\\\\", "\\\\\\\\")
                            .replace("\\\"", "\\\\\\\"")
                            .replace("\\n", "\\\\n")
                            .replace("\\r", "\\\\r")
                            .replace("\\t", "\\\\t");
                }

                public static void main(String[] args) {
                    try {
                        Solution sol = new Solution();
                        Method targetMethod = null;
                        Method[] methods = sol.getClass().getDeclaredMethods();
                        for (Method m : methods) {
                            if (Modifier.isPublic(m.getModifiers()) && !m.getName().contains("$") && !m.getName().equals("main")) {
                                if (EXPECTED_METHOD != null && m.getName().equals(EXPECTED_METHOD)) {
                                    targetMethod = m;
                                    break;
                                }
                                if (targetMethod == null) targetMethod = m;
                            }
                        }

                        if (targetMethod == null) {
                            System.err.println("No public method found on Solution class");
                            System.exit(1);
                        }

                        targetMethod.setAccessible(true);
                        Class<?>[] paramTypes = targetMethod.getParameterTypes();

                        StringBuilder sb = new StringBuilder("[");
                        for (int i = 0; i < TEST_IDS.length; i++) {
                            if (i > 0) sb.append(",");
                            String tcId = TEST_IDS[i];
                            String tcInput = TEST_INPUTS[i];
                            String tcExpected = TEST_EXPECTED[i];

                            try {
                                List<String> rawArgs = parseInputValues(tcInput);
                                Object[] argsToPass = new Object[paramTypes.length];
                                for (int p = 0; p < paramTypes.length; p++) {
                                    if (p < rawArgs.size()) {
                                        argsToPass[p] = convertArg(rawArgs.get(p), paramTypes[p]);
                                    } else {
                                        argsToPass[p] = null;
                                    }
                                }

                                Object result = targetMethod.invoke(sol, argsToPass);
                                String actualStr = serializeResult(result, argsToPass, targetMethod);
                                boolean passed = compareResult(actualStr, tcExpected);

                                sb.append("{\\\"id\\\":\\\"").append(escapeJson(tcId))
                                  .append("\\\",\\\"actual\\\":\\\"").append(escapeJson(actualStr))
                                  .append("\\\",\\\"passed\\\":").append(passed).append("}");
                            } catch (Throwable t) {
                                Throwable cause = (t instanceof InvocationTargetException && t.getCause() != null) ? t.getCause() : t;
                                String errMsg = cause.getClass().getSimpleName() + ": " + (cause.getMessage() != null ? cause.getMessage() : "");
                                sb.append("{\\\"id\\\":\\\"").append(escapeJson(tcId))
                                  .append("\\\",\\\"actual\\\":\\\"Error: ").append(escapeJson(errMsg))
                                  .append("\\\",\\\"passed\\\":false}");
                            }
                        }
                        sb.append("]");
                        System.out.println(sb.toString());
                    } catch (Throwable fatal) {
                        System.err.println("Runner failure: " + fatal.getMessage());
                        System.exit(2);
                    }
                }
            }
            """);

            Files.writeString(runnerFile.toPath(), harness.toString());

            // Compile UniversalRunner
            ProcessBuilder runnerCompilePb = new ProcessBuilder(resolveBinaryPath("javac"), "-cp", ".", "UniversalRunner.java");
            runnerCompilePb.directory(tempDir);
            Process runnerCompileProc = runnerCompilePb.start();
            boolean rCompDone = runnerCompileProc.waitFor(5, TimeUnit.SECONDS);
            if (!rCompDone || runnerCompileProc.exitValue() != 0) {
                String runnerErr = new String(runnerCompileProc.getErrorStream().readAllBytes()).trim();
                result.setStatus(SubmissionStatus.COMPILATION_ERROR);
                result.setCompileError(cleanJavaCompilerOutput(runnerErr, 0));
                return;
            }

            // Run UniversalRunner
            ProcessBuilder pb = new ProcessBuilder(resolveBinaryPath("java"), "-cp", ".", "UniversalRunner");
            pb.directory(tempDir);
            pb.redirectErrorStream(false);
            Process proc = pb.start();

            boolean finished = proc.waitFor(4, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                markAllTimeout(testCases, result);
                return;
            }

            String stdout = new String(proc.getInputStream().readAllBytes()).trim();
            String stderr = new String(proc.getErrorStream().readAllBytes()).trim();

            if (proc.exitValue() != 0 || stdout.isEmpty() || !stdout.startsWith("[")) {
                result.setStatus(SubmissionStatus.RUNTIME_ERROR);
                String errMessage = !stderr.isEmpty() ? stderr : "Runtime execution error";
                result.setCompileError(errMessage);
                markAllError(testCases, result, errMessage);
                return;
            }

            parseTestResultsJson(stdout, testCases, result);
        } finally {
            try {
                if (solFile.exists()) solFile.delete();
                if (runnerFile.exists()) runnerFile.delete();
                File[] classFiles = tempDir.listFiles((d, name) -> name.endsWith(".class"));
                if (classFiles != null) {
                    for (File cf : classFiles) cf.delete();
                }
                if (tempDir.exists()) tempDir.delete();
            } catch (Exception ignored) {}
        }
    }

    private String cleanJavaCompilerOutput(String stderr, int preImportLines) {
        if (stderr == null || stderr.isEmpty()) return "Compilation error in Java code";
        StringBuilder cleaned = new StringBuilder();
        String[] lines = stderr.split("\n");

        for (String line : lines) {
            if (line.contains("error:") || line.contains("Solution.java:")) {
                try {
                    Pattern p = Pattern.compile("Solution\\.java:(\\d+):(.*)");
                    Matcher m = p.matcher(line);
                    if (m.find()) {
                        int origLine = Integer.parseInt(m.group(1));
                        int userLine = Math.max(1, origLine - preImportLines);
                        String rest = m.group(2).trim();
                        cleaned.append("Line ").append(userLine).append(": ").append(rest).append("\n");
                    } else {
                        cleaned.append(line).append("\n");
                    }
                } catch (Exception e) {
                    cleaned.append(line).append("\n");
                }
            } else {
                cleaned.append(line).append("\n");
            }
        }
        return cleaned.toString().trim();
    }

    // ==========================================
    // 2. UNIVERSAL PYTHON EXECUTION
    // ==========================================
    private void evaluatePython(Problem problem, String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        File tempFile = File.createTempFile("py_judge_", ".py");

        try {
            String expectedMethod = extractMethodName(problem, "Python3");

            StringBuilder harness = new StringBuilder();
            harness.append("import json, sys, re, inspect, math\n");
            harness.append("from typing import List, Dict, Tuple, Set, Optional, Any\n\n");

            // Standard LeetCode classes
            harness.append("""
                class ListNode:
                    def __init__(self, val=0, next=None):
                        self.val = val
                        self.next = next
                    @staticmethod
                    def from_list(arr):
                        if not arr: return None
                        dummy = ListNode(0)
                        cur = dummy
                        for v in arr:
                            cur.next = ListNode(v)
                            cur = cur.next
                        return dummy.next
                    def to_list(self):
                        res, cur = [], self
                        while cur and len(res) < 2000:
                            res.append(cur.val)
                            cur = cur.next
                        return res

                class TreeNode:
                    def __init__(self, val=0, left=None, right=None):
                        self.val = val
                        self.left = left
                        self.right = right
                """);

            harness.append("\n# User Code\n");
            harness.append(userCode).append("\n\n");

            harness.append("test_cases = [\n");
            for (TestCase tc : testCases) {
                harness.append(String.format("  {'id': %s, 'input': %s, 'expected': %s},\n",
                        escapePythonString(tc.getId()),
                        escapePythonString(tc.getInput()),
                        escapePythonString(tc.getExpectedOutput())));
            }
            harness.append("]\n\n");

            harness.append(String.format("expected_method = %s\n", expectedMethod != null ? "'" + expectedMethod + "'" : "None"));

            harness.append("""
                sol = None
                fn = None
                if 'Solution' in globals():
                    sol = Solution()
                    methods = [m for m in dir(sol) if not m.startswith('_') and callable(getattr(sol, m))]
                    if expected_method and hasattr(sol, expected_method):
                        fn = getattr(sol, expected_method)
                    elif methods:
                        fn = getattr(sol, methods[0])
                elif expected_method and expected_method in globals():
                    fn = globals()[expected_method]

                def compare_vals(actual, expected_str):
                    if actual is None and expected_str == 'null': return True
                    a_str = json.dumps(actual) if not isinstance(actual, str) else actual
                    a_clean = a_str.replace(' ', '')
                    e_clean = expected_str.replace(' ', '')
                    if a_clean.lower() == e_clean.lower(): return True
                    try:
                        d_act = float(a_clean)
                        d_exp = float(e_clean)
                        if abs(d_act - d_exp) < 1e-4: return True
                    except: pass
                    if isinstance(actual, (list, tuple)) and e_clean.startswith('[') and e_clean.endswith(']'):
                        try:
                            exp_list = json.loads(expected_str)
                            if len(actual) == len(exp_list):
                                if all(abs(float(a) - float(b)) < 1e-4 if isinstance(a, (int, float)) and isinstance(b, (int, float)) else a == b for a, b in zip(actual, exp_list)):
                                    return True
                            sorted_act = sorted(list(actual))
                            sorted_exp = sorted(exp_list)
                            if sorted_act == sorted_exp: return True
                        except: pass
                    return False

                results = []
                for tc in test_cases:
                    try:
                        if not fn: raise Exception("No callable solution method found")
                        scope = {'ListNode': ListNode, 'TreeNode': TreeNode}
                        parts = [p.strip() for p in re.split(r",(?=\\s*[a-zA-Z_]\\w*\\s*=)", tc['input']) if p.strip()]
                        exec("\\n".join(parts), scope)
                        
                        sig = inspect.signature(fn)
                        args = []
                        for p_name, param in sig.parameters.items():
                            if p_name in scope:
                                val = scope[p_name]
                                if (param.annotation == 'ListNode' or p_name.startswith('l')) and isinstance(val, list):
                                    val = ListNode.from_list(val)
                                args.append(val)

                        res = fn(*args)
                        if isinstance(res, ListNode):
                            actual_val = res.to_list()
                        else:
                            actual_val = res

                        actual_repr = json.dumps(actual_val) if not isinstance(actual_val, str) else actual_val
                        pass_flag = compare_vals(actual_val, tc['expected'])
                        results.append({'id': tc['id'], 'actual': actual_repr, 'passed': pass_flag})
                    except Exception as e:
                        results.append({'id': tc['id'], 'actual': f'Error: {type(e).__name__}: {str(e)}', 'passed': False})

                print(json.dumps(results))
                """);

            Files.writeString(tempFile.toPath(), harness.toString());

            ProcessBuilder pb = new ProcessBuilder(resolveBinaryPath("python3"), tempFile.getAbsolutePath());
            Process proc = pb.start();

            boolean finished = proc.waitFor(4, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                markAllTimeout(testCases, result);
                return;
            }

            String stdout = new String(proc.getInputStream().readAllBytes()).trim();
            String stderr = new String(proc.getErrorStream().readAllBytes()).trim();

            if (proc.exitValue() != 0 || stdout.isEmpty() || !stdout.startsWith("[")) {
                if (stderr.contains("SyntaxError") || stderr.contains("IndentationError")) {
                    result.setStatus(SubmissionStatus.COMPILATION_ERROR);
                    result.setCompileError(stderr);
                    result.setPassedTestCases(0);
                    return;
                }
                result.setStatus(SubmissionStatus.RUNTIME_ERROR);
                markAllError(testCases, result, !stderr.isEmpty() ? stderr : "Python runtime error");
                return;
            }

            parseTestResultsJson(stdout, testCases, result);
        } finally {
            if (tempFile.exists()) tempFile.delete();
        }
    }

    // ==========================================
    // 3. UNIVERSAL JAVASCRIPT / TYPESCRIPT EXECUTION
    // ==========================================
    private void evaluateJavaScript(Problem problem, String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        File tempFile = File.createTempFile("js_judge_", ".js");

        try {
            String expectedMethod = extractMethodName(problem, "JavaScript");

            // Strip TS annotations for basic TS compatibility
            String jsCode = userCode
                    .replaceAll(":\\s*number\\[\\]", "")
                    .replaceAll(":\\s*number", "")
                    .replaceAll(":\\s*string", "")
                    .replaceAll(":\\s*boolean", "")
                    .replaceAll(":\\s*void", "");

            StringBuilder harness = new StringBuilder();
            harness.append("""
                class ListNode {
                    constructor(val, next) {
                        this.val = (val===undefined ? 0 : val);
                        this.next = (next===undefined ? null : next);
                    }
                    static fromArray(arr) {
                        if (!arr || !arr.length) return null;
                        let dummy = new ListNode(0);
                        let cur = dummy;
                        for (const v of arr) {
                            cur.next = new ListNode(v);
                            cur = cur.next;
                        }
                        return dummy.next;
                    }
                    toArray() {
                        let res = [];
                        let cur = this;
                        while (cur && res.length < 2000) {
                            res.push(cur.val);
                            cur = cur.next;
                        }
                        return res;
                    }
                }
                """);

            harness.append("\n// User Code\n");
            harness.append(jsCode).append("\n\n");

            harness.append("const testCases = [\n");
            for (TestCase tc : testCases) {
                harness.append(String.format("  { id: %s, input: %s, expected: %s },\n",
                        escapeJsString(tc.getId()),
                        escapeJsString(tc.getInput()),
                        escapeJsString(tc.getExpectedOutput())));
            }
            harness.append("];\n\n");

            harness.append(String.format("const expectedMethod = %s;\n", expectedMethod != null ? "'" + expectedMethod + "'" : "null"));

            harness.append("""
                let fn = null;
                if (expectedMethod) {
                    try { fn = eval(expectedMethod); } catch(e) {}
                }
                if (!fn && typeof Solution !== 'undefined') {
                    const s = new Solution();
                    const proto = Object.getPrototypeOf(s);
                    const methods = Object.getOwnPropertyNames(proto).filter(m => m !== 'constructor' && typeof s[m] === 'function');
                    if (expectedMethod && typeof s[expectedMethod] === 'function') {
                        fn = s[expectedMethod].bind(s);
                    } else if (methods.length > 0) {
                        fn = s[methods[0]].bind(s);
                    }
                }
                if (!fn) {
                    for (const name of ['twoSum', 'addTwoNumbers', 'lengthOfLongestSubstring', 'isPalindrome', 'solve']) {
                        try {
                            const candidate = eval(name);
                            if (typeof candidate === 'function') { fn = candidate; break; }
                        } catch(e) {}
                    }
                }

                function compareVals(actual, expectedStr) {
                    const aClean = JSON.stringify(actual).replace(/\\s/g, '');
                    const eClean = expectedStr.replace(/\\s/g, '');
                    if (aClean.toLowerCase() === eClean.toLowerCase()) return true;
                    try {
                        const dAct = Number(aClean);
                        const dExp = Number(eClean);
                        if (!isNaN(dAct) && !isNaN(dExp) && Math.abs(dAct - dExp) < 1e-4) return true;
                    } catch(e) {}
                    if (Array.isArray(actual) && eClean.startsWith('[') && eClean.endsWith(']')) {
                        try {
                            const expArr = JSON.parse(expectedStr);
                            if (actual.length === expArr.length) {
                                const allEq = actual.every((a, i) => {
                                    const b = expArr[i];
                                    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-4;
                                    return a === b;
                                });
                                if (allEq) return true;
                            }
                            const sortedAct = [...actual].sort();
                            const sortedExp = JSON.parse(expectedStr).sort();
                            if (JSON.stringify(sortedAct) === JSON.stringify(sortedExp)) return true;
                        } catch(e) {}
                    }
                    return false;
                }

                const results = [];
                for (const tc of testCases) {
                    try {
                        const scope = {};
                        const parts = tc.input.split(/,(?=\\s*[a-zA-Z_]\\w*\\s*=)/).map(p => p.trim());
                        for (const p of parts) {
                            const eqIdx = p.indexOf('=');
                            if (eqIdx !== -1) {
                                const k = p.slice(0, eqIdx).trim();
                                const v = p.slice(eqIdx + 1).trim();
                                let parsedVal = eval('(' + v + ')');
                                if (Array.isArray(parsedVal) && (k.startsWith('l') || k.includes('List'))) {
                                    parsedVal = ListNode.fromArray(parsedVal);
                                }
                                scope[k] = parsedVal;
                            }
                        }
                        const args = Object.values(scope);
                        let res = fn ? fn(...args) : null;
                        if (res instanceof ListNode) res = res.toArray();
                        const pass = compareVals(res, tc.expected);
                        results.push({ id: tc.id, actual: JSON.stringify(res), passed: pass });
                    } catch(err) {
                        results.push({ id: tc.id, actual: 'Error: ' + err.message, passed: false });
                    }
                }
                console.log(JSON.stringify(results));
                """);

            Files.writeString(tempFile.toPath(), harness.toString());

            ProcessBuilder pb = new ProcessBuilder(resolveBinaryPath("node"), tempFile.getAbsolutePath());
            Process proc = pb.start();

            boolean finished = proc.waitFor(4, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                markAllTimeout(testCases, result);
                return;
            }

            String stdout = new String(proc.getInputStream().readAllBytes()).trim();
            String stderr = new String(proc.getErrorStream().readAllBytes()).trim();

            if (proc.exitValue() != 0 || stdout.isEmpty() || !stdout.startsWith("[")) {
                if (stderr.contains("SyntaxError")) {
                    result.setStatus(SubmissionStatus.COMPILATION_ERROR);
                    result.setCompileError(stderr);
                    result.setPassedTestCases(0);
                    return;
                }
                result.setStatus(SubmissionStatus.RUNTIME_ERROR);
                markAllError(testCases, result, !stderr.isEmpty() ? stderr : "JavaScript runtime error");
                return;
            }

            parseTestResultsJson(stdout, testCases, result);
        } finally {
            if (tempFile.exists()) tempFile.delete();
        }
    }

    // ==========================================
    // JSON PARSER & RESULT POPULATOR
    // ==========================================
    private void parseTestResultsJson(String stdout, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        try {
            int jsonStart = stdout.indexOf("[");
            int jsonEnd = stdout.lastIndexOf("]") + 1;
            String jsonPart = stdout.substring(jsonStart, jsonEnd);

            List<Map<String, Object>> parsed = objectMapper.readValue(jsonPart, new TypeReference<>() {});
            Map<String, Map<String, Object>> resultMap = new HashMap<>();
            for (Map<String, Object> item : parsed) {
                resultMap.put((String) item.get("id"), item);
            }

            int passed = 0;
            boolean hasRuntimeError = false;
            String runtimeErrorDetail = null;

            for (TestCase tc : testCases) {
                Map<String, Object> r = resultMap.get(tc.getId());
                if (r != null) {
                    boolean p = Boolean.TRUE.equals(r.get("passed"));
                    String actual = String.valueOf(r.get("actual"));
                    if (actual.startsWith("Error:")) {
                        hasRuntimeError = true;
                        if (runtimeErrorDetail == null) runtimeErrorDetail = actual;
                    }
                    if (p) passed++;
                    result.getTestCaseResults().add(new TestCaseResultDto(
                            tc.getId(), tc.getInput(), tc.getExpectedOutput(), actual, p, 0.2
                    ));
                } else {
                    result.getTestCaseResults().add(new TestCaseResultDto(
                            tc.getId(), tc.getInput(), tc.getExpectedOutput(), "Not evaluated", false, 0.0
                    ));
                }
            }

            result.setPassedTestCases(passed);
            if (hasRuntimeError && passed == 0) {
                result.setStatus(SubmissionStatus.RUNTIME_ERROR);
                result.setCompileError(runtimeErrorDetail);
            } else {
                result.setStatus(passed == testCases.size() ? SubmissionStatus.ACCEPTED : SubmissionStatus.WRONG_ANSWER);
            }
        } catch (Exception e) {
            log.error("Failed to parse judge output JSON: {}", e.getMessage(), e);
            result.setCompileError("Failed to parse judge output: " + e.getMessage());
            fallbackEvaluation(null, "", testCases, result);
        }
    }

    private void markAllTimeout(List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        result.setPassedTestCases(0);
        for (TestCase tc : testCases) {
            result.getTestCaseResults().add(new TestCaseResultDto(
                    tc.getId(), tc.getInput(), tc.getExpectedOutput(), "Time Limit Exceeded (> 4000ms)", false, 4000.0
            ));
        }
    }

    private void markAllError(List<TestCase> testCases, CodeExecutionJudge.JudgeResult result, String errMessage) {
        result.setPassedTestCases(0);
        if (result.getCompileError() == null) {
            result.setCompileError(errMessage);
        }
        String[] lines = errMessage.split("\n");
        String briefErr = lines.length > 0 ? lines[0] : errMessage;
        if (lines.length > 1 && briefErr.length() < 60) briefErr += " - " + lines[1];

        for (TestCase tc : testCases) {
            result.getTestCaseResults().add(new TestCaseResultDto(
                    tc.getId(), tc.getInput(), tc.getExpectedOutput(), briefErr, false, 0.0
            ));
        }
    }

    private void fallbackEvaluation(Problem problem, String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        result.setPassedTestCases(0);
        result.setStatus(SubmissionStatus.RUNTIME_ERROR);
        result.getTestCaseResults().clear();
        String errMsg = (result.getCompileError() != null && !result.getCompileError().isBlank())
                ? result.getCompileError()
                : "Execution failed or runtime error occurred";
        if (testCases != null) {
            for (TestCase tc : testCases) {
                result.getTestCaseResults().add(new TestCaseResultDto(
                        tc.getId(), tc.getInput(), tc.getExpectedOutput(),
                        errMsg, false, 0.0
                ));
            }
        }
    }

    private String resolveBinaryPath(String binaryName) {
        if ("javac".equalsIgnoreCase(binaryName) || "java".equalsIgnoreCase(binaryName)) {
            String javaHome = System.getProperty("java.home");
            if (javaHome != null) {
                File f = new File(javaHome, "bin/" + binaryName);
                if (f.exists() && f.canExecute()) return f.getAbsolutePath();
                File parentF = new File(javaHome, "../bin/" + binaryName);
                if (parentF.exists() && parentF.canExecute()) return parentF.getAbsolutePath();
            }
            String sdkmanPath = "/home/pavan/.sdkman/candidates/java/current/bin/" + binaryName;
            File sdkmanF = new File(sdkmanPath);
            if (sdkmanF.exists() && sdkmanF.canExecute()) return sdkmanF.getAbsolutePath();
        }

        if ("node".equalsIgnoreCase(binaryName)) {
            File nvmF = new File("/home/pavan/.nvm/versions/node/v24.15.0/bin/node");
            if (nvmF.exists() && nvmF.canExecute()) return nvmF.getAbsolutePath();
            File binNode = new File("/usr/bin/node");
            if (binNode.exists() && binNode.canExecute()) return binNode.getAbsolutePath();
            File localNode = new File("/usr/local/bin/node");
            if (localNode.exists() && localNode.canExecute()) return localNode.getAbsolutePath();
        }

        if ("python3".equalsIgnoreCase(binaryName)) {
            File pyF = new File("/usr/bin/python3");
            if (pyF.exists() && pyF.canExecute()) return pyF.getAbsolutePath();
        }

        return binaryName;
    }

    // ==========================================
    // UTILITY & ESCAPE HELPERS
    // ==========================================
    private String extractMethodName(Problem problem, String language) {
        if (problem != null && problem.getStarterTemplates() != null) {
            String tmpl = problem.getStarterTemplates().get(language);
            if (tmpl == null) {
                for (String t : problem.getStarterTemplates().values()) {
                    if (t != null && !t.isBlank()) { tmpl = t; break; }
                }
            }
            if (tmpl != null) {
                Matcher m = Pattern.compile("(?:public\\s+)?(?:static\\s+)?(?:[\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(").matcher(tmpl);
                while (m.find()) {
                    String name = m.group(1);
                    if (!name.equals("class") && !name.equals("Solution")) return name;
                }
                Matcher pyM = Pattern.compile("def\\s+([a-zA-Z0-9_]+)\\s*\\(").matcher(tmpl);
                if (pyM.find()) return pyM.group(1);
                Matcher jsM = Pattern.compile("(?:var|function|let|const)\\s+([a-zA-Z0-9_]+)").matcher(tmpl);
                if (jsM.find()) return jsM.group(1);
            }
        }
        return null;
    }

    private String escapeJavaString(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }

    private String escapePythonString(String s) {
        if (s == null) return "''";
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r") + "'";
    }

    private String escapeJsString(String s) {
        if (s == null) return "''";
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r") + "'";
    }


    private void deleteRecursively(File dir) {
        JudgeUtils.deleteRecursively(dir);
    }

    private void evaluateCpp(Problem problem, String userCode, List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) throws Exception {
        systemsConcurrencyJudge.evaluateSystemsCpp(problem, userCode, testCases, result);
    }
}
