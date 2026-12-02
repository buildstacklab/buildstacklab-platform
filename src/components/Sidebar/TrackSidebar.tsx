import React, { useState, useMemo, useEffect } from 'react';
import {
  FileText,
  Search,
  CheckCircle2,
  Trash2,
  Eye,
  Download,
  Loader2,
  X,
  Circle,
  Filter,
  UploadCloud,
  PanelLeftClose,
  PanelLeftOpen,
  Bookmark,
  Tag,
} from 'lucide-react';
import { formatTagLabel } from '../../hooks/useProblemTags';

export interface TrackSidebarItem {
  id: string;
  title: string;
  category?: string;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | string;
  isSolved?: boolean;
  isRevisit?: boolean;
  tags?: string[];
  metaBadge?: string;
  subtitle?: string;
  documentId?: string;
}

export interface TrackSidebarDocument {
  id: string;
  title: string;
  filename?: string;
  problemCount?: number;
  downloadUrl?: string;
  status?: string;
}

export interface TrackSidebarProps {
  // 1. Branding & Header
  trackTitle: string;
  trackSubtitle?: string;
  trackIcon: React.ReactNode;
  trackBadge?: string;
  themeColor?: string;
  themeBg?: string;

  // 2. Solved Stats & Progress Bar
  solvedCount?: number;
  totalCount?: number;
  showProgressBar?: boolean;
  stats?: {
    solved?: number;
    total?: number;
    easy?: number;
    medium?: number;
    hard?: number;
  };

  // 3. Primary Ingest Action Button
  ingestButtonText?: string;
  ingestButtonIcon?: React.ReactNode;
  onIngestClick?: () => void;
  ingestButton?: {
    label: string;
    onClick: () => void;
  };

  // 4. Ingested Documents / Literature Section
  documents?: TrackSidebarDocument[];
  documentsLabel?: string;
  selectedDocIds?: string[];
  onSelectedDocIdsChange?: (docIds: string[]) => void;
  selectedDocId?: string | null;
  onSelectDocFilter?: (docId: string | null) => void;
  onReadDocument?: (doc: TrackSidebarDocument) => void;
  onDownloadDocument?: (doc: TrackSidebarDocument) => void;
  onDeleteDocument?: (docId: string, docTitle: string) => void;

