import React from 'react';
import { Loader2, Sparkles, FileText, Trash2 } from 'lucide-react';
import TrackSidebar, { TrackSidebarProps } from '../../Sidebar/TrackSidebar';
import ResizableSplitPane from '../../Common/ResizableSplitPane';
import DocumentIngestModal from '../../Modal/DocumentIngestModal';
import DeleteDocumentModal from '../../Modal/DeleteDocumentModal';
import GenerateMoreProblemsModal from '../../Modal/GenerateMoreProblemsModal';
import { PdfReaderModal } from '../../PdfReader/PdfReaderModal';
import { MindsEyeModal } from '../../PdfReader/MindsEyeModal';
import type { CourseDocumentDto } from '../../../services/api';
import type { MindsEyeSubject } from '../../../hooks/useMindsEyeLaunch';
import type { GenerateMoreController } from '../../../hooks/useGenerateMoreProblems';

interface TrackDocsBinding {
  documents: CourseDocumentDto[];
  readingDoc: CourseDocumentDto | null;
  setReadingDoc: (doc: CourseDocumentDto | null) => void;
  isIngestModalOpen: boolean;
  setIsIngestModalOpen: (open: boolean) => void;
  ingestFile: File | null;
  setIngestFile: (file: File | null) => void;
  easyCount: number;
  setEasyCount: (n: number) => void;
  mediumCount: number;
  setMediumCount: (n: number) => void;
  hardCount: number;
  setHardCount: (n: number) => void;
  superHardCount?: number;
  setSuperHardCount?: (n: number) => void;
  isIngesting: boolean;
  ingestStatusText: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  deleteDocModal: { isOpen: boolean; docId: string; docTitle: string };
  generateMore: GenerateMoreController;
  openDeleteDocModal: (id: string, title: string) => void;
  closeDeleteDocModal: () => void;
  confirmDeleteDocument: () => Promise<void>;
}

interface TrackWorkspaceShellProps {
  trackName: string;
  courseTitle?: string;
  coursePlatform?: string;
  sidebarProps: TrackSidebarProps;
  hideSidebar?: boolean;
  isLoading: boolean;
  loadingText: string;
  hasActiveItem: boolean;
  emptyState: {
    icon: React.ReactNode;
    title: string;
    subtitle: string;
    ctaLabel: string;
    showUploadedDocs?: boolean;
    secondaryAction?: { label: string; onClick: () => void };
  };
  splitStorageKey: string;
  leftPane: React.ReactNode;
  rightPane: React.ReactNode;
  docsHook: TrackDocsBinding;
  ingestConfig: {
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    dropzoneLabel?: string;
    dropzoneTitle: string;
    dropzoneHint: string;
    accept?: string;
    acceptedExtensions?: string[];
    readySubtitle: string;
    difficultyLabel: string;
    loadingFallbackText: string;
    submitLabel: string;
    submittingLabel: string;
    documentsHeading?: string;
    docCountUnit?: string;
    deleteTooltip?: string;
    statusMessage?: string;
    showDocumentsList?: boolean;
    onSubmit: (e?: React.FormEvent) => void;
  };
  mindsEye?: {
    launch: { problem: MindsEyeSubject } | null;
    payload: { contextText: string; documentText: string } | null;
    onClose: () => void;
    onOpenCodeEditor?: (snippet: string) => void;
  };
}

