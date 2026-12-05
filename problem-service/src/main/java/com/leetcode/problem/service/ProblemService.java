package com.leetcode.problem.service;

import com.leetcode.problem.dto.GameIntuitionDto;
import com.leetcode.problem.dto.RunCodeRequest;
import com.leetcode.problem.dto.RunCodeResponse;
import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.Submission;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.CodeDraftRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.SubmissionRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import com.leetcode.problem.repository.UserProblemTagRepository;
import com.leetcode.problem.security.SecurityUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
@Transactional
public class ProblemService {
    private final ProblemRepository problemRepository;
    private final TestCaseRepository testCaseRepository;
    private final SubmissionRepository submissionRepository;
    private final CodeExecutionJudge codeExecutionJudge;
    private final CourseRepository courseRepository;
    private final CodeDraftRepository codeDraftRepository;
    private final GameIntuitionService gameIntuitionService;
    private final UserProblemTagRepository userProblemTagRepository;

    public ProblemService(ProblemRepository problemRepository,
                          TestCaseRepository testCaseRepository,
                          SubmissionRepository submissionRepository,
                          CodeExecutionJudge codeExecutionJudge,
                          CourseRepository courseRepository,
                          CodeDraftRepository codeDraftRepository,
                          GameIntuitionService gameIntuitionService,
                          UserProblemTagRepository userProblemTagRepository) {
        this.problemRepository = problemRepository;
        this.testCaseRepository = testCaseRepository;
        this.submissionRepository = submissionRepository;
        this.codeExecutionJudge = codeExecutionJudge;
        this.courseRepository = courseRepository;
        this.codeDraftRepository = codeDraftRepository;
        this.gameIntuitionService = gameIntuitionService;
        this.userProblemTagRepository = userProblemTagRepository;
    }

    @Transactional(readOnly = true)
    public List<Problem> getAllProblems() {
        return getAllProblems(null, null, null, null, null);
    }

    @Transactional(readOnly = true)
    public List<Problem> getAllProblems(String difficulty, String tag, String search) {
        return getAllProblems(difficulty, tag, search, null, null);
    }

