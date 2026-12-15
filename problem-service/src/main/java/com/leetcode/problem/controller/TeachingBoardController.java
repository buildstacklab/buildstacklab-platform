package com.leetcode.problem.controller;

import com.leetcode.problem.dto.AskWhiteboardRequest;
import com.leetcode.problem.dto.ExportWhiteboardPdfRequest;
import com.leetcode.problem.dto.SaveWhiteboardRequest;
import com.leetcode.problem.dto.SavedWhiteboardDetailDto;
import com.leetcode.problem.dto.SavedWhiteboardSummaryDto;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardRequest;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.TeachingVoiceCatalogDto;
import com.leetcode.problem.dto.TeachingVoiceRequest;
import com.leetcode.problem.dto.WhiteboardStreamBeatEvent;
import com.leetcode.problem.security.SecurityUtils;
import com.leetcode.problem.service.DodoBillingService;
import com.leetcode.problem.service.SavedWhiteboardService;
import com.leetcode.problem.service.SvgStrokeLibraryService;
import com.leetcode.problem.service.TeachingBoardService;
import com.leetcode.problem.service.VisualAssetService;
import com.leetcode.problem.service.VoiceSynthesisService;
import com.leetcode.problem.service.WhiteboardPdfService;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;

@RestController
@RequestMapping("/api/teaching-board")
public class TeachingBoardController {

    private static final Logger log = LoggerFactory.getLogger(TeachingBoardController.class);

    private final TeachingBoardService teachingBoardService;
    private final VoiceSynthesisService voiceSynthesisService;
    private final SavedWhiteboardService savedWhiteboardService;
    private final WhiteboardPdfService whiteboardPdfService;
    private final DodoBillingService dodoBillingService;
    private final VisualAssetService visualAssetService;
    private SvgStrokeLibraryService svgStrokeLibraryService;

