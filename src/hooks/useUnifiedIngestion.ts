import { useState, useRef, useCallback } from 'react';
import api, { CourseDocumentDto } from '../services/api';
import { safeStorageSet } from '../utils/safeStorage';
import { LabTrackId, getLabTrackMeta } from '../utils/labTracks';

interface UseUnifiedIngestionOptions {
  activeCourseIdRef: React.MutableRefObject<string>;
  labTrackFilter: 'ALL' | LabTrackId;
  setLabTrackFilter: (next: 'ALL' | LabTrackId) => void;
  readingDoc: CourseDocumentDto | null;
  setReadingDoc: (doc: CourseDocumentDto | null) => void;
  fetchProblemsCatalog: (overrideCourseId?: string) => Promise<void>;
  fetchCourseDocuments: (overrideCourseId?: string) => Promise<void>;
  fetchUserStats: () => Promise<void>;
  setSidebarRefreshKey: React.Dispatch<React.SetStateAction<number>>;
  handleSelectProblem: (id: string, overrideCourseId?: string) => void;
}

/**
 * Coordinates unified PDF/OpenAPI ingestion and course document deletion dialogs.
 */
export function useUnifiedIngestion({
  activeCourseIdRef,
  labTrackFilter,
  setLabTrackFilter,
  readingDoc,
  setReadingDoc,
  fetchProblemsCatalog,
  fetchCourseDocuments,
  fetchUserStats,
  setSidebarRefreshKey,
  handleSelectProblem,
}: UseUnifiedIngestionOptions) {
  const [ingestTrack, setIngestTrack] = useState<LabTrackId>('ALGORITHMS');
  const [isAlgoIngestModalOpen, setIsAlgoIngestModalOpen] = useState<boolean>(false);
  const [algoIngestFile, setAlgoIngestFile] = useState<File | null>(null);
  const [algoEasyCount, setAlgoEasyCount] = useState<number>(1);
  const [algoMediumCount, setAlgoMediumCount] = useState<number>(2);
  const [algoHardCount, setAlgoHardCount] = useState<number>(1);
  const [isAlgoIngesting, setIsAlgoIngesting] = useState<boolean>(false);
  const [algoIngestStatusText, setAlgoIngestStatusText] = useState<string>('');
  const algoFileInputRef = useRef<HTMLInputElement>(null);

  const [deleteDocModal, setDeleteDocModal] = useState<{
    isOpen: boolean;
    docId: string;
    docTitle: string;
  }>({ isOpen: false, docId: '', docTitle: '' });

  const openIngestModal = useCallback(
    (preferredTrack?: LabTrackId) => {
      setIngestTrack(preferredTrack || (labTrackFilter !== 'ALL' ? labTrackFilter : 'ALGORITHMS'));
      setIsAlgoIngestModalOpen(true);
    },
    [labTrackFilter]
  );

  const handleConfirmDeleteDocument = useCallback(async () => {
    const targetCourse = activeCourseIdRef.current;
    if (!targetCourse) return;
    await api.deleteCourseDocument(targetCourse, deleteDocModal.docId);
    if (readingDoc?.id === deleteDocModal.docId) setReadingDoc(null);
    await Promise.all([fetchCourseDocuments(), fetchProblemsCatalog(), fetchUserStats()]);
    setSidebarRefreshKey((k) => k + 1);
  }, [activeCourseIdRef, deleteDocModal.docId, readingDoc?.id, setReadingDoc, fetchCourseDocuments, fetchProblemsCatalog, fetchUserStats, setSidebarRefreshKey]);

  const handleStartUnifiedIngestion = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!algoIngestFile || isAlgoIngesting) return;
      const targetCourse = activeCourseIdRef.current;
      if (!targetCourse) {
        alert('Please select or create a course before ingesting literature.');
        return;
      }
      const chosenMeta = getLabTrackMeta(ingestTrack);
      setIsAlgoIngesting(true);
      setAlgoIngestStatusText(`Generating ${chosenMeta.shortLabel} labs from your document...`);

      try {
        const docTitle = algoIngestFile.name.replace(/\.[^/.]+$/, '');
        await api.uploadCourseDocument(targetCourse, algoIngestFile, docTitle, {
          easyCount: algoEasyCount,
          mediumCount: algoMediumCount,
          hardCount: algoHardCount,
          track: ingestTrack,
        });

        setAlgoIngestStatusText('Success! Refreshing labs directory...');
        await Promise.all([fetchProblemsCatalog(), fetchCourseDocuments(), fetchUserStats()]);
        setSidebarRefreshKey((k) => k + 1);

        const updatedDocs = await api.getCourseDocuments(targetCourse, ingestTrack);
        const newlyGenerated = updatedDocs.find((d) => d.title === docTitle)?.problems || [];
        if (labTrackFilter !== 'ALL' && labTrackFilter !== ingestTrack) {
          setLabTrackFilter(ingestTrack);
          safeStorageSet('learning_lab_track_filter', ingestTrack);
        }
        if (newlyGenerated.length > 0) handleSelectProblem(newlyGenerated[0].id, targetCourse);

        setTimeout(() => {
          setIsAlgoIngestModalOpen(false);
          setAlgoIngestFile(null);
          setAlgoIngestStatusText('');
          setIsAlgoIngesting(false);
        }, 700);
      } catch (err: unknown) {
        console.error('Ingestion failed:', err);
        alert(`Ingestion failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
        setIsAlgoIngesting(false);
        setAlgoIngestStatusText('');
      }
    },
    [
      algoIngestFile,
      isAlgoIngesting,
      activeCourseIdRef,
      ingestTrack,
      algoEasyCount,
      algoMediumCount,
      algoHardCount,
      fetchProblemsCatalog,
      fetchCourseDocuments,
      fetchUserStats,
      setSidebarRefreshKey,
      labTrackFilter,
      setLabTrackFilter,
      handleSelectProblem,
    ]
  );

  return {
    ingestTrack,
    setIngestTrack,
    isAlgoIngestModalOpen,
    setIsAlgoIngestModalOpen,
    algoIngestFile,
    setAlgoIngestFile,
    algoEasyCount,
    setAlgoEasyCount,
    algoMediumCount,
    setAlgoMediumCount,
    algoHardCount,
    setAlgoHardCount,
    isAlgoIngesting,
    algoIngestStatusText,
    algoFileInputRef,
    deleteDocModal,
    setDeleteDocModal,
    openIngestModal,
    handleConfirmDeleteDocument,
    handleStartUnifiedIngestion,
  };
}
