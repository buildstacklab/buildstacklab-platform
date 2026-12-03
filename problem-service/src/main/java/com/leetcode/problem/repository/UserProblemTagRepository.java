package com.leetcode.problem.repository;

import com.leetcode.problem.model.UserProblemTag;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserProblemTagRepository extends JpaRepository<UserProblemTag, String> {
    List<UserProblemTag> findByUserIdOrderByCreatedAtDesc(String userId);
    List<UserProblemTag> findByUserIdAndTagOrderByCreatedAtDesc(String userId, String tag);
    List<UserProblemTag> findByUserIdAndProblemIdOrderByCreatedAtAsc(String userId, String problemId);
    Optional<UserProblemTag> findByUserIdAndProblemIdAndTag(String userId, String problemId, String tag);
    Optional<UserProblemTag> findByUserIdAndProblemIdAndTagIgnoreCase(String userId, String problemId, String tag);
    void deleteByUserIdAndProblemIdAndTag(String userId, String problemId, String tag);
    void deleteByUserIdAndProblemIdAndTagIgnoreCase(String userId, String problemId, String tag);
    void deleteByUserIdAndTagIgnoreCase(String userId, String tag);
    void deleteByProblemId(String problemId);
}
