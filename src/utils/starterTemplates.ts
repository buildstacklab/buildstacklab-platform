import type { ProblemDto } from '../services/api';

export const LEETCODE_LANGUAGES = {
  Java: `class Solution {
    public int solve() {
        // Write your solution here
        return 0;
    }
}`,
  'C++': `class Solution {
public:
    int solve() {
        // Write your solution here
        return 0;
    }
};`,
  Python3: `class Solution:
    def solve(self):
        # Write your solution here
        pass`,
  JavaScript: `/**
 * @return {number}
 */
var solve = function() {
    // Write your solution here
    return 0;
};`,
  TypeScript: `function solve(): number {
    // Write your solution here
    return 0;
};`,
};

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

export const isGenericDummyTemplate = (codeStr: string | null | undefined): boolean => {
  if (!codeStr || !codeStr.trim()) return true;
  return (
    (/\bint\s+solve\s*\(\s*\)/.test(codeStr) ||
      /\bfunction\s+solve\s*\(\s*\)/.test(codeStr) ||
      /\bvar\s+solve\s*=\s*function/.test(codeStr)) &&
    (codeStr.includes('Write your solution here') || codeStr.includes('return 0;'))
  );
};

const LEGACY_SIGNATURES = [
  { pattern: /\btwoSum\b/, matchKey: 'two-sum', altKey: 'two sum' },
  { pattern: /\baddTwoNumbers\b/, matchKey: 'add-two-numbers', altKey: 'add two numbers' },
  { pattern: /\bListNode\b/, matchKey: 'listnode', altKey: 'linked list' },
  { pattern: /\blengthOfLongestSubstring\b/, matchKey: 'longest-substring', altKey: 'longest substring' },
  { pattern: /\bfindMedianSortedArrays\b/, matchKey: 'median-of-two-sorted-arrays', altKey: 'median of two sorted' },
];

