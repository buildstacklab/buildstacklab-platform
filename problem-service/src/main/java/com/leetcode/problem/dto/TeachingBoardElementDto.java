package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Single progressive drawing primitive rendered onto the teaching whiteboard canvas")
public class TeachingBoardElementDto {

    @Schema(description = "Primitive kind: heading | sketch | handwrite | table | flow | plot | network_graph | brace | worked_array | code_spotlight | pdf_excerpt | pen_circle | pen_underline | strike_out | erase_rect | pointer_move | callout | box | arrow | code | highlight | bullet | tree_graph | balance_scale | timeline_bars | vector_scene | grid_matrix | diagram | math_plot", example = "handwrite")
    private String type;

    @Schema(description = "Primary label, sentence, or code snippet")
    private String text;

    @Schema(description = "Canvas X coordinate (relative to 1120px board width)")
    private double x;

    @Schema(description = "Canvas Y coordinate (relative to the step's vertical section)")
    private double y;

    @Schema(description = "Element width for boxes/code/highlights")
    private double width;

    @Schema(description = "Element height for boxes/code/highlights")
    private double height;

    @Schema(description = "Arrow end X coordinate")
    private double x2;

    @Schema(description = "Arrow end Y coordinate")
    private double y2;

    @Schema(description = "Semantic stroke/accent color name: slate | blue | green | amber | red | violet")
    private String color;

    @Schema(description = "Optional sub-items rendered inside a box, worked_array, or list")
    private List<String> items = new ArrayList<>();

    @Schema(description = "Exact word in the step narration that activates/points to this element")
    private String triggerWord;

    @Schema(description = "Studio tablet animation gesture: reveal | write | sketch | circle | underline | strike | erase | move | spotlight | trace")
    private String gesture;

    @Schema(description = "Semantic board region hint: header | left_visual | right_notes | bottom_code | overlay", example = "right_notes")
    private String zone;

    @Schema(description = "Semantic action intent: draw | mutate | highlight | cross_out | erase | move_pointer | summarize", example = "draw")
    private String action;

    @Schema(description = "Optional hand-drawn SVG sketch preset: lightbulb | warning | balance | stack | pointer | tree | pipeline | cache | cpu | lock", example = "lightbulb")
    private String icon;

    @Schema(description = "Active 0-based indices for worked_array cells or code_spotlight lines")
    private List<Integer> activeIndices = new ArrayList<>();

    @Schema(description = "Semantic element identifier for relational snapping (e.g. relu_plot, eq_cost)")
    private String id;

    @Schema(description = "Target element id to snap circles, underlines, braces, or arrows onto measured bounds")
    private String targetId;

    @Schema(description = "Optional specific token/substring inside targetId element to circle or underline cleanly (e.g. '3', 'baaa', 'O(log n)')")
    private String targetToken;

    @JsonProperty("xLabel")
    @Schema(description = "Horizontal axis label for plot elements")
    private String xLabel;

    @JsonProperty("yLabel")
    @Schema(description = "Vertical axis label for plot elements")
    private String yLabel;

    @Schema(description = "Mathematical curve shape for plot elements: linear | relu | sigmoid | quadratic | logarithmic")
    private String curve;

    @Schema(description = "Optional source element id so arrows anchor dynamically fromId -> targetId")
    private String fromId;

    @Schema(description = "Normalized 400x300 local vector operations for vector_scene elements")
    private List<VectorOpDto> vectorOps = new ArrayList<>();

    @Schema(description = "Comma-separated node labels per layer for network_graph elements")
    private List<String> layers = new ArrayList<>();

    public TeachingBoardElementDto() {}

    public TeachingBoardElementDto(String type, String text, double x, double y,
                                   double width, double height, double x2, double y2,
                                   String color, List<String> items) {
        this.type = type;
        this.text = text;
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.x2 = x2;
        this.y2 = y2;
        this.color = color;
        this.items = items != null ? items : new ArrayList<>();
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }

    public double getX() {
        return x;
    }

    public void setX(double x) {
        this.x = x;
    }

    public double getY() {
        return y;
    }

    public void setY(double y) {
        this.y = y;
    }

    public double getWidth() {
        return width;
    }

    public void setWidth(double width) {
        this.width = width;
    }

    public double getHeight() {
        return height;
    }

    public void setHeight(double height) {
        this.height = height;
    }

    public double getX2() {
        return x2;
    }

    public void setX2(double x2) {
        this.x2 = x2;
    }

    public double getY2() {
        return y2;
    }

    public void setY2(double y2) {
        this.y2 = y2;
    }

    public String getColor() {
        return color;
    }

    public void setColor(String color) {
        this.color = color;
    }

    public List<String> getItems() {
        return items;
    }

    public void setItems(List<String> items) {
        this.items = items != null ? items : new ArrayList<>();
    }

    public String getTriggerWord() {
        return triggerWord;
    }

    public void setTriggerWord(String triggerWord) {
        this.triggerWord = triggerWord;
    }

    public String getGesture() {
        return gesture;
    }

    public void setGesture(String gesture) {
        this.gesture = gesture;
    }

    public String getZone() {
        return zone;
    }

    public void setZone(String zone) {
        this.zone = zone;
    }

    public String getAction() {
        return action;
    }

    public void setAction(String action) {
        this.action = action;
    }

    public String getIcon() {
        return icon;
    }

    public void setIcon(String icon) {
        this.icon = icon;
    }

    public List<Integer> getActiveIndices() {
        return activeIndices;
    }

    public void setActiveIndices(List<Integer> activeIndices) {
        this.activeIndices = activeIndices != null ? activeIndices : new ArrayList<>();
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTargetId() {
        return targetId;
    }

    public void setTargetId(String targetId) {
        this.targetId = targetId;
    }

    public String getTargetToken() {
        return targetToken;
    }

    public void setTargetToken(String targetToken) {
        this.targetToken = targetToken;
    }

    @JsonProperty("xLabel")
    public String getXLabel() {
        return xLabel;
    }

    @JsonProperty("xLabel")
    public void setXLabel(String xLabel) {
        this.xLabel = xLabel;
    }

    @JsonProperty("yLabel")
    public String getYLabel() {
        return yLabel;
    }

    @JsonProperty("yLabel")
    public void setYLabel(String yLabel) {
        this.yLabel = yLabel;
    }

    public String getCurve() {
        return curve;
    }

    public void setCurve(String curve) {
        this.curve = curve;
    }

    public List<String> getLayers() {
        return layers;
    }

    public void setLayers(List<String> layers) {
        this.layers = layers != null ? layers : new ArrayList<>();
    }

    public String getFromId() {
        return fromId;
    }

    public void setFromId(String fromId) {
        this.fromId = fromId;
    }

    public List<VectorOpDto> getVectorOps() {
        return vectorOps;
    }

    public void setVectorOps(List<VectorOpDto> vectorOps) {
        this.vectorOps = vectorOps != null ? vectorOps : new ArrayList<>();
    }
}
