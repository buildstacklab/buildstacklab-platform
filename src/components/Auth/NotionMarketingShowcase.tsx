import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Eraser,
  FileText,
  Moon,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';

interface NotionMarketingShowcaseProps {
  onTryNow: () => void;
}

type WorkspacePage = 'ai-whiteboard' | 'freehand';

interface AiScene {
  title: string;
  source: string;
  caption: string;
  nodes: Array<{ id: string; label: string; sub: string; x: number; y: number; color: string; bg: string }>;
  arrows: Array<{ from: [number, number]; to: [number, number]; label?: string }>;
}

const PRESET_SCENES: Record<'stripe' | 'transformer' | 'pdf', AiScene[]> = {
  stripe: [
    {
      title: '1. Card Tokenization & Edge Gateway',
      source: 'Prompt: "How Stripe processes a $100 card payment"',
      caption: 'Browser encrypts card details into a single-use token before hitting the API Edge.',
      nodes: [
        { id: 'n1', label: 'Checkout Client', sub: 'TLS 1.3 + Tokenize', x: 34, y: 72, color: '#191919', bg: '#FFFFFF' },
        { id: 'n2', label: 'API Edge', sub: 'Idempotency Key', x: 274, y: 72, color: '#2563EB', bg: '#EFF6FF' },
        { id: 'n3', label: 'PCI Vault', sub: 'tok_visa_4242', x: 514, y: 72, color: '#7C3AED', bg: '#F5F3FF' },
      ],
      arrows: [
        { from: [204, 108], to: [274, 108], label: 'HTTPS' },
        { from: [444, 108], to: [514, 108], label: 'Encrypt' },
      ],
    },
    {
      title: '2. Radar Fraud Check & Bank Settlement',
      source: 'Prompt: "How Stripe processes a $100 card payment"',
      caption: 'ML fraud scoring runs in < 30ms, then ISO-8583 messages settle with the issuing bank.',
      nodes: [
        { id: 'n1', label: 'Radar ML', sub: 'Risk Score: 0.04', x: 34, y: 72, color: '#059669', bg: '#ECFDF5' },
        { id: 'n2', label: 'Card Network', sub: 'Visa / Mastercard', x: 274, y: 72, color: '#2563EB', bg: '#EFF6FF' },
        { id: 'n3', label: 'Issuing Bank', sub: 'Approve $100.00', x: 514, y: 72, color: '#D97706', bg: '#FFFBEB' },
      ],
      arrows: [
        { from: [204, 108], to: [274, 108], label: 'Pass' },
        { from: [444, 108], to: [514, 108], label: 'ISO-8583' },
      ],
    },
  ],
  transformer: [
    {
      title: '1. Query, Key & Value Attention',
      source: 'Prompt: "How Transformer attention predicts the next word"',
      caption: 'Each token splits into Q, K, and V vectors to weigh which words matter most.',
      nodes: [
        { id: 'n1', label: 'Embeddings', sub: '"The cat sat..."', x: 34, y: 72, color: '#191919', bg: '#FFFFFF' },
        { id: 'n2', label: 'Q · Kᵀ / √d_k', sub: 'Relevance Matrix', x: 274, y: 72, color: '#7C3AED', bg: '#F5F3FF' },
        { id: 'n3', label: 'Softmax × V', sub: 'Next Token Prob', x: 514, y: 72, color: '#059669', bg: '#ECFDF5' },
      ],
      arrows: [
        { from: [204, 108], to: [274, 108], label: 'Project' },
        { from: [444, 108], to: [514, 108], label: 'Attend' },
      ],
    },
  ],
  pdf: [
    {
      title: '1. PDF Extraction → Visual Breakdown',
      source: 'Uploaded PDF: Distributed_Caching_Notes.pdf',
      caption: 'Drop any PDF — AI Whiteboard extracts key concepts and draws the architecture step-by-step.',
      nodes: [
        { id: 'n1', label: 'Client Read', sub: 'Lookup Key', x: 34, y: 72, color: '#2563EB', bg: '#EFF6FF' },
        { id: 'n2', label: 'Edge Cache Hit', sub: '< 2ms Response', x: 274, y: 24, color: '#059669', bg: '#ECFDF5' },
        { id: 'n3', label: 'Origin Fallback', sub: 'Populate + TTL', x: 274, y: 120, color: '#D97706', bg: '#FFFBEB' },
      ],
      arrows: [
        { from: [204, 96], to: [274, 60], label: 'Hit' },
        { from: [204, 120], to: [274, 156], label: 'Miss' },
      ],
    },
  ],
};

