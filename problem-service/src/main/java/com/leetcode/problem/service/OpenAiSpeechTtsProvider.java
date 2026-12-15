package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Lightweight OpenAI-compatible {@code /v1/audio/speech} TTS adapter (Piper / LinnetTTS sidecar).
 * Requests WAV audio, parses exact duration from the RIFF header, and emits weighted word timings.
 */
final class OpenAiSpeechTtsProvider implements TtsProvider {

    private static final Logger log = LoggerFactory.getLogger(OpenAiSpeechTtsProvider.class);
    private static final Pattern MARKDOWN_RE = Pattern.compile("[*_`#]+");
    private static final Pattern ARROW_RE = Pattern.compile("\\s*(?:->|=>|→)\\s*");
    private static final Pattern HYPHEN_LETTER_RE = Pattern.compile("\\b([a-zA-Z])-([a-zA-Z])\\b");
    private static final Pattern WHITESPACE_RE = Pattern.compile("\\s+");

    private final String providerId;
    private final URI speechUri;
    private final String apiKey;
    private final String defaultVoice;
    private final long timeoutMs;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    OpenAiSpeechTtsProvider(String providerId, String baseUrl, String apiKey, String defaultVoice, long timeoutMs, ObjectMapper objectMapper) {
        this.providerId = (providerId == null || providerId.isBlank()) ? "piper" : providerId.trim();
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.defaultVoice = (defaultVoice == null || defaultVoice.isBlank()) ? "en_US-lessac-medium" : defaultVoice.trim();
        this.timeoutMs = Math.max(2_000L, Math.min(60_000L, timeoutMs));
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(Math.min(5_000L, this.timeoutMs)))
                .build();
        this.speechUri = parseSpeechUri(baseUrl);
    }

    private static URI parseSpeechUri(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return null;
        String base = trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
        return URI.create(base.endsWith("/v1/audio/speech") ? base : base + "/v1/audio/speech");
    }

    @Override
    public String id() { return providerId; }

    @Override
    public String modelId() { return providerId; }

    @Override
    public boolean isConfigured() { return speechUri != null; }

    @Override
    public String resolveVoice(String requestedVoiceId) {
        return (requestedVoiceId == null || requestedVoiceId.isBlank()) ? defaultVoice : requestedVoiceId.trim();
    }

    @Override
    public Optional<TeachingVoiceAlignedDto> synthesize(String text, String resolvedVoiceId, double speed) {
        if (speechUri == null || text == null || text.isBlank()) return Optional.empty();
        String normalized = normalizeStemSpeech(text);
        if (normalized.isBlank()) return Optional.empty();

        try {
            String voice = resolveVoice(resolvedVoiceId);
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("model", voice);
            payload.put("input", normalized);
            payload.put("voice", voice);
            payload.put("response_format", "wav");
            payload.put("speed", Math.max(0.5, Math.min(2.0, speed)));

            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder(speechUri)
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Content-Type", "application/json")
                    .header("Accept", "audio/wav, application/octet-stream");
            if (!apiKey.isEmpty()) {
                reqBuilder.header("Authorization", "Bearer " + apiKey);
            }
            HttpRequest request = reqBuilder
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<byte[]> response = httpClient.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() == 200 && response.body() != null && response.body().length > 44) {
                byte[] wav = response.body();
                int durationMs = parseWavDurationMs(wav, text, speed);
                List<VoiceWordTimingDto> words = buildWeightedWordTimings(text, durationMs);
                String b64 = Base64.getEncoder().encodeToString(wav);
                return Optional.of(new TeachingVoiceAlignedDto(
                        b64, "audio/wav", durationMs, false, providerId, resolveVoice(resolvedVoiceId), words));
            }
            log.warn("{} /v1/audio/speech returned HTTP {}", providerId, response.statusCode());
        } catch (Exception e) {
            log.warn("{} TTS request failed: {}", providerId, e.getMessage());
        }
        return Optional.empty();
    }

    /** Normalizes whiteboard STEM notation so lightweight TTS engines pronounce symbols cleanly. */
    static String normalizeStemSpeech(String raw) {
        if (raw == null) return "";
        String s = MARKDOWN_RE.matcher(raw).replaceAll(" ");
        s = ARROW_RE.matcher(s).replaceAll(" to ");
        s = HYPHEN_LETTER_RE.matcher(s).replaceAll("$1 $2");
        s = s.replace("O(log N)", "O of log N")
             .replace("O(N^2)", "O of N squared")
             .replace("O(N)", "O of N")
             .replace("O(1)", "O of 1");
        return WHITESPACE_RE.matcher(s).replaceAll(" ").trim();
    }

    /** Computes exact millisecond duration from the RIFF/WAVE header's byteRate and data chunk size. */
    static int parseWavDurationMs(byte[] wav, String fallbackText, double speed) {
        if (wav != null && wav.length >= 44
                && wav[0] == 'R' && wav[1] == 'I' && wav[2] == 'F' && wav[3] == 'F'
                && wav[8] == 'W' && wav[9] == 'A' && wav[10] == 'V' && wav[11] == 'E') {
            int byteRate = leInt(wav, 28);
            int offset = 12;
            while (offset + 8 <= wav.length) {
                int chunkSize = leInt(wav, offset + 4);
                if (wav[offset] == 'd' && wav[offset + 1] == 'a' && wav[offset + 2] == 't' && wav[offset + 3] == 'a') {
                    long dataBytes = Math.min(Math.max(0L, chunkSize & 0xFFFFFFFFL), wav.length - (offset + 8));
                    if (byteRate > 0 && dataBytes > 0) {
                        return (int) Math.max(250L, Math.round((dataBytes * 1000.0) / byteRate));
                    }
                    break;
                }
                if (chunkSize < 0) break;
                offset += 8 + chunkSize + (chunkSize & 1);
            }
        }
        return VoiceSynthesisService.computeDurationMs(List.of(), fallbackText, speed);
    }

    /** Distributes exact WAV duration across spoken words proportional to character length (+ comma/period pauses). */
    static List<VoiceWordTimingDto> buildWeightedWordTimings(String text, int totalDurationMs) {
        String[] tokens = WHITESPACE_RE.split(text == null ? "" : text.trim());
        List<VoiceWordTimingDto> out = new ArrayList<>(tokens.length);
        if (tokens.length == 0 || (tokens.length == 1 && tokens[0].isEmpty()) || totalDurationMs <= 0) {
            return out;
        }
        double[] weights = new double[tokens.length];
        double totalWeight = 0.0;
        for (int i = 0; i < tokens.length; i++) {
            String t = tokens[i];
            double w = Math.max(2.0, t.length());
            if (t.endsWith(",") || t.endsWith(";")) w += 2.5;
            else if (t.endsWith(".") || t.endsWith("!") || t.endsWith("?")) w += 4.5;
            weights[i] = w;
            totalWeight += w;
        }
        double cursor = 0.0;
        for (int i = 0; i < tokens.length; i++) {
            int startMs = (int) Math.round((cursor / totalWeight) * totalDurationMs);
            cursor += weights[i];
            int endMs = (i == tokens.length - 1)
                    ? totalDurationMs
                    : Math.max(startMs, (int) Math.round((cursor / totalWeight) * totalDurationMs));
            out.add(new VoiceWordTimingDto(tokens[i], startMs, endMs));
        }
        return out;
    }

    private static int leInt(byte[] b, int i) {
        return (b[i] & 0xFF)
                | ((b[i + 1] & 0xFF) << 8)
                | ((b[i + 2] & 0xFF) << 16)
                | ((b[i + 3] & 0xFF) << 24);
    }
}
