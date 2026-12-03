import React, { useEffect } from 'react';
import { RotateCcw, AlertTriangle, X, Code2 } from 'lucide-react';

interface ResetCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  language?: string;
  targetName?: string;
}

/**
 * Confirmation modal shown before resetting the code editor to its default starter template.
 */
export const ResetCodeModal: React.FC<ResetCodeModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  language,
  targetName,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    onConfirm();
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '16px',
        animation: 'fadeIn 0.15s ease-out',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-code-modal-title"
        style={{
          width: '100%',
          maxWidth: '450px',
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.14), 0 10px 10px -5px rgba(0, 0, 0, 0.05)',
          border: '1px solid #E3E1DE',
          overflow: 'hidden',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px 16px',
            borderBottom: '1px solid #F0EEEB',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                backgroundColor: '#FEF3C7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#D97706',
                flexShrink: 0,
              }}
            >
              <RotateCcw size={20} />
            </div>
            <div>
              <h3
                id="reset-code-modal-title"
                style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#191919' }}
              >
                Reset to Default Template
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#6B6966' }}>
                Restore starter boilerplate code
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Cancel"
            style={{
              background: 'none',
              border: 'none',
              color: '#8A8784',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px' }}>
          <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: '#374151', lineHeight: '1.5' }}>
            {targetName
              ? `Reset "${targetName}" back to its default starter template?`
              : 'Reset your editor back to the default solution template?'}
          </p>

          {language && (
            <div
              style={{
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                borderRadius: '8px',
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                marginBottom: '14px',
              }}
            >
              <Code2 size={16} color="#191919" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
                Language: {language}
              </span>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: '#FFFBEB',
              border: '1px solid #FDE68A',
              color: '#92400E',
              fontSize: '12px',
              lineHeight: '1.45',
            }}
          >
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>
              Your current edits and saved draft for this language will be replaced with the original starter code.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px',
            backgroundColor: '#F7F6F5',
            borderTop: '1px solid #E3E1DE',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: '6px',
              border: '1px solid #D6D3D1',
              backgroundColor: '#FFFFFF',
              color: '#191919',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            style={{
              padding: '8px 16px',
              borderRadius: '6px',
              border: '1px solid #000000',
              backgroundColor: '#000000',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <RotateCcw size={14} />
            <span>Reset to Default</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ResetCodeModal;
