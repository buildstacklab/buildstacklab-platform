import React, { useState, useEffect } from 'react';
import {
  Gamepad2,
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
  Sparkles,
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

  // Archetype & Simulation Category
  const archetype = (intuition?.gameArchetype || '').toUpperCase();
  const configType = intuition?.simulationConfig?.type?.toUpperCase();

  const isPlatformer =
    configType === 'PLATFORMER_STAIRS' ||
    archetype.includes('PLATFORMER') ||
    archetype.includes('JUMP');

  const isSequenceOrCaterpillar =
    configType === 'SEQUENCE_SLIDER' ||
    configType === 'TWO_POINTER_ARRAY' ||
    archetype.includes('CATERPILLAR') ||
    archetype.includes('WINDOW') ||
    archetype.includes('SEQUENCE') ||
    archetype.includes('TWO_POINTER') ||
    (problem?.title?.toLowerCase().includes('fibonacci') ?? false);

  const defaultN = intuition?.simulationConfig?.defaultN ?? (isSequenceOrCaterpillar ? 6 : 4);
  const defaultK = intuition?.simulationConfig?.defaultK ?? 2;

  const [simN, setSimN] = useState<number>(defaultN);
  const [simK, setSimK] = useState<number>(defaultK);
  const [currentStep, setCurrentStep] = useState<number>(0);

  // Reset simulator when default parameters change or problem changes
  useEffect(() => {
    setSimN(intuition?.simulationConfig?.defaultN ?? (isSequenceOrCaterpillar ? 6 : 4));
    setSimK(intuition?.simulationConfig?.defaultK ?? 2);
    setCurrentStep(0);
  }, [problem?.id, intuition?.simulationConfig, isSequenceOrCaterpillar]);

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

  // Compute Fibonacci / sequence array for sequence simulator
  const seqValues: number[] = [0, 1];
  for (let i = 2; i <= simN; i++) {
    seqValues[i] = seqValues[i - 1] + seqValues[i - 2];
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

  // Explanation for active platform simulation step
  const getStepExplanation = (step: number) => {
    if (step === 0) {
      return {
        title: 'Platform 0: The Starting Ground',
        desc: `${intuition?.gamePiece?.name || 'Player'} begins at ground level. There is exactly 1 way to be here: standing at the initial start (Base Case: dp[0] = 1).`,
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
      title: `Platform ${step}: Reaching Tile ${step}`,
      desc:
        fromTiles.length === 1
          ? `Reachable strictly from Tile ${fromTiles[0]}. Total: ${dpTable[step]} distinct path.`
          : `Reachable from Tiles [${fromTiles.join(
              ', '
            )}]. Aggregating their paths: ${calculation} = ${dpTable[step]} distinct ways!`,
      contributors: fromTiles,
    };
  };

  // Explanation for active caterpillar/sequence simulation step
  const getSequenceExplanation = (step: number) => {
    if (step === 0) {
      return {
        title: `Leaf 0: The First Seed (Base Case)`,
        desc: `${intuition?.gamePiece?.name || 'Caterpillar'} begins at generation 0. Base Case: F(0) = 0.`,
      };
    }
    if (step === 1) {
      return {
        title: `Leaf 1: The Second Seed (Base Case)`,
        desc: `Generation 1 initialized. Base Case: F(1) = 1.`,
      };
    }
    const aVal = seqValues[step - 2];
    const bVal = seqValues[step - 1];
    const sumVal = seqValues[step];
    return {
      title: `Leaf ${step}: Crawling Forward to Generation ${step}`,
      desc: `Runner A (F(${step - 2}) = ${aVal}) + Runner B (F(${step - 1}) = ${bVal}) = ${sumVal}. In code, sliding 'a, b = b, a + b' moves the runners forward without storing the whole array!`,
    };
  };

  const activeExplanation = getStepExplanation(currentStep);
  const activeSeqExplanation = getSequenceExplanation(currentStep);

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

            <span
              style={{
                backgroundColor: '#F0FDF4',
                color: '#15803D',
                border: '1px solid #BBF7D0',
                padding: '2px 7px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              DB Synced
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

      {/* 4. Interactive Simulator */}
      {isPlatformer ? (
        /* PLATFORMER STAIRS SIMULATOR */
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
              marginBottom: '12px',
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#000000',
                }}
              >
                <Crown size={14} color="#000000" />
                <span>Interactive Board Simulator</span>
              </div>
              <span style={{ fontSize: '11.5px', color: '#6B6966' }}>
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
                  fontSize: '11px',
                  color: '#6B6966',
                }}
              >
                <span>{intuition?.simulationConfig?.nLabel || 'Steps (N)'}:</span>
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
                    border: '1px solid #E3E1DE',
                    fontSize: '11px',
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
                  }}
                >
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                  <option value={5}>5</option>
                  <option value={6}>6</option>
                  <option value={8}>8</option>
                </select>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  color: '#6B6966',
                }}
              >
                <span>{intuition?.simulationConfig?.kLabel || 'Max Jump (K)'}:</span>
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
                    border: '1px solid #E3E1DE',
                    fontSize: '11px',
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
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

          {/* Visual Platformer Track (Clean Stone Aesthetic) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: '6px',
              padding: '24px 10px 14px 10px',
              backgroundColor: '#F7F6F5',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              marginBottom: '12px',
              overflowX: 'auto',
              minHeight: '150px',
            }}
          >
            {Array.from({ length: simN + 1 }).map((_, index) => {
              const isCurrent = currentStep === index;
              const isEvaluated = currentStep >= index;
              const isContributor = activeExplanation.contributors.includes(index);
              const height = Math.min(36 + index * 14, 140);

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
                  {/* Runner Marker */}
                  {isCurrent && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-28px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          backgroundColor: '#000000',
                          color: '#FFFFFF',
                          padding: '2px 5px',
                          borderRadius: '4px',
                          letterSpacing: '-0.01em',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {intuition?.gamePiece?.name || 'Active'}
                      </span>
                    </div>
                  )}

                  {/* Flag on top step */}
                  {index === simN && !isCurrent && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-24px',
                        fontSize: '14px',
                      }}
                    >
                      🏁
                    </div>
                  )}

                  {/* Score pill */}
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: isCurrent
                        ? '#000000'
                        : isContributor
                        ? '#15803D'
                        : isEvaluated
                        ? '#191919'
                        : '#94A3B8',
                      marginBottom: '4px',
                      fontFamily: "'JetBrains Mono', monospace",
                    }}
                  >
                    {isEvaluated ? `${dpTable[index]}` : '—'}
                  </div>

                  {/* Platform Block */}
                  <div
                    style={{
                      width: '100%',
                      height: `${height}px`,
                      backgroundColor: isCurrent
                        ? '#000000'
                        : isContributor
                        ? '#F0FDF4'
                        : isEvaluated
                        ? '#FFFFFF'
                        : '#F0EEEB',
                      borderRadius: '4px 4px 0 0',
                      border: isCurrent
                        ? '1px solid #000000'
                        : isContributor
                        ? '1px solid #86EFAC'
                        : '1px solid #E3E1DE',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '5px 2px',
                      transition: 'all 0.15s ease',
                      boxShadow: isCurrent ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        color: isCurrent
                          ? '#FFFFFF'
                          : isContributor
                          ? '#15803D'
                          : '#191919',
                      }}
                    >
                      {index === 0
                        ? '0'
                        : index === simN
                        ? `${index} 🏁`
                        : `${index}`}
                    </span>

                    <span
                      style={{
                        fontSize: '9px',
                        color: isCurrent
                          ? 'rgba(255,255,255,0.7)'
                          : isContributor
                          ? '#15803D'
                          : '#6B6966',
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
              backgroundColor: '#F7F6F5',
              borderRadius: '6px',
              padding: '10px 12px',
              marginBottom: '12px',
              border: '1px solid #E3E1DE',
            }}
          >
            <div
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: '#000000',
                marginBottom: '3px',
              }}
            >
              {activeExplanation.title}
            </div>
            <div
              style={{
                fontSize: '11.5px',
                color: '#4A4845',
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
                border: '1px solid #E3E1DE',
                padding: '5px 10px',
                borderRadius: '5px',
                fontSize: '11.5px',
                color: '#191919',
                cursor: 'pointer',
                fontWeight: 500,
              }}
            >
              <RotateCcw size={11} />
              Reset Start
            </button>

            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={handlePrevStep}
                disabled={currentStep === 0}
                style={{
                  padding: '5px 12px',
                  borderRadius: '5px',
                  border: '1px solid #E3E1DE',
                  backgroundColor: currentStep === 0 ? '#F7F6F5' : '#FFFFFF',
                  color: currentStep === 0 ? '#94A3B8' : '#191919',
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
                  border: '1px solid #000000',
                  backgroundColor: currentStep === simN ? '#6B6966' : '#000000',
                  color: '#FFFFFF',
                  fontSize: '11.5px',
                  cursor: currentStep === simN ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                }}
              >
                <span>Step Next</span>
                <ArrowRight size={11} />
              </button>
            </div>
          </div>
        </div>
      ) : isSequenceOrCaterpillar ? (
        /* CATERPILLAR & SEQUENCE SLIDER SIMULATOR (Fibonacci & Sliding Windows) */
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
              marginBottom: '12px',
            }}
          >
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#000000',
                }}
              >
                <Crown size={14} color="#000000" />
                <span>Caterpillar & Sequence Tracker</span>
              </div>
              <span style={{ fontSize: '11.5px', color: '#6B6966' }}>
                Follow the 2 sliding runners (a, b = b, a + b) crawling forward across the sequence
              </span>
            </div>

            {/* Parameter Switcher */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  color: '#6B6966',
                }}
              >
                <span>Terms (N):</span>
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
                    border: '1px solid #E3E1DE',
                    fontSize: '11px',
                    backgroundColor: '#FFFFFF',
                    color: '#191919',
                  }}
                >
                  <option value={4}>4</option>
                  <option value={5}>5</option>
                  <option value={6}>6</option>
                  <option value={7}>7</option>
                  <option value={8}>8</option>
                </select>
              </div>
            </div>
          </div>

          {/* Horizontal Sequence Track */}
          <div
            style={{
              display: 'flex',
              alignItems: 'stretch',
              justifyContent: 'space-between',
              gap: '6px',
              padding: '24px 10px 14px 10px',
              backgroundColor: '#F7F6F5',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              marginBottom: '12px',
              overflowX: 'auto',
              minHeight: '110px',
            }}
          >
            {Array.from({ length: simN + 1 }).map((_, index) => {
              const isCurrent = currentStep === index;
              const isEvaluated = currentStep >= index;
              const isRunnerA = currentStep >= 2 && index === currentStep - 2;
              const isRunnerB = currentStep >= 2 && index === currentStep - 1;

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
                  {/* Runner Tags */}
                  {isCurrent && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-24px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          backgroundColor: '#000000',
                          color: '#FFFFFF',
                          padding: '1px 6px',
                          borderRadius: '4px',
                          letterSpacing: '-0.01em',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {index < 2 ? 'Base' : 'New Segment'}
                      </span>
                    </div>
                  )}
                  {isRunnerA && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-24px',
                        fontSize: '9.5px',
                        fontWeight: 600,
                        backgroundColor: '#15803D',
                        color: '#FFFFFF',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Runner A
                    </div>
                  )}
                  {isRunnerB && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-24px',
                        fontSize: '9.5px',
                        fontWeight: 600,
                        backgroundColor: '#2563EB',
                        color: '#FFFFFF',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Runner B
                    </div>
                  )}

                  {/* Tile Box */}
                  <div
                    style={{
                      width: '100%',
                      minHeight: '62px',
                      backgroundColor: isCurrent
                        ? '#000000'
                        : isRunnerA
                        ? '#F0FDF4'
                        : isRunnerB
                        ? '#EFF6FF'
                        : isEvaluated
                        ? '#FFFFFF'
                        : '#F0EEEB',
                      borderRadius: '6px',
                      border: isCurrent
                        ? '1px solid #000000'
                        : isRunnerA
                        ? '1px solid #86EFAC'
                        : isRunnerB
                        ? '1px solid #93C5FD'
                        : '1px solid #E3E1DE',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '6px 4px',
                      transition: 'all 0.15s ease',
                      boxShadow: isCurrent ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '9.5px',
                        fontWeight: 600,
                        color: isCurrent
                          ? 'rgba(255,255,255,0.7)'
                          : isRunnerA
                          ? '#15803D'
                          : isRunnerB
                          ? '#2563EB'
                          : '#6B6966',
                        fontFamily: "'JetBrains Mono', monospace",
                        marginBottom: '2px',
                      }}
                    >
                      F({index})
                    </span>

                    <span
                      style={{
                        fontSize: '14px',
                        fontWeight: 700,
                        color: isCurrent
                          ? '#FFFFFF'
                          : isRunnerA
                          ? '#15803D'
                          : isRunnerB
                          ? '#2563EB'
                          : isEvaluated
                          ? '#191919'
                          : '#94A3B8',
                        fontFamily: "'JetBrains Mono', monospace",
                      }}
                    >
                      {isEvaluated ? seqValues[index] : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Step Narrative Card */}
          <div
            style={{
              backgroundColor: '#F7F6F5',
              borderRadius: '6px',
              padding: '10px 12px',
              marginBottom: '12px',
              border: '1px solid #E3E1DE',
            }}
          >
            <div
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: '#000000',
                marginBottom: '3px',
              }}
            >
              {activeSeqExplanation.title}
            </div>
            <div
              style={{
                fontSize: '11.5px',
                color: '#4A4845',
                lineHeight: '1.5',
              }}
            >
              {activeSeqExplanation.desc}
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
                border: '1px solid #E3E1DE',
                padding: '5px 10px',
                borderRadius: '5px',
                fontSize: '11.5px',
                color: '#191919',
                cursor: 'pointer',
                fontWeight: 500,
              }}
            >
              <RotateCcw size={11} />
              Reset Start
            </button>

            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={handlePrevStep}
                disabled={currentStep === 0}
                style={{
                  padding: '5px 12px',
                  borderRadius: '5px',
                  border: '1px solid #E3E1DE',
                  backgroundColor: currentStep === 0 ? '#F7F6F5' : '#FFFFFF',
                  color: currentStep === 0 ? '#94A3B8' : '#191919',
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
                  border: '1px solid #000000',
                  backgroundColor: currentStep === simN ? '#6B6966' : '#000000',
                  color: '#FFFFFF',
                  fontSize: '11.5px',
                  cursor: currentStep === simN ? 'not-allowed' : 'pointer',
                  fontWeight: 600,
                }}
              >
                <span>Step Next</span>
                <ArrowRight size={11} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Alternative Archetype Strategy Card */
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E3E1DE',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '16px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: 600,
              color: '#000000',
              marginBottom: '10px',
            }}
          >
            <Layers size={14} color="#000000" />
            <span>Interactive State Flow</span>
          </div>
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: '#F7F6F5',
              borderRadius: '6px',
              border: '1px solid #E3E1DE',
              fontSize: '12px',
              color: '#4A4845',
              lineHeight: '1.6',
            }}
          >
            <strong style={{ color: '#000000' }}>Game Flow: </strong>
            {intuition?.legalMoves?.description}
            <div style={{ marginTop: '8px' }}>
              <strong style={{ color: '#000000' }}>Victory Check: </strong>
              {intuition?.winCondition?.description}
            </div>
          </div>
        </div>
      )}

      {/* 5. Game Rules to Clean Code Blueprint (Cognition Code Card) */}
      {intuition?.codeBlueprint && intuition.codeBlueprint.length > 0 && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '8px',
            border: '1px solid #E3E1DE',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              backgroundColor: '#F7F6F5',
              borderBottom: '1px solid #E3E1DE',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Target size={13} color="#000000" />
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#191919',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                Game Blueprint ➔ Algorithm Code
              </span>
            </div>
            <span style={{ fontSize: '11px', color: '#6B6966' }}>
              Clean Implementation Mapping
            </span>
          </div>

          <div style={{ padding: '8px 12px' }}>
            {intuition.codeBlueprint.map((step, idx) => (
              <div
                key={idx}
                style={{
                  marginBottom: idx < intuition.codeBlueprint.length - 1 ? '8px' : '0',
                  padding: '8px 10px',
                  backgroundColor: '#FAFAF9',
                  borderRadius: '5px',
                  border: '1px solid #EAE7E3',
                }}
              >
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#6B6966',
                    marginBottom: '4px',
                  }}
                >
                  {step.phase}
                </div>
                <pre
                  style={{
                    margin: 0,
                    fontSize: '12px',
                    fontFamily: "'JetBrains Mono', monospace",
                    color: '#191919',
                    whiteSpace: 'pre-wrap',
                    lineHeight: '1.45',
                  }}
                >
                  {step.code}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default GameIntuitionView;
