package com.leetcode.problem.service;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class CodeTemplateFormatterTest {

    @Test
    void formatsSingleLineJavaMethod() {
        String singleLine = "class Solution { public long solve(int[] a) { return 0L; } }";
        String expected = """
                class Solution {
                    public long solve(int[] a) {
                        return 0L;
                    }
                }""";
        assertEquals(expected, CodeTemplateFormatter.formatTemplate(singleLine, "Java"));
    }

    @Test
    void formatsCrampedSingleLineCppWithHeadersAndInlineReturn() {
        String raw = "#include <vector> #include <string> using namespace std; class Solution { public: vector<int> twoSum(vector<int>& nums, int target) { return {}; } };";
        String expected = """
                #include <vector>
                #include <string>

                using namespace std;

                class Solution {
                public:
                    vector<int> twoSum(vector<int>& nums, int target) {
                        return {};
                    }
                };""";
        assertEquals(expected, CodeTemplateFormatter.formatTemplate(raw, "C++"));
    }

    @Test
    void preservesForLoopAndStringsWithBracesAndSemicolons() {
        String raw = "public class Worker { public String build(int n) { String s = \"a;b{c}\"; for (int i = 0; i < n; i++) { s += i; } return s; } }";
        String formatted = CodeTemplateFormatter.formatTemplate(raw, "Java");
        assertTrue(formatted.contains("String s = \"a;b{c}\";"));
        assertTrue(formatted.contains("        for (int i = 0; i < n; i++) {"));
        assertFalse(formatted.contains("for (int i = 0;\n"));
        assertEquals(formatted, CodeTemplateFormatter.formatTemplate(formatted, "Java"));
    }

    @Test
    void unescapesDoubleEscapedJsonTemplatesOutsideQuotedStrings() {
        String doubleEscaped = "class Solution {\\n    public String echo() {\\n        return \"line1\\\\nline2\";\\n    }\\n}";
        String formatted = CodeTemplateFormatter.formatTemplate(doubleEscaped, "Java");
        String[] lines = formatted.split("\n");
        assertEquals(5, lines.length);
        assertEquals("class Solution {", lines[0]);
        assertEquals("    public String echo() {", lines[1]);
        assertTrue(lines[2].startsWith("        return \"line1"));
        assertEquals("}", lines[4]);
    }

    @Test
    void formatsSingleLineAndTwoSpacePythonPreservingTypeAnnotations() {
        String singleLine = "import threading; class TokenBucket: def __init__(self, cap: int): self.cap = cap def allow(self, tokens: int) -> bool: return False";
        // Split methods by newline/semicolon
        String singleMethod = "import threading; class Solution: def minMaxPair(self, nums: List[int], k: int) -> int: return 0";
        String formatted = CodeTemplateFormatter.formatTemplate(singleMethod, "Python3");
        String expected = """
                import threading

                class Solution:
                    def minMaxPair(self, nums: List[int], k: int) -> int:
                        return 0""";
        assertEquals(expected, formatted);

        String twoSpace = "class Cache:\n  def __init__(self):\n    pass\n  def get(self, k: str) -> int:\n    return 0";
        String expectedFour = """
                class Cache:
                    def __init__(self):
                        pass

                    def get(self, k: str) -> int:
                        return 0""";
        assertEquals(expectedFour, CodeTemplateFormatter.formatTemplate(twoSpace, "Python3"));
        assertNotNull(CodeTemplateFormatter.formatTemplate(singleLine, "Python3"));
    }

    @Test
    void preservesMultiLineEnumsAndJsDocIdempotently() {
        String jsDoc = """
                /**
                 * @param {number[]} nums
                 * @return {number}
                 */
                var maxPair = function(nums) {
                    // Write your solution here
                    return 0;
                };""";
        assertEquals(jsDoc, CodeTemplateFormatter.formatTemplate(jsDoc, "JavaScript"));

        String tsObj = """
                const LockMode = {
                    SHARED: 'SHARED',
                    EXCLUSIVE: 'EXCLUSIVE'
                };""";
        assertEquals(tsObj, CodeTemplateFormatter.formatTemplate(tsObj, "TypeScript"));
    }

    @Test
    void ensureAllStarterTemplatesBuildsAllFiveLanguagesWithoutLiteralNBug() {
        Map<String, String> templates = new LinkedHashMap<>();
        templates.put("Java", "class Solution { public long minMaxBalance(int[] nums, int target) { } }");

        AiProblemGeneratorService.ensureAllStarterTemplates(templates);

        for (String lang : new String[]{"Java", "Python3", "C++", "TypeScript", "JavaScript"}) {
            String tmpl = templates.get(lang);
            assertNotNull(tmpl, "Missing template for " + lang);
            assertFalse(tmpl.isBlank(), "Blank template for " + lang);
            assertFalse(tmpl.contains("{n "), "Found literal {n regex bug in " + lang + ": " + tmpl);
            assertTrue(tmpl.contains("\n"), "Expected multi-line template for " + lang + ": " + tmpl);
            assertTrue(tmpl.contains("minMaxBalance"), "Expected method name preserved in " + lang);
        }
        assertTrue(templates.get("Java").contains("return 0L;"));
        assertTrue(templates.get("C++").contains("public:\n    long long minMaxBalance"));
        assertTrue(templates.get("Python3").contains("def minMaxBalance(self, nums: List[int], target: int) -> int:"));
        assertTrue(templates.get("JavaScript").contains("@param {number[]} nums"));
    }

    @Test
    void ensureAllStarterTemplatesBuildsDesignClassesForAllFiveLanguages() {
        Map<String, String> templates = new LinkedHashMap<>();
        templates.put("Java", "public class BoundedQueue { public BoundedQueue(int capacity) {} public boolean enqueue(int item) { return false; } }");

        AiProblemGeneratorService.ensureAllStarterTemplates(templates);

        for (String lang : new String[]{"Java", "Python3", "C++", "TypeScript", "JavaScript"}) {
            String tmpl = templates.get(lang);
            assertNotNull(tmpl, "Missing design template for " + lang);
            assertTrue(tmpl.contains("BoundedQueue"), "Expected BoundedQueue in " + lang);
            assertTrue(tmpl.contains("\n"), "Expected multi-line design template in " + lang);
        }
    }
}
