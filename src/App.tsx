import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CrackOverlay } from './components/CrackOverlay';
import { FakeProdDashboard } from './components/FakeProdDashboard';
import { FireworksCanvas } from './components/FireworksCanvas';
import { NightSkyBackdrop } from './components/NightSkyBackdrop';
import type { PaputokBundleHandle } from './components/PaputokBundle';
import { soundEngine } from './engine/audio';
import { PyromusicalController } from './engine/pyromusical';
import {
  generateShatterVectors,
  loadStats,
  saveStats,
  type AppPhase,
  type FireworksCanvasHandle,
  type FuseTipPoint,
  type LogLevel,
  type PersistedStats,
  type PyromusicalState,
  type ShatterVector,
  type TerminalLogEntry,
  type ViewMode,
} from './engine/types';

const FUSE_DURATION_MS = 2200;
const DUD_WAIT_MS = 1400;
const SHAKE_HEAVY_MS = 500;
const CAR_ALARM_DELAY_MS = 1200;
const RECOVERY_BAR_DELAY_MS = 2500;
const ROCKET_THROTTLE_MS = 90;

const INITIAL_PYROMUSICAL: PyromusicalState = {
  playing: false,
  actIndex: 0,
  actTitle: '',
  progress: 0,
  beat: 0,
};

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

const MAX_TAP_RIPPLES = 6;
const TAP_RIPPLE_MS = 460;

let logCounter = 0;
let rippleCounter = 0;

function formatTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function makeLog(level: LogLevel, message: string): TerminalLogEntry {
  logCounter += 1;
  return {
    id: `log-${logCounter}-${Date.now()}`,
    time: formatTime(),
    level,
    message,
  };
}

function createInitialLogs(): TerminalLogEntry[] {
  return [
    makeLog('INFO', 'Connected to prod-db-01 (ap-southeast-1, Manila)'),
    makeLog('OK', 'Replica lag: 0.4ms | Active connections: 4,269'),
    makeLog('WARN', 'No automated backups configured. Good luck po!'),
  ];
}

