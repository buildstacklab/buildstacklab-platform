import React from 'react';
import {
  ChevronLeft,
  Play,
  CloudUpload,
  PanelLeftClose,
  PanelLeftOpen,
  Brain,
  Sparkles,
  Video,
} from 'lucide-react';
import { UserStatsDto } from '../../services/api';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import UserMenu from '../Common/UserMenu';

interface LeetCodeNavbarProps {
  onRun: () => void;
  onSubmit: () => void;
  isRunning?: boolean;
  executionType?: 'run' | 'submit';
  onOpenMindsEye?: () => void;
  onBackToHome?: () => void;
  currentProblemTitle?: string;
  userStats?: UserStatsDto | null;
  isCurrentProblemSolved?: boolean;
  hasActiveEditor?: boolean;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: (collapsed: boolean) => void;
  onOpenWhiteboardLibrary?: () => void;
  onOpenWhiteboardStudio?: () => void;
  onOpenProblemCatalog?: () => void;
  onPrevProblem?: () => void;
  onNextProblem?: () => void;
  onRandomProblem?: () => void;
}

export const LeetCodeNavbar: React.FC<LeetCodeNavbarProps> = ({
  onRun,
  onSubmit,
  isRunning = false,
  executionType = 'run',
  onOpenMindsEye,
  onBackToHome,
  hasActiveEditor = false,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onOpenWhiteboardLibrary,
  onOpenWhiteboardStudio,
}) => (
  <nav
    style={{
      height: 52, background: '#FFFFFF', borderBottom: '1px solid #E3E1DE',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '0 20px', color: '#191919', fontSize: 13, userSelect: 'none',
      zIndex: 50, boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {onToggleSidebar && (
        <button
          type="button"
          onClick={() => onToggleSidebar(!isSidebarCollapsed)}
          title={isSidebarCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          className="bsl-btn bsl-btn-secondary"
          style={{
            width: 30, height: 30, padding: 0, marginRight: 2,
            background: isSidebarCollapsed ? '#000' : '#fff',
            borderColor: isSidebarCollapsed ? '#000' : '#E3E1DE',
            color: isSidebarCollapsed ? '#fff' : '#4A4845',
          }}
        >
          {isSidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      )}

      <div title="BuildStackLab Home">
        <BuildStackLabLogo
          size={28}
          variant="light"
          onClick={onBackToHome}
          style={{ cursor: onBackToHome ? 'pointer' : 'default' }}
        />
      </div>

      {onBackToHome && (
        <button
          type="button"
          onClick={onBackToHome}
          title="Return to Courses & Learning Hub"
          className="bsl-btn bsl-btn-secondary"
          style={{ padding: '5px 11px', fontSize: 12, fontWeight: 500, borderColor: '#E3E1DE', color: '#191919' }}
        >
          <ChevronLeft size={14} color="#6B6966" />
          <span>Courses</span>
        </button>
      )}

      {onOpenWhiteboardLibrary && (
        <button
          type="button"
          onClick={onOpenWhiteboardLibrary}
          title="Open Saved Whiteboards Studio"
          className="bsl-btn bsl-btn-secondary"
          style={{ padding: '5px 11px', fontSize: 12, fontWeight: 500, borderColor: '#E3E1DE', color: '#191919' }}
        >
          <Video size={13} color="#191919" />
          <span>Whiteboards</span>
        </button>
      )}
      {onOpenWhiteboardStudio && (
        <button
          type="button"
          onClick={onOpenWhiteboardStudio}
          title="Open Clean AI Whiteboard Chat Screen (PDF or Text -> Whiteboard)"
          className="bsl-btn"
          style={{ background: '#FFFBEB', color: '#92400E', borderColor: '#FDE68A', padding: '5px 11px', fontSize: 12, fontWeight: 700 }}
        >
          <Sparkles size={13} color="#D97706" />
          <span>AI Whiteboard</span>
        </button>
      )}
    </div>

    {hasActiveEditor && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {onOpenMindsEye && (
          <button
            type="button"
            onClick={onOpenMindsEye}
            title="Activate Guided Spatial Simulation (Mind's Eye)"
            className="bsl-btn"
            style={{ background: '#FFFBEB', color: '#92400E', borderColor: '#FDE68A', padding: '6px 14px', fontSize: 12 }}
          >
            <Brain size={13} color="#D97706" />
            <span>Mind's Eye</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRun}
          disabled={isRunning}
          className="cognition-btn-secondary"
          style={{ padding: '6px 14px', fontWeight: 500 }}
        >
          <Play size={12} fill="#191919" color="#191919" />
          <span>{isRunning && executionType === 'run' ? 'Running...' : 'Run Code'}</span>
        </button>

        <button
          type="button"
          onClick={onSubmit}
          disabled={isRunning}
          className="cognition-btn-primary"
          style={{ padding: '6px 16px' }}
        >
          <CloudUpload size={13} />
          <span>{isRunning && executionType === 'submit' ? 'Submitting...' : 'Submit'}</span>
        </button>
      </div>
    )}

    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <UserMenu />
    </div>
  </nav>
);

export default LeetCodeNavbar;
