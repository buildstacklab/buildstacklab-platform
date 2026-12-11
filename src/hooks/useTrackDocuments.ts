import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import api, { CourseDocumentDto } from '../services/api';
import { useGenerateMoreProblems } from './useGenerateMoreProblems';

interface UseTrackDocumentsOptions {
  courseId?: string;
  track: 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN' | 'ALGORITHMS' | 'SDK';
  stripExtension?: boolean;
  enabled?: boolean;
  onProblemsRefresh: () => Promise<void> | void;
  onProblemCountChange?: () => void;
  onRefreshUserStats?: () => void;
  onDocumentRemoved?: (docId: string) => void;
}

export function useTrackDocuments({
  courseId,
  track,
  stripExtension = false,
  enabled = true,
  onProblemsRefresh,
  onProblemCountChange,
  onRefreshUserStats,
  onDocumentRemoved,
}: UseTrackDocumentsOptions) {
  const docsKey = enabled && courseId ? `${courseId}:${track}` : '';
  const [docsState, setDocsState] = useState<{ key: string; items: CourseDocumentDto[] }>({
    key: docsKey,
    items: [],
  });
  const [readingDoc, setReadingDoc] = useState<CourseDocumentDto | null>(null);
  const [isIngestModalOpen, setIsIngestModalOpen] = useState<boolean>(false);
  const [ingestFile, setIngestFile] = useState<File | null>(null);
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(2);
  const [hardCount, setHardCount] = useState<number>(1);
  const [superHardCount, setSuperHardCount] = useState<number>(0);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [ingestStatusText, setIngestStatusText] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [deleteDocModal, setDeleteDocModal] = useState<{
    isOpen: boolean;
    docId: string;
    docTitle: string;
  }>({ isOpen: false, docId: '', docTitle: '' });

  const documents = useMemo(
    () => (docsKey && docsState.key === docsKey ? docsState.items : []),
    [docsKey, docsState]
  );

  const setDocuments = useCallback(
    (next: CourseDocumentDto[] | ((prev: CourseDocumentDto[]) => CourseDocumentDto[])) => {
      setDocsState((prev) => {
        const cur = prev.key === docsKey ? prev.items : [];
        return { key: docsKey, items: typeof next === 'function' ? next(cur) : next };
      });
    },
    [docsKey]
  );

  const fetchDocuments = useCallback(async () => {
    if (!enabled || !courseId) {
      setDocsState({ key: '', items: [] });
      return;
    }
    try {
      const docs = await api.getCourseDocuments(courseId, track);
      setDocsState({ key: `${courseId}:${track}`, items: docs || [] });
    } catch (err) {
      console.warn(`Could not load ${track} documents:`, err);
    }
  }, [enabled, courseId, track]);

  useEffect(() => {
    if (!enabled || !courseId) return;
    let cancelled = false;
    const targetKey = `${courseId}:${track}`;
    api
      .getCourseDocuments(courseId, track)
      .then((docs) => {
        if (!cancelled) setDocsState({ key: targetKey, items: docs || [] });
      })
      .catch((err) => {
        console.warn(`Could not load ${track} documents:`, err);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, courseId, track]);

  const handleIngestSubmit = useCallback(
    async (e?: React.FormEvent, statusMessage?: string) => {
      e?.preventDefault();
      if (!ingestFile) {
        alert('Please select a file to ingest first.');
        return;
      }
      if (!courseId) {
        alert('Please select or create a course before ingesting literature.');
        return;
      }
      setIsIngesting(true);
      setIngestStatusText(statusMessage || 'Reading literature and generating dynamic challenges...');

      try {
        const docTitle = stripExtension ? ingestFile.name.replace(/\.[^/.]+$/, '') : ingestFile.name;
        await api.uploadCourseDocument(courseId, ingestFile, docTitle, {
          track,
          easyCount,
          mediumCount,
          hardCount,
          superHardCount,
        });
        setIngestStatusText('Generation complete! Refreshing syllabus...');
        await Promise.all([onProblemsRefresh(), fetchDocuments()]);
        onProblemCountChange?.();
        setIsIngestModalOpen(false);
        setIngestFile(null);
      } catch (err: unknown) {
        alert('Document ingestion failed: ' + (err instanceof Error ? err.message : 'Server error'));
      } finally {
        setIsIngesting(false);
        setIngestStatusText('');
      }
    },
    [courseId, track, stripExtension, ingestFile, easyCount, mediumCount, hardCount, superHardCount, onProblemsRefresh, fetchDocuments, onProblemCountChange]
  );

  const handleGenerateMoreSuccess = useCallback(
    async (updatedDoc: CourseDocumentDto) => {
      if (readingDoc?.id === updatedDoc.id) {
        setReadingDoc(updatedDoc);
      }
      await Promise.all([onProblemsRefresh(), fetchDocuments()]);
      onProblemCountChange?.();
      onRefreshUserStats?.();
    },
    [readingDoc?.id, onProblemsRefresh, fetchDocuments, onProblemCountChange, onRefreshUserStats]
  );

  const generateMore = useGenerateMoreProblems({
    getCourseId: () => courseId,
    onSuccess: handleGenerateMoreSuccess,
  });

  const openGenerateMoreById = useCallback(
    (doc: { id: string }) => {
      const found = documents.find((d) => d.id === doc.id);
      if (found) generateMore.openModal(found);
    },
    [documents, generateMore]
  );

  const openDeleteDocModal = useCallback((docId: string, docTitle: string) => {
    setDeleteDocModal({ isOpen: true, docId, docTitle });
  }, []);

  const closeDeleteDocModal = useCallback(() => {
    setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' });
  }, []);

  const confirmDeleteDocument = useCallback(async () => {
    if (!courseId || !deleteDocModal.docId) return;
    await api.deleteCourseDocument(courseId, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) setReadingDoc(null);
    onDocumentRemoved?.(deleteDocModal.docId);
    await Promise.all([onProblemsRefresh(), fetchDocuments()]);
    onProblemCountChange?.();
    onRefreshUserStats?.();
  }, [courseId, deleteDocModal.docId, readingDoc?.id, onDocumentRemoved, onProblemsRefresh, fetchDocuments, onProblemCountChange, onRefreshUserStats]);

  const handleDownloadDocument = useCallback(
    (doc: { id: string; filename?: string; title?: string }) => {
      if (!courseId) return;
      const url = api.getDocumentFileUrl(courseId, doc.id, true);
      void api.downloadAuthorizedFile(url, doc.filename || `${doc.title || doc.id}.pdf`);
    },
    [courseId]
  );

  const handleReadDocumentById = useCallback(
    (doc: { id: string }) => {
      const found = documents.find((d) => d.id === doc.id);
      if (found) setReadingDoc(found);
    },
    [documents]
  );

  return {
    documents,
    setDocuments,
    readingDoc,
    setReadingDoc,
    isIngestModalOpen,
    setIsIngestModalOpen,
    ingestFile,
    setIngestFile,
    easyCount,
    setEasyCount,
    mediumCount,
    setMediumCount,
    hardCount,
    setHardCount,
    superHardCount,
    setSuperHardCount,
    isIngesting,
    ingestStatusText,
    fileInputRef,
    deleteDocModal,
    generateMore,
    openGenerateMoreById,
    fetchDocuments,
    handleIngestSubmit,
    openDeleteDocModal,
    closeDeleteDocModal,
    confirmDeleteDocument,
    handleDownloadDocument,
    handleReadDocumentById,
  };
}
