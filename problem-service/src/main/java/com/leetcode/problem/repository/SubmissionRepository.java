package com.leetcode.problem.repository;

import com.leetcode.problem.model.Submission;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface SubmissionRepository extends JpaRepository<Submission, String> {
    List<Submission> findByProblemIdOrderBySubmittedAtDesc(String problemId);
    List<Submission> findByProblemIdAndUserIdOrderBySubmittedAtDesc(String problemId, String userId);
    List<Submission> findAllByOrderBySubmittedAtDesc();
    List<Submission> findByUserIdOrderBySubmittedAtDesc(String userId);
    void deleteByProblemId(String problemId);

    @Query("SELECT DISTINCT p.courseId, p.id FROM Problem p WHERE p.courseId IN :courseIds " +
            "AND p.id IN (SELECT s.problemId FROM Submission s WHERE s.userId = :userId " +
            "AND s.status = com.leetcode.problem.model.SubmissionStatus.ACCEPTED)")
    List<Object[]> findSolvedProblemIdsByCourseFromProblems(
            @Param("courseIds") Collection<String> courseIds,
            @Param("userId") String userId);

    @Query("SELECT DISTINCT d.courseId, pid FROM CourseDocument d JOIN d.problemIds pid WHERE d.courseId IN :courseIds " +
            "AND pid IN (SELECT s.problemId FROM Submission s WHERE s.userId = :userId " +
            "AND s.status = com.leetcode.problem.model.SubmissionStatus.ACCEPTED)")
    List<Object[]> findSolvedProblemIdsByCourseFromDocuments(
            @Param("courseIds") Collection<String> courseIds,
            @Param("userId") String userId);
}
