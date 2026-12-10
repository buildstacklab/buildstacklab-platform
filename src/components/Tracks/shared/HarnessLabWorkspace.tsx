import React, { useState, useMemo, useCallback } from 'react';
import { Sparkles, ShieldCheck, FileText, Clock, Globe } from 'lucide-react';
import LeetCodeEditor from '../../CodeEditor/LeetCodeEditor';
import ProblemTagBar from '../../Common/ProblemTagBar';
import SubmissionsHistoryPanel from '../../Common/SubmissionsHistoryPanel';
import ResizableSplitPane from '../../Common/ResizableSplitPane';
import WorkspaceTabBar from './WorkspaceTabBar';
import TrackTestConsole from './TrackTestConsole';
import TrackWorkspaceShell from './TrackWorkspaceShell';
import OpenApiContractExplorer from '../sdk/OpenApiContractExplorer';
import api, { type ProblemDto } from '../../../services/api';
import type { HostedTrackWorkspaceProps } from '../../../utils/labTracks';
import { useAuth } from '../../../context/useAuth';
import { useProblemTags } from '../../../hooks/useProblemTags';
import { useTrackCatalog } from '../../../hooks/useTrackCatalog';
import { useTrackDocuments } from '../../../hooks/useTrackDocuments';
import { useSubmissionsHistory } from '../../../hooks/useSubmissionsHistory';
import { useCodeDraftPersistence } from '../../../hooks/useCodeDraftPersistence';
import { useCodeExecution } from '../../../hooks/useCodeExecution';
import { cleanLatexMath, getTrackStarterTemplate } from '../../../utils/starterTemplates';
import { getDifficultyStyle } from '../../../utils/badgeStyles';

export interface HarnessLabChallenge {
  id: string;
  title: string;
  slug?: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD';
  category: string;
  description: string;
  invariants: string[];
  testHarnessCode?: string;
  starterTemplates: Record<string, string>;
  documentId?: string;
  courseId?: string;
}

export interface HarnessWorkspaceConfig {
  track: 'SDK';
  scope: 'sdk' | 'general';
  storageScope: 'sdk' | 'general';
  splitMainKey: string;
  splitEditorKey: string;
  defaultCategory: string;
  trackTitle: string;
  trackSubtitle: string;
  trackBadge: string;
  badgeLabel: string;
  loadingText: string;
  languages: string[];
  includeOpenApiTab?: boolean;
  allowRegenerateTests?: boolean;
  invariantsTabLabel: string;
  invariantsSectionTitle: string;
  invariantsPanelTitle: string;
  invariantsEmptyHint: string;
  submissionsSubject: string;
  submissionsEmptyHint: string;
  runErrorFallback: string;
  submitErrorFallback: string;
  submitLabel: string;
  submittingLabel: string;
  acceptedHeadline: string;
  scenariosNoun: string;
  loadingSteps: string[];
  emptyConsoleLines: string[];
  emptyTitle: string;
  emptySubtitle: string;
  emptyCtaLabel: string;
  starterCourseId?: string;
  starterCourseLabel?: string;
  ingestButtonText: string;
  ingestTitle: string;
  ingestSubtitle: string;
  ingestDropzoneTitle: string;
  ingestDropzoneHint: string;
  ingestReadySubtitle: string;
  ingestLoadingFallback: string;
  ingestSubmitLabel: string;
  ingestSubmittingLabel: string;
  ingestDocsHeading: string;
  ingestDeleteTooltip: string;
  ingestStatusMessage: string;
  searchPlaceholder: string;
  sidebarLoadingMessage: string;
  sidebarEmptyNoItems: string;
  sidebarEmptyNoFilter: string;
  icon: React.ReactNode;
  sidebarIcon: React.ReactNode;
}

interface HarnessLabWorkspaceProps extends HostedTrackWorkspaceProps {
  config: HarnessWorkspaceConfig;
  onSelectStarterCourse?: (courseId: string) => void;
}