export function App() {
  const [phase, setPhase] = useState<AppPhase>('IDLE');
  const [viewMode, setViewMode] = useState<ViewMode>('DASHBOARD');
  const [pyromusical, setPyromusical] =
    useState<PyromusicalState>(INITIAL_PYROMUSICAL);
  const [shatterVectors, setShatterVectors] = useState<ShatterVector[]>(() =>
    generateShatterVectors(6),
  );
  const [detonationId, setDetonationId] = useState(0);
  const [detonationOrigin, setDetonationOrigin] = useState<FuseTipPoint | null>(
    null,
  );
  const [tremorLevel, setTremorLevel] = useState<'none' | 'low' | 'high'>('none');
  const [isShakingHeavy, setIsShakingHeavy] = useState(false);
  const [showRecoveryBar, setShowRecoveryBar] = useState(false);
  const [showSkyHint, setShowSkyHint] = useState(false);
  const [lighterNearFuse, setLighterNearFuse] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [stats, setStats] = useState<PersistedStats>(() => loadStats());
  const [logs, setLogs] = useState<TerminalLogEntry[]>(() => createInitialLogs());
  const [tapRipples, setTapRipples] = useState<TapRipple[]>([]);

  const canvasRef = useRef<FireworksCanvasHandle | null>(null);
  const paputokRef = useRef<PaputokBundleHandle | null>(null);
  const pyromusicalRef = useRef<PyromusicalController | null>(null);
  const pyroProgressBarRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<AppPhase>('IDLE');
  const viewModeRef = useRef<ViewMode>('DASHBOARD');
  const sessionAttemptsRef = useRef(0);
  const timeoutsRef = useRef<number[]>([]);
  const rippleTimersRef = useRef<number[]>([]);
  const lastRocketTimeRef = useRef(0);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  // Create and clean up PyromusicalController (progress bar updates bypass React)
  useEffect(() => {
    const controller = new PyromusicalController(
      () => canvasRef.current,
      (nextState) => setPyromusical(nextState),
      (progress) => {
        if (pyroProgressBarRef.current) {
          pyroProgressBarRef.current.style.transform = `scaleX(${Math.min(1, Math.max(0, progress)).toFixed(4)})`;
        }
      },
    );
    pyromusicalRef.current = controller;
    return () => {
      controller.destroy();
      pyromusicalRef.current = null;
    };
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id);
    }
    timeoutsRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      fn();
    }, delayMs);
    timeoutsRef.current.push(id);
  }, []);

  const appendLog = useCallback((level: LogLevel, message: string) => {
    setLogs((prev) => [...prev.slice(-39), makeLog(level, message)]);
  }, []);

  const getFuseTipPoint = useCallback((): FuseTipPoint | null => {
    return paputokRef.current?.getFuseTipPoint() ?? null;
  }, []);

  // Global first-interaction audio unlock (Safari / iOS / in-app WebViews)
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Cleanup all timers & audio on unmount
  useEffect(() => {
    return () => {
      clearAllTimers();
      for (const id of rippleTimersRef.current) {
        window.clearTimeout(id);
      }
      rippleTimersRef.current = [];
      soundEngine.stopFuseSizzle();
      soundEngine.stopCarAlarm();
    };
  }, [clearAllTimers]);

  const spawnTapRipple = useCallback((x: number, y: number) => {
    rippleCounter += 1;
    const id = rippleCounter;
    setTapRipples((prev) => [...prev.slice(-(MAX_TAP_RIPPLES - 1)), { id, x, y }]);
    const timerId = window.setTimeout(() => {
      rippleTimersRef.current = rippleTimersRef.current.filter((t) => t !== timerId);
      setTapRipples((prev) => prev.filter((r) => r.id !== id));
    }, TAP_RIPPLE_MS);
    rippleTimersRef.current.push(timerId);
  }, []);

  const handleBurnTick = useCallback((progress: number, pt: FuseTipPoint | null) => {
    if (phaseRef.current !== 'LIT') return;
    soundEngine.setFuseIntensity(progress);
    if (pt) {
      canvasRef.current?.emitFuseSparks(pt.x, pt.y, 0.85 + progress * 0.9);
    }
  }, []);

  const handlePreHeatSpark = useCallback((x: number, y: number) => {
    if (phaseRef.current !== 'IDLE') return;
    canvasRef.current?.emitFuseSparks(x, y, 0.36);
  }, []);

  const triggerDetonation = useCallback(() => {
    soundEngine.stopFuseSizzle();
    setTremorLevel('none');
    setLighterNearFuse(false);

    const origin = paputokRef.current?.getOriginPoint() ?? {
      x: window.innerWidth / 2,
      y: window.innerHeight * 0.48,
    };

    setDetonationOrigin(origin);
    setDetonationId((id) => id + 1);
    setPhase('DETONATED');
    phaseRef.current = 'DETONATED';
    setIsShakingHeavy(true);

    setStats((prev) => {
      const next: PersistedStats = {
        ...prev,
        prodCrashes: prev.prodCrashes + 1,
      };
      saveStats(next);
      return next;
    });

    appendLog('FATAL', 'BOOM!! prod-db-01 obliterated — Happy New Year!!');
    const pan = Math.max(
      -0.85,
      Math.min(0.85, (origin.x / Math.max(1, window.innerWidth)) * 2 - 1),
    );
    soundEngine.playGlassShatter(pan);
    canvasRef.current?.triggerDetonation(origin.x, origin.y);

    schedule(() => {
      setIsShakingHeavy(false);
    }, SHAKE_HEAVY_MS);

    schedule(() => {
      if (phaseRef.current === 'DETONATED') {
        soundEngine.playCarAlarm();
      }
    }, CAR_ALARM_DELAY_MS);

    schedule(() => {
      if (phaseRef.current === 'DETONATED') {
        setShowSkyHint(true);
      }
    }, 650);

    schedule(() => {
      if (phaseRef.current === 'DETONATED') {
        setShowRecoveryBar(true);
      }
    }, RECOVERY_BAR_DELAY_MS);
  }, [appendLog, schedule]);

  const handleIgnite = useCallback(() => {
    if (phaseRef.current !== 'IDLE' || viewModeRef.current !== 'DASHBOARD') return;
    soundEngine.unlock();
    pyromusicalRef.current?.stop();
    clearAllTimers();

    const isDud = sessionAttemptsRef.current >= 1 && Math.random() < 0.2;
    sessionAttemptsRef.current += 1;

    setLighterNearFuse(false);
    setShowRecoveryBar(false);
    setShowSkyHint(false);
    setPhase('LIT');
    phaseRef.current = 'LIT';
    setTremorLevel('low');

    soundEngine.startFuseSizzle();
    appendLog('WARN', 'git push origin main --no-verify (Bahala na si Batman)');

    schedule(() => {
      if (phaseRef.current !== 'LIT') return;
      soundEngine.playErrorBeep('warn');
      appendLog('WARN', 'Nakita ni lead dev yung unbacked migration!');
    }, 450);

    schedule(() => {
      if (phaseRef.current !== 'LIT') return;
      soundEngine.playErrorBeep('warn');
      appendLog('ERROR', 'Bakit may umuusok sa prod-db-01?!');
    }, 950);

    schedule(() => {
      if (phaseRef.current !== 'LIT') return;
      setTremorLevel('high');
    }, 1100);

    schedule(() => {
      if (phaseRef.current !== 'LIT') return;
      soundEngine.playErrorBeep('fatal');
      appendLog('ERROR', 'Walang backup! Tinatawagan na ang CTO!');
    }, 1450);

    schedule(() => {
      if (phaseRef.current !== 'LIT') return;
      appendLog('FATAL', 'TAKBOOOO! 3... 2... 1...');
    }, 1900);

    schedule(() => {
      if (phaseRef.current !== 'LIT') return;
      if (isDud) {
        soundEngine.stopFuseSizzle();
        soundEngine.playErrorBeep('warn');
        setTremorLevel('none');
        setPhase('DUD_WAIT');
        phaseRef.current = 'DUD_WAIT';
        appendLog('INFO', 'Whew... supot pala.');

        schedule(() => {
          if (phaseRef.current === 'DUD_WAIT') {
            triggerDetonation();
          }
        }, DUD_WAIT_MS);
      } else {
        triggerDetonation();
      }
    }, FUSE_DURATION_MS);
  }, [appendLog, clearAllTimers, schedule, triggerDetonation]);

  const handleReset = useCallback(() => {
    clearAllTimers();
    pyromusicalRef.current?.stop();
    soundEngine.stopFuseSizzle();
    soundEngine.stopCarAlarm();
    canvasRef.current?.clear();

    setIsShakingHeavy(false);
    setTremorLevel('none');
    setShowRecoveryBar(false);
    setShowSkyHint(false);
    setLighterNearFuse(false);
    setDetonationOrigin(null);
    setViewMode('DASHBOARD');
    viewModeRef.current = 'DASHBOARD';
    setShatterVectors(generateShatterVectors(6));
    setPhase('IDLE');
    phaseRef.current = 'IDLE';

    appendLog('OK', 'git revert --hard HEAD — Production restored (barely).');
  }, [appendLog, clearAllTimers]);

  const handleEnterNightSky = useCallback(() => {
    if (phaseRef.current !== 'IDLE') return;
    soundEngine.unlock();
    setViewMode('NIGHT_SKY');
    viewModeRef.current = 'NIGHT_SKY';
  }, []);

  const handleBackToDashboard = useCallback(() => {
    pyromusicalRef.current?.stop();
    setViewMode('DASHBOARD');
    viewModeRef.current = 'DASHBOARD';
  }, []);

  const handleTogglePyromusical = useCallback(() => {
    soundEngine.unlock();
    if (pyromusicalRef.current?.isPlaying()) {
      pyromusicalRef.current.stop();
      return;
    }
    if (phaseRef.current === 'IDLE' && viewModeRef.current !== 'NIGHT_SKY') {
      setViewMode('NIGHT_SKY');
      viewModeRef.current = 'NIGHT_SKY';
    }
    soundEngine.stopCarAlarm();
    canvasRef.current?.cancelBarrage();
    pyromusicalRef.current?.start();
  }, []);

  const handleToggleMute = useCallback(() => {
    soundEngine.unlock();
    setIsMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const isSkyActive =
    phase === 'DETONATED' || (viewMode === 'NIGHT_SKY' && phase === 'IDLE');

  // Keyboard shortcuts: M to toggle mute, Space to launch a random sky firework
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInteractive = Boolean(
        target?.closest('button, a, input, textarea, select, [role="button"]'),
      );

      if (e.key === 'm' || e.key === 'M') {
        if (isInteractive && (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA')) {
          return;
        }
        handleToggleMute();
        return;
      }

      if (e.code === 'Space' && !e.repeat && !isInteractive) {
        const skyOn =
          phaseRef.current === 'DETONATED' ||
          (viewModeRef.current === 'NIGHT_SKY' && phaseRef.current === 'IDLE');
        if (!skyOn) return;
        e.preventDefault();
        const now = performance.now();
        if (now - lastRocketTimeRef.current < ROCKET_THROTTLE_MS) return;
        lastRocketTimeRef.current = now;
        const x = window.innerWidth * (0.16 + Math.random() * 0.68);
        const y = window.innerHeight * (0.16 + Math.random() * 0.34);
        soundEngine.unlock();
        spawnTapRipple(x, y);
        canvasRef.current?.launchRocket(x, y);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleMute, spawnTapRipple]);

  const handleSkyPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isSkyActive) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-interactive-ui]')) return;

    const now = performance.now();
    if (now - lastRocketTimeRef.current < ROCKET_THROTTLE_MS) return;
    lastRocketTimeRef.current = now;

    soundEngine.unlock();
    spawnTapRipple(e.clientX, e.clientY);
    canvasRef.current?.launchRocket(e.clientX, e.clientY);
  };

  const rootMotionClass = isShakingHeavy
    ? 'shake-heavy'
    : tremorLevel === 'high'
      ? 'tremor-high'
      : tremorLevel === 'low'
        ? 'tremor-low'
        : '';

  const dashboardHidden = viewMode === 'NIGHT_SKY' && phase === 'IDLE';
  const showTopSkyHint =
    !pyromusical.playing &&
    ((phase === 'DETONATED' && showSkyHint) ||
      (viewMode === 'NIGHT_SKY' && phase === 'IDLE'));
  const showBottomBar =
    (phase === 'DETONATED' && showRecoveryBar) ||
    (viewMode === 'NIGHT_SKY' && phase === 'IDLE');

  return (
    <div
      onPointerDown={handleSkyPointerDown}
      className={[
        'relative h-dvh w-full overflow-hidden bg-neutral-950 text-zinc-100 select-none',
        isSkyActive ? 'cursor-crosshair' : '',
      ].join(' ')}
    >
      {/* Atmospheric Manila Bay skyline & MOA Eye night sky backdrop */}
      <NightSkyBackdrop
        visible={phase === 'DETONATED' || viewMode === 'NIGHT_SKY'}
        pyromusicalActive={pyromusical.playing}
      />

      {/* Top-right persistent controls (Night Sky / Dashboard toggle + Mute) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto flex w-full max-w-5xl justify-end px-2.5 pt-2.5 sm:px-5 sm:pt-4">
        <div
          data-interactive-ui="true"
          className="pointer-events-auto flex h-[52px] items-center gap-2 pr-3 sm:h-[56px] sm:gap-2.5 sm:pr-4"
        >
          {phase === 'IDLE' && viewMode === 'DASHBOARD' && (
            <span
              className="hidden h-5 w-px bg-white/10 sm:mr-1 sm:block"
              aria-hidden="true"
            />
          )}

          {phase === 'IDLE' && viewMode === 'DASHBOARD' && (
            <button
              type="button"
              onClick={handleEnterNightSky}
              aria-label="Open Night Sky View"
              title="Night Sky View"
              className="flex h-9 w-9 cursor-pointer items-center justify-center gap-2 rounded-full border border-white/12 bg-neutral-950/75 text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-white/25 hover:bg-neutral-900/90 hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto sm:px-4"
            >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
              aria-hidden="true"
            >
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              <path d="M18 4l.4 1.2L19.6 5.6l-1.2.4L18 7.2l-.4-1.2L16.4 5.6l1.2-.4L18 4z" />
            </svg>
            <span className="hidden whitespace-nowrap font-mono text-[11px] font-medium sm:inline">
              Night Sky
            </span>
          </button>
        )}

        {phase === 'IDLE' && viewMode === 'NIGHT_SKY' && (
          <button
            type="button"
            onClick={handleBackToDashboard}
            aria-label="Back to Prod Dashboard"
            title="Back to Dashboard"
            className="flex h-9 w-9 cursor-pointer items-center justify-center gap-2 rounded-full border border-white/12 bg-neutral-950/75 text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-white/25 hover:bg-neutral-900/90 hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto sm:px-4"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
              aria-hidden="true"
            >
              <rect x="2" y="4" width="20" height="7" rx="2" />
              <rect x="2" y="13" width="20" height="7" rx="2" />
              <line x1="6" y1="7.5" x2="6.01" y2="7.5" />
              <line x1="6" y1="16.5" x2="6.01" y2="16.5" />
            </svg>
            <span className="hidden whitespace-nowrap font-mono text-[11px] font-medium sm:inline">
              Dashboard
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          aria-pressed={isMuted}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-neutral-950/75 text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-white/25 hover:bg-neutral-900/90 hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {isMuted ? (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>
        </div>
      </div>

      {/* Motion wrapper for tremor & detonation heavy shake */}
      <div
        aria-hidden={dashboardHidden || (phase === 'DETONATED' && showRecoveryBar)}
        className={[
          'relative z-10 h-dvh w-full transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
          dashboardHidden
            ? 'pointer-events-none scale-[0.98] opacity-0'
            : 'opacity-100',
          phase === 'DETONATED' && showRecoveryBar ? 'invisible pointer-events-none' : '',
          rootMotionClass,
        ].join(' ')}
      >
        <FakeProdDashboard
          phase={phase}
          shatterVectors={shatterVectors}
          logs={logs}
          lighterNearFuse={lighterNearFuse}
          paputokRef={paputokRef}
          getFuseTipPoint={getFuseTipPoint}
          onNearFuseChange={setLighterNearFuse}
          onBurnTick={handleBurnTick}
          onPreHeatSpark={handlePreHeatSpark}
          onIgnite={handleIgnite}
        />
      </div>

      {/* Instant tactile ripple ping where the user taps/fires in the night sky */}
      {tapRipples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="tap-ripple pointer-events-none fixed z-30 h-9 w-9 rounded-full border border-white/55"
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
        />
      ))}

      {/* Live Three.js HDR Bloom + 2D Text Shrapnel Fireworks Layer */}
      <FireworksCanvas
        ref={canvasRef}
        waterReflection={phase === 'DETONATED' || viewMode === 'NIGHT_SKY'}
      />

      {/* Flashbang & Cracked-Glass Overlay */}
      <CrackOverlay
        active={phase === 'DETONATED'}
        origin={detonationOrigin}
        detonationId={detonationId}
      />

      {/* Top HUD: Now Playing Pyromusical pill OR Sky Tap Hint */}
      {pyromusical.playing ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed top-[70px] left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-neutral-950/85 px-3.5 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.65)] backdrop-blur-md md:top-5 sm:px-4"
        >
          <div className="flex items-center gap-2 whitespace-nowrap font-mono text-[10px] font-medium tracking-wide text-zinc-100 sm:text-xs">
            <span
              className="flex h-3.5 items-end gap-[2px]"
              aria-hidden="true"
            >
              <span className="eq-bar-1 block h-full w-[3px] rounded-full bg-accent" />
              <span className="eq-bar-2 block h-full w-[3px] rounded-full bg-accent" />
              <span className="eq-bar-3 block h-full w-[3px] rounded-full bg-accent" />
            </span>
            <span className="truncate">{pyromusical.actTitle || 'Manila Bay Pyromusical'}</span>
          </div>
          <div className="h-0.5 w-48 overflow-hidden rounded-full bg-white/10 sm:w-64">
            <div
              ref={pyroProgressBarRef}
              className="h-full w-full origin-left rounded-full bg-accent will-change-transform"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      ) : (
        <div
          aria-hidden={!showTopSkyHint}
          className={[
            'pointer-events-none fixed top-[70px] left-1/2 z-30 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full border border-white/10 bg-neutral-900/75 px-3 py-1.5 font-mono text-[10px] tracking-wide text-zinc-300 shadow-lg backdrop-blur-md transition-all duration-700 whitespace-nowrap md:top-5 sm:px-3.5 sm:text-xs',
            showTopSkyHint
              ? 'translate-y-0 opacity-90'
              : '-translate-y-2 opacity-0',
          ].join(' ')}
        >
          Tap anywhere in the sky to launch fireworks
        </div>
      )}

      {/* Bottom Frosted Control / Recovery Bar */}
      <div
        data-interactive-ui="true"
        aria-hidden={!showBottomBar}
        className={[
          'fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 flex-wrap items-center justify-center gap-x-2.5 gap-y-2 rounded-xl border border-white/10 bg-neutral-900/85 px-3.5 py-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-500 sm:bottom-5 sm:w-auto sm:max-w-none sm:flex-nowrap sm:gap-3.5 sm:rounded-full sm:px-5',
          showBottomBar
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-6 opacity-0',
        ].join(' ')}
      >
        <div className="flex items-center gap-3 whitespace-nowrap font-mono text-[11px] sm:text-xs">
          <span className="flex items-center gap-1.5 whitespace-nowrap text-zinc-300">
            <span className="text-zinc-500">Prod crashes</span>
            <strong className="font-semibold tabular-nums text-zinc-50">{stats.prodCrashes}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={handleTogglePyromusical}
          disabled={!showBottomBar}
          className={[
            'cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-3.5 sm:text-xs',
            pyromusical.playing
              ? 'border border-accent/60 bg-accent/10 text-accent hover:bg-accent/20'
              : 'bg-accent text-neutral-950 hover:bg-accent-soft',
          ].join(' ')}
        >
          {pyromusical.playing ? '■ Stop show' : '▶ Play pyromusical'}
        </button>

        {phase === 'DETONATED' ? (
          <button
            type="button"
            onClick={handleReset}
            disabled={!showBottomBar}
            className="cursor-pointer whitespace-nowrap rounded-full bg-zinc-50 px-3 py-1.5 font-mono text-[11px] font-semibold text-neutral-950 transition hover:bg-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-3.5 sm:text-xs"
          >
            git revert --hard{' '}
            <span className="font-normal text-neutral-500">(Magpaputok Ulit)</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleBackToDashboard}
            disabled={!showBottomBar}
            className="cursor-pointer whitespace-nowrap rounded-full border border-white/15 bg-transparent px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:border-white/30 hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:px-3.5 sm:text-xs"
          >
            Back to Prod
          </button>
        )}
      </div>
    </div>
  );
}

export default App;
