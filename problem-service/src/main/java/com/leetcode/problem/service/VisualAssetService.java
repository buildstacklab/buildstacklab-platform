package com.leetcode.problem.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.AssetBackfillQueueItem;
import com.leetcode.problem.model.VisualAsset;
import com.leetcode.problem.model.VisualAssetAlias;
import com.leetcode.problem.repository.AssetBackfillQueueRepository;
import com.leetcode.problem.repository.VisualAssetAliasRepository;
import com.leetcode.problem.repository.VisualAssetRepository;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferInt;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.sql.Connection;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Strict $0-runtime Visual Asset Vault: resolves pre-generated or open-license
 * hero
 * illustrations + grounded 0..1000 part anchors from memory/PostgreSQL, and
 * queues misses
 * for capped offline GPU batch generation.
 */
@Service
public class VisualAssetService {

    public record AnchorPoint(double x, double y) {
    }

    public record ResolvedHeroAsset(String canonicalKey, String cdnUrl, Map<String, AnchorPoint> anchors) {
    }

    public record ClaimedBackfillJob(
            String canonicalKey, String promptDescription, String requestedAnchorsJson, int missCount,
            int attemptCount) {
    }

    public record RegisterAssetMetadata(
            String canonicalKey,
            String domainTag,
            String sourceType,
            String styleVersion,
            Map<String, AnchorPoint> anchors,
            String licenseCode,
            String attributionText,
            boolean alreadyClamped) {
    }

    /**
     * Storage abstraction so local disk can be swapped for Cloudflare R2 / S3
     * without changing callers.
     */
    public interface HeroAssetStorage {
        String store(String fileName, byte[] bytes) throws IOException;

        Optional<byte[]> load(String fileName) throws IOException;
    }

    /**
     * Local filesystem storage under ./data/hero-cache with strict path-traversal
     * protection.
     */
    public static final class LocalDiskHeroAssetStorage implements HeroAssetStorage {
        private static final Pattern SAFE_NAME = Pattern.compile("^[a-zA-Z0-9._-]+$");
        private final Path rootDir;

        public LocalDiskHeroAssetStorage(Path rootDir) {
            this.rootDir = rootDir.toAbsolutePath().normalize();
        }

        @Override
        public String store(String fileName, byte[] bytes) throws IOException {
            Path target = resolveSafe(fileName);
            Files.createDirectories(rootDir);
            Files.write(target, bytes);
            return "/api/teaching-board/assets/" + target.getFileName();
        }

        @Override
        public Optional<byte[]> load(String fileName) throws IOException {
            if (fileName == null || !SAFE_NAME.matcher(fileName).matches()) {
                return Optional.empty();
            }
            Path target = resolveSafe(fileName);
            if (!Files.isRegularFile(target)) {
                return Optional.empty();
            }
            return Optional.of(Files.readAllBytes(target));
        }

        private Path resolveSafe(String fileName) throws IOException {
            if (fileName == null || !SAFE_NAME.matcher(fileName).matches()) {
                throw new IOException("Invalid asset file name");
            }
            Path resolved = rootDir.resolve(fileName).normalize();
            if (!resolved.startsWith(rootDir)) {
                throw new IOException("Path traversal rejected");
            }
            return resolved;
        }
    }

    public record RagCandidate(String canonicalKey, String description, java.util.Set<String> anchors, double score) {}

    private static final Logger log = LoggerFactory.getLogger(VisualAssetService.class);
    // Cache only lightweight metadata + anchors in heap (~1-2 KB/entry); binary/SVG bytes stay on disk/HTTP.
    private static final int MAX_MEMORY_ENTRIES = 2048;
    private static final int MAX_ASSET_BYTES = 5 * 1024 * 1024;
    private static final TypeReference<Map<String, AnchorPoint>> ANCHOR_MAP_TYPE = new TypeReference<>() {
    };
    private static final TypeReference<List<String>> STRING_LIST_TYPE = new TypeReference<>() {
    };

