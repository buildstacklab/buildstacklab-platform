import React, { useState, useEffect, useMemo } from 'react';
import { Gamepad2, Trophy, Footprints, Compass, Zap, RotateCw } from 'lucide-react';
import api, { ProblemDto, TestCaseDto, GameIntuitionData } from '../../services/api';

interface GameIntuitionViewProps {
  problem?: ProblemDto | null;
  testCases?: TestCaseDto[];
}

const ARCHETYPE_RULES: Array<[string[], string]> = [
  [['PLATFORMER'], 'Mario Platformer'],
  [['CHESS', 'GRID'], 'Chess & Grid Quest'],
  [['CATERPILLAR', 'WINDOW'], 'Caterpillar Two-Pointer'],
  [['STACK', 'QUEUE'], 'Cinema Queue Stack'],
  [['KNAPSACK'], 'Backpack Knapsack'],
  [['RACETRACK', 'CYCLE'], 'Tortoise & Hare Track'],
];

function getArchetypeLabel(arch?: string): string {
  const upper = (arch || 'PUZZLE').toUpperCase();
  const match = ARCHETYPE_RULES.find(([keys]) => keys.some((k) => upper.includes(k)));
  return match ? match[1] : 'Algorithmic Puzzle';
}

export const GameIntuitionView: React.FC<GameIntuitionViewProps> = ({ problem }) => {
  const rawGameIntuition = problem?.gameIntuition;
  const inlineIntuition = useMemo<GameIntuitionData | null>(() => {
    if (!rawGameIntuition) return null;
    try {
      return JSON.parse(rawGameIntuition) as GameIntuitionData;
    } catch {
      return null;
    }
  }, [rawGameIntuition]);

  const [fetched, setFetched] = useState<{ problemId: string; data: GameIntuitionData | null } | null>(null);
  const [isRegenerating, setIsRegenerating] = useState(false);

  const problemId = problem?.id;
  const needsFetch = Boolean(problemId && !inlineIntuition);
  const resolvedFetched = fetched && fetched.problemId === problemId ? fetched.data : null;
  const intuition = inlineIntuition ?? resolvedFetched;
  const isLoading = needsFetch && (!fetched || fetched.problemId !== problemId);

  useEffect(() => {
    if (!needsFetch || !problemId) return;
    let isCancelled = false;
    api
      .getProblemGameIntuition(problemId)
      .then((data) => {
        if (!isCancelled) setFetched({ problemId, data });
      })
      .catch((err) => {
        console.warn('Could not load game intuition from DB:', err);
        if (!isCancelled) setFetched({ problemId, data: null });
      });
    return () => {
      isCancelled = true;
    };
  }, [needsFetch, problemId]);

  const handleRegenerate = async () => {
    if (!problemId || isRegenerating) return;
    setIsRegenerating(true);
    try {
      const refreshed = await api.regenerateGameIntuition(problemId);
      setFetched({ problemId, data: refreshed });
    } catch (err) {
      console.warn('Regeneration failed:', err);
    } finally {
      setIsRegenerating(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 20px', color: '#6B6966' }}>
        <RotateCw size={22} className="animate-spin" style={{ marginBottom: '12px', color: '#191919' }} />
        <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>Loading Game Intuition...</span>
        <span style={{ fontSize: '11.5px', color: '#6B6966', marginTop: '4px' }}>
          Retrieving game metaphor, piece rules, and win state from database
        </span>
      </div>
    );
  }

  const pillars = [
    {
      label: 'Game Piece',
      Icon: Footprints,
      title: intuition?.gamePiece?.name || intuition?.gamePiece?.title || 'Player / Pointer',
      desc: intuition?.gamePiece?.description || 'The active entity navigating through the states.',
    },
    {
      label: 'Legal Moves',
      Icon: Compass,
      title: intuition?.legalMoves?.title || intuition?.legalMoves?.name || 'Valid Moves',
      desc: intuition?.legalMoves?.description || 'Allowed state transitions without violating problem bounds.',
    },
    {
      label: 'Win Condition',
      Icon: Trophy,
      title: intuition?.winCondition?.title || intuition?.winCondition?.name || 'Victory Goal',
      desc: intuition?.winCondition?.description || 'Optimal state reaching destination while satisfying constraints.',
    },
  ];

  return (
    <div style={{ padding: '8px 0 24px 0', color: '#191919', fontSize: '13px', lineHeight: '1.6' }}>
      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E3E1DE', borderRadius: '8px', padding: '16px', marginBottom: '16px', boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <span style={{ backgroundColor: '#F7F6F5', color: '#191919', border: '1px solid #E3E1DE', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Gamepad2 size={12} />
            {getArchetypeLabel(intuition?.gameArchetype)}
          </span>

          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            title="Re-synthesize Game Metaphor via AI"
            className="pd-regen-btn"
            style={{ padding: '4px 9px', borderRadius: '6px', color: '#191919' }}
          >
            <RotateCw size={11} className={isRegenerating ? 'animate-spin' : ''} />
            <span>{isRegenerating ? 'Synthesizing...' : 'Re-imagine Metaphor'}</span>
          </button>
        </div>

        <h1 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 600, color: '#000000', letterSpacing: '-0.01em' }}>
          {intuition?.gameTitle || `${problem?.title || 'Problem'} - Game Intuition`}
        </h1>
        <p style={{ margin: 0, fontSize: '12.5px', color: '#6B6966', lineHeight: '1.5' }}>
          {intuition?.tagline || 'Transform abstract algorithmic data structures into concrete game pieces, legal moves, and winning objectives.'}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '16px' }}>
        {pillars.map(({ label, Icon, title, desc }) => (
          <div key={label} className="gi-pillar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
              <Icon size={13} color="#191919" />
              <span style={{ fontSize: '10.5px', fontWeight: 600, color: '#6B6966', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {label}
              </span>
            </div>
            <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#000000', marginBottom: '4px' }}>{title}</div>
            <div style={{ fontSize: '11.5px', color: '#6B6966', lineHeight: '1.45' }}>{desc}</div>
          </div>
        ))}
      </div>

      {intuition?.revelation && (
        <div style={{ backgroundColor: '#F7F6F5', border: '1px solid #E3E1DE', borderLeft: '3px solid #000000', borderRadius: '6px', padding: '12px 14px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
            <Zap size={14} color="#000000" />
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#000000' }}>
              {intuition.revelation.title || 'The Mental Revelation'}
            </span>
          </div>
          {intuition.revelation.forwardTrap && (
            <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#4A4845', lineHeight: '1.5' }}>
              <strong style={{ color: '#000000' }}>The Forward Trap:</strong> {intuition.revelation.forwardTrap}
            </p>
          )}
          {intuition.revelation.backwardTrick && (
            <p style={{ margin: 0, fontSize: '12px', color: '#4A4845', lineHeight: '1.5' }}>
              <strong style={{ color: '#000000' }}>The Game Master Trick:</strong> {intuition.revelation.backwardTrick}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default GameIntuitionView;
