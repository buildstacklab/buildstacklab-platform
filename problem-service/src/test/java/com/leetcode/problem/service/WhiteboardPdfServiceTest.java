package com.leetcode.problem.service;

import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardStepDto;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.Base64;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class WhiteboardPdfServiceTest {

    private final WhiteboardPdfService service = new WhiteboardPdfService();

    private static String tinyPngDataUrl() throws Exception {
        BufferedImage img = new BufferedImage(16, 9, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray());
    }

    private static TeachingBoardLessonDto sampleLesson() {
        TeachingBoardStepDto s1 = new TeachingBoardStepDto();
        s1.setHeading("Architecture Overview");
        s1.setNarration("This narration should appear in STUDY mode only.");
        TeachingBoardStepDto s2 = new TeachingBoardStepDto();
        s2.setHeading("Scaling Pipeline");
        s2.setNarration("Second scene narration.");

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto();
        lesson.setTitle("System Design Intro");
        lesson.setTopic("Distributed Systems");
        lesson.setSummary("High-level summary for study guide.");
        lesson.setSteps(List.of(s1, s2));
        return lesson;
    }

    @Test
    void scenesOnlyModeRendersOneLandscapePagePerSceneWithoutNotes() throws Exception {
        String img = tinyPngDataUrl();
        byte[] pdf = service.buildLessonPdf("System Design Intro", sampleLesson(), List.of(img, img), "SCENES_ONLY");
        assertTrue(pdf.length > 0);

        try (PDDocument doc = Loader.loadPDF(pdf)) {
            assertEquals(2, doc.getNumberOfPages());
            PDPage page0 = doc.getPage(0);
            assertTrue(page0.getMediaBox().getWidth() > page0.getMediaBox().getHeight(), "Expected landscape A4");

            String text = new PDFTextStripper().getText(doc);
            assertTrue(text.contains("Scene 1/2: Architecture Overview"));
            assertTrue(text.contains("Scene 2/2: Scaling Pipeline"));
            assertFalse(text.contains("STUDY mode only"));
            assertFalse(text.contains("High-level summary"));
        }
    }

    @Test
    void studyModeRemainsDefaultWithNarrationAndSummary() throws Exception {
        String img = tinyPngDataUrl();
        byte[] pdf = service.buildLessonPdf("System Design Intro", sampleLesson(), List.of(img, img));
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            String text = new PDFTextStripper().getText(doc);
            assertTrue(text.contains("STUDY mode only"));
            assertTrue(text.contains("High-level summary"));
        }
    }
}
