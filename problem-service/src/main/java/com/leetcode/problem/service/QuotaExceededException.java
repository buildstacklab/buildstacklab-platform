package com.leetcode.problem.service;

/**
 * Thrown when a user exceeds their plan's monthly AI Whiteboard generation quota.
 */
public class QuotaExceededException extends RuntimeException {
    public QuotaExceededException(String message) {
        super(message);
    }
}
