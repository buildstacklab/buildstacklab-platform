package com.leetcode.problem.service;

import com.leetcode.problem.dto.TeachingBoardElementDto;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardStepDto;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Generates clean, readable multi-page study PDFs combining rendered whiteboard scene snapshots
 * with selectable headings, narration explanations, code blocks, and key takeaways.
 */
@Service
public class WhiteboardPdfService {

    private static final float PAGE_W = PDRectangle.A4.getWidth();
    private static final float PAGE_H = PDRectangle.A4.getHeight();
    private static final float MARGIN_X = 36f;
    private static final float CONTENT_W = PAGE_W - MARGIN_X * 2f;
    private static final float BOTTOM_MARGIN = 42f;
    private static final int MAX_IMAGE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_TOTAL_IMAGE_BYTES = 24 * 1024 * 1024;

    private static final Color INK_DARK = new Color(15, 23, 42);
    private static final Color INK_MUTED = new Color(71, 85, 105);
    private static final Color ACCENT_BLUE = new Color(37, 99, 235);
    private static final Color BORDER_SLATE = new Color(203, 213, 225);
    private static final Color CALLOUT_BG = new Color(248, 250, 252);

    public byte[] buildLessonPdf(String titleOverride, TeachingBoardLessonDto lesson, List<String> sceneImages) throws IOException {
        return buildLessonPdf(titleOverride, lesson, sceneImages, "STUDY");
    }

    public byte[] buildLessonPdf(String titleOverride, TeachingBoardLessonDto lesson, List<String> sceneImages, String mode) throws IOException {
        if (lesson == null || lesson.getSteps() == null || lesson.getSteps().isEmpty()) {
            throw new IllegalArgumentException("Lesson must contain at least one scene to export as PDF");
        }

        boolean scenesOnly = mode != null && "SCENES_ONLY".equalsIgnoreCase(mode.trim());
        String docTitle = firstNonBlank(titleOverride, lesson.getTitle(), lesson.getTopic(), "Whiteboard Study Guide");
        List<TeachingBoardStepDto> steps = lesson.getSteps();

        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDType1Font fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDType1Font fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDType1Font fontMono = new PDType1Font(Standard14Fonts.FontName.COURIER);

            if (scenesOnly) {
                return buildScenesOnlyPdf(doc, baos, fontBold, fontRegular, docTitle, steps, sceneImages);
            }

            PdfWriter writer = new PdfWriter(doc, fontBold, fontRegular);
            writer.writeCoverHeader(docTitle, lesson, steps.size());

            int totalImageBytes = 0;
            for (int i = 0; i < steps.size(); i++) {
                TeachingBoardStepDto step = steps.get(i);
                if (i > 0) {
                    writer.newPage();
                }

                String rawHeading = firstNonBlank(step.getHeading(), "Scene " + (i + 1));
                writer.writeSceneHeading("Scene " + (i + 1) + " of " + steps.size() + ": " + rawHeading);

                String rawImg = (sceneImages != null && i < sceneImages.size()) ? sceneImages.get(i) : null;
                byte[] imgBytes = decodeBase64Image(rawImg);
                if (imgBytes != null && totalImageBytes + imgBytes.length <= MAX_TOTAL_IMAGE_BYTES) {
                    totalImageBytes += imgBytes.length;
                    PDImageXObject pdImg = PDImageXObject.createFromByteArray(doc, imgBytes, "scene-" + (i + 1));
                    writer.drawBoardImage(pdImg);
                }

                if (step.getNarration() != null && !step.getNarration().isBlank()) {
                    writer.writeSubheading("Explanation");
                    writer.writeWrapped(step.getNarration(), fontRegular, 10f, 14.5f, INK_DARK, false);
                    writer.advance(6f);
                }

                List<String> noteLines = extractReadableNotes(step);
                if (!noteLines.isEmpty()) {
                    writer.writeSubheading("Board Notes");
                    for (String note : noteLines) {
                        writer.writeWrapped("- " + note, fontRegular, 9.5f, 13.5f, INK_DARK, false);
                    }
                    writer.advance(6f);
                }

                List<String> codeBlocks = extractCodeBlocks(step);
                if (!codeBlocks.isEmpty()) {
                    writer.writeSubheading("Code / Pseudocode");
                    for (String code : codeBlocks) {
                        for (String line : code.split("\\r?\\n", -1)) {
                            writer.writeWrapped(line, fontMono, 8.5f, 11.5f, INK_DARK, true);
                        }
                        writer.advance(4f);
                    }
                }

                if (step.getTakeaway() != null && !step.getTakeaway().isBlank()) {
                    writer.writeWrapped("Key Takeaway: " + step.getTakeaway(), fontBold, 9.5f, 13.5f, ACCENT_BLUE, false);
                    writer.advance(4f);
                }

                if (step.getCueWords() != null && !step.getCueWords().isEmpty()) {
                    writer.writeWrapped("Key Terms: " + String.join(", ", step.getCueWords()), fontRegular, 8.8f, 12.5f, INK_MUTED, false);
                }
            }

            writer.close();
            addPageFooters(doc, fontRegular, docTitle);
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    private static void addPageFooters(PDDocument doc, PDType1Font font, String docTitle) throws IOException {
        int total = doc.getNumberOfPages();
        String safeTitle = sanitizePdfText(docTitle, false);
        if (safeTitle.length() > 64) {
            safeTitle = safeTitle.substring(0, 61) + "...";
        }
        for (int p = 0; p < total; p++) {
            PDPage page = doc.getPage(p);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                cs.setStrokingColor(BORDER_SLATE);
                cs.setLineWidth(0.5f);
                cs.moveTo(MARGIN_X, 28f);
                cs.lineTo(PAGE_W - MARGIN_X, 28f);
                cs.stroke();

                cs.beginText();
                cs.setFont(font, 8f);
                cs.setNonStrokingColor(INK_MUTED);
                cs.newLineAtOffset(MARGIN_X, 17f);
                cs.showText("BuildStackLab Whiteboard Guide - " + safeTitle);
                cs.endText();

                String pageLabel = "Page " + (p + 1) + " of " + total;
                float labelW = font.getStringWidth(pageLabel) / 1000f * 8f;
                cs.beginText();
                cs.setFont(font, 8f);
                cs.setNonStrokingColor(INK_MUTED);
                cs.newLineAtOffset(PAGE_W - MARGIN_X - labelW, 17f);
                cs.showText(pageLabel);
                cs.endText();
            }
        }
    }

