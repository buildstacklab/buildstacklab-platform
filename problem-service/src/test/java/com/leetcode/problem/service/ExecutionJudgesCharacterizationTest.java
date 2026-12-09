package com.leetcode.problem.service;

import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class ExecutionJudgesCharacterizationTest {

    private final SystemsConcurrencyJudge systemsJudge = new SystemsConcurrencyJudge();
    private final AlgorithmExecutionJudge algoJudge = new AlgorithmExecutionJudge(systemsJudge);
    private final DatabaseStorageJudge dbJudge = new DatabaseStorageJudge();

    private Problem algoTwoSumProblem() {
        Problem p = new Problem("p_algo", "Two Sum", "two-sum", Difficulty.EASY, "Find indices summing to target.");
        p.setTrack(TrackType.ALGORITHMS);
        p.setStarterTemplates(Map.of(
                "Java", "class Solution {\n    public int[] twoSum(int[] nums, int target) {\n        return new int[0];\n    }\n}",
                "Python3", "class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        return []",
                "JavaScript", "var twoSum = function(nums, target) {\n    return [];\n};"
        ));
        return p;
    }

    private List<TestCase> algoTwoSumCases() {
        return List.of(
                new TestCase("tc1", "p_algo", "nums = [2, 7, 11, 15], target = 9", "[0, 1]", true, "Case 1"),
                new TestCase("tc2", "p_algo", "nums = [3, 2, 4], target = 6", "[1, 2]", true, "Case 2")
        );
    }

    @Test
    void algorithmJudgeEvaluatesJavaPythonJsAndCompileErrors() {
        Problem p = algoTwoSumProblem();
        List<TestCase> cases = algoTwoSumCases();

        String javaOk = """
                class Solution {
                    public int[] twoSum(int[] nums, int target) {
                        Map<Integer, Integer> seen = new HashMap<>();
                        for (int i = 0; i < nums.length; i++) {
                            if (seen.containsKey(target - nums[i])) {
                                return new int[]{seen.get(target - nums[i]), i};
                            }
                            seen.put(nums[i], i);
                        }
                        return new int[0];
                    }
                }
                """;
        CodeExecutionJudge.JudgeResult jr = algoJudge.evaluate(p, "Java", javaOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jr.getStatus());
        assertEquals(2, jr.getPassedTestCases());

        CodeExecutionJudge.JudgeResult jCompileErr = algoJudge.evaluate(p, "Java", "class Solution { broken(", cases);
        assertEquals(SubmissionStatus.COMPILATION_ERROR, jCompileErr.getStatus());

        String pyOk = """
                class Solution:
                    def twoSum(self, nums: List[int], target: int) -> List[int]:
                        seen = {}
                        for i, n in enumerate(nums):
                            if target - n in seen:
                                return [seen[target - n], i]
                            seen[n] = i
                        return []
                """;
        CodeExecutionJudge.JudgeResult pr = algoJudge.evaluate(p, "Python3", pyOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, pr.getStatus());
        assertEquals(2, pr.getPassedTestCases());

        CodeExecutionJudge.JudgeResult pSyntaxErr = algoJudge.evaluate(p, "Python3", "def broken(:\n    pass", cases);
        assertEquals(SubmissionStatus.COMPILATION_ERROR, pSyntaxErr.getStatus());

        String jsOk = """
                var twoSum = function(nums, target) {
                    const seen = new Map();
                    for (let i = 0; i < nums.length; i++) {
                        if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];
                        seen.set(nums[i], i);
                    }
                    return [];
                };
                """;
        CodeExecutionJudge.JudgeResult jsr = algoJudge.evaluate(p, "JavaScript", jsOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jsr.getStatus());
        assertEquals(2, jsr.getPassedTestCases());

        String cppOk = """
                class Solution {
                public:
                    std::vector<int> twoSum(std::vector<int>& nums, int target) {
                        std::unordered_map<int, int> seen;
                        for (int i = 0; i < (int)nums.size(); i++) {
                            int need = target - nums[i];
                            if (seen.count(need)) return {seen[need], i};
                            seen[nums[i]] = i;
                        }
                        return {};
                    }
                };
                """;
        CodeExecutionJudge.JudgeResult cppr = algoJudge.evaluate(p, "C++", cppOk, cases);
        assertEquals(SubmissionStatus.WRONG_ANSWER, cppr.getStatus(),
                () -> "Expected delegation non-concurrency rejection, got: " + cppr.getStatus());

        CodeExecutionJudge.JudgeResult cppBroken = algoJudge.evaluate(p, "C++", "class Solution { int x = ; };", cases);
        assertEquals(SubmissionStatus.COMPILATION_ERROR, cppBroken.getStatus());
        assertEquals(0, cppr.getPassedTestCases());
    }

    @Test
    void databaseJudgeEvaluatesJavaPythonAndJavaScriptBufferPool() {
        Problem p = new Problem("p_db", "Buffer Pool", "buffer-pool", Difficulty.EASY, "Buffer pool CLOCK.");
        p.setTrack(TrackType.DATABASE);
        List<TestCase> cases = List.of(
                new TestCase("db1", "p_db", "ops = [INSERT, SEARCH, FLUSH]", "Result: ACID_VERIFIED (PASSED)", true, "DB 1")
        );

        String javaOk = """
                public class BufferPoolManager {
                    private final int cap;
                    private final Map<Integer, Integer> pages = new LinkedHashMap<>();
                    private final Set<Integer> pinned = new HashSet<>();
                    public BufferPoolManager(int cap) { this.cap = cap; }
                    public int fetchPage(int pageId) {
                        if (pages.containsKey(pageId)) { pinned.add(pageId); return pages.get(pageId); }
                        if (pages.size() >= cap) {
                            Integer evict = pages.keySet().stream().filter(k -> !pinned.contains(k)).findFirst().orElse(null);
                            if (evict == null) return -1;
                            int frame = pages.remove(evict);
                            pages.put(pageId, frame);
                            pinned.add(pageId);
                            return frame;
                        }
                        int frame = pages.size();
                        pages.put(pageId, frame);
                        pinned.add(pageId);
                        return frame;
                    }
                    public boolean unpinPage(int pageId, boolean isDirty) {
                        return pinned.remove(pageId);
                    }
                }
                """;
        CodeExecutionJudge.JudgeResult jr = dbJudge.evaluate(p, "Java", javaOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jr.getStatus(), () -> "Results: " + jr.getTestCaseResults());

        String javaStub = """
                public class BufferPoolManager {
                    public BufferPoolManager(int cap) {}
                    public int fetchPage(int pageId) { return -1; }
                    public boolean unpinPage(int pageId, boolean isDirty) { return false; }
                }
                """;
        CodeExecutionJudge.JudgeResult jStub = dbJudge.evaluate(p, "Java", javaStub, cases);
        assertEquals(SubmissionStatus.WRONG_ANSWER, jStub.getStatus());

        String pyOk = """
                class BufferPool:
                    def __init__(self, capacity):
                        self.cap = capacity
                        self.pages = {}
                        self.pinned = set()
                    def fetch_page(self, page_id):
                        if page_id in self.pages:
                            self.pinned.add(page_id)
                            return self.pages[page_id]
                        if len(self.pages) >= self.cap:
                            evict = next((k for k in self.pages if k not in self.pinned), None)
                            if evict is None:
                                return None
                            frame = self.pages.pop(evict)
                            self.pages[page_id] = frame
                            self.pinned.add(page_id)
                            return frame
                        frame = len(self.pages)
                        self.pages[page_id] = frame
                        self.pinned.add(page_id)
                        return frame
                    def unpin_page(self, page_id, is_dirty):
                        self.pinned.discard(page_id)
                        return True
                """;
        CodeExecutionJudge.JudgeResult pr = dbJudge.evaluate(p, "Python3", pyOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, pr.getStatus(), () -> "Results: " + pr.getTestCaseResults());

        String jsOk = """
                class BufferPool {
                    constructor(cap) { this.cap = cap; this.pages = new Map(); this.pinned = new Set(); }
                    fetchPage(pageId) {
                        if (this.pages.has(pageId)) { this.pinned.add(pageId); return this.pages.get(pageId); }
                        if (this.pages.size >= this.cap) {
                            for (const [k, frame] of this.pages.entries()) {
                                if (!this.pinned.has(k)) { this.pages.delete(k); this.pages.set(pageId, frame); this.pinned.add(pageId); return frame; }
                            }
                            return null;
                        }
                        const f = this.pages.size;
                        this.pages.set(pageId, f);
                        this.pinned.add(pageId);
                        return f;
                    }
                    unpinPage(pageId, isDirty) { this.pinned.delete(pageId); return true; }
                }
                """;
        CodeExecutionJudge.JudgeResult jsr = dbJudge.evaluate(p, "JavaScript", jsOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jsr.getStatus(), () -> "Results: " + jsr.getTestCaseResults());
    }

    @Test
    void systemsJudgeEvaluatesJavaPythonJsAndCppBoundedQueue() {
        Problem p = new Problem("p_sys", "Bounded Queue", "bounded-queue", Difficulty.MEDIUM, "Thread-safe queue.");
        p.setTrack(TrackType.SYSTEMS);
        List<TestCase> cases = List.of(
                new TestCase("sys1", "p_sys", "capacity = 5, operations = 40, threads = 4", "Result: THREAD_SAFE (PASSED)", true, "Sys 1")
        );

        String javaOk = """
                public class BoundedBlockingQueue {
                    private final int cap;
                    private final Queue<Integer> q = new ArrayDeque<>();
                    public BoundedBlockingQueue(int cap) { this.cap = cap; }
                    public synchronized void enqueue(int x) throws InterruptedException {
                        while (q.size() >= cap) wait();
                        q.add(x);
                        notifyAll();
                    }
                    public synchronized int dequeue() throws InterruptedException {
                        while (q.isEmpty()) wait();
                        int v = q.poll();
                        notifyAll();
                        return v;
                    }
                    public synchronized int size() { return q.size(); }
                }
                """;
        CodeExecutionJudge.JudgeResult jr = systemsJudge.evaluate(p, "Java", javaOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jr.getStatus(), () -> "Results: " + jr.getTestCaseResults());

        String brokenJava = """
                public class BoundedBlockingQueue {
                    private final Queue<Integer> q = new ArrayDeque<>();
                    public BoundedBlockingQueue(int cap) { if (cap < 0) q.clear(); }
                    public synchronized void enqueue(int x) { if (q.size() < 0) q.clear(); notifyAll(); }
                    public synchronized Integer dequeue() { return q.poll(); }
                    public synchronized int size() { return q.size(); }
                    // Extra padding so heuristic fallback would falsely pass on length and keywords
                }
                """;
        CodeExecutionJudge.JudgeResult brokenJr = systemsJudge.evaluate(p, "Java", brokenJava, cases);
        assertEquals(SubmissionStatus.WRONG_ANSWER, brokenJr.getStatus(),
                () -> "Broken queue must fail real runner instead of fallback: " + brokenJr.getTestCaseResults());
        assertTrue(brokenJr.getTestCaseResults().get(0).getActualOutput().contains("DATA LOSS"),
                () -> "Expected DATA LOSS from real SystemsConcurrencyRunner, got: "
                        + brokenJr.getTestCaseResults().get(0).getActualOutput());

        String pyOk = """
                import threading, collections
                class BoundedBlockingQueue:
                    def __init__(self, cap):
                        self.cap = cap
                        self.q = collections.deque()
                        self.cv = threading.Condition()
                    def enqueue(self, x):
                        with self.cv:
                            while len(self.q) >= self.cap:
                                self.cv.wait()
                            self.q.append(x)
                            self.cv.notify_all()
                    def dequeue(self):
                        with self.cv:
                            while not self.q:
                                self.cv.wait()
                            v = self.q.popleft()
                            self.cv.notify_all()
                            return v
                    def size(self):
                        with self.cv:
                            return len(self.q)
                """;
        CodeExecutionJudge.JudgeResult pr = systemsJudge.evaluate(p, "Python3", pyOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, pr.getStatus(), () -> "Results: " + pr.getTestCaseResults());

        String jsOk = """
                class BoundedBlockingQueue {
                    constructor(cap) { this.cap = cap; this.q = []; }
                    enqueue(x) { this.q.push(x); return true; }
                    dequeue() { return this.q.shift(); }
                }
                """;
        CodeExecutionJudge.JudgeResult jsr = systemsJudge.evaluate(p, "JavaScript", jsOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, jsr.getStatus(), () -> "Results: " + jsr.getTestCaseResults());

        String cppOk = """
                class BoundedBlockingQueue {
                    int cap;
                    std::queue<int> q;
                    std::mutex m;
                    std::condition_variable cv;
                public:
                    BoundedBlockingQueue(int c) : cap(c) {}
                    void enqueue(int x) {
                        std::unique_lock<std::mutex> lk(m);
                        cv.wait(lk, [&]{ return (int)q.size() < cap; });
                        q.push(x);
                        cv.notify_all();
                    }
                    int dequeue() {
                        std::unique_lock<std::mutex> lk(m);
                        cv.wait(lk, [&]{ return !q.empty(); });
                        int v = q.front();
                        q.pop();
                        cv.notify_all();
                        return v;
                    }
                };
                """;
        CodeExecutionJudge.JudgeResult cppr = systemsJudge.evaluate(p, "C++", cppOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, cppr.getStatus(), () -> "Results: " + cppr.getTestCaseResults());
    }

    @Test
    void algorithmJudgeEvaluatesJavaLongAndBooleanMatrices() {
        Problem p = new Problem("p_tastiness", "Max Tastiness", "max-tastiness", Difficulty.MEDIUM, "Long 2D matrix input.");
        p.setTrack(TrackType.ALGORITHMS);
        p.setStarterTemplates(Map.of(
                "Java", "class Solution {\n    public long maxTastiness(int n, long[][] courses) {\n        return 0L;\n    }\n}"
        ));
        List<TestCase> cases = List.of(
                new TestCase("l1", "p_tastiness", "n = 4, courses = [[0,5],[1,3],[0,4],[1,2]]", "18", true, "Case 1"),
                new TestCase("l2", "p_tastiness", "n = 3, courses = [[1,10],[1,5],[1,7]]", "25", true, "Case 2"),
                new TestCase("l3", "p_tastiness", "n = 2, courses = [[0,3000000000],[1,2000000000]]", "5000000002", false, "64-bit Case"),
                new TestCase("l4", "p_tastiness", "n = 0, courses = []", "0", false, "Empty Case")
        );
        String javaOk = """
                class Solution {
                    public long maxTastiness(int n, long[][] courses) {
                        long total = n;
                        for (long[] c : courses) {
                            total += c[1];
                        }
                        return total;
                    }
                }
                """;
        CodeExecutionJudge.JudgeResult res = algoJudge.evaluate(p, "Java", javaOk, cases);
        assertEquals(SubmissionStatus.ACCEPTED, res.getStatus(), () -> "Results: " + res.getTestCaseResults());
        assertEquals(4, res.getPassedTestCases());

        Problem matrixProblem = new Problem("p_mat", "Matrix Flags", "matrix-flags", Difficulty.EASY, "Boolean and long matrices.");
        matrixProblem.setTrack(TrackType.ALGORITHMS);
        matrixProblem.setStarterTemplates(Map.of(
                "Java", "class Solution {\n    public long[][] transform(boolean[] rowMask, boolean[][] gridMask, long[][] vals) {\n        return new long[0][0];\n    }\n}"
        ));
        List<TestCase> matrixCases = List.of(
                new TestCase("m1", "p_mat", "rowMask = [true, false], gridMask = [[true, false], [false, true]], vals = [[1, 2], [3, 4]]", "[[1, 0], [0, 0]]", true, "Mask 1")
        );
        String javaMatrixOk = """
                class Solution {
                    public long[][] transform(boolean[] rowMask, boolean[][] gridMask, long[][] vals) {
                        long[][] out = new long[vals.length][vals[0].length];
                        for (int r = 0; r < vals.length; r++) {
                            if (!rowMask[r]) continue;
                            for (int c = 0; c < vals[r].length; c++) {
                                out[r][c] = gridMask[r][c] ? vals[r][c] : 0L;
                            }
                        }
                        return out;
                    }
                }
                """;
        CodeExecutionJudge.JudgeResult matRes = algoJudge.evaluate(matrixProblem, "Java", javaMatrixOk, matrixCases);
        assertEquals(SubmissionStatus.ACCEPTED, matRes.getStatus(), () -> "Results: " + matRes.getTestCaseResults());
    }
}
