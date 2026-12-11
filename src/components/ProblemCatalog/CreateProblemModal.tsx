import React, { useState } from 'react';
import { X, Sparkles, AlertCircle } from 'lucide-react';
import api, { ProblemDto, Difficulty } from '../../services/api';
import ModalShell from '../Modal/ModalShell';

interface CreateProblemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProblemCreated: (newProblem: ProblemDto) => void;
}

const DARK_LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontSize: '13px',
  fontWeight: 500,
  marginBottom: '6px',
};

const SAMPLE_LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  color: '#8a8a8a',
  marginBottom: '4px',
};

const SAMPLE_INPUT_STYLE: React.CSSProperties = {
  backgroundColor: '#181818',
  borderColor: '#383838',
  borderRadius: '4px',
  padding: '6px 10px',
  fontSize: '12px',
};

export const CreateProblemModal: React.FC<CreateProblemModalProps> = ({
  isOpen,
  onClose,
  onProblemCreated,
}) => {
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('EASY');
  const [tagsInput, setTagsInput] = useState('');
  const [description, setDescription] = useState('');
  const [constraintsInput, setConstraintsInput] = useState('');
  const [sampleInput, setSampleInput] = useState('');
  const [sampleExpectedOutput, setSampleExpectedOutput] = useState('');
  const [sampleExplanation, setSampleExplanation] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Please enter a problem title.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const created = await api.createProblem({
        title: title.trim(),
        difficulty,
        description: description.trim() || 'No description provided.',
        constraints: constraintsInput.split('\n').map((c) => c.trim()).filter(Boolean),
        tags: tagsInput.split(',').map((t) => t.trim()).filter(Boolean),
      });

      if (sampleInput.trim() && sampleExpectedOutput.trim()) {
        try {
          await api.addTestCase(created.id, {
            input: sampleInput.trim(),
            expectedOutput: sampleExpectedOutput.trim(),
            explanation: sampleExplanation.trim() || undefined,
            isSample: true,
            sample: true,
          });
        } catch (tcErr) {
          console.warn('Testcase addition warning:', tcErr);
        }
      }

      onProblemCreated(created);
      onClose();
    } catch (err: unknown) {
      console.error('Failed to create problem:', err);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create problem. Please check input.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      disabled={isSubmitting}
      maxWidth={680}
      zIndex={1100}
      cardStyle={{
        maxWidth: '95vw',
        maxHeight: '90vh',
        backgroundColor: '#262626',
        borderRadius: '10px',
        border: '1px solid #3c3c3c',
        boxShadow: '0 24px 48px rgba(0,0,0,0.6)',
        display: 'flex',
        flexDirection: 'column',
        color: '#eff2f6',
      }}
    >
      <div className="bsl-dark-header" style={{ background: '#262626', borderBottomColor: '#383838' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles size={18} color="#FFA116" />
          <span style={{ fontSize: '16px', fontWeight: 600 }}>Create New Problem</span>
        </div>
        <button type="button" onClick={onClose} disabled={isSubmitting} className="bsl-dark-close" aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto', padding: '20px', gap: '16px' }}
      >
        {errorMsg && (
          <div style={{ backgroundColor: 'rgba(239, 71, 67, 0.1)', border: '1px solid #ef4743', color: '#ff6b6b', padding: '10px 14px', borderRadius: '6px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        <div>
          <label style={DARK_LABEL_STYLE}>
            Problem Title <span style={{ color: '#ef4743' }}>*</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 5. Palindrome Number or Merge Two Sorted Lists"
            required
            className="bsl-dark-input"
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px' }}>
          <div>
            <label style={DARK_LABEL_STYLE}>Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="bsl-dark-input"
            >
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
              <option value="SUPER_HARD">Super Hard</option>
            </select>
          </div>

          <div>
            <label style={DARK_LABEL_STYLE}>Tags (comma separated)</label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="e.g. Array, Hash Table, Dynamic Programming"
              className="bsl-dark-input"
            />
          </div>
        </div>

        <div>
          <label style={DARK_LABEL_STYLE}>Problem Description (Markdown supported)</label>
          <textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the problem, inputs, and desired output behavior..."
            className="bsl-dark-input"
            style={{ fontFamily: 'inherit', resize: 'vertical' }}
          />
        </div>

        <div>
          <label style={DARK_LABEL_STYLE}>Constraints (one per line, optional)</label>
          <textarea
            rows={2}
            value={constraintsInput}
            onChange={(e) => setConstraintsInput(e.target.value)}
            placeholder={'e.g. 1 <= nums.length <= 10^5\n-10^9 <= nums[i] <= 10^9'}
            className="bsl-dark-input"
            style={{ fontFamily: 'monospace', resize: 'vertical' }}
          />
        </div>

        <div style={{ padding: '12px 14px', backgroundColor: '#202020', borderRadius: '6px', border: '1px solid #333333' }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#FFA116', marginBottom: '10px' }}>
            Initial Sample Testcase
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={SAMPLE_LABEL_STYLE}>Input (e.g. `x = 121` or `nums = [1,2], target = 3`)</label>
              <input
                type="text"
                value={sampleInput}
                onChange={(e) => setSampleInput(e.target.value)}
                placeholder="x = 121"
                className="bsl-dark-input"
                style={{ ...SAMPLE_INPUT_STYLE, fontFamily: 'monospace' }}
              />
            </div>

            <div>
              <label style={SAMPLE_LABEL_STYLE}>Expected Output (e.g. `true` or `[0,1]`)</label>
              <input
                type="text"
                value={sampleExpectedOutput}
                onChange={(e) => setSampleExpectedOutput(e.target.value)}
                placeholder="true"
                className="bsl-dark-input"
                style={{ ...SAMPLE_INPUT_STYLE, fontFamily: 'monospace' }}
              />
            </div>
          </div>

          <div style={{ marginTop: '8px' }}>
            <label style={SAMPLE_LABEL_STYLE}>Explanation (optional)</label>
            <input
              type="text"
              value={sampleExplanation}
              onChange={(e) => setSampleExplanation(e.target.value)}
              placeholder="121 reads as 121 from left to right."
              className="bsl-dark-input"
              style={SAMPLE_INPUT_STYLE}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', paddingTop: '8px' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="bsl-btn"
            style={{ backgroundColor: 'transparent', borderColor: '#3c3c3c', color: '#eff2f6', padding: '8px 16px', fontSize: '13px', fontWeight: 500 }}
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="bsl-btn bsl-btn-green"
            style={{ padding: '8px 20px', fontSize: '13px' }}
          >
            {isSubmitting ? 'Creating...' : 'Create Problem'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export default CreateProblemModal;
