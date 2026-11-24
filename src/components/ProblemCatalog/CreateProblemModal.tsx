import React, { useState } from 'react';
import { X, Sparkles, AlertCircle } from 'lucide-react';
import api, { ProblemDto, Difficulty } from '../../services/api';

interface CreateProblemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProblemCreated: (newProblem: ProblemDto) => void;
}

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

  // Sample testcase
  const [sampleInput, setSampleInput] = useState('');
  const [sampleExpectedOutput, setSampleExpectedOutput] = useState('');
  const [sampleExplanation, setSampleExplanation] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Please enter a problem title.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      // Parse tags
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      // Parse constraints
      const constraints = constraintsInput
        .split('\n')
        .map((c) => c.trim())
        .filter(Boolean);

      // Create problem payload
      const problemPayload: Partial<ProblemDto> = {
        title: title.trim(),
        difficulty,
        description: description.trim() || 'No description provided.',
        constraints,
        tags,
      };

      const created = await api.createProblem(problemPayload);

      // Add sample testcase if provided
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
    } catch (err: any) {
      console.error('Failed to create problem:', err);
      setErrorMsg(err.message || 'Failed to create problem. Please check input.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        style={{
          width: '680px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          backgroundColor: '#262626',
          borderRadius: '10px',
          border: '1px solid #3c3c3c',
          boxShadow: '0 24px 48px rgba(0,0,0,0.6)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#eff2f6',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #383838',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={18} color="#FFA116" />
            <span style={{ fontSize: '16px', fontWeight: 600 }}>Create New Problem</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              background: 'none',
              border: 'none',
              color: '#8a8a8a',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              padding: '4px',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            overflowY: 'auto',
            padding: '20px',
            gap: '16px',
          }}
        >
          {errorMsg && (
            <div
              style={{
                backgroundColor: 'rgba(239, 71, 67, 0.1)',
                border: '1px solid #ef4743',
                color: '#ff6b6b',
                padding: '10px 14px',
                borderRadius: '6px',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Title */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
              Problem Title <span style={{ color: '#ef4743' }}>*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 5. Palindrome Number or Merge Two Sorted Lists"
              required
              style={{
                width: '100%',
                backgroundColor: '#1e1e1e',
                border: '1px solid #3c3c3c',
                borderRadius: '6px',
                padding: '8px 12px',
                color: '#eff2f6',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => (e.target.style.borderColor = '#FFA116')}
              onBlur={(e) => (e.target.style.borderColor = '#3c3c3c')}
            />
          </div>

          {/* Difficulty & Tags Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                style={{
                  width: '100%',
                  backgroundColor: '#1e1e1e',
                  border: '1px solid #3c3c3c',
                  borderRadius: '6px',
                  padding: '8px 12px',
                  color: '#eff2f6',
                  fontSize: '13px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="e.g. Array, Hash Table, Dynamic Programming"
                style={{
                  width: '100%',
                  backgroundColor: '#1e1e1e',
                  border: '1px solid #3c3c3c',
                  borderRadius: '6px',
                  padding: '8px 12px',
                  color: '#eff2f6',
                  fontSize: '13px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
              Problem Description (Markdown supported)
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the problem, inputs, and desired output behavior..."
              style={{
                width: '100%',
                backgroundColor: '#1e1e1e',
                border: '1px solid #3c3c3c',
                borderRadius: '6px',
                padding: '8px 12px',
                color: '#eff2f6',
                fontSize: '13px',
                fontFamily: 'inherit',
                outline: 'none',
                resize: 'vertical',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => (e.target.style.borderColor = '#FFA116')}
              onBlur={(e) => (e.target.style.borderColor = '#3c3c3c')}
            />
          </div>

          {/* Constraints */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
              Constraints (one per line, optional)
            </label>
            <textarea
              rows={2}
              value={constraintsInput}
              onChange={(e) => setConstraintsInput(e.target.value)}
              placeholder="e.g. 1 <= nums.length <= 10^5&#10;-10^9 <= nums[i] <= 10^9"
              style={{
                width: '100%',
                backgroundColor: '#1e1e1e',
                border: '1px solid #3c3c3c',
                borderRadius: '6px',
                padding: '8px 12px',
                color: '#eff2f6',
                fontSize: '13px',
                fontFamily: 'monospace',
                outline: 'none',
                resize: 'vertical',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Sample Test Case Section */}
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: '#202020',
              borderRadius: '6px',
              border: '1px solid #333333',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#FFA116', marginBottom: '10px' }}>
              Initial Sample Testcase
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', color: '#8a8a8a', marginBottom: '4px' }}>
                  Input (e.g. `x = 121` or `nums = [1,2], target = 3`)
                </label>
                <input
                  type="text"
                  value={sampleInput}
                  onChange={(e) => setSampleInput(e.target.value)}
                  placeholder="x = 121"
                  style={{
                    width: '100%',
                    backgroundColor: '#181818',
                    border: '1px solid #383838',
                    borderRadius: '4px',
                    padding: '6px 10px',
                    color: '#eff2f6',
                    fontSize: '12px',
                    fontFamily: 'monospace',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', color: '#8a8a8a', marginBottom: '4px' }}>
                  Expected Output (e.g. `true` or `[0,1]`)
                </label>
                <input
                  type="text"
                  value={sampleExpectedOutput}
                  onChange={(e) => setSampleExpectedOutput(e.target.value)}
                  placeholder="true"
                  style={{
                    width: '100%',
                    backgroundColor: '#181818',
                    border: '1px solid #383838',
                    borderRadius: '4px',
                    padding: '6px 10px',
                    color: '#eff2f6',
                    fontSize: '12px',
                    fontFamily: 'monospace',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div style={{ marginTop: '8px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: '#8a8a8a', marginBottom: '4px' }}>
                Explanation (optional)
              </label>
              <input
                type="text"
                value={sampleExplanation}
                onChange={(e) => setSampleExplanation(e.target.value)}
                placeholder="121 reads as 121 from left to right."
                style={{
                  width: '100%',
                  backgroundColor: '#181818',
                  border: '1px solid #383838',
                  borderRadius: '4px',
                  padding: '6px 10px',
                  color: '#eff2f6',
                  fontSize: '12px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '12px',
              paddingTop: '8px',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                backgroundColor: 'transparent',
                border: '1px solid #3c3c3c',
                color: '#eff2f6',
                padding: '8px 16px',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: 500,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                backgroundColor: '#2cbb5d',
                color: '#ffffff',
                border: 'none',
                padding: '8px 20px',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.7 : 1,
              }}
            >
              {isSubmitting ? 'Creating...' : 'Create Problem'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateProblemModal;
