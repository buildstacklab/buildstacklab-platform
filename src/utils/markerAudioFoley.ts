import type { InkTip } from './handwritingInk';

export interface FoleyProfile {
  gain: number;
  filterHz: number;
  speedPxPerSec: number;
}

/**
 * Pure kinematic audio mapper converting consecutive nib positions into gentle
 * bandpass frequency & gain levels (silent whenever lifted or idle).
 */
export function computeFoleyGainProfile(
  prevTip: InkTip | null,
  nextTip: InkTip | null,
  dtMs: number,
  isWriting: boolean
): FoleyProfile {
  const tool = nextTip?.tool === 'eraser' ? 'eraser' : 'marker';
  const baseHz = tool === 'eraser' ? 620 : 1620;
  if (!nextTip || nextTip.lifted || !isWriting || !prevTip) {
    return { gain: 0, filterHz: baseHz, speedPxPerSec: 0 };
  }
  const dist = Math.hypot(nextTip.x - prevTip.x, nextTip.y - prevTip.y);
  const safeDt = Math.max(8, Math.min(120, dtMs));
  const speedPxPerSec = (dist / safeDt) * 1000;
  if (speedPxPerSec < 12) {
    return { gain: 0, filterHz: baseHz, speedPxPerSec };
  }
  const norm = Math.min(1, speedPxPerSec / 380);
  const eased = Math.sqrt(norm);
  if (tool === 'eraser') {
    return {
      gain: 0.009 + eased * 0.036,
      filterHz: 480 + eased * 360,
      speedPxPerSec,
    };
  }
  return {
    gain: 0.005 + eased * 0.026,
    filterHz: 1320 + eased * 820,
    speedPxPerSec,
  };
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 2.0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Textured paper-fiber grain: warm brown bed + sparse micro-fiber impulses + organic envelope flutter
  let seed = 0x1234567;
  let b0 = 0;
  let b1 = 0;
  let env = 0.5;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const u1 = seed / 4294967295;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const u2 = seed / 4294967295;
    const white = u1 * 2 - 1;

    // Slow organic paper-tooth roughness modulation (~35-90 Hz)
    if (i % 240 === 0) {
      env = 0.45 + u2 * 0.55;
    }

    // Sparse crisp fiber-catch micro-transients (non-Gaussian, key to pencil/pen realism)
    const fiberTick = u2 > 0.965 ? white * 1.45 : 0;

    b0 = 0.92 * b0 + 0.08 * white;
    b1 = 0.68 * b1 + 0.32 * white;
    const sample = (b0 * 0.35 + (b1 - b0) * 0.65 + fiberTick * 0.55) * env;
    data[i] = Math.max(-1, Math.min(1, sample));
  }
  return buf;
}

