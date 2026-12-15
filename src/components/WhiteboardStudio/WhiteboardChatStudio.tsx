import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Crown,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  PenTool,
  Plus,
  Scan,
  Share2,
  Sparkles,
  Trash2,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import api, { type BillingStatusDto, type TeachingBoardLessonDto } from '../../services/api';
import { useSavedWhiteboards } from '../../hooks/useSavedWhiteboards';
import { useSidebarCollapse } from '../../hooks/useSidebarCollapse';
import {
  buildWhiteboardRequestFromChat,
  extractDocumentInput,
} from '../../utils/documentTextExtract';
import {
  createFreehandBoardMeta,
  loadFreehandBoardIndex,
  mergeRemoteFreehandBoards,
  saveFreehandBoardIndex,
  type FreehandBoardMeta,
} from '../../utils/freehandBoards';
import { BuildStackLabLogo } from '../Brand/BuildStackLabLogo';
import { Whiteboard } from '../Common/Whiteboard';
import { WhiteboardVideoPlayer, type WhiteboardPlayerHandle } from '../Common/WhiteboardVideoPlayer';
import { CoursePdfPickerModal } from './CoursePdfPickerModal';
import { BillingModal } from './BillingModal';
import { ShareBoardModal } from './ShareBoardModal';
import { SlashCommandMenu, type SlashCommandItem } from './SlashCommandMenu';

interface AttachedDoc {
  fileName: string;
  title: string;
  text: string;
  pageCount?: number;
}

interface SessionBoardEntry {
  id: string;
  savedId?: string;
  title: string;
  topic: string;
  contentContext: string;
  sourceLabel?: string;
  lesson: TeachingBoardLessonDto;
}

interface WhiteboardChatStudioProps {
  onBack: () => void;
}

const STARTER_PROMPTS = [
  'How Stripe processes a $100 card payment in under 2 seconds',
  'Inside a self-driving car: how LiDAR, vision, and planning work together',
  'How Netflix streams 4K video to millions without buffering',
  'How ChatGPT predicts the next word using Transformer attention',
];

