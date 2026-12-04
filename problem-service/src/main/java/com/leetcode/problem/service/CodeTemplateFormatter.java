package com.leetcode.problem.service;

import com.leetcode.problem.model.TrackType;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic O(N) structural formatter and normalizer for generated code starter templates.
 * Converts single-line, double-escaped, or inconsistently indented boilerplate across
 * Java, Python3, C++, TypeScript, and JavaScript into clean, 4-space indented multi-line templates.
 */
public final class CodeTemplateFormatter {

    private static final String INDENT = "    ";
    private static final Pattern PYTHON_IMPORT_LINE = Pattern.compile("^(import\\s+|from\\s+\\S+\\s+import\\s+).*");
    private static final Pattern PYTHON_SUITE_HEAD = Pattern.compile(
            "^(?:async\\s+def|def|class|if|elif|else|for|while|try|except|finally|with)\\b.*");
    private static final Pattern CPP_ACCESS_LABEL = Pattern.compile("^(?:public|private|protected)\\s*:$");
    private static final Pattern TOP_IMPORT_OR_USING = Pattern.compile("^(?:import|package|using)\\b.*;$");
    private static final Pattern BLOCK_KEYWORD_ONLY = Pattern.compile("(?:^|.*\\W)(?:else|try|finally|do|static)$");
    private static final Pattern CLASS_DECL_HEADER = Pattern.compile("(?:^|.*\\W)(?:class|struct|interface|namespace|union)\\b.*");

    private enum LineKind {
        NONE,
        PREPROCESSOR,
        IMPORT_OR_USING,
        STATEMENT,
        BLOCK_OPEN,
        BLOCK_CLOSE,
        ACCESS_LABEL,
        COMMENT
    }

    private CodeTemplateFormatter() {}

    /**
     * Canonicalizes language keys and formats all template values in-place (preserving insertion order).
     */
    public static Map<String, String> normalizeMap(Map<String, String> templates) {
        if (templates == null || templates.isEmpty()) {
            return templates;
        }
        Map<String, String> normalized = new LinkedHashMap<>();
        // First insert non-canonical aliases only if canonical key is absent/blank
        for (Map.Entry<String, String> entry : templates.entrySet()) {
            String key = canonicalLanguage(entry.getKey());
            String val = entry.getValue();
            if (val == null || val.isBlank()) continue;
            if (!normalized.containsKey(key) || entry.getKey().equals(key)) {
                normalized.put(key, formatTemplate(val, key));
            }
        }
        templates.clear();
        templates.putAll(normalized);
        return templates;
    }

    /**
     * Canonicalizes map keys and formats all templates; populates safe track defaults if empty.
     */
    public static Map<String, String> normalizeTemplates(Map<String, String> templates, TrackType track, String title) {
        if (templates == null) {
            return new LinkedHashMap<>();
        }
        normalizeMap(templates);
        return templates;
    }

    public static String canonicalLanguage(String lang) {
        if (lang == null) return "";
        String lower = lang.trim().toLowerCase(Locale.ROOT);
        return switch (lower) {
            case "java" -> "Java";
            case "python", "python3", "py" -> "Python3";
            case "c++", "cpp" -> "C++";
            case "typescript", "ts" -> "TypeScript";
            case "javascript", "js" -> "JavaScript";
            default -> lang.trim();
        };
    }

