package com.leetcode.problem.service;

import com.leetcode.problem.dto.SubmissionResponse;
import com.leetcode.problem.dto.SubmitCodeRequest;
import com.leetcode.problem.dto.TestCaseResultDto;
import com.leetcode.problem.dto.UserStatsDto;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.Submission;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.repository.SubmissionRepository;
import com.leetcode.problem.security.ResourceAccessPolicy;
import com.leetcode.problem.security.SecurityUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;

@Service
@Transactional
public class SubmissionService {
    private final SubmissionRepository submissionRepository;
    private final ProblemService problemService;
    private final TestCaseService testCaseService;
    private final CodeExecutionJudge codeExecutionJudge;
    private final EphemeralTestCaseGenerator ephemeralTestCaseGenerator;
    private final ResourceAccessPolicy accessPolicy;

    public SubmissionService(SubmissionRepository submissionRepository,
                             ProblemService problemService,
                             TestCaseService testCaseService,
                             CodeExecutionJudge codeExecutionJudge,
                             EphemeralTestCaseGenerator ephemeralTestCaseGenerator,
                             ResourceAccessPolicy accessPolicy) {
        this.submissionRepository = submissionRepository;
        this.problemService = problemService;
        this.testCaseService = testCaseService;
        this.codeExecutionJudge = codeExecutionJudge;
        this.ephemeralTestCaseGenerator = ephemeralTestCaseGenerator;
        this.accessPolicy = accessPolicy;
    }

    public SubmissionResponse submitCode(SubmitCodeRequest request) {
        // 1. Read Problem Description & Metadata
        Problem problem = problemService.getProblemById(request.getProblemId());

        // 2. Read base sample test cases attached to this Problem ID
        List<TestCase> sampleCases = testCaseService.getTestCasesByProblemId(problem.getId());

        // 3. Synthesize in-memory 100-testcase stress suite deterministically on-the-fly
        List<TestCase> evaluationSuite = ephemeralTestCaseGenerator.generateSuite(problem, sampleCases, 100);
        if (evaluationSuite.isEmpty()) {
            throw new IllegalStateException("No test cases available for problem " + problem.getId());
        }

        // 4. Real Code Execution and Validation against Full Ephemeral Test Suite
        CodeExecutionJudge.JudgeResult judgeResult = codeExecutionJudge.evaluate(
                problem,
                request.getLanguage(),
                request.getCode(),
                evaluationSuite
        );

        // 5. Create and persist Submission record to keep track of performance
        Submission submission = new Submission();
        submission.setId("sub_" + System.currentTimeMillis() + "_" + (int)(Math.random() * 1000));
        submission.setProblemId(problem.getId());

        String effectiveUserId = accessPolicy.resolveScopedUserId(request.getUserId());
        submission.setUserId(effectiveUserId);

        submission.setLanguage(request.getLanguage());
        submission.setCode(request.getCode());
        submission.setStatus(judgeResult.getStatus());
        submission.setRuntimeMs(judgeResult.getRuntimeMs());
        submission.setMemoryMb(judgeResult.getMemoryMb());
        submission.setPassedTestCases(judgeResult.getPassedTestCases());
        submission.setTotalTestCases(evaluationSuite.size());
        submission.setSubmittedAt(Instant.now());
        submission.setCompileError(judgeResult.getCompileError());

        // Capture single failing test case details if submission didn't pass (LeetCode model)
        if (judgeResult.getStatus() != SubmissionStatus.ACCEPTED && !judgeResult.getTestCaseResults().isEmpty()) {
            judgeResult.getTestCaseResults().stream()
                    .filter(r -> !r.isPassed())
                    .findFirst()
                    .ifPresent(failed -> {
                        submission.setFailedTestCaseInput(failed.getInput());
                        submission.setFailedTestCaseOutput(failed.getActualOutput());
                        submission.setFailedTestCaseExpected(failed.getExpectedOutput());
                    });
        }

        submission.getExecutionLogs().add("Evaluated " + evaluationSuite.size() + " testcases for " + problem.getTitle() + " -> " + judgeResult.getStatus());
        if (!judgeResult.getLogs().isEmpty()) {
            submission.getExecutionLogs().addAll(judgeResult.getLogs());
        }

        Submission saved = submissionRepository.save(submission);

        // 6. Build DTO Response
        SubmissionResponse response = new SubmissionResponse();
        response.setSubmissionId(saved.getId());
        response.setProblemId(problem.getId());
        response.setLanguage(saved.getLanguage());
        response.setStatus(saved.getStatus());
        response.setRuntimeMs(saved.getRuntimeMs());
        response.setMemoryMb(saved.getMemoryMb());
        response.setBeatsRuntimePercentile(0.0);
        response.setBeatsMemoryPercentile(0.0);
        response.setPassedTestCases(saved.getPassedTestCases());
        response.setTotalTestCases(saved.getTotalTestCases());
        response.setSubmittedAt(saved.getSubmittedAt());
        response.setTestCaseResults(judgeResult.getTestCaseResults());
        response.setCompileError(judgeResult.getCompileError());
        response.setFailedTestCaseInput(saved.getFailedTestCaseInput());
        response.setFailedTestCaseOutput(saved.getFailedTestCaseOutput());
        response.setFailedTestCaseExpected(saved.getFailedTestCaseExpected());
        response.setLogs(judgeResult.getLogs());

        return response;
    }

