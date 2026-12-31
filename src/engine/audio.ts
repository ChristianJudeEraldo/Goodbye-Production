import type { BurstType } from './types';

type AudioContextCtor = typeof AudioContext;

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: AudioContextCtor;
}

const MASTER_ACTIVE_GAIN = 0.85;
const MUSIC_BUS_GAIN = 0.50;
const MUSIC_WET_GAIN = 0.45;
const NOISE_DURATION_SEC = 2.0;
const IS_LOW_END_CPU =
  typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 4) <= 4;
const REVERB_DURATION_SEC = IS_LOW_END_CPU ? 1.3 : 1.8;
const MAX_ACTIVE_CRACKLES = IS_LOW_END_CPU ? 10 : 14;
const BOOM_WINDOW_SEC = 0.18;
const MORTAR_WINDOW_SEC = 0.08;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createSoftClipCurve(amount = 48, samples = 1024): Float32Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buffer);
  const k = amount / 100;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function buildWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_DURATION_SEC));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function buildRumbleNoiseBuffer(ctx: AudioContext): AudioBuffer {
  // Brown/pink-weighted low-rumble noise for rolling sky thunder
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_DURATION_SEC));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let brown = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let maxAbs = 0.001;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    brown = (brown + 0.025 * white) / 1.025;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    const pink = b0 + b1 + b2 + white * 0.08;
    const sample = brown * 2.4 + pink * 0.32;
    data[i] = sample;
    const abs = Math.abs(sample);
    if (abs > maxAbs) maxAbs = abs;
  }

  const norm = 0.95 / maxAbs;
  for (let i = 0; i < length; i++) {
    data[i] *= norm;
  }
  return buffer;
}

