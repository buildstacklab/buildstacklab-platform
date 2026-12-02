package com.leetcode.problem.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.UserProblemTag;
import com.leetcode.problem.repository.UserProblemTagRepository;
import com.leetcode.problem.security.SecurityUtils;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Persists per-user problem tags (such as REVISIT) in the SQL database
 * and mirrors snapshots to Backblaze B2 cloud storage for multi-device durability.
 */
@Service
@Transactional
public class UserProblemTagService {

    public static final String TAG_REVISIT = "REVISIT";
    private static final Logger log = LoggerFactory.getLogger(UserProblemTagService.class);

    private final UserProblemTagRepository tagRepository;
    private final CloudStorageService cloudStorageService;
    private final ObjectMapper objectMapper;
    // Prevents deliberate untag-all from re-hydrating stale B2 snapshots
    private final Set<String> cloudCheckedUsers = ConcurrentHashMap.newKeySet();

    public UserProblemTagService(
            UserProblemTagRepository tagRepository,
            CloudStorageService cloudStorageService,
            ObjectMapper objectMapper) {
        this.tagRepository = tagRepository;
        this.cloudStorageService = cloudStorageService;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void syncExistingTagsToCloud() {
        if (cloudStorageService == null || !cloudStorageService.isConfigured()) {
            return;
        }
        CompletableFuture.runAsync(() -> {
            try {
                List<UserProblemTag> all = tagRepository.findAll();
                Map<String, List<String>> byUser = all.stream()
                        .filter(t -> TAG_REVISIT.equals(t.getTag()))
                        .collect(Collectors.groupingBy(
                                UserProblemTag::getUserId,
                                Collectors.mapping(UserProblemTag::getProblemId, Collectors.toList())
                        ));
                for (Map.Entry<String, List<String>> entry : byUser.entrySet()) {
                    uploadRevisitSnapshot(entry.getKey(), entry.getValue());
                }
                if (!byUser.isEmpty()) {
                    log.info("UserProblemTagService: Synced REVISIT tag snapshots for {} users to B2 cloud", byUser.size());
                }
            } catch (Exception e) {
                log.warn("UserProblemTagService: Background B2 sync error: {}", e.getMessage());
            }
        });
    }

    public List<String> getRevisitProblemIds() {
        String userId = SecurityUtils.getCurrentUserId();
        List<String> ids = tagRepository.findByUserIdAndTagOrderByCreatedAtDesc(userId, TAG_REVISIT)
                .stream()
                .map(UserProblemTag::getProblemId)
                .collect(Collectors.toList());

        if (!ids.isEmpty() || !cloudCheckedUsers.add(userId)) {
            return ids;
        }

        // One-time cloud disaster recovery per boot when DB has no rows yet for this user
        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            try {
                byte[] bytes = cloudStorageService.downloadFile(cloudKeyForUser(userId));
                if (bytes != null && bytes.length > 0) {
                    List<String> restored = objectMapper.readValue(bytes, new TypeReference<List<String>>() {});
                    if (restored != null && !restored.isEmpty()) {
                        for (String problemId : restored) {
                            if (problemId != null && !problemId.isBlank()
                                    && tagRepository.findByUserIdAndProblemIdAndTag(userId, problemId, TAG_REVISIT).isEmpty()) {
                                tagRepository.save(new UserProblemTag(
                                        "tag_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                                        userId,
                                        problemId,
                                        TAG_REVISIT,
                                        Instant.now()
                                ));
                            }
                        }
                        log.info("UserProblemTagService: Restored {} REVISIT tags for user {} from B2 cloud", restored.size(), userId);
                        return restored;
                    }
                }
            } catch (Exception e) {
                log.warn("UserProblemTagService: Failed checking B2 cloud backup for user {}: {}", userId, e.getMessage());
            }
        }

        return ids;
    }

    public Map<String, Object> setRevisit(String problemId, boolean revisit) {
        String userId = SecurityUtils.getCurrentUserId();
        cloudCheckedUsers.add(userId);
        if (revisit) {
            if (tagRepository.findByUserIdAndProblemIdAndTag(userId, problemId, TAG_REVISIT).isEmpty()) {
                try {
                    tagRepository.saveAndFlush(new UserProblemTag(
                            "tag_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                            userId,
                            problemId,
                            TAG_REVISIT,
                            Instant.now()
                    ));
                } catch (DataIntegrityViolationException ignored) {
                    // Concurrent tag request already persisted the row
                }
            }
        } else {
            tagRepository.deleteByUserIdAndProblemIdAndTag(userId, problemId, TAG_REVISIT);
        }

        List<String> updatedIds = tagRepository.findByUserIdAndTagOrderByCreatedAtDesc(userId, TAG_REVISIT)
                .stream()
                .map(UserProblemTag::getProblemId)
                .collect(Collectors.toList());

        mirrorSnapshotAsync(userId, updatedIds);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("problemId", problemId);
        result.put("revisit", revisit);
        result.put("revisitProblemIds", updatedIds);
        return result;
    }

    public Map<String, Object> toggleRevisit(String problemId) {
        String userId = SecurityUtils.getCurrentUserId();
        boolean currentlyTagged = tagRepository.findByUserIdAndProblemIdAndTag(userId, problemId, TAG_REVISIT).isPresent();
        return setRevisit(problemId, !currentlyTagged);
    }

    public Set<String> getRevisitIdSet() {
        return Set.copyOf(getRevisitProblemIds());
    }

    private String cloudKeyForUser(String userId) {
        return "user_tags/" + userId + "/revisit.json";
    }

    private void mirrorSnapshotAsync(String userId, List<String> problemIds) {
        if (cloudStorageService == null || !cloudStorageService.isConfigured()) {
            return;
        }
        final List<String> snapshot = List.copyOf(problemIds);
        CompletableFuture.runAsync(() -> uploadRevisitSnapshot(userId, snapshot));
    }

    private void uploadRevisitSnapshot(String userId, List<String> problemIds) {
        try {
            byte[] jsonBytes = objectMapper.writeValueAsString(problemIds).getBytes(StandardCharsets.UTF_8);
            cloudStorageService.uploadFile(cloudKeyForUser(userId), jsonBytes, "application/json");
        } catch (Exception e) {
            log.warn("UserProblemTagService: Failed mirroring REVISIT snapshot to B2 cloud for user {}: {}", userId, e.getMessage());
        }
    }
}
