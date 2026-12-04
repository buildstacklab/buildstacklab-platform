import React from 'react';

export interface WorkspaceTabItem<K extends string = string> {
  id: K;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
}

interface WorkspaceTabBarProps<K extends string> {
  tabs: WorkspaceTabItem<K>[];
  activeTab: K;
  onChange: (tab: K) => void;
  variant?: 'underline' | 'pill';
  rightSlot?: React.ReactNode;
}

export function WorkspaceTabBar<K extends string>({
  tabs,
  activeTab,
  onChange,
  variant = 'pill',
  rightSlot,
}: WorkspaceTabBarProps<K>) {
  return (
    <div className={`track-tab-bar${variant === 'pill' ? ' track-tab-bar--pill' : ''}`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: variant === 'pill' ? '4px' : '0', overflowX: 'auto' }}>
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`track-tab-btn track-tab-btn--${variant}${isActive ? ' is-active' : ''}`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge !== undefined && <span className="track-tab-badge">{tab.badge}</span>}
            </button>
          );
        })}
      </div>
      {rightSlot && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingRight: '4px', flexShrink: 0 }}>
          {rightSlot}
        </div>
      )}
    </div>
  );
}

export default WorkspaceTabBar;