function compactActiveWritingSample(ctx: AudioContext, raw: AudioBuffer): AudioBuffer {
  const sr = raw.sampleRate;
  const src = raw.getChannelData(0);
  const win = Math.max(1, Math.floor(sr * 0.03)); // 30ms windows
  const fade = Math.max(1, Math.floor(sr * 0.004)); // 4ms crossfade
  const activeStarts: number[] = [];

  for (let start = 0; start + win <= src.length; start += win) {
    let sumSq = 0;
    for (let i = 0; i < win; i += 4) {
      const v = src[start + i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.ceil(win / 4));
    if (rms > 0.012) {
      activeStarts.push(start);
    }
  }

  // Fallback to original if nothing exceeded threshold
  if (activeStarts.length < 4) return raw;

  const totalLen = activeStarts.length * win;
  const out = ctx.createBuffer(1, totalLen, sr);
  const dst = out.getChannelData(0);
  let writePos = 0;
  for (const s of activeStarts) {
    for (let i = 0; i < win; i++) {
      let env = 1;
      if (i < fade) env = i / fade;
      else if (i > win - fade) env = (win - i) / fade;
      dst[writePos++] = src[s + i] * env;
    }
  }
  return out;
}

const PEN_SAMPLE_URL = '/audio/pen-writing.mp3';
const decodedSampleCache = new WeakMap<AudioContext, AudioBuffer>();
const pendingSampleLoads = new WeakSet<AudioContext>();

/**
 * Procedural + sampled Web Audio synthesizer for realistic pen/pencil & felt eraser friction.
 * Loads `/audio/pen-writing.mp3` once per AudioContext (falling back to procedural grain while
 * loading or in headless environments) and routes optionally into a WebM/MP4 capture destination.
 */
export class MarkerAudioFoley {
  private ctx: AudioContext | null = null;
  private ownsCtx = false;
  private source: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private scratchFilter: BiquadFilterNode | null = null;
  private scratchGain: GainNode | null = null;
  private gainNode: GainNode | null = null;
  private usingRealSample = false;
  private prevTip: InkTip | null = null;
  private prevTs = 0;

  private teardownGraph() {
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {}
      this.source = null;
    }
    if (this.filter) {
      try { this.filter.disconnect(); } catch {}
      this.filter = null;
    }
    if (this.scratchFilter) {
      try { this.scratchFilter.disconnect(); } catch {}
      this.scratchFilter = null;
    }
    if (this.scratchGain) {
      try { this.scratchGain.disconnect(); } catch {}
      this.scratchGain = null;
    }
    if (this.gainNode) {
      try { this.gainNode.disconnect(); } catch {}
      this.gainNode = null;
    }
    if (this.ctx && this.ownsCtx) {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.ownsCtx = false;
    this.usingRealSample = false;
  }

  private swapToRealSample(ctx: AudioContext, sampleBuf: AudioBuffer) {
    if (this.ctx !== ctx || !this.filter || !this.gainNode) return;
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {}
    }
    const src = ctx.createBufferSource();
    src.buffer = sampleBuf;
    src.loop = true;
    // Let the real pen recording pass naturally through a warm, soft lowpass
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 2200;
    this.filter.Q.value = 0.5;
    if (this.scratchGain) {
      this.scratchGain.gain.value = 0;
    }
    src.connect(this.filter);
    src.start();
    this.source = src;
    this.usingRealSample = true;
  }

  private loadRealSampleIfNeeded(ctx: AudioContext) {
    const cached = decodedSampleCache.get(ctx);
    if (cached) {
      if (!this.usingRealSample) this.swapToRealSample(ctx, cached);
      return;
    }
    if (pendingSampleLoads.has(ctx) || typeof fetch !== 'function') return;
    pendingSampleLoads.add(ctx);

    void fetch(PEN_SAMPLE_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        const compacted = compactActiveWritingSample(ctx, decoded);
        decodedSampleCache.set(ctx, compacted);
        this.swapToRealSample(ctx, compacted);
      })
      .catch(() => {
        // Keep procedural paper-grain fallback if sample is unavailable
      });
  }

  private ensureGraph(externalCtx?: AudioContext, extraDest?: AudioNode) {
    if (externalCtx && this.ctx !== externalCtx) {
      this.teardownGraph();
      this.ctx = externalCtx;
      this.ownsCtx = false;
    } else if (!this.ctx && typeof AudioContext !== 'undefined') {
      this.ctx = new AudioContext();
      this.ownsCtx = true;
    }
    if (!this.ctx || this.gainNode) {
      if (this.ctx && !this.usingRealSample) this.loadRealSampleIfNeeded(this.ctx);
      return;
    }

    const cachedSample = decodedSampleCache.get(this.ctx);
    const src = this.ctx.createBufferSource();
    src.buffer = cachedSample ?? createNoiseBuffer(this.ctx);
    src.loop = true;
    this.usingRealSample = Boolean(cachedSample);

    // Band 1: warm, soft lowpass when using real sample, or warm body bandpass for procedural fallback
    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = cachedSample ? 'lowpass' : 'bandpass';
    bodyFilter.frequency.value = cachedSample ? 2200 : 1400;
    bodyFilter.Q.value = cachedSample ? 0.5 : 1.25;

    // Band 2: crisp high-frequency nib/graphite paper-fiber scratch (procedural fallback only)
    const scratchFilter = this.ctx.createBiquadFilter();
    scratchFilter.type = 'bandpass';
    scratchFilter.frequency.value = 3400;
    scratchFilter.Q.value = 2.4;

    const scratchGain = this.ctx.createGain();
    scratchGain.gain.value = cachedSample ? 0 : 0.65;

    const masterGain = this.ctx.createGain();
    masterGain.gain.value = 0;

    src.connect(bodyFilter);
    bodyFilter.connect(masterGain);

    src.connect(scratchFilter);
    scratchFilter.connect(scratchGain);
    scratchGain.connect(masterGain);

    masterGain.connect(this.ctx.destination);
    if (extraDest) {
      try { masterGain.connect(extraDest); } catch {}
    }
    src.start();

    this.source = src;
    this.filter = bodyFilter;
    this.scratchFilter = scratchFilter;
    this.scratchGain = scratchGain;
    this.gainNode = masterGain;

    if (!cachedSample) {
      this.loadRealSampleIfNeeded(this.ctx);
    }
  }

  /** Resumes audio context safely inside a user click gesture (Play button). */
  unlock() {
    this.ensureGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  /** Attaches foley output to a recording AudioContext + MediaStreamDestination for WebM export. */
  attachExternalContext(ctx: AudioContext, extraDest: AudioNode) {
    this.ensureGraph(ctx, extraDest);
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  /** Detaches external recording context cleanly when recording ends. */
  detachExternalContext() {
    if (!this.ownsCtx) {
      this.teardownGraph();
    }
  }

  /** Updates marker/eraser sound gain smoothly based on nib travel velocity. */
  update(tip: InkTip | null, isWriting: boolean, enabled: boolean, nowMs: number) {
    if (!enabled || !isWriting || !tip || tip.lifted) {
      this.silence();
      this.prevTip = tip;
      this.prevTs = nowMs;
      return;
    }

    this.ensureGraph();
    if (!this.ctx || !this.gainNode || !this.filter) {
      this.prevTip = tip;
      this.prevTs = nowMs;
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const dt = this.prevTs > 0 ? nowMs - this.prevTs : 16;
    const prof = computeFoleyGainProfile(this.prevTip, tip, dt, isWriting);
    const isTouchdown = !this.prevTip || Boolean(this.prevTip.lifted);
    const isEraser = tip.tool === 'eraser';
    const t = this.ctx.currentTime;

    if (this.usingRealSample) {
      const speedNorm = Math.min(1, prof.speedPxPerSec / 380);
      this.filter.frequency.setTargetAtTime(isEraser ? 750 : 1900 + speedNorm * 1100, t, 0.035);
      if (this.source) {
        this.source.playbackRate.setTargetAtTime(isEraser ? 0.8 : 0.88 + speedNorm * 0.16, t, 0.05);
      }
      const sampleGain = prof.gain > 0 ? Math.min(0.14, 0.045 + speedNorm * 0.085) : 0;
      this.gainNode.gain.setTargetAtTime(sampleGain, t, isTouchdown ? 0.02 : 0.035);
    } else {
      this.filter.frequency.setTargetAtTime(prof.filterHz, t, 0.025);
      if (this.scratchFilter && this.scratchGain) {
        const scratchHz = isEraser ? 920 : prof.filterHz * 2.1 + (isTouchdown ? 450 : 0);
        this.scratchFilter.frequency.setTargetAtTime(scratchHz, t, 0.02);
        this.scratchGain.gain.setTargetAtTime(isEraser ? 0.22 : 0.72, t, 0.02);
      }
      const targetGain = isTouchdown && prof.gain > 0 ? Math.min(0.045, prof.gain * 1.35) : prof.gain;
      this.gainNode.gain.setTargetAtTime(targetGain, t, isTouchdown ? 0.008 : 0.02);
    }

    this.prevTip = { ...tip };
    this.prevTs = nowMs;
  }

  /** Ramps gain smoothly to silence during pen lifts or pauses. */
  silence() {
    if (this.ctx && this.gainNode) {
      this.gainNode.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
    }
  }

  dispose() {
    this.silence();
    this.teardownGraph();
  }
}
