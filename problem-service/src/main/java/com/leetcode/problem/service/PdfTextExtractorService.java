package com.leetcode.problem.service;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Service
public class PdfTextExtractorService {

    private static final Logger log = LoggerFactory.getLogger(PdfTextExtractorService.class);

    public String extractText(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) {
            return "";
        }

        String filename = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
        byte[] bytes = file.getBytes();

        if (filename.endsWith(".pdf") || isPdfContent(bytes)) {
            try (PDDocument document = Loader.loadPDF(bytes)) {
                PDFTextStripper stripper = new PDFTextStripper();
                String text = stripper.getText(document);
                if (text != null && !text.isBlank()) {
                    log.info("Successfully extracted {} characters from PDF: {}", text.length(), file.getOriginalFilename());
                    return text.trim();
                }
            } catch (Exception e) {
                log.warn("PDFBox parsing warning for file {}: {}. Attempting fallback string extraction.", file.getOriginalFilename(), e.getMessage());
            }
        }

        // Fallback for plain text, markdown, or text-encoded content
        String raw = new String(bytes, StandardCharsets.UTF_8);
        return raw.replaceAll("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]", " ").trim();
    }

    private boolean isPdfContent(byte[] bytes) {
        if (bytes == null || bytes.length < 4) return false;
        return bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F';
    }
}
