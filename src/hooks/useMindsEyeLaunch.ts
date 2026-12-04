import { useState, useCallback, useMemo } from 'react';
import api, { ProblemDto, TestCaseDto } from '../services/api';

export interface MindsEyeSubject {
  id: string;
  title: string;
  difficulty?: string;
  description?: string;
  constraints?: string[] | string;
  tags?: string[];
  category?: string;
}

export function formatMindsEyeContext(target: MindsEyeSubject, cases: TestCaseDto[]) {
  const constraintsText = Array.isArray(target.constraints)
    ? target.constraints.filter(Boolean).join('\n')
    : String(target.constraints || '');
  const safeConstraints = constraintsText.trim() || 'Standard engineering constraints apply.';

  const matchingCases = cases.filter((tc) => !tc.problemId || tc.problemId === target.id);
  const sampleOnly = matchingCases.filter((tc) => tc.sample || tc.isSample);
  const pickedCases = (sampleOnly.length > 0 ? sampleOnly : matchingCases).slice(0, 3);
  const examplesBlock = pickedCases
    .map((tc, idx) => {
      const lines = [`Example ${idx + 1}:`, `Input: ${tc.input}`, `Expected Output: ${tc.expectedOutput}`];
      if (tc.explanation?.trim()) lines.push(`Explanation: ${tc.explanation.trim()}`);
      return lines.join('\n');
    })
    .join('\n\n');

  const tagsText = (target.tags || []).join(', ') || target.category || 'Algorithms';
  const examplesSection = examplesBlock ? `\n\nSample Examples:\n${examplesBlock}` : '';

  return {
    contextText: `Problem: ${target.title}\nDifficulty: ${target.difficulty || 'Medium'}\n\nDescription:\n${target.description || ''}${examplesSection}\n\nConstraints:\n${safeConstraints}\n\nTags:\n${tagsText}`,
    documentText: `# ${target.title}\n\n${target.description || ''}${examplesBlock ? `\n\n## Sample Examples\n${examplesBlock}` : ''}\n\n## Constraints\n${safeConstraints}`,
  };
}

export function useMindsEyeLaunch(cachedProblemId?: string, cachedTestCases: TestCaseDto[] = []) {
  const [launchState, setLaunchState] = useState<{
    problem: MindsEyeSubject;
    sampleCases: TestCaseDto[];
  } | null>(null);

  const openMindsEye = useCallback(
    async (target: MindsEyeSubject | ProblemDto) => {
      const existing =
        target.id === cachedProblemId
          ? cachedTestCases.filter((tc) => !tc.problemId || tc.problemId === target.id)
          : [];
      if (existing.length > 0) {
        setLaunchState({ problem: target, sampleCases: existing });
        return;
      }
      try {
        const fetched = await api.getTestCases(target.id);
        setLaunchState({ problem: target, sampleCases: fetched || [] });
      } catch {
        setLaunchState({ problem: target, sampleCases: [] });
      }
    },
    [cachedProblemId, cachedTestCases]
  );

  const closeMindsEye = useCallback(() => setLaunchState(null), []);

  const mindsEyePayload = useMemo(
    () => (launchState ? formatMindsEyeContext(launchState.problem, launchState.sampleCases) : null),
    [launchState]
  );

  return { mindsEyeLaunch: launchState, mindsEyePayload, openMindsEye, closeMindsEye };
}
