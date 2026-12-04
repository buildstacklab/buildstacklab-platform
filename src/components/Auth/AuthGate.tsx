import React, { useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Code2,
  Layers,
  FileText,
  Cpu,
  Database,
  Network,
  Terminal,
  Check,
} from 'lucide-react';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { UNIVERSITY_PARTNERS } from '../../utils/platformPartners';
import AuthForm from './AuthForm';

const NAV_LINKS = [
  { id: 'tracks', label: 'Engineering Tracks' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'languages', label: 'Languages' },
  { id: 'syllabi', label: 'Syllabi' },
] as const;

const VALUE_PILLARS = [
  { Icon: FileText, color: '#FFFFFF', title: 'Ingest Literature & Research Papers', desc: 'Upload PDFs to automatically generate hands-on labs and test harnesses.' },
  { Icon: Layers, color: '#FFFFFF', title: 'Deep Engineering Tracks', desc: 'Algorithms, OS Concurrency, Database Storage Engines, and System Design.' },
  { Icon: Code2, color: '#FFFFFF', title: 'Automated Multi-Language Judge', desc: 'Instant evaluation with live stress tests in Java, Python3, C++, TypeScript, and JS.' },
  { Icon: CheckCircle2, color: '#10B981', title: 'Persistent Cloud Workspace', desc: 'Drafts, benchmark history, and solved submissions automatically synced.' },
] as const;

const METRICS = [
  { value: '4 Tracks', color: '#000000', label: 'Algorithms, OS, Database Engines & Systems' },
  { value: '5 Languages', color: '#000000', label: 'Java, Python 3, C++, TypeScript, JavaScript' },
  { value: '100% Autograded', color: '#059669', label: 'Multi-Threaded & Storage Invariant Judge' },
  { value: '< 5s Synthesis', color: '#000000', label: 'Instant PDF-to-Coding Labs via AI Synthesis' },
] as const;

const TRACK_CARDS = [
  {
    track: 'TRACK 01', title: 'Algorithmic Foundations', accent: '#6B6966', iconColor: '#000000',
    iconBg: '#F7F6F5', iconBorder: '#E3E1DE', Icon: Terminal,
    desc: 'Solve graph traversals, dynamic programming, entity resolutions, and complex constraint optimizations generated directly from computer science literature.',
    tags: 'Cypher Patterns • Dynamic Trees • Dijkstra • GraphRAG',
  },
  {
    track: 'TRACK 02', title: 'OS & Systems Internals', accent: '#2563EB', iconColor: '#2563EB',
    iconBg: '#EFF6FF', iconBorder: '#DBEAFE', Icon: Cpu,
    desc: 'Multi-threaded concurrency, mutexes, condition variables, and lock-free Treiber stacks. Evaluated under 32-thread concurrent contention suites.',
    tags: 'CAS Primitives • Zero Deadlock • Bounded Buffers • Page Cache',
  },
  {
    track: 'TRACK 03', title: 'Database & Storage Engines', accent: '#059669', iconColor: '#059669',
    iconBg: '#ECFDF5', iconBorder: '#A7F3D0', Icon: Database,
    desc: 'Implement storage engines from scratch: B+ Tree page splitting, Write-Ahead Logging (WAL), ARIES crash recovery replay, and MVCC snapshot isolation.',
    tags: 'B+ Trees • LSM Compaction • ARIES WAL • MVCC Snapshots',
  },
  {
    track: 'TRACK 04', title: 'System Design (HLD & LLD)', accent: '#7C3AED', iconColor: '#7C3AED',
    iconBg: '#F5F3FF', iconBorder: '#DDD6FE', Icon: Network,
    desc: 'Design globally distributed microservices. Calculate capacity math (500K QPS), balance CAP theorem trade-offs, and implement Low-Level OOP component classes.',
    tags: 'Rate Limiters • Distributed ID • Webhook Engines • CDN Edge',
  },
] as const;

