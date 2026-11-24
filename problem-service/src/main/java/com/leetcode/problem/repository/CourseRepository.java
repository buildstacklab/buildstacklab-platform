package com.leetcode.problem.repository;

import com.leetcode.problem.model.Course;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CourseRepository extends JpaRepository<Course, String> {
    List<Course> findAllByOrderByCreatedAtDesc();
    List<Course> findByUserIdOrderByCreatedAtDesc(String userId);
    List<Course> findByUserIdOrUserIdIsNullOrderByCreatedAtDesc(String userId);
    Optional<Course> findByIdAndUserId(String id, String userId);
}
