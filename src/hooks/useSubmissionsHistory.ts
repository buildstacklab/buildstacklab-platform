import { useState, useEffect, useCallback } from 'react';
import api, { SubmissionRecordDto } from '../services/api';

export function useSubmissionsHistory(problemId?: string, options?: { autoFetch?: boolean }) {
  const autoFetch = options?.autoFetch ?? true;
  const [submissions, setSubmissions] = useState<SubmissionRecordDto[]>([]);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState<boolean>(false);
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [copiedSubId, setCopiedSubId] = useState<string | null>(null);

  const fetchSubmissions = useCallback(async () => {
    if (!problemId) {
      setSubmissions([]);
      return;
    }
    setIsLoadingSubmissions(true);
    try {
      const list = await api.getSubmissions(problemId);
      setSubmissions(list || []);
    } catch (err) {
      console.warn('Could not load submissions:', err);
      setSubmissions([]);
    } finally {
      setIsLoadingSubmissions(false);
    }
  }, [problemId]);

  useEffect(() => {
    if (autoFetch) void fetchSubmissions();
  }, [autoFetch, fetchSubmissions]);

  useEffect(() => {
    if (submissions.length > 0) {
      setExpandedSubId((prev) => (prev && submissions.some((s) => s.id === prev) ? prev : submissions[0].id));
    }
  }, [submissions]);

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
    expandedSubId,
    setExpandedSubId,
    copiedSubId,
    fetchSubmissions,
    handleCopySubCode,
  };
}
