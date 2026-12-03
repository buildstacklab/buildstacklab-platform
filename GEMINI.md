# Mandatory Engineering Rules — BuildStackLab

Whenever modifying or creating any code in this repository, enforce all three mandates strictly without exception:

1. **Generic & Reusable Code First**
   - Extract shared helpers, parameterized components, base patterns, and data/lookup tables instead of duplicating logic across variants, tracks, or problem types.
   - Design abstractions so new cases work by passing data/configuration rather than copying code blocks.

2. **Minimal Code Footprint**
   - Complete every task with the smallest, cleanest amount of code necessary.
   - Keep functions and components small, focused, and easy to read. Avoid oversized monolithic files, repetitive boilerplate, or large hardcoded datasets inline inside application code (store presets/fallbacks concisely or in external config/JSON).

3. **Optimal Time & Space Complexity (Runtime Efficiency)**
   - Always optimize algorithmic time complexity and space complexity in backend logic, DSA generators/solutions, database queries, and frontend state/rendering.
   - Avoid avoidable `O(N^2)` scans, redundant API round-trips, repeated heavy allocations, or unnecessary UI re-renders; prefer single-pass linear/indexed structures, memoization where appropriate, and bounding caches/work cleanly.
