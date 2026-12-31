import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type {
  AppPhase,
  FuseTipPoint,
  ShatterVector,
  TerminalLogEntry,
} from '../engine/types';
import { DraggableLighter } from './DraggableLighter';
import {
  PaputokBundle,
  type PaputokBundleHandle,
} from './PaputokBundle';

export interface FakeProdDashboardProps {
  phase: AppPhase;
  shatterVectors: ShatterVector[];
  logs: TerminalLogEntry[];
  lighterNearFuse: boolean;
  paputokRef: RefObject<PaputokBundleHandle | null>;
  getFuseTipPoint: () => FuseTipPoint | null;
  onNearFuseChange: (near: boolean) => void;
  onBurnTick?: (progress: number, tipViewport: FuseTipPoint | null) => void;
  onPreHeatSpark?: (x: number, y: number) => void;
  onIgnite: () => void;
}

const DEFAULT_VECTOR: ShatterVector = {
  tx: 0,
  ty: -320,
  rot: 35,
  scale: 0.85,
  delayMs: 0,
};

function getBlockStyle(
  vec: ShatterVector | undefined,
  detonated: boolean,
  restoreIndex = 0,
): CSSProperties {
  const v = vec ?? DEFAULT_VECTOR;
  if (detonated) {
    return {
      transform: `translate3d(${v.tx}px, ${v.ty}px, 0) rotate(${v.rot}deg) scale(${v.scale})`,
      opacity: 0,
      transition: `transform 700ms cubic-bezier(0.16, 1, 0.3, 1) ${v.delayMs}ms, opacity 550ms ease-out ${v.delayMs}ms`,
      pointerEvents: 'none',
    };
  }
  const restoreDelay = restoreIndex * 35;
  return {
    transform: 'translate3d(0px, 0px, 0px) rotate(0deg) scale(1)',
    opacity: 1,
    transition: `transform 560ms cubic-bezier(0.22, 1, 0.36, 1) ${restoreDelay}ms, opacity 360ms ease-out ${restoreDelay}ms`,
  };
}

function getLogLevelClass(level: TerminalLogEntry['level']): string {
  switch (level) {
    case 'OK':
      return 'text-zinc-300';
    case 'WARN':
      return 'text-zinc-100';
    case 'ERROR':
      return 'text-accent';
    case 'FATAL':
      return 'font-bold text-accent';
    default:
      return 'text-zinc-500';
  }
}

const SURFACE = 'rounded-lg border bg-neutral-900/80';

function MetricCard({
  style,
  label,
  value,
  meta,
  alert,
  detonated,
  accentValue,
  mono,
  moving,
}: {
  style: CSSProperties;
  label: string;
  value: ReactNode;
  meta: ReactNode;
  alert: boolean;
  detonated: boolean;
  accentValue?: boolean;
  mono?: boolean;
  moving: boolean;
}) {
  return (
    <div
      style={style}
      className={[
        SURFACE,
        detonated ? '' : 'backdrop-blur-sm',
        moving ? 'will-change-transform' : '',
        'flex flex-col justify-between gap-0.5 p-2.5 transition-colors sm:gap-1 sm:p-4',
        alert ? 'border-accent/60' : 'border-white/[0.08]',
      ].join(' ')}
    >
      <span className="truncate font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-zinc-500 sm:text-[10px]">
        {label}
      </span>
      <span
        className={[
          'truncate text-sm font-semibold tracking-tight sm:text-xl',
          mono ? 'font-mono' : '',
          accentValue ? 'text-accent' : 'text-zinc-50',
        ].join(' ')}
      >
        {value}
      </span>
      <span className="truncate font-mono text-[9px] text-zinc-500 sm:text-[11px]">
        {meta}
      </span>
    </div>
  );
}

