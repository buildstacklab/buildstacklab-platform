package com.leetcode.problem.repository;

import com.leetcode.problem.model.Course;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CourseRepository extends JpaRepository<Course, String> {

    String VISIBLE_COURSE_WHERE =
            "(:includeAll = true OR c.userId IS NULL OR (:hasUser = true AND c.userId = :userId)) " +
            "AND (:hasQuery = false " +
            "OR LOWER(c.title) LIKE :pattern ESCAPE '!' " +
            "OR LOWER(COALESCE(c.platform, '')) LIKE :pattern ESCAPE '!' " +
            "OR EXISTS (SELECT 1 FROM CourseDocument doc WHERE doc.courseId = c.id AND LOWER(doc.title) LIKE :pattern ESCAPE '!'))";

    List<Course> findAllByOrderByCreatedAtDesc();
    List<Course> findByUserIdOrderByCreatedAtDesc(String userId);
    List<Course> findByUserIdOrUserIdIsNullOrderByCreatedAtDesc(String userId);
    Optional<Course> findByIdAndUserId(String id, String userId);

    @Query(
            value = "SELECT c FROM Course c WHERE " + VISIBLE_COURSE_WHERE + " ORDER BY c.createdAt DESC, c.id ASC",
            countQuery = "SELECT COUNT(c.id) FROM Course c WHERE " + VISIBLE_COURSE_WHERE
    )
    Page<Course> findVisiblePage(
            @Param("includeAll") boolean includeAll,
            @Param("hasUser") boolean hasUser,
            @Param("userId") String userId,
            @Param("hasQuery") boolean hasQuery,
            @Param("pattern") String pattern,
            Pageable pageable);

    @Query("SELECT COUNT(d.id) FROM CourseDocument d WHERE EXISTS (" +
            "SELECT 1 FROM Course c WHERE c.id = d.courseId AND " + VISIBLE_COURSE_WHERE + ")")
    long countVisibleDocuments(
            @Param("includeAll") boolean includeAll,
            @Param("hasUser") boolean hasUser,
            @Param("userId") String userId,
            @Param("hasQuery") boolean hasQuery,
            @Param("pattern") String pattern);

    @Query("SELECT d.courseId, COUNT(pid) FROM CourseDocument d JOIN d.problemIds pid WHERE EXISTS (" +
            "SELECT 1 FROM Course c WHERE c.id = d.courseId AND " + VISIBLE_COURSE_WHERE + ") GROUP BY d.courseId")
    List<Object[]> countVisibleDocProblemsGrouped(
            @Param("includeAll") boolean includeAll,
            @Param("hasUser") boolean hasUser,
            @Param("userId") String userId,
            @Param("hasQuery") boolean hasQuery,
            @Param("pattern") String pattern);

    @Query("SELECT p.courseId, COUNT(p.id) FROM Problem p WHERE EXISTS (" +
            "SELECT 1 FROM Course c WHERE c.id = p.courseId AND " + VISIBLE_COURSE_WHERE + ") GROUP BY p.courseId")
    List<Object[]> countVisibleDirectProblemsGrouped(
            @Param("includeAll") boolean includeAll,
            @Param("hasUser") boolean hasUser,
            @Param("userId") String userId,
            @Param("hasQuery") boolean hasQuery,
            @Param("pattern") String pattern);

    @Query("SELECT COUNT(DISTINCT s.problemId) FROM Submission s WHERE s.userId = :solvedUserId " +
            "AND s.status = com.leetcode.problem.model.SubmissionStatus.ACCEPTED AND (" +
            "EXISTS (SELECT 1 FROM Problem p WHERE p.id = s.problemId AND EXISTS (" +
            "SELECT 1 FROM Course c WHERE c.id = p.courseId AND " + VISIBLE_COURSE_WHERE + ")) " +
            "OR EXISTS (SELECT 1 FROM CourseDocument d JOIN d.problemIds pid WHERE pid = s.problemId AND EXISTS (" +
            "SELECT 1 FROM Course c WHERE c.id = d.courseId AND " + VISIBLE_COURSE_WHERE + ")))")
    long countVisibleSolvedProblems(
            @Param("includeAll") boolean includeAll,
            @Param("hasUser") boolean hasUser,
            @Param("userId") String userId,
            @Param("hasQuery") boolean hasQuery,
            @Param("pattern") String pattern,
            @Param("solvedUserId") String solvedUserId);
}
