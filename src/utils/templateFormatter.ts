/** Cleans inline LaTeX markers into plain readable ASCII/Unicode math text. */
export const cleanLatexMath = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/\\(text|mathrm|mathbf)\{\s*([^}]+?)\s*\}/g, ' $2 ')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)')
    .replace(/\\lfloor\s*(.*?)\s*\\rfloor/g, 'floor($1)')
    .replace(/\\lceil\s*(.*?)\s*\\rceil/g, 'ceil($1)')
    .replace(/\\log\b/g, 'log')
    .replace(/\\Delta\b/g, 'Δ')
    .replace(/\\sum\b/g, '∑')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\le\b|\\leq\b/g, '<=')
    .replace(/\\ge\b|\\geq\b/g, '>=')
    .replace(/\\ne\b|\\neq\b/g, '!=')
    .replace(/\\times\b/g, '*')
    .replace(/\\cdot\b/g, '*')
    .replace(/\\approx\b/g, '~')
    .replace(/\\pm\b/g, '+/-')
    .replace(/\\to\b/g, '->')
    .replace(/\\mu\s*s?/g, 'us')
    .replace(/\\_/g, '_')
    .replace(/\\(\{|\})/g, '$1')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/ +/g, ' ')
    .replace(/ ([.,;:!?)])/g, '$1')
    .trim();
};

const unescapeStructural = (raw: string): string => {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      out += c;
      if (c === '\\' && i + 1 < raw.length) {
        out += raw[++i];
      } else if (c === quote) {
        quote = null;
      }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      out += c;
    } else if (c === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') {
        out += '\n';
        i++;
      } else if (next === 't') {
        out += '    ';
        i++;
      } else {
        out += c;
      }
    } else {
      out += c;
    }
  }
  return out;
};

