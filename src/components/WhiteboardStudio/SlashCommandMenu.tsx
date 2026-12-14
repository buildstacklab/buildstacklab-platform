import React, { useEffect, useRef } from 'react';

export type SlashCommandId =
  | 'ai-whiteboard'
  | 'draw'
  | 'save'
  | 'export'
  | 'delete'
  | 'export-study-pdf'
  | 'export-scenes-pdf'
  | 'export-png-current'
  | 'export-jpg-current'
  | 'export-png-all'
  | 'export-jpg-all'
  | 'export-mp4'
  | 'export-webm';

export interface SlashCommandItem {
  id: SlashCommandId;
  command: string;
  label: string;
  description: string;
  icon: React.ReactNode;
  disabled?: boolean;
}

interface SlashCommandMenuProps {
  title?: string;
  onBack?: () => void;
  commands: SlashCommandItem[];
  activeIndex: number;
  placement: 'up' | 'down';
  onSelect: (item: SlashCommandItem) => void;
  onHoverIndex: (index: number) => void;
}

/**
 * Notion-style floating slash command palette for the AI Whiteboard composer.
 */
export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  title = 'Commands',
  onBack,
  commands,
  activeIndex,
  placement,
  onSelect,
  onHoverIndex,
}) => {
  const activeOptionRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeOptionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, commands.length]);

  if (commands.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label={title}
      style={{
        position: 'absolute',
        left: 0,
        ...(placement === 'up' ? { bottom: 'calc(100% + 8px)' } : { top: 'calc(100% + 8px)' }),
        width: 'min(360px, 100%)',
        background: '#FFFFFF',
        border: '1px solid rgba(55, 53, 47, 0.14)',
        borderRadius: '12px',
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.05)',
        zIndex: 60,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px 5px',
          borderBottom: '1px solid rgba(55, 53, 47, 0.06)',
        }}
      >
        <span
          style={{
            fontSize: '10.5px',
            fontWeight: 700,
            color: '#8A8784',
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </span>
        {onBack && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onBack();
            }}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#5C5A55',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            ← Back
          </button>
        )}
      </div>

      <div
        style={{
          maxHeight: '264px',
          overflowY: 'auto',
          padding: '6px',
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
        }}
      >
        {commands.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={item.id}
              ref={isActive ? activeOptionRef : undefined}
              type="button"
              role="option"
              aria-selected={isActive}
              disabled={item.disabled}
              onMouseEnter={() => onHoverIndex(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                if (!item.disabled) onSelect(item);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                textAlign: 'left',
                padding: '8px 9px',
                borderRadius: '8px',
                border: 'none',
                background: isActive && !item.disabled ? '#F3F2EF' : 'transparent',
                opacity: item.disabled ? 0.45 : 1,
                cursor: item.disabled ? 'not-allowed' : 'pointer',
                transition: 'background 0.1s ease',
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '7px',
                  background: '#FFFFFF',
                  border: '1px solid rgba(55, 53, 47, 0.11)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {item.icon}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#191919', fontFamily: 'monospace' }}>
                    {item.command}
                  </span>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#5C5A55' }}>{item.label}</span>
                </div>
                <div
                  style={{
                    fontSize: '11px',
                    color: '#8A8784',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.description}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div
        style={{
          padding: '6px 12px',
          borderTop: '1px solid rgba(55, 53, 47, 0.06)',
          background: '#FBFBF9',
          fontSize: '10.5px',
          color: '#8A8784',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>↑↓ Navigate · ↵ Select</span>
        <span>Esc {onBack ? 'Back' : 'Close'}</span>
      </div>
    </div>
  );
};

export default SlashCommandMenu;
