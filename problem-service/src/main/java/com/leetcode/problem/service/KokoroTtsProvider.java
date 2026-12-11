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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Local CPU/GPU Kokoro-FastAPI TTS provider calling /dev/captioned_speech for MP3 + word timings.
 */
final class KokoroTtsProvider implements TtsProvider {

    private static final Logger log = LoggerFactory.getLogger(KokoroTtsProvider.class);
    private static final String MODEL_ID = "kokoro";
    private static final Pattern KOKORO_VOICE_PATTERN = Pattern.compile("^[a-z]{2}_[a-z0-9_]{1,32}$");

    private final URI endpointUri;
    private final String defaultVoice;
    private final Duration timeout;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    KokoroTtsProvider(String baseUrl, String defaultVoice, long timeoutMs, ObjectMapper objectMapper) {
        this(baseUrl, defaultVoice, timeoutMs, objectMapper, HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(5))
                .build());
    }

    KokoroTtsProvider(String baseUrl, String defaultVoice, long timeoutMs,
                      ObjectMapper objectMapper, HttpClient httpClient) {
        this.endpointUri = parseEndpoint(baseUrl);
        String trimmedVoice = defaultVoice == null ? "" : defaultVoice.trim().toLowerCase(Locale.ROOT);
        this.defaultVoice = KOKORO_VOICE_PATTERN.matcher(trimmedVoice).matches() ? trimmedVoice : "af_heart";
        this.timeout = Duration.ofMillis(Math.max(3000L, Math.min(120_000L, timeoutMs)));
        this.objectMapper = objectMapper;
        this.httpClient = httpClient;
    }

    private static URI parseEndpoint(String rawBaseUrl) {
        if (rawBaseUrl == null || rawBaseUrl.isBlank()) {
            return null;
        }
        String normalized = rawBaseUrl.trim().replaceAll("/+$", "");
        if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) {
            log.warn("Ignoring invalid Kokoro TTS URL (must start with http:// or https://)");
            return null;
        }
        try {
            return URI.create(normalized + "/dev/captioned_speech");
        } catch (IllegalArgumentException e) {
            log.warn("Ignoring malformed Kokoro TTS URL: {}", e.getMessage());
            return null;
        }
    }

    @Override
    public String id() {
        return "kokoro";
    }

    @Override
    public String modelId() {
        return MODEL_ID;
    }

    @Override
    public boolean isConfigured() {
        return endpointUri != null;
    }

    @Override
    public String resolveVoice(String requestedVoiceId) {
        if (requestedVoiceId == null || requestedVoiceId.isBlank()) {
            return defaultVoice;
        }
        String candidate = requestedVoiceId.trim().toLowerCase(Locale.ROOT);
        return KOKORO_VOICE_PATTERN.matcher(candidate).matches() ? candidate : defaultVoice;
    }

    @Override
    public Optional<TeachingVoiceAlignedDto> synthesize(String text, String resolvedVoiceId, double speed) {
        if (!isConfigured() || text == null || text.isBlank()) {
            return Optional.empty();
        }
        try {
            ObjectNode payload = objectMapper.createObjectNode();
            payload.put("model", MODEL_ID);
            payload.put("input", text);
            payload.put("voice", resolvedVoiceId);
            payload.put("speed", speed);
            payload.put("response_format", "mp3");
            payload.put("stream", false);
            payload.put("return_timestamps", true);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(endpointUri)
                    .timeout(timeout)
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(
                            objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() == 200 && response.body() != null && !response.body().isBlank()) {
                JsonNode root = objectMapper.readTree(response.body());
                String audioBase64 = root.path("audio").asText("");
                if (!audioBase64.isBlank()) {
                    String mimeType = root.path("audio_format").asText("audio/mpeg");
                    if (mimeType.isBlank()) {
                        mimeType = "audio/mpeg";
                    }
                    List<VoiceWordTimingDto> words = extractWordTimings(root.get("timestamps"));
                    int durationMs = VoiceSynthesisService.computeDurationMs(words, text, speed);
                    return Optional.of(new TeachingVoiceAlignedDto(
                            audioBase64, mimeType, durationMs, false, id(), resolvedVoiceId, words));
                }
            }
            log.warn("Kokoro /dev/captioned_speech returned HTTP {}", response.statusCode());
        } catch (Exception e) {
            log.warn("Kokoro TTS request failed: {}", e.getMessage());
        }
        return Optional.empty();
    }

    /** Single-pass O(N) conversion from Kokoro word timestamps (seconds) into millisecond spans. */
    static List<VoiceWordTimingDto> extractWordTimings(JsonNode timestampsNode) {
        List<VoiceWordTimingDto> words = new ArrayList<>();
        if (timestampsNode == null || !timestampsNode.isArray()) {
            return words;
        }
        for (JsonNode item : timestampsNode) {
            if (item == null || !item.isObject()) {
                continue;
            }
            String word = item.path("word").asText("");
            if (word.isBlank()) {
                continue;
            }
            int startMs = Math.max(0, (int) Math.round(item.path("start_time").asDouble(0.0) * 1000.0));
            int endMs = Math.max(startMs, (int) Math.round(item.path("end_time").asDouble(0.0) * 1000.0));
            words.add(new VoiceWordTimingDto(word.trim(), startMs, endMs));
        }
        return words;
    }
}
