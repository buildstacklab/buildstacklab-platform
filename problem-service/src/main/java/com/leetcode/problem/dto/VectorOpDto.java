package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Single normalized vector drawing operation inside a 400x300 vector_scene canvas")
public class VectorOpDto {

    @Schema(description = "Vector operation kind: path | curve | poly | line | rect | ellipse | circle | arrow | text", example = "path")
    private String op;

    @Schema(description = "SVG path data (M/L/H/V/Q/C/A/Z) in 400x300 local coordinates when op=path")
    private String d;

    @Schema(description = "Flat [x1, y1, x2, y2, ...] coordinate pairs for curve, poly, or line ops")
    private List<Double> points = new ArrayList<>();

    @Schema(description = "Local X coordinate in [0..400]")
    private double x;

    @Schema(description = "Local Y coordinate in [0..300]")
    private double y;

    @Schema(description = "Width or X radius in local space")
    private double w;

    @Schema(description = "Height or Y radius in local space")
    private double h;

    @Schema(description = "End X coordinate for line/arrow ops")
    private double x2;

    @Schema(description = "End Y coordinate for line/arrow ops")
    private double y2;

    @Schema(description = "Handwritten label text when op=text or arrow label")
    private String text;

    @Schema(description = "Semantic color: slate | blue | green | amber | red | violet")
    private String color;

    @Schema(description = "Sprite color mode: MONOCHROME | MULTICOLOR (when op=sprite_svg)")
    private String colorMode;

    @Schema(description = "Whether shape renders a translucent soft ink fill wash")
    private boolean fill;

    @Schema(description = "Whether stroke renders dashed")
    private boolean dashed;

    @Schema(description = "Progressive draw order phase (0=outline, 1=detail, 2=annotation)")
    private int phase;

    public VectorOpDto() {}

    public String getOp() { return op; }
    public void setOp(String op) { this.op = op; }

    public String getD() { return d; }
    public void setD(String d) { this.d = d; }

    public List<Double> getPoints() { return points; }
    public void setPoints(List<Double> points) { this.points = points != null ? points : new ArrayList<>(); }

    public double getX() { return x; }
    public void setX(double x) { this.x = x; }

    public double getY() { return y; }
    public void setY(double y) { this.y = y; }

    public double getW() { return w; }
    public void setW(double w) { this.w = w; }

    public double getH() { return h; }
    public void setH(double h) { this.h = h; }

    public double getX2() { return x2; }
    public void setX2(double x2) { this.x2 = x2; }

    public double getY2() { return y2; }
    public void setY2(double y2) { this.y2 = y2; }

    public String getText() { return text; }
    public void setText(String text) { this.text = text; }

    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }

    public String getColorMode() { return colorMode; }
    public void setColorMode(String colorMode) { this.colorMode = colorMode; }

    public boolean isFill() { return fill; }
    public void setFill(boolean fill) { this.fill = fill; }

    public boolean isDashed() { return dashed; }
    public void setDashed(boolean dashed) { this.dashed = dashed; }

    public int getPhase() { return phase; }
    public void setPhase(int phase) { this.phase = phase; }
}
