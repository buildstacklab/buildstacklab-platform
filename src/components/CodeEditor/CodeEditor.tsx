import React from 'react';
import { CodeEditorProps } from './types';
import { useCodeEditor } from './hooks/useCodeEditor';
import { getEditorStyles } from './styles/editorStyles';
import EditorHeader from './EditorHeader';
import LineNumbers from './LineNumbers';
import EditorTextArea from './EditorTextArea';
import EditorStatusBar from './EditorStatusBar';

export const CodeEditor: React.FC<CodeEditorProps> = ({
  initialCode = `// Welcome to the Modular Code Editor!
function greet(name: string): string {
  return \`Hello, \${name}!\`;
}

console.log(greet("Developer"));
`,
  language = 'typescript',
  title = 'main.ts',
  theme = 'dark',
  readOnly = false,
  height = '420px',
  onChange,
  onRun,
}) => {
  const {
    code,
    lines,
    theme: currentTheme,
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
  } = useCodeEditor({
    initialCode,
    initialTheme: theme,
    onChange,
    onRun,
    language,
  });

  const styles = getEditorStyles(currentTheme, height);

  return (
    <div style={styles.container}>
      {/* 1. Header Toolbar */}
      <EditorHeader
        title={title}
        language={language}
        theme={currentTheme}
        copied={copied}
        readOnly={readOnly}
        onToggleTheme={toggleTheme}
        onCopy={handleCopy}
        onClear={handleClear}
        onRun={handleRun}
      />

      {/* 2. Main Editing Surface: Line Numbers + Text Area */}
      <div style={styles.editorBody}>
        <LineNumbers
          lineCount={lines.length}
          activeLine={cursorPos.line}
          theme={currentTheme}
          refProp={lineNumbersRef}
        />

        <EditorTextArea
          code={code}
          theme={currentTheme}
          readOnly={readOnly}
          textareaRef={textareaRef}
          onChange={handleCodeChange}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          onCursorMove={updateCursorPosition}
        />
      </div>

      {/* 3. Status Bar */}
      <EditorStatusBar
        line={cursorPos.line}
        col={cursorPos.col}
        lineCount={lines.length}
        charCount={code.length}
        language={language}
        theme={currentTheme}
      />
    </div>
  );
};

export default CodeEditor;
