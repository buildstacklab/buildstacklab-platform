package com.leetcode.problem.controller;

import com.leetcode.problem.dto.AiWordExplanationDto;
import com.leetcode.problem.dto.AiWordExplanationRequest;
import com.leetcode.problem.dto.AiDoubtChatRequest;
import com.leetcode.problem.dto.AiDoubtChatResponse;
import com.leetcode.problem.dto.SpatialMentalModelDto;
import com.leetcode.problem.dto.SpatialMentalModelRequest;
import com.leetcode.problem.service.AiWordExplainerService;
import com.leetcode.problem.service.ElevenLabsTtsService;
import com.leetcode.problem.service.SpatialMentalModelService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/ai")
@CrossOrigin(origins = "*")
public class AiAssistantController {

    private final AiWordExplainerService explainerService;
    private final SpatialMentalModelService spatialMentalModelService;
    private final ElevenLabsTtsService elevenLabsTtsService;

    public AiAssistantController(AiWordExplainerService explainerService,
                                SpatialMentalModelService spatialMentalModelService,
                                ElevenLabsTtsService elevenLabsTtsService) {
        this.explainerService = explainerService;
        this.spatialMentalModelService = spatialMentalModelService;
        this.elevenLabsTtsService = elevenLabsTtsService;
    }

    @PostMapping("/define-word")
    public ResponseEntity<AiWordExplanationDto> defineWord(@RequestBody AiWordExplanationRequest request) {
        if (request == null || request.getWord() == null || request.getWord().isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        AiWordExplanationDto explanation = explainerService.explainWord(request);
        return ResponseEntity.ok(explanation);
    }

    @PostMapping("/ask-doubt")
    public ResponseEntity<AiDoubtChatResponse> askDoubt(@RequestBody AiDoubtChatRequest request) {
        if (request == null || request.getQuestion() == null || request.getQuestion().isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        AiDoubtChatResponse response = explainerService.answerDoubt(request);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/define-word")
    public ResponseEntity<AiWordExplanationDto> defineWordGet(
            @RequestParam("word") String word,
            @RequestParam(value = "context", required = false) String context,
            @RequestParam(value = "documentTitle", required = false) String documentTitle) {
        if (word == null || word.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        AiWordExplanationRequest req = new AiWordExplanationRequest(word, context, documentTitle);
        AiWordExplanationDto explanation = explainerService.explainWord(req);
        return ResponseEntity.ok(explanation);
    }

    @PostMapping("/mental-model")
    public ResponseEntity<SpatialMentalModelDto> generateMentalModel(@RequestBody SpatialMentalModelRequest request) {
        if (request == null || request.getContent() == null || request.getContent().isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        SpatialMentalModelDto model = spatialMentalModelService.generateMentalModel(request);
        return ResponseEntity.ok(model);
    }

    @GetMapping("/mental-model")
    public ResponseEntity<SpatialMentalModelDto> generateMentalModelGet(
            @RequestParam("content") String content,
            @RequestParam(value = "context", required = false) String context,
            @RequestParam(value = "documentTitle", required = false) String documentTitle) {
        if (content == null || content.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        SpatialMentalModelRequest req = new SpatialMentalModelRequest(content, context, documentTitle);
        SpatialMentalModelDto model = spatialMentalModelService.generateMentalModel(req);
        return ResponseEntity.ok(model);
    }

    @PostMapping("/tts")
    public ResponseEntity<byte[]> textToSpeech(@RequestBody Map<String, String> body) {
        String text = body != null ? body.get("text") : null;
        if (text == null || text.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        byte[] audio = elevenLabsTtsService.synthesizeSpeech(text);
        if (audio == null || audio.length == 0) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.valueOf("audio/mpeg"));
        headers.setContentLength(audio.length);
        headers.setCacheControl("public, max-age=86400");
        return new ResponseEntity<>(audio, headers, HttpStatus.OK);
    }

    @GetMapping("/tts")
    public ResponseEntity<byte[]> textToSpeechGet(@RequestParam("text") String text) {
        if (text == null || text.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        byte[] audio = elevenLabsTtsService.synthesizeSpeech(text);
        if (audio == null || audio.length == 0) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.valueOf("audio/mpeg"));
        headers.setContentLength(audio.length);
        headers.setCacheControl("public, max-age=86400");
        return new ResponseEntity<>(audio, headers, HttpStatus.OK);
    }

    @GetMapping("/tts/status")
    public ResponseEntity<Map<String, Object>> ttsStatus() {
        return ResponseEntity.ok(Map.of(
                "configured", elevenLabsTtsService.isConfigured(),
                "provider", "elevenlabs"
        ));
    }
}
