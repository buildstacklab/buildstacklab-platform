import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import api, { UserDto } from '../services/api';
import { safeStorageSet } from '../utils/safeStorage';

export interface AuthContextType {
  user: UserDto | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean; // Initial boot session check
  isAuthenticating: boolean; // Login or Signup in-flight
  login: (email: string, password: string) => Promise<void>;
  signup: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthModalOpen: boolean;
  authModalMode: 'login' | 'signup';
  openAuthModal: (mode?: 'login' | 'signup') => void;
  closeAuthModal: () => void;
}

/**
 * Purges all user-specific draft code, last-selected problem/course keys,
 * and track states to prevent cross-account contamination when logging out,
 * registering a new account, or switching accounts.
 */
const clearUserLocalCache = () => {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith('learning_code_') ||
          key.startsWith('learning_draft_') ||
          key.startsWith('learning_last_') ||
          key.startsWith('learning_selected_') ||
          key.startsWith('learning_view_mode') ||
          key.startsWith('learning_active_track') ||
          key.startsWith('learning_lab_track_filter') ||
          key.startsWith('learning_db_') ||
          key.startsWith('learning_systems_') ||
          key.startsWith('learning_sysdesign_') ||
          key.startsWith('learning_sdk_') ||
          key.startsWith('learning_general_'))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (e) {
    console.warn('Failed to clear local storage cache:', e);
  }
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('learning_auth_token');
    } catch {
      return null;
    }
  });

  const [user, setUser] = useState<UserDto | null>(() => {
    try {
      const savedUser = localStorage.getItem('learning_auth_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  // isLoading represents initial session verification on mount ONLY.
  // It should NEVER be set to true during login/signup to prevent unmounting AuthGate.
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('login');

  // Verify stored session token on initial boot
  useEffect(() => {
    const verifySession = async () => {
      const storedToken = localStorage.getItem('learning_auth_token');
      if (!storedToken) {
        setIsLoading(false);
        return;
      }
      try {
        const freshUser = await api.getCurrentUser(storedToken);
        setUser(freshUser);
        setToken(storedToken);
        safeStorageSet('learning_auth_user', JSON.stringify(freshUser));
      } catch (err) {
        console.warn('Session expired or invalid, clearing local session:', err);
        clearUserLocalCache();
        localStorage.removeItem('learning_auth_token');
        localStorage.removeItem('learning_auth_user');
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    verifySession();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setIsAuthenticating(true);
    try {
      const res = await api.login(email, password);

      // If switching to a different user, clear previously cached drafts
      const prevUserStr = localStorage.getItem('learning_auth_user');
      if (prevUserStr) {
        try {
          const prevUser = JSON.parse(prevUserStr);
          if (prevUser.id !== res.user.id) {
            clearUserLocalCache();
          }
        } catch {
          clearUserLocalCache();
        }
      }

      setToken(res.token);
      setUser(res.user);
      safeStorageSet('learning_auth_token', res.token);
      safeStorageSet('learning_auth_user', JSON.stringify(res.user));
      setIsAuthModalOpen(false);
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const signup = useCallback(async (fullName: string, email: string, password: string) => {
    setIsAuthenticating(true);
    try {
      const res = await api.signup(fullName, email, password);

      // Clean slate for brand new user
      clearUserLocalCache();

      setToken(res.token);
      setUser(res.user);
      safeStorageSet('learning_auth_token', res.token);
      safeStorageSet('learning_auth_user', JSON.stringify(res.user));
      setIsAuthModalOpen(false);
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const logout = useCallback(() => {
    clearUserLocalCache();
    localStorage.removeItem('learning_auth_token');
    localStorage.removeItem('learning_auth_user');
    setToken(null);
    setUser(null);
  }, []);

  const openAuthModal = useCallback((mode: 'login' | 'signup' = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token && user),
        isLoading,
        isAuthenticating,
        login,
        signup,
        logout,
        isAuthModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
