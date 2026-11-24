import React from 'react';
import { Code2, Cpu, Database, Network } from 'lucide-react';

export type EngineeringTrack = 'algorithms' | 'systems' | 'database' | 'sysdesign';

interface EngineeringTrackBarProps {
  activeTrack: EngineeringTrack;
  onSelectTrack: (track: EngineeringTrack) => void;
  algorithmsCount?: number;
  systemsCount?: number;
  databaseCount?: number;
  sysDesignCount?: number;
}

export const EngineeringTrackBar: React.FC<EngineeringTrackBarProps> = ({
  activeTrack,
  onSelectTrack,
  algorithmsCount = 0,
  systemsCount = 0,
  databaseCount = 0,
  sysDesignCount = 0,
}) => {
  const tracks: Array<{
    id: EngineeringTrack;
    title: string;
    subtitle: string;
    icon: React.ElementType;
    count: number;
  }> = [
    {
      id: 'algorithms',
      title: 'Algorithmic Foundations',
      subtitle: 'Data Structures & Coding Labs',
      icon: Code2,
      count: algorithmsCount,
    },
    {
      id: 'systems',
      title: 'OS & Systems Internals',
      subtitle: 'Concurrency, Memory & Kernel',
      icon: Cpu,
      count: systemsCount,
    },
    {
      id: 'database',
      title: 'Database & Storage Engines',
      subtitle: 'B-Trees, WAL, KV & SQL Engine',
      icon: Database,
      count: databaseCount,
    },
    {
      id: 'sysdesign',
      title: 'System Design (HLD & LLD)',
      subtitle: 'Architecture, Capacity & Scale',
      icon: Network,
      count: sysDesignCount,
    },
  ];

  return (
    <div
      style={{
        height: '46px',
        backgroundColor: '#F7F6F5',
        borderBottom: '1px solid #E3E1DE',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        flexShrink: 0,
        userSelect: 'none',
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        gap: '8px',
      }}
    >
      {/* Horizontal Track Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 'max-content' }}>
        {tracks.map((t) => {
          const isActive = activeTrack === t.id;
          const Icon = t.icon;

          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTrack(t.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                borderRadius: '6px',
                border: isActive ? '1px solid #E3E1DE' : '1px solid transparent',
                backgroundColor: isActive ? '#FFFFFF' : 'transparent',
                color: isActive ? '#000000' : '#6B6966',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                boxShadow: isActive ? '0 1px 2px rgba(0, 0, 0, 0.04)' : 'none',
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = '#FFFFFF';
                  e.currentTarget.style.borderColor = '#E3E1DE';
                  e.currentTarget.style.color = '#191919';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.borderColor = 'transparent';
                  e.currentTarget.style.color = '#6B6966';
                }
              }}
            >
              <div
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '4px',
                  backgroundColor: isActive ? '#F7F6F5' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={13} color={isActive ? '#000000' : '#8A8784'} />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: isActive ? 600 : 500,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {t.title}
                </span>

                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 600,
                    color: isActive ? '#FFFFFF' : '#6B6966',
                    backgroundColor: isActive ? '#000000' : '#EAE7E3',
                    padding: '1px 6px',
                    borderRadius: '10px',
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  {t.count}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default EngineeringTrackBar;
