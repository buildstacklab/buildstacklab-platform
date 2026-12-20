package com.leetcode.problem.service;

import com.leetcode.problem.dto.ProblemIllustrationDto;
import com.leetcode.problem.model.ProblemIllustration;
import com.leetcode.problem.repository.ProblemIllustrationRepository;
import com.leetcode.problem.security.ResourceAccessPolicy;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ProblemIllustrationServiceTest {

    @Test
    void uploadIllustrationAcceptsPdfAndNormalizesOctetStreamContentType() throws Exception {
        ProblemIllustrationRepository repo = mock(ProblemIllustrationRepository.class);
        when(repo.save(any(ProblemIllustration.class))).thenAnswer(inv -> inv.getArgument(0));
        ProblemIllustrationService service = new ProblemIllustrationService(
                repo, null, mock(ResourceAccessPolicy.class));

        byte[] pdfBytes = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF".getBytes(StandardCharsets.US_ASCII);
        MockMultipartFile pdfFile = new MockMultipartFile(
                "file", "graph_notes.pdf", "application/octet-stream", pdfBytes);

        ProblemIllustrationDto dto = service.uploadIllustration("prob_1", pdfFile, null);
        assertEquals("application/pdf", dto.getContentType());
        assertEquals("Graph notes", dto.getTitle());
        assertEquals("graph_notes.pdf", dto.getFilename());
        assertEquals(pdfBytes.length, dto.getFileSize());

        when(repo.findByIdAndProblemId(dto.getId(), "prob_1"))
                .thenReturn(Optional.of(new ProblemIllustration(
                        dto.getId(), "prob_1", null, dto.getTitle(), dto.getFilename(),
                        dto.getContentType(), dto.getFileSize(), dto.getS3Key(), pdfBytes)));
        assertArrayEquals(pdfBytes, service.getIllustrationRawBytes("prob_1", dto.getId()));
    }

    @Test
    void uploadIllustrationRejectsUnsupportedFileTypes() {
        ProblemIllustrationRepository repo = mock(ProblemIllustrationRepository.class);
        ProblemIllustrationService service = new ProblemIllustrationService(
                repo, null, mock(ResourceAccessPolicy.class));

        MockMultipartFile badFile = new MockMultipartFile(
                "file", "malware.exe", "application/octet-stream", new byte[]{1, 2, 3});

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> service.uploadIllustration("prob_1", badFile, null));
        assertTrue(ex.getMessage().contains("PDF"));
        verify(repo, never()).save(any());
    }

    @Test
    void validatePublicHttpUriRejectsLocalAndNonHttpUrls() {
        assertThrows(IllegalArgumentException.class, () -> ProblemIllustrationService.validatePublicHttpUri("file:///etc/passwd"));
        assertThrows(IllegalArgumentException.class, () -> ProblemIllustrationService.validatePublicHttpUri("http://localhost:8081/test.pdf"));
        assertThrows(IllegalArgumentException.class, () -> ProblemIllustrationService.validatePublicHttpUri("http://127.0.0.1/test.pdf"));
        assertThrows(IllegalArgumentException.class, () -> ProblemIllustrationService.validatePublicHttpUri("http://169.254.169.254/latest/meta-data"));
        assertEquals("https://arxiv.org/pdf/1706.03762.pdf",
                ProblemIllustrationService.validatePublicHttpUri("https://arxiv.org/pdf/1706.03762.pdf").toString());
    }
}
