import React, { useState } from 'react';
import { Database, ShieldCheck, CheckCircle2 } from 'lucide-react';
import LeetCodeEditor from '../CodeEditor/LeetCodeEditor';
import ProblemTagBar from '../Common/ProblemTagBar';
import SubmissionsHistoryPanel from '../Common/SubmissionsHistoryPanel';
import ResizableSplitPane from '../Common/ResizableSplitPane';
import WorkspaceTabBar from './shared/WorkspaceTabBar';
import TrackTestConsole from './shared/TrackTestConsole';
import TrackWorkspaceShell from './shared/TrackWorkspaceShell';
import type { ProblemDto } from '../../services/api';
import type { HostedTrackWorkspaceProps } from '../../utils/labTracks';
import { useAuth } from '../../context/useAuth';
import { useProblemTags } from '../../hooks/useProblemTags';
import { useTrackCatalog } from '../../hooks/useTrackCatalog';
import { useTrackDocuments } from '../../hooks/useTrackDocuments';
import { useSubmissionsHistory } from '../../hooks/useSubmissionsHistory';
import { useCodeDraftPersistence } from '../../hooks/useCodeDraftPersistence';
import { useCodeExecution } from '../../hooks/useCodeExecution';
import { cleanLatexMath, getTrackStarterTemplate } from '../../utils/starterTemplates';
import { getDifficultyStyle } from '../../utils/badgeStyles';

export interface DatabaseChallenge {
  id: string;
  title: string;
  slug?: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD';
  category:
    | 'Indexing & Storage'
    | 'Durability & ACID'
    | 'Caching & In-Memory'
    | 'Transaction Isolation'
    | 'Storage Engines'
    | 'Query Engine'
    | string;
  description: string;
  invariants: string[];
  sampleOutput?: string;
  testHarnessCode?: string;
  starterTemplates: Record<string, string>;
  isAiGenerated?: boolean;
  documentId?: string;
  courseId?: string;
}

const mapDatabaseProblem = (p: ProblemDto): DatabaseChallenge => ({
  id: p.id,
  title: cleanLatexMath(p.title),
  slug: p.slug,
  difficulty: p.difficulty,
  category: p.category || 'Indexing & Storage',
  description: cleanLatexMath(p.description),
  invariants: (p.invariants || []).map(cleanLatexMath),
  sampleOutput: p.testHarnessCode || undefined,
  testHarnessCode: p.testHarnessCode,
  starterTemplates: p.starterTemplates || {},
  isAiGenerated: true,
  documentId: p.documentId,
  courseId: p.courseId,
});

const getDatabaseStarter = (ch: DatabaseChallenge | null, lang: string) =>
  getTrackStarterTemplate('DATABASE', ch, lang);

