package com.leetcode.problem.controller;

import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardRequest;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.TeachingVoiceCatalogDto;
import com.leetcode.problem.dto.TeachingVoiceRequest;
import com.leetcode.problem.service.TeachingBoardService;
import com.leetcode.problem.service.VoiceSynthesisService;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Optional;

@RestController
@RequestMapping("/api/teaching-board")
public class TeachingBoardController {

    private final TeachingBoardService teachingBoardService;
    private final VoiceSynthesisService voiceSynthesisService;

    public TeachingBoardController(TeachingBoardService teachingBoardService,
                                   VoiceSynthesisService voiceSynthesisService) {
        this.teachingBoardService = teachingBoardService;
        this.voiceSynthesisService = voiceSynthesisService;
    }

    @PostMapping(value = "/lesson", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<TeachingBoardLessonDto> generateTeachingBoardLesson(
            @Valid @RequestBody TeachingBoardRequest request) {
        return ResponseEntity.ok(teachingBoardService.generateLesson(request));
    }

    @GetMapping(value = "/voices", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<TeachingVoiceCatalogDto> getTeachingVoiceCatalog() {
        return ResponseEntity.ok(voiceSynthesisService.getVoiceCatalog());
    }

    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Synthesized MP3 audio narration clip",
                    content = @Content(mediaType = "audio/mpeg", schema = @Schema(type = "string", format = "binary"))
            ),
            @ApiResponse(
                    responseCode = "204",
                    description = "Voice provider unconfigured or unavailable; client should use browser speech synthesis",
                    content = @Content
            )
    })
    @PostMapping(value = "/voice", produces = "audio/mpeg")
    public ResponseEntity<byte[]> synthesizeTeachingVoice(
            @Valid @RequestBody TeachingVoiceRequest request) {
        Optional<byte[]> audio = voiceSynthesisService.synthesizeSpeech(request);
        if (audio.isEmpty()) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, "audio/mpeg")
                .header("X-Content-Type-Options", "nosniff")
                .body(audio.get());
    }

    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Synthesized MP3 audio clip (base64) with word-level alignment timestamps",
                    content = @Content(mediaType = "application/json", schema = @Schema(implementation = TeachingVoiceAlignedDto.class))
            ),
            @ApiResponse(
                    responseCode = "204",
                    description = "Voice provider unconfigured or unavailable; client should use browser speech synthesis",
                    content = @Content
            )
    })
    @PostMapping(value = "/voice-aligned", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<TeachingVoiceAlignedDto> synthesizeAlignedTeachingVoice(
            @Valid @RequestBody TeachingVoiceRequest request) {
        return voiceSynthesisService.synthesizeAlignedSpeech(request)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }
}
