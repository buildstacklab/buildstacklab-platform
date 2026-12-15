package com.leetcode.problem.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.TeachingVoiceCatalogDto;
import com.leetcode.problem.dto.TeachingVoiceOptionDto;
import com.leetcode.problem.dto.TeachingVoiceRequest;
import com.leetcode.problem.dto.VoiceWordTimingDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Orchestrates local Kokoro and optional ElevenLabs TTS providers with a shared
 * SHA-256 disk + memory LRU cache and singleflight in-flight deduplication.
 */
@Service
public class VoiceSynthesisService {

    private static final Logger log = LoggerFactory.getLogger(VoiceSynthesisService.class);
    private static final int MAX_CACHE_CLIPS = 64;
    private static final int MAX_TEXT_CHARS = 2500;
    private static final String VOICE_PRESETS_RESOURCE = "/tts/voice-presets.json";

    private final List<TtsProvider> providers;
    private final Map<String, TtsProvider> providerById;
    private final Path cacheDir;
    private final ObjectMapper objectMapper;
    private final List<TeachingVoiceOptionDto> voicePresets;

    private final ConcurrentHashMap<String, CompletableFuture<Optional<TeachingVoiceAlignedDto>>> inFlight =
            new ConcurrentHashMap<>();

    private final Map<String, TeachingVoiceAlignedDto> memoryCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, TeachingVoiceAlignedDto> eldest) {
                    return size() > MAX_CACHE_CLIPS;
                }
            }
    );

    public VoiceSynthesisService(String apiKey, String defaultVoiceId, String modelId,
                                 String voiceCacheDir, ObjectMapper objectMapper) {
        this("elevenlabs", "", "af_heart", 60_000L, apiKey, defaultVoiceId, modelId, voiceCacheDir, objectMapper);
    }

    public VoiceSynthesisService(String providerOrderRaw, String kokoroUrl, String kokoroDefaultVoice, long kokoroTimeoutMs,
                                 String apiKey, String defaultVoiceId, String modelId,
                                 String voiceCacheDir, ObjectMapper objectMapper) {
        this(providerOrderRaw, "", "local-piper-key", "en_US-lessac-medium", 10_000L, kokoroUrl, kokoroDefaultVoice, kokoroTimeoutMs,
                apiKey, defaultVoiceId, modelId, voiceCacheDir, objectMapper);
    }

    @Autowired
    public VoiceSynthesisService(
            @Value("${tts.provider-order:piper,kokoro,elevenlabs}") String providerOrderRaw,
            @Value("${piper.tts.url:}") String piperUrl,
            @Value("${piper.tts.api-key:${PIPER_API_KEY:local-piper-key}}") String piperApiKey,
            @Value("${piper.tts.voice:en_US-lessac-medium}") String piperDefaultVoice,
            @Value("${piper.tts.timeout-ms:10000}") long piperTimeoutMs,
            @Value("${kokoro.tts.url:}") String kokoroUrl,
            @Value("${kokoro.tts.voice:af_heart}") String kokoroDefaultVoice,
            @Value("${kokoro.tts.timeout-ms:60000}") long kokoroTimeoutMs,
            @Value("${elevenlabs.api.key:${ELEVENLABS_API_KEY:}}") String apiKey,
            @Value("${elevenlabs.voice.id:JBFqnCBsd6RMkjVDRZzb}") String defaultVoiceId,
            @Value("${elevenlabs.model.id:eleven_turbo_v2_5}") String modelId,
            @Value("${teaching.voice-cache-dir:./data/voice-cache}") String voiceCacheDir,
            ObjectMapper objectMapper) {
        this(
                orderProviders(
                        providerOrderRaw,
                        new OpenAiSpeechTtsProvider("piper", piperUrl, piperApiKey, piperDefaultVoice, piperTimeoutMs, objectMapper),
                        new KokoroTtsProvider(kokoroUrl, kokoroDefaultVoice, kokoroTimeoutMs, objectMapper),
                        new ElevenLabsTtsProvider(apiKey, defaultVoiceId, modelId, objectMapper)
                ),
                voiceCacheDir,
                objectMapper
        );
    }

    VoiceSynthesisService(List<TtsProvider> providers, String voiceCacheDir, ObjectMapper objectMapper) {
        this.providers = List.copyOf(providers);
        Map<String, TtsProvider> byId = new LinkedHashMap<>();
        for (TtsProvider provider : this.providers) {
            byId.put(provider.id(), provider);
        }
        this.providerById = Collections.unmodifiableMap(byId);
        this.cacheDir = (voiceCacheDir == null || voiceCacheDir.isBlank())
                ? null
                : Paths.get(voiceCacheDir.trim()).toAbsolutePath().normalize();
        this.objectMapper = objectMapper;
        this.voicePresets = loadVoicePresets(objectMapper);
    }

    private static List<TtsProvider> orderProviders(String orderRaw, TtsProvider... candidates) {
        Map<String, TtsProvider> available = new LinkedHashMap<>();
        for (TtsProvider c : candidates) {
            available.put(c.id(), c);
        }
        List<TtsProvider> ordered = new ArrayList<>();
        if (orderRaw != null && !orderRaw.isBlank()) {
            for (String token : orderRaw.split(",")) {
                String id = token.trim().toLowerCase(Locale.ROOT);
                TtsProvider p = available.get(id);
                if (p != null && !ordered.contains(p)) {
                    ordered.add(p);
                }
            }
        }
        for (TtsProvider fallback : candidates) {
            if (!ordered.contains(fallback)) {
                ordered.add(fallback);
            }
        }
        return ordered;
    }

    private static List<TeachingVoiceOptionDto> loadVoicePresets(ObjectMapper mapper) {
        try (InputStream in = VoiceSynthesisService.class.getResourceAsStream(VOICE_PRESETS_RESOURCE)) {
            if (in == null) {
                return List.of();
            }
            return List.copyOf(mapper.readValue(in, new TypeReference<>() {}));
        } catch (Exception e) {
            log.warn("Could not load voice presets resource: {}", e.getMessage());
            return List.of();
        }
    }

    public boolean isConfigured() {
        return providers.stream().anyMatch(TtsProvider::isConfigured);
    }

    public TeachingVoiceCatalogDto getVoiceCatalog() {
        Optional<TtsProvider> active = providers.stream().filter(TtsProvider::isConfigured).findFirst();
        if (active.isEmpty()) {
            return new TeachingVoiceCatalogDto(false, "browser", "", List.of());
        }
        TtsProvider primary = active.get();
        List<TeachingVoiceOptionDto> matchingPresets = voicePresets.stream()
                .filter(v -> primary.id().equalsIgnoreCase(v.getProvider()))
                .toList();
        return new TeachingVoiceCatalogDto(
                true,
                primary.id(),
                primary.resolveVoice(null),
                matchingPresets
        );
    }

    /** Synthesizes raw MP3 bytes (backed by the unified aligned cache). */
    public Optional<byte[]> synthesizeSpeech(String rawText, String requestedVoiceId) {
        return synthesizeSpeech(new TeachingVoiceRequest(rawText, requestedVoiceId));
    }

    public Optional<byte[]> synthesizeSpeech(TeachingVoiceRequest request) {
        return synthesizeAlignedSpeech(request).map(dto -> {
            try {
                return Base64.getDecoder().decode(dto.getAudioBase64());
            } catch (IllegalArgumentException e) {
                return null;
            }
        });
    }

    public Optional<TeachingVoiceAlignedDto> synthesizeAlignedSpeech(String rawText, String requestedVoiceId) {
        return synthesizeAlignedSpeech(new TeachingVoiceRequest(rawText, requestedVoiceId));
    }

    /**
     * Synthesizes audio + word-level timestamps using cache -> singleflight -> ordered provider chain.
     */
    public Optional<TeachingVoiceAlignedDto> synthesizeAlignedSpeech(TeachingVoiceRequest request) {
        if (request == null) {
            return Optional.empty();
        }
        String text = normalizeNarrationText(request.getText());
        if (text.isEmpty()) {
            return Optional.empty();
        }
        double speed = clampSpeed(request.getSpeed());
        List<TtsProvider> candidates = resolveCandidateProviders(request.getProvider());

        // Fast-path cache lookup across ordered candidate providers before running live inference
        for (TtsProvider provider : candidates) {
            String resolvedVoice = provider.resolveVoice(request.getVoiceId());
            String cacheKey = buildCacheKey(provider.id(), resolvedVoice, provider.modelId(), speed, text);
            Optional<TeachingVoiceAlignedDto> cachedHit = lookupCache(cacheKey, provider.id(), resolvedVoice);
            if (cachedHit.isPresent()) {
                return cachedHit;
            }
        }

        // Live synthesis fallback chain with in-flight singleflight deduplication
        for (TtsProvider provider : candidates) {
            if (!provider.isConfigured()) {
                continue;
            }
            String resolvedVoice = provider.resolveVoice(request.getVoiceId());
            String cacheKey = buildCacheKey(provider.id(), resolvedVoice, provider.modelId(), speed, text);
            Optional<TeachingVoiceAlignedDto> synthesized = synthesizeSingleflight(provider, text, resolvedVoice, speed, cacheKey);
            if (synthesized.isPresent()) {
                return synthesized;
            }
        }
        return Optional.empty();
    }

    private Optional<TeachingVoiceAlignedDto> lookupCache(String cacheKey, String providerId, String voiceId) {
        TeachingVoiceAlignedDto memHit = memoryCache.get(cacheKey);
        if (memHit != null && memHit.getAudioBase64() != null && !memHit.getAudioBase64().isBlank()) {
            return Optional.of(copyWithMetadata(memHit, true, providerId, voiceId));
        }
        Optional<TeachingVoiceAlignedDto> diskHit = readFromDiskCache(cacheKey);
        if (diskHit.isPresent()) {
            TeachingVoiceAlignedDto normalized = copyWithMetadata(diskHit.get(), false, providerId, voiceId);
            memoryCache.put(cacheKey, normalized);
            return Optional.of(copyWithMetadata(normalized, true, providerId, voiceId));
        }
        return Optional.empty();
    }

    private Optional<TeachingVoiceAlignedDto> synthesizeSingleflight(
            TtsProvider provider, String text, String voiceId, double speed, String cacheKey) {
        CompletableFuture<Optional<TeachingVoiceAlignedDto>> created = new CompletableFuture<>();
        CompletableFuture<Optional<TeachingVoiceAlignedDto>> existing = inFlight.putIfAbsent(cacheKey, created);
        if (existing != null) {
            return existing.join().map(dto -> copyWithMetadata(dto, true, provider.id(), voiceId));
        }
        try {
            Optional<TeachingVoiceAlignedDto> fresh = provider.synthesize(text, voiceId, speed);
            if (fresh.isPresent()) {
                TeachingVoiceAlignedDto stored = copyWithMetadata(fresh.get(), false, provider.id(), voiceId);
                memoryCache.put(cacheKey, stored);
                writeToDiskCache(cacheKey, stored);
                created.complete(Optional.of(stored));
                return Optional.of(stored);
            }
            created.complete(Optional.empty());
            return Optional.empty();
        } catch (Throwable t) {
            created.complete(Optional.empty());
            return Optional.empty();
        } finally {
            inFlight.remove(cacheKey, created);
        }
    }

    private List<TtsProvider> resolveCandidateProviders(String requestedProvider) {
        if (requestedProvider != null && !requestedProvider.isBlank()) {
            String normalized = requestedProvider.trim().toLowerCase(Locale.ROOT);
            if (!"auto".equals(normalized)) {
                TtsProvider match = providerById.get(normalized);
                return match != null ? List.of(match) : List.of();
            }
        }
        return providers;
    }

    static String normalizeNarrationText(String rawText) {
        if (rawText == null) {
            return "";
        }
        String collapsed = rawText.trim().replaceAll("[ \\t\\x0B\\f\\r]+", " ");
        if (collapsed.length() > MAX_TEXT_CHARS) {
            collapsed = collapsed.substring(0, MAX_TEXT_CHARS).trim();
        }
        return collapsed;
    }

    static double clampSpeed(Double requestedSpeed) {
        if (requestedSpeed == null || !Double.isFinite(requestedSpeed)) {
            return 1.0;
        }
        return Math.round(Math.max(0.5, Math.min(2.0, requestedSpeed)) * 100.0) / 100.0;
    }

    String buildCacheKey(String voiceId, String activeModelId, String text) {
        return sha256(voiceId + ":" + activeModelId + ":" + text);
    }

    String buildCacheKey(String providerId, String voiceId, String activeModelId, double speed, String text) {
        if ("elevenlabs".equals(providerId) && Math.abs(speed - 1.0) < 0.001) {
            return buildCacheKey(voiceId, activeModelId, text);
        }
        String speedToken = String.format(Locale.ROOT, "%.2f", speed);
        return sha256(providerId + ":" + voiceId + ":" + activeModelId + ":" + speedToken + ":" + text);
    }

    /** Converts ElevenLabs per-character alignment arrays into compact word-level timing spans. */
    static List<VoiceWordTimingDto> extractWordTimings(JsonNode alignment) {
        List<VoiceWordTimingDto> words = new ArrayList<>();
        if (alignment == null || !alignment.isObject()) {
            return words;
        }
        JsonNode charsNode = alignment.get("characters");
        JsonNode startsNode = alignment.get("character_start_times_seconds");
        JsonNode endsNode = alignment.get("character_end_times_seconds");
        if (charsNode == null || !charsNode.isArray()
                || startsNode == null || !startsNode.isArray()
                || endsNode == null || !endsNode.isArray()) {
            return words;
        }

        int n = Math.min(charsNode.size(), Math.min(startsNode.size(), endsNode.size()));
        StringBuilder curWord = new StringBuilder();
        int curStartMs = -1;
        int curEndMs = 0;

        for (int i = 0; i < n; i++) {
            String ch = charsNode.get(i).asText("");
            int sMs = (int) Math.round(startsNode.get(i).asDouble(0.0) * 1000.0);
            int eMs = (int) Math.round(endsNode.get(i).asDouble(0.0) * 1000.0);
            boolean whitespace = ch.isEmpty() || Character.isWhitespace(ch.charAt(0));

            if (whitespace) {
                if (!curWord.isEmpty()) {
                    words.add(new VoiceWordTimingDto(curWord.toString(), Math.max(0, curStartMs), Math.max(curStartMs, curEndMs)));
                    curWord.setLength(0);
                    curStartMs = -1;
                }
            } else {
                if (curStartMs < 0) {
                    curStartMs = sMs;
                }
                curEndMs = Math.max(curEndMs, eMs);
                curWord.append(ch);
            }
        }
        if (!curWord.isEmpty()) {
            words.add(new VoiceWordTimingDto(curWord.toString(), Math.max(0, curStartMs), Math.max(curStartMs, curEndMs)));
        }
        return words;
    }

    static int computeDurationMs(List<VoiceWordTimingDto> words, String text, double speed) {
        if (words != null && !words.isEmpty()) {
            int lastEnd = words.get(words.size() - 1).getEndMs();
            if (lastEnd > 0) {
                return lastEnd;
            }
        }
        int wordCount = Math.max(1, text.split("\\s+").length);
        return (int) Math.round((wordCount * 420.0) / Math.max(0.5, speed));
    }

    Optional<TeachingVoiceAlignedDto> readFromDiskCache(String cacheKey) {
        if (cacheDir == null) return Optional.empty();
        try {
            Path file = cacheDir.resolve(cacheKey + ".json");
            if (!Files.isRegularFile(file)) return Optional.empty();
            TeachingVoiceAlignedDto loaded = objectMapper.readValue(file.toFile(), TeachingVoiceAlignedDto.class);
            if (loaded != null && loaded.getAudioBase64() != null && !loaded.getAudioBase64().isBlank()) {
                return Optional.of(loaded);
            }
        } catch (Exception e) {
            log.warn("Failed reading cached voice clip {}: {}", cacheKey, e.getMessage());
        }
        return Optional.empty();
    }

    void writeToDiskCache(String cacheKey, TeachingVoiceAlignedDto dto) {
        if (cacheDir == null || dto == null) return;
        try {
            Files.createDirectories(cacheDir);
            Path target = cacheDir.resolve(cacheKey + ".json");
            Path tmp = Files.createTempFile(cacheDir, cacheKey + ".", ".tmp");
            try {
                objectMapper.writeValue(tmp.toFile(), copyWithMetadata(dto, false, dto.getProvider(), dto.getVoiceId()));
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(tmp);
            }
        } catch (Exception e) {
            log.warn("Failed persisting voice clip {}: {}", cacheKey, e.getMessage());
        }
    }

    private static TeachingVoiceAlignedDto copyWithMetadata(
            TeachingVoiceAlignedDto src, boolean cached, String fallbackProvider, String fallbackVoiceId) {
        String resolvedProvider = (src.getProvider() != null && !src.getProvider().isBlank())
                ? src.getProvider()
                : fallbackProvider;
        String resolvedVoice = (src.getVoiceId() != null && !src.getVoiceId().isBlank())
                ? src.getVoiceId()
                : fallbackVoiceId;
        return new TeachingVoiceAlignedDto(
                src.getAudioBase64(),
                src.getMimeType(),
                src.getDurationMs(),
                cached,
                resolvedProvider,
                resolvedVoice,
                src.getWords()
        );
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(input.hashCode());
        }
    }
}
