package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.stream.Stream;

/**
 * Shared HTTP/2 Groq Chat Completions client and JSON fence cleanup helper used across AI services.
 */
@Component
public class GroqChatClient {

    public record ChatMessage(String role, String content) {}

    public record ChatOptions(
            double temperature,
            int maxTokens,
            boolean jsonMode,
            int exactTimeoutSeconds,
            int minTimeoutSeconds,
            String userAgent,
            String reasoningEffort
    ) {
        public ChatOptions(double temperature, int maxTokens, boolean jsonMode,
                           int exactTimeoutSeconds, int minTimeoutSeconds, String userAgent) {
            this(temperature, maxTokens, jsonMode, exactTimeoutSeconds, minTimeoutSeconds, userAgent, "");
        }

        public ChatOptions withReasoningEffort(String effort) {
            return new ChatOptions(temperature, maxTokens, jsonMode, exactTimeoutSeconds, minTimeoutSeconds, userAgent,
                    effort != null ? effort : "");
        }

        public static ChatOptions ofJson(double temperature, int maxTokens, int minTimeoutSeconds, String userAgent) {
            return new ChatOptions(temperature, maxTokens, true, 0, minTimeoutSeconds, userAgent, "");
        }

        public static ChatOptions ofText(double temperature, int maxTokens, int minTimeoutSeconds, String userAgent) {
            return new ChatOptions(temperature, maxTokens, false, 0, minTimeoutSeconds, userAgent, "");
        }

        public static ChatOptions withExactTimeout(double temperature, int maxTokens, boolean jsonMode,
                                                   int exactTimeoutSeconds, String userAgent) {
            return new ChatOptions(temperature, maxTokens, jsonMode, exactTimeoutSeconds, 0, userAgent, "");
        }
    }

    @Value("${groq.api.key:}")
    private String apiKey = "";

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String apiUrl = "https://api.groq.com/openai/v1/chat/completions";

    @Value("${groq.api.model:openai/gpt-oss-120b}")
    private String primaryModel = "openai/gpt-oss-120b";

    @Value("${groq.api.backup-model:qwen/qwen3.8-27b}")
    private String backupModel = "qwen/qwen3.8-27b";

    @Value("${groq.api.timeout-seconds:30}")
    private int timeoutSeconds = 30;

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public GroqChatClient() {
        this(new ObjectMapper());
    }

    @Autowired
    public GroqChatClient(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank();
    }

    public String primaryModel() {
        return primaryModel;
    }

    /** Returns ordered unique non-blank models starting with primary then backup. */
    public List<String> modelChain() {
        List<String> models = new ArrayList<>(2);
        if (primaryModel != null && !primaryModel.isBlank()) {
            models.add(primaryModel);
        }
        if (backupModel != null && !backupModel.isBlank() && !backupModel.equals(primaryModel)) {
            models.add(backupModel);
        }
        return models;
    }

    static boolean supportsReasoningEffort(String model) {
        if (model == null) return false;
        return model.toLowerCase(Locale.ROOT).contains("gpt-oss");
    }

    ObjectNode buildRequestBody(String model, List<ChatMessage> messages, ChatOptions options) {
        return buildRequestBody(model, messages, options, false);
    }

    ObjectNode buildRequestBody(String model, List<ChatMessage> messages, ChatOptions options, boolean stream) {
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", options.temperature());
        reqBody.put("max_completion_tokens", options.maxTokens());
        if (stream) {
            reqBody.put("stream", true);
        }
        if (options.reasoningEffort() != null && !options.reasoningEffort().isBlank() && supportsReasoningEffort(model)) {
            reqBody.put("reasoning_effort", options.reasoningEffort().trim().toLowerCase(Locale.ROOT));
        }
        if (options.jsonMode()) {
            reqBody.putObject("response_format").put("type", "json_object");
        }

        ArrayNode msgArray = reqBody.putArray("messages");
        for (ChatMessage msg : messages) {
            msgArray.addObject()
                    .put("role", msg.role())
                    .put("content", msg.content() != null ? msg.content() : "");
        }
        return reqBody;
    }

