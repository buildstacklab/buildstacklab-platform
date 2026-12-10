package com.leetcode.problem.controller;

import com.leetcode.problem.dto.CoursePageDto;
import com.leetcode.problem.dto.GenerateMoreProblemsRequest;
import com.leetcode.problem.dto.ProblemWhiteboardDto;
import com.leetcode.problem.dto.ProblemWhiteboardRequest;
import com.leetcode.problem.model.Course;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import com.leetcode.problem.model.CourseDocument;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.service.CourseService;
import com.leetcode.problem.service.ProblemService;
import com.leetcode.problem.service.ProblemWhiteboardService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

@RestController
@RequestMapping("/api/courses")
public class CourseController {

    private final CourseService courseService;
    private final ProblemService problemService;
    private final ProblemWhiteboardService problemWhiteboardService;

    public CourseController(CourseService courseService,
                            ProblemService problemService,
                            ProblemWhiteboardService problemWhiteboardService) {
        this.courseService = courseService;
        this.problemService = problemService;
        this.problemWhiteboardService = problemWhiteboardService;
    }

    @GetMapping
    public ResponseEntity<List<Course>> getAllCourses() {
        return ResponseEntity.ok(courseService.getAllCourses());
    }

    @GetMapping("/paged")
    public ResponseEntity<CoursePageDto> getCoursesPaged(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "5") int size,
            @RequestParam(required = false) String q) {
        return ResponseEntity.ok(courseService.getCoursesPaged(page, size, q));
    }

    @PostMapping
    public ResponseEntity<Course> createCourse(@RequestBody Course course) {
        Course created = courseService.createCourse(course);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/{id}")
    @PreAuthorize("@accessPolicy.canReadCourse(#id)")
    public ResponseEntity<Course> getCourseById(@PathVariable String id) {
        return ResponseEntity.ok(courseService.getCourseById(id));
    }

    @PutMapping("/{id}")
    @PreAuthorize("@accessPolicy.canWriteCourse(#id)")
    public ResponseEntity<Course> updateCourse(
            @PathVariable String id,
            @RequestBody Course course) {
        return ResponseEntity.ok(courseService.updateCourse(id, course));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("@accessPolicy.canWriteCourse(#id)")
    public ResponseEntity<Course> patchCourse(
            @PathVariable String id,
            @RequestBody Course course) {
        return ResponseEntity.ok(courseService.updateCourse(id, course));
    }

    @GetMapping("/{id}/problems")
    @PreAuthorize("@accessPolicy.canReadCourse(#id)")
    public ResponseEntity<List<Problem>> getCourseProblems(
            @PathVariable String id,
            @RequestParam(required = false) String track) {
        return ResponseEntity.ok(problemService.getCourseProblems(id, track));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@accessPolicy.canWriteCourse(#id)")
    public ResponseEntity<Void> deleteCourse(@PathVariable String id) {
        courseService.deleteCourse(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/documents")
    @PreAuthorize("@accessPolicy.canReadCourse(#id)")
    public ResponseEntity<List<CourseDocument>> getCourseDocuments(
            @PathVariable String id,
            @RequestParam(required = false) String track) {
        return ResponseEntity.ok(courseService.getDocumentsByCourseId(id, track));
    }

    @DeleteMapping("/{id}/documents/{docId}")
    @PreAuthorize("@accessPolicy.canManageDocument(#id, #docId)")
    public ResponseEntity<Void> deleteDocument(
            @PathVariable String id,
            @PathVariable String docId) {
        courseService.deleteDocument(id, docId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping(value = "/{id}/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("@accessPolicy.canWriteCourse(#id)")
    public ResponseEntity<CourseDocument> uploadDocument(
            @PathVariable String id,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "title", required = false) String title,
            @RequestParam(value = "track", defaultValue = "ALGORITHMS") String track,
            @RequestParam(value = "easyCount", defaultValue = "1") int easyCount,
            @RequestParam(value = "mediumCount", defaultValue = "1") int mediumCount,
            @RequestParam(value = "hardCount", defaultValue = "0") int hardCount,
            @RequestParam(value = "superHardCount", defaultValue = "0") int superHardCount) throws IOException {
        CourseDocument doc = courseService.uploadDocument(id, file, title, track, easyCount, mediumCount, hardCount, superHardCount);
        return ResponseEntity.status(HttpStatus.CREATED).body(doc);
    }

    @PostMapping(value = "/{id}/documents/research-paper", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("@accessPolicy.canWriteCourse(#id)")
    public ResponseEntity<CourseDocument> generateResearchPaper(
            @PathVariable String id,
            @RequestParam(value = "files", required = false) List<MultipartFile> files,
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam(value = "title", required = false) String title,
            @RequestParam(value = "author", required = false) String author,
            @RequestParam(value = "track", defaultValue = "ALGORITHMS") String track,
            @RequestParam(value = "notes", required = false) String notes,
            @RequestParam(value = "easyCount", defaultValue = "1") int easyCount,
            @RequestParam(value = "mediumCount", defaultValue = "1") int mediumCount,
            @RequestParam(value = "hardCount", defaultValue = "0") int hardCount,
            @RequestParam(value = "superHardCount", defaultValue = "0") int superHardCount) throws IOException {
        java.util.List<MultipartFile> merged = new java.util.ArrayList<>();
        if (files != null) merged.addAll(files);
        if (file != null && !file.isEmpty()) merged.add(file);
        CourseDocument doc = courseService.generateAndUploadResearchPaper(
                id, merged, title, author, track, notes, easyCount, mediumCount, hardCount, superHardCount);
        return ResponseEntity.status(HttpStatus.CREATED).body(doc);
    }

    @GetMapping("/{id}/documents/{docId}")
    @PreAuthorize("@accessPolicy.canReadDocument(#id, #docId)")
    public ResponseEntity<CourseDocument> getDocumentById(
            @PathVariable String id,
            @PathVariable String docId) {
        return ResponseEntity.ok(courseService.getDocumentById(docId));
    }

    @PostMapping("/{id}/documents/{docId}/regenerate")
    @PreAuthorize("@accessPolicy.canManageDocument(#id, #docId)")
    public ResponseEntity<CourseDocument> regenerateProblems(
            @PathVariable String id,
            @PathVariable String docId,
            @RequestParam(value = "track", defaultValue = "ALGORITHMS") String track,
            @RequestParam(value = "easyCount", defaultValue = "1") int easyCount,
            @RequestParam(value = "mediumCount", defaultValue = "1") int mediumCount,
            @RequestParam(value = "hardCount", defaultValue = "0") int hardCount,
            @RequestParam(value = "superHardCount", defaultValue = "0") int superHardCount) {
        return ResponseEntity.ok(courseService.regenerateProblemsForDocument(id, docId, track, easyCount, mediumCount, hardCount, superHardCount));
    }

    @PostMapping(value = "/{id}/documents/{docId}/problems", consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("@accessPolicy.canManageDocument(#id, #docId)")
    public ResponseEntity<CourseDocument> generateMoreProblems(
            @PathVariable String id,
            @PathVariable String docId,
            @RequestBody(required = false) GenerateMoreProblemsRequest request) {
        return ResponseEntity.ok(courseService.generateMoreProblemsForDocument(id, docId, request));
    }

    @GetMapping("/{id}/documents/{docId}/file")
    @PreAuthorize("@accessPolicy.canReadDocument(#id, #docId)")
    public ResponseEntity<byte[]> getDocumentFile(
            @PathVariable String id,
            @PathVariable String docId,
            @RequestParam(value = "download", defaultValue = "false") boolean download) {
        CourseDocument doc = courseService.getDocumentById(docId);
        byte[] fileBytes = courseService.getDocumentFileBytes(docId);
        if (fileBytes == null || fileBytes.length == 0) {
            return ResponseEntity.notFound().build();
        }

        String rawContentType = doc.getContentType() != null ? doc.getContentType().toLowerCase() : "application/pdf";
        boolean safeInlineType = rawContentType.equals("application/pdf")
                || rawContentType.equals("text/plain")
                || rawContentType.equals("application/json")
                || rawContentType.equals("image/png")
                || rawContentType.equals("image/jpeg")
                || rawContentType.equals("image/webp");
        String disposition = (download || !safeInlineType) ? "attachment" : "inline";
        String contentType = safeInlineType ? rawContentType : MediaType.APPLICATION_OCTET_STREAM_VALUE;
        String safeFilename = (doc.getFilename() != null ? doc.getFilename() : "document.pdf")
                .replaceAll("[^a-zA-Z0-9._-]", "_");

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition + "; filename=\"" + safeFilename + "\"")
                .header(HttpHeaders.CONTENT_TYPE, contentType)
                .header("X-Content-Type-Options", "nosniff")
                .body(fileBytes);
    }

    /**
     * Dedicated PDF Document Whiteboard Endpoints (Persisted in DB & mirrored to Backblaze B2)
     */
    @PutMapping("/documents/{docId}/whiteboard")
    @PreAuthorize("@accessPolicy.canReadDocument(null, #docId)")
    public ResponseEntity<ProblemWhiteboardDto> saveDocumentWhiteboard(
            @PathVariable String docId,
            @RequestBody ProblemWhiteboardRequest request) {
        String key = "doc_" + docId;
        ProblemWhiteboardDto saved = problemWhiteboardService.saveWhiteboard(key, request);
        return ResponseEntity.ok(saved);
    }

    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Saved document whiteboard found"),
            @ApiResponse(responseCode = "204", description = "No document whiteboard saved yet", content = @Content)
    })
    @GetMapping("/documents/{docId}/whiteboard")
    @PreAuthorize("@accessPolicy.canReadDocument(null, #docId)")
    public ResponseEntity<ProblemWhiteboardDto> getDocumentWhiteboard(
            @PathVariable String docId) {
        String key = "doc_" + docId;
        return problemWhiteboardService.getWhiteboard(key)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.noContent().build());
    }

    @DeleteMapping("/documents/{docId}/whiteboard")
    @PreAuthorize("@accessPolicy.canReadDocument(null, #docId)")
    public ResponseEntity<Void> deleteDocumentWhiteboard(@PathVariable String docId) {
        String key = "doc_" + docId;
        problemWhiteboardService.deleteWhiteboard(key);
        return ResponseEntity.noContent().build();
    }
}
