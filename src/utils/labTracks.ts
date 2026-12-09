import type { ProblemDto, UserStatsDto } from '../services/api';

export type LabTrackId = 'ALGORITHMS' | 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN' | 'SDK';

export interface LabTrackMeta {
  id: LabTrackId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  accept: string;
  extensions: string[];
  defaultSubtitle: string;
}

const ALL_DOC_ACCEPT = '.pdf,.json,.yaml,.yml,.md,.txt,application/pdf,application/json,text/markdown,text/plain';
const ALL_DOC_EXT = ['.pdf', '.json', '.yaml', '.yml', '.md', '.txt'];

export const RESEARCH_PAPER_ACCEPT =
  '.png,.jpg,.jpeg,.webp,.pdf,.md,.txt,image/png,image/jpeg,image/webp,application/pdf,text/markdown,text/plain';
export const RESEARCH_PAPER_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.pdf', '.md', '.txt'] as const;

export const LAB_TRACK_OPTIONS: readonly LabTrackMeta[] = [
  {
    id: 'ALGORITHMS',
    label: 'DSA & Algorithms',
    shortLabel: 'DSA',
    badge: 'DSA',
    description: 'Classic algorithmic coding problems (Java, Python3, C++, TypeScript, JavaScript).',
    accept: ALL_DOC_ACCEPT,
    extensions: ALL_DOC_EXT,
    defaultSubtitle: 'Supports algorithm papers, lecture slides, or Markdown problem sheets',
  },
  {
    id: 'SYSTEMS',
    label: 'OS & Systems Internals',
    shortLabel: 'Systems',
    badge: 'Systems',
    description: 'Multi-threaded concurrency primitives, kernel scheduling, locks & race condition checks.',
    accept: ALL_DOC_ACCEPT,
    extensions: ALL_DOC_EXT,
    defaultSubtitle: 'Supports OSTEP chapters, OS papers, or concurrency notes',
  },
  {
    id: 'DATABASE',
    label: 'Database & Storage Engines',
    shortLabel: 'Database',
    badge: 'Database',
    description: 'B+ Trees, Buffer Pools, Write-Ahead Logging (WAL), MVCC & storage invariants.',
    accept: ALL_DOC_ACCEPT,
    extensions: ALL_DOC_EXT,
    defaultSubtitle: 'Supports database internals papers, book chapters, or storage notes',
  },
  {
    id: 'SYS_DESIGN',
    label: 'System Design (HLD & LLD)',
    shortLabel: 'Sys Design',
    badge: 'SysDesign',
    description: 'Distributed architecture blueprints, capacity math, trade-offs & LLD component code.',
    accept: ALL_DOC_ACCEPT,
    extensions: ALL_DOC_EXT,
    defaultSubtitle: 'Supports distributed systems whitepapers, RFCs, or HLD docs',
  },
  {
    id: 'SDK',
    label: 'SDK Engineering (HTTP & OpenAPI)',
    shortLabel: 'SDK',
    badge: 'SDK',
    description: 'HTTP transport clients, auth headers, retries & contract tracing against OpenAPI specs.',
    accept: ALL_DOC_ACCEPT,
    extensions: ALL_DOC_EXT,
    defaultSubtitle: 'Supports OpenAPI JSON/YAML specs, API reference PDFs, or SDK guides',
  },
];

const TRACK_MAP: Record<LabTrackId, LabTrackMeta> = Object.fromEntries(
  LAB_TRACK_OPTIONS.map((t) => [t.id, t])
) as Record<LabTrackId, LabTrackMeta>;

const TRACK_ALIASES: Record<string, LabTrackId> = {
  ALGORITHMS: 'ALGORITHMS',
  ALGORITHM: 'ALGORITHMS',
  DSA: 'ALGORITHMS',
  SYSTEMS: 'SYSTEMS',
  OS: 'SYSTEMS',
  DATABASE: 'DATABASE',
  DB: 'DATABASE',
  SYS_DESIGN: 'SYS_DESIGN',
  SYSDESIGN: 'SYS_DESIGN',
  SYSTEM_DESIGN: 'SYS_DESIGN',
  SDK: 'SDK',
  OPENAPI: 'SDK',
};

export const normalizeProblemTrack = (track?: string | null): LabTrackId => {
  if (!track || !track.trim()) return 'ALGORITHMS';
  return TRACK_ALIASES[track.trim().toUpperCase()] || 'ALGORITHMS';
};

export const getLabTrackMeta = (track?: string | null): LabTrackMeta =>
  TRACK_MAP[normalizeProblemTrack(track)];

export const filterProblemsForLabFilter = <T extends { track?: string | null }>(
  problems: readonly T[],
  trackFilter: 'ALL' | LabTrackId
): T[] => {
  if (trackFilter === 'ALL') return [...problems];
  return problems.filter((p) => normalizeProblemTrack(p.track) === trackFilter);
};

export const countProblemsByTrack = <T extends { track?: string | null }>(
  problems: readonly T[]
): Record<LabTrackId, number> => {
  const counts: Record<LabTrackId, number> = {
    ALGORITHMS: 0,
    SYSTEMS: 0,
    DATABASE: 0,
    SYS_DESIGN: 0,
    SDK: 0,
  };
  for (const p of problems) {
    counts[normalizeProblemTrack(p.track)] += 1;
  }
  return counts;
};

export interface HostedTrackWorkspaceProps {
  courseId?: string;
  courseTitle?: string;
  coursePlatform?: string;
  onRefreshUserStats?: () => void;
  onProblemCountChange?: () => void;
  onSelectStarterCourse?: (courseId: string) => void;
  userStats?: UserStatsDto | null;
  hideSidebar?: boolean;
  externalSelectedItemId?: string;
  externalProblems?: ProblemDto[];
}
