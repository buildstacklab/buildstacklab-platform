import { KeyboardEvent, RefObject } from 'react';

interface UseKeyboardShortcutsProps {
  code: string;
  setCode: (code: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange?: (code: string) => void;
  updateCursorPosition: (textarea: HTMLTextAreaElement) => void;
}

const OPEN_TO_CLOSE_PAIRS: Record<string, string> = {
  '(': ')',
  '{': '}',
  '[': ']',
  '"': '"',
  "'": "'",
  '`': '`',
};

const CLOSING_CHARS = new Set([')', '}', ']', '"', "'", '`']);

export const useKeyboardShortcuts = ({
  code: _code,
  setCode,
  textareaRef,
  onChange,
  updateCursorPosition,
}: UseKeyboardShortcutsProps) => {
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Do not interfere with system or browser shortcuts (e.g. Ctrl+C, Ctrl+V, Ctrl+Z, Ctrl+A)
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    const currentCode = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    // Helper to apply code changes and place cursor
    const applyChange = (newCode: string, targetStart: number, targetEnd: number = targetStart) => {
      textarea.value = newCode;
      textarea.selectionStart = targetStart;
      textarea.selectionEnd = targetEnd;
      setCode(newCode);
      if (onChange) onChange(newCode);
      setTimeout(() => {
        textarea.selectionStart = targetStart;
        textarea.selectionEnd = targetEnd;
        updateCursorPosition(textarea);
      }, 0);
    };

    // Helper to advance cursor without code mutation
    const moveCursor = (targetPos: number) => {
      textarea.selectionStart = textarea.selectionEnd = targetPos;
      setTimeout(() => {
        textarea.selectionStart = textarea.selectionEnd = targetPos;
        updateCursorPosition(textarea);
      }, 0);
    };

    // 1. AUTO-CLOSE OPENING BRACKETS & QUOTES: ( { [ " ' `
    if (e.key in OPEN_TO_CLOSE_PAIRS) {
      const openChar = e.key;
      const closeChar = OPEN_TO_CLOSE_PAIRS[openChar];

      // A. If text is highlighted, wrap the selected block in matching pair
      if (start !== end) {
        e.preventDefault();
        const selectedText = currentCode.substring(start, end);
        const newCode = currentCode.substring(0, start) + openChar + selectedText + closeChar + currentCode.substring(end);
        applyChange(newCode, start + 1, end + 1);
        return;
      }

      // B. Quote-specific handling
      if (openChar === '"' || openChar === "'" || openChar === '`') {
        // If cursor is immediately before identical quote, step over it
        if (currentCode[start] === openChar) {
          e.preventDefault();
          moveCursor(start + 1);
          return;
        }
        // If previous character is alphanumeric (like English contraction "don't"), insert single quote
        const prevChar = start > 0 ? currentCode[start - 1] : '';
        if (openChar === "'" && /\w/.test(prevChar)) {
          return; // Let browser type normal single apostrophe
        }
      }

      // C. Standard bracket/parenthesis auto-close: type '(' -> '()' with cursor between
      e.preventDefault();
      const newCode = currentCode.substring(0, start) + openChar + closeChar + currentCode.substring(end);
      applyChange(newCode, start + 1);
      return;
    }

    // 2. OVERTYPE CLOSING BRACKETS: ) } ] " ' `
    if (CLOSING_CHARS.has(e.key)) {
      if (start === end && currentCode[start] === e.key) {
        e.preventDefault();
        moveCursor(start + 1);
        return;
      }
    }

    // 3. BACKSPACE: Delete both matching brackets/quotes when cursor is directly between them
    if (e.key === 'Backspace') {
      if (start === end && start > 0) {
        const prevChar = currentCode[start - 1];
        const nextChar = currentCode[start];
        if (OPEN_TO_CLOSE_PAIRS[prevChar] === nextChar) {
          e.preventDefault();
          const newCode = currentCode.substring(0, start - 1) + currentCode.substring(start + 1);
          applyChange(newCode, start - 1);
          return;
        }
      }
    }

    // 4. ENTER: Smart indentation & bracket expansion
    if (e.key === 'Enter') {
      // A. Between matching brackets (e.g. {|} or (|) or [|])
      if (
        start === end &&
        start > 0 &&
        OPEN_TO_CLOSE_PAIRS[currentCode[start - 1]] === currentCode[start]
      ) {
        e.preventDefault();
        const lineBefore = currentCode.substring(0, start - 1).split('\n').pop() || '';
        const baseIndent = (lineBefore.match(/^(\s*)/) || [''])[0];
        const extraIndent = '    '; // 4 spaces standard
        const newCode =
          currentCode.substring(0, start) +
          '\n' +
          baseIndent +
          extraIndent +
          '\n' +
          baseIndent +
          currentCode.substring(start);
        applyChange(newCode, start + 1 + baseIndent.length + extraIndent.length);
        return;
      }

      // B. Normal Enter: maintain previous line's indent, plus extra indent if line ends with { or : or (
      const startPos = textarea.selectionStart;
      const currentLineText = currentCode.substring(0, startPos).split('\n').pop() || '';
      const baseIndentMatch = currentLineText.match(/^(\s*)/);
      const baseIndent = baseIndentMatch ? baseIndentMatch[1] : '';
      const trimmed = currentLineText.trim();
      const extraIndent =
        trimmed.endsWith('{') || trimmed.endsWith(':') || trimmed.endsWith('(') || trimmed.endsWith('[')
          ? '    '
          : '';
      const indent = baseIndent + extraIndent;

      if (indent.length > 0 || currentCode.substring(startPos).length > 0) {
        e.preventDefault();
        const newCode = currentCode.substring(0, startPos) + '\n' + indent + currentCode.substring(startPos);
        applyChange(newCode, startPos + 1 + indent.length);
        return;
      }
    }

    // 5. TAB / SHIFT+TAB: Indentation & Outdentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const tabSpaces = '    '; // 4 spaces standard for coding editors

      if (start === end) {
        // Single cursor insertion
        const newCode = currentCode.substring(0, start) + tabSpaces + currentCode.substring(end);
        applyChange(newCode, start + tabSpaces.length);
      } else {
        // Multi-line block indent/outdent
        const before = currentCode.substring(0, start);
        const selected = currentCode.substring(start, end);
        const after = currentCode.substring(end);

        if (e.shiftKey) {
          // Outdent
          const outdented = selected
            .split('\n')
            .map((line) => {
              if (line.startsWith('    ')) return line.substring(4);
              if (line.startsWith('  ')) return line.substring(2);
              if (line.startsWith(' ')) return line.substring(1);
              return line;
            })
            .join('\n');
          const newCode = before + outdented + after;
          applyChange(newCode, start, start + outdented.length);
        } else {
          // Indent
          const indented = selected
            .split('\n')
            .map((line) => tabSpaces + line)
            .join('\n');
          const newCode = before + indented + after;
          applyChange(newCode, start, start + indented.length);
        }
      }
    }
  };

  return { handleKeyDown };
};

export default useKeyboardShortcuts;
