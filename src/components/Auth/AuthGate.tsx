import React, { useState, FormEvent } from 'react';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Sparkles,
  ArrowRight,
  Loader2,
  CheckCircle2,
  Code2,
  ShieldCheck,
  GraduationCap,
  Layers,
  FileText,
  Cpu,
  Database,
  Network,
  Terminal,
  Zap,
  BookOpen,
  Check,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { UNIVERSITY_PARTNERS } from '../Brand/UniversityPartnerLogos';

export const AuthGate: React.FC = () => {
  const { login, signup, isAuthenticating } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'signup' && !fullName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    if (!password || password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await signup(fullName, email, password);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Authentication failed. Please verify your credentials.');
    }
  };

  const scrollToAuth = (targetMode: 'login' | 'signup') => {
    setMode(targetMode);
    setErrorMessage(null);
    const el = document.getElementById('auth-card');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      id="marketing-page-root"
      style={{
        height: '100vh',
        maxHeight: '100vh',
        width: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch',
        scrollBehavior: 'smooth',
        backgroundColor: '#F7F6F5',
        color: '#191919',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* 1. Global Sticky Marketing Navigation */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          backgroundColor: 'rgba(255, 255, 255, 0.94)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid #E3E1DE',
          height: '64px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 32px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '32px' }}>
          <BuildStackLabLogo size={28} variant="light" />

          {/* Nav Links */}
          <nav style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <button
              type="button"
              onClick={() => scrollToSection('tracks')}
              style={{
                background: 'none',
                border: 'none',
                fontSize: '13px',
                fontWeight: 500,
                color: '#6B6966',
                cursor: 'pointer',
                padding: '6px 4px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
            >
              Tracks
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              style={{
                background: 'none',
                border: 'none',
                fontSize: '13px',
                fontWeight: 500,
                color: '#6B6966',
                cursor: 'pointer',
                padding: '6px 4px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('languages')}
              style={{
                background: 'none',
                border: 'none',
                fontSize: '13px',
                fontWeight: 500,
                color: '#6B6966',
                cursor: 'pointer',
                padding: '6px 4px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
            >
              Languages
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('syllabi')}
              style={{
                background: 'none',
                border: 'none',
                fontSize: '13px',
                fontWeight: 500,
                color: '#6B6966',
                cursor: 'pointer',
                padding: '6px 4px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
            >
              Syllabi
            </button>
          </nav>
        </div>

        {/* Right CTA Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            type="button"
            onClick={() => scrollToAuth('login')}
            style={{
              background: 'none',
              border: 'none',
              color: '#191919',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: '6px 14px',
            }}
          >
            Log In
          </button>

          <button
            type="button"
            onClick={() => scrollToAuth('signup')}
            style={{
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: '1px solid #000000',
              borderRadius: '6px',
              padding: '7px 16px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#262626')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#000000')}
          >
            <span>Join for Free</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* 2. Hero Section with Auth Gate Card */}
      <section
        style={{
          padding: '48px 24px 64px',
          maxWidth: '1200px',
          margin: '0 auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}
      >
        {/* Eyebrow Pill */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E3E1DE',
            padding: '5px 14px',
            borderRadius: '24px',
            fontSize: '12px',
            fontWeight: 600,
            color: '#191919',
            marginBottom: '20px',
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
          }}
        >
          <Sparkles size={14} color="#000000" />
          <span>AI-Powered Computer Science Education • Instant Lab Synthesis</span>
        </div>

        {/* Hero Title */}
        <h1
          style={{
            fontSize: '44px',
            fontWeight: 800,
            textAlign: 'center',
            color: '#000000',
            lineHeight: '1.18',
            letterSpacing: '-0.03em',
            maxWidth: '860px',
            margin: '0 0 16px 0',
          }}
        >
          Transform CS Literature & Syllabi Into Autograded Code Labs
        </h1>

        {/* Hero Subtitle */}
        <p
          style={{
            fontSize: '16px',
            color: '#6B6966',
            textAlign: 'center',
            maxWidth: '720px',
            lineHeight: '1.6',
            margin: '0 0 40px 0',
          }}
        >
          Bridge the gap between theoretical computer science research and production code. Ingest PDF lecture slides or papers to automatically synthesize multi-language challenges, kernel concurrency suites, and distributed architecture blueprints.
        </p>

        {/* The 2-Column Authentication Card */}
        <div
          id="auth-card"
          style={{
            width: '100%',
            maxWidth: '960px',
            display: 'flex',
            backgroundColor: '#FFFFFF',
            borderRadius: '12px',
            boxShadow: '0 12px 36px rgba(0, 0, 0, 0.08), 0 2px 6px rgba(0, 0, 0, 0.04)',
            border: '1px solid #E3E1DE',
            overflow: 'hidden',
          }}
        >
          {/* Left Column: Option A Value Proposition */}
          <div
            style={{
              flex: '1 1 50%',
              backgroundColor: '#000000',
              color: '#FFFFFF',
              padding: '44px 38px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: 'rgba(255, 255, 255, 0.1)',
                  padding: '4px 12px',
                  borderRadius: '20px',
                  fontSize: '11px',
                  fontWeight: 600,
                  marginBottom: '18px',
                  color: '#FFFFFF',
                  letterSpacing: '0.2px',
                }}
              >
                <Sparkles size={13} color="#FFFFFF" />
                <span>BuildStackLab Developer Platform</span>
              </div>

              <h2
                style={{
                  fontSize: '24px',
                  fontWeight: 700,
                  margin: '0 0 12px 0',
                  lineHeight: '1.3',
                  letterSpacing: '-0.02em',
                }}
              >
                Master Software Engineering With Real-World Labs
              </h2>

              <p
                style={{
                  fontSize: '13px',
                  color: '#B3B0AB',
                  lineHeight: '1.55',
                  margin: '0 0 26px 0',
                }}
              >
                Sign in to turn computer science literature into autograded coding challenges and sync your progress across devices.
              </p>

              {/* 4 Core Pillars */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <FileText size={17} color="#FFFFFF" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>Ingest Literature & Research Papers</div>
                    <div style={{ fontSize: '12px', color: '#B3B0AB', marginTop: '2px' }}>
                      Upload PDFs to automatically generate hands-on labs and test harnesses.
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <Layers size={17} color="#FFFFFF" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>Deep Engineering Tracks</div>
                    <div style={{ fontSize: '12px', color: '#B3B0AB', marginTop: '2px' }}>
                      Algorithms, OS Concurrency, Database Storage Engines, and System Design.
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <Code2 size={17} color="#FFFFFF" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>Automated Multi-Language Judge</div>
                    <div style={{ fontSize: '12px', color: '#B3B0AB', marginTop: '2px' }}>
                      Instant evaluation with live stress tests in Java, Python3, C++, TypeScript, and JS.
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <CheckCircle2 size={17} color="#10B981" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>Persistent Cloud Workspace</div>
                    <div style={{ fontSize: '12px', color: '#B3B0AB', marginTop: '2px' }}>
                      Drafts, benchmark history, and solved submissions automatically synced.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '32px' }}>
              © 2026 BuildStackLab Inc. • All systems operational
            </div>
          </div>

          {/* Right Column: Authentication Form */}
          <div
            style={{
              flex: '1 1 50%',
              padding: '40px 36px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            {/* Mode Switcher Tabs */}
            <div
              style={{
                display: 'flex',
                backgroundColor: '#F7F6F5',
                borderRadius: '8px',
                border: '1px solid #E3E1DE',
                padding: '3px',
                marginBottom: '18px',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMessage(null);
                }}
                style={{
                  flex: 1,
                  padding: '8px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: mode === 'login' ? '#000000' : 'transparent',
                  color: mode === 'login' ? '#FFFFFF' : '#6B6966',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMessage(null);
                }}
                style={{
                  flex: 1,
                  padding: '8px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: mode === 'signup' ? '#000000' : 'transparent',
                  color: mode === 'signup' ? '#FFFFFF' : '#6B6966',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                Join for Free
              </button>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div
                style={{
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#DC2626',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  fontSize: '12px',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                }}
              >
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Full Name (Signup only) */}
              {mode === 'signup' && (
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#334155',
                      marginBottom: '6px',
                    }}
                  >
                    Full Name
                  </label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <User
                      size={16}
                      color="#94A3B8"
                      style={{ position: 'absolute', left: '12px', pointerEvents: 'none' }}
                    />
                    <input
                      type="text"
                      required
                      placeholder="e.g. Pavan Kumar"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 12px 10px 36px',
                        borderRadius: '8px',
                        border: '1px solid #CBD5E1',
                        fontSize: '13px',
                        color: '#0F172A',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      onFocus={(e) => (e.target.style.borderColor = '#000000')}
                      onBlur={(e) => (e.target.style.borderColor = '#CBD5E1')}
                    />
                  </div>
                </div>
              )}

              {/* Email Field */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#334155',
                    marginBottom: '6px',
                  }}
                >
                  Email Address
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Mail
                    size={16}
                    color="#94A3B8"
                    style={{ position: 'absolute', left: '12px', pointerEvents: 'none' }}
                  />
                  <input
                    type="email"
                    required
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px 10px 36px',
                      borderRadius: '8px',
                      border: '1px solid #CBD5E1',
                      fontSize: '13px',
                      color: '#0F172A',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                    onFocus={(e) => (e.target.style.borderColor = '#000000')}
                    onBlur={(e) => (e.target.style.borderColor = '#CBD5E1')}
                  />
                </div>
              </div>

              {/* Password Field */}
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#334155',
                    marginBottom: '6px',
                  }}
                >
                  Password
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Lock
                    size={16}
                    color="#94A3B8"
                    style={{ position: 'absolute', left: '12px', pointerEvents: 'none' }}
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 38px 10px 36px',
                      borderRadius: '8px',
                      border: '1px solid #CBD5E1',
                      fontSize: '13px',
                      color: '#0F172A',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                    onFocus={(e) => (e.target.style.borderColor = '#000000')}
                    onBlur={(e) => (e.target.style.borderColor = '#CBD5E1')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      background: 'none',
                      border: 'none',
                      color: '#94A3B8',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isAuthenticating}
                style={{
                  marginTop: '8px',
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  border: '1px solid #000000',
                  borderRadius: '6px',
                  padding: '11px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: isAuthenticating ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: 'none',
                  opacity: isAuthenticating ? 0.7 : 1,
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => !isAuthenticating && (e.currentTarget.style.backgroundColor = '#262626')}
                onMouseLeave={(e) => !isAuthenticating && (e.currentTarget.style.backgroundColor = '#000000')}
              >
                {isAuthenticating ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : mode === 'login' ? (
                  <>
                    <span>Log In to Workspace</span>
                    <ArrowRight size={15} />
                  </>
                ) : (
                  <>
                    <span>Create Account & Start Learning</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>

            {/* Bottom Switcher */}
            <div
              style={{
                marginTop: '18px',
                paddingTop: '14px',
                borderTop: '1px solid #F1F5F9',
                textAlign: 'center',
                fontSize: '13px',
                color: '#64748B',
              }}
            >
              {mode === 'login' ? (
                <span>
                  Don't have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setErrorMessage(null);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#191919',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: 0,
                      textDecoration: 'underline',
                    }}
                  >
                    Join for free
                  </button>
                </span>
              ) : (
                <span>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMessage(null);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#191919',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: 0,
                      textDecoration: 'underline',
                    }}
                  >
                    Log in
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Performance Metrics Strip */}
      <section
        style={{
          borderTop: '1px solid #E3E1DE',
          borderBottom: '1px solid #E3E1DE',
          backgroundColor: '#FFFFFF',
          padding: '28px 24px',
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '24px',
            alignItems: 'center',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '26px', fontWeight: 800, color: '#000000', letterSpacing: '-0.02em' }}>
              4 Tracks
            </div>
            <div style={{ fontSize: '12px', color: '#6B6966', marginTop: '3px', fontWeight: 500 }}>
              Algorithms, OS, Database Engines & Systems
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '26px', fontWeight: 800, color: '#000000', letterSpacing: '-0.02em' }}>
              5 Languages
            </div>
            <div style={{ fontSize: '12px', color: '#6B6966', marginTop: '3px', fontWeight: 500 }}>
              Java, Python 3, C++, TypeScript, JavaScript
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '26px', fontWeight: 800, color: '#059669', letterSpacing: '-0.02em' }}>
              100% Autograded
            </div>
            <div style={{ fontSize: '12px', color: '#6B6966', marginTop: '3px', fontWeight: 500 }}>
              Multi-Threaded & Storage Invariant Judge
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '26px', fontWeight: 800, color: '#000000', letterSpacing: '-0.02em' }}>
              &lt; 5s Synthesis
            </div>
            <div style={{ fontSize: '12px', color: '#6B6966', marginTop: '3px', fontWeight: 500 }}>
              Instant PDF-to-Coding Labs via AI Synthesis
            </div>
          </div>
        </div>
      </section>

      {/* 4. The 4 Engineering Tracks Showcase */}
      <section
        id="tracks"
        style={{
          padding: '72px 24px',
          maxWidth: '1200px',
          margin: '0 auto',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '44px' }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: '#6B6966',
              letterSpacing: '1px',
              textTransform: 'uppercase',
              marginBottom: '8px',
            }}
          >
            Specialized Engineering Tracks
          </div>
          <h2
            style={{
              fontSize: '32px',
              fontWeight: 800,
              color: '#000000',
              letterSpacing: '-0.02em',
              margin: '0 0 12px 0',
            }}
          >
            Four Dedicated Disciplines for Serious Engineers
          </h2>
          <p style={{ fontSize: '14px', color: '#6B6966', maxWidth: '640px', margin: '0 auto', lineHeight: '1.5' }}>
            Move beyond superficial interview tricks. Build concrete kernel primitives, storage tree layouts, and high-throughput distributed systems.
          </p>
        </div>

        {/* 4 Tracks Cards Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '20px',
          }}
        >
          {/* Track 1: Algorithmic Foundations */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '10px',
              padding: '26px 22px',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
              transition: 'all 0.15s ease',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '8px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <Terminal size={20} color="#000000" />
            </div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', letterSpacing: '0.4px', marginBottom: '4px' }}>
              TRACK 01
            </div>
            <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#000000', margin: '0 0 10px 0' }}>
              Algorithmic Foundations
            </h3>
            <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.5', margin: '0 0 18px 0', flex: 1 }}>
              Solve graph traversals, dynamic programming, entity resolutions, and complex constraint optimizations generated directly from computer science literature.
            </p>
            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '12px', fontSize: '11px', color: '#0F172A', fontWeight: 600 }}>
              Cypher Patterns • Dynamic Trees • Dijkstra • GraphRAG
            </div>
          </div>

          {/* Track 2: OS & Systems Internals */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '10px',
              padding: '26px 22px',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
              transition: 'all 0.15s ease',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '8px',
                backgroundColor: '#EFF6FF',
                border: '1px solid #DBEAFE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <Cpu size={20} color="#2563EB" />
            </div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#2563EB', letterSpacing: '0.4px', marginBottom: '4px' }}>
              TRACK 02
            </div>
            <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#000000', margin: '0 0 10px 0' }}>
              OS & Systems Internals
            </h3>
            <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.5', margin: '0 0 18px 0', flex: 1 }}>
              Multi-threaded concurrency, mutexes, condition variables, and lock-free Treiber stacks. Evaluated under 32-thread concurrent contention suites.
            </p>
            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '12px', fontSize: '11px', color: '#0F172A', fontWeight: 600 }}>
              CAS Primitives • Zero Deadlock • Bounded Buffers • Page Cache
            </div>
          </div>

          {/* Track 3: Database & Storage Engines */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '10px',
              padding: '26px 22px',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
              transition: 'all 0.15s ease',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '8px',
                backgroundColor: '#ECFDF5',
                border: '1px solid #A7F3D0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <Database size={20} color="#059669" />
            </div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669', letterSpacing: '0.4px', marginBottom: '4px' }}>
              TRACK 03
            </div>
            <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#000000', margin: '0 0 10px 0' }}>
              Database & Storage Engines
            </h3>
            <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.5', margin: '0 0 18px 0', flex: 1 }}>
              Implement storage engines from scratch: B+ Tree page splitting, Write-Ahead Logging (WAL), ARIES crash recovery replay, and MVCC snapshot isolation.
            </p>
            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '12px', fontSize: '11px', color: '#0F172A', fontWeight: 600 }}>
              B+ Trees • LSM Compaction • ARIES WAL • MVCC Snapshots
            </div>
          </div>

          {/* Track 4: System Design */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              borderRadius: '10px',
              padding: '26px 22px',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
              transition: 'all 0.15s ease',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '8px',
                backgroundColor: '#F5F3FF',
                border: '1px solid #DDD6FE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
              }}
            >
              <Network size={20} color="#7C3AED" />
            </div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#7C3AED', letterSpacing: '0.4px', marginBottom: '4px' }}>
              TRACK 04
            </div>
            <h3 style={{ fontSize: '17px', fontWeight: 700, color: '#000000', margin: '0 0 10px 0' }}>
              System Design (HLD & LLD)
            </h3>
            <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.5', margin: '0 0 18px 0', flex: 1 }}>
              Design globally distributed microservices. Calculate capacity math (500K QPS), balance CAP theorem trade-offs, and implement Low-Level OOP component classes.
            </p>
            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '12px', fontSize: '11px', color: '#0F172A', fontWeight: 600 }}>
              Rate Limiters • Distributed ID • Webhook Engines • CDN Edge
            </div>
          </div>
        </div>
      </section>

      {/* 5. How It Works Pipeline */}
      <section
        id="how-it-works"
        style={{
          backgroundColor: '#FFFFFF',
          borderTop: '1px solid #E3E1DE',
          borderBottom: '1px solid #E3E1DE',
          padding: '72px 24px',
        }}
      >
        <div style={{ maxWidth: '1100px', margin: '0 auto', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: '48px' }}>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#6B6966',
                letterSpacing: '1px',
                textTransform: 'uppercase',
                marginBottom: '8px',
              }}
            >
              Automated Synthesis Pipeline
            </div>
            <h2 style={{ fontSize: '30px', fontWeight: 800, color: '#000000', letterSpacing: '-0.02em', margin: 0 }}>
              From PDF Paper to Live Autograded Lab in 5 Seconds
            </h2>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '28px',
              position: 'relative',
            }}
          >
            {/* Step 1 */}
            <div
              style={{
                padding: '24px',
                borderRadius: '10px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '14px',
                }}
              >
                1
              </div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, color: '#000000', margin: '0 0 8px 0' }}>
                Upload Academic Literature
              </h4>
              <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.55', margin: 0 }}>
                Drag and drop university syllabi, lecture slide PDFs, or published research whitepapers into your course workspace.
              </p>
            </div>

            {/* Step 2 */}
            <div
              style={{
                padding: '24px',
                borderRadius: '10px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '14px',
                }}
              >
                2
              </div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, color: '#000000', margin: '0 0 8px 0' }}>
                Automated Invariant & Test Extraction
              </h4>
              <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.55', margin: 0 }}>
                Our proprietary AI engine parses theoretical concepts to formulate algorithmic invariants, starter boilerplate, and comprehensive stress verification test suites.
              </p>
            </div>

            {/* Step 3 */}
            <div
              style={{
                padding: '24px',
                borderRadius: '10px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  backgroundColor: '#000000',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '14px',
                }}
              >
                3
              </div>
              <h4 style={{ fontSize: '16px', fontWeight: 700, color: '#000000', margin: '0 0 8px 0' }}>
                Solve & Live Judge Evaluation
              </h4>
              <p style={{ fontSize: '13px', color: '#64748B', lineHeight: '1.55', margin: 0 }}>
                Write code in 5 languages directly inside our Monaco-powered editor. Run live automated tests and save submission history permanently.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Multi-Language Execution Matrix */}
      <section
        id="languages"
        style={{
          padding: '64px 24px',
          maxWidth: '1100px',
          margin: '0 auto',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: '#6B6966',
              letterSpacing: '1px',
              textTransform: 'uppercase',
              marginBottom: '8px',
            }}
          >
            Polyglot Execution Engine
          </div>
          <h2 style={{ fontSize: '28px', fontWeight: 800, color: '#000000', margin: '0 0 10px 0' }}>
            Evaluate Solutions Across 5 Production Languages
          </h2>
          <p style={{ fontSize: '13px', color: '#64748B', margin: 0 }}>
            Every problem features tailor-made starter templates and stress-test harnesses in your chosen runtime.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '14px',
          }}
        >
          {['Java 21', 'Python 3.12', 'C++ 20', 'TypeScript 5.x', 'JavaScript (ES2024)'].map((lang) => (
            <div
              key={lang}
              style={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #E3E1DE',
                borderRadius: '8px',
                padding: '12px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '13px',
                fontWeight: 600,
                color: '#191919',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
              }}
            >
              <Check size={16} color="#059669" />
              <span>{lang}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 7. University Syllabi & Academic Partners */}
      <section
        id="syllabi"
        style={{
          borderTop: '1px solid #E3E1DE',
          backgroundColor: '#FFFFFF',
          padding: '64px 24px',
        }}
      >
        <div style={{ maxWidth: '1100px', margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#6B6966', letterSpacing: '0.8px', marginBottom: '10px' }}>
            COMPATIBLE WITH TOP UNIVERSITY SYLLABI & PLATFORMS
          </div>
          <h2
            style={{
              fontSize: '24px',
              fontWeight: 700,
              color: '#000000',
              margin: '0 0 10px 0',
              letterSpacing: '-0.02em',
            }}
          >
            Turn Academic Syllabi & Papers Into Runnable Coding Labs
          </h2>
          <p
            style={{
              fontSize: '14px',
              color: '#6B6966',
              maxWidth: '680px',
              margin: '0 auto 36px auto',
              lineHeight: 1.5,
            }}
          >
            Directly upload lecture notes, course readers, and research PDFs from premier institutions to generate auto-graded programming challenges.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'stretch',
              justifyContent: 'center',
              gap: '16px',
            }}
          >
            {UNIVERSITY_PARTNERS.map((partner) => {
              const LogoComponent = partner.Logo;
              return (
                <div
                  key={partner.id}
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    borderRadius: '8px',
                    padding: '12px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    transition: 'all 0.15s ease',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
                    cursor: 'default',
                    minWidth: '220px',
                    flex: '0 1 auto',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#C7C4BF';
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 0, 0, 0.06)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = '#E3E1DE';
                    e.currentTarget.style.transform = 'translateY(0px)';
                    e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.02)';
                  }}
                >
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '6px',
                      backgroundColor: '#F7F6F5',
                      border: '1px solid #ECEAE7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <LogoComponent size={18} />
                  </div>
                  <div style={{ textAlign: 'left' }}>
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 600,
                        color: '#191919',
                        lineHeight: 1.25,
                      }}
                    >
                      {partner.name}
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#8A8784',
                        marginTop: '2px',
                        fontWeight: 500,
                      }}
                    >
                      {partner.subtitle}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Global Footer */}
      <footer
        style={{
          borderTop: '1px solid #E3E1DE',
          backgroundColor: '#F7F6F5',
          padding: '40px 32px 32px',
        }}
      >
        <div
          style={{
            maxWidth: '1200px',
            margin: '0 auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '24px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <BuildStackLabLogo size={24} variant="light" />
              <span style={{ fontSize: '12px', color: '#6B6966' }}>
                Master software engineering through hands-on autograded code labs.
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '12px' }}>
              <button
                type="button"
                onClick={() => scrollToAuth('login')}
                style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', fontWeight: 500 }}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => scrollToAuth('signup')}
                style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', fontWeight: 500 }}
              >
                Join for Free
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderTop: '1px solid #E3E1DE',
              paddingTop: '20px',
              fontSize: '11px',
              color: '#8A8784',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>© 2026 BuildStackLab Inc. All rights reserved.</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#10B981' }} />
              <span style={{ color: '#059669', fontWeight: 600 }}>All Systems Operational</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default AuthGate;
