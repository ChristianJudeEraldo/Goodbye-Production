export type AppPhase = 'IDLE' | 'LIT' | 'DUD_WAIT' | 'DETONATED';
export type DigitBurstType = 'digit_2' | 'digit_0' | 'digit_7';
export type BurstType =
  | 'chrysanthemum'
  | 'willow_crackle'
  | 'claude_starburst'
  | 'palm_glitter'
  | 'double_ring'
  | 'crossette'
  | 'brocade_crown'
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

export const YEAR_2027_FINALE_DELAY_MS = 15400;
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
  startXNorm?: number;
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

export function buildDetonationBarrage(): DetonationCue[] {
  const cues: DetonationCue[] = [];
  const reverseSweep = Math.random() < 0.5;
  const jitter = (amt: number) => randomBetween(-amt, amt);
  const add = (
    baseMs: number,
    xNorm: number,
    yNorm: number,
    burstType: BurstType,
    startXNorm?: number,
    options?: RocketLaunchOptions,
    msJitter = 22,
  ) => {
    cues.push({
      delayMs: Math.max(80, Math.round(baseMs + jitter(msJitter))),
      startXNorm: startXNorm !== undefined ? clampNorm(startXNorm, 0.1, 0.9) : undefined,
      xNorm: clampNorm(xNorm + jitter(0.015), 0.12, 0.88),
      yNorm: clampNorm(yNorm + jitter(0.018), 0.14, 0.42),
      burstType,
      options,
    });
  };

  // Combo 1 — Shockwave V-Fan Opener (180ms–780ms, 5 shells)
  add(180, 0.24, 0.28, 'palm_glitter', 0.5, { durationMs: 420, boomIntensity: 0.92 });
  add(220, 0.5, 0.19, 'claude_starburst', 0.5, { durationMs: 440, boomIntensity: 1.05 });
  add(260, 0.76, 0.28, 'palm_glitter', 0.5, {
    durationMs: 420,
    boomIntensity: 0.92,
    silentWhistle: true,
  });
  add(680, 0.15, 0.31, 'double_ring', 0.15, { durationMs: 410, boomIntensity: 0.95 });
  add(700, 0.85, 0.31, 'double_ring', 0.85, {
    durationMs: 410,
    boomIntensity: 0.95,
    silentWhistle: true,
  });

  // Combo 2 — Rapid 6-Shell Horizon Sweep (1,450ms–2,400ms, 6 shells)
  const sweepX = [0.14, 0.28, 0.43, 0.57, 0.72, 0.86];
  const sweepTypes: BurstType[] = [
    'chrysanthemum',
    'crossette',
    'willow_crackle',
    'brocade_crown',
    'double_ring',
    'palm_glitter',
  ];
  for (let i = 0; i < sweepX.length; i++) {
    const xPos = reverseSweep ? sweepX[sweepX.length - 1 - i] : sweepX[i];
    const yPos = 0.34 - Math.sin((i / (sweepX.length - 1)) * Math.PI) * 0.13;
    add(
      1450 + i * 185,
      xPos,
      yPos,
      sweepTypes[i],
      xPos,
      { durationMs: 400, boomIntensity: 0.88, silentWhistle: i % 2 === 1 },
      18,
    );
  }

  // Combo 3 — Criss-Cross X-Salvos (3,150ms–4,950ms, 8 shells)
  add(3150, 0.74, 0.24, 'crossette', 0.14, { durationMs: 460, boomIntensity: 0.92 });
  add(3170, 0.26, 0.24, 'crossette', 0.86, {
    durationMs: 460,
    boomIntensity: 0.92,
    silentWhistle: true,
  });
  add(3480, 0.5, 0.2, 'double_ring', 0.5, { durationMs: 420, boomIntensity: 0.98 });

  add(4300, 0.7, 0.23, 'brocade_crown', 0.18, { durationMs: 470, boomIntensity: 0.95 });
  add(4320, 0.3, 0.23, 'willow_crackle', 0.82, {
    durationMs: 470,
    boomIntensity: 0.95,
    silentWhistle: true,
  });
  add(4580, 0.5, 0.18, 'claude_starburst', 0.5, { durationMs: 450, boomIntensity: 1.05 });
  add(4900, 0.22, 0.34, 'palm_glitter', 0.22, { durationMs: 390, boomIntensity: 0.88 });
  add(4920, 0.78, 0.34, 'palm_glitter', 0.78, {
    durationMs: 390,
    boomIntensity: 0.88,
    silentWhistle: true,
  });

  // Combo 4 — Inward Mirror Ladder & Reverse Ripple (5,650ms–8,450ms, 11 shells)
  add(5650, 0.16, 0.32, 'chrysanthemum', 0.16, { durationMs: 410, boomIntensity: 0.9 });
  add(5670, 0.84, 0.32, 'chrysanthemum', 0.84, {
    durationMs: 410,
    boomIntensity: 0.9,
    silentWhistle: true,
  });
  add(6300, 0.29, 0.27, 'double_ring', 0.29, { durationMs: 420, boomIntensity: 0.93 });
  add(6320, 0.71, 0.27, 'double_ring', 0.71, {
    durationMs: 420,
    boomIntensity: 0.93,
    silentWhistle: true,
  });
  add(6900, 0.4, 0.23, 'crossette', 0.4, { durationMs: 430, boomIntensity: 0.95 });
  add(6920, 0.6, 0.23, 'crossette', 0.6, {
    durationMs: 430,
    boomIntensity: 0.95,
    silentWhistle: true,
  });
  add(7300, 0.5, 0.17, 'claude_starburst', 0.5, { durationMs: 450, boomIntensity: 1.06 });

  const rippleX = [0.84, 0.62, 0.38, 0.16];
  const rippleTypes: BurstType[] = [
    'willow_crackle',
    'palm_glitter',
    'brocade_crown',
    'chrysanthemum',
  ];
  for (let i = 0; i < rippleX.length; i++) {
    const xPos = reverseSweep ? rippleX[rippleX.length - 1 - i] : rippleX[i];
    add(
      7780 + i * 220,
      xPos,
      0.27 + (i % 2) * 0.06,
      rippleTypes[i],
      xPos,
      { durationMs: 400, boomIntensity: 0.9, silentWhistle: i % 2 === 1 },
      18,
    );
  }

  // Combo 5 — 5-Shell W-Fan, Golden Brocade Curtain & Triple Crossette (9,150ms–11,550ms, 11 shells)
  add(9150, 0.15, 0.29, 'palm_glitter', 0.25, {
    durationMs: 440,
    boomIntensity: 0.92,
    silentWhistle: true,
  });
  add(9195, 0.33, 0.24, 'double_ring', 0.25, {
    durationMs: 450,
    boomIntensity: 0.95,
    silentWhistle: true,
  });
  add(9240, 0.5, 0.18, 'claude_starburst', 0.5, { durationMs: 460, boomIntensity: 1.08 });
  add(9195, 0.67, 0.24, 'double_ring', 0.75, {
    durationMs: 450,
    boomIntensity: 0.95,
    silentWhistle: true,
  });
  add(9150, 0.85, 0.29, 'palm_glitter', 0.75, {
    durationMs: 440,
    boomIntensity: 0.92,
    silentWhistle: true,
  });

  add(10300, 0.24, 0.23, 'brocade_crown', 0.24, { durationMs: 440, boomIntensity: 0.96 });
  add(10520, 0.5, 0.21, 'willow_crackle', 0.5, { durationMs: 450, boomIntensity: 0.98 });
  add(10740, 0.76, 0.23, 'brocade_crown', 0.76, {
    durationMs: 440,
    boomIntensity: 0.96,
    silentWhistle: true,
  });

  add(11450, 0.26, 0.27, 'crossette', 0.26, {
    durationMs: 430,
    boomIntensity: 0.92,
    silentWhistle: true,
  });
  add(11470, 0.5, 0.2, 'crossette', 0.5, { durationMs: 440, boomIntensity: 0.98 });
  add(11490, 0.74, 0.27, 'crossette', 0.74, {
    durationMs: 430,
    boomIntensity: 0.92,
    silentWhistle: true,
  });

  // Combo 6 — Staccato Build & 7-Shell Grand Finale Sky Wall (12,300ms–14,150ms, 12 shells)
  add(12300, 0.16, 0.3, 'chrysanthemum', 0.16, { durationMs: 400, boomIntensity: 0.9 });
  add(12560, 0.84, 0.3, 'double_ring', 0.84, {
    durationMs: 400,
    boomIntensity: 0.92,
    silentWhistle: true,
  });
  add(12820, 0.3, 0.24, 'crossette', 0.3, { durationMs: 410, boomIntensity: 0.94 });
  add(13060, 0.7, 0.24, 'palm_glitter', 0.7, {
    durationMs: 410,
    boomIntensity: 0.94,
    silentWhistle: true,
  });
  add(13280, 0.5, 0.19, 'claude_starburst', 0.5, { durationMs: 430, boomIntensity: 1.05 });

  // 7-shell Grand Finale Sky Wall launched from 5 virtual barges
  const wall: Array<{
    delay: number;
    startX: number;
    x: number;
    y: number;
    type: BurstType;
    boom: number;
    silent: boolean;
  }> = [
    { delay: 13760, startX: 0.14, x: 0.14, y: 0.31, type: 'brocade_crown', boom: 0.95, silent: true },
    { delay: 13820, startX: 0.32, x: 0.26, y: 0.24, type: 'double_ring', boom: 0.98, silent: true },
    { delay: 13880, startX: 0.5, x: 0.38, y: 0.28, type: 'willow_crackle', boom: 0.94, silent: true },
    { delay: 13940, startX: 0.5, x: 0.5, y: 0.16, type: 'claude_starburst', boom: 1.14, silent: false },
    { delay: 14000, startX: 0.5, x: 0.62, y: 0.28, type: 'willow_crackle', boom: 0.94, silent: true },
    { delay: 14060, startX: 0.68, x: 0.74, y: 0.24, type: 'double_ring', boom: 0.98, silent: true },
    { delay: 14120, startX: 0.86, x: 0.86, y: 0.31, type: 'brocade_crown', boom: 0.95, silent: true },
  ];
  for (const w of wall) {
    add(
      w.delay,
      w.x,
      w.y,
      w.type,
      w.startX,
      { durationMs: 490, boomIntensity: w.boom, silentWhistle: w.silent },
      12,
    );
  }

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
