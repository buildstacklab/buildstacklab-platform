package com.leetcode.problem.service;

import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Verifies sandbox isolation guarantees across languages and enforces fail-closed behavior.
 */
class ExecutionSandboxSecurityTest {

    private record ProbeSpec(String name, List<String> command, String expectedToken, int timeoutSec) {}

    private final ExecutionSandbox sandbox = new ExecutionSandbox();
    private final JudgeProcessRunner runner = new JudgeProcessRunner(sandbox);

    @Test
    void enforceModeFailsClosedWhenSandboxBinaryMissing() {
        ExecutionSandbox.SandboxPolicy strictPolicy = new ExecutionSandbox.SandboxPolicy(
                ExecutionSandbox.Mode.ENFORCE, 5, 256, 1048576, 32, 64);
        ExecutionSandbox missing = new ExecutionSandbox(strictPolicy, "/nonexistent/bwrap", "/usr/bin/prlimit");

        IllegalStateException ex = assertThrows(
                IllegalStateException.class,
                () -> missing.buildProcessBuilder(List.of("python3", "-c", "print(1)"), null, 5)
        );
        assertTrue(ex.getMessage().contains("ENFORCE"));
    }

    static Stream<ProbeSpec> isolationProbes() {
        return Stream.of(
                new ProbeSpec(
                        "python-env-scrub",
                        List.of("python3", "-c",
                                "import os; print('LEAK' if ('GROQ_API_KEY' in os.environ or 'STORAGE_B2_APPLICATION_KEY' in os.environ) else 'CLEAN_ENV')"),
                        "CLEAN_ENV",
                        5
                ),
                new ProbeSpec(
                        "node-env-scrub",
                        List.of("node", "-e",
                                "console.log(process.env.GROQ_API_KEY || process.env.JAVA_HOME ? 'LEAK' : 'CLEAN_ENV')"),
                        "CLEAN_ENV",
                        5
                ),
                new ProbeSpec(
                        "python-net-unshared",
                        List.of("python3", "-c",
                                "import socket\ntry:\n s=socket.create_connection(('1.1.1.1',80),1)\n print('NET_OPEN')\nexcept Exception as e:\n print('NET_BLOCKED')"),
                        "NET_BLOCKED",
                        5
                ),
                new ProbeSpec(
                        "node-fsize-cap",
                        List.of("python3", "-c",
                                "import resource; s,h=resource.getrlimit(resource.RLIMIT_FSIZE); print('FSIZE_OK' if 0 < h <= 10485760 else f'BAD:{h}')"),
                        "FSIZE_OK",
                        5
                )
        );
    }

    @ParameterizedTest
    @MethodSource("isolationProbes")
    void sandboxEnforcesEnvironmentNetworkAndRlimitCaps(ProbeSpec spec) throws Exception {
        Path workDir = Files.createTempDirectory("sandbox_sec_");
        try {
            JudgeProcessRunner.ProcessOutcome out = runner.runProcess(spec.command(), workDir.toFile(), spec.timeoutSec());
            assertFalse(out.timedOut(), spec.name() + " unexpectedly timed out");
            assertTrue(out.stdout().contains(spec.expectedToken()),
                    spec.name() + " stdout=" + out.stdout() + ", stderr=" + out.stderr());
        } finally {
            JudgeUtils.deleteRecursively(workDir.toFile());
        }
    }

    @Test
    void bubblewrapHidesHostDirectoriesOutsideWorkDir() throws Exception {
        if (!sandbox.isBwrapActive()) {
            return;
        }
        Path outsideDir = Files.createTempDirectory("host_secret_dir_");
        Path outsideSecret = Files.writeString(outsideDir.resolve("secret.txt"), "TOP_SECRET_VALUE");
        Path workDir = Files.createTempDirectory("sandbox_fs_");
        try {
            JudgeProcessRunner.ProcessOutcome out = runner.runProcess(
                    List.of("python3", "-c",
                            "import pathlib; p=pathlib.Path('" + outsideSecret.toAbsolutePath() + "'); print('LEAK' if p.exists() else 'FS_BLOCKED')"),
                    workDir.toFile(),
                    5
            );
            assertEquals("FS_BLOCKED", out.stdout(), () -> "stderr=" + out.stderr());
        } finally {
            JudgeUtils.deleteRecursively(workDir.toFile());
            JudgeUtils.deleteRecursively(outsideDir.toFile());
        }
    }

    @Test
    void systemDesignLldJudgeRunsSandboxedAcrossJavaPythonAndCpp() {
        SystemDesignLldJudge judge = new SystemDesignLldJudge(runner);
        Problem p = new Problem("p_sysd", "Rate Limiter", "rate-limiter", Difficulty.MEDIUM, "Token bucket.");
        p.setTrack(TrackType.SYS_DESIGN);
        List<TestCase> cases = List.of(
                new TestCase("sd1", "p_sysd", "qps=100k", "Result: SLA_VERIFIED", true, "SLA check")
        );

        String javaOk = """
                public class RateLimiter {
                    private final int limit;
                    public RateLimiter() { this.limit = 10; }
                    public boolean allow() { return limit > 0; }
                }
                """;
        CodeExecutionJudge.JudgeResult jr = judge.evaluate(p, "Java", javaOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jr.getStatus(), () -> "Results: " + jr.getTestCaseResults());

        CodeExecutionJudge.JudgeResult pyErr = judge.evaluate(p, "Python", "def broken(:\n  pass", cases);
        assertEquals(SubmissionStatus.COMPILATION_ERROR, pyErr.getStatus());

        CodeExecutionJudge.JudgeResult cppErr = judge.evaluate(p, "C++", "class Broken { int x = ; };", cases);
        assertEquals(SubmissionStatus.COMPILATION_ERROR, cppErr.getStatus());
    }