    private HttpRequest buildHttpRequest(String model, List<ChatMessage> messages,
                                       ChatOptions options, boolean stream) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("Groq API key not configured");
        }
        ObjectNode reqBody = buildRequestBody(model, messages, options, stream);

        int baseTimeout = timeoutSeconds > 0 ? timeoutSeconds : 30;
        int resolvedTimeout = options.exactTimeoutSeconds() > 0
                ? options.exactTimeoutSeconds()
                : Math.max(options.minTimeoutSeconds(), baseTimeout);
        String userAgent = (options.userAgent() != null && !options.userAgent().isBlank())
                ? options.userAgent()
                : "BuildStackLab/1.0";

        return HttpRequest.newBuilder()
                .uri(URI.create(apiUrl))
                .timeout(Duration.ofSeconds(resolvedTimeout))
                .header("Authorization", "Bearer " + apiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", userAgent)
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(reqBody), StandardCharsets.UTF_8))
                .build();
    }

    String extractContentOrThrow(String responseBody) throws Exception {
        JsonNode root = objectMapper.readTree(responseBody);
        JsonNode choices = root.get("choices");
        if (choices == null || !choices.isArray() || choices.isEmpty()) {
            throw new RuntimeException("Groq API returned no choices in response");
        }

        JsonNode first = choices.get(0);
        String finishReason = first.path("finish_reason").asText("");
        String rawContent = first.path("message").path("content").asText();
        if (rawContent == null || rawContent.isBlank()) {
            throw new RuntimeException("Groq API returned empty message content (finish_reason="
                    + (finishReason.isEmpty() ? "unknown" : finishReason) + ")");
        }
        return rawContent;
    } 

    /**
     * Parses one SSE line from Groq's chat/completions stream.
     * Returns delta text when present, empty string when line is metadata/done, or null on [DONE].
     */
    String extractStreamDelta(String sseLine) {
        if (sseLine == null) return "";
        String trimmed = sseLine.trim();
        if (!trimmed.startsWith("data:")) return "";
        String payload = trimmed.substring(5).trim();
        if (payload.isEmpty()) return "";
        if ("[DONE]".equals(payload)) return null;
        try {
            JsonNode root = objectMapper.readTree(payload);
            JsonNode choices = root.get("choices");
            if (choices == null || !choices.isArray() || choices.isEmpty()) return "";
            JsonNode content = choices.get(0).path("delta").path("content");
            return content.isTextual() ? content.asText() : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    /** Single-pass O(N) newline accumulator that ignores markdown fences and emits trimmed lines immediately. */
    static final class NdjsonLineAccumulator {
        private final StringBuilder buffer = new StringBuilder(256);

        void acceptChunk(String chunk, Consumer<String> onLine) {
            if (chunk == null || chunk.isEmpty()) return;
            for (int i = 0; i < chunk.length(); i++) {
                char c = chunk.charAt(i);
                if (c == '\n') {
                    flushLine(onLine);
                } else {
                    buffer.append(c);
                }
            }
        }

        void flushLine(Consumer<String> onLine) {
            if (buffer.isEmpty()) return;
            String line = buffer.toString().trim();
            buffer.setLength(0);
            if (!line.isEmpty() && !line.startsWith("```")) {
                onLine.accept(line);
            }
        }
    }

    /** Sends a chat completion request to Groq and returns choices[0].message.content. */
    public String complete(String model, List<ChatMessage> messages, ChatOptions options) throws Exception {
        HttpRequest request = buildHttpRequest(model, messages, options, false);
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new RuntimeException("Groq API returned HTTP " + response.statusCode() + ": " + response.body());
        }

        return extractContentOrThrow(response.body());
    }

    /**
     * Streams a Groq chat completion over SSE and invokes onCompleteLine for each complete trimmed
     * non-fence line as soon as its newline arrives. Aborts cleanly if isCancelled becomes true.
     */
    public void streamLines(String model, List<ChatMessage> messages, ChatOptions options,
                            Consumer<String> onCompleteLine, BooleanSupplier isCancelled) throws Exception {
        HttpRequest request = buildHttpRequest(model, messages, options, true);
        HttpResponse<Stream<String>> response = httpClient.send(request, HttpResponse.BodyHandlers.ofLines());
        if (response.statusCode() != 200) {
            StringBuilder errBody = new StringBuilder();
            try (Stream<String> lines = response.body()) {
                lines.limit(20).forEach(errBody::append);
            }
            throw new RuntimeException("Groq API returned HTTP " + response.statusCode() + ": " + errBody);
        }

        NdjsonLineAccumulator accumulator = new NdjsonLineAccumulator();
        try (Stream<String> lines = response.body()) {
            Iterator<String> it = lines.iterator();
            while (it.hasNext()) {
                if (isCancelled != null && isCancelled.getAsBoolean()) {
                    return;
                }
                String delta = extractStreamDelta(it.next());
                if (delta == null) {
                    break;
                }
                if (!delta.isEmpty()) {
                    accumulator.acceptChunk(delta, onCompleteLine);
                }
            }
        }
        if (isCancelled == null || !isCancelled.getAsBoolean()) {
            accumulator.flushLine(onCompleteLine);
        }
    }

    /** Removes optional markdown code fences around a JSON payload. */
    public static String stripJsonFences(String raw) {
        if (raw == null) return "";
        String text = raw.trim();
        if (text.startsWith("```json")) {
            text = text.substring(7);
        } else if (text.startsWith("```")) {
            text = text.substring(3);
        }
        if (text.endsWith("```")) {
            text = text.substring(0, text.length() - 3);
        }
        return text.trim();
    }

    /** Extracts the outermost JSON object substring ({...}) when surrounded by fences or prose. */
    public static String extractJsonObject(String raw) {
        if (raw == null) return "";
        int firstBrace = raw.indexOf('{');
        int lastBrace = raw.lastIndexOf('}');
        if (firstBrace != -1 && lastBrace > firstBrace) {
            return raw.substring(firstBrace, lastBrace + 1);
        }
        return raw.trim();
    }
}
