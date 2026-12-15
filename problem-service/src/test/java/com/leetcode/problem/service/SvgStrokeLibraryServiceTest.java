package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.VectorOpDto;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class SvgStrokeLibraryServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void prefersOutlineIconsAndRejectsUnrelatedApparelHits() {
        String frog = SvgStrokeLibraryService.pickBestIconId(
                List.of("twemoji:frog", "game-icons:frog", "iconoven:frog", "iconoven:frog-sharp"),
                "green frog"
        );
        assertEquals("iconoven:frog", frog);

        String leaf = SvgStrokeLibraryService.pickBestIconId(
                List.of("solar:leaf-bold", "solar:leaf-broken", "noto:leaf-fluttering"),
                "leaf"
        );
        assertEquals("solar:leaf-broken", leaf);

        // Apparel noise words ("coat", "boot") must be rejected when searching for animal "fur"
        String fur = SvgStrokeLibraryService.pickBestIconId(
                List.of("uix:fur-coat", "game-icons:fur-boot"),
                "fur"
        );
        assertNull(fur);
    }

    @Test
    void scalesSvgPathsWithCompactArcFlagsAndGroupTranslateIntoTargetSlot() {
        String svg = """
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
                  <g fill="none" stroke="currentColor" transform="translate(2, 1)">
                    <path d="M5.92 10.05a3 3 0 014.52-3.13Z"/>
                    <circle cx="10" cy="10" r="2"/>
                    <polygon points="2,2 8,2 5,7"/>
                  </g>
                </svg>
                """;
        List<VectorOpDto> ops = SvgStrokeLibraryService.parseSvgToVectorOps(svg, 40, 50, 120, 120, "green", 1);
        assertEquals(3, ops.size());

        VectorOpDto pathOp = ops.get(0);
        assertEquals("path", pathOp.getOp());
        assertEquals("green", pathOp.getColor());
        assertEquals(1, pathOp.getPhase());
        assertTrue(pathOp.isFill(), "primary silhouette path should be promoted for 2.4px + 12% tint");
        assertTrue(pathOp.getD().contains("a "), "relative arc command must remain valid");
        assertTrue(pathOp.getD().contains(" 0 1 "), "compressed SVGO arc flags '01' must split cleanly");

        VectorOpDto circleOp = ops.get(1);
        assertEquals("circle", circleOp.getOp());
        assertFalse(circleOp.isFill(), "secondary circle detail must stay outline-only");
        assertTrue(circleOp.getX() >= 40 && circleOp.getX() <= 160);
        assertTrue(circleOp.getY() >= 50 && circleOp.getY() <= 170);

        VectorOpDto polyOp = ops.get(2);
        assertEquals("poly", polyOp.getOp());
        assertEquals(8, polyOp.getPoints().size(), "closed triangle should append closing vertex");

        // Leading lowercase 'm' (as in mdi:bird) must still offset initial coordinates into the target slot
        String relStartSvg = "<svg viewBox=\"0 0 24 24\"><path fill=\"currentColor\" d=\"m12 10l-4 5z\"/></svg>";
        List<VectorOpDto> relOps = SvgStrokeLibraryService.parseSvgToVectorOps(relStartSvg, 150, 80, 100, 100, "green", 0);
        assertEquals(1, relOps.size());
        assertTrue(relOps.get(0).getD().startsWith("m 200 123 "), "leading m must be translated into slot (200, 123): " + relOps.get(0).getD());
        assertTrue(relOps.get(0).isFill(), "single primary path should be promoted for 2.4px + 12% tint");
    }

    @Test
    void cachesFetchedSvgOnDiskAndMemoryWithoutDuplicateNetworkCalls(@TempDir Path tempDir) {
        AtomicInteger calls = new AtomicInteger(0);
        SvgStrokeLibraryService.RemoteHttp fakeHttp = url -> {
            calls.incrementAndGet();
            if (url.contains("/search?")) {
                return "{\"icons\":[\"lucide:binoculars\",\"solar:binoculars-bold\"]}";
            }
            if (url.endsWith("/lucide/binoculars.svg")) {
                return "<svg viewBox=\"0 0 24 24\"><g fill=\"none\"><path d=\"M2 12 C6 4 18 4 22 12\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></g></svg>";
            }
            return null;
        };

        SvgStrokeLibraryService svc1 = new SvgStrokeLibraryService(fakeHttp, tempDir.toString(), objectMapper);
        List<VectorOpDto> first = svc1.resolveSubjectOps("binoculars", 20, 20, 100, 100, "blue", 0);
        assertEquals(2, first.size());
        assertEquals(2, calls.get(), "initial lookup should issue search + svg fetch");

        // Second lookup on fresh service instance must hit disk cache cleanly with zero network traffic
        SvgStrokeLibraryService svc2 = new SvgStrokeLibraryService(fakeHttp, tempDir.toString(), objectMapper);
        List<VectorOpDto> second = svc2.resolveSubjectOps("binoculars", 200, 40, 100, 100, "green", 1);
        assertEquals(2, second.size());
        assertEquals(2, calls.get(), "disk cache must prevent redundant HTTP calls across restarts");
        assertNotEquals(first.get(0).getD(), second.get(0).getD(), "different target slots must reposition coordinates");
    }

    @Test
    void returnsEmptyGracefullyWhenNetworkFails() {
        SvgStrokeLibraryService.RemoteHttp failingHttp = url -> {
            throw new RuntimeException("offline");
        };
        SvgStrokeLibraryService svc = new SvgStrokeLibraryService(failingHttp, "", objectMapper);
        List<VectorOpDto> ops = svc.resolveSubjectOps("zxqvwk", 10, 10, 100, 100, "green", 0);
        assertTrue(ops.isEmpty(), "network failure on non-Tier-1 noun should return empty gracefully");

        // Pipe fallback ("obscure_thing|nozzle") must fall back to Tier-1 "nozzle" cleanly when offline
        List<VectorOpDto> piped = svc.resolveSubjectOps("obscure_thing|nozzle", 10, 10, 100, 100, "amber", 0);
        assertFalse(piped.isEmpty(), "pipe fallback should resolve second candidate");
    }
}
