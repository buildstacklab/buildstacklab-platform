import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sparkles, Volume2, Copy, Check, X, Search, Bookmark, MessageSquare, Send, BookOpen } from 'lucide-react';
import api, { ChatMessageDto } from '../../services/api';
import type { SelectedTextPosition } from './utils/selection';
import { useSpeechSynthesis } from './utils/speech';
import { useFloatingWindow } from '../../hooks/useFloatingWindow';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import { useWordDefinition } from '../../hooks/useWordDefinition';
import { SegmentedTabs } from '../Common/SegmentedTabs';
import { DefinitionBody } from './definition/DefinitionBody';
import { DoubtChatBody } from './definition/DoubtChatBody';

export type { SelectedTextPosition };

interface FloatingAiDefinitionCardProps {
  word: string;
  context?: string;
  documentTitle?: string;
  position: SelectedTextPosition | null;
  onClose: () => void;
  onHighlight?: (text: string) => void;
  onOpenMindsEye?: (content: string, context?: string) => void;
}

const ZERO_OFFSET = { x: 0, y: 0 };

function computeCardAnchor(position: SelectedTextPosition | null, offset: { x: number; y: number }) {
  const cardWidth = 390;
  const cardHeight = 440;
  const pad = 16;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let baseX = vw / 2 - cardWidth / 2;
  let baseY = vh / 2 - cardHeight / 2;

  if (position?.rect && position.rect.width > 0 && position.rect.top > 0) {
    const r = position.rect;
    baseX = r.right + 14;
    baseY = r.top - 10;
    if (baseX + cardWidth > vw - pad) {
      if (r.left - cardWidth - 14 > pad) {
        baseX = r.left - cardWidth - 14;
      } else {
        baseX = Math.max(pad, Math.min(vw - cardWidth - pad, r.left));
        baseY = r.bottom + cardHeight + 14 < vh - pad ? r.bottom + 10 : Math.max(pad, r.top - cardHeight - 10);
      }
    }
  } else if (position?.x && position?.y) {
    baseX = position.x + 14;
    baseY = position.y - 10;
  }

  return {
    left: Math.max(pad, Math.min(vw - cardWidth - pad, baseX + offset.x)),
    top: Math.max(pad, Math.min(vh - cardHeight - pad, baseY + offset.y)),
  };
}

