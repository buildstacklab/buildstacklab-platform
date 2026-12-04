import React, { useState } from 'react';
import { AlertTriangle, X, Loader2 } from 'lucide-react';
import ModalShell from './ModalShell';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  subtitle?: string;
  message: React.ReactNode;
  icon: React.ReactNode;
  iconTone?: 'danger' | 'warning' | 'neutral';
  highlightBox?: React.ReactNode;
  warningText?: string;
  warningTone?: 'danger' | 'warning';
  confirmLabel: string;
  confirmingLabel?: string;
  confirmIcon?: React.ReactNode;
  confirmTone?: 'danger' | 'primary';
  maxWidth?: number;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  subtitle,
  message,
  icon,
  iconTone = 'danger',
  highlightBox,
  warningText,
  warningTone = 'danger',
  confirmLabel,
  confirmingLabel = 'Processing...',
  confirmIcon,
  confirmTone = 'danger',
  maxWidth = 450,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setError(null);
    onClose();
  };

  const handleConfirm = async () => {
    setIsProcessing(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Action failed. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ModalShell isOpen={isOpen} onClose={handleClose} disabled={isProcessing} maxWidth={maxWidth} titleId="confirm-dialog-title">
      <div className="bsl-modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className={`bsl-modal-icon-badge bsl-modal-icon-badge--${iconTone}`}>{icon}</div>
          <div>
            <h3 id="confirm-dialog-title" className="bsl-modal-title">{title}</h3>
            {subtitle && <p className="bsl-modal-subtitle">{subtitle}</p>}
          </div>
        </div>
        <button type="button" className="bsl-modal-close" onClick={handleClose} disabled={isProcessing} aria-label="Cancel">
          <X size={18} />
        </button>
      </div>

      <div className="bsl-modal-body">
        <p style={{ margin: '0 0 14px', fontSize: 13, color: '#334155', lineHeight: 1.5 }}>{message}</p>
        {highlightBox}
        {warningText && (
          <div className={`bsl-banner bsl-banner--${warningTone}`}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{warningText}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="bsl-banner bsl-banner--danger" style={{ marginTop: 12 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="bsl-modal-footer">
        <button type="button" className="bsl-btn bsl-btn-secondary" onClick={handleClose} disabled={isProcessing}>
          Cancel
        </button>
        <button
          type="button"
          className={`bsl-btn ${confirmTone === 'danger' ? 'bsl-btn-danger' : 'bsl-btn-primary'}`}
          onClick={handleConfirm}
          disabled={isProcessing}
        >
          {isProcessing ? <Loader2 size={14} className="animate-spin" /> : confirmIcon}
          <span>{isProcessing ? confirmingLabel : confirmLabel}</span>
        </button>
      </div>
    </ModalShell>
  );
};

export default ConfirmDialog;
