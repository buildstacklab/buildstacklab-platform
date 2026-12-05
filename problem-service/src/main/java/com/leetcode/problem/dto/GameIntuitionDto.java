package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.ArrayList;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public class GameIntuitionDto {

    private String gameTitle;
    private String gameArchetype;
    private String tagline;
    private ComponentInfo gamePiece;
    private ComponentInfo legalMoves;
    private ComponentInfo winCondition;
    private RevelationInfo revelation;
    private List<CodeBlueprintStep> codeBlueprint = new ArrayList<>();
    private SimulationConfig simulationConfig;

    public GameIntuitionDto() {}

    public GameIntuitionDto(String gameTitle, String gameArchetype, String tagline) {
        this.gameTitle = gameTitle;
        this.gameArchetype = gameArchetype;
        this.tagline = tagline;
    }

    public String getGameTitle() {
        return gameTitle;
    }

    public void setGameTitle(String gameTitle) {
        this.gameTitle = gameTitle;
    }

    public String getGameArchetype() {
        return gameArchetype;
    }

    public void setGameArchetype(String gameArchetype) {
        this.gameArchetype = gameArchetype;
    }

    public String getTagline() {
        return tagline;
    }

    public void setTagline(String tagline) {
        this.tagline = tagline;
    }

    public ComponentInfo getGamePiece() {
        return gamePiece;
    }

    public void setGamePiece(ComponentInfo gamePiece) {
        this.gamePiece = gamePiece;
    }

    public ComponentInfo getLegalMoves() {
        return legalMoves;
    }

    public void setLegalMoves(ComponentInfo legalMoves) {
        this.legalMoves = legalMoves;
    }

    public ComponentInfo getWinCondition() {
        return winCondition;
    }

    public void setWinCondition(ComponentInfo winCondition) {
        this.winCondition = winCondition;
    }

    public RevelationInfo getRevelation() {
        return revelation;
    }

    public void setRevelation(RevelationInfo revelation) {
        this.revelation = revelation;
    }

    public List<CodeBlueprintStep> getCodeBlueprint() {
        return codeBlueprint;
    }

    public void setCodeBlueprint(List<CodeBlueprintStep> codeBlueprint) {
        this.codeBlueprint = codeBlueprint;
    }

    public SimulationConfig getSimulationConfig() {
        return simulationConfig;
    }

    public void setSimulationConfig(SimulationConfig simulationConfig) {
        this.simulationConfig = simulationConfig;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ComponentInfo {
        private String name;
        private String title;
        private String description;

        public ComponentInfo() {}

        public ComponentInfo(String name, String description) {
            this.name = name;
            this.title = name;
            this.description = description;
        }

        public ComponentInfo(String name, String title, String description) {
            this.name = name;
            this.title = title;
            this.description = description;
        }

        public String getName() {
            return name;
        }

        public void setName(String name) {
            this.name = name;
        }

        public String getTitle() {
            return title != null ? title : name;
        }

        public void setTitle(String title) {
            this.title = title;
        }

        public String getDescription() {
            return description;
        }

        public void setDescription(String description) {
            this.description = description;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class RevelationInfo {
        private String title;
        private String forwardTrap;
        private String backwardTrick;

        public RevelationInfo() {}

        public RevelationInfo(String title, String forwardTrap, String backwardTrick) {
            this.title = title;
            this.forwardTrap = forwardTrap;
            this.backwardTrick = backwardTrick;
        }

        public String getTitle() {
            return title;
        }

        public void setTitle(String title) {
            this.title = title;
        }

        public String getForwardTrap() {
            return forwardTrap;
        }

        public void setForwardTrap(String forwardTrap) {
            this.forwardTrap = forwardTrap;
        }

        public String getBackwardTrick() {
            return backwardTrick;
        }

        public void setBackwardTrick(String backwardTrick) {
            this.backwardTrick = backwardTrick;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class CodeBlueprintStep {
        private String phase;
        private String code;

        public CodeBlueprintStep() {}

        public CodeBlueprintStep(String phase, String code) {
            this.phase = phase;
            this.code = code;
        }

        public String getPhase() {
            return phase;
        }

        public void setPhase(String phase) {
            this.phase = phase;
        }

        public String getCode() {
            return code;
        }

        public void setCode(String code) {
            this.code = code;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class SimulationConfig {
        private String type; // e.g. "PLATFORMER_STAIRS", "GRID_CHESS", "TWO_POINTER_ARRAY", "STACK_QUEUE"
        private Integer defaultN;
        private Integer defaultK;
        private String nLabel;
        private String kLabel;

        public SimulationConfig() {}

        public SimulationConfig(String type, Integer defaultN, Integer defaultK, String nLabel, String kLabel) {
            this.type = type;
            this.defaultN = defaultN;
            this.defaultK = defaultK;
            this.nLabel = nLabel;
            this.kLabel = kLabel;
        }

        public String getType() {
            return type;
        }

        public void setType(String type) {
            this.type = type;
        }

        public Integer getDefaultN() {
            return defaultN;
        }

        public void setDefaultN(Integer defaultN) {
            this.defaultN = defaultN;
        }

        public Integer getDefaultK() {
            return defaultK;
        }

        public void setDefaultK(Integer defaultK) {
            this.defaultK = defaultK;
        }

        public String getnLabel() {
            return nLabel;
        }

        public void setnLabel(String nLabel) {
            this.nLabel = nLabel;
        }

        public String getkLabel() {
            return kLabel;
        }

        public void setkLabel(String kLabel) {
            this.kLabel = kLabel;
        }
    }
}
