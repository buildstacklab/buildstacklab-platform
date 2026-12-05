package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.List;

/**
 * OpenAPI schema descriptor for polymorphic spatial visual frames rendered on stage cards.
 * Discriminated by {@code kind}: ARRAY, GRID, TREE, GRAPH, STACK, BALANCE, CARDS, TIMELINE, or COMPOSITE.
 */
@Schema(name = "SpatialVisualFrame", description = "Polymorphic diagram frame keyed by kind")
public class SpatialVisualFrameSchema {

    public record Cell(String label, String value, String state, String reason) {}
    public record Pointer(Integer index, String name, String color) {}
    public record Arc(Integer from, Integer to, String label) {}
    public record Arrow(List<Integer> from, List<Integer> to, String label) {}
    public record Node(String id, String label, String sublabel, Double x, Double y, String state, String reason) {}
    public record Edge(String from, String to, String label, String state, Boolean directed) {}
    public record StackItem(String label, String state, String reason) {}
    public record Capacity(Double used, Double total, String unit) {}
    public record Card(String title, List<String> items, String state) {}
    public record Bar(String label, Double start, Double end, Integer lane, String state, String sublabel) {}
    public record Marker(Double at, String label, String color) {}

    @Schema(example = "ARRAY", allowableValues = {"ARRAY", "GRID", "TREE", "GRAPH", "STACK", "BALANCE", "CARDS", "TIMELINE", "COMPOSITE"})
    private String kind;
    private String caption;
    private String formula;
    private String layout;
    private List<Cell> cells;
    private List<Pointer> pointers;
    private List<Integer> windowRange;
    private List<Arc> arcs;
    private List<String> rowHeaders;
    private List<String> colHeaders;
    private List<List<Cell>> rows;
    private List<Arrow> arrows;
    private List<Node> nodes;
    private List<Edge> edges;
    private List<StackItem> items;
    private StackItem incoming;
    private List<StackItem> rejected;
    private Capacity capacity;
    private String leftTitle;
    private List<String> leftItems;
    private Integer leftCount;
    private String rightTitle;
    private List<String> rightItems;
    private Integer rightCount;
    private String markerLabel;
    private Boolean passed;
    private List<Card> cards;
    private Double min;
    private Double max;
    private String unit;
    private List<String> laneLabels;
    private List<Bar> bars;
    private List<Marker> markers;
    private List<SpatialVisualFrameSchema> frames;

    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }
    public String getCaption() { return caption; }
    public void setCaption(String caption) { this.caption = caption; }
    public String getFormula() { return formula; }
    public void setFormula(String formula) { this.formula = formula; }
    public String getLayout() { return layout; }
    public void setLayout(String layout) { this.layout = layout; }
    public List<Cell> getCells() { return cells; }
    public void setCells(List<Cell> cells) { this.cells = cells; }
    public List<Pointer> getPointers() { return pointers; }
    public void setPointers(List<Pointer> pointers) { this.pointers = pointers; }
    public List<Integer> getWindowRange() { return windowRange; }
    public void setWindowRange(List<Integer> windowRange) { this.windowRange = windowRange; }
    public List<Arc> getArcs() { return arcs; }
    public void setArcs(List<Arc> arcs) { this.arcs = arcs; }
    public List<String> getRowHeaders() { return rowHeaders; }
    public void setRowHeaders(List<String> rowHeaders) { this.rowHeaders = rowHeaders; }
    public List<String> getColHeaders() { return colHeaders; }
    public void setColHeaders(List<String> colHeaders) { this.colHeaders = colHeaders; }
    public List<List<Cell>> getRows() { return rows; }
    public void setRows(List<List<Cell>> rows) { this.rows = rows; }
    public List<Arrow> getArrows() { return arrows; }
    public void setArrows(List<Arrow> arrows) { this.arrows = arrows; }
    public List<Node> getNodes() { return nodes; }
    public void setNodes(List<Node> nodes) { this.nodes = nodes; }
    public List<Edge> getEdges() { return edges; }
    public void setEdges(List<Edge> edges) { this.edges = edges; }
    public List<StackItem> getItems() { return items; }
    public void setItems(List<StackItem> items) { this.items = items; }
    public StackItem getIncoming() { return incoming; }
    public void setIncoming(StackItem incoming) { this.incoming = incoming; }
    public List<StackItem> getRejected() { return rejected; }
    public void setRejected(List<StackItem> rejected) { this.rejected = rejected; }
    public Capacity getCapacity() { return capacity; }
    public void setCapacity(Capacity capacity) { this.capacity = capacity; }
    public String getLeftTitle() { return leftTitle; }
    public void setLeftTitle(String leftTitle) { this.leftTitle = leftTitle; }
    public List<String> getLeftItems() { return leftItems; }
    public void setLeftItems(List<String> leftItems) { this.leftItems = leftItems; }
    public Integer getLeftCount() { return leftCount; }
    public void setLeftCount(Integer leftCount) { this.leftCount = leftCount; }
    public String getRightTitle() { return rightTitle; }
    public void setRightTitle(String rightTitle) { this.rightTitle = rightTitle; }
    public List<String> getRightItems() { return rightItems; }
    public void setRightItems(List<String> rightItems) { this.rightItems = rightItems; }
    public Integer getRightCount() { return rightCount; }
    public void setRightCount(Integer rightCount) { this.rightCount = rightCount; }
    public String getMarkerLabel() { return markerLabel; }
    public void setMarkerLabel(String markerLabel) { this.markerLabel = markerLabel; }
    public Boolean getPassed() { return passed; }
    public void setPassed(Boolean passed) { this.passed = passed; }
    public List<Card> getCards() { return cards; }
    public void setCards(List<Card> cards) { this.cards = cards; }
    public Double getMin() { return min; }
    public void setMin(Double min) { this.min = min; }
    public Double getMax() { return max; }
    public void setMax(Double max) { this.max = max; }
    public String getUnit() { return unit; }
    public void setUnit(String unit) { this.unit = unit; }
    public List<String> getLaneLabels() { return laneLabels; }
    public void setLaneLabels(List<String> laneLabels) { this.laneLabels = laneLabels; }
    public List<Bar> getBars() { return bars; }
    public void setBars(List<Bar> bars) { this.bars = bars; }
    public List<Marker> getMarkers() { return markers; }
    public void setMarkers(List<Marker> markers) { this.markers = markers; }
    public List<SpatialVisualFrameSchema> getFrames() { return frames; }
    public void setFrames(List<SpatialVisualFrameSchema> frames) { this.frames = frames; }
}