    private byte[] buildScenesOnlyPdf(
            PDDocument doc,
            ByteArrayOutputStream baos,
            PDType1Font fontBold,
            PDType1Font fontRegular,
            String docTitle,
            List<TeachingBoardStepDto> steps,
            List<String> sceneImages
    ) throws IOException {
        PDRectangle landscapeA4 = new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth());
        float pageW = landscapeA4.getWidth();
        float pageH = landscapeA4.getHeight();
        float marginX = 28f;
        float marginY = 28f;
        float headerH = 24f;
        float maxW = pageW - marginX * 2f;
        float maxH = pageH - marginY * 2f - headerH;

        int totalImageBytes = 0;
        for (int i = 0; i < steps.size(); i++) {
            TeachingBoardStepDto step = steps.get(i);
            PDPage page = new PDPage(landscapeA4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                String heading = firstNonBlank(step.getHeading(), "Scene " + (i + 1));
                String headerText = sanitizePdfText(
                        docTitle + "  -  Scene " + (i + 1) + "/" + steps.size() + ": " + heading,
                        false
                );
                cs.beginText();
                cs.setFont(fontBold, 11f);
                cs.setNonStrokingColor(INK_DARK);
                cs.newLineAtOffset(marginX, pageH - marginY - 11f);
                cs.showText(headerText.length() > 110 ? headerText.substring(0, 107) + "..." : headerText);
                cs.endText();

                String rawImg = (sceneImages != null && i < sceneImages.size()) ? sceneImages.get(i) : null;
                byte[] imgBytes = decodeBase64Image(rawImg);
                if (imgBytes != null && totalImageBytes + imgBytes.length <= MAX_TOTAL_IMAGE_BYTES) {
                    totalImageBytes += imgBytes.length;
                    PDImageXObject pdImg = PDImageXObject.createFromByteArray(doc, imgBytes, "scene-" + (i + 1));
                    float naturalW = Math.max(1f, pdImg.getWidth());
                    float naturalH = Math.max(1f, pdImg.getHeight());
                    float scale = Math.min(maxW / naturalW, maxH / naturalH);
                    float drawW = naturalW * scale;
                    float drawH = naturalH * scale;
                    float drawX = marginX + (maxW - drawW) / 2f;
                    float drawY = marginY + (maxH - drawH) / 2f;

                    cs.setNonStrokingColor(CALLOUT_BG);
                    cs.addRect(drawX - 1f, drawY - 1f, drawW + 2f, drawH + 2f);
                    cs.fill();
                    cs.drawImage(pdImg, drawX, drawY, drawW, drawH);
                    cs.setStrokingColor(BORDER_SLATE);
                    cs.setLineWidth(0.75f);
                    cs.addRect(drawX, drawY, drawW, drawH);
                    cs.stroke();
                } else {
                    cs.beginText();
                    cs.setFont(fontRegular, 10f);
                    cs.setNonStrokingColor(INK_MUTED);
                    cs.newLineAtOffset(marginX, pageH / 2f);
                    cs.showText("Scene snapshot unavailable for Scene " + (i + 1));
                    cs.endText();
                }
            }
        }
        doc.save(baos);
        return baos.toByteArray();
    }

    private static List<String> extractReadableNotes(TeachingBoardStepDto step) {
        Set<String> notes = new LinkedHashSet<>();
        if (step.getWorkedExample() != null && !step.getWorkedExample().isBlank()) {
            notes.add("Worked Example: " + step.getWorkedExample().trim());
        }
        if (step.getElements() == null) {
            return List.copyOf(notes);
        }
        for (TeachingBoardElementDto el : step.getElements()) {
            if (el == null || el.getType() == null) continue;
            String t = el.getType().trim().toLowerCase();
            if ("code".equals(t) || "code_spotlight".equals(t) || "heading".equals(t)) continue;
            if (el.getText() != null && !el.getText().isBlank()) {
                notes.add(el.getText().trim());
            }
            if (el.getItems() != null && !el.getItems().isEmpty()) {
                String joined = String.join(" | ", el.getItems().stream()
                        .filter(s -> s != null && !s.isBlank())
                        .map(String::trim)
                        .toList());
                if (!joined.isEmpty()) {
                    notes.add(joined);
                }
            }
        }
        return new ArrayList<>(notes);
    }

    private static List<String> extractCodeBlocks(TeachingBoardStepDto step) {
        List<String> out = new ArrayList<>();
        if (step.getElements() == null) return out;
        for (TeachingBoardElementDto el : step.getElements()) {
            if (el == null || el.getType() == null || el.getText() == null || el.getText().isBlank()) continue;
            String t = el.getType().trim().toLowerCase();
            if ("code".equals(t) || "code_spotlight".equals(t)) {
                out.add(el.getText());
            }
        }
        return out;
    }

    private static byte[] decodeBase64Image(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String payload = raw.trim();
        int comma = payload.indexOf(',');
        if (payload.startsWith("data:image/") && comma > 0) {
            payload = payload.substring(comma + 1);
        }
        try {
            byte[] decoded = Base64.getDecoder().decode(payload);
            if (decoded.length == 0 || decoded.length > MAX_IMAGE_BYTES) {
                return null;
            }
            return decoded;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    static String sanitizePdfText(String raw, boolean preserveIndent) {
        if (raw == null) return "";
        String normalized = raw
                .replace("\t", "    ")
                .replace("\u00A0", " ")
                .replace("\u202F", " ")
                .replace("\u200B", "")
                .replace("\u2014", " - ")
                .replace("\u2013", "-")
                .replace("\u2018", "'")
                .replace("\u2019", "'")
                .replace("\u201C", "\"")
                .replace("\u201D", "\"")
                .replace("\u2026", "...")
                .replace("\u2192", "->")
                .replace("\u21D2", "=>")
                .replace("\u2194", "<->")
                .replace("\u2264", "<=")
                .replace("\u2265", ">=")
                .replace("\u2260", "!=")
                .replace("\u2248", "~=")
                .replace("\u2212", "-")
                .replace("\u00D7", "x")
                .replace("\u2211", "Sum ")
                .replace("\u2022", "-")
                .replace("\u2713", "ok")
                .replaceAll("[^\\x20-\\x7E]", " ");
        if (preserveIndent) {
            return normalized.stripTrailing();
        }
        return normalized.replaceAll(" +", " ").trim();
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return "";
    }

    private static final class PdfWriter {
        private final PDDocument doc;
        private final PDType1Font fontBold;
        private final PDType1Font fontRegular;
        private PDPageContentStream cs;
        private float y;

        PdfWriter(PDDocument doc, PDType1Font fontBold, PDType1Font fontRegular) throws IOException {
            this.doc = doc;
            this.fontBold = fontBold;
            this.fontRegular = fontRegular;
            newPage();
        }

        void newPage() throws IOException {
            if (cs != null) cs.close();
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            cs = new PDPageContentStream(doc, page);
            y = PAGE_H - 42f;
        }

        void ensureSpace(float needed) throws IOException {
            if (y - needed < BOTTOM_MARGIN) {
                newPage();
            }
        }

        void advance(float dy) throws IOException {
            y -= dy;
            if (y < BOTTOM_MARGIN) {
                newPage();
            }
        }

        void writeCoverHeader(String docTitle, TeachingBoardLessonDto lesson, int sceneCount) throws IOException {
            writeWrapped(docTitle, fontBold, 17f, 22f, INK_DARK, false);
            StringBuilder meta = new StringBuilder();
            if (lesson.getTopic() != null && !lesson.getTopic().isBlank()) {
                meta.append(lesson.getTopic().trim()).append("  |  ");
            }
            meta.append(sceneCount).append(sceneCount == 1 ? " Scene" : " Scenes");
            if (lesson.getEstimatedMinutes() > 0) {
                meta.append("  |  ~").append(lesson.getEstimatedMinutes()).append(" min");
            }
            writeWrapped(meta.toString(), fontRegular, 9.5f, 13f, INK_MUTED, false);
            advance(6f);

            if (lesson.getSummary() != null && !lesson.getSummary().isBlank()) {
                writeWrapped(lesson.getSummary(), fontRegular, 9.5f, 13.5f, INK_DARK, false);
            }
            if (lesson.getConcreteExample() != null && !lesson.getConcreteExample().isBlank()) {
                writeWrapped("Concrete Trace: " + lesson.getConcreteExample(), fontBold, 9f, 13f, ACCENT_BLUE, false);
            }

            cs.setStrokingColor(BORDER_SLATE);
            cs.setLineWidth(0.75f);
            cs.moveTo(MARGIN_X, y);
            cs.lineTo(PAGE_W - MARGIN_X, y);
            cs.stroke();
            advance(12f);
        }

        void writeSceneHeading(String heading) throws IOException {
            ensureSpace(32f);
            writeWrapped(heading, fontBold, 12.5f, 17f, INK_DARK, false);
            advance(4f);
        }

        void writeSubheading(String label) throws IOException {
            ensureSpace(22f);
            writeWrapped(label, fontBold, 10f, 14f, ACCENT_BLUE, false);
        }

        void drawBoardImage(PDImageXObject image) throws IOException {
            float naturalW = Math.max(1f, image.getWidth());
            float naturalH = Math.max(1f, image.getHeight());
            float maxImgH = 290f;
            float scale = Math.min(CONTENT_W / naturalW, maxImgH / naturalH);
            float drawW = naturalW * scale;
            float drawH = naturalH * scale;
            ensureSpace(drawH + 14f);

            float drawX = MARGIN_X + (CONTENT_W - drawW) / 2f;
            float drawY = y - drawH;

            cs.setNonStrokingColor(CALLOUT_BG);
            cs.addRect(drawX - 1f, drawY - 1f, drawW + 2f, drawH + 2f);
            cs.fill();

            cs.drawImage(image, drawX, drawY, drawW, drawH);

            cs.setStrokingColor(BORDER_SLATE);
            cs.setLineWidth(0.75f);
            cs.addRect(drawX, drawY, drawW, drawH);
            cs.stroke();

            y = drawY - 12f;
        }

        void writeWrapped(String raw, PDType1Font font, float size, float leading, Color color, boolean preserveIndent) throws IOException {
            String text = sanitizePdfText(raw, preserveIndent);
            if (text.isEmpty()) {
                advance(leading);
                return;
            }
            int pos = 0;
            while (pos < text.length()) {
                int end = findLineBreakEnd(text, pos, font, size);
                String line = preserveIndent ? text.substring(pos, end) : text.substring(pos, end).trim();
                ensureSpace(leading);
                cs.beginText();
                cs.setFont(font, size);
                cs.setNonStrokingColor(color);
                cs.newLineAtOffset(MARGIN_X, y);
                cs.showText(line);
                cs.endText();
                y -= leading;
                pos = end;
                if (!preserveIndent) {
                    while (pos < text.length() && text.charAt(pos) == ' ') pos++;
                } else if (pos < text.length() && text.charAt(pos) == ' ') {
                    pos++;
                }
            }
        }

        private static int findLineBreakEnd(String text, int start, PDType1Font font, float size) throws IOException {
            int len = text.length();
            if (start >= len) return len;
            int lastGood = start + 1;
            int lastSpace = -1;
            for (int i = start + 1; i <= len; i++) {
                float w = font.getStringWidth(text.substring(start, i)) / 1000f * size;
                if (w > CONTENT_W) {
                    return lastSpace > start + 10 ? lastSpace : lastGood;
                }
                lastGood = i;
                if (i < len && text.charAt(i) == ' ') {
                    lastSpace = i;
                }
            }
            return len;
        }

        void close() throws IOException {
            if (cs != null) cs.close();
        }
    }
}
