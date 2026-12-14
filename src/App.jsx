import React, { useEffect, useState } from 'react';
import LeetCodeLayout from './components/LeetCodeLayout';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import AuthModal from './components/Auth/AuthModal';
import AuthGate from './components/Auth/AuthGate';
import { BuildStackLabLogo } from './components/Brand/BuildStackLabLogo';
import { SharedBoardViewer } from './components/WhiteboardStudio/SharedBoardViewer';

function readShareTokenFromHash() {
  if (typeof window === 'undefined') return null;
  const match = window.location.hash.match(/^#\/share\/([A-Za-z0-9_-]+)$/);
  return match ? match[1] : null;
}

function AppContent() {
  const { isAuthenticated, isLoading } = useAuth();
  const [shareToken, setShareToken] = useState(() => readShareTokenFromHash());

  useEffect(() => {
    const onHashChange = () => setShareToken(readShareTokenFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (shareToken) {
    return (
      <SharedBoardViewer
        token={shareToken}
        onExitToApp={(target) => {
          window.location.hash = target === 'signup' ? '#/signup' : '';
          setShareToken(null);
        }}
      />
    );
  }

  // Loading state while verifying active token on mount
  if (isLoading) {
    return (
      <div
        style={{
          height: '100vh',
          width: '100vw',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#F7F6F5',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <div style={{ marginBottom: '20px' }}>
          <BuildStackLabLogo size={36} />
        </div>
        <div
          style={{
            width: '32px',
            height: '32px',
            border: '3px solid #E3E1DE',
            borderTop: '3px solid #000000',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <style>{`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  // Mandatory Authentication Gate: platform is completely inaccessible without logging in or signing up
  if (!isAuthenticated) {
    return <AuthGate />;
  }

  return (
    <>
      <LeetCodeLayout />
      <AuthModal />
    </>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
