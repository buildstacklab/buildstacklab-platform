import React, { useState, useCallback } from 'react';
import api from '../../services/api';
import Whiteboard from '../Common/Whiteboard';
export type { StrokePoint, Stroke } from '../../utils/whiteboard';

interface PdfWhiteboardProps {
  documentId: string;
  documentTitle?: string;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
  isFloating?: boolean;
  onToggleFloating?: () => void;
  hidePlaceholder?: boolean;
}

const NIGHT_MODE_KEY = 'pdf_whiteboard_night_mode';

export const PdfWhiteboard: React.FC<PdfWhiteboardProps> = ({
  documentId,
  documentTitle,
  isFloating,
  onToggleFloating,
  hidePlaceholder = false,
}) => {
  const [isNightMode, setIsNightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NIGHT_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleNightMode = useCallback(() => {
    setIsNightMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(NIGHT_MODE_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  const handleSyncNightMode = useCallback((night: boolean) => {
    setIsNightMode(night);
    try {
      localStorage.setItem(NIGHT_MODE_KEY, String(night));
    } catch {}
  }, []);

  const handleLoadRemote = useCallback(
    () => (documentId ? api.getDocumentWhiteboard(documentId) : Promise.resolve(null)),
    [documentId]
  );

  const handleSaveRemote = useCallback(
    (json: string) => (documentId ? api.saveDocumentWhiteboard(documentId, json) : Promise.resolve(null)),
    [documentId]
  );

  return (
    <Whiteboard
      entityKey={`pdf:${documentId}`}
      storageKey={`pdf_whiteboard_${documentId}`}
      floatingTitle={documentTitle ? `${documentTitle} · Study Board` : 'PDF Study Board'}
      exportFilename={`${documentTitle || 'document'}_whiteboard_notes.png`}
      canSaveRemote={Boolean(documentId)}
      onLoadRemote={handleLoadRemote}
      onSaveRemote={handleSaveRemote}
      debounceMs={500}
      themeMode="toggleable"
      isNightMode={isNightMode}
      onToggleNightMode={handleToggleNightMode}
      onSyncNightMode={handleSyncNightMode}
      showTopIndicator={false}
      dockedBorderRadius="0px"
      isFloating={isFloating}
      onToggleFloating={onToggleFloating}
      hidePlaceholder={hidePlaceholder}
      placeholderDescription="The PDF study whiteboard is floating so you can sketch notes side by side with your document."
    />
  );
};

export default PdfWhiteboard;
