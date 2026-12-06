package com.leetcode.problem.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Wraps untrusted compilation and execution commands with Linux namespace isolation (bwrap),
 * kernel resource limits (prlimit), runtime heap caps, and a scrubbed environment.
 */
@Component
public class ExecutionSandbox {

    public enum Mode {
        AUTO, ENFORCE, OFF;

        public static Mode parse(String raw) {
            if (raw == null || raw.isBlank()) {
                return AUTO;
            }
            return switch (raw.trim().toUpperCase()) {
                case "ENFORCE", "STRICT", "REQUIRED" -> ENFORCE;
                case "OFF", "DISABLED", "NONE" -> OFF;
                default -> AUTO;
            };
        }
    }

    public record SandboxPolicy(
            Mode mode,
            int maxCpuSeconds,
            int maxMemoryMb,
            long maxFileBytes,
            int maxPids,
            int maxOpenFiles
    ) {
        public static SandboxPolicy defaults() {
            return new SandboxPolicy(
                    Mode.parse(System.getenv("SANDBOX_MODE")),
                    10,
                    256,
                    10L * 1024 * 1024,
                    64,
                    128
            );
        }
    }

    private enum RuntimeKind { JAVA_APP, JAVA_COMPILER, NODE_RUNTIME, PYTHON_OR_NATIVE, NATIVE_COMPILER, OTHER }

    private static final Logger log = LoggerFactory.getLogger(ExecutionSandbox.class);
    private static final List<String> RO_SYSTEM_PATHS = List.of(
            "/usr", "/lib", "/lib64", "/bin", "/etc/alternatives", "/etc/ld.so.cache"
    );
    private static final ConcurrentHashMap<String, Boolean> BWRAP_PROBE_CACHE = new ConcurrentHashMap<>();

    private final SandboxPolicy policy;
    private final String bwrapBin;
    private final String prlimitBin;
    private final boolean bwrapAvailable;
    private final boolean prlimitAvailable;
    private final Path jdkRoot;
    private final Path nodeRoot;

    public ExecutionSandbox() {
        this(SandboxPolicy.defaults(), "/usr/bin/bwrap", "/usr/bin/prlimit");
    }

    @Autowired
    public ExecutionSandbox(
            @Value("${sandbox.mode:AUTO}") String mode,
            @Value("${sandbox.max-cpu-seconds:10}") int maxCpuSeconds,
            @Value("${sandbox.max-memory-mb:256}") int maxMemoryMb,
            @Value("${sandbox.max-file-bytes:10485760}") long maxFileBytes,
            @Value("${sandbox.max-pids:64}") int maxPids,
            @Value("${sandbox.max-open-files:128}") int maxOpenFiles) {
        this(
                new SandboxPolicy(Mode.parse(mode), maxCpuSeconds, maxMemoryMb, maxFileBytes, maxPids, maxOpenFiles),
                JudgeUtils.resolveBinaryPath("bwrap"),
                JudgeUtils.resolveBinaryPath("prlimit")
        );
    }

    ExecutionSandbox(SandboxPolicy policy, String bwrapCandidate, String prlimitCandidate) {
        this.policy = policy;
        this.bwrapBin = bwrapCandidate;
        this.prlimitBin = prlimitCandidate;
        this.bwrapAvailable = isLinux() && isExecutableFile(bwrapCandidate) && probeBwrap(bwrapCandidate);
        this.prlimitAvailable = isLinux() && isExecutableFile(prlimitCandidate);
        this.jdkRoot = detectToolchainRoot("java");
        this.nodeRoot = detectToolchainRoot("node");
        log.info("ExecutionSandbox initialized: mode={}, bwrap={}, prlimit={}",
                policy.mode(), bwrapAvailable, prlimitAvailable);
    }

    public boolean isBwrapActive() {
        return policy.mode() != Mode.OFF && bwrapAvailable;
    }

    public boolean isPrlimitActive() {
        return policy.mode() != Mode.OFF && prlimitAvailable;
    }

    public SandboxPolicy getPolicy() {
        return policy;
    }

    /**
     * Builds a sandboxed, env-scrubbed {@link ProcessBuilder} for the supplied command and workDir.
     */
    public ProcessBuilder buildProcessBuilder(List<String> rawCommand, File workDir, int timeoutSeconds) {
        if (rawCommand == null || rawCommand.isEmpty()) {
            throw new IllegalArgumentException("Command cannot be empty");
        }
        if (policy.mode() == Mode.ENFORCE && !bwrapAvailable) {
            throw new IllegalStateException("Sandbox mode is ENFORCE but bubblewrap (bwrap) is unavailable: " + bwrapBin);
        }

        List<String> resolved = resolveHostCommand(rawCommand);
        boolean useBwrap = policy.mode() != Mode.OFF && bwrapAvailable;
        boolean usePrlimit = policy.mode() != Mode.OFF && prlimitAvailable;

        RuntimeKind kind = classifyRuntime(resolved.get(0));
        List<String> innerCmd = (policy.mode() == Mode.OFF)
                ? resolved
                : buildRuntimeCappedCommand(resolved, kind, useBwrap);

        List<String> guardedCmd = usePrlimit
                ? wrapWithPrlimit(innerCmd, kind, timeoutSeconds, useBwrap)
                : innerCmd;

        List<String> finalCmd = useBwrap
                ? wrapWithBwrap(guardedCmd, workDir)
                : guardedCmd;

        ProcessBuilder pb = new ProcessBuilder(finalCmd);
        if (!useBwrap && workDir != null) {
            pb.directory(workDir);
        }
        scrubEnvironment(pb.environment(), useBwrap);
        return pb;
    }