    public static boolean needsFormatting(Map<String, String> templates) {
        if (templates == null || templates.isEmpty()) return false;
        for (Map.Entry<String, String> entry : templates.entrySet()) {
            String key = canonicalLanguage(entry.getKey());
            if (!key.equals(entry.getKey())) return true;
            String val = entry.getValue();
            if (val != null && !val.equals(formatTemplate(val, key))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Formats a single starter code template for the target language in O(N) time.
     */
    public static String formatTemplate(String rawCode, String language) {
        if (rawCode == null) return "";
        String code = rawCode.replace("\r\n", "\n").replace("\r", "\n");
        if (code.isBlank()) return "";

        if (!code.contains("\n") && (code.contains("\\n") || code.contains("\\t"))) {
            code = unescapeStructuralEscapes(code);
        }

        String canonical = canonicalLanguage(language);
        String formatted = "Python3".equals(canonical)
                ? formatPython(code)
                : formatBraceLanguage(code, "C++".equals(canonical));
        return stripTrailingNewlines(formatted);
    }

    /**
     * Unescapes literal \n / \t sequences that lie outside string/character literals when LLMs double-escape JSON.
     */
    static String unescapeStructuralEscapes(String s) {
        StringBuilder out = new StringBuilder(s.length() + 16);
        char quote = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (quote != 0) {
                out.append(c);
                if (c == '\\' && i + 1 < s.length()) {
                    out.append(s.charAt(++i));
                } else if (c == quote) {
                    quote = 0;
                }
                continue;
            }
            if (c == '"' || c == '\'' || c == '`') {
                quote = c;
                out.append(c);
            } else if (c == '\\' && i + 1 < s.length()) {
                char next = s.charAt(i + 1);
                if (next == 'n') {
                    out.append('\n');
                    i++;
                } else if (next == 't') {
                    out.append(INDENT);
                    i++;
                } else if (next == 'r') {
                    i++;
                } else {
                    out.append(c);
                }
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }

    // =========================================================================
    // Brace-based languages: Java, C++, TypeScript, JavaScript
    // =========================================================================

    private static final class BraceIndex {
        final int[] matchClose;
        final boolean[] sameLine;

        BraceIndex(int n) {
            this.matchClose = new int[n];
            this.sameLine = new boolean[n];
            Arrays.fill(this.matchClose, -1);
        }
    }

    /**
     * Single-pass O(N) brace matcher ignoring strings, char literals, template literals, and comments.
     */
    private static BraceIndex computeBraceIndex(String s) {
        int n = s.length();
        BraceIndex idx = new BraceIndex(n);
        int[] openStack = new int[Math.max(16, n / 8)];
        int[] lineStack = new int[openStack.length];
        int sp = 0;
        int line = 0;

        for (int i = 0; i < n; i++) {
            char c = s.charAt(i);
            if (c == '\n') {
                line++;
                continue;
            }
            if (c == '/' && i + 1 < n) {
                char next = s.charAt(i + 1);
                if (next == '/') {
                    int nl = s.indexOf('\n', i + 2);
                    i = (nl < 0) ? n - 1 : nl - 1;
                    continue;
                }
                if (next == '*') {
                    i += 2;
                    while (i + 1 < n && !(s.charAt(i) == '*' && s.charAt(i + 1) == '/')) {
                        if (s.charAt(i) == '\n') line++;
                        i++;
                    }
                    if (i + 1 < n) i++;
                    continue;
                }
            }
            if (c == '"' || c == '`' || (c == '\'' && !isCppDigitSeparator(s, i))) {
                char q = c;
                i++;
                while (i < n) {
                    char qc = s.charAt(i);
                    if (qc == '\n') line++;
                    if (qc == '\\' && i + 1 < n) {
                        i += 2;
                        continue;
                    }
                    if (qc == q) break;
                    i++;
                }
                continue;
            }
            if (c == '{') {
                if (sp == openStack.length) {
                    openStack = Arrays.copyOf(openStack, openStack.length * 2);
                    lineStack = Arrays.copyOf(lineStack, lineStack.length * 2);
                }
                openStack[sp] = i;
                lineStack[sp] = line;
                sp++;
            } else if (c == '}' && sp > 0) {
                sp--;
                int openPos = openStack[sp];
                idx.matchClose[openPos] = i;
                idx.sameLine[openPos] = (lineStack[sp] == line);
            }
        }
        return idx;
    }

    private static boolean isCppDigitSeparator(String s, int i) {
        return i > 0 && i + 1 < s.length()
                && Character.isLetterOrDigit(s.charAt(i - 1))
                && Character.isLetterOrDigit(s.charAt(i + 1));
    }

    private static String formatBraceLanguage(String s, boolean isCpp) {
        int n = s.length();
        BraceIndex braces = computeBraceIndex(s);
        List<String> lines = new ArrayList<>();
        StringBuilder cur = new StringBuilder();

        int braceDepth = 0;
        int parenDepth = 0;
        int bracketDepth = 0;

        LineKind lastKind = LineKind.NONE;
        boolean sawNewlineSinceEmit = true;
        boolean pendingBlank = false;
        boolean justClosedMemberAtDepth1 = false;
        boolean justClosedTopLevelFn = false;

        int i = 0;
        while (i < n) {
            char c = s.charAt(i);

            // Whitespace handling
            if (c == ' ' || c == '\t' || c == '\n') {
                int nlCount = 0;
                while (i < n && (s.charAt(i) == ' ' || s.charAt(i) == '\t' || s.charAt(i) == '\n')) {
                    if (s.charAt(i) == '\n') {
                        nlCount++;
                        sawNewlineSinceEmit = true;
                    }
                    i++;
                }
                if (cur.length() == 0) {
                    if (nlCount >= 2 && !lines.isEmpty()) {
                        pendingBlank = true;
                    }
                } else if (nlCount >= 1 && parenDepth == 0 && bracketDepth == 0
                        && cur.toString().trim().endsWith(",")) {
                    emitBraceLine(lines, braceDepth, cur.toString().trim(), LineKind.STATEMENT, lastKind,
                            pendingBlank, false, false);
                    cur.setLength(0);
                    lastKind = LineKind.STATEMENT;
                    pendingBlank = false;
                } else {
                    char last = cur.charAt(cur.length() - 1);
                    if (last != ' ' && last != '(' && last != '[' && last != '.') {
                        cur.append(' ');
                    }
                }
                continue;
            }

            // Preprocessor directive (#include, #define, ...)
            if (c == '#' && cur.length() == 0 && parenDepth == 0 && bracketDepth == 0) {
                int end = readPreprocessorEnd(s, i);
                String directive = s.substring(i, end).trim();
                emitBraceLine(lines, 0, directive, LineKind.PREPROCESSOR, lastKind, pendingBlank,
                        justClosedMemberAtDepth1, justClosedTopLevelFn);
                lastKind = LineKind.PREPROCESSOR;
                sawNewlineSinceEmit = false;
                pendingBlank = false;
                justClosedMemberAtDepth1 = false;
                justClosedTopLevelFn = false;
                i = end;
                continue;
            }

            // Line comment //
            if (c == '/' && i + 1 < n && s.charAt(i + 1) == '/') {
                int nl = s.indexOf('\n', i + 2);
                int end = (nl < 0) ? n : nl;
                String comment = s.substring(i, end).trim();
                if (cur.length() > 0) {
                    cur.append(' ').append(comment);
                    i = end;
                    continue;
                }
                if (!sawNewlineSinceEmit && lastKind == LineKind.STATEMENT && !lines.isEmpty()) {
                    int lastIdx = lines.size() - 1;
                    lines.set(lastIdx, lines.get(lastIdx) + " " + comment);
                } else {
                    emitBraceLine(lines, braceDepth, comment, LineKind.COMMENT, lastKind, pendingBlank,
                            justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
                    lastKind = LineKind.COMMENT;
                    pendingBlank = false;
                    justClosedMemberAtDepth1 = false;
                    justClosedTopLevelFn = false;
                }
                sawNewlineSinceEmit = false;
                i = end;
                continue;
            }

            // Block comment /* ... */ or JSDoc /** ... */
            if (c == '/' && i + 1 < n && s.charAt(i + 1) == '*') {
                int close = s.indexOf("*/", i + 2);
                int end = (close < 0) ? n : close + 2;
                String comment = s.substring(i, end);
                if (parenDepth > 0 || bracketDepth > 0) {
                    cur.append(comment);
                    i = end;
                    continue;
                }
                if (cur.length() > 0) {
                    String text = cur.toString().trim();
                    if (!text.isEmpty()) {
                        emitBraceLine(lines, braceDepth, text, LineKind.STATEMENT, lastKind, pendingBlank,
                                justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
                        lastKind = LineKind.STATEMENT;
                        pendingBlank = false;
                        justClosedMemberAtDepth1 = false;
                        justClosedTopLevelFn = false;
                    }
                    cur.setLength(0);
                }
                emitBlockComment(lines, braceDepth, comment, lastKind, pendingBlank,
                        justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
                lastKind = LineKind.COMMENT;
                sawNewlineSinceEmit = false;
                pendingBlank = false;
                justClosedMemberAtDepth1 = false;
                justClosedTopLevelFn = false;
                i = end;
                continue;
            }

            // Quoted string / char / template literal
            if (c == '"' || c == '`' || (c == '\'' && !isCppDigitSeparator(s, i))) {
                int end = readQuotedEnd(s, i, c);
                cur.append(s, i, end);
                i = end;
                continue;
            }

            // Parentheses / brackets
            if (c == '(') {
                parenDepth++;
                cur.append(c);
                i++;
                continue;
            }
            if (c == ')') {
                trimTrailingSpaceBeforeClose(cur);
                parenDepth = Math.max(0, parenDepth - 1);
                cur.append(c);
                i++;
                continue;
            }
            if (c == '[') {
                bracketDepth++;
                cur.append(c);
                i++;
                continue;
            }
            if (c == ']') {
                trimTrailingSpaceBeforeClose(cur);
                bracketDepth = Math.max(0, bracketDepth - 1);
                cur.append(c);
                i++;
                continue;
            }

            // C++ access specifier (public:, private:, protected:)
            if (isCpp && c == ':' && parenDepth == 0 && bracketDepth == 0 && braceDepth >= 1) {
                String candidate = cur.toString().trim() + ":";
                if (CPP_ACCESS_LABEL.matcher(candidate).matches()) {
                    emitBraceLine(lines, Math.max(0, braceDepth - 1), candidate, LineKind.ACCESS_LABEL,
                            lastKind, false, false, false);
                    cur.setLength(0);
                    lastKind = LineKind.ACCESS_LABEL;
                    sawNewlineSinceEmit = false;
                    pendingBlank = false;
                    justClosedMemberAtDepth1 = false;
                    i++;
                    continue;
                }
            }

            // Semicolon statement terminator at top level of current block
            if (c == ';' && parenDepth == 0 && bracketDepth == 0) {
                trimTrailingSpaceBeforeClose(cur);
                cur.append(';');
                String stmt = cur.toString().trim();
                cur.setLength(0);
                LineKind kind = (braceDepth == 0 && TOP_IMPORT_OR_USING.matcher(stmt).matches())
                        ? LineKind.IMPORT_OR_USING
                        : LineKind.STATEMENT;
                emitBraceLine(lines, braceDepth, stmt, kind, lastKind, pendingBlank,
                        justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
                lastKind = kind;
                sawNewlineSinceEmit = false;
                pendingBlank = false;
                justClosedMemberAtDepth1 = false;
                justClosedTopLevelFn = false;
                i++;
                continue;
            }

            // Opening brace {
            if (c == '{') {
                int closeIdx = braces.matchClose[i];
                if (closeIdx > i && braces.sameLine[i] && shouldKeepBraceInline(cur.toString(), parenDepth, bracketDepth)) {
                    cur.append(s, i, closeIdx + 1);
                    i = closeIdx + 1;
                    continue;
                }
                String header = cur.toString().trim();
                cur.setLength(0);
                String openLine = header.isEmpty() ? "{" : header + " {";
                emitBraceLine(lines, braceDepth, openLine, LineKind.BLOCK_OPEN, lastKind, pendingBlank,
                        justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
                braceDepth++;
                lastKind = LineKind.BLOCK_OPEN;
                sawNewlineSinceEmit = false;
                pendingBlank = false;
                justClosedMemberAtDepth1 = false;
                justClosedTopLevelFn = false;
                i++;
                continue;
            }

            // Closing brace }
            if (c == '}') {
                String rem = cur.toString().trim();
                if (!rem.isEmpty()) {
                    emitBraceLine(lines, braceDepth, rem, LineKind.STATEMENT, lastKind, pendingBlank,
                            justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
                    lastKind = LineKind.STATEMENT;
                    pendingBlank = false;
                }
                cur.setLength(0);
                int prevDepth = braceDepth;
                braceDepth = Math.max(0, braceDepth - 1);

                // Peek ahead on same line (spaces/tabs) for ';' or '} else / catch / finally / while'
                int nextIdx = skipHorizontalSpaces(s, i + 1);
                if (nextIdx < n && s.charAt(nextIdx) == ';') {
                    emitBraceLine(lines, braceDepth, "};", LineKind.BLOCK_CLOSE, lastKind, false, false, false);
                    lastKind = LineKind.BLOCK_CLOSE;
                    sawNewlineSinceEmit = false;
                    pendingBlank = false;
                    justClosedMemberAtDepth1 = (prevDepth == 2);
                    justClosedTopLevelFn = (prevDepth == 1);
                    i = nextIdx + 1;
                } else if (startsWithContinuationKeyword(s, nextIdx)) {
                    cur.append("} ");
                    sawNewlineSinceEmit = false;
                    pendingBlank = false;
                    justClosedMemberAtDepth1 = false;
                    justClosedTopLevelFn = false;
                    i = nextIdx;
                } else {
                    emitBraceLine(lines, braceDepth, "}", LineKind.BLOCK_CLOSE, lastKind, false, false, false);
                    lastKind = LineKind.BLOCK_CLOSE;
                    sawNewlineSinceEmit = false;
                    pendingBlank = false;
                    justClosedMemberAtDepth1 = (prevDepth == 2);
                    justClosedTopLevelFn = (prevDepth == 1);
                    i++;
                }
                continue;
            }

            if ((c == ',' || c == ';') && cur.length() > 0) {
                trimTrailingSpaceBeforeClose(cur);
            }
            cur.append(c);
            i++;
        }

        String tail = cur.toString().trim();
        if (!tail.isEmpty()) {
            emitBraceLine(lines, braceDepth, tail, LineKind.STATEMENT, lastKind, pendingBlank,
                    justClosedMemberAtDepth1 && braceDepth == 1, justClosedTopLevelFn && braceDepth == 0);
        }

        return String.join("\n", lines);
    }

    private static void emitBraceLine(List<String> lines, int indentLevel, String content,
                                      LineKind kind, LineKind lastKind, boolean pendingBlank,
                                      boolean afterMemberBlock, boolean afterTopLevelBlock) {
        if (!lines.isEmpty()) {
            boolean transitionAfterPreprocessor = (lastKind == LineKind.PREPROCESSOR && kind != LineKind.PREPROCESSOR);
            boolean transitionAfterImports = (lastKind == LineKind.IMPORT_OR_USING && kind != LineKind.IMPORT_OR_USING);
            boolean closingContext = (kind == LineKind.BLOCK_CLOSE);
            boolean justOpenedBlock = (lastKind == LineKind.BLOCK_OPEN || lastKind == LineKind.ACCESS_LABEL);
            boolean memberGap = (afterMemberBlock || afterTopLevelBlock) && kind != LineKind.ACCESS_LABEL;

            if (!closingContext && !justOpenedBlock &&
                    (transitionAfterPreprocessor || transitionAfterImports || pendingBlank || memberGap)) {
                if (!lines.get(lines.size() - 1).isEmpty()) {
                    lines.add("");
                }
            }
        }
        String prefix = INDENT.repeat(Math.max(0, indentLevel));
        lines.add(prefix + content);
    }

    private static void emitBlockComment(List<String> lines, int indentLevel, String rawComment,
                                         LineKind lastKind, boolean pendingBlank,
                                         boolean afterMemberBlock, boolean afterTopLevelBlock) {
        String[] rawLines = rawComment.split("\n", -1);
        if (rawLines.length == 1) {
            emitBraceLine(lines, indentLevel, rawLines[0].trim(), LineKind.COMMENT, lastKind, pendingBlank,
                    afterMemberBlock, afterTopLevelBlock);
            return;
        }
        String prefix = INDENT.repeat(Math.max(0, indentLevel));
        emitBraceLine(lines, indentLevel, rawLines[0].trim(), LineKind.COMMENT, lastKind, pendingBlank,
                afterMemberBlock, afterTopLevelBlock);
        for (int idx = 1; idx < rawLines.length; idx++) {
            String trimmed = rawLines[idx].trim();
            if (trimmed.isEmpty()) {
                lines.add(prefix + " *");
            } else if (trimmed.startsWith("*")) {
                lines.add(prefix + " " + trimmed);
            } else {
                lines.add(prefix + " * " + trimmed);
            }
        }
    }

    private static boolean shouldKeepBraceInline(String rawBefore, int parenDepth, int bracketDepth) {
        if (parenDepth > 0 || bracketDepth > 0) {
            return true;
        }
        String before = rawBefore.trim();
        if (before.isEmpty()) {
            return true;
        }
        char lastChar = before.charAt(before.length() - 1);
        if (lastChar == '=' || lastChar == ',' || lastChar == ':' || lastChar == '[' || lastChar == '(') {
            return true;
        }
        if (before.endsWith("=>")) {
            return false;
        }
        if (lastChar == ')') {
            return before.matches("^(?:return|yield|throw)\\b.*");
        }
        if (BLOCK_KEYWORD_ONLY.matcher(before).matches() || CLASS_DECL_HEADER.matcher(before).matches()) {
            return false;
        }
        // Handle post-paren qualifiers/return types: `: number`, `const noexcept`, `throws Foo`, `: base(...)`
        int lastCloseParen = lastTopLevelParenClose(before);
        if (lastCloseParen >= 0) {
            String tail = before.substring(lastCloseParen + 1).trim();
            if (!hasTopLevelChar(tail, '=') && !hasTopLevelChar(tail, ',')) {
                return before.matches("^(?:return|yield|throw)\\b.*");
            }
        }
        return true;
    }

    private static int lastTopLevelParenClose(String s) {
        int depth = 0;
        int last = -1;
        char q = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (q != 0) {
                if (c == '\\') i++;
                else if (c == q) q = 0;
                continue;
            }
            if (c == '"' || c == '\'' || c == '`') {
                q = c;
            } else if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
                if (depth == 0) last = i;
            }
        }
        return last;
    }

    private static boolean hasTopLevelChar(String s, char target) {
        int paren = 0, angle = 0, brack = 0;
        char q = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (q != 0) {
                if (c == '\\') i++;
                else if (c == q) q = 0;
                continue;
            }
            if (c == '"' || c == '\'' || c == '`') q = c;
            else if (c == '(') paren++;
            else if (c == ')') paren = Math.max(0, paren - 1);
            else if (c == '[') brack++;
            else if (c == ']') brack = Math.max(0, brack - 1);
            else if (c == '<') angle++;
            else if (c == '>') angle = Math.max(0, angle - 1);
            else if (c == target && paren == 0 && brack == 0 && angle == 0) return true;
        }
        return false;
    }

    private static int readPreprocessorEnd(String s, int start) {
        int nl = s.indexOf('\n', start);
        int lineEnd = (nl < 0) ? s.length() : nl;
        String sub = s.substring(start, lineEnd);
        if (sub.startsWith("#include")) {
            int pos = start + "#include".length();
            while (pos < lineEnd && (s.charAt(pos) == ' ' || s.charAt(pos) == '\t')) pos++;
            if (pos < lineEnd && (s.charAt(pos) == '<' || s.charAt(pos) == '"')) {
                char closeChar = (s.charAt(pos) == '<') ? '>' : '"';
                int closePos = s.indexOf(closeChar, pos + 1);
                if (closePos >= 0 && closePos < lineEnd) {
                    return closePos + 1;
                }
            }
        }
        return lineEnd;
    }

    private static int readQuotedEnd(String s, int start, char quote) {
        int i = start + 1;
        int n = s.length();
        while (i < n) {
            char c = s.charAt(i);
            if (c == '\\' && i + 1 < n) {
                i += 2;
                continue;
            }
            if (c == quote) {
                return i + 1;
            }
            i++;
        }
        return n;
    }

    private static int skipHorizontalSpaces(String s, int idx) {
        while (idx < s.length() && (s.charAt(idx) == ' ' || s.charAt(idx) == '\t')) idx++;
        return idx;
    }

    private static boolean startsWithContinuationKeyword(String s, int idx) {
        for (String kw : new String[]{"else", "catch", "finally", "while"}) {
            if (s.startsWith(kw, idx)) {
                int after = idx + kw.length();
                if (after >= s.length() || !Character.isLetterOrDigit(s.charAt(after))) {
                    return true;
                }
            }
        }
        return false;
    }

    private static void trimTrailingSpaceBeforeClose(StringBuilder sb) {
        while (sb.length() > 0 && sb.charAt(sb.length() - 1) == ' ') {
            sb.setLength(sb.length() - 1);
        }
    }

    // =========================================================================
    // Python3 formatter
    // =========================================================================

    private static String formatPython(String raw) {
        String[] rawLines = raw.split("\n", -1);
        List<String> normalizedLeading = normalizePythonLeadingWhitespace(rawLines);
        List<String> expanded = new ArrayList<>();

        boolean inTripleDouble = false;
        boolean inTripleSingle = false;
        for (String line : normalizedLeading) {
            if (inTripleDouble || inTripleSingle) {
                expanded.add(stripTrailingSpaces(line));
                int[] nextState = updateTripleQuoteState(line, inTripleDouble, inTripleSingle);
                inTripleDouble = nextState[0] == 1;
                inTripleSingle = nextState[1] == 1;
                continue;
            }
            int[] nextState = updateTripleQuoteState(line, false, false);
            if (nextState[0] == 1 || nextState[1] == 1) {
                expanded.add(stripTrailingSpaces(line));
                inTripleDouble = nextState[0] == 1;
                inTripleSingle = nextState[1] == 1;
                continue;
            }
            String rtrimmed = stripTrailingSpaces(line);
            if (rtrimmed.isEmpty()) {
                if (!expanded.isEmpty() && !expanded.get(expanded.size() - 1).isEmpty()) {
                    expanded.add("");
                }
                continue;
            }
            int indentLen = countLeadingSpaces(rtrimmed);
            expandPythonLine(rtrimmed.substring(indentLen), indentLen, expanded);
        }

        // Second clean pass: spacing after top-level imports and between class methods
        List<String> result = new ArrayList<>(expanded.size() + 4);
        boolean prevWasTopImport = false;
        for (int i = 0; i < expanded.size(); i++) {
            String curLine = expanded.get(i);
            if (curLine.isEmpty()) {
                if (!result.isEmpty() && !result.get(result.size() - 1).isEmpty()) {
                    result.add("");
                }
                continue;
            }
            int indent = countLeadingSpaces(curLine);
            String trimmed = curLine.substring(indent);
            boolean isTopImport = (indent == 0) && PYTHON_IMPORT_LINE.matcher(trimmed).matches();
            if (prevWasTopImport && !isTopImport && !trimmed.startsWith("#")) {
                if (!result.isEmpty() && !result.get(result.size() - 1).isEmpty()) {
                    result.add("");
                }
            }
            if (indent == 4 && trimmed.startsWith("def ") && !result.isEmpty()) {
                String prevNonEmpty = result.get(result.size() - 1);
                if (!prevNonEmpty.isEmpty()
                        && !prevNonEmpty.trim().startsWith("@")
                        && !prevNonEmpty.trim().startsWith("class ")
                        && !prevNonEmpty.trim().startsWith("#")) {
                    result.add("");
                }
            }
            result.add(curLine);
            prevWasTopImport = isTopImport;
        }
        return String.join("\n", result);
    }

    private static List<String> normalizePythonLeadingWhitespace(String[] rawLines) {
        List<String> tabFixed = new ArrayList<>(rawLines.length);
        int gcd = 0;
        for (String line : rawLines) {
            int i = 0;
            StringBuilder lead = new StringBuilder();
            while (i < line.length() && (line.charAt(i) == ' ' || line.charAt(i) == '\t')) {
                lead.append(line.charAt(i) == '\t' ? INDENT : " ");
                i++;
            }
            String rest = line.substring(i);
            if (!rest.isBlank() && lead.length() > 0) {
                gcd = (gcd == 0) ? lead.length() : gcd(gcd, lead.length());
            }
            tabFixed.add(lead + rest);
        }
        if (gcd == 2) {
            List<String> rescaled = new ArrayList<>(tabFixed.size());
            for (String line : tabFixed) {
                int spaces = countLeadingSpaces(line);
                if (spaces > 0) {
                    rescaled.add(" ".repeat(spaces * 2) + line.substring(spaces));
                } else {
                    rescaled.add(line);
                }
            }
            return rescaled;
        }
        return tabFixed;
    }

    private static int gcd(int a, int b) {
        while (b != 0) {
            int t = a % b;
            a = b;
            b = t;
        }
        return a;
    }

    private static void expandPythonLine(String trimmed, int indentSpaces, List<String> out) {
        if (trimmed.isEmpty()) return;
        String pad = " ".repeat(Math.max(0, indentSpaces));

        // Split top-level ';' outside quotes/parens/comments
        int semi = findTopLevelCharOutsideComments(trimmed, ';');
        if (semi >= 0) {
            String left = trimmed.substring(0, semi).trim();
            String right = trimmed.substring(semi + 1).trim();
            if (!left.isEmpty()) expandPythonLine(left, indentSpaces, out);
            if (!right.isEmpty()) expandPythonLine(right, indentSpaces, out);
            return;
        }

        if (PYTHON_SUITE_HEAD.matcher(trimmed).matches()) {
            int colon = findTopLevelCharOutsideComments(trimmed, ':');
            if (colon >= 0) {
                String after = trimmed.substring(colon + 1).trim();
                if (!after.isEmpty() && !after.startsWith("#")) {
                    out.add(pad + trimmed.substring(0, colon + 1).trim());
                    expandPythonLine(after, indentSpaces + 4, out);
                    return;
                }
            }
        }
        out.add(pad + trimmed);
    }

    private static int findTopLevelCharOutsideComments(String s, char target) {
        int paren = 0, brack = 0, brace = 0;
        char q = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (q != 0) {
                if (c == '\\') i++;
                else if (c == q) q = 0;
                continue;
            }
            if (c == '#') return -1;
            if (c == '"' || c == '\'') {
                q = c;
            } else if (c == '(') paren++;
            else if (c == ')') paren = Math.max(0, paren - 1);
            else if (c == '[') brack++;
            else if (c == ']') brack = Math.max(0, brack - 1);
            else if (c == '{') brace++;
            else if (c == '}') brace = Math.max(0, brace - 1);
            else if (c == target && paren == 0 && brack == 0 && brace == 0) {
                return i;
            }
        }
        return -1;
    }

    private static int[] updateTripleQuoteState(String line, boolean inDouble, boolean inSingle) {
        int i = 0;
        while (i < line.length()) {
            if (!inDouble && !inSingle && line.charAt(i) == '#') break;
            if (!inSingle && line.startsWith("\"\"\"", i)) {
                inDouble = !inDouble;
                i += 3;
                continue;
            }
            if (!inDouble && line.startsWith("'''", i)) {
                inSingle = !inSingle;
                i += 3;
                continue;
            }
            if (line.charAt(i) == '\\') i++;
            i++;
        }
        return new int[]{inDouble ? 1 : 0, inSingle ? 1 : 0};
    }

    private static int countLeadingSpaces(String s) {
        int i = 0;
        while (i < s.length() && s.charAt(i) == ' ') i++;
        return i;
    }

    private static String stripTrailingSpaces(String s) {
        int end = s.length();
        while (end > 0 && (s.charAt(end - 1) == ' ' || s.charAt(end - 1) == '\t')) end--;
        return s.substring(0, end);
    }

    private static String stripTrailingNewlines(String s) {
        int start = 0;
        int end = s.length();
        while (start < end && s.charAt(start) == '\n') start++;
        while (end > start && (s.charAt(end - 1) == '\n' || s.charAt(end - 1) == ' ')) end--;
        return s.substring(start, end);
    }
}
