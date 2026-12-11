import React, { useState } from 'react';
import {
  Network,
  Layers,
  Calculator,
  Scale,
  Sparkles,
  Server,
  CheckCircle2,
  Code2,
  Clock,
} from 'lucide-react';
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

export interface ArchitectureNode {
  name: string;
  role: string;
  tech: string;
  icon?: string;
}

export interface KeyTradeoff {
  dimension: string;
  decision: string;
  rationale: string;
}

export interface DynamicSystemDesignBlueprint {
  id: string;
  title: string;
  scale: string;
  category: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD';
  description: string;
  defaultDau: number;
  defaultReadsPerUser: number;
  defaultWritesPerUser: number;
  defaultPayloadKb: number;
  retentionYears: number;
  architectureNodes: ArchitectureNode[];
  keyTradeoffs: KeyTradeoff[];
  interviewChecklist: string[];
  documentId?: string;
  starterTemplates: Record<string, string>;
  testHarnessCode?: string;
}

const DEFAULT_NODES: ArchitectureNode[] = [
  { name: 'Edge Gateway / CDN', role: 'Traffic routing & SSL Termination', tech: 'Envoy / Cloudflare', icon: 'Globe' },
  { name: 'App Tier Microservices', role: 'Stateless business logic fleet', tech: 'Go / Spring Boot', icon: 'Server' },
  { name: 'Distributed Cache', role: 'Ultra-low latency read caching', tech: 'Redis / Memcached', icon: 'Zap' },
  { name: 'Distributed Storage', role: 'Persistent data store with horizontal sharding', tech: 'PostgreSQL / ScyllaDB', icon: 'Database' },
];

const DEFAULT_TRADEOFFS: KeyTradeoff[] = [
  {
    dimension: 'Consistency vs Availability (CAP)',
    decision: 'Eventual Consistency (AP Model)',
    rationale: 'High availability ensures uninterrupted uptime; asynchronous sync reconciles records within milliseconds.',
  },
  {
    dimension: 'Synchronous REST vs Asynchronous Event-Driven',
    decision: 'Asynchronous Event-Driven (Kafka / RabbitMQ)',
    rationale: 'Decouples heavy writes from the request-response path, smoothing out peak traffic bursts.',
  },
];

const DEFAULT_CHECKLIST = [
  'Clarify functional & non-functional requirements (SLAs, throughput, latency)',
  'Estimate capacity: QPS, storage growth, ingress/egress bandwidth',
  'Define high-level API schema and data contracts',
  'Design database schema, partitioning key, and indexing strategy',
  'Identify single points of failure (SPOF) and bottleneck mitigation',
];

