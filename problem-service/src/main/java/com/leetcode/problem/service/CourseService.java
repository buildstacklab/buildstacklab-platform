package com.leetcode.problem.service;

import com.leetcode.problem.dto.CoursePageDto;
import com.leetcode.problem.dto.GenerateMoreProblemsRequest;
import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.CourseDocument;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.SubmissionRepository;
import com.leetcode.problem.security.ResourceAccessPolicy;
import com.leetcode.problem.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@Transactional
public class CourseService {

    private static final Logger log = LoggerFactory.getLogger(CourseService.class);
    private static final String STORAGE_DIR = "./data/documents/";
    private static final int DEFAULT_PAGE_SIZE = 5;
    private static final int MAX_PAGE_SIZE = 50;
    private static final String GUEST_USER_ID = "guest_user";

    private record CourseVisibilityScope(boolean includeAll, boolean hasUser, String userId, String solvedUserId) {}

    private final CourseRepository courseRepository;
    private final CourseDocumentRepository courseDocumentRepository;
    private final ProblemRepository problemRepository;
    private final SubmissionRepository submissionRepository;
    private final ProblemService problemService;
    private final PdfTextExtractorService pdfTextExtractorService;
    private final AiProblemGeneratorService aiProblemGeneratorService;
    private final CloudStorageService cloudStorageService;
    private final ResourceAccessPolicy accessPolicy;
    private final ResearchPaperGeneratorService researchPaperGeneratorService;

    public CourseService(CourseRepository courseRepository,
                         CourseDocumentRepository courseDocumentRepository,
                         ProblemRepository problemRepository,
                         SubmissionRepository submissionRepository,
                         ProblemService problemService,
                         PdfTextExtractorService pdfTextExtractorService,
                         AiProblemGeneratorService aiProblemGeneratorService,
                         CloudStorageService cloudStorageService,
                         ResourceAccessPolicy accessPolicy) {
        this(courseRepository, courseDocumentRepository, problemRepository, submissionRepository,
                problemService, pdfTextExtractorService, aiProblemGeneratorService,
                cloudStorageService, accessPolicy, null);
    }

    @Autowired
    public CourseService(CourseRepository courseRepository,
                         CourseDocumentRepository courseDocumentRepository,
                         ProblemRepository problemRepository,
                         SubmissionRepository submissionRepository,
                         ProblemService problemService,
                         PdfTextExtractorService pdfTextExtractorService,
                         AiProblemGeneratorService aiProblemGeneratorService,
                         CloudStorageService cloudStorageService,
                         ResourceAccessPolicy accessPolicy,
                         ResearchPaperGeneratorService researchPaperGeneratorService) {
        this.courseRepository = courseRepository;
        this.courseDocumentRepository = courseDocumentRepository;
        this.problemRepository = problemRepository;
        this.submissionRepository = submissionRepository;
        this.problemService = problemService;
        this.pdfTextExtractorService = pdfTextExtractorService;
        this.aiProblemGeneratorService = aiProblemGeneratorService;
        this.cloudStorageService = cloudStorageService;
        this.accessPolicy = accessPolicy;
        this.researchPaperGeneratorService = researchPaperGeneratorService;
    }

    @Transactional(readOnly = true)
    public List<Course> getAllCourses() {
        CourseVisibilityScope scope = resolveVisibilityScope();
        List<Course> courses;
        if (scope.includeAll()) {
            courses = courseRepository.findAllByOrderByCreatedAtDesc();
        } else {
            courses = courseRepository.findByUserIdOrUserIdIsNullOrderByCreatedAtDesc(
                    scope.hasUser() ? scope.userId() : null);
        }
        enrichCourseCounts(courses, scope.solvedUserId());
        return courses;
    }

    @Transactional(readOnly = true)
    public CoursePageDto getCoursesPaged(int page, int size, String query) {
        int safePage = Math.max(0, page);
        int safeSize = size <= 0 ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);
        CourseVisibilityScope scope = resolveVisibilityScope();

        String normalizedQuery = normalizeSearchQuery(query);
        boolean hasQuery = !normalizedQuery.isEmpty();
        String pattern = hasQuery ? "%" + escapeLikePattern(normalizedQuery) + "%" : "";

        Page<Course> coursePage = courseRepository.findVisiblePage(
                scope.includeAll(),
                scope.hasUser(),
                scope.userId(),
                hasQuery,
                pattern,
                PageRequest.of(safePage, safeSize));

        List<Course> items = coursePage.getContent();
        enrichCourseCounts(items, scope.solvedUserId());

