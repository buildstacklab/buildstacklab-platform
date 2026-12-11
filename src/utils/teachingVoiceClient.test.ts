import assert from 'node:assert/strict';
import {
  VoiceClipCache,
  buildVoiceClipCacheKey,
  formatVoiceEngineLabel,
  resolveResumeStartMs,
  resolveVoicePlaybackRoute,
  sliceNarrationFromOffset,
  type CachedAlignedClip,
} from './teachingVoiceClient';

{
  // 1. Engine labels map backend providers & fallbacks cleanly
  assert.equal(formatVoiceEngineLabel('kokoro'), 'Kokoro Studio');
  assert.equal(formatVoiceEngineLabel('elevenlabs'), 'ElevenLabs HD');
  assert.equal(formatVoiceEngineLabel('browser'), 'Browser Speech');
  assert.equal(formatVoiceEngineLabel('silent'), 'Silent');
  assert.equal(formatVoiceEngineLabel(undefined), 'Browser Speech');

  // 2. Cache keys normalize whitespace and isolate per voice preset
  const k1 = buildVoiceClipCacheKey(0, 'af_heart', 'Hello   world');
  const k2 = buildVoiceClipCacheKey(0, 'af_heart', ' Hello world ');
  const k3 = buildVoiceClipCacheKey(0, 'am_michael', 'Hello world');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);

  // 2b. Playback route holds off browser fallback until backend TTS catalog finishes loading
  assert.equal(
    resolveVoicePlaybackRoute({ voiceEnabled: true, hasNarration: true, catalogResolved: false, studioVoiceEnabled: false }),
    'wait_catalog'
  );
  assert.equal(
    resolveVoicePlaybackRoute({ voiceEnabled: true, hasNarration: true, catalogResolved: true, studioVoiceEnabled: true }),
    'studio'
  );
  assert.equal(
    resolveVoicePlaybackRoute({ voiceEnabled: true, hasNarration: true, catalogResolved: true, studioVoiceEnabled: false }),
    'browser'
  );
  assert.equal(
    resolveVoicePlaybackRoute({ voiceEnabled: false, hasNarration: true, catalogResolved: false, studioVoiceEnabled: false }),
    'silent'
  );

  // 2c. Paused/scrubbed offsets preserve mid-slide timestamp and restart finished slides cleanly
  assert.equal(resolveResumeStartMs(undefined, 35000), 0);
  assert.equal(resolveResumeStartMs(-100, 35000), 0);
  assert.equal(resolveResumeStartMs(14250, 35000), 14250);
  assert.equal(resolveResumeStartMs(34850, 35000), 0);
  assert.equal(resolveResumeStartMs(35000, 35000), 0);

  // 2d. Browser speech resume slices narration proportionally past finished prefix
  const text = 'one two three four five six seven eight';
  assert.equal(sliceNarrationFromOffset(text, 0, 8000), text);
  assert.equal(sliceNarrationFromOffset(text, 4000, 8000), 'five six seven eight');
}

// 3. Singleflight deduplication & bounded LRU eviction with Blob URL cleanup
await (async () => {
  const revoked: string[] = [];
  const cache = new VoiceClipCache(2, (url) => revoked.push(url));
  let fetches = 0;

  let releaseFetch!: () => void;
  const gate = new Promise<void>((res) => {
    releaseFetch = res;
  });

  const makeClip = (id: string): CachedAlignedClip => ({
    url: `blob://clip-${id}`,
    words: [{ word: id, startMs: 0, endMs: 250 }],
    durationMs: 250,
    cached: false,
    provider: 'kokoro',
    voiceId: 'af_heart',
  });

  const p1 = cache.getOrFetch('s0', async () => {
    fetches++;
    await gate;
    return makeClip('0');
  });
  const p2 = cache.getOrFetch('s0', async () => {
    fetches++;
    return makeClip('0-dup');
  });
  releaseFetch();

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(fetches, 1, 'Concurrent callers must share a single synthesis request');
  assert.equal(r1?.url, 'blob://clip-0');
  assert.equal(r2?.url, 'blob://clip-0');

  // Touching s0 keeps it MRU; inserting s1 and s2 evicts s1 (or oldest) cleanly
  await cache.getOrFetch('s1', async () => makeClip('1'));
  cache.get('s0');
  await cache.getOrFetch('s2', async () => makeClip('2'));

  assert.equal(cache.size, 2);
  assert.deepEqual(revoked, ['blob://clip-1']);
  assert.ok(cache.get('s0')?.cached);

  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(revoked.length, 3);
})();
