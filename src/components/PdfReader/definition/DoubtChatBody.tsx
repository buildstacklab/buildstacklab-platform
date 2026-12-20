import React from 'react';
import { Loader2, MessageSquare } from 'lucide-react';
import type { ChatMessageDto } from '../../../services/api';
import { formatMathText } from '../../../utils/mathText';
import { PresetDoubtChips } from './PresetDoubtChips';

function renderInline(text: string): React.ReactNode[] {
  const tokenRe = /(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|`[^`]+`|\*\*[^*]+\*\*)/g;
  return text.split(tokenRe).map((part, idx) => {
    if ((part.startsWith('\\(') && part.endsWith('\\)')) || (part.startsWith('\\[') && part.endsWith('\\]'))) {
      return (
        <code
          key={idx}
          style={{
            padding: '1px 5px',
            borderRadius: '4px',
            backgroundColor: '#27272A',
            color: '#FDE68A',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '11.5px',
          }}
        >
          {formatMathText(part.slice(2, -2).trim())}
        </code>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          style={{
            padding: '1px 5px',
            borderRadius: '4px',
            backgroundColor: '#27272A',
            color: '#93C5FD',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '11.5px',
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} style={{ color: '#FFFFFF', fontWeight: 600 }}>
          {renderInline(part.slice(2, -2))}
        </strong>
      );
    }
    return part;
  });
}

export function renderCopilotMessage(content: string): React.ReactNode {
  const blocks = content.split(/(```[\s\S]*?```)/g).filter(Boolean);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const code = block.replace(/^```[^\n]*\n?/, '').replace(/```$/, '').trim();
          return (
            <pre
              key={bIdx}
              style={{
                margin: 0,
                padding: '8px 10px',
                borderRadius: '6px',
                backgroundColor: '#09090B',
                border: '1px solid #27272A',
                color: '#E2E8F0',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '11px',
                lineHeight: 1.45,
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
              }}
            >
              {code}
            </pre>
          );
        }
        return block
          .split('\n')
          .filter((line) => !/^\s*---+\s*$/.test(line))
          .map((line, lIdx) => {
            const trimmed = line.trim();
            if (!trimmed) return null;
            if (/^#{1,4}\s+/.test(trimmed)) {
              return (
                <div key={`${bIdx}-${lIdx}`} style={{ fontSize: '12px', fontWeight: 700, color: '#FBBF24', marginTop: lIdx > 0 ? '4px' : 0 }}>
                  {renderInline(trimmed.replace(/^#{1,4}\s+/, ''))}
                </div>
              );
            }
            if (/^[-*•]\s+/.test(trimmed)) {
              return (
                <div key={`${bIdx}-${lIdx}`} style={{ display: 'flex', gap: '6px', paddingLeft: '2px' }}>
                  <span style={{ color: '#FBBF24', fontWeight: 700 }}>•</span>
                  <span style={{ flex: 1 }}>{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                </div>
              );
            }
            return <div key={`${bIdx}-${lIdx}`}>{renderInline(trimmed)}</div>;
          });
      })}
    </div>
  );
}

interface DoubtChatBodyProps {
  currentWord: string;
  messages: ChatMessageDto[];
  isAskingDoubt: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onAskDoubt: (question: string) => void;
}

export const DoubtChatBody: React.FC<DoubtChatBodyProps> = ({
  currentWord,
  messages,
  isAskingDoubt,
  scrollRef,
  onAskDoubt,
}) => {
  return (
    <div ref={scrollRef} className="aid-body">
      {messages.length === 0 ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '28px 10px',
            textAlign: 'center',
            gap: '8px',
            color: '#A1A1AA',
          }}
        >
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '8px',
              backgroundColor: '#27272A',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '2px',
            }}
          >
            <MessageSquare size={18} color="#FBBF24" />
          </div>
          <span style={{ fontSize: '13px', fontWeight: 700, color: '#FFFFFF' }}>
            Ask Doubts on "{currentWord}"
          </span>
          <span style={{ fontSize: '11.5px', color: '#94A3B8', maxWidth: '300px', lineHeight: 1.5 }}>
            Ask follow-up questions, edge cases, failure modes, or real-world implementation doubts.
          </span>
          <PresetDoubtChips currentWord={currentWord} onSelect={onAskDoubt} variant="empty" />
        </div>
      ) : (
        <>
          {messages.map((msg, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                gap: '3px',
              }}
            >
              <span style={{ fontSize: '10px', color: '#71717A', fontWeight: 600 }}>
                {msg.role === 'user' ? 'You' : 'AI Reading Copilot'}
              </span>
              <div
                style={{
                  maxWidth: '92%',
                  padding: '9px 13px',
                  borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                  backgroundColor: msg.role === 'user' ? '#1D4ED8' : '#18181D',
                  color: '#E4E4E7',
                  border: msg.role === 'user' ? 'none' : '1px solid #27272A',
                  fontSize: '12px',
                  lineHeight: 1.55,
                  wordBreak: 'break-word',
                }}
              >
                {msg.role === 'user' ? msg.content : renderCopilotMessage(msg.content)}
              </div>
            </div>
          ))}

          {isAskingDoubt && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 4px', color: '#FBBF24', fontSize: '11.5px' }}>
              <Loader2 size={13} className="animate-spin" />
              <span>AI Copilot is resolving your doubt...</span>
            </div>
          )}
        </>
      )}
    </div>
  );
};