export const TrackWorkspaceShell: React.FC<TrackWorkspaceShellProps> = ({
  trackName,
  courseTitle,
  coursePlatform = 'BuildStackLab',
  sidebarProps,
  hideSidebar = false,
  isLoading,
  loadingText,
  hasActiveItem,
  emptyState,
  splitStorageKey,
  leftPane,
  rightPane,
  docsHook,
  ingestConfig,
  mindsEye,
}) => (
  <div className="track-workspace-root">
    {!hideSidebar && <TrackSidebar {...sidebarProps} />}

    {hasActiveItem ? (
      <div className="track-workspace-main">
        <ResizableSplitPane
          direction="horizontal"
          defaultRatio={46}
          storageKey={splitStorageKey}
          firstPane={leftPane}
          secondPane={rightPane}
        />
      </div>
    ) : (
      <div className="track-empty-state">
        {isLoading ? (
          <>
            <Loader2 size={24} className="animate-spin" color="#000000" />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>{loadingText}</span>
          </>
        ) : (
          <>
            {emptyState.icon}
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>{emptyState.title}</div>
            <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '360px', margin: 0 }}>{emptyState.subtitle}</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => docsHook.setIsIngestModalOpen(true)}
                className="bsl-btn bsl-btn-primary"
                style={{ padding: '8px 16px', fontSize: '12px' }}
              >
                <Sparkles size={14} />
                <span>{emptyState.ctaLabel}</span>
              </button>
              {emptyState.secondaryAction && (
                <button
                  type="button"
                  onClick={emptyState.secondaryAction.onClick}
                  className="bsl-btn bsl-btn-secondary"
                  style={{ padding: '8px 14px', fontSize: '12px' }}
                >
                  <span>{emptyState.secondaryAction.label}</span>
                </button>
              )}
            </div>

            {emptyState.showUploadedDocs && docsHook.documents.length > 0 && (
              <div style={{ marginTop: '16px', width: '380px', maxWidth: '90%' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Uploaded Literature ({docsHook.documents.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {docsHook.documents.map((doc) => (
                    <div key={doc.id} className="track-doc-chip" style={{ backgroundColor: '#FFFFFF' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', flex: 1, minWidth: 0 }}>
                        <FileText size={13} color="#000000" style={{ flexShrink: 0 }} />
                        <span style={{ fontWeight: 600, color: '#1E293B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {doc.title}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => docsHook.generateMore.openModal(doc)}
                          title={`Generate more distinct problems from "${doc.title}"`}
                          className="track-icon-btn"
                        >
                          <Sparkles size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => docsHook.openDeleteDocModal(doc.id, doc.title)}
                          title={`Delete "${doc.title}" and remove its generated labs`}
                          className="track-icon-btn track-icon-btn--danger"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    )}

    <DocumentIngestModal
      isOpen={docsHook.isIngestModalOpen}
      onClose={() => docsHook.setIsIngestModalOpen(false)}
      title={ingestConfig.title}
      subtitle={ingestConfig.subtitle}
      icon={ingestConfig.icon}
      dropzoneLabel={ingestConfig.dropzoneLabel}
      dropzoneTitle={ingestConfig.dropzoneTitle}
      dropzoneHint={ingestConfig.dropzoneHint}
      accept={ingestConfig.accept}
      acceptedExtensions={ingestConfig.acceptedExtensions}
      readySubtitle={ingestConfig.readySubtitle}
      difficultyLabel={ingestConfig.difficultyLabel}
      loadingFallbackText={ingestConfig.loadingFallbackText}
      submitLabel={ingestConfig.submitLabel}
      submittingLabel={ingestConfig.submittingLabel}
      documents={docsHook.documents}
      documentsHeading={ingestConfig.documentsHeading}
      docCountUnit={ingestConfig.docCountUnit}
      deleteTooltip={ingestConfig.deleteTooltip}
      onGenerateMoreProblems={ingestConfig.showDocumentsList ? docsHook.generateMore.openModal : undefined}
      onDeleteDocument={ingestConfig.showDocumentsList ? docsHook.openDeleteDocModal : undefined}
      ingestFile={docsHook.ingestFile}
      setIngestFile={docsHook.setIngestFile}
      easyCount={docsHook.easyCount}
      setEasyCount={docsHook.setEasyCount}
      mediumCount={docsHook.mediumCount}
      setMediumCount={docsHook.setMediumCount}
      hardCount={docsHook.hardCount}
      setHardCount={docsHook.setHardCount}
      superHardCount={docsHook.superHardCount}
      setSuperHardCount={docsHook.setSuperHardCount}
      isIngesting={docsHook.isIngesting}
      ingestStatusText={docsHook.ingestStatusText}
      fileInputRef={docsHook.fileInputRef}
      onSubmit={ingestConfig.onSubmit}
    />

    {docsHook.readingDoc && (
      <PdfReaderModal
        isOpen={Boolean(docsHook.readingDoc)}
        onClose={() => docsHook.setReadingDoc(null)}
        document={docsHook.readingDoc}
        courseTitle={courseTitle || trackName}
        coursePlatform={coursePlatform}
      />
    )}

    <DeleteDocumentModal
      isOpen={docsHook.deleteDocModal.isOpen}
      onClose={docsHook.closeDeleteDocModal}
      onConfirm={docsHook.confirmDeleteDocument}
      documentTitle={docsHook.deleteDocModal.docTitle}
      trackName={trackName}
    />

    <GenerateMoreProblemsModal
      document={docsHook.generateMore.targetDoc}
      isGenerating={docsHook.generateMore.isGenerating}
      errorMessage={docsHook.generateMore.errorMessage}
      onClose={docsHook.generateMore.closeModal}
      onSubmit={docsHook.generateMore.submit}
    />

    {mindsEye?.launch && mindsEye.payload && (
      <MindsEyeModal
        isOpen={true}
        onClose={mindsEye.onClose}
        problemId={mindsEye.launch.problem.id}
        selectedContent={mindsEye.launch.problem.title}
        contextText={mindsEye.payload.contextText}
        documentTitle={mindsEye.launch.problem.title}
        documentText={mindsEye.payload.documentText}
        onOpenCodeEditor={mindsEye.onOpenCodeEditor}
      />
    )}
  </div>
);

export default TrackWorkspaceShell;
