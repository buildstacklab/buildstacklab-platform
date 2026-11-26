import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  Volume2,
  Copy,
  Check,
  Search,
  X,
  ChevronRight,
  History,
  Code,
  Cpu,
  Loader2,
  RotateCcw,
  BookOpen,
  Clipboard,
  Lightbulb,
  Highlighter,
  Trash2,
} from 'lucide-react';
import api, { AiWordExplanationDto } from '../../services/api';

interface HighlightItem {
  id: string;
  text: string;
  page: number;
  color: string;
  createdAt: number;
}

interface GroqWordExplainerSidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  documentTitle?: string;
  documentId?: string;
  extractedText?: string;
  selectedTrigger?: { word: string; context?: string; id: number } | null;
  externalSelectedWord?: string;
}

// Well-known systems & CS concepts to detect in papers
const COMMON_CS_TERMS = [
  'WAL', 'Write-Ahead Logging', 'ARIES', 'Idempotent', 'Page Fault', 'Virtual Memory',
  'TLB', 'Translation Lookaside Buffer', 'Semaphore', 'Mutex', 'Deadlock', 'B-Tree',
  'LSM-Tree', 'Log-Structured Merge-Tree', 'Raft', 'Paxos', 'Two-Phase Commit', '2PC',
  'Two-Phase Locking', '2PL', 'Bloom Filter', 'Dirty Page', 'Buffer Pool', 'Serializability',
  'Linearizability', 'Eventual Consistency', 'MVCC', 'Multi-Version Concurrency Control',
  'Copy-on-Write', 'COW', 'Cache Coherence', 'MESI', 'CAP Theorem', 'ACID', 'BASE',
  'Consistent Hashing', 'Vector Clock', 'Lamport Timestamp', 'RPC', 'Epoll', 'DMA',
  'Direct Memory Access', 'Zero-Copy', 'Context Switch', 'Inode', 'Journaling',
];

