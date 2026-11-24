import React, { ChangeEvent, KeyboardEvent, RefObject } from 'react';

export type ThemeType = 'dark' | 'light';

export interface CursorPosition {
  line: number;
  col: number;
}

export interface CodeEditorProps {
  initialCode?: string;
  language?: string;
  title?: string;
  theme?: ThemeType;
  readOnly?: boolean;
  height?: string | number;
  onChange?: (code: string) => void;
  onRun?: (code: string) => void;
}

export interface EditorHeaderProps {
  title: string;
  language: string;
  theme: ThemeType;
  copied: boolean;
  readOnly?: boolean;
  onToggleTheme: () => void;
  onCopy: () => void;
  onClear: () => void;
  onRun: () => void;
}

export interface LineNumbersProps {
  lineCount: number;
  activeLine: number;
  theme: ThemeType;
  refProp: RefObject<HTMLDivElement | null>;
}

export interface EditorTextAreaProps {
  code: string;
  theme: ThemeType;
  readOnly?: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onScroll: () => void;
  onCursorMove: (textarea: HTMLTextAreaElement) => void;
}

export interface EditorStatusBarProps {
  line: number;
  col: number;
  lineCount: number;
  charCount: number;
  language: string;
  theme: ThemeType;
}
