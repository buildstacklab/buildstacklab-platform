import React, { useState, useEffect, useCallback } from 'react';
import { FileEdit, Image as ImageIcon } from 'lucide-react';
import api, { ProblemDto, WhiteboardDto } from '../../services/api';
import Whiteboard from '../Common/Whiteboard';
export type { StrokePoint, Stroke } from '../../utils/whiteboard';

interface ProblemWhiteboardProps {
  problem?: ProblemDto | null;
  onSelectProblem?: (problemId: string) => void;
  isFloating?: boolean;
  onToggleFloating?: () => void;
  hidePlaceholder?: boolean;
  onOpenIllustrations?: () => void;
}

export const ProblemWhiteboard: React.FC<ProblemWhiteboardProps> = ({
  problem,
  onSelectProblem,
  isFloating,
  onToggleFloating,
  hidePlaceholder = false,
  onOpenIllustrations,
}) => {
  const [otherNotes, setOtherNotes] = useState<WhiteboardDto[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .getAllWhiteboards()
      .then((all) => {
        if (cancelled || !Array.isArray(all)) return;
        setOtherNotes(all.filter((wb) => wb.problemId !== problem?.id && wb.data && wb.data.length > 10));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [problem?.id]);

  const problemId = problem?.id;

  const handleLoadRemote = useCallback(
    () => (problemId ? api.getProblemWhiteboard(problemId) : Promise.resolve(null)),
    [problemId]
  );

  const handleSaveRemote = useCallback(
    (json: string) => (problemId ? api.saveProblemWhiteboard(problemId, json) : Promise.resolve(null)),
    [problemId]
  );

  const entityKey = problem?.id || 'scratchpad';
  const sanitizedTitle = problem?.title ? problem.title.replace(/[^a-zA-Z0-9_-]/g, '_') : 'notes';

  const topBanner =
    otherNotes.length > 0 ? (
      <div style={{ padding: '4px 12px', backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontSize: '11px', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
          <FileEdit size={12} color="#2563EB" />
          <span>
            You have whiteboard notes saved on {otherNotes.length} other problem{otherNotes.length > 1 ? 's' : ''}.
          </span>
        </div>
        {onSelectProblem && otherNotes[0] && (
          <button
            type="button"
            onClick={() => onSelectProblem(otherNotes[0].problemId)}
            style={{ background: 'none', border: 'none', color: '#2563EB', fontWeight: 600, cursor: 'pointer', fontSize: '11px', textDecoration: 'underline', padding: 0 }}
          >
            Open Recent Notes
          </button>
        )}
      </div>
    ) : null;

  const diagramsButton = onOpenIllustrations ? (
    <button
      type="button"
      onClick={onOpenIllustrations}
      title="View & manage problem attachments (diagrams & PDFs)"
      className="wb-icon-btn"
      style={{ padding: '4px 7px' }}
    >
      <ImageIcon size={12} />
      <span>Attachments</span>
    </button>
  ) : null;

  return (
    <Whiteboard
      entityKey={entityKey}
      storageKey={`learning_whiteboard_${entityKey}`}
      floatingTitle={problem?.title ? `${problem.title} · Whiteboard` : 'Scratchpad Whiteboard'}
      exportFilename={`${sanitizedTitle}_whiteboard.png`}
      canSaveRemote={Boolean(problem?.id)}
      onLoadRemote={handleLoadRemote}
      onSaveRemote={handleSaveRemote}
      debounceMs={700}
      themeMode="light"
      showTopIndicator={true}
      minDockedHeight="480px"
      dockedBorderRadius="6px"
      toolbarRightSlot={diagramsButton}
      topBanner={topBanner}
      isFloating={isFloating}
      onToggleFloating={onToggleFloating}
      hidePlaceholder={hidePlaceholder}
      placeholderDescription="The scratchpad is floating freely on your screen so you can sketch logic right next to your code editor."
    />
  );
};

export default ProblemWhiteboard;
