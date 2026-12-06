import { useState, useEffect, useCallback } from 'react';
import api, { SubmissionRecordDto } from '../services/api';

interface ScopedSubmissionsState {
  problemId?: string;
  items: SubmissionRecordDto[];
}

export function useSubmissionsHistory(problemId?: string, options?: { autoFetch?: boolean }) {
  const autoFetch = options?.autoFetch ?? true;
  const [state, setState] = useState<ScopedSubmissionsState>({ problemId, items: [] });
  const [manualLoading, setManualLoading] = useState<boolean>(false);
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [copiedSubId, setCopiedSubId] = useState<string | null>(null);

  const fetchSubmissions = useCallback(async () => {
    if (!problemId) {
      setState({ problemId: undefined, items: [] });
      return;
    }
    setManualLoading(true);
    try {
      const list = await api.getSubmissions(problemId);
      setState({ problemId, items: list || [] });
    } catch (err) {
      console.warn('Could not load submissions:', err);
      setState({ problemId, items: [] });
    } finally {
      setManualLoading(false);
    }
  }, [problemId]);

  useEffect(() => {
    if (!autoFetch || !problemId) return;
    let cancelled = false;
    api
      .getSubmissions(problemId)
      .then((list) => {
        if (!cancelled) setState({ problemId, items: list || [] });
      })
      .catch((err) => {
        console.warn('Could not load submissions:', err);
        if (!cancelled) setState({ problemId, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [autoFetch, problemId]);

  const submissions = problemId && state.problemId === problemId ? state.items : [];
  const isLoadingSubmissions = Boolean(
    problemId && (manualLoading || (autoFetch && state.problemId !== problemId))
  );
  const effectiveExpandedSubId =
    expandedSubId && submissions.some((s) => s.id === expandedSubId) ? expandedSubId : (submissions[0]?.id ?? null);

  const setSubmissions = useCallback(
    (next: SubmissionRecordDto[] | ((prev: SubmissionRecordDto[]) => SubmissionRecordDto[])) => {
      setState((prev) => {
        const currentItems = prev.problemId === problemId ? prev.items : [];
        const resolved = typeof next === 'function' ? next(currentItems) : next;
        return { problemId, items: resolved };
      });
    },
    [problemId]
  );

  const handleCopySubCode = useCallback((id: string, codeText: string) => {
    try {
      navigator.clipboard.writeText(codeText);
      setCopiedSubId(id);
      setTimeout(() => setCopiedSubId((cur) => (cur === id ? null : cur)), 2000);
    } catch (e) {
      console.warn('Clipboard copy failed:', e);
    }
  }, []);

  return {
    submissions,
    setSubmissions,
    isLoadingSubmissions,
    expandedSubId: effectiveExpandedSubId,
    setExpandedSubId,
    copiedSubId,
    fetchSubmissions,
    handleCopySubCode,
  };
}
