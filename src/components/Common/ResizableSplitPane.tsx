import React, { useState, useEffect, useRef, useCallback } from 'react';

interface ResizableSplitPaneProps {
  direction: 'horizontal' | 'vertical';
  defaultRatio?: number;
  minRatio?: number;
  maxRatio?: number;
  storageKey?: string;
  firstPane: React.ReactNode;
  secondPane: React.ReactNode;
  showSecond?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ResizableSplitPane: React.FC<ResizableSplitPaneProps> = ({
  direction,
  defaultRatio = 46,
  minRatio = 25,
  maxRatio = 75,
  storageKey,
  firstPane,
  secondPane,
  showSecond = true,
  className = '',
  style,
}) => {
  const [ratio, setRatio] = useState<number>(() => {
    if (!storageKey) return defaultRatio;
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return saved >= minRatio && saved <= maxRatio ? saved : defaultRatio;
    } catch {
      return defaultRatio;
    }
  });
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = direction === 'horizontal' ? rect.width : rect.height;
      if (total <= 0) return;
      const offset = direction === 'horizontal' ? e.clientX - rect.left : e.clientY - rect.top;
      const next = Math.max(minRatio, Math.min(maxRatio, Math.round((offset / total) * 1000) / 10));
      setRatio(next);
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, String(next));
        } catch {}
      }
    };

    const handleUp = () => setIsDragging(false);

    document.body.style.cursor = direction === 'horizontal' ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDragging, direction, minRatio, maxRatio, storageKey]);

  const handleReset = useCallback(() => {
    setRatio(defaultRatio);
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {}
    }
  }, [defaultRatio, storageKey]);

  return (
    <div
      ref={containerRef}
      className={`track-split-pane track-split-pane--${direction}${isDragging ? ' is-dragging' : ''} ${className}`.trim()}
      style={style}
    >
      <div
        className="track-split-first"
        style={{
          flex: showSecond ? `0 0 ${ratio}%` : '1 1 0',
          minWidth: 0,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {firstPane}
      </div>
      {showSecond && (
        <>
          <div
            role="separator"
            aria-orientation={direction === 'horizontal' ? 'vertical' : 'horizontal'}
            title="Drag to resize (double-click to reset)"
            onMouseDown={() => setIsDragging(true)}
            onDoubleClick={handleReset}
            className={`track-split-handle track-split-handle--${direction}${isDragging ? ' is-dragging' : ''}`}
          />
          <div
            className="track-split-second"
            style={{ flex: '1 1 0', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            {secondPane}
          </div>
        </>
      )}
    </div>
  );
};

export default ResizableSplitPane;
