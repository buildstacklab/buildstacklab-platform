import React from 'react';
import { Code, Copy, Check, ChevronRight } from 'lucide-react';
import type { CodeBridgeDto } from '../../../services/api';

interface CodeBridgeStepProps {
  codeBridge: CodeBridgeDto;
  copiedCode: boolean;
  onCopyCode: () => void;
  onClose: () => void;
  onOpenCodeEditor?: (codeSnippet?: string) => void;
}

export const CodeBridgeStep: React.FC<CodeBridgeStepProps> = ({
  codeBridge,
  copiedCode,
  onCopyCode,
  onClose,
  onOpenCodeEditor,
}) => {
  return (
    <div>
      <div style={{ marginBottom: '16px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#000000', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          <Code size={13} /> Step 3: Mental Model Transcription
        </span>
        <h3 style={{ margin: '4px 0 0 0', fontSize: '18px', fontWeight: 700, color: '#000000' }}>From Mind's Eye to Clean Code</h3>
        <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#6B6966' }}>
          Writing syntax is now effortless transcription of the validated mental machine.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '14px' }}>
        <div style={{ backgroundColor: '#F7F6F5', padding: '12px 14px', borderRadius: '6px', border: '1px solid #E3E1DE' }}>
          <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 700 }}>TIME COMPLEXITY</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#000000', marginTop: '2px', fontFamily: '"JetBrains Mono", monospace' }}>
            {codeBridge.timeComplexity}
          </div>
        </div>

        <div style={{ backgroundColor: '#F7F6F5', padding: '12px 14px', borderRadius: '6px', border: '1px solid #E3E1DE' }}>
          <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 700 }}>SPACE COMPLEXITY</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#000000', marginTop: '2px', fontFamily: '"JetBrains Mono", monospace' }}>
            {codeBridge.spaceComplexity}
          </div>
        </div>

        <div style={{ backgroundColor: '#F7F6F5', padding: '12px 14px', borderRadius: '6px', border: '1px solid #E3E1DE', gridColumn: 'span 2' }}>
          <div style={{ fontSize: '10px', color: '#6B6966', fontWeight: 700 }}>CORE INVARIANT</div>
          <code style={{ display: 'block', fontSize: '11px', color: '#191919', marginTop: '2px', fontFamily: '"JetBrains Mono", monospace' }}>
            {codeBridge.invariantSummary}
          </code>
        </div>
      </div>

      <div style={{ backgroundColor: '#191919', border: '1px solid #2B2A27', borderRadius: '8px', overflow: 'hidden', marginBottom: '18px' }}>
        <div style={{ padding: '6px 14px', backgroundColor: '#262626', borderBottom: '1px solid #383838', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '11px', fontWeight: 600, color: '#A3A3A3', fontFamily: '"JetBrains Mono", monospace' }}>
            SYNTHESIZED IMPLEMENTATION
          </span>
          <button
            type="button"
            onClick={onCopyCode}
            style={{ background: 'none', border: 'none', color: copiedCode ? '#34D399' : '#D4D4D4', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600 }}
          >
            {copiedCode ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedCode ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <pre style={{ margin: 0, padding: '16px', fontSize: '12px', color: '#F5F5F5', fontFamily: '"JetBrains Mono", monospace', lineHeight: 1.6, overflowX: 'auto' }}>
          {codeBridge.starterSnippet}
        </pre>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
        <button
          type="button"
          onClick={onClose}
          style={{ padding: '9px 16px', borderRadius: '6px', backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', color: '#191919', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >
          Back to Problem / Document
        </button>

        {onOpenCodeEditor && (
          <button
            type="button"
            onClick={() => {
              onOpenCodeEditor(codeBridge.starterSnippet);
              onClose();
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 18px', borderRadius: '6px', backgroundColor: '#000000', border: 'none', color: '#FFFFFF', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >
            <Code size={14} />
            <span>Launch in Code Editor</span>
            <ChevronRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
};
