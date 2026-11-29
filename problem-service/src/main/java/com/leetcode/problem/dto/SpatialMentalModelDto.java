package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public class SpatialMentalModelDto {
    private String topic;
    private String archetype;
    private SpatialPrimeDto spatialPrime;
    private SpatialAudioScriptDto audioScript;
    private SpatialRealityProbeDto realityProbe;
    private SpatialCodeBridgeDto codeBridge;

    public SpatialMentalModelDto() {}

    public SpatialMentalModelDto(String topic, String archetype, SpatialPrimeDto spatialPrime,
                                 SpatialAudioScriptDto audioScript, SpatialRealityProbeDto realityProbe,
                                 SpatialCodeBridgeDto codeBridge) {
        this.topic = topic;
        this.archetype = archetype;
        this.spatialPrime = spatialPrime;
        this.audioScript = audioScript;
        this.realityProbe = realityProbe;
        this.codeBridge = codeBridge;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public String getArchetype() {
        return archetype;
    }

    public void setArchetype(String archetype) {
        this.archetype = archetype;
    }

    public SpatialPrimeDto getSpatialPrime() {
        return spatialPrime;
    }

    public void setSpatialPrime(SpatialPrimeDto spatialPrime) {
        this.spatialPrime = spatialPrime;
    }

    public SpatialAudioScriptDto getAudioScript() {
        return audioScript;
    }

    public void setAudioScript(SpatialAudioScriptDto audioScript) {
        this.audioScript = audioScript;
    }

    public SpatialRealityProbeDto getRealityProbe() {
        return realityProbe;
    }

    public void setRealityProbe(SpatialRealityProbeDto realityProbe) {
        this.realityProbe = realityProbe;
    }

    public SpatialCodeBridgeDto getCodeBridge() {
        return codeBridge;
    }

    public void setCodeBridge(SpatialCodeBridgeDto codeBridge) {
        this.codeBridge = codeBridge;
    }
}
