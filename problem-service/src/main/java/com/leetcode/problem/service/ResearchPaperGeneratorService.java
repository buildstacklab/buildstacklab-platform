package com.leetcode.problem.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.TrackType;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Generates publication-style research paper PDFs from uploaded screenshots (via OCR + dark-mode
 * preprocessing), PDFs, or notes using Groq LLM synthesis and Tectonic LaTeX (with PDFBox fallback).
 */
@Service
public class ResearchPaperGeneratorService {

    private static final Logger log = LoggerFactory.getLogger(ResearchPaperGeneratorService.class);
    private static final String PROMPT_RESOURCE = "/prompts/research-paper-gen.txt";
    private static final int MAX_SOURCE_CHARS = 12000;
    private static final int MAX_ATTACHMENTS = 8;
    private static final int MAX_OCR_IMAGE_DIM = 3200;
    private static final int MAX_PDF_OCR_PAGES = 4;
    private static final Set<String> IMAGE_EXTS = Set.of(".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp");
    private static final Pattern INLINE_CODE_BACKTICK = Pattern.compile("`([^`\\n]+)`");

    public record GeneratedPaperResult(
            String title,
            String filename,
            String summaryText,
            byte[] pdfBytes,
            String engineUsed
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class PaperSpec {
        public String title;
        public String abstractText;
        public List<String> keywords;
        public TableSpec overviewTable;
        public TableSpec symbolTable;
        public List<SectionSpec> sections;
        public List<PitfallSpec> pitfalls;
        public TableSpec dryRunTable;
        public TableSpec edgeCasesTable;
        public List<ImplSpec> implementations;
        public List<String> checklist;
        public String conclusion;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class TableSpec {
        public String caption;
        public List<String> headers;
        public List<List<String>> rows;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class SectionSpec {
        public String heading;
        public String intuitionQuote;
        public List<String> paragraphs;
        public List<String> bullets;
        public String mathFormula;
        public DiagramSpec diagram;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class DiagramSpec {
        public String caption;
        public List<DiagramNode> nodes;
        public List<DiagramEdge> edges;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class DiagramNode {
        public String id;
        public String label;
        public String tone;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class DiagramEdge {
        public String from;
        public String to;
        public String label;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class PitfallSpec {
        public String title;
        public String detail;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class ImplSpec {
        public String label;
        public String language;
        public String complexity;
        public String code;
    }

    private final GroqChatClient groqChatClient;
    private final PdfTextExtractorService pdfTextExtractorService;
    private final ObjectMapper objectMapper;
    private volatile String cachedPromptTemplate;

    @Value("${research.paper.tectonic-bin:}")
    private String configuredTectonicBin = "";

    @Value("${research.paper.tesseract-bin:}")
    private String configuredTesseractBin = "";

    @Value("${research.paper.tectonic-cache:}")
    private String configuredTectonicCache = "";

    @Autowired
    public ResearchPaperGeneratorService(
            GroqChatClient groqChatClient,
            PdfTextExtractorService pdfTextExtractorService,
            ObjectMapper objectMapper) {
        this.groqChatClient = groqChatClient;
        this.pdfTextExtractorService = pdfTextExtractorService;
        this.objectMapper = objectMapper;
    }

    public GeneratedPaperResult generatePaper(
            MultipartFile file,
            String courseTitle,
            String track,
            String customTitle,
            String author,
            String notes) throws IOException {
        return generatePaper(
                file != null && !file.isEmpty() ? List.of(file) : List.of(),
                courseTitle, track, customTitle, author, notes);
    }

    public GeneratedPaperResult generatePaper(
            List<MultipartFile> files,
            String courseTitle,
            String track,
            String customTitle,
            String author,
            String notes) throws IOException {

        List<MultipartFile> validFiles = normalizeFiles(files);
        String sourceText = extractSourceMaterial(validFiles, notes);
        if (sourceText.isBlank()) {
            throw new IllegalArgumentException(
                    "Could not extract readable text from the uploaded screenshots/PDFs. "
                            + "Please upload clearer screenshots/PDFs or add brief notes describing the topic.");
        }

        TrackType trackType = TrackType.fromString(track);
        String resolvedAuthor = nonBlankOr(author, "BuildStackLab Researcher");
        PaperSpec spec = synthesizePaperSpec(sourceText, courseTitle, trackType, customTitle, notes);
        if (customTitle != null && !customTitle.isBlank()) {
            spec.title = customTitle.trim();
        }
        if (spec.title == null || spec.title.isBlank()) {
            spec.title = deriveDefaultTitle(validFiles, notes, courseTitle);
        }

        String fullTex = buildLatexDocument(spec, resolvedAuthor, trackType);
        byte[] pdfBytes = null;
        String engineUsed = "PDFBox";

        Path tempDir = Files.createTempDirectory("bsl-research-paper-");
        try {
            byte[] compiled = tryCompileWithTectonic(tempDir, fullTex);
            if (compiled == null) {
                String simplifiedTex = buildLatexDocument(stripComplexMathAndDiagrams(spec), resolvedAuthor, trackType);
                compiled = tryCompileWithTectonic(tempDir, simplifiedTex);
            }
            if (compiled != null && compiled.length > 0) {
                pdfBytes = compiled;
                engineUsed = "Tectonic";
            }
        } finally {
            deleteDirectoryQuietly(tempDir);
        }

        if (pdfBytes == null || pdfBytes.length == 0) {
            pdfBytes = renderPdfBoxFallback(spec, resolvedAuthor);
            engineUsed = "PDFBox";
        }

        String filename = sanitizePdfFilename(spec.title);
        String summaryText = buildExtractedSummaryText(spec, sourceText);
        log.info("Generated research paper '{}' ({} bytes, engine={}, track={})",
                spec.title, pdfBytes.length, engineUsed, trackType);
        return new GeneratedPaperResult(spec.title, filename, summaryText, pdfBytes, engineUsed);
    }

    String extractSourceMaterial(MultipartFile file, String notes) throws IOException {
        return extractSourceMaterial(file != null && !file.isEmpty() ? List.of(file) : List.of(), notes);
    }

    String extractSourceMaterial(List<MultipartFile> files, String notes) throws IOException {
        List<MultipartFile> validFiles = normalizeFiles(files);
        if (validFiles.size() > MAX_ATTACHMENTS) {
            throw new IllegalArgumentException("At most " + MAX_ATTACHMENTS + " screenshots/documents can be combined at once.");
        }

        StringBuilder combined = new StringBuilder();
        int notesReserve = (notes != null && !notes.isBlank()) ? Math.min(2000, notes.trim().length() + 40) : 0;
        int fileBudget = Math.max(1500, (MAX_SOURCE_CHARS - notesReserve) / Math.max(1, validFiles.size()));

        for (int idx = 0; idx < validFiles.size(); idx++) {
            MultipartFile file = validFiles.get(idx);
            String extracted = extractSingleFileText(file);
            if (extracted != null && !extracted.isBlank()) {
                String trimmed = extracted.trim();
                if (trimmed.length() > fileBudget) {
                    trimmed = trimmed.substring(0, fileBudget);
                }
                if (!combined.isEmpty()) combined.append("\n\n");
                if (validFiles.size() > 1) {
                    String label = nonBlankOr(file.getOriginalFilename(), "Attachment " + (idx + 1));
                    combined.append("=== Attachment ").append(idx + 1).append(" (").append(label).append(") ===\n");
                }
                combined.append(trimmed);
            }
        }
        if (notes != null && !notes.isBlank()) {
            if (!combined.isEmpty()) combined.append("\n\nAdditional User Notes:\n");
            combined.append(notes.trim());
        }
        String text = combined.toString().trim();
        return text.length() > MAX_SOURCE_CHARS ? text.substring(0, MAX_SOURCE_CHARS) : text;
    }

    private String extractSingleFileText(MultipartFile file) throws IOException {
        String filename = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase(Locale.ROOT) : "";
        String contentType = file.getContentType() != null ? file.getContentType().toLowerCase(Locale.ROOT) : "";
        byte[] bytes = file.getBytes();

        if (isImageInput(filename, contentType)) {
            return extractTextFromImageBytes(bytes);
        }
        if (filename.endsWith(".pdf") || isPdfMagic(bytes)) {
            String extracted = pdfTextExtractorService.extractText(file);
            if (extracted == null || extracted.trim().length() < 80) {
                String ocrPdf = extractTextFromScannedPdf(bytes);
                if (ocrPdf.length() > (extracted != null ? extracted.length() : 0)) {
                    return ocrPdf;
                }
            }
            return extracted;
        }
        return pdfTextExtractorService.extractText(file);
    }

    private static List<MultipartFile> normalizeFiles(List<MultipartFile> files) {
        if (files == null || files.isEmpty()) return List.of();
        List<MultipartFile> valid = new ArrayList<>(files.size());
        for (MultipartFile f : files) {
            if (f != null && !f.isEmpty()) valid.add(f);
        }
        return valid;
    }

    private String extractTextFromScannedPdf(byte[] pdfBytes) {
        if (resolveBinary(configuredTesseractBin, List.of("tesseract", "/usr/bin/tesseract", "/usr/local/bin/tesseract")) == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
            PDFRenderer renderer = new PDFRenderer(doc);
            int pages = Math.min(doc.getNumberOfPages(), MAX_PDF_OCR_PAGES);
            for (int i = 0; i < pages; i++) {
                BufferedImage pageImg = renderer.renderImageWithDPI(i, 160f, ImageType.GRAY);
                String pageText = runTesseractOnImage(pageImg);
                if (!pageText.isBlank()) {
                    sb.append(pageText).append("\n\n");
                }
            }
        } catch (Exception e) {
            log.warn("Scanned PDF OCR fallback failed: {}", e.getMessage());
        }
        return sb.toString().trim();
    }

    private String extractTextFromImageBytes(byte[] imageBytes) throws IOException {
        try (var in = new java.io.ByteArrayInputStream(imageBytes)) {
            BufferedImage src = ImageIO.read(in);
            if (src == null) {
                throw new IllegalArgumentException("Unsupported or corrupted image screenshot.");
            }
            BufferedImage prepared = preprocessImageForOcr(src);
            return runTesseractOnImage(prepared);
        }
    }

    /**
     * Converts dark-mode UI screenshots into high-contrast black-on-white grayscale and upscales
     * moderately sized captures (bounded by MAX_OCR_IMAGE_DIM) for crisp Tesseract recognition.
     */
    static BufferedImage preprocessImageForOcr(BufferedImage src) {
        int srcW = Math.max(1, src.getWidth());
        int srcH = Math.max(1, src.getHeight());

        long brightnessSum = 0;
        long samples = 0;
        for (int y = 0; y < srcH; y += 4) {
            for (int x = 0; x < srcW; x += 4) {
                int rgb = src.getRGB(x, y);
                int r = (rgb >> 16) & 0xFF;
                int g = (rgb >> 8) & 0xFF;
                int b = rgb & 0xFF;
                brightnessSum += (r + g + b) / 3;
                samples++;
            }
        }
        boolean isDarkMode = samples > 0 && (brightnessSum / samples) < 128;

        double scale = srcW < 2200 ? Math.min(2.0, (double) MAX_OCR_IMAGE_DIM / Math.max(srcW, srcH)) : 1.0;
        scale = Math.max(1.0, scale);
        int dstW = Math.min(MAX_OCR_IMAGE_DIM, (int) Math.round(srcW * scale));
        int dstH = Math.min(MAX_OCR_IMAGE_DIM, (int) Math.round(srcH * scale));

        BufferedImage gray = new BufferedImage(dstW, dstH, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g2 = gray.createGraphics();
        g2.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g2.drawImage(src, 0, 0, dstW, dstH, null);
        g2.dispose();

        if (isDarkMode) {
            var raster = gray.getRaster();
            for (int y = 0; y < dstH; y++) {
                for (int x = 0; x < dstW; x++) {
                    raster.setSample(x, y, 0, 255 - raster.getSample(x, y, 0));
                }
            }
        }
        return gray;
    }

    private String runTesseractOnImage(BufferedImage image) {
        String bin = resolveBinary(configuredTesseractBin, List.of("tesseract", "/usr/bin/tesseract", "/usr/local/bin/tesseract"));
        if (bin == null) {
            log.warn("Tesseract OCR binary not installed; skipping image OCR.");
            return "";
        }
        Path tempImg = null;
        try {
            tempImg = Files.createTempFile("bsl-ocr-", ".png");
            ImageIO.write(image, "png", tempImg.toFile());
            ProcessBuilder pb = new ProcessBuilder(bin, tempImg.toAbsolutePath().toString(), "stdout", "--psm", "3");
            pb.redirectErrorStream(false);
            Process proc = pb.start();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            Thread reader = Thread.startVirtualThread(() -> {
                try { proc.getInputStream().transferTo(out); } catch (Exception ignored) {}
            });
            if (!proc.waitFor(30, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                return "";
            }
            reader.join(2000);
            return out.toString(StandardCharsets.UTF_8).trim();
        } catch (Exception e) {
            log.warn("Tesseract execution failed: {}", e.getMessage());
            return "";
        } finally {
            if (tempImg != null) {
                try { Files.deleteIfExists(tempImg); } catch (IOException ignored) {}
            }
        }
    }

    PaperSpec synthesizePaperSpec(
            String sourceText,
            String courseTitle,
            TrackType trackType,
            String customTitle,
            String notes) {
        if (groqChatClient.isConfigured()) {
            String prompt = loadPromptTemplate()
                    .replace("{{COURSE_TITLE}}", nonBlankOr(courseTitle, "BuildStackLab Course"))
                    .replace("{{TRACK}}", trackType.name())
                    .replace("{{CUSTOM_TITLE}}", customTitle != null ? customTitle.trim() : "")
                    .replace("{{USER_NOTES}}", notes != null ? notes.trim() : "")
                    .replace("{{SOURCE_TEXT}}", sourceText);

            GroqChatClient.ChatOptions opts = GroqChatClient.ChatOptions.ofText(
                    0.25, 8192, 65, "BuildStackLab-ResearchPaper/1.0").withReasoningEffort("low");
            for (String model : groqChatClient.modelChain()) {
                try {
                    String raw = groqChatClient.complete(
                            model,
                            List.of(new GroqChatClient.ChatMessage("user", prompt)),
                            opts);
                    String json = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(raw));
                    PaperSpec parsed = objectMapper.readValue(json, PaperSpec.class);
                    if (parsed != null && parsed.sections != null && !parsed.sections.isEmpty()) {
                        return parsed;
                    }
                } catch (Exception e) {
                    log.warn("Groq model {} failed research paper synthesis: {}", model, e.getMessage());
                }
            }
        }
        return buildDeterministicPaperSpec(sourceText, courseTitle, trackType, customTitle);
    }

    PaperSpec buildDeterministicPaperSpec(String sourceText, String courseTitle, TrackType trackType, String customTitle) {
        PaperSpec spec = new PaperSpec();
        spec.title = nonBlankOr(customTitle, "Technical Analysis and Study Notes: " + nonBlankOr(courseTitle, trackType.name()));
        String preview = sourceText.length() > 380 ? sourceText.substring(0, 380).replaceAll("\\s+", " ") + "..." : sourceText.replaceAll("\\s+", " ");
        spec.abstractText = "This paper presents a structured technical synthesis generated from uploaded course material ("
                + trackType.name() + "). Source summary: " + preview;
        spec.keywords = List.of(trackType.name().toLowerCase(Locale.ROOT), "algorithmic analysis", "system synthesis", "study notes");

        SectionSpec s1 = new SectionSpec();
        s1.heading = "Extracted Source Overview";
        s1.intuitionQuote = "Key material captured directly from the uploaded screenshot, document, or study notes.";
        s1.paragraphs = splitIntoParagraphs(sourceText, 5);
        spec.sections = List.of(s1);

        PitfallSpec p1 = new PitfallSpec();
        p1.title = "Verify Edge Cases and Constraints";
        p1.detail = "Always check boundary sizes (empty/single inputs), integer overflow bounds, and state invariants before finalizing.";
        spec.pitfalls = List.of(p1);

        spec.checklist = List.of(
                "Verify problem constraints and data types from the source specification.",
                "Trace a minimal concrete example by hand before writing code.",
                "Check edge cases including zero, single-element, and maximum-scale inputs."
        );
        spec.conclusion = "Review the extracted findings above and generate interactive practice labs in the workspace to solidify mastery.";
        return spec;
    }

    String buildLatexDocument(PaperSpec spec, String author, TrackType trackType) {
        StringBuilder body = new StringBuilder();
        if (spec.sections != null) {
            for (SectionSpec sec : spec.sections) {
                if (sec == null || sec.heading == null || sec.heading.isBlank()) continue;
                body.append("\\section{").append(escapeProse(sec.heading)).append("}\n");
                if (sec.intuitionQuote != null && !sec.intuitionQuote.isBlank()) {
                    body.append("\\begin{quote}\n\\textbf{Core Intuition:} ")
                        .append(escapeProse(sec.intuitionQuote)).append("\n\\end{quote}\n");
                }
                if (sec.paragraphs != null) {
                    for (String para : sec.paragraphs) {
                        if (para != null && !para.isBlank()) {
                            body.append(escapeProse(para)).append("\n\n");
                        }
                    }
                }
                if (sec.bullets != null && !sec.bullets.isEmpty()) {
                    body.append("\\begin{itemize}\n");
                    for (String b : sec.bullets) {
                        if (b != null && !b.isBlank()) {
                            body.append("    \\item ").append(escapeProse(b)).append("\n");
                        }
                    }
                    body.append("\\end{itemize}\n\n");
                }
                if (sec.mathFormula != null && !sec.mathFormula.isBlank()) {
                    String formula = sec.mathFormula.trim()
                            .replaceAll("^\\\\\\[|\\]$", "")
                            .replaceAll("^\\$\\$|\\$\\$$", "")
                            .replace("\\n", "\n")
                            .trim();
                    if (formula.contains("\n")) {
                        String joined = formula.replaceAll("\\s*\\r?\\n+\\s*", " \\\\\\\\ ");
                        body.append("\\begin{gather*}\n").append(joined).append("\n\\end{gather*}\n\n");
                    } else {
                        body.append("\\[\n").append(formula).append("\n\\]\n\n");
                    }
                }
                if (sec.diagram != null && sec.diagram.nodes != null && !sec.diagram.nodes.isEmpty()) {
                    body.append(renderTikzDiagram(sec.diagram));
                }
            }
        }

        if (spec.overviewTable != null) {
            body.append(renderTable(spec.overviewTable));
        }
        if (spec.symbolTable != null) {
            body.append(renderTable(spec.symbolTable));
        }
        if (spec.pitfalls != null && !spec.pitfalls.isEmpty()) {
            body.append("\\section{Common Pitfalls and Edge-Case Guardrails}\n\\begin{enumerate}\n");
            for (PitfallSpec p : spec.pitfalls) {
                if (p == null) continue;
                body.append("    \\item \\textbf{").append(escapeProse(nonBlankOr(p.title, "Key Pitfall")))
                    .append(":} ").append(escapeProse(nonBlankOr(p.detail, ""))).append("\n");
            }
            body.append("\\end{enumerate}\n\n");
        }
        if (spec.dryRunTable != null || spec.edgeCasesTable != null) {
            body.append("\\clearpage\n\\section{Step-by-Step Dry Run and Boundary Cases}\n");
            if (spec.dryRunTable != null) body.append(renderTable(spec.dryRunTable));
            if (spec.edgeCasesTable != null) body.append(renderTable(spec.edgeCasesTable));
        }
        if (spec.implementations != null && !spec.implementations.isEmpty()) {
            body.append("\\section{Reference Implementations}\n");
            for (ImplSpec impl : spec.implementations) {
                if (impl == null || impl.code == null || impl.code.isBlank()) continue;
                String heading = nonBlankOr(impl.label, "Implementation")
                        + (impl.complexity != null && !impl.complexity.isBlank() ? " (" + impl.complexity + ")" : "");
                body.append("\\subsection{").append(escapeProse(heading)).append("}\n");
                body.append("\\begin{footnotesize}\n\\begin{verbatim}\n")
                    .append(sanitizeVerbatim(impl.code)).append("\n\\end{verbatim}\n\\end{footnotesize}\n\n");
            }
        }
        if ((spec.checklist != null && !spec.checklist.isEmpty()) || (spec.conclusion != null && !spec.conclusion.isBlank())) {
            body.append("\\section{Summary Checklist and Conclusion}\n");
            if (spec.checklist != null && !spec.checklist.isEmpty()) {
                body.append("\\begin{enumerate}\n");
                for (String item : spec.checklist) {
                    if (item != null && !item.isBlank()) {
                        body.append("    \\item ").append(escapeProse(item)).append("\n");
                    }
                }
                body.append("\\end{enumerate}\n\n");
            }
            if (spec.conclusion != null && !spec.conclusion.isBlank()) {
                body.append(escapeProse(spec.conclusion)).append("\n");
            }
        }

        List<String> kw = (spec.keywords != null && !spec.keywords.isEmpty())
                ? spec.keywords
                : List.of(trackType.name().toLowerCase(Locale.ROOT), "algorithmic analysis", "formal guide");
        String keywordsLine = kw.stream().limit(8).map(ResearchPaperGeneratorService::escapeProse).reduce((a, b) -> a + ", " + b).orElse("computer science");

        return "\\documentclass[10pt,journal,compsoc,onecolumn]{IEEEtran}\n"
                + "\\usepackage[utf8]{inputenc}\n"
                + "\\usepackage{amsmath,amsfonts,amssymb,amsthm,graphicx,cite,textcomp,tikz,booktabs,url}\n"
                + "\\usetikzlibrary{arrows,arrows.meta,positioning,shapes.geometric,calc}\n"
                + "\\emergencystretch 2em\n"
                + "\\newtheorem{theorem}{Theorem}\n"
                + "\\newtheorem{lemma}[theorem]{Lemma}\n"
                + "\\begin{document}\n"
                + "\\title{" + escapeProse(nonBlankOr(spec.title, "Technical Research Paper")) + "}\n"
                + "\\author{" + escapeProse(author) + "}\n"
                + "\\IEEEtitleabstractindextext{%\n"
                + "\\begin{abstract}\n" + escapeProse(nonBlankOr(spec.abstractText, "Technical analysis.")) + "\n\\end{abstract}\n"
                + "\\begin{IEEEkeywords}\n" + keywordsLine + "\n\\end{IEEEkeywords}\n"
                + "}\n"
                + "\\maketitle\n"
                + "\\IEEEdisplaynontitleabstractindextext\n\n"
                + body
                + "\\end{document}\n";
    }

    private String renderTable(TableSpec table) {
        if (table.headers == null || table.headers.isEmpty() || table.rows == null || table.rows.isEmpty()) {
            return "";
        }
        int cols = Math.min(6, table.headers.size());
        int[] maxLen = new int[cols];
        for (int c = 0; c < cols; c++) {
            maxLen[c] = stripInlineMath(table.headers.get(c)).length();
        }
        for (List<String> row : table.rows) {
            if (row == null) continue;
            for (int c = 0; c < cols && c < row.size(); c++) {
                maxLen[c] = Math.max(maxLen[c], stripInlineMath(row.get(c)).length());
            }
        }

        // Assign wrapping p{...} widths to verbose columns so tables stay crisp at 9pt without shrinking or stretching
        int longSum = 0;
        for (int c = 0; c < cols; c++) {
            if (maxLen[c] > 28) longSum += maxLen[c];
        }
        StringBuilder colSpec = new StringBuilder();
        double availWrapCm = Math.max(5.5, 16.0 - 2.2 * cols);
        for (int c = 0; c < cols; c++) {
            if (maxLen[c] > 28 && longSum > 0) {
                double w = Math.max(3.6, Math.min(8.5, availWrapCm * ((double) maxLen[c] / longSum)));
                colSpec.append(String.format(Locale.ROOT, "p{%.1fcm}", w));
            } else {
                colSpec.append('l');
            }
        }

        boolean needsShrink = cols >= 5 && longSum == 0;
        StringBuilder sb = new StringBuilder();
        sb.append("\\begin{table}[htbp]\n\\centering\n\\small\n");
        if (table.caption != null && !table.caption.isBlank()) {
            sb.append("\\caption{").append(escapeProse(table.caption)).append("}\n");
        }
        if (needsShrink) sb.append("\\resizebox{\\textwidth}{!}{%\n");
        sb.append("\\begin{tabular}{").append(colSpec).append("}\n\\toprule\n");
        for (int c = 0; c < cols; c++) {
            if (c > 0) sb.append(" & ");
            sb.append("\\textbf{").append(escapeProse(table.headers.get(c))).append("}");
        }
        sb.append(" \\\\\n\\midrule\n");
        for (List<String> row : table.rows) {
            if (row == null) continue;
            for (int c = 0; c < cols; c++) {
                if (c > 0) sb.append(" & ");
                String cell = c < row.size() && row.get(c) != null ? row.get(c) : "";
                sb.append(escapeProse(cell));
            }
            sb.append(" \\\\\n");
        }
        sb.append("\\bottomrule\n\\end{tabular}");
        if (needsShrink) sb.append("%\n}");
        sb.append("\n\\end{table}\n\n");
        return sb.toString();
    }

    private String renderTikzDiagram(DiagramSpec diagram) {
        List<DiagramNode> nodes = diagram.nodes.stream().limit(5).toList();
        if (nodes.isEmpty()) return "";

        Map<String, Integer> idToIndex = new LinkedHashMap<>();
        double stepX = nodes.size() <= 1 ? 0 : Math.max(3.4, Math.min(4.8, 13.6 / (nodes.size() - 1)));
        StringBuilder sb = new StringBuilder();
        sb.append("\\begin{figure}[htbp]\n\\centering\n");
        if (nodes.size() >= 4) {
            sb.append("\\resizebox{\\textwidth}{!}{%\n");
        }
        sb.append("\\begin{tikzpicture}[\n")
          .append("    nodebox/.style={draw=black!75, rounded corners=4pt, minimum width=2.3cm, minimum height=0.82cm, align=center, font=\\footnotesize\\bfseries, fill=blue!8}\n")
          .append("]\n");

        for (int i = 0; i < nodes.size(); i++) {
            DiagramNode n = nodes.get(i);
            String rawId = nonBlankOr(n.id, "n" + i);
            idToIndex.put(rawId, i);
            String fill = switch (nonBlankOr(n.tone, "blue").toLowerCase(Locale.ROOT)) {
                case "green" -> "green!12, draw=green!60!black";
                case "orange" -> "orange!14, draw=orange!75!black";
                case "red" -> "red!12, draw=red!75!black";
                default -> "blue!10, draw=blue!70!black";
            };
            double x = i * stepX;
            sb.append(String.format(Locale.ROOT,
                    "    \\node[nodebox, fill=%s] (n%d) at (%.2f, 0) {%s};\n",
                    fill, i, x, escapeProse(truncate(nonBlankOr(n.label, "Step " + (i + 1)), 28))));
        }

        if (diagram.edges != null) {
            // Merge parallel edges sharing the same (fromIdx, toIdx) pair so labels never collide
            Map<String, List<String>> groupedEdges = new LinkedHashMap<>();
            for (DiagramEdge e : diagram.edges) {
                if (e == null) continue;
                Integer fromIdx = idToIndex.get(e.from);
                Integer toIdx = idToIndex.get(e.to);
                if (fromIdx == null || toIdx == null) continue;
                String key = fromIdx + ":" + toIdx;
                List<String> labels = groupedEdges.computeIfAbsent(key, k -> new ArrayList<>());
                if (e.label != null && !e.label.isBlank() && !labels.contains(e.label.trim())) {
                    labels.add(e.label.trim());
                }
            }
            for (Map.Entry<String, List<String>> entry : groupedEdges.entrySet()) {
                String[] parts = entry.getKey().split(":");
                int fromIdx = Integer.parseInt(parts[0]);
                int toIdx = Integer.parseInt(parts[1]);
                String merged = String.join(" / ", entry.getValue());
                String lbl = merged.isEmpty() ? "" : escapeProse(truncate(merged, 28));
                if (fromIdx == toIdx) {
                    String nodeLbl = lbl.isEmpty() ? "" : " node[midway, above=2pt, font=\\scriptsize, fill=white, inner sep=1pt] {" + lbl + "}";
                    sb.append(String.format(Locale.ROOT,
                            "    \\draw[->, >=stealth, thick, black!70] ([xshift=-8pt]n%d.north) .. controls +(-0.4,0.85) and +(0.4,0.85) .. ([xshift=8pt]n%d.north)%s;\n",
                            fromIdx, toIdx, nodeLbl));
                } else if (toIdx == fromIdx + 1) {
                    String nodeLbl = lbl.isEmpty() ? "" : " node[midway, above=3pt, font=\\scriptsize, fill=white, inner sep=1pt] {" + lbl + "}";
                    sb.append(String.format(Locale.ROOT,
                            "    \\draw[->, >=stealth, thick, black!70] (n%d.east) -- (n%d.west)%s;\n",
                            fromIdx, toIdx, nodeLbl));
                } else if (toIdx > fromIdx) {
                    String nodeLbl = lbl.isEmpty() ? "" : " node[midway, above=2pt, font=\\scriptsize, fill=white, inner sep=1pt] {" + lbl + "}";
                    sb.append(String.format(Locale.ROOT,
                            "    \\draw[->, >=stealth, thick, blue!70!black] (n%d.north) to[bend left=22]%s (n%d.north);\n",
                            fromIdx, nodeLbl, toIdx));
                } else {
                    String nodeLbl = lbl.isEmpty() ? "" : " node[midway, below=2pt, font=\\scriptsize, fill=white, inner sep=1pt] {" + lbl + "}";
                    sb.append(String.format(Locale.ROOT,
                            "    \\draw[->, >=stealth, thick, green!55!black] (n%d.south) to[bend left=22]%s (n%d.south);\n",
                            fromIdx, nodeLbl, toIdx));
                }
            }
        }
        sb.append("\\end{tikzpicture}");
        if (nodes.size() >= 4) {
            sb.append("%\n}");
        }
        sb.append("\n");
        if (diagram.caption != null && !diagram.caption.isBlank()) {
            sb.append("\\caption{").append(escapeProse(diagram.caption)).append("}\n");
        }
        sb.append("\\end{figure}\n\n");
        return sb.toString();
    }

    private PaperSpec stripComplexMathAndDiagrams(PaperSpec src) {
        PaperSpec copy = new PaperSpec();
        copy.title = src.title;
        copy.abstractText = stripInlineMath(src.abstractText);
        copy.keywords = src.keywords;
        copy.implementations = src.implementations;
        copy.checklist = src.checklist != null ? src.checklist.stream().map(ResearchPaperGeneratorService::stripInlineMath).toList() : null;
        copy.conclusion = stripInlineMath(src.conclusion);
        if (src.sections != null) {
            copy.sections = new ArrayList<>();
            for (SectionSpec s : src.sections) {
                if (s == null) continue;
                SectionSpec ns = new SectionSpec();
                ns.heading = stripInlineMath(s.heading);
                ns.intuitionQuote = stripInlineMath(s.intuitionQuote);
                ns.paragraphs = s.paragraphs != null ? s.paragraphs.stream().map(ResearchPaperGeneratorService::stripInlineMath).toList() : null;
                ns.bullets = s.bullets != null ? s.bullets.stream().map(ResearchPaperGeneratorService::stripInlineMath).toList() : null;
                copy.sections.add(ns);
            }
        }
        if (src.pitfalls != null) {
            copy.pitfalls = new ArrayList<>();
            for (PitfallSpec p : src.pitfalls) {
                if (p == null) continue;
                PitfallSpec np = new PitfallSpec();
                np.title = stripInlineMath(p.title);
                np.detail = stripInlineMath(p.detail);
                copy.pitfalls.add(np);
            }
        }
        return copy;
    }

    private byte[] tryCompileWithTectonic(Path workDir, String texContent) {
        String bin = resolveBinary(configuredTectonicBin, List.of(
                "tectonic", "/usr/bin/tectonic", "/usr/local/bin/tectonic",
                "/home/pavan/.local/bin/tectonic", "/home/pavan/tectonic"));
        if (bin == null) {
            log.warn("Tectonic compiler binary not found; falling back to PDFBox renderer.");
            return null;
        }
        try {
            Path texFile = workDir.resolve("paper.tex");
            Path pdfFile = workDir.resolve("paper.pdf");
            Files.deleteIfExists(pdfFile);
            String cleanTex = normalizeUnicodeToLatex(texContent)
                    .replaceAll("[^\\x09\\x0A\\x0D\\x20-\\x7E]", " ");
            Files.writeString(texFile, cleanTex, StandardCharsets.UTF_8);

            ProcessBuilder pb = new ProcessBuilder(bin, "-o", workDir.toAbsolutePath().toString(), texFile.toAbsolutePath().toString());
            pb.redirectErrorStream(true);
            String cacheDir = resolveTectonicCacheDir();
            if (cacheDir != null) {
                pb.environment().put("XDG_CACHE_HOME", cacheDir);
            }

            Process proc = pb.start();
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            Thread reader = Thread.startVirtualThread(() -> {
                try { proc.getInputStream().transferTo(output); } catch (Exception ignored) {}
            });
            if (!proc.waitFor(75, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                log.warn("Tectonic timed out after 75s");
                return null;
            }
            reader.join(2000);
            if (proc.exitValue() == 0 && Files.exists(pdfFile)) {
                return Files.readAllBytes(pdfFile);
            }
            log.warn("Tectonic exited {}:\n{}", proc.exitValue(), truncate(output.toString(StandardCharsets.UTF_8), 600));
            return null;
        } catch (Exception e) {
            log.warn("Tectonic compilation error: {}", e.getMessage());
            return null;
        }
    }

    private String resolveTectonicCacheDir() {
        if (configuredTectonicCache != null && !configuredTectonicCache.isBlank()) {
            return configuredTectonicCache;
        }
        Path appCache = Paths.get("/app/.cache");
        if (Files.isDirectory(appCache)) {
            return appCache.toAbsolutePath().toString();
        }
        return null;
    }

    /** Multi-page clean academic PDFBox fallback used if Tectonic is unavailable in dev/test. */
    byte[] renderPdfBoxFallback(PaperSpec spec, String author) throws IOException {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDType1Font fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDType1Font fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDType1Font fontMono = new PDType1Font(Standard14Fonts.FontName.COURIER);

            PdfCursor cursor = new PdfCursor(doc, fontBold, fontRegular, fontMono);
            cursor.writeWrapped(nonBlankOr(spec.title, "Technical Research Paper"), fontBold, 16, 20);
            cursor.advance(4);
            cursor.writeWrapped("Author: " + author, fontRegular, 10, 14);
            cursor.advance(10);

            if (spec.abstractText != null && !spec.abstractText.isBlank()) {
                cursor.writeWrapped("Abstract", fontBold, 12, 16);
                cursor.writeWrapped(stripInlineMath(spec.abstractText), fontRegular, 10, 14);
                cursor.advance(8);
            }
            if (spec.sections != null) {
                for (SectionSpec sec : spec.sections) {
                    if (sec == null) continue;
                    cursor.writeWrapped(stripInlineMath(nonBlankOr(sec.heading, "Section")), fontBold, 12, 16);
                    if (sec.intuitionQuote != null && !sec.intuitionQuote.isBlank()) {
                        cursor.writeWrapped("Core Intuition: " + stripInlineMath(sec.intuitionQuote), fontRegular, 10, 14);
                    }
                    if (sec.paragraphs != null) {
                        for (String p : sec.paragraphs) {
                            cursor.writeWrapped(stripInlineMath(p), fontRegular, 10, 14);
                            cursor.advance(4);
                        }
                    }
                    if (sec.bullets != null) {
                        for (String b : sec.bullets) {
                            cursor.writeWrapped("- " + stripInlineMath(b), fontRegular, 10, 14);
                        }
                    }
                    cursor.advance(6);
                }
            }
            if (spec.implementations != null) {
                for (ImplSpec impl : spec.implementations) {
                    if (impl == null || impl.code == null) continue;
                    cursor.writeWrapped(nonBlankOr(impl.label, "Implementation"), fontBold, 11, 15);
                    for (String line : impl.code.split("\\r?\\n")) {
                        cursor.writeWrapped(line, fontMono, 8.5f, 11);
                    }
                    cursor.advance(6);
                }
            }
            if (spec.conclusion != null && !spec.conclusion.isBlank()) {
                cursor.writeWrapped("Conclusion", fontBold, 12, 16);
                cursor.writeWrapped(stripInlineMath(spec.conclusion), fontRegular, 10, 14);
            }
            cursor.close();
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    private static final class PdfCursor {
        private final PDDocument doc;
        private PDPageContentStream cs;
        private float y = 760f;
        private static final float MARGIN_X = 50f;
        private static final float MAX_WIDTH = 495f;

        PdfCursor(PDDocument doc, PDType1Font b, PDType1Font r, PDType1Font m) throws IOException {
            this.doc = doc;
            newPage();
        }

        void newPage() throws IOException {
            if (cs != null) cs.close();
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            cs = new PDPageContentStream(doc, page);
            y = 770f;
        }

        void advance(float dy) throws IOException {
            y -= dy;
            if (y < 60f) newPage();
        }

        void writeWrapped(String raw, PDType1Font font, float size, float leading) throws IOException {
            String text = sanitizePdfAscii(raw);
            if (text.isEmpty()) {
                advance(leading);
                return;
            }
            int charsPerLine = Math.max(40, (int) (MAX_WIDTH / (size * 0.52f)));
            int pos = 0;
            while (pos < text.length()) {
                int end = Math.min(text.length(), pos + charsPerLine);
                if (end < text.length()) {
                    int space = text.lastIndexOf(' ', end);
                    if (space > pos + 15) end = space;
                }
                String line = text.substring(pos, end).trim();
                if (y < 60f) newPage();
                cs.beginText();
                cs.setFont(font, size);
                cs.newLineAtOffset(MARGIN_X, y);
                cs.showText(line);
                cs.endText();
                y -= leading;
                pos = end;
                while (pos < text.length() && text.charAt(pos) == ' ') pos++;
            }
        }

        void close() throws IOException {
            if (cs != null) cs.close();
        }
    }

    private String loadPromptTemplate() {
        if (cachedPromptTemplate == null) {
            try (InputStream in = ResearchPaperGeneratorService.class.getResourceAsStream(PROMPT_RESOURCE)) {
                if (in == null) throw new IllegalStateException("Missing prompt resource: " + PROMPT_RESOURCE);
                cachedPromptTemplate = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw new IllegalStateException("Failed to load prompt template", e);
            }
        }
        return cachedPromptTemplate;
    }

    private static String resolveBinary(String configured, List<String> candidates) {
        if (configured != null && !configured.isBlank()) {
            Path p = Paths.get(configured.trim());
            if (Files.isExecutable(p)) return p.toAbsolutePath().toString();
        }
        String pathEnv = System.getenv("PATH");
        List<String> dirs = pathEnv != null ? List.of(pathEnv.split(":")) : List.of();
        for (String c : candidates) {
            if (c.contains("/")) {
                Path p = Paths.get(c);
                if (Files.isExecutable(p)) return p.toAbsolutePath().toString();
            } else {
                for (String dir : dirs) {
                    Path p = Paths.get(dir, c);
                    if (Files.isExecutable(p)) return p.toAbsolutePath().toString();
                }
            }
        }
        return null;
    }

    /** Escapes prose outside $...$ inline math and formats `code` backticks safely into \texttt{}. */
    static String escapeProse(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String normalized = normalizeUnicodeToLatex(raw);
        StringBuilder out = new StringBuilder(normalized.length() + 16);
        int i = 0;
        while (i < normalized.length()) {
            char ch = normalized.charAt(i);
            if (ch == '$' && (i == 0 || normalized.charAt(i - 1) != '\\')) {
                int close = findClosingDollar(normalized, i + 1);
                if (close > i) {
                    out.append(normalized, i, close + 1);
                    i = close + 1;
                    continue;
                }
            }
            if (ch == '`') {
                Matcher m = INLINE_CODE_BACKTICK.matcher(normalized);
                if (m.find(i) && m.start() == i) {
                    out.append("\\texttt{").append(escapePlainLatex(m.group(1))).append("}");
                    i = m.end();
                    continue;
                }
            }
            out.append(escapeChar(ch));
            i++;
        }
        return out.toString();
    }

    private static int findClosingDollar(String s, int from) {
        for (int i = from; i < s.length(); i++) {
            if (s.charAt(i) == '\n') return -1;
            if (s.charAt(i) == '$' && s.charAt(i - 1) != '\\') return i;
        }
        return -1;
    }

    private static String escapePlainLatex(String s) {
        StringBuilder sb = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            sb.append(escapeChar(s.charAt(i)));
        }
        return sb.toString();
    }

    private static String escapeChar(char c) {
        return switch (c) {
            case '\\' -> "\\textbackslash{}";
            case '{' -> "\\{";
            case '}' -> "\\}";
            case '$' -> "\\$";
            case '&' -> "\\&";
            case '#' -> "\\#";
            case '%' -> "\\%";
            case '_' -> "\\_";
            case '~' -> "\\textasciitilde{}";
            case '^' -> "\\textasciicircum{}";
            case '<' -> "\\textless{}";
            case '>' -> "\\textgreater{}";
            default -> String.valueOf(c);
        };
    }

    private static String normalizeUnicodeToLatex(String s) {
        if (s == null) return "";
        return s.replace("\u00A0", " ")
                .replace("\u202F", " ")
                .replace("\u2009", " ")
                .replace("\u200B", "")
                .replace("\u200C", "")
                .replace("\u200D", "")
                .replace("\uFEFF", "")
                .replace("\u2011", "-")
                .replace("\u2014", "---")
                .replace("\u2013", "--")
                .replace("\u2018", "'")
                .replace("\u2019", "'")
                .replace("\u201c", "\"")
                .replace("\u201d", "\"")
                .replace("\u2026", "...")
                .replace("\u2264", "<=")
                .replace("\u2265", ">=")
                .replace("\u2260", "!=")
                .replace("\u2192", "->")
                .replace("\u21d2", "=>")
                .replace("\u2212", "-")
                .replace("\u00d7", "x")
                .replace("\u2248", "~=")
                .replace("\u00b1", "+/-")
                .replace("\u221e", "inf")
                .replace("\u2211", "sum")
                .replaceAll("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]", " ");
    }

    private static String stripInlineMath(String raw) {
        if (raw == null) return "";
        return raw.replace("$", "").replace("\\texttt{", "").replace("\\textbf{", "").replace("}", "");
    }

    private static String sanitizeVerbatim(String code) {
        if (code == null) return "";
        String normalized = code.replace("\\end{verbatim}", "// end verbatim");
        long actualNewlines = normalized.chars().filter(c -> c == '\n').count();
        if (actualNewlines < 3 && normalized.contains("\\n")) {
            normalized = normalized
                    .replace("\\r\\n", "\n")
                    .replace("\\n", "\n")
                    .replace("\\t", "    ")
                    .replace("\\{", "{")
                    .replace("\\}", "}");
        } else {
            normalized = normalized.replace("\\{", "{").replace("\\}", "}");
        }
        // Wrap overly long code lines at 95 chars so IEEEtran verbatim never clips right margins
        StringBuilder out = new StringBuilder(normalized.length() + 32);
        for (String line : normalized.split("\\r?\\n", -1)) {
            if (line.length() <= 96) {
                out.append(line).append('\n');
            } else {
                int pos = 0;
                while (pos < line.length()) {
                    int end = Math.min(line.length(), pos + 96);
                    if (end < line.length()) {
                        int sp = line.lastIndexOf(' ', end);
                        if (sp > pos + 40) end = sp + 1;
                    }
                    out.append(line, pos, end).append('\n');
                    pos = end;
                }
            }
        }
        return out.toString().stripTrailing();
    }

    private static String sanitizePdfAscii(String s) {
        return s == null ? "" : normalizeUnicodeToLatex(s).replaceAll("[^\\x20-\\x7E]", " ").trim();
    }

    private static String sanitizePdfFilename(String title) {
        String base = (title != null ? title : "research_paper")
                .replaceAll("[^a-zA-Z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
        if (base.isEmpty()) base = "Research_Paper";
        if (base.length() > 80) base = base.substring(0, 80);
        return base + "_Research_Paper.pdf";
    }

    private static String buildExtractedSummaryText(PaperSpec spec, String sourceText) {
        StringBuilder sb = new StringBuilder();
        sb.append(nonBlankOr(spec.title, "Research Paper")).append("\n\n");
        if (spec.abstractText != null && !spec.abstractText.isBlank()) {
            sb.append("Abstract:\n").append(stripInlineMath(spec.abstractText)).append("\n\n");
        }
        if (spec.sections != null) {
            for (SectionSpec sec : spec.sections) {
                if (sec == null) continue;
                sb.append(nonBlankOr(sec.heading, "")).append("\n");
                if (sec.paragraphs != null) {
                    sec.paragraphs.forEach(p -> sb.append(stripInlineMath(p)).append("\n"));
                }
                sb.append("\n");
            }
        }
        if (spec.implementations != null) {
            for (ImplSpec impl : spec.implementations) {
                if (impl != null && impl.code != null) {
                    sb.append(nonBlankOr(impl.label, "Code")).append(":\n").append(impl.code).append("\n\n");
                }
            }
        }
        if (sb.length() < 200 && sourceText != null) {
            sb.append("\nSource Material:\n").append(sourceText);
        }
        return sb.toString().trim();
    }

    private static List<String> splitIntoParagraphs(String text, int maxParas) {
        List<String> out = new ArrayList<>();
        for (String chunk : text.split("\\n\\s*\\n")) {
            String trimmed = chunk.trim();
            if (!trimmed.isEmpty()) {
                out.add(trimmed);
                if (out.size() >= maxParas) break;
            }
        }
        if (out.isEmpty() && !text.isBlank()) out.add(text.trim());
        return out;
    }

    private static boolean isImageInput(String filename, String contentType) {
        if (contentType.startsWith("image/")) return true;
        return IMAGE_EXTS.stream().anyMatch(filename::endsWith);
    }

    private static boolean isPdfMagic(byte[] bytes) {
        return bytes != null && bytes.length >= 4 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F';
    }

    private static String deriveDefaultTitle(List<MultipartFile> files, String notes, String courseTitle) {
        if (files != null && !files.isEmpty()) {
            MultipartFile first = files.get(0);
            if (first != null && first.getOriginalFilename() != null && !first.getOriginalFilename().isBlank()) {
                String cleaned = first.getOriginalFilename()
                        .replaceAll("(?i)\\.(png|jpe?g|webp|gif|bmp|pdf|md|txt)$", "")
                        .replace('_', ' ').replace('-', ' ').trim();
                if (!cleaned.isBlank()) return cleaned;
            }
        }
        if (notes != null && !notes.isBlank()) {
            return truncate(notes.trim().replaceAll("\\s+", " "), 64);
        }
        return nonBlankOr(courseTitle, "Engineering") + " Research Paper";
    }

    private static String nonBlankOr(String v, String fallback) {
        return (v != null && !v.isBlank()) ? v.trim() : fallback;
    }

    private static String truncate(String s, int max) {
        if (s == null || s.length() <= max) return s == null ? "" : s;
        return s.substring(0, max - 3) + "...";
    }

    private static void deleteDirectoryQuietly(Path dir) {
        if (dir == null) return;
        try (var s = Files.walk(dir)) {
            s.sorted(Comparator.reverseOrder()).forEach(p -> {
                try { Files.deleteIfExists(p); } catch (IOException ignored) {}
            });
        } catch (IOException ignored) {}
    }
}
