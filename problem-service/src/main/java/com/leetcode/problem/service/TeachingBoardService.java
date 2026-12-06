package com.leetcode.problem.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TeachingBoardElementDto;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardRequest;
import com.leetcode.problem.dto.TeachingBoardStepDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Two-pass DeepLearning.AI Studio pedagogy generator:
 * Pass 1 crafts an intuition-first concrete worked example & conversational script;
 * Pass 2 directs synchronized 16:9 canvas primitives, word triggers, and tablet ink gestures.
 */
@Service
public class TeachingBoardService {

    private static final Logger log = LoggerFactory.getLogger(TeachingBoardService.class);
    private static final String PASS1_PROMPT_RESOURCE = "/prompts/teaching-pedagogy-plan.txt";
    private static final String PASS2_PROMPT_RESOURCE = "/prompts/teaching-visual-director.txt";
    private static final String LEGACY_PROMPT_RESOURCE = "/prompts/teaching-board-system.txt";

    private static final int MAX_CACHED_LESSONS = 64;
    private static final int MAX_PROMPT_CHARS = 3800;
    private static final Pattern BRACKET_CUE = Pattern.compile("\\[(?:cue|pause|emphasis)\\s*:?[^\\]]*\\]", Pattern.CASE_INSENSITIVE);
    private static final Pattern ARRAY_LITERAL = Pattern.compile("\\[\\s*[-\\w\"']+(?:\\s*,\\s*[-\\w\"']+){1,6}\\s*\\]");

    private static final Set<String> ALLOWED_TYPES = Set.of(
            "heading", "bullet", "box", "arrow", "code", "highlight",
            "worked_array", "code_spotlight", "pdf_excerpt", "pen_circle", "pen_underline", "callout",
            "handwrite", "table", "flow", "plot", "network_graph", "brace"
    );
    private static final Set<String> ALLOWED_COLORS = Set.of("slate", "blue", "green", "amber", "red", "violet");
    private static final Set<String> ALLOWED_GESTURES = Set.of(
            "reveal", "write", "sketch", "circle", "underline", "spotlight", "trace"
    );
    private static final Set<String> ALLOWED_CURVES = Set.of(
            "linear", "relu", "sigmoid", "quadratic", "logarithmic"
    );
    private static final Set<String> OVERLAY_TYPES = Set.of("pen_circle", "pen_underline", "brace");

    private final GroqChatClient groqChatClient;
    private final ObjectMapper objectMapper;
    private final Map<String, String> promptCache = Collections.synchronizedMap(new LinkedHashMap<>());

