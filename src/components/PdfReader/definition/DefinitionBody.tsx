import React from 'react';
import { Loader2, Lightbulb, ChevronDown, ChevronUp, MessageSquare } from 'lucide-react';
import type { AiWordExplanationDto } from '../../../services/api';
import { renderCopilotMessage } from './DoubtChatBody';
import { PresetDoubtChips } from './PresetDoubtChips';

interface DefinitionBodyProps {
  currentWord: string;
  explanation: AiWordExplanationDto | null;
  isLoading: boolean;
  error: string | null;
  showDetailed: boolean;
  onToggleDetailed: () => void;
  onLookupTerm: (term: string) => void;
  onOpenChat: () => void;
  onAskDoubt: (question: string) => void;
}

export const DefinitionBody: React.FC<DefinitionBodyProps> = ({
  currentWord,
  explanation,
  isLoading,
  error,
  showDetailed,
  onToggleDetailed,
  onLookupTerm,
  onOpenChat,
  onAskDoubt,
}) => {
  return (
    <div className="aid-body">
      {isLoading ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '30px 10px', gap: '12px' }}>
          <Loader2 size={22} className="animate-spin" color="#FBBF24" />
          <span style={{ fontSize: '12px', color: '#A1A1AA', fontWeight: 500, textAlign: 'center' }}>
            Defining <strong style={{ color: '#FFFFFF' }}>"{currentWord}"</strong> in context...
          </span>
        </div>
      ) : error ? (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '8px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            fontSize: '12px',
            color: '#F87171',
            lineHeight: 1.5,
          }}
        >
          {error}
          <button
            type="button"
            onClick={() => onLookupTerm(currentWord)}
            style={{
              marginTop: '8px',
              display: 'block',
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              fontSize: '11px',
              fontWeight: 600,
              textDecoration: 'underline',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Retry Definition
          </button>
        </div>
      ) : explanation ? (
        <>
          <div style={{ fontSize: '13px', lineHeight: '1.55', color: '#F4F4F5', fontWeight: 500, letterSpacing: '-0.01em' }}>
            {renderCopilotMessage(explanation.shortDefinition)}
          </div>

          {explanation.engineeringContext && (
            <div
              style={{
                backgroundColor: 'rgba(251, 191, 36, 0.08)',
                border: '1px solid rgba(251, 191, 36, 0.22)',
                borderRadius: '8px',
                padding: '9px 12px',
                display: 'flex',
                gap: '9px',
                alignItems: 'flex-start',
              }}
            >
              <Lightbulb size={14} color="#FBBF24" style={{ marginTop: '2px', flexShrink: 0 }} />
              <div style={{ fontSize: '12px', color: '#E4D8B8', lineHeight: '1.5' }}>
                <strong style={{ color: '#FBBF24', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                  In Practice
                </strong>
                {renderCopilotMessage(explanation.engineeringContext)}
              </div>
            </div>
          )}

          {explanation.example && (
            <div
              style={{
                backgroundColor: '#09090B',
                border: '1px solid #27272A',
                borderRadius: '8px',
                padding: '10px 12px',
                fontSize: '11.5px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                lineHeight: '1.5',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              <span style={{ color: '#71717A', display: 'block', marginBottom: '4px', fontWeight: 600 }}>
                Example / Usage:
              </span>
              <span style={{ color: '#E2E8F0' }}>{explanation.example}</span>
            </div>
          )}

          {explanation.detailedExplanation && (
            <div>
              <button
                type="button"
                onClick={onToggleDetailed}
                className="aid-hdr-action"
                style={{ padding: '3px 0', fontSize: '11.5px', fontWeight: 600, gap: '4px' }}
              >
                <span>{showDetailed ? 'Hide deep dive breakdown' : 'Deep dive breakdown'}</span>
                {showDetailed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>

              {showDetailed && (
                <div
                  style={{
                    marginTop: '6px',
                    padding: '10px 12px',
                    backgroundColor: '#18181D',
                    border: '1px solid #27272A',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#D4D4D8',
                    lineHeight: '1.6',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {renderCopilotMessage(explanation.detailedExplanation)}
                </div>
              )}
            </div>
          )}

          {explanation.relatedTerms && explanation.relatedTerms.length > 0 && (
            <div style={{ marginTop: '2px' }}>
              <span style={{ fontSize: '10.5px', color: '#71717A', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                Related Concepts:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {explanation.relatedTerms.map((term, i) => (
                  <button
                    key={`${term}-${i}`}
                    type="button"
                    onClick={() => onLookupTerm(term)}
                    className="aid-chip"
                    title={`Look up "${term}"`}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            style={{
              marginTop: '4px',
              padding: '10px 12px',
              backgroundColor: '#16161A',
              border: '1px solid #27272A',
              borderRadius: '8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#F4F4F5', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <MessageSquare size={12} color="#FBBF24" />
                Got doubts about "{currentWord}"?
              </span>
              <button
                type="button"
                onClick={onOpenChat}
                style={{ background: 'none', border: 'none', color: '#38BDF8', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                Ask AI →
              </button>
            </div>
            <PresetDoubtChips currentWord={currentWord} onSelect={onAskDoubt} />
          </div>
        </>
      ) : null}
    </div>
  );
};