  // 5. Search Bar & Category Filter Pills
  searchQuery: string;
  onSearchChange: (query: string) => void;
  searchPlaceholder?: string;
  categories?: string[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  selectedTagFilter?: string | null;
  onSelectTagFilter?: (tag: string | null) => void;
  availableTags?: string[];
  revisitOnly?: boolean;
  onToggleRevisitFilter?: () => void;
  revisitCount?: number;
  onToggleItemRevisit?: (id: string) => void;

  // 6. Challenges / Items List
  items: TrackSidebarItem[];
  selectedItemId: string;
  onSelectItem: (id: string) => void;
  isLoading?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;

  // 7. Optional Top & Bottom Slots
  headerSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  activeFilter?: {
    docTitle: string;
    count: number;
    onClear: () => void;
  };

  // 8. Collapse / Expand Sidebar Support
  isCollapsed?: boolean;
  onToggleCollapse?: (collapsed: boolean) => void;
}

export const TrackSidebar: React.FC<TrackSidebarProps> = ({
  trackTitle,
  trackSubtitle,
  trackIcon,
  trackBadge,
  solvedCount,
  totalCount,
  showProgressBar = true,
  stats,
  ingestButtonText,
  ingestButtonIcon,
  onIngestClick,
  ingestButton,
  documents = [],
  documentsLabel,
  selectedDocIds: propSelectedDocIds,
  onSelectedDocIdsChange,
  selectedDocId,
  onSelectDocFilter,
  onReadDocument,
  onDownloadDocument,
  onDeleteDocument,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search challenges...',
  categories = [],
  selectedCategory,
  onSelectCategory,
  selectedTagFilter = null,
  onSelectTagFilter,
  availableTags = [],
  revisitOnly = false,
  onToggleRevisitFilter,
  revisitCount,
  onToggleItemRevisit,
  items,
  selectedItemId,
  onSelectItem,
  isLoading = false,
  loadingMessage = 'Loading challenges...',
  emptyMessage,
  headerSlot,
  footerSlot,
  isCollapsed: propIsCollapsed,
  onToggleCollapse: propOnToggleCollapse,
}) => {
  // Sidenav collapse state: fallback to internal persisted state if not controlled by parent
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('learning_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Cross-component sync for sidebar collapse (Navbar, Keybinding, and Multi-track workspaces)
  useEffect(() => {
    const handleSync = () => {
      try {
        const val = localStorage.getItem('learning_sidebar_collapsed') === 'true';
        setInternalCollapsed(val);
      } catch {}
    };
    window.addEventListener('sidebar-collapse-toggle', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('sidebar-collapse-toggle', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const isActuallyCollapsed = propIsCollapsed !== undefined ? propIsCollapsed : internalCollapsed;

  const handleToggle = (next: boolean) => {
    if (propOnToggleCollapse) {
      propOnToggleCollapse(next);
    }
    setInternalCollapsed(next);
    try {
      localStorage.setItem('learning_sidebar_collapsed', String(next));
      window.dispatchEvent(new Event('sidebar-collapse-toggle'));
    } catch {}
  };

  const effectiveSolvedCount = stats?.solved ?? solvedCount;
  const effectiveTotalCount = stats?.total ?? totalCount;

  const effectiveIngestText = ingestButton?.label || ingestButtonText;
  const effectiveIngestClick = ingestButton?.onClick || onIngestClick;

  // Document filter selection state
  const [internalSelectedDocIds, setInternalSelectedDocIds] = useState<string[]>([]);
  const isControlledDocIds = propSelectedDocIds !== undefined || selectedDocId !== undefined;
  const selectedDocIds = useMemo(() => {
    if (propSelectedDocIds !== undefined) return propSelectedDocIds;
    if (selectedDocId !== undefined) return selectedDocId ? [selectedDocId] : [];
    return internalSelectedDocIds;
  }, [propSelectedDocIds, selectedDocId, internalSelectedDocIds]);

  const handleToggleDoc = (docId: string) => {
    let next: string[];
    if (selectedDocIds.includes(docId)) {
      next = selectedDocIds.filter((id) => id !== docId);
    } else {
      next = [...selectedDocIds, docId];
    }
    if (!isControlledDocIds) {
      setInternalSelectedDocIds(next);
    }
    if (onSelectedDocIdsChange) {
      onSelectedDocIdsChange(next);
    }
    if (onSelectDocFilter) {
      onSelectDocFilter(next.length > 0 ? next[next.length - 1] : null);
    }
  };

  const handleClearDocFilter = () => {
    if (!isControlledDocIds) {
      setInternalSelectedDocIds([]);
    }
    if (onSelectedDocIdsChange) {
      onSelectedDocIdsChange([]);
    }
    if (onSelectDocFilter) {
      onSelectDocFilter(null);
    }
  };

  const selectedDocTitles = useMemo(() => {
    if (selectedDocIds.length === 0) return '';
    const matchedDocs = documents.filter((d) => selectedDocIds.includes(d.id));
    if (matchedDocs.length === 0) return '';
    if (matchedDocs.length === 1) return matchedDocs[0].title;
    return `${matchedDocs.length} PDFs`;
  }, [documents, selectedDocIds]);

  const activeTagFilter = selectedTagFilter || (revisitOnly ? 'REVISIT' : null);

  // Compute tag counts across items in this track so filter pills show live counts
  const tagFilterEntries = useMemo(() => {
    const counts = new Map<string, number>();
    const canonicalNames = new Map<string, string>();
    canonicalNames.set('revisit', 'REVISIT');
    counts.set('revisit', 0);

    availableTags.forEach((t) => {
      const k = t.toLowerCase();
      if (!canonicalNames.has(k)) canonicalNames.set(k, t);
    });

    items.forEach((item) => {
      const itemTags = item.tags || (item.isRevisit ? ['REVISIT'] : []);
      const seenItem = new Set<string>();
      itemTags.forEach((t) => {
        const k = t.toLowerCase();
        if (seenItem.has(k)) return;
        seenItem.add(k);
        if (!canonicalNames.has(k)) canonicalNames.set(k, t);
        counts.set(k, (counts.get(k) || 0) + 1);
      });
    });

    const entries: Array<{ tag: string; count: number }> = [];
    const revCount = typeof revisitCount === 'number' ? revisitCount : (counts.get('revisit') || 0);
    entries.push({ tag: 'REVISIT', count: revCount });

    counts.forEach((count, key) => {
      if (key === 'revisit') return;
      if (count > 0 || (activeTagFilter && activeTagFilter.toLowerCase() === key)) {
        entries.push({ tag: canonicalNames.get(key) || key, count });
      }
    });
    return entries;
  }, [items, availableTags, revisitCount, activeTagFilter]);

  // Filter items by selected document(s) and active Tag filter
  const displayedItems = useMemo(() => {
    let list = items;
    if (selectedDocIds.length > 0) {
      list = list.filter((item) => item.documentId && selectedDocIds.includes(item.documentId));
    }
    if (activeTagFilter) {
      const targetLower = activeTagFilter.toLowerCase();
      list = list.filter((item) => {
        const itemTags = item.tags || (item.isRevisit ? ['REVISIT'] : []);
        return itemTags.some((t) => t.toLowerCase() === targetLower);
      });
    }
    return list;
  }, [items, selectedDocIds, activeTagFilter]);

  // Auto-select first item when filtered list changes and currently selected item is not in the filtered subset
  useEffect(() => {
    if (selectedDocIds.length > 0 && displayedItems.length > 0) {
      const isCurrentInFiltered = displayedItems.some((item) => item.id === selectedItemId);
      if (!isCurrentInFiltered) {
        onSelectItem(displayedItems[0].id);
      }
    }
  }, [displayedItems, selectedItemId, selectedDocIds, onSelectItem]);

  const getDifficultyColor = (diff?: string) => {
    switch ((diff || '').toUpperCase()) {
      case 'EASY':
        return '#15803D';
      case 'HARD':
        return '#B91C1C';
      default:
        return '#B45309';
    }
  };

  const getDifficultyBg = (diff?: string) => {
    switch ((diff || '').toUpperCase()) {
      case 'EASY':
        return '#F0FDF4';
      case 'HARD':
        return '#FEF2F2';
      default:
        return '#FFFBEB';
    }
  };

  const getDifficultyBorder = (diff?: string) => {
    switch ((diff || '').toUpperCase()) {
      case 'EASY':
        return '#BBF7D0';
      case 'HARD':
        return '#FECACA';
      default:
        return '#FDE68A';
    }
  };

  const hasProgress = typeof effectiveSolvedCount === 'number' && typeof effectiveTotalCount === 'number';
  const progressPercent = hasProgress && effectiveTotalCount! > 0 ? Math.round((effectiveSolvedCount! / effectiveTotalCount!) * 100) : 0;

  // Render Slim 42px Collapsed Rail
  if (isActuallyCollapsed) {
    return (
      <aside
        style={{
          width: '42px',
          minWidth: '42px',
          maxWidth: '42px',
          height: '100%',
          maxHeight: '100%',
          minHeight: 0,
          backgroundColor: '#FFFFFF',
          borderRight: '1px solid #E3E1DE',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '10px 0',
          gap: '12px',
          flexShrink: 0,
          zIndex: 10,
          userSelect: 'none',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
        }}
      >
        <button
          type="button"
          onClick={() => handleToggle(false)}
          title="Expand sidebar (Ctrl+B)"
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '6px',
            border: '1px solid #E3E1DE',
            backgroundColor: '#F7F6F5',
            color: '#191919',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = '#000000';
            e.currentTarget.style.color = '#FFFFFF';
            e.currentTarget.style.borderColor = '#000000';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = '#F7F6F5';
            e.currentTarget.style.color = '#191919';
            e.currentTarget.style.borderColor = '#E3E1DE';
          }}
        >
          <PanelLeftOpen size={14} />
        </button>

        <div
          title={trackTitle}
          style={{
            width: '28px',
            height: '28px',
            borderRadius: '6px',
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#191919',
          }}
        >
          {trackIcon}
        </div>

        {effectiveIngestClick && (
          <button
            type="button"
            onClick={effectiveIngestClick}
            title={effectiveIngestText || 'Ingest paper'}
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              backgroundColor: '#FFFFFF',
              color: '#4A4845',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#F7F6F5';
              e.currentTarget.style.color = '#000000';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#FFFFFF';
              e.currentTarget.style.color = '#4A4845';
            }}
          >
            <UploadCloud size={14} />
          </button>
        )}

        {hasProgress && (
          <div
            title={`Solved: ${effectiveSolvedCount}/${effectiveTotalCount}`}
            style={{
              marginTop: 'auto',
              fontSize: '10px',
              fontWeight: 700,
              color: '#15803D',
              backgroundColor: '#F0FDF4',
              border: '1px solid #BBF7D0',
              padding: '2px 4px',
              borderRadius: '10px',
              textAlign: 'center',
            }}
          >
            {effectiveSolvedCount}
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside
      style={{
        width: '320px',
        minWidth: '320px',
        maxWidth: '320px',
        height: '100%',
        maxHeight: '100%',
        minHeight: 0,
        backgroundColor: '#FFFFFF',
        borderRight: '1px solid #E3E1DE',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        userSelect: 'none',
        overflow: 'hidden',
        zIndex: 10,
      }}
    >
      {/* Optional Top Slot */}
      {headerSlot}

      {/* 1. Track Header & Title Card */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid #E3E1DE',
          backgroundColor: '#FFFFFF',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                backgroundColor: '#F7F6F5',
                border: '1px solid #E3E1DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {trackIcon}
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#000000',
                  margin: 0,
                  letterSpacing: '-0.015em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  fontFamily: "'Inter', sans-serif",
                }}
              >
                {trackTitle}
              </h3>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
            {/* Badge or Solved Counter */}
            {hasProgress ? (
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#191919',
                  backgroundColor: '#F7F6F5',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  border: '1px solid #E3E1DE',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  flexShrink: 0,
                  letterSpacing: '-0.01em',
                }}
              >
                <CheckCircle2 size={11} color="#10B981" />
                <span>
                  {effectiveSolvedCount}/{effectiveTotalCount}
                </span>
              </span>
            ) : trackBadge ? (
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 600,
                  color: '#6B6966',
                  backgroundColor: '#F7F6F5',
                  padding: '2px 7px',
                  borderRadius: '4px',
                  border: '1px solid #E3E1DE',
                  flexShrink: 0,
                  letterSpacing: '-0.01em',
                }}
              >
                {trackBadge}
              </span>
            ) : null}

            {/* Collapse Sidebar Button */}
            <button
              type="button"
              onClick={() => handleToggle(true)}
              title="Collapse sidebar (Ctrl+B)"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '26px',
                height: '26px',
                borderRadius: '5px',
                border: '1px solid #E3E1DE',
                backgroundColor: '#FFFFFF',
                color: '#6B6966',
                cursor: 'pointer',
                flexShrink: 0,
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#F7F6F5';
                e.currentTarget.style.color = '#000000';
                e.currentTarget.style.borderColor = '#CBD5E1';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#FFFFFF';
                e.currentTarget.style.color = '#6B6966';
                e.currentTarget.style.borderColor = '#E3E1DE';
              }}
            >
              <PanelLeftClose size={13} />
            </button>
          </div>
        </div>

        {trackSubtitle && (
          <p
            style={{
              fontSize: '11px',
              color: '#6B6966',
              margin: '0 0 8px 0',
              lineHeight: 1.4,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {trackSubtitle}
          </p>
        )}

        {/* Progress Bar */}
        {showProgressBar && hasProgress && (
          <div style={{ marginBottom: '8px' }}>
            <div
              style={{
                width: '100%',
                height: '4px',
                backgroundColor: '#EAE7E3',
                borderRadius: '2px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progressPercent}%`,
                  height: '100%',
                  backgroundColor: '#000000',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>
        )}

        {/* Ingest Action Button (Cognition Solid Black Button) */}
        {effectiveIngestText && effectiveIngestClick && (
          <button
            type="button"
            onClick={effectiveIngestClick}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              backgroundColor: '#000000',
              color: '#FFFFFF',
              border: '1px solid #000000',
              borderRadius: '6px',
              padding: '7px 12px',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '-0.01em',
              cursor: 'pointer',
              transition: 'background-color 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#262626';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = '#000000';
            }}
          >
            {ingestButtonIcon || <UploadCloud size={14} />}
            <span>{effectiveIngestText}</span>
          </button>
        )}
      </div>

      {/* 2. Ingested Literature & Documents Section */}
      {documents.length > 0 ? (
        <div style={{ padding: '8px 12px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FAFAF9', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <FileText size={12} color="#6B6966" />
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966', letterSpacing: '-0.01em' }}>
                {documentsLabel || `Literature & PDFs (${documents.length})`}
              </span>
            </div>
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={handleClearDocFilter}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#000000',
                  fontSize: '11px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                  textDecoration: 'underline',
                }}
              >
                Clear
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '130px', overflowY: 'auto' }}>
            {documents.map((doc) => {
              const isDocSelected = selectedDocIds.includes(doc.id);
              return (
                <div
                  key={doc.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 8px',
                    backgroundColor: isDocSelected ? '#FFFFFF' : '#F7F6F5',
                    borderRadius: '6px',
                    border: isDocSelected ? '1px solid #000000' : '1px solid #E3E1DE',
                    fontSize: '11px',
                    transition: 'all 0.15s ease',
                    boxShadow: isDocSelected ? '0 1px 3px rgba(0,0,0,0.04)' : 'none',
                  }}
                >
                  <div
                    onClick={() => handleToggleDoc(doc.id)}
                    title={isDocSelected ? `Uncheck to show all challenges` : `Filter challenges generated from "${doc.title}"`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '7px',
                      overflow: 'hidden',
                      flex: 1,
                      minWidth: 0,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isDocSelected}
                      onChange={(e) => {
                        e.stopPropagation();
                        handleToggleDoc(doc.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title={isDocSelected ? `Uncheck to show all challenges` : `Filter challenges from "${doc.title}"`}
                      style={{
                        width: '13px',
                        height: '13px',
                        cursor: 'pointer',
                        accentColor: '#000000',
                        flexShrink: 0,
                      }}
                    />
                    <FileText size={12} color={isDocSelected ? '#000000' : '#8A8784'} style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        color: isDocSelected ? '#000000' : '#191919',
                        fontWeight: isDocSelected ? 600 : 500,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        fontSize: '11px',
                      }}
                    >
                      {doc.title}
                    </span>
                    {typeof doc.problemCount === 'number' && doc.problemCount > 0 && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          backgroundColor: '#EAE7E3',
                          color: '#191919',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          flexShrink: 0,
                          fontFamily: "'JetBrains Mono', monospace",
                        }}
                      >
                        {doc.problemCount}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    {onReadDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReadDocument(doc);
                        }}
                        title="Read this document in PDF viewer"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#6B6966',
                          cursor: 'pointer',
                          padding: '2px',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
                        onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
                      >
                        <Eye size={13} />
                      </button>
                    )}
                    {onDownloadDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDownloadDocument(doc);
                        }}
                        title="Download file"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#6B6966',
                          cursor: 'pointer',
                          padding: '2px',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.color = '#000000')}
                        onMouseLeave={(e) => (e.currentTarget.style.color = '#6B6966')}
                      >
                        <Download size={13} />
                      </button>
                    )}
                    {onDeleteDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteDocument(doc.id, doc.title);
                        }}
                        title="Delete document and its generated challenges"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#8A8784',
                          cursor: 'pointer',
                          padding: '2px',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.color = '#DC2626')}
                        onMouseLeave={(e) => (e.currentTarget.style.color = '#8A8784')}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : effectiveIngestClick ? (
        <div style={{ padding: '8px 12px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FAFAF9', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <FileText size={12} color="#8A8784" />
            <span style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966', letterSpacing: '-0.01em' }}>
              Literature & PDFs (0)
            </span>
          </div>
          <button
            type="button"
            onClick={effectiveIngestClick}
            style={{
              background: 'none',
              border: 'none',
              color: '#000000',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <UploadCloud size={12} />
            <span>Upload PDF</span>
          </button>
        </div>
      ) : null}

      {/* 3. Search Bar & Category Filter Pills */}
      <div
        style={{
          padding: '8px 12px',
          borderBottom: '1px solid #E3E1DE',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          backgroundColor: '#FFFFFF',
          flexShrink: 0,
        }}
      >
        <div style={{ position: 'relative' }}>
          <Search size={13} color="#8A8784" style={{ position: 'absolute', left: '9px', top: '8px' }} />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '6px 26px 6px 28px',
              fontSize: '12px',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              outline: 'none',
              backgroundColor: '#F7F6F5',
              color: '#191919',
              fontFamily: "'Inter', sans-serif",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              style={{
                position: 'absolute',
                right: '7px',
                top: '7px',
                background: 'none',
                border: 'none',
                color: '#8A8784',
                cursor: 'pointer',
                padding: '1px',
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Category & Tag Filter Pills */}
        {((categories.length > 0 && onSelectCategory) || onSelectTagFilter || onToggleRevisitFilter) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {(onSelectTagFilter || onToggleRevisitFilter) && (
              <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }}>
                {tagFilterEntries.map(({ tag, count }) => {
                  const isRev = tag.toUpperCase() === 'REVISIT';
                  const isActive = Boolean(activeTagFilter && activeTagFilter.toLowerCase() === tag.toLowerCase());
                  const handleClick = () => {
                    if (onSelectTagFilter) {
                      onSelectTagFilter(isActive ? null : tag);
                    } else if (isRev && onToggleRevisitFilter) {
                      onToggleRevisitFilter();
                    }
                  };
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={handleClick}
                      title={isActive ? `Clear "${formatTagLabel(tag)}" filter` : `Filter to "${formatTagLabel(tag)}"`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        letterSpacing: '-0.01em',
                        padding: '3px 9px',
                        borderRadius: '12px',
                        border: isActive
                          ? (isRev ? '1px solid #B45309' : '1px solid #1D4ED8')
                          : (isRev ? '1px solid #FDE68A' : '1px solid #BFDBFE'),
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        backgroundColor: isActive
                          ? (isRev ? '#B45309' : '#1D4ED8')
                          : (isRev ? '#FFFBEB' : '#EFF6FF'),
                        color: isActive
                          ? '#FFFFFF'
                          : (isRev ? '#92400E' : '#1E40AF'),
                        transition: 'all 0.15s ease',
                        flexShrink: 0,
                      }}
                    >
                      {isRev ? (
                        <Bookmark
                          size={11}
                          fill={isActive ? '#FFFFFF' : '#D97706'}
                          color={isActive ? '#FFFFFF' : '#D97706'}
                        />
                      ) : (
                        <Tag size={10} />
                      )}
                      <span>
                        {formatTagLabel(tag)} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {categories.length > 0 && onSelectCategory && (
              <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }}>
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onSelectCategory(cat)}
                      style={{
                        fontSize: '11px',
                        fontWeight: active ? 600 : 500,
                        letterSpacing: '-0.01em',
                        padding: '3px 9px',
                        borderRadius: '12px',
                        border: active ? '1px solid #000000' : '1px solid #E3E1DE',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        backgroundColor: active ? '#000000' : '#F7F6F5',
                        color: active ? '#FFFFFF' : '#6B6966',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Active Document Filter Notification Badge */}
      {selectedDocIds.length > 0 && (
        <div
          style={{
            padding: '6px 12px',
            backgroundColor: '#F7F6F5',
            borderBottom: '1px solid #E3E1DE',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            fontSize: '11px',
            color: '#191919',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', minWidth: 0 }}>
            <Filter size={12} color="#000000" style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '11px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Filtered: {selectedDocTitles} ({displayedItems.length})
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearDocFilter}
            style={{
              background: '#FFFFFF',
              border: '1px solid #E3E1DE',
              color: '#191919',
              fontWeight: 600,
              fontSize: '10px',
              cursor: 'pointer',
              padding: '2px 7px',
              borderRadius: '4px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
            }}
          >
            <X size={10} />
            <span>Show All</span>
          </button>
        </div>
      )}

      {/* 4. Challenges / Items List */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          backgroundColor: '#FFFFFF',
        }}
      >
        {isLoading && displayedItems.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '120px', gap: '8px', color: '#6B6966', fontSize: '12px' }}>
            <Loader2 size={16} className="animate-spin" />
            <span>{loadingMessage}</span>
          </div>
        ) : displayedItems.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: '#8A8784', fontSize: '12px' }}>
            {activeTagFilter ? (
              <div>
                <p style={{ margin: '0 0 8px 0', color: '#6B6966' }}>
                  No challenges tagged with "{formatTagLabel(activeTagFilter)}" yet.
                </p>
                {(onSelectTagFilter || onToggleRevisitFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectTagFilter) onSelectTagFilter(null);
                      else if (onToggleRevisitFilter) onToggleRevisitFilter();
                    }}
                    style={{
                      backgroundColor: '#000000',
                      color: '#FFFFFF',
                      border: '1px solid #000000',
                      borderRadius: '6px',
                      padding: '5px 12px',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Show All Challenges
                  </button>
                )}
              </div>
            ) : selectedDocIds.length > 0 ? (
              <div>
                <p style={{ margin: '0 0 8px 0', color: '#6B6966' }}>
                  No challenges found for the selected PDF{selectedDocIds.length > 1 ? 's' : ''}.
                </p>
                <button
                  type="button"
                  onClick={handleClearDocFilter}
                  style={{
                    backgroundColor: '#000000',
                    color: '#FFFFFF',
                    border: '1px solid #000000',
                    borderRadius: '6px',
                    padding: '5px 12px',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Show All Challenges
                </button>
              </div>
            ) : (
              emptyMessage || 'No challenges found matching your filter.'
            )}
          </div>
        ) : (
          displayedItems.map((item) => {
            const isSelected = item.id === selectedItemId;
            const diffColor = getDifficultyColor(item.difficulty);
            const diffBg = getDifficultyBg(item.difficulty);
            const diffBorder = getDifficultyBorder(item.difficulty);

            return (
              <div
                key={item.id}
                onClick={() => onSelectItem(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  backgroundColor: isSelected ? '#F7F6F5' : '#FFFFFF',
                  border: isSelected ? '1px solid #000000' : '1px solid #E3E1DE',
                  boxShadow: isSelected ? '0 1px 3px rgba(0, 0, 0, 0.04)' : 'none',
                  transition: 'all 0.15s ease',
                  gap: '8px',
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.backgroundColor = '#FAFAF9';
                    e.currentTarget.style.borderColor = '#D8D5D0';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.backgroundColor = '#FFFFFF';
                    e.currentTarget.style.borderColor = '#E3E1DE';
                  }
                }}
              >
                {/* Left: Solved Indicator + Title + Category */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', minWidth: 0, flex: 1 }}>
                  <div style={{ marginTop: '2px', flexShrink: 0 }}>
                    {item.isSolved ? (
                      <CheckCircle2 size={14} color="#10B981" />
                    ) : (
                      <Circle size={14} color="#D8D5D0" />
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      title={item.title}
                      style={{
                        fontSize: '12px',
                        fontWeight: isSelected ? 600 : 500,
                        color: isSelected ? '#000000' : '#191919',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        lineHeight: 1.35,
                      }}
                    >
                      {item.title}
                    </div>
                    {(item.category || item.subtitle || item.metaBadge || (item.tags && item.tags.some((t) => t.toUpperCase() !== 'REVISIT'))) && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          flexWrap: 'wrap',
                          fontSize: '10.5px',
                          color: '#6B6966',
                          marginTop: '2px',
                          fontFamily: "'Inter', sans-serif",
                        }}
                      >
                        {(item.category || item.subtitle || item.metaBadge) && (
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '140px' }}>
                            {item.category || item.subtitle || item.metaBadge}
                          </span>
                        )}
                        {(item.tags || [])
                          .filter((t) => t.toUpperCase() !== 'REVISIT')
                          .slice(0, 2)
                          .map((t) => (
                            <span
                              key={t}
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 600,
                                color: '#1E40AF',
                                backgroundColor: '#EFF6FF',
                                border: '1px solid #BFDBFE',
                                padding: '0px 5px',
                                borderRadius: '4px',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {formatTagLabel(t)}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: Revisit toggle + Difficulty badge */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {onToggleItemRevisit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleItemRevisit(item.id);
                      }}
                      title={item.isRevisit ? 'Remove Revisit tag' : 'Tag for Revisit'}
                      aria-label={item.isRevisit ? 'Remove Revisit tag' : 'Tag for Revisit'}
                      style={{
                        background: item.isRevisit ? '#FFFBEB' : 'transparent',
                        border: item.isRevisit ? '1px solid #FDE68A' : '1px solid transparent',
                        borderRadius: '4px',
                        padding: '2px 4px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.12s ease',
                      }}
                    >
                      <Bookmark
                        size={12}
                        fill={item.isRevisit ? '#D97706' : 'none'}
                        color={item.isRevisit ? '#D97706' : '#A8A29E'}
                      />
                    </button>
                  )}

                  {item.difficulty && (
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        color: diffColor,
                        backgroundColor: diffBg,
                        border: `1px solid ${diffBorder}`,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        flexShrink: 0,
                        letterSpacing: '-0.01em',
                      }}
                    >
                      {item.difficulty}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Optional Bottom Footer Slot */}
      {footerSlot}
    </aside>
  );
};

export default TrackSidebar;