function buildCustomScene(topic: string): AiScene {
  const clean = topic.trim() || 'How DNS resolves a domain name';
  const short = clean.length > 32 ? `${clean.slice(0, 32)}…` : clean;
  return {
    title: `1. Visual Breakdown: ${short}`,
    source: `Live Prompt: "${clean}"`,
    caption: `AI Whiteboard breaks "${short}" into clear visual blocks, arrows, and step-by-step scenes.`,
    nodes: [
      { id: 'c1', label: '1. Input / Trigger', sub: short, x: 34, y: 72, color: '#191919', bg: '#FFFFFF' },
      { id: 'c2', label: '2. Core Mechanism', sub: 'Step-by-step flow', x: 274, y: 72, color: '#2563EB', bg: '#EFF6FF' },
      { id: 'c3', label: '3. Key Outcome', sub: 'Visual summary', x: 514, y: 72, color: '#059669', bg: '#ECFDF5' },
    ],
    arrows: [
      { from: [204, 108], to: [274, 108], label: 'Process' },
      { from: [444, 108], to: [514, 108], label: 'Result' },
    ],
  };
}

const PEN_COLORS = [
  { label: 'Ink', value: '#191919' },
  { label: 'Cobalt', value: '#2563EB' },
  { label: 'Coral', value: '#DC2626' },
  { label: 'Emerald', value: '#059669' },
];

const STROKE_WIDTHS = [
  { label: 'Fine', width: 2 },
  { label: 'Medium', width: 3.5 },
  { label: 'Marker', width: 6 },
];

