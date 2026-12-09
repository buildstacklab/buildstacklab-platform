package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.VoiceWordTimingDto;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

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
}
