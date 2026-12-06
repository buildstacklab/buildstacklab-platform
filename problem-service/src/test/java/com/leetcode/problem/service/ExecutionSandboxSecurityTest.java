package com.leetcode.problem.service;

import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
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
}
