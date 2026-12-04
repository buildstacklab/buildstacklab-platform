/**
 * Formats LaTeX math expressions into readable unicode notation.
 */
export function formatMathText(latex: string): string {
  return latex
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\cdot/g, ' × ')
    .replace(/\\times/g, ' × ')
    .replace(/\\log_2\((.*?)\)/g, 'log₂($1)')
    .replace(/\\log_2/g, 'log₂')
    .replace(/\\lfloor\s*(.*?)\s*\\rfloor/g, 'floor($1)')
    .replace(/\\lfloor/g, 'floor(')
    .replace(/\\rfloor/g, ')')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\mathrm\{([^}]+)\}/g, '$1')
    .replace(/\\mathbf\{([^}]+)\}/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)')
    .replace(/\\sum_\{([^}]+)\}\^\{([^}]+)\}/g, '∑($1 to $2)')
    .replace(/\\sum/g, '∑')
    .replace(/\\le/g, '≤')
    .replace(/\\ge/g, '≥')
    .replace(/\\ne/g, '≠')
    .replace(/\\in/g, '∈')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\to/g, '→')
    .replace(/\\xrightarrow\{([^}]+)\}/g, ' ──[$1]──> ')
    .replace(/\\/g, '');
}
