import React, { useState, useCallback } from 'react';
import LeetCodeNavbar from './Navbar/LeetCodeNavbar';
import ProblemDescription from './ProblemDescription/ProblemDescription';
import LeetCodeEditor from './CodeEditor/LeetCodeEditor';
import TestcaseConsole from './TestcaseConsole/TestcaseConsole';
import TrackSidebar from './Sidebar/TrackSidebar';
import ResizableSplitPane from './Common/ResizableSplitPane';
import CourseraHomePage from './Home/CourseraHomePage';
import SystemsInternalsWorkspace from './Tracks/SystemsInternalsWorkspace';
import DatabaseEnginesWorkspace from './Tracks/DatabaseEnginesWorkspace';
import SystemDesignWorkspace from './Tracks/SystemDesignWorkspace';
import SdkEngineeringWorkspace from './Tracks/SdkEngineeringWorkspace';
import { LeetCodeLayoutModals } from './LeetCodeLayoutModals';
import { SavedWhiteboardLibrary } from './WhiteboardLibrary/SavedWhiteboardLibrary';
import { WhiteboardChatStudio } from './WhiteboardStudio/WhiteboardChatStudio';
import {
  LAB_TRACK_OPTIONS,
  LabTrackId,
  HostedTrackWorkspaceProps,
  getLabTrackMeta,
} from '../utils/labTracks';
import { Code2, GraduationCap, Sparkles, Loader2, Pencil, FilePlus2, X } from 'lucide-react';
import api, { ProblemDto, CourseDto, UserDto } from '../services/api';
import { useAuth } from '../context/useAuth';
import { safeStorageSet } from '../utils/safeStorage';
import { useProblemTags } from '../hooks/useProblemTags';
import { useSidebarCollapse } from '../hooks/useSidebarCollapse';
import { useMindsEyeLaunch } from '../hooks/useMindsEyeLaunch';
import { useWorkspaceCatalog } from '../hooks/useWorkspaceCatalog';
import { useAlgoProblemSession } from '../hooks/useAlgoProblemSession';
import { useProblemExecution } from '../hooks/useProblemExecution';
import { useUnifiedIngestion } from '../hooks/useUnifiedIngestion';
import { useResearchPaperGenerator } from '../hooks/useResearchPaperGenerator';

const HOSTED_TRACK_WORKSPACES: Partial<Record<LabTrackId, React.ComponentType<HostedTrackWorkspaceProps>>> = {
  SYSTEMS: SystemsInternalsWorkspace,
  DATABASE: DatabaseEnginesWorkspace,
  SYS_DESIGN: SystemDesignWorkspace,
  SDK: SdkEngineeringWorkspace,
};

interface LeetCodeWorkspaceProps {
  user: UserDto | null;
  userPrefix: string;
}

