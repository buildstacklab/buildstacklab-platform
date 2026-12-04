package com.leetcode.problem.service;

import com.leetcode.problem.dto.CodeDraftDto;
import com.leetcode.problem.dto.CodeDraftRequest;
import com.leetcode.problem.model.CodeDraft;
import com.leetcode.problem.repository.CodeDraftRepository;
import com.leetcode.problem.security.SecurityUtils;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Comparator;
import java.util.Optional;
import java.util.UUID;

@Service
@Transactional
public class CodeDraftService {

    private final CodeDraftRepository codeDraftRepository;

    public CodeDraftService(CodeDraftRepository codeDraftRepository) {
        this.codeDraftRepository = codeDraftRepository;
    }

    private static CodeDraftDto toDto(CodeDraft d) {
        return new CodeDraftDto(d.getProblemId(), d.getLanguage(), d.getCode(), d.getUpdatedAt());
    }

    public CodeDraftDto saveDraft(String problemId, CodeDraftRequest request) {
        if (!SecurityUtils.isAuthenticated()) {
            return null;
        }
        String userId = SecurityUtils.getCurrentUserId();
        String language = request.getLanguage() != null && !request.getLanguage().isBlank()
                ? request.getLanguage().trim()
                : "Java";
        String code = request.getCode() != null ? request.getCode() : "";

        try {
            return upsertDraft(userId, problemId, language, code);
        } catch (DataIntegrityViolationException ex) {
            // Concurrent first-time save for the same (userId, problemId, language): retry as update
            return upsertDraft(userId, problemId, language, code);
        }
    }

    private CodeDraftDto upsertDraft(String userId, String problemId, String language, String code) {
        Optional<CodeDraft> existingOpt = codeDraftRepository.findByUserIdAndProblemIdAndLanguage(userId, problemId, language);
        CodeDraft draft;
        if (existingOpt.isPresent()) {
            draft = existingOpt.get();
            draft.setCode(code);
            draft.setUpdatedAt(Instant.now());
        } else {
            draft = new CodeDraft(
                    "draft_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                    userId,
                    problemId,
                    language,
                    code,
                    Instant.now()
            );
        }
        CodeDraft saved = codeDraftRepository.saveAndFlush(draft);
        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public Optional<CodeDraftDto> getDraft(String problemId, String language) {
        if (!SecurityUtils.isAuthenticated()) {
            return Optional.empty();
        }
        String userId = SecurityUtils.getCurrentUserId();
        if (language != null && !language.isBlank()) {
            return codeDraftRepository.findByUserIdAndProblemIdAndLanguage(userId, problemId, language.trim())
                    .map(CodeDraftService::toDto);
        }
        return codeDraftRepository.findByUserIdAndProblemId(userId, problemId).stream()
                .filter(d -> d.getCode() != null && !d.getCode().isBlank())
                .max(Comparator.comparing(CodeDraft::getUpdatedAt, Comparator.nullsFirst(Comparator.naturalOrder())))
                .map(CodeDraftService::toDto);
    }

    public void deleteDraft(String problemId, String language) {
        if (!SecurityUtils.isAuthenticated()) {
            return;
        }
        String userId = SecurityUtils.getCurrentUserId();
        String lang = language != null && !language.isBlank() ? language.trim() : "Java";
        codeDraftRepository.deleteByUserIdAndProblemIdAndLanguage(userId, problemId, lang);
    }
}
