import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { soundEngine } from '../engine/audio';
import type { AppPhase, FuseTipPoint } from '../engine/types';

export interface DraggableLighterProps {
  phase: AppPhase;
  getFuseTipPoint: () => FuseTipPoint | null;
  onNearFuseChange: (near: boolean) => void;
  onPreHeatSpark?: (x: number, y: number) => void;
  onIgnite: () => void;
}

const NEAR_RADIUS_PX = 80;
const IGNITE_RADIUS_PX = 56;
const TOUCH_OFFSET_Y = -52;
const PRE_HEAT_INTERVAL_MS = 85;

export function DraggableLighter({
  phase,
  getFuseTipPoint,
  onNearFuseChange,
  onPreHeatSpark,
  onIgnite,
}: DraggableLighterProps) {
  const dragNodeRef = useRef<HTMLDivElement | null>(null);
  const flameTipRef = useRef<HTMLSpanElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const lastPreHeatRef = useRef(0);
  const onPreHeatSparkRef = useRef(onPreHeatSpark);
  onPreHeatSparkRef.current = onPreHeatSpark;

  const dragCacheRef = useRef<{
    startX: number;
    startY: number;
    touchOffset: number;
    baseFlameX: number;
    baseFlameY: number;
    fuseX: number | null;
    fuseY: number | null;
  }>({
    startX: 0,
    startY: 0,
    touchOffset: 0,
    baseFlameX: 0,
    baseFlameY: 0,
    fuseX: null,
    fuseY: null,
  });

  const motionRef = useRef({
    targetX: 0,
    targetY: 0,
    curX: 0,
    curY: 0,
    curRot: 0,
    lastFrameMs: 0,
  });

  const nearRef = useRef(false);
  const ignitedRef = useRef(false);

  const [isDragging, setIsDragging] = useState(false);
  const [isNear, setIsNear] = useState(false);

  const stopDragLoop = () => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
  };

  const setNearState = (next: boolean) => {
    if (nearRef.current === next) return;
    nearRef.current = next;
    setIsNear(next);
    onNearFuseChange(next);
  };

  const resetPosition = (animate = true) => {
    stopDragLoop();
    const node = dragNodeRef.current;
    motionRef.current.targetX = 0;
    motionRef.current.targetY = 0;
    motionRef.current.curX = 0;
    motionRef.current.curY = 0;
    motionRef.current.curRot = 0;
    if (!node) return;
    node.style.transition = animate
      ? 'transform 420ms cubic-bezier(0.34, 1.4, 0.64, 1)'
      : 'none';
    node.style.transform = 'translate3d(0px, 0px, 0px)';
  };

  const runDragLoop = (now: number) => {
    const node = dragNodeRef.current;
    if (!node || pointerIdRef.current === null || ignitedRef.current) {
      dragRafRef.current = null;
      return;
    }

    const m = motionRef.current;
    const prevX = m.curX;
    const dt = m.lastFrameMs > 0 ? Math.min(2.5, (now - m.lastFrameMs) / 16.667) : 1;
    m.lastFrameMs = now;

    // Gentle magnetic tug toward the fuse tip when inside the near-fuse zone
    let goalX = m.targetX;
    let goalY = m.targetY;
    const c = dragCacheRef.current;
    if (nearRef.current && c.fuseX !== null && c.fuseY !== null) {
      const tipX = c.baseFlameX + m.targetX;
      const tipY = c.baseFlameY + m.targetY;
      const d = Math.hypot(c.fuseX - tipX, c.fuseY - tipY);
      if (d > 1) {
        const pull = Math.min(8, (1 - Math.min(1, d / NEAR_RADIUS_PX)) * 12);
        goalX += ((c.fuseX - tipX) / d) * pull;
        goalY += ((c.fuseY - tipY) / d) * pull;
      }
    }

    const follow = 1 - Math.pow(1 - 0.36, dt);
    m.curX += (goalX - m.curX) * follow;
    m.curY += (goalY - m.curY) * follow;

    // Velocity-based spring tilt for tactile weighted feel
    const velX = (m.curX - prevX) / Math.max(0.5, dt);
    const targetRot = Math.max(-18, Math.min(18, velX * 0.85 + m.curX * 0.03));
    const rotFollow = 1 - Math.pow(1 - 0.24, dt);
    m.curRot += (targetRot - m.curRot) * rotFollow;

    node.style.transition = 'none';
    node.style.transform = `translate3d(${m.curX.toFixed(2)}px, ${m.curY.toFixed(2)}px, 0px) rotate(${m.curRot.toFixed(2)}deg)`;

    // Throttled pre-ignition ember sparks when hovering near fuse
    if (nearRef.current && c.fuseX !== null && c.fuseY !== null) {
      if (now - lastPreHeatRef.current >= PRE_HEAT_INTERVAL_MS) {
        lastPreHeatRef.current = now;
        onPreHeatSparkRef.current?.(c.fuseX, c.fuseY);
      }
    }

    dragRafRef.current = requestAnimationFrame(runDragLoop);
  };

  // Cleanup animation frame / timers on unmount
  useEffect(() => {
    return () => {
      stopDragLoop();
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, []);

  // Retreat smoothly after ignition instead of snapping invisible
  useEffect(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }

    if (phase !== 'IDLE') {
      pointerIdRef.current = null;
      stopDragLoop();
      setIsDragging(false);
      setNearState(false);
      ignitedRef.current = false;
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        resetPosition(false);
      }, 320);
    } else {
      ignitedRef.current = false;
      resetPosition(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== 'IDLE' || ignitedRef.current) return;
    soundEngine.unlock();
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture support
    }

    const touchOffset = e.pointerType === 'touch' ? TOUCH_OFFSET_Y : 0;
    const node = dragNodeRef.current;
    if (node) {
      node.style.transition = 'none';
      node.style.transform = 'translate3d(0px, 0px, 0px)';
    }

    // Measure resting flame tip and fuse tip ONCE at pointerdown (zero reflows during drag)
    const tipRect = flameTipRef.current?.getBoundingClientRect();
    const fuseTip = getFuseTipPoint();
    dragCacheRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      touchOffset,
      baseFlameX: tipRect ? tipRect.left + tipRect.width / 2 : e.clientX,
      baseFlameY: tipRect ? tipRect.top + tipRect.height / 2 : e.clientY,
      fuseX: fuseTip ? fuseTip.x : null,
      fuseY: fuseTip ? fuseTip.y : null,
    };

    pointerIdRef.current = e.pointerId;
    motionRef.current = {
      targetX: 0,
      targetY: touchOffset,
      curX: 0,
      curY: 0,
      curRot: 0,
      lastFrameMs: 0,
    };

    setIsDragging(true);
    stopDragLoop();
    dragRafRef.current = requestAnimationFrame(runDragLoop);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId || phase !== 'IDLE' || ignitedRef.current) {
      return;
    }
    e.stopPropagation();

    const c = dragCacheRef.current;
    const dx = e.clientX - c.startX;
    const dy = e.clientY - c.startY + c.touchOffset;

    motionRef.current.targetX = dx;
    motionRef.current.targetY = dy;

    if (c.fuseX === null || c.fuseY === null) return;
    const tipX = c.baseFlameX + dx;
    const tipY = c.baseFlameY + dy;
    const dist = Math.hypot(tipX - c.fuseX, tipY - c.fuseY);

    setNearState(dist <= NEAR_RADIUS_PX);

    if (dist <= IGNITE_RADIUS_PX) {
      ignitedRef.current = true;
      pointerIdRef.current = null;
      stopDragLoop();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      setIsDragging(false);
      setNearState(false);
      onIgnite();
    }
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    stopDragLoop();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setIsDragging(false);
    setNearState(false);
    if (!ignitedRef.current) {
      resetPosition(true);
    }
  };

  const isIdle = phase === 'IDLE';
  const flameScale = isNear ? 1.48 : isDragging ? 1.28 : 1;

  return (
    <div
      data-interactive-ui="true"
      className={[
        'relative flex flex-col items-center justify-center transition-[transform,opacity] duration-300 ease-out',
        isIdle
          ? 'opacity-100 scale-100'
          : 'pointer-events-none opacity-0 scale-90',
      ].join(' ')}
      aria-hidden={!isIdle}
    >
      {/* Subtle dock cradle */}
      <div className="relative flex flex-col items-center rounded-xl border border-dashed border-white/15 bg-neutral-950/60 px-3 py-2 sm:px-3.5 sm:py-2.5">
        <div
          ref={dragNodeRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{ touchAction: 'none' }}
          role="button"
          tabIndex={isIdle ? 0 : -1}
          aria-label="Drag lighter flame to the firecracker fuse to ignite"
          onKeyDown={(e) => {
            if (isIdle && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              soundEngine.unlock();
              onIgnite();
            }
          }}
          className={[
            'relative z-30 flex flex-col items-center select-none will-change-transform focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent',
            isDragging ? 'cursor-grabbing' : 'cursor-grab',
          ].join(' ')}
        >
          {/* Flame tip measurement marker */}
          <span
            ref={flameTipRef}
            className="pointer-events-none absolute top-0 left-1/2 h-1 w-1 -translate-x-1/2"
            aria-hidden="true"
          />

          <svg
            width="44"
            height="86"
            viewBox="0 0 44 86"
            className="block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="lighter-body" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#27272a" stopOpacity="0.95" />
                <stop offset="30%" stopColor="#52525b" stopOpacity="0.9" />
                <stop offset="68%" stopColor="#3f3f46" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#18181b" stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id="lighter-fuel" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a1a1aa" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#52525b" stopOpacity="0.6" />
              </linearGradient>
              <linearGradient id="lighter-metal" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#525252" />
                <stop offset="30%" stopColor="#e5e5e5" />
                <stop offset="65%" stopColor="#a3a3a3" />
                <stop offset="100%" stopColor="#404040" />
              </linearGradient>
              <radialGradient id="flame-halo" cx="50%" cy="60%" r="50%">
                <stop offset="0%" stopColor="rgba(255, 190, 165, 0.7)" />
                <stop offset="55%" stopColor="rgba(255, 106, 61, 0.25)" />
                <stop offset="100%" stopColor="rgba(255, 106, 61, 0)" />
              </radialGradient>
            </defs>

            {/* Flickering flame */}
            <g
              transform={`translate(22 24) scale(${flameScale}) translate(-22 -24)`}
              style={{ transition: 'transform 140ms ease-out' }}
            >
              <circle cx="22" cy="14" r="16" fill="url(#flame-halo)" />
              <g className="flame-flicker" style={{ transformOrigin: '22px 26px' }}>
                <path
                  d="M 22 2 C 29 11, 31 19, 27 25 C 25 28, 19 28, 17 25 C 13 19, 15 11, 22 2 Z"
                  fill="#ff6a3d"
                />
                <path
                  d="M 22 7 C 26 14, 27 20, 24.5 24.5 C 23 26.5, 21 26.5, 19.5 24.5 C 17 20, 18 14, 22 7 Z"
                  fill="#ffd2c2"
                />
                <ellipse cx="22" cy="23.5" rx="2.4" ry="3.2" fill="#ffffff" opacity="0.9" />
              </g>
            </g>

            {/* Metallic wind guard chimney */}
            <rect
              x="14"
              y="26"
              width="16"
              height="16"
              rx="2.5"
              fill="url(#lighter-metal)"
              stroke="#262626"
              strokeWidth="0.9"
            />
            <rect x="17" y="30" width="3" height="6" rx="1" fill="#171717" opacity="0.65" />
            <rect x="24" y="30" width="3" height="6" rx="1" fill="#171717" opacity="0.65" />

            {/* Spark wheel & red ignition button */}
            <circle cx="17" cy="36" r="4" fill="#404040" stroke="#d4d4d4" strokeWidth="0.8" />
            <rect x="28" y="33" width="6" height="9" rx="2" fill="#ff6a3d" stroke="#8a2a0e" strokeWidth="0.8" />

            {/* Translucent disposable plastic body */}
            <rect
              x="9"
              y="41"
              width="26"
              height="40"
              rx="7"
              fill="url(#lighter-body)"
              stroke="#09090b"
              strokeWidth="1.2"
            />
            {/* Inner butane chamber & liquid level */}
            <rect x="13" y="47" width="18" height="29" rx="3" fill="url(#lighter-fuel)" />
            <line
              x1="13"
              y1="57"
              x2="31"
              y2="57"
              stroke="rgba(255,255,255,0.4)"
              strokeWidth="0.9"
            />
            {/* Specular highlight */}
            <rect
              x="12"
              y="45"
              width="3.2"
              height="31"
              rx="1.6"
              fill="rgba(255,255,255,0.34)"
            />
            {/* Bottom base rim */}
            <rect x="11" y="77" width="22" height="5" rx="2.5" fill="#18181b" />
          </svg>
        </div>

        {/* Lightweight dock grounding shadow (avoids SVG drop-shadow filter cost during drag) */}
        <div
          aria-hidden="true"
          className={[
            'pointer-events-none -mt-0.5 h-1.5 w-8 rounded-full bg-black/55 blur-[2px] transition-opacity duration-200',
            isDragging ? 'opacity-20' : 'opacity-100',
          ].join(' ')}
        />

        {/* Bobbing drag hint */}
        <span
          className={[
            'mt-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] transition-opacity duration-200',
            isNear ? 'text-accent' : 'text-zinc-400',
            isDragging ? 'opacity-0' : 'animate-bounce opacity-100',
          ].join(' ')}
        >
          {isNear ? 'Ignite!' : 'Drag to fuse'}
        </span>
      </div>
    </div>
  );
}
