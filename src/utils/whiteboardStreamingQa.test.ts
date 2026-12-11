import assert from 'node:assert/strict';
import {
  appendQaStreamEvent,
  createQaStreamSession,
  finalizeQaStepForSave,
  type LiveBoardElement,
} from './whiteboardStreamingQa';
import { compileLessonChoreography } from './whiteboardChoreography';

{
  // 1. Visual-first stream places visual on left, right notes cleanly on right, and pointer anchored
  let session = createQaStreamSession('Why is sliding window O(n)?');
  session = appendQaStreamEvent(session, {
    eventType: 'heading',
    beatIndex: 0,
    heading: 'Why Sliding Window Is O(n)',
    speak: 'Each index moves right at most once.',
    durationMs: 1800,
    words: [
      { word: 'Each', startMs: 0, endMs: 400 },
      { word: 'once.', startMs: 1200, endMs: 1700 },
    ],
  });

  session = appendQaStreamEvent(session, {
    eventType: 'beat',
    beatIndex: 1,
    speak: 'Watch the window scan this array.',
    durationMs: 2400,
    element: {
      id: 'q1',
      type: 'worked_array',
      text: 'nums',
      items: ['4', '1', '7', '2'],
      activeIndices: [0, 1],
      color: 'blue',
      triggerWord: 'array',
    },
  });

  session = appendQaStreamEvent(session, {
    eventType: 'beat',
    beatIndex: 2,
    speak: 'Right pointer never moves backwards.',
    durationMs: 2200,
    element: {
      id: 'q2',
      type: 'handwrite',
      text: 'R moves forward: at most N steps',
      color: 'slate',
    },
  });

  session = appendQaStreamEvent(session, {
    eventType: 'beat',
    beatIndex: 3,
    speak: 'So total pointer shifts stay bounded.',
    durationMs: 1600,
    element: {
      type: 'pointer_move',
      text: 'R',
      targetId: 'q1',
      layers: ['0', '2'],
      color: 'amber',
    },
  });

  session = appendQaStreamEvent(session, {
    eventType: 'done',
    beatIndex: 4,
    speak: 'Hence the overall runtime stays linear.',
    durationMs: 1500,
  });

  assert.equal(session.done, true);
  assert.equal(session.totalDurationMs, 9500);
  assert.equal(session.timings.length, 2);
  assert.equal(session.step.elements?.length, 4);

  const els = session.step.elements as LiveBoardElement[];
  const visual = els[1];
  const note = els[2];
  const pointer = els[3];

  assert.ok((visual.x ?? 0) < 100 && (note.x ?? 0) >= 540, 'Visual sits left and note sits right without overlap');
  assert.ok((visual._liveStartMs ?? -1) === 1800 && (visual._liveEndMs ?? 0) > 3500);
  assert.ok((note._liveStartMs ?? 0) === 4200, 'Beat windows stay strictly monotonic and immutable');
  assert.ok((pointer.x2 ?? 0) > (pointer.x ?? 0), 'pointer_move anchors dynamically onto streamed worked_array');

  // Choreography compiler preserves live Q&A coordinates and exact accumulated duration
  const compiled = compileLessonChoreography({ title: 'Live Q&A', steps: [session.step] });
  assert.equal(compiled.steps[0].durationMs, 9500);
  assert.equal(compiled.steps[0].step.elements?.[2].x, note.x);

  // Finalize strips runtime _live* fields cleanly for DB persistence / PDF export
  const cleaned = finalizeQaStepForSave(session.step);
  assert.equal((cleaned as Record<string, unknown>)._liveQaLayout, undefined);
  assert.equal((cleaned.elements?.[1] as Record<string, unknown> | undefined)?._liveStartMs, undefined);
}

{
  // 2. Note-first stream never overlaps if structured visual arrives later
  let s = createQaStreamSession('Explain stack invariant');
  s = appendQaStreamEvent(s, {
    eventType: 'beat',
    beatIndex: 0,
    speak: 'Think of monotonic stack keeping increasing values.',
    durationMs: 2000,
    element: { id: 'n0', type: 'handwrite', text: 'Invariant: stack stays sorted' },
  });
  s = appendQaStreamEvent(s, {
    eventType: 'beat',
    beatIndex: 1,
    speak: 'Look at the array trace below.',
    durationMs: 2200,
    element: { id: 'v1', type: 'worked_array', items: ['2', '5', '3'] },
  });

  const noteTop = s.step.elements![1];
  const visualBelow = s.step.elements![2];
  assert.ok(
    (visualBelow.y ?? 0) >= (noteTop.y ?? 0) + (noteTop.height ?? 0),
    `Visual (${visualBelow.y}) must sit cleanly below pre-drawn opening note (${noteTop.y} + ${noteTop.height})`
  );
}

{
  // 3. Dense note-only stream with Java 0-width hints spills cleanly across columns without overlap
  let qa = createQaStreamSession('How does BFS find the nearest exit?');
  const longBeats = [
    { id: 'q1', type: 'table', text: 'BFS State', items: ['Step | Queue', '0 | (sr,sc)', '1 | neighbors'], x: 0, y: 0, width: 0, height: 0 },
    {
      id: 'q2',
      type: 'handwrite',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      text: 'while queue: r,c = queue.pop(0) for dr,dc in [(1,0),(-1,0),(0,1),(0,-1)]: nr,nc = r+dr,c+dc if 0<=nr<m and 0<=nc<n and maze[nr][nc]==0: maze[nr][nc] = 1 queue.append((nr,nc))',
    },
    {
      id: 'q3',
      type: 'handwrite',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      text: 'if nr==0 or nr==m-1 or nc==0 or nc==n-1 and (nr,nc)!=(sr,sc): return steps',
    },
    {
      id: 'q4',
      type: 'handwrite',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      text: 'Complexity: O(m*n) time, O(m*n) space',
    },
  ];
  longBeats.forEach((el, idx) => {
    qa = appendQaStreamEvent(qa, {
      eventType: 'beat',
      beatIndex: idx,
      speak: `Beat ${idx + 1}.`,
      durationMs: 2000,
      element: el,
    });
  });

  const placed = (qa.step.elements || []).slice(1);
  assert.ok((placed[1].width ?? 0) >= 460, `Live note should use full column width, got ${placed[1].width}`);
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i];
      const b = placed[j];
      const xOverlap = (a.x ?? 0) < (b.x ?? 0) + (b.width ?? 0) && (a.x ?? 0) + (a.width ?? 0) > (b.x ?? 0);
      const yOverlap = (a.y ?? 0) < (b.y ?? 0) + (b.height ?? 0) && (a.y ?? 0) + (a.height ?? 0) > (b.y ?? 0);
      assert.ok(!(xOverlap && yOverlap), `Elements ${a.id} and ${b.id} must not overlap`);
    }
  }
}