function parseSlashQuery(value: string, submenu: 'root' | 'export'): string | null {
  if (submenu === 'export') {
    const exportMatch = value.match(/^\/export(?:\s+(.*))?$/i);
    return exportMatch ? (exportMatch[1] ?? '').trim().toLowerCase() : null;
  }
  const match = value.match(/^\/([a-z0-9-]*)$/i);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Full-screen AI whiteboard workspace with a persistent prompt composer and canvas.
 */
export const WhiteboardChatStudio: React.FC<WhiteboardChatStudioProps> = ({ onBack }) => {
  const [promptText, setPromptText] = useState('');
  const [attachedDoc, setAttachedDoc] = useState<AttachedDoc | null>(null);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const { isCollapsed: isSidebarCollapsed, setCollapsed: setSidebarCollapsed } = useSidebarCollapse({
    storageKey: 'wb_studio_sidebar_collapsed',
    defaultCollapsed: true,
    enableKeyboardShortcut: true,
  });
  const [isUploadMenuOpen, setIsUploadMenuOpen] = useState(false);
  const [isCoursePickerOpen, setIsCoursePickerOpen] = useState(false);
  const [slashActiveIndex, setSlashActiveIndex] = useState(0);
  const [slashSubmenu, setSlashSubmenu] = useState<'root' | 'export'>('root');
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatusDto | null>(null);
  const [isBillingOpen, setIsBillingOpen] = useState(false);
  const [billingQuotaMsg, setBillingQuotaMsg] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<{ type: 'lesson' | 'canvas'; id: string; title: string } | null>(null);
  const [isPreparingShare, setIsPreparingShare] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sessionBoards, setSessionBoards] = useState<SessionBoardEntry[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [freehandBoards, setFreehandBoards] = useState<FreehandBoardMeta[]>(() => loadFreehandBoardIndex());
  const [activeFreehandId, setActiveFreehandId] = useState<string | null>(null);
  const [freehandNight, setFreehandNight] = useState(true);
  const [pendingDeleteCanvas, setPendingDeleteCanvas] = useState<FreehandBoardMeta | null>(null);
  const [pendingDeleteBoard, setPendingDeleteBoard] = useState<SessionBoardEntry | null>(null);
  const [isDeletingCanvas, setIsDeletingCanvas] = useState(false);
  const [deleteCanvasError, setDeleteCanvasError] = useState<string | null>(null);
  const [openingSavedId, setOpeningSavedId] = useState<string | null>(null);
  const { items: savedBoards, loadDetail: loadSavedDetail, remove: removeSavedBoard } = useSavedWhiteboards();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const uploadMenuRef = useRef<HTMLDivElement | null>(null);
  const playerActionRef = useRef<WhiteboardPlayerHandle | null>(null);

  const activeBoard = sessionBoards.find((b) => b.id === activeBoardId) ?? null;
  const activeFreehand = !activeBoard ? (freehandBoards.find((b) => b.id === activeFreehandId) ?? null) : null;

  useEffect(() => {
    let cancelled = false;
    void api.getAllWhiteboards().then((remote) => {
      if (cancelled || !remote.length) return;
      setFreehandBoards((prev) => {
        const merged = mergeRemoteFreehandBoards(prev, remote);
        saveFreehandBoardIndex(merged);
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let shouldAutoCheckout = false;
    try {
      shouldAutoCheckout = sessionStorage.getItem('bsl_pending_upgrade') === 'pro';
      if (shouldAutoCheckout) sessionStorage.removeItem('bsl_pending_upgrade');
    } catch {
      // ignore storage errors
    }

    void api
      .getBillingStatus()
      .then(async (status) => {
        if (cancelled) return;
        setBillingStatus(status);
        if (shouldAutoCheckout && status.plan?.toUpperCase() !== 'PRO') {
          try {
            const { url } = await api.createCheckoutSession(window.location.origin);
            if (url) {
              window.location.assign(url);
              return;
            }
          } catch (err) {
            if (!cancelled) {
              setBillingQuotaMsg(err instanceof Error ? err.message : 'Unable to start Pro checkout.');
              setIsBillingOpen(true);
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled && shouldAutoCheckout) {
          setIsBillingOpen(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateBlankBoard = useCallback(() => {
    const meta = createFreehandBoardMeta(freehandBoards.length);
    setFreehandBoards((prev) => {
      const next = [meta, ...prev];
      saveFreehandBoardIndex(next);
      return next;
    });
    setActiveBoardId(null);
    setActiveFreehandId(meta.id);
  }, [freehandBoards.length]);

  const handleRenameFreehand = useCallback((id: string, nextTitle: string) => {
    setFreehandBoards((prev) => {
      const next = prev.map((b) =>
        b.id === id ? { ...b, title: nextTitle, updatedAt: new Date().toISOString() } : b
      );
      saveFreehandBoardIndex(next);
      return next;
    });
  }, []);

  const handleDeleteFreehand = useCallback(async (id: string) => {
    if (isDeletingCanvas) return;
    setDeleteCanvasError(null);
    setIsDeletingCanvas(true);
    try {
      const ok = await api.deleteProblemWhiteboard(id);
      if (!ok) {
        setDeleteCanvasError('Failed to delete canvas from server. Please try again.');
        return;
      }
      setFreehandBoards((prev) => {
        const next = prev.filter((b) => b.id !== id);
        saveFreehandBoardIndex(next);
        if (activeFreehandId === id) {
          setActiveFreehandId(next[0]?.id ?? null);
        }
        return next;
      });
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.removeItem(`bsl_wb_${id}`);
        } catch {
          // ignore storage errors
        }
      }
      setPendingDeleteCanvas(null);
    } finally {
      setIsDeletingCanvas(false);
    }
  }, [activeFreehandId, isDeletingCanvas]);

  const handleDeleteBoard = useCallback(async (board: SessionBoardEntry) => {
    if (isDeletingCanvas) return;
    setDeleteCanvasError(null);
    setIsDeletingCanvas(true);
    try {
      const targetSavedId = board.savedId || (savedBoards.some((s) => s.id === board.id) ? board.id : null);
      if (targetSavedId) {
        const ok = await removeSavedBoard(targetSavedId);
        if (!ok) {
          setDeleteCanvasError('Failed to delete saved whiteboard. Please try again.');
          return;
        }
      }
      setSessionBoards((prev) => prev.filter((b) => b.id !== board.id));
      if (activeBoardId === board.id) setActiveBoardId(null);
      setPendingDeleteBoard(null);
    } finally {
      setIsDeletingCanvas(false);
    }
  }, [activeBoardId, isDeletingCanvas, removeSavedBoard, savedBoards]);

  const handleOpenSavedInSidenav = useCallback(async (savedId: string) => {
    const existing = sessionBoards.find((b) => b.savedId === savedId || b.id === savedId);
    if (existing) {
      setActiveFreehandId(null);
      setActiveBoardId(existing.id);
      return;
    }
    if (openingSavedId) return;
    setOpeningSavedId(savedId);
    try {
      const detail = await loadSavedDetail(savedId);
      if (!detail?.lesson?.steps?.length) return;
      const entry: SessionBoardEntry = {
        id: detail.id,
        savedId: detail.id,
        title: detail.title,
        topic: detail.topic || detail.title,
        contentContext: '',
        lesson: detail.lesson,
      };
      setSessionBoards((prev) => [entry, ...prev.filter((b) => b.id !== detail.id)].slice(0, 12));
      setActiveFreehandId(null);
      setActiveBoardId(entry.id);
    } finally {
      setOpeningSavedId(null);
    }
  }, [sessionBoards, openingSavedId, loadSavedDetail]);

  const handleFileSelected = useCallback(async (file: File | undefined | null) => {
    if (!file) return;
    setErrorMsg(null);
    setIsExtractingFile(true);
    try {
      const extracted = await extractDocumentInput(file);
      setAttachedDoc({
        fileName: extracted.fileName,
        title: extracted.title,
        text: extracted.text,
        pageCount: extracted.pageCount,
      });
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read that file.');
    } finally {
      setIsExtractingFile(false);
    }
  }, []);

  const handleGenerate = useCallback(async (overridePrompt?: string) => {
    if (isExtractingFile || isGenerating) return;
    const textInput = (overridePrompt !== undefined ? overridePrompt : promptText).trim();
    if (!attachedDoc && !textInput) {
      setErrorMsg('Upload a PDF/text file or paste notes/a prompt first.');
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const payload = buildWhiteboardRequestFromChat({
        fileName: attachedDoc?.fileName,
        fileText: attachedDoc?.text,
        promptText: textInput,
        targetMinutes: 6,
      });

      const lesson = await api.generateTeachingBoardLessonStrict(payload);
      if (!lesson || !lesson.steps || lesson.steps.length === 0) {
        setErrorMsg('Could not generate whiteboard scenes cleanly. Please try again.');
        return;
      }

      const newEntry: SessionBoardEntry = {
        id: `wb_${Date.now()}`,
        title: lesson.title || payload.title,
        topic: payload.topic,
        contentContext: payload.content,
        sourceLabel: attachedDoc?.fileName,
        lesson,
      };
      setSessionBoards((prev) => [newEntry, ...prev].slice(0, 12));
      setActiveFreehandId(null);
      setActiveBoardId(newEntry.id);
      setPromptText('');
      setAttachedDoc(null);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      void api.getBillingStatus().then(setBillingStatus).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Whiteboard generation failed. Please retry.';
      setErrorMsg(msg);
      if (/limit reached|402|upgrade to pro/i.test(msg)) {
        setBillingQuotaMsg(msg);
        setIsBillingOpen(true);
      }
    } finally {
      setIsGenerating(false);
    }
  }, [attachedDoc, promptText, isExtractingFile, isGenerating]);

  const slashQuery = parseSlashQuery(promptText, slashSubmenu);
  const allSlashCommands: SlashCommandItem[] = [
    {
      id: 'ai-whiteboard',
      command: '/ai-whiteboard',
      label: 'Generate a lesson',
      description: attachedDoc ? 'Generate AI Whiteboard from attached document' : 'Start an AI-narrated whiteboard lesson',
      icon: <Sparkles size={14} color="#7C3AED" />,
    },
    {
      id: 'draw',
      command: '/draw',
      label: 'Sketch freely',
      description: 'Open a new freehand Whiteboard canvas',
      icon: <PenTool size={14} color="#2563EB" />,
    },
    {
      id: 'save',
      command: '/save',
      label: 'Save to library',
      description: activeBoard ? 'Save this AI Whiteboard to your library' : 'Open an AI Whiteboard first to save',
      icon: <Bookmark size={14} color="#059669" />,
      disabled: !activeBoard,
    },
    {
      id: 'export',
      command: '/export',
      label: 'Export board',
      description: activeBoard
        ? 'Study PDF, Scenes PDF, PNG, JPG, ZIP, MP4 & WebM'
        : 'Open an AI Whiteboard first to export',
      icon: <Download size={14} color="#D97706" />,
      disabled: !activeBoard,
    },
    {
      id: 'delete',
      command: '/delete',
      label: 'Delete board',
      description: activeBoard || activeFreehand ? 'Delete the current whiteboard or canvas' : 'Open a board or canvas first to delete',
      icon: <Trash2 size={14} color="#DC2626" />,
      disabled: !activeBoard && !activeFreehand,
    },
  ];
  const exportSlashCommands: SlashCommandItem[] = [
    {
      id: 'export-study-pdf',
      command: 'Study PDF',
      label: 'Full notes + scenes',
      description: 'Multi-page PDF with whiteboard scenes & study notes',
      icon: <FileText size={14} color="#DC2626" />,
    },
    {
      id: 'export-scenes-pdf',
      command: 'Scenes Only PDF',
      label: 'Slides only',
      description: 'Clean visual slides PDF without extra text',
      icon: <Scan size={14} color="#2563EB" />,
    },
    {
      id: 'export-png-current',
      command: 'Current Scene (PNG)',
      label: 'Image',
      description: 'Download active scene as high-res PNG',
      icon: <ImageIcon size={14} color="#059669" />,
    },
    {
      id: 'export-jpg-current',
      command: 'Current Scene (JPG)',
      label: 'Image',
      description: 'Download active scene as JPG',
      icon: <ImageIcon size={14} color="#059669" />,
    },
    {
      id: 'export-png-all',
      command: 'All Scenes ZIP (PNG)',
      label: 'Archive',
      description: 'Bundle every scene as PNGs in a ZIP file',
      icon: <ImageIcon size={14} color="#7C3AED" />,
    },
    {
      id: 'export-jpg-all',
      command: 'All Scenes ZIP (JPG)',
      label: 'Archive',
      description: 'Bundle every scene as JPGs in a ZIP file',
      icon: <ImageIcon size={14} color="#7C3AED" />,
    },
    {
      id: 'export-mp4',
      command: 'Record MP4 Video',
      label: '60fps + Audio',
      description: 'Record studio video with voice narration',
      icon: <Video size={14} color="#D97706" />,
    },
    {
      id: 'export-webm',
      command: 'Record WebM Video',
      label: '60fps + Audio',
      description: 'Record lightweight WebM video with audio',
      icon: <Video size={14} color="#D97706" />,
    },
  ];
  const filteredSlashCommands =
    slashQuery === null
      ? []
      : slashSubmenu === 'export' && activeBoard
        ? exportSlashCommands.filter(
            (item) =>
              !slashQuery ||
              item.command.toLowerCase().includes(slashQuery) ||
              item.label.toLowerCase().includes(slashQuery) ||
              item.description.toLowerCase().includes(slashQuery)
          )
        : allSlashCommands.filter(
            (item) =>
              item.command.slice(1).toLowerCase().includes(slashQuery) ||
              item.label.toLowerCase().includes(slashQuery)
          );
  const safeSlashIndex = Math.min(slashActiveIndex, Math.max(0, filteredSlashCommands.length - 1));

  const executeSlashCommand = useCallback(
    (item: SlashCommandItem) => {
      if (item.id === 'export') {
        setSlashSubmenu('export');
        setSlashActiveIndex(0);
        setPromptText('/export ');
        window.requestAnimationFrame(() => textareaRef.current?.focus());
        return;
      }

      setSlashSubmenu('root');
      setPromptText('');
      setSlashActiveIndex(0);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';

      switch (item.id) {
        case 'ai-whiteboard':
          if (attachedDoc) {
            void handleGenerate('');
          } else {
            window.requestAnimationFrame(() => textareaRef.current?.focus());
          }
          break;
        case 'draw':
          handleCreateBlankBoard();
          break;
        case 'save':
          playerActionRef.current?.saveLesson();
          setCommandFeedback('Saved to your Whiteboards library');
          break;
        case 'export-study-pdf':
          playerActionRef.current?.exportPdf('STUDY');
          break;
        case 'export-scenes-pdf':
          playerActionRef.current?.exportPdf('SCENES_ONLY');
          break;
        case 'export-png-current':
          playerActionRef.current?.exportImages('png', 'current');
          break;
        case 'export-jpg-current':
          playerActionRef.current?.exportImages('jpg', 'current');
          break;
        case 'export-png-all':
          playerActionRef.current?.exportImages('png', 'all');
          break;
        case 'export-jpg-all':
          playerActionRef.current?.exportImages('jpg', 'all');
          break;
        case 'export-mp4':
          playerActionRef.current?.recordVideo('mp4');
          break;
        case 'export-webm':
          playerActionRef.current?.recordVideo('webm');
          break;
        case 'delete':
          setDeleteCanvasError(null);
          if (activeFreehand) {
            setPendingDeleteCanvas(activeFreehand);
          } else if (activeBoard) {
            setPendingDeleteBoard(activeBoard);
          }
          break;
      }
    },
    [activeBoard, activeFreehand, attachedDoc, handleCreateBlankBoard, handleGenerate]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashQuery !== null && filteredSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashActiveIndex((i) => (i + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashActiveIndex((i) => (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (slashSubmenu === 'export') {
          setSlashSubmenu('root');
          setSlashActiveIndex(0);
          setPromptText('/');
        } else {
          setPromptText('');
        }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        const chosen = filteredSlashCommands[safeSlashIndex];
        if (chosen && !chosen.disabled) {
          executeSlashCommand(chosen);
        }
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleGenerate();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    setPromptText(nextValue);
    if (slashSubmenu === 'export' && !/^\/export(?:\s|$)/i.test(nextValue)) {
      setSlashSubmenu('root');
    }
    setSlashActiveIndex(0);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(54, el.scrollHeight))}px`;
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileSelected(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFile = e.clipboardData?.files?.[0];
    if (pastedFile) {
      e.preventDefault();
      void handleFileSelected(pastedFile);
    }
  };

  useEffect(() => {
    if (!isUploadMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (uploadMenuRef.current && !uploadMenuRef.current.contains(e.target as Node)) {
        setIsUploadMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsUploadMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isUploadMenuOpen]);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPromptText('/');
        setSlashActiveIndex(0);
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (!commandFeedback) return;
    const timer = window.setTimeout(() => setCommandFeedback(null), 2200);
    return () => window.clearTimeout(timer);
  }, [commandFeedback]);

  const handleOpenShareLesson = useCallback(async () => {
    if (!activeBoard || isPreparingShare) return;
    setErrorMsg(null);
    const existingSavedId =
      activeBoard.savedId || (savedBoards.some((s) => s.id === activeBoard.id) ? activeBoard.id : null);
    if (existingSavedId) {
      setShareTarget({ type: 'lesson', id: existingSavedId, title: activeBoard.title });
      return;
    }
    setIsPreparingShare(true);
    try {
      const saved = await api.saveWhiteboardLesson({
        sourceType: activeBoard.sourceLabel ? 'PDF_LESSON' : 'CUSTOM',
        topic: activeBoard.topic,
        title: activeBoard.title,
        lesson: activeBoard.lesson,
      });
      if (!saved?.id) {
        setErrorMsg('Please save this whiteboard first before sharing.');
        return;
      }
      setSessionBoards((prev) =>
        prev.map((b) => (b.id === activeBoard.id ? { ...b, savedId: saved.id } : b))
      );
      setShareTarget({ type: 'lesson', id: saved.id, title: activeBoard.title });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to prepare share link.');
    } finally {
      setIsPreparingShare(false);
    }
  }, [activeBoard, isPreparingShare, savedBoards]);

  const canSend = (Boolean(attachedDoc) || promptText.trim().length > 0) && !isExtractingFile && !isGenerating;

  const renderUploadControl = (label: string, menuPlacement: 'down' | 'up', compact?: boolean) => (
    <div ref={uploadMenuRef} style={{ position: 'relative', flexShrink: compact ? 0 : undefined }}>
      <button
        type="button"
        className="wb-studio-pill-btn"
        onClick={() => setIsUploadMenuOpen((open) => !open)}
        disabled={isExtractingFile || isGenerating}
        title="Attach a PDF or text file from your computer or courses"
        aria-label="Attach a PDF or text file"
        aria-expanded={isUploadMenuOpen}
        aria-haspopup="menu"
      >
        {isExtractingFile ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
        <span>{isExtractingFile ? 'Reading…' : label}</span>
      </button>
      {isUploadMenuOpen && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            left: 0,
            ...(menuPlacement === 'up' ? { bottom: 'calc(100% + 6px)' } : { top: 'calc(100% + 6px)' }),
            minWidth: '210px',
            background: '#FFFFFF',
            border: '1px solid rgba(55, 53, 47, 0.14)',
            borderRadius: '10px',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
            padding: '4px',
            zIndex: 50,
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsUploadMenuOpen(false);
              fileInputRef.current?.click();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              textAlign: 'left',
              padding: '8px 10px',
              borderRadius: '7px',
              border: 0,
              background: 'transparent',
              color: '#191919',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <UploadCloud size={14} color="#6B6966" />
            <span>Upload from computer</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setIsUploadMenuOpen(false);
              setIsCoursePickerOpen(true);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              textAlign: 'left',
              padding: '8px 10px',
              borderRadius: '7px',
              border: 0,
              background: 'transparent',
              color: '#191919',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            <BookOpen size={14} color="#6B6966" />
            <span>Choose from courses</span>
          </button>
        </div>
      )}
    </div>
  );

  const renderComposer = (welcome: boolean) => (
    <form
      className="wb-studio-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void handleGenerate();
      }}
      style={{
        position: 'relative',
        padding: welcome ? '14px 16px' : '8px 10px 8px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: welcome ? '10px' : '6px',
      }}
    >
      {slashQuery !== null && filteredSlashCommands.length > 0 && (
        <SlashCommandMenu
          title={slashSubmenu === 'export' ? 'Export As' : 'Commands'}
          onBack={
            slashSubmenu === 'export'
              ? () => {
                  setSlashSubmenu('root');
                  setSlashActiveIndex(0);
                  setPromptText('/');
                }
              : undefined
          }
          commands={filteredSlashCommands}
          activeIndex={safeSlashIndex}
          placement={welcome ? 'down' : 'up'}
          onSelect={executeSlashCommand}
          onHoverIndex={setSlashActiveIndex}
        />
      )}
      {attachedDoc && (
        <div className="track-doc-chip" style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
          <FileText size={13} color="#DC2626" />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{attachedDoc.fileName}</span>
          <span style={{ color: '#6B6966', fontSize: '10px', whiteSpace: 'nowrap' }}>
            {attachedDoc.pageCount ? `${attachedDoc.pageCount} pages · ` : ''}
            {attachedDoc.text.length.toLocaleString()} chars
          </span>
          <button
            type="button"
            className="track-icon-btn"
            onClick={() => setAttachedDoc(null)}
            aria-label="Remove attached document"
          >
            <X size={13} />
          </button>
        </div>
      )}
      {welcome ? (
        <>
          <textarea
            ref={textareaRef}
            className="bsl-input"
            value={promptText}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={isGenerating}
            rows={2}
            aria-label="Prompt for a whiteboard"
            placeholder={
              attachedDoc
                ? 'Optional focus prompt (e.g. "Walk through Section 3 step-by-step") — press Enter to generate...'
                : 'Type / for commands, paste notes, or ask anything... (Enter to draw, Shift+Enter for newline)'
            }
            style={{ width: '100%', minHeight: '54px', resize: 'vertical', border: 0, boxShadow: 'none', background: 'transparent', padding: '2px 0' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {renderUploadControl('Upload PDF / Text', 'down')}
            </div>
            <button
              type="submit"
              className="wb-studio-send-btn"
              disabled={!canSend}
              title="Create a new whiteboard"
              aria-label="Create a new whiteboard"
            >
              {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={15} />}
            </button>
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {renderUploadControl('Attach', 'up', true)}
          <textarea
            ref={textareaRef}
            className="bsl-input"
            value={promptText}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={isGenerating}
            rows={1}
            aria-label="Prompt for a whiteboard"
            placeholder="Describe another concept, or type / for commands…"
            style={{
              flex: 1,
              minHeight: '28px',
              maxHeight: '88px',
              resize: 'none',
              border: 0,
              boxShadow: 'none',
              background: 'transparent',
              padding: '4px 0',
              fontSize: '13px',
            }}
          />
          <button
            type="submit"
            className="wb-studio-send-btn"
            disabled={!canSend}
            title="Create a new whiteboard"
            aria-label="Create a new whiteboard"
          >
            {isGenerating ? <Loader2 size={15} className="animate-spin" /> : <ArrowUp size={15} />}
          </button>
        </div>
      )}
    </form>
  );

  const renderSidebarExpandButton = (className = 'wb-studio-header-pill') =>
    isSidebarCollapsed ? (
      <button
        type="button"
        className={className}
        onClick={() => setSidebarCollapsed(false)}
        title="Expand sidebar (Ctrl+B)"
        aria-label="Expand sidebar"
      >
        <PanelLeftOpen size={13} />
      </button>
    ) : null;

  const sidebar = (
    <aside
      className={`wb-studio-sidebar${isSidebarCollapsed ? ' is-collapsed' : ''}`}
      aria-label="Whiteboard projects"
      aria-hidden={isSidebarCollapsed}
    >
      <div style={{ padding: '14px 10px 10px 14px', borderBottom: '1px solid rgba(55, 53, 47, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <BuildStackLabLogo size={24} showBadge={false} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '11px', fontWeight: 600, color: '#787774' }}>Studio</span>
          <button
            type="button"
            className="wb-studio-collapse-btn"
            onClick={() => setSidebarCollapsed(true)}
            title="Collapse sidebar (Ctrl+B)"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '6px', margin: '10px 10px 6px' }}>
        <button
          type="button"
          className="wb-studio-new-btn"
          style={{ margin: 0, flex: 1, justifyContent: 'center' }}
          onClick={() => {
            setActiveFreehandId(null);
            if (activeBoardId) setActiveBoardId(null);
            else textareaRef.current?.focus();
          }}
        >
          <Plus size={14} />
          <span>AI board</span>
        </button>
        <button
          type="button"
          className="wb-studio-new-btn"
          style={{ margin: 0, flex: 1, justifyContent: 'center' }}
          onClick={handleCreateBlankBoard}
          title="Open a blank freehand canvas to draw & save notes"
        >
          <PenTool size={13} />
          <span>Blank</span>
        </button>
      </div>
      {!activeFreehand ? (
        <>
          {(() => {
            const loadedSavedIds = new Set(sessionBoards.map((b) => b.savedId || b.id));
            const remoteOnlySaved = savedBoards.filter((s) => !loadedSavedIds.has(s.id));
            const totalAiBoards = sessionBoards.length + remoteOnlySaved.length;
            return (
              <>
                <div style={{ padding: '6px 14px 6px', color: '#91918E', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.03em', textTransform: 'uppercase' }}>
                  My boards ({totalAiBoards})
                </div>
                {totalAiBoards > 0 ? (
                  <nav className="sidebar-scroll" aria-label="Whiteboards" style={{ flex: 1, minHeight: 0, padding: '0 8px 12px' }}>
                    {sessionBoards.map((board) => {
                      const isActive = board.id === activeBoardId;
                      return (
                        <button
                          key={board.id}
                          type="button"
                          className={`wb-studio-item${isActive ? ' is-selected' : ''}`}
                          onClick={() => {
                            setActiveFreehandId(null);
                            setActiveBoardId(board.id);
                          }}
                          aria-current={isActive ? 'page' : undefined}
                          title={board.title}
                        >
                          <FileText size={14} color={isActive ? '#191919' : '#787774'} />
                          <span style={{ display: 'flex', flex: 1, minWidth: 0, flexDirection: 'column', gap: '2px' }}>
                            <span style={{ overflow: 'hidden', color: '#191919', fontSize: '12px', fontWeight: isActive ? 600 : 500, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {board.title}
                            </span>
                            <span style={{ overflow: 'hidden', color: '#787774', fontSize: '10.5px', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {board.sourceLabel || `${board.lesson.steps?.length || 0} scenes`}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                    {remoteOnlySaved.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="wb-studio-item"
                        onClick={() => void handleOpenSavedInSidenav(item.id)}
                        disabled={openingSavedId === item.id}
                        title={item.title}
                      >
                        {openingSavedId === item.id ? (
                          <Loader2 size={14} className="animate-spin" color="#787774" />
                        ) : (
                          <BookmarkCheck size={14} color="#059669" />
                        )}
                        <span style={{ display: 'flex', flex: 1, minWidth: 0, flexDirection: 'column', gap: '2px' }}>
                          <span style={{ overflow: 'hidden', color: '#191919', fontSize: '12px', fontWeight: 500, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.title}
                          </span>
                          <span style={{ overflow: 'hidden', color: '#787774', fontSize: '10.5px', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.stepCount} scenes · Saved
                          </span>
                        </span>
                      </button>
                    ))}
                  </nav>
                ) : (
                  <p style={{ padding: '4px 14px 8px', margin: 0, color: '#787774', fontSize: '11.5px', lineHeight: 1.5, flex: 1 }}>
                    Your AI &amp; saved boards will appear here.
                  </p>
                )}
              </>
            );
          })()}
        </>
      ) : (
        <>
          <div style={{ padding: '6px 14px 6px', color: '#91918E', fontSize: '10.5px', fontWeight: 600, letterSpacing: '0.03em', textTransform: 'uppercase' }}>
            Canvases ({freehandBoards.length})
          </div>
          <nav className="sidebar-scroll" aria-label="Saved freehand canvases" style={{ flex: 1, minHeight: 0, padding: '0 8px 12px' }}>
            {freehandBoards.map((fb) => {
              const isActive = fb.id === activeFreehandId;
              return (
                <div
                  key={fb.id}
                  className={`wb-studio-item${isActive ? ' is-selected' : ''}`}
                  style={{ padding: '4px 6px 4px 10px', gap: '4px' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBoardId(null);
                      setActiveFreehandId(fb.id);
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    title={fb.title}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0, border: 'none', background: 'transparent', padding: '3px 0', textAlign: 'left', cursor: 'pointer' }}
                  >
                    <PenTool size={13} color={isActive ? '#191919' : '#787774'} style={{ flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', color: '#191919', fontSize: '12px', fontWeight: isActive ? 600 : 500, textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {fb.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteCanvasError(null);
                      setPendingDeleteCanvas(fb);
                    }}
                    title="Delete canvas"
                    aria-label={`Delete ${fb.title}`}
                    className="track-icon-btn"
                    style={{ padding: '4px', borderRadius: '6px', color: '#787774', flexShrink: 0 }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </nav>
        </>
      )}
      <div style={{ marginTop: 'auto', padding: '8px', borderTop: '1px solid rgba(55, 53, 47, 0.08)' }}>
        <button
          type="button"
          className="wb-studio-item"
          onClick={() => {
            setBillingQuotaMsg(null);
            setIsBillingOpen(true);
          }}
          style={{ width: '100%', flexDirection: 'column', alignItems: 'stretch', gap: '6px', padding: '8px 10px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600, color: '#191919' }}>
              <Crown size={13} color={billingStatus?.plan === 'PRO' ? '#D97706' : '#787774'} />
              <span>{billingStatus?.plan === 'PRO' ? 'Pro Plan' : 'Free Plan'}</span>
            </span>
            <span style={{ fontSize: '11px', fontWeight: 500, color: '#787774' }}>
              {billingStatus?.plan === 'PRO' || (billingStatus?.aiLessonsLimit ?? 20) < 0
                ? 'Unlimited'
                : `${billingStatus?.aiLessonsUsed ?? 0}/${billingStatus?.aiLessonsLimit ?? 20} AI`}
            </span>
          </div>
          {billingStatus?.plan !== 'PRO' && (billingStatus?.aiLessonsLimit ?? 20) > 0 && (
            <div style={{ width: '100%', height: '3px', borderRadius: '999px', background: 'rgba(55, 53, 47, 0.1)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.min(100, Math.round(((billingStatus?.aiLessonsUsed ?? 0) / (billingStatus?.aiLessonsLimit ?? 20)) * 100))}%`,
                  height: '100%',
                  background: (billingStatus?.aiLessonsUsed ?? 0) >= (billingStatus?.aiLessonsLimit ?? 20) ? '#DC2626' : '#191919',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          )}
        </button>
      </div>
    </aside>
  );

  return (
    <div
      className="track-workspace-root"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
      style={{
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv,.json,.py,.java,.ts,.js,application/pdf,text/plain"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
        style={{ display: 'none' }}
      />

      {isDragOver && (
        <div className="bsl-modal-backdrop" style={{ pointerEvents: 'none', zIndex: 99995 }}>
          <div className="track-panel-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '30px 38px' }}>
            <UploadCloud size={32} color="#6B6966" />
            <div style={{ fontSize: '14px', fontWeight: 700 }}>Drop PDF or Text File Here</div>
            <div style={{ color: '#6B6966', fontSize: '11px' }}>Text is extracted cleanly to generate your whiteboard</div>
          </div>
        </div>
      )}

      {activeBoard ? (
        <div className="track-workspace-main" style={{ padding: 0 }}>
          {sidebar}
          <div className="track-workspace-main" style={{ flexDirection: 'column', gap: '8px', padding: '10px 12px', minWidth: 0, background: '#fbfbfa' }}>
            <div style={{ flex: 1, minHeight: 0, borderRadius: '14px', overflow: 'hidden', border: '1px solid rgba(55, 53, 47, 0.1)', boxShadow: '0 2px 12px rgba(15, 23, 42, 0.04)', background: '#fff' }}>
              <WhiteboardVideoPlayer
                key={activeBoard.id}
                actionRef={playerActionRef}
                lesson={activeBoard.lesson}
                title={activeBoard.title}
                autoPlayOnLessonChange={true}
                contentContext={activeBoard.contentContext}
                saveContext={{
                  sourceType: activeBoard.sourceLabel ? 'PDF_LESSON' : 'CUSTOM',
                  topic: activeBoard.topic,
                }}
                headerLeft={
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexWrap: 'wrap' }}>
                    {renderSidebarExpandButton()}
                    <button
                      type="button"
                      className="wb-studio-header-pill"
                      onClick={onBack}
                      title="Return to Learning Hub"
                      aria-label="Return to Learning Hub"
                    >
                      <ArrowLeft size={13} />
                      <span>Back</span>
                    </button>
                    {sessionBoards.length > 1 && (
                      <select
                        className="wb-studio-header-pill"
                        value={activeBoard.id}
                        onChange={(e) => setActiveBoardId(e.target.value)}
                        aria-label="Switch session whiteboard"
                        style={{ maxWidth: '170px' }}
                      >
                        {sessionBoards.map((board) => (
                          <option key={board.id} value={board.id}>
                            {board.title}
                          </option>
                        ))}
                      </select>
                    )}
                    <span style={{ padding: '2px 7px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.1)', color: '#047857', fontSize: '10px', fontWeight: 600 }}>
                      Live
                    </span>
                    <span style={{ overflow: 'hidden', color: '#191919', fontSize: '13px', fontWeight: 600, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeBoard.title}</span>
                    {activeBoard.sourceLabel && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#787774', fontSize: '11px' }}>
                        <FileText size={11} />
                        {activeBoard.sourceLabel}
                      </span>
                    )}
                    {freehandBoards.length > 0 && (
                      <button
                        type="button"
                        className="wb-studio-header-pill"
                        onClick={() => {
                          setActiveBoardId(null);
                          setActiveFreehandId(freehandBoards[0].id);
                        }}
                        title="Switch to Freehand Canvas"
                      >
                        <PenTool size={12} />
                        <span>Draw</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="wb-studio-header-pill"
                      disabled={isPreparingShare}
                      onClick={() => void handleOpenShareLesson()}
                      title="Share read-only link"
                    >
                      {isPreparingShare ? <Loader2 size={12} className="animate-spin" /> : <Share2 size={12} />}
                      <span>Share</span>
                    </button>
                  </div>
                }
              />
            </div>
            <div style={{ width: 'min(100%, 780px)', alignSelf: 'center', flexShrink: 0 }}>
                {errorMsg && <div className="bsl-banner bsl-banner--danger" role="alert" style={{ marginBottom: '6px' }}>{errorMsg}</div>}
                {commandFeedback && (
                  <div className="bsl-info-box" role="status" style={{ marginBottom: '6px', padding: '6px 10px', fontSize: '12px', borderRadius: '10px', color: '#047857', background: '#ECFDF5', borderColor: '#A7F3D0' }}>
                    <BookmarkCheck size={13} color="#059669" />
                    <span>{commandFeedback}</span>
                  </div>
                )}
                {isGenerating && (
                  <div className="bsl-info-box" role="status" style={{ marginBottom: '6px', padding: '6px 10px', fontSize: '12px', borderRadius: '10px' }}>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Creating your next whiteboard…</span>
                  </div>
                )}
                {renderComposer(false)}
            </div>
          </div>
        </div>
      ) : activeFreehand ? (
        <div className="track-workspace-main" style={{ padding: 0 }}>
          {sidebar}
          <div className="track-workspace-main" style={{ flexDirection: 'column', gap: '8px', padding: '10px 12px', minWidth: 0, background: '#fbfbfa' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '8px 12px', borderRadius: '12px', border: '1px solid rgba(55, 53, 47, 0.1)', background: '#fff' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                {renderSidebarExpandButton()}
                <button
                  type="button"
                  className="wb-studio-header-pill"
                  onClick={onBack}
                  title="Return to Learning Hub"
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  className="wb-studio-header-pill"
                  onClick={() => {
                    setActiveFreehandId(null);
                    if (sessionBoards.length > 0) setActiveBoardId(sessionBoards[0].id);
                  }}
                  title="Switch to AI Whiteboard"
                >
                  <Sparkles size={12} color="#7C3AED" />
                  <span>AI Whiteboard</span>
                </button>
                <input
                  type="text"
                  value={activeFreehand.title}
                  onChange={(e) => handleRenameFreehand(activeFreehand.id, e.target.value)}
                  onBlur={(e) => {
                    if (!e.target.value.trim()) handleRenameFreehand(activeFreehand.id, 'Untitled Canvas');
                  }}
                  aria-label="Canvas title"
                  style={{ fontSize: '13px', fontWeight: 600, color: '#191919', border: '1px solid transparent', borderRadius: '6px', padding: '4px 8px', background: 'transparent', minWidth: '180px', maxWidth: '340px', outline: 'none' }}
                />
                <span style={{ padding: '2px 7px', borderRadius: '999px', background: 'rgba(55, 53, 47, 0.06)', color: '#5C5A55', fontSize: '10px', fontWeight: 600 }}>
                  Auto-saved
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="wb-studio-header-pill"
                  onClick={() => setShareTarget({ type: 'canvas', id: activeFreehand.id, title: activeFreehand.title })}
                  title="Share read-only link"
                >
                  <Share2 size={13} />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  className="wb-studio-header-pill"
                  onClick={() => {
                    setDeleteCanvasError(null);
                    setPendingDeleteCanvas(activeFreehand);
                  }}
                  title="Delete this canvas"
                  style={{ color: '#B91C1C' }}
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0, borderRadius: '14px', overflow: 'hidden', border: '1px solid rgba(55, 53, 47, 0.1)', boxShadow: '0 2px 12px rgba(15, 23, 42, 0.04)', background: '#fff', display: 'flex', flexDirection: 'column' }}>
              <Whiteboard
                key={activeFreehand.id}
                entityKey={activeFreehand.id}
                storageKey={`bsl_wb_${activeFreehand.id}`}
                floatingTitle={activeFreehand.title}
                exportFilename={`${activeFreehand.title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'canvas'}.png`}
                canSaveRemote={true}
                onLoadRemote={() => api.getProblemWhiteboard(activeFreehand.id)}
                onSaveRemote={(data) => api.saveProblemWhiteboard(activeFreehand.id, data)}
                themeMode="toggleable"
                isNightMode={freehandNight}
                onToggleNightMode={() => setFreehandNight((n) => !n)}
                allowPopOut={false}
                hidePlaceholder={true}
                dockedBorderRadius="0px"
              />
            </div>
            <div style={{ width: 'min(100%, 780px)', alignSelf: 'center', flexShrink: 0 }}>
              {errorMsg && <div className="bsl-banner bsl-banner--danger" role="alert" style={{ marginBottom: '6px' }}>{errorMsg}</div>}
              {isGenerating && (
                <div className="bsl-info-box" role="status" style={{ marginBottom: '6px', padding: '6px 10px', fontSize: '12px', borderRadius: '10px' }}>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Creating your next whiteboard…</span>
                </div>
              )}
              {renderComposer(false)}
            </div>
          </div>
        </div>
      ) : (
        <div className="track-workspace-main" style={{ padding: 0 }}>
          {sidebar}
          <div className="track-workspace-main" style={{ flexDirection: 'column', padding: 0, minWidth: 0 }}>
            <header className="track-tab-bar" style={{ minHeight: '60px', flexShrink: 0, flexWrap: 'wrap', padding: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                {renderSidebarExpandButton('bsl-btn bsl-btn-secondary')}
                <button type="button" onClick={onBack} className="bsl-btn bsl-btn-secondary" aria-label="Return to Learning Hub">
                  <ArrowLeft size={14} />
                  <span>Back</span>
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {sessionBoards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveBoardId(sessionBoards[0].id)}
                    className="bsl-btn bsl-btn-secondary"
                    title="Resume last board"
                  >
                    <FileText size={13} />
                    <span>Resume Last Board</span>
                  </button>
                )}
              </div>
            </header>
            <main className="track-empty-state" style={{ flex: 1, overflowY: 'auto', padding: '32px 24px' }}>
              <div style={{ width: '100%', maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div style={{ textAlign: 'center', padding: '0 12px' }}>
                  <h1 style={{ margin: '0 0 8px', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.025em', color: '#191919' }}>
                    Turn any idea, note, or PDF into a live whiteboard
                  </h1>
                  <p style={{ margin: 0, fontSize: '14px', color: '#6B6966', lineHeight: 1.5 }}>
                    Upload a PDF, paste notes or code, or describe a diagram, flow, or concept — press Enter to generate.
                  </p>
                </div>
                {renderComposer(true)}
                {isGenerating && (
                  <div className="bsl-info-box" role="status">
                    <Loader2 size={15} className="animate-spin" />
                    <span>Designing interactive visuals &amp; voice walkthrough on your whiteboard...</span>
                  </div>
                )}
                {errorMsg && <div className="bsl-banner bsl-banner--danger" role="alert">{errorMsg}</div>}
                {!isGenerating && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center' }}>
                    {STARTER_PROMPTS.map((example) => (
                      <button
                        key={example}
                        type="button"
                        className="bsl-case-tab"
                        onClick={() => {
                          setPromptText(example);
                          void handleGenerate(example);
                        }}
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </main>
          </div>
        </div>
      )}

      {isCoursePickerOpen && (
        <CoursePdfPickerModal
          isOpen={isCoursePickerOpen}
          onClose={() => setIsCoursePickerOpen(false)}
          onSelectFile={handleFileSelected}
        />
      )}

      <BillingModal
        isOpen={isBillingOpen}
        status={billingStatus}
        quotaReason={billingQuotaMsg}
        onClose={() => {
          setIsBillingOpen(false);
          setBillingQuotaMsg(null);
        }}
      />

      {shareTarget && (
        <ShareBoardModal
          isOpen={true}
          boardType={shareTarget.type}
          boardId={shareTarget.id}
          boardTitle={shareTarget.title}
          onClose={() => setShareTarget(null)}
        />
      )}

      {(pendingDeleteCanvas || pendingDeleteBoard) && (
        <div
          className="bsl-modal-backdrop"
          onClick={() => {
            if (!isDeletingCanvas) {
              setPendingDeleteCanvas(null);
              setPendingDeleteBoard(null);
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-canvas-modal-title"
        >
          <div
            className="bsl-modal-card"
            style={{ width: 'min(420px, 100%)', borderRadius: '14px', padding: '20px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <h2 id="delete-canvas-modal-title" style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#191919' }}>
                {pendingDeleteBoard ? 'Delete whiteboard?' : 'Delete canvas?'}
              </h2>
              <button
                type="button"
                className="bsl-modal-close"
                disabled={isDeletingCanvas}
                onClick={() => {
                  setPendingDeleteCanvas(null);
                  setPendingDeleteBoard(null);
                }}
                aria-label="Cancel delete"
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#5C5A55', lineHeight: 1.5 }}>
              Are you sure you want to delete{' '}
              <strong style={{ color: '#191919' }}>
                {pendingDeleteBoard ? pendingDeleteBoard.title : pendingDeleteCanvas?.title}
              </strong>
              ? This cannot be undone.
            </p>
            {deleteCanvasError && (
              <div className="bsl-banner bsl-banner--danger" role="alert" style={{ marginBottom: '14px', fontSize: '12px' }}>
                {deleteCanvasError}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="wb-studio-header-pill"
                disabled={isDeletingCanvas}
                onClick={() => {
                  setPendingDeleteCanvas(null);
                  setPendingDeleteBoard(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="wb-studio-header-pill"
                disabled={isDeletingCanvas}
                onClick={() => {
                  if (pendingDeleteBoard) {
                    void handleDeleteBoard(pendingDeleteBoard);
                  } else if (pendingDeleteCanvas) {
                    void handleDeleteFreehand(pendingDeleteCanvas.id);
                  }
                }}
                style={{ backgroundColor: '#DC2626', borderColor: '#DC2626', color: '#FFFFFF', opacity: isDeletingCanvas ? 0.7 : 1 }}
              >
                {isDeletingCanvas ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  'Delete'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WhiteboardChatStudio;
