package com.leetcode.problem.service;

import com.leetcode.problem.dto.TeachingVoiceAlignedDto;

import java.util.Optional;

/**
 * Provider strategy for speech synthesis with optional word-level alignment timestamps.
 */
interface TtsProvider {

    String id();

    String modelId();

    boolean isConfigured();

    String resolveVoice(String requestedVoiceId);

    Optional<TeachingVoiceAlignedDto> synthesize(String text, String resolvedVoiceId, double speed);
}