        long totalPdfs = courseRepository.countVisibleDocuments(
                scope.includeAll(), scope.hasUser(), scope.userId(), hasQuery, pattern);
        Map<String, Integer> docProbMap = toCountMap(courseRepository.countVisibleDocProblemsGrouped(
                scope.includeAll(), scope.hasUser(), scope.userId(), hasQuery, pattern));
        Map<String, Integer> directProbMap = toCountMap(courseRepository.countVisibleDirectProblemsGrouped(
                scope.includeAll(), scope.hasUser(), scope.userId(), hasQuery, pattern));
        long totalAssignments = computeTotalAssignments(docProbMap, directProbMap);
        long totalSolved = courseRepository.countVisibleSolvedProblems(
                scope.includeAll(), scope.hasUser(), scope.userId(), hasQuery, pattern, scope.solvedUserId());

        return new CoursePageDto(
                items,
                coursePage.getNumber(),
                coursePage.getSize(),
                coursePage.getTotalElements(),
                coursePage.getTotalPages(),
                coursePage.hasNext(),
                totalPdfs,
                totalAssignments,
                totalSolved);
    }

    private CourseVisibilityScope resolveVisibilityScope() {
        boolean includeAll = SecurityUtils.isAdmin();
        String currentUserId = SecurityUtils.isAuthenticated() ? SecurityUtils.getCurrentUserId() : null;
        boolean hasUser = currentUserId != null && !currentUserId.isBlank();
        return new CourseVisibilityScope(
                includeAll,
                hasUser,
                hasUser ? currentUserId : "",
                hasUser ? currentUserId : GUEST_USER_ID);
    }

    private static String normalizeSearchQuery(String query) {
        return query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
    }

    private static String escapeLikePattern(String value) {
        return value
                .replace("!", "!!")
                .replace("%", "!%")
                .replace("_", "!_");
    }

    @Transactional(readOnly = true)
    public Course getCourseById(String id) {
        Course course = courseRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Course not found with id: " + id));
        accessPolicy.requireCanReadCourse(course);
        enrichCourseCounts(List.of(course));
        return course;
    }

    public Course createCourse(Course course) {
        if (course == null) {
            throw new IllegalArgumentException("Course payload cannot be empty");
        }
        String normalizedTitle = normalizeTitle(course.getTitle());
        course.setTitle(normalizedTitle);
        course.setPlatform(normalizePlatform(course.getPlatform()));
        if (course.getId() == null || course.getId().isBlank()) {
            String slug = normalizedTitle.toLowerCase()
                    .replaceAll("[^a-z0-9]+", "-")
                    .replaceAll("^-|-$", "");
            String uniqueSuffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
            String baseSlug = slug.isEmpty() ? "course" : "course_" + slug;
            course.setId(baseSlug + "_" + uniqueSuffix);
        }
        if (course.getCreatedAt() == null) {
            course.setCreatedAt(Instant.now());
        }
        if (SecurityUtils.isAuthenticated()) {
            if (!SecurityUtils.isAdmin() || course.getUserId() == null || course.getUserId().isBlank()) {
                course.setUserId(SecurityUtils.requireCurrentUserId());
            }
        }
        return courseRepository.save(course);
    }

    public Course updateCourse(String id, Course updates) {
        if (updates == null) {
            throw new IllegalArgumentException("Course update payload cannot be empty");
        }
        Course existing = courseRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Course not found with id: " + id));
        accessPolicy.requireCanWriteCourse(existing);

        if (updates.getTitle() != null) {
            existing.setTitle(normalizeTitle(updates.getTitle()));
        }
        if (updates.getPlatform() != null) {
            existing.setPlatform(normalizePlatform(updates.getPlatform()));
        }
        if (updates.getDescription() != null) {
            existing.setDescription(updates.getDescription().trim());
        }

        Course saved = courseRepository.save(existing);
        enrichCourseCounts(List.of(saved));
        return saved;
    }

    private String normalizeTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new IllegalArgumentException("Course title cannot be empty");
        }
        String trimmed = title.trim();
        if (trimmed.length() > 255) {
            throw new IllegalArgumentException("Course title cannot exceed 255 characters");
        }
        return trimmed;
    }

    private String normalizePlatform(String platform) {
        if (platform == null || platform.isBlank()) {
            return "BuildStackLab";
        }
        String trimmed = platform.trim();
        if (trimmed.length() > 64) {
            throw new IllegalArgumentException("Platform / University name cannot exceed 64 characters");
        }
        return trimmed;
    }

    private void enrichCourseCounts(List<Course> courses) {
        enrichCourseCounts(courses, resolveVisibilityScope().solvedUserId());
    }

    private void enrichCourseCounts(List<Course> courses, String solvedUserId) {
        if (courses == null || courses.isEmpty()) {
            return;
        }
        List<String> courseIds = courses.stream().map(Course::getId).toList();
        Map<String, Integer> docCounts = toCountMap(courseDocumentRepository.countDocumentsByCourseIds(courseIds));
        Map<String, Integer> docProbCounts = toCountMap(courseDocumentRepository.countDocProblemIdsByCourseIds(courseIds));
        Map<String, Integer> directProbCounts = toCountMap(problemRepository.countProblemsByCourseIds(courseIds));
        Map<String, Integer> solvedCounts = collectSolvedProblemCounts(courseIds, solvedUserId);

        for (Course course : courses) {
            String cid = course.getId();
            int problemCount = Math.max(docProbCounts.getOrDefault(cid, 0), directProbCounts.getOrDefault(cid, 0));
            course.setDocumentCount(docCounts.getOrDefault(cid, 0));
            course.setProblemCount(problemCount);
            course.setSolvedCount(Math.min(solvedCounts.getOrDefault(cid, 0), problemCount));
        }
    }

    private Map<String, Integer> collectSolvedProblemCounts(List<String> courseIds, String solvedUserId) {
        if (courseIds == null || courseIds.isEmpty()) {
            return Map.of();
        }
        Map<String, Set<String>> solvedByCourse = new HashMap<>();
        mergeSolvedPairs(
                submissionRepository.findSolvedProblemIdsByCourseFromProblems(courseIds, solvedUserId),
                solvedByCourse);
        mergeSolvedPairs(
                submissionRepository.findSolvedProblemIdsByCourseFromDocuments(courseIds, solvedUserId),
                solvedByCourse);

        Map<String, Integer> counts = new HashMap<>();
        for (Map.Entry<String, Set<String>> entry : solvedByCourse.entrySet()) {
            counts.put(entry.getKey(), entry.getValue().size());
        }
        return counts;
    }

    private void mergeSolvedPairs(List<Object[]> rows, Map<String, Set<String>> solvedByCourse) {
        if (rows == null) {
            return;
        }
        for (Object[] row : rows) {
            if (row == null || row.length < 2 || row[0] == null || row[1] == null) {
                continue;
            }
            solvedByCourse.computeIfAbsent((String) row[0], ignored -> new HashSet<>())
                    .add((String) row[1]);
        }
    }

    private long computeTotalAssignments(Map<String, Integer> docCounts, Map<String, Integer> directCounts) {
        Set<String> allCourseIds = new HashSet<>(docCounts.keySet());
        allCourseIds.addAll(directCounts.keySet());
        long total = 0L;
        for (String cid : allCourseIds) {
            total += Math.max(docCounts.getOrDefault(cid, 0), directCounts.getOrDefault(cid, 0));
        }
        return total;
    }

    private Map<String, Integer> toCountMap(List<Object[]> rows) {
        Map<String, Integer> counts = new HashMap<>();
        for (Object[] row : rows) {
            if (row[0] != null && row[1] != null) {
                counts.put(row[0].toString(), ((Number) row[1]).intValue());
            }
        }
        return counts;
    }

    @Transactional
    public void deleteCourse(String id) {
        Course course = getCourseById(id);
        accessPolicy.requireCanWriteCourse(course);

        // 1. Delete all problems directly linked to this course (cascades to testcases & submissions)
        List<Problem> probsByCourse = problemRepository.findByCourseId(id);
        for (Problem p : probsByCourse) {
            problemService.deleteProblem(p.getId());
        }

        // 2. Also delete all problems and disk files for documents in this course
        List<CourseDocument> docs = courseDocumentRepository.findByCourseIdOrderByUploadedAtDesc(id);
        for (CourseDocument doc : docs) {
            List<Problem> probs = problemRepository.findByDocumentId(doc.getId());
            for (Problem p : probs) {
                problemService.deleteProblem(p.getId());
            }
            try {
                Path dir = Paths.get(STORAGE_DIR, doc.getId());
                if (Files.exists(dir)) {
                    try (var s = Files.walk(dir)) {
                        s.sorted(Comparator.reverseOrder())
                         .map(Path::toFile)
                         .forEach(File::delete);
                    }
                }
            } catch (Exception e) {
                log.warn("Failed to delete disk storage for doc {}: {}", doc.getId(), e.getMessage());
            }

            if (doc.getFilename() != null) {
                cloudStorageService.deleteFile("documents/" + doc.getId() + "/" + doc.getFilename());
            }
        }

        courseDocumentRepository.deleteByCourseId(id);
        courseRepository.delete(course);
        log.info("Successfully deleted course {} and all associated problems", id);
    }

    @Transactional(readOnly = true)
    public List<CourseDocument> getDocumentsByCourseId(String courseId) {
        return getDocumentsByCourseId(courseId, null);
    }

    @Transactional(readOnly = true)
    public List<CourseDocument> getDocumentsByCourseId(String courseId, String track) {
        // verify course exists
        getCourseById(courseId);
        List<CourseDocument> docs = courseDocumentRepository.findByCourseIdOrderByUploadedAtDesc(courseId);
        if (track != null && !track.isBlank()) {
            final String targetTrack = TrackType.fromString(track).name();
            docs = docs.stream().filter(d -> {
                String dt = d.getTrack() != null ? TrackType.fromString(d.getTrack()).name() : TrackType.ALGORITHMS.name();
                return targetTrack.equals(dt);
            }).collect(Collectors.toList());
        }
        for (CourseDocument doc : docs) {
            List<Problem> probs = problemRepository.findByDocumentId(doc.getId());
            if (probs.isEmpty() && doc.getProblemIds() != null && !doc.getProblemIds().isEmpty()) {
                probs = problemRepository.findAllById(doc.getProblemIds());
            }
            probs.forEach(problemService::enrichProblemWithStats);
            doc.setProblems(probs);
        }
        return docs;
    }

    public void deleteDocument(String courseId, String docId) {
        CourseDocument doc = getDocumentById(docId);
        if (courseId != null && !courseId.equals(doc.getCourseId())) {
            throw new NoSuchElementException("Document not found in course: " + courseId);
        }
        Course course = getCourseById(doc.getCourseId());
        accessPolicy.requireCanWriteCourse(course);
        // 1. Delete all problems generated by this document (cascades to testcases and submissions)
        List<Problem> probs = problemRepository.findByDocumentId(doc.getId());
        for (Problem p : probs) {
            problemService.deleteProblem(p.getId());
        }
        // 2. Delete file on disk if exists
        try {
            Path dir = Paths.get(STORAGE_DIR, docId);
            if (Files.exists(dir)) {
                try (var s = Files.walk(dir)) {
                    s.sorted(Comparator.reverseOrder())
                     .map(Path::toFile)
                     .forEach(File::delete);
                }
            }
        } catch (Exception e) {
            log.warn("Failed to delete disk storage for doc {}: {}", docId, e.getMessage());
        }

        // 3. Delete file from Backblaze B2 cloud storage
        if (doc.getFilename() != null) {
            cloudStorageService.deleteFile("documents/" + docId + "/" + doc.getFilename());
        }

        // 4. Delete document record
        courseDocumentRepository.delete(doc);
        log.info("Deleted document {} and its {} associated problems from course {}", docId, probs.size(), courseId);
    }

    @Transactional(readOnly = true)
    public CourseDocument getDocumentById(String docId) {
        CourseDocument doc = courseDocumentRepository.findById(docId)
                .orElseThrow(() -> new NoSuchElementException("Document not found with id: " + docId));
        Course course = courseRepository.findById(doc.getCourseId()).orElse(null);
        if (course != null) {
            accessPolicy.requireCanReadCourse(course);
        }
        List<Problem> probs = problemRepository.findByDocumentId(doc.getId());
        if (probs.isEmpty() && doc.getProblemIds() != null && !doc.getProblemIds().isEmpty()) {
            probs = problemRepository.findAllById(doc.getProblemIds());
        }
        probs.forEach(problemService::enrichProblemWithStats);
        doc.setProblems(probs);
        return doc;
    }

    public CourseDocument uploadDocument(String courseId, MultipartFile file, String customTitle) throws IOException {
        return uploadDocument(courseId, file, customTitle, "ALGORITHMS", 1, 1, 0);
    }

    public CourseDocument uploadDocument(String courseId, MultipartFile file, String customTitle, int easyCount, int mediumCount, int hardCount) throws IOException {
        return uploadDocument(courseId, file, customTitle, "ALGORITHMS", easyCount, mediumCount, hardCount);
    }

    public CourseDocument uploadDocument(String courseId, MultipartFile file, String customTitle, String track, int easyCount, int mediumCount, int hardCount) throws IOException {
        return uploadDocument(courseId, file, customTitle, track, easyCount, mediumCount, hardCount, 0);
    }

    public CourseDocument uploadDocument(String courseId, MultipartFile file, String customTitle, String track, int easyCount, int mediumCount, int hardCount, int superHardCount) throws IOException {
        Course course = getCourseById(courseId);
        accessPolicy.requireCanWriteCourse(course);

        String filename = sanitizeFilename(file.getOriginalFilename());
        String title = (customTitle != null && !customTitle.isBlank())
                ? customTitle.trim()
                : filename.replaceAll("(?i)\\.(pdf|json|ya?ml|md|txt)$", "").replace("_", " ").replace("-", " ");

        String extractedText = pdfTextExtractorService.extractText(file);
        byte[] fileBytes = file.getBytes();
        String contentType = file.getContentType() != null ? file.getContentType() : "application/pdf";

        return persistDocumentAndGenerateLabs(
                course, title, filename, contentType, fileBytes, extractedText,
                track, easyCount, mediumCount, hardCount, superHardCount, true);
    }

    public CourseDocument generateAndUploadResearchPaper(
            String courseId,
            List<MultipartFile> files,
            String customTitle,
            String author,
            String track,
            String notes,
            int easyCount,
            int mediumCount,
            int hardCount) throws IOException {
        return generateAndUploadResearchPaper(courseId, files, customTitle, author, track, notes, easyCount, mediumCount, hardCount, 0);
    }

    public CourseDocument generateAndUploadResearchPaper(
            String courseId,
            List<MultipartFile> files,
            String customTitle,
            String author,
            String track,
            String notes,
            int easyCount,
            int mediumCount,
            int hardCount,
            int superHardCount) throws IOException {
        if (researchPaperGeneratorService == null) {
            throw new IllegalStateException("ResearchPaperGeneratorService is not configured");
        }
        boolean hasFile = files != null && files.stream().anyMatch(f -> f != null && !f.isEmpty());
        if (!hasFile && (notes == null || notes.isBlank())) {
            throw new IllegalArgumentException("Please upload at least one screenshot or PDF, or provide notes to generate a research paper.");
        }
        Course course = getCourseById(courseId);
        accessPolicy.requireCanWriteCourse(course);

        ResearchPaperGeneratorService.GeneratedPaperResult generated =
                researchPaperGeneratorService.generatePaper(files, course.getTitle(), track, customTitle, author, notes);

        boolean shouldGenerateLabs = Math.max(0, easyCount) + Math.max(0, mediumCount) + Math.max(0, hardCount) + Math.max(0, superHardCount) > 0;
        return persistDocumentAndGenerateLabs(
                course,
                generated.title(),
                sanitizeFilename(generated.filename()),
                "application/pdf",
                generated.pdfBytes(),
                generated.summaryText(),
                track,
                easyCount,
                mediumCount,
                hardCount,
                superHardCount,
                shouldGenerateLabs);
    }

    private CourseDocument persistDocumentAndGenerateLabs(
            Course course,
            String title,
            String filename,
            String contentType,
            byte[] fileBytes,
            String extractedText,
            String track,
            int easyCount,
            int mediumCount,
            int hardCount,
            int superHardCount,
            boolean generateLabs) {
        String docId = "doc_" + System.currentTimeMillis() + "_" + (int) (Math.random() * 1000);

        CourseDocument doc = new CourseDocument(docId, course.getId(), title, filename, (long) fileBytes.length);
        doc.setExtractedText(extractedText);
        doc.setFileData(fileBytes);
        doc.setContentType(contentType != null ? contentType : "application/pdf");
        doc.setStatus(generateLabs ? "GENERATING" : "READY");
        doc.setTrack(TrackType.fromString(track).name());
        String currentUserId = SecurityUtils.getCurrentUserId();
        if (!"guest_user".equals(currentUserId)) {
            doc.setUserId(currentUserId);
        }
        saveFileToDisk(docId, filename, fileBytes);
        cloudStorageService.uploadFile("documents/" + docId + "/" + filename, fileBytes, doc.getContentType());
        CourseDocument savedDoc = courseDocumentRepository.save(doc);

        if (!generateLabs) {
            return savedDoc;
        }

        try {
            List<Problem> generatedProblems = aiProblemGeneratorService.generateProblemsForDocument(
                    course.getId(),
                    savedDoc.getId(),
                    title,
                    extractedText,
                    savedDoc.getTrack(),
                    easyCount,
                    mediumCount,
                    hardCount,
                    superHardCount,
                    List.of(),
                    null
            );

            List<String> problemIds = generatedProblems.stream().map(Problem::getId).collect(Collectors.toList());
            savedDoc.setProblemIds(problemIds);
            savedDoc.setProblems(generatedProblems);
            savedDoc.setStatus("READY");
        } catch (Exception e) {
            log.error("Failed to generate AI problems for document {}: {}", savedDoc.getId(), e.getMessage(), e);
            savedDoc.setStatus("FAILED");
        }

        return courseDocumentRepository.save(savedDoc);
    }

    public CourseDocument regenerateProblemsForDocument(String courseId, String docId) {
        return regenerateProblemsForDocument(courseId, docId, "ALGORITHMS", 1, 1, 0);
    }

    public CourseDocument regenerateProblemsForDocument(String courseId, String docId, int easyCount, int mediumCount, int hardCount) {
        return regenerateProblemsForDocument(courseId, docId, "ALGORITHMS", easyCount, mediumCount, hardCount);
    }

    public CourseDocument regenerateProblemsForDocument(String courseId, String docId, String track, int easyCount, int mediumCount, int hardCount) {
        return regenerateProblemsForDocument(courseId, docId, track, easyCount, mediumCount, hardCount, 0);
    }

    public CourseDocument regenerateProblemsForDocument(String courseId, String docId, String track, int easyCount, int mediumCount, int hardCount, int superHardCount) {
        return synthesizeProblemsForDocument(courseId, docId, track, easyCount, mediumCount, hardCount, superHardCount, true, null);
    }

    public CourseDocument generateMoreProblemsForDocument(String courseId, String docId, GenerateMoreProblemsRequest request) {
        GenerateMoreProblemsRequest safeReq = request != null ? request : new GenerateMoreProblemsRequest();
        int easy = safeReq.getEasyCount() != null ? safeReq.getEasyCount() : 0;
        int medium = safeReq.getMediumCount() != null ? safeReq.getMediumCount() : 0;
        int hard = safeReq.getHardCount() != null ? safeReq.getHardCount() : 0;
        int superHard = safeReq.getSuperHardCount() != null ? safeReq.getSuperHardCount() : 0;
        return synthesizeProblemsForDocument(
                courseId,
                docId,
                safeReq.getTrack(),
                easy,
                medium,
                hard,
                superHard,
                false,
                safeReq.getFocusHint()
        );
    }

    private CourseDocument synthesizeProblemsForDocument(String courseId, String docId, String track,
                                                         int easyCount, int mediumCount, int hardCount,
                                                         int superHardCount, boolean replaceExisting, String focusHint) {
        CourseDocument doc = getDocumentById(docId);
        if (courseId != null && !courseId.equals(doc.getCourseId())) {
            throw new NoSuchElementException("Document not found in course: " + courseId);
        }
        Course course = getCourseById(doc.getCourseId());
        accessPolicy.requireCanWriteCourse(course);

        int safeEasy = Math.max(0, easyCount);
        int safeMedium = Math.max(0, mediumCount);
        int safeHard = Math.max(0, hardCount);
        int safeSuperHard = Math.max(0, superHardCount);
        int totalRequested = safeEasy + safeMedium + safeHard + safeSuperHard;
        if (!replaceExisting) {
            if (totalRequested <= 0) {
                throw new IllegalArgumentException("Please select at least 1 problem to generate.");
            }
            if (totalRequested > 15) {
                throw new IllegalArgumentException("Can generate at most 15 additional problems per request.");
            }
        }

        String targetTrack = (track != null && !track.isBlank())
                ? TrackType.fromString(track).name()
                : ((doc.getTrack() != null && !doc.getTrack().isBlank())
                        ? TrackType.fromString(doc.getTrack()).name()
                        : TrackType.ALGORITHMS.name());
        if (replaceExisting || doc.getTrack() == null || doc.getTrack().isBlank()) {
            doc.setTrack(targetTrack);
        }

        List<Problem> existing = collectExistingDocumentProblems(doc);
        if (replaceExisting) {
            for (Problem p : existing) {
                problemService.deleteProblem(p.getId());
            }
            existing = List.of();
        }

        String sourceText = firstNonBlankText(doc.getExtractedText(), doc.getExtractedSummary(), "Course document: " + doc.getTitle());
        List<Problem> generatedProblems = aiProblemGeneratorService.generateProblemsForDocument(
                doc.getCourseId(),
                doc.getId(),
                doc.getTitle(),
                sourceText,
                targetTrack,
                safeEasy,
                safeMedium,
                safeHard,
                safeSuperHard,
                existing,
                focusHint
        );

        Set<String> mergedIds = new LinkedHashSet<>();
        List<Problem> mergedProblems = new ArrayList<>();
        if (!replaceExisting) {
            for (Problem p : existing) {
                if (p.getId() != null && mergedIds.add(p.getId())) {
                    mergedProblems.add(p);
                }
            }
        }
        for (Problem p : generatedProblems) {
            if (p.getId() != null && mergedIds.add(p.getId())) {
                mergedProblems.add(p);
            }
        }
        mergedProblems.forEach(problemService::enrichProblemWithStats);

        doc.setProblemIds(new ArrayList<>(mergedIds));
        doc.setProblems(mergedProblems);
        doc.setStatus("READY");
        return courseDocumentRepository.save(doc);
    }

    private List<Problem> collectExistingDocumentProblems(CourseDocument doc) {
        Map<String, Problem> byId = new LinkedHashMap<>();
        for (Problem p : problemRepository.findByDocumentId(doc.getId())) {
            if (p != null && p.getId() != null) {
                byId.put(p.getId(), p);
            }
        }
        if (doc.getProblemIds() != null && !doc.getProblemIds().isEmpty()) {
            List<String> missingIds = doc.getProblemIds().stream()
                    .filter(pid -> pid != null && !byId.containsKey(pid))
                    .toList();
            if (!missingIds.isEmpty()) {
                for (Problem p : problemRepository.findAllById(missingIds)) {
                    if (p != null && p.getId() != null) {
                        byId.put(p.getId(), p);
                    }
                }
            }
        }
        return new ArrayList<>(byId.values());
    }

    private static String firstNonBlankText(String... candidates) {
        for (String c : candidates) {
            if (c != null && !c.isBlank()) {
                return c;
            }
        }
        return "";
    }

    private static String sanitizeFilename(String rawFilename) {
        if (rawFilename == null || rawFilename.isBlank()) {
            return "document.pdf";
        }
        String base = Paths.get(rawFilename).getFileName().toString();
        String cleaned = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        return cleaned.isBlank() ? "document.pdf" : cleaned;
    }

    private void saveFileToDisk(String docId, String filename, byte[] bytes) {
        try {
            Path dir = Paths.get(STORAGE_DIR, docId).toAbsolutePath().normalize();
            String safeName = sanitizeFilename(filename);
            Path target = dir.resolve(safeName).normalize();
            if (!target.startsWith(dir)) {
                throw new IllegalArgumentException("Invalid document filename");
            }
            Files.createDirectories(dir);
            Files.write(target, bytes);
            log.info("Persisted document file to disk at: {}/{}", dir, safeName);
        } catch (Exception e) {
            log.warn("Failed to save document file to disk for {}: {}", docId, e.getMessage());
        }
    }

    @Transactional
    public byte[] getDocumentFileBytes(String docId) {
        CourseDocument doc = courseDocumentRepository.findById(docId)
                .orElseThrow(() -> new NoSuchElementException("Document not found with id: " + docId));
        Course course = courseRepository.findById(doc.getCourseId()).orElse(null);
        if (course != null) {
            accessPolicy.requireCanReadCourse(course);
        }

        if (doc.getFileData() != null && doc.getFileData().length > 0) {
            return doc.getFileData();
        }

        // 1. Try reading from Backblaze B2 cloud storage
        if (doc.getFilename() != null) {
            String s3Key = "documents/" + docId + "/" + doc.getFilename();
            byte[] cloudBytes = cloudStorageService.downloadFile(s3Key);
            if (cloudBytes != null && cloudBytes.length > 0) {
                doc.setFileData(cloudBytes);
                courseDocumentRepository.save(doc);
                saveFileToDisk(docId, doc.getFilename(), cloudBytes);
                return cloudBytes;
            }
        }

        // 2. Try reading from disk storage
        try {
            Path diskPath = Paths.get(STORAGE_DIR, docId, doc.getFilename());
            if (Files.exists(diskPath)) {
                byte[] bytes = Files.readAllBytes(diskPath);
                doc.setFileData(bytes);
                courseDocumentRepository.save(doc);
                return bytes;
            }
        } catch (Exception ignored) {}

        // 2. Fallback check for pre-existing uploaded documents
        byte[] fallback = findFallbackDocumentBytes(doc);
        if (fallback != null && fallback.length > 0) {
            doc.setFileData(fallback);
            courseDocumentRepository.save(doc);
            return fallback;
        }

        // 3. Synthesize a clean, professional PDF document if original raw file is missing
        byte[] synthesizedPdf = synthesizePdfForDocument(doc);
        if (synthesizedPdf != null && synthesizedPdf.length > 0) {
            doc.setFileData(synthesizedPdf);
            if (doc.getContentType() == null) doc.setContentType("application/pdf");
            if (doc.getFileSize() == null || doc.getFileSize() == 0) doc.setFileSize((long) synthesizedPdf.length);
            courseDocumentRepository.save(doc);
            String filename = doc.getFilename() != null ? doc.getFilename() : (doc.getTitle() + ".pdf");
            saveFileToDisk(doc.getId(), filename, synthesizedPdf);
            return synthesizedPdf;
        }

        return new byte[0];
    }

    private byte[] synthesizePdfForDocument(CourseDocument doc) {
        try (PDDocument pdf = new PDDocument();
             ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDPage page = new PDPage(PDRectangle.A4);
            pdf.addPage(page);

            PDType1Font fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDType1Font fontNormal = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

            try (PDPageContentStream cs = new PDPageContentStream(pdf, page)) {
                // Title
                cs.beginText();
                cs.setFont(fontBold, 16);
                cs.newLineAtOffset(50, 780);
                String title = doc.getTitle() != null ? doc.getTitle() : "Course Document Notes";
                cs.showText(sanitizeTextForPdf(title));
                cs.endText();

                // Subtitle / Course info
                cs.beginText();
                cs.setFont(fontNormal, 10);
                cs.newLineAtOffset(50, 758);
                cs.showText("Course Note Reference: " + sanitizeTextForPdf(doc.getFilename() != null ? doc.getFilename() : title));
                cs.endText();

                // Separator line
                cs.moveTo(50, 745);
                cs.lineTo(545, 745);
                cs.setStrokingColor(180 / 255f, 180 / 255f, 180 / 255f);
                cs.stroke();

                // Content lines
                String textContent = doc.getExtractedText();
                if (textContent == null || textContent.isBlank()) {
                    textContent = "Study notes and algorithmic practice problems for " + title + ".\n\n"
                            + "This document provides theoretical foundations, code implementation guidelines,\n"
                            + "and algorithmic practice challenges for this module.\n\n"
                            + "Review the practice problems in the sidebar to solve and run unit test cases.";
                }

                String[] lines = textContent.split("\\r?\\n");
                float y = 720;
                cs.beginText();
                cs.setFont(fontNormal, 9);
                cs.newLineAtOffset(50, y);

                for (String rawLine : lines) {
                    if (y < 60) break;
                    String sanitized = sanitizeTextForPdf(rawLine);
                    if (sanitized.isEmpty()) {
                        cs.newLineAtOffset(0, -12);
                        y -= 12;
                        continue;
                    }
                    while (sanitized.length() > 80 && y > 60) {
                        String chunk = sanitized.substring(0, 80);
                        sanitized = sanitized.substring(80);
                        cs.showText(chunk);
                        cs.newLineAtOffset(0, -13);
                        y -= 13;
                    }
                    if (!sanitized.isEmpty() && y > 60) {
                        cs.showText(sanitized);
                        cs.newLineAtOffset(0, -13);
                        y -= 13;
                    }
                }
                cs.endText();
            }

            pdf.save(baos);
            log.info("Synthesized PDF document for doc {}: {} bytes", doc.getId(), baos.size());
            return baos.toByteArray();
        } catch (Exception e) {
            log.error("Failed to synthesize fallback PDF for doc {}: {}", doc.getId(), e.getMessage(), e);
            return new byte[0];
        }
    }

    private String sanitizeTextForPdf(String input) {
        if (input == null) return "";
        return input.replaceAll("[^\\x20-\\x7E]", " ").trim();
    }

    private byte[] findFallbackDocumentBytes(CourseDocument doc) {
        String filename = doc.getFilename();
        if (filename == null) return null;

        List<String> candidatePaths = List.of(
                "/home/pavan/Documents/knowledgegraph/" + filename,
                "/home/pavan/Downloads/knowledgegraph/" + filename,
                "/home/pavan/knowledgegraph/" + filename,
                "/home/pavan/Documents/" + filename,
                "/tmp/" + filename
        );

        for (String p : candidatePaths) {
            try {
                Path path = Paths.get(p);
                if (Files.exists(path)) {
                    log.info("Found pre-existing fallback file for doc {}: {}", doc.getId(), p);
                    byte[] bytes = Files.readAllBytes(path);
                    saveFileToDisk(doc.getId(), filename, bytes);
                    return bytes;
                }
            } catch (Exception ignored) {}
        }
        return null;
    }
}
