import React from 'react';
import { Loader2, MessageSquare } from 'lucide-react';
import type { ChatMessageDto } from '../../../services/api';
import { PresetDoubtChips } from './PresetDoubtChips';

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
                  color: '#FFFFFF',
                  border: msg.role === 'user' ? 'none' : '1px solid #27272A',
                  fontSize: '12px',
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {msg.content}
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
