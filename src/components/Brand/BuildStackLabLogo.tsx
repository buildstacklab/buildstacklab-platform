import React from 'react';

interface BuildStackLabIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const BuildStackLabIcon: React.FC<BuildStackLabIconProps> = ({
  size = 32,
  className,
  style,
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
    >
      <defs>
        {/* Cognition Clean Geometry Gradient */}
        <linearGradient id="cogBgGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#191919" />
          <stop offset="100%" stopColor="#000000" />
        </linearGradient>

        {/* Top Plate */}
        <linearGradient id="cogTopFace" x1="12" y1="12" x2="36" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#ECEAE7" />
        </linearGradient>
        <linearGradient id="cogTopDepth" x1="12" y1="17" x2="36" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D8D5D0" />
          <stop offset="100%" stopColor="#B3B0AB" />
        </linearGradient>

        {/* Mid Plate */}
        <linearGradient id="cogMidFace" x1="12" y1="21" x2="36" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C8C5BF" />
          <stop offset="100%" stopColor="#A8A59F" />
        </linearGradient>
        <linearGradient id="cogMidDepth" x1="12" y1="26" x2="36" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8C8983" />
          <stop offset="100%" stopColor="#6B6964" />
        </linearGradient>

        {/* Bottom Plate */}
        <linearGradient id="cogBotFace" x1="12" y1="30" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7A7873" />
          <stop offset="100%" stopColor="#575551" />
        </linearGradient>
        <linearGradient id="cogBotDepth" x1="12" y1="35" x2="36" y2="41" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B3A37" />
          <stop offset="100%" stopColor="#21201D" />
        </linearGradient>
      </defs>

      {/* Cognition Squircle Base */}
      <rect width="48" height="48" rx="8" fill="url(#cogBgGrad)" />
      <rect
        x="0.5"
        y="0.5"
        width="47"
        height="47"
        rx="7.5"
        stroke="#E3E1DE"
        strokeWidth="1"
        strokeOpacity="0.2"
      />

      {/* LAYER 3: Bottom Stack Plate */}
      <path d="M 12 33 L 24 38 L 36 33 L 36 36 L 24 41 L 12 36 Z" fill="url(#cogBotDepth)" />
      <path d="M 24 28 L 36 33 L 24 38 L 12 33 Z" fill="url(#cogBotFace)" opacity="0.95" />

      {/* LAYER 2: Middle Stack Plate */}
      <path d="M 12 24 L 24 29 L 36 24 L 36 27 L 24 32 L 12 27 Z" fill="url(#cogMidDepth)" />
      <path d="M 24 19 L 36 24 L 24 29 L 12 24 Z" fill="url(#cogMidFace)" />

      {/* LAYER 1: Top Platform */}
      <path d="M 12 15 L 24 20 L 36 15 L 36 18 L 24 23 L 12 18 Z" fill="url(#cogTopDepth)" />
      <path d="M 24 10 L 36 15 L 24 20 L 12 15 Z" fill="url(#cogTopFace)" />

      {/* Minimalist Code Symbol on Top Face */}
      <g stroke="#191919" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 21 14 L 18.5 15 L 21 16" />
        <path d="M 27 14 L 29.5 15 L 27 16" />
        <path d="M 25 13.5 L 23 16.5" />
      </g>
    </svg>
  );
};

interface BuildStackLabLogoProps {
  size?: number;
  variant?: 'light' | 'dark';
  showBadge?: boolean;
  badgeText?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
}

export const BuildStackLabLogo: React.FC<BuildStackLabLogoProps> = ({
  size = 32,
  variant = 'light',
  showBadge = false,
  badgeText = '',
  onClick,
  style,
}) => {
  const isDark = variant === 'dark';
  const primaryTextColor = isDark ? '#FFFFFF' : '#000000';
  const secondaryTextColor = isDark ? '#9B9995' : '#6B6966';
  const badgeBg = isDark ? 'rgba(255, 255, 255, 0.1)' : '#EAE7E3';
  const badgeColor = isDark ? '#FFFFFF' : '#191919';
  const badgeBorder = isDark ? 'rgba(255, 255, 255, 0.2)' : '#E3E1DE';

  return (
    <div
      onClick={onClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: `${Math.max(8, Math.round(size * 0.28))}px`,
        cursor: onClick ? 'pointer' : 'default',
        userSelect: 'none',
        ...style,
      }}
    >
      <BuildStackLabIcon size={size} />

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
        <span
          style={{
            fontSize: `${Math.round(size * 0.62)}px`,
            fontWeight: 700,
            color: primaryTextColor,
            letterSpacing: '-0.02em',
            fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
            lineHeight: 1,
          }}
        >
          buildstack<span style={{ color: secondaryTextColor, fontWeight: 500 }}>lab</span>
        </span>

        {showBadge && Boolean(badgeText) && (
          <span
            style={{
              fontSize: `${Math.max(10, Math.round(size * 0.28))}px`,
              fontWeight: 600,
              color: badgeColor,
              backgroundColor: badgeBg,
              border: `1px solid ${badgeBorder}`,
              padding: '2px 7px',
              borderRadius: '4px',
              letterSpacing: '-0.01em',
              fontFamily: "'Inter', sans-serif",
              lineHeight: '13px',
            }}
          >
            {badgeText}
          </span>
        )}
      </div>
    </div>
  );
};

export default BuildStackLabLogo;
