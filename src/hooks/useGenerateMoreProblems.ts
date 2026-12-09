import { useState, useCallback } from 'react';
import api, { CourseDocumentDto, GenerateMoreProblemsOptions } from '../services/api';

interface UseGenerateMoreProblemsOptions {
  getCourseId: () => string | undefined;
  onSuccess: (updatedDoc: CourseDocumentDto, previousProblemIds: Set<string>) => Promise<void> | void;
}

export interface GenerateMoreController {
  targetDoc: CourseDocumentDto | null;
  isGenerating: boolean;
  errorMessage: string | null;
  openModal: (doc: CourseDocumentDto) => void;
  closeModal: () => void;
  submit: (options: GenerateMoreProblemsOptions) => Promise<void>;
}

/** Shared modal state and submit lifecycle for appending distinct problems to an existing document. */
export function useGenerateMoreProblems({
  getCourseId,
  onSuccess,
}: UseGenerateMoreProblemsOptions): GenerateMoreController {
  const [targetDoc, setTargetDoc] = useState<CourseDocumentDto | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const openModal = useCallback((doc: CourseDocumentDto) => {
    setErrorMessage(null);
    setTargetDoc(doc);
  }, []);

  const closeModal = useCallback(() => {
    if (isGenerating) return;
    setErrorMessage(null);
    setTargetDoc(null);
  }, [isGenerating]);

  const submit = useCallback(
    async (options: GenerateMoreProblemsOptions) => {
      const courseId = getCourseId();
      if (!targetDoc || !courseId || isGenerating) return;
      const previousIds = new Set<string>([
        ...(targetDoc.problemIds || []),
        ...(targetDoc.problems || []).map((p) => p.id),
      ]);
      setIsGenerating(true);
      setErrorMessage(null);
      try {
        const updated = await api.generateMoreDocumentProblems(courseId, targetDoc.id, {
          ...options,
          track: options.track || targetDoc.track,
        });
        await onSuccess(updated, previousIds);
        setTargetDoc(null);
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to generate additional problems.');
      } finally {
        setIsGenerating(false);
      }
    },
    [getCourseId, targetDoc, isGenerating, onSuccess]
  );

  return {
    targetDoc,
    isGenerating,
    errorMessage,
    openModal,
    closeModal,
    submit,
  };
}