function expandPythonTemplate(code: string): string {
  const expanded: string[] = [];
  const expandPy = (text: string, indent: number) => {
    const pad = ' '.repeat(indent);
    const t = text.trim();
    if (!t) return;
    if (/^(async\s+def|def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(t)) {
      let p = 0, b = 0, br = 0, q: string | null = null, colon = -1;
      for (let i = 0; i < t.length; i++) {
        const ch = t[i];
        if (q) { if (ch === '\\') i++; else if (ch === q) q = null; continue; }
        if (ch === '#') break;
        if (ch === '"' || ch === "'") q = ch;
        else if (ch === '(') p++; else if (ch === ')') p = Math.max(0, p - 1);
        else if (ch === '[') b++; else if (ch === ']') b = Math.max(0, b - 1);
        else if (ch === '{') br++; else if (ch === '}') br = Math.max(0, br - 1);
        else if (ch === ':' && p === 0 && b === 0 && br === 0) { colon = i; break; }
      }
      if (colon >= 0) {
        const after = t.slice(colon + 1).trim();
        if (after && !after.startsWith('#')) {
          expanded.push(pad + t.slice(0, colon + 1).trim());
          expandPy(after, indent + 4);
          return;
        }
      }
    }
    expanded.push(pad + t);
  };
  for (const line of code.split('\n')) {
    const rtrimmed = line.replace(/\s+$/, '');
    if (!rtrimmed) {
      if (expanded.length && expanded[expanded.length - 1] !== '') expanded.push('');
      continue;
    }
    const lead = rtrimmed.match(/^ */)?.[0].length ?? 0;
    expandPy(rtrimmed.slice(lead), lead);
  }
  return expanded.join('\n').trim();
}

/**
 * Formats single-line or double-escaped starter templates into clean 4-space multi-line code.
 */
export const formatStarterTemplate = (rawCode: string, language: string): string => {
  if (!rawCode) return '';
  let code = rawCode.replace(/\r\n?/g, '\n');
  if (!code.includes('\n') && (code.includes('\\n') || code.includes('\\t'))) {
    code = unescapeStructural(code);
  }
  code = code.replace(/\t/g, '    ').trim();
  if (language.toLowerCase().startsWith('python')) {
    return expandPythonTemplate(code);
  }

  // Only structurally expand brace languages when single-line or missing indentation inside blocks
  const nonEmptyLines = code.split('\n').filter((l) => l.trim().length > 0);
  const looksSingleLineOrCramped =
    nonEmptyLines.length <= 2 ||
    nonEmptyLines.some((l) =>
      /\b(?:class|struct|interface|public|private|protected|function|var|let|const)\b.*\{\s*[^{}\s].*\}\s*;?\s*$/.test(l.trim())
    );
  if (!looksSingleLineOrCramped) {
    return code;
  }

  const lines: string[] = [];
  let cur = '';
  let depth = 0;
  let paren = 0;
  let quote: string | null = null;
  const isCpp = language.toLowerCase() === 'c++' || language.toLowerCase() === 'cpp';
  const flush = (indentDelta = 0) => {
    const trimmed = cur.trim();
    if (trimmed) {
      lines.push('    '.repeat(Math.max(0, depth + indentDelta)) + trimmed);
    }
    cur = '';
  };

  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      cur += c;
      if (c === '\\' && i + 1 < code.length) cur += code[++i];
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; cur += c; continue; }
    if (c === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      const end = nl < 0 ? code.length : nl;
      flush();
      lines.push('    '.repeat(depth) + code.slice(i, end).trim());
      i = end;
      continue;
    }
    if (c === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      const end = close < 0 ? code.length : close + 2;
      if (paren === 0) {
        flush();
        for (const bl of code.slice(i, end).split('\n')) {
          const bt = bl.trim();
          lines.push('    '.repeat(depth) + (bt.startsWith('*') ? ' ' + bt : bt));
        }
      } else {
        cur += code.slice(i, end);
      }
      i = end - 1;
      continue;
    }
    if (isCpp && c === '#' && !cur.trim() && paren === 0) {
      const nl = code.indexOf('\n', i);
      const lineEnd = nl < 0 ? code.length : nl;
      const incClose = code.slice(i, lineEnd).match(/^#include\s*(?:<[^>]+>|"[^"]+")/);
      const end = incClose ? i + incClose[0].length : lineEnd;
      lines.push(code.slice(i, end).trim());
      i = end - 1;
      continue;
    }
    if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (isCpp && c === ':' && paren === 0 && depth >= 1 && /^(?:public|private|protected)$/.test(cur.trim())) {
      lines.push('    '.repeat(Math.max(0, depth - 1)) + cur.trim() + ':');
      cur = '';
      continue;
    } else if (c === ';' && paren === 0) {
      cur += ';';
      flush();
      continue;
    } else if (c === '{' && paren === 0) {
      const before = cur.trim();
      const closeIdx = code.indexOf('}', i + 1);
      const nextNl = code.indexOf('\n', i + 1);
      const singleLineInit =
        closeIdx > i && (nextNl < 0 || closeIdx < nextNl) &&
        (/(\breturn\b|=|,|\[|:)$/.test(before) || /^return\b/.test(before));
      if (singleLineInit) {
        cur += code.slice(i, closeIdx + 1);
        i = closeIdx;
        continue;
      }
      if (lines.length && /^#include\b|^using\s+namespace\b/.test(lines[lines.length - 1].trim())) {
        lines.push('');
      }
      cur = before ? before + ' {' : '{';
      flush();
      depth++;
      continue;
    } else if (c === '}' && paren === 0) {
      flush();
      depth = Math.max(0, depth - 1);
      let j = i + 1;
      while (j < code.length && (code[j] === ' ' || code[j] === '\t')) j++;
      if (code[j] === ';') {
        lines.push('    '.repeat(depth) + '};');
        i = j;
      } else {
        lines.push('    '.repeat(depth) + '}');
      }
      continue;
    } else if (c === '\n' || c === ' ' || c === '\t') {
      if (cur && !cur.endsWith(' ')) cur += ' ';
      continue;
    }
    cur += c;
  }
  flush();
  return lines.join('\n').trim();
};
