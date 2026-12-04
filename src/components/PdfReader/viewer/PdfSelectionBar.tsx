import React from 'react';
import { Sparkles, Brain, Highlighter, Copy, Check, Volume2, X } from 'lucide-react';

interface PdfSelectionBarProps {
  x: number;
  y: number;
  copiedText: boolean;
  showMindsEye: boolean;
  onDefine: () => void;
  onMindsEye: () => void;
  onHighlight: () => void;
  onCopy: () => void;
  onPronounce: () => void;
  onDismiss: () => void;
}

export const PdfSelectionBar: React.FC<PdfSelectionBarProps> = ({
  x,
  y,
  copiedText,
  showMindsEye,
  onDefine,
  onMindsEye,
  onHighlight,
  onCopy,
  onPronounce,
  onDismiss,
}) => {
  return (
    <div className="pdf-sel-bar" style={{ left: x, top: y }}>
      <button type="button" onClick={onDefine} className="pdf-sel-btn" title="Look up instant technical meaning">
        <Sparkles size={12} color="#FFFFFF" />
        <span>Define</span>
      </button>

      {showMindsEye && (
        <>
          <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />
          <button
            type="button"
            onClick={onMindsEye}
            className="pdf-sel-btn pdf-sel-btn--mindseye"
            title="Guided Spatial Simulation: close eyes and visualize this concept"
          >
            <Brain size={12} color="#38BDF8" />
            <span>Mind's Eye</span>
          </button>
        </>
      )}

      <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />

      <button type="button" onClick={onHighlight} className="pdf-sel-btn" title="Highlight quote in document">
        <Highlighter size={12} color="#FDE047" />
        <span>Highlight</span>
      </button>

      <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />

      <button type="button" onClick={onCopy} className="pdf-sel-btn" title="Copy to clipboard">
        {copiedText ? <Check size={12} color="#4ADE80" /> : <Copy size={12} />}
        <span>{copiedText ? 'Copied' : 'Copy'}</span>
      </button>

      <div style={{ width: '1px', height: '14px', backgroundColor: '#333333' }} />

      <button type="button" onClick={onPronounce} className="pdf-sel-btn" title="Pronounce aloud">
        <Volume2 size={12} />
      </button>

      <button type="button" onClick={onDismiss} className="pdf-icon-btn" style={{ color: '#999999' }} title="Dismiss">
        <X size={11} />
      </button>
    </div>
  );
};
