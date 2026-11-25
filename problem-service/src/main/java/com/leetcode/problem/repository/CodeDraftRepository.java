package com.leetcode.problem.repository;

import com.leetcode.problem.model.CodeDraft;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CodeDraftRepository extends JpaRepository<CodeDraft, String> {
    Optional<CodeDraft> findByUserIdAndProblemIdAndLanguage(String userId, String problemId, String language);
    List<CodeDraft> findByUserIdAndProblemId(String userId, String problemId);
    void deleteByUserIdAndProblemIdAndLanguage(String userId, String problemId, String language);
    void deleteByProblemId(String problemId);
}