    private final Map<String, TeachingBoardLessonDto> lessonCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, TeachingBoardLessonDto> eldest) {
                    return size() > MAX_CACHED_LESSONS;
                }
            }
    );

    @Autowired
    public TeachingBoardService(GroqChatClient groqChatClient, ObjectMapper objectMapper) {
        this.groqChatClient = groqChatClient;
        this.objectMapper = objectMapper;
    }

    public TeachingBoardLessonDto generateLesson(TeachingBoardRequest request) {
        String title = nonBlankOr(request.getTitle(), "Document Walkthrough");
        String topic = nonBlankOr(request.getTopic(), "Core Intuition & Architecture");
        int targetMinutes = Math.max(2, Math.min(10, request.getTargetMinutes() > 0 ? request.getTargetMinutes() : 6));
        String content = buildCompactContentExcerpt(request.getContent(), MAX_PROMPT_CHARS);

        String cacheKey = title + "|" + topic + "|" + targetMinutes + "|" + content.hashCode();
        TeachingBoardLessonDto cached = lessonCache.get(cacheKey);
        if (cached != null) {
            return cached;
        }

        TeachingBoardLessonDto lesson = null;
        if (groqChatClient.isConfigured()) {
            lesson = tryGenerateTwoPassStudioLesson(title, topic, targetMinutes, content);
        }

        if (lesson == null || lesson.getSteps() == null || lesson.getSteps().isEmpty()) {
            lesson = buildDeterministicFallbackLesson(title, topic, targetMinutes, content);
        }
        normalizeLesson(lesson, title, topic, targetMinutes,
                lesson.getSourceMode() != null ? lesson.getSourceMode() : "AI");

        lessonCache.put(cacheKey, lesson);
        return lesson;
    }

    private TeachingBoardLessonDto tryGenerateTwoPassStudioLesson(
            String title, String topic, int targetMinutes, String content) {
        PedagogyPlan plan = runPass1PedagogyPlan(title, topic, targetMinutes, content);
        if (plan == null || plan.steps == null || plan.steps.isEmpty()) {
            return null;
        }
        cleanPlanNarrations(plan);

        VisualDirectorPlan visuals = runPass2VisualDirector(plan);
        return assembleStudioLesson(plan, visuals, title, topic, targetMinutes);
    }

    private PedagogyPlan runPass1PedagogyPlan(String title, String topic, int targetMinutes, String content) {
        String systemPrompt = loadPrompt(PASS1_PROMPT_RESOURCE, LEGACY_PROMPT_RESOURCE);
        int targetSteps = Math.max(5, Math.min(6, targetMinutes));
        String userPrompt = "Title: " + title + "\n"
                + "Focus: " + topic + "\n"
                + "Target Duration: " + targetMinutes + " min (" + targetSteps + " scenes)\n\n"
                + "Source Material:\n" + content;

        GroqChatClient.ChatOptions options = GroqChatClient.ChatOptions.ofText(
                0.35, 3400, 35, "BuildStackLab-TeachingStudio/2.0");
        List<GroqChatClient.ChatMessage> messages = List.of(
                new GroqChatClient.ChatMessage("system", systemPrompt),
                new GroqChatClient.ChatMessage("user", userPrompt)
        );

        for (String model : groqChatClient.modelChain()) {
            try {
                String raw = groqChatClient.complete(model, messages, options);
                String json = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(raw));
                PedagogyPlan parsed = objectMapper.readValue(json, PedagogyPlan.class);
                if (parsed != null && parsed.steps != null && !parsed.steps.isEmpty()) {
                    return parsed;
                }
            } catch (Exception e) {
                log.warn("Pass 1 pedagogy model {} failed: {}", model, e.getMessage());
            }
        }
        return null;
    }

    private VisualDirectorPlan runPass2VisualDirector(PedagogyPlan plan) {
        try {
            // Omit full multi-sentence narration prose from Pass 2 input to stay well under Groq's 8k TPM cap
            PedagogyPlan slim = new PedagogyPlan();
            slim.title = plan.title;
            slim.topic = plan.topic;
            slim.concreteExample = plan.concreteExample;
            for (PedagogyStepPlan src : plan.steps) {
                if (src == null) continue;
                PedagogyStepPlan cp = new PedagogyStepPlan();
                cp.stepNumber = src.stepNumber;
                cp.heading = src.heading;
                cp.visualKind = src.visualKind;
                cp.workedState = src.workedState;
                cp.traceItems = src.traceItems;
                cp.tableRows = src.tableRows;
                cp.flowSteps = src.flowSteps;
                cp.xLabel = src.xLabel;
                cp.yLabel = src.yLabel;
                cp.curve = src.curve;
                cp.networkLayers = src.networkLayers;
                cp.activeIndices = src.activeIndices;
                cp.codeSnippet = src.codeSnippet;
                cp.handwrittenNote = src.handwrittenNote;
                cp.takeaway = src.takeaway;
                cp.cueWords = src.cueWords;
                cp.keepPrevious = src.keepPrevious;
                slim.steps.add(cp);
            }
            String compactPlanJson = objectMapper.writeValueAsString(slim);
            String systemPrompt = loadPrompt(PASS2_PROMPT_RESOURCE, LEGACY_PROMPT_RESOURCE);
            GroqChatClient.ChatOptions options = GroqChatClient.ChatOptions.ofText(
                    0.22, 3000, 35, "BuildStackLab-TeachingVisualDirector/2.0");
            List<GroqChatClient.ChatMessage> messages = List.of(
                    new GroqChatClient.ChatMessage("system", systemPrompt),
                    new GroqChatClient.ChatMessage("user", "Direct slides for:\n" + compactPlanJson)
            );

            for (String model : groqChatClient.modelChain()) {
                try {
                    String raw = groqChatClient.complete(model, messages, options);
                    String json = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(raw));
                    VisualDirectorPlan parsed = objectMapper.readValue(json, VisualDirectorPlan.class);
                    if (parsed != null && parsed.steps != null && !parsed.steps.isEmpty()) {
                        return parsed;
                    }
                } catch (Exception e) {
                    log.warn("Pass 2 visual director model {} failed: {}", model, e.getMessage());
                }
            }
        } catch (Exception e) {
            log.warn("Failed serializing Pass 1 plan for Pass 2: {}", e.getMessage());
        }
        return null;
    }

    private TeachingBoardLessonDto assembleStudioLesson(
            PedagogyPlan plan, VisualDirectorPlan visuals, String fallbackTitle, String fallbackTopic, int targetMinutes) {
        Map<Integer, VisualStepPlan> visualByStep = new LinkedHashMap<>();
        if (visuals != null && visuals.steps != null) {
            for (VisualStepPlan v : visuals.steps) {
                if (v != null && v.elements != null && !v.elements.isEmpty()) {
                    visualByStep.put(v.stepNumber, v);
                }
            }
        }

        List<TeachingBoardStepDto> steps = new ArrayList<>();
        int index = 0;
        for (PedagogyStepPlan p : plan.steps) {
            if (p == null || p.narration == null || p.narration.isBlank()) continue;
            index++;
            int stepNo = p.stepNumber > 0 ? p.stepNumber : index;
            VisualStepPlan vPlan = visualByStep.get(stepNo);
            if (vPlan == null && visuals != null && visuals.steps != null && index - 1 < visuals.steps.size()) {
                vPlan = visuals.steps.get(index - 1);
            }
            List<TeachingBoardElementDto> elements = (vPlan != null && vPlan.elements != null && !vPlan.elements.isEmpty())
                    ? vPlan.elements
                    : synthesizeStudioElementsFromPlan(p, plan.concreteExample);

            TeachingBoardStepDto dto = new TeachingBoardStepDto(stepNo, p.heading, p.narration, 0, elements);
            dto.setTakeaway(nonBlankOr(p.takeaway, abbreviate(p.workedState, 90)));
            dto.setWorkedExample(nonBlankOr(p.workedState, plan.concreteExample));
            dto.setCueWords(p.cueWords != null ? p.cueWords : new ArrayList<>());
            dto.setKeepPrevious(p.keepPrevious || (vPlan != null && vPlan.keepPrevious));
            steps.add(dto);
        }

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto(
                nonBlankOr(plan.title, fallbackTitle),
                nonBlankOr(plan.topic, fallbackTopic),
                nonBlankOr(plan.summary, "Intuition-first studio lesson on " + fallbackTopic),
                targetMinutes,
                "AI",
                steps
        );
        lesson.setConcreteExample(nonBlankOr(plan.concreteExample, ""));
        lesson.setPedagogyMode("INTUITION_STUDIO");
        return lesson;
    }

    List<TeachingBoardElementDto> synthesizeStudioElementsFromPlan(PedagogyStepPlan planStep, String concreteExample) {
        List<TeachingBoardElementDto> elements = new ArrayList<>();
        List<String> cues = planStep.cueWords != null ? planStep.cueWords : List.of();
        String cue1 = !cues.isEmpty() ? cues.get(0) : "";
        String cue2 = cues.size() > 1 ? cues.get(1) : cue1;
        String cue3 = cues.size() > 2 ? cues.get(2) : cue2;

        elements.add(studioEl("heading", nonBlankOr(planStep.heading, "Core Insight"),
                48, 26, 0, 0, "slate", "", "reveal", List.of(), List.of()));

        String primaryTargetId = "main_anchor";
        String kind = planStep.visualKind != null ? planStep.visualKind.trim().toLowerCase(Locale.ROOT) : "";

        if ("table".equals(kind) || (planStep.tableRows != null && !planStep.tableRows.isEmpty())) {
            List<String> rows = (planStep.tableRows != null && !planStep.tableRows.isEmpty())
                    ? planStep.tableRows
                    : List.of("State | Detail", nonBlankOr(planStep.workedState, concreteExample) + " | Active");
            TeachingBoardElementDto tbl = studioEl("table", nonBlankOr(planStep.workedState, "State Table"),
                    56, 102, 460, 230, "blue", cue1, "sketch", rows,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(1));
            tbl.setId(primaryTargetId);
            elements.add(tbl);
        } else if ("flow".equals(kind) || (planStep.flowSteps != null && !planStep.flowSteps.isEmpty())) {
            List<String> steps = (planStep.flowSteps != null && !planStep.flowSteps.isEmpty())
                    ? planStep.flowSteps
                    : splitFlowFallback(nonBlankOr(planStep.workedState, concreteExample));
            TeachingBoardElementDto flow = studioEl("flow", nonBlankOr(planStep.heading, "Step Flow"),
                    56, 108, 460, 170, "blue", cue1, "sketch", steps,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(1));
            flow.setId(primaryTargetId);
            elements.add(flow);
        } else if ("network".equals(kind) && hasMultiNodeLayer(planStep.networkLayers)) {
            TeachingBoardElementDto net = studioEl("network_graph", nonBlankOr(planStep.workedState, "Layered Network"),
                    56, 102, 460, 250, "blue", cue1, "sketch", List.of(),
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(0));
            net.setId(primaryTargetId);
            net.setLayers(planStep.networkLayers);
            elements.add(net);
        } else if ("plot".equals(kind) && planStep.curve != null && !planStep.curve.isBlank()) {
            TeachingBoardElementDto plot = studioEl("plot", nonBlankOr(planStep.workedState, "Response Curve"),
                    56, 102, 450, 260, "blue", cue1, "sketch", List.of(), List.of());
            plot.setId(primaryTargetId);
            plot.setXLabel(nonBlankOr(planStep.xLabel, "Input x"));
            plot.setYLabel(nonBlankOr(planStep.yLabel, "Output y"));
            plot.setCurve(planStep.curve);
            elements.add(plot);
        } else if (planStep.traceItems != null && !planStep.traceItems.isEmpty()) {
            TeachingBoardElementDto arr = studioEl("worked_array",
                    nonBlankOr(planStep.workedState, concreteExample),
                    56, 102, 465, 150, "blue", cue1, "trace",
                    planStep.traceItems,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(0));
            arr.setId(primaryTargetId);
            elements.add(arr);
        } else if (planStep.workedState != null && !planStep.workedState.isBlank()) {
            TeachingBoardElementDto hwLeft = studioEl("handwrite", abbreviate(planStep.workedState, 90),
                    56, 118, 450, 88, "slate", cue1, "write", List.of(), List.of());
            hwLeft.setId(primaryTargetId);
            elements.add(hwLeft);
        }

        String noteText = nonBlankOr(planStep.handwrittenNote,
                nonBlankOr(planStep.pdfExcerpt, nonBlankOr(planStep.takeaway, concreteExample)));
        if (!noteText.isBlank()) {
            TeachingBoardElementDto hw = studioEl("handwrite", abbreviate(noteText, 92),
                    560, 128, 460, 88, "blue", cue2, "write", List.of(), List.of());
            hw.setId("note_anchor");
            elements.add(hw);

            TeachingBoardElementDto circle = studioEl("pen_circle", "", 560, 128, 220, 54, "red", cue2, "circle", List.of(), List.of());
            circle.setTargetId("note_anchor");
            elements.add(circle);
        }

        if (planStep.codeSnippet != null && !planStep.codeSnippet.isBlank()) {
            elements.add(studioEl("code_spotlight", planStep.codeSnippet,
                    56, 386, 980, 140, "violet", cue3, "spotlight",
                    List.of(),
                    planStep.activeIndices != null && !planStep.activeIndices.isEmpty() ? planStep.activeIndices : List.of(0)));
        } else if (planStep.takeaway != null && !planStep.takeaway.isBlank()) {
            TeachingBoardElementDto ul = studioEl("handwrite", abbreviate(planStep.takeaway, 88),
                    560, 260, 460, 74, "green", cue3, "write", List.of(), List.of());
            ul.setId("takeaway_note");
            elements.add(ul);
            TeachingBoardElementDto mark = studioEl("pen_underline", "", 560, 310, 320, 12, "amber", cue3, "underline", List.of(), List.of());
            mark.setTargetId("takeaway_note");
            elements.add(mark);
        }
        return elements;
    }

    void normalizeLesson(TeachingBoardLessonDto lesson, String title, String topic, int targetMinutes, String mode) {
        lesson.setTitle(nonBlankOr(lesson.getTitle(), title));
        lesson.setTopic(nonBlankOr(lesson.getTopic(), topic));
        lesson.setSummary(nonBlankOr(lesson.getSummary(), "Intuition-first studio walkthrough of " + lesson.getTitle()));
        lesson.setEstimatedMinutes(Math.max(2, Math.min(12, lesson.getEstimatedMinutes() > 0 ? lesson.getEstimatedMinutes() : targetMinutes)));
        lesson.setSourceMode(mode);
        lesson.setPedagogyMode(nonBlankOr(lesson.getPedagogyMode(), "INTUITION_STUDIO"));

        List<TeachingBoardStepDto> cleaned = new ArrayList<>();
        int num = 1;
        for (TeachingBoardStepDto step : lesson.getSteps()) {
            if (step == null || step.getNarration() == null || step.getNarration().isBlank()) {
                continue;
            }
            step.setStepNumber(num++);
            step.setHeading(nonBlankOr(step.getHeading(), step.getStepNumber() + ". Key Intuition"));
            step.setNarration(sanitizeSpokenNarration(step.getNarration()));
            int words = step.getNarration().trim().split("\\s+").length;
            int computedDuration = Math.max(18, Math.round(words / 2.25f));
            step.setDurationSec(step.getDurationSec() > 0 ? Math.max(15, Math.min(150, step.getDurationSec())) : computedDuration);
            step.setCueWords(filterCueWordsInNarration(step.getCueWords(), step.getNarration()));
            if ((step.getTakeaway() == null || step.getTakeaway().isBlank()) && lesson.getSummary() != null) {
                step.setTakeaway(abbreviate(lesson.getSummary(), 96));
            }
            normalizeElements(step, (lesson.getTitle() + " " + lesson.getTopic()).toLowerCase(Locale.ROOT));
            if (step.isKeepPrevious() && hasLeftHalfElement(step)) {
                step.setKeepPrevious(false);
            }
            cleaned.add(step);
        }
        lesson.setSteps(cleaned);
    }

    private void normalizeElements(TeachingBoardStepDto step, String lessonContextLower) {
        if (step.getElements() == null) {
            step.setElements(new ArrayList<>());
        }
        Set<String> declaredIds = new java.util.HashSet<>();
        for (TeachingBoardElementDto raw : step.getElements()) {
            if (raw != null && raw.getId() != null && !raw.getId().isBlank()) {
                declaredIds.add(raw.getId().trim());
            }
        }

        List<TeachingBoardElementDto> valid = new ArrayList<>();
        List<double[]> occupiedBoxes = new ArrayList<>();
        double fallbackY = 92;
        String lowerNarration = step.getNarration().toLowerCase(Locale.ROOT);

        for (TeachingBoardElementDto el : step.getElements()) {
            if (el == null) continue;
            String t = el.getType() == null ? "bullet" : el.getType().trim().toLowerCase(Locale.ROOT);
            if (!ALLOWED_TYPES.contains(t)) {
                t = "bullet";
            }
            el.setType(t);
            sanitizeDomainVisualType(el, lessonContextLower);
            t = el.getType();
            splitCollapsedArrayItems(el);

            String c = el.getColor() == null ? "slate" : el.getColor().trim().toLowerCase(Locale.ROOT);
            if (!ALLOWED_COLORS.contains(c)) {
                c = "blue";
            }
            el.setColor(c);

            String g = el.getGesture() == null ? "" : el.getGesture().trim().toLowerCase(Locale.ROOT);
            if (!ALLOWED_GESTURES.contains(g)) {
                g = defaultGestureForType(t);
            }
            el.setGesture(g);

            if (el.getId() != null) {
                el.setId(el.getId().trim());
            }
            if (el.getTargetId() != null && !el.getTargetId().isBlank()) {
                String tid = el.getTargetId().trim();
                el.setTargetId(declaredIds.contains(tid) && !tid.equals(el.getId()) ? tid : "");
            } else {
                el.setTargetId("");
            }

            if ("plot".equals(t)) {
                String cv = el.getCurve() == null ? "relu" : el.getCurve().trim().toLowerCase(Locale.ROOT);
                el.setCurve(ALLOWED_CURVES.contains(cv) ? cv : "linear");
                el.setXLabel(nonBlankOr(el.getXLabel(), "Input x"));
                el.setYLabel(nonBlankOr(el.getYLabel(), "Output y"));
            }

            el.setX(clamp(el.getX() > 0 ? el.getX() : 48, 36, 980));
            el.setY(clamp(el.getY() > 0 ? el.getY() : fallbackY, 22, 465));

            if ("heading".equals(t)) {
                el.setX(clamp(el.getX(), 36, 300));
                el.setY(clamp(el.getY(), 20, 44));
            } else if ("arrow".equals(t)) {
                el.setX2(clamp(el.getX2() > 0 ? el.getX2() : el.getX() + 100, 60, 1060));
                el.setY2(clamp(el.getY2() > 0 ? el.getY2() : el.getY(), 24, 480));
            } else if (OVERLAY_TYPES.contains(t)) {
                el.setWidth(clamp(el.getWidth() > 0 ? el.getWidth() : ("pen_underline".equals(t) ? 220 : 120), 28, 600));
                el.setHeight("pen_underline".equals(t) ? 14 : clamp(el.getHeight() > 0 ? el.getHeight() : 72, 32, 260));
            } else if ("handwrite".equals(t)) {
                double w = clamp(el.getWidth() > 0 ? el.getWidth() : 380, 140, 880);
                double h = clamp(el.getHeight() > 0 ? el.getHeight() : 64, 44, 140);
                if (el.getX() + w > 1072) {
                    w = Math.max(140, 1072 - el.getX());
                }
                double y = resolveVerticalOverlap(el.getX(), el.getY(), w, h, occupiedBoxes);
                el.setY(y);
                el.setWidth(w);
                el.setHeight(h);
                occupiedBoxes.add(new double[]{el.getX(), y, w, h});
            } else if (!"bullet".equals(t)) {
                boolean isDiagram = "plot".equals(t) || "network_graph".equals(t) || "table".equals(t);
                double defaultW = isDiagram ? 450 : "flow".equals(t) ? 460 : 380;
                double defaultH = isDiagram ? 245 : "flow".equals(t) ? 160 : 140;
                double maxH = isDiagram ? 320 : 210;
                double w = clamp(el.getWidth() > 0 ? el.getWidth() : defaultW, 180, 1020);
                double h = clamp(el.getHeight() > 0 ? el.getHeight() : defaultH, 56, maxH);
                if (el.getX() + w > 1072) {
                    w = Math.max(180, 1072 - el.getX());
                }
                double y = resolveVerticalOverlap(el.getX(), el.getY(), w, h, occupiedBoxes);
                el.setY(y);
                el.setWidth(w);
                el.setHeight(h);
                occupiedBoxes.add(new double[]{el.getX(), y, w, h});
            }

            if (el.getTriggerWord() != null && !el.getTriggerWord().isBlank()) {
                String cleanTrigger = el.getTriggerWord().trim();
                el.setTriggerWord(lowerNarration.contains(cleanTrigger.toLowerCase(Locale.ROOT)) ? cleanTrigger : "");
            } else {
                el.setTriggerWord("");
            }

            fallbackY = Math.min(440, fallbackY + 62);
            valid.add(el);
        }

        if (valid.isEmpty()) {
            valid.add(studioEl("heading", step.getHeading(), 48, 28, 0, 0, "amber", "", "reveal", List.of(), List.of()));
            valid.add(studioEl("handwrite", abbreviate(step.getNarration(), 96), 48, 120, 680, 96, "blue", "", "write", List.of(), List.of()));
        }
        step.setElements(valid);
    }

    private static double resolveVerticalOverlap(double x, double y, double w, double h, List<double[]> occupied) {
        double candidateY = y;
        for (int attempt = 0; attempt < 4; attempt++) {
            boolean collides = false;
            for (double[] box : occupied) {
                boolean xOverlap = x < box[0] + box[2] - 8 && x + w > box[0] + 8;
                boolean yOverlap = candidateY < box[1] + box[3] - 6 && candidateY + h > box[1] + 6;
                if (xOverlap && yOverlap) {
                    candidateY = Math.min(490 - h, box[1] + box[3] + 18);
                    collides = true;
                    break;
                }
            }
            if (!collides) break;
        }
        return clamp(candidateY, 72, Math.max(72, 500 - h));
    }

    TeachingBoardLessonDto buildDeterministicFallbackLesson(String title, String topic, int targetMinutes, String content) {
        List<String> snippets = extractReadableChunks(content);
        String c1 = !snippets.isEmpty() ? snippets.get(0) : "Define clear state boundaries and invariants before coding";
        String c2 = snippets.size() > 1 ? snippets.get(1) : "Separate redundant scans from structured state transitions";
        String c3 = snippets.size() > 2 ? snippets.get(2) : "Check empty, duplicate, and worst-case boundary paths";

        List<String> traceCells = extractSampleArrayTokens(content);
        boolean hasSampleArray = !traceCells.isEmpty();
        String exampleLabel = hasSampleArray
                ? "Example trace [" + String.join(", ", traceCells) + "]"
                : abbreviate(title, 44);
        String lowerContent = (title + " " + topic + " " + content).toLowerCase(Locale.ROOT);
        boolean isMathOrMl = lowerContent.contains("neural") || lowerContent.contains("regression")
                || lowerContent.contains("relu") || lowerContent.contains("gradient")
                || lowerContent.contains("sigmoid");

        TeachingBoardElementDto s1Visual;
        if (isMathOrMl) {
            s1Visual = studioEl("plot", "Model Response", 56, 100, 440, 260, "blue", "problem", "sketch", List.of(), List.of());
            s1Visual.setId("s1_main");
            s1Visual.setXLabel("Input x");
            s1Visual.setYLabel("Output y");
            s1Visual.setCurve(lowerContent.contains("sigmoid") ? "sigmoid" : "relu");
        } else if (hasSampleArray) {
            s1Visual = studioEl("worked_array", exampleLabel, 56, 100, 460, 150, "blue", "problem", "trace", traceCells, List.of(0, 1));
            s1Visual.setId("s1_main");
        } else {
            s1Visual = studioEl("table", abbreviate(title, 34), 56, 102, 460, 220, "blue", "problem", "sketch",
                    List.of("Concept | Focus", "Subject | " + abbreviate(topic, 26), "Key Rule | " + abbreviate(c1, 26)),
                    List.of(1));
            s1Visual.setId("s1_main");
        }

        TeachingBoardElementDto s1Note = studioEl("handwrite", abbreviate(c1, 86),
                548, 130, 440, 88, "red", "bottleneck", "write", List.of(), List.of());
        s1Note.setId("s1_note");
        TeachingBoardElementDto s1Circle = studioEl("pen_circle", "", 548, 130, 220, 56, "red", "bottleneck", "circle", List.of(), List.of());
        s1Circle.setTargetId("s1_note");

        TeachingBoardStepDto s1 = new TeachingBoardStepDto(
                1,
                "1. Framing " + abbreviate(topic, 34),
                "Look closely at the core problem in " + title + ". " + c1 + ". Before jumping into implementation, let's isolate why a naive approach creates a bottleneck.",
                38,
                List.of(
                        studioEl("heading", abbreviate(title, 42) + ": Core Framing", 48, 26, 0, 0, "slate", "", "reveal", List.of(), List.of()),
                        s1Visual,
                        s1Note,
                        s1Circle
                )
        );
        s1.setTakeaway(abbreviate(c1, 90));
        s1.setWorkedExample(exampleLabel);
        s1.setCueWords(List.of("problem", "bottleneck", "core"));

        TeachingBoardElementDto s2Visual = hasSampleArray
                ? studioEl("worked_array", "State Trace", 56, 104, 420, 148, "blue", "transition", "trace", traceCells, List.of(1))
                : studioEl("flow", "Core Transition", 56, 108, 455, 170, "blue", "transition", "sketch",
                        List.of(abbreviate(topic, 18), abbreviate(c2, 20), "Optimal State"), List.of(1));
        s2Visual.setId("s2_left");

        TeachingBoardElementDto s2Right = isMathOrMl
                ? studioEl("network_graph", "Stacked Neurons", 530, 100, 480, 250, "blue", "remember", "sketch", List.of(), List.of(0, 1))
                : studioEl("handwrite", abbreviate(c2, 86), 548, 140, 450, 88, "blue", "remember", "write", List.of(), List.of());
        if (isMathOrMl) {
            s2Right.setLayers(List.of("x1,x2,x3", "h1,h2", "y"));
        }
        s2Right.setId("s2_right");
        TeachingBoardElementDto s2Underline = studioEl("pen_underline", "", 548, 198, 280, 12, "amber", "invariant", "underline", List.of(), List.of());
        s2Underline.setTargetId("s2_right");

        TeachingBoardStepDto s2 = new TeachingBoardStepDto(
                2,
                "2. Core Mechanism & State Transition",
                "Now trace the key transition in " + topic + ". " + c2 + ". Remember this intermediate invariant rather than recomputing earlier work.",
                42,
                List.of(
                        studioEl("heading", "Core State Transition", 48, 26, 0, 0, "blue", "", "reveal", List.of(), List.of()),
                        s2Visual,
                        s2Right,
                        s2Underline
                )
        );
        s2.setTakeaway(abbreviate(c2, 90));
        s2.setWorkedExample(exampleLabel);
        s2.setCueWords(List.of("transition", "remember", "invariant"));

        TeachingBoardStepDto s3 = new TeachingBoardStepDto(
                3,
                "3. Code Spotlight & Edge Guardrails",
                "Here is how clean that idea looks in code. Notice the middle lines do the invariant check before mutating state. Always verify empty inputs and boundary limits before shipping.",
                40,
                List.of(
                        studioEl("heading", "Clean Execution & Boundary Checks", 48, 28, 0, 0, "violet", "", "reveal", List.of(), List.of()),
                        studioEl("code_spotlight",
                                "// Verify base constraints before applying transition\n"
                                        + "if (!isValidBoundary(state)) return baseResult;\n"
                                        + "state = applyCoreTransition(state, input);\n"
                                        + "verifyInvariant(state);",
                                48, 96, 1012, 196, "violet", "invariant", "spotlight", List.of(), List.of(2)),
                        studioEl("pen_circle", "", 84, 154, 420, 44, "amber", "middle", "circle", List.of(), List.of()),
                        studioEl("highlight", "Edge Watch-Out: " + abbreviate(c3, 76),
                                48, 326, 1012, 86, "red", "empty", "reveal", List.of(), List.of())
                )
        );
        s3.setTakeaway("Check the invariant first, update state second — one pass, clean bounds.");
        s3.setWorkedExample(exampleLabel);
        s3.setCueWords(List.of("middle", "invariant", "empty"));

        TeachingBoardStepDto s4 = new TeachingBoardStepDto(
                4,
                "4. Mental Model Recap & Next Lab",
                "Take five seconds to lock in the big picture for " + title + ". Remember the failure bottleneck, the constant lookup rule, and the guard check order — then jump straight into the coding sandbox.",
                36,
                List.of(
                        studioEl("heading", "3-Point Mastery Recap", 48, 28, 0, 0, "green", "", "reveal", List.of(), List.of()),
                        studioEl("box", "Carry-Away Checklist", 48, 100, 1012, 236, "green", "picture", "reveal",
                                List.of(
                                        "1. Spot the repeated work on a tiny concrete input",
                                        "2. Trace " + abbreviate(topic, 34) + " step transitions by hand",
                                        "3. Guard empty, duplicate, and boundary cases before updating"
                                ), List.of()),
                        studioEl("pen_underline", "", 72, 316, 460, 12, "green", "sandbox", "underline", List.of(), List.of())
                )
        );
        s4.setTakeaway("If you can trace " + exampleLabel + " by hand in 15 seconds, the code writes itself.");
        s4.setWorkedExample(exampleLabel);
        s4.setCueWords(List.of("picture", "bottleneck", "sandbox"));

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto(
                title,
                topic,
                "Intuition-first studio walkthrough of " + title,
                targetMinutes,
                "FALLBACK",
                List.of(s1, s2, s3, s4)
        );
        lesson.setConcreteExample(exampleLabel);
        lesson.setPedagogyMode("INTUITION_STUDIO");
        return lesson;
    }

    private static String buildCompactContentExcerpt(String raw, int maxChars) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (trimmed.length() <= maxChars) return trimmed;
        int head = 1750;
        int mid = 1000;
        int tail = maxChars - head - mid;
        int midStart = Math.max(head, (trimmed.length() - mid) / 2);
        return trimmed.substring(0, head)
                + "\n...\n" + trimmed.substring(midStart, Math.min(trimmed.length(), midStart + mid))
                + "\n...\n" + trimmed.substring(Math.max(head, trimmed.length() - tail));
    }

    private static List<String> extractSampleArrayTokens(String content) {
        if (content != null) {
            Matcher m = ARRAY_LITERAL.matcher(content);
            if (m.find()) {
                String inside = m.group().replaceAll("[\\[\\]]", "");
                List<String> parsed = new ArrayList<>();
                for (String tok : inside.split(",")) {
                    String t = tok.replaceAll("[\"'\\s]+", "").trim();
                    if (!t.isEmpty()) parsed.add(t);
                    if (parsed.size() >= 5) break;
                }
                if (parsed.size() >= 2) return parsed;
            }
        }
        return List.of();
    }

    private static void cleanPlanNarrations(PedagogyPlan plan) {
        for (PedagogyStepPlan step : plan.steps) {
            if (step == null || step.narration == null) continue;
            step.narration = sanitizeSpokenNarration(step.narration);
            step.cueWords = filterCueWordsInNarration(step.cueWords, step.narration);
        }
    }

    static String sanitizeSpokenNarration(String raw) {
        if (raw == null) return "";
        String cleaned = BRACKET_CUE.matcher(raw).replaceAll(" ");
        cleaned = cleaned.replace("`", "").replace("**", "").replace("##", "").replace("#", "");
        return cleaned.replaceAll("\\s+", " ").trim();
    }

    private static List<String> filterCueWordsInNarration(List<String> cues, String narration) {
        if (cues == null || cues.isEmpty() || narration == null) {
            return new ArrayList<>();
        }
        String lower = narration.toLowerCase(Locale.ROOT);
        List<String> out = new ArrayList<>();
        for (String w : cues) {
            if (w == null) continue;
            String trimmed = w.trim();
            if (!trimmed.isEmpty() && lower.contains(trimmed.toLowerCase(Locale.ROOT)) && !out.contains(trimmed)) {
                out.add(trimmed);
            }
        }
        return out;
    }

    private static TeachingBoardElementDto studioEl(
            String type, String text, double x, double y, double wOrX2, double hOrY2,
            String color, String triggerWord, String gesture, List<String> items, List<Integer> activeIndices) {
        boolean isArrow = "arrow".equals(type);
        TeachingBoardElementDto el = new TeachingBoardElementDto(
                type, text, x, y,
                isArrow ? 0 : wOrX2, isArrow ? 0 : hOrY2,
                isArrow ? wOrX2 : 0, isArrow ? hOrY2 : 0,
                color, items
        );
        el.setTriggerWord(triggerWord);
        el.setGesture(gesture);
        el.setActiveIndices(activeIndices);
        return el;
    }

    private static String defaultGestureForType(String type) {
        return switch (type) {
            case "pen_circle" -> "circle";
            case "pen_underline" -> "underline";
            case "code_spotlight" -> "spotlight";
            case "worked_array" -> "trace";
            case "handwrite" -> "write";
            case "plot", "network_graph", "brace", "table", "flow" -> "sketch";
            default -> "reveal";
        };
    }

    private static boolean hasLeftHalfElement(TeachingBoardStepDto step) {
        for (TeachingBoardElementDto el : step.getElements()) {
            String t = el.getType() != null ? el.getType() : "";
            if ("heading".equals(t) || OVERLAY_TYPES.contains(t)) continue;
            if (el.getX() < 460) return true;
        }
        return false;
    }

    private static boolean hasMultiNodeLayer(List<String> layers) {
        if (layers == null || layers.size() < 2) return false;
        for (String layer : layers) {
            if (layer != null && splitTopLevelCommasJava(layer).size() >= 2) {
                return true;
            }
        }
        return false;
    }

    private static void sanitizeDomainVisualType(TeachingBoardElementDto el, String lessonCtx) {
        String t = el.getType();
        if ("network_graph".equals(t) && !hasMultiNodeLayer(el.getLayers())) {
            el.setType("flow");
            el.setGesture("sketch");
            if (el.getLayers() != null && !el.getLayers().isEmpty()) {
                el.setItems(el.getLayers());
            }
            return;
        }
        if ("plot".equals(t)) {
            String labelTxt = ((el.getText() != null ? el.getText() : "") + " "
                    + (el.getXLabel() != null ? el.getXLabel() : "") + " "
                    + (el.getYLabel() != null ? el.getYLabel() : "")).toLowerCase(Locale.ROOT);
            boolean isCurveDomain = lessonCtx.contains("neural") || lessonCtx.contains("regression")
                    || lessonCtx.contains("relu") || lessonCtx.contains("sigmoid")
                    || lessonCtx.contains("loss") || lessonCtx.contains("gradient")
                    || lessonCtx.contains("curve") || lessonCtx.contains("complexity");
            boolean isDiscreteMisuse = labelTxt.contains("table") || labelTxt.contains("dp")
                    || labelTxt.contains("string") || labelTxt.contains("swap")
                    || labelTxt.contains("freq") || labelTxt.contains("knapsack")
                    || labelTxt.contains("capacity");
            if (!isCurveDomain || isDiscreteMisuse) {
                el.setType("table");
                el.setGesture("sketch");
                el.setItems(List.of(
                        nonBlankOr(el.getXLabel(), "Input") + " | " + nonBlankOr(el.getYLabel(), "Result"),
                        abbreviate(nonBlankOr(el.getText(), "State Transition"), 32) + " | Active"
                ));
                el.setActiveIndices(List.of(1));
            }
        }
    }

    private static void splitCollapsedArrayItems(TeachingBoardElementDto el) {
        if (!"worked_array".equals(el.getType()) && !"flow".equals(el.getType())) return;
        List<String> items = el.getItems();
        if (items == null) return;
        if (items.size() == 1) {
            String only = items.get(0);
            if (only != null && only.contains(",")) {
                List<String> split = splitTopLevelCommasJava(only);
                if (split.size() >= 2) {
                    items = split;
                }
            }
        }
        if ("worked_array".equals(el.getType()) && items.size() > 8) {
            List<String> compacted = new ArrayList<>(items.subList(0, 4));
            compacted.add("...");
            compacted.addAll(items.subList(items.size() - 3, items.size()));
            items = compacted;
        }
        el.setItems(items);
    }

    private static List<String> splitTopLevelCommasJava(String raw) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        int depth = 0;
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '(' || ch == '[' || ch == '{') depth++;
            else if (ch == ')' || ch == ']' || ch == '}') depth = Math.max(0, depth - 1);
            if (ch == ',' && depth == 0) {
                String tok = cur.toString().trim();
                if (!tok.isEmpty()) out.add(tok);
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        String tail = cur.toString().trim();
        if (!tail.isEmpty()) out.add(tail);
        return out;
    }

    private static List<String> splitFlowFallback(String text) {
        if (text == null || text.isBlank()) return List.of("Input", "Transform", "Result");
        String[] parts = text.split("\\s*(?:->|=>|,|\\|)\\s*");
        List<String> out = new ArrayList<>();
        for (String p : parts) {
            String trimmed = p.trim();
            if (!trimmed.isEmpty()) out.add(abbreviate(trimmed, 24));
            if (out.size() >= 4) break;
        }
        return out.size() >= 2 ? out : List.of(abbreviate(text, 24), "Next State");
    }

    private static double clamp(double val, double min, double max) {
        return Math.max(min, Math.min(max, val));
    }

    private List<String> extractReadableChunks(String raw) {
        List<String> chunks = new ArrayList<>();
        if (raw == null || raw.isBlank()) return chunks;
        for (String part : raw.split("[\\n.!?]+")) {
            String trimmed = part.replaceAll("\\s+", " ").trim();
            if (trimmed.length() >= 28 && trimmed.length() <= 180) {
                chunks.add(trimmed);
                if (chunks.size() >= 6) break;
            }
        }
        return chunks;
    }

    private String loadPrompt(String primaryResource, String fallbackResource) {
        return promptCache.computeIfAbsent(primaryResource, path -> {
            for (String candidate : List.of(path, fallbackResource)) {
                try (InputStream in = TeachingBoardService.class.getResourceAsStream(candidate)) {
                    if (in != null) {
                        return new String(in.readAllBytes(), StandardCharsets.UTF_8);
                    }
                } catch (IOException e) {
                    log.warn("Unable to load prompt resource {}: {}", candidate, e.getMessage());
                }
            }
            return "Return valid JSON with title, topic, summary, and steps[].";
        });
    }

    private static String nonBlankOr(String v, String fallback) {
        return (v != null && !v.isBlank()) ? v.trim() : fallback;
    }

    private static String abbreviate(String text, int maxLen) {
        if (text == null) return "";
        String clean = text.replaceAll("\\s+", " ").trim();
        return clean.length() <= maxLen ? clean : clean.substring(0, Math.max(0, maxLen - 3)) + "...";
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class PedagogyPlan {
        public String title;
        public String topic;
        public String summary;
        public String concreteExample;
        public List<PedagogyStepPlan> steps = new ArrayList<>();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class PedagogyStepPlan {
        public int stepNumber;
        public String heading;
        public String visualKind;
        public String workedState;
        public String xLabel;
        public String yLabel;
        public String curve;
        public List<String> networkLayers = new ArrayList<>();
        public List<String> traceItems = new ArrayList<>();
        public List<String> tableRows = new ArrayList<>();
        public List<String> flowSteps = new ArrayList<>();
        public List<Integer> activeIndices = new ArrayList<>();
        public String codeSnippet;
        public String pdfExcerpt;
        public String handwrittenNote;
        public String narration;
        public String takeaway;
        public List<String> cueWords = new ArrayList<>();
        public boolean keepPrevious;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class VisualDirectorPlan {
        public List<VisualStepPlan> steps = new ArrayList<>();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class VisualStepPlan {
        public int stepNumber;
        public boolean keepPrevious;
        public List<TeachingBoardElementDto> elements = new ArrayList<>();
    }
}