    @Test
    void remoteWorkerExecutesMultiStepJavaAndCppAndEnforcesAuthAndTraversalChecks() throws Exception {
        JudgeProcessRunner localWorkerRunner = new JudgeProcessRunner(sandbox);
        try (SandboxWorkerServer worker = new SandboxWorkerServer(0, "secret-token", localWorkerRunner)) {
            worker.start();
            String url = "http://127.0.0.1:" + worker.getPort();

            ExecutionSandbox wrongTokenSandbox = new ExecutionSandbox(
                    new ExecutionSandbox.SandboxPolicy(
                            ExecutionSandbox.Mode.REMOTE, 10, 256, 10485760, 64, 128, url, "wrong-token"),
                    "/usr/bin/bwrap", "/usr/bin/prlimit");
            IOException authEx = assertThrows(IOException.class,
                    () -> wrongTokenSandbox.executeRemote(List.of("python3", "-c", "print(1)"), null, 5, null));
            assertTrue(authEx.getMessage().contains("401"));

            ExecutionSandbox remoteSandbox = new ExecutionSandbox(
                    new ExecutionSandbox.SandboxPolicy(
                            ExecutionSandbox.Mode.REMOTE, 10, 256, 10485760, 64, 128, url, "secret-token"),
                    "/usr/bin/bwrap", "/usr/bin/prlimit");
            JudgeProcessRunner remoteRunner = new JudgeProcessRunner(remoteSandbox);

            // Multi-step C++ compile -> ELF executable sync -> execute inside worker
            Path cppDir = Files.createTempDirectory("remote_cpp_");
            try {
                Files.writeString(cppDir.resolve("app.cpp"),
                        "#include <iostream>\nint main(){ std::cout << \"REMOTE_CPP_OK\\n\"; }\n");
                JudgeProcessRunner.ProcessOutcome compileOut = remoteRunner.runProcess(
                        List.of("g++", "-std=c++20", "app.cpp", "-o", "app_bin"), cppDir.toFile(), 8);
                assertEquals(0, compileOut.exitCode(), compileOut.stderr());
                assertTrue(Files.exists(cppDir.resolve("app_bin")));

                JudgeProcessRunner.ProcessOutcome runOut = remoteRunner.runProcess(
                        List.of("./app_bin"), cppDir.toFile(), 5);
                assertEquals("REMOTE_CPP_OK", runOut.stdout());
            } finally {
                JudgeUtils.deleteRecursively(cppDir.toFile());
            }

            // Full Java AlgorithmExecutionJudge submission via REMOTE runner
            AlgorithmExecutionJudge remoteAlgoJudge =
                    new AlgorithmExecutionJudge(new SystemsConcurrencyJudge(remoteRunner), remoteRunner);
            Problem p = new Problem("p_rem", "Two Sum", "two-sum", Difficulty.EASY, "Sum.");
            p.setTrack(TrackType.ALGORITHMS);
            p.setStarterTemplates(Map.of("Java", "class Solution { public int[] twoSum(int[] nums, int target) { return new int[0]; } }"));
            CodeExecutionJudge.JudgeResult algoRes = remoteAlgoJudge.evaluate(
                    p,
                    "Java",
                    "class Solution { public int[] twoSum(int[] nums, int target) { return new int[]{0, 1}; } }",
                    List.of(new TestCase("tc1", "p_rem", "nums = [2, 7], target = 9", "[0, 1]", true, "Case 1")));
            assertEquals(SubmissionStatus.ACCEPTED, algoRes.getStatus(), () -> "Results: " + algoRes.getTestCaseResults());

            // Reject path traversal payloads on worker unpacking
            Path checkDir = Files.createTempDirectory("traversal_chk_");
            try {
                assertThrows(IllegalArgumentException.class,
                        () -> SandboxWorkerServer.unpackFilesBase64(Map.of("../escape.txt", "ZGF0YQ=="), checkDir));
            } finally {
                JudgeUtils.deleteRecursively(checkDir.toFile());
            }
        }
    }

    @Test
    void nonPositiveMaxPidsDelegatesProcessCapToContainerCgroupsAndKeepsCompilerOutput() throws Exception {
        ExecutionSandbox.SandboxPolicy cgroupPolicy = new ExecutionSandbox.SandboxPolicy(
                ExecutionSandbox.Mode.AUTO, 10, 256, 10485760, 0, 128);
        ExecutionSandbox cgroupSandbox = new ExecutionSandbox(cgroupPolicy, "/nonexistent/bwrap", "/usr/bin/prlimit");
        List<String> cmd = cgroupSandbox.buildProcessBuilder(List.of("javac", "Main.java"), null, 10).command();
        assertTrue(cmd.stream().noneMatch(arg -> arg.startsWith("--nproc=")),
                "Expected --nproc to be omitted when maxPids <= 0 so cgroup pids_limit handles isolation: " + cmd);

        JudgeProcessRunner stdoutDiagRunner = new JudgeProcessRunner(cgroupSandbox) {
            @Override
            public ProcessOutcome runProcess(List<String> c, java.io.File dir, int sec, byte[] stdin) {
                return new ProcessOutcome(false, 1, "Error occurred during initialization of VM", "");
            }
        };
        CodeExecutionJudge.JudgeResult res = new CodeExecutionJudge.JudgeResult();
        assertFalse(stdoutDiagRunner.compileJava(null, "Solution.java", 5, 0, List.of(), res, false));
        assertTrue(res.getCompileError().contains("initialization of VM"),
                "Expected stdout VM diagnostics to surface when stderr is empty, got: " + res.getCompileError());
    }
}
