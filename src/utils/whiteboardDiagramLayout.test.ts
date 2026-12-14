import assert from 'node:assert/strict';
import {
  clampPointToBoxBorder,
  computeBorderAnchorPair,
  computeDiagramLayout,
  drawDiagramPrimitive,
  getShapeTextBounds,
} from './whiteboardDiagramLayout';
import { resolveZoneLayout } from './whiteboardChoreography';
import type { DiagramPalette } from './whiteboardDiagrams';
import type { TeachingBoardElementDto } from '../services/apiTypes';

function createMockCtx(): {
  ctx: CanvasRenderingContext2D;
  strokeCount: () => number;
  fillCount: () => number;
  dashedCount: () => number;
} {
  let strokes = 0;
  let fills = 0;
  let dashed = 0;
  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo(x: number, y: number) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
    },
    lineTo(x: number, y: number) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
    },
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    fillRect() {},
    setLineDash(segs: number[]) {
      if (segs.length > 0) dashed++;
    },
    stroke() {
      strokes++;
    },
    fill() {
      fills++;
    },
  } as unknown as CanvasRenderingContext2D;
  return {
    ctx,
    strokeCount: () => strokes,
    fillCount: () => fills,
    dashedCount: () => dashed,
  };
}

const PALETTE: DiagramPalette = {
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  sectionBg: '#ffffff',
  sectionBorder: '#cbd5e1',
  isPaper: true,
  accents: {
    blue: { stroke: '#2563eb', fill: '#dbeafe', text: '#1d4ed8' },
    green: { stroke: '#16a34a', fill: '#dcfce7', text: '#15803d' },
    amber: { stroke: '#d97706', fill: '#fef3c7', text: '#b45309' },
    red: { stroke: '#dc2626', fill: '#fee2e2', text: '#b91c1c' },
    violet: { stroke: '#7c3aed', fill: '#ede9fe', text: '#6d28d9' },
    slate: { stroke: '#475569', fill: '#f1f5f9', text: '#334155' },
  },
};