    private List<String> resolveHostCommand(List<String> rawCommand) {
        List<String> resolved = new ArrayList<>(rawCommand);
        String executable = resolved.get(0);
        if (!executable.startsWith("./") && !executable.startsWith("/")) {
            resolved.set(0, JudgeUtils.resolveBinaryPath(executable));
        }
        return resolved;
    }

    private List<String> buildRuntimeCappedCommand(List<String> resolved, RuntimeKind kind, boolean inJail) {
        List<String> cmd = new ArrayList<>(resolved.size() + 4);
        String exe = inJail ? mapToJailPath(resolved.get(0)) : resolved.get(0);
        cmd.add(exe);

        int heapMb = Math.max(128, Math.min(policy.maxMemoryMb(), 512));
        if (kind == RuntimeKind.JAVA_APP) {
            cmd.add("-Xmx" + heapMb + "m");
            cmd.add("-XX:+UseSerialGC");
            cmd.add("-XX:ActiveProcessorCount=1");
        } else if (kind == RuntimeKind.JAVA_COMPILER) {
            cmd.add("-J-Xmx" + heapMb + "m");
            cmd.add("-J-XX:+UseSerialGC");
        } else if (kind == RuntimeKind.NODE_RUNTIME) {
            cmd.add("--max-old-space-size=" + Math.max(64, heapMb / 2));
        }

        for (int i = 1; i < resolved.size(); i++) {
            cmd.add(resolved.get(i));
        }
        return cmd;
    }

    private List<String> wrapWithPrlimit(List<String> innerCmd, RuntimeKind kind, int timeoutSeconds, boolean inJail) {
        int cpuCap = Math.max(1, Math.min(timeoutSeconds + 1, policy.maxCpuSeconds()));
        int pids = switch (kind) {
            case JAVA_APP, JAVA_COMPILER -> Math.max(policy.maxPids(), 64);
            case NODE_RUNTIME -> Math.max(policy.maxPids(), 48);
            default -> Math.min(policy.maxPids(), 32);
        };

        List<String> wrapped = new ArrayList<>(innerCmd.size() + 8);
        wrapped.add(prlimitBin);
        wrapped.add("--cpu=" + cpuCap);
        wrapped.add("--fsize=" + policy.maxFileBytes());
        wrapped.add("--nofile=" + policy.maxOpenFiles());
        wrapped.add("--nproc=" + pids);
        if (kind == RuntimeKind.PYTHON_OR_NATIVE) {
            wrapped.add("--as=" + (long) policy.maxMemoryMb() * 1024L * 1024L);
        }
        wrapped.addAll(innerCmd);
        return wrapped;
    }

    private List<String> wrapWithBwrap(List<String> innerCmd, File workDir) {
        List<String> cmd = new ArrayList<>(48 + innerCmd.size());
        cmd.add(bwrapBin);
        cmd.add("--unshare-all");
        cmd.add("--new-session");
        cmd.add("--die-with-parent");
        cmd.add("--tmpfs");
        cmd.add("/");
        cmd.add("--proc");
        cmd.add("/proc");
        cmd.add("--dev");
        cmd.add("/dev");
        cmd.add("--size");
        cmd.add("67108864");
        cmd.add("--tmpfs");
        cmd.add("/tmp");

        for (String sysPath : RO_SYSTEM_PATHS) {
            addRoBindIfExists(cmd, sysPath, sysPath);
        }
        if (jdkRoot != null) {
            addRoBindIfExists(cmd, jdkRoot.toString(), "/opt/jdk");
        }
        if (nodeRoot != null) {
            addRoBindIfExists(cmd, nodeRoot.toString(), "/opt/node");
        }

        if (workDir != null) {
            cmd.add("--bind");
            cmd.add(workDir.getAbsolutePath());
            cmd.add("/sandbox");
        } else {
            cmd.add("--dir");
            cmd.add("/sandbox");
        }
        cmd.add("--chdir");
        cmd.add("/sandbox");

        cmd.add("--clearenv");
        cmd.add("--setenv");
        cmd.add("PATH");
        cmd.add(buildJailPath());
        cmd.add("--setenv");
        cmd.add("HOME");
        cmd.add("/sandbox");
        cmd.add("--setenv");
        cmd.add("TMPDIR");
        cmd.add("/tmp");
        cmd.add("--setenv");
        cmd.add("NODE_NO_WARNINGS");
        cmd.add("1");

        cmd.addAll(innerCmd);
        return cmd;
    }

