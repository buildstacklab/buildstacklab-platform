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
  MessageSquare,
  Send,
  BookOpen,
  RotateCcw,
  Brain,
} from 'lucide-react';
import api, { AiWordExplanationDto, ChatMessageDto } from '../../services/api';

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
  onOpenMindsEye?: (content: string, context?: string) => void;
}

export const FloatingAiDefinitionCard: React.FC<FloatingAiDefinitionCardProps> = ({
  word,
  context,
  documentTitle,
  position,
  onClose,
  onHighlight,
  onOpenMindsEye,
}) => {
  const [currentWord, setCurrentWord] = useState<string>(word);
  const [cardMode, setCardMode] = useState<'definition' | 'chat'>('definition');
  const [explanation, setExplanation] = useState<AiWordExplanationDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [showDetailed, setShowDetailed] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>('');
  const [highlightSaved, setHighlightSaved] = useState<boolean>(false);

  // Chat / Doubts state
  const [chatMessages, setChatMessages] = useState<ChatMessageDto[]>([]);
  const [chatInput, setChatInput] = useState<string>('');
  const [isAskingDoubt, setIsAskingDoubt] = useState<boolean>(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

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

  // Preset quick doubts based on the term
  const presetDoubts = [
    `Explain "${currentWord}" in simple terms`,
    `How does it work internally?`,
    `What are the key trade-offs?`,
    `Give a concrete code example`,
  ];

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
      setCardMode('definition');
      setChatMessages([]);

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

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (cardMode === 'chat' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [cardMode, chatMessages, isAskingDoubt]);

  // Dragging support on card header
  const handleMouseDown = (e: React.MouseEvent) => {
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

  // Send doubt / question to AI
  const handleSendDoubt = async (questionText?: string) => {
    const q = (questionText || chatInput).trim();
    if (!q || isAskingDoubt) return;

    setChatInput('');
    setCardMode('chat');

    const userMsg: ChatMessageDto = { role: 'user', content: q };
    const updatedHistory = [...chatMessages, userMsg];
    setChatMessages(updatedHistory);
    setIsAskingDoubt(true);

    try {
      const res = await api.askDoubt({
        word: currentWord,
        context,
        documentTitle,
        question: q,
        history: chatMessages,
      });

      if (res && res.reply) {
        setChatMessages([...updatedHistory, { role: 'assistant', content: res.reply }]);
      } else {
        setChatMessages([
          ...updatedHistory,
          {
            role: 'assistant',
            content: 'Sorry, I was unable to resolve this doubt right now. Please try asking again.',
          },
        ]);
      }
    } catch {
      setChatMessages([
        ...updatedHistory,
        {
          role: 'assistant',
          content: 'Unable to communicate with AI service. Please retry in a moment.',
        },
      ]);
    } finally {
      setIsAskingDoubt(false);
    }
  };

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
    const cardWidth = 390;
    const cardEstHeight = 440;
    const padding = 16;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let baseX = viewportW / 2 - cardWidth / 2;
    let baseY = viewportH / 2 - cardEstHeight / 2;

    if (position?.rect && position.rect.width > 0 && position.rect.top > 0) {
      const rect = position.rect;
      let targetX = rect.right + 14;
      let targetY = rect.top - 10;

      if (targetX + cardWidth > viewportW - padding) {
        if (rect.left - cardWidth - 14 > padding) {
          targetX = rect.left - cardWidth - 14;
        } else {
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
        width: '390px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '540px',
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

          {onOpenMindsEye && (
            <button
              type="button"
              onClick={() => {
                onOpenMindsEye(currentWord, context);
                onClose();
              }}
              style={{
                background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(99, 102, 241, 0.2))',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#38BDF8',
                padding: '4px 8px',
                cursor: 'pointer',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '11px',
                fontWeight: 600,
                transition: 'all 0.12s',
              }}
              title="Visualize and simulate this concept with Mind's Eye"
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(56, 189, 248, 0.35)')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(56, 189, 248, 0.2)')}
            >
              <Brain size={12} color="#38BDF8" />
              <span>Simulate</span>
            </button>
          )}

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

      {/* 2. MODE SELECTOR BAR (Definition vs Chat / Doubts) */}
      <div
        style={{
          display: 'flex',
          backgroundColor: '#16161A',
          borderBottom: '1px solid #27272A',
          padding: '4px 10px',
          gap: '6px',
        }}
      >
        <button
          type="button"
          onClick={() => setCardMode('definition')}
          style={{
            flex: 1,
            padding: '5px 8px',
            fontSize: '11.5px',
            fontWeight: 600,
            borderRadius: '5px',
            border: 'none',
            backgroundColor: cardMode === 'definition' ? '#27272A' : 'transparent',
            color: cardMode === 'definition' ? '#FFFFFF' : '#94A3B8',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            transition: 'all 0.12s ease',
          }}
        >
          <BookOpen size={12} />
          <span>Definition</span>
        </button>

        <button
          type="button"
          onClick={() => setCardMode('chat')}
          style={{
            flex: 1,
            padding: '5px 8px',
            fontSize: '11.5px',
            fontWeight: 600,
            borderRadius: '5px',
            border: 'none',
            backgroundColor: cardMode === 'chat' ? '#27272A' : 'transparent',
            color: cardMode === 'chat' ? '#FBBF24' : '#94A3B8',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            transition: 'all 0.12s ease',
          }}
        >
          <MessageSquare size={12} color={cardMode === 'chat' ? '#FBBF24' : '#94A3B8'} />
          <span>Ask Doubts</span>
          {chatMessages.length > 0 && (
            <span
              style={{
                fontSize: '9.5px',
                backgroundColor: '#2563EB',
                color: '#FFFFFF',
                padding: '1px 5px',
                borderRadius: '10px',
                fontWeight: 700,
              }}
            >
              {chatMessages.length}
            </span>
          )}
        </button>
      </div>

      {/* 3. CARD CONTENT AREA */}
      {cardMode === 'definition' ? (
        /* DEFINITION MODE */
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
              {/* Short Definition */}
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

              {/* Intuition / Engineering Context */}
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

              {/* Related Terms Chips */}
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

              {/* Have Doubts Callout Prompt */}
              <div
                style={{
                  marginTop: '4px',
                  padding: '10px 12px',
                  backgroundColor: '#16161A',
                  border: '1px solid #27272A',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#F4F4F5', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <MessageSquare size={12} color="#FBBF24" />
                    Got doubts about "{currentWord}"?
                  </span>
                  <button
                    type="button"
                    onClick={() => setCardMode('chat')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#38BDF8',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Ask AI →
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {presetDoubts.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendDoubt(preset)}
                      style={{
                        backgroundColor: '#222226',
                        border: '1px solid #2F2F36',
                        borderRadius: '4px',
                        padding: '3px 7px',
                        fontSize: '10.5px',
                        color: '#D4D4D8',
                        cursor: 'pointer',
                        transition: 'all 0.12s',
                        textAlign: 'left',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = '#2C2C32';
                        e.currentTarget.style.color = '#FFFFFF';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = '#222226';
                        e.currentTarget.style.color = '#D4D4D8';
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        /* CHAT / DOUBTS MODE */
        <div
          ref={chatScrollRef}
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
          {chatMessages.length === 0 ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '28px 10px',
                textAlign: 'center',
                gap: '8px',
                color: '#A1A1AA',
              }}
            >
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '8px',
                  backgroundColor: '#27272A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '2px',
                }}
              >
                <MessageSquare size={18} color="#FBBF24" />
              </div>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#FFFFFF' }}>
                Ask Doubts on "{currentWord}"
              </span>
              <span style={{ fontSize: '11.5px', color: '#94A3B8', maxWidth: '300px', lineHeight: 1.5 }}>
                Ask follow-up questions, edge cases, failure modes, or real-world implementation doubts.
              </span>

              {/* Quick suggestions */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '10px', justifyContent: 'center' }}>
                {presetDoubts.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendDoubt(preset)}
                    style={{
                      backgroundColor: '#1E1E24',
                      border: '1px solid #2E2E38',
                      borderRadius: '5px',
                      padding: '4px 9px',
                      fontSize: '11px',
                      color: '#E4E4E7',
                      cursor: 'pointer',
                      transition: 'all 0.12s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#2A2A34';
                      e.currentTarget.style.color = '#FFFFFF';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#1E1E24';
                      e.currentTarget.style.color = '#E4E4E7';
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    gap: '3px',
                  }}
                >
                  <span style={{ fontSize: '10px', color: '#71717A', fontWeight: 600 }}>
                    {msg.role === 'user' ? 'You' : 'AI Reading Copilot'}
                  </span>
                  <div
                    style={{
                      maxWidth: '92%',
                      padding: '9px 13px',
                      borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      backgroundColor: msg.role === 'user' ? '#1D4ED8' : '#18181D',
                      color: '#FFFFFF',
                      border: msg.role === 'user' ? 'none' : '1px solid #27272A',
                      fontSize: '12px',
                      lineHeight: 1.55,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {isAskingDoubt && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 4px', color: '#FBBF24', fontSize: '11.5px' }}>
                  <Loader2 size={13} className="animate-spin" />
                  <span>AI Copilot is resolving your doubt...</span>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. FOOTER: SEARCH INPUT (in Definition Mode) OR CHAT INPUT (in Chat Mode) */}
      {cardMode === 'definition' ? (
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
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendDoubt();
          }}
          style={{
            padding: '9px 12px',
            backgroundColor: '#141418',
            borderTop: '1px solid #222226',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexShrink: 0,
          }}
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={`Ask doubt about ${currentWord}...`}
            disabled={isAskingDoubt}
            style={{
              flex: 1,
              backgroundColor: '#1E1E24',
              border: '1px solid #2E2E38',
              borderRadius: '5px',
              padding: '6px 10px',
              color: '#F4F4F5',
              fontSize: '12px',
              outline: 'none',
              fontFamily: 'inherit',
            }}
          />
          <button
            type="submit"
            disabled={!chatInput.trim() || isAskingDoubt}
            style={{
              backgroundColor: chatInput.trim() && !isAskingDoubt ? '#2563EB' : '#27272A',
              border: 'none',
              borderRadius: '5px',
              padding: '6px 10px',
              color: '#FFFFFF',
              cursor: chatInput.trim() && !isAskingDoubt ? 'pointer' : 'default',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: chatInput.trim() && !isAskingDoubt ? 1 : 0.5,
              transition: 'all 0.12s ease',
            }}
            title="Send doubt (Enter)"
          >
            <Send size={13} />
          </button>
        </form>
      )}
    </div>
  );
};

export default FloatingAiDefinitionCard;
