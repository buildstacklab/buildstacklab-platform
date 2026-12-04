import assert from 'node:assert/strict';
import {
  LAB_TRACK_OPTIONS,
  normalizeProblemTrack,
  getLabTrackMeta,
  filterProblemsForLabFilter,
  countProblemsByTrack,
} from './labTracks';

{
  assert.equal(LAB_TRACK_OPTIONS.length, 5);
  assert.equal(LAB_TRACK_OPTIONS[0].id, 'ALGORITHMS');

  assert.equal(normalizeProblemTrack(undefined), 'ALGORITHMS');
  assert.equal(normalizeProblemTrack(''), 'ALGORITHMS');
  assert.equal(normalizeProblemTrack('dsa'), 'ALGORITHMS');
  assert.equal(normalizeProblemTrack('DATABASE'), 'DATABASE');
  assert.equal(normalizeProblemTrack('SDK'), 'SDK');
  assert.equal(normalizeProblemTrack('SYS_DESIGN'), 'SYS_DESIGN');
  assert.equal(normalizeProblemTrack('SYSTEMS'), 'SYSTEMS');

  assert.equal(getLabTrackMeta('SDK').badge, 'SDK');
  assert.equal(getLabTrackMeta('DATABASE').shortLabel, 'Database');

  const mixed = [
    { id: 'p1', track: 'DATABASE' },
    { id: 'p2', track: undefined },
    { id: 'p3', track: 'SDK' },
    { id: 'p4', track: 'SYSTEMS' },
  ];

  assert.equal(filterProblemsForLabFilter(mixed, 'ALL').length, 4);
  assert.deepEqual(
    filterProblemsForLabFilter(mixed, 'SDK').map((p) => p.id),
    ['p3']
  );
  assert.deepEqual(
    filterProblemsForLabFilter(mixed, 'ALGORITHMS').map((p) => p.id),
    ['p2']
  );

  const counts = countProblemsByTrack(mixed);
  assert.equal(counts.DATABASE, 1);
  assert.equal(counts.ALGORITHMS, 1);
  assert.equal(counts.SDK, 1);
  assert.equal(counts.SYSTEMS, 1);
  assert.equal(counts.SYS_DESIGN, 0);
}
