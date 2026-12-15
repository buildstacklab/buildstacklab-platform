package com.leetcode.problem.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Thread-safe, sub-millisecond in-memory similarity index for {@code visual_assets} and active
 * {@code asset_backfill_queue} entries. Combines pre-normalized {@code float[]} cosine similarity
 * with an inverted token index for deterministic O(T*K) lexical fallback when offline.
 */
public final class VisualAssetVectorIndex {

    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");
    // Exclude conversational and generic visual words so lexical scoring matches core domain concepts.
    private static final Set<String> STOP_WORDS = Set.of(
            "a", "an", "the", "of", "in", "on", "to", "for", "and", "or", "with", "how",
            "does", "work", "works", "explain", "show", "diagram", "illustration", "schematic", "chart"
    );

    public record IndexedEntry(
            String key,
            String domainTag,
            String description,
            Set<String> anchorNames,
            Set<String> tokens,
            float[] unitVector) {}

    public record SearchMatch(IndexedEntry entry, double score) {}

    private final ConcurrentHashMap<String, IndexedEntry> entries = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Set<String>> invertedTokens = new ConcurrentHashMap<>();

    public void put(String key, String domainTag, String description, Set<String> anchorNames, float[] rawVector) {
        if (key == null || key.isBlank()) return;
        String safeDomain = (domainTag == null || domainTag.isBlank()) ? "general" : domainTag.trim().toLowerCase(Locale.ROOT);
        String safeDesc = description == null ? "" : description.trim();
        Set<String> tokens = tokenize(key + " " + safeDesc);
        float[] unit = normalizeVector(rawVector);

        IndexedEntry prev = entries.put(key, new IndexedEntry(
                key, safeDomain, safeDesc, anchorNames == null ? Set.of() : Set.copyOf(anchorNames), tokens, unit));
        if (prev != null) {
            for (String oldTok : prev.tokens()) {
                Set<String> bucket = invertedTokens.get(oldTok);
                if (bucket != null) bucket.remove(key);
            }
        }
        for (String tok : tokens) {
            invertedTokens.computeIfAbsent(tok, k -> ConcurrentHashMap.newKeySet()).add(key);
        }
    }

    public void remove(String key) {
        if (key == null) return;
        IndexedEntry prev = entries.remove(key);
        if (prev != null) {
            for (String tok : prev.tokens()) {
                Set<String> bucket = invertedTokens.get(tok);
                if (bucket != null) bucket.remove(key);
            }
        }
    }

    /**
     * Returns up to {@code limit} matches scoring at least {@code minScore}.
     * Uses cosine dot product when both query and entry have vectors, otherwise lexical token overlap.
     */
    public List<SearchMatch> search(String queryText, float[] queryVector, int limit, double minScore) {
        if (entries.isEmpty() || limit <= 0) return List.of();
        float[] qUnit = normalizeVector(queryVector);
        Set<String> qTokens = tokenize(queryText);

        // When no query vector is provided, use inverted index to scan only token-sharing candidates.
        Iterable<IndexedEntry> candidates;
        if (qUnit == null) {
            if (qTokens.isEmpty()) return List.of();
            Set<String> candidateKeys = new HashSet<>();
            for (String tok : qTokens) {
                Set<String> bucket = invertedTokens.get(tok);
                if (bucket != null) candidateKeys.addAll(bucket);
            }
            if (candidateKeys.isEmpty()) return List.of();
            List<IndexedEntry> list = new ArrayList<>(candidateKeys.size());
            for (String k : candidateKeys) {
                IndexedEntry e = entries.get(k);
                if (e != null) list.add(e);
            }
            candidates = list;
        } else {
            candidates = entries.values();
        }

        List<SearchMatch> matches = new ArrayList<>();
        for (IndexedEntry e : candidates) {
            double score = (qUnit != null && e.unitVector() != null)
                    ? dot(qUnit, e.unitVector())
                    : tokenOverlapScore(qTokens, e.tokens());
            if (score >= minScore) {
                matches.add(new SearchMatch(e, score));
            }
        }
        matches.sort(Comparator.comparingDouble(SearchMatch::score).reversed());
        return matches.size() > limit ? matches.subList(0, limit) : matches;
    }

    /** Finds the highest-scoring match, requiring stricter similarity across distinct domains to avoid false hits. */
    public SearchMatch findBestMatch(
            String queryText, float[] queryVector, String domainTag, double sameDomainMin, double crossDomainMin) {
        String normDomain = (domainTag == null || domainTag.isBlank()) ? "general" : domainTag.trim().toLowerCase(Locale.ROOT);
        double floor = Math.min(sameDomainMin, crossDomainMin);
        for (SearchMatch m : search(queryText, queryVector, 8, floor)) {
            boolean sameDomain = normDomain.equals(m.entry().domainTag()) || "general".equals(normDomain)
                    || "general".equals(m.entry().domainTag());
            double required = sameDomain ? sameDomainMin : crossDomainMin;
            if (m.score() >= required) {
                return m;
            }
        }
        return null;
    }

    public int size() {
        return entries.size();
    }

    static Set<String> tokenize(String text) {
        if (text == null || text.isBlank()) return Set.of();
        String[] parts = NON_ALNUM.split(text.toLowerCase(Locale.ROOT));
        Set<String> tokens = new HashSet<>();
        for (String p : parts) {
            if (p.length() >= 2 && !STOP_WORDS.contains(p)) {
                tokens.add(p);
            }
        }
        return tokens;
    }

    static double tokenOverlapScore(Set<String> a, Set<String> b) {
        if (a.isEmpty() || b.isEmpty()) return 0.0;
        int intersection = 0;
        for (String tok : a) {
            if (b.contains(tok)) intersection++;
        }
        if (intersection == 0) return 0.0;
        // Dice/F1 coefficient rewards shared core concepts even when one phrasing is slightly longer.
        return (2.0 * intersection) / (a.size() + b.size());
    }

    private static float[] normalizeVector(float[] v) {
        if (v == null || v.length == 0) return null;
        double sumSq = 0.0;
        for (float x : v) sumSq += (double) x * x;
        if (sumSq <= 1e-12) return null;
        float invNorm = (float) (1.0 / Math.sqrt(sumSq));
        float[] out = new float[v.length];
        for (int i = 0; i < v.length; i++) out[i] = v[i] * invNorm;
        return out;
    }

    private static double dot(float[] a, float[] b) {
        if (a.length != b.length) return 0.0;
        double sum = 0.0;
        for (int i = 0; i < a.length; i++) sum += (double) a[i] * b[i];
        return sum;
    }
}
