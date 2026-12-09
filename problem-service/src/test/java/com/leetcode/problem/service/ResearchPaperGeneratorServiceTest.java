package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.TrackType;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ResearchPaperGeneratorServiceTest {

    private ResearchPaperGeneratorService createService() {
        return new ResearchPaperGeneratorService(
                new GroqChatClient(new ObjectMapper()),
                new PdfTextExtractorService(),
                new ObjectMapper()
        );
    }

    @Test
    void preprocessImageInvertsDarkScreenshotsAndKeepsLightScreenshots() {
        BufferedImage dark = new BufferedImage(400, 200, BufferedImage.TYPE_INT_RGB);
        Graphics2D gDark = dark.createGraphics();
        gDark.setColor(new Color(18, 20, 24));
        gDark.fillRect(0, 0, 400, 200);
        gDark.dispose();

        BufferedImage prepDark = ResearchPaperGeneratorService.preprocessImageForOcr(dark);
        assertEquals(800, prepDark.getWidth());
        assertTrue(prepDark.getRaster().getSample(10, 10, 0) > 200, "Dark background should invert to white");

        BufferedImage light = new BufferedImage(400, 200, BufferedImage.TYPE_INT_RGB);
        Graphics2D gLight = light.createGraphics();
        gLight.setColor(new Color(245, 245, 245));
        gLight.fillRect(0, 0, 400, 200);
        gLight.dispose();

        BufferedImage prepLight = ResearchPaperGeneratorService.preprocessImageForOcr(light);
        assertTrue(prepLight.getRaster().getSample(10, 10, 0) > 200, "Light background should stay light");
    }

    @Test
    void escapeProsePreservesMathAndBackticksWhileEscapingSpecialChars() {
        String input = "Time is $O(N \\log N)$ for `max_tastiness` with 100% pass & A_1 #1.";
        String escaped = ResearchPaperGeneratorService.escapeProse(input);
        assertTrue(escaped.contains("$O(N \\log N)$"));
        assertTrue(escaped.contains("\\texttt{max\\_tastiness}"));
        assertTrue(escaped.contains("100\\%"));
        assertTrue(escaped.contains("\\&"));
        assertTrue(escaped.contains("\\#1"));
        assertTrue(escaped.contains("A\\_1"));
    }

    @Test
    void extractsPdfAndGeneratesValidPdfDocumentOffline() throws Exception {
        byte[] samplePdfBytes;
        try (PDDocument pdf = new PDDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            pdf.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(pdf, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(50, 720);
                cs.showText("Dynamic Programming State Machine for Poisonous Full Course");
                cs.endText();
            }
            pdf.save(baos);
            samplePdfBytes = baos.toByteArray();
        }

        MockMultipartFile file = new MockMultipartFile(
                "file", "lecture.pdf", "application/pdf", samplePdfBytes);

        ResearchPaperGeneratorService service = createService();
        String extracted = service.extractSourceMaterial(file, "Focus on O(1) space collapse");
        assertTrue(extracted.contains("Poisonous Full Course"));
        assertTrue(extracted.contains("O(1) space collapse"));

        ResearchPaperGeneratorService.GeneratedPaperResult result = service.generatePaper(
                file, "DSA Mastery", TrackType.ALGORITHMS.name(),
                "Poisonous Full Course Paper", "Pavan", "Include edge cases");

        assertEquals("Poisonous Full Course Paper", result.title());
        assertTrue(result.filename().endsWith("_Research_Paper.pdf"));
        assertTrue(result.pdfBytes().length > 500);
        assertEquals("%PDF", new String(result.pdfBytes(), 0, 4, StandardCharsets.US_ASCII));

        try (PDDocument outDoc = Loader.loadPDF(result.pdfBytes())) {
            String outText = new PDFTextStripper().getText(outDoc);
            assertTrue(outText.contains("Poisonous Full Course Paper"));
        }
    }

    @Test
    void combinesMultipleAttachmentsInOrderWithBalancedBudgets() throws Exception {
        MockMultipartFile f1 = new MockMultipartFile(
                "files", "shot1_statement.txt", "text/plain",
                "Problem Statement: Alice is served N courses.".getBytes(StandardCharsets.UTF_8));
        MockMultipartFile f2 = new MockMultipartFile(
                "files", "shot2_constraints.txt", "text/plain",
                "Constraints: 1 <= N <= 300000, -10^9 <= Y_i <= 10^9.".getBytes(StandardCharsets.UTF_8));

        ResearchPaperGeneratorService service = createService();
        String combined = service.extractSourceMaterial(List.of(f1, f2), "Merge both screenshots");
        assertTrue(combined.contains("Attachment 1 (shot1_statement.txt)"));
        assertTrue(combined.contains("Attachment 2 (shot2_constraints.txt)"));
        assertTrue(combined.contains("Alice is served N courses"));
        assertTrue(combined.contains("300000"));
        assertTrue(combined.indexOf("shot1_statement.txt") < combined.indexOf("shot2_constraints.txt"));
    }
}
