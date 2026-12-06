package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/**
 * Lightweight, secretless HTTP worker executing untrusted judge commands inside local OS isolation.
 * Intended to run in a network-isolated container via {@code --sandbox-worker}.
 */
public final class SandboxWorkerServer implements AutoCloseable {

    public record RemoteExecRequest(
            List<String> command,
            Map<String, String> filesBase64,
            int timeoutSeconds,
            String stdinBase64
    ) {}

    public record RemoteExecResponse(
            boolean timedOut,
            int exitCode,
            String stdout,
            String stderr,
            Map<String, String> outputFilesBase64
    ) {}

    public static final String TOKEN_HEADER = "X-Sandbox-Token";
    private static final Logger log = LoggerFactory.getLogger(SandboxWorkerServer.class);
    private static final int MAX_BODY_BYTES = 16 * 1024 * 1024;
    private static final int MAX_SYNC_BYTES = 8 * 1024 * 1024;

    private final HttpServer server;
    private final ExecutorService executor;
    private final ObjectMapper mapper = new ObjectMapper();
    private final JudgeProcessRunner runner;
    private final byte[] tokenBytes;

    public SandboxWorkerServer(int port, String sharedToken, JudgeProcessRunner runner) throws IOException {
        this.runner = runner;
        this.tokenBytes = (sharedToken == null || sharedToken.isBlank())
                ? null
                : sharedToken.getBytes(StandardCharsets.UTF_8);
        this.server = HttpServer.create(new InetSocketAddress(port), 64);
        this.executor = Executors.newFixedThreadPool(8);
        this.server.setExecutor(this.executor);
        this.server.createContext("/health", this::handleHealth);
        this.server.createContext("/execute", this::handleExecute);
    }

    public void start() {
        server.start();
        log.info("SandboxWorkerServer listening on port {} (bwrap={}, prlimit={})",
                getPort(),
                runner.getExecutionSandbox().isBwrapActive(),
                runner.getExecutionSandbox().isPrlimitActive());
    }

    public int getPort() {
        return server.getAddress().getPort();
    }

    @Override
    public void close() {
        server.stop(1);
        executor.shutdownNow();
    }

