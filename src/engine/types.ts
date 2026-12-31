export type AppPhase = 'IDLE' | 'LIT' | 'DUD_WAIT' | 'DETONATED';
export type DigitBurstType = 'digit_2' | 'digit_0' | 'digit_7';
export type BurstType =
  | 'chrysanthemum'
  | 'willow_crackle'
  | 'claude_starburst'
  | 'palm_glitter'
  | DigitBurstType;

export interface DigitPoint {
  x: number;
  y: number;
}

export interface Year2027Slot {
  burstType: DigitBurstType;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  delayOffsetMs: number;
}

export const YEAR_2027_FINALE_DELAY_MS = 11900;
export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'FATAL' | 'OK';
export type ViewMode = 'DASHBOARD' | 'NIGHT_SKY';

export interface RocketLaunchOptions {
  startX?: number;
  durationMs?: number;
  boomIntensity?: number;
  silentWhistle?: boolean;
}

export interface PyromusicalState {
  playing: boolean;
  actIndex: number;
  actTitle: string;
  progress: number;
  beat: number;
}

export interface TerminalLogEntry {
  id: string;
  time: string;
  level: LogLevel;
  message: string;
}

export interface ShatterVector {
  tx: number;
  ty: number;
  rot: number;
  scale: number;
  delayMs: number;
}

export interface FuseTipPoint {
  x: number;
  y: number;
}

export interface PersistedStats {
  prodCrashes: number;
}

export interface FireworksCanvasHandle {
  launchRocket: (
    targetX: number,
    targetY: number,
    forcedType?: BurstType,
    options?: RocketLaunchOptions,
  ) => void;
  emitFuseSparks: (x: number, y: number, intensity?: number) => void;
  triggerDetonation: (originX: number, originY: number) => void;
  cancelBarrage: () => void;
  clear: () => void;
}

export interface DetonationCue {
  delayMs: number;
  xNorm: number;
  yNorm: number;
  burstType: BurstType;
  options?: RocketLaunchOptions;
}

export const STATS_STORAGE_KEY = 'goodbye-prod-stats-v1';
export const ROCKET_HANG_MS = 42;

const DEFAULT_STATS: PersistedStats = {
  prodCrashes: 0,
};

function toSafeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

export function loadStats(): PersistedStats {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_STATS };
    }
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_STATS };
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_STATS };
    }
    const record = parsed as Record<string, unknown>;
    return {
      prodCrashes: toSafeCount(record.prodCrashes),
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveStats(stats: PersistedStats): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    const safeStats: PersistedStats = {
      prodCrashes: toSafeCount(stats.prodCrashes),
    };
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(safeStats));
  } catch {
    // Ignore storage errors in restricted in-app browsers or private mode
  }
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function generateShatterVectors(count: number): ShatterVector[] {
  const safeCount = Math.max(0, Math.floor(count));
  const vectors: ShatterVector[] = [];

  for (let i = 0; i < safeCount; i++) {
    const dirX = Math.random() < 0.5 ? -1 : 1;
    const dirRot = Math.random() < 0.5 ? -1 : 1;
    vectors.push({
      tx: dirX * randomBetween(260, 620),
      ty: randomBetween(-480, 420),
      rot: dirRot * randomBetween(25, 95),
      scale: randomBetween(0.72, 0.95),
      delayMs: randomBetween(0, 90),
    });
  }

  return vectors;
}

