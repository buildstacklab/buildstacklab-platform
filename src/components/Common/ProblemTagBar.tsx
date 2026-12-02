import React, { useState, useRef, useEffect } from 'react';
import { Bookmark, Plus, Tag, X, Check, Trash2 } from 'lucide-react';
import { SYSTEM_TAGS, formatTagLabel, isSystemTag, normalizeTagInput } from '../../hooks/useProblemTags';

interface ProblemTagBarProps {
  appliedTags: string[];
  availableTags: string[];
  systemTags?: readonly string[];
  onToggleTag: (tag: string) => void;
  onAddTag: (tag: string) => void;
  onDeleteTagGlobally?: (tag: string) => void;
}

/**
 * Interactive tag bar allowing 1-click Revisit toggle, active tag pills,
 * quick preset selection, and creating unlimited custom user tags.
 */
export const ProblemTagBar: React.FC<ProblemTagBarProps> = ({
  appliedTags,
  availableTags,
  systemTags = SYSTEM_TAGS,
  onToggleTag,
  onAddTag,
  onDeleteTagGlobally,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isRevisit = appliedTags.some((t) => t.toUpperCase() === 'REVISIT');
  const otherAppliedTags = appliedTags.filter((t) => t.toUpperCase() !== 'REVISIT');

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const handleSubmitCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeTagInput(newTagInput, systemTags);
    if (!cleaned) return;
    onAddTag(cleaned);
    setNewTagInput('');
  };

  const systemPresets = availableTags.filter((t) => isSystemTag(t, systemTags));
  const customTags = availableTags.filter((t) => !isSystemTag(t, systemTags));

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}
    >
      {/* 1-click Revisit quick toggle */}
      <button
        type="button"
        onClick={() => onToggleTag('REVISIT')}
        title={isRevisit ? 'Tagged for Revisit (click to remove)' : 'Tag for Revisit'}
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
        <span>{isRevisit ? 'Revisit Tagged' : 'Revisit'}</span>
      </button>

      {/* Active non-Revisit tags with quick remove button */}
      {otherAppliedTags.map((tag) => (
        <span
          key={tag}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            backgroundColor: isSystemTag(tag, systemTags) ? '#EFF6FF' : '#F3F4F6',
            color: isSystemTag(tag, systemTags) ? '#1D4ED8' : '#191919',
            border: isSystemTag(tag, systemTags) ? '1px solid #BFDBFE' : '1px solid #D6D3D1',
            borderRadius: '4px',
            padding: '2px 7px',
            fontSize: '11px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          <span>{formatTagLabel(tag)}</span>
          <button
            type="button"
            onClick={() => onToggleTag(tag)}
            title={`Remove "${formatTagLabel(tag)}" tag`}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              color: 'inherit',
              display: 'inline-flex',
              alignItems: 'center',
              opacity: 0.75,
            }}
          >
            <X size={11} />
          </button>
        </span>
      ))}

      {/* + Add / Manage Tags Popover Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title="Add system or custom tags"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          backgroundColor: isOpen ? '#000000' : '#FFFFFF',
          color: isOpen ? '#FFFFFF' : '#191919',
          border: isOpen ? '1px solid #000000' : '1px solid #E3E1DE',
          borderRadius: '4px',
          padding: '3px 8px',
          fontSize: '11px',
          fontWeight: 600,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <Tag size={11} />
        <span>+ Tag</span>
      </button>

      {/* Dropdown Tag Picker & Custom Creator */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            width: '280px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #D6D3D1',
            borderRadius: '10px',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.14)',
            padding: '12px',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {/* Custom Tag Input */}
          <form onSubmit={handleSubmitCustomTag} style={{ display: 'flex', gap: '6px' }}>
            <input
              ref={inputRef}
              type="text"
              maxLength={32}
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              placeholder="New tag (e.g. Google, Review)..."
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: '12px',
                padding: '6px 9px',
                borderRadius: '6px',
                border: '1px solid #D6D3D1',
                outline: 'none',
                color: '#191919',
                backgroundColor: '#F7F6F5',
              }}
            />
            <button
              type="submit"
              disabled={!normalizeTagInput(newTagInput, systemTags)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
                padding: '6px 10px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: normalizeTagInput(newTagInput, systemTags) ? '#000000' : '#E3E1DE',
                color: normalizeTagInput(newTagInput, systemTags) ? '#FFFFFF' : '#8A8784',
                fontSize: '11px',
                fontWeight: 600,
                cursor: normalizeTagInput(newTagInput, systemTags) ? 'pointer' : 'not-allowed',
              }}
            >
              <Plus size={12} />
              <span>Add</span>
            </button>
          </form>

          {/* System Preset Tags */}
          <div>
            <div style={{ fontSize: '10px', fontWeight: 700, color: '#8A8784', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
              System Tags
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
              {systemPresets.map((tag) => {
                const active = appliedTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onToggleTag(tag)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: active ? '1px solid #000000' : '1px solid #E3E1DE',
                      backgroundColor: active ? '#191919' : '#F7F6F5',
                      color: active ? '#FFFFFF' : '#191919',
                    }}
                  >
                    {active && <Check size={11} />}
                    <span>{formatTagLabel(tag)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* User Custom Tags */}
          {customTags.length > 0 && (
            <div>
              <div style={{ fontSize: '10px', fontWeight: 700, color: '#8A8784', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                Your Custom Tags
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '140px', overflowY: 'auto' }}>
                {customTags.map((tag) => {
                  const active = appliedTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                  return (
                    <div
                      key={tag}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        padding: '4px 7px',
                        borderRadius: '6px',
                        backgroundColor: active ? '#F0FDF4' : '#FAFAF9',
                        border: active ? '1px solid #BBF7D0' : '1px solid #ECEAE7',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleTag(tag)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontSize: '12px',
                          fontWeight: 600,
                          color: active ? '#15803D' : '#191919',
                        }}
                      >
                        <Check size={12} color={active ? '#15803D' : '#D6D3D1'} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tag}
                        </span>
                      </button>
                      {onDeleteTagGlobally && (
                        <button
                          type="button"
                          onClick={() => onDeleteTagGlobally(tag)}
                          title={`Delete custom tag "${tag}" from all items`}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: '2px',
                            cursor: 'pointer',
                            color: '#A8A29E',
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ProblemTagBar;
