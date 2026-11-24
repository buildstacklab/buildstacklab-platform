import React from 'react';
import { Minus, Plus, Sliders } from 'lucide-react';

export interface DifficultyMixSelectorProps {
  easyCount: number;
  setEasyCount: (val: number | ((prev: number) => number)) => void;
  mediumCount: number;
  setMediumCount: (val: number | ((prev: number) => number)) => void;
  hardCount: number;
  setHardCount: (val: number | ((prev: number) => number)) => void;
  compact?: boolean;
  maxPerDifficulty?: number;
  minTotal?: number;
}

export const DifficultyMixSelector: React.FC<DifficultyMixSelectorProps> = ({
  easyCount,
  setEasyCount,
  mediumCount,
  setMediumCount,
  hardCount,
  setHardCount,
  compact = false,
  maxPerDifficulty = 5,
  minTotal = 1,
}) => {
  const total = easyCount + mediumCount + hardCount;

  const handleDecrement = (
    current: number,
    setter: (val: number | ((prev: number) => number)) => void
  ) => {
    if (current <= 0) return;
    if (total <= minTotal) return;
    setter((prev) => Math.max(0, prev - 1));
  };

  const handleIncrement = (
    current: number,
    setter: (val: number | ((prev: number) => number)) => void
  ) => {
    if (current >= maxPerDifficulty) return;
    setter((prev) => Math.min(maxPerDifficulty, prev + 1));
  };

  if (compact) {
    return (
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          backgroundColor: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '6px',
          padding: '3px 8px',
        }}
      >
        <span
          style={{
            fontSize: '11px',
            fontWeight: 700,
            color: '#191919',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          <Sliders size={12} color="#000000" />
          Mix:
        </span>

        {/* Easy Counter Pill */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            backgroundColor: '#ECFDF5',
            border: '1px solid #A7F3D0',
            borderRadius: '4px',
            padding: '1px 5px',
          }}
          title="Easy Problems"
        >
          <span style={{ fontSize: '10px', fontWeight: 800, color: '#059669' }}>Easy</span>
          <button
            type="button"
            onClick={() => handleDecrement(easyCount, setEasyCount)}
            disabled={easyCount <= 0 || total <= minTotal}
            style={{
              border: 'none',
              background: 'none',
              cursor: easyCount <= 0 || total <= minTotal ? 'not-allowed' : 'pointer',
              color: easyCount <= 0 || total <= minTotal ? '#94A3B8' : '#059669',
              padding: '0 2px',
              fontWeight: 800,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            -
          </button>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              color: '#065F46',
              minWidth: '10px',
              textAlign: 'center',
            }}
          >
            {easyCount}
          </span>
          <button
            type="button"
            onClick={() => handleIncrement(easyCount, setEasyCount)}
            disabled={easyCount >= maxPerDifficulty}
            style={{
              border: 'none',
              background: 'none',
              cursor: easyCount >= maxPerDifficulty ? 'not-allowed' : 'pointer',
              color: easyCount >= maxPerDifficulty ? '#94A3B8' : '#059669',
              padding: '0 2px',
              fontWeight: 800,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            +
          </button>
        </div>

        {/* Medium Counter Pill */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: '4px',
            padding: '1px 5px',
          }}
          title="Medium Problems"
        >
          <span style={{ fontSize: '10px', fontWeight: 800, color: '#D97706' }}>Med</span>
          <button
            type="button"
            onClick={() => handleDecrement(mediumCount, setMediumCount)}
            disabled={mediumCount <= 0 || total <= minTotal}
            style={{
              border: 'none',
              background: 'none',
              cursor: mediumCount <= 0 || total <= minTotal ? 'not-allowed' : 'pointer',
              color: mediumCount <= 0 || total <= minTotal ? '#94A3B8' : '#D97706',
              padding: '0 2px',
              fontWeight: 800,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            -
          </button>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              color: '#92400E',
              minWidth: '10px',
              textAlign: 'center',
            }}
          >
            {mediumCount}
          </span>
          <button
            type="button"
            onClick={() => handleIncrement(mediumCount, setMediumCount)}
            disabled={mediumCount >= maxPerDifficulty}
            style={{
              border: 'none',
              background: 'none',
              cursor: mediumCount >= maxPerDifficulty ? 'not-allowed' : 'pointer',
              color: mediumCount >= maxPerDifficulty ? '#94A3B8' : '#D97706',
              padding: '0 2px',
              fontWeight: 800,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            +
          </button>
        </div>

        {/* Hard Counter Pill */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '4px',
            padding: '1px 5px',
          }}
          title="Hard Problems"
        >
          <span style={{ fontSize: '10px', fontWeight: 800, color: '#DC2626' }}>Hard</span>
          <button
            type="button"
            onClick={() => handleDecrement(hardCount, setHardCount)}
            disabled={hardCount <= 0 || total <= minTotal}
            style={{
              border: 'none',
              background: 'none',
              cursor: hardCount <= 0 || total <= minTotal ? 'not-allowed' : 'pointer',
              color: hardCount <= 0 || total <= minTotal ? '#94A3B8' : '#DC2626',
              padding: '0 2px',
              fontWeight: 800,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            -
          </button>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 800,
              color: '#991B1B',
              minWidth: '10px',
              textAlign: 'center',
            }}
          >
            {hardCount}
          </span>
          <button
            type="button"
            onClick={() => handleIncrement(hardCount, setHardCount)}
            disabled={hardCount >= maxPerDifficulty}
            style={{
              border: 'none',
              background: 'none',
              cursor: hardCount >= maxPerDifficulty ? 'not-allowed' : 'pointer',
              color: hardCount >= maxPerDifficulty ? '#94A3B8' : '#DC2626',
              padding: '0 2px',
              fontWeight: 800,
              fontSize: '12px',
              lineHeight: 1,
            }}
          >
            +
          </button>
        </div>

        <span
          style={{
            fontSize: '10px',
            fontWeight: 700,
            color: '#64748B',
            backgroundColor: '#F1F5F9',
            padding: '2px 5px',
            borderRadius: '4px',
          }}
        >
          {total} {total === 1 ? 'lab' : 'labs'}
        </span>
      </div>
    );
  }

  // Full / Card Mode: Sleek, Horizontal, and Compact
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        width: '100%',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#191919',
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
          }}
        >
          <Sliders size={13} color="#000000" />
          Problem Difficulty Mix
        </span>
        <span
          style={{
            fontSize: '11px',
            fontWeight: 700,
            color: '#191919',
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            padding: '1px 7px',
            borderRadius: '10px',
          }}
        >
          Total: {total} {total === 1 ? 'problem' : 'problems'}
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '8px',
        }}
      >
        {/* Easy Card (Sleek Horizontal) */}
        <div
          style={{
            backgroundColor: '#F0FDF4',
            border: '1px solid #BBF7D0',
            borderRadius: '6px',
            padding: '6px 9px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 800, color: '#166534' }}>Easy</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              onClick={() => handleDecrement(easyCount, setEasyCount)}
              disabled={easyCount <= 0 || total <= minTotal}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: '1px solid #86EFAC',
                backgroundColor: '#FFFFFF',
                color: easyCount <= 0 || total <= minTotal ? '#CBD5E1' : '#166534',
                cursor: easyCount <= 0 || total <= minTotal ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <Minus size={11} />
            </button>
            <span
              style={{
                fontSize: '13px',
                fontWeight: 800,
                color: '#14532D',
                minWidth: '16px',
                textAlign: 'center',
              }}
            >
              {easyCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(easyCount, setEasyCount)}
              disabled={easyCount >= maxPerDifficulty}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: '1px solid #86EFAC',
                backgroundColor: '#FFFFFF',
                color: easyCount >= maxPerDifficulty ? '#CBD5E1' : '#166534',
                cursor: easyCount >= maxPerDifficulty ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <Plus size={11} />
            </button>
          </div>
        </div>

        {/* Medium Card (Sleek Horizontal) */}
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: '6px',
            padding: '6px 9px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 800, color: '#B45309' }}>Medium</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              onClick={() => handleDecrement(mediumCount, setMediumCount)}
              disabled={mediumCount <= 0 || total <= minTotal}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: '1px solid #FCD34D',
                backgroundColor: '#FFFFFF',
                color: mediumCount <= 0 || total <= minTotal ? '#CBD5E1' : '#B45309',
                cursor: mediumCount <= 0 || total <= minTotal ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <Minus size={11} />
            </button>
            <span
              style={{
                fontSize: '13px',
                fontWeight: 800,
                color: '#78350F',
                minWidth: '16px',
                textAlign: 'center',
              }}
            >
              {mediumCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(mediumCount, setMediumCount)}
              disabled={mediumCount >= maxPerDifficulty}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: '1px solid #FCD34D',
                backgroundColor: '#FFFFFF',
                color: mediumCount >= maxPerDifficulty ? '#CBD5E1' : '#B45309',
                cursor: mediumCount >= maxPerDifficulty ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <Plus size={11} />
            </button>
          </div>
        </div>

        {/* Hard Card (Sleek Horizontal) */}
        <div
          style={{
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '6px',
            padding: '6px 9px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 800, color: '#DC2626' }}>Hard</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              onClick={() => handleDecrement(hardCount, setHardCount)}
              disabled={hardCount <= 0 || total <= minTotal}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: '1px solid #FCA5A5',
                backgroundColor: '#FFFFFF',
                color: hardCount <= 0 || total <= minTotal ? '#CBD5E1' : '#DC2626',
                cursor: hardCount <= 0 || total <= minTotal ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <Minus size={11} />
            </button>
            <span
              style={{
                fontSize: '13px',
                fontWeight: 800,
                color: '#991B1B',
                minWidth: '16px',
                textAlign: 'center',
              }}
            >
              {hardCount}
            </span>
            <button
              type="button"
              onClick={() => handleIncrement(hardCount, setHardCount)}
              disabled={hardCount >= maxPerDifficulty}
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                border: '1px solid #FCA5A5',
                backgroundColor: '#FFFFFF',
                color: hardCount >= maxPerDifficulty ? '#CBD5E1' : '#DC2626',
                cursor: hardCount >= maxPerDifficulty ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <Plus size={11} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DifficultyMixSelector;