const PIPELINE_STEPS = [
  { step: 1, title: 'Upload Academic Literature', desc: 'Drag and drop university syllabi, lecture slide PDFs, or published research whitepapers into your course workspace.' },
  { step: 2, title: 'Automated Invariant & Test Extraction', desc: 'Our proprietary AI engine parses theoretical concepts to formulate algorithmic invariants, starter boilerplate, and comprehensive stress verification test suites.' },
  { step: 3, title: 'Solve & Live Judge Evaluation', desc: 'Write code in 5 languages directly inside our Monaco-powered editor. Run live automated tests and save submission history permanently.' },
] as const;

const LANGUAGES = ['Java 21', 'Python 3.12', 'C++ 20', 'TypeScript 5.x', 'JavaScript (ES2024)'] as const;

export const AuthGate: React.FC = () => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');

  const scrollToAuth = (targetMode: 'login' | 'signup') => {
    setMode(targetMode);
    document.getElementById('auth-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      id="marketing-page-root"
      style={{
        height: '100vh', maxHeight: '100vh', width: '100%', overflowY: 'auto', overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch', scrollBehavior: 'smooth', background: '#F7F6F5', color: '#191919',
        fontFamily: 'var(--font-sans)', display: 'flex', flexDirection: 'column',
      }}
    >
      {/* 1. Sticky Navigation */}
      <header
        style={{
          position: 'sticky', top: 0, zIndex: 50, background: 'rgba(255, 255, 255, 0.94)',
          backdropFilter: 'blur(10px)', borderBottom: '1px solid #E3E1DE', height: 64,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 32px', flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
          <BuildStackLabLogo size={28} variant="light" />
          <nav style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="bsl-btn-ghost"
                style={{ fontSize: 13, color: '#6B6966', padding: '6px 4px', borderRadius: 4, cursor: 'pointer', border: 'none', background: 'none' }}
              >
                {link.label}
              </button>
            ))}
          </nav>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" onClick={() => scrollToAuth('login')} className="bsl-btn bsl-btn-ghost" style={{ fontSize: 13 }}>
            Log In
          </button>
          <button type="button" onClick={() => scrollToAuth('signup')} className="bsl-btn bsl-btn-primary" style={{ padding: '7px 16px', fontSize: 13 }}>
            <span>Join for Free</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* 2. Hero + Auth Card */}
      <section style={{ padding: '48px 24px 64px', maxWidth: 1200, margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div className="cognition-pill" style={{ background: '#fff', border: '1px solid #E3E1DE', padding: '5px 14px', fontSize: 12, marginBottom: 20 }}>
          <Sparkles size={14} color="#000" />
          <span>AI-Powered Computer Science Education • Instant Lab Synthesis</span>
        </div>

        <h1 style={{ fontSize: 44, fontWeight: 800, textAlign: 'center', color: '#000', lineHeight: 1.18, letterSpacing: '-0.03em', maxWidth: 860, margin: '0 0 16px' }}>
          Transform CS Literature & Syllabi Into Autograded Code Labs
        </h1>

        <p style={{ fontSize: 16, color: '#6B6966', textAlign: 'center', maxWidth: 720, lineHeight: 1.6, margin: '0 0 40px' }}>
          Bridge the gap between theoretical computer science research and production code. Ingest PDF lecture slides or papers to automatically synthesize multi-language challenges, kernel concurrency suites, and distributed architecture blueprints.
        </p>

        <div
          id="auth-card"
          style={{
            width: '100%', maxWidth: 960, display: 'flex', background: '#fff', borderRadius: 12,
            boxShadow: '0 12px 36px rgba(0, 0, 0, 0.08), 0 2px 6px rgba(0, 0, 0, 0.04)',
            border: '1px solid #E3E1DE', overflow: 'hidden',
          }}
        >
          <div style={{ flex: '1 1 50%', background: '#000', color: '#fff', padding: '44px 38px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(255, 255, 255, 0.1)', padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600, marginBottom: 18 }}>
                <Sparkles size={13} color="#fff" />
                <span>BuildStackLab Developer Platform</span>
              </div>

              <h2 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 12px', lineHeight: 1.3, letterSpacing: '-0.02em' }}>
                Master Software Engineering With Real-World Labs
              </h2>

              <p style={{ fontSize: 13, color: '#B3B0AB', lineHeight: 1.55, margin: '0 0 26px' }}>
                Sign in to turn computer science literature into autograded coding challenges and sync your progress across devices.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
                {VALUE_PILLARS.map(({ Icon, color, title, desc }) => (
                  <div key={title} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <Icon size={17} color={color} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{title}</div>
                      <div style={{ fontSize: 12, color: '#B3B0AB', marginTop: 2 }}>{desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 32, paddingTop: 18, borderTop: '1px solid #262626', fontSize: 11, color: '#8A8784' }}>
              © 2026 BuildStackLab Inc. • All systems operational
            </div>
          </div>

          <div style={{ flex: '1 1 50%', padding: '40px 36px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ display: 'flex', background: '#F7F6F5', borderRadius: 8, border: '1px solid #E3E1DE', padding: 3, marginBottom: 18 }}>
              {(['login', 'signup'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMode(tab)}
                  style={{
                    flex: 1, padding: 8, borderRadius: 6, border: 'none', fontWeight: 600, fontSize: 12, cursor: 'pointer',
                    background: mode === tab ? '#000' : 'transparent',
                    color: mode === tab ? '#fff' : '#6B6966',
                  }}
                >
                  {tab === 'login' ? 'Log In' : 'Join for Free'}
                </button>
              ))}
            </div>

            <AuthForm
              key={mode}
              mode={mode}
              onModeChange={setMode}
              loginSubmitLabel="Log In to Workspace"
              signupSubmitLabel="Create Account & Start Learning"
              loadingLabel="Authenticating..."
              joinPrompt="Don't have an account?"
              joinActionLabel="Join for free"
            />
          </div>
        </div>
      </section>

      {/* 3. Performance Metrics Strip */}
      <section style={{ borderTop: '1px solid #E3E1DE', borderBottom: '1px solid #E3E1DE', background: '#fff', padding: '28px 24px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 24, alignItems: 'center' }}>
          {METRICS.map((m) => (
            <div key={m.value} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 26, fontWeight: 800, color: m.color, letterSpacing: '-0.02em' }}>{m.value}</div>
              <div style={{ fontSize: 12, color: '#6B6966', marginTop: 3, fontWeight: 500 }}>{m.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. The 4 Engineering Tracks */}
      <section id="tracks" style={{ padding: '72px 24px', maxWidth: 1200, margin: '0 auto', width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 44 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6B6966', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
            Specialized Engineering Tracks
          </div>
          <h2 style={{ fontSize: 32, fontWeight: 800, color: '#000', letterSpacing: '-0.02em', margin: '0 0 12px' }}>
            Four Dedicated Disciplines for Serious Engineers
          </h2>
          <p style={{ fontSize: 14, color: '#6B6966', maxWidth: 640, margin: '0 auto', lineHeight: 1.5 }}>
            Move beyond superficial interview tricks. Build concrete kernel primitives, storage tree layouts, and high-throughput distributed systems.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 20 }}>
          {TRACK_CARDS.map(({ track, title, accent, iconColor, iconBg, iconBorder, Icon, desc, tags }) => (
            <div key={track} className="cognition-card" style={{ borderRadius: 10, padding: '26px 22px', display: 'flex', flexDirection: 'column' }}>
              <div style={{ width: 40, height: 40, borderRadius: 8, background: iconBg, border: `1px solid ${iconBorder}`, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Icon size={20} color={iconColor} />
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: accent, letterSpacing: 0.4, marginBottom: 4 }}>{track}</div>
              <h3 style={{ fontSize: 17, fontWeight: 700, color: '#000', margin: '0 0 10px' }}>{title}</h3>
              <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.5, margin: '0 0 18px', flex: 1 }}>{desc}</p>
              <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 12, fontSize: 11, color: '#0F172A', fontWeight: 600 }}>{tags}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. How It Works Pipeline */}
      <section id="how-it-works" style={{ background: '#fff', borderTop: '1px solid #E3E1DE', borderBottom: '1px solid #E3E1DE', padding: '72px 24px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#6B6966', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
              Automated Synthesis Pipeline
            </div>
            <h2 style={{ fontSize: 30, fontWeight: 800, color: '#000', letterSpacing: '-0.02em', margin: 0 }}>
              From PDF Paper to Live Autograded Lab in 5 Seconds
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 28 }}>
            {PIPELINE_STEPS.map(({ step, title, desc }) => (
              <div key={step} style={{ padding: 24, borderRadius: 10, background: '#F7F6F5', border: '1px solid #E3E1DE' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#000', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, marginBottom: 14 }}>
                  {step}
                </div>
                <h4 style={{ fontSize: 16, fontWeight: 700, color: '#000', margin: '0 0 8px' }}>{title}</h4>
                <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.55, margin: 0 }}>{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Multi-Language Matrix */}
      <section id="languages" style={{ padding: '64px 24px', maxWidth: 1100, margin: '0 auto', width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6B6966', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>
            Polyglot Execution Engine
          </div>
          <h2 style={{ fontSize: 28, fontWeight: 800, color: '#000', margin: '0 0 10px' }}>Evaluate Solutions Across 5 Production Languages</h2>
          <p style={{ fontSize: 13, color: '#64748B', margin: 0 }}>
            Every problem features tailor-made starter templates and stress-test harnesses in your chosen runtime.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 14 }}>
          {LANGUAGES.map((lang) => (
            <div key={lang} className="cognition-card" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <Check size={16} color="#059669" />
              <span>{lang}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 7. University Syllabi & Partners */}
      <section id="syllabi" style={{ borderTop: '1px solid #E3E1DE', background: '#fff', padding: '64px 24px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6B6966', letterSpacing: 0.8, marginBottom: 10 }}>
            COMPATIBLE WITH TOP UNIVERSITY SYLLABI & PLATFORMS
          </div>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: '#000', margin: '0 0 10px', letterSpacing: '-0.02em' }}>
            Turn Academic Syllabi & Papers Into Runnable Coding Labs
          </h2>
          <p style={{ fontSize: 14, color: '#6B6966', maxWidth: 680, margin: '0 auto 36px', lineHeight: 1.5 }}>
            Directly upload lecture notes, course readers, and research PDFs from premier institutions to generate auto-graded programming challenges.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', justifyContent: 'center', gap: 16 }}>
            {UNIVERSITY_PARTNERS.map(({ id, name, subtitle, Logo }) => (
              <div
                key={id}
                className="cognition-card"
                style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 12, minWidth: 220 }}
              >
                <div style={{ width: 32, height: 32, borderRadius: 6, background: '#F7F6F5', border: '1px solid #ECEAE7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Logo size={18} />
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#191919', lineHeight: 1.25 }}>{name}</div>
                  <div style={{ fontSize: 11, color: '#8A8784', marginTop: 2, fontWeight: 500 }}>{subtitle}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Global Footer */}
      <footer style={{ borderTop: '1px solid #E3E1DE', background: '#F7F6F5', padding: '40px 32px 32px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <BuildStackLabLogo size={24} variant="light" />
              <span style={{ fontSize: 12, color: '#6B6966' }}>
                Master software engineering through hands-on autograded code labs.
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12 }}>
              <button type="button" onClick={() => scrollToAuth('login')} className="bsl-btn-ghost" style={{ padding: 0, cursor: 'pointer', border: 'none', background: 'none', color: '#475569' }}>Log In</button>
              <button type="button" onClick={() => scrollToAuth('signup')} className="bsl-btn-ghost" style={{ padding: 0, cursor: 'pointer', border: 'none', background: 'none', color: '#475569' }}>Join for Free</button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #E3E1DE', paddingTop: 20, fontSize: 11, color: '#8A8784', flexWrap: 'wrap', gap: 12 }}>
            <div>© 2026 BuildStackLab Inc. All rights reserved.</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#10B981' }} />
              <span style={{ color: '#059669', fontWeight: 600 }}>All Systems Operational</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default AuthGate;
