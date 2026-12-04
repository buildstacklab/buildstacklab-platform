import React from 'react';
import { formatMathText } from '../../utils/mathText';

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const normalized = text
    .replace(/<code>(.*?)<\/code>/gi, '`$1`')
    .replace(/<strong>(.*?)<\/strong>/gi, '**$1**')
    .replace(/<b>(.*?)<\/b>/gi, '**$1**')
    .replace(/<em>(.*?)<\/em>/gi, '*$1*')
    .replace(/<i>(.*?)<\/i>/gi, '*$1*');

  const tokenRegex = /(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  return normalized.split(tokenRegex).map((part, index) => {
    if (part.startsWith('$$') && part.endsWith('$$') && part.length >= 4) {
      return (
        <div
          key={index}
          style={{
            margin: '12px auto',
            padding: '8px 16px',
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            borderRadius: '6px',
            textAlign: 'center',
            color: '#191919',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '13px',
            fontWeight: 600,
            letterSpacing: '0.3px',
            width: 'fit-content',
            maxWidth: '100%',
            overflowX: 'auto',
          }}
        >
          {formatMathText(part.slice(2, -2).trim())}
        </div>
      );
    }

    if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
      return (
        <span key={index} className="pd-inline-code" style={{ fontSize: '12.5px', fontWeight: 600, display: 'inline-block', margin: '0 2px' }}>
          {formatMathText(part.slice(1, -1).trim())}
        </span>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={index} className="pd-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={index} style={{ color: '#000000', fontWeight: 600 }}>
          {renderInlineMarkdown(part.slice(2, -2))}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={index} style={{ color: '#6B6966' }}>
          {renderInlineMarkdown(part.slice(1, -1))}
        </em>
      );
    }

    return part;
  });
}

export const FormattedDescription: React.FC<{ text?: string }> = ({ text }) => {
  if (!text || !text.trim()) {
    return (
      <div style={{ color: '#8a8a8a', fontStyle: 'italic', marginBottom: '20px' }}>
        No description provided for this problem.
      </div>
    );
  }

  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  return (
    <div style={{ color: '#191919', fontSize: '13.5px', marginBottom: '24px' }}>
      {paragraphs.map((para, pIdx) => (
        <p key={pIdx} style={{ margin: pIdx === paragraphs.length - 1 ? 0 : '0 0 14px 0', lineHeight: '1.65' }}>
          {para.split('\n').map((line, lIdx) => (
            <React.Fragment key={lIdx}>
              {lIdx > 0 && <br />}
              {renderInlineMarkdown(line)}
            </React.Fragment>
          ))}
        </p>
      ))}
    </div>
  );
};
