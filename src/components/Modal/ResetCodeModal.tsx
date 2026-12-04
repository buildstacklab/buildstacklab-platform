import React from 'react';
import { RotateCcw, Code2 } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

interface ResetCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  language?: string;
  targetName?: string;
}

export const ResetCodeModal: React.FC<ResetCodeModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  language,
  targetName,
}) => (
  <ConfirmDialog
    isOpen={isOpen}
    onClose={onClose}
    onConfirm={onConfirm}
    title="Reset to Default Template"
    subtitle="Restore starter boilerplate code"
    icon={<RotateCcw size={20} />}
    iconTone="warning"
    message={
      targetName
        ? `Reset "${targetName}" back to its default starter template?`
        : 'Reset your editor back to the default solution template?'
    }
    highlightBox={
      language ? (
        <div className="bsl-info-box">
          <Code2 size={16} color="#191919" style={{ flexShrink: 0 }} />
          <span style={{ fontSize: 13, fontWeight: 600, color: '#191919' }}>Language: {language}</span>
        </div>
      ) : undefined
    }
    warningText="Your current edits and saved draft for this language will be replaced with the original starter code."
    warningTone="warning"
    confirmLabel="Reset to Default"
    confirmIcon={<RotateCcw size={14} />}
    confirmTone="primary"
  />
);

export default ResetCodeModal;
