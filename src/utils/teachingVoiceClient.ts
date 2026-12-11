import type { VoiceWordTimingDto } from '../services/apiTypes';

export interface CachedAlignedClip {
  url: string;
  words: VoiceWordTimingDto[];
  durationMs: number;
  cached: boolean;
  provider?: string;
  voiceId?: string;
}

const ENGINE_LABELS: Record<string, string> = {
  kokoro: 'Kokoro Studio',
  elevenlabs: 'ElevenLabs HD',
  browser: 'Browser Speech',
  silent: 'Silent',
};

export type VoicePlaybackRoute = 'silent' | 'wait_catalog' | 'studio' | 'browser';

/** Maps a backend or fallback TTS provider key into a user-facing engine badge label. */
export function formatVoiceEngineLabel(provider?: string): string {
  const key = (provider || '').trim().toLowerCase();
  return ENGINE_LABELS[key] || 'Browser Speech';
}

/**
 * Resolves the active playback route while holding off browser speech until backend TTS
 * catalog discovery completes so auto-play never flashes robotic fallback speech on mount.
 */
export function resolveVoicePlaybackRoute(opts: {
  voiceEnabled: boolean;
  hasNarration: boolean;
  catalogResolved: boolean;
  studioVoiceEnabled: boolean;
}): VoicePlaybackRoute {
  if (!opts.voiceEnabled || !opts.hasNarration) return 'silent';
  if (!opts.catalogResolved) return 'wait_catalog';
  return opts.studioVoiceEnabled ? 'studio' : 'browser';
}

/** Builds a stable cache key isolating clips by step, voice preset, and normalized narration text. */
export function buildVoiceClipCacheKey(stepIdx: number, voiceId: string, narration: string): string {
  const normalizedText = narration.trim().replace(/\s+/g, ' ');
  return `${stepIdx}::${voiceId || 'default'}::${normalizedText}`;
}

/** Decodes a base64 audio payload into an object URL for HTMLAudioElement playback. */
export function decodeBase64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType || 'audio/mpeg' }));
}

/**
 * Bounded LRU object-URL cache with in-flight singleflight deduplication so
 * concurrent playback and look-ahead prefetching never trigger duplicate TTS requests.
 */
export class VoiceClipCache {
  private readonly maxEntries: number;
  private readonly revokeUrl: (url: string) => void;
  private readonly entries = new Map<string, CachedAlignedClip>();
  private readonly inFlight = new Map<string, Promise<CachedAlignedClip | null>>();

  constructor(maxEntries = 24, revokeUrl: (url: string) => void = (u) => URL.revokeObjectURL(u)) {
    this.maxEntries = Math.max(1, maxEntries);
    this.revokeUrl = revokeUrl;
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): CachedAlignedClip | null {
    const hit = this.entries.get(key);
    if (!hit) return null;
    // Refresh LRU order in O(1)
    this.entries.delete(key);
    this.entries.set(key, hit);
    return { ...hit, cached: true };
  }

  async getOrFetch(
    key: string,
    fetcher: () => Promise<CachedAlignedClip | null>
  ): Promise<CachedAlignedClip | null> {
    const hit = this.get(key);
    if (hit) return hit;

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const clip = await fetcher();
        if (!clip) return null;
        this.put(key, clip);
        return clip;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  put(key: string, clip: CachedAlignedClip): void {
    const existing = this.entries.get(key);
    if (existing && existing.url !== clip.url) {
      this.safeRevoke(existing.url);
    }
    this.entries.delete(key);
    this.entries.set(key, clip);

    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) this.safeRevoke(oldest.url);
    }
  }

  clear(): void {
    this.entries.forEach((clip) => this.safeRevoke(clip.url));
    this.entries.clear();
    this.inFlight.clear();
  }

  private safeRevoke(url: string): void {
    try {
      this.revokeUrl(url);
    } catch {}
  }
}
