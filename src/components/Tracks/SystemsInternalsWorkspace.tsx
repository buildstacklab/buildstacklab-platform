import React, { useState } from 'react';
import { Cpu, Sparkles, ShieldCheck, FileText, Clock } from 'lucide-react';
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

export interface SystemsChallenge {
  id: string;
  title: string;
  slug?: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD';
  category: 'Concurrency' | 'Memory Management' | 'Kernel Primitives' | 'I/O & Scheduling' | string;
  description: string;
  invariants: string[];
  sampleOutput?: string;
  testHarnessCode?: string;
  starterTemplates: Record<string, string>;
  isAiGenerated?: boolean;
  documentId?: string;
  courseId?: string;
}

const mapSystemsProblem = (p: ProblemDto): SystemsChallenge => ({
  id: p.id,
  title: cleanLatexMath(p.title),
  slug: p.slug,
  difficulty: p.difficulty,
  category: p.category || 'General',
  description: cleanLatexMath(p.description),
  invariants: (p.invariants || []).map(cleanLatexMath),
  sampleOutput: p.testHarnessCode || undefined,
  testHarnessCode: p.testHarnessCode,
  starterTemplates: p.starterTemplates || {},
  isAiGenerated: true,
  documentId: p.documentId,
  courseId: p.courseId,
});

const getSystemsStarter = (ch: SystemsChallenge | null, lang: string) =>
  getTrackStarterTemplate('SYSTEMS', ch, lang);

