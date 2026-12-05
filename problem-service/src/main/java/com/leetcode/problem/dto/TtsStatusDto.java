package com.leetcode.problem.dto;

/** Configuration health status for backend TTS integration. */
public record TtsStatusDto(boolean configured, String provider) {}