    @Transactional(readOnly = true)
    public Submission getSubmissionById(String id) {
        Submission submission = submissionRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Submission not found with id: " + id));
        accessPolicy.requireOwnerOrAdmin(submission.getUserId());
        return submission;
    }

    @Transactional(readOnly = true)
    public List<Submission> getSubmissionsByProblemId(String problemId) {
        return getSubmissionsByProblemId(problemId, null);
    }

    @Transactional(readOnly = true)
    public List<Submission> getSubmissionsByProblemId(String problemId, String userId) {
        String effectiveUserId = accessPolicy.resolveScopedUserId(userId);
        if (effectiveUserId != null && !effectiveUserId.equalsIgnoreCase("guest_user")) {
            return submissionRepository.findByProblemIdAndUserIdOrderBySubmittedAtDesc(problemId, effectiveUserId);
        }
        return submissionRepository.findByProblemIdOrderBySubmittedAtDesc(problemId);
    }

    @Transactional(readOnly = true)
    public List<Submission> getAllSubmissions() {
        if (SecurityUtils.isAdmin() || !SecurityUtils.isAuthenticated()) {
            return submissionRepository.findAllByOrderBySubmittedAtDesc();
        }
        return submissionRepository.findByUserIdOrderBySubmittedAtDesc(SecurityUtils.requireCurrentUserId());
    }

    @Transactional(readOnly = true)
    public UserStatsDto getUserStats(String userId) {
        String effectiveUserId = accessPolicy.resolveScopedUserId(userId);

        List<Submission> userSubmissions = submissionRepository.findByUserIdOrderBySubmittedAtDesc(effectiveUserId);
        List<Problem> allProblems = problemService.getAllProblems(null, null, null);

        Set<String> solvedIds = new HashSet<>();
        Set<String> attemptedIds = new HashSet<>();

        int acceptedCount = 0;
        for (Submission sub : userSubmissions) {
            if (sub.getStatus() == SubmissionStatus.ACCEPTED) {
                solvedIds.add(sub.getProblemId());
                acceptedCount++;
            } else {
                attemptedIds.add(sub.getProblemId());
            }
        }
        // Attempted should only contain problems that have NOT been solved yet
        attemptedIds.removeAll(solvedIds);

        int easySolved = 0, totalEasy = 0;
        int mediumSolved = 0, totalMedium = 0;
        int hardSolved = 0, totalHard = 0;
        int superHardSolved = 0, totalSuperHard = 0;

        for (Problem p : allProblems) {
            Difficulty diff = p.getDifficulty();
            boolean isSolved = solvedIds.contains(p.getId());

            if (diff == Difficulty.EASY) {
                totalEasy++;
                if (isSolved) easySolved++;
            } else if (diff == Difficulty.MEDIUM) {
                totalMedium++;
                if (isSolved) mediumSolved++;
            } else if (diff == Difficulty.HARD) {
                totalHard++;
                if (isSolved) hardSolved++;
            } else if (diff == Difficulty.SUPER_HARD) {
                totalSuperHard++;
                if (isSolved) superHardSolved++;
            }
        }

        UserStatsDto dto = new UserStatsDto();
        dto.setUserId(effectiveUserId);
        dto.setTotalProblems(allProblems.size());
        dto.setSolvedCount(solvedIds.size());
        dto.setEasySolved(easySolved);
        dto.setTotalEasy(totalEasy);
        dto.setMediumSolved(mediumSolved);
        dto.setTotalMedium(totalMedium);
        dto.setHardSolved(hardSolved);
        dto.setTotalHard(totalHard);
        dto.setSuperHardSolved(superHardSolved);
        dto.setTotalSuperHard(totalSuperHard);
        dto.setSolvedProblemIds(solvedIds);
        dto.setAttemptedProblemIds(attemptedIds);
        dto.setTotalSubmissions(userSubmissions.size());
        dto.setAcceptedSubmissions(acceptedCount);

        if (!userSubmissions.isEmpty()) {
            double rate = (acceptedCount * 100.0) / userSubmissions.size();
            dto.setOverallAcceptanceRate(Math.round(rate * 10.0) / 10.0);
        } else {
            dto.setOverallAcceptanceRate(0.0);
        }

        return dto;
    }
}
