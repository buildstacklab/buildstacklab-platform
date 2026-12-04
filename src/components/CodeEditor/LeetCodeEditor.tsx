import React, { useState, useRef, useMemo, useEffect, ChangeEvent } from 'react';
import { Code2, ChevronDown, Lock, RotateCcw } from 'lucide-react';
import Prism from 'prismjs';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-sql';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { ResetCodeModal } from '../Modal/ResetCodeModal';
import { LEETCODE_LANGUAGES } from '../../utils/starterTemplates';

interface LeetCodeEditorProps {
  code: string;
  setCode: (code: string) => void;
  language: string;
  setLanguage: (lang: string) => void;
  onResetToStarter?: () => void;
  saveStatus?: string;
  problemTitle?: string;
  readOnly?: boolean;
  languages?: string[];
}

const GRAMMAR_BY_LANGUAGE: Record<string, { grammar: Prism.Grammar | undefined; langName: string }> = {
  Java: { grammar: Prism.languages.java, langName: 'java' },
  'C++': { grammar: Prism.languages.cpp, langName: 'cpp' },
  Python3: { grammar: Prism.languages.python, langName: 'python' },
  JavaScript: { grammar: Prism.languages.javascript, langName: 'javascript' },
  TypeScript: { grammar: Prism.languages.typescript, langName: 'typescript' },
};

export const LeetCodeEditor: React.FC<LeetCodeEditorProps> = ({
  code,
  setCode,
  language,
  setLanguage,
  onResetToStarter,
  saveStatus: externalSaveStatus,
  problemTitle,
  readOnly = false,
  languages,
}) => {
  const languageOptions = languages && languages.length > 0 ? languages : Object.keys(LEETCODE_LANGUAGES);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [internalSavedStatus, setInternalSavedStatus] = useState('Saved');
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);

  const savedStatus = externalSaveStatus || internalSavedStatus;

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const markEditingThenSaved = () => {
    setInternalSavedStatus('Editing...');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setInternalSavedStatus('Saved'), 800);
  };

  const lines = useMemo(() => (code || '').split('\n'), [code]);
  const prismGrammar = useMemo(() => GRAMMAR_BY_LANGUAGE[language] || GRAMMAR_BY_LANGUAGE.Java, [language]);

  const escapeHtml = (raw: string) =>
    raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const highlightedCode = useMemo(() => {
    try {
      return prismGrammar.grammar ? Prism.highlight(code || '', prismGrammar.grammar, prismGrammar.langName) : escapeHtml(code || '');
    } catch (err) {
      console.warn('Prism highlighting fallback:', err);
      return escapeHtml(code || '');
    }
  }, [code, prismGrammar]);

  const updateCursorPosition = (textarea: HTMLTextAreaElement) => {
    const splitLines = textarea.value.substring(0, textarea.selectionStart).split('\n');
    setCursorPos({ line: splitLines.length, col: splitLines[splitLines.length - 1].length + 1 });
  };

  const { handleKeyDown } = useKeyboardShortcuts({
    code,
    setCode,
    textareaRef,
    updateCursorPosition,
    onChange: markEditingThenSaved,
  });

  const handleScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = scrollTop;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
  };

  const handleConfirmReset = () => {
    if (onResetToStarter) {
      onResetToStarter();
    } else {
      setCode(LEETCODE_LANGUAGES[language as keyof typeof LEETCODE_LANGUAGES] || '');
    }
    setInternalSavedStatus('Reset');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: '#262626', borderBottom: '1px solid #1a1a1a', fontFamily: "Menlo, Monaco, Consolas, 'Courier New', monospace", overflow: 'hidden' }}>
      <div style={{ height: '38px', backgroundColor: '#F7F6F5', borderBottom: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', padding: '0 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', fontSize: '12px', fontWeight: 700, color: '#000000', backgroundColor: '#FFFFFF', borderBottom: '2px solid #000000', borderRadius: '4px 4px 0 0' }}>
          <Code2 size={15} color="#000000" />
          <span>Solution</span>
        </div>
      </div>

      <div style={{ height: '34px', backgroundColor: '#F7F6F5', borderBottom: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px', fontSize: '12px', color: '#6B6966', userSelect: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <select
              value={language}
              disabled={readOnly}
              onChange={(e) => setLanguage(e.target.value)}
              style={{ backgroundColor: 'transparent', color: '#191919', border: 'none', outline: 'none', fontWeight: 700, fontSize: '12px', cursor: 'pointer', appearance: 'none', paddingRight: '16px' }}
            >
              {languageOptions.map((lang) => (
                <option key={lang} value={lang} style={{ backgroundColor: '#ffffff', color: '#191919' }}>
                  {lang}
                </option>
              ))}
            </select>
            <ChevronDown size={13} color="#191919" style={{ position: 'absolute', right: 0, pointerEvents: 'none' }} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#6B6966' }}>
            <Lock size={12} />
            <span>Autosave On</span>
          </div>
        </div>

        <button type="button" disabled={readOnly} onClick={() => setIsResetModalOpen(true)} title="Reset to default code definition" style={{ background: 'none', border: 'none', color: '#6B6966', cursor: readOnly ? 'default' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600 }}>
          <RotateCcw size={13} />
          <span>Reset</span>
        </button>
      </div>

      <div style={{ flex: 1, display: 'flex', position: 'relative', backgroundColor: '#262626', overflow: 'hidden' }}>
        <div
          ref={lineNumbersRef}
          style={{ width: '46px', backgroundColor: '#262626', color: '#6e7681', padding: '12px 10px 12px 0', textAlign: 'right', fontSize: '13px', lineHeight: '1.5', userSelect: 'none', overflowY: 'hidden', borderRight: '1px solid #333333', zIndex: 1 }}
        >
          {lines.map((_, i) => (
            <div key={i + 1} style={{ color: i + 1 === cursorPos.line ? '#d4d4d4' : '#6e7681' }}>
              {i + 1}
            </div>
          ))}
        </div>

        <div style={{ position: 'relative', flex: 1, height: '100%', overflow: 'hidden' }}>
          <pre ref={highlightRef} className="code-highlight-layer" aria-hidden="true">
            <code dangerouslySetInnerHTML={{ __html: highlightedCode + '\n' }} />
          </pre>

          <textarea
            ref={textareaRef}
            className="code-editor-textarea"
            value={code}
            readOnly={readOnly}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
              if (readOnly) return;
              setCode(e.target.value);
              updateCursorPosition(e.target);
              markEditingThenSaved();
            }}
            onKeyDown={(e) => {
              if (!readOnly) handleKeyDown(e);
            }}
            onScroll={handleScroll}
            onSelect={(e) => updateCursorPosition(e.currentTarget)}
            onClick={(e) => updateCursorPosition(e.currentTarget)}
            onKeyUp={(e) => updateCursorPosition(e.currentTarget)}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
          />
        </div>
      </div>

      <div style={{ height: '26px', backgroundColor: '#F8FAFC', borderTop: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px', fontSize: '11px', color: '#64748B', userSelect: 'none' }}>
        <span style={{ fontWeight: 600 }}>{savedStatus}</span>
        <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
      </div>

      <ResetCodeModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirm={handleConfirmReset}
        language={language}
        targetName={problemTitle}
      />
    </div>
  );
};

export default LeetCodeEditor;
