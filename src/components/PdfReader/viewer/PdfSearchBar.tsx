import React from 'react';
import { Search, Loader2, ChevronUp, ChevronDown, X } from 'lucide-react';

interface PdfSearchBarProps {
  query: string;
  matches: { page: number; count: number }[];
  currentMatchIndex: number;
  isSearching: boolean;
  onQueryChange: (val: string) => void;
  onSearch: () => void;
  onStepMatch: (delta: -1 | 1) => void;
  onClose: () => void;
}

export const PdfSearchBar: React.FC<PdfSearchBarProps> = ({
  query,
  matches,
  currentMatchIndex,
  isSearching,
  onQueryChange,
  onSearch,
  onStepMatch,
  onClose,
}) => {
  return (
    <div className="pdf-search-bar">
      <Search size={13} color="var(--pdf-muted)" />
      <input
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (e.shiftKey && matches.length > 0) onStepMatch(-1);
            else onSearch();
          } else if (e.key === 'Escape') {
            onClose();
          }
        }}
        placeholder="Find in document..."
        autoFocus
        style={{
          width: '180px',
          border: 'none',
          outline: 'none',
          fontSize: '12px',
          color: 'var(--pdf-text)',
          fontWeight: 500,
          backgroundColor: 'transparent',
        }}
      />
      {isSearching && <Loader2 size={12} className="animate-spin" color="var(--pdf-text)" />}
      {matches.length > 0 && !isSearching && (
        <span style={{ fontSize: '11px', color: 'var(--pdf-muted)', whiteSpace: 'nowrap' }}>
          {currentMatchIndex + 1} of {matches.length} pages
        </span>
      )}
      {matches.length === 0 && query.trim() && !isSearching && (
        <span style={{ fontSize: '11px', color: '#DC2626', whiteSpace: 'nowrap' }}>0 matches</span>
      )}
      <button type="button" onClick={() => onStepMatch(-1)} disabled={matches.length === 0} className="pdf-icon-btn" title="Previous match (Shift+Enter)">
        <ChevronUp size={14} />
      </button>
      <button type="button" onClick={() => onStepMatch(1)} disabled={matches.length === 0} className="pdf-icon-btn" title="Next match (Enter)">
        <ChevronDown size={14} />
      </button>
      <div style={{ width: '1px', height: '14px', backgroundColor: 'var(--pdf-border-subtle)' }} />
      <button type="button" onClick={onClose} className="pdf-icon-btn" title="Close find bar (Esc)">
        <X size={13} />
      </button>
    </div>
  );
};
