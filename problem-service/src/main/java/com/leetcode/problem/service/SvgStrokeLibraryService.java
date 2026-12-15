package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.VectorOpDto;
import com.leetcode.problem.model.CachedSvgIcon;
import com.leetcode.problem.repository.CachedSvgIconRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Fetches and caches lightweight public outline SVGs on demand and converts them into
 * normalized {@link VectorOpDto} strokes inside any target slot of a 400x300 whiteboard scene.
 */
@Service
public class SvgStrokeLibraryService {

    interface RemoteHttp {
        String get(String url) throws Exception;
    }

    private static final Logger log = LoggerFactory.getLogger(SvgStrokeLibraryService.class);
    private static final String ICONIFY_BASE = "https://api.iconify.design";
    private static final int MAX_MEMORY_ENTRIES = 128;
    private static final int MAX_SVG_BYTES = 65_536;
    private static final int MAX_OPS_PER_SUBJECT = 18;
    private static final Pattern SVG_OPEN_TAG = Pattern.compile("<svg\\b([^>]*)>", Pattern.CASE_INSENSITIVE);
    private static final Pattern TAG_TOKEN = Pattern.compile("<(/?)(g|path|circle|ellipse|rect|line|polyline|polygon)\\b([^>]*?)(/?)>", Pattern.CASE_INSENSITIVE);
    private static final Pattern ATTR_PAIR = Pattern.compile("([a-zA-Z_:][\\w:.-]*)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')");
    private static final Pattern TRANSLATE_FN = Pattern.compile("translate\\(\\s*([+-]?[\\d.]+)(?:[\\s,]+([+-]?[\\d.]+))?\\s*\\)", Pattern.CASE_INSENSITIVE);
    private static final Pattern NUMBER_TOKEN = Pattern.compile("[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?");

    private static final Map<String, Integer> PREFERRED_PREFIX_WEIGHTS = Map.ofEntries(
            Map.entry("iconoven", 100),
            Map.entry("lucide", 95),
            Map.entry("tabler", 92),
            Map.entry("iconoir", 88),
            Map.entry("solar", 85),
            Map.entry("material-symbols", 82),
            Map.entry("healthicons", 80),
            Map.entry("ph", 78),
            Map.entry("carbon", 76),
            Map.entry("mdi", 72),
            Map.entry("game-icons", 68)
    );
    private static final Set<String> PENALIZED_PREFIXES = Set.of(
            "noto", "noto-v1", "twemoji", "openmoji", "fluent-emoji", "fluent-emoji-flat",
            "emojione", "emojione-v1", "fxemoji", "uix", "uix-sharp", "uix-solid", "coolicons"
    );
    private static final Set<String> APPAREL_NOISE_WORDS = Set.of(
            "coat", "boot", "boots", "shoe", "shoes", "shirt", "hoodie", "jacket", "dress", "hat", "socks", "pants"
    );
    private static final Map<String, Integer> PATH_ARITY = Map.ofEntries(
            Map.entry("M", 2), Map.entry("L", 2), Map.entry("T", 2),
            Map.entry("H", 1), Map.entry("V", 1),
            Map.entry("S", 4), Map.entry("Q", 4),
            Map.entry("C", 6), Map.entry("A", 7), Map.entry("Z", 0)
    );