    private void scrubEnvironment(Map<String, String> env, boolean useBwrap) {
        String hostPath = useBwrap ? null : env.getOrDefault("PATH", "/usr/bin:/bin");
        env.clear();
        env.put("PATH", useBwrap ? buildJailPath() : hostPath);
        env.put("HOME", useBwrap ? "/sandbox" : System.getProperty("java.io.tmpdir", "/tmp"));
        env.put("TMPDIR", "/tmp");
        env.put("NODE_NO_WARNINGS", "1");
    }

    private String mapToJailPath(String hostExe) {
        if (hostExe.startsWith("./")) {
            return hostExe;
        }
        try {
            Path realExe = Path.of(hostExe).toRealPath();
            if (jdkRoot != null && realExe.startsWith(jdkRoot)) {
                return "/opt/jdk/" + jdkRoot.relativize(realExe);
            }
            if (nodeRoot != null && realExe.startsWith(nodeRoot)) {
                return "/opt/node/" + nodeRoot.relativize(realExe);
            }
            return hostExe;
        } catch (Exception e) {
            return hostExe;
        }
    }

    private String buildJailPath() {
        Set<String> parts = new LinkedHashSet<>();
        if (jdkRoot != null) {
            parts.add("/opt/jdk/bin");
        }
        if (nodeRoot != null) {
            parts.add("/opt/node/bin");
        }
        parts.add("/usr/bin");
        parts.add("/bin");
        return String.join(":", parts);
    }

    private RuntimeKind classifyRuntime(String executable) {
        String name = Path.of(executable).getFileName().toString().toLowerCase();
        if (name.equals("java")) return RuntimeKind.JAVA_APP;
        if (name.equals("javac")) return RuntimeKind.JAVA_COMPILER;
        if (name.equals("node")) return RuntimeKind.NODE_RUNTIME;
        if (name.equals("g++") || name.equals("gcc") || name.equals("tsc")) return RuntimeKind.NATIVE_COMPILER;
        if (name.equals("python3") || executable.startsWith("./")) return RuntimeKind.PYTHON_OR_NATIVE;
        return RuntimeKind.OTHER;
    }

    private static Path detectToolchainRoot(String binary) {
        String resolved = JudgeUtils.resolveBinaryPath(binary);
        if (!resolved.startsWith("/")) {
            return null;
        }
        try {
            Path realBin = Path.of(resolved).toRealPath();
            Path binDir = realBin.getParent();
            Path root = (binDir != null && "bin".equals(binDir.getFileName().toString())) ? binDir.getParent() : null;
            if (root == null) {
                return null;
            }
            String rootStr = root.toString();
            // System binaries under /usr or / are already bound via RO_SYSTEM_PATHS.
            return ("/usr".equals(rootStr) || "/".equals(rootStr)) ? null : root;
        } catch (Exception e) {
            return null;
        }
    }

    private static void addRoBindIfExists(List<String> cmd, String src, String dst) {
        if (Files.exists(Path.of(src))) {
            cmd.add("--ro-bind");
            cmd.add(src);
            cmd.add(dst);
        }
    }

    private static boolean probeBwrap(String candidate) {
        return BWRAP_PROBE_CACHE.computeIfAbsent(candidate, bin -> {
            try {
                List<String> cmd = new ArrayList<>();
                cmd.add(bin);
                cmd.add("--unshare-all");
                cmd.add("--new-session");
                cmd.add("--die-with-parent");
                cmd.add("--tmpfs");
                cmd.add("/");
                for (String sysPath : RO_SYSTEM_PATHS) {
                    addRoBindIfExists(cmd, sysPath, sysPath);
                }
                cmd.add("/bin/sh");
                cmd.add("-c");
                cmd.add("true");
                Process p = new ProcessBuilder(cmd).start();
                if (!p.waitFor(3, TimeUnit.SECONDS)) {
                    p.destroyForcibly();
                    return false;
                }
                if (p.exitValue() != 0) {
                    log.warn("Bubblewrap probe exited {} for {}, falling back in AUTO mode", p.exitValue(), bin);
                    return false;
                }
                return true;
            } catch (Exception e) {
                log.warn("Bubblewrap probe failed ({}): {}", bin, e.getMessage());
                return false;
            }
        });
    }

    private static boolean isExecutableFile(String path) {
        if (path == null || path.isBlank()) {
            return false;
        }
        File f = new File(path);
        return f.isAbsolute() && f.exists() && f.canExecute();
    }

    private static boolean isLinux() {
        return System.getProperty("os.name", "").toLowerCase().contains("linux");
    }
}
