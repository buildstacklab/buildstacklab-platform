import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  Volume2,
  Copy,
  Check,
  X,
  Loader2,
  Lightbulb,
  Cpu,
  Search,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Bookmark,
} from 'lucide-react';
import api, { AiWordExplanationDto } from '../../services/api';

export interface SelectedTextPosition {
  x: number;
  y: number;
  rect?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

interface FloatingAiDefinitionCardProps {
  word: string;
  context?: string;
  documentTitle?: string;
  position: SelectedTextPosition | null;
  onClose: () => void;
  onHighlight?: (text: string) => void;
}

export const FloatingAiDefinitionCard: React.FC<FloatingAiDefinitionCardProps> = ({
  word,
  context,
  documentTitle,
  position,
  onClose,
  onHighlight,
}) => {
  const [currentWord, setCurrentWord] = useState<string>(word);
  const [explanation, setExplanation] = useState<AiWordExplanationDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [showDetailed, setShowDetailed] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>('');
  const [highlightSaved, setHighlightSaved] = useState<boolean>(false);

  // Position state with manual drag offset
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; initialX: number; initialY: number }>({
    mouseX: 0,
    mouseY: 0,
    initialX: 0,
    initialY: 0,
  });

  const cardRef = useRef<HTMLDivElement>(null);

