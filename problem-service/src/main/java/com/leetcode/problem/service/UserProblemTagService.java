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
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Persists unlimited per-user system and custom problem tags (e.g. REVISIT, IMPORTANT, or any user label)
 * in the SQL database and mirrors snapshots to Backblaze B2 cloud storage for multi-device durability.
 */
@Service
@Transactional
public class UserProblemTagService {

    public static final String TAG_REVISIT = "REVISIT";
    public static final List<String> SYSTEM_TAGS = List.of("REVISIT", "IMPORTANT", "TRICKY", "INTERVIEW");
    private static final int MAX_TAG_LENGTH = 32;
    private static final Logger log = LoggerFactory.getLogger(UserProblemTagService.class);

    private final UserProblemTagRepository tagRepository;
    private final CloudStorageService cloudStorageService;
    private final ObjectMapper objectMapper;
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
                Map<String, List<UserProblemTag>> byUser = all.stream()
                        .collect(Collectors.groupingBy(UserProblemTag::getUserId));
                for (Map.Entry<String, List<UserProblemTag>> entry : byUser.entrySet()) {
                    uploadUserSnapshots(entry.getKey(), buildTagsByProblem(entry.getValue()));
                }
                if (!byUser.isEmpty()) {
                    log.info("UserProblemTagService: Synced tag snapshots for {} users to B2 cloud", byUser.size());
                }
            } catch (Exception e) {
                log.warn("UserProblemTagService: Background B2 sync error: {}", e.getMessage());
            }
        });
    }

    public static String normalizeTag(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("[\\r\\n\\t]+", " ")
                .replaceAll(" +", " ")
                .trim();
        if (cleaned.isEmpty()) return "";
        if (cleaned.length() > MAX_TAG_LENGTH) {
            cleaned = cleaned.substring(0, MAX_TAG_LENGTH).trim();
        }
        for (String sys : SYSTEM_TAGS) {
            if (sys.equalsIgnoreCase(cleaned)) {
                return sys;
            }
        }
        return cleaned;
    }

    public Map<String, Object> getAllUserTags() {
        String userId = SecurityUtils.getCurrentUserId();
        List<UserProblemTag> rows = ensureHydratedRows(userId);
        return buildTagSummaryPayload(rows);
    }

    public Map<String, Object> setTag(String problemId, String rawTag, boolean enabled) {
        String userId = SecurityUtils.getCurrentUserId();
        cloudCheckedUsers.add(userId);

        String tag = normalizeTag(rawTag);
        if (tag.isEmpty()) {
            throw new IllegalArgumentException("Tag name cannot be empty.");
        }

        // Reuse existing casing if this user already applied the same tag case-insensitively on any problem
        if (enabled && !SYSTEM_TAGS.contains(tag)) {
            tag = findPreferredUserCasing(userId, tag);
        }

        if (enabled) {
            if (tagRepository.findByUserIdAndProblemIdAndTagIgnoreCase(userId, problemId, tag).isEmpty()) {
                try {
                    tagRepository.saveAndFlush(new UserProblemTag(
                            "tag_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                            userId,
                            problemId,
                            tag,
                            Instant.now()
                    ));
                } catch (DataIntegrityViolationException ignored) {
                    // Concurrent tag write already persisted the row
                }
            }
        } else {
            tagRepository.deleteByUserIdAndProblemIdAndTagIgnoreCase(userId, problemId, tag);
        }

        List<UserProblemTag> updatedRows = tagRepository.findByUserIdOrderByCreatedAtDesc(userId);
        Map<String, List<String>> tagsByProblem = buildTagsByProblem(updatedRows);
        mirrorSnapshotsAsync(userId, tagsByProblem);

        Map<String, Object> payload = buildTagSummaryPayload(updatedRows);
        payload.put("problemId", problemId);
        payload.put("tag", tag);
        payload.put("enabled", enabled);
        return payload;
    }

    public Map<String, Object> toggleTag(String problemId, String rawTag) {
        String userId = SecurityUtils.getCurrentUserId();
        String tag = normalizeTag(rawTag);
        if (tag.isEmpty()) {
            throw new IllegalArgumentException("Tag name cannot be empty.");
        }
        boolean currentlyTagged = tagRepository
                .findByUserIdAndProblemIdAndTagIgnoreCase(userId, problemId, tag)
                .isPresent();
        return setTag(problemId, tag, !currentlyTagged);
    }

    public Map<String, Object> deleteUserTagGlobally(String rawTag) {
        String userId = SecurityUtils.getCurrentUserId();
        cloudCheckedUsers.add(userId);

        String tag = normalizeTag(rawTag);
        if (!tag.isEmpty()) {
            tagRepository.deleteByUserIdAndTagIgnoreCase(userId, tag);
        }

        List<UserProblemTag> updatedRows = tagRepository.findByUserIdOrderByCreatedAtDesc(userId);
        Map<String, List<String>> tagsByProblem = buildTagsByProblem(updatedRows);
        mirrorSnapshotsAsync(userId, tagsByProblem);

        Map<String, Object> payload = buildTagSummaryPayload(updatedRows);
        payload.put("deletedTag", tag);
        return payload;
    }

    // Backward-compatible Revisit helpers
    public List<String> getRevisitProblemIds() {
        String userId = SecurityUtils.getCurrentUserId();
        return ensureHydratedRows(userId).stream()
                .filter(t -> TAG_REVISIT.equalsIgnoreCase(t.getTag()))
                .map(UserProblemTag::getProblemId)
                .collect(Collectors.toList());
    }

    public Map<String, Object> setRevisit(String problemId, boolean revisit) {
        Map<String, Object> tagResult = setTag(problemId, TAG_REVISIT, revisit);
        @SuppressWarnings("unchecked")
        Map<String, List<String>> map = (Map<String, List<String>>) tagResult.get("tagsByProblem");
        List<String> revisitIds = map.entrySet().stream()
                .filter(e -> e.getValue().stream().anyMatch(TAG_REVISIT::equalsIgnoreCase))
                .map(Map.Entry::getKey)
                .collect(Collectors.toList());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("problemId", problemId);
        result.put("revisit", revisit);
        result.put("revisitProblemIds", revisitIds);
        return result;
    }

    public Map<String, Object> toggleRevisit(String problemId) {
        String userId = SecurityUtils.getCurrentUserId();
        boolean currentlyTagged = tagRepository
                .findByUserIdAndProblemIdAndTagIgnoreCase(userId, problemId, TAG_REVISIT)
                .isPresent();
        return setRevisit(problemId, !currentlyTagged);
    }

    private String findPreferredUserCasing(String userId, String normalizedTag) {
        return tagRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(UserProblemTag::getTag)
                .filter(existing -> existing.equalsIgnoreCase(normalizedTag))
                .findFirst()
                .orElse(normalizedTag);
    }

    private List<UserProblemTag> ensureHydratedRows(String userId) {
        List<UserProblemTag> rows = tagRepository.findByUserIdOrderByCreatedAtDesc(userId);
        if (!rows.isEmpty() || !cloudCheckedUsers.add(userId)) {
            return rows;
        }

        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            try {
                byte[] allBytes = cloudStorageService.downloadFile(allTagsCloudKey(userId));
                if (allBytes != null && allBytes.length > 0) {
                    Map<String, List<String>> restoredMap = objectMapper.readValue(
                            allBytes, new TypeReference<Map<String, List<String>>>() {});
                    if (restoredMap != null && !restoredMap.isEmpty()) {
                        for (Map.Entry<String, List<String>> entry : restoredMap.entrySet()) {
                            String probId = entry.getKey();
                            if (probId == null || probId.isBlank() || entry.getValue() == null) continue;
                            for (String rawTag : entry.getValue()) {
                                String tag = normalizeTag(rawTag);
                                if (!tag.isEmpty() && tagRepository
                                        .findByUserIdAndProblemIdAndTagIgnoreCase(userId, probId, tag)
                                        .isEmpty()) {
                                    tagRepository.save(new UserProblemTag(
                                            "tag_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                                            userId,
                                            probId,
                                            tag,
                                            Instant.now()
                                    ));
                                }
                            }
                        }
                        log.info("UserProblemTagService: Restored tag map for user {} from B2 cloud", userId);
                        return tagRepository.findByUserIdOrderByCreatedAtDesc(userId);
                    }
                }

                // Legacy single revisit snapshot fallback
                byte[] revisitBytes = cloudStorageService.downloadFile(revisitCloudKey(userId));
                if (revisitBytes != null && revisitBytes.length > 0) {
                    List<String> restored = objectMapper.readValue(revisitBytes, new TypeReference<List<String>>() {});
                    if (restored != null && !restored.isEmpty()) {
                        for (String probId : restored) {
                            if (probId != null && !probId.isBlank() && tagRepository
                                    .findByUserIdAndProblemIdAndTagIgnoreCase(userId, probId, TAG_REVISIT)
                                    .isEmpty()) {
                                tagRepository.save(new UserProblemTag(
                                        "tag_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                                        userId,
                                        probId,
                                        TAG_REVISIT,
                                        Instant.now()
                                ));
                            }
                        }
                        return tagRepository.findByUserIdOrderByCreatedAtDesc(userId);
                    }
                }
            } catch (Exception e) {
                log.warn("UserProblemTagService: Failed checking B2 cloud backup for user {}: {}", userId, e.getMessage());
            }
        }
        return rows;
    }

    private Map<String, List<String>> buildTagsByProblem(List<UserProblemTag> rows) {
        Map<String, List<String>> map = new LinkedHashMap<>();
        for (UserProblemTag row : rows) {
            map.computeIfAbsent(row.getProblemId(), k -> new ArrayList<>());
            List<String> list = map.get(row.getProblemId());
            if (list.stream().noneMatch(t -> t.equalsIgnoreCase(row.getTag()))) {
                list.add(row.getTag());
            }
        }
        return map;
    }

    private Map<String, Object> buildTagSummaryPayload(List<UserProblemTag> rows) {
        Map<String, List<String>> tagsByProblem = buildTagsByProblem(rows);
        LinkedHashSet<String> available = new LinkedHashSet<>(SYSTEM_TAGS);
        for (UserProblemTag row : rows) {
            available.add(row.getTag());
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("tagsByProblem", tagsByProblem);
        payload.put("availableTags", new ArrayList<>(available));
        return payload;
    }

    private String allTagsCloudKey(String userId) {
        return "user_tags/" + userId + "/all_tags.json";
    }

    private String revisitCloudKey(String userId) {
        return "user_tags/" + userId + "/revisit.json";
    }

    private void mirrorSnapshotsAsync(String userId, Map<String, List<String>> tagsByProblem) {
        if (cloudStorageService == null || !cloudStorageService.isConfigured()) {
            return;
        }
        final Map<String, List<String>> snapshot = new LinkedHashMap<>();
        tagsByProblem.forEach((k, v) -> snapshot.put(k, List.copyOf(v)));
        CompletableFuture.runAsync(() -> uploadUserSnapshots(userId, snapshot));
    }

    private void uploadUserSnapshots(String userId, Map<String, List<String>> tagsByProblem) {
        try {
            byte[] allJson = objectMapper.writeValueAsString(tagsByProblem).getBytes(StandardCharsets.UTF_8);
            cloudStorageService.uploadFile(allTagsCloudKey(userId), allJson, "application/json");

            List<String> revisitIds = tagsByProblem.entrySet().stream()
                    .filter(e -> e.getValue().stream().anyMatch(TAG_REVISIT::equalsIgnoreCase))
                    .map(Map.Entry::getKey)
                    .collect(Collectors.toList());
            byte[] revisitJson = objectMapper.writeValueAsString(revisitIds).getBytes(StandardCharsets.UTF_8);
            cloudStorageService.uploadFile(revisitCloudKey(userId), revisitJson, "application/json");
        } catch (Exception e) {
            log.warn("UserProblemTagService: Failed mirroring tag snapshots to B2 cloud for user {}: {}", userId, e.getMessage());
        }
    }
}