export function FakeProdDashboard({
  phase,
  shatterVectors,
  logs,
  lighterNearFuse,
  paputokRef,
  getFuseTipPoint,
  onNearFuseChange,
  onBurnTick,
  onPreHeatSpark,
  onIgnite,
}: FakeProdDashboardProps) {
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = logContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [logs]);

  const detonated = phase === 'DETONATED';
  const isLit = phase === 'LIT';
  const isDudWait = phase === 'DUD_WAIT';
  const isMoving = phase !== 'IDLE';

  const statusMeta = isLit
    ? {
        dot: 'bg-accent animate-ping',
        solidDot: 'bg-accent',
        text: 'CRITICAL',
        badge: 'border-accent/50 bg-accent/10 text-accent',
      }
    : isDudWait
      ? {
          dot: 'bg-zinc-400',
          solidDot: 'bg-zinc-400',
          text: 'DEGRADED',
          badge: 'border-white/15 bg-white/[0.04] text-zinc-300',
        }
      : detonated
        ? {
            dot: 'bg-accent',
            solidDot: 'bg-accent',
            text: 'OFFLINE',
            badge: 'border-accent/50 bg-accent/10 text-accent',
          }
        : {
            dot: 'bg-zinc-100 animate-pulse',
            solidDot: 'bg-zinc-100',
            text: 'HEALTHY',
            badge: 'border-white/15 bg-white/[0.04] text-zinc-100',
          };

  return (
    <main className="relative z-10 mx-auto flex h-dvh w-full max-w-5xl flex-col gap-2 overflow-hidden px-2.5 py-2.5 sm:gap-3 sm:px-5 sm:py-4">
      {/* 1. Top Status Bar (h-[52px]/h-[56px] and pr-[108px]/pr-[216px] align with the max-w-5xl top-right controls in App.tsx) */}
      <header
        style={getBlockStyle(shatterVectors[0], detonated, 0)}
        className={[
          SURFACE,
          detonated ? '' : 'backdrop-blur-sm',
          isMoving ? 'will-change-transform' : '',
          'flex h-[52px] shrink-0 flex-nowrap items-center justify-between gap-x-2 border-white/[0.08] pl-3 pr-[108px] sm:h-[56px] sm:gap-x-3 sm:pl-4 sm:pr-[216px]',
        ].join(' ')}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-50 text-neutral-950"
            aria-hidden="true"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <ellipse cx="12" cy="5" rx="8" ry="3" />
              <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
              <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
            </svg>
          </span>
          <div className="flex min-w-0 flex-col leading-tight sm:flex-row sm:items-baseline sm:gap-3">
            <span className="truncate text-xs font-semibold tracking-tight text-zinc-50 sm:text-sm">
              prod-cluster-ph-01
            </span>
            <span className="truncate font-mono text-[10px] text-zinc-500 sm:text-[11px]">
              ap-southeast-1 · Manila
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span className="hidden rounded-md border border-white/10 px-2 py-1 font-mono text-[10px] font-medium text-zinc-400 md:inline sm:text-[11px]">
            Backups: <span className="text-zinc-100">None (YOLO)</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.12em] sm:px-2.5 sm:py-1 sm:text-[11px] ${statusMeta.badge}`}
          >
            <span className="relative flex h-1.5 w-1.5">
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${statusMeta.dot}`}
              />
              <span
                className={`relative inline-flex h-1.5 w-1.5 rounded-full ${statusMeta.solidDot}`}
              />
            </span>
            {statusMeta.text}
          </span>
        </div>
      </header>

      {/* 2, 3, 4. Metric Cards */}
      <section
        aria-label="Production cluster metrics"
        className="grid shrink-0 grid-cols-3 gap-1.5 sm:gap-3"
      >
        <MetricCard
          style={getBlockStyle(shatterVectors[1], detonated, 1)}
          label="Uptime"
          value="99.99%"
          meta="PostgreSQL · 4,269 conns"
          alert={isLit}
          detonated={detonated}
          moving={isMoving}
        />
        <MetricCard
          style={getBlockStyle(shatterVectors[2], detonated, 2)}
          label="Deploy Target"
          value="main"
          meta="--no-verify · Interns: 1"
          alert={isLit}
          detonated={detonated}
          moving={isMoving}
          mono
        />
        <MetricCard
          style={getBlockStyle(shatterVectors[3], detonated, 3)}
          label="Rollback Plan"
          value="Dasal lang"
          meta="PHP 1.2M/hr at risk"
          alert={isLit}
          detonated={detonated}
          moving={isMoving}
          accentValue
        />
      </section>

      {/* 5. Centerpiece Rack Stage */}
      <section
        aria-label="prod-db-01 server rack stage"
        style={getBlockStyle(shatterVectors[4], detonated, 4)}
        className={[
          'relative flex min-h-0 flex-1 flex-col justify-between overflow-visible rounded-xl border bg-neutral-900/80 p-3 transition-[border-color,box-shadow] duration-300 sm:p-5',
          detonated ? '' : 'backdrop-blur-sm',
          isMoving ? 'will-change-transform' : '',
          isLit
            ? 'border-accent/70 shadow-[0_0_40px_-8px_var(--color-accent)]'
            : isDudWait
              ? 'border-white/20'
              : 'border-white/[0.08]',
        ].join(' ')}
      >
        {/* Top rack bezel bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] pb-2 sm:pb-2.5">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-400 sm:text-[11px]">
            Rack 04 <span className="text-zinc-600">/</span>{' '}
            <span className="text-zinc-100">prod-db-01</span>
          </span>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLit ? 'bg-accent animate-ping' : isDudWait ? 'bg-zinc-400' : 'bg-zinc-100'}`}
            />
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLit ? 'bg-accent animate-pulse' : 'bg-zinc-500'}`}
            />
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLit ? 'bg-accent/70 animate-pulse' : 'bg-zinc-700'}`}
            />
          </div>
        </div>

        {/* Subtle dot-grid texture behind the firecracker */}
        <div
          className="pointer-events-none absolute inset-x-4 inset-y-12 rounded-lg opacity-[0.35]"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(255,255,255,0.09) 1px, transparent 1.2px)',
            backgroundSize: '16px 16px',
            maskImage:
              'radial-gradient(ellipse 70% 70% at 50% 50%, #000 40%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 70% 70% at 50% 50%, #000 40%, transparent 100%)',
          }}
          aria-hidden="true"
        />

        {/* Hero stage containing PaputokBundle & DraggableLighter */}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-1 sm:flex-row sm:gap-8">
          <div className="flex flex-col items-center justify-center">
            <PaputokBundle
              ref={paputokRef}
              phase={phase}
              lighterNearFuse={lighterNearFuse}
              onBurnTick={onBurnTick}
              onIgnite={onIgnite}
            />
          </div>

          <div className="flex shrink-0 items-center justify-center">
            <DraggableLighter
              phase={phase}
              getFuseTipPoint={getFuseTipPoint}
              onNearFuseChange={onNearFuseChange}
              onPreHeatSpark={onPreHeatSpark}
              onIgnite={onIgnite}
            />
          </div>
        </div>

        {/* Bottom rack bezel */}
        <div className="flex shrink-0 items-center justify-between border-t border-white/[0.06] pt-2 font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-600 sm:text-[10px]">
          <span>Chassis: primary-rw</span>
          <span>
            Auto-failover: <span className="text-zinc-400">off</span>
          </span>
        </div>
      </section>

      {/* 6. Live Panic Terminal */}
      <section
        aria-label="Live production terminal logs"
        style={getBlockStyle(shatterVectors[5], detonated, 5)}
        className={[
          'flex h-[132px] shrink-0 flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-neutral-950/90 sm:h-[164px]',
          isMoving ? 'will-change-transform' : '',
        ].join(' ')}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] px-3 py-1.5">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
            <span className="h-2 w-2 rounded-full bg-zinc-700" />
          </div>
          <span className="truncate font-mono text-[10px] text-zinc-500 sm:text-[11px]">
            tail -f /var/log/panic.log
          </span>
          <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-zinc-500">
            <span className={`h-1.5 w-1.5 rounded-full ${isLit ? 'bg-accent' : 'bg-zinc-400'}`} />
            live
          </span>
        </div>

        <div
          ref={logContainerRef}
          className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2 font-mono text-[10px] leading-relaxed sm:text-[11px]"
          role="log"
          aria-live="polite"
        >
          {logs.map((entry) => (
            <div key={entry.id} className="break-words">
              <span className="text-zinc-600">{entry.time}</span>{' '}
              <span className={getLogLevelClass(entry.level)}>
                {entry.level.padEnd(5, '\u00a0')}
              </span>{' '}
              <span
                className={
                  entry.level === 'FATAL' ? 'text-zinc-50' : 'text-zinc-300'
                }
              >
                {entry.message}
              </span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
