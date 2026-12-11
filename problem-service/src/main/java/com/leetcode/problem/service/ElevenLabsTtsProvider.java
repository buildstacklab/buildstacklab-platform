package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.VoiceWordTimingDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Cloud ElevenLabs TTS provider with per-character alignment conversion.
 */
final class ElevenLabsTtsProvider implements TtsProvider {

    private static final Logger log = LoggerFactory.getLogger(ElevenLabsTtsProvider.class);
    private static final Pattern SAFE_VOICE_ID = Pattern.compile("^[A-Za-z0-9_-]{8,64}$");
    private static final Pattern KOKORO_STYLE_ID = Pattern.compile("^[a-z]{2}_[a-z0-9_]{1,32}$");

    private final String apiKey;
    private final String defaultVoiceId;
    private final String modelId;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    ElevenLabsTtsProvider(String apiKey, String defaultVoiceId, String modelId, ObjectMapper objectMapper) {
        this(apiKey, defaultVoiceId, modelId, objectMapper, HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_2)
                .connectTimeout(Duration.ofSeconds(10))
                .build());
    }

    ElevenLabsTtsProvider(String apiKey, String defaultVoiceId, String modelId,
                          ObjectMapper objectMapper, HttpClient httpClient) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.defaultVoiceId = (defaultVoiceId == null || defaultVoiceId.isBlank())
                ? "JBFqnCBsd6RMkjVDRZzb"
                : defaultVoiceId.trim();
        this.modelId = (modelId == null || modelId.isBlank()) ? "eleven_turbo_v2_5" : modelId.trim();
        this.objectMapper = objectMapper;
        this.httpClient = httpClient;
    }

    @Override
    public String id() {
        return "elevenlabs";
    }

    @Override
    public String modelId() {
        return modelId;
    }

    @Override
    public boolean isConfigured() {
        return !apiKey.isBlank();
    }

    @Override
    public String resolveVoice(String requestedVoiceId) {
        if (requestedVoiceId == null || requestedVoiceId.isBlank()) {
            return defaultVoiceId;
        }
        String trimmed = requestedVoiceId.trim();
        if (KOKORO_STYLE_ID.matcher(trimmed).matches()) {
            return defaultVoiceId;
        }
        return SAFE_VOICE_ID.matcher(trimmed).matches() ? trimmed : defaultVoiceId;
    }

    @Override
    public Optional<TeachingVoiceAlignedDto> synthesize(String text, String resolvedVoiceId, double speed) {
        if (!isConfigured() || text == null || text.isBlank()) {
            return Optional.empty();
        }
        try {
            ObjectNode payload = objectMapper.createObjectNode();
            payload.put("text", text);
            payload.put("model_id", modelId);
            ObjectNode settings = payload.putObject("voice_settings");
            settings.put("stability", 0.45);
            settings.put("similarity_boost", 0.78);
            if (Math.abs(speed - 1.0) >= 0.05) {
                settings.put("speed", Math.max(0.7, Math.min(1.2, speed)));
            }

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.elevenlabs.io/v1/text-to-speech/" + resolvedVoiceId + "/with-timestamps"))
                    .timeout(Duration.ofSeconds(25))
                    .header("xi-api-key", apiKey)
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(
                            objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() == 200 && response.body() != null && !response.body().isBlank()) {
                JsonNode root = objectMapper.readTree(response.body());
                String audioBase64 = root.path("audio_base64").asText("");
                if (!audioBase64.isBlank()) {
                    JsonNode alignment = root.hasNonNull("alignment")
                            ? root.get("alignment")
                            : root.get("normalized_alignment");
                    List<VoiceWordTimingDto> words = VoiceSynthesisService.extractWordTimings(alignment);
                    int durationMs = VoiceSynthesisService.computeDurationMs(words, text, speed);
                    return Optional.of(new TeachingVoiceAlignedDto(
                            audioBase64, "audio/mpeg", durationMs, false, id(), resolvedVoiceId, words));
                }
            }
            log.warn("ElevenLabs /with-timestamps returned HTTP {}", response.statusCode());
        } catch (Exception e) {
            log.warn("ElevenLabs TTS request failed: {}", e.getMessage());
        }
        return Optional.empty();
    }
}
