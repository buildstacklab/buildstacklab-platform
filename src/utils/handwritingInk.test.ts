import assert from 'node:assert/strict';
import {
  buildHandwrittenLayout,
  buildInkStrokeOutline,
  computePenTravelTip,
  defaultPenWidth,
  findTokenBoxInLayout,
  measureHandwrittenText,
  resolveCompactInkDot,
} from './handwritingInk';

{
  // 1. Print (EMS Readability Italic) and cursive (EMS Felix) produce rich smoothed strokes
  const printLayout = buildHandwrittenLayout('Binary Search: O(log n)', 20, 680, 'print');
  const cursiveLayout = buildHandwrittenLayout('key intuition!', 22, 680, 'cursive');
  assert.ok(printLayout.segments.length >= 20, 'expected print segments for phrase');
  assert.ok(cursiveLayout.segments.length >= 12, 'expected cursive segments for phrase');
  assert.ok(printLayout.totalLength > 200);
  assert.ok(cursiveLayout.totalLength > 100);

  // 2. Leading overhanging cursive glyphs ('j', 'f') stay >= 0 X inside bounds
  const leadJ = buildHandwrittenLayout('jump far', 22, 680, 'cursive');
  for (const seg of leadJ.segments) {
    for (const pt of seg.points) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.p));
      assert.ok(pt.x >= -0.5, `expected non-negative x with leftPad, got ${pt.x}`);
    }
  }

  // 3. Supported math symbols render actual ink segments instead of being stripped
  const mathOnly = buildHandwrittenLayout('±²³·×÷°', 20, 680, 'print');
  assert.ok(mathOnly.segments.length >= 10, `expected math symbol strokes, got ${mathOnly.segments.length}`);

  // 4. Directional pen physics: downstrokes (V left leg) carry heavier pressure than upstrokes (V right leg)
  const vLayout = buildHandwrittenLayout('V', 32, 680, 'print');
  assert.equal(vLayout.segments.length, 1);
  const vPts = vLayout.segments[0].points;
  const midIdx = Math.floor(vPts.length / 2);
  const downAvg = vPts.slice(1, midIdx).reduce((acc, p) => acc + p.p, 0) / Math.max(1, midIdx - 1);
  const upAvg = vPts.slice(midIdx, vPts.length - 1).reduce((acc, p) => acc + p.p, 0) / Math.max(1, vPts.length - 1 - midIdx);
  assert.ok(downAvg > upAvg + 0.08, `expected downstroke pressure (${downAvg.toFixed(3)}) > upstroke (${upAvg.toFixed(3)})`);

  // 5. Chaikin smoothing increases point density on curved glyphs ('o')
  const oLayout = buildHandwrittenLayout('o', 24, 680, 'print');
  assert.equal(oLayout.segments.length, 1);
  assert.ok(oLayout.segments[0].points.length >= 50, `expected smooth dense loop, got ${oLayout.segments[0].points.length}`);

  // 6. Wrapping bounds respect narrow widths cleanly
  const wrapped = measureHandwrittenText('one two three four five six', 20, 120, 'print');
  assert.ok(wrapped.height >= Math.round(20 * 1.48) * 2, `expected multi-line height, got ${wrapped.height}`);

  // 7. Curvature kinematics + word-gap pause timing
  const multiWord = buildHandwrittenLayout('binary search range', 20, 680, 'print');
  assert.equal(multiWord.words.length, 3);
  assert.equal(multiWord.words[0].text, 'binary');
  assert.equal(multiWord.words[1].text, 'search');
  assert.equal(multiWord.words[2].text, 'range');
  assert.ok(multiWord.words[1].tStart > multiWord.words[0].tEnd + 5, 'expected inter-word pen pause');
  assert.ok(multiWord.totalTime > multiWord.totalLength, 'expected curvature/pause time > raw spatial distance');
  for (const seg of multiWord.segments) {
    for (let i = 1; i < seg.points.length; i++) {
      assert.ok(seg.points[i].t >= seg.points[i - 1].t, 'point timestamps must be monotonic');
    }
  }

  // 8. Word bounding boxes & targetToken sub-rectangle lookup
  assert.ok(multiWord.words[0].width > 12 && multiWord.words[1].x > multiWord.words[0].x);
  const searchTok = findTokenBoxInLayout(multiWord, 'search');
  assert.ok(searchTok !== null, 'expected token bounding box for search');
  assert.ok(searchTok.width < multiWord.width * 0.6 && searchTok.x >= multiWord.words[1].x - 2);
  const phraseTok = findTokenBoxInLayout(multiWord, 'search range');
  assert.ok(phraseTok !== null && phraseTok.width > searchTok.width);
  assert.equal(findTokenBoxInLayout(multiWord, 'missing_word'), null);

  // 9. Smooth pen-lift travel spline arcs upward mid-flight and reaches exact endpoints
  const midTravel = computePenTravelTip({ x: 100, y: 200, angle: 0.1 }, { x: 300, y: 200, angle: -0.2 }, 0.5);
  assert.equal(midTravel.lifted, true);
  assert.ok(Math.abs(midTravel.x - 200) < 0.01);
  assert.ok(midTravel.y < 190, `expected lifted arc above baseline y=200, got ${midTravel.y}`);
  const endTravel = computePenTravelTip({ x: 100, y: 200 }, { x: 300, y: 250 }, 1);
  assert.equal(endTravel.lifted, false);
  assert.equal(endTravel.x, 300);
  assert.equal(endTravel.y, 250);

  // 10. Chisel ink pools slightly heavier at sharp corner turns and endpoints without NaN
  const cornerL = buildHandwrittenLayout('L', 28, 680, 'print');
  const lPts = cornerL.segments[0]?.points ?? [];
  assert.ok(lPts.length >= 12);
  const startP = lPts[0].p;
  const midStraightP = lPts[Math.floor(lPts.length * 0.25)].p;
  assert.ok(startP >= midStraightP - 0.12 && startP <= 0.96, `expected valid endpoint ink pressure (${startP})`);

  // 11. Fine-nib proportional stroke width keeps small diagram labels razor-sharp instead of blobbing >= 2.55px
  assert.ok(defaultPenWidth(13) <= 1.35 && defaultPenWidth(13) >= 1.1);
  assert.ok(defaultPenWidth(22) > defaultPenWidth(13));

  // 12. Compact punctuation dots (':', '.', 'i' dot) resolve to non-zero ink radius instead of collapsing
  const colonLayout = buildHandwrittenLayout(':', 16, 200, 'print');
  assert.equal(colonLayout.segments.length, 2);
  for (const seg of colonLayout.segments) {
    const dot = resolveCompactInkDot(seg.points.map((p) => [p.x, p.y, p.p]), defaultPenWidth(16), 16);
    assert.ok(dot !== null && dot.r >= 0.95, 'colon dot must have visible ink radius');
  }
  const dashLayout = buildHandwrittenLayout('-', 20, 200, 'print');
  assert.equal(
    resolveCompactInkDot(dashLayout.segments[0].points.map((p) => [p.x, p.y, p.p]), defaultPenWidth(20), 20),
    null,
    'horizontal dash must remain a normal stroke rather than collapsing to a dot'
  );

  // 13. Short punctuation strokes (apostrophes, quotes) render visible non-collapsed outlines (>= 0.8px)
  const apostropheLayout = buildHandwrittenLayout("'", 16, 300, 'print');
  assert.equal(apostropheLayout.segments.length, 1);
  const apoOutline = buildInkStrokeOutline(
    apostropheLayout.segments[0].points.map((p) => [p.x, p.y, p.p]),
    defaultPenWidth(16),
    16
  );
  const apoXs = apoOutline.map((pt) => pt[0]);
  assert.ok(Math.max(...apoXs) - Math.min(...apoXs) >= 1.0, 'apostrophe outline must not collapse to 0.02px');

  // 14. Small-font glyphs with sharp crossbars ('t' at 9.5px) preserve top stem and full crossbar width
  const smallTLayout = buildHandwrittenLayout('t', 9.5, 160, 'print', 1.1);
  assert.equal(smallTLayout.segments.length, 1);
  const tOutline = buildInkStrokeOutline(
    smallTLayout.segments[0].points.map((p) => [p.x, p.y, p.p]),
    1.1,
    9.5
  );
  const tXs = tOutline.map((pt) => pt[0]);
  const tYs = tOutline.map((pt) => pt[1]);
  assert.ok(Math.max(...tXs) - Math.min(...tXs) >= 4.0, 'small t crossbar width must not be chewed away');
  assert.ok(Math.min(...tYs) <= 1.2, `small t ascender top must stay intact, got minY=${Math.min(...tYs)}`);
}
