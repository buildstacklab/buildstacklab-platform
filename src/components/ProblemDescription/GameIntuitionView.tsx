import React, { useState } from 'react';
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
} from 'lucide-react';
import { ProblemDto, TestCaseDto } from '../../services/api';

interface GameIntuitionViewProps {
  problem?: ProblemDto | null;
  testCases?: TestCaseDto[];
}

export const GameIntuitionView: React.FC<GameIntuitionViewProps> = ({
  problem,
}) => {
  // Interactive Staircase Game Simulator State
  const [simN, setSimN] = useState<number>(4);
  const [simK, setSimK] = useState<number>(2);
  const [currentStep, setCurrentStep] = useState<number>(0);

  // Compute DP table for the interactive simulator
  const dpTable: number[] = new Array(simN + 1).fill(0);
  dpTable[0] = 1;
  for (let i = 1; i <= simN; i++) {
    for (let step = 1; step <= simK; step++) {
      if (i - step >= 0) {
        dpTable[i] = (dpTable[i] + dpTable[i - step]) % 1000000007;
      }
    }
  }

  // Is this problem the Climbing Stairs / Variable Jump problem?
  const isClimbingStairs =
    problem?.title?.toLowerCase().includes('climbing') ||
    problem?.title?.toLowerCase().includes('stair') ||
    problem?.slug?.toLowerCase().includes('climbing');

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

  // Explanation for the active simulation step
  const getStepExplanation = (step: number) => {
    if (step === 0) {
      return {
        title: 'Platform 0: The Starting Ground',
        desc: 'Mario spawns at the ground. There is exactly 1 way to be here (doing nothing: standing at the start). Base case dp[0] = 1.',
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
          ? `Mario can ONLY reach tile ${step} by jumping from tile ${fromTiles[0]}. Total: ${dpTable[step]} way.`
          : `Mario can reach tile ${step} by jumping from tiles [${fromTiles.join(
              ', '
            )}]. Summing their ways: ${calculation} = ${dpTable[step]} ways!`,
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
      {/* 1. Header Banner */}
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
                backgroundColor: '#10B981',
                color: '#FFFFFF',
                fontSize: '11px',
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: '12px',
              }}
            >
              {isClimbingStairs
                ? 'Super Mario Platformer'
                : 'Graph & State Search'}
            </span>
          </div>

          <span
            style={{
              fontSize: '11px',
              color: '#C7D2FE',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Sparkles size={12} color="#FBBF24" />
            Intuition Engine
          </span>
        </div>

        <h1
          style={{
            margin: '0 0 6px 0',
            fontSize: '18px',
            fontWeight: 700,
            letterSpacing: '-0.02em',
          }}
        >
          {isClimbingStairs
            ? 'The Mario Stair Climber Game'
            : `${problem?.title || 'Problem'} as a Game`}
        </h1>
        <p
          style={{
            margin: 0,
            fontSize: '12.5px',
            color: '#E0E7FF',
            lineHeight: '1.5',
          }}
        >
          {isClimbingStairs
            ? 'Transform abstract combinatorial recurrence into a physical 1D platformer where every platform collects the momentum of valid jumps.'
            : 'Convert abstract algorithms into game boards, pieces, legal moves, and winning conditions.'}
        </p>
      </div>

      {/* 2. The 3 Game Pillars: Pieces, Moves, Win Condition */}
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
            {isClimbingStairs ? 'Mario / Runner' : 'State Pointer'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#64748B', lineHeight: '1.4' }}
          >
            {isClimbingStairs
              ? 'Starts at Tile 0 (Ground). Stands on one platform index i at a time.'
              : 'The active entity navigating through the search space.'}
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
            {isClimbingStairs ? 'Jump: 1 to K Steps' : 'State Transitions'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#64748B', lineHeight: '1.4' }}
          >
            {isClimbingStairs
              ? 'From tile i, jump forward +1, +2, ..., or +k platforms.'
              : 'Allowed transitions from current state without breaking constraints.'}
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
            {isClimbingStairs ? 'Flagpole at Step N' : 'Goal State'}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#64748B', lineHeight: '1.4' }}
          >
            {isClimbingStairs
              ? 'Count all distinct jump trajectories that land exactly on platform N.'
              : 'Reach target state while optimizing cost or combinations.'}
          </div>
        </div>
      </div>

      {/* 3. The "Aha!" Intuition Revelation */}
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
            The Game Master Revelation: Look Behind Mario&apos;s Feet!
          </span>
        </div>
        <p
          style={{
            margin: '0 0 8px 0',
            fontSize: '12.5px',
            color: '#78350F',
            lineHeight: '1.55',
          }}
        >
          <strong>The Forward Trap (Rookie Mistake):</strong> If you stand at
          Tile 0 and ask <em>&ldquo;Where can I jump next?&rdquo;</em>, you get
          an explosive recursive tree with massive repeated duplicate work.
        </p>
        <p
          style={{
            margin: 0,
            fontSize: '12.5px',
            color: '#78350F',
            lineHeight: '1.55',
          }}
        >
          <strong>The Backward Trick (Pro Intuition):</strong> Stand at platform{' '}
          <code>i</code> and look backward. Ask:{' '}
          <em>
            &ldquo;From which platforms could Mario have launched to land directly
            on my platform?&rdquo;
          </em>{' '}
          Because maximum jump is <code>k</code>, Mario could ONLY have come from{' '}
          <code>[i-1, i-2, ..., i-k]</code>. So the ways to reach platform{' '}
          <code>i</code> is simply the <strong>sum of the ways</strong> to reach
          those previous <code>k</code> platforms!
        </p>
      </div>

      {/* 4. Interactive Game Board Simulator */}
      {isClimbingStairs && (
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
                Step through the platform jumps to see how each tile accumulates
                score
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
                <span>N (steps):</span>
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
                <span>K (max jump):</span>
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
              const isContributor =
                activeExplanation.contributors.includes(index);
              const height = 40 + index * 16;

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
                  {/* Mario Runner Icon on active step */}
                  {isCurrent && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '-32px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        animation: 'bounce 0.6s infinite alternate',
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
                        Mario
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
                    {isEvaluated ? `${dpTable[index]} ways` : '?'}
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
                        color:
                          isCurrent || isContributor ? '#FFFFFF' : '#475569',
                      }}
                    >
                      {index === 0
                        ? 'Ground'
                        : index === simN
                        ? 'Top 🏁'
                        : `Step ${index}`}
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
              Reset Ground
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
                ◀ Jump Back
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
                <span>Jump Next</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Game Rules to Clean Code Translation */}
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
            Java / TypeScript / Python3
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
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '6px 8px',
              backgroundColor: '#1E293B',
              borderRadius: '4px',
            }}
          >
            <span style={{ color: '#FBBF24', minWidth: '140px' }}>
              1. Ground Spawn:
            </span>
            <span style={{ color: '#A5B4FC' }}>
              dp[0] = 1; // Exactly 1 way to stand at ground
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '6px 8px',
              backgroundColor: '#1E293B',
              borderRadius: '4px',
            }}
          >
            <span style={{ color: '#FBBF24', minWidth: '140px' }}>
              2. Advance Tile:
            </span>
            <span style={{ color: '#A5B4FC' }}>
              for (int i = 1; i &lt;= n; i++) &#123;
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '6px 8px',
              backgroundColor: '#1E293B',
              borderRadius: '4px',
            }}
          >
            <span style={{ color: '#FBBF24', minWidth: '140px' }}>
              3. Check Legal Jumps:
            </span>
            <span style={{ color: '#A5B4FC' }}>
              &nbsp;&nbsp;for (int step = 1; step &lt;= k &amp;&amp; i - step
              &gt;= 0; step++) &#123;
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '6px 8px',
              backgroundColor: '#1E293B',
              borderRadius: '4px',
            }}
          >
            <span style={{ color: '#FBBF24', minWidth: '140px' }}>
              4. Collect Score:
            </span>
            <span style={{ color: '#A5B4FC' }}>
              &nbsp;&nbsp;&nbsp;&nbsp;dp[i] = (dp[i] + dp[i - step]) % MOD;
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '6px 8px',
              backgroundColor: '#1E293B',
              borderRadius: '4px',
            }}
          >
            <span style={{ color: '#FBBF24', minWidth: '140px' }}>
              5. Final Platform:
            </span>
            <span style={{ color: '#34D399' }}>return dp[n]; // Win!</span>
          </div>
        </div>
      </div>
    </div>
  );
};
