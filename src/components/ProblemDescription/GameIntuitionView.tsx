import React, { useState, useEffect } from 'react';
import {
  Gamepad2,
  Trophy,
  Footprints,
  Compass,
  Zap,
  RotateCw,
} from 'lucide-react';
import api, { ProblemDto, TestCaseDto, GameIntuitionData } from '../../services/api';

interface GameIntuitionViewProps {
  problem?: ProblemDto | null;
  testCases?: TestCaseDto[];
}

export const GameIntuitionView: React.FC<GameIntuitionViewProps> = ({
  problem,
}) => {
  const [intuition, setIntuition] = useState<GameIntuitionData | null>(() => {
    if (problem?.gameIntuition) {
      try {
        return JSON.parse(problem.gameIntuition) as GameIntuitionData;
      } catch {
        return null;
      }
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(!intuition && Boolean(problem?.id));
  const [isRegenerating, setIsRegenerating] = useState<boolean>(false);

  // Sync / fetch game intuition whenever problem changes
  useEffect(() => {
    let isCancelled = false;

    if (problem?.gameIntuition) {
      try {
        setIntuition(JSON.parse(problem.gameIntuition));
        setIsLoading(false);
        return;
      } catch {
        // fallback to api
      }
    }

    if (problem?.id) {
      setIsLoading(true);
      api.getProblemGameIntuition(problem.id)
        .then((data) => {
          if (!isCancelled) {
            setIntuition(data);
          }
        })
        .catch((err) => {
          console.warn('Could not load game intuition from DB:', err);
        })
        .finally(() => {
          if (!isCancelled) {
            setIsLoading(false);
          }
        });
    } else {
      setIntuition(null);
      setIsLoading(false);
    }

    return () => {
      isCancelled = true;
    };
  }, [problem?.id, problem?.gameIntuition]);

  const handleRegenerate = async () => {
    if (!problem?.id || isRegenerating) return;
    setIsRegenerating(true);
    try {
      const refreshed = await api.regenerateGameIntuition(problem.id);
      setIntuition(refreshed);
    } catch (err) {
      console.warn('Regeneration failed:', err);
    } finally {
      setIsRegenerating(false);
    }
  };

  const getArchetypeLabel = (arch?: string) => {
    const a = (arch || 'PUZZLE').toUpperCase();
    if (a.includes('PLATFORMER')) return 'Mario Platformer';
    if (a.includes('CHESS') || a.includes('GRID')) return 'Chess & Grid Quest';
    if (a.includes('CATERPILLAR') || a.includes('WINDOW')) return 'Caterpillar Two-Pointer';
    if (a.includes('STACK') || a.includes('QUEUE')) return 'Cinema Queue Stack';
    if (a.includes('KNAPSACK')) return 'Backpack Knapsack';
    if (a.includes('RACETRACK') || a.includes('CYCLE')) return 'Tortoise & Hare Track';
    return 'Algorithmic Puzzle';
  };

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 20px',
          color: '#6B6966',
        }}
      >
        <RotateCw size={22} className="animate-spin" style={{ marginBottom: '12px', color: '#191919' }} />
        <span style={{ fontSize: '13px', fontWeight: 600, color: '#191919' }}>
          Loading Game Intuition...
        </span>
        <span style={{ fontSize: '11.5px', color: '#6B6966', marginTop: '4px' }}>
          Retrieving game metaphor, piece rules, and win state from database
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '8px 0 24px 0',
        color: '#191919',
        fontSize: '13px',
        lineHeight: '1.6',
      }}
    >
      {/* 1. Platform-Consistent Header Card */}
      <div
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E3E1DE',
          borderRadius: '8px',
          padding: '16px',
          marginBottom: '16px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                backgroundColor: '#F7F6F5',
                color: '#191919',
                border: '1px solid #E3E1DE',
                padding: '2px 8px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Gamepad2 size={12} />
              {getArchetypeLabel(intuition?.gameArchetype)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            title="Re-synthesize Game Metaphor via AI"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E3E1DE',
              color: '#191919',
              padding: '4px 9px',
              borderRadius: '6px',
              fontSize: '11px',
              cursor: isRegenerating ? 'not-allowed' : 'pointer',
              fontWeight: 500,
              transition: 'background-color 0.15s ease',
            }}
          >
            <RotateCw size={11} className={isRegenerating ? 'animate-spin' : ''} />
            <span>{isRegenerating ? 'Synthesizing...' : 'Re-imagine Metaphor'}</span>
          </button>
        </div>

        <h1
          style={{
            margin: '0 0 6px 0',
            fontSize: '16px',
            fontWeight: 600,
            color: '#000000',
            letterSpacing: '-0.01em',
          }}
        >
          {intuition?.gameTitle || `${problem?.title || 'Problem'} - Game Intuition`}
        </h1>
        <p
          style={{
            margin: 0,
            fontSize: '12.5px',
            color: '#6B6966',
            lineHeight: '1.5',
          }}
        >
          {intuition?.tagline ||
            'Transform abstract algorithmic data structures into concrete game pieces, legal moves, and winning objectives.'}
        </p>
      </div>

      {/* 2. The 3 Game Pillars */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '8px',
          marginBottom: '16px',
        }}
      >
        {/* Pillar 1: Game Piece */}
        <div
          style={{
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            borderRadius: '6px',
            padding: '12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '6px',
            }}
          >
            <Footprints size={13} color="#191919" />
            <span
              style={{
                fontSize: '10.5px',
                fontWeight: 600,
                color: '#6B6966',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Game Piece
            </span>
          </div>
          <div
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              color: '#000000',
              marginBottom: '4px',
            }}
          >
            {intuition?.gamePiece?.name || intuition?.gamePiece?.title || 'Player / Pointer'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#6B6966', lineHeight: '1.45' }}
          >
            {intuition?.gamePiece?.description || 'The active entity navigating through the states.'}
          </div>
        </div>

        {/* Pillar 2: Legal Moves */}
        <div
          style={{
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            borderRadius: '6px',
            padding: '12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '6px',
            }}
          >
            <Compass size={13} color="#191919" />
            <span
              style={{
                fontSize: '10.5px',
                fontWeight: 600,
                color: '#6B6966',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Legal Moves
            </span>
          </div>
          <div
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              color: '#000000',
              marginBottom: '4px',
            }}
          >
            {intuition?.legalMoves?.title || intuition?.legalMoves?.name || 'Valid Moves'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#6B6966', lineHeight: '1.45' }}
          >
            {intuition?.legalMoves?.description || 'Allowed state transitions without violating problem bounds.'}
          </div>
        </div>

        {/* Pillar 3: Win Condition */}
        <div
          style={{
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            borderRadius: '6px',
            padding: '12px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '6px',
            }}
          >
            <Trophy size={13} color="#191919" />
            <span
              style={{
                fontSize: '10.5px',
                fontWeight: 600,
                color: '#6B6966',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Win Condition
            </span>
          </div>
          <div
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              color: '#000000',
              marginBottom: '4px',
            }}
          >
            {intuition?.winCondition?.title || intuition?.winCondition?.name || 'Victory Goal'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#6B6966', lineHeight: '1.45' }}
          >
            {intuition?.winCondition?.description || 'Optimal state reaching destination while satisfying constraints.'}
          </div>
        </div>
      </div>

      {/* 3. The "Aha!" Master Revelation (Notion-style Callout) */}
      {intuition?.revelation && (
        <div
          style={{
            backgroundColor: '#F7F6F5',
            border: '1px solid #E3E1DE',
            borderLeft: '3px solid #000000',
            borderRadius: '6px',
            padding: '12px 14px',
            marginBottom: '16px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '6px',
            }}
          >
            <Zap size={14} color="#000000" />
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#000000' }}>
              {intuition.revelation.title || 'The Mental Revelation'}
            </span>
          </div>
          {intuition.revelation.forwardTrap && (
            <p
              style={{
                margin: '0 0 6px 0',
                fontSize: '12px',
                color: '#4A4845',
                lineHeight: '1.5',
              }}
            >
              <strong style={{ color: '#000000' }}>The Forward Trap:</strong> {intuition.revelation.forwardTrap}
            </p>
          )}
          {intuition.revelation.backwardTrick && (
            <p
              style={{
                margin: 0,
                fontSize: '12px',
                color: '#4A4845',
                lineHeight: '1.5',
              }}
            >
              <strong style={{ color: '#000000' }}>The Game Master Trick:</strong> {intuition.revelation.backwardTrick}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default GameIntuitionView;
