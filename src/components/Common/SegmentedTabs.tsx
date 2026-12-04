import React from 'react';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
  badge?: React.ReactNode;
  disabled?: boolean;
}

interface SegmentedTabsProps<T extends string = string> {
  items: SegmentedTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  className?: string;
  tabClassName?: string;
}

/**
 * Shared segmented control / pill switcher used across modal headers and floating panels.
 */
export function SegmentedTabs<T extends string = string>({
  items,
  activeId,
  onChange,
  className = 'seg-tabs',
  tabClassName = 'seg-tab',
}: SegmentedTabsProps<T>) {
  return (
    <div className={className} role="tablist">
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={item.disabled}
            title={item.title}
            onClick={() => !item.disabled && onChange(item.id)}
            className={`${tabClassName}${isActive ? ' is-active' : ''}`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}
