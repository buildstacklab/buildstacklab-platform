import assert from 'node:assert/strict';
import type { TeachingBoardElementDto, TeachingBoardLessonDto } from '../services/apiTypes';
import {
  compileLessonChoreography,
  resolveZoneLayout,
  sampleChoreographyAtTime,
} from './whiteboardChoreography';

{
  // 1. Overlapping notes & visuals inside a zone are automatically separated without clipping
  const overlapping: TeachingBoardElementDto[] = [
    { id: 'h1', type: 'heading', text: 'Two Pointer Sweep' },
    { id: 'arr1', type: 'worked_array', text: 'nums', items: ['2', '7', '11', '15'], x: 56, y: 90, width: 420, height: 140 },
    { id: 'tbl1', type: 'table', text: 'Trace', items: ['Step | Sum', '1 | 17', '2 | 13', '3 | 9'], x: 56, y: 120, width: 380, height: 150 },
    { id: 'n1', type: 'handwrite', text: 'try (0, 3): 2 + 15 = 17 > 9', x: 556, y: 106, width: 320 },
    { id: 'n2', type: 'handwrite', text: 'too big so move right pointer left', x: 556, y: 112, width: 320 },
    { id: 'n3', type: 'handwrite', text: '2 + 7 = 9 FOUND!', x: 556, y: 118, width: 320 },
    { id: 'c1', type: 'pen_circle', targetId: 'n3', targetToken: 'FOUND!' },
  ];

  const laidOut = resolveZoneLayout(overlapping);
  const arr = laidOut.find((e) => e.id === 'arr1')!;
  const tbl = laidOut.find((e) => e.id === 'tbl1')!;
  assert.ok((tbl.y ?? 0) >= (arr.y ?? 0) + (arr.height ?? 0), 'left table must be pushed cleanly below worked_array');

  const n1 = laidOut.find((e) => e.id === 'n1')!;
  const n2 = laidOut.find((e) => e.id === 'n2')!;
  const n3 = laidOut.find((e) => e.id === 'n3')!;
  assert.ok((n2.y ?? 0) >= (n1.y ?? 0) + (n1.height ?? 0), 'note 2 must not overlap note 1');
  assert.ok((n3.y ?? 0) >= (n2.y ?? 0) + (n2.height ?? 0), 'note 3 must not overlap note 2');

  // 2. 5-step lesson compiles into 80+ granular micro-actions across continuous zones
  const makeStep = (n: number) => ({
    stepNumber: n,
    heading: `Beat ${n}: Step Intuition`,
    narration: 'Look at the array cells then trace each candidate carefully to spot the match and verify complexity.',
    durationSec: 25,
    takeaway: 'Eliminate impossible pairs in one pass.',
    elements: [
      { id: `h${n}`, type: 'heading', text: `Beat ${n}` },
      { id: `arr${n}`, type: 'worked_array', text: 'nums', items: ['2', '7', '11', '15'], activeIndices: [0, 3], triggerWord: 'array' },
      { id: `l1_${n}`, type: 'handwrite', text: 'try pair (0, 3) sum 17', triggerWord: 'trace' },
      { id: `l2_${n}`, type: 'handwrite', text: 'too big -> slide R left', triggerWord: 'candidate' },
      { id: `l3_${n}`, type: 'handwrite', text: 'match 2 + 7 = 9!', triggerWord: 'match' },
      { id: `c_${n}`, type: 'pen_circle', targetId: `l3_${n}`, targetToken: '9!', triggerWord: 'verify' },
      { id: `code_${n}`, type: 'code_spotlight', text: 'while (l < r) {\n  if (sum == target) return [l, r];\n}', activeIndices: [1], triggerWord: 'complexity' },
    ],
  });

  const lesson: TeachingBoardLessonDto = {
    title: 'Two Sum Walkthrough',
    steps: [1, 2, 3, 4, 5].map(makeStep),
  };

  const compiled = compileLessonChoreography(lesson);
  assert.equal(compiled.steps.length, 5);
  assert.ok(
    compiled.allActions.length >= 25 && compiled.allActions.length <= 60,
    `expected calm 25-60 milestone actions across 5 steps, got ${compiled.allActions.length}`
  );
  assert.equal(compiled.totalDurationMs, 5 * 25000);

  for (let i = 1; i < compiled.allActions.length; i++) {
    assert.ok(compiled.allActions[i].globalStartMs >= compiled.allActions[i - 1].globalStartMs);
  }

  // 3. Binary search sampler resolves step index, progress, and active micro-action accurately
  const sStart = sampleChoreographyAtTime(compiled, 0);
  assert.equal(sStart.stepIndex, 0);
  assert.ok(sStart.activeAction !== null);

  const sMid = sampleChoreographyAtTime(compiled, 62500); // middle of step 3 (index 2)
  assert.equal(sMid.stepIndex, 2);
  assert.ok(Math.abs(sMid.stepProgress - 0.5) < 0.05, `expected ~0.5 progress, got ${sMid.stepProgress}`);
  assert.ok(sMid.activeAction && sMid.activeAction.stepIndex === 2);

  const sEnd = sampleChoreographyAtTime(compiled, compiled.totalDurationMs);
  assert.equal(sEnd.stepIndex, 4);
  assert.equal(sEnd.stepProgress, 1);

  // 4. Semantic zone="bottom_code" preserves full-width span below left & right columns
  const zoneResolved = resolveZoneLayout([
    { id: 'v1', type: 'worked_array', zone: 'left_visual', items: ['1', '2', '3'] },
    { id: 'r1', type: 'handwrite', zone: 'right_notes', text: 'check sum -> move right' },
    { id: 'b1', type: 'code_spotlight', zone: 'bottom_code', text: 'while (l < r) l++;' },
  ]);
  const v1 = zoneResolved.find((e) => e.id === 'v1')!;
  const b1 = zoneResolved.find((e) => e.id === 'b1')!;
  assert.ok((b1.width ?? 0) >= 800, `bottom_code should span full width, got ${b1.width}`);
  assert.ok((b1.y ?? 0) >= (v1.y ?? 0) + (v1.height ?? 0), 'bottom_code must sit cleanly below left_visual');
  assert.ok((b1.y ?? 0) + (b1.height ?? 0) <= 536, 'elements must stay above bottom takeaway safe margin');

  // 5. pointer_move anchors dynamically beneath measured worked_array cells even if positioned lower
  const ptrResolved = resolveZoneLayout([
    { id: 'arr_shift', type: 'worked_array', zone: 'left_visual', y: 140, items: ['2', '7', '11', '15'] },
    { id: 'ptr_r', type: 'pointer_move', targetId: 'arr_shift', layers: ['3', '1'], text: 'R' },
  ]);
  const arrShift = ptrResolved.find((e) => e.id === 'arr_shift')!;
  const ptrR = ptrResolved.find((e) => e.id === 'ptr_r')!;
  assert.ok((ptrR.x2 ?? 999) < (ptrR.x ?? 0), 'anchored pointer_move R (3 -> 1) should move leftward');
  assert.ok((ptrR.y ?? 0) > (arrShift.y ?? 0) + 95, `pointer y (${ptrR.y}) should anchor directly below shifted worked_array cells`);

  // 6. Zero-dimension Java DTOs and tall stacked notes never clamp backwards or overlap at SAFE_BOTTOM_Y
  const denseNotes = resolveZoneLayout([
    { id: 'top_tbl', type: 'table', zone: 'right_notes', x: 0, y: 0, width: 0, height: 0, text: 'BFS', items: ['Step | Queue', '1 | (0,0)', '2 | (0,1)'] },
    {
      id: 'long_hw',
      type: 'handwrite',
      zone: 'right_notes',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      text: 'while queue: r,c = queue.pop(0) for dr,dc in [(1,0),(-1,0),(0,1),(0,-1)]: nr,nc = r+dr,c+dc if 0<=nr<m and 0<=nc<n and maze[nr][nc]==0: maze[nr][nc] = 1 queue.append((nr,nc))',
    },
    {
      id: 'exit_hw',
      type: 'handwrite',
      zone: 'right_notes',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      text: 'if nr==0 or nr==m-1 or nc==0 or nc==n-1 and (nr,nc)!=(sr,sc): return steps',
    },
    { id: 'comp_hw', type: 'handwrite', zone: 'right_notes', x: 0, y: 0, width: 0, height: 0, text: 'Complexity: O(m*n) time, O(m*n) space' },
  ]);
  const longHw = denseNotes.find((e) => e.id === 'long_hw')!;
  const exitHw = denseNotes.find((e) => e.id === 'exit_hw')!;
  const compHw = denseNotes.find((e) => e.id === 'comp_hw')!;
  assert.ok((longHw.width ?? 0) >= 480, `Java 0-width note must use full column width, got ${longHw.width}`);
  assert.ok((exitHw.y ?? 0) >= (longHw.y ?? 0) + (longHw.height ?? 0), 'exit note must stay below long note without backward clamp');
  assert.ok((compHw.y ?? 0) >= (exitHw.y ?? 0) + (exitHw.height ?? 0), 'complexity note must stay below exit note without stacking');

  // 7. Complex 6+ node diagrams expand onto the full-width ~1020px stage unless confined to left_visual
  const wideStage = resolveZoneLayout([
    { id: 'h_wide', type: 'heading', text: 'System Topology' },
    {
      id: 'dgm_wide',
      type: 'diagram',
      text: 'End-to-End Request Flow',
      items: ['a|User|actor', 'b|CDN|cloud', 'c|API|box', 'd|Auth|diamond', 'e|Queue|queue', 'f|DB|cylinder'],
      layers: ['a->b', 'b->c', 'c->d', 'd->e', 'e->f'],
    },
  ]);
  const wideEl = wideStage.find((e) => e.id === 'dgm_wide')!;
  assert.ok((wideEl.width ?? 0) >= 950, `expected 6-node diagram to use full wide stage, got ${wideEl.width}`);

  // 8. bottom_code before right_notes in raw element order never pushes right_notes past SAFE_BOTTOM_Y onto takeaway bar
  const orderedCols = resolveZoneLayout([
    { id: 'h8', type: 'heading', text: 'ASM Summary' },
    { id: 'c8', type: 'code_spotlight', zone: 'bottom_code', x: 56, y: 380, width: 920, height: 110, text: 'scan()\ninventory()' },
    { id: 'n8a', type: 'handwrite', zone: 'right_notes', x: 556, y: 106, text: 'EASM scans public assets' },
    { id: 'n8b', type: 'handwrite', zone: 'right_notes', x: 556, y: 154, text: 'CAASM pulls internal APIs' },
  ]);
  const noteA = orderedCols.find((e) => e.id === 'n8a')!;
  const noteB = orderedCols.find((e) => e.id === 'n8b')!;
  const code8 = orderedCols.find((e) => e.id === 'c8')!;
  assert.ok((noteB.y ?? 0) + (noteB.height ?? 0) <= (code8.y ?? 0), 'right_notes must finish cleanly above bottom_code');
  assert.ok((code8.y ?? 0) + (code8.height ?? 0) <= 536, 'bottom_code must stay clear of takeaway footer');
  assert.ok((noteA.y ?? 0) < 200, 'right_notes must not be pushed down under bottom_code');
}
