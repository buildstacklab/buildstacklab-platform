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
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Service
public class ProblemIllustrationService {

    private static final Logger log = LoggerFactory.getLogger(ProblemIllustrationService.class);
    private static final String STORAGE_DIR = "./data/illustrations";
    private static final int MAX_REMOTE_PDF_BYTES = 25 * 1024 * 1024;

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
        boolean isPdfExtension = safeFilename.toLowerCase(Locale.ROOT).endsWith(".pdf");
        String contentType = file.getContentType();
        if (contentType == null || contentType.isBlank()
                || ("application/octet-stream".equalsIgnoreCase(contentType) && isPdfExtension)) {
            contentType = detectContentType(safeFilename);
        }

        // Validate image or PDF content type
        boolean isSupportedImage = contentType.startsWith("image/") || safeFilename.toLowerCase(Locale.ROOT).endsWith(".svg");
        boolean isSupportedPdf = "application/pdf".equalsIgnoreCase(contentType) || isPdfExtension;
        if (!isSupportedImage && !isSupportedPdf) {
            throw new IllegalArgumentException("Only image files (PNG, JPEG, WebP, GIF, SVG) or PDF files are supported");
        }
        if (isSupportedPdf) {
            contentType = "application/pdf";
        }

        return persistAttachment(problemId, file.getBytes(), safeFilename, contentType, customTitle);
    }

    /** Downloads a remote PDF from a validated public http(s) URL and stores it as a problem attachment. */
    @Transactional
    public ProblemIllustrationDto importPdfFromUrl(String problemId, String rawUrl, String customTitle) throws IOException {
        URI uri = validatePublicHttpUri(rawUrl);
        HttpClient client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        HttpRequest req = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(25))
                .header("Accept", "application/pdf,application/octet-stream;q=0.9,*/*;q=0.5")
                .header("User-Agent", "BuildStackLab-AttachmentFetcher/1.0")
                .GET()
                .build();

        HttpResponse<byte[]> resp;
        try {
            resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Interrupted while downloading PDF URL", e);
        }
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalArgumentException("Failed to download PDF (HTTP " + resp.statusCode() + ")");
        }
        byte[] bytes = resp.body();
        if (bytes == null || bytes.length == 0) {
            throw new IllegalArgumentException("Downloaded PDF file is empty");
        }
        if (bytes.length > MAX_REMOTE_PDF_BYTES) {
            throw new IllegalArgumentException("Downloaded PDF exceeds 25 MB limit");
        }

        String headerCt = resp.headers().firstValue("content-type").orElse("");
        boolean hasPdfMagic = bytes.length >= 4 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F';
        String path = uri.getPath() != null ? uri.getPath() : "";
        if (!hasPdfMagic && !headerCt.toLowerCase(Locale.ROOT).contains("application/pdf")
                && !path.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
            throw new IllegalArgumentException("URL did not return a valid PDF document");
        }

        String rawName = path.contains("/") ? path.substring(path.lastIndexOf('/') + 1) : "";
        if (rawName.isBlank()) {
            rawName = "document_" + System.currentTimeMillis() + ".pdf";
        }
        String safeFilename = rawName.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safeFilename.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
            safeFilename += ".pdf";
        }
        return persistAttachment(problemId, bytes, safeFilename, "application/pdf", customTitle);
    }

    static URI validatePublicHttpUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new IllegalArgumentException("PDF URL cannot be empty");
        }
        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid PDF URL");
        }
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new IllegalArgumentException("Only http and https URLs are supported");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("URL host is missing");
        }
        String lowerHost = host.toLowerCase(Locale.ROOT);
        if ("localhost".equals(lowerHost) || lowerHost.endsWith(".local") || lowerHost.endsWith(".internal")) {
            throw new IllegalArgumentException("Private or local network URLs are not allowed");
        }
        try {
            for (InetAddress addr : InetAddress.getAllByName(host)) {
                if (addr.isAnyLocalAddress() || addr.isLoopbackAddress()
                        || addr.isLinkLocalAddress() || addr.isSiteLocalAddress()) {
                    throw new IllegalArgumentException("Private or local network URLs are not allowed");
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Unable to resolve URL host: " + host);
        }
        return uri;
    }

    private ProblemIllustrationDto persistAttachment(
            String problemId,
            byte[] fileBytes,
            String safeFilename,
            String contentType,
            String customTitle) {
        String illustrationId = "ill_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String userId = SecurityUtils.getCurrentUserId();

        String displayTitle = (customTitle != null && !customTitle.isBlank())
                ? customTitle.trim()
                : extractDefaultTitle(safeFilename);

        long fileSize = fileBytes.length;
        String s3Key = "illustrations/" + problemId + "/" + illustrationId + "_" + safeFilename;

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
        saveFileToDisk(problemId, illustrationId + "_" + safeFilename, fileBytes);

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
        if (lower.endsWith(".pdf")) return "application/pdf";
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
