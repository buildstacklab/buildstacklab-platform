package com.leetcode.problem.service;

import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.model.TestCase;

import java.io.File;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class JudgeUtils {

    private JudgeUtils() {}

    public static String escapeJavaString(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }

    public static String escapePythonString(String s) {
        if (s == null) return "''";
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r") + "'";
    }

    public static String escapeJsString(String s) {
        if (s == null) return "''";
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r") + "'";
    }

    public static String cleanJavaCompilerOutput(String stderr, int preImportLines) {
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
            } else if (line.contains("^") || line.contains("symbol:") || line.contains("location:")) {
                cleaned.append(line).append("\n");
            }
        }
        return cleaned.length() > 0 ? cleaned.toString().trim() : stderr.substring(0, Math.min(stderr.length(), 1000));
    }

    public static String cleanCppCompilerOutput(String stderr) {
        if (stderr == null || stderr.isEmpty()) return "Compilation error in C++ code";
        StringBuilder cleaned = new StringBuilder();
        for (String line : stderr.split("\n")) {
            if (line.contains("error:")) {
                cleaned.append(line.replaceAll("^.*?solution\\.cpp:", "Line ")).append("\n");
            } else if (line.contains("note:") || line.contains("warning:")) {
                if (cleaned.length() < 500) cleaned.append(line).append("\n");
            }
        }
        return cleaned.length() > 0 ? cleaned.toString().trim() : stderr.substring(0, Math.min(stderr.length(), 1000));
    }

    public static void deleteRecursively(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.isDirectory()) deleteRecursively(f);
                else f.delete();
            }
        }
        dir.delete();
    }

    public static void markAllTimeout(List<TestCase> testCases, CodeExecutionJudge.JudgeResult result) {
        result.setPassedTestCases(0);
        if (testCases != null) {
            for (TestCase tc : testCases) {
                result.getTestCaseResults().add(new TestCaseResultDto(
                        tc.getId(), tc.getInput(), tc.getExpectedOutput(), "Time Limit Exceeded (> 4000ms)", false, 4000.0
                ));
            }
        }
    }

    /**
     * Resolves an execution toolchain binary (java, javac, node, python3, tsc) across JAVA_HOME, SDKMAN, NVM, and system paths.
     */
    public static String resolveBinaryPath(String binaryName) {
        if ("javac".equalsIgnoreCase(binaryName) || "java".equalsIgnoreCase(binaryName)) {
            String javaHome = System.getProperty("java.home");
            if (javaHome != null) {
                File f = new File(javaHome, "bin/" + binaryName);
                if (f.exists() && f.canExecute()) return f.getAbsolutePath();
                File parentF = new File(javaHome, "../bin/" + binaryName);
                if (parentF.exists() && parentF.canExecute()) return parentF.getAbsolutePath();
            }
            File sdkmanF = new File("/home/pavan/.sdkman/candidates/java/current/bin/" + binaryName);
            if (sdkmanF.exists() && sdkmanF.canExecute()) return sdkmanF.getAbsolutePath();
        }

        if ("node".equalsIgnoreCase(binaryName) || "tsc".equalsIgnoreCase(binaryName)) {
            for (String candidate : new String[]{
                    "/home/pavan/.nvm/versions/node/v24.15.0/bin/" + binaryName,
                    "/usr/bin/" + binaryName,
                    "/usr/local/bin/" + binaryName
            }) {
                File f = new File(candidate);
                if (f.exists() && f.canExecute()) return f.getAbsolutePath();
            }
        }

        if ("python3".equalsIgnoreCase(binaryName)) {
            File pyF = new File("/usr/bin/python3");
            if (pyF.exists() && pyF.canExecute()) return pyF.getAbsolutePath();
        }

        for (String dir : new String[]{"/usr/bin/", "/usr/local/bin/", "/bin/"}) {
            File f = new File(dir + binaryName);
            if (f.exists() && f.canExecute()) {
                return f.getAbsolutePath();
            }
        }

        return binaryName;
    }
}
