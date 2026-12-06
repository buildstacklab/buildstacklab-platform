import React from 'react';
import { Sparkles, RotateCcw, X } from 'lucide-react';
import {
  hasCustomGuidance,
  toggleSuggestionInText,
  type RegenerateGuidanceValues,
} from './mindsEyeTopics';

const FEEDBACK_CHIPS = [
  'Show step-by-step trace',
  'Highlight edge cases & duplicates',
  'Explain why the formula works',
  'Show pointer / swap moves clearly',
  'Use simpler intuition',
] as const;

const DIAGRAM_KIND_OPTIONS = [
  { value: 'AUTO', label: 'Auto (Best Fit)' },
  { value: 'ARRAY', label: 'Array + Arrows' },
  { value: 'COMPOSITE', label: 'Split View (2 Diagrams)' },
  { value: 'CARDS', label: 'Cases / Breakdown Cards' },
  { value: 'GRID', label: '2D Grid / DP Table' },
  { value: 'TREE', label: 'Decision / Binary Tree' },
  { value: 'GRAPH', label: 'Graph / Network' },
  { value: 'STACK', label: 'Stack / Bucket' },
  { value: 'TIMELINE', label: 'Intervals / Timeline' },
  { value: 'BALANCE', label: 'Left vs Right Balance' },
] as const;

const FOCUS_MODE_OPTIONS = [
  { value: 'BALANCED', label: 'Balanced' },
  { value: 'STEP_BY_STEP_TRACE', label: 'Step-by-Step Dry Run' },
  { value: 'WHY_FORMULA_WORKS', label: 'Why Formula Works' },
  { value: 'EDGE_CASES', label: 'Edge Cases & Traps' },
  { value: 'BEGINNER_INTUITION', label: 'Beginner Friendly' },
] as const;

interface RegenerateGuidancePanelProps {
  values: RegenerateGuidanceValues;
  loading: boolean;
  onChange: (next: RegenerateGuidanceValues) => void;
  onSubmit: () => void;
  onReset: () => void;
  onClose: () => void;
}

export const RegenerateGuidancePanel: React.FC<RegenerateGuidancePanelProps> = ({
  values,
  loading,
  onChange,
  onSubmit,
  onReset,
  onClose,
}) => {
  const hasInput = hasCustomGuidance(values);
  const activeChipSet = new Set(
    values.userFeedback
      .split(/[;\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  return (
    <div className="me-regen-panel" role="region" aria-label="Customize and regenerate visualization">
      <div className="me-regen-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} color="#0284C7" />
          <strong style={{ fontSize: 12.5, color: '#0F172A' }}>
            Customize &amp; Regenerate Visualization
          </strong>
          <span style={{ fontSize: 11.5, color: '#64748B' }}>
            — tell Mind&apos;s Eye what was missing or unclear
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', padding: 2, display: 'flex' }}
          title="Close customization panel"
          aria-label="Close customization panel"
        >
          <X size={15} />
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor="me-regen-feedback" className="me-regen-label">
          What&apos;s missing or confusing in the current visual?
        </label>
        <textarea
          id="me-regen-feedback"
          autoFocus
          rows={2}
          maxLength={500}
          className="me-regen-textarea"
          value={values.userFeedback}
          onChange={(e) => onChange({ ...values, userFeedback: e.target.value })}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !loading) {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder='e.g. Show all 6 swap pairs individually, explain why duplicate "a" adds +1 back, or show each pointer move...'
        />
        <div className="me-regen-chips">
          {FEEDBACK_CHIPS.map((chip) => {
            const active = activeChipSet.has(chip.toLowerCase());
            return (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  onChange({
                    ...values,
                    userFeedback: toggleSuggestionInText(values.userFeedback, chip),
                  })
                }
                className={`me-regen-chip${active ? ' is-active' : ''}`}
              >
                {active ? '✓ ' : '+ '}
                {chip}
              </button>
            );
          })}
        </div>
      </div>

      <div className="me-regen-grid">
        <div className="me-regen-field">
          <label htmlFor="me-regen-input" className="me-regen-label">
            Custom Input to Trace <span style={{ color: '#94A3B8', fontWeight: 500 }}>(optional)</span>
          </label>
          <input
            id="me-regen-input"
            type="text"
            maxLength={200}
            className="me-regen-control"
            value={values.customInput}
            onChange={(e) => onChange({ ...values, customInput: e.target.value })}
            placeholder='e.g. s = "aabb" or [2, 7, 11]'
          />
        </div>

        <div className="me-regen-field">
          <label htmlFor="me-regen-kind" className="me-regen-label">
            Diagram Style
          </label>
          <select
            id="me-regen-kind"
            className="me-regen-control"
            value={values.preferredVisualKind}
            onChange={(e) => onChange({ ...values, preferredVisualKind: e.target.value })}
          >
            {DIAGRAM_KIND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="me-regen-field">
          <label htmlFor="me-regen-focus" className="me-regen-label">
            Explanation Focus
          </label>
          <select
            id="me-regen-focus"
            className="me-regen-control"
            value={values.focusMode}
            onChange={(e) => onChange({ ...values, focusMode: e.target.value })}
          >
            {FOCUS_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="me-regen-footer">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {hasInput && (
            <button type="button" onClick={onReset} className="me-regen-reset">
              Reset fields
            </button>
          )}
          <span style={{ fontSize: 11, color: '#94A3B8' }}>Tip: Ctrl/⌘ + Enter to generate</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" onClick={onClose} className="me-nav-btn" style={{ padding: '6px 12px', fontSize: 12 }}>
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onSubmit}
            className="me-nav-btn me-nav-btn--primary"
            style={{ padding: '6px 14px', fontSize: 12 }}
          >
            <RotateCcw size={12} />
            <span>{hasInput ? 'Regenerate with Guidance' : 'Regenerate Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
