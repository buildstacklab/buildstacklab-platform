import React from 'react';
import { Search, Sparkles, ChevronRight, ArrowRight } from 'lucide-react';
import type { ExtractedTopicItem } from './mindsEyeTopics';

interface TopicChooserViewProps {
  topics: ExtractedTopicItem[];
  searchQuery: string;
  selectedContent: string;
  contextText: string;
  documentText: string;
  onSearchChange: (q: string) => void;
  onSelectTopic: (title: string, snippet?: string) => void;
}

export const TopicChooserView: React.FC<TopicChooserViewProps> = ({
  topics,
  searchQuery,
  selectedContent,
  contextText,
  documentText,
  onSearchChange,
  onSelectTopic,
}) => {
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h3 style={{ margin: '0 0 4px 0', fontSize: '17px', fontWeight: 700, color: '#000000' }}>
          Select a Topic to Simulate in Your Mind
        </h3>
        <p style={{ margin: 0, fontSize: '13px', color: '#6B6966' }}>
          Choose any specific problem detected in this document, or enter a custom algorithmic pattern.
        </p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderRadius: '6px', padding: '8px 12px' }}>
        <Search size={15} color="#8A8784" />
        <input
          type="text"
          placeholder="Search detected problems or type any topic (e.g. Tower of Hanoi, Two Pointers, Fast Power)..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && searchQuery.trim()) {
              onSelectTopic(searchQuery.trim(), documentText.slice(0, 2500));
            }
          }}
          style={{ flex: 1, background: 'none', border: 'none', outline: 'none', fontSize: '13px', color: '#191919', fontFamily: 'inherit' }}
        />
        {searchQuery.trim() && (
          <button
            type="button"
            onClick={() => onSelectTopic(searchQuery.trim(), documentText.slice(0, 2500))}
            style={{ padding: '4px 10px', backgroundColor: '#000000', border: 'none', borderRadius: '4px', color: '#FFFFFF', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
          >
            Simulate "{searchQuery.trim().slice(0, 20)}"
          </button>
        )}
      </div>

      {selectedContent.trim() && (
        <div style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '6px', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <Sparkles size={14} color="#16A34A" />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#16A34A', textTransform: 'uppercase' }}>
                Currently Highlighted Text in PDF
              </div>
              <div style={{ fontSize: '12px', color: '#166534', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                "{selectedContent}"
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectTopic(selectedContent, contextText)}
            style={{ flexShrink: 0, padding: '6px 12px', backgroundColor: '#16A34A', border: 'none', borderRadius: '4px', color: '#FFFFFF', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
          >
            Simulate Highlighted Text
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '12px', fontWeight: 700, color: '#8A8784', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Detected Topics in this Document ({topics.length})
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '10px' }}>
          {topics.map((topic, tIdx) => (
            <div key={tIdx} onClick={() => onSelectTopic(topic.title, topic.snippet)} className="me-topic-card">
              <div>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#000000', lineHeight: 1.3 }}>{topic.title}</span>
                  <ChevronRight size={14} color="#8A8784" style={{ flexShrink: 0, marginTop: '2px' }} />
                </div>
                <p style={{ margin: 0, fontSize: '12px', color: '#6B6966', lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {topic.snippet.replace(/^[#\s]+/, '').slice(0, 140)}...
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#191919', display: 'flex', alignItems: 'center', gap: '3px' }}>
                  Simulate <ArrowRight size={11} />
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
