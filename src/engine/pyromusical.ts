import { soundEngine } from './audio';
import {
  getYear2027Layout,
  ROCKET_HANG_MS,
  type BurstType,
  type PyromusicalState,
  type RocketLaunchOptions,
} from './types';

export interface PyromusicalLauncher {
  launchRocket: (
    targetX: number,
    targetY: number,
    forcedType?: BurstType,
    options?: RocketLaunchOptions,
  ) => void;
}

interface FireworkCue {
  id: number;
  targetBeat: number;
  bargeIndex: number; // 0..4
  targetXNorm: number;
  targetYNorm: number;
  type: BurstType;
  flightMs: number;
  boomIntensity: number;
  year2027DigitIndex?: 0 | 1 | 2 | 3;
}

const BPM = 128;
const BEAT_SEC = 60 / BPM; // 0.46875s per beat
const TOTAL_BEATS = 64; // 16 bars, ~30s
const TAIL_SEC = 4.4;
const SHOW_DURATION_SEC = TOTAL_BEATS * BEAT_SEC + TAIL_SEC;
const SCHEDULER_INTERVAL_MS = 35;
const LOOKAHEAD_SEC = 0.2;

// 5 virtual Manila Bay launch barges
const BARGE_X = [0.14, 0.32, 0.5, 0.68, 0.86] as const;

const ACTS = [
  { startBeat: 0, title: 'Act I · Manila Bay Overture' },
  { startBeat: 16, title: 'Act II · Barge Fan Choreography' },
  { startBeat: 32, title: 'Act III · Claude Starburst Crescendo' },
  { startBeat: 48, title: 'Act IV · Goodbye Production Finale' },
] as const;

const CHORDS = {
  C: [261.63, 329.63, 392.0, 523.25],
  G: [196.0, 246.94, 293.66, 392.0],
  Am: [220.0, 261.63, 329.63, 440.0],
  F: [174.61, 220.0, 261.63, 349.23],
} as const;

const CHORD_BRASS = {
  C: [261.63, 329.63, 392.0, 523.25],
  G: [293.66, 392.0, 493.88],
  Am: [220.0, 261.63, 329.63, 440.0],
  F: [261.63, 349.23, 440.0],
} as const;

const ARP_PATTERNS = {
  C: [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 523.25, 659.25],
  G: [392.0, 493.88, 587.33, 783.99, 587.33, 493.88, 392.0, 587.33],
  Am: [440.0, 523.25, 659.25, 880.0, 659.25, 523.25, 440.0, 659.25],
  F: [349.23, 440.0, 523.25, 698.46, 523.25, 440.0, 349.23, 523.25],
} as const;

type ChordName = keyof typeof CHORDS;

const BAR_PROGRESSIONS: readonly ChordName[] = [
  // Act I: C - G - Am - F
  'C', 'G', 'Am', 'F',
  // Act II: Am - F - C - G
  'Am', 'F', 'C', 'G',
  // Act III: F - G - Am - G
  'F', 'G', 'Am', 'G',
  // Act IV: C - G - Am - C (Grand tonic resolution on bar 15 / beat 60!)
  'C', 'G', 'Am', 'C',
];

const IDLE_STATE: PyromusicalState = {
  playing: false,
  actIndex: 0,
  actTitle: '',
  progress: 0,
  beat: 0,
};

function getActForBeat(beat: number): { index: number; title: string } {
  if (beat >= 48) return { index: 3, title: ACTS[3].title };
  if (beat >= 32) return { index: 2, title: ACTS[2].title };
  if (beat >= 16) return { index: 1, title: ACTS[1].title };
  return { index: 0, title: ACTS[0].title };
}