    @Transactional(readOnly = true)
    public List<Problem> getAllProblems(String difficulty, String tag, String search, String track, String courseId) {
        String currentUserId = SecurityUtils.getCurrentUserId();
        boolean isAuth = SecurityUtils.isAuthenticated();

        // If a specific courseId was passed, verify user access
        if (courseId != null && !courseId.isBlank()) {
            if (isAuth) {
                Optional<Course> courseOpt = courseRepository.findById(courseId);
                if (courseOpt.isPresent()) {
                    Course c = courseOpt.get();
                    if (c.getUserId() != null && !c.getUserId().equals(currentUserId)) {
                        return Collections.emptyList();
                    }
                } else {
                    return Collections.emptyList();
                }
            }
        }

        List<Problem> list;
        if (courseId != null && !courseId.isBlank() && track != null && !track.isBlank()) {
            TrackType trackType = parseTrack(track);
            list = problemRepository.findByCourseIdAndTrack(courseId, trackType);
        } else if (courseId != null && !courseId.isBlank()) {
            list = problemRepository.findByCourseId(courseId);
        } else if (track != null && !track.isBlank()) {
            TrackType trackType = parseTrack(track);
            list = problemRepository.findByTrack(trackType);
        } else {
            list = problemRepository.findAll();
        }

        // Cross-account isolation:
        // Filter out any problems that belong to another user's course!
        final Set<String> allowedCourseIds;
        if (courseId != null && !courseId.isBlank()) {
            allowedCourseIds = Collections.singleton(courseId);
        } else if (isAuth) {
            List<Course> userCourses = courseRepository.findByUserIdOrUserIdIsNullOrderByCreatedAtDesc(currentUserId);
            allowedCourseIds = userCourses.stream().map(Course::getId).collect(Collectors.toSet());
        } else {
            List<Course> publicCourses = courseRepository.findByUserIdOrUserIdIsNullOrderByCreatedAtDesc(null);
            allowedCourseIds = publicCourses.stream().map(Course::getId).collect(Collectors.toSet());
        }

        List<Problem> result = list.stream()
                .filter(p -> {
                    // Problem course ownership check:
                    if (p.getCourseId() != null && !p.getCourseId().isBlank()) {
                        if (!allowedCourseIds.contains(p.getCourseId())) {
                            return false;
                        }
                    } else if (courseId != null && !courseId.isBlank()) {
                        return false;
                    }

                    if (track != null && !track.isBlank()) {
                        TrackType trackType = parseTrack(track);
                        if (trackType == TrackType.ALGORITHMS) {
                            if (p.getTrack() != null && p.getTrack() != TrackType.ALGORITHMS) return false;
                        } else {
                            if (p.getTrack() != trackType) return false;
                        }
                    }
                    if (difficulty != null && !difficulty.isBlank()) {
                        if (p.getDifficulty() == null || !p.getDifficulty().name().equalsIgnoreCase(difficulty.trim())) {
                            return false;
                        }
                    }
                    if (tag != null && !tag.isBlank()) {
                        String queryTag = tag.trim().toLowerCase();
                        boolean hasTag = p.getTags() != null && p.getTags().stream().anyMatch(t -> t.toLowerCase().contains(queryTag));
                        if (!hasTag) return false;
                    }
                    if (search != null && !search.isBlank()) {
                        String q = search.trim().toLowerCase();
                        boolean matchTitle = p.getTitle() != null && p.getTitle().toLowerCase().contains(q);
                        boolean matchSlug = p.getSlug() != null && p.getSlug().toLowerCase().contains(q);
                        boolean matchDesc = p.getDescription() != null && p.getDescription().toLowerCase().contains(q);
                        if (!matchTitle && !matchSlug && !matchDesc) return false;
                    }
                    return true;
                })
                .sorted(Comparator.comparing(p -> {
                    try {
                        return Long.parseLong(p.getId());
                    } catch (Exception e) {
                        return Long.MAX_VALUE;
                    }
                }))
                .collect(Collectors.toList());

        result.forEach(this::enrichProblemWithStats);
        return result;
    }

    @Transactional(readOnly = true)
    public List<Problem> getProblemsByTrack(String track) {
        return getAllProblems(null, null, null, track, null);
    }

    @Transactional(readOnly = true)
    public List<Problem> getCourseProblems(String courseId, String track) {
        if (courseId == null || courseId.isBlank()) {
            return Collections.emptyList();
        }
        if (SecurityUtils.isAuthenticated()) {
            String currentUserId = SecurityUtils.getCurrentUserId();
            Optional<Course> courseOpt = courseRepository.findById(courseId);
            if (courseOpt.isPresent()) {
                Course c = courseOpt.get();
                if (c.getUserId() != null && !c.getUserId().equals(currentUserId)) {
                    return Collections.emptyList();
                }
            } else {
                return Collections.emptyList();
            }
        }
        List<Problem> list = problemRepository.findByCourseId(courseId);
        if (track != null && !track.isBlank()) {
            TrackType trackType = parseTrack(track);
            list = list.stream().filter(p -> {
                if (trackType == TrackType.ALGORITHMS) {
                    return p.getTrack() == null || p.getTrack() == TrackType.ALGORITHMS;
                }
                return p.getTrack() == trackType;
            }).collect(Collectors.toList());
        }
        list.forEach(this::enrichProblemWithStats);
        return list;
    }

    public static TrackType parseTrack(String trackStr) {
        return TrackType.fromString(trackStr);
    }

    @Transactional(readOnly = true)
    public Problem getProblemById(String id) {
        Problem problem = problemRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Problem not found with id: " + id));
        if (problem.getCourseId() != null && SecurityUtils.isAuthenticated()) {
            String currentUserId = SecurityUtils.getCurrentUserId();
            Optional<Course> courseOpt = courseRepository.findById(problem.getCourseId());
            if (courseOpt.isPresent()) {
                Course c = courseOpt.get();
                if (c.getUserId() != null && !c.getUserId().equals(currentUserId)) {
                    throw new NoSuchElementException("Problem not found with id: " + id);
                }
            }
        }
        enrichProblemWithStats(problem);
        return problem;
    }

