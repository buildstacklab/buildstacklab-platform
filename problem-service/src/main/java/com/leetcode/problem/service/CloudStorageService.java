package com.leetcode.problem.service;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.*;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.stream.Stream;

/**
 * Cloud Storage Service for Backblaze B2 (and standard S3-compatible cloud storage).
 * Provides offsite persistence for PDFs and critical assets with automatic local fallback.
 */
@Service
public class CloudStorageService {

    private static final Logger log = LoggerFactory.getLogger(CloudStorageService.class);

    @Value("${storage.b2.enabled:true}")
    private boolean enabled;

    @Value("${storage.b2.key-id:}")
    private String keyId;

    @Value("${storage.b2.application-key:}")
    private String applicationKey;

    @Value("${storage.b2.bucket-name:buildstacklab}")
    private String bucketName;

    @Value("${storage.b2.endpoint:https://s3.us-east-005.backblazeb2.com}")
    private String endpoint;

    @Value("${storage.b2.region:us-east-005}")
    private String region;

    private S3Client s3Client;
    private boolean initialized = false;

    @PostConstruct
    public void init() {
        if (!enabled || keyId == null || keyId.isBlank() || applicationKey == null || applicationKey.isBlank()) {
            log.info("CloudStorageService: Cloud storage is disabled or credentials not provided. Using local disk fallback.");
            return;
        }

        try {
            this.s3Client = S3Client.builder()
                    .endpointOverride(URI.create(endpoint))
                    .region(Region.of(region))
                    .credentialsProvider(StaticCredentialsProvider.create(
                            AwsBasicCredentials.create(keyId.trim(), applicationKey.trim())
                    ))
                    .serviceConfiguration(S3Configuration.builder()
                            .pathStyleAccessEnabled(true) // Required for S3-compatible providers like Backblaze B2
                            .build())
                    .build();

            this.initialized = true;
            log.info("CloudStorageService: Connected successfully to Backblaze B2 bucket '{}' at {}", bucketName, endpoint);

            // Background task to sync existing local documents and backup database to B2
            new Thread(() -> {
                syncExistingLocalDocuments();
                backupDatabaseToCloud();
            }, "b2-sync-thread").start();

        } catch (Exception e) {
            log.error("CloudStorageService: Failed to initialize S3 client for Backblaze B2: {}", e.getMessage(), e);
            this.initialized = false;
        }
    }

    public boolean isConfigured() {
        return initialized && s3Client != null;
    }

    /**
     * Upload binary file to Backblaze B2
     *
     * @param key S3 object key (e.g. "documents/doc_123/file.pdf")
     * @param content byte array
     * @param contentType MIME type (e.g. "application/pdf")
     * @return true if successful
     */
    public boolean uploadFile(String key, byte[] content, String contentType) {
        if (!isConfigured()) {
            return false;
        }

        try {
            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(bucketName)
                    .key(key)
                    .contentType(contentType != null && !contentType.isBlank() ? contentType : "application/octet-stream")
                    .contentLength((long) content.length)
                    .build();

            s3Client.putObject(request, RequestBody.fromBytes(content));
            log.info("CloudStorageService: Uploaded {} ({} bytes) to B2 bucket '{}'", key, content.length, bucketName);
            return true;
        } catch (Exception e) {
            log.error("CloudStorageService: Error uploading {} to B2: {}", key, e.getMessage());
            return false;
        }
    }

    /**
     * Download binary file from Backblaze B2
     *
     * @param key S3 object key
     * @return byte array if found, null otherwise
     */
    public byte[] downloadFile(String key) {
        if (!isConfigured()) {
            return null;
        }

        try {
            GetObjectRequest request = GetObjectRequest.builder()
                    .bucket(bucketName)
                    .key(key)
                    .build();

            ResponseBytes<GetObjectResponse> response = s3Client.getObjectAsBytes(request);
            log.info("CloudStorageService: Downloaded {} ({} bytes) from B2 bucket '{}'", key, response.asByteArray().length, bucketName);
            return response.asByteArray();
        } catch (NoSuchKeyException e) {
            log.debug("CloudStorageService: Key {} not found in B2", key);
            return null;
        } catch (Exception e) {
            log.warn("CloudStorageService: Error downloading {} from B2: {}", key, e.getMessage());
            return null;
        }
    }

