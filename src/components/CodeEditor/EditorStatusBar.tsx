import React from 'react';
import { EditorStatusBarProps } from './types';
import { getEditorStyles } from './styles/editorStyles';

export const EditorStatusBar: React.FC<EditorStatusBarProps> = ({
  line,
  col,
  lineCount,
  charCount,
  language,
  theme,
}) => {
  const styles = getEditorStyles(theme);

  return (
    <div style={styles.statusBar}>
      <div style={styles.statusSection}>
        <span>Ln {line}, Col {col}</span>
        <span>{lineCount} lines</span>
        <span>{charCount} characters</span>
      </div>
      <div style={styles.statusSection}>
        <span>UTF-8</span>
        <span>Spaces: 2</span>
        <span>{language.toUpperCase()}</span>
      </div>
    </div>
  );
};

export default EditorStatusBar;