export const FloatingAiDefinitionCard: React.FC<FloatingAiDefinitionCardProps> = ({
  word,
  context,
  documentTitle,
  position,
  onClose,
  onHighlight,
}) => {
  const [cardMode, setCardMode] = useState<'definition' | 'chat'>('definition');
  const [showDetailed, setShowDetailed] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessageDto[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isAskingDoubt, setIsAskingDoubt] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const { isSpeaking, speak } = useSpeechSynthesis();
  const feedback = useClipboardFeedback<'copied' | 'highlight'>(1800);
  const fw = useFloatingWindow({ initialPosition: ZERO_OFFSET, clampPosition: false });
  const resetPosition = fw.resetPosition;
  const clearFeedback = feedback.clear;

  const handleWordReset = useCallback(() => {
    setShowDetailed(false);
    setCardMode('definition');
    setChatMessages([]);
    clearFeedback();
    resetPosition(ZERO_OFFSET);
  }, [clearFeedback, resetPosition]);

  const { currentWord, explanation, isLoading, error, fetchDefinition } = useWordDefinition({
    word,
    context,
    documentTitle,
    onWordChange: handleWordReset,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (cardMode === 'chat' && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [cardMode, chatMessages, isAskingDoubt]);

  const handleSendDoubt = async (questionText?: string) => {
    const q = (questionText || chatInput).trim();
    if (!q || isAskingDoubt) return;

    setChatInput('');
    setCardMode('chat');
    const updatedHistory: ChatMessageDto[] = [...chatMessages, { role: 'user', content: q }];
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
      setChatMessages([
        ...updatedHistory,
        {
          role: 'assistant',
          content: res?.reply || 'Sorry, I was unable to resolve this doubt right now. Please try asking again.',
        },
      ]);
    } catch {
      setChatMessages([
        ...updatedHistory,
        { role: 'assistant', content: 'Unable to communicate with AI service. Please retry in a moment.' },
      ]);
    } finally {
      setIsAskingDoubt(false);
    }
  };

  const handleCopy = () => {
    if (!explanation) return;
    const text = `${explanation.word}: ${explanation.shortDefinition}${
      explanation.detailedExplanation ? `\n\n${explanation.detailedExplanation}` : ''
    }`;
    feedback.copy(text, 'copied');
  };

  const handleTriggerHighlight = () => {
    if (!onHighlight) return;
    onHighlight(currentWord);
    feedback.trigger('highlight');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim().length >= 2) {
      fetchDefinition(searchInput.trim());
      setSearchInput('');
    }
  };

  const coords = computeCardAnchor(position, fw.position);
  const copied = feedback.activeKey === 'copied';
  const highlightSaved = feedback.activeKey === 'highlight';

  return (
    <div
      className="aid-card"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        userSelect: fw.isDragging ? 'none' : 'auto',
      }}
    >
      <div
        onMouseDown={fw.handleHeaderMouseDown}
        className={`aid-header${fw.isDragging ? ' is-dragging' : ''}`}
        title="Click and drag anywhere on this header to reposition the card"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1, flexWrap: 'wrap' }}>
          <div style={{ width: '22px', height: '22px', borderRadius: '5px', backgroundColor: '#27272A', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Sparkles size={13} color="#FBBF24" />
          </div>
          <span style={{ fontSize: '14px', fontWeight: 700, color: '#FFFFFF', wordBreak: 'break-word', letterSpacing: '-0.01em', lineHeight: 1.3 }}>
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0, marginTop: '2px' }}>
          <button
            type="button"
            onClick={() => speak(currentWord, 0.9)}
            className="aid-hdr-action"
            style={{ color: isSpeaking ? '#FBBF24' : undefined }}
            title="Pronounce word (Speech)"
          >
            <Volume2 size={14} />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!explanation}
            className="aid-hdr-action"
            style={{ color: copied ? '#10B981' : undefined, cursor: explanation ? 'pointer' : 'default' }}
            title="Copy definition to clipboard"
          >
            {copied ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
          </button>

          {onHighlight && (
            <button
              type="button"
              onClick={handleTriggerHighlight}
              className="aid-hdr-action is-highlight"
              style={{ color: highlightSaved ? '#FBBF24' : undefined }}
              title={highlightSaved ? 'Saved to PDF Highlights!' : 'Highlight this word in PDF'}
            >
              <Bookmark size={14} fill={highlightSaved ? '#FBBF24' : 'none'} />
            </button>
          )}

          <button type="button" onClick={onClose} className="aid-hdr-action" style={{ marginLeft: '2px' }} title="Close card (Esc)">
            <X size={15} />
          </button>
        </div>
      </div>

      <SegmentedTabs
        className="seg-tabs seg-tabs--card"
        activeId={cardMode}
        onChange={setCardMode}
        items={[
          { id: 'definition', label: 'Definition', icon: <BookOpen size={12} /> },
          {
            id: 'chat',
            label: 'Ask Doubts',
            icon: <MessageSquare size={12} color={cardMode === 'chat' ? '#FBBF24' : '#94A3B8'} />,
            badge: chatMessages.length > 0 && (
              <span style={{ fontSize: '9.5px', backgroundColor: '#2563EB', color: '#FFFFFF', padding: '1px 5px', borderRadius: '10px', fontWeight: 700 }}>
                {chatMessages.length}
              </span>
            ),
          },
        ]}
      />

      {cardMode === 'definition' ? (
        <DefinitionBody
          currentWord={currentWord}
          explanation={explanation}
          isLoading={isLoading}
          error={error}
          showDetailed={showDetailed}
          onToggleDetailed={() => setShowDetailed((prev) => !prev)}
          onLookupTerm={(term) => fetchDefinition(term)}
          onOpenChat={() => setCardMode('chat')}
          onAskDoubt={handleSendDoubt}
        />
      ) : (
        <DoubtChatBody
          currentWord={currentWord}
          messages={chatMessages}
          isAskingDoubt={isAskingDoubt}
          scrollRef={chatScrollRef}
          onAskDoubt={handleSendDoubt}
        />
      )}

      {cardMode === 'definition' ? (
        <form onSubmit={handleSearchSubmit} className="aid-footer">
          <Search size={13} color="#71717A" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Look up another term..."
            style={{ flex: 1, backgroundColor: 'transparent', border: 'none', color: '#F4F4F5', fontSize: '11.5px', outline: 'none', fontFamily: 'inherit' }}
          />
          {searchInput.trim() && (
            <button
              type="submit"
              style={{ backgroundColor: '#27272A', border: '1px solid #3F3F46', borderRadius: '4px', padding: '3px 8px', fontSize: '10.5px', fontWeight: 600, color: '#FFFFFF', cursor: 'pointer' }}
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
          className="aid-footer"
          style={{ padding: '9px 12px' }}
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={`Ask doubt about ${currentWord}...`}
            disabled={isAskingDoubt}
            style={{ flex: 1, backgroundColor: '#1E1E24', border: '1px solid #2E2E38', borderRadius: '5px', padding: '6px 10px', color: '#F4F4F5', fontSize: '12px', outline: 'none', fontFamily: 'inherit' }}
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
