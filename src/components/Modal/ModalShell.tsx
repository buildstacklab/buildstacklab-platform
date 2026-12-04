import React, { useEffect } from 'react';

interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  disabled?: boolean;
  maxWidth?: number | string;
  zIndex?: number;
  titleId?: string;
  cardStyle?: React.CSSProperties;
  children: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  disabled = false,
  maxWidth = 450,
  zIndex = 99999,
  titleId,
  cardStyle,
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disabled) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, disabled, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="bsl-modal-backdrop"
      style={{ zIndex }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !disabled) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bsl-modal-card"
        style={{ maxWidth, ...cardStyle }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};

export default ModalShell;
