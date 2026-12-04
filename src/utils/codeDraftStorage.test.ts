import assert from 'node:assert/strict';
import {
  parseStoredDraft,
  resolveLatestProblemCode,
  writeStoredDraft,
  markStoredDraftSynced,
  readScopedStoredDraft,
  getScopedDraftKey,
} from './codeDraftStorage';
import { getAlgoStarterTemplate, isLegacyHardcodedTemplate } from './starterTemplates';
import type { ProblemDto, SubmissionRecordDto } from '../services/api';

const makeProblem = (id: string, methodName: string): ProblemDto => ({
  id,
  title: `Problem ${id}`,
  slug: `problem-${id}`,
  difficulty: 'MEDIUM',
  description: 'Test problem',
  constraints: [],
  starterTemplates: {
    Java: `class Solution {\n    public int ${methodName}(int x) {\n        return 0;\n    }\n}`,
    Python3: `class Solution:\n    def ${methodName}(self, x: int) -> int:\n        return 0`,
  },
  testCaseIds: [],
});

const LANGS = ['Java', 'C++', 'Python3', 'JavaScript', 'TypeScript'] as const;

export function runCodeDraftStorageTests(): void {
  const probB = makeProblem('probB', 'solveB');

  // 1. Legacy un-timestamped starter template in localStorage must NOT shadow newer submission or cloud draft
  {
    const starterJava = getAlgoStarterTemplate(probB, 'Java');
    const purged: string[] = [];
    const subPy: SubmissionRecordDto = {
      id: 'sub_1',
      problemId: 'probB',
      language: 'Python3',
      code: 'class Solution:\n    def solveB(self, x: int) -> int:\n        return x + 1',
      status: 'ACCEPTED',
      runtimeMs: 12,
      memoryMb: 14,
      passedTestCases: 10,
      totalTestCases: 10,
      submittedAt: '2026-12-04T10:00:00Z',
    };

    const res = resolveLatestProblemCode({
      problem: probB,
      languages: LANGS,
      savedLastLang: 'Java',
      fallbackLang: 'Java',
      localDraftsByLang: {
        Java: parseStoredDraft(starterJava),
      },
      cloudDraft: null,
      submissions: [subPy],
      getStarterTemplate: getAlgoStarterTemplate,
      isInvalidTemplate: isLegacyHardcodedTemplate,
      onPurgeInvalidLocal: (lang) => purged.push(lang),
    });

    assert.deepEqual(purged, ['Java']);
    assert.equal(res.language, 'Python3');
    assert.equal(res.source, 'submission');
    assert.equal(res.code, subPy.code);
  }

  // 2. Stale un-timestamped local edit loses to newer cloud draft
  {
    const res = resolveLatestProblemCode({
      problem: probB,
      languages: LANGS,
      fallbackLang: 'Java',
      localDraftsByLang: {
        Java: parseStoredDraft('class Solution { public int solveB(int x) { return 1; } }'),
      },
      cloudDraft: {
        problemId: 'probB',
        language: 'Java',
        code: 'class Solution { public int solveB(int x) { return 99; } }',
        updatedAt: '2026-12-04T10:05:00Z',
      },
      submissions: [],
      getStarterTemplate: getAlgoStarterTemplate,
      isInvalidTemplate: isLegacyHardcodedTemplate,
    });

    assert.equal(res.source, 'cloud');
    assert.equal(res.code, 'class Solution { public int solveB(int x) { return 99; } }');
  }

  // 3. Switching problem without explicitLang picks latest code across languages (cloud draft newer than older submission)
  {
    const subJava: SubmissionRecordDto = {
      id: 'sub_2',
      problemId: 'probB',
      language: 'Java',
      code: 'class Solution { public int solveB(int x) { return 2; } }',
      status: 'ACCEPTED',
      runtimeMs: 5,
      memoryMb: 40,
      passedTestCases: 10,
      totalTestCases: 10,
      submittedAt: '2026-12-04T10:00:00Z',
    };

    const res = resolveLatestProblemCode({
      problem: probB,
      languages: LANGS,
      fallbackLang: 'Java',
      localDraftsByLang: {},
      cloudDraft: {
        problemId: 'probB',
        language: 'Python3',
        code: 'class Solution:\n    def solveB(self, x: int) -> int:\n        return x * 2',
        updatedAt: '2026-12-04T10:10:00Z',
      },
      submissions: [subJava],
      getStarterTemplate: getAlgoStarterTemplate,
      isInvalidTemplate: isLegacyHardcodedTemplate,
    });

    assert.equal(res.language, 'Python3');
    assert.equal(res.source, 'cloud');
  }

  // 4. Newer submission beats older cloud draft
  {
    const subJavaNewer: SubmissionRecordDto = {
      id: 'sub_3',
      problemId: 'probB',
      language: 'Java',
      code: 'class Solution { public int solveB(int x) { return x + 77; } }',
      status: 'ACCEPTED',
      runtimeMs: 4,
      memoryMb: 38,
      passedTestCases: 10,
      totalTestCases: 10,
      submittedAt: '2026-12-04T10:20:00Z',
    };

    const res = resolveLatestProblemCode({
      problem: probB,
      languages: LANGS,
      fallbackLang: 'Java',
      localDraftsByLang: {},
      cloudDraft: {
        problemId: 'probB',
        language: 'Python3',
        code: 'class Solution:\n    def solveB(self, x: int) -> int:\n        return x * 2',
        updatedAt: '2026-12-04T10:10:00Z',
      },
      submissions: [subJavaNewer],
      getStarterTemplate: getAlgoStarterTemplate,
      isInvalidTemplate: isLegacyHardcodedTemplate,
    });

    assert.equal(res.language, 'Java');
    assert.equal(res.source, 'submission');
    assert.equal(res.code, subJavaNewer.code);
  }

  // 5. Unsynced local edit newer than cloud/submission wins
  {
    const subOld: SubmissionRecordDto = {
      id: 'sub_4',
      problemId: 'probB',
      language: 'Java',
      code: 'class Solution { public int solveB(int x) { return 1; } }',
      status: 'ACCEPTED',
      runtimeMs: 4,
      memoryMb: 38,
      passedTestCases: 10,
      totalTestCases: 10,
      submittedAt: '2026-12-04T10:00:00Z',
    };

    const res = resolveLatestProblemCode({
      problem: probB,
      languages: LANGS,
      fallbackLang: 'Java',
      localDraftsByLang: {
        Java: {
          code: 'class Solution { public int solveB(int x) { return 555; } }',
          updatedAt: Date.parse('2026-12-04T10:30:00Z'),
          synced: false,
        },
      },
      cloudDraft: {
        problemId: 'probB',
        language: 'Java',
        code: 'class Solution { public int solveB(int x) { return 2; } }',
        updatedAt: '2026-12-04T10:15:00Z',
      },
      submissions: [subOld],
      getStarterTemplate: getAlgoStarterTemplate,
      isInvalidTemplate: isLegacyHardcodedTemplate,
    });

    assert.equal(res.source, 'local');
    assert.equal(res.code, 'class Solution { public int solveB(int x) { return 555; } }');
  }

  // 6. Explicit language selection isolates to that language
  {
    const res = resolveLatestProblemCode({
      problem: probB,
      languages: LANGS,
      explicitLang: 'Java',
      localDraftsByLang: {
        Python3: { code: 'class Solution:\n    def solveB(self, x):\n        return 9', updatedAt: Date.now(), synced: true },
      },
      cloudDraft: {
        problemId: 'probB',
        language: 'Python3',
        code: 'class Solution:\n    def solveB(self, x):\n        return 9',
        updatedAt: '2026-12-04T10:30:00Z',
      },
      submissions: [],
      getStarterTemplate: getAlgoStarterTemplate,
      isInvalidTemplate: isLegacyHardcodedTemplate,
    });

    assert.equal(res.language, 'Java');
    assert.equal(res.source, 'starter');
    assert.equal(res.code, getAlgoStarterTemplate(probB, 'Java'));
  }

  // 7. Timestamped localStorage write + markStoredDraftSynced with mock localStorage
  {
    const store = new Map<string, string>();
    const prevWin = (globalThis as { window?: unknown }).window;
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const mockStorage = {
      get length() { return store.size; },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    (globalThis as { window?: unknown }).window = { localStorage: mockStorage };
    (globalThis as { localStorage?: unknown }).localStorage = mockStorage;
    try {
      const key = getScopedDraftKey('', 'user_1', 'probB', 'Java');
      writeStoredDraft(key, 'edited_code', { updatedAt: 1000, synced: false });
      markStoredDraftSynced(key, 'edited_code', '2026-12-04T12:00:00Z');
      const loaded = readScopedStoredDraft('', 'user_1', false, 'probB', 'Java');
      assert.ok(loaded);
      assert.equal(loaded.code, 'edited_code');
      assert.equal(loaded.synced, true);
      assert.equal(loaded.updatedAt, Date.parse('2026-12-04T12:00:00Z'));
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
      (globalThis as { localStorage?: unknown }).localStorage = prevLs;
    }
  }
}
