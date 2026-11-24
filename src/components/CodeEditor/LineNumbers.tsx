import React from 'react';
import { LineNumbersProps } from './types';
import { getEditorStyles } from './styles/editorStyles';

export const LineNumbers: React.FC<LineNumbersProps> = ({
  lineCount,
  activeLine,
  theme,
  refProp,
}) => {
  const styles = getEditorStyles(theme);

  return (
    <div ref={refProp} style={styles.lineNumbers}>
      {Array.from({ length: lineCount }, (_, index) => {
        const lineNum = index + 1;
        const isActive = lineNum === activeLine;
        return (
          <div key={lineNum} style={styles.lineNumber(isActive)}>
            {lineNum}
          </div>
        );
      })}
    </div>
  );
};

export default LineNumbers;