const LeetCodeWorkspace: React.FC<LeetCodeWorkspaceProps> = ({ user, userPrefix }) => {
  const [viewMode, setViewMode] = useState<'home' | 'workspace' | 'whiteboard'>(() => {
    try {
      if (sessionStorage.getItem('bsl_pending_upgrade') === 'pro') {
        return 'whiteboard';
      }
      const saved = localStorage.getItem('learning_view_mode');
      return saved === 'workspace' || saved === 'whiteboard' ? saved : 'home';
    } catch {
      return 'home';
    }
  });
  const [whiteboardReturnView, setWhiteboardReturnView] = useState<'home' | 'workspace'>('home');
  const [isCatalogOpen, setIsCatalogOpen] = useState<boolean>(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isWhiteboardsOpen, setIsWhiteboardsOpen] = useState<boolean>(false);
  const [editingCourse, setEditingCourse] = useState<CourseDto | null>(null);

  const catalog = useWorkspaceCatalog(userPrefix);
  const session = useAlgoProblemSession({
    user,
    userPrefix,
    activeCourseId: catalog.activeCourseId,
    activeCourseIdRef: catalog.activeCourseIdRef,
    problemsList: catalog.problemsList,
    trackScopedProblems: catalog.trackScopedProblems,
    isLoadingProblems: catalog.isLoadingProblems,
  });

  const execution = useProblemExecution({
    currentProblemId: session.currentProblemId,
    problem: session.problem,
    language: session.language,
    code: session.code,
    testCases: session.testCases,
    setTestCases: session.setTestCases,
    setSubmissions: session.setSubmissions,
    activeEditorRef: session.activeEditorRef,
    flushBeforeRun: session.flushBeforeRun,
    fetchUserStats: catalog.fetchUserStats,
    setLeftTab: session.setLeftTab,
    initialSubmission: session.submissions[0] || null,
  });

  const ingestion = useUnifiedIngestion({
    activeCourseIdRef: catalog.activeCourseIdRef,
    labTrackFilter: catalog.labTrackFilter,
    setLabTrackFilter: catalog.setLabTrackFilter,
    readingDoc: catalog.readingDoc,
    setReadingDoc: catalog.setReadingDoc,
    fetchProblemsCatalog: catalog.fetchProblemsCatalog,
    fetchCourseDocuments: catalog.fetchCourseDocuments,
    fetchUserStats: catalog.fetchUserStats,
    setSidebarRefreshKey: catalog.setSidebarRefreshKey,
    handleSelectProblem: session.handleSelectProblem,
  });

  const researchPaper = useResearchPaperGenerator({
    activeCourseIdRef: catalog.activeCourseIdRef,
    labTrackFilter: catalog.labTrackFilter,
    setLabTrackFilter: catalog.setLabTrackFilter,
    setReadingDoc: catalog.setReadingDoc,
    fetchProblemsCatalog: catalog.fetchProblemsCatalog,
    fetchCourseDocuments: catalog.fetchCourseDocuments,
    fetchUserStats: catalog.fetchUserStats,
    setSidebarRefreshKey: catalog.setSidebarRefreshKey,
    handleSelectProblem: session.handleSelectProblem,
  });

  const mindsEye = useMindsEyeLaunch(session.problem?.id, session.testCases);
  const { isCollapsed: isSidebarCollapsed, setCollapsed: handleToggleSidebar } = useSidebarCollapse({
    enableKeyboardShortcut: true,
  });
  const tags = useProblemTags();

  const handleViewModeChange = (mode: 'home' | 'workspace' | 'whiteboard') => {
    session.flushPendingDraft(false);
    if (mode === 'whiteboard' && viewMode !== 'whiteboard') {
      setWhiteboardReturnView(viewMode);
    }
    setViewMode(mode);
    safeStorageSet('learning_view_mode', mode);
  };

  const handleSelectLabTrackFilter = (next: 'ALL' | LabTrackId) => {
    session.flushPendingDraft(false);
    catalog.setLabTrackFilter(next);
    catalog.setAlgoSelectedCategory('ALL');
    safeStorageSet('learning_lab_track_filter', next);
  };

  const handleSelectCourse = useCallback(
    (courseId: string) => {
      session.resetSessionOnCourseChange();
      catalog.selectCourseInCatalog(courseId);
    },
    [session, catalog]
  );

  const stepProblem = (delta: number) => {
    const list = catalog.trackScopedProblems;
    if (list.length === 0) return;
    const idx = list.findIndex((p) => p.id === session.currentProblemId);
    const nextIdx = (idx + delta + list.length) % list.length;
    session.handleSelectProblem(list[nextIdx].id);
  };

  const handleRandomProblem = () => {
    const list = catalog.trackScopedProblems;
    if (list.length <= 1) return;
    const others = list.filter((p) => p.id !== session.currentProblemId);
    const pick = others[Math.floor(Math.random() * others.length)];
    if (pick) session.handleSelectProblem(pick.id);
  };

  const handleProblemCreated = (newProblem: ProblemDto) => {
    void catalog.fetchProblemsCatalog();
    void catalog.fetchUserStats();
    session.handleSelectProblem(newProblem.id);
  };

  const selectedCatalogItem = catalog.resolveSelectedCatalogItem(session.currentProblemId);
  const selectedTrack: LabTrackId = catalog.getTrackForItem(selectedCatalogItem);
  const HostedWorkspace = HOSTED_TRACK_WORKSPACES[selectedTrack];

  if (viewMode === 'whiteboard') {
    return (
      <WhiteboardChatStudio
        onBack={() => handleViewModeChange(whiteboardReturnView)}
      />
    );
  }

  if (viewMode === 'home') {
    return (
      <CourseraHomePage
        onSelectCourse={async (courseId) => {
          handleSelectCourse(courseId);
          handleViewModeChange('workspace');
          await Promise.all([catalog.fetchCourses(), catalog.fetchUserStats()]);
          catalog.setSidebarRefreshKey((k) => k + 1);
        }}
        onOpenWhiteboardStudio={() => handleViewModeChange('whiteboard')}
        userStats={catalog.userStats}
        onCoursesChanged={catalog.fetchCourses}
        onRefreshStats={() => {
          void catalog.fetchUserStats();
          void catalog.fetchProblemsCatalog();
        }}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100vw', backgroundColor: '#F5F7FA', color: '#1E293B', overflow: 'hidden', fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" }}>
      <LeetCodeNavbar
        onRun={execution.handleRun}
        onSubmit={execution.handleSubmit}
        isRunning={execution.isRunning}
        executionType={execution.executionType}
        onOpenMindsEye={() => {
          if (session.problem) void mindsEye.openMindsEye(session.problem);
        }}
        onOpenProblemCatalog={() => setIsCatalogOpen(true)}
        onPrevProblem={() => stepProblem(-1)}
        onNextProblem={() => stepProblem(1)}
        onRandomProblem={handleRandomProblem}
        onBackToHome={() => handleViewModeChange('home')}
        currentProblemTitle={selectedCatalogItem?.title || session.problem?.title}
        userStats={catalog.userStats}
        isCurrentProblemSolved={catalog.solvedSet.has(session.currentProblemId)}
        hasActiveEditor={Boolean(session.problem && selectedCatalogItem && selectedTrack === 'ALGORITHMS')}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={handleToggleSidebar}
        onOpenWhiteboardLibrary={() => setIsWhiteboardsOpen(true)}
        onOpenWhiteboardStudio={() => handleViewModeChange('whiteboard')}
      />

      <div style={{ flex: 1, minHeight: 0, height: 'calc(100vh - 52px)', display: 'flex', backgroundColor: '#F7F6F5', overflow: 'hidden' }}>
        <TrackSidebar
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
          trackTitle="Engineering Labs"
          trackSubtitle={
            catalog.labTrackFilter === 'ALL'
              ? 'All ingested PDFs & labs across DSA, Systems, Database, SysDesign & SDK.'
              : getLabTrackMeta(catalog.labTrackFilter).description
          }
          trackIcon={<Sparkles size={15} color="#000000" />}
          trackBadge={catalog.labTrackFilter === 'ALL' ? 'Unified' : getLabTrackMeta(catalog.labTrackFilter).badge}
          solvedCount={catalog.solvedTrackCount}
          totalCount={catalog.trackScopedProblems.length}
          showProgressBar={true}
          ingestButtonText="Ingest PDF"
          onIngestClick={() => ingestion.openIngestModal()}
          secondaryActionButton={{
            label: 'Generate PDF',
            title: 'Generate a research paper PDF from screenshot or PDF and upload to this course',
            icon: <FilePlus2 size={13} />,
            onClick: researchPaper.openModal,
          }}
          documents={catalog.courseDocuments.map((doc) => ({
            id: doc.id,
            title: doc.title,
            filename: doc.filename,
            problemCount: doc.problems?.length || doc.problemIds?.length || catalog.docProblemCounts.get(doc.id) || 0,
          }))}
          onReadDocument={(doc) => {
            const found = catalog.courseDocuments.find((d) => d.id === doc.id);
            if (found) catalog.setReadingDoc(found);
          }}
          onGenerateMoreProblems={(doc) => {
            const found = catalog.courseDocuments.find((d) => d.id === doc.id);
            if (found) ingestion.generateMore.openModal(found);
          }}
          onDownloadDocument={(doc) => {
            if (catalog.activeCourseIdRef.current) {
              const url = api.getDocumentFileUrl(catalog.activeCourseIdRef.current, doc.id, true);
              void api.downloadAuthorizedFile(url, doc.filename || `${doc.title || doc.id}.pdf`);
            }
          }}
          onDeleteDocument={(docId, docTitle) => ingestion.setDeleteDocModal({ isOpen: true, docId, docTitle })}
          searchQuery={catalog.algoSearchQuery}
          onSearchChange={catalog.setAlgoSearchQuery}
          searchPlaceholder="Search labs across all tracks..."
          trackFilter={{
            options: [
              { id: 'ALL', label: 'All', count: catalog.problemsList.length },
              ...LAB_TRACK_OPTIONS.map((t) => ({
                id: t.id,
                label: t.shortLabel,
                count: catalog.trackCounts[t.id],
              })),
            ],
            selected: catalog.labTrackFilter,
            onSelect: (id) => handleSelectLabTrackFilter(id as 'ALL' | LabTrackId),
          }}
          categories={catalog.labCategories}
          selectedCategory={catalog.algoSelectedCategory}
          onSelectCategory={catalog.setAlgoSelectedCategory}
          selectedTagFilter={tags.selectedTagFilter}
          onSelectTagFilter={tags.setSelectedTagFilter}
          availableTags={tags.availableTags}
          items={catalog.filteredSidebarProblems.map((p) => ({
            id: p.id,
            title: p.title,
            category: p.category,
            difficulty: p.difficulty,
            metaBadge: catalog.labTrackFilter === 'ALL' ? getLabTrackMeta(p.track).badge : undefined,
            isSolved: catalog.solvedSet.has(p.id),
            tags: tags.getTagsForProblem(p.id),
            documentId: p.documentId,
          }))}
          selectedItemId={session.currentProblemId}
          onSelectItem={session.handleSelectProblem}
          isLoading={catalog.isLoadingProblems}
          loadingMessage="Loading Engineering Labs..."
          emptyMessage={
            catalog.trackScopedProblems.length === 0
              ? 'No labs in this filter yet. Ingest a PDF or spec above and select a Lab Type.'
              : 'No labs match your filter.'
          }
          headerSlot={
            catalog.courses.length > 0 ? (
              <div style={{ padding: '8px 12px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                <GraduationCap size={14} color="#6B6966" style={{ flexShrink: 0 }} />
                <select
                  value={catalog.selectedCourseId || catalog.activeCourse?.id || ''}
                  onChange={(e) => handleSelectCourse(e.target.value)}
                  style={{ flex: 1, fontSize: '11px', fontWeight: 600, color: '#191919', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '4px 6px', backgroundColor: '#F7F6F5', outline: 'none', cursor: 'pointer', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {catalog.courses.map((c) => (
                    <option key={c.id} value={c.id} style={{ backgroundColor: '#FFFFFF', color: '#191919' }}>
                      {c.title}
                    </option>
                  ))}
                </select>
                {catalog.activeCourse && (
                  <button
                    type="button"
                    onClick={() => setEditingCourse(catalog.activeCourse)}
                    title={`Edit course (${catalog.activeCourse.platform || 'BuildStackLab'})`}
                    aria-label={`Edit ${catalog.activeCourse.title}`}
                    className="track-course-edit-btn"
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </div>
            ) : null
          }
        />

        {catalog.isLoadingProblems || (selectedTrack === 'ALGORITHMS' && Boolean(selectedCatalogItem) && session.isLoading && !session.problem) ? (
          <div className="track-empty-state">
            <Loader2 size={24} className="animate-spin" color="#000000" />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>Loading Engineering Labs...</span>
          </div>
        ) : !selectedCatalogItem ? (
          <div className="track-empty-state">
            <Code2 size={36} color="#CBD5E1" />
            <div style={{ fontSize: '15px', fontWeight: 700, color: '#191919' }}>
              {catalog.labTrackFilter === 'ALL'
                ? 'No Engineering Labs in This Course Yet'
                : `No ${getLabTrackMeta(catalog.labTrackFilter).shortLabel} Labs in This Course Yet`}
            </div>
            <p style={{ fontSize: '12px', color: '#6B6966', maxWidth: '400px', margin: 0 }}>
              Upload a PDF, RFC, design doc, or OpenAPI spec and choose your Lab Type (DSA, Systems, Database, System Design, or SDK).
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" onClick={() => ingestion.openIngestModal()} className="bsl-btn bsl-btn-primary" style={{ padding: '8px 16px', fontSize: '12px' }}>
                <Sparkles size={14} />
                <span>Ingest PDF / Spec</span>
              </button>
              <button type="button" onClick={researchPaper.openModal} className="bsl-btn bsl-btn-secondary" style={{ padding: '8px 14px', fontSize: '12px' }}>
                <FilePlus2 size={14} />
                <span>Generate Research Paper PDF</span>
              </button>
              {catalog.selectedCourseId !== 'course_sdk_engineering' && catalog.courses.some((c) => c.id === 'course_sdk_engineering') && (
                <button
                  type="button"
                  onClick={() => handleSelectCourse('course_sdk_engineering')}
                  className="bsl-btn bsl-btn-secondary"
                  style={{ padding: '8px 14px', fontSize: '12px' }}
                >
                  <span>Open Built-in SDK Curriculum</span>
                </button>
              )}
            </div>
          </div>
        ) : HostedWorkspace ? (
          <HostedWorkspace
            key={`hosted_${selectedTrack}_${catalog.selectedCourseId}`}
            hideSidebar
            externalSelectedItemId={selectedCatalogItem.id}
            externalProblems={catalog.problemsList}
            courseId={catalog.selectedCourseId}
            courseTitle={catalog.activeCourse?.title}
            coursePlatform={catalog.activeCourse?.platform}
            onRefreshUserStats={catalog.fetchUserStats}
            onProblemCountChange={() => void catalog.fetchProblemsCatalog()}
            onSelectStarterCourse={handleSelectCourse}
            userStats={catalog.userStats}
          />
        ) : session.problem ? (
          <div className="track-workspace-main">
            <ResizableSplitPane
              direction="horizontal"
              defaultRatio={46}
              storageKey="split_algo_main"
              firstPane={
                <div className="track-panel-card">
                  <ProblemDescription
                    problem={session.problem}
                    isLoading={session.isLoading}
                    submissions={session.submissions}
                    testCases={session.testCases}
                    userStats={catalog.userStats}
                    onRefreshSubmissions={execution.refreshSubmissions}
                    onOpenMindsEye={() => void mindsEye.openMindsEye(session.problem!)}
                    activeTab={session.leftTab}
                    onTabChange={session.setLeftTab}
                    onRestoreCode={session.handleRestoreSubmissionCode}
                    onSelectProblem={session.handleSelectProblem}
                    onRegenerateTestCases={() => session.problem?.id && execution.setIsRegenerateModalOpen(true)}
                    isRegeneratingTestCases={execution.isRegeneratingTestCases}
                    appliedTags={tags.getTagsForProblem(session.problem.id)}
                    availableTags={tags.availableTags}
                    systemTags={tags.systemTags}
                    onToggleTag={(tag) => tags.toggleTag(session.problem!.id, tag)}
                    onAddTag={(tag) => tags.setProblemTag(session.problem!.id, tag, true)}
                    onDeleteTagGlobally={tags.deleteTagGlobally}
                  />
                </div>
              }
              secondPane={
                <ResizableSplitPane
                  direction="vertical"
                  defaultRatio={64}
                  storageKey="split_algo_editor"
                  firstPane={
                    <div className="track-panel-card">
                      <LeetCodeEditor
                        key={session.problem.id || session.currentProblemId}
                        code={session.code}
                        setCode={session.handleCodeChange}
                        language={session.language}
                        setLanguage={session.handleLanguageChange}
                        onResetToStarter={session.handleResetToStarter}
                        saveStatus={session.isLoading && session.problem.id !== session.currentProblemId ? 'Loading...' : session.editorSaveStatus}
                        problemTitle={session.problem.title}
                        readOnly={session.isLoading && session.problem.id !== session.currentProblemId}
                      />
                    </div>
                  }
                  secondPane={
                    <div className="track-panel-card">
                      <TestcaseConsole
                        onRun={execution.handleRun}
                        onSubmit={execution.handleSubmit}
                        hasRun={execution.hasRun}
                        isRunning={execution.isRunning}
                        executionType={execution.executionType}
                        submissionResult={execution.submissionResult}
                        testCases={session.testCases}
                        onRegenerateTestCases={() => session.problem?.id && execution.setIsRegenerateModalOpen(true)}
                        isRegeneratingTestCases={execution.isRegeneratingTestCases}
                      />
                    </div>
                  }
                />
              }
            />
          </div>
        ) : null}
      </div>

      <LeetCodeLayoutModals
        isCatalogOpen={isCatalogOpen}
        onCloseCatalog={() => setIsCatalogOpen(false)}
        problemsList={catalog.problemsList}
        currentProblemId={session.currentProblemId}
        userStats={catalog.userStats}
        onSelectProblem={session.handleSelectProblem}
        isCreateModalOpen={isCreateModalOpen}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onCloseCreateModal={() => setIsCreateModalOpen(false)}
        onProblemCreated={handleProblemCreated}
        isAlgoIngestModalOpen={ingestion.isAlgoIngestModalOpen}
        onCloseIngestModal={() => ingestion.setIsAlgoIngestModalOpen(false)}
        ingestTrack={ingestion.ingestTrack}
        setIngestTrack={ingestion.setIngestTrack}
        courseDocuments={catalog.courseDocuments}
        algoIngestFile={ingestion.algoIngestFile}
        setAlgoIngestFile={ingestion.setAlgoIngestFile}
        algoEasyCount={ingestion.algoEasyCount}
        setAlgoEasyCount={ingestion.setAlgoEasyCount}
        algoMediumCount={ingestion.algoMediumCount}
        setAlgoMediumCount={ingestion.setAlgoMediumCount}
        algoHardCount={ingestion.algoHardCount}
        setAlgoHardCount={ingestion.setAlgoHardCount}
        algoSuperHardCount={ingestion.algoSuperHardCount}
        setAlgoSuperHardCount={ingestion.setAlgoSuperHardCount}
        isAlgoIngesting={ingestion.isAlgoIngesting}
        algoIngestStatusText={ingestion.algoIngestStatusText}
        algoFileInputRef={ingestion.algoFileInputRef}
        onStartUnifiedIngestion={ingestion.handleStartUnifiedIngestion}
        deleteDocModal={ingestion.deleteDocModal}
        onOpenDeleteDocModal={(docId, docTitle) => ingestion.setDeleteDocModal({ isOpen: true, docId, docTitle })}
        onCloseDeleteDocModal={() => ingestion.setDeleteDocModal({ isOpen: false, docId: '', docTitle: '' })}
        onConfirmDeleteDocument={ingestion.handleConfirmDeleteDocument}
        generateMore={ingestion.generateMore}
        readingDoc={catalog.readingDoc}
        onCloseReadingDoc={() => catalog.setReadingDoc(null)}
        activeCourse={catalog.activeCourse}
        mindsEye={mindsEye}
        onApplyMindsEyeCode={session.handleCodeChange}
        isRegenerateModalOpen={execution.isRegenerateModalOpen}
        onCloseRegenerateModal={() => execution.setIsRegenerateModalOpen(false)}
        onConfirmRegenerateTestCases={execution.handleConfirmRegenerateTestCases}
        problemTitle={session.problem?.title}
        editingCourse={editingCourse}
        onCloseEditingCourse={() => setEditingCourse(null)}
        setCourses={catalog.setCourses}
        regenerateToast={execution.regenerateToast}
        researchPaper={researchPaper}
        defaultAuthor={user?.fullName || 'BuildStackLab Researcher'}
      />

      {isWhiteboardsOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99980,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
          onClick={() => setIsWhiteboardsOpen(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '1160px',
              maxHeight: '90vh',
              backgroundColor: '#F7F6F5',
              borderRadius: '12px',
              border: '1px solid #E3E1DE',
              boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '12px 18px',
                backgroundColor: '#FFFFFF',
                borderBottom: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>
                Saved Whiteboards Library
              </span>
              <button
                type="button"
                onClick={() => setIsWhiteboardsOpen(false)}
                aria-label="Close Saved Whiteboards Library"
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: '4px', display: 'flex' }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
              <SavedWhiteboardLibrary />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const LeetCodeLayout: React.FC = () => {
  const { user } = useAuth();
  const userPrefix = user?.id ? user.id : 'guest';
  return <LeetCodeWorkspace key={userPrefix} user={user} userPrefix={userPrefix} />;
};

export default LeetCodeLayout;