    public TeachingBoardController(TeachingBoardService teachingBoardService,
                                   VoiceSynthesisService voiceSynthesisService,
                                   SavedWhiteboardService savedWhiteboardService,
                                   WhiteboardPdfService whiteboardPdfService,
                                   DodoBillingService dodoBillingService) {
        this(teachingBoardService, voiceSynthesisService, savedWhiteboardService, whiteboardPdfService, dodoBillingService, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public TeachingBoardController(TeachingBoardService teachingBoardService,
                                   VoiceSynthesisService voiceSynthesisService,
                                   SavedWhiteboardService savedWhiteboardService,
                                   WhiteboardPdfService whiteboardPdfService,
                                   DodoBillingService dodoBillingService,
                                   VisualAssetService visualAssetService) {
        this.teachingBoardService = teachingBoardService;
        this.voiceSynthesisService = voiceSynthesisService;
        this.savedWhiteboardService = savedWhiteboardService;
        this.whiteboardPdfService = whiteboardPdfService;
        this.dodoBillingService = dodoBillingService;
        this.visualAssetService = visualAssetService;
    }

    @PostMapping(value = "/lesson", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<TeachingBoardLessonDto> generateTeachingBoardLesson(
            @Valid @RequestBody TeachingBoardRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        dodoBillingService.checkAiLessonQuota(userId);
        TeachingBoardLessonDto lesson = teachingBoardService.generateLesson(request);
        dodoBillingService.recordAiLessonUsage(userId);
        return ResponseEntity.ok(lesson);
    }

    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Real-time Server-Sent Events stream of interactive whiteboard Q&A beats with audio",
                    content = @Content(
                            mediaType = MediaType.TEXT_EVENT_STREAM_VALUE,
                            schema = @Schema(implementation = WhiteboardStreamBeatEvent.class)
                    )
            )
    })
    @PostMapping(value = "/ask-stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter askWhiteboardStream(@Valid @RequestBody AskWhiteboardRequest request) {
        SseEmitter emitter = new SseEmitter(120_000L);
        AtomicBoolean cancelled = new AtomicBoolean(false);
        emitter.onCompletion(() -> cancelled.set(true));
        emitter.onTimeout(() -> {
            cancelled.set(true);
            emitter.complete();
        });
        emitter.onError(ex -> cancelled.set(true));

        Thread.ofVirtual().name("qa-stream-").start(() -> {
            try {
                teachingBoardService.streamAskResponse(request, event -> {
                    if (cancelled.get()) return;
                    try {
                        emitter.send(SseEmitter.event()
                                .name(event.getEventType() != null ? event.getEventType() : "beat")
                                .data(event, MediaType.APPLICATION_JSON));
                    } catch (IOException | IllegalStateException sendErr) {
                        cancelled.set(true);
                    }
                }, cancelled::get);
                if (!cancelled.get()) {
                    emitter.complete();
                }
            } catch (Exception ex) {
                log.error("Live whiteboard Q&A stream failed", ex);
                if (!cancelled.get()) {
                    try {
                        WhiteboardStreamBeatEvent err = new WhiteboardStreamBeatEvent();
                        err.setEventType("error");
                        err.setMessage("Could not stream live whiteboard answer. Please retry.");
                        emitter.send(SseEmitter.event().name("error").data(err, MediaType.APPLICATION_JSON));
                    } catch (Exception ignored) {}
                    emitter.complete();
                }
            }
        });
        return emitter;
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

    @GetMapping(value = "/saved", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<SavedWhiteboardSummaryDto>> listSavedWhiteboards(
            @RequestParam(required = false) String documentId,
            @RequestParam(required = false) String problemId,
            @RequestParam(required = false) String sourceType) {
        return ResponseEntity.ok(savedWhiteboardService.listSaved(documentId, problemId, sourceType));
    }

    @GetMapping(value = "/saved/{id}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<SavedWhiteboardDetailDto> getSavedWhiteboard(@PathVariable String id) {
        return ResponseEntity.ok(savedWhiteboardService.getSavedById(id));
    }

    @PostMapping(value = "/saved", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<SavedWhiteboardSummaryDto> saveWhiteboardLesson(
            @Valid @RequestBody SaveWhiteboardRequest request) {
        return ResponseEntity.ok(savedWhiteboardService.saveLesson(request));
    }

    @DeleteMapping(value = "/saved/{id}")
    public ResponseEntity<Void> deleteSavedWhiteboard(@PathVariable String id) {
        savedWhiteboardService.deleteSaved(id);
        return ResponseEntity.noContent().build();
    }

    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Generated whiteboard study guide PDF",
                    content = @Content(mediaType = "application/pdf", schema = @Schema(type = "string", format = "binary"))
            )
    })
    @PostMapping(value = "/export-pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> exportWhiteboardPdf(
            @Valid @RequestBody ExportWhiteboardPdfRequest request) throws IOException {
        byte[] pdfBytes = whiteboardPdfService.buildLessonPdf(
                request.getTitle(),
                request.getLesson(),
                request.getSceneImages(),
                request.getMode()
        );
        return pdfResponse(pdfBytes, request.getTitle(), request.getLesson().getTitle());
    }

    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Study guide PDF for a saved whiteboard lesson",
                    content = @Content(mediaType = "application/pdf", schema = @Schema(type = "string", format = "binary"))
            )
    })
    @GetMapping(value = "/saved/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> getSavedWhiteboardPdf(@PathVariable String id) throws IOException {
        SavedWhiteboardDetailDto saved = savedWhiteboardService.getSavedById(id);
        byte[] pdfBytes = whiteboardPdfService.buildLessonPdf(saved.getTitle(), saved.getLesson(), null);
        return pdfResponse(pdfBytes, saved.getTitle(), saved.getTopic());
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    public void setSvgStrokeLibraryService(SvgStrokeLibraryService svgStrokeLibraryService) {
        this.svgStrokeLibraryService = svgStrokeLibraryService;
    }

    /** Serves imported/cached SVG stamp sprites (Bioicons, NIH BioArt, Iconify) with strict SVG CSP. */
    @GetMapping("/assets/svg-stamp/{queryKey}")
    public ResponseEntity<byte[]> getCachedSvgStamp(@PathVariable String queryKey) {
        if (svgStrokeLibraryService == null) {
            return ResponseEntity.notFound().build();
        }
        return svgStrokeLibraryService.loadStampSvg(queryKey)
                .map(bytes -> ResponseEntity.ok()
                        .header(HttpHeaders.CACHE_CONTROL, "public, max-age=86400")
                        .header("X-Content-Type-Options", "nosniff")
                        .header("Content-Security-Policy",
                                "default-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
                        .contentType(MediaType.parseMediaType("image/svg+xml"))
                        .body(bytes))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    /** Serves cached/local hero illustration assets with immutable CDN-friendly caching headers. */
    @GetMapping("/assets/{fileName:.+}")
    public ResponseEntity<byte[]> getTeachingHeroAsset(@PathVariable String fileName) {
        if (visualAssetService == null) {
            return ResponseEntity.notFound().build();
        }
        MediaType mediaType = resolveAssetMediaType(fileName);
        boolean isSvg = fileName != null && fileName.toLowerCase(java.util.Locale.ROOT).endsWith(".svg");
        return visualAssetService.loadLocalAsset(fileName)
                .map(bytes -> {
                    ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                            .header(HttpHeaders.CACHE_CONTROL, "public, max-age=31536000, immutable")
                            .header("X-Content-Type-Options", "nosniff");
                    if (isSvg) {
                        // Block script/plugin execution on direct navigation without `sandbox` tainting same-origin <canvas> exports.
                        builder.header("Content-Security-Policy",
                                "default-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
                    }
                    return builder.contentType(mediaType).body(bytes);
                })
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    private static MediaType resolveAssetMediaType(String fileName) {
        String lower = fileName == null ? "" : fileName.toLowerCase(java.util.Locale.ROOT);
        if (lower.endsWith(".webp")) return MediaType.parseMediaType("image/webp");
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return MediaType.IMAGE_JPEG;
        if (lower.endsWith(".svg")) return MediaType.parseMediaType("image/svg+xml");
        return MediaType.IMAGE_PNG;
    }

    private static ResponseEntity<byte[]> pdfResponse(byte[] pdfBytes, String primaryTitle, String fallbackTitle) {
        String raw = (primaryTitle != null && !primaryTitle.isBlank()) ? primaryTitle : fallbackTitle;
        String safeName = (raw != null && !raw.isBlank() ? raw : "whiteboard_notes")
                .replaceAll("[^a-zA-Z0-9_-]+", "_")
                .replaceAll("^_+|_+$", "");
        if (safeName.isEmpty()) safeName = "whiteboard_notes";
        if (safeName.length() > 72) safeName = safeName.substring(0, 72);
        ContentDisposition disposition = ContentDisposition.inline()
                .filename(safeName + "_whiteboard.pdf", StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_PDF_VALUE)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .body(pdfBytes);
    }
}
