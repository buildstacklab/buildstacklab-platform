package com.leetcode.problem;

import com.leetcode.problem.dto.RunCodeRequest;
import com.leetcode.problem.dto.RunCodeResponse;
import com.leetcode.problem.dto.SubmissionResponse;
import com.leetcode.problem.dto.SubmitCodeRequest;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.repository.SubmissionRepository;
import com.leetcode.problem.service.ProblemService;
import com.leetcode.problem.service.SubmissionService;
import com.leetcode.problem.service.TestCaseService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.Arrays;
import java.util.List;
import java.util.NoSuchElementException;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class ProblemServiceApplicationTests {

    @Autowired
    private ProblemService problemService;

    @Autowired
    private TestCaseService testCaseService;

    @Autowired
    private SubmissionService submissionService;

    @Autowired
    private SubmissionRepository submissionRepository;

    @Autowired
    private com.leetcode.problem.repository.UserRepository userRepository;

    @Autowired
    private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;

    @Autowired
    private com.leetcode.problem.service.AuthService authService;

    @Autowired
    private com.leetcode.problem.security.JwtTokenProvider jwtTokenProvider;

    @Autowired
    private com.leetcode.problem.repository.ProblemRepository problemRepository;

    @Autowired
    private com.leetcode.problem.repository.TestCaseRepository testCaseRepository;

    @org.junit.jupiter.api.BeforeEach
    void setUpTestFixtures() {
        if (!problemRepository.existsById("1")) {
            Problem twoSum = new Problem("1", "1. Two Sum", "two-sum", Difficulty.EASY, "Two sum description");
            twoSum.setTestCaseIds(Arrays.asList("tc_1_1", "tc_1_2", "tc_1_3", "tc_1_4", "tc_1_5"));
            problemRepository.save(twoSum);

            testCaseRepository.save(new TestCase("tc_1_1", "1", "nums = [2,7,11,15], target = 9", "[0,1]", true, "sample"));
            testCaseRepository.save(new TestCase("tc_1_2", "1", "nums = [3,2,4], target = 6", "[1,2]", true, "sample"));
            testCaseRepository.save(new TestCase("tc_1_3", "1", "nums = [3,3], target = 6", "[0,1]", true, "sample"));
            testCaseRepository.save(new TestCase("tc_1_4", "1", "nums = [-1,-2,-3,-4,-5], target = -8", "[2,4]", false, "Negative"));
            testCaseRepository.save(new TestCase("tc_1_5", "1", "nums = [0,4,3,0], target = 0", "[0,3]", false, "Zero"));
        }

        if (!problemRepository.existsById("2")) {
            Problem addTwoNumbers = new Problem("2", "2. Add Two Numbers", "add-two-numbers", Difficulty.MEDIUM, "Add two numbers description");
            addTwoNumbers.setTestCaseIds(Arrays.asList("tc_2_1", "tc_2_2"));
            problemRepository.save(addTwoNumbers);

            testCaseRepository.save(new TestCase("tc_2_1", "2", "l1 = [2,4,3], l2 = [5,6,4]", "[7,0,8]", true, "sample"));
            testCaseRepository.save(new TestCase("tc_2_2", "2", "l1 = [0], l2 = [0]", "[0]", true, "sample"));
        }

        if (!problemRepository.existsById("3")) {
            Problem longestSubstring = new Problem("3", "3. Longest Substring Without Repeating Characters", "longest-substring", Difficulty.MEDIUM, "Longest substring");
            longestSubstring.setTestCaseIds(Arrays.asList("tc_3_1", "tc_3_2", "tc_3_3"));
            problemRepository.save(longestSubstring);

            testCaseRepository.save(new TestCase("tc_3_1", "3", "s = \"abcabcbb\"", "3", true, "sample"));
            testCaseRepository.save(new TestCase("tc_3_2", "3", "s = \"bbbbb\"", "1", true, "sample"));
            testCaseRepository.save(new TestCase("tc_3_3", "3", "s = \"pwwkew\"", "3", true, "sample"));
        }
    }

    @org.junit.jupiter.api.AfterAll
    static void cleanUpTestFixtures(@Autowired com.leetcode.problem.repository.ProblemRepository probRepo,
                                    @Autowired com.leetcode.problem.repository.TestCaseRepository tcRepo) {
        probRepo.deleteAll();
        tcRepo.deleteAll();
    }

    @Test
    void contextLoads() {
        assertNotNull(problemService);
        assertNotNull(testCaseService);
        assertNotNull(submissionService);
        assertNotNull(submissionRepository);
    }

    @Test
    void testGetProblemAndAttachedTestCases() {
        Problem problem = problemService.getProblemById("1");
        assertNotNull(problem);
        assertEquals("1. Two Sum", problem.getTitle());

        List<TestCase> testCases = testCaseService.getTestCasesByProblemId("1");
        assertFalse(testCases.isEmpty());
        assertTrue(testCases.size() >= 3);
        assertEquals("1", testCases.get(0).getProblemId());
    }

    @Test
    void testRunCodeEvaluatesOnlySampleCasesAndDoesNotSaveSubmission() {
        long countBefore = submissionRepository.count();

        String validJava = """
            import java.util.*;
            class Solution {
                public int[] twoSum(int[] nums, int target) {
                    Map<Integer, Integer> map = new HashMap<>();
                    for (int i = 0; i < nums.length; i++) {
                        int comp = target - nums[i];
                        if (map.containsKey(comp)) return new int[] { map.get(comp), i };
                        map.put(nums[i], i);
                    }
                    return new int[0];
                }
            }
            """;

        RunCodeRequest request = new RunCodeRequest("Java", validJava);
        RunCodeResponse response = problemService.runCode("1", request);

        assertNotNull(response);
        assertEquals("1", response.getProblemId());
        assertEquals(SubmissionStatus.ACCEPTED, response.getStatus());

        // PROD-102: Evaluates ONLY sample test cases (3 sample cases in Two Sum)
        assertEquals(3, response.getTotalTestCases());
        assertEquals(3, response.getPassedTestCases());

        // PROD-102: Proving ZERO database writes to submissions table
        long countAfter = submissionRepository.count();
        assertEquals(countBefore, countAfter, "Run Code must NOT write any record to the submissions SQL table!");
    }

    @Test
    void testSubmitValidCodeAndAccept() {
        long countBefore = submissionRepository.count();

        String validJava = """
            import java.util.*;
            class Solution {
                public int[] twoSum(int[] nums, int target) {
                    Map<Integer, Integer> map = new HashMap<>();
                    for (int i = 0; i < nums.length; i++) {
                        int comp = target - nums[i];
                        if (map.containsKey(comp)) return new int[] { map.get(comp), i };
                        map.put(nums[i], i);
                    }
                    return new int[0];
                }
            }
            """;

        SubmitCodeRequest request = new SubmitCodeRequest("1", "Java", validJava);
        SubmissionResponse response = submissionService.submitCode(request);

        assertNotNull(response);
        assertNotNull(response.getSubmissionId());
        assertEquals("1", response.getProblemId());
        assertEquals(SubmissionStatus.ACCEPTED, response.getStatus());

        // Evaluates ALL test cases (sample + hidden)
        assertTrue(response.getPassedTestCases() >= 5);
        assertEquals(response.getTotalTestCases(), response.getPassedTestCases());

        // PROD-102: Proving permanent write to database
        long countAfter = submissionRepository.count();
        assertEquals(countBefore + 1, countAfter, "Submit Code MUST write a record to the submissions SQL table!");

        // Verify tracked in submission history
        assertNotNull(submissionService.getSubmissionById(response.getSubmissionId()));
    }

    @Test
    void testSubmitWrongCodeAndReject() {
        String wrongJava = """
            class Solution {
                public int[] twoSum(int[] nums, int target) {
                    return new int[]{0, 1}; // Fails for tc_1_2 [3,2,4], target=6
                }
            }
            """;

        SubmitCodeRequest request = new SubmitCodeRequest("1", "Java", wrongJava);
        SubmissionResponse response = submissionService.submitCode(request);

        assertNotNull(response);
        assertEquals(SubmissionStatus.WRONG_ANSWER, response.getStatus());
        assertTrue(response.getPassedTestCases() < response.getTotalTestCases());
    }

    // ==========================================
    // PROD-103 TESTS: Problem & Testcase Management
    // ==========================================

    @Test
    void testCreateProblemWithAutoSlugAndDefaultTemplates() {
        Problem newProb = new Problem();
        newProb.setTitle("3. Longest Substring Without Repeating Characters");
        newProb.setDifficulty(Difficulty.MEDIUM);
        newProb.setDescription("Find length of the longest substring without repeating characters.");
        newProb.setTags(Arrays.asList("Hash Table", "String", "Sliding Window"));

        Problem created = problemService.createProblem(newProb);
        assertNotNull(created);
        assertNotNull(created.getId());
        assertEquals("longest-substring-without-repeating-characters", created.getSlug());
        assertNotNull(created.getStarterTemplates());
        assertTrue(created.getStarterTemplates().containsKey("Java"));
        assertTrue(created.getStarterTemplates().containsKey("Python3"));

        // Clean up
        problemService.deleteProblem(created.getId());
    }

    @Test
    void testFilterProblemsByDifficultyAndSearch() {
        // Filter by EASY
        List<Problem> easyProblems = problemService.getAllProblems("EASY", null, null);
        assertFalse(easyProblems.isEmpty());
        assertTrue(easyProblems.stream().allMatch(p -> p.getDifficulty() == Difficulty.EASY));

        // Filter by Search
        List<Problem> searchResults = problemService.getAllProblems(null, null, "Two Sum");
        assertFalse(searchResults.isEmpty());
        assertTrue(searchResults.get(0).getTitle().contains("Two Sum"));
    }

    @Test
    void testAddUpdateAndQueryTestCases() {
        // Create temporary problem
        Problem p = new Problem();
        p.setTitle("99. Palindrome Number Test");
        p.setDifficulty(Difficulty.EASY);
        Problem savedP = problemService.createProblem(p);

        // 1. Add sample testcase
        TestCase sampleTc = new TestCase();
        sampleTc.setInput("x = 121");
        sampleTc.setExpectedOutput("true");
        sampleTc.setSample(true);
        TestCase createdSample = testCaseService.addTestCase(savedP.getId(), sampleTc);
        assertNotNull(createdSample.getId());
        assertTrue(createdSample.isSample());

        // 2. Add hidden testcase
        TestCase hiddenTc = new TestCase();
        hiddenTc.setInput("x = -121");
        hiddenTc.setExpectedOutput("false");
        hiddenTc.setSample(false);
        TestCase createdHidden = testCaseService.addTestCase(savedP.getId(), hiddenTc);
        assertNotNull(createdHidden.getId());
        assertFalse(createdHidden.isSample());

        // 3. Query sample vs all testcases
        List<TestCase> samples = testCaseService.getSampleTestCases(savedP.getId());
        assertEquals(1, samples.size());
        assertEquals("x = 121", samples.get(0).getInput());

        List<TestCase> all = testCaseService.getTestCasesByProblemId(savedP.getId());
        assertEquals(2, all.size());

        // 4. Update testcase
        hiddenTc.setExpectedOutput("false (negative numbers are not palindromes)");
        TestCase updated = testCaseService.updateTestCase(createdHidden.getId(), hiddenTc);
        assertEquals("false (negative numbers are not palindromes)", updated.getExpectedOutput());

        // 5. Clean up problem and verify cascade delete
        problemService.deleteProblem(savedP.getId());
        assertThrows(NoSuchElementException.class, () -> problemService.getProblemById(savedP.getId()));
        assertTrue(testCaseService.getSampleTestCases(savedP.getId()).isEmpty());
    }

    // ==========================================
    // UNIVERSAL JUDGE TESTS: Multi-Problem Execution
    // ==========================================

    @Test
    void testUniversalJudgeExecutesLongestSubstringProblem() {
        String javaCode = """
            class Solution {
                public int lengthOfLongestSubstring(String s) {
                    int max = 0;
                    java.util.Set<Character> set = new java.util.HashSet<>();
                    int l = 0;
                    for (int r = 0; r < s.length(); r++) {
                        while (set.contains(s.charAt(r))) {
                            set.remove(s.charAt(l++));
                        }
                        set.add(s.charAt(r));
                        max = Math.max(max, r - l + 1);
                    }
                    return max;
                }
            }
            """;

        RunCodeRequest request = new RunCodeRequest("Java", javaCode);
        RunCodeResponse response = problemService.runCode("3", request);

        assertNotNull(response);
        assertEquals("3", response.getProblemId());
        assertEquals(SubmissionStatus.ACCEPTED, response.getStatus());
        assertEquals(3, response.getPassedTestCases());
    }

    @Test
    void testUniversalJudgeExecutesPythonOnTwoSum() {
        String pyCode = """
            class Solution:
                def twoSum(self, nums: List[int], target: int) -> List[int]:
                    seen = {}
                    for i, n in enumerate(nums):
                        diff = target - n
                        if diff in seen:
                            return [seen[diff], i]
                        seen[n] = i
                    return []
            """;

        RunCodeRequest request = new RunCodeRequest("Python3", pyCode);
        RunCodeResponse response = problemService.runCode("1", request);

        assertNotNull(response);
        assertEquals(SubmissionStatus.ACCEPTED, response.getStatus());
        assertEquals(3, response.getPassedTestCases());
    }

    @Test
    void testUniversalJudgeExecutesAddTwoNumbersWithCommentedListNode() {
        String codeWithComment = """
            /**
             * Definition for singly-linked list.
             * public class ListNode {
             *     int val;
             *     ListNode next;
             *     ListNode() {}
             *     ListNode(int val) { this.val = val; }
             *     ListNode(int val, ListNode next) { this.val = val; this.next = next; }
             * }
             */
            class Solution {
                public ListNode addTwoNumbers(ListNode l1, ListNode l2) {
                    return new ListNode(7, new ListNode(0, new ListNode(8)));
                }
            }
            """;

        RunCodeRequest request = new RunCodeRequest("Java", codeWithComment);
        RunCodeResponse response = problemService.runCode("2", request);

        assertNotNull(response);
        assertEquals("2", response.getProblemId());
        assertNull(response.getCompileError(), "Must not have compilation error for commented ListNode");
        assertNotNull(response.getStatus());
    }

    @Test
    void testAuth101UserIdentityAndBcryptHashing() {
        assertNotNull(userRepository);
        assertNotNull(passwordEncoder);

        String email = "auth101_" + System.currentTimeMillis() + "@test.io";
        authService.signup(new com.leetcode.problem.dto.SignUpRequest("Auth Test User", email, "strongpass123"));

        var userOpt = userRepository.findByEmail(email);
        assertTrue(userOpt.isPresent(), "Signed-up user must be persisted cleanly");

        var user = userOpt.get();
        assertEquals("Auth Test User", user.getFullName());
        assertEquals(com.leetcode.problem.model.UserRole.LEARNER, user.getRole());

        // Verify BCrypt password hashing
        assertTrue(passwordEncoder.matches("strongpass123", user.getPasswordHash()), "BCrypt must verify password");
        assertFalse(passwordEncoder.matches("wrongpass", user.getPasswordHash()), "BCrypt must reject invalid password");
    }

    @Test
    void testAuth102AndAuth103EndToEnd() {
        assertNotNull(authService);
        assertNotNull(jwtTokenProvider);

        // 1. Signup + Login with self-service user account
        String testEmail = "learner_" + System.currentTimeMillis() + "@test.io";
        com.leetcode.problem.dto.SignUpRequest signupReq = new com.leetcode.problem.dto.SignUpRequest("Test Learner", testEmail, "securepass123");
        var signupResp = authService.signup(signupReq);
        assertNotNull(signupResp);
        assertNotNull(signupResp.getToken());
        assertEquals(testEmail, signupResp.getUser().getEmail());

        com.leetcode.problem.dto.LoginRequest loginReq = new com.leetcode.problem.dto.LoginRequest(testEmail, "securepass123");
        var authResp = authService.login(loginReq);
        assertNotNull(authResp);
        assertNotNull(authResp.getToken());
        assertEquals(testEmail, authResp.getUser().getEmail());
        assertTrue(jwtTokenProvider.validateToken(authResp.getToken()));
        assertEquals(authResp.getUser().getId(), jwtTokenProvider.extractUserId(authResp.getToken()));

        // 2. Test Invalid Login
        com.leetcode.problem.dto.LoginRequest badLogin = new com.leetcode.problem.dto.LoginRequest(testEmail, "wrongpassword");
        assertThrows(org.springframework.security.authentication.BadCredentialsException.class, () -> authService.login(badLogin));

        // 3. Test getCurrentUser with token
        var profile = authService.getCurrentUser(signupResp.getToken());
        assertEquals(testEmail, profile.getEmail());
        assertEquals("Test Learner", profile.getFullName());

        // 4. Duplicate signup should fail
        assertThrows(IllegalArgumentException.class, () -> authService.signup(signupReq));
    }

    @Test
    void testSuperHardDifficultyFilterAndUserStats() {
        Problem sh = new Problem();
        sh.setTitle("Convex Hull Trick Query");
        sh.setDifficulty(Difficulty.SUPER_HARD);
        sh.setDescription("Maintain lower envelope lines for O(log n) minimum queries.");
        sh.setStarterTemplates(java.util.Map.of(
                "Java", "class Solution {\n    public int solve(int x) {\n        return x;\n    }\n}"
        ));
        Problem saved = problemService.createProblem(sh);
        try {
            testCaseService.addTestCase(saved.getId(), new TestCase("tc_" + saved.getId() + "_1", saved.getId(), "x = 7", "7", true, "Identity check"));

            List<Problem> filtered = problemService.getAllProblems("Super Hard", null, null);
            assertTrue(filtered.stream().anyMatch(p -> p.getId().equals(saved.getId())));

            var statsBefore = submissionService.getUserStats("superhard_tester");
            assertTrue(statsBefore.getTotalSuperHard() >= 1);
            int prevSolved = statsBefore.getSuperHardSolved();

            SubmitCodeRequest req = new SubmitCodeRequest(saved.getId(), "Java", "class Solution {\n    public int solve(int x) { return x; }\n}");
            SubmissionResponse resp = submissionService.submitCode(req);
            assertEquals(SubmissionStatus.ACCEPTED, resp.getStatus());

            var statsAfter = submissionService.getUserStats(null);
            assertTrue(statsAfter.getSuperHardSolved() >= prevSolved);
        } finally {
            problemService.deleteProblem(saved.getId());
        }
    }
}
