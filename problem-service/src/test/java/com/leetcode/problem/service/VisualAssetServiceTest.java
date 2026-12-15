package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.AssetBackfillQueueItem;
import com.leetcode.problem.model.VisualAsset;
import com.leetcode.problem.model.VisualAssetAlias;
import com.leetcode.problem.repository.AssetBackfillQueueRepository;
import com.leetcode.problem.repository.VisualAssetAliasRepository;
import com.leetcode.problem.repository.VisualAssetRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class VisualAssetServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void resolvesCachedAssetFromDbAndMapsNormalizedAnchors(@TempDir Path tempDir) {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        VisualAsset stored = new VisualAsset(
                "heat_pump_loop",
                "/api/teaching-board/assets/heat_pump_loop.webp",
                "{\"compressor\":{\"x\":500,\"y\":250},\"evaporator\":{\"x\":200,\"y\":500}}"
        );
        when(assetRepo.findById("heat_pump_loop")).thenReturn(Optional.of(stored));

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        Optional<VisualAssetService.ResolvedHeroAsset> first = svc.resolveOrQueue(
                "Heat Pump Loop!", "Vapor compression heat pump", List.of("compressor", "evaporator"));

        assertTrue(first.isPresent());
        assertEquals("/api/teaching-board/assets/heat_pump_loop.webp", first.get().cdnUrl());
        double[] mapped = VisualAssetService.mapAnchorToCanvas(first.get().anchors().get("compressor"), 48, 28, 304, 216);
        assertEquals(200.0, mapped[0], 0.01);
        assertEquals(82.0, mapped[1], 0.01);

        // Second lookup must hit memory cache without extra DB findById
        Optional<VisualAssetService.ResolvedHeroAsset> second = svc.resolveOrQueue(
                "heat_pump_loop", "Vapor compression heat pump", List.of("compressor"));
        assertTrue(second.isPresent());
        verify(assetRepo, times(1)).findById("heat_pump_loop");
        verify(queueRepo, never()).save(any());
    }

    @Test
    void queuesMissAndIncrementsDemandCounterWithoutCallingExternalApis(@TempDir Path tempDir) {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        when(assetRepo.findById("mri_superconducting_magnet")).thenReturn(Optional.empty());
        when(queueRepo.findById("mri_superconducting_magnet")).thenReturn(Optional.empty());

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        Optional<VisualAssetService.ResolvedHeroAsset> miss1 = svc.resolveOrQueue(
                "MRI Superconducting Magnet", "Cross-section of MRI bore and coils", List.of("magnet", "patient_bore"));
        assertTrue(miss1.isEmpty());

        ArgumentCaptor<AssetBackfillQueueItem> captor = ArgumentCaptor.forClass(AssetBackfillQueueItem.class);
        verify(queueRepo).save(captor.capture());
        assertEquals("mri_superconducting_magnet", captor.getValue().getCanonicalKey());
        assertEquals(1, captor.getValue().getMissCount());
        assertEquals("PENDING", captor.getValue().getStatus());

        // Repeat miss increments missCount
        when(queueRepo.findById("mri_superconducting_magnet")).thenReturn(Optional.of(captor.getValue()));
        svc.resolveOrQueue("mri_superconducting_magnet", "Cross-section of MRI bore and coils", List.of("magnet"));
        assertEquals(2, captor.getValue().getMissCount());
    }

    @Test
    void localDiskStorageStoresLoadsAndRejectsPathTraversal(@TempDir Path tempDir) throws IOException {
        VisualAssetService.LocalDiskHeroAssetStorage storage = new VisualAssetService.LocalDiskHeroAssetStorage(tempDir);
        byte[] payload = new byte[]{1, 2, 3, 4};
        String url = storage.store("solar_cell.webp", payload);
        assertEquals("/api/teaching-board/assets/solar_cell.webp", url);

        Optional<byte[]> loaded = storage.load("solar_cell.webp");
        assertTrue(loaded.isPresent());
        assertArrayEquals(payload, loaded.get());

        assertTrue(storage.load("../secret.webp").isEmpty());
        assertThrows(IOException.class, () -> storage.store("../evil.webp", payload));
    }

    @Test
    void registerUploadedAssetClampsNearWhiteAndUsesContentAddressedFilename(@TempDir Path tempDir) throws IOException {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        AssetBackfillQueueItem pending = new AssetBackfillQueueItem("heat_pump", "heat pump", "[]");
        when(assetRepo.findById("heat_pump")).thenReturn(Optional.empty());
        when(queueRepo.findById("heat_pump")).thenReturn(Optional.of(pending));

        BufferedImage img = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
        img.setRGB(0, 0, new Color(248, 248, 248).getRGB());
        img.setRGB(1, 1, new Color(40, 80, 120).getRGB());
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        VisualAssetService.RegisterAssetMetadata meta = new VisualAssetService.RegisterAssetMetadata(
                "Heat Pump", "physics", "batch_lora_webp", "v1",
                Map.of("compressor", new VisualAssetService.AnchorPoint(500, 200)), "OWNED", null, false);

        VisualAssetService.ResolvedHeroAsset registered = svc.registerUploadedAsset(baos.toByteArray(), meta);
        assertTrue(registered.cdnUrl().startsWith("/api/teaching-board/assets/heat_pump-v1-"));
        assertTrue(registered.cdnUrl().endsWith(".png"));
        assertEquals("DONE", pending.getStatus());

        String fileName = registered.cdnUrl().substring(registered.cdnUrl().lastIndexOf('/') + 1);
        byte[] storedBytes = svc.loadLocalAsset(fileName).orElseThrow();
        BufferedImage clamped = ImageIO.read(new ByteArrayInputStream(storedBytes));
        assertEquals(0xFFFFFF, clamped.getRGB(0, 0) & 0xFFFFFF, "Near-white (248) must clamp to pure #FFFFFF");
        assertEquals(new Color(40, 80, 120).getRGB() & 0xFFFFFF, clamped.getRGB(1, 1) & 0xFFFFFF);

        assertThrows(IllegalArgumentException.class,
                () -> svc.registerUploadedAsset(new byte[]{0, 1, 2, 3}, meta),
                "Unsupported magic bytes must be rejected");
    }

    @Test
    void claimAndFailRespectsLeaseAndAttemptLimit(@TempDir Path tempDir) {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        AssetBackfillQueueItem item = new AssetBackfillQueueItem("turbine", "wind turbine", "[\"blade\"]");
        when(queueRepo.findClaimableByRenderType(eq("RASTER"), any(), any())).thenReturn(List.of(item));
        when(queueRepo.findById("turbine")).thenReturn(Optional.of(item));

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        List<VisualAssetService.ClaimedBackfillJob> claimed = svc.claimPendingBackfill("pod-1", 10, 900);
        assertEquals(1, claimed.size());
        assertEquals("PROCESSING", item.getStatus());
        assertEquals(1, item.getAttemptCount());

        svc.markBackfillFailed("turbine", "ocr_text_detected");
        assertEquals("PENDING", item.getStatus());
        assertNull(item.getLeasedUntil());

        item.setAttemptCount(3);
        svc.markBackfillFailed("turbine", "max_retries");
        assertEquals("FAILED", item.getStatus());
    }

    @Test
    void registersSanitizedSvgAndRejectsXxePayloads(@TempDir Path tempDir) throws IOException {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        when(assetRepo.findById("solar_cell_pn_junction")).thenReturn(Optional.empty());
        when(queueRepo.findById("solar_cell_pn_junction")).thenReturn(Optional.empty());

        String dirtySvg = """
                <?xml-stylesheet type="text/xsl" href="https://evil.example/xsl"?>
                <svg viewBox="0 0 1000 1000" onload="alert(1)">
                  <defs>
                    <linearGradient id="grad1"><stop offset="0%" stop-color="#111111"/></linearGradient>
                    <marker id="arrow" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto">
                      <path d="M0,0 L10,5 L0,10 z"/>
                    </marker>
                  </defs>
                  <script>alert('xss')</script>
                  <foreignObject width="100" height="100"><div/></foreignObject>
                  <g id="anchor_p_type" data-anchor="p_type">
                    <rect x="100" y="200" width="800" height="240" style="background:url(https://evil.example)" stroke="#111111" fill="url(#grad1)" onclick="evil()"/>
                    <line x1="100" y1="200" x2="300" y2="200" stroke="#111111" marker-end="url(#arrow)"/>
                  </g>
                </svg>
                """;
        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        VisualAssetService.RegisterAssetMetadata meta = new VisualAssetService.RegisterAssetMetadata(
                "solar_cell_pn_junction", "physics", null, "v1",
                Map.of("p_type", new VisualAssetService.AnchorPoint(500, 320)), "OWNED", null, true);

        VisualAssetService.ResolvedHeroAsset saved = svc.registerUploadedAsset(dirtySvg.getBytes(), meta);
        assertTrue(saved.cdnUrl().endsWith(".svg"));

        ArgumentCaptor<VisualAsset> entityCaptor = ArgumentCaptor.forClass(VisualAsset.class);
        verify(assetRepo).save(entityCaptor.capture());
        assertEquals("llm_svg", entityCaptor.getValue().getSourceType());

        String fileName = saved.cdnUrl().substring(saved.cdnUrl().lastIndexOf('/') + 1);
        String cleanSvg = new String(svc.loadLocalAsset(fileName).orElseThrow());
        assertFalse(cleanSvg.contains("xml-stylesheet"));
        assertFalse(cleanSvg.contains("<script"));
        assertFalse(cleanSvg.contains("onload"));
        assertFalse(cleanSvg.contains("onclick"));
        assertFalse(cleanSvg.contains("style="));
        assertFalse(cleanSvg.contains("foreignObject"));
        assertTrue(cleanSvg.contains("xmlns=\"http://www.w3.org/2000/svg\""));
        assertTrue(cleanSvg.contains("width=\"1000\""));
        assertTrue(cleanSvg.contains("linearGradient"));
        assertTrue(cleanSvg.contains("marker-end=\"url(#arrow)\""));
        assertTrue(cleanSvg.contains("data-anchor=\"p_type\""));

        String xxeSvg = "<!DOCTYPE foo [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]><svg viewBox=\"0 0 10 10\"/>";
        assertThrows(IllegalArgumentException.class,
                () -> svc.registerUploadedAsset(xxeSvg.getBytes(), meta),
                "DOCTYPE/XXE SVG payloads must be rejected");
    }

    @Test
    void claimPendingBackfillFiltersByRenderType(@TempDir Path tempDir) {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        AssetBackfillQueueItem svgItem = new AssetBackfillQueueItem("pn_junction", "p-n junction", "[\"p_type\"]");
        svgItem.setRenderType("SVG");
        when(queueRepo.findClaimableByRenderType(eq("SVG"), any(), any())).thenReturn(List.of(svgItem));

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        List<VisualAssetService.ClaimedBackfillJob> claimed = svc.claimPendingBackfill("svg-worker", 10, 600, "svg");
        assertEquals(1, claimed.size());
        assertEquals("pn_junction", claimed.get(0).canonicalKey());

        assertThrows(IllegalArgumentException.class,
                () -> svc.claimPendingBackfill("svg-worker", 10, 600, "unknown"));
    }

    @Test
    void normalizesNoiseSuffixesAndRoutesSchematicMissesToSvg(@TempDir Path tempDir) {
        assertEquals("solar_cell_pn_junction",
                VisualAssetService.normalizeCanonicalKey("Solar Cell PN Junction Diagram!"));
        assertEquals("heat_pump_loop",
                VisualAssetService.normalizeCanonicalKey("heat_pump_loop_schematic_visual"));

        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        when(assetRepo.findById("solar_cell_pn_junction")).thenReturn(Optional.empty());
        when(queueRepo.findById("solar_cell_pn_junction")).thenReturn(Optional.empty());

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        svc.resolveOrQueue("Solar Cell PN Junction Diagram", "Layered silicon p-n junction schematic", List.of("p_type"));

        ArgumentCaptor<AssetBackfillQueueItem> captor = ArgumentCaptor.forClass(AssetBackfillQueueItem.class);
        verify(queueRepo).save(captor.capture());
        assertEquals("solar_cell_pn_junction", captor.getValue().getCanonicalKey());
        assertEquals("SVG", captor.getValue().getRenderType());
    }

    @Test
    void resolvesViaAliasAndCoalescesSemanticQueueMisses(@TempDir Path tempDir) {
        VisualAssetRepository assetRepo = mock(VisualAssetRepository.class);
        AssetBackfillQueueRepository queueRepo = mock(AssetBackfillQueueRepository.class);
        VisualAssetAliasRepository aliasRepo = mock(VisualAssetAliasRepository.class);

        VisualAsset solar = new VisualAsset(
                "solar_cell_pn_junction",
                "/api/teaching-board/assets/solar_cell_pn_junction-v1-376c1a8f.svg",
                "{\"n_type_layer\":{\"x\":350,\"y\":320}}"
        );
        when(assetRepo.findById("pv_cell_cross_section")).thenReturn(Optional.empty());
        when(aliasRepo.findById("pv_cell_cross_section"))
                .thenReturn(Optional.of(new VisualAssetAlias("pv_cell_cross_section", "solar_cell_pn_junction", "MANUAL", 1.0)));
        when(assetRepo.findById("solar_cell_pn_junction")).thenReturn(Optional.of(solar));

        VisualAssetService svc = new VisualAssetService(assetRepo, queueRepo, objectMapper, tempDir.toString());
        svc.setAliasRepository(aliasRepo);

        Optional<VisualAssetService.ResolvedHeroAsset> hit = svc.resolveOrQueue(
                "pv_cell_cross_section", "Photovoltaic cell", List.of("n_type_layer"));
        assertTrue(hit.isPresent());
        assertEquals("solar_cell_pn_junction", hit.get().canonicalKey());
        verify(queueRepo, never()).save(any());

        // Semantic queue coalescing: second phrased miss coalesces into first pending item
        AssetBackfillQueueItem pending = new AssetBackfillQueueItem(
                "vapor_compression_heat_pump", "vapor compression heat pump cycle", "[\"compressor\"]");
        when(assetRepo.findById(anyString())).thenReturn(Optional.empty());
        when(queueRepo.findById("vapor_compression_heat_pump")).thenReturn(Optional.empty()).thenReturn(Optional.of(pending));
        svc.resolveOrQueue("vapor_compression_heat_pump", "vapor compression heat pump cycle", List.of("compressor"));
        svc.resolveOrQueue("heat_pump_vapor_compression", "vapor compression heat pump cycle", List.of("compressor"));

        assertEquals(2, pending.getMissCount());
        assertTrue(pending.getPendingAliasesJson().contains("heat_pump_vapor_compression"));
    }

    @Test
    void inferRenderTypeDefaultsToSvgAndNormalizesDelimiters() {
        assertEquals("SVG", VisualAssetService.inferRenderType("mosfet_substrate", "p-type bulk", false));
        assertEquals("SVG", VisualAssetService.inferRenderType("human_heart_anatomy", "cardiac chambers", false));
        assertEquals("SVG", VisualAssetService.inferRenderType("mosfet_substrate", "p-type bulk", true));
        assertEquals("RASTER", VisualAssetService.inferRenderType("human_heart_anatomy", "cardiac chambers", true));
    }
}
