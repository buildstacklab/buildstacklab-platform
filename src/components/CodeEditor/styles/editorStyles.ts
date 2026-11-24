import { CSSProperties } from 'react';
import { ThemeType } from '../types';

export const getEditorStyles = (theme: ThemeType, height: string | number = '420px') => {
  const isDark = theme === 'dark';

  return {
    container: {
      display: 'flex',
      flexDirection: 'column' as const,
      width: '100%',
      maxWidth: '900px',
      margin: '0 auto',
      borderRadius: '8px',
      overflow: 'hidden',
      border: isDark ? '1px solid #334155' : '1px solid #cbd5e1',
      backgroundColor: isDark ? '#1e1e1e' : '#ffffff',
      color: isDark ? '#d4d4d4' : '#1e293b',
      boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
    } as CSSProperties,

    header: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 16px',
      backgroundColor: isDark ? '#252526' : '#f1f5f9',
      borderBottom: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
      userSelect: 'none' as const,
    } as CSSProperties,

    headerLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
    } as CSSProperties,

    windowDots: {
      display: 'flex',
      gap: '6px',
    } as CSSProperties,

    dot: (color: string): CSSProperties => ({
      width: '12px',
      height: '12px',
      borderRadius: '50%',
      backgroundColor: color,
    }),

    title: {
      fontSize: '13px',
      fontWeight: 600,
      color: isDark ? '#9cdcfe' : '#0284c7',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    } as CSSProperties,

    langBadge: {
      fontSize: '11px',
      padding: '2px 8px',
      borderRadius: '4px',
      backgroundColor: isDark ? '#374151' : '#e2e8f0',
      color: isDark ? '#e5e7eb' : '#475569',
      textTransform: 'uppercase' as const,
      letterSpacing: '0.5px',
    } as CSSProperties,

    headerRight: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    } as CSSProperties,

    button: (accent = false): CSSProperties => ({
      padding: '4px 10px',
      fontSize: '12px',
      borderRadius: '4px',
      border: 'none',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      fontWeight: 500,
      backgroundColor: accent ? '#16a34a' : isDark ? '#3f3f46' : '#e2e8f0',
      color: accent ? '#ffffff' : isDark ? '#f4f4f5' : '#334155',
      transition: 'background-color 0.2s',
    }),

    editorBody: {
      display: 'flex',
      position: 'relative' as const,
      height: typeof height === 'number' ? `${height}px` : height,
      backgroundColor: isDark ? '#1e1e1e' : '#fcfcfc',
    } as CSSProperties,

    lineNumbers: {
      width: '54px',
      padding: '12px 8px 12px 0',
      textAlign: 'right' as const,
      color: isDark ? '#6e7681' : '#94a3b8',
      fontSize: '13px',
      lineHeight: '1.5',
      userSelect: 'none' as const,
      backgroundColor: isDark ? '#1e1e1e' : '#f8fafc',
      borderRight: isDark ? '1px solid #2d3748' : '1px solid #e2e8f0',
      overflowY: 'hidden' as const,
    } as CSSProperties,

    lineNumber: (isActive: boolean): CSSProperties => ({
      color: isActive ? (isDark ? '#e2e8f0' : '#0f172a') : 'inherit',
      fontWeight: isActive ? 600 : 'normal',
    }),

    textarea: {
      flex: 1,
      padding: '12px',
      border: 'none',
      outline: 'none',
      resize: 'none' as const,
      backgroundColor: 'transparent',
      color: isDark ? '#d4d4d4' : '#1e293b',
      fontSize: '13px',
      lineHeight: '1.5',
      fontFamily: 'inherit',
      tabSize: 2,
      whiteSpace: 'pre' as const,
      overflowWrap: 'normal' as const,
      overflowX: 'auto' as const,
      overflowY: 'auto' as const,
    } as CSSProperties,

    statusBar: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '4px 12px',
      backgroundColor: isDark ? '#007acc' : '#0284c7',
      color: '#ffffff',
      fontSize: '11px',
      userSelect: 'none' as const,
    } as CSSProperties,

    statusSection: {
      display: 'flex',
      alignItems: 'center',
      gap: '16px',
    } as CSSProperties,
  };
};