function buildOutdoorImpulse(ctx: AudioContext): AudioBuffer {
  // 2.4s stereo outdoor Manila street impulse response:
  // early concrete-wall slapbacks + rolling low-pass decaying sky tail
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * REVERB_DURATION_SEC));
  const impulse = ctx.createBuffer(2, length, sr);

  const slapbacksL = [
    { ms: 42, gain: 0.16 },
    { ms: 102, gain: 0.11 },
    { ms: 173, gain: 0.08 },
    { ms: 258, gain: 0.05 },
  ];
  const slapbacksR = [
    { ms: 46, gain: 0.15 },
    { ms: 95, gain: 0.12 },
    { ms: 181, gain: 0.07 },
    { ms: 267, gain: 0.04 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    const slapbacks = ch === 0 ? slapbacksL : slapbacksR;
    let lpState = 0;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.4);
      const white = Math.random() * 2 - 1;
      // 1-pole low-pass darkening over time so tail sounds like distant sky rumble
      const alpha = 0.44 - 0.36 * t;
      lpState += alpha * (white - lpState);
      data[i] = lpState * env * 0.48;
    }

    // Crisp early concrete-wall reflections with tiny smear
    for (const s of slapbacks) {
      const idx = Math.floor((s.ms / 1000) * sr);
      const width = Math.max(4, Math.floor(0.004 * sr));
      for (let k = 0; k < width && idx + k < length; k++) {
        const w = 1 - k / width;
        const burst = (Math.random() * 2 - 1) * s.gain * w * w;
        data[idx + k] += burst;
      }
    }
  }

  return impulse;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicWetGain: GainNode | null = null;
  private musicNodes = new Set<AudioScheduledSourceNode>();
  private musicBusOpen = true;

  // Polyphony & salvo voice budgeting
  private recentBoomTimes: number[] = [];
  private recentMortarTimes: number[] = [];
  private activeCrackleVoices = 0;

  private noiseBuffer: AudioBuffer | null = null;
  private rumbleBuffer: AudioBuffer | null = null;
  private heavyClipCurve: Float32Array<ArrayBuffer> = createSoftClipCurve(72);
  private muted = false;

  // Fuse sizzle state
  private sizzleActive = false;
  private sizzleProgress = 0;
  private sizzleSource: AudioBufferSourceNode | null = null;
  private sizzleFilter: BiquadFilterNode | null = null;
  private sizzleGain: GainNode | null = null;
  private sizzleTimer: number | null = null;

  // Active car alarm tracking for immediate clean stop on reset
  private alarmBus: GainNode | null = null;
  private alarmNodes: AudioNode[] = [];
  private alarmOscs: OscillatorNode[] = [];
  private alarmTimers: number[] = [];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as WindowWithWebkitAudio).webkitAudioContext;
      if (!Ctor) return null;

      try {
        const ctx = new Ctor();

        // Headroom-first pre-master gain feeding a single smooth limiter
        const preMasterGain = ctx.createGain();
        preMasterGain.gain.value = 0.76;

        const masterLimiter = ctx.createDynamicsCompressor();
        masterLimiter.threshold.value = -6;
        masterLimiter.knee.value = 12;
        masterLimiter.ratio.value = 6;
        masterLimiter.attack.value = 0.003;
        masterLimiter.release.value = 0.16;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.muted ? 0 : MASTER_ACTIVE_GAIN;

        preMasterGain.connect(masterLimiter);
        masterLimiter.connect(masterGain);
        masterGain.connect(ctx.destination);

        // Clean SFX bus with sub-rumble protection
        const sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.62;
        const sfxHpf = ctx.createBiquadFilter();
        sfxHpf.type = 'highpass';
        sfxHpf.frequency.value = 32;
        sfxHpf.Q.value = 0.7;
        sfxBus.connect(sfxHpf);
        sfxHpf.connect(preMasterGain);

        // Clean Music bus with boom ducking + high-pass to leave sub room for booms
        const musicGain = ctx.createGain();
        musicGain.gain.value = MUSIC_BUS_GAIN;
        const musicDuckGain = ctx.createGain();
        musicDuckGain.gain.value = 1.0;
        const musicHpf = ctx.createBiquadFilter();
        musicHpf.type = 'highpass';
        musicHpf.frequency.value = 55;
        musicHpf.Q.value = 0.7;
        musicGain.connect(musicDuckGain);
        musicDuckGain.connect(musicHpf);
        musicHpf.connect(preMasterGain);

        // Procedural outdoor Manila street reverb send (band-limited to stop sub-bass swamp)
        try {
          const reverbSend = ctx.createGain();
          reverbSend.gain.value = 0.24;

          const musicWetGain = ctx.createGain();
          musicWetGain.gain.value = MUSIC_WET_GAIN;
          musicWetGain.connect(reverbSend);

          const convolver = ctx.createConvolver();
          convolver.buffer = buildOutdoorImpulse(ctx);

          const reverbHighpass = ctx.createBiquadFilter();
          reverbHighpass.type = 'highpass';
          reverbHighpass.frequency.value = 150;
          reverbHighpass.Q.value = 0.7;

          const reverbLowpass = ctx.createBiquadFilter();
          reverbLowpass.type = 'lowpass';
          reverbLowpass.frequency.value = 1850;
          reverbLowpass.Q.value = 0.7;

          reverbSend.connect(convolver);
          convolver.connect(reverbHighpass);
          reverbHighpass.connect(reverbLowpass);
          reverbLowpass.connect(preMasterGain);

          this.reverbSend = reverbSend;
          this.musicWetGain = musicWetGain;
        } catch {
          this.reverbSend = null;
          this.musicWetGain = null;
        }

        this.ctx = ctx;
        this.compressor = masterLimiter;
        this.dryBus = sfxBus;
        this.musicGain = musicGain;
        this.musicDuckGain = musicDuckGain;
        this.masterGain = masterGain;
        this.noiseBuffer = buildWhiteNoiseBuffer(ctx);
        this.rumbleBuffer = buildRumbleNoiseBuffer(ctx);
      } catch {
        return null;
      }
    }

    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      this.noiseBuffer = buildWhiteNoiseBuffer(ctx);
    }
    return this.noiseBuffer;
  }

  private getRumbleBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.rumbleBuffer || this.rumbleBuffer.sampleRate !== ctx.sampleRate) {
      this.rumbleBuffer = buildRumbleNoiseBuffer(ctx);
    }
    return this.rumbleBuffer;
  }

  private connectOutput(
    node: AudioNode,
    pan = 0,
    reverbAmount = 0.25,
    disposables?: AudioNode[],
  ): void {
    const ctx = this.ctx;
    const dryDest = this.dryBus ?? this.compressor ?? ctx?.destination;
    if (!ctx || !dryDest) return;

    let outNode: AudioNode = node;
    const clampedPan = clamp(pan, -0.95, 0.95);

    if (clampedPan !== 0 && typeof ctx.createStereoPanner === 'function') {
      try {
        const panner = ctx.createStereoPanner();
        panner.pan.value = clampedPan;
        node.connect(panner);
        outNode = panner;
        disposables?.push(panner);
      } catch {
        outNode = node;
      }
    }

    outNode.connect(dryDest);

    if (this.reverbSend && reverbAmount > 0.005) {
      try {
        const wetGain = ctx.createGain();
        wetGain.gain.value = clamp(reverbAmount, 0, 1.0);
        outNode.connect(wetGain);
        wetGain.connect(this.reverbSend);
        disposables?.push(wetGain);
      } catch {
        // Dry path remains active
      }
    }
  }

  private autoDisconnectOnEnd(
    source: AudioScheduledSourceNode,
    nodes: AudioNode[],
    onDone?: () => void,
  ): void {
    source.onended = () => {
      source.onended = null;
      onDone?.();
      try {
        source.disconnect();
      } catch {
        // Ignore already-disconnected node
      }
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // Ignore already-disconnected node
        }
      }
    };
  }

  private duckMusicForBoom(strength: number, atTime: number): void {
    const ctx = this.ctx;
    const duck = this.musicDuckGain;
    if (!ctx || !duck || !this.musicBusOpen) return;

    const target = clamp(1 - strength * 0.22, 0.72, 0.95);
    try {
      duck.gain.cancelScheduledValues(atTime);
      duck.gain.setTargetAtTime(target, atTime, 0.012);
      duck.gain.setTargetAtTime(1.0, atTime + 0.04, 0.14);
    } catch {
      // Safe no-op
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay rejection outside user gesture
      });
    }

    // 1-sample silent buffer unlock for iOS Safari / Facebook IAB WKWebView
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = silent;
      source.connect(ctx.destination);
      source.start(0);
    } catch {
      // Safe no-op on restricted contexts
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    const ctx = this.ctx;
    const gain = this.masterGain;
    if (!ctx || !gain) return;

    const now = ctx.currentTime;
    const target = muted ? 0 : MASTER_ACTIVE_GAIN;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(target, now + 0.04);
    } catch {
      gain.gain.value = target;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private spawnFuseMicroPop(): void {
    if (!this.sizzleActive || !this.ctx || !this.compressor) return;

    const popCtx = this.ctx;
    const p = this.sizzleProgress;
    const t = popCtx.currentTime;
    const dur = randomRange(0.012, 0.028 - p * 0.005);
    const offset = randomRange(0, Math.max(0.1, NOISE_DURATION_SEC - dur - 0.05));

    try {
      const popSrc = popCtx.createBufferSource();
      popSrc.buffer = this.getNoiseBuffer(popCtx);

      const hp = popCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(randomRange(4600 + p * 1400, 7400 + p * 1800), t);
      hp.Q.setValueAtTime(1.4 + p * 0.8, t);

      const popGain = popCtx.createGain();
      const peak = randomRange(0.08 + p * 0.07, 0.18 + p * 0.14);
      popGain.gain.setValueAtTime(0.0001, t);
      popGain.gain.linearRampToValueAtTime(peak, t + 0.002);
      popGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      popSrc.connect(hp);
      hp.connect(popGain);
      const disposables: AudioNode[] = [hp, popGain];
      this.connectOutput(popGain, randomRange(-0.22, 0.22), 0.1, disposables);
      this.autoDisconnectOnEnd(popSrc, disposables);

      popSrc.start(t, offset, dur + 0.01);
      popSrc.stop(t + dur + 0.015);
    } catch {
      // Ignore transient scheduling errors
    }
  }

  public startFuseSizzle(): void {
    if (this.sizzleActive) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    this.sizzleActive = true;
    this.sizzleProgress = 0;
    const now = ctx.currentTime;

    try {
      const source = ctx.createBufferSource();
      source.buffer = this.getNoiseBuffer(ctx);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2800, now);
      filter.Q.setValueAtTime(2.5, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.06);

      source.connect(filter);
      filter.connect(gain);
      this.connectOutput(gain, 0, 0.08);
      source.start(now, randomRange(0, NOISE_DURATION_SEC * 0.5));

      this.sizzleSource = source;
      this.sizzleFilter = filter;
      this.sizzleGain = gain;
    } catch {
      this.sizzleActive = false;
      return;
    }

    // Periodic micro-pops scaling in density & sharpness with fuse progress
    this.sizzleTimer = window.setInterval(() => {
      if (!this.sizzleActive) return;
      const p = this.sizzleProgress;
      if (Math.random() > 0.52 + p * 0.45) return;

      this.spawnFuseMicroPop();
      if (p > 0.5 && Math.random() < (p - 0.35) * 0.85) {
        window.setTimeout(() => {
          if (this.sizzleActive) this.spawnFuseMicroPop();
        }, Math.round(randomRange(20, 44)));
      }
    }, 78);
  }

  public setFuseIntensity(progress: number): void {
    const p = clamp(progress, 0, 1);
    this.sizzleProgress = p;

    if (!this.sizzleActive || !this.ctx || !this.sizzleFilter || !this.sizzleGain) return;

    const now = this.ctx.currentTime;
    try {
      const targetFreq = 2800 + (6200 - 2800) * p;
      const targetQ = 2.5 - 1.1 * p;
      const targetGain = 0.14 + (0.26 - 0.14) * p;

      this.sizzleFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);
      this.sizzleFilter.Q.setTargetAtTime(targetQ, now, 0.05);
      this.sizzleGain.gain.setTargetAtTime(targetGain, now, 0.05);
    } catch {
      // Safe no-op
    }
  }

  public stopFuseSizzle(): void {
    this.sizzleProgress = 0;
    if (!this.sizzleActive && this.sizzleTimer === null && !this.sizzleSource) {
      return;
    }

    this.sizzleActive = false;

    if (this.sizzleTimer !== null) {
      window.clearInterval(this.sizzleTimer);
      this.sizzleTimer = null;
    }

    const src = this.sizzleSource;
    const filter = this.sizzleFilter;
    const gain = this.sizzleGain;
    this.sizzleSource = null;
    this.sizzleFilter = null;
    this.sizzleGain = null;

    if (!src || !gain || !this.ctx) {
      try {
        src?.disconnect();
        filter?.disconnect();
        gain?.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
      return;
    }

    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      src.stop(now + 0.05);
    } catch {
      // Ignore if source already stopped
    }

    window.setTimeout(() => {
      try {
        src.disconnect();
        filter?.disconnect();
        gain.disconnect();
      } catch {
        // Safe cleanup
      }
    }, 80);
  }

  public playMortarThump(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    this.recentMortarTimes = this.recentMortarTimes.filter((t) => now - t < MORTAR_WINDOW_SEC);
    const recentCount = this.recentMortarTimes.length;
    if (recentCount >= 3) return;
    this.recentMortarTimes.push(now);

    const start = now + recentCount * 0.009;
    const scale = 1 / Math.sqrt(1 + recentCount * 0.85);

    try {
      // Hollow launch tube sine punch (115Hz -> 48Hz)
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, start);
      osc.frequency.exponentialRampToValueAtTime(48, start + 0.11);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.0001, start);
      oscGain.gain.linearRampToValueAtTime(0.32 * scale, start + 0.005);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

      const oscNodes: AudioNode[] = [oscGain];
      osc.connect(oscGain);
      this.connectOutput(oscGain, pan, 0.22, oscNodes);
      this.autoDisconnectOnEnd(osc, oscNodes);
      osc.start(start);
      osc.stop(start + 0.15);

      // Chesty bandpass thump burst (180Hz, Q 1.8, 85ms)
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getRumbleBuffer(ctx);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(180, start);
      bp.Q.setValueAtTime(1.8, start);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, start);
      nGain.gain.linearRampToValueAtTime(0.3 * scale, start + 0.006);
      nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);

      const nNodes: AudioNode[] = [bp, nGain];
      noiseSrc.connect(bp);
      bp.connect(nGain);
      this.connectOutput(nGain, pan, 0.22, nNodes);
      this.autoDisconnectOnEnd(noiseSrc, nNodes);
      noiseSrc.start(start, randomRange(0, NOISE_DURATION_SEC - 0.15), 0.11);
      noiseSrc.stop(start + 0.12);
    } catch {
      // Safe no-op
    }
  }

  public playLaunchWhistle(durationSec = 0.35, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const dur = Math.max(0.12, durationSec);
    const now = ctx.currentTime;

    try {
      // Layer 1: turbulent air-whoosh (bandpass noise 900 -> 3200Hz, Q 3.2)
      const whooshSrc = ctx.createBufferSource();
      whooshSrc.buffer = this.getNoiseBuffer(ctx);

      const whooshBp = ctx.createBiquadFilter();
      whooshBp.type = 'bandpass';
      whooshBp.frequency.setValueAtTime(900, now);
      whooshBp.frequency.exponentialRampToValueAtTime(3200, now + dur);
      whooshBp.Q.setValueAtTime(3.2, now);

      const whooshGain = ctx.createGain();
      whooshGain.gain.setValueAtTime(0.0001, now);
      whooshGain.gain.linearRampToValueAtTime(0.11, now + 0.035);
      whooshGain.gain.linearRampToValueAtTime(0.09, now + dur * 0.68);
      whooshGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      const whooshNodes: AudioNode[] = [whooshBp, whooshGain];
      whooshSrc.connect(whooshBp);
      whooshBp.connect(whooshGain);
      this.connectOutput(whooshGain, pan, 0.2, whooshNodes);
      this.autoDisconnectOnEnd(whooshSrc, whooshNodes);
      whooshSrc.start(now, randomRange(0, NOISE_DURATION_SEC - dur - 0.05), dur + 0.03);
      whooshSrc.stop(now + dur + 0.04);

      // Layer 2: breathy screamer flute (detuned sine + quiet triangle 540 -> 1780Hz)
      const mainOsc = ctx.createOscillator();
      mainOsc.type = 'sine';
      mainOsc.frequency.setValueAtTime(540, now);
      mainOsc.frequency.exponentialRampToValueAtTime(1780, now + dur);

      const harmonicOsc = ctx.createOscillator();
      harmonicOsc.type = 'triangle';
      harmonicOsc.frequency.setValueAtTime(546, now);
      harmonicOsc.frequency.exponentialRampToValueAtTime(1766, now + dur);

      // Organic FM flutter
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(28, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(22, now);
      lfo.connect(lfoGain);
      lfoGain.connect(mainOsc.frequency);
      lfoGain.connect(harmonicOsc.frequency);

      const fluteGain = ctx.createGain();
      fluteGain.gain.setValueAtTime(0.0001, now);
      fluteGain.gain.linearRampToValueAtTime(0.095, now + 0.04);
      fluteGain.gain.linearRampToValueAtTime(0.088, now + dur * 0.7);
      fluteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.032, now);

      const fluteNodes: AudioNode[] = [harmonicOsc, lfo, lfoGain, harmonicGain, fluteGain];
      mainOsc.connect(fluteGain);
      harmonicOsc.connect(harmonicGain);
      harmonicGain.connect(fluteGain);
      this.connectOutput(fluteGain, pan, 0.2, fluteNodes);
      this.autoDisconnectOnEnd(mainOsc, fluteNodes);

      const stopAt = now + dur + 0.05;
      mainOsc.start(now);
      harmonicOsc.start(now);
      lfo.start(now);
      mainOsc.stop(stopAt);
      harmonicOsc.stop(stopAt);
      lfo.stop(stopAt);
    } catch {
      // Safe no-op
    }
  }

  public playBoom(intensity = 1.0, pan = 0, burstType?: BurstType): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const power = clamp(intensity, 0.25, 1.8);
    const now = ctx.currentTime;

    // Salvo-aware polyphony & micro-stagger so simultaneous shells never phase-lock or clip
    this.recentBoomTimes = this.recentBoomTimes.filter((t) => now - t < BOOM_WINDOW_SEC);
    const recentCount = this.recentBoomTimes.length;
    this.recentBoomTimes.push(now);

    const delay =
      recentCount === 0
        ? 0
        : Math.min(0.042, recentCount * 0.011 + randomRange(0.002, 0.008));
    const start = now + delay;
    const salvoScale = 1 / Math.sqrt(1 + recentCount * 0.9);
    const effPower = power * salvoScale;

    const isGroundMega = !burstType && power >= 1.2 && recentCount === 0;
    const isDeep = isGroundMega || burstType === 'willow_crackle' || burstType === 'brocade_crown';
    const whiteBuf = this.getNoiseBuffer(ctx);
    const rumbleBuf = this.getRumbleBuffer(ctx);

    try {
      // Only the first 3 shells in a salvo window emit full crack + sub-bass + rolling rumble
      if (recentCount < 3) {
        this.duckMusicForBoom(effPower, start);

        // Layer 1 (0–28ms): supersonic initial crack / snap
        const crackDur = isGroundMega ? 0.036 : 0.028;
        const crackSrc = ctx.createBufferSource();
        crackSrc.buffer = whiteBuf;

        const crackBp = ctx.createBiquadFilter();
        crackBp.type = 'bandpass';
        crackBp.frequency.setValueAtTime(randomRange(1200, 2400), start);
        crackBp.Q.setValueAtTime(1.4, start);

        const crackGain = ctx.createGain();
        crackGain.gain.setValueAtTime(0.0001, start);
        crackGain.gain.linearRampToValueAtTime(Math.min(0.42, 0.28 * effPower), start + 0.002);
        crackGain.gain.exponentialRampToValueAtTime(0.0001, start + crackDur);

        const crackNodes: AudioNode[] = [crackBp, crackGain];
        crackSrc.connect(crackBp);
        if (isGroundMega) {
          const crackShaper = ctx.createWaveShaper();
          crackShaper.curve = this.heavyClipCurve;
          crackShaper.oversample = '2x';
          crackBp.connect(crackShaper);
          crackShaper.connect(crackGain);
          crackNodes.push(crackShaper);
        } else {
          crackBp.connect(crackGain);
        }
        this.connectOutput(crackGain, pan, isGroundMega ? 0.45 : 0.2, crackNodes);
        this.autoDisconnectOnEnd(crackSrc, crackNodes);
        crackSrc.start(start, randomRange(0, NOISE_DURATION_SEC - 0.1), crackDur + 0.01);
        crackSrc.stop(start + crackDur + 0.015);

        // Layer 2 (0–420ms): chest-punch sub shockwave (pitch-jittered ±7% to prevent phasing)
        const pitchJitter = randomRange(0.93, 1.07);
        const subStartFreq = (isDeep ? 110 : 135) * pitchJitter;
        const subEndFreq = (isDeep ? 24 : 26) * pitchJitter;
        const subDur = isGroundMega ? 0.56 : 0.4;

        const subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(subStartFreq, start);
        subOsc.frequency.exponentialRampToValueAtTime(subEndFreq, start + subDur * 0.85);

        const harmOsc = ctx.createOscillator();
        harmOsc.type = 'sine';
        harmOsc.frequency.setValueAtTime(subStartFreq * 2, start);
        harmOsc.frequency.exponentialRampToValueAtTime(subEndFreq * 2, start + subDur * 0.72);

        const harmGain = ctx.createGain();
        harmGain.gain.setValueAtTime(0.22, start);

        const subGain = ctx.createGain();
        subGain.gain.setValueAtTime(0.0001, start);
        subGain.gain.linearRampToValueAtTime(Math.min(0.54, 0.42 * effPower), start + 0.007);
        subGain.gain.exponentialRampToValueAtTime(0.0001, start + subDur);

        const subNodes: AudioNode[] = [harmOsc, harmGain, subGain];
        subOsc.connect(subGain);
        harmOsc.connect(harmGain);
        harmGain.connect(subGain);
        this.connectOutput(subGain, pan * 0.4, isGroundMega ? 0.32 : 0.16, subNodes);
        this.autoDisconnectOnEnd(subOsc, subNodes);

        subOsc.start(start);
        harmOsc.start(start);
        subOsc.stop(start + subDur + 0.04);
        harmOsc.stop(start + subDur + 0.04);

        // Layer 3 (25ms–1.5s): rolling thunder rumble into band-limited outdoor reverb
        const rumbleStart = start + 0.025;
        const rumbleDur = isGroundMega ? 1.5 : 0.98 + effPower * 0.22;
        const rumbleSrc = ctx.createBufferSource();
        rumbleSrc.buffer = rumbleBuf;

        const rumbleLp = ctx.createBiquadFilter();
        rumbleLp.type = 'lowpass';
        rumbleLp.frequency.setValueAtTime(isGroundMega ? 680 : 460, rumbleStart);
        rumbleLp.frequency.exponentialRampToValueAtTime(85, rumbleStart + rumbleDur * 0.9);
        rumbleLp.Q.setValueAtTime(0.85, rumbleStart);

        const rumbleGain = ctx.createGain();
        rumbleGain.gain.setValueAtTime(0.0001, rumbleStart);
        rumbleGain.gain.linearRampToValueAtTime(Math.min(0.44, 0.3 * effPower), rumbleStart + 0.02);
        rumbleGain.gain.exponentialRampToValueAtTime(0.0001, rumbleStart + rumbleDur);

        const rumbleNodes: AudioNode[] = [rumbleLp, rumbleGain];
        if (isGroundMega) {
          const rumbleShaper = ctx.createWaveShaper();
          rumbleShaper.curve = this.heavyClipCurve;
          rumbleShaper.oversample = '2x';
          rumbleSrc.connect(rumbleShaper);
          rumbleShaper.connect(rumbleLp);
          rumbleNodes.push(rumbleShaper);
        } else {
          rumbleSrc.connect(rumbleLp);
        }
        rumbleLp.connect(rumbleGain);

        const rumbleReverb = isGroundMega ? 0.58 : Math.min(0.42, 0.32 * effPower);
        this.connectOutput(rumbleGain, pan, rumbleReverb, rumbleNodes);
        this.autoDisconnectOnEnd(rumbleSrc, rumbleNodes);

        const rOffset = randomRange(0, Math.max(0.05, NOISE_DURATION_SEC - rumbleDur - 0.02));
        const rDur = Math.min(rumbleDur, NOISE_DURATION_SEC - 0.02);
        rumbleSrc.start(rumbleStart, rOffset, rDur + 0.01);
        rumbleSrc.stop(rumbleStart + rumbleDur + 0.03);
      }

      // Layer 4: burst-specific harmonic signature
      if (burstType === 'chrysanthemum') {
        const shimSrc = ctx.createBufferSource();
        shimSrc.buffer = whiteBuf;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(4500, start + 0.02);

        const shimGain = ctx.createGain();
        shimGain.gain.setValueAtTime(0.0001, start + 0.02);
        shimGain.gain.linearRampToValueAtTime(0.08 * effPower, start + 0.04);
        shimGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);

        const shimNodes: AudioNode[] = [hp, shimGain];
        shimSrc.connect(hp);
        hp.connect(shimGain);
        this.connectOutput(shimGain, pan, 0.38, shimNodes);
        this.autoDisconnectOnEnd(shimSrc, shimNodes);
        shimSrc.start(start + 0.02, randomRange(0, NOISE_DURATION_SEC - 0.25), 0.2);
        shimSrc.stop(start + 0.22);
      } else if (burstType === 'palm_glitter' || burstType === 'brocade_crown') {
        // Crisp sparkling silver-gold / champagne high-shimmer hiss tail
        const shimSrc = ctx.createBufferSource();
        shimSrc.buffer = whiteBuf;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(burstType === 'brocade_crown' ? 4800 : 5200, start + 0.015);
        hp.Q.setValueAtTime(1.1, start + 0.015);

        const shimGain = ctx.createGain();
        shimGain.gain.setValueAtTime(0.0001, start + 0.015);
        shimGain.gain.linearRampToValueAtTime(
          (burstType === 'brocade_crown' ? 0.085 : 0.1) * effPower,
          start + 0.045,
        );
        shimGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.56);

        const shimNodes: AudioNode[] = [hp, shimGain];
        shimSrc.connect(hp);
        hp.connect(shimGain);
        this.connectOutput(shimGain, pan, 0.44, shimNodes);
        this.autoDisconnectOnEnd(shimSrc, shimNodes);
        shimSrc.start(start + 0.015, randomRange(0, NOISE_DURATION_SEC - 0.65), 0.58);
        shimSrc.stop(start + 0.6);
      } else if (burstType === 'double_ring') {
        // Subtle crystalline sine pair shimmer for Saturn double rings
        const ringBus = ctx.createGain();
        ringBus.gain.setValueAtTime(0.0001, start + 0.01);
        ringBus.gain.linearRampToValueAtTime(0.022 * salvoScale, start + 0.045);
        ringBus.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
        const ringNodes: AudioNode[] = [ringBus];
        this.connectOutput(ringBus, pan, 0.42, ringNodes);

        [784.0, 1174.66].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start + 0.01);
          osc.connect(ringBus);
          this.autoDisconnectOnEnd(osc, idx === 0 ? ringNodes : []);
          osc.start(start + 0.01);
          osc.stop(start + 0.35);
        });
      } else if (
        burstType === 'claude_starburst' ||
        burstType === 'digit_2' ||
        burstType === 'digit_0' ||
        burstType === 'digit_7'
      ) {
        // Delicate warm major triad bloom echoing gently through the Manila sky
        const triad = [523.25, 659.25, 783.99];
        const bloomBus = ctx.createGain();
        bloomBus.gain.setValueAtTime(0.0001, start + 0.01);
        bloomBus.gain.linearRampToValueAtTime(0.036 * salvoScale, start + 0.08);
        bloomBus.gain.exponentialRampToValueAtTime(0.0001, start + 0.54);
        const bloomNodes: AudioNode[] = [bloomBus];
        this.connectOutput(bloomBus, pan, 0.55, bloomNodes);

        triad.forEach((freq, idx) => {
          const voice = ctx.createOscillator();
          voice.type = 'sine';
          voice.frequency.setValueAtTime(freq, start + 0.01);
          voice.connect(bloomBus);
          if (idx === 0) {
            this.autoDisconnectOnEnd(voice, bloomNodes);
          } else {
            this.autoDisconnectOnEnd(voice, []);
          }
          voice.start(start + 0.01);
          voice.stop(start + 0.58);
        });
      }

      // Ground mega-detonation debris rattle bursts (only for isolated dashboard ground blast)
      if (isGroundMega) {
        const debrisCount = 5;
        for (let i = 0; i < debrisCount; i++) {
          const dDelay = 0.09 + i * randomRange(0.055, 0.11);
          const dur = randomRange(0.025, 0.065);
          const dStart = start + dDelay;

          const dSrc = ctx.createBufferSource();
          dSrc.buffer = whiteBuf;

          const dBp = ctx.createBiquadFilter();
          dBp.type = 'bandpass';
          dBp.frequency.setValueAtTime(randomRange(750, 2900), dStart);
          dBp.Q.setValueAtTime(randomRange(1.5, 3.0), dStart);

          const dGain = ctx.createGain();
          dGain.gain.setValueAtTime(0.0001, dStart);
          dGain.gain.linearRampToValueAtTime(randomRange(0.1, 0.2), dStart + 0.004);
          dGain.gain.exponentialRampToValueAtTime(0.0001, dStart + dur);

          const dNodes: AudioNode[] = [dBp, dGain];
          dSrc.connect(dBp);
          dBp.connect(dGain);
          this.connectOutput(dGain, clamp(pan + randomRange(-0.55, 0.55), -0.9, 0.9), 0.38, dNodes);
          this.autoDisconnectOnEnd(dSrc, dNodes);
          dSrc.start(dStart, randomRange(0, NOISE_DURATION_SEC - 0.12), dur + 0.01);
          dSrc.stop(dStart + dur + 0.02);
        }
      }
    } catch {
      // Safe no-op
    }
  }

  public playCrackleCluster(count = 24, spreadSec = 0.85, pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const available = Math.max(0, MAX_ACTIVE_CRACKLES - this.activeCrackleVoices);
    if (available <= 2) return;

    const requested = clamp(Math.round(count), 1, Math.min(MAX_ACTIVE_CRACKLES, 12));
    const total = Math.min(requested, available);
    const now = ctx.currentTime;
    const buffer = this.getNoiseBuffer(ctx);

    // Organic sawa/watusi dragon-egg cluster centers
    const centers = [
      randomRange(0.05, 0.35),
      randomRange(0.32, 0.68),
      randomRange(0.62, 0.95),
    ];

    for (let i = 0; i < total; i++) {
      const center = centers[i % centers.length];
      const frac = clamp(center + randomRange(-0.18, 0.18), 0, 1);
      const delay = frac * spreadSec;
      const dur = randomRange(0.008, 0.022);
      const startAt = now + delay;
      const offset = randomRange(0, Math.max(0.1, NOISE_DURATION_SEC - dur - 0.05));

      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randomRange(2400, 7500), startAt);
        bp.Q.setValueAtTime(randomRange(2.4, 4.6), startAt);

        const gain = ctx.createGain();
        const peak = randomRange(0.055, 0.125);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(peak, startAt + 0.001);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

        const disposables: AudioNode[] = [bp, gain];
        src.connect(bp);
        bp.connect(gain);
        const popPan = clamp(pan + randomRange(-0.45, 0.45), -0.95, 0.95);
        this.connectOutput(gain, popPan, 0.18, disposables);

        this.activeCrackleVoices += 1;
        this.autoDisconnectOnEnd(src, disposables, () => {
          this.activeCrackleVoices = Math.max(0, this.activeCrackleVoices - 1);
        });

        src.start(startAt, offset, dur + 0.008);
        src.stop(startAt + dur + 0.012);
      } catch {
        // Ignore individual crackle error
      }
    }
  }

  public playGlassShatter(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const whiteBuf = this.getNoiseBuffer(ctx);

    try {
      // Sharp impact crack (2800Hz bandpass noise, 35ms)
      const impactSrc = ctx.createBufferSource();
      impactSrc.buffer = whiteBuf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2800, now);
      bp.Q.setValueAtTime(1.6, now);

      const impactGain = ctx.createGain();
      impactGain.gain.setValueAtTime(0.0001, now);
      impactGain.gain.linearRampToValueAtTime(0.42, now + 0.002);
      impactGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

      impactSrc.connect(bp);
      bp.connect(impactGain);
      this.connectOutput(impactGain, pan, 0.35);
      impactSrc.start(now, randomRange(0, NOISE_DURATION_SEC - 0.1), 0.045);
      impactSrc.stop(now + 0.05);

      // 14–18 cascading crystalline glass-shard pings
      const shardCount = Math.floor(randomRange(14, 19));
      for (let i = 0; i < shardCount; i++) {
        const delay = randomRange(0.015, 0.32);
        const dur = randomRange(0.03, 0.14);
        const startAt = now + delay;
        const freq = randomRange(2400, 7600);

        const osc = ctx.createOscillator();
        osc.type = i % 3 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, startAt);
        osc.frequency.exponentialRampToValueAtTime(freq * randomRange(0.94, 1.03), startAt + dur);

        const gain = ctx.createGain();
        const peak = randomRange(0.04, 0.11) * (1 - delay * 1.4);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(Math.max(0.015, peak), startAt + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

        osc.connect(gain);
        const shardPan = clamp(pan + randomRange(-0.65, 0.65), -0.95, 0.95);
        this.connectOutput(gain, shardPan, 0.35);
        osc.start(startAt);
        osc.stop(startAt + dur + 0.015);
      }
    } catch {
      // Safe no-op
    }
  }

  public stopCarAlarm(): void {
    for (const id of this.alarmTimers) {
      window.clearTimeout(id);
    }
    this.alarmTimers = [];

    const bus = this.alarmBus;
    const oscs = this.alarmOscs;
    const nodes = this.alarmNodes;
    this.alarmBus = null;
    this.alarmOscs = [];
    this.alarmNodes = [];

    if (!bus && oscs.length === 0) return;

    const ctx = this.ctx;
    if (ctx && bus) {
      const now = ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
        bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      } catch {
        // Safe no-op
      }
    }

    for (const osc of oscs) {
      try {
        osc.stop(ctx ? ctx.currentTime + 0.03 : 0);
      } catch {
        // Already stopped
      }
    }

    window.setTimeout(() => {
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // Safe cleanup
        }
      }
      try {
        bus?.disconnect();
      } catch {
        // Safe cleanup
      }
    }, 60);
  }

  public playCarAlarm(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    this.stopCarAlarm();

    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(1.0, now);

    // Resonant horn bandpass (1250Hz, Q 2.4) -> distance low-pass (2400Hz)
    const hornBp = ctx.createBiquadFilter();
    hornBp.type = 'bandpass';
    hornBp.frequency.setValueAtTime(1250, now);
    hornBp.Q.setValueAtTime(2.4, now);

    const distLp = ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.setValueAtTime(2400, now);
    distLp.Q.setValueAtTime(0.7, now);

    bus.connect(hornBp);
    hornBp.connect(distLp);
    this.connectOutput(distLp, 0.52, 0.75);

    this.alarmBus = bus;
    this.alarmNodes = [hornBp, distLp];
    this.alarmOscs = [];

    const addDualToneOsc = (
      startAt: number,
      dur: number,
      peak: number,
      pitchFn: (osc: OscillatorNode, detuned: OscillatorNode) => void,
    ) => {
      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      pitchFn(oscA, oscB);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(peak, startAt + 0.012);
      g.gain.linearRampToValueAtTime(peak * 0.88, startAt + Math.max(0.02, dur * 0.8));
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

      const bMix = ctx.createGain();
      bMix.gain.value = 0.65;

      oscA.connect(g);
      oscB.connect(bMix);
      bMix.connect(g);
      g.connect(bus);

      oscA.start(startAt);
      oscB.start(startAt);
      oscA.stop(startAt + dur + 0.02);
      oscB.stop(startAt + dur + 0.02);

      this.alarmOscs.push(oscA, oscB);
      this.alarmNodes.push(g, bMix);
    };

    try {
      // Phrase 1 (0.00 - 1.05s): 3 fast Toyota/Cobra "WEE-OOH" sweeps
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.34;
        const dur = 0.31;
        addDualToneOsc(t, dur, 0.09, (a, b) => {
          a.frequency.setValueAtTime(720, t);
          a.frequency.exponentialRampToValueAtTime(1420, t + 0.14);
          a.frequency.exponentialRampToValueAtTime(700, t + dur);

          b.frequency.setValueAtTime(726, t);
          b.frequency.exponentialRampToValueAtTime(1412, t + 0.14);
          b.frequency.exponentialRampToValueAtTime(708, t + dur);
        });
      }

      // Phrase 2 (1.16 - 2.02s): 4 staccato "BEEP-BEEP-BEEP-BEEP" chirps
      for (let i = 0; i < 4; i++) {
        const t = now + 1.16 + i * 0.21;
        const dur = 0.14;
        addDualToneOsc(t, dur, 0.085, (a, b) => {
          a.frequency.setValueAtTime(1050, t);
          a.frequency.linearRampToValueAtTime(1320, t + dur);

          b.frequency.setValueAtTime(1058, t);
          b.frequency.linearRampToValueAtTime(1312, t + dur);
        });
      }

      // Phrase 3 (2.18 - 3.20s): 2 fading "WEE-OOH" sweeps
      for (let i = 0; i < 2; i++) {
        const t = now + 2.18 + i * 0.46;
        const dur = 0.4;
        const fade = i === 0 ? 0.072 : 0.044;
        addDualToneOsc(t, dur, fade, (a, b) => {
          a.frequency.setValueAtTime(740, t);
          a.frequency.exponentialRampToValueAtTime(1390, t + 0.18);
          a.frequency.exponentialRampToValueAtTime(680, t + dur);

          b.frequency.setValueAtTime(748, t);
          b.frequency.exponentialRampToValueAtTime(1382, t + 0.18);
          b.frequency.exponentialRampToValueAtTime(686, t + dur);
        });
      }

      const cleanupId = window.setTimeout(() => {
        if (this.alarmBus === bus) {
          this.stopCarAlarm();
        }
      }, 3400);
      this.alarmTimers.push(cleanupId);
    } catch {
      // Safe no-op
    }
  }

  public playErrorBeep(variant: 'warn' | 'fatal' = 'warn'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    try {
      if (variant === 'warn') {
        const blips = [
          { freq: 620, start: 0, dur: 0.065 },
          { freq: 520, start: 0.095, dur: 0.075 },
        ];
        for (const b of blips) {
          const t = now + b.start;
          const osc = ctx.createOscillator();
          osc.type = 'square';
          osc.frequency.setValueAtTime(b.freq, t);

          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(2000, t);

          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(0.11, t + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + b.dur);

          osc.connect(lp);
          lp.connect(gain);
          this.connectOutput(gain, 0, 0.08);

          osc.start(t);
          osc.stop(t + b.dur + 0.02);
        }
      } else {
        const dur = 0.34;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + dur);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(950, now);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.22, now + 0.008);
        gain.gain.linearRampToValueAtTime(0.19, now + dur * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(lp);
        lp.connect(gain);
        this.connectOutput(gain, 0, 0.1);

        osc.start(now);
        osc.stop(now + dur + 0.03);
      }
    } catch {
      // Safe no-op
    }
  }

  private ensureMusicBusOpen(ctx: AudioContext): void {
    if (this.musicBusOpen) return;
    this.musicBusOpen = true;
    const now = ctx.currentTime;

    if (this.musicGain) {
      try {
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, now);
        this.musicGain.gain.linearRampToValueAtTime(MUSIC_BUS_GAIN, now + 0.015);
      } catch {
        this.musicGain.gain.value = MUSIC_BUS_GAIN;
      }
    }
    if (this.musicDuckGain) {
      try {
        this.musicDuckGain.gain.cancelScheduledValues(now);
        this.musicDuckGain.gain.setValueAtTime(1.0, now);
      } catch {
        this.musicDuckGain.gain.value = 1.0;
      }
    }
    if (this.musicWetGain) {
      try {
        this.musicWetGain.gain.cancelScheduledValues(now);
        this.musicWetGain.gain.setValueAtTime(this.musicWetGain.gain.value, now);
        this.musicWetGain.gain.linearRampToValueAtTime(MUSIC_WET_GAIN, now + 0.015);
      } catch {
        this.musicWetGain.gain.value = MUSIC_WET_GAIN;
      }
    }
  }

  private trackMusicSource(node: AudioScheduledSourceNode, disposables?: AudioNode[]): void {
    this.musicNodes.add(node);
    node.onended = () => {
      node.onended = null;
      this.musicNodes.delete(node);
      try {
        node.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
      if (disposables) {
        for (const n of disposables) {
          try {
            n.disconnect();
          } catch {
            // Ignore already-disconnected nodes
          }
        }
      }
    };
  }

  private connectMusicOutput(
    node: AudioNode,
    pan = 0,
    reverbAmount = 0.25,
    disposables?: AudioNode[],
  ): void {
    const ctx = this.ctx;
    const dest = this.musicGain ?? this.dryBus ?? this.compressor;
    if (!ctx || !dest) return;

    let outNode: AudioNode = node;
    const clampedPan = clamp(pan, -0.95, 0.95);

    if (clampedPan !== 0 && typeof ctx.createStereoPanner === 'function') {
      try {
        const panner = ctx.createStereoPanner();
        panner.pan.value = clampedPan;
        node.connect(panner);
        outNode = panner;
        disposables?.push(panner);
      } catch {
        outNode = node;
      }
    }

    outNode.connect(dest);

    if (this.musicWetGain && reverbAmount > 0.005) {
      try {
        const wet = ctx.createGain();
        wet.gain.value = clamp(reverbAmount, 0, 1.0);
        outNode.connect(wet);
        wet.connect(this.musicWetGain);
        disposables?.push(wet);
      } catch {
        // Keep dry music path active
      }
    }
  }

  public getAudioTime(): number | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx.currentTime;
  }

  public playSynthKick(atTime: number, gain = 0.42): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    try {
      // Punchy festival kick sine (135Hz -> 42Hz)
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      const gNodes: AudioNode[] = [g];
      osc.connect(g);
      this.connectMusicOutput(g, 0, 0.08, gNodes);
      this.trackMusicSource(osc, gNodes);
      osc.start(t);
      osc.stop(t + 0.26);

      // Short 8ms click transient
      const click = ctx.createOscillator();
      click.type = 'triangle';
      click.frequency.setValueAtTime(980, t);
      click.frequency.exponentialRampToValueAtTime(180, t + 0.008);

      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(gain * 0.32, t);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.01);

      const clickNodes: AudioNode[] = [clickGain];
      click.connect(clickGain);
      this.connectMusicOutput(clickGain, 0, 0.04, clickNodes);
      this.trackMusicSource(click, clickNodes);
      click.start(t);
      click.stop(t + 0.014);
    } catch {
      // Safe no-op
    }
  }

  public playSynthSnare(atTime: number, gain = 0.24): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    try {
      // Crisp white-noise snap
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getNoiseBuffer(ctx);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1400, t);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2800, t);
      bp.Q.setValueAtTime(0.9, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(gain, t + 0.003);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      const nNodes: AudioNode[] = [hp, bp, nGain];
      noiseSrc.connect(hp);
      hp.connect(bp);
      bp.connect(nGain);
      this.connectMusicOutput(nGain, randomRange(-0.1, 0.1), 0.24, nNodes);
      this.trackMusicSource(noiseSrc, nNodes);
      noiseSrc.start(t, randomRange(0, NOISE_DURATION_SEC - 0.2), 0.16);
      noiseSrc.stop(t + 0.17);

      // Warm 195Hz snare body tone
      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(195, t);
      body.frequency.exponentialRampToValueAtTime(125, t + 0.075);

      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(gain * 0.55, t);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);

      const bNodes: AudioNode[] = [bGain];
      body.connect(bGain);
      this.connectMusicOutput(bGain, 0, 0.12, bNodes);
      this.trackMusicSource(body, bNodes);
      body.start(t);
      body.stop(t + 0.11);
    } catch {
      // Safe no-op
    }
  }

  public playSynthPad(
    atTime: number,
    freqs: readonly number[],
    durationSec: number,
    gain = 0.14,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || freqs.length === 0) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    const dur = Math.max(0.25, durationSec);
    const perVoice = gain / Math.max(1, freqs.length * 1.35);

    try {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1200, t);
      lp.Q.setValueAtTime(0.8, t);

      const env = ctx.createGain();
      const attack = Math.min(0.32, dur * 0.25);
      const release = Math.min(0.55, dur * 0.35);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(1.0, t + attack);
      env.gain.linearRampToValueAtTime(0.92, Math.max(t + attack, t + dur - release));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const disposables: AudioNode[] = [lp, env];
      lp.connect(env);
      this.connectMusicOutput(env, 0, 0.42, disposables);

      const useSimpleVoice = freqs.length >= 5;
      freqs.forEach((freq, idx) => {
        const oscTri = ctx.createOscillator();
        oscTri.type = 'triangle';
        oscTri.frequency.setValueAtTime(freq, t);
        oscTri.detune.setValueAtTime((idx % 2 === 0 ? -1 : 1) * 5, t);

        const vGain = ctx.createGain();
        vGain.gain.value = perVoice;
        oscTri.connect(vGain);
        vGain.connect(lp);

        if (useSimpleVoice) {
          this.trackMusicSource(oscTri, idx === 0 ? [...disposables, vGain] : [vGain]);
          oscTri.start(t);
          oscTri.stop(t + dur + 0.04);
        } else {
          const oscSaw = ctx.createOscillator();
          oscSaw.type = 'sawtooth';
          oscSaw.frequency.setValueAtTime(freq, t);
          oscSaw.detune.setValueAtTime((idx % 2 === 0 ? 1 : -1) * 6, t);

          const sawGain = ctx.createGain();
          sawGain.gain.value = 0.24;

          oscSaw.connect(sawGain);
          sawGain.connect(vGain);

          this.trackMusicSource(oscTri, idx === 0 ? [...disposables, vGain, sawGain] : [vGain, sawGain]);
          this.trackMusicSource(oscSaw);
          oscTri.start(t);
          oscSaw.start(t);
          oscTri.stop(t + dur + 0.04);
          oscSaw.stop(t + dur + 0.04);
        }
      });
    } catch {
      // Safe no-op
    }
  }

  public playSynthArp(
    atTime: number,
    freq: number,
    durationSec: number,
    pan = 0,
    gain = 0.11,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    const dur = Math.max(0.08, durationSec);

    try {
      const fund = ctx.createOscillator();
      fund.type = 'triangle';
      fund.frequency.setValueAtTime(freq, t);

      const bell = ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, t);

      const bellGain = ctx.createGain();
      bellGain.gain.setValueAtTime(0.32, t);
      bellGain.gain.exponentialRampToValueAtTime(0.01, t + Math.min(dur, 0.18));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const arpNodes: AudioNode[] = [bellGain, env];
      fund.connect(env);
      bell.connect(bellGain);
      bellGain.connect(env);
      this.connectMusicOutput(env, pan, 0.35, arpNodes);

      this.trackMusicSource(fund, arpNodes);
      this.trackMusicSource(bell);
      fund.start(t);
      bell.start(t);
      fund.stop(t + dur + 0.03);
      bell.stop(t + dur + 0.03);
    } catch {
      // Safe no-op
    }
  }

  public playSynthBrass(
    atTime: number,
    freqs: readonly number[],
    durationSec: number,
    gain = 0.16,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || freqs.length === 0) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    const dur = Math.max(0.16, durationSec);
    const perVoice = gain / Math.max(1, freqs.length * 1.4);

    try {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(650, t);
      lp.frequency.exponentialRampToValueAtTime(2200, t + Math.min(0.075, dur * 0.25));
      lp.frequency.exponentialRampToValueAtTime(1150, t + dur);
      lp.Q.setValueAtTime(0.95, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(1.0, t + 0.025);
      env.gain.linearRampToValueAtTime(0.84, Math.max(t + 0.05, t + dur * 0.72));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const disposables: AudioNode[] = [lp, env];
      lp.connect(env);
      this.connectMusicOutput(env, 0, 0.36, disposables);

      freqs.forEach((freq, idx) => {
        [-7, 7].forEach((detune, dIdx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          osc.detune.setValueAtTime(detune + (idx % 2 === 0 ? 1 : -1), t);

          const vg = ctx.createGain();
          vg.gain.value = perVoice * 0.55;

          osc.connect(vg);
          vg.connect(lp);
          this.trackMusicSource(osc, idx === 0 && dIdx === 0 ? [...disposables, vg] : [vg]);
          osc.start(t);
          osc.stop(t + dur + 0.04);
        });
      });
    } catch {
      // Safe no-op
    }
  }

  public playCymbalSwell(atTime: number, durationSec: number, gain = 0.14): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    const dur = Math.max(0.3, durationSec);

    try {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, t);
      hp.frequency.exponentialRampToValueAtTime(6500, t + dur);
      hp.Q.setValueAtTime(0.9, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain, t + dur * 0.88);
      env.gain.linearRampToValueAtTime(0.0001, t + dur + 0.12);

      const cymNodes: AudioNode[] = [hp, env];
      src.connect(hp);
      hp.connect(env);
      this.connectMusicOutput(env, 0, 0.4, cymNodes);
      this.trackMusicSource(src, cymNodes);
      src.start(t, randomRange(0, NOISE_DURATION_SEC * 0.4));
      src.stop(t + dur + 0.14);
    } catch {
      // Safe no-op
    }
  }

  public playSynthTimpani(atTime: number, freq = 65.4, gain = 0.45): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    try {
      // Kettle sine pitch drop (1.38x -> 1x over 90ms)
      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(freq * 1.38, t);
      body.frequency.exponentialRampToValueAtTime(freq, t + 0.09);

      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(gain, t + 0.006);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);

      const bNodes: AudioNode[] = [bGain];
      body.connect(bGain);
      this.connectMusicOutput(bGain, randomRange(-0.18, 0.18), 0.55, bNodes);
      this.trackMusicSource(body, bNodes);
      body.start(t);
      body.stop(t + 0.76);

      // Inharmonic kettle overtones (1.5x, 1.99x)
      for (const mult of [1.5, 1.99]) {
        const ot = ctx.createOscillator();
        ot.type = 'triangle';
        ot.frequency.setValueAtTime(freq * mult * 1.06, t);
        ot.frequency.exponentialRampToValueAtTime(freq * mult, t + 0.08);

        const otGain = ctx.createGain();
        otGain.gain.setValueAtTime(0.0001, t);
        otGain.gain.linearRampToValueAtTime(gain * (mult < 1.8 ? 0.22 : 0.14), t + 0.005);
        otGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

        const otNodes: AudioNode[] = [otGain];
        ot.connect(otGain);
        this.connectMusicOutput(otGain, randomRange(-0.18, 0.18), 0.55, otNodes);
        this.trackMusicSource(ot, otNodes);
        ot.start(t);
        ot.stop(t + 0.46);
      }

      // Soft mallet impact noise (bandpass 320Hz, 25ms)
      const mallet = ctx.createBufferSource();
      mallet.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, t);
      bp.Q.setValueAtTime(1.5, t);

      const mGain = ctx.createGain();
      mGain.gain.setValueAtTime(0.0001, t);
      mGain.gain.linearRampToValueAtTime(gain * 0.18, t + 0.003);
      mGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);

      const mNodes: AudioNode[] = [bp, mGain];
      mallet.connect(bp);
      bp.connect(mGain);
      this.connectMusicOutput(mGain, 0, 0.45, mNodes);
      this.trackMusicSource(mallet, mNodes);
      mallet.start(t, randomRange(0, NOISE_DURATION_SEC - 0.1), 0.035);
      mallet.stop(t + 0.045);
    } catch {
      // Safe no-op
    }
  }

  public playSynthStrings(
    atTime: number,
    freqs: readonly number[],
    durationSec: number,
    gain = 0.15,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || freqs.length === 0) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    const dur = Math.max(0.4, durationSec);
    const perVoice = gain / Math.max(1, freqs.length * 1.9);

    try {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, t);
      lp.frequency.exponentialRampToValueAtTime(2150, t + dur * 0.45);
      lp.frequency.exponentialRampToValueAtTime(1200, t + dur);
      lp.Q.setValueAtTime(0.75, t);

      const env = ctx.createGain();
      const attack = Math.min(0.48, dur * 0.28);
      const release = Math.min(0.65, dur * 0.32);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(1.0, t + attack);
      env.gain.linearRampToValueAtTime(0.92, Math.max(t + attack, t + dur - release));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      // Gentle 5.2Hz ensemble vibrato
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(5.2, t);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(6.0, t); // cents detune modulation
      lfo.connect(lfoGain);
      this.trackMusicSource(lfo, [lfoGain]);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);

      const disposables: AudioNode[] = [lp, env];
      lp.connect(env);
      this.connectMusicOutput(env, 0, 0.48, disposables);

      // Shared L/R ensemble buses to reduce panner/oscillator count in Acts III–IV
      const hasStereo = typeof ctx.createStereoPanner === 'function';
      const busL = hasStereo ? ctx.createStereoPanner() : lp;
      const busR = hasStereo ? ctx.createStereoPanner() : lp;
      if (hasStereo) {
        (busL as StereoPannerNode).pan.value = -0.35;
        (busR as StereoPannerNode).pan.value = 0.35;
        busL.connect(lp);
        busR.connect(lp);
        disposables.push(busL, busR);
      }

      // 2 gently detuned voices per note (triangle + sawtooth) instead of 3
      const detunes = [-6, 6];
      freqs.forEach((freq, fIdx) => {
        const destBus = fIdx % 2 === 0 ? busL : busR;
        detunes.forEach((det, dIdx) => {
          const osc = ctx.createOscillator();
          osc.type = dIdx === 0 ? 'triangle' : 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          osc.detune.setValueAtTime(det, t);
          lfoGain.connect(osc.detune);

          const vg = ctx.createGain();
          vg.gain.value = perVoice * (dIdx === 0 ? 1.1 : 0.65);

          osc.connect(vg);
          vg.connect(destBus);
          this.trackMusicSource(osc, fIdx === 0 && dIdx === 0 ? [...disposables, vg] : [vg]);
          osc.start(t);
          osc.stop(t + dur + 0.05);
        });
      });
    } catch {
      // Safe no-op
    }
  }

  public playCrowdOooh(atTime: number, durationSec = 2.4, gain = 0.14): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.ensureMusicBusOpen(ctx);

    const t = Math.max(ctx.currentTime, atTime);
    const dur = Math.max(0.9, durationSec);
    const whiteBuf = this.getNoiseBuffer(ctx);

    try {
      // Warm Manila Bay waterfront crowd "OOOH!" -> "AAAH!" via 3 parallel formant bandpasses
      const formants = [
        { start: 320, end: 560, q: 2.6, amp: 1.0 },
        { start: 760, end: 1120, q: 3.0, amp: 0.72 },
        { start: 2400, end: 2600, q: 3.4, amp: 0.25 },
      ];

      const envAt = (g: GainNode) => {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain * 0.55, t + dur * 0.24);
        g.gain.linearRampToValueAtTime(gain * 0.48, t + dur * 0.58);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      };

      // Left & right crowd texture noise sources panned wide in stereo
      for (const pan of [-0.52, 0.52]) {
        const src = ctx.createBufferSource();
        src.buffer = whiteBuf;
        src.loop = true;

        const smoothLp = ctx.createBiquadFilter();
        smoothLp.type = 'lowpass';
        smoothLp.frequency.setValueAtTime(3000, t);
        smoothLp.Q.setValueAtTime(0.7, t);

        const sideBus = ctx.createGain();
        envAt(sideBus);
        const sideNodes: AudioNode[] = [smoothLp, sideBus];
        smoothLp.connect(sideBus);
        this.connectMusicOutput(sideBus, pan, 0.58, sideNodes);

        formants.forEach((f) => {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(f.start, t);
          bp.frequency.exponentialRampToValueAtTime(f.end, t + dur * 0.55);
          bp.Q.setValueAtTime(f.q, t);

          const fg = ctx.createGain();
          fg.gain.value = f.amp;

          src.connect(bp);
          bp.connect(fg);
          fg.connect(smoothLp);
          sideNodes.push(bp, fg);
        });

        this.trackMusicSource(src, sideNodes);
        src.start(t, randomRange(0, NOISE_DURATION_SEC * 0.5));
        src.stop(t + dur + 0.05);
      }

      // Soft distant applause murmur layered lightly behind the swell
      const appSrc = ctx.createBufferSource();
      appSrc.buffer = whiteBuf;
      appSrc.loop = true;

      const appBp = ctx.createBiquadFilter();
      appBp.type = 'bandpass';
      appBp.frequency.setValueAtTime(1650, t);
      appBp.Q.setValueAtTime(0.85, t);

      const appGain = ctx.createGain();
      appGain.gain.setValueAtTime(0.0001, t + dur * 0.15);
      appGain.gain.linearRampToValueAtTime(gain * 0.24, t + dur * 0.45);
      appGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const appNodes: AudioNode[] = [appBp, appGain];
      appSrc.connect(appBp);
      appBp.connect(appGain);
      this.connectMusicOutput(appGain, 0, 0.58, appNodes);
      this.trackMusicSource(appSrc, appNodes);
      appSrc.start(t, randomRange(0, NOISE_DURATION_SEC * 0.4));
      appSrc.stop(t + dur + 0.05);
    } catch {
      // Safe no-op
    }
  }

  public stopPyromusicalAudio(): void {
    this.musicBusOpen = false;
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;

    if (ctx && this.musicGain) {
      try {
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(Math.max(0.0001, this.musicGain.gain.value), now);
        this.musicGain.gain.linearRampToValueAtTime(0, now + 0.02);
      } catch {
        this.musicGain.gain.value = 0;
      }
    }
    if (ctx && this.musicDuckGain) {
      try {
        this.musicDuckGain.gain.cancelScheduledValues(now);
        this.musicDuckGain.gain.setValueAtTime(1.0, now);
      } catch {
        this.musicDuckGain.gain.value = 1.0;
      }
    }
    if (ctx && this.musicWetGain) {
      try {
        this.musicWetGain.gain.cancelScheduledValues(now);
        this.musicWetGain.gain.setValueAtTime(Math.max(0.0001, this.musicWetGain.gain.value), now);
        this.musicWetGain.gain.linearRampToValueAtTime(0, now + 0.02);
      } catch {
        this.musicWetGain.gain.value = 0;
      }
    }

    const active = Array.from(this.musicNodes);
    this.musicNodes.clear();

    for (const node of active) {
      try {
        const cleanup = node.onended;
        node.onended = null;
        node.stop(ctx ? now + 0.025 : 0);
        if (cleanup) {
          window.setTimeout(() => {
            try {
              cleanup.call(node, new Event('ended'));
            } catch {
              // Safe cleanup
            }
          }, 45);
        }
      } catch {
        // Already stopped or never started
      }
      window.setTimeout(() => {
        try {
          node.disconnect();
        } catch {
          // Safe cleanup
        }
      }, 50);
    }
  }
}

export const soundEngine = new SoundEngine();
