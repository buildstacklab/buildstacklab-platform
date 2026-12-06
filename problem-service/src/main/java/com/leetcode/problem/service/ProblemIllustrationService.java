package com.leetcode.problem.service;

import com.leetcode.problem.dto.ProblemIllustrationDto;
import com.leetcode.problem.model.ProblemIllustration;
import com.leetcode.problem.repository.ProblemIllustrationRepository;
import com.leetcode.problem.security.ResourceAccessPolicy;
import com.leetcode.problem.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Service
public class ProblemIllustrationService {

    private static final Logger log = LoggerFactory.getLogger(ProblemIllustrationService.class);
    private static final String STORAGE_DIR = "./data/illustrations";

    private final ProblemIllustrationRepository illustrationRepository;
    private final CloudStorageService cloudStorageService;
    private final ResourceAccessPolicy accessPolicy;

    public ProblemIllustrationService(
            ProblemIllustrationRepository illustrationRepository,
            CloudStorageService cloudStorageService,
            ResourceAccessPolicy accessPolicy) {
        this.illustrationRepository = illustrationRepository;
        this.cloudStorageService = cloudStorageService;
        this.accessPolicy = accessPolicy;
    }

    @Transactional(readOnly = true)
    public List<ProblemIllustrationDto> getIllustrations(String problemId) {
        List<ProblemIllustration> list = illustrationRepository.findByProblemIdOrderByCreatedAtDesc(problemId);
        return list.stream()
                .map(this::toDto)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public Optional<ProblemIllustrationDto> getIllustrationById(String problemId, String illustrationId) {
        return illustrationRepository.findByIdAndProblemId(illustrationId, problemId)
                .map(this::toDto);
    }

    @Transactional
    public ProblemIllustrationDto uploadIllustration(String problemId, MultipartFile file, String customTitle) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Illustration file cannot be empty");
        }

        String originalFilename = file.getOriginalFilename();
        if (originalFilename == null || originalFilename.isBlank()) {
            originalFilename = "illustration_" + System.currentTimeMillis() + ".png";
        }

        // Clean filename
        String safeFilename = originalFilename.replaceAll("[^a-zA-Z0-9._-]", "_");
        String contentType = file.getContentType();
        if (contentType == null || contentType.isBlank()) {
            contentType = detectContentType(safeFilename);
        }

        // Validate image content type
        if (!contentType.startsWith("image/") && !safeFilename.toLowerCase().endsWith(".svg")) {
            throw new IllegalArgumentException("Only image files (PNG, JPEG, WebP, GIF, SVG) are supported for illustrations");
        }

        String illustrationId = "ill_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String userId = SecurityUtils.getCurrentUserId();

        // Derived display title
        String displayTitle = (customTitle != null && !customTitle.isBlank())
                ? customTitle.trim()
                : extractDefaultTitle(safeFilename);

        byte[] fileBytes = file.getBytes();
        long fileSize = file.getSize();

        // S3 cloud key for B2 Object Storage
        String s3Key = "illustrations/" + problemId + "/" + illustrationId + "_" + safeFilename;

        // 1. Persist to Relational Database (with full byte[] for offline and instant retrieval)
        ProblemIllustration entity = new ProblemIllustration(
                illustrationId,
                problemId,
                userId,
                displayTitle,
                safeFilename,
                contentType,
                fileSize,
                s3Key,
                fileBytes
        );
        ProblemIllustration saved = illustrationRepository.save(entity);

        // 2. Save to local disk cache
        saveFileToDisk(problemId, illustrationId + "_" + safeFilename, fileBytes);

