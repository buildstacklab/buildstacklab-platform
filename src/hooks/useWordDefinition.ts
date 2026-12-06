import { useState, useEffect, useRef, useCallback } from 'react';
import api, { AiWordExplanationDto } from '../services/api';
import { cleanSelectedTerm } from '../components/PdfReader/utils/selection';

interface UseWordDefinitionOptions {
  word: string;
  context?: string;
  documentTitle?: string;
  onWordChange?: () => void;
}

interface WordLookupResult {
  queryKey: string;
  word: string;
  explanation: AiWordExplanationDto | null;
  error: string | null;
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
  const cleanedProp = cleanSelectedTerm(word);
  const autoKey = cleanedProp.length >= 2 ? `${cleanedProp}\0${context || ''}\0${documentTitle || ''}` : '';

  const [lookupResult, setLookupResult] = useState<WordLookupResult | null>(null);
  const [manualBusy, setManualBusy] = useState<boolean>(false);
  const [manualWord, setManualWord] = useState<string>('');
  const seqRef = useRef<number>(0);
  const onWordChangeRef = useRef(onWordChange);
  useEffect(() => {
    onWordChangeRef.current = onWordChange;
  }, [onWordChange]);

  const fetchDefinition = useCallback(
    async (wordToFetch: string, contextSentence?: string) => {
      const clean = cleanSelectedTerm(wordToFetch);
      if (!clean || clean.length < 2) return;

      const seq = ++seqRef.current;
      const reqKey = `${clean}\0${contextSentence || context || ''}\0${documentTitle || ''}`;
      onWordChangeRef.current?.();
      setManualWord(clean);
      setManualBusy(true);

      try {
        const res = await api.defineWord({
          word: clean,
          context: contextSentence || context || '',
          documentTitle: documentTitle || '',
        });
        if (seq !== seqRef.current) return;
        setLookupResult({
          queryKey: reqKey,
          word: clean,
          explanation: res?.word ? res : null,
          error: res?.word ? null : `Unable to generate definition for "${clean}". Please try again.`,
        });
      } catch (err: unknown) {
        if (seq !== seqRef.current) return;
        setLookupResult({
          queryKey: reqKey,
          word: clean,
          explanation: null,
          error: err instanceof Error ? err.message : 'Failed to reach AI definition service.',
        });
      } finally {
        if (seq === seqRef.current) {
          setManualBusy(false);
        }
      }
    },
    [context, documentTitle]
  );

  useEffect(() => {
    if (!autoKey) return;
    let cancelled = false;
    const seq = ++seqRef.current;
    onWordChangeRef.current?.();

    api
      .defineWord({
        word: cleanedProp,
        context: context || '',
        documentTitle: documentTitle || '',
      })
      .then((res) => {
        if (cancelled || seq !== seqRef.current) return;
        setLookupResult({
          queryKey: autoKey,
          word: cleanedProp,
          explanation: res?.word ? res : null,
          error: res?.word ? null : `Unable to generate definition for "${cleanedProp}". Please try again.`,
        });
      })
      .catch((err: unknown) => {
        if (cancelled || seq !== seqRef.current) return;
        setLookupResult({
          queryKey: autoKey,
          word: cleanedProp,
          explanation: null,
          error: err instanceof Error ? err.message : 'Failed to reach AI definition service.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [autoKey, cleanedProp, context, documentTitle]);

  const activeMatch =
    lookupResult && (!autoKey || lookupResult.queryKey === autoKey || manualBusy) ? lookupResult : null;
  const isLoading = manualBusy || Boolean(autoKey && lookupResult?.queryKey !== autoKey);
  const currentWord = manualBusy ? manualWord : activeMatch?.word || cleanedProp || word;

  return {
    currentWord,
    explanation: isLoading ? null : activeMatch?.explanation ?? null,
    isLoading,
    error: isLoading ? null : activeMatch?.error ?? null,
    fetchDefinition,
  };
}
