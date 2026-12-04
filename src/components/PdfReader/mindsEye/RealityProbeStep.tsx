import React from 'react';
import { ShieldCheck, CheckCircle2, XCircle, Zap, Code, ArrowRight } from 'lucide-react';
import type { RealityProbeDto } from '../../../services/api';

interface RealityProbeStepProps {
  probe: RealityProbeDto;
  selectedOption: number | null;
  hasAnswered: boolean;
  onSelectOption: (idx: number) => void;
  onNextStep: () => void;
}

export const RealityProbeStep: React.FC<RealityProbeStepProps> = ({
  probe,
  selectedOption,
  hasAnswered,
  onSelectOption,
  onNextStep,
}) => {
  const isCorrectAnswer = selectedOption === probe.correctOptionIndex;

  return (
    <div>
      <div style={{ marginBottom: '16px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#059669', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          <ShieldCheck size={13} /> Step 2: Active Retrieval Verification
        </span>
        <h3 style={{ margin: '4px 0 0 0', fontSize: '18px', fontWeight: 700, color: '#000000' }}>Verify Your Internal Simulation</h3>
        <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#6B6966' }}>
          Testing whether the state invariant was recorded in your mind's eye.
        </p>
      </div>

      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '8px', padding: '20px', marginBottom: '18px' }}>
        <h4 style={{ margin: '0 0 14px 0', fontSize: '15px', fontWeight: 600, color: '#000000', lineHeight: 1.5 }}>{probe.question}</h4>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {probe.options.map((opt, optIdx) => {
            const isSelected = selectedOption === optIdx;
            const isCorrect = optIdx === probe.correctOptionIndex;
            let border = '1px solid #E3E1DE';
            let backgroundColor = '#FFFFFF';
            let color = '#191919';

            if (hasAnswered) {
              if (isCorrect) {
                border = '1px solid #059669';
                backgroundColor = '#F0FDF4';
                color = '#065F46';
              } else if (isSelected) {
                border = '1px solid #DC2626';
                backgroundColor = '#FEF2F2';
                color = '#991B1B';
              }
            } else if (isSelected) {
              border = '1px solid #000000';
              backgroundColor = '#F7F6F5';
            }

            return (
              <button
                key={optIdx}
                type="button"
                onClick={() => onSelectOption(optIdx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  textAlign: 'left',
                  padding: '12px 16px',
                  borderRadius: '6px',
                  border,
                  backgroundColor,
                  color,
                  fontSize: '13px',
                  fontWeight: isSelected ? 600 : 500,
                  cursor: hasAnswered ? 'default' : 'pointer',
                  transition: 'all 0.12s ease',
                }}
              >
                <span>{opt}</span>
                {hasAnswered && isCorrect && <CheckCircle2 size={16} color="#059669" />}
                {hasAnswered && isSelected && !isCorrect && <XCircle size={16} color="#DC2626" />}
              </button>
            );
          })}
        </div>

        {hasAnswered && (
          <div
            style={{
              marginTop: '16px',
              padding: '12px 14px',
              borderRadius: '6px',
              backgroundColor: isCorrectAnswer ? '#F0FDF4' : '#FFFBEB',
              border: isCorrectAnswer ? '1px solid #BBF7D0' : '1px solid #FDE68A',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 700, fontSize: '12px', color: isCorrectAnswer ? '#059669' : '#D97706', marginBottom: '4px' }}>
              <Zap size={13} />
              {isCorrectAnswer ? 'Mental Simulation Verified!' : 'Physical Invariant Breakdown'}
            </div>
            <p style={{ margin: 0, fontSize: '12px', color: '#374151', lineHeight: 1.5 }}>{probe.explanation}</p>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
        <button
          type="button"
          onClick={onNextStep}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 20px', borderRadius: '6px', backgroundColor: '#000000', border: 'none', color: '#FFFFFF', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
        >
          <Code size={15} />
          <span>Transcribe to Code</span>
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
};
