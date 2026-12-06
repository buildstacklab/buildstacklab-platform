package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.VoiceWordTimingDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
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
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Synthesizes natural voice narration audio (MP3) with word-level timestamps via ElevenLabs,
 * persisting generated clips to disk so restarts and replays spend zero duplicate API quota.
 */
@Service
public class VoiceSynthesisService {

    private static final Logger log = LoggerFactory.getLogger(VoiceSynthesisService.class);
    private static final int MAX_CACHE_CLIPS = 64;
    private static final Pattern SAFE_VOICE_ID = Pattern.compile("^[A-Za-z0-9_-]{8,64}$");

    private final String apiKey;
    private final String defaultVoiceId;
    private final String modelId;
    private final Path cacheDir;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    private final Map<String, TeachingVoiceAlignedDto> memoryCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, TeachingVoiceAlignedDto> eldest) {
                    return size() > MAX_CACHE_CLIPS;
                }
            }
    );

    @Autowired
    public VoiceSynthesisService(
            @Value("${elevenlabs.api.key:${ELEVENLABS_API_KEY:}}") String apiKey,
            @Value("${elevenlabs.voice.id:JBFqnCBsd6RMkjVDRZzb}") String defaultVoiceId,
            @Value("${elevenlabs.model.id:eleven_turbo_v2_5}") String modelId,
            @Value("${teaching.voice-cache-dir:./data/voice-cache}") String voiceCacheDir,
            ObjectMapper objectMapper) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.defaultVoiceId = (defaultVoiceId == null || defaultVoiceId.isBlank()) ? "JBFqnCBsd6RMkjVDRZzb" : defaultVoiceId.trim();
        this.modelId = (modelId == null || modelId.isBlank()) ? "eleven_turbo_v2_5" : modelId.trim();
        this.cacheDir = (voiceCacheDir == null || voiceCacheDir.isBlank())
                ? null
                : Paths.get(voiceCacheDir.trim()).toAbsolutePath().normalize();
        this.objectMapper = objectMapper;
    }

    public boolean isConfigured() {
        return !apiKey.isBlank();
    }

    /** Synthesizes raw MP3 bytes (backed by the unified aligned cache). */
    public Optional<byte[]> synthesizeSpeech(String rawText, String requestedVoiceId) {
        return synthesizeAlignedSpeech(rawText, requestedVoiceId).map(dto -> {
            try {
                return Base64.getDecoder().decode(dto.getAudioBase64());
            } catch (IllegalArgumentException e) {
                return null;
            }
        });
    }

    /** Synthesizes MP3 audio + word-level timestamps, checking RAM & disk cache before calling ElevenLabs. */
    public Optional<TeachingVoiceAlignedDto> synthesizeAlignedSpeech(String rawText, String requestedVoiceId) {
        if (rawText == null || rawText.isBlank()) {
            return Optional.empty();
        }
        String text = rawText.trim();
        if (text.length() > 2500) {
            text = text.substring(0, 2500);
        }
        String voiceId = (requestedVoiceId != null && SAFE_VOICE_ID.matcher(requestedVoiceId.trim()).matches())
                ? requestedVoiceId.trim()
                : defaultVoiceId;
        String cacheKey = buildCacheKey(voiceId, modelId, text);

        TeachingVoiceAlignedDto memHit = memoryCache.get(cacheKey);
        if (memHit != null && memHit.getAudioBase64() != null && !memHit.getAudioBase64().isBlank()) {
            return Optional.of(copyWithCachedFlag(memHit, true));
        }

        Optional<TeachingVoiceAlignedDto> diskHit = readFromDiskCache(cacheKey);
        if (diskHit.isPresent()) {
            memoryCache.put(cacheKey, diskHit.get());
            return Optional.of(copyWithCachedFlag(diskHit.get(), true));
        }

        if (!isConfigured()) {
            return Optional.empty();
        }

        try {
            ObjectNode payload = objectMapper.createObjectNode();
            payload.put("text", text);
            payload.put("model_id", modelId);
            ObjectNode settings = payload.putObject("voice_settings");
            settings.put("stability", 0.45);
            settings.put("similarity_boost", 0.78);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.elevenlabs.io/v1/text-to-speech/" + voiceId + "/with-timestamps"))
                    .timeout(Duration.ofSeconds(25))
                    .header("xi-api-key", apiKey)
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() == 200 && response.body() != null && !response.body().isBlank()) {
                JsonNode root = objectMapper.readTree(response.body());
                String audioBase64 = root.path("audio_base64").asText("");
                if (!audioBase64.isBlank()) {
                    JsonNode alignment = root.hasNonNull("alignment")
                            ? root.get("alignment")
                            : root.get("normalized_alignment");
                    List<VoiceWordTimingDto> words = extractWordTimings(alignment);
                    int durationMs = computeDurationMs(words, text);

                    TeachingVoiceAlignedDto dto = new TeachingVoiceAlignedDto(
                            audioBase64, "audio/mpeg", durationMs, false, words);
                    memoryCache.put(cacheKey, dto);
                    writeToDiskCache(cacheKey, dto);
                    return Optional.of(dto);
                }
            }
            log.warn("ElevenLabs /with-timestamps returned HTTP {}", response.statusCode());
        } catch (Exception e) {
            log.warn("ElevenLabs TTS request failed: {}", e.getMessage());
        }
        return Optional.empty();
    }

    String buildCacheKey(String voiceId, String activeModelId, String text) {
        return sha256(voiceId + ":" + activeModelId + ":" + text);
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

    private static int computeDurationMs(List<VoiceWordTimingDto> words, String text) {
        if (!words.isEmpty()) {
            int lastEnd = words.get(words.size() - 1).getEndMs();
            if (lastEnd > 0) {
                return lastEnd;
            }
        }
        int wordCount = Math.max(1, text.split("\\s+").length);
        return wordCount * 420;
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
                objectMapper.writeValue(tmp.toFile(), copyWithCachedFlag(dto, false));
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            } finally {
                Files.deleteIfExists(tmp);
            }
        } catch (Exception e) {
            log.warn("Failed persisting voice clip {}: {}", cacheKey, e.getMessage());
        }
    }

    private static TeachingVoiceAlignedDto copyWithCachedFlag(TeachingVoiceAlignedDto src, boolean cached) {
        return new TeachingVoiceAlignedDto(
                src.getAudioBase64(),
                src.getMimeType(),
                src.getDurationMs(),
                cached,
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
