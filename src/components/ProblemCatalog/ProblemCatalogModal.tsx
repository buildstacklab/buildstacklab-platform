import React, { useState, useMemo } from 'react';
import { Search, X, Plus, CheckCircle2, ChevronRight, Tag, Clock, Award, Brain } from 'lucide-react';
import { ProblemDto, UserStatsDto } from '../../services/api';

interface ProblemCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  problems: ProblemDto[];
  currentProblemId: string;
  userStats?: UserStatsDto | null;
  onSelectProblem: (id: string) => void;
  onOpenCreateModal: () => void;
  onOpenMindsEye?: (problem: ProblemDto) => void;
}

export const ProblemCatalogModal: React.FC<ProblemCatalogModalProps> = ({
  isOpen,
  onClose,
  problems,
  currentProblemId,
  userStats,
  onSelectProblem,
  onOpenCreateModal,
  onOpenMindsEye,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('ALL');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'SOLVED' | 'ATTEMPTED' | 'TODO'>('ALL');

  // Extract all unique tags
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    problems.forEach((p) => {
      if (p.tags && Array.isArray(p.tags)) {
        p.tags.forEach((t) => tagSet.add(t));
      }
    });
    return Array.from(tagSet);
  }, [problems]);

  // Filter problems by search query, difficulty, status, and tag
  const filteredProblems = useMemo(() => {
    return problems.filter((p) => {
      // Difficulty filter
      if (selectedDifficulty !== 'ALL' && p.difficulty !== selectedDifficulty) {
        return false;
      }
      // Status filter (PROD-202)
      if (selectedStatus !== 'ALL') {
        const isSolved = userStats?.solvedProblemIds?.includes(p.id);
        const isAttempted = userStats?.attemptedProblemIds?.includes(p.id);
        if (selectedStatus === 'SOLVED' && !isSolved) return false;
        if (selectedStatus === 'ATTEMPTED' && !isAttempted) return false;
        if (selectedStatus === 'TODO' && (isSolved || isAttempted)) return false;
      }
      // Tag filter
      if (selectedTag !== 'ALL') {
        if (!p.tags || !p.tags.includes(selectedTag)) return false;
      }
      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = p.title.toLowerCase().includes(q);
        const matchId = p.id.includes(q);
        const matchDesc = p.description?.toLowerCase().includes(q);
        const matchTags = p.tags?.some((t) => t.toLowerCase().includes(q));
        if (!matchTitle && !matchId && !matchDesc && !matchTags) {
          return false;
        }
      }
      return true;
    });
  }, [problems, selectedDifficulty, selectedStatus, selectedTag, searchQuery, userStats]);

  if (!isOpen) return null;

  const getDifficultyColor = (diff: string) => {
    switch (diff?.toUpperCase()) {
      case 'EASY':
        return '#00b8a3';
      case 'MEDIUM':
        return '#ffc01e';
      case 'HARD':
        return '#ff375f';
      default:
        return '#eff2f6';
    }
  };

  const solvedPercentage = userStats && userStats.totalProblems > 0
    ? Math.round((userStats.solvedCount / userStats.totalProblems) * 100)
    : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '840px',
          maxWidth: '95vw',
          maxHeight: '88vh',
          backgroundColor: '#262626',
          borderRadius: '10px',
          border: '1px solid #3c3c3c',
          boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#eff2f6',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #333333',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#282828',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '17px', fontWeight: 600 }}>Problem Catalog</span>
            <span
              style={{
                fontSize: '12px',
                color: '#8a8a8a',
                backgroundColor: '#333333',
                padding: '2px 8px',
                borderRadius: '12px',
              }}
            >
              {problems.length} {problems.length === 1 ? 'problem' : 'problems'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCreateModal();
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: '#2cbb5d',
                color: '#ffffff',
                border: 'none',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#269e4f')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#2cbb5d')}
            >
              <Plus size={15} />
              <span>Create Problem</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'none',
                border: 'none',
                color: '#8a8a8a',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#eff2f6')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#8a8a8a')}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* User Progress Stats Dashboard (PROD-202) */}
        {userStats && (
          <div style={{
            padding: '14px 20px',
            backgroundColor: '#202020',
            borderBottom: '1px solid #333333',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
          }}>
            {/* Left: Overall Solved with circular percentage ring */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{
                position: 'relative',
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                background: `conic-gradient(#2cbb5d 0% ${solvedPercentage}%, #383838 ${solvedPercentage}% 100%)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  backgroundColor: '#202020',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff' }}>
                    {userStats.solvedCount}
                  </span>
                  <span style={{ fontSize: '9px', color: '#8a8a8a', marginTop: '-2px' }}>
                    /{userStats.totalProblems}
                  </span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#ffffff', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>Problems Solved</span>
                  <span style={{ fontSize: '11px', color: '#2cbb5d', backgroundColor: 'rgba(44,187,93,0.15)', padding: '1px 6px', borderRadius: '10px' }}>
                    {solvedPercentage}%
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#8a8a8a', marginTop: '2px' }}>
                  Acceptance Rate: <strong style={{ color: '#eff2f6' }}>{userStats.overallAcceptanceRate}%</strong> ({userStats.acceptedSubmissions}/{userStats.totalSubmissions})
                </div>
              </div>
            </div>

            {/* Right: Difficulty Breakdown Chips */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {/* Easy */}
              <div style={{
                backgroundColor: 'rgba(0, 184, 163, 0.08)',
                border: '1px solid rgba(0, 184, 163, 0.25)',
                padding: '5px 12px',
                borderRadius: '6px',
                textAlign: 'center',
                minWidth: '68px',
              }}>
                <div style={{ fontSize: '10px', color: '#00b8a3', fontWeight: 700, textTransform: 'uppercase' }}>Easy</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff', marginTop: '1px' }}>
                  {userStats.easySolved} <span style={{ fontSize: '11px', color: '#8a8a8a', fontWeight: 400 }}>/ {userStats.totalEasy}</span>
                </div>
              </div>

              {/* Medium */}
              <div style={{
                backgroundColor: 'rgba(255, 161, 22, 0.08)',
                border: '1px solid rgba(255, 161, 22, 0.25)',
                padding: '5px 12px',
                borderRadius: '6px',
                textAlign: 'center',
                minWidth: '68px',
              }}>
                <div style={{ fontSize: '10px', color: '#ffa116', fontWeight: 700, textTransform: 'uppercase' }}>Medium</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff', marginTop: '1px' }}>
                  {userStats.mediumSolved} <span style={{ fontSize: '11px', color: '#8a8a8a', fontWeight: 400 }}>/ {userStats.totalMedium}</span>
                </div>
              </div>

              {/* Hard */}
              <div style={{
                backgroundColor: 'rgba(248, 59, 59, 0.08)',
                border: '1px solid rgba(248, 59, 59, 0.25)',
                padding: '5px 12px',
                borderRadius: '6px',
                textAlign: 'center',
                minWidth: '68px',
              }}>
                <div style={{ fontSize: '10px', color: '#f83b3b', fontWeight: 700, textTransform: 'uppercase' }}>Hard</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff', marginTop: '1px' }}>
                  {userStats.hardSolved} <span style={{ fontSize: '11px', color: '#8a8a8a', fontWeight: 400 }}>/ {userStats.totalHard}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Search & Filter Toolbar */}
        <div
          style={{
            padding: '12px 20px',
            borderBottom: '1px solid #333333',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            backgroundColor: '#262626',
          }}
        >
          {/* Search Box */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '12px',
                color: '#8a8a8a',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search problems by title, tag, or keyword..."
              style={{
                width: '100%',
                backgroundColor: '#1e1e1e',
                border: '1px solid #383838',
                borderRadius: '6px',
                padding: '7px 12px 7px 36px',
                color: '#eff2f6',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => (e.target.style.borderColor = '#FFA116')}
              onBlur={(e) => (e.target.style.borderColor = '#383838')}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{
                  position: 'absolute',
                  right: '10px',
                  background: 'none',
                  border: 'none',
                  color: '#8a8a8a',
                  cursor: 'pointer',
                  padding: '2px',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status, Difficulty, and Tag Filter Row */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            {/* Status Filter (PROD-202) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ fontSize: '12px', color: '#8a8a8a', marginRight: '2px' }}>Status:</span>
              {[
                { id: 'ALL', label: 'All' },
                { id: 'SOLVED', label: 'Solved' },
                { id: 'ATTEMPTED', label: 'Attempted' },
                { id: 'TODO', label: 'Todo' },
              ].map((st) => {
                const isActive = selectedStatus === st.id;
                let activeColor = '#eff2f6';
                if (st.id === 'SOLVED') activeColor = '#2cbb5d';
                if (st.id === 'ATTEMPTED') activeColor = '#ffa116';

                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStatus(st.id as any)}
                    style={{
                      backgroundColor: isActive ? '#383838' : 'transparent',
                      border: isActive ? `1px solid ${activeColor}` : '1px solid #3a3a3a',
                      color: isActive ? activeColor : '#8a8a8a',
                      padding: '2px 9px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: isActive ? 600 : 400,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>

            <div style={{ width: '1px', height: '14px', backgroundColor: '#3a3a3a' }} />

            {/* Difficulty Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ fontSize: '12px', color: '#8a8a8a', marginRight: '2px' }}>Difficulty:</span>
              {['ALL', 'EASY', 'MEDIUM', 'HARD'].map((diff) => {
                const isActive = selectedDifficulty === diff;
                let activeColor = '#eff2f6';
                if (diff === 'EASY') activeColor = '#00b8a3';
                if (diff === 'MEDIUM') activeColor = '#ffc01e';
                if (diff === 'HARD') activeColor = '#ff375f';

                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setSelectedDifficulty(diff)}
                    style={{
                      backgroundColor: isActive ? '#383838' : 'transparent',
                      border: isActive ? `1px solid ${activeColor}` : '1px solid #3a3a3a',
                      color: isActive ? activeColor : '#8a8a8a',
                      padding: '2px 9px',
                      borderRadius: '12px',
                      fontSize: '11px',
                      fontWeight: isActive ? 600 : 400,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {diff === 'ALL' ? 'All' : diff.charAt(0) + diff.slice(1).toLowerCase()}
                  </button>
                );
              })}
            </div>

            {/* Tag Filter */}
            {allTags.length > 0 && (
              <>
                <div style={{ width: '1px', height: '14px', backgroundColor: '#3a3a3a' }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Tag size={12} color="#8a8a8a" />
                  <select
                    value={selectedTag}
                    onChange={(e) => setSelectedTag(e.target.value)}
                    style={{
                      backgroundColor: '#1e1e1e',
                      border: '1px solid #3a3a3a',
                      borderRadius: '6px',
                      color: '#eff2f6',
                      fontSize: '11px',
                      padding: '2px 8px',
                      outline: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="ALL">All Tags</option>
                    {allTags.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Table Column Headers */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 20px',
          borderBottom: '1px solid #333333',
          fontSize: '11px',
          fontWeight: 600,
          color: '#8a8a8a',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          backgroundColor: '#222222',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ width: '18px', textAlign: 'center' }}>Status</span>
            <span>Title</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '28px', paddingRight: '22px' }}>
            <span style={{ minWidth: '60px', textAlign: 'right' }}>Acceptance</span>
            <span style={{ minWidth: '55px', textAlign: 'center' }}>Difficulty</span>
          </div>
        </div>

        {/* Problems List Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '4px 0',
          }}
        >
          {filteredProblems.length === 0 ? (
            <div
              style={{
                padding: '40px 20px',
                textAlign: 'center',
                color: '#8a8a8a',
                fontSize: '13px',
              }}
            >
              No problems match your search criteria.
            </div>
          ) : (
            filteredProblems.map((p) => {
              const isSelected = p.id === currentProblemId;
              const isSolved = userStats?.solvedProblemIds?.includes(p.id);
              const isAttempted = userStats?.attemptedProblemIds?.includes(p.id);
              const diffColor = getDifficultyColor(p.difficulty);

              return (
                <div
                  key={p.id}
                  onClick={() => {
                    onSelectProblem(p.id);
                    onClose();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '11px 20px',
                    backgroundColor: isSelected ? '#333333' : 'transparent',
                    borderLeft: isSelected ? '3px solid #FFA116' : '3px solid transparent',
                    cursor: 'pointer',
                    transition: 'background-color 0.12s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = '#2c2c2c';
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  {/* Left: Status icon & Title */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '18px', display: 'flex', justifyContent: 'center' }}>
                      {isSelected ? (
                        <ChevronRight size={16} color="#FFA116" />
                      ) : isSolved ? (
                        <CheckCircle2 size={16} color="#2cbb5d" />
                      ) : isAttempted ? (
                        <Clock size={15} color="#ffa116" />
                      ) : (
                        <div style={{ width: '8px', height: '8px', borderRadius: '50%', border: '1px solid #555555' }} />
                      )}
                    </div>

                    <div>
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: isSelected ? 600 : 500,
                          color: isSelected ? '#FFA116' : isSolved ? '#eff2f6' : '#d4d4d4',
                          marginBottom: '2px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <span>{p.title}</span>
                        {isSolved && (
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 600,
                            color: '#2cbb5d',
                            backgroundColor: 'rgba(44,187,93,0.12)',
                            padding: '1px 5px',
                            borderRadius: '4px',
                          }}>
                            Solved
                          </span>
                        )}
                      </div>

                      {p.tags && p.tags.length > 0 && (
                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                          {p.tags.map((tag) => (
                            <span
                              key={tag}
                              style={{
                                fontSize: '10px',
                                color: '#8a8a8a',
                                backgroundColor: '#1e1e1e',
                                padding: '1px 6px',
                                borderRadius: '4px',
                              }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Acceptance Rate & Difficulty badge */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '28px' }}>
                    <span
                      title="Acceptance Rate"
                      style={{
                        fontSize: '12px',
                        color: '#8a8a8a',
                        minWidth: '60px',
                        textAlign: 'right',
                        fontFamily: 'monospace',
                      }}
                    >
                      {p.acceptanceRate != null ? `${p.acceptanceRate.toFixed(1)}%` : '—'}
                    </span>

                    <div style={{ minWidth: '55px', display: 'flex', justifyContent: 'center' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          color: diffColor,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          backgroundColor: 'rgba(255, 255, 255, 0.05)',
                        }}
                      >
                        {p.difficulty?.charAt(0) + p.difficulty?.slice(1).toLowerCase()}
                      </span>
                    </div>

                    {onOpenMindsEye && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenMindsEye(p);
                        }}
                        title={`Mind's Eye mental simulation for ${p.title}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          backgroundColor: 'rgba(245, 158, 11, 0.12)',
                          color: '#fbbf24',
                          border: '1px solid rgba(245, 158, 11, 0.3)',
                          borderRadius: '4px',
                          padding: '3px 8px',
                          fontSize: '11px',
                          fontWeight: 500,
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = 'rgba(245, 158, 11, 0.25)';
                          e.currentTarget.style.borderColor = '#fbbf24';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'rgba(245, 158, 11, 0.12)';
                          e.currentTarget.style.borderColor = 'rgba(245, 158, 11, 0.3)';
                        }}
                      >
                        <Brain size={12} color="#fbbf24" />
                        <span>Mind's Eye</span>
                      </button>
                    )}

                    <ChevronRight size={15} color="#555555" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #333333',
            backgroundColor: '#202020',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '12px',
            color: '#8a8a8a',
          }}
        >
          <span>
            Current: Problem #{currentProblemId} ({problems.find((p) => p.id === currentProblemId)?.title || 'Selected'})
          </span>
          <span>Tip: Use &lt; and &gt; in navbar to cycle problems</span>
        </div>
      </div>
    </div>
  );
};

export default ProblemCatalogModal;