export const DatabaseEnginesWorkspace: React.FC<HostedTrackWorkspaceProps> = ({
  courseId,
  courseTitle,
  coursePlatform,
  onRefreshUserStats,
  onProblemCountChange,
  userStats: propUserStats,
  hideSidebar = false,
  externalSelectedItemId,
  externalProblems,
}) => {
  const { user } = useAuth();
  const userPrefix = user?.id || 'guest';
  const [specTab, setSpecTab] = useState<'spec' | 'invariants' | 'submissions'>('spec');

  const catalog = useTrackCatalog<DatabaseChallenge>({
    courseId,
    track: 'DATABASE',
    scope: 'database',
    userPrefix,
    propUserStats,
    mapProblem: mapDatabaseProblem,
    externalSelectedItemId,
    externalProblems,
    onProblemsMutated: onProblemCountChange,
  });

  const docs = useTrackDocuments({
    courseId,
    track: 'DATABASE',
    stripExtension: true,
    enabled: !hideSidebar,
    onProblemsRefresh: catalog.fetchItems,
    onProblemCountChange,
    onRefreshUserStats,
  });

  const subs = useSubmissionsHistory(catalog.currentItem?.id);

  const drafts = useCodeDraftPersistence({
    storageScope: 'db',
    item: catalog.currentItem,
    userId: user?.id,
    userPrefix,
    submissions: subs.submissions,
    getStarterTemplate: getDatabaseStarter,
  });

  const exec = useCodeExecution({
    problemId: catalog.currentItem?.id,
    language: drafts.language,
    code: drafts.code,
    runErrorFallback: 'Code execution failed or connection timed out.',
    submitErrorFallback: 'Submission failed or connection timed out.',
    onAfterSubmit: async (res) => {
      await Promise.all([subs.fetchSubmissions(), catalog.fetchUserStats()]);
      onRefreshUserStats?.();
      if (res.status === 'ACCEPTED') setSpecTab('submissions');
    },
  });

  const tags = useProblemTags();
  const ch = catalog.currentItem;
  const diffStyle = getDifficultyStyle(ch?.difficulty);

  const leftPane = ch ? (
    <div className="track-panel-card">
      <WorkspaceTabBar
        variant="pill"
        activeTab={specTab}
        onChange={setSpecTab}
        tabs={[
          { id: 'spec', label: 'Specification' },
          { id: 'invariants', label: 'Storage Invariants & ACID' },
          { id: 'submissions', label: 'Submissions', badge: subs.submissions.length > 0 ? subs.submissions.length : undefined },
        ]}
      />

      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px' }}>
        {specTab === 'spec' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: diffStyle.text, backgroundColor: diffStyle.bg, border: `1px solid ${diffStyle.border}`, padding: '2px 8px', borderRadius: '4px' }}>
                {ch.difficulty}
              </span>
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#059669', backgroundColor: '#ECFDF5', padding: '2px 8px', borderRadius: '4px', border: '1px solid #A7F3D0' }}>
                {ch.category}
              </span>
              <ProblemTagBar
                appliedTags={tags.getTagsForProblem(ch.id)}
                availableTags={tags.availableTags}
                systemTags={tags.systemTags}
                onToggleTag={(t) => tags.toggleTag(ch.id, t)}
                onAddTag={(t) => tags.setProblemTag(ch.id, t, true)}
                onDeleteTagGlobally={tags.deleteTagGlobally}
              />
            </div>

            <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#0F172A', marginBottom: '12px' }}>{ch.title}</h2>
            <div style={{ fontSize: '13px', lineHeight: 1.65, color: '#334155', whiteSpace: 'pre-wrap', marginBottom: '20px' }}>
              {ch.description}
            </div>

            {ch.invariants.length > 0 && (
              <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#0F172A', marginBottom: '8px' }}>
                  <ShieldCheck size={14} color="#000000" />
                  <span>Storage Invariants & ACID Contract</span>
                </div>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#191919', lineHeight: 1.55 }}>
                  {ch.invariants.map((inv, i) => (
                    <li key={i} style={{ marginBottom: '4px' }}>{inv}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {specTab === 'invariants' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
              <ShieldCheck size={16} color="#000000" />
              <span style={{ fontSize: '14px', fontWeight: 800, color: '#191919' }}>Engine Rules & ACID Invariants</span>
            </div>

            {ch.invariants.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {ch.invariants.map((inv, i) => (
                  <div key={i} style={{ padding: '12px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '8px', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                    <CheckCircle2 size={15} color="#000000" style={{ marginTop: '2px', flexShrink: 0 }} />
                    <div style={{ fontSize: '12.5px', color: '#191919', lineHeight: 1.5, fontWeight: 500 }}>{inv}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
                No explicit invariants specified for this challenge.
              </div>
            )}
          </div>
        )}

        {specTab === 'submissions' && (
          <SubmissionsHistoryPanel
            submissions={subs.submissions}
            isLoading={subs.isLoadingSubmissions}
            expandedSubId={subs.expandedSubId}
            onToggleExpand={(id) => subs.setExpandedSubId((prev) => (prev === id ? null : id))}
            copiedSubId={subs.copiedSubId}
            onCopyCode={subs.handleCopySubCode}
            onRefresh={subs.fetchSubmissions}
            onRestoreCode={drafts.handleRestoreCode}
            subtitleSubject="this database lab"
            emptyHint="Write your storage engine implementation in the editor and click Submit Engine to run the judge."
          />
        )}
      </div>
    </div>
  ) : null;

  const rightPane = ch ? (
    <ResizableSplitPane
      direction="vertical"
      defaultRatio={64}
      storageKey="split_db_editor"
      firstPane={
        <div className="track-panel-card">
          <LeetCodeEditor
            key={ch.id}
            code={drafts.code}
            setCode={drafts.handleCodeChange}
            language={drafts.language}
            setLanguage={drafts.handleLanguageChange}
            onResetToStarter={drafts.handleResetToStarter}
            saveStatus={drafts.editorSaveStatus}
            problemTitle={ch.title}
          />
        </div>
      }
      secondPane={
        <TrackTestConsole
          consoleTab={exec.consoleTab}
          onTabChange={exec.setConsoleTab}
          isRunning={exec.isRunning}
          isSubmitting={exec.isSubmitting}
          hasTarget={Boolean(ch)}
          activeResult={exec.activeResult}
          lastAction={exec.lastAction}
          onRun={exec.handleRun}
          onSubmit={exec.handleSubmit}
          runLabel="Run Engine Tests"
          runningLabel="Executing..."
          submitLabel="Submit Engine"
          submittingLabel="Evaluating..."
          scenariosTabLabel="Invariants & Scenarios"
          acceptedHeadline="ALL STORAGE INVARIANTS & ACID CHECKS VERIFIED (PASSED)"
          loadingSteps={[
            'Compiling storage engine primitives and running test harnesses...',
            'Stress testing transactions, page splits, and crash recovery durability...',
          ]}
          emptyLines={['Click "Run Engine Tests" or "Submit Engine" to compile your storage code against the judge.']}
          harnessSpecText={
            ch.testHarnessCode ||
            'Operations: 10,000 writes, 50,000 range scans\nCrash Recovery: VERIFIED (0 corruption)\nResult: ACID_VERIFIED (PASSED)'
          }
        />
      }
    />
  ) : null;

  return (
    <TrackWorkspaceShell
      trackName="Database & Storage Engines"
      courseTitle={courseTitle || courseId}
      coursePlatform={coursePlatform}
      hideSidebar={hideSidebar}
      isLoading={catalog.isLoading}
      loadingText="Loading Database & Storage Engines..."
      hasActiveItem={Boolean(ch)}
      splitStorageKey="split_db_main"
      leftPane={leftPane}
      rightPane={rightPane}
      docsHook={docs}
      emptyState={{
        icon: <Database size={36} color="#CBD5E1" />,
        title: 'No Database Engine Challenges Available',
        subtitle: 'Ingest a database internals paper or chapter to generate B+ Tree, WAL, and MVCC challenges.',
        ctaLabel: 'Ingest DB Paper',
      }}
      ingestConfig={{
        title: 'Ingest DB / Storage Literature',
        subtitle: 'Generate dynamic B+ Tree, WAL, and engine labs from literature',
        icon: <Database size={18} />,
        dropzoneLabel: 'Upload Paper or Textbook Chapter (.pdf)',
        dropzoneTitle: 'Click to select document or paper PDF',
        dropzoneHint: 'Supports PDF database papers, book chapters, or engine notes',
        readySubtitle: 'Click to replace',
        difficultyLabel: 'Challenge Difficulty Distribution',
        loadingFallbackText: 'Ingesting paper and extracting storage engine concepts...',
        submitLabel: 'Ingest & Generate Labs',
        submittingLabel: 'Generating Labs...',
        onSubmit: (e) => docs.handleIngestSubmit(e, 'Analyzing storage paper and generating engine challenges...'),
      }}
      sidebarProps={{
        trackTitle: 'Database & Storage Engines',
        trackSubtitle: 'B+ Trees, Buffer Pools, Write-Ahead Logging (WAL), and MVCC isolation.',
        trackIcon: <Database size={16} color="#000000" />,
        trackBadge: 'Track 3',
        solvedCount: catalog.solvedCount,
        totalCount: catalog.items.length,
        showProgressBar: true,
        ingestButtonText: '+ Ingest DB / Storage Literature',
        onIngestClick: () => docs.setIsIngestModalOpen(true),
        documents: docs.documents.map((doc) => ({
          id: doc.id,
          title: doc.title,
          filename: doc.filename,
          problemCount: doc.problems?.length || doc.problemIds?.length || catalog.docProblemCounts.get(doc.id) || 0,
        })),
        onReadDocument: docs.handleReadDocumentById,
        onDownloadDocument: docs.handleDownloadDocument,
        onGenerateMoreProblems: docs.openGenerateMoreById,
        onDeleteDocument: docs.openDeleteDocModal,
        searchQuery: catalog.searchQuery,
        onSearchChange: catalog.setSearchQuery,
        searchPlaceholder: 'Search B+ trees, WAL, MVCC...',
        categories: catalog.categories,
        selectedCategory: catalog.selectedCategory,
        onSelectCategory: catalog.setSelectedCategory,
        selectedTagFilter: tags.selectedTagFilter,
        onSelectTagFilter: tags.setSelectedTagFilter,
        availableTags: tags.availableTags,
        items: catalog.filteredItems.map((item) => ({
          id: item.id,
          title: item.title,
          category: item.category,
          difficulty: item.difficulty,
          isSolved: catalog.solvedSet.has(item.id),
          tags: tags.getTagsForProblem(item.id),
          documentId: item.documentId,
        })),
        selectedItemId: catalog.selectedId,
        onSelectItem: (id) => {
          drafts.flushPendingDraft(false);
          catalog.selectId(id);
        },
        isLoading: catalog.isLoading,
        loadingMessage: 'Loading Database track...',
        emptyMessage:
          catalog.items.length === 0
            ? 'No database labs available yet. Ingest a DB chapter above to generate dynamic labs.'
            : 'No database labs match your search filter.',
      }}
    />
  );
};

export default DatabaseEnginesWorkspace;