    private final VisualAssetRepository assetRepository;
    private final AssetBackfillQueueRepository backfillQueueRepository;
    private VisualAssetAliasRepository aliasRepository;
    private final HeroAssetStorage storage;
    private final ObjectMapper objectMapper;
    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactionTemplate;
    private volatile Boolean postgresDb;
    private volatile boolean rasterEnabled = false;
    private final VisualAssetVectorIndex assetIndex = new VisualAssetVectorIndex();
    private final VisualAssetVectorIndex queueIndex = new VisualAssetVectorIndex();
    private final Map<String, ResolvedHeroAsset> memoryCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, ResolvedHeroAsset> eldest) {
                    return size() > MAX_MEMORY_ENTRIES;
                }
            });

    @Autowired
    public VisualAssetService(
            VisualAssetRepository assetRepository,
            AssetBackfillQueueRepository backfillQueueRepository,
            ObjectMapper objectMapper,
            @Autowired(required = false) JdbcTemplate jdbcTemplate,
            @Autowired(required = false) TransactionTemplate transactionTemplate,
            @Value("${whiteboard.hero-cache-dir:./data/hero-cache}") String heroCacheDir) {
        this(
                assetRepository,
                backfillQueueRepository,
                new LocalDiskHeroAssetStorage(Paths.get(heroCacheDir)),
                objectMapper,
                jdbcTemplate,
                transactionTemplate);
    }

    public VisualAssetService(
            VisualAssetRepository assetRepository,
            AssetBackfillQueueRepository backfillQueueRepository,
            ObjectMapper objectMapper,
            String heroCacheDir) {
        this(
                assetRepository,
                backfillQueueRepository,
                new LocalDiskHeroAssetStorage(Paths.get(heroCacheDir)),
                objectMapper,
                null,
                null);
    }

    public VisualAssetService(
            VisualAssetRepository assetRepository,
            AssetBackfillQueueRepository backfillQueueRepository,
            HeroAssetStorage storage,
            ObjectMapper objectMapper) {
        this(assetRepository, backfillQueueRepository, storage, objectMapper, null, null);
    }

    public VisualAssetService(
            VisualAssetRepository assetRepository,
            AssetBackfillQueueRepository backfillQueueRepository,
            HeroAssetStorage storage,
            ObjectMapper objectMapper,
            JdbcTemplate jdbcTemplate,
            TransactionTemplate transactionTemplate) {
        this.assetRepository = assetRepository;
        this.backfillQueueRepository = backfillQueueRepository;
        this.storage = storage;
        this.objectMapper = objectMapper;
        this.jdbcTemplate = jdbcTemplate;
        this.transactionTemplate = transactionTemplate;
    }

    @Autowired(required = false)
    public void setAliasRepository(VisualAssetAliasRepository aliasRepository) {
        this.aliasRepository = aliasRepository;
    }

    @Value("${teaching-board.assets.raster-enabled:false}")
    public void setRasterEnabled(boolean rasterEnabled) {
        this.rasterEnabled = rasterEnabled;
    }

    /** Warms the in-memory similarity & token index from persisted assets and active queue items. */
    @PostConstruct
    void warmIndexes() {
        try {
            if (assetRepository != null) {
                for (VisualAsset a : assetRepository.findAll()) {
                    ResolvedHeroAsset r = toResolved(a);
                    memoryCache.put(a.getCanonicalKey(), r);
                    assetIndex.put(a.getCanonicalKey(), a.getDomainTag(), a.getDescription(), r.anchors().keySet(), null);
                }
            }
            if (backfillQueueRepository != null) {
                for (AssetBackfillQueueItem q : backfillQueueRepository.findTopPending(PageRequest.of(0, 500))) {
                    queueIndex.put(q.getCanonicalKey(), q.getDomainTag(), q.getPromptDescription(), java.util.Set.of(), null);
                }
            }
        } catch (Exception e) {
            log.debug("Index warm-up skipped: {}", e.getMessage());
        }
    }

    /** Layer 1 (Pass 1 RAG): returns top matching cached assets + anchor names for planner reuse. */
    public List<RagCandidate> findRagCandidates(String queryText, int limit) {
        if (queryText == null || queryText.isBlank() || assetIndex.size() == 0) return List.of();
        return assetIndex.search(queryText, null, Math.max(1, Math.min(8, limit)), 0.35).stream()
                .map(m -> new RagCandidate(m.entry().key(), m.entry().description(), m.entry().anchorNames(), m.score()))
                .toList();
    }

    /**
     * Resolves a hero asset via L1 cache -> exact DB -> alias table -> semantic/lexical index.
     * On miss, coalesces into an existing active queue item or enqueues a new backfill job.
     */
    public Optional<ResolvedHeroAsset> resolveOrQueue(String rawKey, String description, List<String> anchorNames) {
        return resolveOrQueue(rawKey, description, anchorNames, true);
    }

    /**
     * Resolves a hero asset via L1 cache -> exact DB -> alias table -> semantic/lexical index.
     * When {@code allowQueue} is true, misses coalesce into an existing active queue item or enqueue a new backfill job.
     */
    public Optional<ResolvedHeroAsset> resolveOrQueue(
            String rawKey, String description, List<String> anchorNames, boolean allowQueue) {
        String key = normalizeCanonicalKey(rawKey);
        if (key.isEmpty())
            return Optional.empty();

        ResolvedHeroAsset cached = memoryCache.get(key);
        if (cached != null) {
            incrementUsageQuietly(cached.canonicalKey());
            return Optional.of(cached);
        }

        if (assetRepository != null) {
            Optional<VisualAsset> dbEntry = assetRepository.findById(key);
            if (dbEntry.isPresent()) {
                ResolvedHeroAsset resolved = toResolved(dbEntry.get());
                memoryCache.put(key, resolved);
                assetIndex.put(resolved.canonicalKey(), dbEntry.get().getDomainTag(),
                        dbEntry.get().getDescription(), resolved.anchors().keySet(), null);
                incrementUsageQuietly(resolved.canonicalKey());
                return Optional.of(resolved);
            }
        }

        // Layer 2: O(1) flat alias lookup (alias_key -> canonical_key)
        if (aliasRepository != null && assetRepository != null) {
            Optional<VisualAssetAlias> alias = aliasRepository.findById(key);
            if (alias.isPresent()) {
                Optional<VisualAsset> target = assetRepository.findById(alias.get().getCanonicalKey());
                if (target.isPresent()) {
                    ResolvedHeroAsset resolved = toResolved(target.get());
                    memoryCache.put(key, resolved);
                    incrementUsageQuietly(resolved.canonicalKey());
                    return Optional.of(resolved);
                }
            }
        }

        // Layer 3: Lexical / vector index match; high-confidence matches auto-promote to aliases.
        String queryDesc = (description != null && !description.isBlank()) ? description.trim() : key.replace('_', ' ');
        VisualAssetVectorIndex.SearchMatch semanticHit = assetIndex.findBestMatch(key + " " + queryDesc, null, "general", 0.72, 0.85);
        if (semanticHit != null && assetRepository != null) {
            Optional<VisualAsset> target = assetRepository.findById(semanticHit.entry().key());
            if (target.isPresent()) {
                ResolvedHeroAsset resolved = toResolved(target.get());
                memoryCache.put(key, resolved);
                // Require >= 0.85 before pinning a permanent alias so borderline hits don't poison future O(1) lookups.
                if (semanticHit.score() >= 0.85) {
                    saveAliasIdempotently(key, resolved.canonicalKey(), "SEMANTIC_AUTO", semanticHit.score());
                }
                incrementUsageQuietly(resolved.canonicalKey());
                return Optional.of(resolved);
            }
        }

        if (allowQueue) {
            queueMiss(key, queryDesc, anchorNames);
        }
        return Optional.empty();
    }

    /**
     * Persists a newly generated or ingested hero asset into storage, DB, and
     * memory cache.
     */
    public ResolvedHeroAsset registerAsset(
            String rawKey,
            String domainTag,
            String sourceType,
            String fileName,
            byte[] imageBytes,
            Map<String, AnchorPoint> anchors) throws IOException {
        String key = normalizeCanonicalKey(rawKey);
        String cdnUrl = storage.store(fileName, imageBytes);
        String anchorsJson = objectMapper.writeValueAsString(anchors != null ? anchors : Map.of());

        VisualAsset entity = new VisualAsset(key, cdnUrl, anchorsJson);
        entity.setDomainTag(domainTag != null && !domainTag.isBlank() ? domainTag : "general");
        entity.setSourceType(sourceType != null && !sourceType.isBlank() ? sourceType : "batch_lora_webp");
        if (assetRepository != null) {
            assetRepository.save(entity);
        }
        if (backfillQueueRepository != null) {
            backfillQueueRepository.findById(key).ifPresent(item -> {
                item.setStatus("DONE");
                backfillQueueRepository.save(item);
            });
        }
        ResolvedHeroAsset resolved = new ResolvedHeroAsset(key, cdnUrl,
                anchors != null ? Map.copyOf(anchors) : Map.of());
        memoryCache.put(key, resolved);
        return resolved;
    }

    public List<ClaimedBackfillJob> claimPendingBackfill(String workerId, int limit, int leaseSeconds) {
        return claimPendingBackfill(workerId, limit, leaseSeconds, null);
    }

    /**
     * Atomically claims up to {@code limit} pending or expired-lease backfill jobs
     * using
     * {@code FOR UPDATE SKIP LOCKED} on PostgreSQL (with synchronized JPA fallback
     * on H2/tests),
     * optionally filtered by {@code renderType} ({@code SVG} or {@code RASTER}).
     */
    public List<ClaimedBackfillJob> claimPendingBackfill(
            String workerId, int limit, int leaseSeconds, String renderType) {
        int safeLimit = Math.max(1, Math.min(500, limit));
        int safeLease = Math.max(60, Math.min(7200, leaseSeconds));
        String safeWorker = (workerId == null || workerId.isBlank()) ? "worker" : workerId.trim();
        String normalizedType = normalizeRenderType(renderType);

        if (isPostgres() && jdbcTemplate != null) {
            String sql = """
                    UPDATE asset_backfill_queue q
                    SET status = 'PROCESSING',
                        leased_until = NOW() + make_interval(secs => ?),
                        worker_id = ?,
                        attempt_count = q.attempt_count + 1
                    FROM (
                        SELECT canonical_key
                        FROM asset_backfill_queue
                        WHERE (status = 'PENDING' OR (status = 'PROCESSING' AND leased_until < NOW()))
                          AND attempt_count < 3
                          AND render_type = ?
                        ORDER BY miss_count DESC, last_requested_at DESC
                        LIMIT ?
                        FOR UPDATE SKIP LOCKED
                    ) picked
                    WHERE q.canonical_key = picked.canonical_key
                    RETURNING q.canonical_key, q.prompt_description, q.requested_anchors_json, q.miss_count, q.attempt_count
                    """;
            return jdbcTemplate.query(sql, (rs, rowNum) -> new ClaimedBackfillJob(
                    rs.getString("canonical_key"),
                    rs.getString("prompt_description"),
                    rs.getString("requested_anchors_json"),
                    rs.getInt("miss_count"),
                    rs.getInt("attempt_count")), safeLease, safeWorker, normalizedType, safeLimit);
        }

        if (backfillQueueRepository == null)
            return List.of();
        synchronized (this) {
            OffsetDateTime now = OffsetDateTime.now();
            List<AssetBackfillQueueItem> items = backfillQueueRepository.findClaimableByRenderType(
                    normalizedType, now, PageRequest.of(0, safeLimit));
            OffsetDateTime leaseEnd = now.plusSeconds(safeLease);
            List<ClaimedBackfillJob> claimed = new ArrayList<>(items.size());
            for (AssetBackfillQueueItem item : items) {
                item.setStatus("PROCESSING");
                item.setWorkerId(safeWorker);
                item.setLeasedUntil(leaseEnd);
                item.setAttemptCount(item.getAttemptCount() + 1);
                backfillQueueRepository.save(item);
                claimed.add(new ClaimedBackfillJob(
                        item.getCanonicalKey(),
                        item.getPromptDescription(),
                        item.getRequestedAnchorsJson(),
                        item.getMissCount(),
                        item.getAttemptCount()));
            }
            return claimed;
        }
    }

    /** Marks a claimed backfill job as failed (or re-queues if attempts remain). */
    public void markBackfillFailed(String rawKey, String error) {
        if (backfillQueueRepository == null)
            return;
        String key = normalizeCanonicalKey(rawKey);
        if (key.isEmpty())
            return;
        backfillQueueRepository.findById(key).ifPresent(item -> {
            item.setLeasedUntil(null);
            item.setLastError(error != null && error.length() > 500 ? error.substring(0, 500) : error);
            item.setStatus(item.getAttemptCount() >= 3 ? "FAILED" : "PENDING");
            backfillQueueRepository.save(item);
        });
    }

    /**
     * Validates, white-clamps (outside DB transaction), stores content-addressed
     * bytes,
     * then commits visual_assets upsert + queue DONE in one short transaction.
     */
    public ResolvedHeroAsset registerUploadedAsset(byte[] rawBytes, RegisterAssetMetadata meta) throws IOException {
        if (meta == null || meta.canonicalKey() == null || meta.canonicalKey().isBlank()) {
            throw new IllegalArgumentException("canonicalKey is required");
        }
        String key = normalizeCanonicalKey(meta.canonicalKey());
        if (key.isEmpty())
            throw new IllegalArgumentException("Invalid canonicalKey");
        if (rawBytes == null || rawBytes.length == 0 || rawBytes.length > MAX_ASSET_BYTES) {
            throw new IllegalArgumentException("Image payload must be between 1 byte and 5 MB");
        }

        String ext = detectImageExtension(rawBytes);
        if (ext == null) {
            throw new IllegalArgumentException("Unsupported image format (expected PNG, WebP, JPEG, or SVG)");
        }

        byte[] finalBytes = "svg".equals(ext)
                ? SvgSanitizer.sanitize(rawBytes)
                : clampNearWhiteToPureWhite(rawBytes, ext, meta.alreadyClamped());
        String styleVersion = (meta.styleVersion() != null && !meta.styleVersion().isBlank())
                ? normalizeCanonicalKey(meta.styleVersion())
                : "v1";
        String fileName = key + "-" + styleVersion + "-" + shortSha256(finalBytes) + "." + ext;
        String cdnUrl = storage.store(fileName, finalBytes);
        String anchorsJson = objectMapper.writeValueAsString(meta.anchors() != null ? meta.anchors() : Map.of());
        String defaultSourceType = "svg".equals(ext) ? "llm_svg" : "batch_lora_webp";

        Runnable persistDb = () -> {
            VisualAsset entity = (assetRepository != null ? assetRepository.findById(key).orElse(null) : null);
            if (entity == null) {
                entity = new VisualAsset(key, cdnUrl, anchorsJson);
            } else {
                entity.setCdnUrl(cdnUrl);
                entity.setAnchorsJson(anchorsJson);
            }
            entity.setDomainTag(meta.domainTag() != null && !meta.domainTag.isBlank() ? meta.domainTag() : "general");
            entity.setSourceType(
                    meta.sourceType() != null && !meta.sourceType.isBlank() ? meta.sourceType() : defaultSourceType);
            entity.setStyleVersion(styleVersion);
            entity.setLicenseCode(
                    meta.licenseCode() != null && !meta.licenseCode.isBlank() ? meta.licenseCode() : "OWNED");
            entity.setAttributionText(meta.attributionText());
            if (assetRepository != null)
                assetRepository.save(entity);
            if (backfillQueueRepository != null) {
                backfillQueueRepository.findById(key).ifPresent(item -> {
                    item.setStatus("DONE");
                    item.setLeasedUntil(null);
                    item.setLastError(null);
                    backfillQueueRepository.save(item);
                    promotePendingAliases(item.getPendingAliasesJson(), key);
                });
            }
        };

        if (transactionTemplate != null) {
            transactionTemplate.executeWithoutResult(status -> persistDb.run());
        } else {
            persistDb.run();
        }

        ResolvedHeroAsset resolved = new ResolvedHeroAsset(
                key, cdnUrl, meta.anchors() != null ? Map.copyOf(meta.anchors()) : Map.of());
        memoryCache.put(key, resolved);
        assetIndex.put(key, meta.domainTag(), null, resolved.anchors().keySet(), null);
        queueIndex.remove(key);
        return resolved;
    }

    /**
     * Snaps near-white background pixels (RGB > 242) to pure #FFFFFF using direct
     * DataBufferInt access.
     */
    static byte[] clampNearWhiteToPureWhite(byte[] rawBytes, String ext, boolean alreadyClamped) throws IOException {
        if ("webp".equals(ext)) {
            return rawBytes;
        }
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(rawBytes));
        if (decoded == null)
            return rawBytes;
        if (alreadyClamped)
            return rawBytes;

        BufferedImage rgb = new BufferedImage(decoded.getWidth(), decoded.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        try {
            g.fillRect(0, 0, rgb.getWidth(), rgb.getHeight());
            g.drawImage(decoded, 0, 0, null);
        } finally {
            g.dispose();
        }
        int[] pixels = ((DataBufferInt) rgb.getRaster().getDataBuffer()).getData();
        boolean modified = false;
        for (int i = 0; i < pixels.length; i++) {
            int p = pixels[i];
            int r = (p >> 16) & 0xFF;
            int gr = (p >> 8) & 0xFF;
            int b = p & 0xFF;
            if (r > 242 && gr > 242 && b > 242 && (r < 255 || gr < 255 || b < 255)) {
                pixels[i] = 0x00FFFFFF;
                modified = true;
            }
        }
        if (!modified)
            return rawBytes;
        ByteArrayOutputStream out = new ByteArrayOutputStream(rawBytes.length);
        ImageIO.write(rgb, "jpg".equals(ext) ? "jpg" : "png", out);
        return out.toByteArray();
    }

    static String detectImageExtension(byte[] b) {
        if (b.length >= 8 && b[0] == (byte) 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47)
            return "png";
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P')
            return "webp";
        if (b.length >= 3 && b[0] == (byte) 0xFF && b[1] == (byte) 0xD8 && b[2] == (byte) 0xFF)
            return "jpg";
        // Check binary magic bytes before text-based SVG detection so binary metadata never misclassifies.
        if (b.length >= 5) {
            int headLen = Math.min(b.length, 512);
            String head = new String(b, 0, headLen, StandardCharsets.UTF_8)
                    .replace("\uFEFF", "")
                    .stripLeading()
                    .toLowerCase(Locale.ROOT);
            if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.contains("<svg"))) {
                return "svg";
            }
        }
        return null;
    }

    // Default omitted renderType to RASTER so existing GPU workers never claim SVG jobs.
    static String normalizeRenderType(String raw) {
        if (raw == null || raw.isBlank())
            return "RASTER";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if ("SVG".equals(upper) || "RASTER".equals(upper)) {
            return upper;
        }
        throw new IllegalArgumentException("Unsupported renderType: " + raw + " (expected SVG or RASTER)");
    }

    private static String shortSha256(byte[] bytes) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            StringBuilder sb = new StringBuilder(8);
            for (int i = 0; i < 4; i++) {
                sb.append(String.format("%02x", digest[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(java.util.Arrays.hashCode(bytes));
        }
    }

    private boolean isPostgres() {
        if (postgresDb != null)
            return postgresDb;
        if (jdbcTemplate == null || jdbcTemplate.getDataSource() == null) {
            postgresDb = false;
            return false;
        }
        try (Connection c = jdbcTemplate.getDataSource().getConnection()) {
            String name = c.getMetaData().getDatabaseProductName();
            postgresDb = name != null && name.toLowerCase(Locale.ROOT).contains("postgres");
        } catch (Exception e) {
            postgresDb = false;
        }
        return postgresDb;
    }

    public Optional<byte[]> loadLocalAsset(String fileName) {
        try {
            return storage.load(fileName);
        } catch (IOException e) {
            log.debug("Rejected or missing hero asset {}: {}", fileName, e.getMessage());
            return Optional.empty();
        }
    }

    /**
     * Maps a normalized 0..1000 anchor coordinate into the 400x300 hero_image
     * target rectangle.
     */
    public static double[] mapAnchorToCanvas(AnchorPoint pt, double boxX, double boxY, double boxW, double boxH) {
        double nx = Math.max(0.0, Math.min(1000.0, pt.x())) / 1000.0;
        double ny = Math.max(0.0, Math.min(1000.0, pt.y())) / 1000.0;
        return new double[] { boxX + nx * boxW, boxY + ny * boxH };
    }

    // Strip generic visual suffixes so LLM key variants (e.g. *_diagram, *_schematic) share one cache entry.
    private static final Pattern TRAILING_NOISE_SUFFIX = Pattern.compile(
            "(?:_(?:diagrams?|illustrations?|schematics?|charts?|figures?|images?|visuals?|drawings?))+$");

    // Tight allowlist for organic/anatomical/photorealistic subjects when raster-enabled=true; everything else defaults to SVG.
    private static final Pattern RASTER_TOPIC_PATTERN = Pattern.compile(
            "(?i)\\b(anatomy|organ|heart|brain|lung|kidney|liver|cell ultrastructure|"
                    + "engine cutaway|turbine cutaway|photorealistic|wildlife|botanical)\\b");

    static String normalizeCanonicalKey(String raw) {
        if (raw == null)
            return "";
        String norm = raw.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
        String stripped = TRAILING_NOISE_SUFFIX.matcher(norm).replaceAll("");
        if (!stripped.isEmpty()) {
            norm = stripped;
        }
        return norm.length() > 120 ? norm.substring(0, 120) : norm;
    }

    static String inferRenderType(String canonicalKey, String description) {
        return inferRenderType(canonicalKey, description, false);
    }

    static String inferRenderType(String canonicalKey, String description, boolean rasterEnabled) {
        if (!rasterEnabled) {
            return "SVG";
        }
        String normalized = ((canonicalKey == null ? "" : canonicalKey) + " " + (description == null ? "" : description))
                .toLowerCase(Locale.ROOT)
                .replace('_', ' ')
                .replace('-', ' ');
        return RASTER_TOPIC_PATTERN.matcher(normalized).find() ? "RASTER" : "SVG";
    }

    private ResolvedHeroAsset toResolved(VisualAsset entity) {
        Map<String, AnchorPoint> anchors = Map.of();
        try {
            if (entity.getAnchorsJson() != null && !entity.getAnchorsJson().isBlank()) {
                anchors = objectMapper.readValue(entity.getAnchorsJson(), ANCHOR_MAP_TYPE);
            }
        } catch (Exception e) {
            log.debug("Invalid anchors_json for {}: {}", entity.getCanonicalKey(), e.getMessage());
        }
        return new ResolvedHeroAsset(entity.getCanonicalKey(), entity.getCdnUrl(), anchors);
    }

    private void incrementUsageQuietly(String key) {
        if (assetRepository == null)
            return;
        try {
            assetRepository.incrementUsageCount(key);
        } catch (Exception e) {
            log.debug("Unable to increment usage_count for {}: {}", key, e.getMessage());
        }
    }

    /** Ignores duplicate-key races so concurrent lesson requests never fail on alias auto-promotion. */
    private void saveAliasIdempotently(String aliasKey, String canonicalKey, String source, double score) {
        if (aliasRepository == null || aliasKey.equals(canonicalKey)) return;
        try {
            if (aliasRepository.findById(aliasKey).isEmpty()) {
                aliasRepository.save(new VisualAssetAlias(aliasKey, canonicalKey, source, score));
            }
        } catch (Exception e) {
            log.debug("Concurrent alias insert ignored for {} -> {}: {}", aliasKey, canonicalKey, e.getMessage());
        }
    }

    /** Converts coalesced miss phrasings into O(1) aliases as soon as the worker registers the asset. */
    private void promotePendingAliases(String pendingAliasesJson, String canonicalKey) {
        if (pendingAliasesJson == null || pendingAliasesJson.isBlank()) return;
        try {
            List<String> aliases = objectMapper.readValue(pendingAliasesJson, STRING_LIST_TYPE);
            for (String a : aliases) {
                String norm = normalizeCanonicalKey(a);
                if (!norm.isEmpty() && !norm.equals(canonicalKey)) {
                    saveAliasIdempotently(norm, canonicalKey, "SEMANTIC_AUTO", 1.0);
                }
            }
        } catch (Exception e) {
            log.debug("Unable to promote pending aliases for {}: {}", canonicalKey, e.getMessage());
        }
    }

    private void queueMiss(String key, String description, List<String> anchorNames) {
        if (backfillQueueRepository == null)
            return;
        String desc = (description != null && !description.isBlank()) ? description.trim() : key.replace('_', ' ');

        // Coalesce semantically matching misses into an existing active queue item instead of duplicating work.
        VisualAssetVectorIndex.SearchMatch queueHit = queueIndex.findBestMatch(key + " " + desc, null, "general", 0.75, 0.85);
        String targetQueueKey = (queueHit != null) ? queueHit.entry().key() : key;
        boolean coalesced = queueHit != null && !targetQueueKey.equals(key);

        String parsedAnchors = "[]";
        try {
            parsedAnchors = objectMapper.writeValueAsString(anchorNames != null ? anchorNames : List.of());
        } catch (Exception ignored) {
        }
        final String anchorsJson = parsedAnchors;
        // Retry once on concurrent insert race so parallel requests for the same
        // canonical_key never fail a lesson.
        for (int attempt = 0; attempt < 2; attempt++) {
            try {
                AssetBackfillQueueItem item = backfillQueueRepository.findById(targetQueueKey)
                        .map(existing -> {
                            existing.setMissCount(existing.getMissCount() + 1);
                            existing.setLastRequestedAt(OffsetDateTime.now());
                            if (!"PROCESSING".equals(existing.getStatus())) {
                                existing.setStatus("PENDING");
                            }
                            if (coalesced) {
                                existing.setPendingAliasesJson(appendPendingAlias(existing.getPendingAliasesJson(), key));
                            }
                            return existing;
                        })
                        .orElseGet(() -> {
                            AssetBackfillQueueItem created = new AssetBackfillQueueItem(key, desc, anchorsJson);
                            created.setRenderType(inferRenderType(key, desc, rasterEnabled));
                            return created;
                        });
                backfillQueueRepository.save(item);
                queueIndex.put(item.getCanonicalKey(), item.getDomainTag(), item.getPromptDescription(), java.util.Set.of(), null);
                return;
            } catch (Exception e) {
                if (attempt == 1) {
                    log.debug("Unable to queue asset backfill for {}: {}", key, e.getMessage());
                }
            }
        }
    }

    private String appendPendingAlias(String existingJson, String aliasKey) {
        try {
            List<String> list = (existingJson != null && !existingJson.isBlank())
                    ? new ArrayList<>(objectMapper.readValue(existingJson, STRING_LIST_TYPE))
                    : new ArrayList<>();
            if (!list.contains(aliasKey)) list.add(aliasKey);
            return objectMapper.writeValueAsString(list);
        } catch (Exception e) {
            return "[\"" + aliasKey + "\"]";
        }
    }
}