export const isLegacyHardcodedTemplate = (
  codeStr: string | null | undefined,
  prob?: ProblemDto | null,
  lang?: string
): boolean => {
  if (!codeStr || !codeStr.trim() || !prob) return false;

  const templates = prob.starterTemplates || {};
  const probContextText = `${(prob.slug || '').toLowerCase()} ${(prob.title || '').toLowerCase()} ${(prob.description || '').toLowerCase()} ${JSON.stringify(templates).toLowerCase()}`;

  for (const sig of LEGACY_SIGNATURES) {
    if (sig.pattern.test(codeStr) && !probContextText.includes(sig.matchKey) && !probContextText.includes(sig.altKey)) {
      return true;
    }
  }

  if (
    (/\bint\s+solve\s*\(\s*\)/.test(codeStr) || /\bfunction\s+solve\s*\(\s*\)/.test(codeStr)) &&
    (codeStr.includes('Write your solution here') || codeStr.includes('return 0;'))
  ) {
    const refTmpl = templates['Java'] || templates['JavaScript'] || templates['TypeScript'] || templates['Python3'] || '';
    if (refTmpl && !/\b(solve|function)\s*\(\s*\)/.test(refTmpl)) return true;
  }

  const targetLang = lang || 'Java';
  const expectedTmpl = templates[targetLang];
  if (!expectedTmpl) return false;

  if (targetLang === 'Java' || targetLang === 'C++') {
    const cleanBody = codeStr
      .replace(/#include\s*<[^>]+>/g, '')
      .replace(/using\s+namespace\s+\w+\s*;/g, '')
      .replace(/class\s+\w+[\s\S]*?\{/, '')
      .replace(/(?:public:|private:|protected:)/g, '')
      .replace(/(?:public\s+|private\s+|protected\s+)?(?:static\s+)?[\w<>[\],\s]+\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*\{/, '')
      .replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, '')
      .replace(/return0;|returnfalse;|returntrue;|returnnull;|return"";|return\{\};|return\[\];|return;/g, '')
      .replace(/\}|;/g, '');

    if (cleanBody.length === 0) {
      const exp = expectedTmpl.match(/(?:public\s+)?(?:static\s+)?[\w<>[\]]+\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
      const cur = codeStr.match(/(?:public\s+)?(?:static\s+)?[\w<>[\]]+\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
      if (exp && cur) {
        const expParams = exp[2].trim().split(/\s*,\s*/).filter(Boolean);
        const curParams = cur[2].trim().split(/\s*,\s*/).filter(Boolean);
        if (expParams.length !== curParams.length || exp[1] !== cur[1]) return true;
      }
    }
  } else if (targetLang === 'Python3') {
    const cleanPy = codeStr
      .replace(/class\s+\w+.*?:/g, '')
      .replace(/def\s+[a-zA-Z0-9_]+\s*\([^)]*\)\s*(?:->[^:]+)?:/g, '')
      .replace(/#.*/g, '')
      .replace(/\s+/g, '')
      .replace(/pass|return0|returnNone|returnFalse|returnTrue|return\[\]|return\{\}|return""|return''/g, '');

    if (cleanPy.length === 0) {
      const exp = expectedTmpl.match(/def\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
      const cur = codeStr.match(/def\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
      if (exp && cur) {
        const expParams = exp[2].replace(/\bself\s*,?\s*/, '').trim().split(/\s*,\s*/).filter(Boolean);
        const curParams = cur[2].replace(/\bself\s*,?\s*/, '').trim().split(/\s*,\s*/).filter(Boolean);
        if (expParams.length !== curParams.length || exp[1] !== cur[1]) return true;
      }
    }
  }

  return false;
};

const TS_TYPE_MAP: Record<string, string> = {
  int: 'number',
  long: 'number',
  double: 'number',
  float: 'number',
  boolean: 'boolean',
  void: 'void',
  String: 'string',
  char: 'string',
  'int[]': 'number[]',
  'int[][]': 'number[][]',
  'long[]': 'number[]',
  'String[]': 'string[]',
  'char[]': 'string[]',
  'List<Integer>': 'number[]',
  'List<String>': 'string[]',
  ListNode: 'ListNode | null',
  TreeNode: 'TreeNode | null',
};

const defaultReturnForJavaType = (retType: string): string => {
  if (retType === 'void') return 'return;';
  if (retType === 'boolean') return 'return false;';
  if (retType.includes('[]') || retType.includes('List')) return 'return [];';
  if (retType === 'String' || retType === 'ListNode' || retType === 'TreeNode') return 'return null;';
  return 'return 0;';
};

export const synthesizeClassTemplateFromJava = (
  javaCode: string,
  targetLang: string,
  ctorComment: string = '// TODO: Initialize data structures'
): string => {
  const norm = targetLang.toLowerCase();
  if (norm !== 'typescript' && norm !== 'ts' && norm !== 'javascript' && norm !== 'js') return '';
  const classMatch = javaCode.match(/public\s+class\s+([a-zA-Z0-9_]+)/) || javaCode.match(/class\s+([a-zA-Z0-9_]+)/);
  if (!classMatch) return '';

  const clsName = classMatch[1];
  const isTs = norm === 'typescript' || norm === 'ts';
  const methodRegex = /public\s+(?:static\s+)?([\w<>[\]]+)\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/g;
  const methods: string[] = [];
  let m: RegExpExecArray | null;

  while ((m = methodRegex.exec(javaCode)) !== null) {
    const [, retType, mName, rawParams] = m;
    if (mName === clsName) continue;
    const params = rawParams?.trim()
      ? rawParams
          .split(',')
          .map((p) => {
            const parts = p.trim().split(/\s+/);
            const pName = parts[parts.length - 1] || '';
            return isTs ? `${pName}: ${TS_TYPE_MAP[parts[0]] || 'any'}` : pName;
          })
          .filter(Boolean)
          .join(', ')
      : '';
    const tsRet = isTs ? `: ${TS_TYPE_MAP[retType] || 'any'}` : '';
    methods.push(`    ${mName}(${params})${tsRet} {\n        // TODO: Implement ${mName}\n        ${defaultReturnForJavaType(retType)}\n    }`);
  }

  return methods.length > 0
    ? `class ${clsName} {\n    constructor() {\n        ${ctorComment}\n    }\n\n${methods.join('\n\n')}\n}`
    : '';
};

const getSystemsFallback = (title: string, isTs: boolean): string | null => {
  const t = <S extends string>(ann: S) => (isTs ? ann : '');

  if (title.includes('token bucket') || title.includes('rate limiter')) {
    const fields = isTs ? `    capacity: number;\n    refillRatePerSec: number;\n    tokens: number;\n    lastRefillTimestamp: number;\n\n` : '';
    return `class TraverserRateLimiter {\n${fields}    constructor(capacity${t(': number')}, refillRatePerSec${t(': number')}) {\n        this.capacity = capacity;\n        this.refillRatePerSec = refillRatePerSec;\n        this.tokens = capacity;\n        this.lastRefillTimestamp = Date.now();\n    }\n\n    tryAcquire(tokens${t(': number')})${t(': boolean')} {\n        // TODO: Refill tokens based on elapsed time and attempt acquisition\n        return false;\n    }\n\n    acquire(tokens${t(': number')})${t(': void')} {\n        // TODO: Implement acquire with condition waiting\n    }\n}`;
  }
  if (title.includes('bounded') && (title.includes('queue') || title.includes('pipeline'))) {
    const fields = isTs ? `    capacity: number;\n    queue: T[];\n\n` : '';
    return `class BoundedStageQueue${t('<T = any>')} {\n${fields}    constructor(capacity${t(': number')}) {\n        this.capacity = capacity;\n        this.queue = [];\n    }\n\n    put(item${t(': T')})${t(': void')} {\n        // TODO: Enqueue item, wait/block if capacity full\n    }\n\n    take()${t(': T | null')} {\n        // TODO: Dequeue item, wait/block if empty\n        return null;\n    }\n\n    offer(item${t(': T')}, timeoutMs${t(': number')})${t(': boolean')} {\n        // TODO: Attempt enqueue with timeout\n        return false;\n    }\n\n    poll(timeoutMs${t(': number')})${t(': T | null')} {\n        // TODO: Attempt dequeue with timeout\n        return null;\n    }\n\n    size()${t(': number')} {\n        return this.queue.length;\n    }\n}`;
  }
  if (title.includes('lru') || title.includes('cache')) {
    const fields = isTs ? `    capacity: number;\n    cache: Map<K, V>;\n\n` : '';
    return `class ConcurrentGraphRecordLRUCache${t('<K = any, V = any>')} {\n${fields}    constructor(capacity${t(': number')}) {\n        this.capacity = capacity;\n        this.cache = new Map();\n    }\n\n    get(key${t(': K')})${t(': V | null')} {\n        // TODO: Retrieve value and mark as most recently used\n        return null;\n    }\n\n    put(key${t(': K')}, value${t(': V')})${t(': void')} {\n        // TODO: Insert/update value and evict LRU entry if exceeding capacity\n    }\n\n    remove(key${t(': K')})${t(': boolean')} {\n        // TODO: Remove entry\n        return false;\n    }\n\n    size()${t(': number')} {\n        return this.cache.size;\n    }\n}`;
  }
  if (title.includes('work-stealing') || title.includes('deque')) {
    const fields = isTs ? `    tasks: T[];\n\n` : '';
    const ctorArg = isTs ? 'capacity?: number' : '';
    return `class LockFreeWorkStealingDeque${t('<T = any>')} {\n${fields}    constructor(${ctorArg}) {\n        this.tasks = [];\n    }\n\n    pushBottom(task${t(': T')})${t(': void')} {\n        // TODO: Owner thread pushes task to bottom\n    }\n\n    popBottom()${t(': T | null')} {\n        // TODO: Owner thread pops task from bottom\n        return null;\n    }\n\n    stealTop()${t(': T | null')} {\n        // TODO: Thief thread steals task from top\n        return null;\n    }\n}`;
  }
  if (title.includes('runqueue') || title.includes('scheduler') || title.includes('priority')) {
    const taskFields = isTs ? `    taskId: number;\n    priority: number;\n\n` : '';
    const pqFields = isTs ? `    capacity: number;\n\n` : '';
    return `class Task {\n${taskFields}    constructor(taskId${t(': number')}, priority${t(': number')}) {\n        this.taskId = taskId;\n        this.priority = priority;\n    }\n}\n\nclass ConcurrentPriorityQueue {\n${pqFields}    constructor(capacity${t('?: number')}) {\n        this.capacity = capacity || 1000;\n    }\n\n    insert(taskId${t(': number')}, priority${t(': number')})${t(': void')} {\n        // TODO: Insert task ordered by priority\n    }\n\n    extractMin()${t(': number')} {\n        // TODO: Extract highest priority task\n        return 0;\n    }\n\n    size()${t(': number')} {\n        return 0;\n    }\n}`;
  }
  if (title.includes('atomic') || title.includes('counter')) {
    const fields = isTs ? `    value: number;\n\n` : '';
    return `class AtomicCounter {\n${fields}    constructor(initialValue${t(': number')} = 0) {\n        this.value = initialValue;\n    }\n\n    increment()${t(': void')} {\n        this.value++;\n    }\n\n    decrement()${t(': void')} {\n        this.value--;\n    }\n\n    get()${t(': number')} {\n        return this.value;\n    }\n}`;
  }
  if (title.includes('bounded') || title.includes('blocking')) {
    const fields = isTs ? `    capacity: number;\n\n` : '';
    return `class BoundedBlockingQueue${t('<T = any>')} {\n${fields}    constructor(capacity${t(': number')}) {\n        this.capacity = capacity;\n    }\n\n    enqueue(item${t(': T')})${t(': void')} {\n        // TODO: Enqueue item thread-safely\n    }\n\n    dequeue()${t(': T | null')} {\n        // TODO: Dequeue item thread-safely\n        return null;\n    }\n\n    size()${t(': number')} {\n        return 0;\n    }\n}`;
  }
  return null;
};

const getDatabaseJsFallback = (title: string, slug: string): string | null => {
  if (title.includes('index-free') || title.includes('adjacency') || slug.includes('ifa')) {
    return `class NodeRecord {\n    constructor(nodeId) {\n        this.nodeId = nodeId;\n        this.firstOutEdgeOffset = -1;\n        this.firstInEdgeOffset = -1;\n    }\n}\n\nclass EdgeRecord {\n    constructor(edgeId, src, dst) {\n        this.edgeId = edgeId;\n        this.sourceNodeId = src;\n        this.targetNodeId = dst;\n        this.nextOutEdgeOffset = -1;\n        this.prevOutEdgeOffset = -1;\n        this.nextInEdgeOffset = -1;\n        this.prevInEdgeOffset = -1;\n    }\n}\n\nclass IndexFreeAdjacencyStore {\n    constructor() {\n        // TODO: Declare physical storage buffers and offset tracking\n    }\n\n    allocateNode(nodeId) {\n        // TODO: Implement node allocation\n        return false;\n    }\n\n    allocateEdge(edgeId, srcNodeId, dstNodeId) {\n        // TODO: Implement edge allocation and pointer wiring\n        return false;\n    }\n\n    traverseOutgoing(nodeId) {\n        // TODO: Traverse outgoing edges via direct pointer dereferencing\n        return [];\n    }\n\n    deleteEdge(edgeId) {\n        // TODO: Splice edge out of doubly-linked adjacency chains\n        return false;\n    }\n}`;
  }
  if (title.includes('strict two-phase') || title.includes('ss2pl') || title.includes('concurrency manager')) {
    return `const LockMode = {\n    SHARED: 'SHARED',\n    EXCLUSIVE: 'EXCLUSIVE'\n};\n\nclass SS2PLConcurrencyManager {\n    constructor() {\n        // TODO: Define lock table, transaction state tables, and wait-for graph structures\n    }\n\n    beginTx() {\n        // TODO: Allocate monotonically increasing tx_id\n        return 0;\n    }\n\n    acquireLock(txId, resourceId, mode) {\n        // TODO: Check compatibility, manage upgrade, detect deadlocks in wait-for graph\n        return false;\n    }\n\n    commitTx(txId) {\n        // TODO: Release all held locks at EOT and wake eligible waiting transactions\n    }\n\n    abortTx(txId) {\n        // TODO: Abort transaction, release all locks, prune wait-for graph\n    }\n}`;
  }
  if (title.includes('write-ahead logging') || title.includes('wal') || title.includes('aries')) {
    if (title.includes('append-only') || title.includes('walrecovery')) {
      return `class WALRecovery {\n    constructor() {\n        this.nextLsn = 0;\n        this.checkpointLsn = 0;\n        // TODO: In-memory log representation\n    }\n\n    appendLog(record) {\n        // TODO: assign LSN, append to log, optionally flush\n    }\n\n    checkpoint() {\n        // TODO: record checkpoint LSN and possibly truncate log\n    }\n\n    crashAndRecover() {\n        // TODO: simulate crash and run ARIES analysis, redo, undo\n    }\n\n    execute() {\n        // TODO: driver that performs updates, crashes, recovers, and verifies state\n        return false;\n    }\n}`;
    }
    return `const RecordType = {\n    BEGIN: 'BEGIN',\n    UPDATE: 'UPDATE',\n    COMMIT: 'COMMIT',\n    ABORT: 'ABORT',\n    CLR: 'CLR',\n    CHECKPOINT: 'CHECKPOINT'\n};\n\nclass LogRecord {\n    constructor(lsn, prevLsn, txId, type, pageId = null, beforeImg = null, afterImg = null, undoNextLsn = -1) {\n        this.lsn = lsn;\n        this.prevLsn = prevLsn;\n        this.txId = txId;\n        this.type = type;\n        this.pageId = pageId;\n        this.beforeImage = beforeImg;\n        this.afterImage = afterImg;\n        this.undoNextLsn = undoNextLsn;\n    }\n}\n\nclass AriesRecoveryEngine {\n    constructor() {\n        // TODO: Declare WAL log buffer, Dirty Page Table (DPT), Transaction Table (TT), and Page Store\n    }\n\n    appendLogRecord(txId, type, pageId, beforeImg, afterImg) {\n        // TODO: Append record with monotonically increasing LSN and update TT\n        return -1;\n    }\n\n    flushLog(upToLsn) {\n        // TODO: Persist log records up to specified LSN\n    }\n\n    writePage(pageId, content, pageLsn) {\n        // TODO: Enforce WAL invariant: pageLsn <= flushedLsn before persisting page\n    }\n\n    recover() {\n        // TODO: Execute 3-phase ARIES recovery: Analysis, Redo (Repeating History), Undo (with CLRs)\n    }\n}`;
  }
  if (title.includes('b+ tree') || title.includes('bplus') || title.includes('index storage')) {
    return `class Entry {\n    constructor(key, value) {\n        this.key = key;\n        this.value = value;\n    }\n}\n\nclass BPlusTreeEngine {\n    constructor(order = 4) {\n        this.order = order;\n        // TODO: Initialize root leaf page\n    }\n\n    insert(key, value) {\n        // TODO: Implement insert with page split propagation\n        return false;\n    }\n\n    search(key) {\n        // TODO: Implement O(log N) point search\n        return null;\n    }\n\n    rangeScan(startKey, endKey) {\n        // TODO: Find starting leaf via binary search, then follow leaf pointers\n        return [];\n    }\n}`;
  }
  if (title.includes('buffer pool') || title.includes('clock eviction')) {
    return `class BufferPool {\n    constructor(capacity) {\n        this.capacity = capacity;\n        // TODO: initialize frame table, clock hand, and simulated disk store\n    }\n\n    fetchPage(pageId) {\n        // TODO: locate page in pool or load from disk, apply CLOCK eviction if needed\n        return null;\n    }\n\n    unpinPage(pageId, isDirty) {\n        // TODO: decrement pin count and set dirty flag if applicable\n    }\n\n    execute() {\n        // TODO: driver that validates invariants under load\n        return false;\n    }\n}`;
  }
  return null;
};

const findTemplateKey = (templates: Record<string, string>, targetLang: string): string | undefined => {
  const norm = targetLang.toLowerCase();
  const exact = Object.keys(templates).find((k) => k.toLowerCase() === norm);
  if (exact) return exact;
  if (norm === 'javascript' || norm === 'js') {
    return Object.keys(templates).find((k) => k.toLowerCase() === 'javascript' || k.toLowerCase() === 'js');
  }
  if (norm === 'typescript' || norm === 'ts') {
    return Object.keys(templates).find((k) => k.toLowerCase() === 'typescript' || k.toLowerCase() === 'ts');
  }
  return undefined;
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
  const isPython = language.toLowerCase().startsWith('python');

  if (isPython) {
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

export const getTrackStarterTemplate = (
  track: 'SYSTEMS' | 'DATABASE' | 'SYS_DESIGN' | 'SDK',
  item: { title?: string; slug?: string; starterTemplates?: Record<string, string> } | null,
  targetLang: string
): string => {
  if (!item) return '';
  const templates = item.starterTemplates || {};
  const norm = targetLang.toLowerCase();
  const foundKey = findTemplateKey(templates, targetLang);
  const current = foundKey ? templates[foundKey] : undefined;

  if (current && current.trim() && !isGenericDummyTemplate(current)) {
    return formatStarterTemplate(current, targetLang);
  }

  if (track === 'SDK') {
    const rawModule = templates['TypeScript'] || templates['JavaScript'] || current || '';
    return rawModule ? formatStarterTemplate(rawModule, targetLang) : '';
  }

  const title = (item.title || '').toLowerCase();
  const slug = (item.slug || '').toLowerCase();
  const isTs = norm === 'typescript' || norm === 'ts';
  const isJs = norm === 'javascript' || norm === 'js';

  if (track === 'SYSTEMS' && (isTs || isJs)) {
    const preset = getSystemsFallback(title, isTs);
    if (preset) return formatStarterTemplate(preset, targetLang);
  }
  if (track === 'DATABASE' && isJs) {
    const preset = getDatabaseJsFallback(title, slug);
    if (preset) return formatStarterTemplate(preset, targetLang);
  }

  const javaCode = templates['Java'] || templates['java'];
  if (javaCode && (isTs || isJs)) {
    const synth = synthesizeClassTemplateFromJava(
      javaCode,
      targetLang,
      track === 'SYSTEMS' ? '// TODO: Initialize concurrency structures' : '// TODO: Initialize data structures'
    );
    if (synth) return formatStarterTemplate(synth, targetLang);
  }

  if (track === 'SYS_DESIGN') {
    const rawFallback = templates['Java'] || templates['Python3'] || '// Write your low-level design implementation here';
    return formatStarterTemplate(rawFallback, targetLang);
  }
  return current ? formatStarterTemplate(current, targetLang) : '';
};

export const getAlgoStarterTemplate = (prob: ProblemDto | null, targetLang: string): string => {
  if (!prob) return LEETCODE_LANGUAGES[targetLang as keyof typeof LEETCODE_LANGUAGES] || '';
  const templates = prob.starterTemplates || {};
  const matchedKey = findTemplateKey(templates, targetLang);
  const current = (matchedKey ? templates[matchedKey] : undefined) ?? templates[targetLang];
  if (current && current.trim() && !isGenericDummyTemplate(current)) {
    return formatStarterTemplate(current, targetLang);
  }

  const javaCode = templates['Java'] || templates['java'];
  if (javaCode) {
    const javaMatch = javaCode.match(/public\s+(?:static\s+)?([\w<>[\]]+)\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
    if (javaMatch) {
      const retType = javaMatch[1].trim();
      const methodName = javaMatch[2].trim();
      const paramsList = javaMatch[3].trim()
        ? javaMatch[3].trim().split(',').map((p) => p.trim().split(/\s+/)).filter((parts) => parts.length >= 2).map((parts) => ({ type: parts[0], name: parts[1] }))
        : [];

      if (targetLang === 'Python3') {
        const pyTypeMap: Record<string, string> = {
          int: 'int', long: 'int', double: 'float', float: 'float', boolean: 'bool', void: 'None', String: 'str', char: 'str',
          'int[]': 'List[int]', 'long[]': 'List[int]', 'int[][]': 'List[List[int]]', 'String[]': 'List[str]', 'char[]': 'List[str]',
          'List<Integer>': 'List[int]', 'List<List<Integer>>': 'List[List[int]]', 'List<String>': 'List[str]',
          ListNode: 'Optional[ListNode]', TreeNode: 'Optional[TreeNode]',
        };
        const pyRet = pyTypeMap[retType] || 'Any';
        const pyParams = ['self', ...paramsList.map((p) => `${p.name}: ${pyTypeMap[p.type] || 'Any'}`)].join(', ');
        const defRet = pyRet === 'None' ? 'pass' : pyRet === 'bool' ? 'return False' : pyRet === 'str' ? 'return ""' : pyRet.startsWith('List[') ? 'return []' : pyRet === 'float' ? 'return 0.0' : 'return 0';
        return `class Solution:\n    def ${methodName}(${pyParams}) -> ${pyRet}:\n        # Write your solution here\n        ${defRet}`;
      }

      if (targetLang === 'C++') {
        const cppRetMap: Record<string, string> = {
          int: 'int', long: 'long long', double: 'double', float: 'float', boolean: 'bool', void: 'void', String: 'string', char: 'char',
          'int[]': 'vector<int>', 'long[]': 'vector<long long>', 'int[][]': 'vector<vector<int>>', 'String[]': 'vector<string>', 'char[]': 'vector<char>',
          'List<Integer>': 'vector<int>', 'List<List<Integer>>': 'vector<vector<int>>', 'List<String>': 'vector<string>', ListNode: 'ListNode*', TreeNode: 'TreeNode*',
        };
        const cppRet = cppRetMap[retType] || retType;
        const cppParams = paramsList.map((p) => `${(cppRetMap[p.type] || p.type) + (p.type.includes('[]') || p.type.includes('List') ? '&' : '')} ${p.name}`).join(', ');
        const defRet = ['int', 'long long', 'double', 'float'].includes(cppRet) ? 'return 0;' : cppRet === 'bool' ? 'return false;' : cppRet === 'string' ? 'return "";' : cppRet.includes('vector') ? 'return {};' : cppRet.includes('*') ? 'return nullptr;' : 'return;';
        return `#include <vector>\n#include <string>\n#include <unordered_map>\n#include <algorithm>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    ${cppRet} ${methodName}(${cppParams}) {\n        // Write your solution here\n        ${defRet}\n    }\n};`;
      }

      if (targetLang === 'TypeScript') {
        const tsRet = TS_TYPE_MAP[retType] || 'any';
        const tsParams = paramsList.map((p) => `${p.name}: ${TS_TYPE_MAP[p.type] || 'any'}`).join(', ');
        const defRet = tsRet === 'number' ? 'return 0;' : tsRet === 'boolean' ? 'return false;' : tsRet === 'string' ? 'return "";' : tsRet.includes('[]') ? 'return [];' : tsRet.includes('null') ? 'return null;' : 'return;';
        return `function ${methodName}(${tsParams}): ${tsRet} {\n    // Write your solution here\n    ${defRet}\n};`;
      }

      if (targetLang === 'JavaScript') {
        const jsRet = TS_TYPE_MAP[retType] || 'any';
        const defRet = jsRet === 'boolean' ? 'return false;' : jsRet === 'string' ? 'return "";' : jsRet.includes('[]') ? 'return [];' : jsRet === 'void' ? 'return;' : 'return 0;';
        const docParams = paramsList.map((p) => ` * @param {${TS_TYPE_MAP[p.type] || 'any'}} ${p.name}`).join('\n');
        const doc = `/**\n${docParams ? docParams + '\n' : ''} * @return {${jsRet}}\n */`;
        return `${doc}\nvar ${methodName} = function(${paramsList.map((p) => p.name).join(', ')}) {\n    // Write your solution here\n    ${defRet}\n};`;
      }
    }
  }

  const jsCode = templates['JavaScript'];
  if (jsCode && targetLang === 'TypeScript') {
    const jsMatch =
      jsCode.match(/(?:var|function|let|const)\s+([a-zA-Z0-9_]+)\s*=\s*(?:function)?\s*\(([^)]*)\)/) ||
      jsCode.match(/function\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)/);
    if (jsMatch) {
      const tsParams = jsMatch[2].trim() ? jsMatch[2].trim().split(',').map((p) => `${p.trim()}: any`).join(', ') : '';
      return `function ${jsMatch[1].trim()}(${tsParams}): any {\n    // Write your solution here\n    return 0;\n};`;
    }
  }

  return LEETCODE_LANGUAGES[targetLang as keyof typeof LEETCODE_LANGUAGES] || '';
};
