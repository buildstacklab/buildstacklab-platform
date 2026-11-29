package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class ElevenLabsTtsService {

    private static final Logger log = LoggerFactory.getLogger(ElevenLabsTtsService.class);

    @Value("${elevenlabs.api.key:${ELEVENLABS_API_KEY:}}")
    private String apiKey;

    @Value("${elevenlabs.voice.id:JBFqnCBsd6RMkjVDRZzb}") // Default: George (warm, cinematic British narration)
    private String voiceId;

    @Value("${elevenlabs.model.id:${ELEVENLABS_MODEL_ID:eleven_turbo_v2_5}}") // Low-latency, cost-efficient turbo model
    private String modelId;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    // In-memory audio cache by text hash (prevent burning tokens on repeated play)
    private final Map<String, byte[]> audioCache = new ConcurrentHashMap<>();

    @PostConstruct
    public void init() {
        if (!isConfigured()) {
            loadFromDotEnv();
        }
    }

    private void loadFromDotEnv() {
        try {
            Path envPath = Path.of("/home/pavan/Documents/Learning/.env");
            if (Files.exists(envPath)) {
                List<String> lines = Files.readAllLines(envPath);
                for (String line : lines) {
                    line = line.trim();
                    if (line.startsWith("ELEVENLABS_API_KEY=")) {
                        String val = line.substring("ELEVENLABS_API_KEY=".length()).trim();
                        if (val.startsWith("\"") && val.endsWith("\"") && val.length() >= 2) {
                            val = val.substring(1, val.length() - 1);
                        }
                        if (val.startsWith("sk_")) {
                            this.apiKey = val;
                            log.info("ElevenLabsTtsService: Loaded valid API key ending in {} from .env", val.substring(Math.max(0, val.length() - 4)));
                        }
                    } else if (line.startsWith("ELEVENLABS_MODEL_ID=")) {
                        String m = line.substring("ELEVENLABS_MODEL_ID=".length()).trim();
                        if (!m.isBlank()) {
                            this.modelId = m;
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.debug("Unable to load .env: {}", e.getMessage());
        }
    }

    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank() && apiKey.trim().startsWith("sk_");
    }

    public void setApiKey(String key) {
        this.apiKey = key;
    }

    public byte[] synthesizeSpeech(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }

        if (!isConfigured()) {
            loadFromDotEnv();
        }

        if (!isConfigured()) {
            log.info("ElevenLabsTtsService: API key not yet configured with 'sk_' prefix.");
            return null;
        }

        String hash = hashText(text);
        byte[] cached = audioCache.get(hash);
        if (cached != null) {
            log.info("ElevenLabsTtsService: Serving cached audio ({} bytes)", cached.length);
            return cached;
        }

        try {
            String selectedVoice = voiceId != null && !voiceId.isBlank() ? voiceId.trim() : "JBFqnCBsd6RMkjVDRZzb";
            String url = "https://api.elevenlabs.io/v1/text-to-speech/" + selectedVoice;

            ObjectNode root = objectMapper.createObjectNode();
            root.put("text", text.trim());
            root.put("model_id", modelId != null && !modelId.isBlank() ? modelId.trim() : "eleven_turbo_v2_5");

            ObjectNode voiceSettings = root.putObject("voice_settings");
            voiceSettings.put("stability", 0.50);
            voiceSettings.put("similarity_boost", 0.75);

            String requestBody = objectMapper.writeValueAsString(root);

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(30))
                    .header("xi-api-key", apiKey.trim())
                    .header("Content-Type", "application/json")
                    .header("Accept", "audio/mpeg")
                    .header("User-Agent", "BuildStackLab-MindEyeTTS/1.0")
                    .POST(HttpRequest.BodyPublishers.ofString(requestBody, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<byte[]> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() == 200 && resp.body() != null && resp.body().length > 0) {
                byte[] audio = resp.body();
                audioCache.put(hash, audio);
                log.info("ElevenLabsTtsService: Successfully synthesized studio audio ({} bytes)", audio.length);
                return audio;
            } else {
                String errorBody = resp.body() != null ? new String(resp.body(), StandardCharsets.UTF_8) : "null";
                log.warn("ElevenLabsTtsService: Synthesis failed with status {}: {}", resp.statusCode(), errorBody);
                return null;
            }
        } catch (Exception e) {
            log.error("ElevenLabsTtsService exception: {}", e.getMessage(), e);
            return null;
        }
    }

    private String hashText(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(text.hashCode());
        }
    }
}
