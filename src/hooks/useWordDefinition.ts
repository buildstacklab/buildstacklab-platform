import { useState, useRef, useCallback, useEffect } from 'react';
import api, { AiWordExplanationDto } from '../services/api';
import { cleanSelectedTerm } from '../components/PdfReader/utils/selection';

interface UseWordDefinitionOptions {
  word: string;
  context?: string;
  documentTitle?: string;
  onWordChange?: () => void;
}

/**
 * Fetches AI word definitions with monotonic sequence guarding against stale responses.
 */
export function useWordDefinition({
  word,
  context,
  documentTitle,
  onWordChange,
}: UseWordDefinitionOptions) {
  const [currentWord, setCurrentWord] = useState<string>(word);
  const [explanation, setExplanation] = useState<AiWordExplanationDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const seqRef = useRef<number>(0);

  const fetchDefinition = useCallback(
    async (wordToFetch: string, contextSentence?: string) => {
      const clean = cleanSelectedTerm(wordToFetch);
      if (!clean || clean.length < 2) return;

      const seq = ++seqRef.current;
      onWordChange?.();
      setCurrentWord(clean);
      setIsLoading(true);
      setError(null);
      setExplanation(null);

      try {
        const res = await api.defineWord({
          word: clean,
          context: contextSentence || context || '',
          documentTitle: documentTitle || '',
        });
        if (seq !== seqRef.current) return;
        if (res && res.word) {
          setExplanation(res);
        } else {
          setError(`Unable to generate definition for "${clean}". Please try again.`);
        }
      } catch (err: any) {
        if (seq !== seqRef.current) return;
        setError(err?.message || 'Failed to reach AI definition service.');
      } finally {
        if (seq === seqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [context, documentTitle, onWordChange]
  );

  useEffect(() => {
    if (word && word.trim().length >= 2) {
      fetchDefinition(word, context);
    }
  }, [word, context, fetchDefinition]);

  return { currentWord, explanation, isLoading, error, fetchDefinition };
}
