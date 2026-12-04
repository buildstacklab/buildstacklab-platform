import React, { useState, FormEvent } from 'react';
import { Mail, Lock, User, Eye, EyeOff, AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface AuthFormProps {
  mode: 'login' | 'signup';
  onModeChange: (nextMode: 'login' | 'signup') => void;
  loginSubmitLabel?: string;
  signupSubmitLabel?: string;
  loadingLabel?: string;
  joinPrompt?: string;
  joinActionLabel?: string;
}

export const AuthForm: React.FC<AuthFormProps> = ({
  mode,
  onModeChange,
  loginSubmitLabel = 'Log In',
  signupSubmitLabel = 'Join for Free',
  loadingLabel = 'Processing...',
  joinPrompt = 'New to BuildStackLab?',
  joinActionLabel = 'Join for Free',
}) => {
  const { login, signup, isAuthenticating } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const switchMode = (nextMode: 'login' | 'signup') => {
    setErrorMessage(null);
    onModeChange(nextMode);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (mode === 'signup' && !fullName.trim()) return setErrorMessage('Please enter your full name.');
    if (!email.trim()) return setErrorMessage('Please enter your email address.');
    if (!password || password.length < 6) return setErrorMessage('Password must be at least 6 characters.');

    try {
      if (mode === 'login') await login(email, password);
      else await signup(fullName, email, password);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Authentication failed. Please check your credentials.');
    }
  };

  const fields = [
    ...(mode === 'signup'
      ? [{ id: 'auth-full-name', label: 'Full Name', type: 'text', placeholder: 'e.g. Pavan Kumar', value: fullName, onChange: setFullName, icon: <User size={16} color="#94A3B8" /> }]
      : []),
    { id: 'auth-email', label: 'Email Address', type: 'email', placeholder: 'name@example.com', value: email, onChange: setEmail, icon: <Mail size={16} color="#94A3B8" /> },
  ];

  return (
    <>
      {errorMessage && (
        <div role="alert" className="bsl-banner bsl-banner--danger" style={{ marginBottom: 16 }}>
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {fields.map((f) => (
          <div key={f.id}>
            <label htmlFor={f.id} className="bsl-label" style={{ color: '#334155' }}>{f.label}</label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span style={{ position: 'absolute', left: 12, pointerEvents: 'none', display: 'flex' }}>{f.icon}</span>
              <input
                id={f.id}
                type={f.type}
                required
                className="bsl-input bsl-input--icon"
                placeholder={f.placeholder}
                value={f.value}
                onChange={(e) => f.onChange(e.target.value)}
              />
            </div>
          </div>
        ))}

        <div>
          <label htmlFor="auth-password" className="bsl-label" style={{ color: '#334155' }}>Password</label>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Lock size={16} color="#94A3B8" style={{ position: 'absolute', left: 12, pointerEvents: 'none' }} />
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              required
              className="bsl-input bsl-input--pw"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              style={{ position: 'absolute', right: 12, background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: 0, display: 'flex' }}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isAuthenticating}
          className="bsl-btn bsl-btn-primary"
          style={{ marginTop: 8, padding: '10px 14px', fontSize: 13 }}
        >
          {isAuthenticating ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              <span>{loadingLabel}</span>
            </>
          ) : (
            <>
              <span>{mode === 'login' ? loginSubmitLabel : signupSubmitLabel}</span>
              <ArrowRight size={15} />
            </>
          )}
        </button>
      </form>

      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #F1F5F9', textAlign: 'center', fontSize: 13, color: '#64748B' }}>
        {mode === 'login' ? (
          <span>
            {joinPrompt}{' '}
            <button
              type="button"
              onClick={() => switchMode('signup')}
              style={{ background: 'none', border: 'none', color: '#191919', fontWeight: 700, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
            >
              {joinActionLabel}
            </button>
          </span>
        ) : (
          <span>
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => switchMode('login')}
              style={{ background: 'none', border: 'none', color: '#191919', fontWeight: 700, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
            >
              Log In
            </button>
          </span>
        )}
      </div>
    </>
  );
};

export default AuthForm;