function buildChoreography(): FireworkCue[] {
  const cues: FireworkCue[] = [];
  let nextId = 1;
  const add = (
    targetBeat: number,
    bargeIndex: number,
    targetXNorm: number,
    targetYNorm: number,
    type: BurstType,
    flightMs = 460,
    boomIntensity = 0.85,
  ) => {
    cues.push({
      id: nextId++,
      targetBeat,
      bargeIndex,
      targetXNorm,
      targetYNorm,
      type,
      flightMs,
      boomIntensity,
    });
  };

  // --- Act I: Manila Bay Overture (Beats 0–15) ---
  // Left-to-right 5-barge sweeping wave of golden willow crackles (beats 2..6)
  for (let i = 0; i < 5; i++) {
    add(2 + i, i, BARGE_X[i], 0.34 - Math.sin((i / 4) * Math.PI) * 0.08, 'willow_crackle', 470, 0.78);
  }
  // Symmetrical mirror chrysanthemum pairs on beats 8, 12, 14
  add(8, 1, 0.28, 0.27, 'chrysanthemum', 460, 0.88);
  add(8, 3, 0.72, 0.27, 'chrysanthemum', 460, 0.88);

  add(12, 0, 0.18, 0.3, 'chrysanthemum', 480, 0.9);
  add(12, 4, 0.82, 0.3, 'chrysanthemum', 480, 0.9);

  add(14, 1, 0.34, 0.23, 'chrysanthemum', 450, 0.92);
  add(14, 3, 0.66, 0.23, 'chrysanthemum', 450, 0.92);

  // --- Act II: Barge Fan Choreography (Beats 16–31) ---
  // 3-shell synchronized V-fan from center barge (barge 2) on beat 16
  add(16, 2, 0.26, 0.28, 'chrysanthemum', 520, 0.88);
  add(16, 2, 0.5, 0.19, 'claude_starburst', 500, 0.96);
  add(16, 2, 0.74, 0.28, 'chrysanthemum', 520, 0.88);

  // Alternating criss-cross X-rockets breaking on beats 20 & 24
  add(20, 0, 0.72, 0.24, 'willow_crackle', 540, 0.9);
  add(20, 4, 0.28, 0.24, 'willow_crackle', 540, 0.9);

  add(24, 0, 0.68, 0.21, 'chrysanthemum', 550, 0.92);
  add(24, 4, 0.32, 0.21, 'chrysanthemum', 550, 0.92);
  add(24, 2, 0.5, 0.29, 'willow_crackle', 460, 0.84);

  // Sweeping 5-shell arc across beats 26..28
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    add(
      26 + i * 0.5,
      i,
      BARGE_X[i],
      0.34 - Math.sin(t * Math.PI) * 0.13,
      i % 2 === 0 ? 'chrysanthemum' : 'willow_crackle',
      450,
      0.8,
    );
  }

  // Dual Claude Starburst mirror on beat 30
  add(30, 1, 0.3, 0.24, 'claude_starburst', 480, 0.98);
  add(30, 3, 0.7, 0.24, 'claude_starburst', 480, 0.98);

  // --- Act III: Claude Starburst Crescendo (Beats 32–47) ---
  // Symmetrical arch + off-beat silver-gold palm_glitter pops
  add(32, 0, 0.2, 0.3, 'chrysanthemum', 460, 0.9);
  add(32, 4, 0.8, 0.3, 'chrysanthemum', 460, 0.9);
  add(34.5, 2, 0.5, 0.33, 'palm_glitter', 420, 0.86);

  add(36, 1, 0.34, 0.22, 'willow_crackle', 480, 0.92);
  add(36, 3, 0.66, 0.22, 'willow_crackle', 480, 0.92);
  add(38.5, 1, 0.24, 0.35, 'palm_glitter', 420, 0.84);
  add(38.5, 3, 0.76, 0.35, 'palm_glitter', 420, 0.84);

  // Triple-tier synchronized Claude Starburst crown on beat 40
  add(40, 1, 0.26, 0.28, 'claude_starburst', 490, 0.98);
  add(40, 2, 0.5, 0.18, 'claude_starburst', 520, 1.05);
  add(40, 3, 0.74, 0.28, 'claude_starburst', 490, 0.98);

  add(42.5, 2, 0.5, 0.32, 'palm_glitter', 430, 0.88);

  // Triple-tier Claude Starburst crown + flanking chrysanthemums on beat 44
  add(44, 0, 0.14, 0.34, 'chrysanthemum', 460, 0.88);
  add(44, 1, 0.26, 0.28, 'claude_starburst', 490, 1.0);
  add(44, 2, 0.5, 0.18, 'claude_starburst', 520, 1.08);
  add(44, 3, 0.74, 0.28, 'claude_starburst', 490, 1.0);
  add(44, 4, 0.86, 0.34, 'chrysanthemum', 460, 0.88);

  // --- Act IV: Goodbye Production Finale (Beats 48–63) ---
  // Rapid 5-barge synchronized wall salvos on beats 48, 52, 56
  for (let i = 0; i < 5; i++) {
    add(48, i, BARGE_X[i], 0.26 + (i % 2) * 0.06, 'willow_crackle', 470, 0.88);
  }
  for (let i = 0; i < 5; i++) {
    add(52, i, BARGE_X[i], 0.23 + (i % 2) * 0.07, 'chrysanthemum', 460, 0.9);
  }
  for (let i = 0; i < 5; i++) {
    const t: BurstType =
      i === 2 ? 'claude_starburst' : i % 2 === 0 ? 'willow_crackle' : 'chrysanthemum';
    add(56, i, BARGE_X[i], i === 2 ? 0.19 : 0.25 + (i % 2) * 0.05, t, 480, i === 2 ? 1.05 : 0.9);
  }

  // 7-shell simultaneous Grand Finale Sky Wall on beat 60!
  add(60, 0, 0.14, 0.31, 'chrysanthemum', 520, 0.95);
  add(60, 1, 0.26, 0.24, 'claude_starburst', 540, 1.05);
  add(60, 2, 0.38, 0.29, 'willow_crackle', 490, 0.96);
  add(60, 2, 0.5, 0.18, 'claude_starburst', 560, 1.32);
  add(60, 2, 0.62, 0.29, 'willow_crackle', 490, 0.96);
  add(60, 3, 0.74, 0.24, 'claude_starburst', 540, 1.05);
  add(60, 4, 0.86, 0.31, 'chrysanthemum', 520, 0.95);

  // "2027" pyrotechnic numeral finale closing the show
  const finaleDigits: ReadonlyArray<{
    digitIndex: 0 | 1 | 2 | 3;
    beat: number;
    type: BurstType;
    boom: number;
  }> = [
    { digitIndex: 0, beat: 63.2, type: 'digit_2', boom: 1.0 },
    { digitIndex: 1, beat: 63.4, type: 'digit_0', boom: 1.15 },
    { digitIndex: 2, beat: 63.6, type: 'digit_2', boom: 1.2 },
    { digitIndex: 3, beat: 63.8, type: 'digit_7', boom: 1.05 },
  ];
  for (const d of finaleDigits) {
    cues.push({
      id: nextId++,
      targetBeat: d.beat,
      bargeIndex: 2,
      targetXNorm: 0.5,
      targetYNorm: 0.3,
      type: d.type,
      flightMs: 520,
      boomIntensity: d.boom,
      year2027DigitIndex: d.digitIndex,
    });
  }

  return cues;
}