    /**
     * Delete file from Backblaze B2
     */
    public boolean deleteFile(String key) {
        if (!isConfigured()) {
            return false;
        }

        try {
            DeleteObjectRequest request = DeleteObjectRequest.builder()
                    .bucket(bucketName)
                    .key(key)
                    .build();

            s3Client.deleteObject(request);
            log.info("CloudStorageService: Deleted {} from B2 bucket '{}'", key, bucketName);
            return true;
        } catch (Exception e) {
            log.warn("CloudStorageService: Error deleting {} from B2: {}", key, e.getMessage());
            return false;
        }
    }

    /**
     * Check if file exists in Backblaze B2
     */
    public boolean fileExists(String key) {
        if (!isConfigured()) {
            return false;
        }

        try {
            HeadObjectRequest request = HeadObjectRequest.builder()
                    .bucket(bucketName)
                    .key(key)
                    .build();
            s3Client.headObject(request);
            return true;
        } catch (NoSuchKeyException e) {
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Asynchronously sync existing files on local disk up to Backblaze B2 on startup
     */
    private void syncExistingLocalDocuments() {
        try {
            Path localBase = Paths.get("./data/documents");
            if (!Files.exists(localBase)) {
                return;
            }

            try (Stream<Path> stream = Files.walk(localBase)) {
                stream.filter(Files::isRegularFile).forEach(path -> {
                    try {
                        Path relative = localBase.relativize(path);
                        String s3Key = "documents/" + relative.toString().replace("\\", "/");
                        if (!fileExists(s3Key)) {
                            byte[] bytes = Files.readAllBytes(path);
                            String contentType = path.toString().toLowerCase().endsWith(".pdf")
                                    ? "application/pdf"
                                    : "application/octet-stream";
                            uploadFile(s3Key, bytes, contentType);
                            log.info("CloudStorageService: Synced existing local file {} to B2 as {}", path, s3Key);
                        }
                    } catch (Exception e) {
                        log.warn("CloudStorageService: Failed to sync local file {}: {}", path, e.getMessage());
                    }
                });
            }
        } catch (Exception e) {
            log.warn("CloudStorageService: Sync process encountered an error: {}", e.getMessage());
        }
    }

    /**
     * Automatic recurring database backup to Backblaze B2 every 6 hours
     */
    @Scheduled(fixedDelay = 21600000, initialDelay = 60000)
    public boolean backupDatabaseToCloud() {
        if (!isConfigured()) {
            return false;
        }

        try {
            Path dbPath = Paths.get("./data/leetcode_db.mv.db");
            if (!Files.exists(dbPath)) {
                log.warn("CloudStorageService: Database file {} does not exist for backup", dbPath);
                return false;
            }

            byte[] dbBytes = Files.readAllBytes(dbPath);
            String timestamp = java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss")
                    .format(java.time.LocalDateTime.now());

            String timestampedKey = "database_backups/leetcode_db_" + timestamp + ".mv.db";
            String latestKey = "database_backups/leetcode_db_latest.mv.db";

            uploadFile(latestKey, dbBytes, "application/octet-stream");
            uploadFile(timestampedKey, dbBytes, "application/octet-stream");

            log.info("CloudStorageService: Database backup successfully uploaded to B2 ({} and {})", latestKey, timestampedKey);

            // Prune snapshots older than 7 days (rolling weekly cleanup)
            pruneOldDatabaseBackups(7);

            return true;
        } catch (Exception e) {
            log.error("CloudStorageService: Failed to backup database to B2: {}", e.getMessage(), e);
            return false;
        }
    }

    /**
     * Prune backups older than retentionDays (7 days) to keep cloud storage minimal
     */
    public void pruneOldDatabaseBackups(int retentionDays) {
        if (!isConfigured()) {
            return;
        }

        try {
            ListObjectsV2Request listReq = ListObjectsV2Request.builder()
                    .bucket(bucketName)
                    .prefix("database_backups/leetcode_db_20")
                    .build();

            ListObjectsV2Response listResp = s3Client.listObjectsV2(listReq);
            Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);

            for (S3Object obj : listResp.contents()) {
                if (obj.lastModified() != null && obj.lastModified().isBefore(cutoff)) {
                    deleteFile(obj.key());
                    log.info("CloudStorageService: Pruned expired backup: {} (older than {} days)", obj.key(), retentionDays);
                }
            }
        } catch (Exception e) {
            log.warn("CloudStorageService: Failed to prune old database backups: {}", e.getMessage());
        }
    }
}
