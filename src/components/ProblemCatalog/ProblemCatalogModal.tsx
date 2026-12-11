import React, { useState, useMemo } from 'react';
import { Search, X, Plus, CheckCircle2, ChevronRight, Tag, Clock, Brain } from 'lucide-react';
import { ProblemDto, UserStatsDto } from '../../services/api';
import ModalShell from '../Modal/ModalShell';
import { getDifficultyStyle } from '../../utils/badgeStyles';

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

const STATUS_FILTERS: Array<{ id: 'ALL' | 'SOLVED' | 'ATTEMPTED' | 'TODO'; label: string; color: string }> = [
  { id: 'ALL', label: 'All', color: '#eff2f6' },
  { id: 'SOLVED', label: 'Solved', color: '#2cbb5d' },
  { id: 'ATTEMPTED', label: 'Attempted', color: '#ffa116' },
  { id: 'TODO', label: 'Todo', color: '#eff2f6' },
];

const DIFFICULTY_FILTERS = ['ALL', 'EASY', 'MEDIUM', 'HARD', 'SUPER_HARD'] as const;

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

  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    problems.forEach((p) => p.tags?.forEach((t) => tagSet.add(t)));
    return Array.from(tagSet);
  }, [problems]);

  const solvedSet = useMemo(() => new Set(userStats?.solvedProblemIds || []), [userStats?.solvedProblemIds]);
  const attemptedSet = useMemo(() => new Set(userStats?.attemptedProblemIds || []), [userStats?.attemptedProblemIds]);

  const filteredProblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return problems.filter((p) => {
      if (selectedDifficulty !== 'ALL' && p.difficulty !== selectedDifficulty) return false;
      if (selectedStatus !== 'ALL') {
        const isSolved = solvedSet.has(p.id);
        const isAttempted = attemptedSet.has(p.id);
        if (selectedStatus === 'SOLVED' && !isSolved) return false;
        if (selectedStatus === 'ATTEMPTED' && !isAttempted) return false;
        if (selectedStatus === 'TODO' && (isSolved || isAttempted)) return false;
      }
      if (selectedTag !== 'ALL' && !p.tags?.includes(selectedTag)) return false;
      if (q) {
        const matches =
          p.title.toLowerCase().includes(q) ||
          p.id.includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.tags?.some((t) => t.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [problems, selectedDifficulty, selectedStatus, selectedTag, searchQuery, solvedSet, attemptedSet]);

  const currentProblem = useMemo(
    () => problems.find((p) => p.id === currentProblemId),
    [problems, currentProblemId]
  );

  const solvedPercentage = userStats && userStats.totalProblems > 0
    ? Math.round((userStats.solvedCount / userStats.totalProblems) * 100)
    : 0;

  const statChips = userStats
    ? [
        { key: 'EASY', solved: userStats.easySolved, total: userStats.totalEasy },
        { key: 'MEDIUM', solved: userStats.mediumSolved, total: userStats.totalMedium },
        { key: 'HARD', solved: userStats.hardSolved, total: userStats.totalHard },
        { key: 'SUPER_HARD', solved: userStats.superHardSolved ?? 0, total: userStats.totalSuperHard ?? 0 },
      ]
    : [];

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      maxWidth={840}
      zIndex={1000}
      cardStyle={{
        maxWidth: '95vw',
        maxHeight: '88vh',
        backgroundColor: '#262626',
        borderRadius: '10px',
        border: '1px solid #3c3c3c',
        boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
        display: 'flex',
        flexDirection: 'column',
        color: '#eff2f6',
      }}
    >
      <div className="bsl-dark-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '17px', fontWeight: 600 }}>Problem Catalog</span>
          <span style={{ fontSize: '12px', color: '#8a8a8a', backgroundColor: '#333333', padding: '2px 8px', borderRadius: '12px' }}>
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
            className="bsl-btn bsl-btn-green"
            style={{ padding: '6px 12px', fontSize: '13px', fontWeight: 500 }}
          >
            <Plus size={15} />
            <span>Create Problem</span>
          </button>

          <button type="button" onClick={onClose} className="bsl-dark-close" aria-label="Close">
            <X size={18} />
          </button>
        </div>
      </div>

      {userStats && (
        <div style={{ padding: '14px 20px', backgroundColor: '#202020', borderBottom: '1px solid #333333', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: `conic-gradient(#2cbb5d 0% ${solvedPercentage}%, #383838 ${solvedPercentage}% 100%)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', backgroundColor: '#202020', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff' }}>{userStats.solvedCount}</span>
                <span style={{ fontSize: '9px', color: '#8a8a8a', marginTop: '-2px' }}>/{userStats.totalProblems}</span>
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

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {statChips.map((chip) => {
              const style = getDifficultyStyle(chip.key);
              return (
                <div
                  key={chip.key}
                  style={{ backgroundColor: style.darkTint, border: `1px solid ${style.darkBorder}`, padding: '5px 12px', borderRadius: '6px', textAlign: 'center', minWidth: '68px' }}
                >
                  <div style={{ fontSize: '10px', color: style.darkText, fontWeight: 700, textTransform: 'uppercase' }}>{style.label}</div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff', marginTop: '1px' }}>
                    {chip.solved} <span style={{ fontSize: '11px', color: '#8a8a8a', fontWeight: 400 }}>/ {chip.total}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ padding: '12px 20px', borderBottom: '1px solid #333333', display: 'flex', flexDirection: 'column', gap: '10px', backgroundColor: '#262626' }}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', color: '#8a8a8a', pointerEvents: 'none' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search problems by title, tag, or keyword..."
            className="bsl-dark-input"
            style={{ padding: '7px 12px 7px 36px' }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', color: '#8a8a8a', cursor: 'pointer', padding: '2px' }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', color: '#8a8a8a', marginRight: '2px' }}>Status:</span>
            {STATUS_FILTERS.map((st) => {
              const active = selectedStatus === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStatus(st.id)}
                  className="bsl-dark-pill"
                  style={active ? { backgroundColor: '#383838', borderColor: st.color, color: st.color, fontWeight: 600 } : undefined}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          <div style={{ width: '1px', height: '14px', backgroundColor: '#3a3a3a' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', color: '#8a8a8a', marginRight: '2px' }}>Difficulty:</span>
            {DIFFICULTY_FILTERS.map((diff) => {
              const active = selectedDifficulty === diff;
              const style = diff === 'ALL' ? null : getDifficultyStyle(diff);
              const activeColor = style ? style.darkText : '#eff2f6';
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setSelectedDifficulty(diff)}
                  className="bsl-dark-pill"
                  style={active ? { backgroundColor: '#383838', borderColor: activeColor, color: activeColor, fontWeight: 600 } : undefined}
                >
                  {style ? style.label : 'All'}
                </button>
              );
            })}
          </div>

          {allTags.length > 0 && (
            <>
              <div style={{ width: '1px', height: '14px', backgroundColor: '#3a3a3a' }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Tag size={12} color="#8a8a8a" />
                <select
                  value={selectedTag}
                  onChange={(e) => setSelectedTag(e.target.value)}
                  style={{ backgroundColor: '#1e1e1e', border: '1px solid #3a3a3a', borderRadius: '6px', color: '#eff2f6', fontSize: '11px', padding: '2px 8px', outline: 'none', cursor: 'pointer' }}
                >
                  <option value="ALL">All Tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 20px', borderBottom: '1px solid #333333', fontSize: '11px', fontWeight: 600, color: '#8a8a8a', textTransform: 'uppercase', letterSpacing: '0.5px', backgroundColor: '#222222' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ width: '18px', textAlign: 'center' }}>Status</span>
          <span>Title</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '28px', paddingRight: '22px' }}>
          <span style={{ minWidth: '60px', textAlign: 'right' }}>Acceptance</span>
          <span style={{ minWidth: '55px', textAlign: 'center' }}>Difficulty</span>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
        {filteredProblems.length === 0 ? (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: '#8a8a8a', fontSize: '13px' }}>
            No problems match your search criteria.
          </div>
        ) : (
          filteredProblems.map((p) => {
            const isSelected = p.id === currentProblemId;
            const isSolved = solvedSet.has(p.id);
            const isAttempted = attemptedSet.has(p.id);
            const diffStyle = getDifficultyStyle(p.difficulty);

            return (
              <div
                key={p.id}
                onClick={() => {
                  onSelectProblem(p.id);
                  onClose();
                }}
                className={`bsl-dark-row${isSelected ? ' is-selected' : ''}`}
              >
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
                    <div style={{ fontSize: '14px', fontWeight: isSelected ? 600 : 500, color: isSelected ? '#FFA116' : isSolved ? '#eff2f6' : '#d4d4d4', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>{p.title}</span>
                      {isSolved && (
                        <span style={{ fontSize: '10px', fontWeight: 600, color: '#2cbb5d', backgroundColor: 'rgba(44,187,93,0.12)', padding: '1px 5px', borderRadius: '4px' }}>
                          Solved
                        </span>
                      )}
                    </div>

                    {p.tags && p.tags.length > 0 && (
                      <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                        {p.tags.map((tag) => (
                          <span key={tag} style={{ fontSize: '10px', color: '#8a8a8a', backgroundColor: '#1e1e1e', padding: '1px 6px', borderRadius: '4px' }}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '28px' }}>
                  <span title="Acceptance Rate" style={{ fontSize: '12px', color: '#8a8a8a', minWidth: '60px', textAlign: 'right', fontFamily: 'monospace' }}>
                    {p.acceptanceRate != null ? `${p.acceptanceRate.toFixed(1)}%` : '—'}
                  </span>

                  <div style={{ minWidth: '55px', display: 'flex', justifyContent: 'center' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: diffStyle.darkText, padding: '2px 8px', borderRadius: '4px', backgroundColor: 'rgba(255, 255, 255, 0.05)' }}>
                      {p.difficulty ? diffStyle.label : ''}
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
                      className="bsl-mindseye-chip"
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

      <div style={{ padding: '12px 20px', borderTop: '1px solid #333333', backgroundColor: '#202020', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', color: '#8a8a8a' }}>
        <span>Current: Problem #{currentProblemId} ({currentProblem?.title || 'Selected'})</span>
        <span>Tip: Use &lt; and &gt; in navbar to cycle problems</span>
      </div>
    </ModalShell>
  );
};

export default ProblemCatalogModal;
