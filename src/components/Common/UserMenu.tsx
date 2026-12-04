import React, { useState, useEffect, useRef } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const UserMenu: React.FC = () => {
  const { user, isAuthenticated, logout, openAuthModal } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [isOpen]);

  if (!isAuthenticated || !user) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" className="bsl-btn bsl-btn-ghost" style={{ fontSize: 12 }} onClick={() => openAuthModal('login')}>
          Log In
        </button>
        <button type="button" className="bsl-btn bsl-btn-primary" style={{ padding: '6px 14px', fontSize: 12 }} onClick={() => openAuthModal('signup')}>
          Join for Free
        </button>
      </div>
    );
  }

  const initial = (user.fullName || user.email || 'U').charAt(0).toUpperCase();

  return (
    <div ref={menuRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="bsl-user-avatar"
        onClick={() => setIsOpen((prev) => !prev)}
        title={`${user.fullName} (${user.email})`}
        aria-label="Account menu"
      >
        {initial}
      </button>

      {isOpen && (
        <div className="bsl-user-dropdown">
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#000' }}>{user.fullName}</div>
            <div style={{ fontSize: 11, color: '#6B6966', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
              {user.email}
            </div>
            <div style={{ marginTop: 6 }}>
              <span className="bsl-user-role-badge">{user.role}</span>
            </div>
          </div>
          <div style={{ height: 1, background: '#E3E1DE', margin: '8px 0' }} />
          <button
            type="button"
            className="bsl-user-logout"
            onClick={() => {
              setIsOpen(false);
              logout();
            }}
          >
            <LogOut size={13} />
            <span>Log Out</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default UserMenu;
