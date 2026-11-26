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
} from 'lucide-react';
import api, { AiWordExplanationDto } from '../../services/api';

interface GroqWordExplainerSidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  documentTitle?: string;
  extractedText?: string;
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
  extractedText,
  externalSelectedWord,
}) => {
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
        setErrorMessage(err?.message || 'Error communicating with Groq LPU.');
      } finally {
        setIsLoading(false);
      }
    },
    [documentTitle]
  );

  // Respond to external selected words passed from parent
  useEffect(() => {
    if (externalSelectedWord && externalSelectedWord.trim().length >= 2) {
      lookupWord(externalSelectedWord.trim());
    }
  }, [externalSelectedWord, lookupWord]);

  // Listen to window copy event (for native PDF viewer iframe/object selection)
  useEffect(() => {
    if (!isOpen) return;

    const handleCopy = () => {
      // Small timeout to allow clipboard state to settle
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
      // Clipboard permissions denied, focus search input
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
        borderLeft: '1px solid #E2E8F0',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '-4px 0 20px rgba(0, 0, 0, 0.05)',
        zIndex: 20,
        position: 'relative',
        flexShrink: 0,
      }}
    >
      {/* Sidebar Top Header */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #E2E8F0',
          backgroundColor: '#FAF5FF',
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
              backgroundColor: '#9333EA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
            }}
          >
            <Sparkles size={16} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#581C87' }}>
                Groq AI Reading Copilot
              </span>
              <span
                style={{
                  fontSize: '9px',
                  fontWeight: 700,
                  color: '#7E22CE',
                  backgroundColor: '#F3E8FF',
                  padding: '1px 5px',
                  borderRadius: '3px',
                  border: '1px solid #E9D5FF',
                }}
              >
                120B LPU
              </span>
            </div>
            <div style={{ fontSize: '10px', color: '#7E22CE', marginTop: '1px' }}>
              Instant definitions & systems intuition
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              style={{
                background: showHistory ? '#E9D5FF' : 'transparent',
                border: 'none',
                borderRadius: '4px',
                padding: '5px',
                color: '#6B21A8',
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
              color: '#64748B',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
            }}
            title="Collapse AI Reading Copilot"
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      {/* Word Search / Input Bar */}
      <div style={{ padding: '10px 14px', borderBottom: '1px solid #F1F5F9', backgroundColor: '#FFFFFF' }}>
        <form onSubmit={handleFormSubmit} style={{ display: 'flex', gap: '6px' }}>
          <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
            <Search
              size={13}
              color="#94A3B8"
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
                border: '1px solid #CBD5E1',
                borderRadius: '4px',
                outline: 'none',
                backgroundColor: '#F8FAFC',
                color: '#0F172A',
                fontWeight: 500,
              }}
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
                  color: '#94A3B8',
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
              backgroundColor: '#9333EA',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '4px',
              padding: '6px 12px',
              fontSize: '11px',
              fontWeight: 600,
              cursor: searchInput.trim() && !isLoading ? 'pointer' : 'default',
              opacity: searchInput.trim() && !isLoading ? 1 : 0.6,
              whiteSpace: 'nowrap',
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
            color: '#64748B',
          }}
        >
          <span>Tip: Select any word in text or press Ctrl+C</span>
          <button
            type="button"
            onClick={handlePasteFromClipboard}
            style={{
              background: 'none',
              border: 'none',
              color: '#9333EA',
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
                width: '42px',
                height: '42px',
                borderRadius: '50%',
                backgroundColor: '#FAF5FF',
                border: '2px solid #E9D5FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Loader2 size={22} className="animate-spin" color="#9333EA" />
            </div>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>
                Explaining "{currentWord}"...
              </div>
              <div style={{ fontSize: '11px', color: '#7E22CE', marginTop: '2px' }}>
                Synthesizing technical meaning via Groq LPU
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
                backgroundColor: '#DC2626',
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
                      fontSize: '18px',
                      fontWeight: 800,
                      color: '#0F172A',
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
                        backgroundColor: '#F3E8FF',
                        color: '#7E22CE',
                        border: '1px solid #E9D5FF',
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
                      color: '#64748B',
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
                    backgroundColor: isPlayingAudio ? '#F3E8FF' : '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '4px',
                    padding: '5px',
                    color: isPlayingAudio ? '#7E22CE' : '#475569',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Volume2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleCopyDefinition}
                  title="Copy explanation"
                  style={{
                    backgroundColor: copied ? '#DCFCE7' : '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '4px',
                    padding: '5px',
                    color: copied ? '#15803D' : '#475569',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            {/* Crisp Short Definition Summary Pill */}
            <div
              style={{
                backgroundColor: '#FAF5FF',
                borderLeft: '3px solid #9333EA',
                borderRadius: '0 6px 6px 0',
                padding: '10px 12px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#4C1D95',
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
                    color: '#64748B',
                    letterSpacing: '0.04em',
                    marginBottom: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Lightbulb size={11} color="#EAB308" />
                  <span>How It Works</span>
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: '#334155',
                    lineHeight: 1.6,
                    backgroundColor: '#F8FAFC',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid #E2E8F0',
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
                    color: '#0369A1',
                    letterSpacing: '0.04em',
                    marginBottom: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Cpu size={11} color="#0284C7" />
                  <span>Systems Context</span>
                </div>
                <div
                  style={{
                    fontSize: '11px',
                    color: '#0C4A6E',
                    lineHeight: 1.55,
                    backgroundColor: '#F0F9FF',
                    padding: '10px 12px',
                    borderRadius: '6px',
                    border: '1px solid #BAE6FD',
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
                    color: '#475569',
                    letterSpacing: '0.04em',
                    marginBottom: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Code size={11} color="#64748B" />
                  <span>Practical Example</span>
                </div>
                <pre
                  style={{
                    fontSize: '11px',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    color: '#0F172A',
                    backgroundColor: '#F1F5F9',
                    padding: '8px 10px',
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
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
                    color: '#64748B',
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
                        border: '1px solid #E2E8F0',
                        borderRadius: '12px',
                        padding: '2px 9px',
                        fontSize: '10px',
                        color: '#475569',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = '#9333EA';
                        e.currentTarget.style.color = '#7E22CE';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#E2E8F0';
                        e.currentTarget.style.color = '#475569';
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
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                backgroundColor: '#FAF5FF',
                border: '1px solid #E9D5FF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#9333EA',
                marginBottom: '12px',
              }}
            >
              <BookOpen size={20} />
            </div>

            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', marginBottom: '4px' }}>
              Select Any Word to Explain
            </div>
            <div style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.5, marginBottom: '16px' }}>
              Highlight any word or phrase with your mouse, press <strong>Ctrl+C</strong> in the PDF viewer, or click a key concept below.
            </div>

            {/* Key Concepts in this Paper */}
            <div
              style={{
                backgroundColor: '#F8FAFC',
                borderRadius: '8px',
                border: '1px solid #E2E8F0',
                padding: '12px',
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  color: '#64748B',
                  letterSpacing: '0.04em',
                  marginBottom: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Sparkles size={11} color="#9333EA" />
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
                      border: '1px solid #E2E8F0',
                      borderRadius: '4px',
                      padding: '3px 8px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#0F172A',
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = '#9333EA';
                      e.currentTarget.style.color = '#7E22CE';
                      e.currentTarget.style.backgroundColor = '#FAF5FF';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = '#E2E8F0';
                      e.currentTarget.style.color = '#0F172A';
                      e.currentTarget.style.backgroundColor = '#FFFFFF';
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
              borderTop: '1px solid #E2E8F0',
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#64748B',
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
                  color: '#94A3B8',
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
                    backgroundColor: h.word === currentWord ? '#FAF5FF' : '#F8FAFC',
                    border: '1px solid',
                    borderColor: h.word === currentWord ? '#E9D5FF' : '#E2E8F0',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 600, color: '#0F172A' }}>
                    {h.word}
                  </span>
                  <span style={{ fontSize: '9px', color: '#64748B' }}>
                    {h.partOfSpeech || 'concept'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sidebar Footer Badge */}
      <div
        style={{
          padding: '8px 12px',
          borderTop: '1px solid #F1F5F9',
          backgroundColor: '#FAF5FF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '9px',
          color: '#7E22CE',
          fontWeight: 600,
        }}
      >
        <span>⚡ Groq LPU High-Speed Inference</span>
        <span>BuildStackLab Assistant</span>
      </div>
    </div>
  );
};

export default GroqWordExplainerSidebar;