export class PyromusicalController {
  private getLauncher: () => PyromusicalLauncher | null;
  private onStateChange: (state: PyromusicalState) => void;
  private onProgress?: (progress: number) => void;

  private cues: FireworkCue[] = buildChoreography();
  private playing = false;
  private startClockSec = 0;
  private useAudioClock = false;
  private nextStep = 0;
  private lastEmittedActIndex = -1;
  private scheduledCueIds = new Set<number>();
  private pendingLaunchTimers = new Set<number>();
  private schedulerId: number | null = null;
  private rafId: number | null = null;

  constructor(
    getLauncher: () => PyromusicalLauncher | null,
    onStateChange: (state: PyromusicalState) => void,
    onProgress?: (progress: number) => void,
  ) {
    this.getLauncher = getLauncher;
    this.onStateChange = onStateChange;
    this.onProgress = onProgress;
  }

  private getNowSec(): number {
    if (this.useAudioClock) {
      const audioTime = soundEngine.getAudioTime();
      if (audioTime !== null) return audioTime;
    }
    return performance.now() / 1000;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public start(): void {
    this.stop();
    soundEngine.unlock();

    const audioTime = soundEngine.getAudioTime();
    if (audioTime !== null) {
      this.useAudioClock = true;
      this.startClockSec = audioTime + 0.04;
    } else {
      this.useAudioClock = false;
      this.startClockSec = performance.now() / 1000 + 0.04;
    }

    this.playing = true;
    this.nextStep = 0;
    this.lastEmittedActIndex = 0;
    this.scheduledCueIds.clear();

    this.onStateChange({
      playing: true,
      actIndex: 0,
      actTitle: ACTS[0].title,
      progress: 0,
      beat: 0,
    });
    this.onProgress?.(0);

    this.schedulerId = window.setInterval(this.runScheduler, SCHEDULER_INTERVAL_MS);
    this.runScheduler();
    this.rafId = window.requestAnimationFrame(this.tickVisualState);
  }

  private runScheduler = (): void => {
    if (!this.playing) return;

    const nowSec = this.getNowSec();
    const horizonSec = nowSec + LOOKAHEAD_SEC;

    // 1. Schedule musical grid on eighth-note steps (0..127 -> 64 beats)
    const maxStep = TOTAL_BEATS * 2;
    while (this.nextStep < maxStep) {
      const stepBeat = this.nextStep * 0.5;
      const stepTime = this.startClockSec + stepBeat * BEAT_SEC;
      if (stepTime > horizonSec) break;

      this.scheduleMusicStep(this.nextStep, stepBeat, stepTime);
      this.nextStep++;
    }

    // 2. Schedule lead-time compensated firework launches
    for (const cue of this.cues) {
      if (this.scheduledCueIds.has(cue.id)) continue;

      const targetTime = this.startClockSec + cue.targetBeat * BEAT_SEC;
      const launchTime = targetTime - (cue.flightMs + ROCKET_HANG_MS) / 1000;
      if (launchTime <= horizonSec) {
        this.scheduledCueIds.add(cue.id);
        const delayMs = Math.max(0, (launchTime - nowSec) * 1000);
        const timerId = window.setTimeout(() => {
          this.pendingLaunchTimers.delete(timerId);
          if (!this.playing) return;

          const launcher = this.getLauncher();
          if (!launcher) return;

          const w = window.innerWidth;
          const h = window.innerHeight;
          if (cue.year2027DigitIndex !== undefined) {
            const slot = getYear2027Layout(w, h)[cue.year2027DigitIndex];
            launcher.launchRocket(slot.x, slot.y, slot.burstType, {
              startX: slot.x,
              durationMs: cue.flightMs,
              boomIntensity: cue.boomIntensity,
              silentWhistle: true,
            });
            return;
          }
          launcher.launchRocket(cue.targetXNorm * w, cue.targetYNorm * h, cue.type, {
            startX: BARGE_X[cue.bargeIndex] * w,
            durationMs: cue.flightMs,
            boomIntensity: cue.boomIntensity,
            silentWhistle: true,
          });
        }, delayMs);

        this.pendingLaunchTimers.add(timerId);
      }
    }
  };

  private scheduleMusicStep(step: number, beat: number, atTime: number): void {
    const bar = Math.floor(beat / 4);
    const beatInBar = beat % 4;
    const isWholeBeat = step % 2 === 0;
    const chordName = BAR_PROGRESSIONS[Math.min(bar, BAR_PROGRESSIONS.length - 1)];
    const padFreqs = CHORDS[chordName];
    const brassFreqs = CHORD_BRASS[chordName];
    const arpPattern = ARP_PATTERNS[chordName];
    const arpFreq = arpPattern[step % arpPattern.length];
    const arpPan = Math.sin(step * 0.65) * 0.52;

    // Act I: Manila Bay Overture (Beats 0–15)
    if (beat < 16) {
      if (beatInBar === 0) {
        soundEngine.playSynthPad(atTime, padFreqs, BEAT_SEC * 4.15, 0.14);
        soundEngine.playSynthStrings(atTime, padFreqs, BEAT_SEC * 4.2, 0.11);
      }
      soundEngine.playSynthArp(atTime, arpFreq, BEAT_SEC * 0.72, arpPan, 0.085);

      if (isWholeBeat && beat >= 8 && beat % 2 === 0) {
        soundEngine.playSynthKick(atTime, 0.28);
      }
      if (beat === 14) {
        soundEngine.playCymbalSwell(atTime, BEAT_SEC * 2, 0.12);
      }
      // Dramatic timpani crescendo roll into Act II (beats 14..16)
      if (beat >= 14 && beat < 16) {
        soundEngine.playSynthTimpani(atTime, 98.0, 0.24 + (beat - 14) * 0.09);
      }
      return;
    }

    // Act II: Barge Fan Choreography (Beats 16–31)
    if (beat < 32) {
      if (beat === 16) {
        soundEngine.playSynthTimpani(atTime, 65.4, 0.46);
      }
      if (beatInBar === 0) {
        soundEngine.playSynthPad(atTime, padFreqs, BEAT_SEC * 4.1, 0.145);
      }
      if (isWholeBeat) {
        soundEngine.playSynthKick(atTime, 0.4);
        if (beatInBar === 1 || beatInBar === 3) {
          soundEngine.playSynthSnare(atTime, 0.22);
        }
      }
      soundEngine.playSynthArp(atTime, arpFreq, BEAT_SEC * 0.58, arpPan, 0.105);
      if (beat === 16 || beat === 30) {
        soundEngine.playSynthBrass(atTime, brassFreqs, BEAT_SEC * 1.4, 0.14);
      }
      if (beat === 30) {
        soundEngine.playCymbalSwell(atTime, BEAT_SEC * 2, 0.13);
      }
      // Timpani crescendo roll into Act III (beats 30..32)
      if (beat >= 30 && beat < 32) {
        soundEngine.playSynthTimpani(atTime, 87.31, 0.26 + (beat - 30) * 0.09);
      }
      return;
    }

    // Act III: Claude Starburst Crescendo (Beats 32–47)
    if (beat < 48) {
      const isTimpaniAccent = beat === 32 || beat === 40 || beat === 44;
      if (isTimpaniAccent) {
        soundEngine.playSynthTimpani(atTime, beat === 44 ? 65.4 : 73.42, 0.34);
      }
      if (beatInBar === 0) {
        soundEngine.playSynthPad(atTime, padFreqs, BEAT_SEC * 4.08, 0.08);
        soundEngine.playSynthStrings(atTime, padFreqs, BEAT_SEC * 4.15, 0.12);
        soundEngine.playSynthBrass(
          atTime,
          brassFreqs,
          beat === 40 || beat === 44 ? BEAT_SEC * 1.6 : BEAT_SEC * 1.35,
          beat === 40 || beat === 44 ? 0.14 : 0.12,
        );
      }
      if (beat === 41.5) {
        // Manila Bay crowd "OOOH!" after the Triple Claude Starburst Crown!
        soundEngine.playCrowdOooh(atTime, 2.3, 0.1);
      }
      if (isWholeBeat) {
        soundEngine.playSynthKick(atTime, isTimpaniAccent ? 0.28 : 0.38);
        if (beatInBar === 1 || beatInBar === 3) {
          soundEngine.playSynthSnare(atTime, 0.2);
        }
      }
      // Double-snare pickup leading into triple-tier crowns
      if (beat === 39.5 || beat === 43.5) {
        soundEngine.playSynthSnare(atTime, 0.17);
      }
      soundEngine.playSynthArp(atTime, arpFreq, BEAT_SEC * 0.55, arpPan, 0.095);
      if (beat === 45) {
        soundEngine.playCymbalSwell(atTime, BEAT_SEC * 3, 0.1);
      }
      // Dramatic timpani roll into Act IV Finale (beats 46..48)
      if (beat >= 46 && beat < 48) {
        soundEngine.playSynthTimpani(atTime, 98.0, 0.2 + (beat - 46) * 0.06);
      }
      return;
    }

    // Act IV: Goodbye Production Finale (Beats 48–63)
    if (beat < 60) {
      const isTimpaniDownbeat = beat === 48 || beat === 52 || beat === 56;
      if (isTimpaniDownbeat) {
        soundEngine.playSynthTimpani(atTime, 65.4, 0.36);
      }
      if (beatInBar === 0) {
        soundEngine.playSynthPad(atTime, padFreqs, BEAT_SEC * 4.1, 0.085);
        soundEngine.playSynthStrings(atTime, padFreqs, BEAT_SEC * 4.15, 0.13);
        soundEngine.playSynthBrass(atTime, brassFreqs, BEAT_SEC * 1.6, 0.135);
      }
      if (isWholeBeat) {
        soundEngine.playSynthKick(atTime, isTimpaniDownbeat ? 0.28 : 0.38);
        if (beat < 52 && (beatInBar === 1 || beatInBar === 3)) {
          soundEngine.playSynthSnare(atTime, 0.22);
        }
      }
      // Smooth dynamic crescendo snare build into beat 60 Grand Finale
      if (beat >= 52 && beat < 56 && isWholeBeat) {
        soundEngine.playSynthSnare(atTime, 0.2);
      } else if (beat >= 56 && beat < 60) {
        soundEngine.playSynthSnare(atTime, 0.15 + (beat - 56) * 0.015);
        if (beat >= 58) {
          // Rapid sixteenth-note snare + timpani roll into Grand Finale!
          soundEngine.playSynthSnare(atTime + BEAT_SEC * 0.25, 0.13 + (beat - 58) * 0.02);
          soundEngine.playSynthTimpani(atTime, 65.4 + (beat - 58) * 14, 0.2 + (beat - 58) * 0.055);
        }
      }
      soundEngine.playSynthArp(
        atTime,
        arpFreq * (beat >= 56 ? 2 : 1),
        BEAT_SEC * 0.48,
        arpPan,
        beat >= 56 ? 0.08 : 0.095,
      );
      if (beat === 57.5) {
        soundEngine.playCymbalSwell(atTime, BEAT_SEC * 2.5, 0.11);
      }
    } else if (beat === 60) {
      // Triumphant ringing tonic Grand Finale chord!
      soundEngine.playSynthTimpani(atTime, 65.4, 0.4);
      soundEngine.playSynthKick(atTime, 0.34);
      soundEngine.playSynthPad(atTime, [130.81, 261.63, 329.63, 392.0, 523.25], BEAT_SEC * 4 + TAIL_SEC, 0.1);
      soundEngine.playSynthStrings(atTime, [130.81, 261.63, 329.63, 392.0, 523.25], BEAT_SEC * 4 + TAIL_SEC, 0.14);
      soundEngine.playSynthBrass(atTime, [261.63, 329.63, 392.0, 523.25, 659.25], BEAT_SEC * 3.8, 0.15);
      soundEngine.playCymbalSwell(atTime, BEAT_SEC * 2.2, 0.11);
      soundEngine.playSynthArp(atTime, 1046.5, BEAT_SEC * 3.2, 0, 0.1);
    } else if (beat === 61) {
      // Triumphant Manila Bay crowd "WOOOW!" + applause after the 7-Shell Sky Wall
      soundEngine.playCrowdOooh(atTime, 3.2, 0.11);
    }
  }

  private tickVisualState = (): void => {
    if (!this.playing) return;

    const elapsedSec = Math.max(0, this.getNowSec() - this.startClockSec);
    if (elapsedSec >= SHOW_DURATION_SEC) {
      this.stop();
      return;
    }

    const beat = Math.min(TOTAL_BEATS, elapsedSec / BEAT_SEC);
    const progress = Math.max(0, Math.min(1, elapsedSec / SHOW_DURATION_SEC));
    this.onProgress?.(progress);

    const act = getActForBeat(beat);
    if (act.index !== this.lastEmittedActIndex) {
      this.lastEmittedActIndex = act.index;
      this.onStateChange({
        playing: true,
        actIndex: act.index,
        actTitle: act.title,
        progress,
        beat,
      });
    }

    this.rafId = window.requestAnimationFrame(this.tickVisualState);
  };

  public stop(): void {
    const wasPlaying = this.playing;
    this.playing = false;
    this.lastEmittedActIndex = -1;

    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const id of this.pendingLaunchTimers) {
      window.clearTimeout(id);
    }
    this.pendingLaunchTimers.clear();
    this.scheduledCueIds.clear();

    soundEngine.stopPyromusicalAudio();
    this.onProgress?.(0);

    if (wasPlaying) {
      this.onStateChange({ ...IDLE_STATE });
    }
  }

  public destroy(): void {
    this.stop();
  }
}
