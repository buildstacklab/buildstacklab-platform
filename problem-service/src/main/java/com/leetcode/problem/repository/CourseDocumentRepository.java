package com.leetcode.problem.repository;

import com.leetcode.problem.model.CourseDocument;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CourseDocumentRepository extends JpaRepository<CourseDocument, String> {
    List<CourseDocument> findByCourseIdOrderByUploadedAtDesc(String courseId);
    void deleteByCourseId(String courseId);
}