    /** Launches worker entrypoint from container/CLI environment and blocks until JVM shutdown. */
    public static void startFromEnv() throws Exception {
        int port = parseIntEnv("SANDBOX_WORKER_PORT", 8090);
        String token = System.getenv("SANDBOX_WORKER_TOKEN");
        ExecutionSandbox.Mode mode = ExecutionSandbox.Mode.parse(System.getenv("SANDBOX_MODE"));
        if (mode == ExecutionSandbox.Mode.REMOTE) {
            mode = ExecutionSandbox.Mode.AUTO;
        }
        ExecutionSandbox.SandboxPolicy policy = new ExecutionSandbox.SandboxPolicy(
                mode,
                parseIntEnv("SANDBOX_MAX_CPU_SECONDS", 10),
                parseIntEnv("SANDBOX_MAX_MEMORY_MB", 256),
                parseLongEnv("SANDBOX_MAX_FILE_BYTES", 10L * 1024 * 1024),
                parseIntEnv("SANDBOX_MAX_PIDS", 64),
                parseIntEnv("SANDBOX_MAX_OPEN_FILES", 128),
                "",
                ""
        );
        ExecutionSandbox sandbox = new ExecutionSandbox(policy,
                JudgeUtils.resolveBinaryPath("bwrap"),
                JudgeUtils.resolveBinaryPath("prlimit"));
        SandboxWorkerServer worker = new SandboxWorkerServer(port, token, new JudgeProcessRunner(sandbox));
        worker.start();

        CountDownLatch stopLatch = new CountDownLatch(1);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            worker.close();
            stopLatch.countDown();
        }));
        stopLatch.await();
    }

    private void handleHealth(HttpExchange ex) throws IOException {
        writeJson(ex, 200, Map.of("status", "ok"));
    }

    private void handleExecute(HttpExchange ex) throws IOException {
        if (!"POST".equalsIgnoreCase(ex.getRequestMethod())) {
            writeJson(ex, 405, Map.of("error", "Method not allowed"));
            return;
        }
        if (!isAuthorized(ex.getRequestHeaders().getFirst(TOKEN_HEADER))) {
            writeJson(ex, 401, Map.of("error", "Unauthorized sandbox request"));
            return;
        }

        byte[] body = readBoundedBody(ex.getRequestBody());
        if (body == null) {
            writeJson(ex, 413, Map.of("error", "Request body exceeds limit"));
            return;
        }

        Path workDir = null;
        try {
            RemoteExecRequest req = mapper.readValue(body, RemoteExecRequest.class);
            if (req.command() == null || req.command().isEmpty()) {
                writeJson(ex, 400, Map.of("error", "Command is required"));
                return;
            }
            workDir = Files.createTempDirectory("sandbox_worker_");
            unpackFilesBase64(req.filesBase64(), workDir);
            byte[] stdin = (req.stdinBase64() == null || req.stdinBase64().isEmpty())
                    ? null
                    : Base64.getDecoder().decode(req.stdinBase64());
            int timeout = Math.max(1, Math.min(req.timeoutSeconds(), 30));

            JudgeProcessRunner.ProcessOutcome out = runner.runProcess(req.command(), workDir.toFile(), timeout, stdin);
            Map<String, String> outFiles = collectFilesBase64(workDir);
            writeJson(ex, 200, new RemoteExecResponse(
                    out.timedOut(), out.exitCode(), out.stdout(), out.stderr(), outFiles));
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            writeJson(ex, 500, Map.of("error", "Execution interrupted"));
        } catch (IOException | IllegalArgumentException badReq) {
            writeJson(ex, 400, Map.of("error", badReq.getMessage() != null ? badReq.getMessage() : "Bad request"));
        } finally {
            JudgeUtils.deleteRecursively(workDir != null ? workDir.toFile() : null);
        }
    }

    private boolean isAuthorized(String supplied) {
        if (tokenBytes == null) {
            return true;
        }
        if (supplied == null) {
            return false;
        }
        return MessageDigest.isEqual(tokenBytes, supplied.getBytes(StandardCharsets.UTF_8));
    }

    private void writeJson(HttpExchange ex, int status, Object payload) throws IOException {
        byte[] json = mapper.writeValueAsBytes(payload);
        ex.getResponseHeaders().set("Content-Type", "application/json");
        ex.sendResponseHeaders(status, json.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(json);
        }
    }

    /** Serializes regular files inside {@code root} (up to 8 MB total) into relative Base64 entries. */
    static Map<String, String> collectFilesBase64(Path root) throws IOException {
        Map<String, String> files = new LinkedHashMap<>();
        if (root == null || !Files.isDirectory(root)) {
            return files;
        }
        long[] total = {0};
        try (Stream<Path> walk = Files.walk(root)) {
            for (Path p : walk.filter(Files::isRegularFile).toList()) {
                long size = Files.size(p);
                if (total[0] + size > MAX_SYNC_BYTES) {
                    continue;
                }
                total[0] += size;
                String rel = root.relativize(p).toString().replace('\\', '/');
                files.put(rel, Base64.getEncoder().encodeToString(Files.readAllBytes(p)));
            }
        }
        return files;
    }

    /** Unpacks validated relative Base64 files into {@code root}, restoring ELF executable bits. */
    static void unpackFilesBase64(Map<String, String> filesBase64, Path root) throws IOException {
        if (filesBase64 == null || filesBase64.isEmpty() || root == null) {
            return;
        }
        Path normRoot = root.toAbsolutePath().normalize();
        for (Map.Entry<String, String> entry : filesBase64.entrySet()) {
            String rel = entry.getKey();
            if (rel == null || rel.isBlank() || rel.startsWith("/") || rel.contains("..")) {
                throw new IllegalArgumentException("Invalid workspace file path: " + rel);
            }
            Path target = normRoot.resolve(rel).normalize();
            if (!target.startsWith(normRoot)) {
                throw new IllegalArgumentException("Path traversal blocked: " + rel);
            }
            Files.createDirectories(target.getParent());
            byte[] decoded = Base64.getDecoder().decode(entry.getValue());
            Files.write(target, decoded);
            if (isElfBinary(decoded)) {
                target.toFile().setExecutable(true, true);
            }
        }
    }

    private static boolean isElfBinary(byte[] bytes) {
        return bytes.length >= 4
                && bytes[0] == 0x7f
                && bytes[1] == 'E'
                && bytes[2] == 'L'
                && bytes[3] == 'F';
    }

    private static byte[] readBoundedBody(InputStream in) throws IOException {
        byte[] buf = in.readNBytes(MAX_BODY_BYTES + 1);
        return buf.length > MAX_BODY_BYTES ? null : buf;
    }

    private static int parseIntEnv(String name, int fallback) {
        String raw = System.getenv(name);
        if (raw == null || raw.isBlank()) return fallback;
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }

    private static long parseLongEnv(String name, long fallback) {
        String raw = System.getenv(name);
        if (raw == null || raw.isBlank()) return fallback;
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }
}
