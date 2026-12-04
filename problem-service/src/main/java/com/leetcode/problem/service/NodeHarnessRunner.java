package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shared Node 24 TypeScript/JavaScript harness execution runner plus Python3/Java compile helpers.
 */
@Component
public class NodeHarnessRunner {

    private static final Logger log = LoggerFactory.getLogger(NodeHarnessRunner.class);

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

    public NodeHarnessRunner(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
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
                    NODE_HARNESS_SOURCE, StandardCharsets.UTF_8);

            if (isTypeScript && !runOptionalTscCheck(tempDir, moduleFileName, testCases, result)) {
                return;
            }

            List<String> cmd = new ArrayList<>();
            cmd.add(JudgeUtils.resolveBinaryPath("node"));
            if (isTypeScript) {
                cmd.add("--experimental-transform-types");
            }
            cmd.add("harness.mjs");

            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.directory(tempDir);
            pb.environment().put("NODE_NO_WARNINGS", "1");
            Process proc = pb.start();

            if (!proc.waitFor(5, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(testCases, result);
                return;
            }

            String stdout = new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            String stderr = new String(proc.getErrorStream().readAllBytes(), StandardCharsets.UTF_8).trim();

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
            ProcessBuilder pb = new ProcessBuilder(JudgeUtils.resolveBinaryPath("python3"), "-m", "py_compile", "solution.py");
            pb.directory(tempDir);
            Process proc = pb.start();
            if (!proc.waitFor(5, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(testCases, result);
                return false;
            }
            if (proc.exitValue() != 0) {
                String stderr = new String(proc.getErrorStream().readAllBytes(), StandardCharsets.UTF_8).trim();
                markCompilationError(stderr, testCases, result);
                return false;
            }
            return true;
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
            StringBuilder sb = new StringBuilder("import java.util.*;\nimport java.net.http.*;\nimport java.net.URI;\n\n");
            for (String line : userCode.split("\n")) {
                if (!line.trim().startsWith("package ")) sb.append(line).append("\n");
            }
            Files.writeString(new File(tempDir, className + ".java").toPath(), sb.toString(), StandardCharsets.UTF_8);

            ProcessBuilder pb = new ProcessBuilder(JudgeUtils.resolveBinaryPath("javac"), className + ".java");
            pb.directory(tempDir);
            Process proc = pb.start();
            if (!proc.waitFor(8, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                result.setStatus(SubmissionStatus.TIME_LIMIT_EXCEEDED);
                JudgeUtils.markAllTimeout(testCases, result);
                return false;
            }
            if (proc.exitValue() != 0) {
                String stderr = new String(proc.getErrorStream().readAllBytes(), StandardCharsets.UTF_8).trim();
                markCompilationError(JudgeUtils.cleanJavaCompilerOutput(stderr, 4), testCases, result);
                return false;
            }
            return true;
        } finally {
            JudgeUtils.deleteRecursively(tempDir);
        }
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
        String nodeBin = JudgeUtils.resolveBinaryPath("node");
        try {
            ProcessBuilder pb = new ProcessBuilder(nodeBin, "--input-type=module", "-e", TS_SYNTAX_CHECK_SCRIPT);
            pb.environment().put("NODE_NO_WARNINGS", "1");
            Process proc = pb.start();
            try (OutputStream os = proc.getOutputStream()) {
                os.write(appendAutoExports(code).getBytes(StandardCharsets.UTF_8));
            }
            if (!proc.waitFor(3, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                return false;
            }
            return proc.exitValue() == 0;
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
            ProcessBuilder pb = new ProcessBuilder(
                    tsc, "--noEmit", "--target", "ES2022", "--module", "nodenext",
                    "--moduleResolution", "nodenext", "--skipLibCheck", fileName);
            pb.directory(tempDir);
            Process proc = pb.start();
            if (!proc.waitFor(6, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                return true;
            }
            if (proc.exitValue() != 0) {
                String out = new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
                String err = new String(proc.getErrorStream().readAllBytes(), StandardCharsets.UTF_8).trim();
                String diag = !out.isEmpty() ? out : err;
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

    private static final String NODE_HARNESS_SOURCE = """
            import fs from 'node:fs';
            import { pathToFileURL } from 'node:url';

            const cfg = JSON.parse(fs.readFileSync('./cases.json', 'utf8'));
            const logs = [];
            const httpState = { queue: [], requests: [] };

            const maskHeaderVal = (k, v) =>
              k.toLowerCase() === 'authorization' ? String(v).slice(0, 14) + '***' : String(v);

            const normalizeHeaders = (raw) => {
              const out = {};
              if (!raw) return out;
              if (typeof raw.forEach === 'function') {
                raw.forEach((v, k) => { out[k.toLowerCase()] = String(v); });
              } else if (Array.isArray(raw)) {
                for (const [k, v] of raw) out[String(k).toLowerCase()] = String(v);
              } else {
                for (const [k, v] of Object.entries(raw)) {
                  if (v !== undefined && v !== null) out[k.toLowerCase()] = String(v);
                }
              }
              return out;
            };

            const serializeBody = (body) => {
              if (body == null) return '';
              if (typeof body === 'string') return body;
              if (typeof FormData !== 'undefined' && body instanceof FormData) {
                return JSON.stringify(Array.from(body.entries()).map(([k, v]) => [
                  k, typeof v === 'string' ? v : `[File:${v?.name || 'blob'}]`
                ]));
              }
              return String(body);
            };

            if (cfg.enableMockFetch) {
              globalThis.fetch = async (input, init = {}) => {
                const isReq = typeof Request !== 'undefined' && input instanceof Request;
                const method = (init.method || (isReq ? input.method : 'GET')).toUpperCase();
                const url = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
                const headers = { ...(isReq ? normalizeHeaders(input.headers) : {}), ...normalizeHeaders(init.headers) };
                const body = serializeBody(init.body);
                const nextSpec = httpState.queue.length > 0
                  ? httpState.queue.shift()
                  : { status: 200, body: { ok: true }, headers: { 'content-type': 'application/json' } };

                const status = nextSpec?.throwError ? 0 : (nextSpec?.status ?? 200);
                httpState.requests.push({ method, url, headers, body, status });
                const authHint = headers.authorization ? ` [Authorization: ${maskHeaderVal('authorization', headers.authorization)}]` : '';
                if (logs.length < 40) logs.push(`${method} ${url}${authHint} -> ${nextSpec?.throwError ? 'ERR:' + nextSpec.throwError : status}`);

                if (nextSpec?.throwError) {
                  throw new Error(nextSpec.throwError);
                }
                const respHeaders = nextSpec?.headers ?? { 'content-type': 'application/json' };
                const rawBody = nextSpec?.body;
                const respBody = status === 204 || status === 304 || rawBody === undefined
                  ? null
                  : (typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody));
                return new Response(respBody, { status, headers: respHeaders });
              };
            }

            console.log = (...args) => {
              if (logs.length < 40) logs.push(args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' '));
            };

            const finish = (payload) => {
              process.stdout.write('\\n' + cfg.resultMarker + '\\n' + JSON.stringify(payload) + '\\n');
              process.exit(0);
            };

            let userMod;
            try {
              userMod = await import(pathToFileURL('./' + cfg.moduleFile).href);
            } catch (err) {
              finish({ compileError: err?.message || String(err), logs, results: [] });
            }

            let customHarness = null;
            if (cfg.customHarnessFile) {
              try {
                customHarness = await import(pathToFileURL('./' + cfg.customHarnessFile).href);
              } catch (err) {
                finish({ compileError: 'Test harness error: ' + (err?.message || String(err)), logs, results: [] });
              }
            }

            const deepEqual = (a, b) => {
              if (a === b) return true;
              if (a == null || b == null || typeof a !== typeof b) return false;
              if (Array.isArray(a) || Array.isArray(b)) {
                return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
              }
              if (typeof a === 'object') {
                const ka = Object.keys(a).sort();
                const kb = Object.keys(b).sort();
                return deepEqual(ka, kb) && ka.every(k => deepEqual(a[k], b[k]));
              }
              return false;
            };

            const compareExpected = (actual, expectedStr) => {
              if (deepEqual(actual, expectedStr)) return true;
              try {
                if (deepEqual(actual, JSON.parse(expectedStr))) return true;
              } catch {}
              return String(actual).trim() === String(expectedStr).trim();
            };

            const priorityRe = cfg.classPriorityRegex ? new RegExp(cfg.classPriorityRegex, 'i') : null;

            const instantiateAndResolve = (spec) => {
              const targetName = spec?.method || cfg.expectedMethod;
              if (targetName && typeof userMod[targetName] === 'function') {
                return (...a) => userMod[targetName](...a);
              }
              const entries = Object.entries(userMod).filter(([, v]) => typeof v === 'function');
              entries.sort(([a, ca], [b, cb]) => {
                const score = (n, C) => {
                  if (C.prototype instanceof Error || /Error$/i.test(n)) return 99;
                  if (n === 'default') return 0;
                  return priorityRe && priorityRe.test(n) ? 1 : 2;
                };
                return score(a, ca) - score(b, cb);
              });
              for (const [, Ctor] of entries) {
                let ctorArgs;
                if (Array.isArray(spec?.ctorArgs)) {
                  ctorArgs = spec.ctorArgs;
                } else if (spec?.config) {
                  ctorArgs = [spec.config];
                } else if (cfg.enableMockFetch) {
                  ctorArgs = [{
                    baseUrl: spec?.baseUrl || 'https://api.buildstacklab.test',
                    ...(spec?.token ? { token: spec.token, getToken: () => spec.token } : {}),
                  }];
                } else {
                  ctorArgs = [];
                }
                let inst;
                try {
                  inst = new Ctor(...ctorArgs);
                } catch {
                  try { inst = new Ctor(); } catch { continue; }
                }
                const proto = Object.getPrototypeOf(inst);
                const methods = proto ? Object.getOwnPropertyNames(proto).filter(m => m !== 'constructor' && typeof inst[m] === 'function') : [];
                if (targetName && typeof inst[targetName] === 'function') return inst[targetName].bind(inst);
                if (methods.length > 0) return inst[methods[0]].bind(inst);
              }
              return entries.length > 0 ? (...a) => entries[0][1](...a) : null;
            };

            const parseKeyValArgs = (input) => {
              const scope = {};
              const parts = input.split(/,(?=\\s*[a-zA-Z_]\\w*\\s*=)/).map(p => p.trim()).filter(Boolean);
              for (const part of parts) {
                const eq = part.indexOf('=');
                if (eq > 0) {
                  const k = part.slice(0, eq).trim();
                  const v = part.slice(eq + 1).trim();
                  try { scope[k] = JSON.parse(v); } catch { scope[k] = Function('"use strict"; return (' + v + ')')(); }
                }
              }
              return Object.values(scope);
            };

            const verifyContractExpectations = (expectSpec, actual, caughtErr) => {
              if (!expectSpec) return { ok: !caughtErr, actual: caughtErr ? `Error: ${caughtErr.message}` : JSON.stringify(actual) };
              if (expectSpec.throws) {
                if (!caughtErr) return { ok: false, actual: `Expected error, got: ${JSON.stringify(actual)}` };
                const errStatus = caughtErr.status ?? caughtErr.statusCode;
                if (expectSpec.errorStatus !== undefined && errStatus !== expectSpec.errorStatus) {
                  return { ok: false, actual: `Expected status ${expectSpec.errorStatus}, got status ${errStatus}` };
                }
                if (expectSpec.errorMessageContains && !String(caughtErr.message).includes(expectSpec.errorMessageContains)) {
                  return { ok: false, actual: `Unexpected error message: ${caughtErr.message}` };
                }
                if (cfg.enableMockFetch && expectSpec.callCount !== undefined && httpState.requests.length !== expectSpec.callCount) {
                  return { ok: false, actual: `Expected ${expectSpec.callCount} HTTP calls, saw ${httpState.requests.length}` };
                }
                return { ok: true, actual: caughtErr.name + (errStatus !== undefined ? `(${errStatus})` : `: ${caughtErr.message}`) };
              }
              if (caughtErr) return { ok: false, actual: `Error: ${caughtErr.message}` };
              if (cfg.enableMockFetch) {
                if (expectSpec.callCount !== undefined && httpState.requests.length !== expectSpec.callCount) {
                  return { ok: false, actual: `Expected ${expectSpec.callCount} HTTP calls, saw ${httpState.requests.length}` };
                }
                if (expectSpec.minCalls !== undefined && httpState.requests.length < expectSpec.minCalls) {
                  return { ok: false, actual: `Expected >= ${expectSpec.minCalls} HTTP calls, saw ${httpState.requests.length}` };
                }
                if (expectSpec.method || expectSpec.urlContains || expectSpec.urlEquals || expectSpec.header || expectSpec.noHeader || expectSpec.query || expectSpec.bodyContains) {
                  const idx = expectSpec.requestIndex ?? (httpState.requests.length - 1);
                  const req = httpState.requests[idx];
                  if (!req) return { ok: false, actual: 'No HTTP request recorded' };
                  if (expectSpec.method && req.method !== expectSpec.method.toUpperCase()) {
                    return { ok: false, actual: `Expected ${expectSpec.method}, got ${req.method}` };
                  }
                  if (expectSpec.urlContains && !req.url.includes(expectSpec.urlContains)) {
                    return { ok: false, actual: `URL "${req.url}" missing "${expectSpec.urlContains}"` };
                  }
                  if (expectSpec.urlEquals && req.url !== expectSpec.urlEquals) {
                    return { ok: false, actual: `Expected URL "${expectSpec.urlEquals}", got "${req.url}"` };
                  }
                  if (expectSpec.header) {
                    for (const [hk, hv] of Object.entries(expectSpec.header)) {
                      if (req.headers[hk.toLowerCase()] !== String(hv)) {
                        return { ok: false, actual: `Header ${hk}: expected "${hv}", got "${req.headers[hk.toLowerCase()] ?? 'missing'}"` };
                      }
                    }
                  }
                  if (expectSpec.noHeader) {
                    for (const hk of [].concat(expectSpec.noHeader)) {
                      if (hk.toLowerCase() in req.headers) {
                        return { ok: false, actual: `Header ${hk} should not be sent` };
                      }
                    }
                  }
                  if (expectSpec.query) {
                    const sp = new URL(req.url, 'https://api.buildstacklab.test').searchParams;
                    for (const [qk, qv] of Object.entries(expectSpec.query)) {
                      if (sp.get(qk) !== String(qv)) {
                        return { ok: false, actual: `Query ${qk}: expected "${qv}", got "${sp.get(qk)}"` };
                      }
                    }
                  }
                  if (expectSpec.bodyContains && !req.body.includes(String(expectSpec.bodyContains))) {
                    return { ok: false, actual: `Request body missing "${expectSpec.bodyContains}"` };
                  }
                }
              }
              if (expectSpec.result !== undefined && !deepEqual(actual, expectSpec.result)) {
                return { ok: false, actual: JSON.stringify(actual) };
              }
              return { ok: true, actual: actual !== undefined ? JSON.stringify(actual) : 'PASS' };
            };

            const resolveCustomHarnessFn = () => {
              if (!customHarness) return null;
              if (typeof customHarness.runTestCase === 'function') return customHarness.runTestCase;
              if (typeof customHarness.runSdkTestCase === 'function') return customHarness.runSdkTestCase;
              if (typeof customHarness.default === 'function') return customHarness.default;
              return null;
            };

            const normalizeCustomResult = (customOut, tc) => {
              if (typeof customOut === 'boolean') {
                return { passed: customOut, actual: customOut ? (tc.expected || 'PASS') : 'Failed' };
              }
              if (customOut === undefined) {
                return { passed: true, actual: tc.expected || 'PASS' };
              }
              if (customOut !== null && typeof customOut === 'object' && 'passed' in customOut) {
                const passed = Boolean(customOut.passed);
                return {
                  passed,
                  actual: String(customOut.actual ?? (passed ? (tc.expected || 'PASS') : 'Failed')),
                };
              }
              return {
                passed: compareExpected(customOut, tc.expected),
                actual: JSON.stringify(customOut),
              };
            };

            const harnessFn = resolveCustomHarnessFn();
            const results = [];
            for (const tc of cfg.testCases) {
              httpState.requests = [];
              httpState.queue = [];
              const t0 = performance.now();
              try {
                if (harnessFn) {
                  const customOut = await harnessFn(userMod, tc, cfg.enableMockFetch ? httpState : { logs });
                  const normalized = normalizeCustomResult(customOut, tc);
                  results.push({
                    id: tc.id,
                    passed: normalized.passed,
                    actual: normalized.actual,
                    executionTimeMs: Math.round((performance.now() - t0) * 10) / 10,
                  });
                  continue;
                }
                const trimmed = (tc.input || '').trim();
                let spec = null;
                if (trimmed.startsWith('{')) {
                  try { spec = JSON.parse(trimmed); } catch {}
                }
                if (spec) {
                  if (cfg.enableMockFetch) {
                    const queued = Array.isArray(spec.mockResponses) ? spec.mockResponses : (spec.mockResponse ? [spec.mockResponse] : []);
                    httpState.queue.push(...queued);
                  }
                  const fn = instantiateAndResolve(spec);
                  if (!fn) {
                    results.push({ id: tc.id, passed: false, actual: cfg.noCallableMessage, executionTimeMs: 0 });
                    continue;
                  }
                  const args = Array.isArray(spec.args) ? spec.args : [];
                  let ret;
                  let caught = null;
                  try { ret = await fn(...args); } catch (e) { caught = e; }
                  const check = spec.expect
                    ? verifyContractExpectations(spec.expect, ret, caught)
                    : { ok: !caught && compareExpected(ret, tc.expected), actual: caught ? `Error: ${caught.message}` : JSON.stringify(ret) };
                  results.push({ id: tc.id, passed: check.ok, actual: check.actual, executionTimeMs: Math.round((performance.now() - t0) * 10) / 10 });
                } else {
                  const fn = instantiateAndResolve(null);
                  if (!fn) {
                    results.push({ id: tc.id, passed: false, actual: cfg.noCallableMessage, executionTimeMs: 0 });
                    continue;
                  }
                  const args = parseKeyValArgs(trimmed);
                  const ret = await fn(...args);
                  const ok = compareExpected(ret, tc.expected);
                  results.push({ id: tc.id, passed: ok, actual: JSON.stringify(ret), executionTimeMs: Math.round((performance.now() - t0) * 10) / 10 });
                }
              } catch (err) {
                results.push({ id: tc.id, passed: false, actual: 'Error: ' + (err?.message || String(err)), executionTimeMs: 0 });
              }
            }

            finish({ compileError: null, logs, results });
            """;
}