function clampNorm(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

export function buildDetonationBarrage(): DetonationCue[] {
  const cues: DetonationCue[] = [];

  // Wave 1 — Opening Salvo (8 cues, ~200ms–3,450ms)
  const wave1Types: BurstType[] = shuffleInPlace([
    'claude_starburst',
    'chrysanthemum',
    'willow_crackle',
    'palm_glitter',
    'chrysanthemum',
    'claude_starburst',
    'willow_crackle',
    'palm_glitter',
  ]);
  const wave1Slots = [0.16, 0.30, 0.44, 0.56, 0.70, 0.84, 0.24, 0.76];
  for (let i = 0; i < wave1Types.length; i++) {
    cues.push({
      delayMs: Math.max(80, Math.round(200 + i * 455 + randomBetween(-45, 45))),
      xNorm: clampNorm(wave1Slots[i] + randomBetween(-0.05, 0.05), 0.14, 0.86),
      yNorm: randomBetween(0.17, 0.40),
      burstType: wave1Types[i],
    });
  }

  // Wave 2 — Mid-Show Rhythm & Paired Volleys (10 cues, ~3,950ms–8,550ms)
  const wave2Defs: Array<{
    baseMs: number;
    xNorm: number;
    yMin: number;
    yMax: number;
    burstType: BurstType;
    options?: RocketLaunchOptions;
  }> = [
    // Opener
    { baseMs: 3950, xNorm: 0.50, yMin: 0.18, yMax: 0.28, burstType: 'claude_starburst' },
    // Pair 1
    { baseMs: 4450, xNorm: 0.22, yMin: 0.20, yMax: 0.34, burstType: 'willow_crackle' },
    {
      baseMs: 4580,
      xNorm: 0.78,
      yMin: 0.20,
      yMax: 0.34,
      burstType: 'palm_glitter',
      options: { silentWhistle: true, boomIntensity: 1.05 },
    },
    // Single
    { baseMs: 5250, xNorm: 0.42, yMin: 0.18, yMax: 0.30, burstType: 'chrysanthemum' },
    // Pair 2
    { baseMs: 5950, xNorm: 0.28, yMin: 0.19, yMax: 0.32, burstType: 'chrysanthemum' },
    {
      baseMs: 6080,
      xNorm: 0.72,
      yMin: 0.19,
      yMax: 0.32,
      burstType: 'claude_starburst',
      options: { silentWhistle: true, boomIntensity: 1.05 },
    },
    // Single
    { baseMs: 6750, xNorm: 0.58, yMin: 0.18, yMax: 0.30, burstType: 'willow_crackle' },
    // Pair 3
    { baseMs: 7400, xNorm: 0.20, yMin: 0.20, yMax: 0.34, burstType: 'palm_glitter' },
    {
      baseMs: 7530,
      xNorm: 0.80,
      yMin: 0.20,
      yMax: 0.34,
      burstType: 'chrysanthemum',
      options: { silentWhistle: true, boomIntensity: 1.05 },
    },
    // Single
    { baseMs: 8200, xNorm: 0.48, yMin: 0.17, yMax: 0.28, burstType: 'claude_starburst' },
  ];

  for (const d of wave2Defs) {
    cues.push({
      delayMs: Math.round(d.baseMs + randomBetween(-35, 35)),
      xNorm: clampNorm(d.xNorm + randomBetween(-0.04, 0.04), 0.14, 0.86),
      yNorm: randomBetween(d.yMin, d.yMax),
      burstType: d.burstType,
      options: d.options,
    });
  }

  // Wave 3 — Grand Finale Crescendo (8 cues, ~8,800ms–10,920ms), leaving ~1.0s breath before 2027 finale
  const sweepTimes = [8800, 9200, 9560, 9900, 10220];
  const sweepSlots = [0.18, 0.78, 0.34, 0.66, 0.50];
  const sweepTypes: BurstType[] = [
    'chrysanthemum',
    'willow_crackle',
    'palm_glitter',
    'chrysanthemum',
    'claude_starburst',
  ];
  for (let i = 0; i < sweepTimes.length; i++) {
    cues.push({
      delayMs: Math.round(sweepTimes[i] + randomBetween(-30, 30)),
      xNorm: clampNorm(sweepSlots[i] + randomBetween(-0.04, 0.04), 0.14, 0.86),
      yNorm: randomBetween(0.18, 0.36),
      burstType: sweepTypes[i],
      options: i >= 2 ? { boomIntensity: 1.05 } : undefined,
    });
  }

  // 3-shell fanned grand finale salvo
  cues.push(
    {
      delayMs: 10600,
      xNorm: clampNorm(0.24 + randomBetween(-0.02, 0.02), 0.16, 0.34),
      yNorm: randomBetween(0.22, 0.27),
      burstType: 'willow_crackle',
      options: { boomIntensity: 1.15, silentWhistle: true },
    },
    {
      delayMs: 10760,
      xNorm: clampNorm(0.50 + randomBetween(-0.02, 0.02), 0.44, 0.56),
      yNorm: randomBetween(0.16, 0.20),
      burstType: 'claude_starburst',
      options: { boomIntensity: 1.35 },
    },
    {
      delayMs: 10920,
      xNorm: clampNorm(0.76 + randomBetween(-0.02, 0.02), 0.66, 0.84),
      yNorm: randomBetween(0.22, 0.27),
      burstType: 'palm_glitter',
      options: { boomIntensity: 1.2, silentWhistle: true },
    },
  );

  return cues;
}

export function getYear2027Layout(width: number, height: number): Year2027Slot[] {
  const maxTotalWidth = Math.min(width * 0.76, 620);
  const maxDigitHeight = Math.min(height * 0.25, 160);
  const halfH = Math.max(26, Math.min(maxTotalWidth / 6.52, maxDigitHeight / 2));
  const halfW = halfH * 0.62;
  const step = halfH * 1.78;
  const centerX = width * 0.5;
  const centerY = height * 0.30;
  const digits: readonly DigitBurstType[] = ['digit_2', 'digit_0', 'digit_2', 'digit_7'];

  return digits.map((burstType, i) => ({
    burstType,
    x: centerX + (i - 1.5) * step,
    y: centerY,
    halfW,
    halfH,
    delayOffsetMs: i * 95,
  }));
}

function resamplePolyline(
  points: readonly DigitPoint[],
  spacing: number,
  closed: boolean,
): DigitPoint[] {
  const path = closed ? [...points, points[0]] : points;
  if (path.length < 2) return [...points];

  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const dx = path[i].x - path[i - 1].x;
    const dy = path[i].y - path[i - 1].y;
    total += Math.hypot(dx, dy);
    cumLen.push(total);
  }
  if (total <= 1e-6) return [...points];

  const segments = Math.max(2, Math.round(total / spacing));
  const sampleCount = closed ? segments : segments + 1;
  const out: DigitPoint[] = [];
  let segIdx = 0;

  for (let k = 0; k < sampleCount; k++) {
    const targetDist = (k / segments) * total;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segLen = segEnd - segStart;
    const t = segLen > 1e-6 ? (targetDist - segStart) / segLen : 0;
    const p0 = path[segIdx];
    const p1 = path[segIdx + 1];
    out.push({
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
    });
  }

  return out;
}