    private final RemoteHttp http;
    private final ObjectMapper objectMapper;
    private final Path cacheDir;
    private final CachedSvgIconRepository cachedSvgIconRepository;
    private final Map<String, String> svgCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
                    return size() > MAX_MEMORY_ENTRIES;
                }
            }
    );

    @Autowired
    public SvgStrokeLibraryService(
            @Value("${teaching.svg-cache-dir:./data/svg-cache}") String svgCacheDir,
            ObjectMapper objectMapper,
            @Autowired(required = false) CachedSvgIconRepository cachedSvgIconRepository) {
        this(defaultHttp(), svgCacheDir, objectMapper, cachedSvgIconRepository);
    }

    SvgStrokeLibraryService(RemoteHttp http, String svgCacheDir, ObjectMapper objectMapper) {
        this(http, svgCacheDir, objectMapper, null);
    }

    SvgStrokeLibraryService(
            RemoteHttp http,
            String svgCacheDir,
            ObjectMapper objectMapper,
            CachedSvgIconRepository cachedSvgIconRepository) {
        this.http = http;
        this.objectMapper = objectMapper;
        this.cacheDir = (svgCacheDir == null || svgCacheDir.isBlank()) ? null : Paths.get(svgCacheDir.trim());
        this.cachedSvgIconRepository = cachedSvgIconRepository;
    }

    private static RemoteHttp defaultHttp() {
        HttpClient client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_2)
                .connectTimeout(Duration.ofSeconds(3))
                .build();
        return url -> {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(4))
                    .header("Accept", "application/json, image/svg+xml")
                    .header("User-Agent", "BuildStackLab-Whiteboard/2.0")
                    .GET()
                    .build();
            HttpResponse<byte[]> resp = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300 || resp.body().length > MAX_SVG_BYTES) {
                return null;
            }
            return new String(resp.body(), StandardCharsets.UTF_8);
        };
    }

    /**
     * Resolves a concise subject query (e.g. "green frog", "mitochondria|battery") to normalized
     * {@link VectorOpDto} shapes fitted inside `(slotX, slotY, slotW, slotH)` of a 400x300 scene.
     */
    public List<VectorOpDto> resolveSubjectOps(
            String query, double slotX, double slotY, double slotW, double slotH, String color, int phase) {
        if (query == null || query.isBlank()) return List.of();
        for (String candidate : query.split("\\|")) {
            String normalizedQuery = sanitizeQuery(candidate);
            if (normalizedQuery.isEmpty()) continue;
            List<VectorOpDto> resolved = resolveSingleSubject(normalizedQuery, slotX, slotY, slotW, slotH, color, phase);
            if (!resolved.isEmpty()) return resolved;
        }
        return List.of();
    }

    private List<VectorOpDto> resolveSingleSubject(
            String normalizedQuery, double slotX, double slotY, double slotW, double slotH, String color, int phase) {
        SubjectIconRegistry.IconSpec spec = SubjectIconRegistry.resolve(normalizedQuery);
        // Scan multi-word queries right-to-left so phrases like "lidar sensor unit" still match "sensor".
        if (spec == null && normalizedQuery.contains(" ")) {
            String[] tokens = normalizedQuery.split(" ");
            for (int i = tokens.length - 1; i >= 0 && spec == null; i--) {
                spec = SubjectIconRegistry.resolve(tokens[i]);
            }
        }
        if (spec != null) {
            List<VectorOpDto> out = new ArrayList<>();
            if (!spec.primaryPaths().isEmpty()) {
                List<VectorOpDto> primary = parseSvgToVectorOps(
                        wrapPathsAsSvg(spec.primaryPaths()), slotX, slotY, slotW, slotH, color, phase);
                for (VectorOpDto op : primary) {
                    op.setFill(true);
                }
                out.addAll(primary);
            }
            if (!spec.detailPaths().isEmpty()) {
                List<VectorOpDto> detail = parseSvgToVectorOps(
                        wrapPathsAsSvg(spec.detailPaths()), slotX, slotY, slotW, slotH, color, Math.max(phase + 1, 1));
                for (VectorOpDto op : detail) {
                    op.setFill(false);
                }
                out.addAll(detail);
            }
            if (!out.isEmpty()) return out;
        }

        String rawSvg = null;
        CachedSvgIcon dbStamp = lookupCachedStamp(normalizedQuery);
        if (dbStamp != null) {
            if ("SPRITE_SVG".equalsIgnoreCase(dbStamp.getRenderMode())) {
                return List.of(toSpriteOp(dbStamp, slotX, slotY, slotW, slotH, phase));
            }
            rawSvg = dbStamp.getSvgXml();
        }
        if (rawSvg == null || rawSvg.isBlank()) {
            rawSvg = lookupOrFetchSvg(normalizedQuery);
        }
        if ((rawSvg == null || rawSvg.isBlank()) && normalizedQuery.contains(" ")) {
            String[] tokens = normalizedQuery.split(" ");
            String fallbackNoun = tokens[tokens.length - 1];
            if (!fallbackNoun.equals(normalizedQuery)) {
                CachedSvgIcon fallbackStamp = lookupCachedStamp(fallbackNoun);
                if (fallbackStamp != null && "SPRITE_SVG".equalsIgnoreCase(fallbackStamp.getRenderMode())) {
                    return List.of(toSpriteOp(fallbackStamp, slotX, slotY, slotW, slotH, phase));
                }
                rawSvg = (fallbackStamp != null) ? fallbackStamp.getSvgXml() : lookupOrFetchSvg(fallbackNoun);
            }
        }
        if (rawSvg == null || rawSvg.isBlank()) return List.of();
        return parseSvgToVectorOps(rawSvg, slotX, slotY, slotW, slotH, color, phase);
    }

    public record StampImportRequest(
            String queryKey,
            String normalizedQuery,
            String svgXml,
            String sourceProvider,
            String renderMode,
            String colorMode,
            String licenseSpdx,
            String attributionJson,
            String keywordsText) {}

    public int importStamps(List<StampImportRequest> stamps) {
        if (cachedSvgIconRepository == null || stamps == null || stamps.isEmpty()) return 0;
        List<CachedSvgIcon> entities = new ArrayList<>(stamps.size());
        for (StampImportRequest req : stamps) {
            if (req == null || req.queryKey() == null || req.queryKey().isBlank()
                    || req.svgXml() == null || !req.svgXml().contains("<svg")) {
                continue;
            }
            String cleanXml;
            try {
                cleanXml = new String(
                        SvgSanitizer.sanitize(req.svgXml().getBytes(StandardCharsets.UTF_8)),
                        StandardCharsets.UTF_8);
            } catch (Exception e) {
                log.debug("Rejected imported stamp {} by SvgSanitizer: {}", req.queryKey(), e.getMessage());
                continue;
            }
            CachedSvgIcon entity = new CachedSvgIcon(
                    req.queryKey(),
                    req.normalizedQuery() != null ? req.normalizedQuery() : req.queryKey(),
                    cleanXml);
            if (req.sourceProvider() != null) entity.setSourceProvider(req.sourceProvider());
            if (req.renderMode() != null) entity.setRenderMode(req.renderMode());
            if (req.colorMode() != null) entity.setColorMode(req.colorMode());
            entity.setLicenseSpdx(req.licenseSpdx());
            entity.setAttributionJson(req.attributionJson());
            String kw = req.keywordsText() != null ? req.keywordsText().trim() : "";
            entity.setKeywordsText(kw.isEmpty() ? null : " " + kw + " ");
            entities.add(entity);
            svgCache.put(req.queryKey(), cleanXml);
            if (req.normalizedQuery() != null) {
                svgCache.remove(shaKey(req.normalizedQuery()));
            }
        }
        cachedSvgIconRepository.saveAll(entities);
        return entities.size();
    }

    public java.util.Optional<byte[]> loadStampSvg(String queryKey) {
        if (queryKey == null || queryKey.isBlank() || !queryKey.matches("[A-Za-z0-9_-]{4,128}")) {
            return java.util.Optional.empty();
        }
        String mem = svgCache.get(queryKey);
        if (mem != null && mem.contains("<svg")) {
            return java.util.Optional.of(mem.getBytes(StandardCharsets.UTF_8));
        }
        if (cachedSvgIconRepository == null) return java.util.Optional.empty();
        return cachedSvgIconRepository.findById(queryKey)
                .map(CachedSvgIcon::getSvgXml)
                .filter(xml -> xml != null && xml.contains("<svg"))
                .map(xml -> {
                    svgCache.put(queryKey, xml);
                    return xml.getBytes(StandardCharsets.UTF_8);
                });
    }

    private static final Map<String, Integer> PROVIDER_PRIORITY = Map.of(
            "bioicons", 100,
            "nih_bioart", 95,
            "wikimedia_commons", 80,
            "openclipart", 75,
            "iconify", 60,
            "svg_stack", 40
    );

    private CachedSvgIcon lookupCachedStamp(String normalizedQuery) {
        if (cachedSvgIconRepository == null || normalizedQuery == null || normalizedQuery.isBlank()) return null;
        try {
            String key = shaKey(normalizedQuery);
            java.util.Optional<CachedSvgIcon> exact = cachedSvgIconRepository.findById(key);
            if (exact.isPresent()) return exact.get();

            java.util.Optional<CachedSvgIcon> byName = cachedSvgIconRepository.findFirstByNormalizedQueryIgnoreCase(normalizedQuery);
            if (byName.isPresent()) return byName.get();

            String[] tokens = normalizedQuery.split("\\s+");
            String token = tokens[tokens.length - 1];
            if (token.length() >= 3) {
                List<CachedSvgIcon> hits = cachedSvgIconRepository.findTop20ByKeywordsTextContainingIgnoreCase(" " + token + " ");
                if (!hits.isEmpty()) {
                    return hits.stream()
                            .max(java.util.Comparator.comparingInt(
                                    h -> PROVIDER_PRIORITY.getOrDefault(
                                            h.getSourceProvider() != null ? h.getSourceProvider().toLowerCase(Locale.ROOT) : "",
                                            50)))
                            .orElse(hits.get(0));
                }
            }
        } catch (Exception e) {
            log.debug("Stamp DB lookup failed for {}: {}", normalizedQuery, e.getMessage());
        }
        return null;
    }

    private static VectorOpDto toSpriteOp(
            CachedSvgIcon stamp, double slotX, double slotY, double slotW, double slotH, int phase) {
        VectorOpDto op = new VectorOpDto();
        op.setOp("sprite_svg");
        op.setD("/api/teaching-board/assets/svg-stamp/" + stamp.getQueryKey());
        op.setColorMode(stamp.getColorMode() != null ? stamp.getColorMode() : "MULTICOLOR");
        op.setX(Math.round(slotX));
        op.setY(Math.round(slotY));
        op.setW(Math.round(slotW));
        op.setH(Math.round(slotH));
        op.setPhase(phase);
        return op;
    }

    private static String wrapPathsAsSvg(List<String> paths) {
        StringBuilder sb = new StringBuilder("<svg viewBox=\"0 0 24 24\">");
        for (String d : paths) {
            sb.append("<path d=\"").append(d).append("\"/>");
        }
        sb.append("</svg>");
        return sb.toString();
    }

    String lookupOrFetchSvg(String normalizedQuery) {
        String key = shaKey(normalizedQuery);
        String mem = svgCache.get(key);
        if (mem != null) return mem.isEmpty() ? null : mem;

        // Check persistent DB cache (Tier 2) before disk/Iconify so fetched icons survive container restarts.
        if (cachedSvgIconRepository != null) {
            try {
                String dbSvg = cachedSvgIconRepository.findById(key).map(CachedSvgIcon::getSvgXml).orElse(null);
                if (dbSvg != null && dbSvg.contains("<svg")) {
                    svgCache.put(key, dbSvg);
                    return dbSvg;
                }
            } catch (Exception e) {
                log.debug("Unable to read DB SVG cache entry for {}: {}", normalizedQuery, e.getMessage());
            }
        }

        if (cacheDir != null) {
            try {
                Path cachedFile = cacheDir.resolve(key + ".svg");
                if (Files.isRegularFile(cachedFile)) {
                    String diskSvg = Files.readString(cachedFile, StandardCharsets.UTF_8);
                    if (diskSvg.contains("<svg")) {
                        svgCache.put(key, diskSvg);
                        return diskSvg;
                    }
                }
            } catch (Exception e) {
                log.debug("Unable to read SVG cache entry for {}: {}", normalizedQuery, e.getMessage());
            }
        }

        try {
            String encoded = URLEncoder.encode(normalizedQuery, StandardCharsets.UTF_8);
            String searchJson = http.get(ICONIFY_BASE + "/search?query=" + encoded + "&prefixes=lucide,tabler,ph,iconoir,mdi,game-icons,healthicons,carbon&limit=20");
            if (searchJson == null || !searchJson.contains("\"icons\":[") || searchJson.contains("\"icons\":[]")) {
                searchJson = http.get(ICONIFY_BASE + "/search?query=" + encoded + "&limit=16");
            }
            if (searchJson == null || searchJson.isBlank()) {
                svgCache.put(key, "");
                return null;
            }

            JsonNode root = objectMapper.readTree(searchJson);
            JsonNode iconsNode = root.get("icons");
            if (iconsNode == null || !iconsNode.isArray() || iconsNode.isEmpty()) {
                svgCache.put(key, "");
                return null;
            }

            List<String> candidates = new ArrayList<>(iconsNode.size());
            for (JsonNode n : iconsNode) {
                if (n.isTextual()) candidates.add(n.asText());
            }
            String bestId = pickBestIconId(candidates, normalizedQuery);
            if (bestId == null) {
                svgCache.put(key, "");
                return null;
            }

            int colon = bestId.indexOf(':');
            if (colon <= 0 || colon >= bestId.length() - 1) {
                svgCache.put(key, "");
                return null;
            }
            String svgUrl = ICONIFY_BASE + "/" + bestId.substring(0, colon) + "/" + bestId.substring(colon + 1) + ".svg";
            String svgXml = http.get(svgUrl);
            if (svgXml == null || !svgXml.contains("<svg")) {
                svgCache.put(key, "");
                return null;
            }

            svgCache.put(key, svgXml);
            // Persist newly fetched Iconify SVG to PostgreSQL/H2 so future lessons load it at 0 ms without external API calls.
            if (cachedSvgIconRepository != null) {
                try {
                    if (!cachedSvgIconRepository.existsById(key)) {
                        cachedSvgIconRepository.save(new CachedSvgIcon(key, normalizedQuery, svgXml));
                    }
                } catch (Exception e) {
                    log.debug("Unable to persist DB SVG cache entry for {}: {}", normalizedQuery, e.getMessage());
                }
            }
            if (cacheDir != null) {
                Files.createDirectories(cacheDir);
                Path target = cacheDir.resolve(key + ".svg");
                Path tmp = Files.createTempFile(cacheDir, key, ".tmp");
                try {
                    Files.writeString(tmp, svgXml, StandardCharsets.UTF_8);
                    Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                } finally {
                    Files.deleteIfExists(tmp);
                }
            }
            return svgXml;
        } catch (Exception e) {
            log.debug("SVG fetch skipped for '{}': {}", normalizedQuery, e.getMessage());
            return null;
        }
    }

    /** Ranks outline/clean line-art icon sets higher and filters out unrelated apparel/emoji hits. */
    static String pickBestIconId(List<String> candidates, String query) {
        if (candidates == null || candidates.isEmpty()) return null;
        String qLower = query.toLowerCase(Locale.ROOT);
        Set<String> queryWords = Set.of(qLower.split("\\s+"));

        String bestId = null;
        int bestScore = Integer.MIN_VALUE;
        for (String id : candidates) {
            int colon = id.indexOf(':');
            if (colon <= 0 || colon >= id.length() - 1) continue;
            String prefix = id.substring(0, colon).toLowerCase(Locale.ROOT);
            String name = id.substring(colon + 1).toLowerCase(Locale.ROOT);
            String[] nameParts = name.split("[-_]");

            boolean hasNoiseWord = false;
            for (String part : nameParts) {
                if (APPAREL_NOISE_WORDS.contains(part) && !queryWords.contains(part)) {
                    hasNoiseWord = true;
                    break;
                }
            }
            if (hasNoiseWord) continue;

            int score = PREFERRED_PREFIX_WEIGHTS.getOrDefault(prefix, PENALIZED_PREFIXES.contains(prefix) ? -80 : 25);
            if (name.contains("sharp") || name.contains("duotone") || name.contains("bold") || name.contains("solid") || name.contains("bulk")) score -= 18;
            if (name.contains("outline") || name.contains("broken") || name.contains("linear")) score += 20;
            if (name.equals(qLower.replace(' ', '-'))) score += 30;
            for (String qw : queryWords) {
                if (!qw.isEmpty() && name.contains(qw)) score += 12;
            }
            if (score > bestScore) {
                bestScore = score;
                bestId = id;
            }
        }
        return bestScore >= 0 ? bestId : null;
    }

    /** Converts `<svg>` primitives into normalized {@link VectorOpDto} entries mapped inside a target box. */
    public static List<VectorOpDto> parseSvgToVectorOps(
            String svgXml, double slotX, double slotY, double slotW, double slotH, String color, int phase) {
        if (svgXml == null || svgXml.isBlank()) return List.of();
        Matcher svgMatcher = SVG_OPEN_TAG.matcher(svgXml);
        if (!svgMatcher.find()) return List.of();

        Map<String, String> svgAttrs = parseAttrs(svgMatcher.group(1));
        double minX = 0, minY = 0;
        double vbW = parseNum(svgAttrs.get("width"), 24);
        double vbH = parseNum(svgAttrs.get("height"), 24);
        String vb = svgAttrs.get("viewbox");
        if (vb != null) {
            String[] parts = vb.trim().split("[\\s,]+");
            if (parts.length == 4) {
                double p2 = parseNum(parts[2], 0), p3 = parseNum(parts[3], 0);
                if (p2 > 0 && p3 > 0) {
                    minX = parseNum(parts[0], 0);
                    minY = parseNum(parts[1], 0);
                    vbW = p2;
                    vbH = p3;
                }
            }
        }

        double pad = Math.min(8, Math.min(slotW, slotH) * 0.08);
        double usableW = Math.max(20, slotW - pad * 2);
        double usableH = Math.max(20, slotH - pad * 2);
        double scale = Math.min(usableW / Math.max(1, vbW), usableH / Math.max(1, vbH));
        double ox = slotX + (slotW - vbW * scale) * 0.5;
        double oy = slotY + (slotH - vbH * scale) * 0.5;
        String safeColor = (color != null && !color.isBlank()) ? color.toLowerCase(Locale.ROOT) : "blue";
        int safePhase = Math.max(0, Math.min(2, phase));

        record GroupState(double tx, double ty, boolean fillNone) {}
        Deque<GroupState> stack = new ArrayDeque<>();
        boolean rootFillNone = "none".equalsIgnoreCase(svgAttrs.get("fill"));
        stack.push(new GroupState(0, 0, rootFillNone));

        List<VectorOpDto> ops = new ArrayList<>();
        Matcher tagMatcher = TAG_TOKEN.matcher(svgXml);
        while (tagMatcher.find() && ops.size() < MAX_OPS_PER_SUBJECT) {
            boolean closing = "/".equals(tagMatcher.group(1));
            String tag = tagMatcher.group(2).toLowerCase(Locale.ROOT);
            String attrRaw = tagMatcher.group(3);
            boolean selfClosing = "/".equals(tagMatcher.group(4));

            if ("g".equals(tag)) {
                if (closing) {
                    if (stack.size() > 1) stack.pop();
                } else if (!selfClosing) {
                    Map<String, String> attrs = parseAttrs(attrRaw);
                    GroupState top = stack.peek();
                    double[] tr = parseTranslate(attrs.get("transform"));
                    String fillAttr = attrs.get("fill");
                    boolean fillNone = fillAttr != null ? "none".equalsIgnoreCase(fillAttr) : top.fillNone();
                    stack.push(new GroupState(top.tx() + tr[0], top.ty() + tr[1], fillNone));
                }
                continue;
            }
            if (closing) continue;

            GroupState cur = stack.peek();
            Map<String, String> attrs = parseAttrs(attrRaw);
            String fillAttr = attrs.get("fill");
            boolean outlineOnly = cur.fillNone() && (fillAttr == null || "none".equalsIgnoreCase(fillAttr));
            if (fillAttr != null && "none".equalsIgnoreCase(fillAttr)) outlineOnly = true;
            boolean useFill = !outlineOnly && fillAttr != null && !"currentcolor".equalsIgnoreCase(fillAttr);
            double localOx = ox + cur.tx() * scale;
            double localOy = oy + cur.ty() * scale;

            VectorOpDto op = switch (tag) {
                case "path" -> buildPathOp(attrs.get("d"), minX, minY, scale, localOx, localOy, safeColor, useFill, safePhase);
                case "circle" -> buildEllipseOp(
                        parseNum(attrs.get("cx"), 0), parseNum(attrs.get("cy"), 0),
                        parseNum(attrs.get("r"), 4) * 2, parseNum(attrs.get("r"), 4) * 2,
                        "circle", minX, minY, scale, localOx, localOy, safeColor, useFill, safePhase);
                case "ellipse" -> buildEllipseOp(
                        parseNum(attrs.get("cx"), 0), parseNum(attrs.get("cy"), 0),
                        parseNum(attrs.get("rx"), 6) * 2, parseNum(attrs.get("ry"), 4) * 2,
                        "ellipse", minX, minY, scale, localOx, localOy, safeColor, useFill, safePhase);
                case "rect" -> buildRectOp(attrs, minX, minY, scale, localOx, localOy, safeColor, useFill, safePhase);
                case "line" -> buildLineOp(attrs, minX, minY, scale, localOx, localOy, safeColor, safePhase);
                case "polyline", "polygon" -> buildPolyOp(attrs.get("points"), "polygon".equals(tag), minX, minY, scale, localOx, localOy, safeColor, useFill, safePhase);
                default -> null;
            };
            if (op != null) ops.add(op);
        }
        // Promote the primary silhouette (longest path) so Tier-2 Iconify icons get the 2.4px outer stroke + 12% tint.
        boolean anyFilled = ops.stream().anyMatch(VectorOpDto::isFill);
        if (!anyFilled && !ops.isEmpty()) {
            VectorOpDto primaryCandidate = ops.get(0);
            int maxLen = -1;
            for (VectorOpDto o : ops) {
                if ("path".equals(o.getOp()) && o.getD() != null && o.getD().length() > maxLen) {
                    maxLen = o.getD().length();
                    primaryCandidate = o;
                }
            }
            primaryCandidate.setFill(true);
        }
        return ops;
    }

    private static VectorOpDto buildPathOp(
            String rawD, double minX, double minY, double scale, double ox, double oy, String color, boolean fill, int phase) {
        String scaled = scaleSvgPathD(rawD, minX, minY, scale, ox, oy);
        if (scaled.isEmpty() || scaled.length() > 1950) return null;
        VectorOpDto op = new VectorOpDto();
        op.setOp("path");
        op.setD(scaled);
        op.setColor(color);
        op.setFill(fill);
        op.setPhase(phase);
        return op;
    }

    private static VectorOpDto buildEllipseOp(
            double cx, double cy, double w, double h, String kind,
            double minX, double minY, double scale, double ox, double oy, String color, boolean fill, int phase) {
        if (w <= 0 || h <= 0) return null;
        VectorOpDto op = new VectorOpDto();
        op.setOp(kind);
        op.setX(round2((cx - minX) * scale + ox));
        op.setY(round2((cy - minY) * scale + oy));
        op.setW(Math.max(3, round2(w * scale)));
        op.setH(Math.max(3, round2(h * scale)));
        op.setColor(color);
        op.setFill(fill);
        op.setPhase(phase);
        return op;
    }

    private static VectorOpDto buildRectOp(
            Map<String, String> attrs, double minX, double minY, double scale, double ox, double oy, String color, boolean fill, int phase) {
        double rw = parseNum(attrs.get("width"), 0) * scale;
        double rh = parseNum(attrs.get("height"), 0) * scale;
        if (rw <= 1 || rh <= 1) return null;
        VectorOpDto op = new VectorOpDto();
        op.setOp("rect");
        op.setX(round2((parseNum(attrs.get("x"), 0) - minX) * scale + ox));
        op.setY(round2((parseNum(attrs.get("y"), 0) - minY) * scale + oy));
        op.setW(round2(rw));
        op.setH(round2(rh));
        op.setColor(color);
        op.setFill(fill);
        op.setPhase(phase);
        return op;
    }

    private static VectorOpDto buildLineOp(
            Map<String, String> attrs, double minX, double minY, double scale, double ox, double oy, String color, int phase) {
        VectorOpDto op = new VectorOpDto();
        op.setOp("line");
        op.setX(round2((parseNum(attrs.get("x1"), 0) - minX) * scale + ox));
        op.setY(round2((parseNum(attrs.get("y1"), 0) - minY) * scale + oy));
        op.setX2(round2((parseNum(attrs.get("x2"), 0) - minX) * scale + ox));
        op.setY2(round2((parseNum(attrs.get("y2"), 0) - minY) * scale + oy));
        op.setColor(color);
        op.setPhase(phase);
        return op;
    }

    private static VectorOpDto buildPolyOp(
            String pointsRaw, boolean closed, double minX, double minY, double scale, double ox, double oy, String color, boolean fill, int phase) {
        if (pointsRaw == null || pointsRaw.isBlank()) return null;
        List<Double> pts = new ArrayList<>();
        Matcher m = NUMBER_TOKEN.matcher(pointsRaw);
        while (m.find() && pts.size() < 62) {
            double x = parseNum(m.group(), 0);
            if (!m.find()) break;
            double y = parseNum(m.group(), 0);
            pts.add(round2((x - minX) * scale + ox));
            pts.add(round2((y - minY) * scale + oy));
        }
        if (pts.size() < 4) return null;
        if (closed) {
            pts.add(pts.get(0));
            pts.add(pts.get(1));
        }
        VectorOpDto op = new VectorOpDto();
        op.setOp("poly");
        op.setPoints(pts);
        op.setColor(color);
        op.setFill(closed && fill);
        op.setPhase(phase);
        return op;
    }

    /** Uniformly scales and translates SVG path `d` commands, preserving compact SVGO arc flags. */
    static String scaleSvgPathD(String d, double minX, double minY, double scale, double ox, double oy) {
        if (d == null || d.isBlank()) return "";
        StringBuilder out = new StringBuilder(d.length() + 16);
        int i = 0;
        int n = d.length();
        char cmd = 0;
        int argIdx = 0;
        boolean seenCmd = false;
        boolean isFirstMoveCmd = false;

        while (i < n) {
            char ch = d.charAt(i);
            if (ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r' || ch == ',') {
                i++;
                continue;
            }
            if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) {
                isFirstMoveCmd = !seenCmd && Character.toUpperCase(ch) == 'M';
                seenCmd = true;
                cmd = ch;
                argIdx = 0;
                if (!out.isEmpty()) out.append(' ');
                out.append(cmd);
                i++;
                continue;
            }
            char upper = Character.toUpperCase(cmd);
            int arity = PATH_ARITY.getOrDefault(String.valueOf(upper), 2);
            int mod = arity > 0 ? argIdx % arity : 0;

            // Compressed SVGO arc flags can appear as single adjacent bits '01' without spaces
            if (upper == 'A' && (mod == 3 || mod == 4) && (ch == '0' || ch == '1')) {
                out.append(' ').append(ch);
                i++;
                argIdx++;
                continue;
            }

            Matcher numMatcher = NUMBER_TOKEN.matcher(d);
            numMatcher.region(i, n);
            if (!numMatcher.lookingAt()) {
                i++;
                continue;
            }
            double val = Double.parseDouble(numMatcher.group());
            i = numMatcher.end();

            // Per SVG spec, a leading lowercase 'm' at path start treats its first (x,y) pair as absolute
            boolean isRel = cmd != upper && !(isFirstMoveCmd && argIdx < 2);
            double scaled = switch (upper) {
                case 'H' -> isRel ? val * scale : (val - minX) * scale + ox;
                case 'V' -> isRel ? val * scale : (val - minY) * scale + oy;
                case 'A' -> {
                    if (mod == 0 || mod == 1) yield val * scale;
                    if (mod == 5) yield isRel ? val * scale : (val - minX) * scale + ox;
                    if (mod == 6) yield isRel ? val * scale : (val - minY) * scale + oy;
                    yield val;
                }
                default -> (mod % 2 == 0)
                        ? (isRel ? val * scale : (val - minX) * scale + ox)
                        : (isRel ? val * scale : (val - minY) * scale + oy);
            };
            out.append(' ').append(formatCompact(scaled));
            argIdx++;
        }
        return out.toString().trim();
    }

    private static String sanitizeQuery(String raw) {
        if (raw == null) return "";
        String clean = raw.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\s-]", " ").replaceAll("\\s+", " ").trim();
        return clean.length() > 36 ? clean.substring(0, 36).trim() : clean;
    }

    private static Map<String, String> parseAttrs(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        Map<String, String> map = new LinkedHashMap<>();
        Matcher m = ATTR_PAIR.matcher(raw);
        while (m.find()) {
            String key = m.group(1).toLowerCase(Locale.ROOT);
            String val = m.group(2) != null ? m.group(2) : (m.group(3) != null ? m.group(3) : "");
            map.put(key, val.trim());
        }
        return map;
    }

    private static double[] parseTranslate(String transform) {
        if (transform == null || transform.isBlank()) return new double[]{0, 0};
        Matcher m = TRANSLATE_FN.matcher(transform);
        if (!m.find()) return new double[]{0, 0};
        double tx = parseNum(m.group(1), 0);
        double ty = m.group(2) != null ? parseNum(m.group(2), 0) : 0;
        return new double[]{tx, ty};
    }

    private static double parseNum(String raw, double fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String trimmed = raw.trim().toLowerCase(Locale.ROOT);
        if (trimmed.endsWith("em") || trimmed.endsWith("rem") || trimmed.endsWith("%")) return fallback;
        String clean = trimmed.replaceAll("px$", "");
        try {
            double v = Double.parseDouble(clean);
            return Double.isFinite(v) ? v : fallback;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static String formatCompact(double v) {
        double r = round2(v);
        if (Math.abs(r - Math.rint(r)) < 1e-6) {
            return Long.toString(Math.round(r));
        }
        return Double.toString(r);
    }

    private static String shaKey(String raw) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(hash).substring(0, 24);
        } catch (Exception e) {
            return Integer.toHexString(raw.hashCode());
        }
    }
}
