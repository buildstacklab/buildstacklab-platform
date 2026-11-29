import React, { useState } from 'react';
import {
  ChevronLeft,
  Play,
  CloudUpload,
  LogOut,
  User as UserIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Brain,
} from 'lucide-react';
import { UserStatsDto } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';

interface LeetCodeNavbarProps {
  onRun: () => void;
  onSubmit: () => void;
  isRunning?: boolean;
  executionType?: 'run' | 'submit';
  onOpenMindsEye?: () => void;
  onOpenProblemCatalog?: () => void;
  onPrevProblem?: () => void;
  onNextProblem?: () => void;
  onRandomProblem?: () => void;
  onBackToHome?: () => void;
  currentProblemTitle?: string;
  userStats?: UserStatsDto | null;
  isCurrentProblemSolved?: boolean;
  hasActiveEditor?: boolean;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: (collapsed: boolean) => void;
}

export const LeetCodeNavbar: React.FC<LeetCodeNavbarProps> = ({
  onRun,
  onSubmit,
  isRunning = false,
  executionType = 'run',
  onOpenMindsEye,
  onOpenProblemCatalog,
  onPrevProblem,
  onNextProblem,
  onRandomProblem,
  onBackToHome,
  currentProblemTitle,
  userStats,
  isCurrentProblemSolved = false,
  hasActiveEditor = false,
  isSidebarCollapsed = false,
  onToggleSidebar,
}) => {
  const { user, isAuthenticated, logout, openAuthModal } = useAuth();
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  return (
    <nav
      style={{
        height: '52px',
        backgroundColor: '#FFFFFF',
        borderBottom: '1px solid #E3E1DE',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 20px',
        color: '#191919',
        fontSize: '13px',
        userSelect: 'none',
        zIndex: 50,
        boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
      }}
    >
      {/* Left Section: BuildStackLab Brand & Navigation */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        {/* Sidenav Expand/Collapse Toggle Button */}
        {onToggleSidebar && (
          <button
            type="button"
            onClick={() => onToggleSidebar(!isSidebarCollapsed)}
            title={isSidebarCollapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '30px',
              height: '30px',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              backgroundColor: isSidebarCollapsed ? '#000000' : '#FFFFFF',
              color: isSidebarCollapsed ? '#FFFFFF' : '#4A4845',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              marginRight: '2px',
            }}
            onMouseEnter={(e) => {
              if (!isSidebarCollapsed) {
                e.currentTarget.style.backgroundColor = '#F7F6F5';
                e.currentTarget.style.color = '#000000';
              }
            }}
            onMouseLeave={(e) => {
              if (!isSidebarCollapsed) {
                e.currentTarget.style.backgroundColor = '#FFFFFF';
                e.currentTarget.style.color = '#4A4845';
              }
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
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              color: '#191919',
              fontWeight: 500,
              fontSize: '12px',
              cursor: 'pointer',
              padding: '5px 11px',
              borderRadius: '6px',
              letterSpacing: '-0.01em',
              transition: 'background-color 0.15s ease, border-color 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#F0EEEB';
              e.currentTarget.style.borderColor = '#D8D5D0';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#FFFFFF';
              e.currentTarget.style.borderColor = '#E3E1DE';
            }}
          >
            <ChevronLeft size={14} color="#6B6966" />
            <span>Courses</span>
          </button>
        )}
      </div>

      {/* Center Section: Run Code & Submit Assignment */}
      {hasActiveEditor && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Mind's Eye Guided Simulation */}
          {onOpenMindsEye && (
            <button
              type="button"
              onClick={onOpenMindsEye}
              title="Activate Guided Spatial Simulation (Mind's Eye)"
              style={{
                backgroundColor: '#FFFBEB',
                color: '#92400E',
                border: '1px solid #FDE68A',
                borderRadius: '6px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                letterSpacing: '-0.01em',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#FEF3C7';
                e.currentTarget.style.borderColor = '#F59E0B';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#FFFBEB';
                e.currentTarget.style.borderColor = '#FDE68A';
              }}
            >
              <Brain size={13} color="#D97706" />
              <span>Mind's Eye</span>
            </button>
          )}

          {/* Run Code Button (Cognition Secondary Button) */}
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            style={{
              backgroundColor: '#FFFFFF',
              color: '#191919',
              border: '1px solid #E3E1DE',
              borderRadius: '6px',
              padding: '6px 14px',
              fontSize: '12px',
              fontWeight: 500,
              letterSpacing: '-0.01em',
              cursor: isRunning ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: isRunning ? 0.6 : 1,
              transition: 'background-color 0.15s ease, border-color 0.15s ease',
            }}
            onMouseEnter={(e) => {
              if (!isRunning) {
                e.currentTarget.style.backgroundColor = '#F0EEEB';
                e.currentTarget.style.borderColor = '#D8D5D0';
              }
            }}
            onMouseLeave={(e) => {
              if (!isRunning) {
                e.currentTarget.style.backgroundColor = '#FFFFFF';
                e.currentTarget.style.borderColor = '#E3E1DE';
              }
            }}
          >
            <Play size={12} fill="#191919" color="#191919" />
            <span>{isRunning && executionType === 'run' ? 'Running...' : 'Run Code'}</span>
          </button>

          {/* Submit Assignment Button (Cognition Primary Solid Black Button) */}
          <button
            type="button"
            onClick={onSubmit}
            disabled={isRunning}
            style={{
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: '1px solid #000000',
              borderRadius: '6px',
              padding: '6px 16px',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '-0.01em',
              cursor: isRunning ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: isRunning ? 0.6 : 1,
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => {
              if (!isRunning) {
                e.currentTarget.style.backgroundColor = '#262626';
              }
            }}
            onMouseLeave={(e) => {
              if (!isRunning) {
                e.currentTarget.style.backgroundColor = '#000000';
              }
            }}
          >
            <CloudUpload size={13} />
            <span>{isRunning && executionType === 'submit' ? 'Submitting...' : 'Submit'}</span>
          </button>
        </div>
      )}

      {/* Right Section: Profile / Auth */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
        {isAuthenticated && user ? (
          <div style={{ position: 'relative' }}>
            {/* User Avatar (Cognition Black Monogram) */}
            <div
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              title={`${user.fullName} (${user.email})`}
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                backgroundColor: '#000000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '12px',
                fontWeight: 600,
                color: '#FFFFFF',
                cursor: 'pointer',
                fontFamily: "'Inter', sans-serif",
                transition: 'opacity 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.85')}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
            >
              {user.fullName ? user.fullName.charAt(0).toUpperCase() : user.email.charAt(0).toUpperCase()}
            </div>

            {/* Profile Dropdown Menu */}
            {isProfileOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '38px',
                  right: 0,
                  width: '230px',
                  backgroundColor: '#FFFFFF',
                  borderRadius: '8px',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.04)',
                  border: '1px solid #E3E1DE',
                  padding: '12px',
                  zIndex: 100,
                }}
              >
                <div style={{ marginBottom: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#000000' }}>{user.fullName}</div>
                  <div style={{ fontSize: '11px', color: '#6B6966', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '2px' }}>
                    {user.email}
                  </div>
                  <div style={{ marginTop: '6px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        color: '#191919',
                        backgroundColor: '#EAE7E3',
                        border: '1px solid #E3E1DE',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontFamily: "'Inter', sans-serif",
                      }}
                    >
                      {user.role}
                    </span>
                  </div>
                </div>

                <div style={{ height: '1px', backgroundColor: '#E3E1DE', margin: '8px 0' }} />

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileOpen(false);
                    logout();
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'none',
                    color: '#DC2626',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#FEF2F2')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <LogOut size={13} />
                  <span>Log Out</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              style={{
                background: 'none',
                border: 'none',
                color: '#191919',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer',
                padding: '6px 12px',
                borderRadius: '6px',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F0EEEB')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('signup')}
              style={{
                backgroundColor: '#000000',
                color: '#FFFFFF',
                border: '1px solid #000000',
                borderRadius: '6px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                letterSpacing: '-0.01em',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
            >
              Join for Free
            </button>
          </div>
        )}
      </div>
    </nav>
  );
};

export default LeetCodeNavbar;
