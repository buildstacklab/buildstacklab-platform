import React from 'react';
import { Bookmark } from 'lucide-react';

interface RevisitButtonProps {
  isRevisit: boolean;
  onToggle: () => void;
}

/**
 * Shared Revisit tag toggle button displayed in problem/blueprint headers.
 */
export const RevisitButton: React.FC<RevisitButtonProps> = ({ isRevisit, onToggle }) => {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={isRevisit ? 'Tagged for Revisit (click to remove)' : 'Add Revisit tag to review later'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        backgroundColor: isRevisit ? '#FEF3C7' : '#F7F6F5',
        color: isRevisit ? '#92400E' : '#6B6966',
        border: isRevisit ? '1px solid #F59E0B' : '1px solid #E3E1DE',
        borderRadius: '4px',
        padding: '3px 9px',
        fontSize: '11px',
        fontWeight: 600,
        cursor: 'pointer',
        transition: 'all 0.15s ease',
        whiteSpace: 'nowrap',
      }}
    >
      <Bookmark
        size={12}
        fill={isRevisit ? '#D97706' : 'none'}
        color={isRevisit ? '#D97706' : '#6B6966'}
      />
      <span>{isRevisit ? 'Revisit Tagged' : 'Tag Revisit'}</span>
    </button>
  );
};

export default RevisitButton;
