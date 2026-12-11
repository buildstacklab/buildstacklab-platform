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
  Tag,
  Sparkles,
} from 'lucide-react';
import { formatTagLabel } from '../../hooks/useProblemTags';
import { useSidebarCollapse } from '../../hooks/useSidebarCollapse';
import { getDifficultyStyle } from '../../utils/badgeStyles';

export interface TrackSidebarItem {
  id: string;
  title: string;
  category?: string;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | 'SUPER_HARD' | string;
  isSolved?: boolean;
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
  trackTitle: string;
  trackSubtitle?: string;
  trackIcon: React.ReactNode;
  trackBadge?: string;
  themeColor?: string;
  themeBg?: string;
  solvedCount?: number;
  totalCount?: number;
  showProgressBar?: boolean;
  stats?: { solved?: number; total?: number; easy?: number; medium?: number; hard?: number; superHard?: number };
  ingestButtonText?: string;
  ingestButtonIcon?: React.ReactNode;
  onIngestClick?: () => void;
  ingestButton?: { label: string; onClick: () => void };
  secondaryActionButton?: { label: string; icon?: React.ReactNode; onClick: () => void; title?: string };
  documents?: TrackSidebarDocument[];
  documentsLabel?: string;
  selectedDocIds?: string[];
  onSelectedDocIdsChange?: (docIds: string[]) => void;
  selectedDocId?: string | null;
  onSelectDocFilter?: (docId: string | null) => void;
  onReadDocument?: (doc: TrackSidebarDocument) => void;
  onDownloadDocument?: (doc: TrackSidebarDocument) => void;
  onGenerateMoreProblems?: (doc: TrackSidebarDocument) => void;
  onDeleteDocument?: (docId: string, docTitle: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  searchPlaceholder?: string;
  categories?: string[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  selectedTagFilter?: string | null;
  onSelectTagFilter?: (tag: string | null) => void;
  availableTags?: string[];
  trackFilter?: {
    options: Array<{ id: string; label: string; count: number }>;
    selected: string;
    onSelect: (id: string) => void;
  };
  items: TrackSidebarItem[];
  selectedItemId: string;
  onSelectItem: (id: string) => void;
  isLoading?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;
  headerSlot?: React.ReactNode;
  footerSlot?: React.ReactNode;
  activeFilter?: { docTitle: string; count: number; onClear: () => void };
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
  secondaryActionButton,
  documents = [],
  documentsLabel,
  selectedDocIds: propSelectedDocIds,
  onSelectedDocIdsChange,
  selectedDocId,
  onSelectDocFilter,
  onReadDocument,
  onDownloadDocument,
  onGenerateMoreProblems,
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
  trackFilter,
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
  const { isCollapsed: internalCollapsed, setCollapsed } = useSidebarCollapse();
  const isActuallyCollapsed = propIsCollapsed !== undefined ? propIsCollapsed : internalCollapsed;

  const handleToggle = (next: boolean) => {
    propOnToggleCollapse?.(next);
    setCollapsed(next);
  };

  const effectiveSolvedCount = stats?.solved ?? solvedCount;
  const effectiveTotalCount = stats?.total ?? totalCount;
  const effectiveIngestText = ingestButton?.label || ingestButtonText;
  const effectiveIngestClick = ingestButton?.onClick || onIngestClick;

  const [internalSelectedDocIds, setInternalSelectedDocIds] = useState<string[]>([]);
  const isControlledDocIds = propSelectedDocIds !== undefined || selectedDocId !== undefined;
  const selectedDocIds = useMemo(() => {
    if (propSelectedDocIds !== undefined) return propSelectedDocIds;
    if (selectedDocId !== undefined) return selectedDocId ? [selectedDocId] : [];
    return internalSelectedDocIds;
  }, [propSelectedDocIds, selectedDocId, internalSelectedDocIds]);

  const selectedDocSet = useMemo(() => new Set(selectedDocIds), [selectedDocIds]);

  const applyDocSelection = (next: string[]) => {
    if (!isControlledDocIds) setInternalSelectedDocIds(next);
    onSelectedDocIdsChange?.(next);
    onSelectDocFilter?.(next.length > 0 ? next[next.length - 1] : null);
  };

  const handleToggleDoc = (docId: string) => {
    applyDocSelection(
      selectedDocSet.has(docId) ? selectedDocIds.filter((id) => id !== docId) : [...selectedDocIds, docId]
    );
  };

  const handleClearDocFilter = () => applyDocSelection([]);

  const selectedDocTitles = useMemo(() => {
    if (selectedDocIds.length === 0) return '';
    const matched = documents.filter((d) => selectedDocSet.has(d.id));
    if (matched.length === 0) return '';
    return matched.length === 1 ? matched[0].title : `${matched.length} PDFs`;
  }, [documents, selectedDocIds.length, selectedDocSet]);

  const tagFilterEntries = useMemo(() => {
    const counts = new Map<string, number>();
    const canonicalNames = new Map<string, string>();
    availableTags.forEach((t) => {
      const k = t.toLowerCase();
      if (!canonicalNames.has(k)) canonicalNames.set(k, t);
    });
    items.forEach((item) => {
      const seenItem = new Set<string>();
      (item.tags || []).forEach((t) => {
        const k = t.toLowerCase();
        if (seenItem.has(k)) return;
        seenItem.add(k);
        if (!canonicalNames.has(k)) canonicalNames.set(k, t);
        counts.set(k, (counts.get(k) || 0) + 1);
      });
    });
    const entries: Array<{ tag: string; count: number }> = [];
    counts.forEach((count, key) => {
      if (count > 0 || (selectedTagFilter && selectedTagFilter.toLowerCase() === key)) {
        entries.push({ tag: canonicalNames.get(key) || key, count });
      }
    });
    return entries;
  }, [items, availableTags, selectedTagFilter]);

  const displayedItems = useMemo(() => {
    let list = items;
    if (selectedDocIds.length > 0) {
      list = list.filter((item) => item.documentId && selectedDocSet.has(item.documentId));
    }
    if (selectedTagFilter) {
      const targetLower = selectedTagFilter.toLowerCase();
      list = list.filter((item) => (item.tags || []).some((t) => t.toLowerCase() === targetLower));
    }
    return list;
  }, [items, selectedDocIds.length, selectedDocSet, selectedTagFilter]);

  useEffect(() => {
    if (selectedDocIds.length > 0 && displayedItems.length > 0 && !displayedItems.some((item) => item.id === selectedItemId)) {
      onSelectItem(displayedItems[0].id);
    }
  }, [displayedItems, selectedItemId, selectedDocIds.length, onSelectItem]);

  const hasProgress = typeof effectiveSolvedCount === 'number' && typeof effectiveTotalCount === 'number';
  const progressPercent = hasProgress && effectiveTotalCount! > 0 ? Math.round((effectiveSolvedCount! / effectiveTotalCount!) * 100) : 0;

  if (isActuallyCollapsed) {
    return (
      <aside className="track-sidebar-aside track-sidebar-aside--collapsed">
        <button type="button" onClick={() => handleToggle(false)} title="Expand sidebar (Ctrl+B)" className="track-sidebar-expand">
          <PanelLeftOpen size={14} />
        </button>

        <div
          title={trackTitle}
          style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#191919' }}
        >
          {trackIcon}
        </div>

        {effectiveIngestClick && (
          <button type="button" onClick={effectiveIngestClick} title={effectiveIngestText || 'Ingest paper'} className="track-sidebar-toggle" style={{ width: '28px', height: '28px' }}>
            <UploadCloud size={14} />
          </button>
        )}

        {secondaryActionButton && (
          <button
            type="button"
            onClick={secondaryActionButton.onClick}
            title={secondaryActionButton.title || secondaryActionButton.label}
            className="track-sidebar-toggle"
            style={{ width: '28px', height: '28px' }}
          >
            {secondaryActionButton.icon || <Sparkles size={14} />}
          </button>
        )}

        {hasProgress && (
          <div
            title={`Solved: ${effectiveSolvedCount}/${effectiveTotalCount}`}
            style={{ marginTop: 'auto', fontSize: '10px', fontWeight: 700, color: '#15803D', backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '2px 4px', borderRadius: '10px', textAlign: 'center' }}
          >
            {effectiveSolvedCount}
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside className="track-sidebar-aside">
      {headerSlot}

      <div style={{ padding: '12px 14px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FFFFFF', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '6px', backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {trackIcon}
            </div>
            <h3 style={{ fontSize: '13px', fontWeight: 600, color: '#000000', margin: 0, letterSpacing: '-0.015em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {trackTitle}
            </h3>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
            {hasProgress ? (
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#191919', backgroundColor: '#F7F6F5', padding: '2px 8px', borderRadius: '12px', border: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <CheckCircle2 size={11} color="#10B981" />
                <span>{effectiveSolvedCount}/{effectiveTotalCount}</span>
              </span>
            ) : trackBadge ? (
              <span style={{ fontSize: '10.5px', fontWeight: 600, color: '#6B6966', backgroundColor: '#F7F6F5', padding: '2px 7px', borderRadius: '4px', border: '1px solid #E3E1DE' }}>
                {trackBadge}
              </span>
            ) : null}

            <button type="button" onClick={() => handleToggle(true)} title="Collapse sidebar (Ctrl+B)" className="track-sidebar-toggle">
              <PanelLeftClose size={13} />
            </button>
          </div>
        </div>

        {trackSubtitle && (
          <p style={{ fontSize: '11px', color: '#6B6966', margin: '0 0 8px 0', lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {trackSubtitle}
          </p>
        )}

        {showProgressBar && hasProgress && (
          <div style={{ marginBottom: '8px', width: '100%', height: '4px', backgroundColor: '#EAE7E3', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ width: `${progressPercent}%`, height: '100%', backgroundColor: '#000000', transition: 'width 0.3s ease' }} />
          </div>
        )}

        {(effectiveIngestText && effectiveIngestClick) || secondaryActionButton ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {effectiveIngestText && effectiveIngestClick && (
              <button type="button" onClick={effectiveIngestClick} className="track-sidebar-ingest-btn" style={{ flex: 1 }}>
                {ingestButtonIcon || <UploadCloud size={13} />}
                <span>{effectiveIngestText}</span>
              </button>
            )}
            {secondaryActionButton && (
              <button
                type="button"
                onClick={secondaryActionButton.onClick}
                title={secondaryActionButton.title || secondaryActionButton.label}
                className="track-sidebar-secondary-btn"
                style={{ flex: 1 }}
              >
                {secondaryActionButton.icon || <Sparkles size={13} />}
                <span>{secondaryActionButton.label}</span>
              </button>
            )}
          </div>
        ) : null}
      </div>

      {documents.length > 0 ? (
        <div style={{ padding: '8px 12px', borderBottom: '1px solid #E3E1DE', backgroundColor: '#FAFAF9', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <FileText size={12} color="#6B6966" />
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966' }}>
                {documentsLabel || `Literature & PDFs (${documents.length})`}
              </span>
            </div>
            {selectedDocIds.length > 0 && (
              <button
                type="button"
                onClick={handleClearDocFilter}
                style={{ background: 'none', border: 'none', color: '#000000', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
              >
                Clear
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '130px', overflowY: 'auto' }}>
            {documents.map((doc) => {
              const isDocSelected = selectedDocSet.has(doc.id);
              return (
                <div
                  key={doc.id}
                  className={`track-sidebar-doc-row${isDocSelected ? ' is-selected' : ''}`}
                  style={{ padding: '6px 8px', backgroundColor: isDocSelected ? '#FFFFFF' : '#F7F6F5', boxShadow: isDocSelected ? '0 1px 3px rgba(0,0,0,0.04)' : 'none' }}
                >
                  <div
                    onClick={() => handleToggleDoc(doc.id)}
                    title={isDocSelected ? 'Uncheck to show all challenges' : `Filter challenges generated from "${doc.title}"`}
                    style={{ display: 'flex', alignItems: 'center', gap: '7px', overflow: 'hidden', flex: 1, minWidth: 0, cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={isDocSelected}
                      onChange={(e) => {
                        e.stopPropagation();
                        handleToggleDoc(doc.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      style={{ width: '13px', height: '13px', cursor: 'pointer', accentColor: '#000000', flexShrink: 0 }}
                    />
                    <FileText size={12} color={isDocSelected ? '#000000' : '#8A8784'} style={{ flexShrink: 0 }} />
                    <span style={{ color: isDocSelected ? '#000000' : '#191919', fontWeight: isDocSelected ? 600 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: '11px' }}>
                      {doc.title}
                    </span>
                    {typeof doc.problemCount === 'number' && doc.problemCount > 0 && (
                      <span style={{ fontSize: '10px', fontWeight: 600, backgroundColor: '#EAE7E3', color: '#191919', padding: '1px 5px', borderRadius: '4px', flexShrink: 0, fontFamily: 'var(--font-mono)' }}>
                        {doc.problemCount}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    {onGenerateMoreProblems && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onGenerateMoreProblems(doc);
                        }}
                        title="Generate more distinct problems from this document"
                        aria-label={`Generate more problems from ${doc.title}`}
                        className="track-icon-btn"
                        style={{ padding: '2px' }}
                      >
                        <Sparkles size={13} />
                      </button>
                    )}
                    {onReadDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReadDocument(doc);
                        }}
                        title="Read this document in PDF viewer"
                        className="track-icon-btn"
                        style={{ padding: '2px' }}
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
                        className="track-icon-btn"
                        style={{ padding: '2px' }}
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
                        className="track-icon-btn track-icon-btn--danger"
                        style={{ padding: '2px' }}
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
            <span style={{ fontSize: '11px', fontWeight: 600, color: '#6B6966' }}>Literature & PDFs (0)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {secondaryActionButton && (
              <button
                type="button"
                onClick={secondaryActionButton.onClick}
                style={{ background: 'none', border: 'none', color: '#000000', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: '3px' }}
              >
                {secondaryActionButton.icon || <Sparkles size={11} />}
                <span>Generate PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={effectiveIngestClick}
              style={{ background: 'none', border: 'none', color: '#000000', fontSize: '11px', fontWeight: 600, cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <UploadCloud size={12} />
              <span>Upload PDF</span>
            </button>
          </div>
        </div>
      ) : null}

      <div style={{ padding: '8px 12px', borderBottom: '1px solid #E3E1DE', display: 'flex', flexDirection: 'column', gap: '6px', backgroundColor: '#FFFFFF', flexShrink: 0 }}>
        <div style={{ position: 'relative' }}>
          <Search size={13} color="#8A8784" style={{ position: 'absolute', left: '9px', top: '8px' }} />
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="bsl-input"
            style={{ padding: '6px 26px 6px 28px', fontSize: '12px', backgroundColor: '#F7F6F5' }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              style={{ position: 'absolute', right: '7px', top: '7px', background: 'none', border: 'none', color: '#8A8784', cursor: 'pointer', padding: '1px' }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {((trackFilter && trackFilter.options.length > 0) || (categories.length > 0 && onSelectCategory) || (onSelectTagFilter && tagFilterEntries.length > 0)) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {trackFilter && trackFilter.options.length > 0 && (
              <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }} data-testid="lab-type-filter-bar">
                {trackFilter.options.map((opt) => {
                  const active = trackFilter.selected === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => trackFilter.onSelect(opt.id)}
                      style={{
                        fontSize: '10.5px',
                        fontWeight: active ? 700 : 500,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        border: active ? '1px solid #000000' : '1px solid #E3E1DE',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        backgroundColor: active ? '#000000' : '#FFFFFF',
                        color: active ? '#FFFFFF' : '#4A4845',
                        flexShrink: 0,
                      }}
                    >
                      {opt.label}{opt.count > 0 || opt.id === 'ALL' ? ` (${opt.count})` : ''}
                    </button>
                  );
                })}
              </div>
            )}

            {onSelectTagFilter && tagFilterEntries.length > 0 && (
              <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px' }}>
                {tagFilterEntries.map(({ tag, count }) => {
                  const isActive = Boolean(selectedTagFilter && selectedTagFilter.toLowerCase() === tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onSelectTagFilter(isActive ? null : tag)}
                      title={isActive ? `Clear "${formatTagLabel(tag)}" filter` : `Filter to "${formatTagLabel(tag)}"`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '3px 9px',
                        borderRadius: '12px',
                        border: isActive ? '1px solid #1D4ED8' : '1px solid #BFDBFE',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        backgroundColor: isActive ? '#1D4ED8' : '#EFF6FF',
                        color: isActive ? '#FFFFFF' : '#1E40AF',
                        flexShrink: 0,
                      }}
                    >
                      <Tag size={10} />
                      <span>{formatTagLabel(tag)} ({count})</span>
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
                        padding: '3px 9px',
                        borderRadius: '12px',
                        border: active ? '1px solid #000000' : '1px solid #E3E1DE',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        backgroundColor: active ? '#000000' : '#F7F6F5',
                        color: active ? '#FFFFFF' : '#6B6966',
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

      {selectedDocIds.length > 0 && (
        <div style={{ padding: '6px 12px', backgroundColor: '#F7F6F5', borderBottom: '1px solid #E3E1DE', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11px', color: '#191919', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', minWidth: 0 }}>
            <Filter size={12} color="#000000" style={{ flexShrink: 0 }} />
            <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Filtered: {selectedDocTitles} ({displayedItems.length})
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearDocFilter}
            style={{ background: '#FFFFFF', border: '1px solid #E3E1DE', color: '#191919', fontWeight: 600, fontSize: '10px', cursor: 'pointer', padding: '2px 7px', borderRadius: '4px', whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '3px' }}
          >
            <X size={10} />
            <span>Show All</span>
          </button>
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px', display: 'flex', flexDirection: 'column', gap: '4px', backgroundColor: '#FFFFFF' }}>
        {isLoading && displayedItems.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '120px', gap: '8px', color: '#6B6966', fontSize: '12px' }}>
            <Loader2 size={16} className="animate-spin" />
            <span>{loadingMessage}</span>
          </div>
        ) : displayedItems.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: '#8A8784', fontSize: '12px' }}>
            {selectedTagFilter ? (
              <div>
                <p style={{ margin: '0 0 8px 0', color: '#6B6966' }}>No challenges tagged with "{formatTagLabel(selectedTagFilter)}" yet.</p>
                {onSelectTagFilter && (
                  <button type="button" onClick={() => onSelectTagFilter(null)} className="bsl-btn bsl-btn-primary" style={{ padding: '5px 12px', fontSize: '11px' }}>
                    Show All Challenges
                  </button>
                )}
              </div>
            ) : selectedDocIds.length > 0 ? (
              <div>
                <p style={{ margin: '0 0 8px 0', color: '#6B6966' }}>
                  No challenges found for the selected PDF{selectedDocIds.length > 1 ? 's' : ''}.
                </p>
                <button type="button" onClick={handleClearDocFilter} className="bsl-btn bsl-btn-primary" style={{ padding: '5px 12px', fontSize: '11px' }}>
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
            const diffStyle = getDifficultyStyle(item.difficulty);
            return (
              <div
                key={item.id}
                onClick={() => onSelectItem(item.id)}
                className={`track-sidebar-item${isSelected ? ' is-selected' : ''}`}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', minWidth: 0, flex: 1 }}>
                  <div style={{ marginTop: '2px', flexShrink: 0 }}>
                    {item.isSolved ? <CheckCircle2 size={14} color="#10B981" /> : <Circle size={14} color="#D8D5D0" />}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      title={item.title}
                      style={{ fontSize: '12px', fontWeight: isSelected ? 600 : 500, color: isSelected ? '#000000' : '#191919', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.35 }}
                    >
                      {item.title}
                    </div>
                    {(item.category || item.subtitle || item.metaBadge || (item.tags && item.tags.length > 0)) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', fontSize: '10.5px', color: '#6B6966', marginTop: '2px' }}>
                        {item.metaBadge && (
                          <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#191919', backgroundColor: '#F2F0ED', border: '1px solid #E3E1DE', padding: '0px 5px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                            {item.metaBadge}
                          </span>
                        )}
                        {(item.category || item.subtitle) && (
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '140px' }}>
                            {item.category || item.subtitle}
                          </span>
                        )}
                        {(item.tags || []).slice(0, 2).map((t) => (
                          <span
                            key={t}
                            style={{ fontSize: '9.5px', fontWeight: 600, color: '#1E40AF', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', padding: '0px 5px', borderRadius: '4px', whiteSpace: 'nowrap' }}
                          >
                            {formatTagLabel(t)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {item.difficulty && (
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      color: diffStyle.sidebarText,
                      backgroundColor: diffStyle.sidebarBg,
                      border: `1px solid ${diffStyle.sidebarBorder}`,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      flexShrink: 0,
                    }}
                  >
                    {item.difficulty}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {footerSlot}
    </aside>
  );
};

export default TrackSidebar;
