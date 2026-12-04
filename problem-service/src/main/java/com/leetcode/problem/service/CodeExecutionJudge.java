package com.leetcode.problem.service;

import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * Universal Multi-Track Code Execution Judge Facade.
 *
 * Checks pluggable {@link LabTrackPlugin} handlers first, then dispatches legacy tracks:
 * - SYSTEMS track -> SystemsConcurrencyJudge
 * - DATABASE track -> DatabaseStorageJudge
 * - SYS_DESIGN track -> SystemDesignLldJudge
 * - SDK track -> SdkEngineeringJudge
 * - ALGORITHMS / default tracks -> AlgorithmExecutionJudge
 */
@Service
public class CodeExecutionJudge {

    private final AlgorithmExecutionJudge algorithmExecutionJudge;
    private final SystemsConcurrencyJudge systemsConcurrencyJudge;
    private final DatabaseStorageJudge databaseStorageJudge;
    private final SystemDesignLldJudge systemDesignLldJudge;
    private final SdkEngineeringJudge sdkEngineeringJudge;
    private final Map<TrackType, LabTrackPlugin> trackPlugins = new EnumMap<>(TrackType.class);

    public CodeExecutionJudge(AlgorithmExecutionJudge algorithmExecutionJudge,
                              SystemsConcurrencyJudge systemsConcurrencyJudge,
                              DatabaseStorageJudge databaseStorageJudge,
                              SystemDesignLldJudge systemDesignLldJudge,
                              SdkEngineeringJudge sdkEngineeringJudge) {
        this(algorithmExecutionJudge, systemsConcurrencyJudge, databaseStorageJudge,
                systemDesignLldJudge, sdkEngineeringJudge, List.of());
    }

    @Autowired
    public CodeExecutionJudge(AlgorithmExecutionJudge algorithmExecutionJudge,
                              SystemsConcurrencyJudge systemsConcurrencyJudge,
                              DatabaseStorageJudge databaseStorageJudge,
                              SystemDesignLldJudge systemDesignLldJudge,
                              SdkEngineeringJudge sdkEngineeringJudge,
                              List<LabTrackPlugin> plugins) {
        this.algorithmExecutionJudge = algorithmExecutionJudge;
        this.systemsConcurrencyJudge = systemsConcurrencyJudge;
        this.databaseStorageJudge = databaseStorageJudge;
        this.systemDesignLldJudge = systemDesignLldJudge;
        this.sdkEngineeringJudge = sdkEngineeringJudge;
        if (plugins != null) {
            for (LabTrackPlugin p : plugins) {
                if (p != null && p.track() != null) {
                    trackPlugins.put(p.track(), p);
                }
            }
        }
    }

    public static class JudgeResult {
        private SubmissionStatus status;
        private double runtimeMs;
        private double memoryMb;
        private int passedTestCases;
        private int totalTestCases;
        private String compileError;
        private List<TestCaseResultDto> testCaseResults = new ArrayList<>();
        private List<String> logs = new ArrayList<>();

        public String getCompileError() { return compileError; }
        public void setCompileError(String compileError) { this.compileError = compileError; }

        public SubmissionStatus getStatus() { return status; }
        public void setStatus(SubmissionStatus status) { this.status = status; }

        public double getRuntimeMs() { return runtimeMs; }
        public void setRuntimeMs(double runtimeMs) { this.runtimeMs = runtimeMs; }

        public double getMemoryMb() { return memoryMb; }
        public void setMemoryMb(double memoryMb) { this.memoryMb = memoryMb; }

        public int getPassedTestCases() { return passedTestCases; }
        public void setPassedTestCases(int passedTestCases) { this.passedTestCases = passedTestCases; }

        public int getTotalTestCases() { return totalTestCases; }
        public void setTotalTestCases(int totalTestCases) { this.totalTestCases = totalTestCases; }

        public List<TestCaseResultDto> getTestCaseResults() { return testCaseResults; }
        public void setTestCaseResults(List<TestCaseResultDto> testCaseResults) { this.testCaseResults = testCaseResults; }

        public List<String> getLogs() { return logs; }
        public void setLogs(List<String> logs) { this.logs = logs; }
    }

    public JudgeResult evaluate(Problem problem, String language, String userCode, List<TestCase> testCases) {
        if (problem != null && problem.getTrack() != null) {
            LabTrackPlugin plugin = trackPlugins.get(problem.getTrack());
            if (plugin != null) {
                return plugin.evaluate(problem, language, userCode, testCases);
            }
            if (problem.getTrack() == TrackType.SYS_DESIGN) {
                return systemDesignLldJudge.evaluate(problem, language, userCode, testCases);
            }
            if (problem.getTrack() == TrackType.SYSTEMS) {
                return systemsConcurrencyJudge.evaluate(problem, language, userCode, testCases);
            }
            if (problem.getTrack() == TrackType.DATABASE) {
                return databaseStorageJudge.evaluate(problem, language, userCode, testCases);
            }
            if (problem.getTrack() == TrackType.SDK) {
                return sdkEngineeringJudge.evaluate(problem, language, userCode, testCases);
            }
        }
        return algorithmExecutionJudge.evaluate(problem, language, userCode, testCases);
    }
}