        // 3. Asynchronously upload to Backblaze B2 Cloud Storage
        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            final String finalKey = s3Key;
            final String finalContentType = contentType;
            CompletableFuture.runAsync(() -> {
                try {
                    boolean success = cloudStorageService.uploadFile(finalKey, fileBytes, finalContentType);
                    if (success) {
                        log.info("ProblemIllustrationService: Successfully mirrored illustration {} to B2 Cloud ({})", illustrationId, finalKey);
                    } else {
                        log.warn("ProblemIllustrationService: B2 Cloud upload returned false for illustration {}", illustrationId);
                    }
                } catch (Exception e) {
                    log.warn("ProblemIllustrationService: Failed to upload illustration to B2 Cloud: {}", e.getMessage());
                }
            });
        }

        log.info("Uploaded illustration {} ('{}') for problem {}", illustrationId, displayTitle, problemId);
        return toDto(saved);
    }

    @Transactional
    public byte[] getIllustrationRawBytes(String problemId, String illustrationId) {
        ProblemIllustration entity = illustrationRepository.findByIdAndProblemId(illustrationId, problemId)
                .orElseThrow(() -> new NoSuchElementException("Illustration not found with id: " + illustrationId));

        // 1. Try reading directly from database file_data
        if (entity.getFileData() != null && entity.getFileData().length > 0) {
            return entity.getFileData();
        }

        // 2. Try fetching from Backblaze B2 Cloud Object Storage
        if (entity.getS3Key() != null && cloudStorageService != null && cloudStorageService.isConfigured()) {
            try {
                byte[] cloudBytes = cloudStorageService.downloadFile(entity.getS3Key());
                if (cloudBytes != null && cloudBytes.length > 0) {
                    entity.setFileData(cloudBytes);
                    illustrationRepository.save(entity);
                    saveFileToDisk(problemId, illustrationId + "_" + entity.getFilename(), cloudBytes);
                    log.info("Retrieved illustration {} from B2 Cloud and cached to DB/disk", illustrationId);
                    return cloudBytes;
                }
            } catch (Exception e) {
                log.warn("Failed to fetch illustration {} from B2 Cloud: {}", illustrationId, e.getMessage());
            }
        }

        // 3. Try reading from local disk cache
        try {
            Path diskPath = Paths.get(STORAGE_DIR, problemId, illustrationId + "_" + entity.getFilename());
            if (Files.exists(diskPath)) {
                byte[] diskBytes = Files.readAllBytes(diskPath);
                entity.setFileData(diskBytes);
                illustrationRepository.save(entity);
                return diskBytes;
            }
        } catch (Exception ignored) {}

        throw new NoSuchElementException("Illustration image bytes not found for id: " + illustrationId);
    }

    @Transactional
    public ProblemIllustrationDto updateTitle(String problemId, String illustrationId, String newTitle) {
        ProblemIllustration entity = illustrationRepository.findByIdAndProblemId(illustrationId, problemId)
                .orElseThrow(() -> new NoSuchElementException("Illustration not found with id: " + illustrationId));
        accessPolicy.requireOwnerOrAdmin(entity.getUserId());

        if (newTitle != null && !newTitle.isBlank()) {
            entity.setTitle(newTitle.trim());
        }
        ProblemIllustration updated = illustrationRepository.save(entity);
        return toDto(updated);
    }

    @Transactional
    public void deleteIllustration(String problemId, String illustrationId) {
        ProblemIllustration entity = illustrationRepository.findByIdAndProblemId(illustrationId, problemId)
                .orElseThrow(() -> new NoSuchElementException("Illustration not found with id: " + illustrationId));
        accessPolicy.requireOwnerOrAdmin(entity.getUserId());

        // 1. Delete from Backblaze B2 Cloud Object Storage
        if (entity.getS3Key() != null && cloudStorageService != null && cloudStorageService.isConfigured()) {
            try {
                cloudStorageService.deleteFile(entity.getS3Key());
                log.info("Deleted illustration {} from B2 Cloud ({})", illustrationId, entity.getS3Key());
            } catch (Exception e) {
                log.warn("Failed to delete illustration from B2 Cloud: {}", e.getMessage());
            }
        }

        // 2. Delete from local disk cache
        try {
            Path diskPath = Paths.get(STORAGE_DIR, problemId, illustrationId + "_" + entity.getFilename());
            Files.deleteIfExists(diskPath);
        } catch (Exception ignored) {}

        // 3. Delete from database
        illustrationRepository.delete(entity);
        log.info("Deleted illustration record {} for problem {}", illustrationId, problemId);
    }

    private void saveFileToDisk(String problemId, String filename, byte[] bytes) {
        try {
            Path dir = Paths.get(STORAGE_DIR, problemId);
            Files.createDirectories(dir);
            Files.write(dir.resolve(filename), bytes);
        } catch (Exception e) {
            log.warn("Failed to write illustration to disk: {}", e.getMessage());
        }
    }

    private ProblemIllustrationDto toDto(ProblemIllustration entity) {
        String rawUrl = "/api/problems/" + entity.getProblemId() + "/illustrations/" + entity.getId() + "/raw";
        return new ProblemIllustrationDto(
                entity.getId(),
                entity.getProblemId(),
                entity.getUserId(),
                entity.getTitle(),
                entity.getFilename(),
                entity.getContentType(),
                entity.getFileSize(),
                entity.getS3Key(),
                entity.getCreatedAt(),
                rawUrl
        );
    }

    private String detectContentType(String filename) {
        String lower = filename.toLowerCase();
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".gif")) return "image/gif";
        return "application/octet-stream";
    }

    private String extractDefaultTitle(String filename) {
        String base = filename;
        int dotIdx = base.lastIndexOf('.');
        if (dotIdx > 0) {
            base = base.substring(0, dotIdx);
        }
        base = base.replace('_', ' ').replace('-', ' ').trim();
        if (base.length() > 0) {
            return Character.toUpperCase(base.charAt(0)) + base.substring(1);
        }
        return "Problem Illustration";
    }
}
