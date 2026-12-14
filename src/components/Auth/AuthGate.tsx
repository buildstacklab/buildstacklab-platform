import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  FileText,
  Layers,
  Moon,
  PenTool,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import AuthForm from './AuthForm';
import { NotionMarketingShowcase } from './NotionMarketingShowcase';

const NAV_LINKS = [
  { id: 'live-demo', label: 'Try Demo' },
  { id: 'whiteboard-suite', label: 'Whiteboard & AI' },
  { id: 'slash-commands', label: 'How it works' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQ' },
] as const;

const SLASH_COMMANDS = [
  {
    cmd: '/ai-whiteboard',
    label: 'Generate a lesson',
    icon: Sparkles,
    color: '#7C3AED',
    title: 'Turn any topic or PDF into visual scenes',
    desc: 'Type a prompt or attach a PDF — AI Whiteboard plans teaching scenes and draws clean diagrams step-by-step.',
    previewType: 'ai' as const,
  },
  {
    cmd: '/draw',
    label: 'Sketch freely',
    icon: PenTool,
    color: '#2563EB',
    title: 'Jump straight onto a blank canvas',
    desc: 'Open a pressure-responsive Whiteboard in Day or Night mode with smooth ink physics and auto-save.',
    previewType: 'draw' as const,
  },
  {
    cmd: '/save',
    label: 'Save to library',
    icon: Layers,
    color: '#059669',
    title: 'Keep every lesson one click away',
    desc: 'Save any AI Whiteboard to your personal library so you can reopen and replay scenes anytime.',
    previewType: 'save' as const,
  },
  {
    cmd: '/export',
    label: 'Export anywhere',
    icon: Download,
    color: '#D97706',
    title: '8 export formats right at your cursor',
    desc: 'Choose Study PDF, Scenes PDF, PNG/JPG images, all-scenes ZIP, or studio MP4/WebM video.',
    previewType: 'export' as const,
  },
  {
    cmd: '/delete',
    label: 'Delete board',
    icon: Trash2,
    color: '#DC2626',
    title: 'Keep your workspace tidy',
    desc: 'Remove any saved AI Whiteboard or freehand canvas safely with a clean confirmation step.',
    previewType: 'delete' as const,
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'What files can I upload to AI Whiteboard?',
    a: 'You can upload PDFs, Markdown, plain text, or code files directly from your computer — or select any PDF already stored in your workspace.',
  },
  {
    q: 'Can I use the freehand Whiteboard with a mouse, trackpad, or stylus?',
    a: 'Yes. The Whiteboard canvas uses smooth pointer capture and ink-width physics that feel natural with a mouse, trackpad, or pen display, in both Day and Night modes.',
  },
  {
    q: 'Are my whiteboards and AI lessons saved automatically?',
    a: 'Every freehand canvas and AI Whiteboard lesson is saved to your workspace sidebar so you can reopen, replay, or export it anytime.',
  },
  {
    q: 'Is it free to get started?',
    a: 'Yes — create a free account in seconds to start sketching on Whiteboard and generating step-by-step visual lessons with AI Whiteboard.',
  },
] as const;

type AuthView = 'marketing' | 'login' | 'signup';

function readHashAuthView(): AuthView {
  if (typeof window === 'undefined') return 'marketing';
  if (window.location.hash === '#/login') return 'login';
  if (window.location.hash === '#/signup') return 'signup';
  return 'marketing';
}

export const AuthGate: React.FC = () => {
  const [authView, setAuthView] = useState<AuthView>(() => readHashAuthView());
  const [activeSlash, setActiveSlash] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const onHashChange = () => setAuthView(readHashAuthView());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openAuth = (targetMode: 'login' | 'signup') => {
    try {
      sessionStorage.removeItem('bsl_pending_upgrade');
      window.location.hash = targetMode === 'login' ? '#/login' : '#/signup';
    } catch {
      // ignore hash/storage errors
    }
    setAuthView(targetMode);
  };

  const backToMarketing = () => {
    try {
      if (window.location.hash === '#/login' || window.location.hash === '#/signup') {
        window.history.pushState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      // ignore history errors
    }
    setAuthView('marketing');
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Dedicated Notion-style centered Login / Signup page
  if (authView === 'login' || authView === 'signup') {
    const isSignup = authView === 'signup';
    return (
      <div
        className="mkt-root"
        style={{ background: '#FFFFFF', justifyContent: 'space-between', minHeight: '100vh' }}
      >
        <header
          style={{
            height: 60,
            padding: '0 32px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={backToMarketing}
            style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
            aria-label="Back to BuildStackLab home"
          >
            <BuildStackLabLogo size={26} variant="light" />
          </button>
          <button
            type="button"
            onClick={backToMarketing}
            className="mkt-nav-link"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <ArrowLeft size={14} />
            <span>Back to home</span>
          </button>
        </header>

        <main
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px 20px 64px',
          }}
        >
          <div style={{ width: '100%', maxWidth: 372 }}>
            <div style={{ marginBottom: 26 }}>
              <h1
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: '#191919',
                  letterSpacing: '-0.025em',
                  lineHeight: 1.2,
                  margin: '0 0 6px',
                }}
              >
                {isSignup ? 'Create your workspace' : 'Think it. Make it.'}
              </h1>
              <p style={{ fontSize: 15, color: '#787774', margin: 0, lineHeight: 1.45 }}>
                {isSignup
                  ? 'Start free with 20 AI Whiteboards/month'
                  : 'Log in to your BuildStackLab account'}
              </p>
            </div>

            <AuthForm
              key={authView}
              mode={authView}
              onModeChange={(next) => openAuth(next)}
              loginSubmitLabel="Continue"
              signupSubmitLabel="Create free account"
              loadingLabel="Opening workspace..."
              joinPrompt={isSignup ? 'Already have an account?' : 'Don’t have an account?'}
              joinActionLabel={isSignup ? 'Log in' : 'Sign up free'}
            />

            <p style={{ marginTop: 22, fontSize: 11.5, color: '#91918E', textAlign: 'center', lineHeight: 1.5 }}>
              Free forever for unlimited freehand Whiteboards + 20 AI lessons/month.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const selectedCommand = SLASH_COMMANDS[activeSlash];
  const SelectedCmdIcon = selectedCommand.icon;

  return (
    <div id="marketing-page-root" className="mkt-root">
      {/* 1. Sticky Notion-style Navigation */}
      <header className="mkt-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          <BuildStackLabLogo size={26} variant="light" />
          <nav className="mkt-nav-links-desktop" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="mkt-nav-link"
              >
                {link.label}
              </button>
            ))}
          </nav>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={() => openAuth('login')}
            className="mkt-nav-link"
            style={{ color: '#191919', fontWeight: 600 }}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => openAuth('signup')}
            className="mkt-cta-primary"
            style={{ padding: '7px 14px', fontSize: 13 }}
          >
            <span>Get started free</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* 2. Notion-style Editorial Hero + Live Workspace */}
      <section
        style={{
          padding: '64px 24px 84px',
          maxWidth: 1120,
          margin: '0 auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <svg width="72" height="36" viewBox="0 0 72 36" fill="none" style={{ marginBottom: 14 }} aria-hidden="true">
          <path d="M10 26C16 12 28 8 36 16C44 24 56 18 62 8" stroke="#191919" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="62" cy="8" r="3" fill="#2563EB" />
          <path d="M15 11L19 15M25 6V11" stroke="#6B6966" strokeWidth="1.8" strokeLinecap="round" />
        </svg>

        <h1
          style={{
            fontSize: 'clamp(42px, 5.8vw, 66px)',
            fontWeight: 800,
            textAlign: 'center',
            color: '#191919',
            lineHeight: 1.04,
            letterSpacing: '-0.042em',
            maxWidth: 820,
            margin: '0 0 20px',
          }}
        >
          Think it.{' '}
          <span style={{ position: 'relative', display: 'inline-block' }}>
            Draw it.
            <svg
              viewBox="0 0 180 14"
              fill="none"
              style={{ position: 'absolute', left: 0, bottom: -4, width: '100%', height: 10 }}
              aria-hidden="true"
            >
              <path
                d="M3 10C45 3 130 2 177 8"
                stroke="#2563EB"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <br />
          Watch AI teach it.
        </h1>

        <p
          style={{
            fontSize: 18.5,
            color: '#5C5A55',
            textAlign: 'center',
            maxWidth: 600,
            lineHeight: 1.55,
            margin: '0 0 30px',
          }}
        >
          Sketch freely on a fluid <strong style={{ color: '#191919', fontWeight: 600 }}>Whiteboard</strong>, or drop any PDF or prompt into{' '}
          <strong style={{ color: '#191919', fontWeight: 600 }}>AI Whiteboard</strong> to get a step-by-step visual lesson.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 48 }}>
          <button type="button" onClick={() => openAuth('signup')} className="mkt-cta-primary">
            <Sparkles size={15} />
            <span>Try AI Whiteboard Free</span>
            <ArrowRight size={15} />
          </button>
          <button type="button" onClick={() => scrollToSection('live-demo')} className="mkt-cta-secondary">
            <PenTool size={15} />
            <span>Play with Live Demo</span>
          </button>
        </div>

        <NotionMarketingShowcase onTryNow={() => openAuth('signup')} />
      </section>

      {/* 3. Warm-Paper Notion Bento Grid */}
      <section id="whiteboard-suite" style={{ padding: '84px 24px', background: '#FFFFFF' }}>
        <div style={{ maxWidth: 1040, margin: '0 auto', width: '100%' }}>
          <div style={{ maxWidth: 620, marginBottom: 38 }}>
            <h2 style={{ fontSize: 'clamp(28px, 3.6vw, 40px)', fontWeight: 800, color: '#191919', letterSpacing: '-0.032em', margin: '0 0 10px', lineHeight: 1.1 }}>
              Two whiteboards. Zero friction.
            </h2>
            <p style={{ fontSize: 15.5, color: '#5C5A55', margin: 0, lineHeight: 1.55 }}>
              Switch effortlessly between AI-guided visual explanations and your own freehand canvas.
            </p>
          </div>

          <div className="mkt-bento-grid">
            <div className="mkt-bento-card mkt-span-7">
              <div>
                <div className="mkt-pill-badge" style={{ background: '#FFFFFF', marginBottom: 14 }}>
                  <Sparkles size={12} color="#7C3AED" />
                  <span>AI Whiteboard</span>
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 700, color: '#191919', margin: '0 0 8px', letterSpacing: '-0.02em' }}>
                  Turn any PDF or prompt into a visual lesson
                </h3>
                <p style={{ fontSize: 14, color: '#5C5A55', lineHeight: 1.55, margin: 0 }}>
                  Upload a PDF from your computer or courses, paste notes, or type a prompt. AI Whiteboard plans clean scenes and draws diagrams step-by-step.
                </p>
              </div>
              <div className="mkt-mini-preview" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FileText size={15} color="#DC2626" />
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: '#191919' }}>Architecture_Notes.pdf</span>
                </div>
                <span style={{ fontSize: 11.5, color: '#6B6966' }}>→ 4 visual scenes</span>
                <span className="mkt-pill-badge" style={{ background: '#ECFDF5', borderColor: '#A7F3D0', color: '#059669' }}>Ready</span>
              </div>
            </div>

            <div className="mkt-bento-card mkt-span-5">
              <div>
                <div className="mkt-pill-badge" style={{ background: '#FFFFFF', marginBottom: 14 }}>
                  <PenTool size={12} color="#2563EB" />
                  <span>Whiteboard Canvas</span>
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 700, color: '#191919', margin: '0 0 8px', letterSpacing: '-0.02em' }}>
                  Fluid ink in Day &amp; Night mode
                </h3>
                <p style={{ fontSize: 14, color: '#5C5A55', lineHeight: 1.55, margin: 0 }}>
                  Smooth freehand strokes, clean shapes, and automatic cloud saving so every sketch stays ready.
                </p>
              </div>
              <div className="mkt-mini-preview" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#191919' }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#2563EB' }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#DC2626' }} />
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#059669' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#191919' }}>
                  <Moon size={13} color="#6B6966" />
                  <span>Day / Night</span>
                </div>
              </div>
            </div>

            <div className="mkt-bento-card mkt-span-6" style={{ background: '#FFFFFF' }}>
              <div>
                <div style={{ width: 36, height: 36, borderRadius: 9, background: '#EFF6FF', border: '1px solid #DBEAFE', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <Play size={18} color="#2563EB" />
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: '#191919', margin: '0 0 8px' }}>
                  Step-by-step playback &amp; 8 export formats
                </h3>
                <p style={{ fontSize: 13.5, color: '#5C5A55', lineHeight: 1.55, margin: 0 }}>
                  Watch diagrams draw in real time, scrub to any scene, or export as Study PDF, Scenes PDF, PNG/JPG, ZIP, or MP4/WebM video.
                </p>
              </div>
            </div>

            <div className="mkt-bento-card mkt-span-6" style={{ background: '#FFFFFF' }}>
              <div>
                <div style={{ width: 36, height: 36, borderRadius: 9, background: '#ECFDF5', border: '1px solid #A7F3D0', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
                  <Layers size={18} color="#059669" />
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: '#191919', margin: '0 0 8px' }}>
                  Your visual library, always synced
                </h3>
                <p style={{ fontSize: 13.5, color: '#5C5A55', lineHeight: 1.55, margin: 0 }}>
                  Revisit saved AI lessons and freehand canvases anytime from your sidebar, or export crisp PDFs in one click.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Interactive Slash-Command Palette + Live Preview */}
      <section
        id="slash-commands"
        style={{
          borderTop: '1px solid rgba(55, 53, 47, 0.08)',
          borderBottom: '1px solid rgba(55, 53, 47, 0.08)',
          background: '#FBFBF9',
          padding: '72px 24px',
        }}
      >
        <div style={{ maxWidth: 960, margin: '0 auto', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: 34 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#8A8784', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8 }}>
              Built for Speed &amp; Clarity
            </div>
            <h2 style={{ fontSize: 'clamp(26px, 3.5vw, 36px)', fontWeight: 800, color: '#191919', letterSpacing: '-0.03em', margin: '0 0 8px' }}>
              Just type <span style={{ fontFamily: 'monospace', background: '#EFECE6', padding: '2px 8px', borderRadius: 6 }}>/</span> or press <span style={{ fontFamily: 'monospace', background: '#EFECE6', padding: '2px 8px', borderRadius: 6 }}>⌘K</span>
            </h2>
            <p style={{ fontSize: 14.5, color: '#5C5A55', margin: 0 }}>
              Switch between AI lessons, freehand sketching, saving, and exporting without leaving your keyboard.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: 18,
              alignItems: 'stretch',
            }}
          >
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid rgba(55, 53, 47, 0.12)',
                borderRadius: 14,
                boxShadow: '0 10px 28px rgba(15, 23, 42, 0.06)',
                padding: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px 8px', borderBottom: '1px solid rgba(55,53,47,0.06)' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#8A8784', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Commands
                </span>
                <span style={{ fontSize: 11, fontFamily: 'monospace', color: '#8A8784' }}>⌘K</span>
              </div>
              {SLASH_COMMANDS.map((item, idx) => {
                const Icon = item.icon;
                const isActive = idx === activeSlash;
                return (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => setActiveSlash(idx)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: 9,
                      border: 'none',
                      background: isActive ? '#F3F2EF' : 'transparent',
                      cursor: 'pointer',
                      transition: 'background 0.12s ease',
                    }}
                  >
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        background: '#FFFFFF',
                        border: '1px solid rgba(55, 53, 47, 0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={15} color={item.color} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#191919', fontFamily: 'monospace' }}>
                          {item.cmd}
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 500, color: '#5C5A55' }}>{item.label}</span>
                      </div>
                    </div>
                    {isActive && <ChevronRight size={14} color="#8A8784" />}
                  </button>
                );
              })}
            </div>

            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid rgba(55, 53, 47, 0.12)',
                borderRadius: 14,
                boxShadow: '0 10px 28px rgba(15, 23, 42, 0.06)',
                padding: 24,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 18,
              }}
            >
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: '#F7F6F3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <SelectedCmdIcon size={16} color={selectedCommand.color} />
                  </div>
                  <span style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 700, color: '#191919', background: '#F3F2EF', padding: '3px 9px', borderRadius: 6 }}>
                    {selectedCommand.cmd}
                  </span>
                </div>
                <h3 style={{ fontSize: 19, fontWeight: 700, color: '#191919', margin: '0 0 8px', letterSpacing: '-0.02em' }}>
                  {selectedCommand.title}
                </h3>
                <p style={{ fontSize: 13.5, color: '#5C5A55', lineHeight: 1.55, margin: 0 }}>
                  {selectedCommand.desc}
                </p>
              </div>

              <div
                style={{
                  background: '#FCFBF9',
                  border: '1px solid rgba(55, 53, 47, 0.09)',
                  borderRadius: 11,
                  padding: 14,
                }}
              >
                {selectedCommand.previewType === 'ai' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#191919' }}>“Explain Consistent Hashing”</span>
                    <span className="mkt-pill-badge" style={{ background: '#191919', color: '#FFFFFF', borderColor: '#191919' }}>
                      <Sparkles size={11} /> 5 scenes ready
                    </span>
                  </div>
                )}
                {selectedCommand.previewType === 'draw' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#2563EB' }} />
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#191919' }}>Untitled Canvas · Auto-saved</span>
                    </div>
                    <span className="mkt-pill-badge" style={{ background: '#FFFFFF' }}>Day / Night</span>
                  </div>
                )}
                {selectedCommand.previewType === 'save' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#047857' }}>✓ Saved to your Whiteboards library</span>
                    <span style={{ fontSize: 11, color: '#6B6966' }}>Synced</span>
                  </div>
                )}
                {selectedCommand.previewType === 'export' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {['Study PDF', 'Scenes PDF', 'PNG', 'JPG', 'ZIP', 'MP4', 'WebM'].map((fmt) => (
                      <span key={fmt} className="mkt-pill-badge" style={{ background: '#FFFFFF', fontSize: 11, padding: '3px 9px' }}>
                        {fmt}
                      </span>
                    ))}
                  </div>
                )}
                {selectedCommand.previewType === 'delete' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#191919' }}>Delete “Draft Board”?</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <span className="mkt-pill-badge" style={{ background: '#FFFFFF', fontSize: 11 }}>Cancel</span>
                      <span className="mkt-pill-badge" style={{ background: '#DC2626', color: '#FFFFFF', borderColor: '#DC2626', fontSize: 11 }}>Delete</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Simple Notion-style Pricing */}
      <section id="pricing" style={{ padding: '32px 24px 72px', background: '#FFFFFF' }}>
        <div style={{ maxWidth: 840, margin: '0 auto', width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: 34 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#8A8784', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 8 }}>
              Pricing
            </div>
            <h2 style={{ fontSize: 'clamp(26px, 3.5vw, 36px)', fontWeight: 800, color: '#191919', letterSpacing: '-0.03em', margin: '0 0 8px' }}>
              Start free. Upgrade when you need more.
            </h2>
            <p style={{ fontSize: 14.5, color: '#5C5A55', margin: 0 }}>
              Unlimited freehand Whiteboards on every plan. Upgrade to Pro for unlimited AI Whiteboard lessons.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
            <div className="mkt-bento-card" style={{ background: '#FFFFFF' }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#191919', marginBottom: 6 }}>Free</div>
                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 34, fontWeight: 800, color: '#191919' }}>$0</span>
                  <span style={{ fontSize: 13, color: '#6B6966' }}> / month</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {['20 AI Whiteboard lessons / month', 'Unlimited freehand Whiteboards', 'PDF & notes upload', 'All 8 export formats'].map((f) => (
                    <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: '#37352F' }}>
                      <Check size={14} color="#059669" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
              <button type="button" onClick={() => openAuth('signup')} className="mkt-cta-secondary" style={{ width: '100%' }}>
                Get started free
              </button>
            </div>

            <div className="mkt-bento-card" style={{ background: '#FBFBF9', borderColor: '#191919' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 16, fontWeight: 700, color: '#191919' }}>Pro</span>
                  <span className="mkt-pill-badge" style={{ background: '#191919', color: '#FFFFFF', borderColor: '#191919' }}>Popular</span>
                </div>
                <div style={{ marginBottom: 14 }}>
                  <span style={{ fontSize: 34, fontWeight: 800, color: '#191919' }}>$12</span>
                  <span style={{ fontSize: 13, color: '#6B6966' }}> / month</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {['Unlimited AI Whiteboard lessons', 'Unlimited freehand Whiteboards', 'PDF & course document upload', 'All 8 export formats + priority'].map((f) => (
                    <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: '#37352F' }}>
                      <Check size={14} color="#059669" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
              <button
                type="button"
                disabled
                className="mkt-cta-primary"
                style={{ width: '100%', opacity: 0.55, cursor: 'not-allowed', transform: 'none', boxShadow: 'none' }}
              >
                <span>Pro Coming Soon</span>
              </button>
              <div style={{ fontSize: 11.5, color: '#6B6966', textAlign: 'center', marginTop: 8, lineHeight: 1.4 }}>
                Pro upgrades are currently limited — we’ll notify you once it’s available.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Notion Toggle FAQ */}
      <section id="faq" style={{ padding: '32px 24px 80px', background: '#FFFFFF' }}>
        <div style={{ maxWidth: 720, margin: '0 auto', width: '100%' }}>
          <h2 style={{ fontSize: 28, fontWeight: 800, color: '#191919', letterSpacing: '-0.025em', margin: '0 0 20px' }}>
            Questions &amp; answers
          </h2>
          <div style={{ borderTop: '1px solid rgba(55, 53, 47, 0.09)' }}>
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="mkt-toggle-row">
                  <button
                    type="button"
                    className="mkt-toggle-btn"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <ChevronRight
                      size={16}
                      color="#6B6966"
                      style={{
                        flexShrink: 0,
                        transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.15s ease',
                      }}
                    />
                    <span>{item.q}</span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: '0 4px 16px 30px', fontSize: 14, color: '#5C5A55', lineHeight: 1.6 }}>
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Notion-style Premium Final CTA Card */}
      <section style={{ padding: '24px 24px 84px', background: '#FFFFFF' }}>
        <div
          style={{
            maxWidth: 1040,
            margin: '0 auto',
            borderRadius: 20,
            background: '#FBFBF9',
            border: '1px solid rgba(55, 53, 47, 0.1)',
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.06), 0 2px 8px rgba(15, 23, 42, 0.03)',
            padding: '44px 40px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 32,
            alignItems: 'center',
          }}
        >
          <div>
            <div className="mkt-pill-badge" style={{ background: '#FFFFFF', marginBottom: 16 }}>
              <Sparkles size={12} color="#191919" />
              <span>Free to start</span>
            </div>
            <h2
              style={{
                fontSize: 'clamp(28px, 3.6vw, 40px)',
                fontWeight: 800,
                color: '#191919',
                letterSpacing: '-0.035em',
                margin: '0 0 12px',
                lineHeight: 1.08,
              }}
            >
              Start drawing your best ideas.
            </h2>
            <p style={{ fontSize: 15, color: '#5C5A55', margin: '0 0 24px', lineHeight: 1.55, maxWidth: 440 }}>
              Unlimited freehand Whiteboards and 20 AI Whiteboard lessons every month — ready in seconds.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <button type="button" onClick={() => openAuth('signup')} className="mkt-cta-primary">
                <span>Get BuildStackLab free</span>
                <ArrowRight size={15} />
              </button>
              <button type="button" onClick={() => openAuth('login')} className="mkt-cta-secondary">
                <span>Log in</span>
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#8A8784' }}>
              No credit card required · Instant workspace access
            </div>
          </div>

          {/* Mini Layered Workspace Visual */}
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid rgba(55, 53, 47, 0.11)',
              borderRadius: 14,
              padding: 18,
              boxShadow: '0 12px 30px rgba(15, 23, 42, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(55,53,47,0.07)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PenTool size={14} color="#2563EB" />
                <span style={{ fontSize: 13, fontWeight: 700, color: '#191919' }}>My Visual Workspace</span>
              </div>
              <span className="mkt-pill-badge" style={{ fontSize: 11, padding: '2px 8px' }}>Synced</span>
            </div>

            <div
              style={{
                borderRadius: 10,
                background: '#FCFBF9',
                backgroundImage: 'radial-gradient(rgba(55, 53, 47, 0.12) 1px, transparent 1px)',
                backgroundSize: '14px 14px',
                padding: '16px 14px',
                border: '1px solid rgba(55, 53, 47, 0.08)',
              }}
            >
              <svg viewBox="0 0 320 74" style={{ width: '100%', height: 'auto', display: 'block' }} aria-hidden="true">
                <rect x="8" y="14" width="96" height="44" rx="8" fill="#FFFFFF" stroke="#191919" strokeWidth="1.8" />
                <text x="56" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill="#191919">Upload PDF</text>
                <path d="M110 36 C130 20, 150 20, 170 36" fill="none" stroke="#2563EB" strokeWidth="2" strokeDasharray="4 3" />
                <rect x="176" y="14" width="136" height="44" rx="8" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.8" />
                <text x="244" y="40" textAnchor="middle" fontSize="11" fontWeight="700" fill="#191919">AI Whiteboard</text>
              </svg>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: '#6B6966', flexWrap: 'wrap', gap: 6 }}>
              <span>✓ 20 AI lessons / mo</span>
              <span>✓ Unlimited boards</span>
              <span>✓ 8 export formats</span>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Minimal Notion Footer */}
      <footer style={{ borderTop: '1px solid rgba(55, 53, 47, 0.08)', background: '#FFFFFF', padding: '32px' }}>
        <div style={{ maxWidth: 1040, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <BuildStackLabLogo size={22} variant="light" />
            <span style={{ fontSize: 12, color: '#6B6966' }}>
              © 2026 BuildStackLab • Whiteboard &amp; AI Whiteboard
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12 }}>
            <button type="button" onClick={() => openAuth('login')} className="mkt-nav-link" style={{ padding: 0 }}>Log in</button>
            <button type="button" onClick={() => openAuth('signup')} className="mkt-nav-link" style={{ padding: 0, color: '#191919', fontWeight: 600 }}>Get started free</button>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default AuthGate;
