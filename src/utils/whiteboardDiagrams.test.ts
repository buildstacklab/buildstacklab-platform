import assert from 'node:assert/strict';
import {
  computeTreeGraphLayout,
  parseBalanceSpec,
  parseTimelineSpec,
  parseTreeGraphSpec,
} from './whiteboardDiagrams';

{
  // 1. Real tree/graph spec preserves edges and lays out BFS levels when coords are omitted
  const treeSpec = parseTreeGraphSpec({
    type: 'tree_graph',
    text: 'Recursion Tree',
    items: ['r|fib(4)|||active', 'a|fib(3)', 'b|fib(2)|||goal'],
    layers: ['r->a|n-1|active|1', 'r->b|n-2|goal|1'],
  });
  assert.equal(treeSpec.nodes.length, 3);
  assert.equal(treeSpec.edges.length, 2);
  assert.equal(treeSpec.edges[0].label, 'n-1');

  const positioned = computeTreeGraphLayout(treeSpec.nodes, treeSpec.edges, 40, 80, 440, 220);
  assert.ok(positioned[1].cy > positioned[0].cy, 'children sit below root in BFS tree layout');
  assert.ok(Math.abs(positioned[1].cx - positioned[2].cx) > 60, 'sibling nodes spread horizontally');

  // 2. Balance spec parses left/right counts, items, and verdict state
  const bal = parseBalanceSpec({
    type: 'balance_scale',
    text: 'Bracket Parity',
    items: ['Left Opens|2|(, [', 'Right Closes|2|), ]', 'Matched Pairs|1'],
  });
  assert.equal(bal.left.count, 2);
  assert.equal(bal.right.count, 2);
  assert.equal(bal.passed, true);
  assert.equal(bal.verdict, 'Matched Pairs');

  // 3. Timeline spec parses bounds, proportional bars, and event markers
  const tl = parseTimelineSpec({
    type: 'timeline_bars',
    text: 'Meeting Rooms',
    xLabel: '0|12|hr',
    items: ['Standup|1|4|0|active|Room A', 'Review|3|9|1|goal|Room B'],
    layers: ['3|Overlap!'],
  });
  assert.equal(tl.min, 0);
  assert.equal(tl.max, 12);
  assert.equal(tl.unit, 'hr');
  assert.equal(tl.bars.length, 2);
  assert.equal(tl.markers[0].at, 3);
}
