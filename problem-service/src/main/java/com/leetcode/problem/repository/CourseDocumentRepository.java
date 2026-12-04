package com.leetcode.problem.repository;

import com.leetcode.problem.model.CourseDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface CourseDocumentRepository extends JpaRepository<CourseDocument, String> {
    List<CourseDocument> findByCourseIdOrderByUploadedAtDesc(String courseId);
    void deleteByCourseId(String courseId);

    @Query("select d.courseId, count(d) from CourseDocument d where d.courseId in :courseIds group by d.courseId")
    List<Object[]> countDocumentsByCourseIds(@Param("courseIds") Collection<String> courseIds);

    @Query("select d.courseId, count(p) from CourseDocument d join d.problemIds p where d.courseId in :courseIds group by d.courseId")
    List<Object[]> countDocProblemIdsByCourseIds(@Param("courseIds") Collection<String> courseIds);
}
