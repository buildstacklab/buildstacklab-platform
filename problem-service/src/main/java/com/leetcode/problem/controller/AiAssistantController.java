package com.leetcode.problem.controller;

import com.leetcode.problem.dto.AiWordExplanationDto;
import com.leetcode.problem.dto.AiWordExplanationRequest;
import com.leetcode.problem.service.AiWordExplainerService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/ai")
@CrossOrigin(origins = "*")
public class AiAssistantController {

    private final AiWordExplainerService explainerService;

    public AiAssistantController(AiWordExplainerService explainerService) {
        this.explainerService = explainerService;
    }

    @PostMapping("/define-word")
    public ResponseEntity<AiWordExplanationDto> defineWord(@RequestBody AiWordExplanationRequest request) {
        if (request == null || request.getWord() == null || request.getWord().isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        AiWordExplanationDto explanation = explainerService.explainWord(request);
        return ResponseEntity.ok(explanation);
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
}