export const SystemsInternalsWorkspace: React.FC<HostedTrackWorkspaceProps> = ({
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

  const catalog = useTrackCatalog<SystemsChallenge>({
    courseId,
    track: 'SYSTEMS',
    scope: 'systems',
    userPrefix,
    propUserStats,
    mapProblem: mapSystemsProblem,
    externalSelectedItemId,
    externalProblems,
    onProblemsMutated: onProblemCountChange,
  });

  const docs = useTrackDocuments({
    courseId,
    track: 'SYSTEMS',
    enabled: !hideSidebar,
    onProblemsRefresh: catalog.fetchItems,
    onProblemCountChange,
    onRefreshUserStats,
  });

  const subs = useSubmissionsHistory(catalog.currentItem?.id);

  const drafts = useCodeDraftPersistence({
    storageScope: 'systems',
    item: catalog.currentItem,
    userId: user?.id,
    userPrefix,
    submissions: subs.submissions,
    getStarterTemplate: getSystemsStarter,
  });

  const exec = useCodeExecution({
    problemId: catalog.currentItem?.id,
    language: drafts.language,
    code: drafts.code,
    defaultSubmitTab: 'scenarios',
    runErrorFallback: 'Failed to execute concurrency test runner',
    submitErrorFallback: 'Failed to grade submission on judge',
    onAfterSubmit: async () => {
      await Promise.all([subs.fetchSubmissions(), catalog.fetchUserStats()]);
      onRefreshUserStats?.();
      setSpecTab('submissions');
    },
  });

  const tags = useProblemTags();
  const ch = catalog.currentItem;
  const diffStyle = getDifficultyStyle(ch?.difficulty);

  const leftPane = ch ? (
    <div className="track-panel-card">
      <WorkspaceTabBar
        variant="underline"
        activeTab={specTab}
        onChange={setSpecTab}
        tabs={[
          { id: 'spec', label: 'Specification', icon: <FileText size={13} /> },
          { id: 'invariants', label: 'Kernel Invariants', icon: <ShieldCheck size={13} /> },
          { id: 'submissions', label: 'Submissions', icon: <Clock size={13} />, badge: subs.submissions.length },
        ]}
      />

      <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {specTab === 'spec' && (
          <>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px' }}>
                  {ch.category}
                </span>
                <span style={{ fontSize: '10px', fontWeight: 700, color: diffStyle.text }}>{ch.difficulty}</span>
                {ch.isAiGenerated && (
                  <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Sparkles size={10} color="#000000" /> Synthesized from OS Textbook
                  </span>
                )}
                <ProblemTagBar
                  appliedTags={tags.getTagsForProblem(ch.id)}
                  availableTags={tags.availableTags}
                  systemTags={tags.systemTags}
                  onToggleTag={(t) => tags.toggleTag(ch.id, t)}
                  onAddTag={(t) => tags.setProblemTag(ch.id, t, true)}
                  onDeleteTagGlobally={tags.deleteTagGlobally}
                />
              </div>

              <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: 0, letterSpacing: '-0.3px' }}>
                {ch.title}
              </h2>
            </div>

            <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {ch.description}
            </div>

            {ch.invariants.length > 0 && (
              <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                  <ShieldCheck size={16} color="#000000" />
                  <h4 style={{ fontSize: '12px', fontWeight: 700, color: '#191919', margin: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Kernel Invariants & Guarantees
                  </h4>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {ch.invariants.map((inv, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '11px', color: '#191919' }}>
                      <span style={{ color: '#000000', fontWeight: 800 }}>•</span>
                      <span>{inv}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {ch.sampleOutput && (
              <div>
                <h4 style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Target Stress Test Benchmark
                </h4>
                <pre style={{ backgroundColor: '#F7F6F5', color: '#191919', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '10px 12px', fontSize: '11px', fontFamily: 'var(--font-mono)', margin: 0, overflowX: 'auto' }}>
                  {ch.sampleOutput}
                </pre>
              </div>
            )}
          </>
        )}

        {specTab === 'invariants' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '10px', borderBottom: '1px solid #E3E1DE' }}>
              <div style={{ padding: '8px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '8px' }}>
                <ShieldCheck size={20} color="#000000" />
              </div>
              <div>
                <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#191919', margin: 0 }}>
                  Kernel Invariants & Memory Ordering
                </h3>
                <p style={{ fontSize: '11px', color: '#6B6966', margin: '2px 0 0 0' }}>
                  Strict concurrency guarantees verified during stress-testing under multi-threaded execution.
                </p>
              </div>
            </div>

            {ch.invariants.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {ch.invariants.map((inv, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '10px 12px' }}>
                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#191919', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px', flexShrink: 0 }}>
                      INV #{i + 1}
                    </span>
                    <span style={{ fontSize: '12px', color: '#191919', lineHeight: 1.5, fontWeight: 500 }}>{inv}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '12px', color: '#6B6966', fontStyle: 'italic', padding: '12px', textAlign: 'center' }}>
                No specific formal invariants declared for this problem. Adhere to standard reentrancy and thread safety rules.
              </div>
            )}

            {ch.sampleOutput && (
              <div>
                <h4 style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Stress Test Invariant Baseline
                </h4>
                <pre style={{ backgroundColor: '#0F172A', color: '#34D399', borderRadius: '6px', padding: '10px 12px', fontSize: '11px', fontFamily: 'monospace', margin: 0, overflowX: 'auto' }}>
                  {ch.sampleOutput}
                </pre>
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
            subtitleSubject="this systems lab"
            emptyHint="Write your concurrent code solution in the editor and click Submit Challenge to stress test your implementation against the OS judge."
          />
        )}
      </div>
    </div>
  ) : null;

  const rightPane = ch ? (
    <ResizableSplitPane
      direction="vertical"
      defaultRatio={64}
      storageKey="split_systems_editor"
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
          submitLabel="Submit Challenge"
          submittingLabel="Evaluating Suite..."
          scenariosTabLabel={`Stress Scenarios (${exec.activeResult?.passedTestCases || 0}/${exec.activeResult?.totalTestCases || 0})`}
          acceptedHeadline="THREAD_SAFE (ALL INVARIANTS VERIFIED)"
          loadingSteps={[
            'Spawning 8 to 32 concurrent OS worker threads on Linux kernel...',
            'Verifying mutual exclusion invariant & lock acquisitions',
            'Running deadlock detector watchdog timeout (3000ms max)',
            'Stress testing data consistency under high contention',
          ]}
          emptyLines={[
            'Ready for concurrency testing.',
            'Click "Run Tests" to evaluate against sample scenarios.',
            'Click "Submit Challenge" to execute full verification suite.',
            'Supports Java 21, Python 3, and modern C++20.',
          ]}
        />
      }
    />
  ) : null;

  return (
    <TrackWorkspaceShell
      trackName="OS & Systems Internals"
      courseTitle={courseTitle || courseId}
      coursePlatform={coursePlatform}
      hideSidebar={hideSidebar}
      isLoading={catalog.isLoading}
      loadingText="Loading Systems Internals problems..."
      hasActiveItem={Boolean(ch)}
      splitStorageKey="split_systems_main"
      leftPane={leftPane}
      rightPane={rightPane}
      docsHook={docs}
      emptyState={{
        icon: <Cpu size={36} color="#CBD5E1" />,
        title: 'No Systems Problems Available',
        subtitle: 'Upload an OS syllabus or paper in the sidebar to automatically synthesize multi-threaded labs and concurrency challenges.',
        ctaLabel: 'Ingest OS Paper',
        showUploadedDocs: true,
      }}
      ingestConfig={{
        title: 'Ingest OS Paper or Chapter',
        subtitle: 'Synthesize dynamic multi-threaded labs and concurrency invariants via AI',
        icon: <Cpu size={18} />,
        dropzoneTitle: 'Choose an OS PDF, paper or chapter',
        dropzoneHint: 'Supports OSTEP, Tanenbaum, Linux kernel architecture, or custom lecture slides.',
        readySubtitle: 'Ready to extract OS topics',
        difficultyLabel: 'Target Labs Distribution',
        loadingFallbackText: 'Extracting OS kernel primitives & generating multi-threaded labs...',
        submitLabel: 'Extract & Generate Labs',
        submittingLabel: 'Synthesizing Labs...',
        documentsHeading: 'Ingested OS Literature in this Course',
        docCountUnit: 'labs',
        deleteTooltip: 'Delete this OS paper and remove its generated labs',
        showDocumentsList: true,
        onSubmit: (e) => docs.handleIngestSubmit(e, 'Reading kernel concepts & extracting concurrency invariants...'),
      }}
      sidebarProps={{
        trackTitle: 'OS & Systems Internals',
        trackSubtitle: 'Multi-threaded race conditions, kernel locks, virtual memory & deadlock detection.',
        trackIcon: <Cpu size={16} color="#000000" />,
        trackBadge: 'Track 2',
        solvedCount: catalog.solvedCount,
        totalCount: catalog.items.length,
        showProgressBar: true,
        ingestButtonText: '+ Ingest OS Paper / Chapter',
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
        searchPlaceholder: 'Search labs, mutexes, caches...',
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
        loadingMessage: 'Loading Systems track...',
        emptyMessage:
          catalog.items.length === 0
            ? 'No systems labs available yet. Ingest an OS paper above to generate dynamic labs.'
            : 'No systems labs match your search filter.',
      }}
    />
  );
};

export default SystemsInternalsWorkspace;