export const NotionMarketingShowcase: React.FC<NotionMarketingShowcaseProps> = ({ onTryNow }) => {
  const [activePage, setActivePage] = useState<WorkspacePage>('ai-whiteboard');
  const [presetKey, setPresetKey] = useState<'stripe' | 'transformer' | 'pdf'>('stripe');
  const [customPrompt, setCustomPrompt] = useState('');
  const [submittedTopic, setSubmittedTopic] = useState<string | null>(null);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  // Smooth freehand canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [penColor, setPenColor] = useState('#2563EB');
  const [strokeWidth, setStrokeWidth] = useState(3.5);
  const [nightBoard, setNightBoard] = useState(false);

  const scenes = submittedTopic
    ? [buildCustomScene(submittedTopic)]
    : PRESET_SCENES[presetKey];
  const currentScene = scenes[sceneIdx % scenes.length];

  // Auto-advance multi-scene AI Whiteboard preview when playing
  useEffect(() => {
    if (activePage !== 'ai-whiteboard' || !isPlaying || scenes.length <= 1) return;
    const timer = window.setInterval(() => {
      setSceneIdx((i) => (i + 1) % scenes.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [activePage, isPlaying, scenes.length]);

  const drawBoardPaper = (ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean) => {
    ctx.fillStyle = dark ? '#141519' : '#FCFBF9';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(55,53,47,0.12)';
    for (let x = 18; x < width; x += 22) {
      for (let y = 18; y < height; y += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const drawStarterSketch = (ctx: CanvasRenderingContext2D, dark: boolean) => {
    const stroke = dark ? '#E5E7EB' : '#191919';
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Rounded box 1
    ctx.beginPath();
    ctx.roundRect(52, 62, 146, 68, 10);
    ctx.stroke();

    // Curved arrow
    ctx.beginPath();
    ctx.moveTo(212, 96);
    ctx.quadraticCurveTo(252, 74, 294, 96);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(284, 88);
    ctx.lineTo(294, 96);
    ctx.lineTo(283, 103);
    ctx.stroke();

    // Rounded box 2
    ctx.strokeStyle = '#2563EB';
    ctx.beginPath();
    ctx.roundRect(308, 62, 156, 68, 10);
    ctx.stroke();

    ctx.fillStyle = stroke;
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Your Idea', 94, 101);
    ctx.fillStyle = '#2563EB';
    ctx.fillText('Live Canvas', 348, 101);

    ctx.fillStyle = dark ? '#9CA3AF' : '#6B6966';
    ctx.font = '500 12px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('Draw smoothly anywhere on this dot-grid board →', 52, 174);
    ctx.restore();
  };

  useEffect(() => {
    if (activePage !== 'freehand') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawBoardPaper(ctx, canvas.width, canvas.height, nightBoard);
    drawStarterSketch(ctx, nightBoard);
  }, [activePage, nightBoard]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;
    ctx.strokeStyle = nightBoard && penColor === '#191919' ? '#F3F4F6' : penColor;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    const prev = lastPointRef.current;
    if (prev) {
      const midX = (prev.x + pt.x) / 2;
      const midY = (prev.y + pt.y) / 2;
      ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
      ctx.stroke();
    }
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawBoardPaper(ctx, canvas.width, canvas.height, nightBoard);
  };

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;
    setSubmittedTopic(customPrompt.trim());
    setSceneIdx(0);
  };

  return (
    <div id="live-demo" className="mkt-notion-frame">
      {/* Notion-style Left Sidebar */}
      <aside className="mkt-notion-sidebar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 8px 10px' }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#E5E3DF' }} />
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#E5E3DF' }} />
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#E5E3DF' }} />
          <span style={{ fontSize: 11, fontWeight: 600, color: '#8A8784', marginLeft: 4 }}>Workspace</span>
        </div>

        <button
          type="button"
          className={`mkt-sidebar-item ${activePage === 'ai-whiteboard' && presetKey !== 'pdf' ? 'is-active' : ''}`}
          onClick={() => {
            setActivePage('ai-whiteboard');
            if (presetKey === 'pdf') setPresetKey('stripe');
            setSubmittedTopic(null);
          }}
        >
          <Sparkles size={14} color="#7C3AED" />
          <span>AI Whiteboard</span>
        </button>
        <button
          type="button"
          className={`mkt-sidebar-item ${activePage === 'freehand' ? 'is-active' : ''}`}
          onClick={() => setActivePage('freehand')}
        >
          <PenTool size={14} color="#2563EB" />
          <span>Whiteboard Canvas</span>
        </button>
        <button
          type="button"
          className={`mkt-sidebar-item ${activePage === 'ai-whiteboard' && presetKey === 'pdf' ? 'is-active' : ''}`}
          onClick={() => {
            setActivePage('ai-whiteboard');
            setPresetKey('pdf');
            setSubmittedTopic(null);
            setSceneIdx(0);
          }}
        >
          <FileText size={14} color="#DC2626" />
          <span>PDF → Whiteboard</span>
        </button>

        <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(55,53,47,0.08)' }}>
          <button
            type="button"
            onClick={onTryNow}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '8px 10px',
              borderRadius: 8,
              border: '1px solid rgba(55,53,47,0.13)',
              background: '#FFFFFF',
              color: '#191919',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>Open Full Studio</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </aside>

      {/* Main Notion Page Area */}
      <div style={{ padding: '20px 24px', background: '#FFFFFF', minWidth: 0 }}>
        {activePage === 'ai-whiteboard' ? (
          <>
            <form onSubmit={handlePromptSubmit} style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="bsl-input"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Type any topic (e.g. How DNS works, Raft consensus) and press Enter..."
                aria-label="Try an AI Whiteboard prompt"
                style={{ flex: 1, minWidth: 220, fontSize: 13, padding: '8px 12px', background: '#F7F6F3' }}
              />
              <button type="submit" className="mkt-cta-primary" style={{ padding: '8px 14px', fontSize: 12.5 }}>
                <Sparkles size={13} />
                <span>Preview</span>
              </button>
            </form>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {[
                  { key: 'stripe', label: 'Stripe $100 Payment' },
                  { key: 'transformer', label: 'Transformer Attention' },
                  { key: 'pdf', label: 'PDF: Caching Flow' },
                ].map((item) => {
                  const active = !submittedTopic && presetKey === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setSubmittedTopic(null);
                        setPresetKey(item.key as 'stripe' | 'transformer' | 'pdf');
                        setSceneIdx(0);
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        border: active ? '1px solid #191919' : '1px solid rgba(55,53,47,0.11)',
                        background: active ? '#191919' : '#F7F6F3',
                        color: active ? '#FFFFFF' : '#37352F',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {scenes.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="wb-studio-header-pill"
                    style={{ fontSize: 12, padding: '5px 10px' }}
                  >
                    {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setSceneIdx((i) => (i + 1) % scenes.length);
                    }}
                    className="wb-studio-header-pill"
                    style={{ fontSize: 12, padding: '5px 10px' }}
                  >
                    <span>Scene {(sceneIdx % scenes.length) + 1}/{scenes.length} →</span>
                  </button>
                </div>
              )}
            </div>

            {/* Whiteboard Stage */}
            <div
              style={{
                border: '1px solid rgba(55, 53, 47, 0.1)',
                borderRadius: 12,
                background: '#FCFBF9',
                backgroundImage: 'radial-gradient(rgba(55, 53, 47, 0.11) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
                padding: '16px 18px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#191919' }}>{currentScene.title}</span>
                <span style={{ fontSize: 11, fontWeight: 600, color: '#6B6966', background: '#FFFFFF', border: '1px solid rgba(55,53,47,0.1)', padding: '3px 9px', borderRadius: 999 }}>
                  {currentScene.source}
                </span>
              </div>

              <svg viewBox="0 0 720 205" style={{ width: '100%', height: 'auto', display: 'block' }}>
                <defs>
                  <marker id="mkt-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#37352F" />
                  </marker>
                  <filter id="mkt-card-shadow" x="-8%" y="-8%" width="116%" height="124%">
                    <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#0F172A" floodOpacity="0.06" />
                  </filter>
                </defs>
                {currentScene.arrows.map((a, idx) => {
                  const mx = (a.from[0] + a.to[0]) / 2;
                  const my = (a.from[1] + a.to[1]) / 2 - 10;
                  return (
                    <g key={idx}>
                      <line
                        x1={a.from[0]}
                        y1={a.from[1]}
                        x2={a.to[0]}
                        y2={a.to[1]}
                        stroke="#37352F"
                        strokeWidth="2"
                        strokeDasharray="5 3"
                        markerEnd="url(#mkt-arrow)"
                      />
                      {a.label && (
                        <text x={mx} y={my} textAnchor="middle" fontSize="11" fontWeight="600" fill="#6B6966">
                          {a.label}
                        </text>
                      )}
                    </g>
                  );
                })}
                {currentScene.nodes.map((node) => (
                  <g key={node.id} transform={`translate(${node.x}, ${node.y})`} filter="url(#mkt-card-shadow)">
                    <rect width="170" height="72" rx="11" fill={node.bg} stroke={node.color} strokeWidth="2" />
                    <text x="85" y="32" textAnchor="middle" fontSize="13" fontWeight="700" fill="#191919">
                      {node.label}
                    </text>
                    <text x="85" y="51" textAnchor="middle" fontSize="11" fontWeight="500" fill="#5C5A55">
                      {node.sub}
                    </text>
                  </g>
                ))}
              </svg>

              <div
                style={{
                  marginTop: 8,
                  padding: '10px 13px',
                  borderRadius: 10,
                  background: '#FFFFFF',
                  border: '1px solid rgba(55, 53, 47, 0.09)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 200 }}>
                  <Sparkles size={14} color="#2563EB" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 12.5, color: '#37352F', lineHeight: 1.45 }}>
                    <strong style={{ color: '#191919' }}>Scene Note:</strong> {currentScene.caption}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onTryNow}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#2563EB',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Generate full lesson →
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#6B6966' }}>Pen:</span>
                  {PEN_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      aria-label={`Select ${c.label} pen`}
                      onClick={() => setPenColor(c.value)}
                      style={{
                        width: 21,
                        height: 21,
                        borderRadius: '50%',
                        background: c.value,
                        border: penColor === c.value ? '2px solid #191919' : '2px solid transparent',
                        outline: penColor === c.value ? '2px solid #FFFFFF' : 'none',
                        outlineOffset: -3,
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {STROKE_WIDTHS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => setStrokeWidth(s.width)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: 6,
                        border: strokeWidth === s.width ? '1px solid #191919' : '1px solid rgba(55,53,47,0.12)',
                        background: strokeWidth === s.width ? '#191919' : '#FFFFFF',
                        color: strokeWidth === s.width ? '#FFFFFF' : '#5C5A55',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setNightBoard((n) => !n)}
                  className="wb-studio-header-pill"
                  style={{ fontSize: 12, padding: '5px 10px' }}
                >
                  {nightBoard ? <Sun size={13} /> : <Moon size={13} />}
                  <span>{nightBoard ? 'Day' : 'Night'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearCanvas}
                  className="wb-studio-header-pill"
                  style={{ fontSize: 12, padding: '5px 10px' }}
                >
                  <Eraser size={13} />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ctx = canvasRef.current?.getContext('2d');
                    if (ctx && canvasRef.current) {
                      drawBoardPaper(ctx, canvasRef.current.width, canvasRef.current.height, nightBoard);
                      drawStarterSketch(ctx, nightBoard);
                    }
                  }}
                  className="wb-studio-header-pill"
                  style={{ fontSize: 12, padding: '5px 10px' }}
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={780}
              height={275}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                width: '100%',
                height: 275,
                borderRadius: 12,
                border: '1px solid rgba(55, 53, 47, 0.12)',
                cursor: 'crosshair',
                touchAction: 'none',
                display: 'block',
              }}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default NotionMarketingShowcase;
