import React, { useState } from 'react';
import { FileText, Loader2, Sparkles, X } from 'lucide-react';
import ModalShell from './ModalShell';
import { DifficultyMixSelector } from '../Common/DifficultyMixSelector';
import type { CourseDocumentDto, GenerateMoreProblemsOptions } from '../../services/api';

interface GenerateMoreProblemsModalProps {
  document: CourseDocumentDto | null;
  isGenerating: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (options: GenerateMoreProblemsOptions) => Promise<void> | void;
}

const GenerateMoreFormBody: React.FC<{
  document: CourseDocumentDto;
  isGenerating: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (options: GenerateMoreProblemsOptions) => Promise<void> | void;
}> = ({ document, isGenerating, errorMessage, onClose, onSubmit }) => {
  const [easyCount, setEasyCount] = useState<number>(1);
  const [mediumCount, setMediumCount] = useState<number>(1);
  const [hardCount, setHardCount] = useState<number>(0);
  const [superHardCount, setSuperHardCount] = useState<number>(0);
  const [focusHint, setFocusHint] = useState<string>('');

  const totalToAdd = easyCount + mediumCount + hardCount + superHardCount;
  const existingTitles = (document.problems || []).map((p) => p.title).filter(Boolean);
  const existingCount = Math.max(existingTitles.length, document.problemIds?.length || 0);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (isGenerating || totalToAdd < 1) return;
        void onSubmit({
          track: document.track,
          easyCount,
          mediumCount,
          hardCount,
          superHardCount,
          focusHint,
        });
      }}
      className="bsl-modal-body"
      style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
    >
      <div className="bsl-info-box" style={{ marginBottom: 0, flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <FileText size={16} color="#000000" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              title={document.title}
              style={{ fontSize: '13px', fontWeight: 700, color: '#191919', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {document.title}
            </div>
            <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '1px' }}>
              {existingCount} {existingCount === 1 ? 'problem' : 'problems'} already generated — new problems will avoid repeating them
            </div>
          </div>
        </div>

        {existingTitles.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {existingTitles.slice(0, 4).map((title, idx) => (
              <span
                key={`${title}-${idx}`}
                title={title}
                style={{
                  fontSize: '10.5px',
                  fontWeight: 600,
                  color: '#475569',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  borderRadius: '4px',
                  padding: '2px 7px',
                  maxWidth: '210px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {title}
              </span>
            ))}
            {existingTitles.length > 4 && (
              <span style={{ fontSize: '10.5px', fontWeight: 600, color: '#6B6966', padding: '2px 4px' }}>
                +{existingTitles.length - 4} more
              </span>
            )}
          </div>
        )}
      </div>

      <div>
        <label className="bsl-label">Additional Problems Mix</label>
        <DifficultyMixSelector
          easyCount={easyCount}
          setEasyCount={setEasyCount}
          mediumCount={mediumCount}
          setMediumCount={setMediumCount}
          hardCount={hardCount}
          setHardCount={setHardCount}
          superHardCount={superHardCount}
          setSuperHardCount={setSuperHardCount}
          maxPerDifficulty={5}
          minTotal={1}
        />
      </div>

      <div>
        <label htmlFor="generate-more-focus-hint" className="bsl-label">
          Topic / Section Focus (optional)
        </label>
        <input
          id="generate-more-focus-hint"
          type="text"
          value={focusHint}
          maxLength={240}
          disabled={isGenerating}
          onChange={(e) => setFocusHint(e.target.value)}
          placeholder="e.g., graph cycles, lock-free cas, page splits, chapter 4..."
          className="bsl-input"
          style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
        />
      </div>

      {isGenerating && (
        <div className="bsl-info-box" style={{ marginBottom: 0, backgroundColor: '#F7F6F5', color: '#191919', fontSize: '12px' }}>
          <Loader2 size={15} className="animate-spin" />
          <span>Synthesizing {totalToAdd} fresh {totalToAdd === 1 ? 'problem' : 'problems'} from this document...</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          style={{
            padding: '8px 10px',
            borderRadius: '6px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            fontSize: '12px',
            fontWeight: 500,
          }}
        >
          {errorMessage}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #E3E1DE', paddingTop: '14px' }}>
        <button type="button" onClick={onClose} disabled={isGenerating} className="bsl-btn bsl-btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={isGenerating || totalToAdd < 1} className="bsl-btn bsl-btn-primary">
          {isGenerating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          <span>
            {isGenerating
              ? 'Generating...'
              : `Generate ${totalToAdd} More ${totalToAdd === 1 ? 'Problem' : 'Problems'}`}
          </span>
        </button>
      </div>
    </form>
  );
};

export const GenerateMoreProblemsModal: React.FC<GenerateMoreProblemsModalProps> = ({
  document,
  isGenerating,
  errorMessage,
  onClose,
  onSubmit,
}) => (
  <ModalShell
    isOpen={Boolean(document)}
    onClose={onClose}
    disabled={isGenerating}
    maxWidth={500}
    zIndex={10000}
    titleId="generate-more-modal-title"
    cardStyle={{ borderRadius: '10px', border: 'none' }}
  >
    <div className="bsl-modal-header">
      <div className="bsl-modal-header-left">
        <div className="bsl-modal-icon-badge bsl-modal-icon-badge--neutral">
          <Sparkles size={16} color="#000000" />
        </div>
        <div style={{ minWidth: 0 }}>
          <h3 id="generate-more-modal-title" className="bsl-modal-title">
            Generate More Problems
          </h3>
          <p className="bsl-modal-subtitle">
            Append new, distinct problems without replacing existing ones
          </p>
        </div>
      </div>
      <button type="button" onClick={onClose} disabled={isGenerating} className="bsl-modal-close" aria-label="Close">
        <X size={18} />
      </button>
    </div>

    {document && (
      <GenerateMoreFormBody
        key={document.id}
        document={document}
        isGenerating={isGenerating}
        errorMessage={errorMessage}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    )}
  </ModalShell>
);

export default GenerateMoreProblemsModal;
