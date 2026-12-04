package com.leetcode.problem.repository;

import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TrackType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface ProblemRepository extends JpaRepository<Problem, String> {
    Optional<Problem> findBySlug(String slug);
    List<Problem> findByCourseId(String courseId);
    List<Problem> findByDocumentId(String documentId);
    List<Problem> findByTrack(TrackType track);
    List<Problem> findByCourseIdAndTrack(String courseId, TrackType track);

    @Query("select p.courseId, count(p) from Problem p where p.courseId in :courseIds group by p.courseId")
    List<Object[]> countProblemsByCourseIds(@Param("courseIds") Collection<String> courseIds);
}
