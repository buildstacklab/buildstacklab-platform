export interface DifficultyStyle {
  label: string;
  text: string;
  bg: string;
  border: string;
  sidebarText: string;
  sidebarBg: string;
  sidebarBorder: string;
  darkText: string;
  darkTint: string;
  darkBorder: string;
}

const DIFFICULTY_MAP: Record<string, DifficultyStyle> = {
  EASY: {
    label: 'Easy',
    text: '#16A34A',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    sidebarText: '#15803D',
    sidebarBg: '#F0FDF4',
    sidebarBorder: '#BBF7D0',
    darkText: '#00b8a3',
    darkTint: 'rgba(0, 184, 163, 0.08)',
    darkBorder: 'rgba(0, 184, 163, 0.25)',
  },
  MEDIUM: {
    label: 'Medium',
    text: '#D97706',
    bg: '#FFFBEB',
    border: '#FDE68A',
    sidebarText: '#B45309',
    sidebarBg: '#FFFBEB',
    sidebarBorder: '#FDE68A',
    darkText: '#ffa116',
    darkTint: 'rgba(255, 161, 22, 0.08)',
    darkBorder: 'rgba(255, 161, 22, 0.25)',
  },
  HARD: {
    label: 'Hard',
    text: '#DC2626',
    bg: '#FEF2F2',
    border: '#FECACA',
    sidebarText: '#B91C1C',
    sidebarBg: '#FEF2F2',
    sidebarBorder: '#FECACA',
    darkText: '#f83b3b',
    darkTint: 'rgba(248, 59, 59, 0.08)',
    darkBorder: 'rgba(248, 59, 59, 0.25)',
  },
  SUPER_HARD: {
    label: 'Super Hard',
    text: '#7C3AED',
    bg: '#F5F3FF',
    border: '#DDD6FE',
    sidebarText: '#6D28D9',
    sidebarBg: '#F5F3FF',
    sidebarBorder: '#DDD6FE',
    darkText: '#c084fc',
    darkTint: 'rgba(168, 85, 247, 0.14)',
    darkBorder: 'rgba(168, 85, 247, 0.35)',
  },
};

const DEFAULT_DIFFICULTY: DifficultyStyle = {
  label: 'Unknown',
  text: '#6B6966',
  bg: '#F7F6F5',
  border: '#E3E1DE',
  sidebarText: '#B45309',
  sidebarBg: '#FFFBEB',
  sidebarBorder: '#FDE68A',
  darkText: '#eff2f6',
  darkTint: 'rgba(255, 255, 255, 0.05)',
  darkBorder: '#3a3a3a',
};

export const getDifficultyStyle = (difficulty?: string): DifficultyStyle =>
  DIFFICULTY_MAP[(difficulty || '').toUpperCase()] ?? DEFAULT_DIFFICULTY;
