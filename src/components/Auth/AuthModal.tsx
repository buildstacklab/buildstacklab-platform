import React from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import ModalShell from '../Modal/ModalShell';
import AuthForm from './AuthForm';

export const AuthModal: React.FC = () => {
  const { isAuthModalOpen, authModalMode, openAuthModal, closeAuthModal } = useAuth();

  return (
    <ModalShell isOpen={isAuthModalOpen} onClose={closeAuthModal} maxWidth={430} zIndex={9999} titleId="auth-modal-title">
      <div className="bsl-modal-header" style={{ padding: '24px 24px 16px', position: 'relative', display: 'block', borderBottomColor: '#E3E1DE' }}>
        <button
          type="button"
          className="bsl-modal-close"
          onClick={closeAuthModal}
          aria-label="Close"
          style={{ position: 'absolute', top: 20, right: 20 }}
        >
          <X size={18} />
        </button>

        <div style={{ marginBottom: 12 }}>
          <BuildStackLabLogo size={26} />
        </div>

        <h2 id="auth-modal-title" style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700, color: '#000', letterSpacing: '-0.02em' }}>
          {authModalMode === 'login' ? 'Welcome Back' : 'Create Your Account'}
        </h2>
        <p style={{ margin: 0, fontSize: 13, color: '#6B6966', lineHeight: 1.4 }}>
          {authModalMode === 'login'
            ? 'Log in to sync your code drafts, submissions, and course progress.'
            : 'Sign up to build, run, and track your coding assignments across devices.'}
        </p>
      </div>

      <div className="bsl-modal-body" style={{ padding: '20px 24px 24px' }}>
        <AuthForm key={authModalMode} mode={authModalMode} onModeChange={openAuthModal} />
      </div>
    </ModalShell>
  );
};

export default AuthModal;
