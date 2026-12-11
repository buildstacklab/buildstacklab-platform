import React, { useCallback, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import api, { type TeachingBoardLessonDto } from '../../services/api';
import {
  buildWhiteboardRequestFromChat,
  extractDocumentInput,
} from '../../utils/documentTextExtract';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { WhiteboardVideoPlayer } from '../Common/WhiteboardVideoPlayer';
import { SavedWhiteboardLibrary } from '../WhiteboardLibrary/SavedWhiteboardLibrary';

interface AttachedDoc {
  fileName: string;
  title: string;
  text: string;
  pageCount?: number;
}

interface SessionBoardEntry {
  id: string;
  title: string;
  topic: string;
  contentContext: string;
  sourceLabel?: string;
  lesson: TeachingBoardLessonDto;
}

interface WhiteboardChatStudioProps {
  onBack: () => void;
}

const STARTER_PROMPTS = [
  'Draw a pulley with hanging weight and derive tension & acceleration',
  'Visualize a 5x5 BFS shortest-path maze with obstacles and transitions',
  'Sketch a microservices architecture: User -> CDN -> API -> Queue -> Postgres',
  'Plot f(x) = x^2 and its tangent line at x = 1 with shaded integral area [0, 2]',
];

/**
 * Clean distraction-free full-screen AI Whiteboard page:
 * accepts uploaded PDFs or pasted text/prompts via a minimal chat box, then renders
 * the interactive live whiteboard directly inside the same viewport.
 */
export const WhiteboardChatStudio: React.FC<WhiteboardChatStudioProps> = ({ onBack }) => {
  const [promptText, setPromptText] = useState('');
  const [attachedDoc, setAttachedDoc] = useState<AttachedDoc | null>(null);
  const [targetMinutes, setTargetMinutes] = useState<number>(4);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSavedModal, setShowSavedModal] = useState(false);

  const [sessionBoards, setSessionBoards] = useState<SessionBoardEntry[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeBoard = sessionBoards.find((b) => b.id === activeBoardId) ?? null;

  const handleFileSelected = useCallback(async (file: File | undefined | null) => {
    if (!file) return;
    setErrorMsg(null);
    setIsExtractingFile(true);
    try {
      const extracted = await extractDocumentInput(file);
      setAttachedDoc({
        fileName: extracted.fileName,
        title: extracted.title,
        text: extracted.text,
        pageCount: extracted.pageCount,
      });
      setActiveBoardId(null);
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read that file.');
    } finally {
      setIsExtractingFile(false);
    }
  }, []);

  const handleGenerate = useCallback(async (overridePrompt?: string) => {
    if (isExtractingFile || isGenerating) return;
    const textInput = (overridePrompt !== undefined ? overridePrompt : promptText).trim();
    if (!attachedDoc && !textInput) {
      setErrorMsg('Upload a PDF/text file or paste notes/a prompt first.');
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const payload = buildWhiteboardRequestFromChat({
        fileName: attachedDoc?.fileName,
        fileText: attachedDoc?.text,
        promptText: textInput,
        targetMinutes,
      });

      const lesson = await api.generateTeachingBoardLesson(payload);
      if (!lesson || !lesson.steps || lesson.steps.length === 0) {
        setErrorMsg('Could not generate whiteboard scenes cleanly. Please try again.');
        return;
      }

      const newEntry: SessionBoardEntry = {
        id: `wb_${Date.now()}`,
        title: lesson.title || payload.title,
        topic: payload.topic,
        contentContext: payload.content,
        sourceLabel: attachedDoc?.fileName,
        lesson,
      };
      setSessionBoards((prev) => [newEntry, ...prev].slice(0, 12));
      setActiveBoardId(newEntry.id);
      setPromptText('');
      setAttachedDoc(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Whiteboard generation failed. Please retry.');
    } finally {
      setIsGenerating(false);
    }
  }, [attachedDoc, promptText, targetMinutes, isExtractingFile, isGenerating]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleGenerate();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setPromptText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(54, el.scrollHeight))}px`;
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileSelected(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFile = e.clipboardData?.files?.[0];
    if (pastedFile) {
      e.preventDefault();
      void handleFileSelected(pastedFile);
    }
  };

  const canSend = (Boolean(attachedDoc) || promptText.trim().length > 0) && !isExtractingFile && !isGenerating;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
      style={{
        height: '100vh',
        width: '100vw',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: activeBoard ? '#0E0E11' : '#F7F6F5',
        color: activeBoard ? '#F4F4F5' : '#191919',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv,.json,.py,.java,.ts,.js,application/pdf,text/plain"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
        style={{ display: 'none' }}
      />

      {isDragOver && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99995,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              color: '#0F172A',
              borderRadius: '16px',
              padding: '28px 36px',
              border: '2px dashed #2563EB',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            }}
          >
            <UploadCloud size={32} color="#2563EB" />
            <div style={{ fontSize: '15px', fontWeight: 700 }}>Drop PDF or Text File Here</div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>Text is extracted cleanly to generate your whiteboard</div>
          </div>
        </div>
      )}

      {activeBoard ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <WhiteboardVideoPlayer
            key={activeBoard.id}
            lesson={activeBoard.lesson}
            title={activeBoard.title}
            autoPlayOnLessonChange={true}
            contentContext={activeBoard.contentContext}
            saveContext={{
              sourceType: activeBoard.sourceLabel ? 'PDF_LESSON' : 'CUSTOM',
              topic: activeBoard.topic,
            }}
            headerLeft={
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={onBack}
                  title="Return to Learning Hub"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    backgroundColor: '#1C1C22',
                    border: '1px solid #2A2A33',
                    color: '#E4E4E7',
                    borderRadius: '6px',
                    padding: '5px 9px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBoardId(null)}
                  title="Upload another PDF or enter a new prompt"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #FFFFFF',
                    color: '#000000',
                    borderRadius: '6px',
                    padding: '5px 10px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={13} />
                  <span>New PDF / Chat</span>
                </button>
                {sessionBoards.length > 1 && (
                  <select
                    value={activeBoard.id}
                    onChange={(e) => setActiveBoardId(e.target.value)}
                    aria-label="Switch session whiteboard"
                    style={{
                      backgroundColor: '#1C1C22',
                      border: '1px solid #2A2A33',
                      borderRadius: '6px',
                      padding: '5px 8px',
                      fontSize: '11.5px',
                      color: '#F4F4F5',
                      maxWidth: '210px',
                    }}
                  >
                    {sessionBoards.map((b) => (
                      <option key={b.id} value={b.id} style={{ backgroundColor: '#141418' }}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                )}
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#F4F4F5',
                    maxWidth: '260px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activeBoard.title}
                </span>
                {activeBoard.sourceLabel && (
                  <span
                    style={{
                      fontSize: '10.5px',
                      color: '#A1A1AA',
                      backgroundColor: '#1C1C22',
                      border: '1px solid #27272A',
                      borderRadius: '99px',
                      padding: '2px 8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <FileText size={11} />
                    {activeBoard.sourceLabel}
                  </span>
                )}
              </div>
            }
          />
        </div>
      ) : (
        <>
          <header
            style={{
              height: '56px',
              backgroundColor: '#FFFFFF',
              borderBottom: '1px solid #E3E1DE',
              padding: '0 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                type="button"
                onClick={onBack}
                className="bsl-btn bsl-btn-secondary"
                style={{ padding: '6px 11px', fontSize: '12px', fontWeight: 600 }}
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
              <BuildStackLabLogo size={26} showBadge={false} />
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '99px',
                  backgroundColor: '#FFFBEB',
                  color: '#92400E',
                  border: '1px solid #FDE68A',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Sparkles size={12} color="#D97706" />
                AI Whiteboard Studio
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {sessionBoards.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveBoardId(sessionBoards[0].id)}
                  className="bsl-btn bsl-btn-secondary"
                  style={{ padding: '6px 12px', fontSize: '12px', fontWeight: 600 }}
                >
                  <span>Resume Last Board</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSavedModal(true)}
                className="bsl-btn bsl-btn-secondary"
                style={{ padding: '6px 12px', fontSize: '12px', fontWeight: 600 }}
              >
                <BookOpen size={13} />
                <span>Saved Boards</span>
              </button>
            </div>
          </header>

          <main
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px 20px 36px',
              overflowY: 'auto',
            }}
          >
            <div style={{ width: '100%', maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div style={{ textAlign: 'center', padding: '0 12px' }}>
                <h1
                  style={{
                    margin: '0 0 8px 0',
                    fontSize: '28px',
                    fontWeight: 800,
                    letterSpacing: '-0.025em',
                    color: '#111827',
                  }}
                >
                  Drop a PDF or paste text to teach it live
                </h1>
                <p style={{ margin: 0, fontSize: '14px', color: '#57534E', lineHeight: 1.5 }}>
                  Upload any PDF, paste notes or code, or ask to draw a diagram, math plot, grid, or physics scene — hit Enter to start.
                </p>
              </div>

              {/* Minimal Chat Composer */}
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #D6D3CE',
                  borderRadius: '18px',
                  boxShadow: '0 12px 32px rgba(15, 23, 42, 0.06)',
                  padding: '14px 16px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                {attachedDoc && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      alignSelf: 'flex-start',
                      backgroundColor: '#F1F5F9',
                      border: '1px solid #CBD5E1',
                      borderRadius: '10px',
                      padding: '6px 10px',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: '#0F172A',
                    }}
                  >
                    <FileText size={14} color="#DC2626" />
                    <span>{attachedDoc.fileName}</span>
                    <span style={{ fontWeight: 500, color: '#64748B' }}>
                      {attachedDoc.pageCount ? `${attachedDoc.pageCount}p • ` : ''}
                      {attachedDoc.text.length.toLocaleString()} chars
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachedDoc(null)}
                      aria-label="Remove attached document"
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: '2px',
                        cursor: 'pointer',
                        color: '#64748B',
                        display: 'flex',
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  value={promptText}
                  onChange={handleTextareaChange}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  disabled={isGenerating}
                  rows={2}
                  placeholder={
                    attachedDoc
                      ? 'Optional focus prompt (e.g. "Walk through Section 3 step-by-step") — press Enter to generate...'
                      : 'Paste text, code, or ask anything... (Press Enter to draw on whiteboard, Shift+Enter for newline)'
                  }
                  style={{
                    width: '100%',
                    minHeight: '56px',
                    maxHeight: '220px',
                    border: 'none',
                    outline: 'none',
                    resize: 'none',
                    fontSize: '14.5px',
                    lineHeight: 1.55,
                    color: '#111827',
                    backgroundColor: 'transparent',
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    paddingTop: '4px',
                    borderTop: '1px solid #F1EFEA',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isExtractingFile || isGenerating}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        backgroundColor: '#F7F6F5',
                        border: '1px solid #E3E1DE',
                        borderRadius: '99px',
                        padding: '6px 12px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#191919',
                        cursor: isExtractingFile || isGenerating ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {isExtractingFile ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
                      <span>{isExtractingFile ? 'Reading file...' : 'Upload PDF / Text'}</span>
                    </button>

                    <select
                      value={targetMinutes}
                      onChange={(e) => setTargetMinutes(Number(e.target.value))}
                      disabled={isGenerating}
                      aria-label="Lesson depth"
                      style={{
                        backgroundColor: '#F7F6F5',
                        border: '1px solid #E3E1DE',
                        borderRadius: '99px',
                        padding: '6px 10px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#44403C',
                        cursor: 'pointer',
                      }}
                    >
                      <option value={3}>Quick (3 min)</option>
                      <option value={4}>Standard (4 min)</option>
                      <option value={6}>Deep (6 min)</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    disabled={!canSend}
                    title="Generate Whiteboard (Enter)"
                    aria-label="Generate Whiteboard"
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      border: 'none',
                      backgroundColor: canSend ? '#000000' : '#D6D3CE',
                      color: '#FFFFFF',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: canSend ? 'pointer' : 'not-allowed',
                      flexShrink: 0,
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    {isGenerating ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={17} />}
                  </button>
                </div>
              </div>

              {isGenerating && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E3E1DE',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: '#1E293B',
                  }}
                >
                  <Loader2 size={15} className="animate-spin" color="#2563EB" />
                  <span>Designing interactive visuals &amp; voice walkthrough on your whiteboard...</span>
                </div>
              )}

              {errorMsg && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '10px',
                    backgroundColor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    color: '#991B1B',
                    fontSize: '12.5px',
                    fontWeight: 500,
                  }}
                >
                  {errorMsg}
                </div>
              )}

              {/* Subtle quick-start prompts */}
              {!isGenerating && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
                  {STARTER_PROMPTS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setPromptText(example);
                        void handleGenerate(example);
                      }}
                      style={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E3E1DE',
                        borderRadius: '99px',
                        padding: '6px 12px',
                        fontSize: '11.5px',
                        color: '#44403C',
                        cursor: 'pointer',
                      }}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </main>
        </>
      )}

      {showSavedModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99990,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
          onClick={() => setShowSavedModal(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '1120px',
              maxHeight: '88vh',
              backgroundColor: '#F7F6F5',
              borderRadius: '12px',
              border: '1px solid #E3E1DE',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '12px 18px',
                backgroundColor: '#FFFFFF',
                borderBottom: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>Saved Whiteboards</span>
              <button
                type="button"
                onClick={() => setShowSavedModal(false)}
                aria-label="Close Saved Whiteboards"
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer', display: 'flex' }}
              >
                <X size={18} />
              </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
              <SavedWhiteboardLibrary />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WhiteboardChatStudio;
