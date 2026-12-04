import React from 'react';

interface PresetDoubtChipsProps {
  currentWord: string;
  onSelect: (question: string) => void;
  variant?: 'inline' | 'empty';
}

export const PresetDoubtChips: React.FC<PresetDoubtChipsProps> = ({
  currentWord,
  onSelect,
  variant = 'inline',
}) => {
  const presets = [
    `Explain "${currentWord}" in simple terms`,
    'How does it work internally?',
    'What are the key trade-offs?',
    'Give a concrete code example',
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '5px',
        ...(variant === 'empty' ? { marginTop: '10px', justifyContent: 'center' } : {}),
      }}
    >
      {presets.map((preset) => (
        <button
          key={preset}
          type="button"
          onClick={() => onSelect(preset)}
          className={variant === 'empty' ? 'aid-chip' : 'aid-preset-chip'}
        >
          {preset}
        </button>
      ))}
    </div>
  );
};