{
  // 1. Box-to-box border anchor computation snaps accurately to box edges
  const pair = computeBorderAnchorPair(
    { x: 50, y: 100, width: 100, height: 60 },
    { x: 350, y: 100, width: 100, height: 60 },
    4
  );
  assert.equal(Math.round(pair.x1), 154, 'exit should lie right of box A border');
  assert.equal(Math.round(pair.x2), 346, 'entry should lie left of box B border');
  assert.equal(Math.round(pair.y1), 130);
  assert.equal(Math.round(pair.y2), 130);

  const singlePt = clampPointToBoxBorder(200, 10, { x: 150, y: 80, width: 100, height: 50 }, 5);
  assert.equal(Math.round(singlePt.x), 200);
  assert.equal(Math.round(singlePt.y), 75, 'top approach should hit top box border minus pad');

  // 2. Topological O(V+E) diagram layout with groups, cycles, and 8 shapes
  const archEl: TeachingBoardElementDto = {
    id: 'arch_1',
    type: 'diagram',
    text: 'Distributed Cache Architecture',
    xLabel: 'LR',
    yLabel: 'core:Core Cluster',
    items: [
      'usr|User|actor||normal',
      'cdn|Edge|cloud||active',
      'gw|API|box|core|active',
      'dec|Hit?|diamond|core|warn',
      'stk|Layers|stack|core|normal',
      'q|Events|queue|core|normal',
      'rd|Redis|circle|core|goal',
      'db|Postgres|cylinder||goal',
    ],
    layers: [
      'usr->cdn|TLS',
      'cdn-->gw|miss',
      'gw->dec|lookup',
      'dec->rd|hit',
      'dec<->db|sync',
      'gw->gw|retry',
      'rd->gw|evict',
    ],
  };

  const layout = computeDiagramLayout(archEl, 40, 80, 960, 320);
  assert.equal(layout.orientation, 'LR');
  assert.equal(layout.nodes.length, 8);
  assert.equal(layout.groups.length, 1);
  assert.equal(layout.groups[0].label, 'Core Cluster');
  const usrNode = layout.byId.get('usr')!;
  const gwNode = layout.byId.get('gw')!;
  const dbNode = layout.byId.get('db')!;
  assert.ok(usrNode.x < gwNode.x && gwNode.x < dbNode.x, 'LR ranks should flow left-to-right strictly');
  assert.ok(layout.groups[0].x <= gwNode.x && layout.groups[0].x + layout.groups[0].width >= gwNode.x + gwNode.width);
  const groupMemberTop = Math.min(...layout.nodes.filter((n) => n.group === 'core').map((n) => n.y));
  assert.ok(layout.groups[0].y <= groupMemberTop - 18, 'group header must leave >= 18px headroom above member nodes');

  // Check pairwise node boxes do not overlap
  for (let i = 0; i < layout.nodes.length; i++) {
    for (let j = i + 1; j < layout.nodes.length; j++) {
      const a = layout.nodes[i];
      const b = layout.nodes[j];
      const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
      const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
      assert.ok(!(overlapX && overlapY), `nodes ${a.id} and ${b.id} must not overlap`);
    }
  }

  // 3. Canvas progressive drawing across all 8 shapes + dashed clusters + back-edges
  const mock = createMockCtx();
  drawDiagramPrimitive(mock.ctx, archEl, 40, 80, 960, 320, 1.0, PALETTE.accents.blue, PALETTE);
  assert.ok(mock.strokeCount() > 15, 'diagram should stroke groups, 8 shapes, and curved edges');
  assert.ok(mock.fillCount() >= 5, 'diagram should shade fills and arrowheads');
  assert.ok(mock.dashedCount() >= 2, 'diagram should use dashed lines for groups and dashed edges');

  // 4. resolveZoneLayout dynamically anchors fromId -> targetId arrows between laid-out elements
  const laidOut = resolveZoneLayout([
    { id: 'left_box', type: 'box', zone: 'left_visual', text: 'Source State' },
    { id: 'right_note', type: 'callout', zone: 'right_notes', text: 'Invariant Target' },
    { id: 'link_arr', type: 'arrow', fromId: 'left_box', targetId: 'right_note', text: 'implies' },
  ]);
  const arr = laidOut.find((e) => e.id === 'link_arr')!;
  const leftBox = laidOut.find((e) => e.id === 'left_box')!;
  const rightBox = laidOut.find((e) => e.id === 'right_note')!;
  assert.ok((arr.x ?? 0) >= (leftBox.x ?? 0) + (leftBox.width ?? 0) - 2, 'arrow start should anchor near left box right border');
  assert.ok((arr.x2 ?? 9999) <= (rightBox.x ?? 0) + 2, 'arrow end should anchor near right box left border');
  // 5. Dense 4-rank LR ASM diagram inside left_visual keeps group header headroom clear above clouds/boxes
  const asmEl: TeachingBoardElementDto = {
    id: 'asm_landscape',
    type: 'diagram',
    zone: 'left_visual',
    text: 'ASM Discovery Landscape',
    xLabel: 'LR',
    yLabel: 'ext:External Perimeter|int:Internal Scope',
    items: [
      'att|Attacker|actor||warn',
      'easm|EASM|cloud|ext|active',
      'drp|DRP|box|ext|normal',
      'caasm|CAASM|box|int|active',
      'iasm|IASM|box|int|normal',
      'db|Risk Store|cylinder||goal',
    ],
    layers: ['att->easm|scan ports', 'att-->drp|leak creds', 'easm->db|map assets', 'caasm->db|api sync', 'iasm->db|lateral'],
  };
  const asmLayout = computeDiagramLayout(asmEl, 48, 84, 516, 295);
  asmLayout.groups.forEach((grp) => {
    const members = asmLayout.nodes.filter((n) => n.group === grp.id);
    const minMemberY = Math.min(...members.map((m) => m.y));
    assert.ok(grp.y <= minMemberY - 18, `group ${grp.id} header (${grp.y}) must sit clear above member y (${minMemberY})`);
  });

  // 6. Shape-aware text boxes keep cylinder labels clear of top lid and constrain diamond/cloud widths inside outline
  const cylNode = layout.byId.get('db')!;
  const diaNode = layout.byId.get('dec')!;
  const cldNode = layout.byId.get('cdn')!;
  const cylText = getShapeTextBounds(cylNode);
  const diaText = getShapeTextBounds(diaNode);
  const cldText = getShapeTextBounds(cldNode);
  const cylCapH = Math.min(14, cylNode.height * 0.26);
  assert.ok(cylText.y >= cylNode.y + cylCapH, 'cylinder label must start strictly below top lid rim');
  assert.ok(diaText.width <= diaNode.width * 0.56, 'diamond label width must fit inside tapered diamond walls');
  assert.ok(cldText.y >= cldNode.y + cldNode.height * 0.28 && cldText.width <= cldNode.width * 0.7, 'cloud label must sit inside puffy cloud belly');
}

console.log('OK: whiteboardDiagramLayout');
