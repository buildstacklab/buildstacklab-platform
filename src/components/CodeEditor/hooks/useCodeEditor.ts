import { useState, useRef, useEffect, ChangeEvent } from 'react';
import { ThemeType, CursorPosition } from '../types';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';

interface UseCodeEditorProps {
  initialCode: string;
  initialTheme: ThemeType;
  onChange?: (code: string) => void;
  onRun?: (code: string) => void;
  language: string;
}

export const useCodeEditor = ({
  initialCode,
  initialTheme,
  onChange,
  onRun,
  language,
}: UseCodeEditorProps) => {
  const [code, setCode] = useState<string>(initialCode);
  const [theme, setTheme] = useState<ThemeType>(initialTheme);
  const [copied, setCopied] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<CursorPosition>({ line: 1, col: 1 });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  // Sync external initialCode updates
  useEffect(() => {
    setCode(initialCode);
  }, [initialCode]);

  // Sync external initialTheme updates
  useEffect(() => {
    setTheme(initialTheme);
  }, [initialTheme]);

  const lines = code.split('\n');

  // Update line and column cursor positioning
  const updateCursorPosition = (textarea: HTMLTextAreaElement) => {
    const selStart = textarea.selectionStart;
    const textUpToCursor = textarea.value.substring(0, selStart);
    const splitLines = textUpToCursor.split('\n');
    const currentLine = splitLines.length;
    const currentCol = splitLines[splitLines.length - 1].length + 1;
    setCursorPos({ line: currentLine, col: currentCol });
  };

  // Keyboard shortcut hook
  const { handleKeyDown } = useKeyboardShortcuts({
    code,
    setCode,
    textareaRef,
    onChange,
    updateCursorPosition,
  });

  // Handle textarea text change
  const handleCodeChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const newCode = e.target.value;
    setCode(newCode);
    if (onChange) onChange(newCode);
    updateCursorPosition(e.target);
  };

  // Synchronize scroll between line numbers and editor
  const handleScroll = () => {
    if (textareaRef.current && lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  // Copy code to clipboard
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy code to clipboard:', err);
    }
  };

  // Toggle dark/light theme
  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Clear code
  const handleClear = () => {
    if (window.confirm('Clear all code in editor?')) {
      setCode('');
      if (onChange) onChange('');
    }
  };

  // Run execution
  const handleRun = () => {
    if (onRun) {
      onRun(code);
    } else {
      console.log(`[CodeEditor] Executing ${language} code:\n`, code);
      alert(`Running ${language} code (${lines.length} lines)... Check browser console!`);
    }
  };

  return {
    code,
    lines,
    theme,
    copied,
    cursorPos,
    textareaRef,
    lineNumbersRef,
    handleCodeChange,
    handleKeyDown,
    handleScroll,
    updateCursorPosition,
    handleCopy,
    toggleTheme,
    handleClear,
    handleRun,
  };
};
