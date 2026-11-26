package com.leetcode.problem.dto;

import java.util.List;

public class AiWordExplanationDto {
    private String word;
    private String partOfSpeech;
    private String shortDefinition;
    private String detailedExplanation;
    private String engineeringContext;
    private String example;
    private List<String> relatedTerms;

    public AiWordExplanationDto() {}

    public AiWordExplanationDto(String word, String partOfSpeech, String shortDefinition,
                                String detailedExplanation, String engineeringContext,
                                String example, List<String> relatedTerms) {
        this.word = word;
        this.partOfSpeech = partOfSpeech;
        this.shortDefinition = shortDefinition;
        this.detailedExplanation = detailedExplanation;
        this.engineeringContext = engineeringContext;
        this.example = example;
        this.relatedTerms = relatedTerms;
    }

    public String getWord() {
        return word;
    }

    public void setWord(String word) {
        this.word = word;
    }

    public String getPartOfSpeech() {
        return partOfSpeech;
    }

    public void setPartOfSpeech(String partOfSpeech) {
        this.partOfSpeech = partOfSpeech;
    }

    public String getShortDefinition() {
        return shortDefinition;
    }

    public void setShortDefinition(String shortDefinition) {
        this.shortDefinition = shortDefinition;
    }

    public String getDetailedExplanation() {
        return detailedExplanation;
    }

    public void setDetailedExplanation(String detailedExplanation) {
        this.detailedExplanation = detailedExplanation;
    }

    public String getEngineeringContext() {
        return engineeringContext;
    }

    public void setEngineeringContext(String engineeringContext) {
        this.engineeringContext = engineeringContext;
    }

    public String getExample() {
        return example;
    }

    public void setExample(String example) {
        this.example = example;
    }

    public List<String> getRelatedTerms() {
        return relatedTerms;
    }

    public void setRelatedTerms(List<String> relatedTerms) {
        this.relatedTerms = relatedTerms;
    }
}
