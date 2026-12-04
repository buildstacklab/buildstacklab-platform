import React from 'react';
import { Package } from 'lucide-react';
import type { HostedTrackWorkspaceProps } from '../../utils/labTracks';
import HarnessLabWorkspace, {
  type HarnessLabChallenge,
  type HarnessWorkspaceConfig,
} from './shared/HarnessLabWorkspace';

export type SdkChallenge = HarnessLabChallenge;

const SDK_CONFIG: HarnessWorkspaceConfig = {
  track: 'SDK',
  scope: 'sdk',
  storageScope: 'sdk',
  splitMainKey: 'split_sdk_main',
  splitEditorKey: 'split_sdk_editor',
  defaultCategory: 'SDK Design',
  trackTitle: 'SDK Engineering',
  trackSubtitle: 'HTTP transports, Bearer auth, retries, multipart uploads & OpenAPI SDK architecture.',
  trackBadge: 'Track 5',
  badgeLabel: 'SDK Track (TypeScript)',
  loadingText: 'Loading SDK Engineering labs...',
  languages: ['TypeScript', 'JavaScript', 'Python3', 'Java'],
  includeOpenApiTab: true,
  invariantsTabLabel: 'SDK Invariants',
  invariantsSectionTitle: 'SDK Contract Guarantees',
  invariantsPanelTitle: 'SDK Contract & Transport Guarantees',
  invariantsEmptyHint: 'Follow clean transport normalization, typed error propagation, and Bearer header hygiene.',
  submissionsSubject: 'this SDK lab',
  submissionsEmptyHint: 'Write your TypeScript SDK implementation and click Submit Challenge to verify all HTTP contracts.',
  runErrorFallback: 'Failed to execute TypeScript SDK runner',
  submitErrorFallback: 'Failed to grade SDK challenge on judge',
  submitLabel: 'Submit Challenge',
  submittingLabel: 'Verifying SDK...',
  acceptedHeadline: 'SDK_VERIFIED (ALL CONTRACTS PASSED)',
  scenariosNoun: 'Contract Cases',
  loadingSteps: [
    'Checking TypeScript syntax and preparing mock fetch transport...',
    'Simulating API calls, Bearer headers, and status errors...',
    'Evaluating retry/pagination and payload assertions...',
  ],
  emptyConsoleLines: [
    'Ready to test your TypeScript SDK.',
    'Click "Run Tests" to verify sample API contract assertions.',
    'Inspect Raw Logs after execution to trace mocked HTTP requests.',
  ],
  emptyTitle: 'No SDK Engineering Labs in This Course Yet',
  emptySubtitle:
    'Upload an API PDF guide or OpenAPI JSON/YAML spec to generate hands-on SDK labs here, or switch to the curated BuildStackLab SDK curriculum.',
  emptyCtaLabel: 'Ingest API Spec / PDF',
  starterCourseId: 'course_sdk_engineering',
  starterCourseLabel: 'Open Built-in SDK Curriculum',
  ingestButtonText: '+ Ingest API Spec / PDF',
  ingestTitle: 'Ingest API Spec, OpenAPI JSON, or SDK Guide',
  ingestSubtitle: 'Synthesize TypeScript SDK implementation labs and contract tests via AI',
  ingestDropzoneTitle: 'Choose an API PDF, OpenAPI JSON/YAML, or Markdown spec',
  ingestDropzoneHint: 'Supports API reference PDFs, exported /v3/api-docs JSON specs, RFCs, or SDK architecture guides.',
  ingestReadySubtitle: 'Ready to extract endpoints & SDK contracts',
  ingestLoadingFallback: 'Parsing endpoints & generating TypeScript SDK labs...',
  ingestSubmitLabel: 'Extract & Generate SDK Labs',
  ingestSubmittingLabel: 'Synthesizing SDK Labs...',
  ingestDocsHeading: 'Ingested API Specs & Literature in this Course',
  ingestDeleteTooltip: 'Delete this API spec and remove its generated SDK labs',
  ingestStatusMessage: 'Extracting endpoints, auth schemes & generating SDK labs...',
  searchPlaceholder: 'Search SDK labs, auth, retry...',
  sidebarLoadingMessage: 'Loading SDK Engineering track...',
  sidebarEmptyNoItems: 'No SDK labs in this course yet. Ingest a PDF or OpenAPI JSON spec above.',
  sidebarEmptyNoFilter: 'No SDK labs match your search filter.',
  icon: <Package size={36} color="#CBD5E1" />,
  sidebarIcon: <Package size={16} color="#000000" />,
};

export const SdkEngineeringWorkspace: React.FC<HostedTrackWorkspaceProps> = (props) => (
  <HarnessLabWorkspace config={SDK_CONFIG} {...props} />
);

export default SdkEngineeringWorkspace;