export const HarnessLabWorkspace: React.FC<HarnessLabWorkspaceProps> = ({
  config,
  courseId,
  courseTitle,
  coursePlatform,
  onRefreshUserStats,
  onProblemCountChange,
  onSelectStarterCourse,
  userStats: propUserStats,
  hideSidebar = false,
  externalSelectedItemId,
  externalProblems,
}) => {
  const { user } = useAuth();
  const userPrefix = user?.id || 'guest';
  const [specTab, setSpecTab] = useState<'spec' | 'openapi' | 'invariants' | 'submissions'>('spec');
  const [isRegenerating, setIsRegenerating] = useState(false);

  const mapProblem = useCallback(
    (p: ProblemDto): HarnessLabChallenge => ({
      id: p.id,
      title: cleanLatexMath(p.title),
      slug: p.slug,
      difficulty: p.difficulty,
      category: p.category || config.defaultCategory,
      description: cleanLatexMath(p.description),
      invariants: (p.invariants || []).map(cleanLatexMath),
      testHarnessCode: p.testHarnessCode,
      starterTemplates: p.starterTemplates || {},
      documentId: p.documentId,
      courseId: p.courseId,
    }),
    [config.defaultCategory]
  );

  const getStarter = useCallback(
    (ch: HarnessLabChallenge | null, lang: string) => getTrackStarterTemplate(config.track, ch, lang),
    [config.track]
  );

  const catalog = useTrackCatalog<HarnessLabChallenge>({
    courseId,
    track: config.track,
    scope: config.scope,
    userPrefix,
    propUserStats,
    mapProblem,
    externalSelectedItemId,
    externalProblems,
    onProblemsMutated: onProblemCountChange,
  });

  const docs = useTrackDocuments({
    courseId,
    track: config.track,
    enabled: !hideSidebar,
    onProblemsRefresh: catalog.fetchItems,
    onProblemCountChange,
    onRefreshUserStats,
  });

  const subs = useSubmissionsHistory(catalog.currentItem?.id);

  const drafts = useCodeDraftPersistence({
    storageScope: config.storageScope,
    item: catalog.currentItem,
    userId: user?.id,
    userPrefix,
    submissions: subs.submissions,
    getStarterTemplate: getStarter,
    defaultLanguage: 'TypeScript',
    supportedLanguages: config.languages,
  });

  const exec = useCodeExecution({
    problemId: catalog.currentItem?.id,
    language: drafts.language,
    code: drafts.code,
    defaultSubmitTab: 'scenarios',
    runErrorFallback: config.runErrorFallback,
    submitErrorFallback: config.submitErrorFallback,
    onAfterSubmit: async () => {
      await Promise.all([subs.fetchSubmissions(), catalog.fetchUserStats()]);
      onRefreshUserStats?.();
      setSpecTab('submissions');
    },
  });

  const tags = useProblemTags();
  const ch = catalog.currentItem;
  const diffStyle = getDifficultyStyle(ch?.difficulty);

  const handleRegenerateTests = async () => {
    const targetId = ch?.id;
    if (!targetId || isRegenerating) return;
    setIsRegenerating(true);
    try {
      await api.regenerateProblemTestCases(targetId);
      exec.clearResults();
      await catalog.fetchItems();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to regenerate lab tests');
    } finally {
      setIsRegenerating(false);
    }
  };

  const tabs = useMemo(() => {
    const base: Array<{ id: 'spec' | 'openapi' | 'invariants' | 'submissions'; label: string; icon: React.ReactNode; badge?: number }> = [
      { id: 'spec', label: 'Specification', icon: <FileText size={13} /> },
    ];
    if (config.includeOpenApiTab) {
      base.push({ id: 'openapi', label: 'API Contracts', icon: <Globe size={13} /> });
    }
    base.push(
      { id: 'invariants', label: config.invariantsTabLabel, icon: <ShieldCheck size={13} /> },
      { id: 'submissions', label: 'Submissions', icon: <Clock size={13} />, badge: subs.submissions.length }
    );
    return base;
  }, [config.includeOpenApiTab, config.invariantsTabLabel, subs.submissions.length]);

  const leftPane = ch ? (
    <div className="track-panel-card">
      <WorkspaceTabBar variant="underline" activeTab={specTab} onChange={setSpecTab} tabs={tabs} />

      <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {specTab === 'spec' && (
          <>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px' }}>
                  {ch.category}
                </span>
                <span style={{ fontSize: '10px', fontWeight: 700, color: diffStyle.text }}>{ch.difficulty}</span>
                <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Sparkles size={10} color="#000000" /> {config.badgeLabel}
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
                    {config.invariantsSectionTitle}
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
          </>
        )}

        {specTab === 'openapi' && config.includeOpenApiTab && <OpenApiContractExplorer />}

        {specTab === 'invariants' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#191919', margin: 0 }}>
              {config.invariantsPanelTitle}
            </h3>
            {ch.invariants.length > 0 ? (
              ch.invariants.map((inv, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '10px 12px' }}>
                  <span style={{ fontSize: '10px', fontWeight: 800, color: '#191919', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', padding: '2px 6px', borderRadius: '4px', flexShrink: 0 }}>
                    INV #{i + 1}
                  </span>
                  <span style={{ fontSize: '12px', color: '#191919', lineHeight: 1.5, fontWeight: 500 }}>{inv}</span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: '12px', color: '#6B6966', padding: '12px' }}>{config.invariantsEmptyHint}</div>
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
            subtitleSubject={config.submissionsSubject}
            emptyHint={config.submissionsEmptyHint}
          />
        )}
      </div>
    </div>
  ) : null;

  const rightPane = ch ? (
    <ResizableSplitPane
      direction="vertical"
      defaultRatio={64}
      storageKey={config.splitEditorKey}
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
            languages={config.languages}
          />
        </div>
      }
      secondPane={
        <TrackTestConsole
          consoleTab={exec.consoleTab}
          onTabChange={exec.setConsoleTab}
          showRawTab={true}
          isRunning={exec.isRunning}
          isSubmitting={exec.isSubmitting}
          hasTarget={Boolean(ch)}
          activeResult={exec.activeResult}
          lastAction={exec.lastAction}
          onRun={exec.handleRun}
          onSubmit={exec.handleSubmit}
          onRegenerateTestCases={config.allowRegenerateTests ? () => void handleRegenerateTests() : undefined}
          isRegeneratingTestCases={isRegenerating}
          submitLabel={config.submitLabel}
          submittingLabel={config.submittingLabel}
          scenariosTabLabel={`${config.scenariosNoun} (${exec.activeResult?.passedTestCases || 0}/${exec.activeResult?.totalTestCases || 0})`}
          acceptedHeadline={config.acceptedHeadline}
          loadingSteps={config.loadingSteps}
          emptyLines={config.emptyConsoleLines}
        />
      }
    />
  ) : null;

  const secondaryAction =
    config.starterCourseId && config.starterCourseLabel && courseId !== config.starterCourseId && onSelectStarterCourse
      ? {
          label: config.starterCourseLabel,
          onClick: () => onSelectStarterCourse(config.starterCourseId!),
        }
      : undefined;

  return (
    <TrackWorkspaceShell
      trackName={config.trackTitle}
      courseTitle={courseTitle || courseId}
      coursePlatform={coursePlatform}
      hideSidebar={hideSidebar}
      isLoading={catalog.isLoading}
      loadingText={config.loadingText}
      hasActiveItem={Boolean(ch)}
      splitStorageKey={config.splitMainKey}
      leftPane={leftPane}
      rightPane={rightPane}
      docsHook={docs}
      emptyState={{
        icon: config.icon,
        title: config.emptyTitle,
        subtitle: config.emptySubtitle,
        ctaLabel: config.emptyCtaLabel,
        showUploadedDocs: true,
        secondaryAction,
      }}
      ingestConfig={{
        title: config.ingestTitle,
        subtitle: config.ingestSubtitle,
        icon: config.sidebarIcon,
        dropzoneTitle: config.ingestDropzoneTitle,
        dropzoneHint: config.ingestDropzoneHint,
        accept: '.pdf,.json,.yaml,.yml,.md,.txt,application/pdf,application/json,text/markdown,text/plain',
        acceptedExtensions: ['.pdf', '.json', '.yaml', '.yml', '.md', '.txt'],
        readySubtitle: config.ingestReadySubtitle,
        difficultyLabel: 'Target Labs Distribution',
        loadingFallbackText: config.ingestLoadingFallback,
        submitLabel: config.ingestSubmitLabel,
        submittingLabel: config.ingestSubmittingLabel,
        documentsHeading: config.ingestDocsHeading,
        docCountUnit: 'labs',
        deleteTooltip: config.ingestDeleteTooltip,
        showDocumentsList: true,
        onSubmit: (e) => docs.handleIngestSubmit(e, config.ingestStatusMessage),
      }}
      sidebarProps={{
        trackTitle: config.trackTitle,
        trackSubtitle: config.trackSubtitle,
        trackIcon: config.sidebarIcon,
        trackBadge: config.trackBadge,
        solvedCount: catalog.solvedCount,
        totalCount: catalog.items.length,
        showProgressBar: true,
        ingestButtonText: config.ingestButtonText,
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
        searchPlaceholder: config.searchPlaceholder,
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
        loadingMessage: config.sidebarLoadingMessage,
        emptyMessage: catalog.items.length === 0 ? config.sidebarEmptyNoItems : config.sidebarEmptyNoFilter,
      }}
    />
  );
};

export default HarnessLabWorkspace;
