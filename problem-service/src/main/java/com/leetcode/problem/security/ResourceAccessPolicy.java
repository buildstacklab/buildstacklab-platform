package com.leetcode.problem.security;

import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.CourseDocument;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.ProblemIllustration;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemIllustrationRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.util.NoSuchElementException;

/**
 * Centralized RBAC and per-resource ownership policy enforced uniformly across controllers and services.
 */
@Component("accessPolicy")
public class ResourceAccessPolicy {

    private final CourseRepository courseRepository;
    private final CourseDocumentRepository courseDocumentRepository;
    private final ProblemRepository problemRepository;
    private final TestCaseRepository testCaseRepository;
    private ProblemIllustrationRepository illustrationRepository;

    public ResourceAccessPolicy(
            CourseRepository courseRepository,
            CourseDocumentRepository courseDocumentRepository,
            ProblemRepository problemRepository,
            TestCaseRepository testCaseRepository) {
        this.courseRepository = courseRepository;
        this.courseDocumentRepository = courseDocumentRepository;
        this.problemRepository = problemRepository;
        this.testCaseRepository = testCaseRepository;
    }

    @Autowired(required = false)
    public void setIllustrationRepository(ProblemIllustrationRepository illustrationRepository) {
        this.illustrationRepository = illustrationRepository;
    }

    public boolean canReadCourse(String courseId) {
        if (courseId == null || courseId.isBlank()) {
            return false;
        }
        Course course = findCourseOrThrow(courseId);
        return canReadCourseEntity(course);
    }

    public boolean canWriteCourse(String courseId) {
        if (courseId == null || courseId.isBlank()) {
            return SecurityUtils.isInstructorOrAdmin();
        }
        Course course = findCourseOrThrow(courseId);
        return canWriteCourseEntity(course);
    }

    public boolean canCreateProblemInCourse(String courseId) {
        if (courseId == null || courseId.isBlank()) {
            return SecurityUtils.isInstructorOrAdmin();
        }
        return canWriteCourse(courseId);
    }

    public boolean canReadProblem(String problemId) {
        if (problemId == null || problemId.isBlank()) {
            return false;
        }
        Problem problem = findProblemOrThrow(problemId);
        if (problem.getCourseId() == null || problem.getCourseId().isBlank()) {
            return true;
        }
        return canReadCourse(problem.getCourseId());
    }

    public boolean canManageProblem(String problemId) {
        if (problemId == null || problemId.isBlank()) {
            return false;
        }
        if (SecurityUtils.isAdmin()) {
            return true;
        }
        Problem problem = findProblemOrThrow(problemId);
        if (problem.getCourseId() == null || problem.getCourseId().isBlank()) {
            return SecurityUtils.isInstructorOrAdmin();
        }
        return canWriteCourse(problem.getCourseId());
    }

    public boolean canReadTestCase(String testCaseId) {
        TestCase tc = findTestCaseOrThrow(testCaseId);
        return canReadProblem(tc.getProblemId());
    }

    public boolean canManageTestCase(String testCaseId) {
        TestCase tc = findTestCaseOrThrow(testCaseId);
        return canManageProblem(tc.getProblemId());
    }

    public boolean canReadDocument(String courseId, String docId) {
        if ((courseId == null || courseId.isBlank()) && docId != null && docId.startsWith("ill_")
                && illustrationRepository != null) {
            ProblemIllustration ill = illustrationRepository.findById(docId)
                    .orElseThrow(() -> new NoSuchElementException("Illustration not found with id: " + docId));
            return canReadProblem(ill.getProblemId());
        }
        CourseDocument doc = findDocOrThrow(docId);
        verifyCourseMatch(courseId, doc);
        return canReadCourse(doc.getCourseId());
    }

    public boolean canManageDocument(String courseId, String docId) {
        CourseDocument doc = findDocOrThrow(docId);
        verifyCourseMatch(courseId, doc);
        return canWriteCourse(doc.getCourseId());
    }

    public void requireCanReadCourse(Course course) {
        if (SecurityUtils.isAuthenticated() && !canReadCourseEntity(course)) {
            throw new AccessDeniedException("You do not have access to this course");
        }
    }

    public void requireCanWriteCourse(Course course) {
        if (SecurityUtils.isAuthenticated() && !canWriteCourseEntity(course)) {
            throw new AccessDeniedException("You do not have permission to modify this course");
        }
    }

