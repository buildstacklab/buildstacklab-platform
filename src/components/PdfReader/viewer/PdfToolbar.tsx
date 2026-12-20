import React from 'react';
import { ChevronUp, ChevronDown, ZoomIn, ZoomOut, RotateCw, Search, LayoutGrid, FileText, Moon, Sun } from 'lucide-react';
import { SegmentedTabs } from '../../Common/SegmentedTabs';

interface PdfToolbarProps {
  documentTitle?: string;
  currentPage: number;
  numPages: number;
  scale: number;
  viewMode: 'continuous' | 'single';
  showThumbnails: boolean;
  isSearchOpen: boolean;
  isNightMode: boolean;
  highlightsCount: number;
  onToggleThumbnails: () => void;
  onGoToPage: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitWidth: () => void;
  onRotate: () => void;
  onChangeViewMode: (mode: 'continuous' | 'single') => void;
  onToggleSearch: () => void;
  onToggleNightMode: () => void;
}

export const PdfToolbar: React.FC<PdfToolbarProps> = ({
  documentTitle,
  currentPage,
  numPages,
  scale,
  viewMode,
  showThumbnails,
  isSearchOpen,
  isNightMode,
  highlightsCount,
  onToggleThumbnails,
  onGoToPage,
  onZoomIn,
  onZoomOut,
  onFitWidth,
  onRotate,
  onChangeViewMode,
  onToggleSearch,
  onToggleNightMode,
}) => {
  return (
    <div className="pdf-toolbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
        <button
          type="button"
          onClick={onToggleThumbnails}
          className={`pdf-tool-btn${showThumbnails ? ' is-active' : ''}`}
          style={{ padding: '6px' }}
          title={showThumbnails ? 'Hide page thumbnails' : 'Show page thumbnails'}
        >
          <LayoutGrid size={15} />
        </button>

        <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileText size={15} color="var(--pdf-muted)" />
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--pdf-text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '260px',
            }}
            title={documentTitle}
          >
            {documentTitle || 'Document'}
          </span>
        </div>
      </div>

      <div className="pdf-capsule">
        <button
          type="button"
          onClick={() => onGoToPage(currentPage - 1)}
          disabled={currentPage <= 1}
          className="pdf-icon-btn"
          title="Previous page (Up arrow)"
        >
          <ChevronUp size={14} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600 }}>
          <input
            type="text"
            value={currentPage}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (!isNaN(val)) onGoToPage(val);
            }}
            style={{
              width: '32px',
              textAlign: 'center',
              padding: '2px 0',
              fontSize: '11px',
              fontWeight: 600,
              border: '1px solid var(--pdf-border)',
              borderRadius: '3px',
              backgroundColor: 'var(--pdf-surface)',
              color: 'var(--pdf-text)',
              outline: 'none',
            }}
          />
          <span style={{ color: 'var(--pdf-muted)' }}>/ {numPages}</span>
        </div>

        <button
          type="button"
          onClick={() => onGoToPage(currentPage + 1)}
          disabled={currentPage >= numPages}
          className="pdf-icon-btn"
          title="Next page (Down arrow)"
        >
          <ChevronDown size={14} />
        </button>

        <div style={{ width: '1px', height: '16px', backgroundColor: 'var(--pdf-border)', margin: '0 4px' }} />

        <button type="button" onClick={onZoomOut} disabled={scale <= 0.5} className="pdf-icon-btn" title="Zoom out (Ctrl+-)">
          <ZoomOut size={13} />
        </button>
        <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--pdf-text)', minWidth: '40px', textAlign: 'center' }}>
          {Math.round(scale * 100)}%
        </span>
        <button type="button" onClick={onZoomIn} disabled={scale >= 3.0} className="pdf-icon-btn" title="Zoom in">
          <ZoomIn size={13} />
        </button>
        <button
          type="button"
          onClick={onFitWidth}
          className="pdf-tool-btn"
          style={{ padding: '3px 7px', fontSize: '10px', borderRadius: '3px', marginLeft: '2px' }}
          title="Fit to width"
        >
          Fit
        </button>

        <div style={{ width: '1px', height: '16px', backgroundColor: 'var(--pdf-border)', margin: '0 4px' }} />

        <button type="button" onClick={onRotate} className="pdf-icon-btn" title="Rotate 90 degrees">
          <RotateCw size={13} />
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <SegmentedTabs
          className="seg-tabs seg-tabs--viewer"
          activeId={viewMode}
          onChange={onChangeViewMode}
          items={[
            { id: 'continuous', label: 'Scroll', title: 'Continuous vertical scroll (all pages)' },
            { id: 'single', label: 'Single', title: 'Single page view' },
          ]}
        />

        {highlightsCount > 0 && (
          <span
            style={{
              fontSize: '10px',
              fontWeight: 600,
              color: 'var(--pdf-muted)',
              backgroundColor: 'var(--pdf-surface-alt)',
              padding: '2px 6px',
              borderRadius: '3px',
              border: '1px solid var(--pdf-border-subtle)',
            }}
            title={`${highlightsCount} saved highlight${highlightsCount > 1 ? 's' : ''}`}
          >
            {highlightsCount} highlights
          </span>
        )}

        <button
          type="button"
          onClick={onToggleSearch}
          className={`pdf-tool-btn${isSearchOpen ? ' is-active' : ''}`}
          title="Find in document (Ctrl+F)"
        >
          <Search size={12} />
          <span>Find</span>
        </button>

        <button
          type="button"
          onClick={onToggleNightMode}
          className="pdf-tool-btn pdf-night-btn"
          title={isNightMode ? 'Switch to Light Mode' : 'Switch to Night Mode (Eye Care)'}
        >
          {isNightMode ? <Sun size={13} color="#FBBF24" /> : <Moon size={13} />}
        </button>
      </div>
    </div>
  );
};
