import React from 'react';
import {
  Sparkles,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import api, {
  ProblemDto,
  UserStatsDto,
  CourseDto,
  CourseDocumentDto,
  ResearchPaperGenerationOptions,
} from '../services/api';
import ProblemCatalogModal from './ProblemCatalog/ProblemCatalogModal';
import CreateProblemModal from './ProblemCatalog/CreateProblemModal';
import PdfReaderModal from './PdfReader/PdfReaderModal';
import { MindsEyeModal } from './PdfReader/MindsEyeModal';
import DeleteDocumentModal from './Modal/DeleteDocumentModal';
import DocumentIngestModal from './Modal/DocumentIngestModal';
import ResearchPaperModal from './Modal/ResearchPaperModal';
import GenerateMoreProblemsModal from './Modal/GenerateMoreProblemsModal';
import ConfirmDialog from './Modal/ConfirmDialog';
import CourseFormModal from './Modal/CourseFormModal';
import { LAB_TRACK_OPTIONS, LabTrackId, getLabTrackMeta } from '../utils/labTracks';
import { useMindsEyeLaunch } from '../hooks/useMindsEyeLaunch';
import type { GenerateMoreController } from '../hooks/useGenerateMoreProblems';

interface LeetCodeLayoutModalsProps {
  isCatalogOpen: boolean;
  onCloseCatalog: () => void;
  problemsList: ProblemDto[];
  currentProblemId: string;
  userStats: UserStatsDto | null;
  onSelectProblem: (id: string, overrideCourseId?: string) => void;
  isCreateModalOpen: boolean;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
  onProblemCreated: (p: ProblemDto) => void;
  isAlgoIngestModalOpen: boolean;
  onCloseIngestModal: () => void;
  ingestTrack: LabTrackId;
  setIngestTrack: (t: LabTrackId) => void;
  courseDocuments: CourseDocumentDto[];
  algoIngestFile: File | null;
  setAlgoIngestFile: (f: File | null) => void;
  algoEasyCount: number;
  setAlgoEasyCount: (n: number) => void;
  algoMediumCount: number;
  setAlgoMediumCount: (n: number) => void;
  algoHardCount: number;
  setAlgoHardCount: (n: number) => void;
  algoSuperHardCount: number;
  setAlgoSuperHardCount: (n: number) => void;
  isAlgoIngesting: boolean;
  algoIngestStatusText: string;
  algoFileInputRef: React.RefObject<HTMLInputElement | null>;
  onStartUnifiedIngestion: (e?: React.FormEvent) => Promise<void>;
  deleteDocModal: { isOpen: boolean; docId: string; docTitle: string };
  onOpenDeleteDocModal: (docId: string, docTitle: string) => void;
  onCloseDeleteDocModal: () => void;
  onConfirmDeleteDocument: () => Promise<void>;
  generateMore: GenerateMoreController;
  readingDoc: CourseDocumentDto | null;
  onCloseReadingDoc: () => void;
  activeCourse?: CourseDto;
  mindsEye: ReturnType<typeof useMindsEyeLaunch>;
  onApplyMindsEyeCode: (snippet: string) => void;
  isRegenerateModalOpen: boolean;
  onCloseRegenerateModal: () => void;
  onConfirmRegenerateTestCases: () => Promise<void>;
  problemTitle?: string;
  editingCourse: CourseDto | null;
  onCloseEditingCourse: () => void;
  setCourses: React.Dispatch<React.SetStateAction<CourseDto[]>>;
  regenerateToast: string | null;
  researchPaper: {
    isOpen: boolean;
    isGenerating: boolean;
    errorMessage: string | null;
    closeModal: () => void;
    submit: (options: ResearchPaperGenerationOptions) => Promise<void>;
  };
  defaultAuthor?: string;
}

export const LeetCodeLayoutModals: React.FC<LeetCodeLayoutModalsProps> = ({
  isCatalogOpen,
  onCloseCatalog,
  problemsList,
  currentProblemId,
  userStats,
  onSelectProblem,
  isCreateModalOpen,
  onOpenCreateModal,
  onCloseCreateModal,
  onProblemCreated,
  isAlgoIngestModalOpen,
  onCloseIngestModal,
  ingestTrack,
  setIngestTrack,
  courseDocuments,
  algoIngestFile,
  setAlgoIngestFile,
  algoEasyCount,
  setAlgoEasyCount,
  algoMediumCount,
  setAlgoMediumCount,
  algoHardCount,
  setAlgoHardCount,
  algoSuperHardCount,
  setAlgoSuperHardCount,
  isAlgoIngesting,
  algoIngestStatusText,
  algoFileInputRef,
  onStartUnifiedIngestion,
  deleteDocModal,
  onOpenDeleteDocModal,
  onCloseDeleteDocModal,
  onConfirmDeleteDocument,
  generateMore,
  readingDoc,
  onCloseReadingDoc,
  activeCourse,
  mindsEye,
  onApplyMindsEyeCode,
  isRegenerateModalOpen,
  onCloseRegenerateModal,
  onConfirmRegenerateTestCases,
  problemTitle,
  editingCourse,
  onCloseEditingCourse,
  setCourses,
  regenerateToast,
  researchPaper,
  defaultAuthor,
}) => {
  const ingestMeta = getLabTrackMeta(ingestTrack);

  return (
    <>
      <ProblemCatalogModal
        isOpen={isCatalogOpen}
        onClose={onCloseCatalog}
        problems={problemsList}
        currentProblemId={currentProblemId}
        userStats={userStats}
        onSelectProblem={onSelectProblem}
        onOpenCreateModal={onOpenCreateModal}
        onOpenMindsEye={(p) => void mindsEye.openMindsEye(p)}
      />

      <CreateProblemModal
        isOpen={isCreateModalOpen}
        onClose={onCloseCreateModal}
        onProblemCreated={onProblemCreated}
      />

      <DocumentIngestModal
        isOpen={isAlgoIngestModalOpen}
        onClose={onCloseIngestModal}
        title="Ingest Literature / Spec into Labs"
        subtitle="Select your target Lab Type and upload a PDF, spec, or technical guide"
        icon={<Sparkles size={16} color="#000000" />}
        dropzoneLabel="Upload Paper, RFC, OpenAPI Spec, or Guide"
        dropzoneTitle="Click to select a PDF, Markdown, YAML, JSON, or TXT file"
        dropzoneHint={ingestMeta.defaultSubtitle}
        accept={ingestMeta.accept}
        acceptedExtensions={ingestMeta.extensions}
        readySubtitle="Click to replace"
        difficultyLabel="Lab Difficulty Distribution"
        loadingFallbackText={`Synthesizing ${ingestMeta.shortLabel} labs from your document...`}
        submitLabel={`Generate ${ingestMeta.shortLabel} Labs`}
        submittingLabel="Synthesizing..."
        documents={courseDocuments}
        documentsHeading="Ingested Literature & Specs in this Course"
        docCountUnit="labs"
        onGenerateMoreProblems={generateMore.openModal}
        onDeleteDocument={onOpenDeleteDocModal}
        ingestFile={algoIngestFile}
        setIngestFile={setAlgoIngestFile}
        easyCount={algoEasyCount}
        setEasyCount={setAlgoEasyCount}
        mediumCount={algoMediumCount}
        setMediumCount={setAlgoMediumCount}
        hardCount={algoHardCount}
        setHardCount={setAlgoHardCount}
        superHardCount={algoSuperHardCount}
        setSuperHardCount={setAlgoSuperHardCount}
        isIngesting={isAlgoIngesting}
        ingestStatusText={algoIngestStatusText}
        fileInputRef={algoFileInputRef}
        extraFields={
          <div>
            <label htmlFor="ingest-lab-type-select" className="bsl-label">
              Lab Type
            </label>
            <select
              id="ingest-lab-type-select"
              value={ingestTrack}
              onChange={(e) => setIngestTrack(e.target.value as LabTrackId)}
              disabled={isAlgoIngesting}
              className="bsl-input"
              style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px', fontWeight: 600, backgroundColor: '#FFFFFF' }}
            >
              {LAB_TRACK_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p style={{ margin: '5px 0 0 0', fontSize: '11px', color: '#6B6966', lineHeight: 1.4 }}>
              {ingestMeta.description}
            </p>
          </div>
        }
        onSubmit={onStartUnifiedIngestion}
      />

      <ResearchPaperModal
        isOpen={researchPaper.isOpen}
        onClose={researchPaper.closeModal}
        courseTitle={activeCourse?.title}
        defaultAuthor={defaultAuthor}
        initialTrack={ingestTrack}
        isGenerating={researchPaper.isGenerating}
        errorMessage={researchPaper.errorMessage}
        onSubmit={researchPaper.submit}
      />

      {readingDoc && (
        <PdfReaderModal
          isOpen={true}
          document={readingDoc}
          courseTitle={activeCourse?.title || 'Engineering Labs'}
          coursePlatform={activeCourse?.platform || 'BuildStackLab'}
          onClose={onCloseReadingDoc}
        />
      )}

      {mindsEye.mindsEyeLaunch && mindsEye.mindsEyePayload && (
        <MindsEyeModal
          isOpen={true}
          onClose={mindsEye.closeMindsEye}
          courseId={activeCourse?.id}
          problemId={mindsEye.mindsEyeLaunch.problem.id}
          selectedContent={mindsEye.mindsEyeLaunch.problem.title}
          contextText={mindsEye.mindsEyePayload.contextText}
          documentTitle={mindsEye.mindsEyeLaunch.problem.title}
          documentText={mindsEye.mindsEyePayload.documentText}
          onOpenCodeEditor={(snippet) => {
            if (snippet?.trim()) onApplyMindsEyeCode(snippet);
          }}
        />
      )}

      <DeleteDocumentModal
        isOpen={deleteDocModal.isOpen}
        onClose={onCloseDeleteDocModal}
        onConfirm={onConfirmDeleteDocument}
        documentTitle={deleteDocModal.docTitle}
        trackName="Engineering Labs"
      />

      <GenerateMoreProblemsModal
        document={generateMore.targetDoc}
        isGenerating={generateMore.isGenerating}
        errorMessage={generateMore.errorMessage}
        onClose={generateMore.closeModal}
        onSubmit={generateMore.submit}
      />

      <ConfirmDialog
        isOpen={isRegenerateModalOpen}
        onClose={onCloseRegenerateModal}
        onConfirm={onConfirmRegenerateTestCases}
        title="Regenerate Testcases?"
        icon={<RotateCcw size={18} />}
        iconTone="neutral"
        message={
          <>
            Groq AI will re-evaluate <strong style={{ color: '#191919' }}>"{problemTitle}"</strong>, strictly verify function parameter names, simulate canonical logic, and generate fresh, 100% verified sample and hidden test cases.
          </>
        }
        warningText="Existing test cases for this problem will be cleanly replaced in the database and console."
        warningTone="warning"
        confirmLabel="Regenerate Testcases"
        confirmingLabel="Regenerating..."
        confirmIcon={<RotateCcw size={12} />}
        confirmTone="primary"
      />

      <CourseFormModal
        isOpen={Boolean(editingCourse)}
        onClose={onCloseEditingCourse}
        initialCourse={editingCourse}
        onSubmit={async (data) => {
          if (!editingCourse) return;
          const updated = await api.updateCourse(editingCourse.id, data);
          setCourses((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
        }}
      />

      {regenerateToast && (
        <div style={{ position: 'fixed', top: '56px', left: '50%', transform: 'translateX(-50%)', padding: '7px 16px', borderRadius: '20px', backgroundColor: '#191919', color: '#FFFFFF', fontSize: '12px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 6px 16px rgba(0,0,0,0.2)', zIndex: 100030 }}>
          <CheckCircle2 size={14} color="#4ADE80" />
          <span>{regenerateToast}</span>
        </div>
      )}
    </>
  );
};
