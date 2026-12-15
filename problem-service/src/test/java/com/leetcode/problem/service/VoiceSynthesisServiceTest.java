package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.TeachingVoiceCatalogDto;
import com.leetcode.problem.dto.TeachingVoiceRequest;
import com.leetcode.problem.dto.VoiceWordTimingDto;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class VoiceSynthesisServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void extractsCleanWordTimingsFromElevenLabsCharacterAlignment() throws Exception {
        JsonNode alignment = objectMapper.readTree("""
                {
                  "characters": ["H","e","l","l","o"," ","w","o","r","l","d","!"],
                  "character_start_times_seconds": [0.00, 0.04, 0.08, 0.12, 0.16, 0.20, 0.24, 0.28, 0.32, 0.36, 0.40, 0.44],
                  "character_end_times_seconds":   [0.04, 0.08, 0.12, 0.16, 0.20, 0.24, 0.28, 0.32, 0.36, 0.40, 0.44, 0.50]
                }
                """);

        List<VoiceWordTimingDto> words = VoiceSynthesisService.extractWordTimings(alignment);
        assertEquals(2, words.size());
        assertEquals("Hello", words.get(0).getWord());
        assertEquals(0, words.get(0).getStartMs());
        assertEquals(200, words.get(0).getEndMs());
        assertEquals("world!", words.get(1).getWord());
        assertEquals(240, words.get(1).getStartMs());
        assertEquals(500, words.get(1).getEndMs());
    }

    @Test
    void extractsCleanWordTimingsFromKokoroSecondsTimestampsSkippingEmptyPauses() throws Exception {
        JsonNode timestamps = objectMapper.readTree("""
                [
                  {"word": "Write-ahead", "start_time": 0.012, "end_time": 0.549},
                  {"word": "", "start_time": 0.550, "end_time": 0.800},
                  {"word": "logging", "start_time": 0.800, "end_time": 1.262}
                ]
                """);

        List<VoiceWordTimingDto> words = KokoroTtsProvider.extractWordTimings(timestamps);
        assertEquals(2, words.size());
        assertEquals("Write-ahead", words.get(0).getWord());
        assertEquals(12, words.get(0).getStartMs());
        assertEquals(549, words.get(0).getEndMs());
        assertEquals("logging", words.get(1).getWord());
        assertEquals(800, words.get(1).getStartMs());
        assertEquals(1262, words.get(1).getEndMs());
    }

    @Test
    void resolvesVoicesSafelyPerProviderAndRejectsCrossProviderOrUnsafeIds() {
        KokoroTtsProvider kokoro = new KokoroTtsProvider("http://127.0.0.1:8880", "af_heart", 10_000, objectMapper);
        ElevenLabsTtsProvider eleven = new ElevenLabsTtsProvider("key", "JBFqnCBsd6RMkjVDRZzb", "eleven_turbo_v2_5", objectMapper);

        assertEquals("am_michael", kokoro.resolveVoice("AM_MICHAEL"));
        assertEquals("af_heart", kokoro.resolveVoice("../etc/passwd"));
        assertEquals("JBFqnCBsd6RMkjVDRZzb", eleven.resolveVoice("af_heart"));
        assertEquals("customVoice12345", eleven.resolveVoice("customVoice12345"));
        assertEquals("JBFqnCBsd6RMkjVDRZzb", eleven.resolveVoice("bad/voice?x=1"));
    }

    @Test
    void kokoroProviderSynthesizesMp3AndWordTimingsFromLocalHttpEndpoint(@TempDir Path tempDir) throws Exception {
        String sampleB64 = Base64.getEncoder().encodeToString(new byte[]{'I', 'D', '3', 9, 8, 7, 6});
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/dev/captioned_speech", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            JsonNode reqJson = objectMapper.readTree(reqBytes);
            assertEquals("kokoro", reqJson.path("model").asText());
            assertEquals("am_michael", reqJson.path("voice").asText());
            assertEquals("mp3", reqJson.path("response_format").asText());
            assertFalse(reqJson.path("stream").asBoolean(true));

            byte[] resp = objectMapper.writeValueAsBytes(objectMapper.createObjectNode()
                    .put("audio", sampleB64)
                    .put("audio_format", "audio/mpeg")
                    .set("timestamps", objectMapper.readTree("""
                            [
                              {"word": "Stack", "start_time": 0.0, "end_time": 0.35},
                              {"word": "frames", "start_time": 0.36, "end_time": 0.78}
                            ]
                            """)));
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, resp.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(resp);
            }
        });
        server.start();
        try {
            String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
            VoiceSynthesisService service = new VoiceSynthesisService(
                    "kokoro,elevenlabs", baseUrl, "af_heart", 10_000,
                    "", "JBFqnCBsd6RMkjVDRZzb", "eleven_turbo_v2_5",
                    tempDir.toString(), objectMapper
            );

            TeachingVoiceCatalogDto catalog = service.getVoiceCatalog();
            assertTrue(catalog.isAvailable());
            assertEquals("kokoro", catalog.getActiveProvider());
            assertEquals("af_heart", catalog.getDefaultVoiceId());
            assertFalse(catalog.getVoices().isEmpty());

            Optional<TeachingVoiceAlignedDto> first = service.synthesizeAlignedSpeech(
                    new TeachingVoiceRequest("Stack   frames", "am_michael", "kokoro", 1.0));
            assertTrue(first.isPresent());
            assertFalse(first.get().isCached());
            assertEquals("kokoro", first.get().getProvider());
            assertEquals("am_michael", first.get().getVoiceId());
            assertEquals(780, first.get().getDurationMs());
            assertEquals(2, first.get().getWords().size());

            // Second identical call (with extra spaces normalized) hits cache cleanly
            Optional<TeachingVoiceAlignedDto> second = service.synthesizeAlignedSpeech(
                    new TeachingVoiceRequest("Stack frames", "am_michael", "kokoro", 1.0));
            assertTrue(second.isPresent());
            assertTrue(second.get().isCached());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void coalescesConcurrentRequestsViaSingleflightAndFallsBackCleanly(@TempDir Path tempDir) throws Exception {
        AtomicInteger primaryCalls = new AtomicInteger(0);
        AtomicInteger fallbackCalls = new AtomicInteger(0);
        String sampleB64 = Base64.getEncoder().encodeToString(new byte[]{'I', 'D', '3', 1, 2, 3, 4});
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);

        TtsProvider primary = new TtsProvider() {
            @Override public String id() { return "kokoro"; }
            @Override public String modelId() { return "kokoro"; }
            @Override public boolean isConfigured() { return true; }
            @Override public String resolveVoice(String requestedVoiceId) { return "af_heart"; }
            @Override
            public Optional<TeachingVoiceAlignedDto> synthesize(String text, String voiceId, double speed) {
                primaryCalls.incrementAndGet();
                entered.countDown();
                try {
                    release.await();
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                return Optional.of(new TeachingVoiceAlignedDto(
                        sampleB64, "audio/mpeg", 900, false, "kokoro", voiceId,
                        List.of(new VoiceWordTimingDto("Coalesced", 0, 900))));
            }
        };

        TtsProvider failingPrimary = new TtsProvider() {
            @Override public String id() { return "kokoro"; }
            @Override public String modelId() { return "kokoro"; }
            @Override public boolean isConfigured() { return true; }
            @Override public String resolveVoice(String requestedVoiceId) { return "af_heart"; }
            @Override public Optional<TeachingVoiceAlignedDto> synthesize(String t, String v, double s) {
                return Optional.empty();
            }
        };

        TtsProvider secondary = new TtsProvider() {
            @Override public String id() { return "elevenlabs"; }
            @Override public String modelId() { return "eleven_turbo_v2_5"; }
            @Override public boolean isConfigured() { return true; }
            @Override public String resolveVoice(String requestedVoiceId) { return "JBFqnCBsd6RMkjVDRZzb"; }
            @Override
            public Optional<TeachingVoiceAlignedDto> synthesize(String t, String voiceId, double s) {
                fallbackCalls.incrementAndGet();
                return Optional.of(new TeachingVoiceAlignedDto(
                        sampleB64, "audio/mpeg", 650, false, "elevenlabs", voiceId, List.of()));
            }
        };

        VoiceSynthesisService singleflightService = new VoiceSynthesisService(
                List.of(primary), tempDir.resolve("sf").toString(), objectMapper);
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            TeachingVoiceRequest req = new TeachingVoiceRequest("Concurrent narration check", "af_heart");
            Future<Optional<TeachingVoiceAlignedDto>> f1 = pool.submit(() -> singleflightService.synthesizeAlignedSpeech(req));
            entered.await();
            Future<Optional<TeachingVoiceAlignedDto>> f2 = pool.submit(() -> singleflightService.synthesizeAlignedSpeech(req));
            release.countDown();

            assertTrue(f1.get().isPresent());
            assertTrue(f2.get().isPresent());
            assertEquals(1, primaryCalls.get(), "Concurrent identical requests must run inference once");
        }

        VoiceSynthesisService fallbackService = new VoiceSynthesisService(
                List.of(failingPrimary, secondary), tempDir.resolve("fb").toString(), objectMapper);
        Optional<TeachingVoiceAlignedDto> res = fallbackService.synthesizeAlignedSpeech(
                new TeachingVoiceRequest("Fallback test", "af_heart"));
        assertTrue(res.isPresent());
        assertEquals("elevenlabs", res.get().getProvider());
        assertEquals(1, fallbackCalls.get());

        // Explicit provider override skips fallback providers
        Optional<TeachingVoiceAlignedDto> strictMiss = fallbackService.synthesizeAlignedSpeech(
                new TeachingVoiceRequest("Strict kokoro only", "af_heart", "kokoro", 1.0));
        assertTrue(strictMiss.isEmpty());
    }

    @Test
    void readsPersistedAudioAndTimestampsAcrossServiceRestarts(@TempDir Path tempDir) {
        String text = "Notice why naive loops blow up here.";
        String voiceId = "JBFqnCBsd6RMkjVDRZzb";
        String modelId = "eleven_turbo_v2_5";

        VoiceSynthesisService writer = new VoiceSynthesisService("", voiceId, modelId, tempDir.toString(), objectMapper);
        String key = writer.buildCacheKey(voiceId, modelId, text);
        String fakeAudio = Base64.getEncoder().encodeToString(new byte[]{'I', 'D', '3', 1, 2, 3, 4});
        TeachingVoiceAlignedDto stored = new TeachingVoiceAlignedDto(
                fakeAudio,
                "audio/mpeg",
                1200,
                false,
                List.of(new VoiceWordTimingDto("Notice", 0, 220))
        );
        writer.writeToDiskCache(key, stored);

        // Fresh instance simulates container restart with no API key configured: must still serve cached disk clip
        VoiceSynthesisService reader = new VoiceSynthesisService("", voiceId, modelId, tempDir.toString(), objectMapper);
        Optional<TeachingVoiceAlignedDto> hit = reader.synthesizeAlignedSpeech(text, null);
        assertTrue(hit.isPresent());
        assertTrue(hit.get().isCached());
        assertEquals(1200, hit.get().getDurationMs());
        assertEquals(1, hit.get().getWords().size());
        assertEquals("Notice", hit.get().getWords().get(0).getWord());

        Optional<byte[]> rawBytes = reader.synthesizeSpeech(text, null);
        assertTrue(rawBytes.isPresent());
        assertEquals(7, rawBytes.get().length);
    }

    @Test
    void openAiSpeechProviderNormalizesStemAndParsesExactWavDuration() {
        assertEquals("p n junction to O of log N",
                OpenAiSpeechTtsProvider.normalizeStemSpeech("**p-n** junction -> O(log N)"));

        // Minimal 44-byte RIFF/WAVE header: byteRate=44100, dataSize=88200 => exact 2000ms
        byte[] wav = new byte[44];
        wav[0] = 'R'; wav[1] = 'I'; wav[2] = 'F'; wav[3] = 'F';
        wav[8] = 'W'; wav[9] = 'A'; wav[10] = 'V'; wav[11] = 'E';
        int byteRate = 44100;
        wav[28] = (byte) (byteRate & 0xFF);
        wav[29] = (byte) ((byteRate >> 8) & 0xFF);
        wav[30] = (byte) ((byteRate >> 16) & 0xFF);
        wav[31] = (byte) ((byteRate >> 24) & 0xFF);
        wav[36] = 'd'; wav[37] = 'a'; wav[38] = 't'; wav[39] = 'a';
        // Put 22050 bytes of actual payload after header => 500ms at 44100 B/s
        byte[] fullWav = new byte[44 + 22050];
        System.arraycopy(wav, 0, fullWav, 0, 44);
        int dataSize = 22050;
        fullWav[40] = (byte) (dataSize & 0xFF);
        fullWav[41] = (byte) ((dataSize >> 8) & 0xFF);
        fullWav[42] = (byte) ((dataSize >> 16) & 0xFF);
        fullWav[43] = (byte) ((dataSize >> 24) & 0xFF);

        assertEquals(500, OpenAiSpeechTtsProvider.parseWavDurationMs(fullWav, "Hello world", 1.0));
        List<VoiceWordTimingDto> words = OpenAiSpeechTtsProvider.buildWeightedWordTimings("Hello, world.", 500);
        assertEquals(2, words.size());
        assertEquals(0, words.get(0).getStartMs());
        assertEquals(500, words.get(1).getEndMs());
    }
}
