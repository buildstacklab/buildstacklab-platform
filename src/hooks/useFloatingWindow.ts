import { useState, useRef, useEffect, useCallback } from 'react';

interface UseFloatingWindowOptions {
  isFloating?: boolean;
  onToggleFloating?: () => void;
  minWidth?: number;
  minHeight?: number;
  initialWidth?: number;
  initialHeight?: number;
  centered?: boolean;
  initialPosition?: { x: number; y: number };
  clampPosition?: boolean;
}

export function useFloatingWindow({
  isFloating: isFloatingProp,
  onToggleFloating,
  minWidth = 440,
  minHeight = 340,
  initialWidth,
  initialHeight,
  centered = false,
  initialPosition,
  clampPosition = true,
}: UseFloatingWindowOptions = {}) {
  const [internalFloating, setInternalFloating] = useState(false);
  const isControlled = isFloatingProp !== undefined;
  const floating = isControlled ? isFloatingProp : internalFloating;

  const setFloating = useCallback(
    (next: boolean) => {
      if (!isControlled) setInternalFloating(next);
      if (onToggleFloating && next !== floating) onToggleFloating();
    },
    [isControlled, floating, onToggleFloating]
  );

  const computeInitialSize = () => {
    if (initialWidth !== undefined && initialHeight !== undefined) {
      return { width: initialWidth, height: initialHeight };
    }
    if (typeof window === 'undefined') return { width: 700, height: 560 };
    if (centered) {
      return {
        width: Math.min(880, Math.max(520, window.innerWidth - 60)),
        height: Math.min(720, Math.max(460, window.innerHeight - 80)),
      };
    }
    return {
      width: Math.min(740, Math.max(480, Math.round(window.innerWidth * 0.48))),
      height: Math.min(680, Math.max(380, Math.round(window.innerHeight * 0.72))),
    };
  };

  const [size, setSize] = useState<{ width: number; height: number }>(computeInitialSize);

  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    if (initialPosition) return initialPosition;
    if (typeof window === 'undefined') return centered ? { x: 60, y: 40 } : { x: 80, y: 70 };
    const { width, height } = computeInitialSize();
    if (centered) {
      return {
        x: Math.max(20, Math.round((window.innerWidth - width) / 2)),
        y: Math.max(20, Math.round((window.innerHeight - height) / 2)),
      };
    }
    return { x: Math.max(20, window.innerWidth - width - 30), y: 70 };
  });

  const [isMaximized, setIsMaximized] = useState(false);
  const [preMaximizeState, setPreMaximizeState] = useState<{
    position: { x: number; y: number };
    size: { width: number; height: number };
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState<'se' | 'e' | 's' | null>(null);

  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, startX: 0, startY: 0 });
  const resizeStartRef = useRef({ mouseX: 0, mouseY: 0, startW: 0, startH: 0 });

  const handleHeaderMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (isMaximized) return;
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, a')) return;
      setIsDragging(true);
      dragStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, startX: position.x, startY: position.y };
    },
    [isMaximized, position]
  );

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => {
      const nextX = dragStartRef.current.startX + (e.clientX - dragStartRef.current.mouseX);
      const nextY = dragStartRef.current.startY + (e.clientY - dragStartRef.current.mouseY);
      setPosition(
        clampPosition
          ? {
              x: Math.max(0, Math.min(window.innerWidth - 140, nextX)),
              y: Math.max(0, Math.min(window.innerHeight - 60, nextY)),
            }
          : { x: nextX, y: nextY }
      );
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging, clampPosition]);

  const handleResizeMouseDown = useCallback(
    (direction: 'se' | 'e' | 's') => (e: React.MouseEvent) => {
      if (isMaximized) return;
      e.preventDefault();
      e.stopPropagation();
      setIsResizing(direction);
      resizeStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, startW: size.width, startH: size.height };
    },
    [isMaximized, size]
  );

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - resizeStartRef.current.mouseX;
      const dy = e.clientY - resizeStartRef.current.mouseY;
      setSize((prev) => ({
        width:
          isResizing === 'se' || isResizing === 'e'
            ? Math.max(minWidth, Math.min(window.innerWidth - position.x - 10, resizeStartRef.current.startW + dx))
            : prev.width,
        height:
          isResizing === 'se' || isResizing === 's'
            ? Math.max(minHeight, Math.min(window.innerHeight - position.y - 10, resizeStartRef.current.startH + dy))
            : prev.height,
      }));
    };
    const onUp = () => setIsResizing(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizing, position, minWidth, minHeight]);

  const handleToggleMaximize = useCallback(() => {
    if (!isMaximized) {
      setPreMaximizeState({ position, size });
      setIsMaximized(true);
    } else {
      if (preMaximizeState) {
        setPosition(preMaximizeState.position);
        setSize(preMaximizeState.size);
      }
      setIsMaximized(false);
    }
  }, [isMaximized, position, size, preMaximizeState]);

  const resetPosition = useCallback(
    (nextPos = initialPosition ?? { x: 0, y: 0 }) => {
      setPosition(nextPos);
    },
    [initialPosition]
  );

  const expandTo = useCallback(
    (targetW: number, targetH?: number) => {
      if (isMaximized || typeof window === 'undefined') return;
      const maxW = Math.max(minWidth, window.innerWidth - 24);
      const maxH = Math.max(minHeight, window.innerHeight - 24);
      const nextW = Math.min(maxW, Math.max(size.width, targetW));
      const nextH = targetH ? Math.min(maxH, Math.max(size.height, targetH)) : size.height;
      if (nextW === size.width && nextH === size.height) return;
      setSize({ width: nextW, height: nextH });
      setPosition((p) => ({
        x: Math.max(12, Math.min(p.x, window.innerWidth - nextW - 12)),
        y: Math.max(12, Math.min(p.y, window.innerHeight - nextH - 12)),
      }));
    },
    [isMaximized, minWidth, minHeight, size.width, size.height]
  );

  return {
    floating,
    setFloating,
    position,
    setPosition,
    resetPosition,
    expandTo,
    size,
    isMaximized,
    isDragging,
    isResizing,
    handleHeaderMouseDown,
    handleResizeMouseDown,
    handleToggleMaximize,
  };
}
