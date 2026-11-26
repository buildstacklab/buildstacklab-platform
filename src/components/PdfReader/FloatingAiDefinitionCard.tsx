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
    const cardWidth = 380;
    const cardEstHeight = 420;
    const padding = 16;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let baseX = viewportW / 2 - cardWidth / 2;
    let baseY = viewportH / 2 - cardEstHeight / 2;

    if (position?.rect && position.rect.width > 0 && position.rect.top > 0) {
      const rect = position.rect;
      // Preferred: directly to the right of selected word
      let targetX = rect.right + 14;
      let targetY = rect.top - 10;

      // If overflows right edge, try to the left
      if (targetX + cardWidth > viewportW - padding) {
        if (rect.left - cardWidth - 14 > padding) {
          targetX = rect.left - cardWidth - 14;
        } else {
          // If neither side has enough room, place directly below or above the selected text
          targetX = Math.max(padding, Math.min(viewportW - cardWidth - padding, rect.left));
          if (rect.bottom + cardEstHeight + 14 < viewportH - padding) {
            targetY = rect.bottom + 10;
          } else {
            targetY = Math.max(padding, rect.top - cardEstHeight - 10);
          }
        }
      }

      baseX = targetX;
      baseY = targetY;
    } else if (position?.x && position?.y) {
      baseX = position.x + 14;
      baseY = position.y - 10;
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
        width: '380px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '520px',
        zIndex: 100000,
        backgroundColor: '#121215',
        color: '#F4F4F5',
        borderRadius: '12px',
        border: '1px solid #27272A',
        boxShadow: '0 25px 50px -10px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backdropFilter: 'blur(20px)',
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        userSelect: isDragging ? 'none' : 'auto',
        animation: 'fadeIn 0.15s ease',
      }}
    >
      {/* 1. CARD DRAGGABLE HEADER */}
      <div
        onMouseDown={handleMouseDown}
        style={{
          padding: '12px 14px',
          backgroundColor: '#18181D',
          borderBottom: '1px solid #27272A',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          cursor: isDragging ? 'grabbing' : 'grab',
          flexShrink: 0,
          gap: '10px',
        }}
        title="Click and drag anywhere on this header to reposition the card"
      >
        {/* Left: Sparkle Icon + Word Title + POS Tag */}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, gap: '3px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
            <div
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '5px',
                backgroundColor: '#27272A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Sparkles size={13} color="#FBBF24" />
            </div>
            <span
              style={{
                fontSize: '14px',
                fontWeight: 700,
                color: '#FFFFFF',
                wordBreak: 'break-word',
                letterSpacing: '-0.01em',
                lineHeight: 1.3,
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
                  padding: '1px 6px',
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
        </div>

        {/* Right: Actions (Speaker, Copy, Highlight, Close) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0, marginTop: '2px' }}>
          <button
            type="button"
            onClick={handleSpeak}
            style={{
              background: 'none',
              border: 'none',
              color: isSpeaking ? '#FBBF24' : '#A1A1AA',
              padding: '5px',
              cursor: 'pointer',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.12s',
            }}
            title="Pronounce word (Speech)"
            onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
            onMouseLeave={(e) => (e.currentTarget.style.color = isSpeaking ? '#FBBF24' : '#A1A1AA')}
          >
            <Volume2 size={14} />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!explanation}
            style={{
              background: 'none',
              border: 'none',
              color: copied ? '#10B981' : '#A1A1AA',
              padding: '5px',
              cursor: explanation ? 'pointer' : 'default',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.12s',
            }}
            title="Copy definition to clipboard"
            onMouseEnter={(e) => {
              if (explanation) e.currentTarget.style.color = '#FFFFFF';
            }}
            onMouseLeave={(e) => {
              if (!copied) e.currentTarget.style.color = '#A1A1AA';
            }}
          >
            {copied ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
          </button>

          {onHighlight && (
            <button
              type="button"
              onClick={handleTriggerHighlight}
              style={{
                background: 'none',
                border: 'none',
                color: highlightSaved ? '#FBBF24' : '#A1A1AA',
                padding: '5px',
                cursor: 'pointer',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.12s',
              }}
              title={highlightSaved ? 'Saved to PDF Highlights!' : 'Highlight this word in PDF'}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#FBBF24')}
              onMouseLeave={(e) => (e.currentTarget.style.color = highlightSaved ? '#FBBF24' : '#A1A1AA')}
            >
              <Bookmark size={14} fill={highlightSaved ? '#FBBF24' : 'none'} />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#A1A1AA',
              padding: '5px',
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
            <X size={15} />
          </button>
        </div>
      </div>

      {/* 2. CARD CONTENT AREA (Scrollable, Clean fitting) */}
      <div
        style={{
          padding: '14px 16px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          maxHeight: '390px',
          wordBreak: 'break-word',
          scrollbarWidth: 'thin',
          scrollbarColor: '#3F3F46 transparent',
        }}
      >
        {isLoading ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '30px 10px',
              gap: '12px',
            }}
          >
            <Loader2 size={22} className="animate-spin" color="#FBBF24" />
            <span style={{ fontSize: '12px', color: '#A1A1AA', fontWeight: 500, textAlign: 'center' }}>
              Defining <strong style={{ color: '#FFFFFF' }}>"{currentWord}"</strong> in context...
            </span>
          </div>
        ) : error ? (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '8px',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              fontSize: '12px',
              color: '#F87171',
              lineHeight: 1.5,
            }}
          >
            {error}
            <button
              type="button"
              onClick={() => fetchDefinition(currentWord)}
              style={{
                marginTop: '8px',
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
                fontSize: '13px',
                lineHeight: '1.6',
                color: '#F4F4F5',
                fontWeight: 500,
                letterSpacing: '-0.01em',
              }}
            >
              {explanation.shortDefinition}
            </div>

            {/* Intuition / Engineering Context (Warm Amber Box) */}
            {explanation.engineeringContext && (
              <div
                style={{
                  backgroundColor: 'rgba(251, 191, 36, 0.08)',
                  border: '1px solid rgba(251, 191, 36, 0.22)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  display: 'flex',
                  gap: '9px',
                  alignItems: 'flex-start',
                }}
              >
                <div style={{ marginTop: '2px', flexShrink: 0 }}>
                  <Lightbulb size={14} color="#FBBF24" />
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: '#E4D8B8',
                    lineHeight: '1.55',
                  }}
                >
                  <strong style={{ color: '#FBBF24', fontWeight: 600, display: 'block', marginBottom: '3px' }}>
                    Systems Intuition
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
                  borderRadius: '8px',
                  padding: '10px 12px',
                  fontSize: '11.5px',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  color: '#CBD5E1',
                  lineHeight: '1.5',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                }}
              >
                <span style={{ color: '#71717A', display: 'block', marginBottom: '4px', fontWeight: 600 }}>
                  Example / Usage:
                </span>
                <span style={{ color: '#E2E8F0' }}>{explanation.example}</span>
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
                    padding: '3px 0',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    transition: 'color 0.12s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = '#FFFFFF')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                >
                  <span>{showDetailed ? 'Hide deep dive breakdown' : 'Deep dive breakdown'}</span>
                  {showDetailed ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>

                {showDetailed && (
                  <div
                    style={{
                      marginTop: '6px',
                      padding: '10px 12px',
                      backgroundColor: '#18181D',
                      border: '1px solid #27272A',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#D4D4D8',
                      lineHeight: '1.6',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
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
                <span style={{ fontSize: '10.5px', color: '#71717A', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                  Related Concepts:
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {explanation.relatedTerms.map((term, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => fetchDefinition(term)}
                      style={{
                        backgroundColor: '#18181D',
                        border: '1px solid #27272A',
                        borderRadius: '5px',
                        padding: '3px 8px',
                        fontSize: '11px',
                        color: '#D4D4D8',
                        cursor: 'pointer',
                        transition: 'all 0.12s',
                        wordBreak: 'break-word',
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
          padding: '9px 14px',
          backgroundColor: '#141418',
          borderTop: '1px solid #222226',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexShrink: 0,
        }}
      >
        <Search size={13} color="#71717A" />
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
            fontSize: '11.5px',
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
              borderRadius: '4px',
              padding: '3px 8px',
              fontSize: '10.5px',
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
