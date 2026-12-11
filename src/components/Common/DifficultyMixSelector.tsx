import React from 'react';
import { Minus, Plus, Sliders } from 'lucide-react';

interface DifficultyMixSelectorProps {
  easyCount: number;
  setEasyCount: (val: number | ((prev: number) => number)) => void;
  mediumCount: number;
  setMediumCount: (val: number | ((prev: number) => number)) => void;
  hardCount: number;
  setHardCount: (val: number | ((prev: number) => number)) => void;
  superHardCount?: number;
  setSuperHardCount?: (val: number | ((prev: number) => number)) => void;
  compact?: boolean;
  maxPerDifficulty?: number;
  minTotal?: number;
}

const TIER_CONFIGS = [
  {
    key: 'easy', label: 'Easy', short: 'Easy', title: 'Easy Problems',
    pillBg: '#ECFDF5', pillBorder: '#A7F3D0', pillText: '#059669', pillCount: '#065F46',
    cardBg: '#F0FDF4', cardBorder: '#BBF7D0', cardText: '#166534', cardBtnBorder: '#86EFAC',
  },
  {
    key: 'medium', label: 'Medium', short: 'Med', title: 'Medium Problems',
    pillBg: '#FFFBEB', pillBorder: '#FDE68A', pillText: '#D97706', pillCount: '#92400E',
    cardBg: '#FFFBEB', cardBorder: '#FDE68A', cardText: '#92400E', cardBtnBorder: '#FCD34D',
  },
  {
    key: 'hard', label: 'Hard', short: 'Hard', title: 'Hard Problems',
    pillBg: '#FEF2F2', pillBorder: '#FECACA', pillText: '#DC2626', pillCount: '#991B1B',
    cardBg: '#FEF2F2', cardBorder: '#FECACA', cardText: '#991B1B', cardBtnBorder: '#FCA5A5',
  },
  {
    key: 'superHard', label: 'Super Hard', short: 'S.Hard', title: 'Super Hard Problems (Div1 / Principal)',
    pillBg: '#F5F3FF', pillBorder: '#DDD6FE', pillText: '#7C3AED', pillCount: '#5B21B6',
    cardBg: '#F5F3FF', cardBorder: '#DDD6FE', cardText: '#6D28D9', cardBtnBorder: '#C4B5FD',
  },
] as const;

export const DifficultyMixSelector: React.FC<DifficultyMixSelectorProps> = ({
  easyCount,
  setEasyCount,
  mediumCount,
  setMediumCount,
  hardCount,
  setHardCount,
  superHardCount = 0,
  setSuperHardCount,
  compact = false,
  maxPerDifficulty = 5,
  minTotal = 1,
}) => {
  const effectiveSuperHard = setSuperHardCount ? superHardCount : 0;
  const total = easyCount + mediumCount + hardCount + effectiveSuperHard;
  const tiers = [
    { ...TIER_CONFIGS[0], count: easyCount, setter: setEasyCount },
    { ...TIER_CONFIGS[1], count: mediumCount, setter: setMediumCount },
    { ...TIER_CONFIGS[2], count: hardCount, setter: setHardCount },
    ...(setSuperHardCount ? [{ ...TIER_CONFIGS[3], count: superHardCount, setter: setSuperHardCount }] : []),
  ];

  const dec = (count: number, setter: DifficultyMixSelectorProps['setEasyCount']) => {
    if (count > 0 && total > minTotal) setter((prev) => Math.max(0, prev - 1));
  };
  const inc = (count: number, setter: DifficultyMixSelectorProps['setEasyCount']) => {
    if (count < maxPerDifficulty) setter((prev) => Math.min(maxPerDifficulty, prev + 1));
  };

  if (compact) {
    return (
      <div className="bsl-mix-compact">
        <span style={{ fontSize: 11, fontWeight: 700, color: '#191919', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Sliders size={12} color="#000" />
          Mix:
        </span>
        {tiers.map((t) => (
          <div
            key={t.key}
            className="bsl-mix-pill"
            style={{ background: t.pillBg, border: `1px solid ${t.pillBorder}` }}
            title={t.title}
          >
            <span style={{ fontSize: 10, fontWeight: 800, color: t.pillText }}>{t.short}</span>
            <button type="button" className="bsl-mix-pill-btn" style={{ color: t.pillText }} disabled={t.count <= 0 || total <= minTotal} onClick={() => dec(t.count, t.setter)}>-</button>
            <span style={{ fontSize: 11, fontWeight: 800, color: t.pillCount, minWidth: 10, textAlign: 'center' }}>{t.count}</span>
            <button type="button" className="bsl-mix-pill-btn" style={{ color: t.pillText }} disabled={t.count >= maxPerDifficulty} onClick={() => inc(t.count, t.setter)}>+</button>
          </div>
        ))}
        <span style={{ fontSize: 10, fontWeight: 700, color: '#64748B', background: '#F1F5F9', padding: '2px 5px', borderRadius: 4 }}>
          {total} {total === 1 ? 'lab' : 'labs'}
        </span>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#191919', display: 'flex', alignItems: 'center', gap: 5 }}>
          <Sliders size={13} color="#000" />
          Problem Difficulty Mix
        </span>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#191919', background: '#F7F6F5', border: '1px solid #E3E1DE', padding: '1px 7px', borderRadius: 10 }}>
          Total: {total} {total === 1 ? 'problem' : 'problems'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: tiers.length > 3 ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, 1fr)', gap: 8 }}>
        {tiers.map((t) => (
          <div key={t.key} className="bsl-mix-card" style={{ background: t.cardBg, border: `1px solid ${t.cardBorder}` }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: t.cardText }}>{t.label}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="bsl-mix-card-btn"
                style={{ border: `1px solid ${t.cardBtnBorder}`, color: t.cardText }}
                disabled={t.count <= 0 || total <= minTotal}
                onClick={() => dec(t.count, t.setter)}
                aria-label={`Decrease ${t.label}`}
              >
                <Minus size={11} />
              </button>
              <span style={{ fontSize: 13, fontWeight: 800, color: t.cardText, minWidth: 14, textAlign: 'center' }}>{t.count}</span>
              <button
                type="button"
                className="bsl-mix-card-btn"
                style={{ border: `1px solid ${t.cardBtnBorder}`, color: t.cardText }}
                disabled={t.count >= maxPerDifficulty}
                onClick={() => inc(t.count, t.setter)}
                aria-label={`Increase ${t.label}`}
              >
                <Plus size={11} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default DifficultyMixSelector;