    public void enrichProblemWithStats(Problem problem) {
        if (problem == null || problem.getId() == null) return;
        List<Submission> submissions = submissionRepository.findByProblemIdOrderBySubmittedAtDesc(problem.getId());
        int total = submissions.size();
        long accepted = submissions.stream()
                .filter(s -> s.getStatus() == SubmissionStatus.ACCEPTED)
                .count();
        problem.setTotalSubmissions(total);
        problem.setAcceptedSubmissions((int) accepted);
        if (total > 0) {
            double rate = (accepted * 100.0) / total;
            problem.setAcceptanceRate(Math.round(rate * 10.0) / 10.0);
        } else {
            problem.setAcceptanceRate(null);
        }

        if (problem.getGameIntuition() == null || problem.getGameIntuition().trim().isEmpty()) {
            try {
                String intuition = gameIntuitionService.getOrGenerateGameIntuition(problem);
                problem.setGameIntuition(intuition);
            } catch (Exception ignored) {
            }
        }
        if (CodeTemplateFormatter.needsFormatting(problem.getStarterTemplates())) {
            problem.setStarterTemplates(
                    CodeTemplateFormatter.normalizeMap(new LinkedHashMap<>(problem.getStarterTemplates()))
            );
        }
    }

    public GameIntuitionDto getGameIntuitionDto(String problemId) {
        Problem problem = getProblemById(problemId);
        return gameIntuitionService.resolveGameIntuitionDto(problem);
    }

    public String regenerateGameIntuition(String problemId) {
        Problem problem = problemRepository.findById(problemId)
                .orElseThrow(() -> new NoSuchElementException("Problem not found with id: " + problemId));
        return gameIntuitionService.regenerateAndSave(problem);
    }

    public GameIntuitionDto regenerateGameIntuitionDto(String problemId) {
        Problem problem = problemRepository.findById(problemId)
                .orElseThrow(() -> new NoSuchElementException("Problem not found with id: " + problemId));
        return gameIntuitionService.regenerateAndSaveDto(problem);
    }

    public Problem createProblem(Problem problem) {
        if (problem.getTitle() == null || problem.getTitle().isBlank()) {
            throw new IllegalArgumentException("Problem title cannot be empty");
        }
        if (problem.getDifficulty() == null) {
            problem.setDifficulty(Difficulty.EASY);
        }
        if (problem.getSlug() == null || problem.getSlug().isBlank()) {
            String cleaned = problem.getTitle().replaceAll("^\\d+[.\\s-]+", "");
            String slug = (cleaned.isBlank() ? problem.getTitle() : cleaned).toLowerCase().trim()
                    .replaceAll("[^a-z0-9]+", "-")
                    .replaceAll("^-|-$", "");
            problem.setSlug(slug.isEmpty() ? "problem-" + System.currentTimeMillis() : slug);
        }
        if (problem.getId() == null || problem.getId().isBlank()) {
            String uniqueId = "prob_" + System.currentTimeMillis() + "_" + (int)(Math.random() * 1000);
            problem.setId(uniqueId);
        }

        if (problem.getTrack() == null) {
            problem.setTrack(TrackType.ALGORITHMS);
        }
        if (problem.getStarterTemplates() == null || problem.getStarterTemplates().isEmpty()) {
            Map<String, String> defaultTemplates = new LinkedHashMap<>();
            defaultTemplates.put("Java", "class Solution {\n    public int computeResult() {\n        // Write your solution here\n        return 0;\n    }\n}");
            defaultTemplates.put("Python3", "class Solution:\n    def computeResult(self) -> int:\n        # Write your solution here\n        return 0");
            defaultTemplates.put("C++", "#include <vector>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    int computeResult() {\n        // Write your solution here\n        return 0;\n    }\n};");
            defaultTemplates.put("TypeScript", "function computeResult(): number {\n    // Write your solution here\n    return 0;\n};");
            defaultTemplates.put("JavaScript", "/**\n * @return {number}\n */\nvar computeResult = function() {\n    // Write your solution here\n    return 0;\n};");
            problem.setStarterTemplates(defaultTemplates);
        } else {
            problem.setStarterTemplates(
                    CodeTemplateFormatter.normalizeMap(new LinkedHashMap<>(problem.getStarterTemplates()))
            );
        }

        if (problem.getGameIntuition() == null || problem.getGameIntuition().isBlank()) {
            try {
                String intuition = gameIntuitionService.getOrGenerateGameIntuition(problem);
                problem.setGameIntuition(intuition);
            } catch (Exception ignored) {
            }
        }

        return problemRepository.save(problem);
    }