function mapProblemToBlueprint(p: ProblemDto): DynamicSystemDesignBlueprint {
  let scale = '100,000 QPS @ < 10ms P99';
  let defaultDau = 10000000;
  let defaultReadsPerUser = 20;
  let defaultWritesPerUser = 2;
  let defaultPayloadKb = 1.0;
  let retentionYears = 1;
  let architectureNodes = DEFAULT_NODES;
  let keyTradeoffs = DEFAULT_TRADEOFFS;

  if (p.testHarnessCode) {
    try {
      const parsed = JSON.parse(p.testHarnessCode);
      if (parsed.scale) scale = parsed.scale;
      if (parsed.defaultDau) defaultDau = Number(parsed.defaultDau);
      if (parsed.defaultReadsPerUser) defaultReadsPerUser = Number(parsed.defaultReadsPerUser);
      if (parsed.defaultWritesPerUser) defaultWritesPerUser = Number(parsed.defaultWritesPerUser);
      if (parsed.defaultPayloadKb) defaultPayloadKb = Number(parsed.defaultPayloadKb);
      if (parsed.retentionYears) retentionYears = Number(parsed.retentionYears);
      if (Array.isArray(parsed.architectureNodes) && parsed.architectureNodes.length > 0) {
        architectureNodes = parsed.architectureNodes;
      }
      if (Array.isArray(parsed.keyTradeoffs) && parsed.keyTradeoffs.length > 0) {
        keyTradeoffs = parsed.keyTradeoffs;
      }
    } catch {}
  }

  const checklist = p.invariants?.length ? p.invariants : DEFAULT_CHECKLIST;

  return {
    id: p.id,
    title: cleanLatexMath(p.title),
    scale,
    category: p.category || 'Distributed Systems',
    difficulty: (p.difficulty as 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD') || 'MEDIUM',
    description: cleanLatexMath(p.description || ''),
    defaultDau,
    defaultReadsPerUser,
    defaultWritesPerUser,
    defaultPayloadKb,
    retentionYears,
    architectureNodes,
    keyTradeoffs,
    interviewChecklist: checklist.map(cleanLatexMath),
    documentId: p.documentId,
    starterTemplates: p.starterTemplates || {},
    testHarnessCode: p.testHarnessCode,
  };
}

const getSysDesignStarter = (bp: DynamicSystemDesignBlueprint | null, lang: string) =>
  getTrackStarterTemplate('SYS_DESIGN', bp, lang);

export const SystemDesignWorkspace: React.FC<HostedTrackWorkspaceProps> = ({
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
  const [activeTab, setActiveTab] = useState<'blueprint' | 'capacity' | 'tradeoffs' | 'lld' | 'submissions'>('blueprint');
  const [specTab, setSpecTab] = useState<'spec' | 'submissions'>('spec');

  const catalog = useTrackCatalog<DynamicSystemDesignBlueprint>({
    courseId,
    track: 'SYS_DESIGN',
    scope: 'sysdesign',
    userPrefix,
    propUserStats,
    mapProblem: mapProblemToBlueprint,
    externalSelectedItemId,
    externalProblems,
    onProblemsMutated: onProblemCountChange,
  });

  const docs = useTrackDocuments({
    courseId,
    track: 'SYS_DESIGN',
    enabled: !hideSidebar,
    onProblemsRefresh: catalog.fetchItems,
    onProblemCountChange,
    onRefreshUserStats,
  });

  const bp = catalog.currentItem;
  const subs = useSubmissionsHistory(bp?.id);

  const drafts = useCodeDraftPersistence({
    storageScope: 'sysdesign',
    item: bp,
    userId: user?.id,
    userPrefix,
    submissions: subs.submissions,
    getStarterTemplate: getSysDesignStarter,
  });

  const exec = useCodeExecution({
    problemId: bp?.id,
    language: drafts.language,
    code: drafts.code,
    defaultSubmitTab: 'scenarios',
    runErrorFallback: 'Failed to execute LLD test runner',
    submitErrorFallback: 'Failed to submit LLD solution',
    onAfterSubmit: async (res) => {
      await Promise.all([subs.fetchSubmissions(), catalog.fetchUserStats()]);
      onRefreshUserStats?.();
      if (res.status === 'ACCEPTED') setSpecTab('submissions');
    },
  });

  const tags = useProblemTags();

  const [overrides, setOverrides] = useState<{
    bpId?: string;
    dau?: number;
    readsPerUser?: number;
    writesPerUser?: number;
    payloadKb?: number;
    retentionYears?: number;
  }>({});

  const activeOverrides = overrides.bpId === bp?.id ? overrides : {};
  const dau = activeOverrides.dau ?? bp?.defaultDau ?? 20000000;
  const readsPerUser = activeOverrides.readsPerUser ?? bp?.defaultReadsPerUser ?? 50;
  const writesPerUser = activeOverrides.writesPerUser ?? bp?.defaultWritesPerUser ?? 5;
  const payloadKb = activeOverrides.payloadKb ?? bp?.defaultPayloadKb ?? 0.5;
  const retentionYears = activeOverrides.retentionYears ?? bp?.retentionYears ?? 1;

  const setDau = (v: number) => setOverrides((p) => ({ ...(p.bpId === bp?.id ? p : {}), bpId: bp?.id, dau: v }));
  const setReadsPerUser = (v: number) => setOverrides((p) => ({ ...(p.bpId === bp?.id ? p : {}), bpId: bp?.id, readsPerUser: v }));
  const setWritesPerUser = (v: number) => setOverrides((p) => ({ ...(p.bpId === bp?.id ? p : {}), bpId: bp?.id, writesPerUser: v }));
  const setPayloadKb = (v: number) => setOverrides((p) => ({ ...(p.bpId === bp?.id ? p : {}), bpId: bp?.id, payloadKb: v }));
  const setRetentionYears = (v: number) => setOverrides((p) => ({ ...(p.bpId === bp?.id ? p : {}), bpId: bp?.id, retentionYears: v }));

  const handleRestoreAndFocus = (restoredCode: string, restoredLang?: string) => {
    drafts.handleRestoreCode(restoredCode, restoredLang);
    setActiveTab('lld');
    setSpecTab('spec');
  };

  const totalDailyWrites = dau * writesPerUser;
  const totalDailyReads = dau * readsPerUser;
  const avgWriteQps = Math.round(totalDailyWrites / 86400);
  const peakWriteQps = Math.round(avgWriteQps * 2.5);
  const avgReadQps = Math.round(totalDailyReads / 86400);
  const peakReadQps = Math.round(avgReadQps * 2.5);
  const dailyIngestGb = (totalDailyWrites * payloadKb) / (1024 * 1024);
  const fiveYearStorageTb = (dailyIngestGb * 365 * retentionYears) / 1024;
  const ingressBandwidthMbps = ((avgWriteQps * payloadKb * 8) / 1024).toFixed(1);
  const egressBandwidthMbps = ((avgReadQps * payloadKb * 8) / 1024).toFixed(1);

  const renderSubmissions = () => (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
      <SubmissionsHistoryPanel
        submissions={subs.submissions}
        isLoading={subs.isLoadingSubmissions}
        expandedSubId={subs.expandedSubId}
        onToggleExpand={(id) => subs.setExpandedSubId((prev) => (prev === id ? null : id))}
        copiedSubId={subs.copiedSubId}
        onCopyCode={subs.handleCopySubCode}
        onRefresh={subs.fetchSubmissions}
        onRestoreCode={handleRestoreAndFocus}
        subtitleSubject="this architecture"
        emptyHint="Switch to LLD Code & Tests and submit your solution to track results."
      />
    </div>
  );

  const TAB_SUBTITLES: Record<typeof activeTab, string> = {
    blueprint: 'Visual Pipeline Flow',
    capacity: 'Hardware Sizing Engine',
    tradeoffs: 'CAP & Design Decisions',
    lld: 'Low-Level Design Sandbox',
    submissions: 'Submission History & Verifications',
  };

  const SLIDERS = [
    { label: `Daily Active Users (DAU): ${dau.toLocaleString()}`, min: 1000000, max: 500000000, step: 1000000, val: dau, set: setDau },
    { label: `Reads per User / Day: ${readsPerUser}`, min: 1, max: 200, step: 1, val: readsPerUser, set: setReadsPerUser },
    { label: `Writes per User / Day: ${writesPerUser}`, min: 0.1, max: 50, step: 0.1, val: writesPerUser, set: setWritesPerUser },
    { label: `Average Payload Size: ${payloadKb} KB`, min: 0.5, max: 50, step: 0.5, val: payloadKb, set: setPayloadKb },
    { label: `Data Retention: ${retentionYears} Years`, min: 1, max: 10, step: 1, val: retentionYears, set: setRetentionYears },
  ];

  const leftPane = bp ? (
    <div className="track-panel-card">
      <WorkspaceTabBar
        variant="pill"
        activeTab={specTab}
        onChange={setSpecTab}
        tabs={[
          { id: 'spec', label: 'Specification', icon: <Network size={14} /> },
          { id: 'submissions', label: 'Submissions', icon: <Clock size={14} />, badge: subs.submissions.length },
        ]}
        rightSlot={
          <>
            <ProblemTagBar
              appliedTags={tags.getTagsForProblem(bp.id)}
              availableTags={tags.availableTags}
              systemTags={tags.systemTags}
              onToggleTag={(t) => tags.toggleTag(bp.id, t)}
              onAddTag={(t) => tags.setProblemTag(bp.id, t, true)}
              onDeleteTagGlobally={tags.deleteTagGlobally}
            />
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', padding: '2px 8px', borderRadius: '4px', border: '1px solid #E3E1DE' }}>
              HLD / LLD
            </span>
          </>
        }
      />

      {specTab === 'spec' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>{bp.title}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
            <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#F7F6F5', color: '#191919', fontSize: '11px', fontWeight: 700, border: '1px solid #E3E1DE' }}>
              Target Scale: {bp.scale}
            </span>
            <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#F7F6F5', color: '#6B6966', fontSize: '11px', fontWeight: 600, border: '1px solid #E3E1DE' }}>
              {bp.category}
            </span>
          </div>

          <div style={{ fontSize: '12.5px', lineHeight: 1.6, color: '#334155', whiteSpace: 'pre-wrap', marginBottom: '20px' }}>
            {bp.description}
          </div>

          <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '8px', padding: '12px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#0F172A', marginBottom: '8px' }}>
              <CheckCircle2 size={14} color="#000000" />
              <span>Interview Defense Checklist</span>
            </div>
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '11.5px', color: '#475569', lineHeight: 1.5 }}>
              {bp.interviewChecklist.map((item, i) => (
                <li key={i} style={{ marginBottom: '6px' }}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        renderSubmissions()
      )}
    </div>
  ) : null;

  const rightPane = bp ? (
    <div className="track-panel-card" style={{ borderColor: '#E2E8F0' }}>
      <WorkspaceTabBar
        variant="pill"
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'blueprint', label: 'Architecture Topology', icon: <Layers size={13} /> },
          { id: 'capacity', label: 'Capacity Math', icon: <Calculator size={13} /> },
          { id: 'tradeoffs', label: 'Trade-off Matrix', icon: <Scale size={13} /> },
          { id: 'lld', label: 'LLD Code & Tests', icon: <Code2 size={13} /> },
          { id: 'submissions', label: 'Submissions', icon: <Clock size={13} />, badge: subs.submissions.length > 0 ? subs.submissions.length : undefined },
        ]}
        rightSlot={<span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>{TAB_SUBTITLES[activeTab]}</span>}
      />

      {activeTab === 'blueprint' && (
        <div style={{ flex: 1, padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #E2E8F0', padding: '18px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', marginBottom: '14px' }}>
              End-to-End Request Pipeline Flow
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
              {bp.architectureNodes.map((node, idx) => (
                <div key={idx} style={{ backgroundColor: '#F8FAFC', border: '1.5px solid #E2E8F0', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '10px', fontWeight: 700, color: '#191919', backgroundColor: '#F7F6F5', padding: '2px 6px', borderRadius: '4px', border: '1px solid #E3E1DE' }}>
                      Tier {idx + 1}
                    </span>
                    <Server size={14} color="#64748B" />
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>{node.name}</div>
                  <div style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.4 }}>{node.role}</div>
                  <div style={{ marginTop: 'auto', padding: '4px 8px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600, color: '#191919' }}>
                    {node.tech}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
            {[
              { label: 'Avg Read QPS', val: avgReadQps.toLocaleString(), sub: `Peak: ${peakReadQps.toLocaleString()} QPS`, subColor: '#059669' },
              { label: 'Avg Write QPS', val: avgWriteQps.toLocaleString(), sub: `Peak: ${peakWriteQps.toLocaleString()} QPS`, subColor: '#6B6966' },
              {
                label: 'Daily Ingest',
                val: dailyIngestGb >= 1024 ? `${(dailyIngestGb / 1024).toFixed(1)} TB/day` : `${dailyIngestGb.toFixed(1)} GB/day`,
                sub: `${retentionYears}-Year: ${fiveYearStorageTb.toFixed(1)} TB`,
                subColor: '#64748B',
              },
              { label: 'Throughput', val: `${egressBandwidthMbps} Mb/s`, sub: `Ingress: ${ingressBandwidthMbps} Mb/s`, subColor: '#0284C7' },
            ].map((m) => (
              <div key={m.label} style={{ backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #E2E8F0', padding: '12px 14px' }}>
                <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>{m.label}</div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', marginTop: '4px' }}>{m.val}</div>
                <div style={{ fontSize: '10px', color: m.subColor, fontWeight: 600, marginTop: '2px' }}>{m.sub}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'capacity' && (
        <div style={{ flex: 1, padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #E2E8F0', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '12px' }}>
              <Calculator size={16} color="#000000" />
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>Live Capacity & Scale Estimator</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
              {SLIDERS.map((s) => (
                <div key={s.label}>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '4px' }}>
                    {s.label}
                  </label>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.val}
                    onChange={(e) => s.set(Number(e.target.value))}
                    style={{ width: '100%', accentColor: '#000000' }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #E2E8F0', padding: '16px' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', marginBottom: '12px' }}>
              Mathematical Derivation & Hardware Sizing
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontFamily: 'monospace', fontSize: '11.5px', color: '#334155' }}>
              <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                <strong>Total Daily Reads:</strong> {dau.toLocaleString()} DAU × {readsPerUser} reads ={' '}
                <span style={{ color: '#059669', fontWeight: 700 }}>{totalDailyReads.toLocaleString()} reads/day</span>
              </div>
              <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                <strong>Average Read QPS:</strong> {totalDailyReads.toLocaleString()} / 86,400s ={' '}
                <span style={{ color: '#059669', fontWeight: 700 }}>{avgReadQps.toLocaleString()} QPS</span> (Peak 2.5×: {peakReadQps.toLocaleString()} QPS)
              </div>
              <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                <strong>Average Write QPS:</strong> {totalDailyWrites.toLocaleString()} / 86,400s ={' '}
                <span style={{ color: '#191919', fontWeight: 700 }}>{avgWriteQps.toLocaleString()} QPS</span> (Peak 2.5×: {peakWriteQps.toLocaleString()} QPS)
              </div>
              <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                <strong>Daily Storage Growth:</strong> {totalDailyWrites.toLocaleString()} writes × {payloadKb} KB ={' '}
                <span style={{ color: '#DC2626', fontWeight: 700 }}>{dailyIngestGb.toFixed(2)} GB / day</span>
              </div>
              <div style={{ padding: '8px 12px', backgroundColor: '#F8FAFC', borderRadius: '6px' }}>
                <strong>5-Year Storage Capacity (with 3x replication):</strong> {(fiveYearStorageTb * 3).toFixed(2)} TB total raw disk required
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'tradeoffs' && (
        <div style={{ flex: 1, padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
            Architectural Trade-offs & Decisions for {bp.title}
          </div>
          {bp.keyTradeoffs.map((to, i) => (
            <div key={i} style={{ backgroundColor: '#FFFFFF', borderRadius: '8px', border: '1px solid #E2E8F0', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>{to.dimension}</div>
                <span style={{ fontSize: '11px', fontWeight: 700, backgroundColor: '#F7F6F5', color: '#191919', padding: '2px 8px', borderRadius: '4px', border: '1px solid #E3E1DE' }}>
                  Decision: {to.decision}
                </span>
              </div>
              <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.6 }}>
                <strong>Engineering Rationale:</strong> {to.rationale}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'lld' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '8px' }}>
          <ResizableSplitPane
            direction="vertical"
            defaultRatio={62}
            storageKey="split_sysdesign_editor"
            firstPane={
              <div className="track-panel-card" style={{ borderColor: '#E2E8F0' }}>
                <LeetCodeEditor
                  key={bp.id}
                  code={drafts.code}
                  setCode={drafts.handleCodeChange}
                  language={drafts.language}
                  setLanguage={drafts.handleLanguageChange}
                  onResetToStarter={drafts.handleResetToStarter}
                  saveStatus={drafts.editorSaveStatus}
                  problemTitle={bp.title}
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
                hasTarget={Boolean(bp)}
                activeResult={exec.activeResult}
                lastAction={exec.lastAction}
                onRun={exec.handleRun}
                onSubmit={exec.handleSubmit}
                submitLabel="Submit LLD"
                submittingLabel="Grading..."
                acceptedHeadline="STATUS: ACCEPTED"
                emptyLines={['Click "Run Tests" or "Submit LLD" to test your low-level data structures and algorithmic efficiency against test scenarios.']}
              />
            }
          />
        </div>
      )}

      {activeTab === 'submissions' && renderSubmissions()}
    </div>
  ) : null;

  return (
    <TrackWorkspaceShell
      trackName="System Design"
      courseTitle={courseTitle || courseId}
      coursePlatform={coursePlatform}
      hideSidebar={hideSidebar}
      isLoading={catalog.isLoading}
      loadingText="Loading distributed architecture blueprint..."
      hasActiveItem={Boolean(bp)}
      splitStorageKey="split_sysdesign_main"
      leftPane={leftPane}
      rightPane={rightPane}
      docsHook={docs}
      emptyState={{
        icon: <Network size={36} color="#CBD5E1" />,
        title: 'No Blueprints Available',
        subtitle: 'Upload a system design paper or RFC in the sidebar to generate distributed architecture blueprints.',
        ctaLabel: 'Ingest System Design Paper',
      }}
      ingestConfig={{
        title: 'Ingest System Design Paper / Whitepaper',
        subtitle: 'Synthesize distributed architecture blueprints and HLD/LLD challenges via AI',
        icon: <Network size={18} />,
        dropzoneTitle: 'Choose a System Design PDF or whitepaper',
        dropzoneHint: 'Supports Dynamo, Spanner, Kafka, HLD architectures, or microservices whitepapers.',
        readySubtitle: 'Ready to extract System Design blueprints',
        difficultyLabel: 'Target Labs Distribution',
        loadingFallbackText: 'Extracting distributed architectures & generating blueprints...',
        submitLabel: 'Ingest & Generate Blueprints',
        submittingLabel: 'Synthesizing Labs...',
        documentsHeading: 'Ingested Literature in this Course',
        docCountUnit: 'items',
        deleteTooltip: 'Delete document and its generated blueprints',
        showDocumentsList: true,
        onSubmit: (e) => docs.handleIngestSubmit(e, 'Reading distributed architecture & synthesizing HLD/LLD blueprints...'),
      }}
      sidebarProps={{
        trackTitle: 'System Design HLD / LLD',
        trackSubtitle: `${catalog.items.length} Distributed Blueprints & Math`,
        trackIcon: <Network size={16} color="#000000" />,
        trackBadge: 'Track 4',
        solvedCount: catalog.solvedCount,
        totalCount: catalog.items.length,
        showProgressBar: true,
        ingestButtonText: '+ Ingest System Design Paper / PDF',
        onIngestClick: () => docs.setIsIngestModalOpen(true),
        documents: docs.documents.map((doc) => ({
          id: doc.id,
          title: doc.title,
          filename: doc.filename,
          problemCount: doc.problemIds?.length || catalog.docProblemCounts.get(doc.id) || 0,
        })),
        onReadDocument: docs.handleReadDocumentById,
        onDownloadDocument: docs.handleDownloadDocument,
        onGenerateMoreProblems: docs.openGenerateMoreById,
        onDeleteDocument: docs.openDeleteDocModal,
        searchQuery: catalog.searchQuery,
        onSearchChange: catalog.setSearchQuery,
        searchPlaceholder: 'Search blueprints, streaming, caches...',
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
          documentId: item.documentId,
          metaBadge: `Scale: ${item.scale}`,
          isSolved: catalog.solvedSet.has(item.id),
          tags: tags.getTagsForProblem(item.id),
        })),
        selectedItemId: catalog.selectedId,
        onSelectItem: (id) => {
          drafts.flushPendingDraft(false);
          catalog.selectId(id);
        },
        isLoading: catalog.isLoading,
        loadingMessage: 'Loading distributed blueprints...',
        emptyMessage: 'No blueprints match your filter.',
        footerSlot: (
          <div style={{ padding: '10px 14px', borderTop: '1px solid #E3E1DE', backgroundColor: '#F7F6F5', fontSize: '11px', color: '#6B6966', lineHeight: 1.4, flexShrink: 0 }}>
            <div style={{ fontWeight: 700, marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px', color: '#191919' }}>
              <Sparkles size={12} color="#000000" />
              FAANG Staff Architect Tip
            </div>
            Always clarify whether the system prioritizes high availability (AP) or strict consistency (CP). Back-of-the-envelope math prevents hardware under-provisioning.
          </div>
        ),
      }}
    />
  );
};

export default SystemDesignWorkspace;
