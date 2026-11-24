import React from 'react';
import { EditorHeaderProps } from './types';
import { getEditorStyles } from './styles/editorStyles';

export const EditorHeader: React.FC<EditorHeaderProps> = ({
  title,
  language,
  theme,
  copied,
  readOnly = false,
  onToggleTheme,
  onCopy,
  onClear,
  onRun,
}) => {
  const styles = getEditorStyles(theme);
  const isDark = theme === 'dark';

  return (
    <div style={styles.header}>
      {/* Window Controls & File Details */}
      <div style={styles.headerLeft}>
        <div style={styles.windowDots}>
          <div style={styles.dot('#ff5f56')} />
          <div style={styles.dot('#ffbd2e')} />
          <div style={styles.dot('#27c93f')} />
        </div>
        <span style={styles.title}>{title}</span>
        <span style={styles.langBadge}>{language}</span>
      </div>

      {/* Action Buttons */}
      <div style={styles.headerRight}>
        <button
          type="button"
          style={styles.button()}
          onClick={onToggleTheme}
          title="Toggle Theme"
        >
          {isDark ? '☀️ Light' : '🌙 Dark'}
        </button>

        <button
          type="button"
          style={styles.button()}
          onClick={onCopy}
          title="Copy Code"
        >
          {copied ? '✓ Copied!' : '📋 Copy'}
        </button>

        {!readOnly && (
          <button
            type="button"
            style={styles.button()}
            onClick={onClear}
            title="Clear Editor"
          >
            🗑️ Clear
          </button>
        )}

        <button
          type="button"
          style={styles.button(true)}
          onClick={onRun}
          title="Run Code"
        >
          ▶ Run
        </button>
      </div>
    </div>
  );
};

export default EditorHeader;
