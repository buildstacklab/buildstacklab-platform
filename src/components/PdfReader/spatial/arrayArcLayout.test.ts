import assert from 'node:assert/strict';
import { computeArrayArcLayout } from './arrayArcLayout';

function assertNoPillOverlap(items: ReturnType<typeof computeArrayArcLayout>['items']) {
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (!a.label) continue;
    const aw = Math.max(a.pillMinWidth, a.label.length * 7.6);
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (!b.label) continue;
      const bw = Math.max(b.pillMinWidth, b.label.length * 7.6);
      const dx = Math.abs(a.midX - b.midX);
      const dy = Math.abs(a.pillCenterY - b.pillCenterY);
      assert.ok(
        dx >= (aw + bw) / 2 || dy >= 17,
        `Pills "${a.label}" and "${b.label}" overlap: dx=${dx}, dy=${dy}`
      );
    }
  }
}

export function runArrayArcLayoutTests(): void {
  // 1. All 6 pairs on 4-character string 'abac' (slotW=88, padX=16, step=96)
  {
    const slotW = 88;
    const padX = 16;
    const step = 96;
    const centerX = (idx: number) => padX + idx * step + slotW / 2;
    const pairs = [
      { from: 0, to: 1, label: 'Pair 1' },
      { from: 0, to: 2, label: 'Pair 2' },
      { from: 0, to: 3, label: 'Pair 3' },
      { from: 1, to: 2, label: 'Pair 4' },
      { from: 1, to: 3, label: 'Pair 5' },
      { from: 2, to: 3, label: 'Pair 6' },
    ];
    const layout = computeArrayArcLayout(pairs, 4, slotW, padX, step);
    assert.equal(layout.items.length, 6);
    assertNoPillOverlap(layout.items);

    // Every endpoint stays strictly inside its target cell's [left, right] bounds
    for (const item of layout.items) {
      const fromLeft = padX + item.fromIdx * step;
      const fromRight = fromLeft + slotW;
      const toLeft = padX + item.toIdx * step;
      const toRight = toLeft + slotW;
      assert.ok(item.x1 >= fromLeft && item.x1 <= fromRight, `x1=${item.x1} out of cell ${item.fromIdx}`);
      assert.ok(item.x2 >= toLeft && item.x2 <= toRight, `x2=${item.x2} out of cell ${item.toIdx}`);
      assert.ok(item.pillCenterY >= 10 && item.pillCenterY < layout.svgHeight, `pillCenterY=${item.pillCenterY} clipped`);
    }

    // Distinct colors & non-crossing lanes (span-1 on lane 0, crossing span-2 on lanes 1 & 2, span-3 on lane 3)
    assert.equal(layout.colorsUsed.length, 6);
    const byLabel = new Map(layout.items.map((it) => [it.label, it]));
    assert.equal(byLabel.get('Pair 1')?.lane, 0);
    assert.equal(byLabel.get('Pair 4')?.lane, 0);
    assert.equal(byLabel.get('Pair 6')?.lane, 0);
    assert.equal(byLabel.get('Pair 2')?.lane, 1);
    assert.equal(byLabel.get('Pair 5')?.lane, 2);
    assert.equal(byLabel.get('Pair 3')?.lane, 3);

    // Single-arc case stays centered directly on cell center
    const single = computeArrayArcLayout([{ from: 1, to: 2, label: 'swap' }], 4, slotW, padX, step);
    assert.equal(single.items[0].x1, centerX(1));
    assert.equal(single.items[0].x2, centerX(2));
  }

  // 2. DP multi-source arcs targeting same destination (e.g. coin-change 4->6 and 5->6)
  {
    const layout = computeArrayArcLayout(
      [
        { from: 4, to: 6, label: '+5 coin' },
        { from: 5, to: 6, label: '+1 coin' },
      ],
      12,
      52,
      16,
      60
    );
    assert.equal(layout.items.length, 2);
    assertNoPillOverlap(layout.items);
    const lanes = new Set(layout.items.map((it) => it.lane));
    assert.equal(lanes.size, 2);
  }

  // 3. Self-loop + out-of-range clamping
  {
    const layout = computeArrayArcLayout(
      [{ from: -2, to: 0, label: 'self' }],
      3,
      88,
      16,
      96
    );
    assert.equal(layout.items[0].fromIdx, 0);
    assert.equal(layout.items[0].toIdx, 0);
    assert.equal(layout.items[0].isSelf, true);
  }
}
