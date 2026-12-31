export type AppPhase = 'IDLE' | 'LIT' | 'DUD_WAIT' | 'DETONATED';
export type BurstType = 'chrysanthemum' | 'willow_crackle' | 'claude_starburst' | 'palm_glitter';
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
  clear: () => void;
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
