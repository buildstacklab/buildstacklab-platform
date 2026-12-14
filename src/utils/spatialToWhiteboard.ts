import type {
  SpatialArrayFrame,
  SpatialBalanceFrame,
  SpatialCardsFrame,
  SpatialCompositeFrame,
  SpatialGridFrame,
  SpatialMentalModelDto,
  SpatialStackFrame,
  SpatialStageDto,
  SpatialTimelineFrame,
  SpatialTreeGraphFrame,
  SpatialVisualFrame,
  TeachingBoardElementDto,
  TeachingBoardLessonDto,
  TeachingBoardStepDto,
} from '../services/apiTypes';
import { wrapCodeSnippetLines } from './sequentialStrokeHelper';
import { parseSvgToVectorOps } from './whiteboardVectorScene';

function toInkAscii(raw: string | undefined, maxLen = 58): string {
  if (!raw) return '';
  const clean = raw
    .replace(/\u2194|\u21d4/g, '<->')
    .replace(/\u2192|\u21d2|\u27f6/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2260/g, '!=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u00d7/g, '*')
    .replace(/\u2212/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  const budget = Math.max(12, maxLen - 3);
  const sliced = clean.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= budget * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;.-]+$/, '').trimEnd()}...`;
}

function isActiveState(state?: string): boolean {
  const s = (state || '').toLowerCase();
  return s === 'active' || s === 'start' || s === 'match' || s === 'goal';
}

function pickSpokenCue(narration: string, preferred: string[]): string {
  const lower = narration.toLowerCase();
  for (const cand of preferred) {
    const tokens = (cand || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    for (const tok of tokens) {
      if (lower.includes(tok)) return tok;
    }
  }
  const words = narration.split(/\s+/).map((w) => w.replace(/[^a-zA-Z0-9]/g, '')).filter((w) => w.length >= 4);
  return words[Math.min(2, Math.max(0, words.length - 1))] || '';
}

function extractFrameReasons(frame: SpatialVisualFrame | undefined): { text: string; blocked: boolean }[] {
  if (!frame) return [];
  const reasons: { text: string; blocked: boolean }[] = [];
  const push = (reason?: string, state?: string) => {
    if (!reason || !reason.trim()) return;
    reasons.push({ text: toInkAscii(reason, 42), blocked: (state || '').toLowerCase() === 'blocked' });
  };

  if (frame.kind === 'ARRAY') {
    frame.cells.forEach((c) => push(c.reason, c.state));
  } else if (frame.kind === 'GRID') {
    frame.rows.forEach((row) => row.forEach((c) => push(c.reason, c.state)));
  } else if (frame.kind === 'TREE' || frame.kind === 'GRAPH') {
    frame.nodes.forEach((n) => push(n.reason, n.state));
  } else if (frame.kind === 'STACK') {
    frame.items.forEach((i) => push(i.reason, i.state));
    if (frame.incoming) push(frame.incoming.reason, frame.incoming.state);
    (frame.rejected || []).forEach((r) => push(r.reason || `popped ${r.label}`, 'blocked'));
  } else if (frame.kind === 'CARDS') {
    frame.cards.forEach((c) => push(c.reason, c.state));
  } else if (frame.kind === 'TIMELINE') {
    frame.bars.forEach((b) => push(b.reason, b.state));
  } else if (frame.kind === 'COMPOSITE') {
    frame.frames.forEach((sub) => reasons.push(...extractFrameReasons(sub)));
  }
  return reasons.slice(0, 2);
}

function buildVisualElementForFrame(
  frame: SpatialVisualFrame,
  idPrefix: string,
  cue: string,
  prevFrame?: SpatialVisualFrame
): TeachingBoardElementDto[] {
  const out: TeachingBoardElementDto[] = [];

  if (frame.kind === 'ARRAY') {
    const arr = frame as SpatialArrayFrame;
    const activeIndices: number[] = [];
    const items = arr.cells.map((c, idx) => {
      if (isActiveState(c.state) || (arr.pointers || []).some((p) => p.index === idx)) {
        activeIndices.push(idx);
      }
      return c.label ? `${toInkAscii(c.label, 10)}=>${toInkAscii(c.value, 12)}` : toInkAscii(c.value, 16);
    });
    out.push({
      id: `${idPrefix}_vis`,
      type: 'worked_array',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(arr.caption || 'State Array', 42),
      items: items.length > 0 ? items : ['0', '1', '2'],
      activeIndices,
      color: 'blue',
      triggerWord: cue,
      gesture: 'trace',
    });

    if (arr.pointers && arr.pointers.length > 0 && arr.cells.length > 0) {
      const prevPtrMap = new Map<string, number>();
      if (prevFrame?.kind === 'ARRAY' && prevFrame.pointers) {
        prevFrame.pointers.forEach((p) => prevPtrMap.set(p.name, p.index));
      }
      const n = Math.min(8, arr.cells.length);
      const colStep = 420 / Math.max(1, n);
      arr.pointers.slice(0, 2).forEach((ptr, pIdx) => {
        const fromIdx = Math.min(n - 1, Math.max(0, prevPtrMap.get(ptr.name) ?? ptr.index));
        const toIdx = Math.min(n - 1, Math.max(0, ptr.index));
        const x1 = 68 + fromIdx * colStep + colStep * 0.4;
        const x2 = 68 + toIdx * colStep + colStep * 0.4;
        if (fromIdx !== toIdx) {
          out.push({
            id: `${idPrefix}_ptr_${pIdx}`,
            type: 'pointer_move',
            zone: 'overlay',
            action: 'move_pointer',
            targetId: `${idPrefix}_vis`,
            layers: [String(fromIdx), String(toIdx)],
            text: toInkAscii(ptr.name, 8),
            x: x1,
            y: 238,
            x2,
            y2: 238,
            color: pIdx === 0 ? 'blue' : 'amber',
            triggerWord: cue,
            gesture: 'move',
          });
        }
      });
    }
    return out;
  }

  if (frame.kind === 'GRID') {
    const grid = frame as SpatialGridFrame;
    const rows: string[] = grid.rows.slice(0, 7).map((row) =>
      row
        .slice(0, 7)
        .map((c) => {
          const val = toInkAscii(c.value, 10) || '.';
          const st = (c.state || '').toLowerCase();
          return st && st !== 'normal' ? `${val}@${st}` : val;
        })
        .join(' | ')
    );
    const activeRows: number[] = [];
    grid.rows.slice(0, 7).forEach((row, rIdx) => {
      if (row.some((c) => isActiveState(c.state))) {
        activeRows.push(rIdx);
      }
    });
    const gridArrows = (grid.arrows || []).slice(0, 8).map((a) =>
      `${a.from[0]},${a.from[1]}->${a.to[0]},${a.to[1]}|${toInkAscii(a.label || '', 12)}`
    );
    out.push({
      id: `${idPrefix}_vis`,
      type: 'grid_matrix',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(grid.caption || 'DP / Matrix State', 40),
      xLabel: grid.colHeaders?.slice(0, 7).map((h) => toInkAscii(h, 8)).join(','),
      yLabel: grid.rowHeaders?.slice(0, 7).map((h) => toInkAscii(h, 8)).join(','),
      items: rows,
      layers: gridArrows,
      activeIndices: activeRows,
      color: 'blue',
      triggerWord: cue,
      gesture: 'sketch',
    });
    return out;
  }

  if (frame.kind === 'TREE' || frame.kind === 'GRAPH') {
    const tg = frame as SpatialTreeGraphFrame;
    const nodeSpecs = tg.nodes.slice(0, 8).map((n) => {
      const lbl = toInkAscii(n.label, 14);
      const sub = n.sublabel ? toInkAscii(n.sublabel, 14) : '';
      const xp = typeof n.x === 'number' ? String(Math.round(n.x)) : '';
      const yp = typeof n.y === 'number' ? String(Math.round(n.y)) : '';
      return `${n.id}|${lbl}|${sub}|${xp}|${yp}|${n.state || 'normal'}`;
    });
    const edgeSpecs = tg.edges.slice(0, 12).map((e) => {
      const link = e.directed === false ? `${e.from}--${e.to}` : `${e.from}->${e.to}`;
      const lbl = e.label ? toInkAscii(e.label, 12) : '';
      return `${link}|${lbl}|${e.state || 'normal'}|${e.directed === false ? '0' : '1'}`;
    });
    const activeIdx = tg.nodes.findIndex((n) => isActiveState(n.state));
    out.push({
      id: `${idPrefix}_vis`,
      type: 'tree_graph',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(tg.caption || (frame.kind === 'TREE' ? 'Tree State' : 'Graph State'), 44),
      items: nodeSpecs,
      layers: edgeSpecs,
      activeIndices: activeIdx >= 0 ? [activeIdx] : [0],
      color: 'blue',
      triggerWord: cue,
      gesture: 'sketch',
    });
    return out;
  }

  if (frame.kind === 'STACK') {
    const st = frame as SpatialStackFrame;
    const items = st.items.map((it) => toInkAscii(it.label, 14));
    const activeIndices = st.items.map((it, i) => (isActiveState(it.state) ? i : -1)).filter((i) => i >= 0);
    if (st.incoming) {
      items.push(`+${toInkAscii(st.incoming.label, 12)}`);
      activeIndices.push(items.length - 1);
    }
    out.push({
      id: `${idPrefix}_vis`,
      type: 'worked_array',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(st.caption || 'Stack State', 40),
      items: items.length > 0 ? items : ['(empty)'],
      activeIndices,
      color: 'blue',
      triggerWord: cue,
      gesture: 'trace',
    });
    return out;
  }

  if (frame.kind === 'BALANCE') {
    const bal = frame as SpatialBalanceFrame;
    out.push({
      id: `${idPrefix}_vis`,
      type: 'balance_scale',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(bal.caption || bal.markerLabel || 'Balance Check', 44),
      items: [
        `${toInkAscii(bal.leftTitle, 18)}|${bal.leftCount}|${toInkAscii(bal.leftItems.slice(0, 3).join(', '), 26)}`,
        `${toInkAscii(bal.rightTitle, 18)}|${bal.rightCount}|${toInkAscii(bal.rightItems.slice(0, 3).join(', '), 26)}`,
        `${toInkAscii(bal.markerLabel || (bal.passed ? 'Balanced' : 'Imbalanced'), 24)}|${bal.passed ? '1' : '0'}`,
      ],
      color: bal.passed ? 'green' : 'amber',
      triggerWord: cue,
      gesture: 'sketch',
    });
    return out;
  }

  if (frame.kind === 'CARDS') {
    const cards = frame as SpatialCardsFrame;
    const activeIdx = cards.cards.findIndex((c) => isActiveState(c.state));
    out.push({
      id: `${idPrefix}_vis`,
      type: 'flow',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(cards.caption || 'Cases', 40),
      items: cards.cards.slice(0, 4).map((c) => toInkAscii(c.title, 20)),
      activeIndices: activeIdx >= 0 ? [activeIdx] : [0],
      color: 'blue',
      triggerWord: cue,
      gesture: 'sketch',
    });
    return out;
  }

  if (frame.kind === 'TIMELINE') {
    const tl = frame as SpatialTimelineFrame;
    const minVal = tl.min ?? Math.min(0, ...tl.bars.map((b) => b.start));
    const maxVal = tl.max ?? Math.max(1, ...tl.bars.map((b) => b.end));
    const bars = tl.bars.slice(0, 5).map((b, idx) => {
      const lbl = toInkAscii(b.label, 18);
      const sub = b.sublabel ? toInkAscii(b.sublabel, 14) : '';
      return `${lbl}|${b.start}|${b.end}|${b.lane ?? idx % 3}|${b.state || 'active'}|${sub}`;
    });
    const markers = (tl.markers || []).slice(0, 4).map((m) => `${m.at}|${toInkAscii(m.label, 14)}`);
    out.push({
      id: `${idPrefix}_vis`,
      type: 'timeline_bars',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(tl.caption || 'Schedule Timeline', 44),
      xLabel: `${minVal}|${maxVal}|${toInkAscii(tl.unit || '', 8)}`,
      items: bars,
      layers: markers,
      color: 'blue',
      triggerWord: cue,
      gesture: 'sketch',
    });
    return out;
  }

  if (frame.kind === 'COMPOSITE') {
    const comp = frame as SpatialCompositeFrame;
    const prevSub = prevFrame?.kind === 'COMPOSITE' ? prevFrame.frames : [];
    comp.frames.slice(0, 2).forEach((sub, sIdx) => {
      out.push(...buildVisualElementForFrame(sub, `${idPrefix}_sub${sIdx}`, cue, prevSub[sIdx]));
    });
    return out;
  }

  return [];
}

function buildStageElements(
  stage: SpatialStageDto,
  idx: number,
  totalStages: number,
  model: SpatialMentalModelDto,
  prevStage?: SpatialStageDto
): { elements: TeachingBoardElementDto[]; cueWords: string[] } {
  const narration = stage.instruction || '';
  const elements: TeachingBoardElementDto[] = [];
  const cueWords: string[] = [];
  const pushCue = (w: string) => {
    if (w && !cueWords.includes(w)) cueWords.push(w);
  };

  elements.push({
    id: `me_${idx}_head`,
    type: 'heading',
    zone: 'header',
    action: 'draw',
    text: toInkAscii(stage.title || `${idx + 1}. ${stage.phase}`, 48),
    color: idx === totalStages - 1 ? 'green' : 'slate',
    gesture: 'reveal',
  });

  const visCue = pickSpokenCue(narration, [stage.actionHighlight || '', model.topic]);
  pushCue(visCue);
  let visCount = 0;
  if (stage.visualFrame) {
    const visEls = buildVisualElementForFrame(stage.visualFrame, `me_${idx}`, visCue, prevStage?.visualFrame);
    visCount = visEls.length;
    elements.push(...visEls);
  }

  const reasons = extractFrameReasons(stage.visualFrame);
  if (visCount === 0 && reasons.length > 0) {
    elements.push({
      id: `me_${idx}_why_tbl`,
      type: 'table',
      zone: 'left_visual',
      action: 'draw',
      text: 'Why These Positions Matter',
      items: ['Focus | Role in This Step', ...reasons.map((r, rIdx) => `${r.blocked ? 'Skip' : `Key ${rIdx + 1}`} | ${toInkAscii(r.text, 44)}`)],
      activeIndices: [1],
      color: 'blue',
      triggerWord: visCue,
      gesture: 'sketch',
    });
  }

  const noteSeeds: { text: string; color: string; blocked?: boolean; asCallout?: boolean }[] = [];
  if (stage.actionHighlight) {
    noteSeeds.push({ text: toInkAscii(stage.actionHighlight, 54), color: 'blue', asCallout: true });
  }
  if (stage.visualFrame?.formula) {
    noteSeeds.push({ text: toInkAscii(stage.visualFrame.formula, 56), color: 'green' });
  } else if (stage.mentalCue) {
    noteSeeds.push({ text: toInkAscii(`Why: ${stage.mentalCue}`, 58), color: 'slate' });
  }
  reasons.filter((r) => r.blocked).slice(0, 1).forEach((r) => {
    noteSeeds.push({ text: toInkAscii(r.text, 54), color: 'red', blocked: true });
  });
  if (noteSeeds.length < 3 && stage.mentalCue && stage.visualFrame?.formula) {
    noteSeeds.push({ text: toInkAscii(`Why: ${stage.mentalCue}`, 58), color: 'slate' });
  }

  let highlightTargetId = '';
  let highlightTargetText = '';
  let lastBlockedId = '';
  noteSeeds.slice(0, 3).forEach((seed, nIdx) => {
    const id = `me_${idx}_n${nIdx}`;
    const c = pickSpokenCue(narration, [seed.text]);
    pushCue(c);
    elements.push({
      id,
      type: seed.asCallout ? 'callout' : 'handwrite',
      zone: 'right_notes',
      action: 'draw',
      text: seed.text,
      color: seed.color,
      triggerWord: c,
      gesture: 'write',
    });
    if (!seed.blocked && nIdx <= 1) {
      highlightTargetId = id;
      highlightTargetText = seed.text;
    }
    if (seed.blocked) lastBlockedId = id;
  });

  if (lastBlockedId) {
    elements.push({
      id: `me_${idx}_strike`,
      type: 'strike_out',
      zone: 'overlay',
      action: 'cross_out',
      targetId: lastBlockedId,
      color: 'red',
      triggerWord: cueWords[cueWords.length - 1] || '',
      gesture: 'strike',
    });
  }

  if (highlightTargetId) {
    const words = highlightTargetText.split(/\s+/).filter(Boolean);
    const tailTok = words.length > 1 ? words[words.length - 1].replace(/^[(,;:"']+|[,;:"')]+$/g, '') : '';
    const canCircleToken = idx >= totalStages - 2 && tailTok.length >= 1 && tailTok.length <= 16;
    elements.push({
      id: `me_${idx}_mark`,
      type: canCircleToken ? 'pen_circle' : 'pen_underline',
      zone: 'overlay',
      action: 'highlight',
      targetId: highlightTargetId,
      ...(canCircleToken ? { targetToken: tailTok } : {}),
      color: canCircleToken ? 'red' : 'amber',
      triggerWord: cueWords[cueWords.length - 1] || '',
      gesture: canCircleToken ? 'circle' : 'underline',
    });
  }

  return { elements, cueWords };
}

function buildIntroSetupStep(model: SpatialMentalModelDto): TeachingBoardStepDto | null {
  const prime = model.spatialPrime;
  if (!prime?.visualAnchor && !prime?.components?.length) return null;
  const intro = (model.audioScript?.intro || '').trim();
  const narration = `${intro ? `${intro} ` : ''}${prime.visualAnchor || ''} Goal: ${prime.targetOrConstraint || model.topic}`.trim();
  const cue1 = pickSpokenCue(narration, [prime.components?.[0]?.name || '', 'picture', 'goal']);
  const cue2 = pickSpokenCue(narration, [prime.targetOrConstraint || '', 'goal']);

  const els: TeachingBoardElementDto[] = [
    {
      id: 'me_setup_h',
      type: 'heading',
      zone: 'header',
      action: 'draw',
      text: toInkAscii(`Setup: ${model.topic || 'Mental Model'}`, 56),
      color: 'slate',
      gesture: 'reveal',
    },
  ];

  const hasInitialArray = Boolean(prime.initialElements && prime.initialElements.length >= 2);
  if (hasInitialArray) {
    els.push({
      id: 'me_setup_arr',
      type: 'worked_array',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(prime.geometrySummary || 'Initial State', 48),
      items: (prime.initialElements || []).slice(0, 8).map((x) => toInkAscii(x, 26)),
      activeIndices: [0],
      color: 'blue',
      triggerWord: cue1,
      gesture: 'trace',
    });
  }
  const hasComponentsTable = Boolean(prime.components && prime.components.length > 0);
  if (hasComponentsTable) {
    els.push({
      id: 'me_setup_tbl',
      type: 'table',
      zone: 'left_visual',
      action: 'draw',
      text: 'Key Pieces on the Board',
      items: [
        'Symbol | Role & Start',
        ...(prime.components || []).slice(0, 4).map((c) => `${toInkAscii(c.symbol, 12)} | ${toInkAscii(`${c.name} (${c.initialPosition})`, 46)}`),
      ],
      activeIndices: [1],
      color: 'blue',
      triggerWord: cue1,
      gesture: 'sketch',
    });
  }
  if (!hasInitialArray && !hasComponentsTable) {
    const svgOps = prime.svgVisual ? parseSvgToVectorOps(prime.svgVisual) : [];
    if (svgOps.length > 0) {
      els.push({
        id: 'me_setup_vector',
        type: 'vector_scene',
        zone: 'left_visual',
        action: 'draw',
        text: toInkAscii(prime.geometrySummary || model.archetype || 'Spatial Diagram', 38),
        vectorOps: svgOps,
        width: 440,
        height: 245,
        color: 'blue',
        triggerWord: cue1,
        gesture: 'sketch',
      });
    } else {
      els.push({
        id: 'me_setup_sketch',
        type: 'sketch',
        zone: 'left_visual',
        action: 'draw',
        icon: /stack|dfs/i.test(model.archetype || '') ? 'stack' : /tree|graph/i.test(model.archetype || '') ? 'tree' : /hash|cache|window/i.test(model.archetype || '') ? 'cache' : 'lightbulb',
        text: toInkAscii(prime.geometrySummary || model.archetype || 'Core Setup', 26),
        width: 240,
        height: 136,
        color: 'blue',
        triggerWord: cue1,
        gesture: 'sketch',
      });
    }
  }

  if (prime.visualAnchor) {
    els.push({
      id: 'me_setup_anchor',
      type: 'callout',
      zone: 'right_notes',
      action: 'draw',
      text: toInkAscii(prime.visualAnchor, 170),
      color: 'blue',
      triggerWord: cue1,
      gesture: 'write',
    });
  }
  if (!hasComponentsTable) {
    (prime.components || []).slice(0, 1).forEach((c, idx) => {
      els.push({
        id: `me_setup_c${idx}`,
        type: 'handwrite',
        zone: 'right_notes',
        action: 'draw',
        text: toInkAscii(`${c.symbol}: ${c.name} -> ${c.initialPosition}`, 54),
        color: 'slate',
        triggerWord: cue1,
        gesture: 'write',
      });
    });
  }

  if (prime.targetOrConstraint) {
    els.push({
      id: 'me_setup_goal',
      type: 'handwrite',
      zone: 'right_notes',
      action: 'draw',
      text: toInkAscii(`Goal: ${prime.targetOrConstraint}`, 150),
      color: 'green',
      triggerWord: cue2,
      gesture: 'write',
    });
    els.push({
      id: 'me_setup_ul',
      type: 'pen_underline',
      zone: 'overlay',
      action: 'highlight',
      targetId: 'me_setup_goal',
      color: 'amber',
      triggerWord: cue2,
      gesture: 'underline',
    });
  }

  const words = narration.split(/\s+/).filter(Boolean).length;
  return {
    stepNumber: 1,
    heading: toInkAscii(`Setup: ${model.topic || 'Visual Picture'}`, 48),
    narration,
    durationSec: Math.max(12, Math.round(words / 2.2)),
    takeaway: prime.targetOrConstraint || prime.visualAnchor || '',
    workedExample: prime.geometrySummary || '',
    cueWords: [cue1, cue2].filter(Boolean),
    elements: els,
  };
}

function buildRealityProbeStep(model: SpatialMentalModelDto): TeachingBoardStepDto | null {
  const probe = model.realityProbe;
  if (!probe?.question || !probe.options?.length) return null;
  const correctIdx = Math.max(0, Math.min(probe.options.length - 1, probe.correctOptionIndex || 0));
  const correctText = probe.options[correctIdx] || '';
  const wrongIdx = probe.options.findIndex((_, i) => i !== correctIdx);
  const wrongText = wrongIdx >= 0 ? probe.options[wrongIdx] : '';

  const narration = `Pause and check a common trap: ${probe.question} ${probe.explanation || ''}`.trim();
  const cueTrap = pickSpokenCue(narration, ['trap', wrongText, 'check']);
  const cueAnswer = pickSpokenCue(narration, [correctText, probe.explanation || '']);

  const els: TeachingBoardElementDto[] = [
    {
      id: 'me_probe_h',
      type: 'heading',
      zone: 'header',
      action: 'draw',
      text: 'Trap Check: Why Does This Rule Hold?',
      color: 'amber',
      gesture: 'reveal',
    },
    {
      id: 'me_probe_warn',
      type: 'sketch',
      zone: 'left_visual',
      action: 'draw',
      icon: 'warning',
      text: 'Avoid Common Trap',
      width: 220,
      height: 118,
      color: 'amber',
      triggerWord: cueTrap,
      gesture: 'sketch',
    },
    {
      id: 'me_probe_tbl',
      type: 'table',
      zone: 'left_visual',
      action: 'draw',
      text: toInkAscii(probe.question, 42),
      items: [
        'Candidate Idea | Verdict',
        ...probe.options.slice(0, 4).map((opt, idx) => `${toInkAscii(opt, 24)} | ${idx === correctIdx ? 'Valid' : 'Trap'}`),
      ],
      activeIndices: [correctIdx + 1],
      color: 'blue',
      triggerWord: cueTrap,
      gesture: 'sketch',
    },
  ];

  if (wrongText) {
    els.push(
      {
        id: 'me_probe_bad',
        type: 'handwrite',
        zone: 'right_notes',
        action: 'draw',
        text: toInkAscii(`Trap: ${wrongText}`, 40),
        color: 'red',
        triggerWord: cueTrap,
        gesture: 'write',
      },
      {
        id: 'me_probe_strike',
        type: 'strike_out',
        zone: 'overlay',
        action: 'cross_out',
        targetId: 'me_probe_bad',
        color: 'red',
        triggerWord: cueTrap,
        gesture: 'strike',
      }
    );
  }

  els.push(
    {
      id: 'me_probe_good',
      type: 'handwrite',
      zone: 'right_notes',
      action: 'draw',
      text: toInkAscii(`True: ${correctText}`, 40),
      color: 'green',
      triggerWord: cueAnswer,
      gesture: 'write',
    },
    {
      id: 'me_probe_circle',
      type: 'pen_circle',
      zone: 'overlay',
      action: 'highlight',
      targetId: 'me_probe_good',
      color: 'green',
      triggerWord: cueAnswer,
      gesture: 'circle',
    }
  );

  const words = narration.split(/\s+/).filter(Boolean).length;
  return {
    stepNumber: 1,
    heading: 'Trap Check & Invariant Proof',
    narration,
    durationSec: Math.max(12, Math.round(words / 2.2)),
    takeaway: toInkAscii(probe.explanation || correctText, 96),
    cueWords: [cueTrap, cueAnswer].filter(Boolean),
    elements: els,
  };
}

function buildCodeBridgeStep(model: SpatialMentalModelDto): TeachingBoardStepDto | null {
  const cb = model.codeBridge;
  if (!cb?.starterSnippet && !cb?.invariantSummary) return null;
  const narration = `Now translate that mental picture straight into code. ${cb.invariantSummary || ''} Time complexity is ${cb.timeComplexity || 'optimal'}, and space complexity is ${cb.spaceComplexity || 'bounded'}.`.trim();
  const cueInv = pickSpokenCue(narration, ['translate', 'picture', cb.invariantSummary || '']);
  const cueTime = pickSpokenCue(narration, ['time', 'space', 'code']);

  const els: TeachingBoardElementDto[] = [
    {
      id: 'me_cb_h',
      type: 'heading',
      zone: 'header',
      action: 'draw',
      text: 'Code Translation & Complexity Proof',
      color: 'green',
      gesture: 'reveal',
    },
    {
      id: 'me_cb_tbl',
      type: 'table',
      zone: 'left_visual',
      action: 'draw',
      text: 'Guarantees & Cost',
      items: [
        'Metric | Guaranteed Bound',
        `Time | ${toInkAscii(cb.timeComplexity || 'Optimal', 24)}`,
        `Space | ${toInkAscii(cb.spaceComplexity || 'Bounded', 24)}`,
      ],
      activeIndices: [1, 2],
      color: 'green',
      triggerWord: cueTime,
      gesture: 'sketch',
    },
    {
      id: 'me_cb_inv',
      type: 'callout',
      zone: 'right_notes',
      action: 'draw',
      text: toInkAscii(cb.invariantSummary || model.topic, 46),
      color: 'blue',
      triggerWord: cueInv,
      gesture: 'write',
    },
    {
      id: 'me_cb_comp',
      type: 'handwrite',
      zone: 'right_notes',
      action: 'draw',
      text: toInkAscii(`Time ${cb.timeComplexity || 'O(N)'} | Space ${cb.spaceComplexity || 'O(1)'}`, 42),
      color: 'green',
      triggerWord: cueTime,
      gesture: 'write',
    },
    {
      id: 'me_cb_circle',
      type: 'pen_circle',
      zone: 'overlay',
      action: 'highlight',
      targetId: 'me_cb_comp',
      color: 'amber',
      triggerWord: cueTime,
      gesture: 'circle',
    },
  ];

  if (cb.starterSnippet) {
    els.push({
      id: 'me_cb_code',
      type: 'code_spotlight',
      zone: 'bottom_code',
      action: 'draw',
      text: wrapCodeSnippetLines(cb.starterSnippet, 72, 5).join('\n'),
      activeIndices: [0, 1],
      color: 'violet',
      triggerWord: cueInv,
      gesture: 'spotlight',
    });
  }

  const words = narration.split(/\s+/).filter(Boolean).length;
  return {
    stepNumber: 1,
    heading: 'Code Bridge & Complexity',
    narration,
    durationSec: Math.max(12, Math.round(words / 2.2)),
    takeaway: toInkAscii(cb.invariantSummary || '', 96),
    cueWords: [cueInv, cueTime].filter(Boolean),
    elements: els,
  };
}

/** Builds a rich text prompt excerpt from a Mind's Eye model for optional full-length Deep AI Class generation. */
export function buildMindsEyeDeepClassContext(model: SpatialMentalModelDto): string {
  const parts: string[] = [
    `Topic: ${model.topic}`,
    model.spatialPrime?.visualAnchor ? `Visual Anchor: ${model.spatialPrime.visualAnchor}` : '',
    model.spatialPrime?.targetOrConstraint ? `Target / Constraint: ${model.spatialPrime.targetOrConstraint}` : '',
    model.spatialPrime?.initialElements?.length ? `Sample Input: [${model.spatialPrime.initialElements.join(', ')}]` : '',
  ];
  (model.audioScript?.stages || []).forEach((s, idx) => {
    parts.push(`Stage ${idx + 1} (${s.title || s.phase}): ${s.instruction}${s.visualFrame?.formula ? ` | Formula: ${s.visualFrame.formula}` : ''}`);
  });
  if (model.realityProbe?.question) {
    parts.push(`Key Pitfall Question: ${model.realityProbe.question} -> ${model.realityProbe.explanation}`);
  }
  if (model.codeBridge?.starterSnippet) {
    parts.push(`Invariant: ${model.codeBridge.invariantSummary} (${model.codeBridge.timeComplexity}, ${model.codeBridge.spaceComplexity})\nCode:\n${model.codeBridge.starterSnippet}`);
  }
  return parts.filter(Boolean).join('\n');
}

/**
 * Converts any Mind's Eye SpatialMentalModelDto into a comprehensive multi-scene
 * classroom TeachingBoardLessonDto (Setup + Trace Stages + Pitfall Probe + Code Bridge)
 * ready for the 80-120 micro-action whiteboard video engine.
 */
export function spatialModelToTeachingLesson(
  model: SpatialMentalModelDto | null | undefined
): TeachingBoardLessonDto | null {
  if (!model || !model.audioScript?.stages?.length) return null;

  const steps: TeachingBoardStepDto[] = [];
  const setupStep = buildIntroSetupStep(model);
  if (setupStep) steps.push(setupStep);

  const stages = model.audioScript.stages;
  const intro = (model.audioScript.intro || '').trim();
  stages.forEach((stage, idx) => {
    const baseInstruction = (stage.instruction || '').trim();
    const cue = (stage.mentalCue || '').trim();
    const enriched = cue && !baseInstruction.toLowerCase().includes(cue.toLowerCase().slice(0, 18))
      ? `${baseInstruction} Remember why: ${cue}`
      : baseInstruction;
    const narration = idx === 0 && !setupStep && intro ? `${intro} ${enriched}`.trim() : enriched;
    const { elements, cueWords } = buildStageElements(stage, idx, stages.length, model, idx > 0 ? stages[idx - 1] : undefined);
    const words = narration.split(/\s+/).filter(Boolean).length;

    steps.push({
      stepNumber: steps.length + 1,
      heading: toInkAscii(stage.title || `${idx + 1}. ${stage.phase}`, 48),
      narration,
      durationSec: Math.max(12, Math.max(stage.durationSeconds || 0, Math.round(words / 2.2))),
      takeaway: cue || model.spatialPrime?.targetOrConstraint || '',
      workedExample: stage.actionHighlight || model.spatialPrime?.geometrySummary || '',
      cueWords,
      keepPrevious: false,
      elements,
    });
  });

  const probeStep = buildRealityProbeStep(model);
  if (probeStep) steps.push(probeStep);

  const codeStep = buildCodeBridgeStep(model);
  if (codeStep) steps.push(codeStep);

  steps.forEach((s, idx) => {
    s.stepNumber = idx + 1;
  });

  return {
    title: model.topic || 'Visual Mental Model',
    topic: model.archetype ? model.archetype.replace(/_/g, ' ') : 'Spatial Simulation',
    summary: model.spatialPrime?.visualAnchor || model.audioScript.intro || '',
    estimatedMinutes: Math.max(2, Math.round(steps.reduce((s, st) => s + (st.durationSec || 12), 0) / 60)),
    sourceMode: 'MINDS_EYE',
    concreteExample: model.spatialPrime?.targetOrConstraint || '',
    pedagogyMode: 'INTUITION_STUDIO',
    steps,
  };
}