    public Problem updateProblem(String id, Problem updated) {
        Problem existing = getProblemById(id);
        if (updated.getTitle() != null && !updated.getTitle().isBlank()) {
            existing.setTitle(updated.getTitle());
        }
        if (updated.getSlug() != null && !updated.getSlug().isBlank()) {
            existing.setSlug(updated.getSlug());
        }
        if (updated.getDescription() != null) {
            existing.setDescription(updated.getDescription());
        }
        if (updated.getDifficulty() != null) {
            existing.setDifficulty(updated.getDifficulty());
        }
        if (updated.getConstraints() != null && !updated.getConstraints().isEmpty()) {
            existing.setConstraints(updated.getConstraints());
        }
        if (updated.getTags() != null && !updated.getTags().isEmpty()) {
            existing.setTags(updated.getTags());
        }
        if (updated.getStarterTemplates() != null && !updated.getStarterTemplates().isEmpty()) {
            existing.setStarterTemplates(
                    CodeTemplateFormatter.normalizeMap(new LinkedHashMap<>(updated.getStarterTemplates()))
            );
        }
        if (updated.getTrack() != null) {
            existing.setTrack(updated.getTrack());
        }
        if (updated.getCategory() != null) {
            existing.setCategory(updated.getCategory());
        }
        if (updated.getInvariants() != null && !updated.getInvariants().isEmpty()) {
            existing.setInvariants(updated.getInvariants());
        }
        if (updated.getTestHarnessCode() != null) {
            existing.setTestHarnessCode(updated.getTestHarnessCode());
        }
        return problemRepository.save(existing);
    }

    public void deleteProblem(String id) {
        Problem existing = getProblemById(id);
        testCaseRepository.deleteByProblemId(id);
        submissionRepository.deleteByProblemId(id);
        codeDraftRepository.deleteByProblemId(id);
        userProblemTagRepository.deleteByProblemId(id);
        problemRepository.delete(existing);
    }

    /**
     * Run Code (Ephemeral execution for fast debugging)
     * Evaluates ONLY sample test cases.
     * Does NOT save a record to the submissions table in the database.
     */
    @Transactional(readOnly = true)
    public RunCodeResponse runCode(String problemId, RunCodeRequest request) {
        Problem problem = getProblemById(problemId);

        // Fetch ONLY sample test cases (e.g. Case 1, 2, 3)
        List<TestCase> sampleCases = testCaseRepository.findByProblemIdAndIsSampleTrue(problemId);
        if (sampleCases.isEmpty()) {
            sampleCases = testCaseRepository.findByProblemId(problemId);
        }

        // Evaluate using real code judge
        CodeExecutionJudge.JudgeResult judgeResult = codeExecutionJudge.evaluate(
                problem,
                request.getLanguage(),
                request.getCode(),
                sampleCases
        );

        RunCodeResponse response = new RunCodeResponse(
                problem.getId(),
                request.getLanguage(),
                judgeResult.getStatus(),
                judgeResult.getRuntimeMs(),
                judgeResult.getPassedTestCases(),
                judgeResult.getTotalTestCases(),
                judgeResult.getTestCaseResults()
        );
        response.setCompileError(judgeResult.getCompileError());
        response.setLogs(judgeResult.getLogs());
        return response;
    }
}
