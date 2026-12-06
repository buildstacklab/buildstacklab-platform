package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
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
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Synthesizes natural voice narration audio (MP3) via ElevenLabs when configured,
 * returning Optional.empty() gracefully so clients can fall back to browser speech.
 */
@Service
public class VoiceSynthesisService {

    private static final Logger log = LoggerFactory.getLogger(VoiceSynthesisService.class);
    private static final int MAX_CACHE_CLIPS = 64;
    private static final Pattern SAFE_VOICE_ID = Pattern.compile("^[A-Za-z0-9_-]{8,64}$");

    private final String apiKey;
    private final String defaultVoiceId;
    private final String modelId;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    private final Map<String, byte[]> audioCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
                    return size() > MAX_CACHE_CLIPS;
                }
            }
    );

    @Autowired
    public VoiceSynthesisService(
            @Value("${elevenlabs.api.key:${ELEVENLABS_API_KEY:}}") String apiKey,
            @Value("${elevenlabs.voice.id:JBFqnCBsd6RMkjVDRZzb}") String defaultVoiceId,
            @Value("${elevenlabs.model.id:eleven_turbo_v2_5}") String modelId,
            ObjectMapper objectMapper) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.defaultVoiceId = (defaultVoiceId == null || defaultVoiceId.isBlank()) ? "JBFqnCBsd6RMkjVDRZzb" : defaultVoiceId.trim();
        this.modelId = (modelId == null || modelId.isBlank()) ? "eleven_turbo_v2_5" : modelId.trim();
        this.objectMapper = objectMapper;
    }

    public boolean isConfigured() {
        return !apiKey.isBlank();
    }

    public Optional<byte[]> synthesizeSpeech(String rawText, String requestedVoiceId) {
        if (!isConfigured() || rawText == null || rawText.isBlank()) {
            return Optional.empty();
        }
        String text = rawText.trim();
        if (text.length() > 2500) {
            text = text.substring(0, 2500);
        }
        String voiceId = (requestedVoiceId != null && SAFE_VOICE_ID.matcher(requestedVoiceId.trim()).matches())
                ? requestedVoiceId.trim()
                : defaultVoiceId;

        String cacheKey = sha256(voiceId + ":" + modelId + ":" + text);
        byte[] cached = audioCache.get(cacheKey);
        if (cached != null) {
            return Optional.of(cached);
        }

        try {
            ObjectNode payload = objectMapper.createObjectNode();
            payload.put("text", text);
            payload.put("model_id", modelId);
            ObjectNode settings = payload.putObject("voice_settings");
            settings.put("stability", 0.45);
            settings.put("similarity_boost", 0.78);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.elevenlabs.io/v1/text-to-speech/" + voiceId))
                    .timeout(Duration.ofSeconds(20))
                    .header("xi-api-key", apiKey)
                    .header("Content-Type", "application/json")
                    .header("Accept", "audio/mpeg")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<byte[]> response = httpClient.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 200 && response.body() != null && response.body().length > 100) {
                audioCache.put(cacheKey, response.body());
                return Optional.of(response.body());
            }
            log.warn("ElevenLabs TTS returned HTTP {} (len={})", response.statusCode(),
                    response.body() != null ? response.body().length : 0);
        } catch (Exception e) {
            log.warn("ElevenLabs TTS request failed: {}", e.getMessage());
        }
        return Optional.empty();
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
