import React from 'react';
import { EditorTextAreaProps } from './types';
import { getEditorStyles } from './styles/editorStyles';

export const EditorTextArea: React.FC<EditorTextAreaProps> = ({
  code,
  theme,
  readOnly = false,
  textareaRef,
  onChange,
  onKeyDown,
  onScroll,
  onCursorMove,
}) => {
  const styles = getEditorStyles(theme);

  return (
    <textarea
      ref={textareaRef}
      style={styles.textarea}
      value={code}
      readOnly={readOnly}
      spellCheck={false}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      onChange={onChange}
      onKeyDown={onKeyDown}
      onScroll={onScroll}
      onSelect={(e) => onCursorMove(e.currentTarget)}
      onClick={(e) => onCursorMove(e.currentTarget)}
      onKeyUp={(e) => onCursorMove(e.currentTarget)}
    />
  );
};

export default EditorTextArea;