export const GroqWordExplainerSidebar: React.FC<GroqWordExplainerSidebarProps> = ({
  isOpen,
  onToggle,
  documentTitle,
  documentId,
  extractedText,
  selectedTrigger,
  externalSelectedWord,
}) => {
  const [activeTab, setActiveTab] = useState<'copilot' | 'highlights'>('copilot');
  const [currentWord, setCurrentWord] = useState<string>('');
  const [contextSentence, setContextSentence] = useState<string>('');
  const [explanation, setExplanation] = useState<AiWordExplanationDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [history, setHistory] = useState<AiWordExplanationDto[]>([]);
  const [showHistory, setShowHistory] = useState<boolean>(false);

  // Saved Highlights State
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [copiedHighlightId, setCopiedHighlightId] = useState<string | null>(null);

  // Sync highlights from localStorage & event listener
  const loadHighlights = useCallback(() => {
    if (!documentId || typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem(`pdf_highlights_${documentId}`);
      if (stored) {
        setHighlights(JSON.parse(stored));
      } else {
        setHighlights([]);
      }
    } catch {
      setHighlights([]);
    }
  }, [documentId]);

  useEffect(() => {
    loadHighlights();
    const handleSync = () => loadHighlights();
    window.addEventListener('pdf-highlights-updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('pdf-highlights-updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [loadHighlights]);

  const handleDeleteHighlight = (id: string) => {
    if (!documentId) return;
    const updated = highlights.filter((h) => h.id !== id);
    setHighlights(updated);
    try {
      localStorage.setItem(`pdf_highlights_${documentId}`, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('pdf-highlights-updated'));
    } catch {}
  };

  const handleClearAllHighlights = () => {
    if (!documentId) return;
    setHighlights([]);
    try {
      localStorage.removeItem(`pdf_highlights_${documentId}`);
      window.dispatchEvent(new CustomEvent('pdf-highlights-updated'));
    } catch {}
  };

  const handleCopyHighlight = async (h: HighlightItem) => {
    try {
      await navigator.clipboard.writeText(`"${h.text}" (Page ${h.page})`);
      setCopiedHighlightId(h.id);
      setTimeout(() => setCopiedHighlightId(null), 1800);
    } catch {}
  };

  // Extract key terms that exist in the document text or title
  const detectedKeyTerms = useMemo(() => {
    const textToScan = `${documentTitle || ''} ${extractedText || ''}`.toLowerCase();
    if (!textToScan.trim()) {
      return ['Idempotent', 'WAL', 'Page Fault', '2PC', 'MVCC', 'Raft', 'Mutex'];
    }
    const matched = COMMON_CS_TERMS.filter((term) =>
      textToScan.includes(term.toLowerCase())
    );
    return matched.length > 0 ? matched.slice(0, 12) : ['Idempotent', 'WAL', 'Page Fault', 'Raft', 'Mutex'];
  }, [documentTitle, extractedText]);

  // Main definition lookup using Groq backend
  const lookupWord = useCallback(
    async (wordToLookup: string, context?: string) => {
      const cleanWord = wordToLookup
        .replace(/^[^\w]+|[^\w]+$/g, '')
        .trim();

      if (!cleanWord || cleanWord.length < 2) return;

      setCurrentWord(cleanWord);
      setContextSentence(context || '');
      setSearchInput(cleanWord);
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const res = await api.defineWord({
          word: cleanWord,
          context: context || '',
          documentTitle: documentTitle || '',
        });

        if (res) {
          setExplanation(res);
          // Add to session history without duplicates
          setHistory((prev) => {
            const filtered = prev.filter(
              (item) => item.word.toLowerCase() !== res.word.toLowerCase()
            );
            return [res, ...filtered.slice(0, 19)];
          });
        } else {
          setErrorMessage(`Unable to retrieve definition for "${cleanWord}". Please try again.`);
        }
      } catch (err: any) {
        setErrorMessage(err?.message || 'Unable to connect to AI dictionary. Please retry.');
      } finally {
        setIsLoading(false);
      }
    },
    [documentTitle]
  );

  // Respond to external selected words passed from parent (with unique trigger ID)
  useEffect(() => {
    if (selectedTrigger && selectedTrigger.word.trim().length >= 2) {
      setActiveTab('copilot');
      lookupWord(selectedTrigger.word.trim(), selectedTrigger.context);
    } else if (externalSelectedWord && externalSelectedWord.trim().length >= 2) {
      setActiveTab('copilot');
      lookupWord(externalSelectedWord.trim());
    }
  }, [selectedTrigger, externalSelectedWord, lookupWord]);

  // Listen to window copy event (for native PDF viewer iframe/object selection)
  useEffect(() => {
    if (!isOpen) return;

    const handleCopy = () => {
      setTimeout(() => {
        const selected = window.getSelection()?.toString().trim();
        if (selected && selected.length >= 2 && selected.length <= 60 && !selected.includes('\n')) {
          lookupWord(selected);
        }
      }, 60);
    };

    window.addEventListener('copy', handleCopy);
    return () => window.removeEventListener('copy', handleCopy);
  }, [isOpen, lookupWord]);

  // Speech pronunciation helper
  const handlePronounce = () => {
    if (!currentWord || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentWord);
      utterance.rate = 0.95;
      utterance.onstart = () => setIsPlayingAudio(true);
      utterance.onend = () => setIsPlayingAudio(false);
      utterance.onerror = () => setIsPlayingAudio(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsPlayingAudio(false);
    }
  };

  // Copy definition helper
  const handleCopyDefinition = async () => {
    if (!explanation) return;
    const textToCopy = `${explanation.word} (${explanation.partOfSpeech || 'concept'}):\n${explanation.shortDefinition}\n\n${explanation.detailedExplanation}\n\nSystems Context: ${explanation.engineeringContext || ''}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  // Read from clipboard directly
  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = text.trim();
      if (cleaned && cleaned.length >= 2 && cleaned.length <= 80) {
        lookupWord(cleaned);
      }
    } catch {
      const inputEl = document.getElementById('groq-word-search-input');
      inputEl?.focus();
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      lookupWord(searchInput.trim());
    }
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        width: '380px',
        height: '100%',
        backgroundColor: '#FFFFFF',
        borderLeft: '1px solid #E3E1DE',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '-4px 0 20px rgba(0, 0, 0, 0.04)',
        zIndex: 20,
        position: 'relative',
        flexShrink: 0,
        fontFamily: 'var(--font-sans, "Inter", sans-serif)',
      }}
    >
      {/* Sidebar Top Header (Cognition AI Warm Stone Theme) */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #E3E1DE',
          backgroundColor: '#F7F6F5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '6px',
              backgroundColor: '#000000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
            }}
          >
            <Sparkles size={15} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#000000' }}>
                AI Reading Copilot
              </span>
              <span
                style={{
                  fontSize: '9px',
                  fontWeight: 600,
                  color: '#191919',
                  backgroundColor: '#FFFFFF',
                  padding: '1px 5px',
                  borderRadius: '3px',
                  border: '1px solid #E3E1DE',
                }}
              >
                Instant
              </span>
            </div>
            <div style={{ fontSize: '10px', color: '#6B6966', marginTop: '1px' }}>
              Instant technical intuition
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              style={{
                background: showHistory ? '#EAE7E3' : 'transparent',
                border: 'none',
                borderRadius: '4px',
                padding: '5px',
                color: '#191919',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
              title="View words looked up in this paper"
            >
              <History size={15} />
            </button>
          )}

          <button
            type="button"
            onClick={onToggle}
            style={{
              background: 'transparent',
              border: 'none',
              borderRadius: '4px',
              padding: '5px',
              color: '#6B6966',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Collapse AI Reading Copilot"
            onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      {/* Segmented Tab Switcher (Cognition AI Theme) */}
      <div
        style={{
          display: 'flex',
          padding: '6px 14px',
          backgroundColor: '#F7F6F5',
          borderBottom: '1px solid #E3E1DE',
          gap: '6px',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('copilot')}
          style={{
            flex: 1,
            padding: '5px 8px',
            backgroundColor: activeTab === 'copilot' ? '#FFFFFF' : 'transparent',
            color: activeTab === 'copilot' ? '#000000' : '#6B6966',
            border: '1px solid',
            borderColor: activeTab === 'copilot' ? '#DCDAD6' : 'transparent',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            boxShadow: activeTab === 'copilot' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            transition: 'all 0.15s ease',
          }}
        >
          <Sparkles size={12} color={activeTab === 'copilot' ? '#000000' : '#6B6966'} />
          <span>AI Definition</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('highlights')}
          style={{
            flex: 1,
            padding: '5px 8px',
            backgroundColor: activeTab === 'highlights' ? '#FFFFFF' : 'transparent',
            color: activeTab === 'highlights' ? '#000000' : '#6B6966',
            border: '1px solid',
            borderColor: activeTab === 'highlights' ? '#DCDAD6' : 'transparent',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            boxShadow: activeTab === 'highlights' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            transition: 'all 0.15s ease',
          }}
        >
          <Highlighter size={12} color={activeTab === 'highlights' ? '#EAB308' : '#6B6966'} />
          <span>Highlights {highlights.length > 0 ? `(${highlights.length})` : ''}</span>
        </button>
      </div>

      {activeTab === 'highlights' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#191919', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Saved Highlights ({highlights.length})
            </span>
            {highlights.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllHighlights}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#DC2626',
                  fontSize: '10px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '2px 4px',
                }}
              >
                Clear All
              </button>
            )}
          </div>

          {highlights.length === 0 ? (
            <div
              style={{
                padding: '40px 16px',
                textAlign: 'center',
                backgroundColor: '#F7F6F5',
                borderRadius: '6px',
                border: '1px dashed #DCDAD6',
                color: '#6B6966',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Highlighter size={28} color="#999692" />
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#191919' }}>
                No highlighted quotes yet
              </div>
              <div style={{ fontSize: '11px', lineHeight: 1.4, maxWidth: '240px' }}>
                Select any sentence or word in the PDF, then click <strong>Highlight</strong> on the floating toolbar to save it here for fast revision.
              </div>
            </div>
          ) : (
            highlights.map((h) => (
              <div
                key={h.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E3E1DE',
                  borderRadius: '6px',
                  padding: '10px 12px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  borderLeft: '4px solid #FDE047',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      backgroundColor: '#F7F6F5',
                      border: '1px solid #E3E1DE',
                      padding: '1px 6px',
                      borderRadius: '3px',
                      color: '#191919',
                    }}
                  >
                    Page {h.page}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <button
                      type="button"
                      onClick={() => handleCopyHighlight(h)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: copiedHighlightId === h.id ? '#16A34A' : '#6B6966',
                        cursor: 'pointer',
                        padding: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '2px',
                        fontSize: '10px',
                      }}
                      title="Copy quote"
                    >
                      {copiedHighlightId === h.id ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHighlight(h.id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#6B6966',
                        cursor: 'pointer',
                        padding: '3px',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = '#DC2626')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
                      title="Delete quote"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    fontSize: '12px',
                    color: '#191919',
                    lineHeight: 1.5,
                    fontStyle: 'italic',
                    backgroundColor: '#FEF9C3',
                    padding: '6px 8px',
                    borderRadius: '4px',
                  }}
                >
                  "{h.text}"
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '9px', color: '#999692' }}>
                  <span>{new Date(h.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('copilot');
                      lookupWord(h.text);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#000000',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: '10px',
                    }}
                  >
                    Define with AI →
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {/* Word Search / Input Bar */}
          <div style={{ padding: '10px 14px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FFFFFF' }}>
        <form onSubmit={handleFormSubmit} style={{ display: 'flex', gap: '6px' }}>
          <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
            <Search
              size={13}
              color="#999692"
              style={{ position: 'absolute', left: '8px', pointerEvents: 'none' }}
            />
            <input
              id="groq-word-search-input"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Select in PDF or type word..."
              style={{
                width: '100%',
                padding: '6px 8px 6px 26px',
                fontSize: '12px',
                border: '1px solid #E3E1DE',
                borderRadius: '4px',
                outline: 'none',
                backgroundColor: '#F7F6F5',
                color: '#191919',
                fontWeight: 500,
                fontFamily: 'inherit',
                transition: 'border-color 0.15s',
              }}
              onFocus={(e) => (e.target.style.borderColor = '#000000')}
              onBlur={(e) => (e.target.style.borderColor = '#E3E1DE')}
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                style={{
                  position: 'absolute',
                  right: '6px',
                  background: 'none',
                  border: 'none',
                  color: '#999692',
                  cursor: 'pointer',
                  padding: '2px',
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={!searchInput.trim() || isLoading}
            style={{
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: '1px solid #000000',
              borderRadius: '4px',
              padding: '6px 12px',
              fontSize: '11px',
              fontWeight: 600,
              cursor: searchInput.trim() && !isLoading ? 'pointer' : 'default',
              opacity: searchInput.trim() && !isLoading ? 1 : 0.6,
              whiteSpace: 'nowrap',
              transition: 'background-color 0.15s',
            }}
          >
            {isLoading ? <Loader2 size={13} className="animate-spin" /> : 'Define'}
          </button>
        </form>

        {/* Quick Paste & Instructions Hint */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: '6px',
            fontSize: '10px',
            color: '#6B6966',
          }}
        >
          <span>Tip: Highlight text in PDF or press Ctrl+C</span>
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            style={{
              background: 'none',
              border: 'none',
              color: '#000000',
              cursor: 'pointer',
              fontSize: '10px',
              fontWeight: 600,
              padding: '0',
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
            }}
          >
            <Clipboard size={10} />
            <span>Paste Word</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '14px',
          backgroundColor: '#FFFFFF',
        }}
      >
        {/* Loading Spinner */}
        {isLoading && (
          <div
            style={{
              padding: '36px 16px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Loader2 size={20} className="animate-spin" color="#000000" />
            </div>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#000000' }}>
                Explaining "{currentWord}"...
              </div>
              <div style={{ fontSize: '11px', color: '#6B6966', marginTop: '2px' }}>
                Synthesizing technical meaning...
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {!isLoading && errorMessage && (
          <div
            style={{
              padding: '12px',
              backgroundColor: '#FEF2F2',
              borderRadius: '6px',
              border: '1px solid #FEE2E2',
              color: '#991B1B',
              fontSize: '12px',
              marginBottom: '14px',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '4px' }}>Lookup Notice</div>
            <div>{errorMessage}</div>
            <button
              type="button"
              onClick={() => lookupWord(currentWord, contextSentence)}
              style={{
                marginTop: '8px',
                backgroundColor: '#000000',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '4px',
                padding: '4px 10px',
                fontSize: '11px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <RotateCcw size={11} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Active Word Explanation Card */}
        {!isLoading && explanation && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Word Title & Pronunciation Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '8px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h3
                    style={{
                      fontSize: '17px',
                      fontWeight: 800,
                      color: '#000000',
                      margin: 0,
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {explanation.word}
                  </h3>
                  {explanation.partOfSpeech && (
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        padding: '1px 6px',
                        borderRadius: '3px',
                        backgroundColor: '#F7F6F5',
                        color: '#191919',
                        border: '1px solid #E3E1DE',
                      }}
                    >
                      {explanation.partOfSpeech}
                    </span>
                  )}
                </div>
                {contextSentence && (
                  <div
                    style={{
                      fontSize: '11px',
                      color: '#6B6966',
                      fontStyle: 'italic',
                      marginTop: '3px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: '280px',
                    }}
                  >
                    Context: "{contextSentence}"
                  </div>
                )}
              </div>

              {/* Action buttons: Pronounce & Copy */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={handlePronounce}
                  title="Pronounce word"
                  style={{
                    backgroundColor: isPlayingAudio ? '#F0EEEB' : '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    borderRadius: '4px',
                    padding: '5px',
                    color: '#191919',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F7F6F5')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = isPlayingAudio ? '#F0EEEB' : '#FFFFFF')}
                >
                  <Volume2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleCopyDefinition}
                  title="Copy explanation"
                  style={{
                    backgroundColor: copied ? '#DCFCE7' : '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    borderRadius: '4px',
                    padding: '5px',
                    color: copied ? '#15803D' : '#191919',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onMouseEnter={(e) => !copied && (e.currentTarget.style.backgroundColor = '#F7F6F5')}
                  onMouseLeave={(e) => !copied && (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            {/* Crisp Short Definition Summary Pill (Cognition Warm Stone Card) */}
            <div
              style={{
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                borderLeft: '3px solid #000000',
                borderRadius: '0 6px 6px 0',
                padding: '10px 12px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#191919',
                lineHeight: 1.55,
              }}
            >
              {explanation.shortDefinition}
            </div>

            {/* Detailed Mechanism & Intuition */}
            {explanation.detailedExplanation && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: '#6B6966',
                    letterSpacing: '0.04em',
                    marginBottom: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Lightbulb size={11} color="#6B6966" />
                  <span>How It Works</span>
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: '#191919',
                    lineHeight: 1.6,
                    backgroundColor: '#FFFFFF',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid #E3E1DE',
                  }}
                >
                  {explanation.detailedExplanation}
                </div>
              </div>
            )}

            {/* Engineering & Systems Application */}
            {explanation.engineeringContext && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: '#000000',
                    letterSpacing: '0.04em',
                    marginBottom: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Cpu size={11} color="#191919" />
                  <span>Systems Context</span>
                </div>
                <div
                  style={{
                    fontSize: '11px',
                    color: '#191919',
                    lineHeight: 1.55,
                    backgroundColor: '#F7F6F5',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid #E3E1DE',
                  }}
                >
                  {explanation.engineeringContext}
                </div>
              </div>
            )}

            {/* Code / Practical Example */}
            {explanation.example && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: '#6B6966',
                    letterSpacing: '0.04em',
                    marginBottom: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Code size={11} color="#6B6966" />
                  <span>Practical Example</span>
                </div>
                <pre
                  style={{
                    fontSize: '11px',
                    fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)',
                    color: '#000000',
                    backgroundColor: '#F7F6F5',
                    padding: '8px 10px',
                    borderRadius: '4px',
                    border: '1px solid #E3E1DE',
                    overflowX: 'auto',
                    whiteSpace: 'pre-wrap',
                    lineHeight: 1.45,
                    margin: 0,
                  }}
                >
                  {explanation.example}
                </pre>
              </div>
            )}

            {/* Related Terms (Clickable Chips) */}
            {explanation.relatedTerms && explanation.relatedTerms.length > 0 && (
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: '#6B6966',
                    letterSpacing: '0.04em',
                    marginBottom: '6px',
                  }}
                >
                  Related Concepts
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                  {explanation.relatedTerms.map((term, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => lookupWord(term)}
                      style={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E3E1DE',
                        borderRadius: '4px',
                        padding: '2px 8px',
                        fontSize: '10px',
                        color: '#191919',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = '#000000';
                        e.currentTarget.style.backgroundColor = '#F0EEEB';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#E3E1DE';
                        e.currentTarget.style.backgroundColor = '#FFFFFF';
                      }}
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Empty State / Welcome Guide */}
        {!isLoading && !explanation && (
          <div style={{ textAlign: 'center', padding: '24px 8px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '8px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#000000',
                marginBottom: '12px',
              }}
            >
              <BookOpen size={18} />
            </div>

            <div style={{ fontSize: '13px', fontWeight: 700, color: '#000000', marginBottom: '4px' }}>
              Select Any Word to Explain
            </div>
            <div style={{ fontSize: '11px', color: '#6B6966', lineHeight: 1.5, marginBottom: '16px' }}>
              Highlight text in the PDF, press <strong>Ctrl+C</strong> to auto-define, or click a key concept below.
            </div>

            {/* Key Concepts in this Paper */}
            <div
              style={{
                backgroundColor: '#F7F6F5',
                borderRadius: '6px',
                border: '1px solid #E3E1DE',
                padding: '12px',
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  color: '#6B6966',
                  letterSpacing: '0.04em',
                  marginBottom: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Sparkles size={11} color="#000000" />
                <span>Key Concepts Detected in Paper</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                {detectedKeyTerms.map((term, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => lookupWord(term)}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E3E1DE',
                      borderRadius: '4px',
                      padding: '3px 8px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#191919',
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = '#000000';
                      e.currentTarget.style.backgroundColor = '#000000';
                      e.currentTarget.style.color = '#FFFFFF';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = '#E3E1DE';
                      e.currentTarget.style.backgroundColor = '#FFFFFF';
                      e.currentTarget.style.color = '#191919';
                    }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* History Drawer */}
        {showHistory && history.length > 0 && (
          <div
            style={{
              marginTop: '16px',
              paddingTop: '14px',
              borderTop: '1px solid #E3E1DE',
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#6B6966',
                marginBottom: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span>Terms Looked Up in this Session ({history.length})</span>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#999692',
                  fontSize: '10px',
                  cursor: 'pointer',
                }}
              >
                Hide
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {history.map((h, i) => (
                <div
                  key={i}
                  onClick={() => setExplanation(h)}
                  style={{
                    padding: '6px 8px',
                    borderRadius: '4px',
                    backgroundColor: h.word === currentWord ? '#F0EEEB' : '#F7F6F5',
                    border: '1px solid',
                    borderColor: h.word === currentWord ? '#191919' : '#E3E1DE',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#000000' }}>
                    {h.word}
                  </span>
                  <span style={{ fontSize: '9px', color: '#6B6966' }}>
                    {h.partOfSpeech || 'concept'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      </>
      )}

      {/* Sidebar Footer Badge */}
      <div
        style={{
          padding: '8px 12px',
          borderTop: '1px solid #E3E1DE',
          backgroundColor: '#F7F6F5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '9px',
          color: '#6B6966',
          fontWeight: 600,
        }}
      >
        <span>⚡ Instant Technical Copilot</span>
        <span>BuildStackLab Assistant</span>
      </div>
    </div>
  );
};

export default GroqWordExplainerSidebar;