    public void requireCanReadProblem(Problem problem) {
        if (!SecurityUtils.isAuthenticated() || problem == null) {
            return;
        }
        if (problem.getCourseId() != null && !problem.getCourseId().isBlank()) {
            Course course = courseRepository.findById(problem.getCourseId()).orElse(null);
            if (course == null || !canReadCourseEntity(course)) {
                throw new AccessDeniedException("You do not have access to this problem");
            }
        }
    }

    public void requireCanManageProblem(Problem problem) {
        if (!SecurityUtils.isAuthenticated() || problem == null) {
            return;
        }
        if (SecurityUtils.isAdmin()) {
            return;
        }
        if (problem.getCourseId() != null && !problem.getCourseId().isBlank()) {
            Course course = courseRepository.findById(problem.getCourseId()).orElse(null);
            if (course == null || !canWriteCourseEntity(course)) {
                throw new AccessDeniedException("You do not have permission to modify this problem");
            }
            return;
        }
        if (!SecurityUtils.isInstructorOrAdmin()) {
            throw new AccessDeniedException("Instructor or Admin role is required to modify shared catalog problems");
        }
    }

    public void requireOwnerOrAdmin(String ownerUserId) {
        if (!SecurityUtils.isAuthenticated()) {
            return;
        }
        if (SecurityUtils.isAdmin()) {
            return;
        }
        String currentUserId = SecurityUtils.requireCurrentUserId();
        if (ownerUserId == null || !ownerUserId.equals(currentUserId)) {
            throw new AccessDeniedException("You do not own this resource");
        }
    }

    public String resolveScopedUserId(String requestedUserId) {
        if (!SecurityUtils.isAuthenticated()) {
            return (requestedUserId != null && !requestedUserId.isBlank()) ? requestedUserId.trim() : "guest_user";
        }
        String currentUserId = SecurityUtils.requireCurrentUserId();
        if (requestedUserId == null || requestedUserId.isBlank() || "guest_user".equalsIgnoreCase(requestedUserId.trim())) {
            return currentUserId;
        }
        String trimmed = requestedUserId.trim();
        if (!trimmed.equals(currentUserId) && !SecurityUtils.isAdmin()) {
            throw new AccessDeniedException("Cannot access another user's records");
        }
        return trimmed;
    }

    private boolean canReadCourseEntity(Course course) {
        if (SecurityUtils.isAdmin()) {
            return true;
        }
        if (course.getUserId() == null || course.getUserId().isBlank()) {
            return true;
        }
        return course.getUserId().equals(SecurityUtils.getCurrentUserId());
    }

    private boolean canWriteCourseEntity(Course course) {
        if (SecurityUtils.isAdmin()) {
            return true;
        }
        if (course.getUserId() == null || course.getUserId().isBlank()) {
            return SecurityUtils.isInstructorOrAdmin();
        }
        return course.getUserId().equals(SecurityUtils.getCurrentUserId());
    }

    private Course findCourseOrThrow(String courseId) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new NoSuchElementException("Course not found with id: " + courseId));
        if (SecurityUtils.isAuthenticated()
                && !SecurityUtils.isAdmin()
                && course.getUserId() != null
                && !course.getUserId().isBlank()
                && !course.getUserId().equals(SecurityUtils.getCurrentUserId())) {
            // Hide private cross-tenant course existence (anti-enumeration 404).
            throw new NoSuchElementException("Course not found with id: " + courseId);
        }
        return course;
    }

    private Problem findProblemOrThrow(String problemId) {
        return problemRepository.findById(problemId)
                .orElseThrow(() -> new NoSuchElementException("Problem not found with id: " + problemId));
    }

    private TestCase findTestCaseOrThrow(String testCaseId) {
        return testCaseRepository.findById(testCaseId)
                .orElseThrow(() -> new NoSuchElementException("TestCase not found with id: " + testCaseId));
    }

    private CourseDocument findDocOrThrow(String docId) {
        return courseDocumentRepository.findById(docId)
                .orElseThrow(() -> new NoSuchElementException("Document not found with id: " + docId));
    }

    private static void verifyCourseMatch(String courseId, CourseDocument doc) {
        if (courseId != null && !courseId.isBlank() && !courseId.equals(doc.getCourseId())) {
            throw new NoSuchElementException("Document not found in course: " + courseId);
        }
    }
}
