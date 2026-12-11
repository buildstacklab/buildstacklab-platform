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
  const len = Math.floor(ctx.sampleRate * 1.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Warm 1st-order filtered pseudo-random felt-grain noise (deterministic seed)
  let seed = 0x1234567;
  let b0 = 0;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 4294967295) * 2 - 1;
    b0 = 0.84 * b0 + 0.16 * white;
    data[i] = b0 * 0.85 + white * 0.15;
  }
  return buf;
}

/**
 * Lightweight procedural Web Audio synthesizer for dry-erase marker & felt eraser friction.
 * Allocates zero per-frame audio nodes and routes optionally into a WebM capture destination.
 */
export class MarkerAudioFoley {
  private ctx: AudioContext | null = null;
  private ownsCtx = false;
  private source: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gainNode: GainNode | null = null;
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
    if (this.gainNode) {
      try { this.gainNode.disconnect(); } catch {}
      this.gainNode = null;
    }
    if (this.ctx && this.ownsCtx) {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.ownsCtx = false;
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
    if (!this.ctx || this.gainNode) return;

    const src = this.ctx.createBufferSource();
    src.buffer = createNoiseBuffer(this.ctx);
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1620;
    filter.Q.value = 1.65;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    if (extraDest) {
      try { gain.connect(extraDest); } catch {}
    }
    src.start();

    this.source = src;
    this.filter = filter;
    this.gainNode = gain;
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
    const t = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(prof.filterHz, t, 0.03);
    this.gainNode.gain.setTargetAtTime(prof.gain, t, 0.024);

    this.prevTip = { ...tip };
    this.prevTs = nowMs;
  }

  /** Ramps gain smoothly to silence during pen lifts or pauses. */
  silence() {
    if (this.ctx && this.gainNode) {
      this.gainNode.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    }
  }

  dispose() {
    this.silence();
    this.teardownGraph();
  }
}
