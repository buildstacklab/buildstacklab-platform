import { useCallback, useState } from 'react';
import api, { CourseDocumentDto, ResearchPaperGenerationOptions } from '../services/api';
import { LabTrackId } from '../utils/labTracks';
import { safeStorageSet } from '../utils/safeStorage';

interface UseResearchPaperGeneratorOptions {
  activeCourseIdRef: React.MutableRefObject<string>;
  labTrackFilter: 'ALL' | LabTrackId;
  setLabTrackFilter: (next: 'ALL' | LabTrackId) => void;
  setReadingDoc: (doc: CourseDocumentDto | null) => void;
  fetchProblemsCatalog: (overrideCourseId?: string) => Promise<void>;
  fetchCourseDocuments: (overrideCourseId?: string) => Promise<void>;
  fetchUserStats: () => Promise<void>;
  setSidebarRefreshKey: React.Dispatch<React.SetStateAction<number>>;
  handleSelectProblem: (id: string, overrideCourseId?: string) => void;
}

/**
 * Coordinates generating a compiled research paper PDF from screenshots/PDFs/notes
 * and uploading it directly into the currently selected course.
 */
export function useResearchPaperGenerator({
  activeCourseIdRef,
  labTrackFilter,
  setLabTrackFilter,
  setReadingDoc,
  fetchProblemsCatalog,
  fetchCourseDocuments,
  fetchUserStats,
  setSidebarRefreshKey,
  handleSelectProblem,
}: UseResearchPaperGeneratorOptions) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const openModal = useCallback(() => {
    setErrorMessage(null);
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    if (isGenerating) return;
    setErrorMessage(null);
    setIsOpen(false);
  }, [isGenerating]);

  const submit = useCallback(
    async (options: ResearchPaperGenerationOptions) => {
      const targetCourseId = activeCourseIdRef.current;
      if (!targetCourseId) {
        setErrorMessage('Please select or create a course first.');
        return;
      }
      setIsGenerating(true);
      setErrorMessage(null);
      try {
        const createdDoc = await api.generateCourseResearchPaper(targetCourseId, options);
        await Promise.all([
          fetchCourseDocuments(targetCourseId),
          fetchProblemsCatalog(targetCourseId),
          fetchUserStats(),
        ]);
        setSidebarRefreshKey((k) => k + 1);

        const nextTrack = (createdDoc.track as LabTrackId | undefined) || 'ALGORITHMS';
        if (labTrackFilter !== 'ALL' && labTrackFilter !== nextTrack) {
          setLabTrackFilter(nextTrack);
          safeStorageSet('learning_lab_track_filter', nextTrack);
        }

        if (createdDoc.problems && createdDoc.problems.length > 0) {
          handleSelectProblem(createdDoc.problems[0].id, targetCourseId);
        }
        setReadingDoc(createdDoc);
        setIsOpen(false);
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to generate research paper PDF.');
      } finally {
        setIsGenerating(false);
      }
    },
    [
      activeCourseIdRef,
      fetchCourseDocuments,
      fetchProblemsCatalog,
      fetchUserStats,
      setSidebarRefreshKey,
      labTrackFilter,
      setLabTrackFilter,
      handleSelectProblem,
      setReadingDoc,
    ]
  );

  return {
    isOpen,
    isGenerating,
    errorMessage,
    openModal,
    closeModal,
    submit,
  };
}
