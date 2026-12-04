import assert from 'node:assert/strict';
import {
  formatStarterTemplate,
  getAlgoStarterTemplate,
  getTrackStarterTemplate,
} from './starterTemplates';
import type { ProblemDto } from '../services/api';

export function runStarterTemplateTests(): void {
  // 1. Single-line Java and C++ templates are formatted onto multi-line 4-space blocks
  {
    const prob: ProblemDto = {
      id: 'prob_single_line',
      title: 'Min Max Pair',
      slug: 'min-max-pair',
      difficulty: 'MEDIUM',
      description: 'Test',
      constraints: [],
      starterTemplates: {
        Java: 'class Solution { public long solve(int[] a) { return 0L; } }',
        'C++': '#include <vector>\nusing namespace std;\nclass Solution { public: long long solve(vector<int>& a) { return 0; } };',
        Python3: 'class Solution: def solve(self, a: List[int]) -> int: return 0',
      },
      testCaseIds: [],
    };

    const java = getAlgoStarterTemplate(prob, 'Java');
    assert.equal(
      java,
      'class Solution {\n    public long solve(int[] a) {\n        return 0L;\n    }\n}'
    );

    const cpp = getAlgoStarterTemplate(prob, 'C++');
    assert.ok(cpp.includes('\n\nclass Solution {\npublic:\n    long long solve('));

    const py = getAlgoStarterTemplate(prob, 'Python3');
    assert.equal(
      py,
      'class Solution:\n    def solve(self, a: List[int]) -> int:\n        return 0'
    );

    // 2. Missing languages synthesize clean JSDoc JS and TS templates from Java signature
    const js = getAlgoStarterTemplate(prob, 'JavaScript');
    assert.ok(js.includes('/**\n * @param {number[]} a\n * @return {number}\n */'));
    assert.ok(js.includes('var solve = function(a) {'));

    const ts = getAlgoStarterTemplate(prob, 'TypeScript');
    assert.equal(
      ts,
      'function solve(a: number[]): number {\n    // Write your solution here\n    return 0;\n};'
    );
  }

  // 3. Double-escaped single-line track template formats cleanly
  {
    const trackItem = {
      title: 'Token Bucket',
      slug: 'token-bucket',
      starterTemplates: {
        Java: 'public class TokenBucket {\\n    public boolean allowRequest() {\\n        return false;\\n    }\\n}',
      },
    };
    const javaTrack = getTrackStarterTemplate('SYSTEMS', trackItem, 'Java');
    assert.equal(
      javaTrack,
      'public class TokenBucket {\n    public boolean allowRequest() {\n        return false;\n    }\n}'
    );
    assert.ok(
      formatStarterTemplate(
        'class RateLimiter { public void limit() { // TODO\n } }',
        'Java'
      ).includes('\n')
    );
  }

  // 4. SDK track preserves TypeScript/JavaScript SDK classes and falls back without Java stubs
  {
    const sdkItem = {
      title: 'Typed HTTP Transport',
      slug: 'typed-http-transport',
      starterTemplates: {
        TypeScript:
          'export class HttpTransport {\\n    async request(path: string): Promise<unknown> {\\n        throw new Error("TODO");\\n    }\\n}',
      },
    };
    const tsSdk = getTrackStarterTemplate('SDK', sdkItem, 'TypeScript');
    assert.equal(
      tsSdk,
      'export class HttpTransport {\n    async request(path: string): Promise<unknown> {\n        throw new Error("TODO");\n    }\n}'
    );
    const jsFallback = getTrackStarterTemplate('SDK', sdkItem, 'JavaScript');
    assert.ok(jsFallback.includes('export class HttpTransport'));
  }
}
