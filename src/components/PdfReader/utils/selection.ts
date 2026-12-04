export interface SelectedTextPosition {
  x: number;
  y: number;
  rect?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
}

export interface ExtractedTextSelection {
  text: string;
  context: string;
  position?: SelectedTextPosition;
}

/**
 * Strip leading and trailing punctuation/symbols from a selected term or phrase.
 */
export function cleanSelectedTerm(raw: string): string {
  return raw.replace(/^[^\w]+|[^\w]+$/g, '').trim();
}

interface ExtractSelectionOptions {
  minLength?: number;
  maxLength?: number;
  allowNewlines?: boolean;
  contextMaxLength?: number;
}

/**
 * Safely read the active DOM text selection, bounding rect, and surrounding sentence/line context.
 */
export function extractTextSelection({
  minLength = 2,
  maxLength = 2000,
  allowNewlines = false,
  contextMaxLength = 600,
}: ExtractSelectionOptions = {}): ExtractedTextSelection | null {
  if (typeof window === 'undefined') return null;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;

  const cleaned = cleanSelectedTerm(sel.toString().trim());
  if (!cleaned || cleaned.length < minLength || cleaned.length > maxLength) return null;
  if (!allowNewlines && cleaned.includes('\n\n')) return null;

  let context = '';
  try {
    const anchor = sel.anchorNode;
    const rawContext = anchor?.parentElement?.textContent || anchor?.textContent || '';
    context = rawContext.slice(0, contextMaxLength);
  } catch {}

  const rect = sel.getRangeAt(0)?.getBoundingClientRect();
  const position: SelectedTextPosition | undefined =
    rect && (rect.width > 0 || rect.height > 0)
      ? {
          x: rect.left,
          y: rect.top,
          rect: {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          },
        }
      : undefined;

  return { text: cleaned, context, position };
}
