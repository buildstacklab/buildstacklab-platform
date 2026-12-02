import React, { useState, useRef, useMemo, ChangeEvent } from 'react';
import {
  Code2,
  ChevronDown,
  Lock,
  AlignLeft,
  Bookmark,
  RotateCcw,
  Undo2,
  Maximize2,
} from 'lucide-react';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import Prism from 'prismjs';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-sql';
import { ResetCodeModal } from '../Modal/ResetCodeModal';

export const LEETCODE_LANGUAGES = {
  Java: `class Solution {
    public int solve() {
        // Write your solution here
        return 0;
    }
}`,
  'C++': `class Solution {
public:
    int solve() {
        // Write your solution here
        return 0;
    }
};`,
  Python3: `class Solution:
    def solve(self):
        # Write your solution here
        pass`,
  JavaScript: `/**
 * @return {number}
 */
var solve = function() {
    // Write your solution here
};`,
  TypeScript: `function solve(): number {
    // Write your solution here
    return 0;
};`,
};

interface LeetCodeEditorProps {
  code: string;
  setCode: (code: string) => void;
  language: string;
  setLanguage: (lang: string) => void;
  onResetToStarter?: () => void;
  saveStatus?: string;
  problemTitle?: string;
}

export const LeetCodeEditor: React.FC<LeetCodeEditorProps> = ({
  code,
  setCode,
  language,
  setLanguage,
  onResetToStarter,
  saveStatus: externalSaveStatus,
  problemTitle,
}) => {
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [internalSavedStatus, setInternalSavedStatus] = useState('Saved');
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedStatus = externalSaveStatus || internalSavedStatus;

  const markEditingThenSaved = () => {
    setInternalSavedStatus('Editing...');
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => setInternalSavedStatus('Saved'), 800);
  };
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);

  const lines = (code || '').split('\n');

  // Map display language to Prism language grammar
  const prismGrammar = useMemo(() => {
    switch (language) {
      case 'Java':
        return { grammar: Prism.languages.java, langName: 'java' };
      case 'C++':
        return { grammar: Prism.languages.cpp, langName: 'cpp' };
      case 'Python3':
        return { grammar: Prism.languages.python, langName: 'python' };
      case 'JavaScript':
        return { grammar: Prism.languages.javascript, langName: 'javascript' };
      case 'TypeScript':
        return { grammar: Prism.languages.typescript, langName: 'typescript' };
      default:
        return { grammar: Prism.languages.java, langName: 'java' };
    }
  }, [language]);

  // Compute live highlighted HTML tokens
  const highlightedCode = useMemo(() => {
    try {
      if (prismGrammar.grammar) {
        return Prism.highlight(code || '', prismGrammar.grammar, prismGrammar.langName);
      }
      return code || '';
    } catch (err) {
      console.warn('Prism highlighting fallback:', err);
      return code || '';
    }
  }, [code, prismGrammar]);

  const updateCursorPosition = (textarea: HTMLTextAreaElement) => {
    const selStart = textarea.selectionStart;
    const textUpToCursor = textarea.value.substring(0, selStart);
    const splitLines = textUpToCursor.split('\n');
    setCursorPos({
      line: splitLines.length,
      col: splitLines[splitLines.length - 1].length + 1,
    });
  };

  const { handleKeyDown } = useKeyboardShortcuts({
    code,
    setCode,
    textareaRef,
    updateCursorPosition,
    onChange: markEditingThenSaved,
  });

  const handleScroll = () => {
    if (textareaRef.current) {
      const top = textareaRef.current.scrollTop;
      const left = textareaRef.current.scrollLeft;

      if (lineNumbersRef.current) {
        lineNumbersRef.current.scrollTop = top;
      }
      if (highlightRef.current) {
        highlightRef.current.scrollTop = top;
        highlightRef.current.scrollLeft = left;
      }
    }
  };

  const handleReset = () => {
    setIsResetModalOpen(true);
  };

  const handleConfirmReset = () => {
    if (onResetToStarter) {
      onResetToStarter();
      setInternalSavedStatus('Reset');
      return;
    }
    const template = LEETCODE_LANGUAGES[language as keyof typeof LEETCODE_LANGUAGES] || '';
    setCode(template);
    setInternalSavedStatus('Reset');
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      backgroundColor: '#262626',
      borderBottom: '1px solid #1a1a1a',
      fontFamily: "Menlo, Monaco, Consolas, 'Courier New', monospace",
      overflow: 'hidden',
    }}>
      {/* 1. Main Tab Header: </> Code */}
      <div style={{
        height: '38px',
        backgroundColor: '#F7F6F5',
        borderBottom: '1px solid #E3E1DE',
        display: 'flex',
        alignItems: 'center',
        padding: '0 8px',
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '7px 14px',
          fontSize: '12px',
          fontWeight: 700,
          color: '#000000',
          backgroundColor: '#FFFFFF',
          borderBottom: '2px solid #000000',
          borderRadius: '4px 4px 0 0',
        }}>
          <Code2 size={15} color="#000000" />
          <span>Solution</span>
        </div>
      </div>

      {/* 2. Secondary Sub-Bar: Language Dropdown, Auto & Editor Actions */}
      <div style={{
        height: '34px',
        backgroundColor: '#F7F6F5',
        borderBottom: '1px solid #E3E1DE',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 12px',
        fontSize: '12px',
        color: '#6B6966',
        userSelect: 'none',
      }}>
        {/* Left: Language Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
              }}
              style={{
                backgroundColor: 'transparent',
                color: '#191919',
                border: 'none',
                outline: 'none',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
                appearance: 'none',
                paddingRight: '16px',
              }}
            >
              {Object.keys(LEETCODE_LANGUAGES).map((lang) => (
                <option key={lang} value={lang} style={{ backgroundColor: '#ffffff', color: '#191919' }}>
                  {lang}
                </option>
              ))}
            </select>
            <ChevronDown size={13} color="#191919" style={{ position: 'absolute', right: 0, pointerEvents: 'none' }} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#6B6966', cursor: 'pointer' }}>
            <Lock size={12} />
            <span>Autosave On</span>
          </div>
        </div>

        {/* Right Action Icons: Notes, Bookmark, Reset, Undo, Maximize */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button type="button" title="Format Code" style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer' }}>
            <AlignLeft size={14} />
          </button>
          <button type="button" title="Bookmark Solution" style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer' }}>
            <Bookmark size={14} />
          </button>
          <button type="button" onClick={handleReset} title="Reset to default code definition" style={{ background: 'none', border: 'none', color: '#6B6966', cursor: 'pointer' }}>
            <RotateCcw size={14} />
          </button>
          <button type="button" title="Undo" style={{ background: 'none', border: 'none', color: '#8a8a8a', cursor: 'pointer' }}>
            <Undo2 size={14} />
          </button>
          <button type="button" title="Full Screen" style={{ background: 'none', border: 'none', color: '#8a8a8a', cursor: 'pointer' }}>
            <Maximize2 size={14} />
          </button>
        </div>
      </div>

      {/* 3. Editor Body: Line Numbers + Syntax Highlighted Pre + Transparent Interactive Textarea */}
      <div style={{
        flex: 1,
        display: 'flex',
        position: 'relative',
        backgroundColor: '#262626',
        overflow: 'hidden',
      }}>
        {/* Line Numbers */}
        <div
          ref={lineNumbersRef}
          style={{
            width: '46px',
            backgroundColor: '#262626',
            color: '#6e7681',
            padding: '12px 10px 12px 0',
            textAlign: 'right',
            fontSize: '13px',
            lineHeight: '1.5',
            userSelect: 'none',
            overflowY: 'hidden',
            borderRight: '1px solid #333333',
            zIndex: 1,
          }}
        >
          {lines.map((_, i) => (
            <div key={i + 1} style={{ color: i + 1 === cursorPos.line ? '#d4d4d4' : '#6e7681' }}>
              {i + 1}
            </div>
          ))}
        </div>

        {/* Dual-Layer Code Area */}
        <div style={{
          position: 'relative',
          flex: 1,
          height: '100%',
          overflow: 'hidden',
        }}>
          {/* Layer 1: Colored Syntax Highlight Pre/Code */}
          <pre
            ref={highlightRef}
            className="code-highlight-layer"
            aria-hidden="true"
          >
            <code
              dangerouslySetInnerHTML={{ __html: highlightedCode + '\n' }}
            />
          </pre>

          {/* Layer 2: Transparent Interactive Textarea */}
          <textarea
            ref={textareaRef}
            className="code-editor-textarea"
            value={code}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
              setCode(e.target.value);
              updateCursorPosition(e.target);
              markEditingThenSaved();
            }}
            onKeyDown={handleKeyDown}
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

      {/* 4. Editor Footer: Saved & Ln/Col (Coursera Style) */}
      <div style={{
        height: '26px',
        backgroundColor: '#F8FAFC',
        borderTop: '1px solid #E2E8F0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 12px',
        fontSize: '11px',
        color: '#64748B',
        userSelect: 'none',
      }}>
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