  // Fetch explanation whenever word changes
  const fetchDefinition = useCallback(
    async (wordToFetch: string, contextSentence?: string) => {
      const clean = wordToFetch.replace(/^[^\w]+|[^\w]+$/g, '').trim();
      if (!clean || clean.length < 2) return;

      setCurrentWord(clean);
      setIsLoading(true);
      setError(null);
      setExplanation(null);
      setShowDetailed(false);
      setHighlightSaved(false);

      try {
        const res = await api.defineWord({
          word: clean,
          context: contextSentence || context || '',
          documentTitle: documentTitle || '',
        });

        if (res && res.word) {
          setExplanation(res);
        } else {
          setError(`Unable to generate definition for "${clean}". Please try again.`);
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to reach AI definition service.');
      } finally {
        setIsLoading(false);
      }
    },
    [context, documentTitle]
  );

  useEffect(() => {
    if (word && word.trim().length >= 2) {
      fetchDefinition(word, context);
      setDragOffset({ x: 0, y: 0 });
    }
  }, [word, context, fetchDefinition]);

  // Handle Escape key to dismiss
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Dragging support on card header
  const handleMouseDown = (e: React.MouseEvent) => {
    // Only allow dragging from header element, not buttons or inputs
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;

    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      initialX: dragOffset.x,
      initialY: dragOffset.y,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      setDragOffset({
        x: dragStartRef.current.initialX + deltaX,
        y: dragStartRef.current.initialY + deltaY,
      });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Audio pronunciation via SpeechSynthesis
  const handleSpeak = () => {
    if (!currentWord || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentWord);
      utterance.lang = 'en-US';
      utterance.rate = 0.9;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  };

  // Copy definition text
  const handleCopy = async () => {
    if (!explanation) return;
    try {
      const textToCopy = `${explanation.word}: ${explanation.shortDefinition}${
        explanation.detailedExplanation ? `\n\n${explanation.detailedExplanation}` : ''
      }`;
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  // Trigger highlight in PDF
  const handleTriggerHighlight = () => {
    if (onHighlight) {
      onHighlight(currentWord);
      setHighlightSaved(true);
      setTimeout(() => setHighlightSaved(false), 2000);
    }
  };

  // In-card search lookup
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim().length >= 2) {
      fetchDefinition(searchInput.trim());
      setSearchInput('');
    }
  };

  // Calculate smart anchor coordinates beside selected text
  const getCoordinates = () => {
    const cardWidth = 330;
    const cardEstHeight = 330;
    const padding = 16;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let baseX = viewportW / 2 - cardWidth / 2;
    let baseY = viewportH / 2 - cardEstHeight / 2;

    if (position?.rect && position.rect.width > 0 && position.rect.top > 0) {
      const rect = position.rect;
      // Preferred: directly to the right of selected word
      let targetX = rect.right + 12;
      let targetY = rect.top - 6;

      // If overflows right edge, try to the left
      if (targetX + cardWidth > viewportW - padding) {
        if (rect.left - cardWidth - 12 > padding) {
          targetX = rect.left - cardWidth - 12;
        } else {
          // If neither side has enough room, place directly below or above the selected text
          targetX = Math.max(padding, Math.min(viewportW - cardWidth - padding, rect.left));
          if (rect.bottom + cardEstHeight + 12 < viewportH - padding) {
            targetY = rect.bottom + 8;
          } else {
            targetY = Math.max(padding, rect.top - cardEstHeight - 8);
          }
        }
      }

      baseX = targetX;
      baseY = targetY;
    } else if (position?.x && position?.y) {
      baseX = position.x + 12;
      baseY = position.y - 6;
    }

    // Clamp inside viewport
    const clampedX = Math.max(padding, Math.min(viewportW - cardWidth - padding, baseX + dragOffset.x));
    const clampedY = Math.max(padding, Math.min(viewportH - cardEstHeight - padding, baseY + dragOffset.y));

    return { left: clampedX, top: clampedY };
  };

  const coords = getCoordinates();

  return (
    <div
      ref={cardRef}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        width: '330px',
        maxHeight: '420px',
        zIndex: 100000,
        backgroundColor: '#121215',
        color: '#F4F4F5',
        borderRadius: '10px',
        border: '1px solid #27272A',
        boxShadow: '0 20px 45px -8px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backdropFilter: 'blur(16px)',
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        userSelect: isDragging ? 'none' : 'auto',
        animation: 'fadeIn 0.15s ease',
      }}
    >
      {/* 1. CARD DRAGGABLE HEADER */}
      <div
        onMouseDown={handleMouseDown}
        style={{
          padding: '10px 14px',
          backgroundColor: '#18181D',
          borderBottom: '1px solid #27272A',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: isDragging ? 'grabbing' : 'grab',
          flexShrink: 0,
        }}
        title="Drag card to reposition anywhere on screen"
      >
        {/* Left: Sparkle Icon + Word Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: '20px',
              height: '20px',
              borderRadius: '4px',
              backgroundColor: '#27272A',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Sparkles size={12} color="#FBBF24" />
          </div>
          <span
            style={{
              fontSize: '13px',
              fontWeight: 700,
              color: '#FFFFFF',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              letterSpacing: '-0.01em',
            }}
          >
            {currentWord}
          </span>
          {explanation?.partOfSpeech && (
            <span
              style={{
                fontSize: '10px',
                color: '#38BDF8',
                backgroundColor: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                padding: '1px 5px',
                borderRadius: '3px',
                fontWeight: 600,
                textTransform: 'lowercase',
                flexShrink: 0,
              }}
            >
              {explanation.partOfSpeech}
            </span>
          )}
        </div>

        {/* Right: Actions (Speaker, Copy, Highlight, Close) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0, marginLeft: '6px' }}>
          <button
            type="button"
            onClick={handleSpeak}
            style={{
              background: 'none',
              border: 'none',
              color: isSpeaking ? '#FBBF24' : '#A1A1AA',
              padding: '4px',
              cursor: 'pointer',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.12s',
            }}
            title="Pronounce word"
            onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
            onMouseLeave={(e) => (e.currentTarget.style.color = isSpeaking ? '#FBBF24' : '#A1A1AA')}
          >
            <Volume2 size={13} />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!explanation}
            style={{
              background: 'none',
              border: 'none',
              color: copied ? '#10B981' : '#A1A1AA',
              padding: '4px',
              cursor: explanation ? 'pointer' : 'default',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.12s',
            }}
            title="Copy definition"
            onMouseEnter={(e) => {
              if (explanation) e.currentTarget.style.color = '#FFFFFF';
            }}
            onMouseLeave={(e) => {
              if (!copied) e.currentTarget.style.color = '#A1A1AA';
            }}
          >
            {copied ? <Check size={13} color="#10B981" /> : <Copy size={13} />}
          </button>

          {onHighlight && (
            <button
              type="button"
              onClick={handleTriggerHighlight}
              style={{
                background: 'none',
                border: 'none',
                color: highlightSaved ? '#FBBF24' : '#A1A1AA',
                padding: '4px',
                cursor: 'pointer',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.12s',
              }}
              title={highlightSaved ? 'Highlighted in PDF!' : 'Highlight this word in PDF'}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#FBBF24')}
              onMouseLeave={(e) => (e.currentTarget.style.color = highlightSaved ? '#FBBF24' : '#A1A1AA')}
            >
              <Bookmark size={13} fill={highlightSaved ? '#FBBF24' : 'none'} />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#A1A1AA',
              padding: '4px',
              cursor: 'pointer',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginLeft: '2px',
            }}
            title="Close card (Esc)"
            onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#A1A1AA')}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* 2. CARD CONTENT AREA (Scrollable) */}
      <div
        style={{
          padding: '12px 14px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          maxHeight: '320px',
        }}
      >
        {isLoading ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px 10px',
              gap: '10px',
            }}
          >
            <Loader2 size={20} className="animate-spin" color="#FBBF24" />
            <span style={{ fontSize: '11px', color: '#A1A1AA', fontWeight: 500 }}>
              Generating concise meaning for <strong style={{ color: '#FFFFFF' }}>"{currentWord}"</strong>...
            </span>
          </div>
        ) : error ? (
          <div
            style={{
              padding: '12px',
              borderRadius: '6px',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              fontSize: '11.5px',
              color: '#F87171',
              lineHeight: 1.5,
            }}
          >
            {error}
            <button
              type="button"
              onClick={() => fetchDefinition(currentWord)}
              style={{
                marginTop: '6px',
                display: 'block',
                background: 'none',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '11px',
                fontWeight: 600,
                textDecoration: 'underline',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              Retry Definition
            </button>
          </div>
        ) : explanation ? (
          <>
            {/* Short Definition (Plain English, High Contrast) */}
            <div
              style={{
                fontSize: '12.5px',
                lineHeight: '1.55',
                color: '#F4F4F5',
                fontWeight: 500,
              }}
            >
              {explanation.shortDefinition}
            </div>

            {/* Intuition / Engineering Context (Lightbulb Callout) */}
            {explanation.engineeringContext && (
              <div
                style={{
                  backgroundColor: '#18181D',
                  border: '1px solid #27272A',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  display: 'flex',
                  gap: '8px',
                  alignItems: 'flex-start',
                }}
              >
                <div style={{ marginTop: '2px', flexShrink: 0 }}>
                  <Lightbulb size={12} color="#FBBF24" />
                </div>
                <div
                  style={{
                    fontSize: '11.5px',
                    color: '#D4D4D8',
                    lineHeight: '1.5',
                  }}
                >
                  <strong style={{ color: '#FBBF24', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                    Systems Intuition:
                  </strong>
                  {explanation.engineeringContext}
                </div>
              </div>
            )}

            {/* Code / Practical Example Snippet */}
            {explanation.example && (
              <div
                style={{
                  backgroundColor: '#09090B',
                  border: '1px solid #27272A',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '11px',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  color: '#A1A1AA',
                  lineHeight: '1.45',
                  overflowX: 'auto',
                }}
              >
                <span style={{ color: '#71717A', display: 'block', marginBottom: '3px', fontWeight: 600 }}>
                  Example:
                </span>
                <span style={{ color: '#E4E4E7' }}>{explanation.example}</span>
              </div>
            )}

            {/* Expandable Detailed Explanation */}
            {explanation.detailedExplanation && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowDetailed(!showDetailed)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94A3B8',
                    padding: '2px 0',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                >
                  <span>{showDetailed ? 'Hide deep dive' : 'Deep dive explanation'}</span>
                  {showDetailed ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                </button>

                {showDetailed && (
                  <div
                    style={{
                      marginTop: '6px',
                      padding: '8px 10px',
                      backgroundColor: '#18181D',
                      border: '1px solid #27272A',
                      borderRadius: '6px',
                      fontSize: '11.5px',
                      color: '#D4D4D8',
                      lineHeight: '1.55',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {explanation.detailedExplanation}
                  </div>
                )}
              </div>
            )}

            {/* Clickable Related Terms Chips */}
            {explanation.relatedTerms && explanation.relatedTerms.length > 0 && (
              <div style={{ marginTop: '2px' }}>
                <span style={{ fontSize: '10px', color: '#71717A', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
                  Related Concepts:
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {explanation.relatedTerms.map((term, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => fetchDefinition(term)}
                      style={{
                        backgroundColor: '#18181D',
                        border: '1px solid #27272A',
                        borderRadius: '4px',
                        padding: '2px 7px',
                        fontSize: '10.5px',
                        color: '#D4D4D8',
                        cursor: 'pointer',
                        transition: 'all 0.12s',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = '#27272A';
                        e.currentTarget.style.color = '#FFFFFF';
                        e.currentTarget.style.borderColor = '#3F3F46';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = '#18181D';
                        e.currentTarget.style.color = '#D4D4D8';
                        e.currentTarget.style.borderColor = '#27272A';
                      }}
                      title={`Look up "${term}"`}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* 3. CARD FOOTER: QUICK IN-CARD SEARCH */}
      <form
        onSubmit={handleSearchSubmit}
        style={{
          padding: '8px 12px',
          backgroundColor: '#141418',
          borderTop: '1px solid #222226',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          flexShrink: 0,
        }}
      >
        <Search size={12} color="#71717A" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Look up another term..."
          style={{
            flex: 1,
            backgroundColor: 'transparent',
            border: 'none',
            color: '#F4F4F5',
            fontSize: '11px',
            outline: 'none',
            fontFamily: 'inherit',
          }}
        />
        {searchInput.trim() && (
          <button
            type="submit"
            style={{
              backgroundColor: '#27272A',
              border: '1px solid #3F3F46',
              borderRadius: '3px',
              padding: '2px 6px',
              fontSize: '10px',
              fontWeight: 600,
              color: '#FFFFFF',
              cursor: 'pointer',
            }}
          >
            Define
          </button>
        )}
      </form>
    </div>
  );
};

export default FloatingAiDefinitionCard;
