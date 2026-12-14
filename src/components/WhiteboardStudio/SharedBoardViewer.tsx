import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import api, { type PublicSharedBoardDto, type WhiteboardDto } from '../../services/api';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { Whiteboard } from '../Common/Whiteboard';
import { WhiteboardVideoPlayer } from '../Common/WhiteboardVideoPlayer';

interface SharedBoardViewerProps {
  token: string;
  onExitToApp: (target?: 'home' | 'signup') => void;
}

/**
 * Public read-only viewer for shared AI Whiteboards and Freehand Canvases.
 */
export const SharedBoardViewer: React.FC<SharedBoardViewerProps> = ({ token, onExitToApp }) => {
  const [board, setBoard] = useState<PublicSharedBoardDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nightMode, setNightMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api
      .getPublicSharedBoard(token)
      .then((res) => {
        if (!cancelled) setBoard(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'This shared whiteboard is unavailable.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        display: 'flex',
        flexDirection: 'column',
        background: '#FBFBF9',
        color: '#191919',
        fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, sans-serif)',
      }}
    >
      {/* Top Notion-style Public Header */}
      <header
        style={{
          height: 56,
          padding: '0 20px',
          background: '#FFFFFF',
          borderBottom: '1px solid rgba(55, 53, 47, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button
            type="button"
            onClick={() => onExitToApp('home')}
            style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', flexShrink: 0 }}
            aria-label="Go to BuildStackLab"
          >
            <BuildStackLabLogo size={24} variant="light" showBadge={false} />
          </button>
          <span style={{ color: '#D3D1CB' }}>/</span>
          <span style={{ fontSize: 13.5, fontWeight: 600, color: '#191919', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {board?.title || 'Shared Whiteboard'}
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 999,
              background: '#F3F2EF',
              color: '#5C5A55',
              flexShrink: 0,
            }}
          >
            Read-only
          </span>
        </div>

        <button
          type="button"
          onClick={() => onExitToApp('signup')}
          className="mkt-cta-primary"
          style={{ padding: '7px 14px', fontSize: 12.5, flexShrink: 0 }}
        >
          <Sparkles size={13} />
          <span>Create your own free</span>
          <ArrowRight size={13} />
        </button>
      </header>

      {/* Main Content */}
      <main style={{ flex: 1, minHeight: 0, padding: '12px', display: 'flex', flexDirection: 'column' }}>
        {loading ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#6B6966', fontSize: 14 }}>
            <Loader2 size={18} className="animate-spin" />
            <span>Loading shared whiteboard…</span>
          </div>
        ) : errorMsg || !board ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center', padding: 24 }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Shared whiteboard not found</h2>
            <p style={{ margin: 0, fontSize: 13.5, color: '#6B6966', maxWidth: 420 }}>
              {errorMsg || 'This link may have been revoked or made private by its owner.'}
            </p>
            <button type="button" onClick={() => onExitToApp('signup')} className="mkt-cta-primary">
              <span>Try BuildStackLab free</span>
              <ArrowRight size={14} />
            </button>
          </div>
        ) : board.type === 'lesson' && board.lesson ? (
          <div style={{ flex: 1, minHeight: 0, borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(55, 53, 47, 0.1)', background: '#FFFFFF' }}>
            <WhiteboardVideoPlayer
              lesson={board.lesson}
              title={board.title}
              autoPlayOnLessonChange={true}
              readOnly={true}
            />
          </div>
        ) : (
          <div style={{ flex: 1, minHeight: 0, borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(55, 53, 47, 0.1)', background: '#FFFFFF', display: 'flex', flexDirection: 'column' }}>
            <Whiteboard
              key={token}
              entityKey={`shared_${token}`}
              storageKey={`bsl_shared_${token}`}
              floatingTitle={board.title}
              exportFilename={`${board.title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'shared-canvas'}.png`}
              canSaveRemote={false}
              onLoadRemote={async () =>
                ({
                  id: token,
                  problemId: token,
                  data: board.canvasData ?? '',
                  updatedAt: new Date().toISOString(),
                }) as WhiteboardDto
              }
              themeMode="toggleable"
              isNightMode={nightMode}
              onToggleNightMode={() => setNightMode((n) => !n)}
              allowPopOut={false}
              readOnly={true}
              hidePlaceholder={true}
              dockedBorderRadius="0px"
            />
          </div>
        )}
      </main>
    </div>
  );
};

export default SharedBoardViewer;