export function getDigitGlyphPoints(
  digit: DigitBurstType,
  spacing = 0.105,
): DigitPoint[] {
  if (digit === 'digit_2') {
    const poly: DigitPoint[] = [];
    const startDeg = -160;
    const endDeg = 32;
    const arcSteps = 20;
    for (let i = 0; i <= arcSteps; i++) {
      const deg = startDeg + ((endDeg - startDeg) * i) / arcSteps;
      const rad = (deg * Math.PI) / 180;
      poly.push({
        x: Math.cos(rad) * 0.86,
        y: -0.48 + Math.sin(rad) * 0.52,
      });
    }
    poly.push({ x: -0.88, y: 1.0 });
    poly.push({ x: 0.90, y: 1.0 });
    return resamplePolyline(poly, spacing, false);
  }

  if (digit === 'digit_0') {
    const poly: DigitPoint[] = [];
    const count = 48;
    const exp = 0.78;
    for (let i = 0; i < count; i++) {
      const theta = (i / count) * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      poly.push({
        x: Math.sign(c) * Math.pow(Math.abs(c), exp) * 0.84,
        y: Math.sign(s) * Math.pow(Math.abs(s), exp) * 1.0,
      });
    }
    return resamplePolyline(poly, spacing, true);
  }

  // digit_7
  const poly: DigitPoint[] = [
    { x: -0.88, y: -1.0 },
    { x: 0.88, y: -1.0 },
    { x: -0.28, y: 1.0 },
  ];
  return resamplePolyline(poly, spacing, false);
}
