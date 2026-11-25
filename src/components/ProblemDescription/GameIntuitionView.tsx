import React, { useState, useEffect } from 'react';
import {
  Gamepad2,
  Sparkles,
  Trophy,
  ArrowRight,
  RotateCcw,
  Footprints,
  Target,
  Compass,
  Crown,
  Zap,
  RotateCw,
  Layers,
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
          setIntuition(data);
        })
        .catch((err) => {
          console.warn('Could not load game intuition from DB:', err);
        })
        .finally(() => {
          setIsLoading(false);
        });
    } else {
      setIntuition(null);
      setIsLoading(false);
    }
  }, [problem?.id, problem?.gameIntuition]);

  // Interactive Simulator Parameters
  const simType = intuition?.simulationConfig?.type || (intuition?.gameArchetype === 'PLATFORMER' ? 'PLATFORMER_STAIRS' : 'PLATFORMER_STAIRS');
  const defaultN = intuition?.simulationConfig?.defaultN ?? 4;
  const defaultK = intuition?.simulationConfig?.defaultK ?? 2;

  const [simN, setSimN] = useState<number>(defaultN);
  const [simK, setSimK] = useState<number>(defaultK);
  const [currentStep, setCurrentStep] = useState<number>(0);

  // Reset simulator when default parameters change
  useEffect(() => {
    setSimN(intuition?.simulationConfig?.defaultN ?? 4);
    setSimK(intuition?.simulationConfig?.defaultK ?? 2);
    setCurrentStep(0);
  }, [intuition?.simulationConfig]);

  // Compute DP table for platformer simulator
  const dpTable: number[] = new Array(Math.max(simN + 1, 1)).fill(0);
  dpTable[0] = 1;
  for (let i = 1; i <= simN; i++) {
    for (let step = 1; step <= simK; step++) {
      if (i - step >= 0) {
        dpTable[i] = (dpTable[i] + dpTable[i - step]) % 1000000007;
      }
    }
  }

  const handleNextStep = () => {
    if (currentStep < simN) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handlePrevStep = () => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleReset = () => {
    setCurrentStep(0);
  };

  const handleRegenerate = async () => {
    if (!problem?.id || isRegenerating) return;
    setIsRegenerating(true);
    try {
      const refreshed = await api.regenerateGameIntuition(problem.id);
      setIntuition(refreshed);
      setCurrentStep(0);
    } catch (err) {
      console.warn('Regeneration failed:', err);
    } finally {
      setIsRegenerating(false);
    }
  };

  const getArchetypeBadge = (arch?: string) => {
    const a = (arch || 'PUZZLE').toUpperCase();
    if (a.includes('PLATFORMER')) return { bg: '#10B981', label: 'Mario Platformer' };
    if (a.includes('CHESS') || a.includes('GRID')) return { bg: '#8B5CF6', label: 'Chess & Grid Quest' };
    if (a.includes('CATERPILLAR') || a.includes('WINDOW')) return { bg: '#F59E0B', label: 'Caterpillar Two-Pointer' };
    if (a.includes('STACK') || a.includes('QUEUE')) return { bg: '#EC4899', label: 'Cinema Queue Stack' };
    if (a.includes('KNAPSACK')) return { bg: '#3B82F6', label: 'RPG Backpack Knapsack' };
    if (a.includes('RACETRACK') || a.includes('CYCLE')) return { bg: '#EF4444', label: 'Tortoise & Hare Track' };
    return { bg: '#6366F1', label: 'Strategy Puzzle Quest' };
  };

  const badge = getArchetypeBadge(intuition?.gameArchetype);

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 20px',
          color: '#64748B',
        }}
      >
        <RotateCw size={28} className="animate-spin" style={{ marginBottom: '12px', color: '#4F46E5' }} />
        <span style={{ fontSize: '13px', fontWeight: 600, color: '#1E293B' }}>
          Synthesizing Dynamic Game Metaphor...
        </span>
        <span style={{ fontSize: '11.5px', color: '#64748B', marginTop: '4px' }}>
          Loading game board, piece rules, and win conditions from database
        </span>
      </div>
    );
  }

  // Explanation for active platform simulation step
  const getStepExplanation = (step: number) => {
    if (step === 0) {
      return {
        title: 'Platform 0: The Starting Ground',
        desc: `${intuition?.gamePiece?.name || 'Player'} spawns at the ground. There is exactly 1 way to be here (doing nothing / initial base case).`,
        contributors: [],
      };
    }
    const fromTiles: number[] = [];
    for (let jump = 1; jump <= simK; jump++) {
      if (step - jump >= 0) {
        fromTiles.push(step - jump);
      }
    }
    const calculation = fromTiles
      .map((t) => `dp[${t}] (${dpTable[t]})`)
      .join(' + ');

    return {
      title: `Platform ${step}: Landing on Tile ${step}`,
      desc:
        fromTiles.length === 1
          ? `Piece can ONLY reach tile ${step} by jumping from tile ${fromTiles[0]}. Total: ${dpTable[step]} way.`
          : `Reachable from tiles [${fromTiles.join(
              ', '
            )}]. Summing their ways: ${calculation} = ${dpTable[step]} distinct ways!`,
      contributors: fromTiles,
    };
  };

  const activeExplanation = getStepExplanation(currentStep);

  return (
    <div
      style={{
        padding: '6px 0 24px 0',
        color: '#191919',
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
      }}
    >
      {/* 1. Dynamic Header Banner */}
      <div
        style={{
          background:
            'linear-gradient(135deg, #1E1B4B 0%, #312E81 50%, #4338CA 100%)',
          borderRadius: '10px',
          padding: '16px 18px',
          color: '#FFFFFF',
          marginBottom: '18px',
          boxShadow: '0 4px 12px rgba(67, 56, 202, 0.15)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.2)',
                padding: '4px 8px',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
              }}
            >
              <Gamepad2 size={13} />
              Game Archetype
            </span>
            <span
              style={{
                backgroundColor: badge.bg,
                color: '#FFFFFF',
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '12px',
              }}
            >
              {badge.label}
            </span>
            <span
              style={{
                backgroundColor: 'rgba(255,255,255,0.15)',
                color: '#E0E7FF',
                fontSize: '10px',
                fontWeight: 600,
                padding: '2px 6px',
                borderRadius: '4px',
              }}
            >
              💾 DB Synced
            </span>
          </div>

          <button
            type="button"
            onClick={handleRegenerate}
            disabled={isRegenerating}
            title="Re-synthesize Game Metaphor via Groq AI"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              backgroundColor: 'rgba(255, 255, 255, 0.15)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              color: '#FFFFFF',
              padding: '3px 8px',
              borderRadius: '6px',
              fontSize: '11px',
              cursor: isRegenerating ? 'not-allowed' : 'pointer',
              fontWeight: 500,
            }}
          >
            <RotateCw size={11} className={isRegenerating ? 'animate-spin' : ''} />
            <span>{isRegenerating ? 'Synthesizing...' : 'Re-imagine Game'}</span>
          </button>
        </div>

        <h1
          style={{
            margin: '0 0 6px 0',
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '-0.02em',
          }}
        >
          {intuition?.gameTitle || `${problem?.title || 'Problem'} - Game Arena`}
        </h1>
        <p
          style={{
            margin: 0,
            fontSize: '12.5px',
            color: '#E0E7FF',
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
          gap: '10px',
          marginBottom: '20px',
        }}
      >
        {/* Pillar 1: Game Piece */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '8px',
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
            <Footprints size={14} color="#6366F1" />
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
              }}
            >
              Game Piece
            </span>
          </div>
          <div
            style={{
              fontSize: '13px',
              fontWeight: 600,
              color: '#0F172A',
              marginBottom: '4px',
            }}
          >
            {intuition?.gamePiece?.name || intuition?.gamePiece?.title || 'Player / Pointer'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#64748B', lineHeight: '1.4' }}
          >
            {intuition?.gamePiece?.description || 'The active entity navigating through the states.'}
          </div>
        </div>

        {/* Pillar 2: Legal Moves */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '8px',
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
            <Compass size={14} color="#0EA5E9" />
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
              }}
            >
              Legal Moves
            </span>
          </div>
          <div
            style={{
              fontSize: '13px',
              fontWeight: 600,
              color: '#0F172A',
              marginBottom: '4px',
            }}
          >
            {intuition?.legalMoves?.title || intuition?.legalMoves?.name || 'Valid Moves'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#64748B', lineHeight: '1.4' }}
          >
            {intuition?.legalMoves?.description || 'Allowed state transitions without violating problem bounds.'}
          </div>
        </div>

        {/* Pillar 3: Win Condition */}
        <div
          style={{
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '8px',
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
            <Trophy size={14} color="#F59E0B" />
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
              }}
            >
              Win Condition
            </span>
          </div>
          <div
            style={{
              fontSize: '13px',
              fontWeight: 600,
              color: '#0F172A',
              marginBottom: '4px',
            }}
          >
            {intuition?.winCondition?.title || intuition?.winCondition?.name || 'Victory State'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#64748B', lineHeight: '1.4' }}
          >
            {intuition?.winCondition?.description || 'Optimal state reaching destination while satisfying constraints.'}
          </div>
        </div>
      </div>

      {/* 3. The "Aha!" Master Revelation */}
      {intuition?.revelation && (
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: '8px',
            padding: '14px 16px',
            marginBottom: '20px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '6px',
            }}
          >
            <Zap size={16} color="#D97706" />
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#92400E' }}>
              {intuition.revelation.title || 'The Game Master Revelation'}
            </span>
          </div>
          {intuition.revelation.forwardTrap && (
            <p
              style={{
                margin: '0 0 8px 0',
                fontSize: '12.5px',
                color: '#78350F',
                lineHeight: '1.55',
              }}
            >
              <strong>The Forward Trap (Rookie Mistake):</strong> {intuition.revelation.forwardTrap}
            </p>
          )}
          {intuition.revelation.backwardTrick && (
            <p
              style={{
                margin: 0,
                fontSize: '12.5px',
                color: '#78350F',
                lineHeight: '1.55',
              }}
            >
              <strong>The Game Master Trick (Pro Intuition):</strong> {intuition.revelation.backwardTrick}
            </p>
          )}
        </div>
      )}

      {/* 4. Interactive Simulator */}
      {simType === 'PLATFORMER_STAIRS' ? (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E3E1DE',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '20px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '14px',
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  fontWeight: 700,
                  color: '#0F172A',
                }}
              >
                <Crown size={15} color="#4F46E5" />
                <span>Interactive Board Simulator</span>
              </div>
              <span style={{ fontSize: '11px', color: '#64748B' }}>
                Step through the platform jumps to see how each tile accumulates score
              </span>
            </div>

            {/* Parameter Switchers */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11.5px',
                  color: '#475569',
                }}
              >
                <span>{intuition?.simulationConfig?.nLabel || 'N (steps)'}:</span>
                <select
                  value={simN}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSimN(val);
                    setCurrentStep(0);
                  }}
                  style={{
                    padding: '2px 6px',
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
                    fontSize: '11.5px',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                  <option value={5}>5</option>
                  <option value={6}>6</option>
                  <option value={8}>8</option>
                  <option value={10}>10</option>
                </select>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11.5px',
                  color: '#475569',
                }}
              >
                <span>{intuition?.simulationConfig?.kLabel || 'K (jump)'}:</span>
                <select
                  value={simK}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSimK(val);
                    setCurrentStep(0);
                  }}
                  style={{
                    padding: '2px 6px',
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
                    fontSize: '11.5px',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                </select>
              </div>
            </div>
          </div>

          {/* Visual Platformer Track */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: '6px',
              padding: '24px 10px 14px 10px',
              backgroundColor: '#F8FAFC',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
              marginBottom: '14px',
              overflowX: 'auto',
              minHeight: '160px',
            }}
          >
            {Array.from({ length: simN + 1 }).map((_, index) => {
              const isCurrent = currentStep === index;
              const isEvaluated = currentStep >= index;
              const isContributor = activeExplanation.contributors.includes(index);
              const height = Math.min(40 + index * 14, 150);

              return (
                <div
                  key={index}
                  onClick={() => setCurrentStep(index)}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    cursor: 'pointer',
                    position: 'relative',
                  }}
                >
                  {/* Runner Icon on active step */}
                  {isCurrent && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-32px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ fontSize: '18px' }}>🏃</span>
                      <span
                        style={{
                          fontSize: '9px',
                          fontWeight: 700,
                          backgroundColor: '#4F46E5',
                          color: '#FFFFFF',
                          padding: '1px 4px',
                          borderRadius: '3px',
                          marginTop: '-2px',
                        }}
                      >
                        {intuition?.gamePiece?.name || 'Piece'}
                      </span>
                    </div>
                  )}

                  {/* Flag on the destination step */}
                  {index === simN && !isCurrent && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-26px',
                        fontSize: '16px',
                      }}
                    >
                      🏁
                    </div>
                  )}

                  {/* Score pill */}
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: isCurrent
                        ? '#4F46E5'
                        : isContributor
                        ? '#059669'
                        : isEvaluated
                        ? '#1E293B'
                        : '#94A3B8',
                      marginBottom: '4px',
                      fontFamily: "'JetBrains Mono', monospace",
                    }}
                  >
                    {isEvaluated ? `${dpTable[index]}` : '?'}
                  </div>

                  {/* Platform Block */}
                  <div
                    style={{
                      width: '100%',
                      height: `${height}px`,
                      backgroundColor: isCurrent
                        ? '#4F46E5'
                        : isContributor
                        ? '#34D399'
                        : isEvaluated
                        ? '#94A3B8'
                        : '#E2E8F0',
                      borderRadius: '6px 6px 0 0',
                      border: isCurrent
                        ? '2px solid #3730A3'
                        : isContributor
                        ? '2px solid #059669'
                        : '1px solid #CBD5E1',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 2px',
                      transition: 'all 0.2s ease',
                      boxShadow: isCurrent
                        ? '0 0 10px rgba(79, 70, 229, 0.4)'
                        : 'none',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        color: isCurrent || isContributor ? '#FFFFFF' : '#475569',
                      }}
                    >
                      {index === 0
                        ? 'Start'
                        : index === simN
                        ? 'Goal 🏁'
                        : `Tile ${index}`}
                    </span>

                    <span
                      style={{
                        fontSize: '9px',
                        color:
                          isCurrent || isContributor
                            ? 'rgba(255,255,255,0.8)'
                            : '#64748B',
                        fontFamily: "'JetBrains Mono', monospace",
                      }}
                    >
                      dp[{index}]
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Step Narrative Card */}
          <div
            style={{
              backgroundColor: '#F1F5F9',
              borderRadius: '6px',
              padding: '12px 14px',
              marginBottom: '14px',
              borderLeft: '4px solid #4F46E5',
            }}
          >
            <div
              style={{
                fontSize: '12.5px',
                fontWeight: 700,
                color: '#0F172A',
                marginBottom: '4px',
              }}
            >
              {activeExplanation.title}
            </div>
            <div
              style={{
                fontSize: '12px',
                color: '#334155',
                lineHeight: '1.5',
              }}
            >
              {activeExplanation.desc}
            </div>
          </div>

          {/* Stepper Controls */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <button
              type="button"
              onClick={handleReset}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                padding: '5px 10px',
                borderRadius: '5px',
                fontSize: '11px',
                color: '#475569',
                cursor: 'pointer',
                fontWeight: 500,
              }}
            >
              <RotateCcw size={12} />
              Reset Start
            </button>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={handlePrevStep}
                disabled={currentStep === 0}
                style={{
                  padding: '5px 12px',
                  borderRadius: '5px',
                  border: '1px solid #CBD5E1',
                  backgroundColor: currentStep === 0 ? '#F1F5F9' : '#FFFFFF',
                  color: currentStep === 0 ? '#94A3B8' : '#0F172A',
                  fontSize: '11.5px',
                  cursor: currentStep === 0 ? 'not-allowed' : 'pointer',
                  fontWeight: 500,
                }}
              >
                ◀ Step Back
              </button>

              <button
                type="button"
                onClick={handleNextStep}
                disabled={currentStep === simN}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 14px',
                  borderRadius: '5px',
                  border: 'none',
                  backgroundColor: currentStep === simN ? '#94A3B8' : '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: '11.5px',
                  cursor: currentStep === simN ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                }}
              >
                <span>Step Next</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Alternative Archetype Interactive Strategy Card */
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E3E1DE',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '20px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: 700,
              color: '#0F172A',
              marginBottom: '10px',
            }}
          >
            <Layers size={15} color="#4F46E5" />
            <span>Interactive State Mechanics</span>
          </div>
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: '#F8FAFC',
              borderRadius: '6px',
              border: '1px solid #E2E8F0',
              fontSize: '12px',
              color: '#334155',
              lineHeight: '1.6',
            }}
          >
            <strong style={{ color: '#0F172A' }}>Game Flow: </strong>
            {intuition?.legalMoves?.description}
            <div style={{ marginTop: '8px' }}>
              <strong style={{ color: '#0F172A' }}>Victory Check: </strong>
              {intuition?.winCondition?.description}
            </div>
          </div>
        </div>
      )}

      {/* 5. Game Rules to Clean Code Translation */}
      {intuition?.codeBlueprint && intuition.codeBlueprint.length > 0 && (
        <div
          style={{
            backgroundColor: '#0F172A',
            borderRadius: '8px',
            padding: '14px 16px',
            color: '#E2E8F0',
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Target size={14} color="#38BDF8" />
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#38BDF8',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Game Rule ➔ Code Blueprint
              </span>
            </div>
            <span style={{ fontSize: '10.5px', color: '#64748B' }}>
              Synchronized with Database
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '11.5px',
              fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            {intuition.codeBlueprint.map((step, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '6px 8px',
                  backgroundColor: '#1E293B',
                  borderRadius: '4px',
                }}
              >
                <span style={{ color: '#FBBF24', minWidth: '150px', flexShrink: 0 }}>
                  {step.phase}:
                </span>
                <span style={{ color: '#A5B4FC', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {step.code}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
