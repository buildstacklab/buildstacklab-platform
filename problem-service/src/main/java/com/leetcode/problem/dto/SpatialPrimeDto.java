package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.ArrayList;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public class SpatialPrimeDto {
    private String visualAnchor;
    private String geometrySummary;
    private String targetOrConstraint;
    private List<SpatialComponentDto> components = new ArrayList<>();
    private List<String> initialElements = new ArrayList<>();
    private String svgVisual;

    public SpatialPrimeDto() {}

    public SpatialPrimeDto(String visualAnchor, String geometrySummary, String targetOrConstraint,
                           List<SpatialComponentDto> components, List<String> initialElements) {
        this.visualAnchor = visualAnchor;
        this.geometrySummary = geometrySummary;
        this.targetOrConstraint = targetOrConstraint;
        this.components = components != null ? components : new ArrayList<>();
        this.initialElements = initialElements != null ? initialElements : new ArrayList<>();
    }

    public SpatialPrimeDto(String visualAnchor, String geometrySummary, String targetOrConstraint,
                           List<SpatialComponentDto> components, List<String> initialElements, String svgVisual) {
        this.visualAnchor = visualAnchor;
        this.geometrySummary = geometrySummary;
        this.targetOrConstraint = targetOrConstraint;
        this.components = components != null ? components : new ArrayList<>();
        this.initialElements = initialElements != null ? initialElements : new ArrayList<>();
        this.svgVisual = svgVisual;
    }

    public String getSvgVisual() {
        return svgVisual;
    }

    public void setSvgVisual(String svgVisual) {
        this.svgVisual = svgVisual;
    }

    public String getVisualAnchor() {
        return visualAnchor;
    }

    public void setVisualAnchor(String visualAnchor) {
        this.visualAnchor = visualAnchor;
    }

    public String getGeometrySummary() {
        return geometrySummary;
    }

    public void setGeometrySummary(String geometrySummary) {
        this.geometrySummary = geometrySummary;
    }

    public String getTargetOrConstraint() {
        return targetOrConstraint;
    }

    public void setTargetOrConstraint(String targetOrConstraint) {
        this.targetOrConstraint = targetOrConstraint;
    }

    public List<SpatialComponentDto> getComponents() {
        return components;
    }

    public void setComponents(List<SpatialComponentDto> components) {
        this.components = components;
    }

    public List<String> getInitialElements() {
        return initialElements;
    }

    public void setInitialElements(List<String> initialElements) {
        this.initialElements = initialElements;
    }
}
