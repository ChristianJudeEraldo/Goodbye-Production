import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { AppPhase, FuseTipPoint } from '../engine/types';

export interface PaputokBundleHandle {
  getFuseTipPoint: () => FuseTipPoint | null;
  getOriginPoint: () => FuseTipPoint | null;
}

export interface PaputokBundleProps {
  phase: AppPhase;
  lighterNearFuse: boolean;
  onIgnite: () => void;
  onBurnTick?: (progress: number, tipViewport: FuseTipPoint | null) => void;
  igniteDurationMs?: number;
}

const SVG_WIDTH = 360;
const SVG_HEIGHT = 152;
const FUSE_PATH_D = 'M 282 76 C 304 74, 314 58, 326 48 C 333 42, 338 38, 344 34';
const BODY_CENTER_X = 166;
const BODY_CENTER_Y = 78;

function svgToViewport(
  svg: SVGSVGElement,
  x: number,
  y: number,
): FuseTipPoint {
  const ctm = svg.getScreenCTM();
  if (ctm && typeof svg.createSVGPoint === 'function') {
    const pt = svg.createSVGPoint();
    pt.x = x;
    pt.y = y;
    const screenPt = pt.matrixTransform(ctm);
    if (Number.isFinite(screenPt.x) && Number.isFinite(screenPt.y)) {
      return { x: screenPt.x, y: screenPt.y };
    }
  }
  const rect = svg.getBoundingClientRect();
  return {
    x: rect.left + (x / SVG_WIDTH) * rect.width,
    y: rect.top + (y / SVG_HEIGHT) * rect.height,
  };
}

export const PaputokBundle = forwardRef<PaputokBundleHandle, PaputokBundleProps>(
  function PaputokBundle(
    { phase, lighterNearFuse, onIgnite, onBurnTick, igniteDurationMs = 2200 },
    ref,
  ) {
    const svgRef = useRef<SVGSVGElement | null>(null);
    const fusePathRef = useRef<SVGPathElement | null>(null);
    const fuseStripeRef = useRef<SVGPathElement | null>(null);
    const emberGroupRef = useRef<SVGGElement | null>(null);
    const totalLenRef = useRef<number>(84);
    const progressRef = useRef<number>(0);
    const tipSvgRef = useRef<{ x: number; y: number }>({ x: 344, y: 34 });
    const cachedRectRef = useRef<DOMRect | null>(null);
    const onBurnTickRef = useRef(onBurnTick);
    onBurnTickRef.current = onBurnTick;

    const [fuseLength, setFuseLength] = useState<number>(84);
    const [staticTipSvg, setStaticTipSvg] = useState<{ x: number; y: number }>({
      x: 344,
      y: 34,
    });

    const applyFuseDom = (progress: number): { x: number; y: number } => {
      const path = fusePathRef.current;
      const total = totalLenRef.current || path?.getTotalLength() || 84;
      const offsetPx = `${(total * progress).toFixed(2)}px`;
      if (path) {
        path.style.strokeDashoffset = offsetPx;
      }
      if (fuseStripeRef.current) {
        fuseStripeRef.current.style.strokeDashoffset = offsetPx;
      }
      if (path) {
        const currentLen = Math.max(0, total * (1 - progress));
        try {
          const pt = path.getPointAtLength(currentLen);
          tipSvgRef.current = { x: pt.x, y: pt.y };
          if (emberGroupRef.current) {
            emberGroupRef.current.setAttribute(
              'transform',
              `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`,
            );
          }
          return tipSvgRef.current;
        } catch {
          // Fallback if SVG geometry is not yet measured
        }
      }
      return tipSvgRef.current;
    };

    const syncStaticTip = (progress: number) => {
      const pt = applyFuseDom(progress);
      setStaticTipSvg({ x: pt.x, y: pt.y });
    };

    // Measure SVG path length on mount
    useEffect(() => {
      const path = fusePathRef.current;
      if (!path) return;
      const len = path.getTotalLength();
      if (len > 0 && Number.isFinite(len)) {
        totalLenRef.current = len;
        setFuseLength(len);
        syncStaticTip(progressRef.current);
      }
    }, []);

    // Animate fuse shortening directly via SVG refs during LIT (zero React re-renders!)
    useEffect(() => {
      if (phase === 'IDLE') {
        progressRef.current = 0;
        cachedRectRef.current = null;
        syncStaticTip(0);
        return;
      }

      if (phase === 'DUD_WAIT') {
        // Freeze fuse tip right where it stopped for the supot gag
        cachedRectRef.current = null;
        syncStaticTip(progressRef.current);
        return;
      }

      if (phase !== 'LIT') {
        cachedRectRef.current = null;
        return;
      }

      const measureRect = () => {
        const svg = svgRef.current;
        if (svg) {
          cachedRectRef.current = svg.getBoundingClientRect();
        }
      };
      measureRect();
      window.addEventListener('resize', measureRect);

      let rafId = 0;
      const startTime = performance.now();
      const maxProgress = 0.94;

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const rawProgress = Math.min(elapsed / igniteDurationMs, 1);
        const p = rawProgress * maxProgress;
        progressRef.current = p;
        const pt = applyFuseDom(p);

        const rect = cachedRectRef.current;
        const tipViewport: FuseTipPoint | null =
          rect && rect.width > 0 && rect.height > 0
            ? {
                x: rect.left + (pt.x / SVG_WIDTH) * rect.width,
                y: rect.top + (pt.y / SVG_HEIGHT) * rect.height,
              }
            : null;
        onBurnTickRef.current?.(rawProgress, tipViewport);

        if (elapsed < igniteDurationMs) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', measureRect);
      };
    }, [phase, igniteDurationMs]);

    useImperativeHandle(ref, () => ({
      getFuseTipPoint: () => {
        const svg = svgRef.current;
        const path = fusePathRef.current;
        if (!svg || !path) return null;
        const total = totalLenRef.current || path.getTotalLength() || 84;
        const currentLen = Math.max(0, total * (1 - progressRef.current));
        try {
          const pt = path.getPointAtLength(currentLen);
          return svgToViewport(svg, pt.x, pt.y);
        } catch {
          return svgToViewport(svg, tipSvgRef.current.x, tipSvgRef.current.y);
        }
      },
      getOriginPoint: () => {
        const svg = svgRef.current;
        if (!svg) return null;
        return svgToViewport(svg, BODY_CENTER_X, BODY_CENTER_Y);
      },
    }));

    const isIdle = phase === 'IDLE';
    const isLit = phase === 'LIT';
    const isDudWait = phase === 'DUD_WAIT';

    // Position CSS smoke wisps roughly above the SVG tip in percentage coords
    const tipLeftPct = (staticTipSvg.x / SVG_WIDTH) * 100;
    const tipTopPct = (staticTipSvg.y / SVG_HEIGHT) * 100;

    return (
      <div className="relative flex w-full max-w-[330px] flex-col items-center gap-2 sm:max-w-[360px]">
        <div className="relative w-full">
          {/* Rising gray smoke wisps during the supot dud pause */}
          {isDudWait && (
            <div
              className="pointer-events-none absolute z-10"
              style={{
                left: `${tipLeftPct}%`,
                top: `${tipTopPct}%`,
                transform: 'translate(-50%, -65%)',
              }}
              aria-hidden="true"
            >
              <span
                className="smoke-wisp absolute -left-2 -top-2 h-4 w-4 rounded-full bg-zinc-400/60 blur-[2px]"
                style={{ animationDelay: '0ms' }}
              />
              <span
                className="smoke-wisp absolute left-0 -top-4 h-5 w-5 rounded-full bg-zinc-300/50 blur-[3px]"
                style={{ animationDelay: '260ms' }}
              />
              <span
                className="smoke-wisp absolute -left-3 -top-6 h-6 w-6 rounded-full bg-zinc-500/45 blur-[4px]"
                style={{ animationDelay: '520ms' }}
              />
            </div>
          )}

          <svg
            ref={svgRef}
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="block h-auto w-full overflow-visible select-none drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)]"
            role="img"
            aria-label="Goodbye Production red Pinoy paputok strapped onto prod-db-01"
          >
            <defs>
              <linearGradient id="tube-red-top" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3f3f46" />
                <stop offset="40%" stopColor="#27272a" />
                <stop offset="100%" stopColor="#121214" />
              </linearGradient>
              <linearGradient id="tube-red-main" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffa385" />
                <stop offset="20%" stopColor="#ff6a3d" />
                <stop offset="65%" stopColor="#e04e22" />
                <stop offset="100%" stopColor="#8a2a0e" />
              </linearGradient>
              <linearGradient id="tube-red-bottom" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3f3f46" />
                <stop offset="55%" stopColor="#1f1f23" />
                <stop offset="100%" stopColor="#0a0a0b" />
              </linearGradient>
              <linearGradient id="duct-tape" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#525252" />
                <stop offset="28%" stopColor="#d4d4d4" />
                <stop offset="55%" stopColor="#a3a3a3" />
                <stop offset="80%" stopColor="#e5e5e5" />
                <stop offset="100%" stopColor="#404040" />
              </linearGradient>
              <linearGradient id="end-cap" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#e5e5e5" />
                <stop offset="55%" stopColor="#a3a3a3" />
                <stop offset="100%" stopColor="#525252" />
              </linearGradient>
              <linearGradient id="label-paper" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fafafa" />
                <stop offset="100%" stopColor="#e4e4e7" />
              </linearGradient>
              <radialGradient id="ember-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="35%" stopColor="#ffd2c2" />
                <stop offset="68%" stopColor="rgba(255, 106, 61, 0.85)" />
                <stop offset="100%" stopColor="rgba(255, 106, 61, 0)" />
              </radialGradient>
              <radialGradient id="target-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(255, 180, 150, 0.9)" />
                <stop offset="50%" stopColor="rgba(255, 106, 61, 0.4)" />
                <stop offset="100%" stopColor="rgba(255, 106, 61, 0)" />
              </radialGradient>
            </defs>

            {/* Subtle grounded shadow across rack chassis */}
            <ellipse
              cx="166"
              cy="128"
              rx="128"
              ry="12"
              fill="rgba(0,0,0,0.55)"
            />

            {/* Back/top secondary paputok tube */}
            <g transform="rotate(-1.8 166 56)">
              <rect
                x="56"
                y="34"
                width="210"
                height="30"
                rx="11"
                fill="url(#tube-red-top)"
                stroke="#09090b"
                strokeWidth="1.4"
              />
              <ellipse cx="56" cy="49" rx="6" ry="15" fill="url(#end-cap)" />
              <ellipse cx="266" cy="49" rx="6" ry="15" fill="#27272a" />
            </g>

            {/* Lower secondary paputok tube */}
            <g transform="rotate(1.4 166 102)">
              <rect
                x="62"
                y="88"
                width="206"
                height="30"
                rx="11"
                fill="url(#tube-red-bottom)"
                stroke="#09090b"
                strokeWidth="1.4"
              />
              <ellipse cx="62" cy="103" rx="6" ry="15" fill="url(#end-cap)" />
              <ellipse cx="268" cy="103" rx="6" ry="15" fill="#18181b" />
            </g>

            {/* Center hero chunky paputok tube */}
            <g>
              <rect
                x="44"
                y="50"
                width="238"
                height="52"
                rx="14"
                fill="url(#tube-red-main)"
                stroke="#5a1a08"
                strokeWidth="1.8"
              />
              {/* Gloss highlight stripe */}
              <rect
                x="60"
                y="56"
                width="204"
                height="6"
                rx="3"
                fill="rgba(255,255,255,0.28)"
              />

              {/* Left crimped cardboard end-cap */}
              <ellipse
                cx="44"
                cy="76"
                rx="9"
                ry="26"
                fill="url(#end-cap)"
                stroke="#262626"
                strokeWidth="1.5"
              />
              <ellipse cx="42" cy="76" rx="4.5" ry="18" fill="#262626" opacity="0.45" />

              {/* Right crimped fuse-side end-cap */}
              <ellipse
                cx="282"
                cy="76"
                rx="9"
                ry="26"
                fill="#c2410c"
                stroke="#5a1a08"
                strokeWidth="1.5"
              />
              <ellipse cx="283" cy="76" rx="4.5" ry="13" fill="#18181b" />

              {/* Yellow warning label wrap */}
              <rect
                x="96"
                y="52"
                width="142"
                height="48"
                rx="3"
                fill="url(#label-paper)"
                stroke="#18181b"
                strokeWidth="1.2"
              />
              {/* Tiny hazard stripes top/bottom of label */}
              <rect x="96" y="52" width="142" height="5" fill="#18181b" />
              <rect x="96" y="95" width="142" height="5" fill="#18181b" />

              {/* Bold firecracker label */}
              <text
                x="167"
                y="70"
                textAnchor="middle"
                fill="#09090b"
                fontSize="11.2"
                fontWeight="900"
                letterSpacing="0.5"
                fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
              >
                GOODBYE
              </text>
              <text
                x="167"
                y="82"
                textAnchor="middle"
                fill="#09090b"
                fontSize="10.5"
                fontWeight="900"
                letterSpacing="0.9"
                fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
              >
                PRODUCTION
              </text>

              {/* Monospace rm -rf pill badge */}
              <rect
                x="141"
                y="84"
                width="52"
                height="13"
                rx="3"
                fill="#09090b"
                stroke="#ff6a3d"
                strokeWidth="0.9"
              />
              <text
                x="167"
                y="93.5"
                textAnchor="middle"
                fill="#ff6a3d"
                fontSize="8.8"
                fontWeight="700"
                fontFamily="'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                rm -rf
              </text>
            </g>

            {/* Silver duct tape straps holding the bundle to the chassis */}
            <g opacity="0.96">
              <path
                d="M 74 28 L 92 26 L 100 124 L 82 126 Z"
                fill="url(#duct-tape)"
                stroke="#262626"
                strokeWidth="1"
              />
              <line
                x1="82"
                y1="27"
                x2="90"
                y2="125"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1.2"
              />
              <path
                d="M 244 26 L 262 28 L 254 126 L 236 124 Z"
                fill="url(#duct-tape)"
                stroke="#262626"
                strokeWidth="1"
              />
              <line
                x1="252"
                y1="27"
                x2="244"
                y2="125"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1.2"
              />
            </g>

            {/* Subtle burnt ash residue trace behind the live fuse */}
            <path
              d={FUSE_PATH_D}
              fill="none"
              stroke="rgba(39, 39, 42, 0.55)"
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Main braided Pinoy fuse shortening via direct ref stroke-dashoffset */}
            <path
              ref={fusePathRef}
              d={FUSE_PATH_D}
              fill="none"
              stroke="#d4d4d8"
              strokeWidth="4.4"
              strokeLinecap="round"
              strokeDasharray={fuseLength}
              style={{ strokeDashoffset: '0px' }}
            />
            <path
              ref={fuseStripeRef}
              d={FUSE_PATH_D}
              fill="none"
              stroke="#52525b"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray={fuseLength}
              style={{ strokeDashoffset: '0px' }}
              opacity="0.65"
            />

            {/* IDLE pulsing target indicator at the fuse tip */}
            {isIdle && (
              <g pointerEvents="none">
                <circle
                  cx={staticTipSvg.x}
                  cy={staticTipSvg.y}
                  r={lighterNearFuse ? 24 : 16}
                  fill="url(#target-glow)"
                />
                <circle
                  cx={staticTipSvg.x}
                  cy={staticTipSvg.y}
                  r={lighterNearFuse ? 14 : 10}
                  fill="none"
                  stroke={lighterNearFuse ? '#ffffff' : '#ff6a3d'}
                  strokeWidth={lighterNearFuse ? 2.4 : 1.6}
                  strokeDasharray="4 3"
                  className="ember-pulse"
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                />
                <circle
                  cx={staticTipSvg.x}
                  cy={staticTipSvg.y}
                  r={lighterNearFuse ? 4.5 : 3}
                  fill={lighterNearFuse ? '#ffffff' : '#ffd2c2'}
                />
              </g>
            )}

            {/* LIT burning ember bead at the active fuse tip (moved directly via ref) */}
            {isLit && (
              <g
                ref={emberGroupRef}
                pointerEvents="none"
                transform={`translate(${tipSvgRef.current.x} ${tipSvgRef.current.y})`}
              >
                <circle
                  cx="0"
                  cy="0"
                  r="18"
                  fill="url(#ember-glow)"
                  className="ember-pulse"
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                />
                <circle cx="0" cy="0" r="5" fill="#ffd2c2" />
                <circle cx="0" cy="0" r="2.4" fill="#ffffff" />
              </g>
            )}

            {/* DUD_WAIT charred tip (no bright ember — looks like a supot dud!) */}
            {isDudWait && (
              <circle
                cx={staticTipSvg.x}
                cy={staticTipSvg.y}
                r="3.2"
                fill="#27272a"
                stroke="#52525b"
                strokeWidth="1"
              />
            )}
          </svg>
        </div>

        {/* Taglish warning caption */}
        <p className="text-center font-mono text-[10px] tracking-wide text-zinc-500 sm:text-[11px]">
          &ldquo;Bawal sa intern. Huwag itapon sa staging.&rdquo;
        </p>

        {/* Accessible fallback button — keeps space reserved so fuse never jumps */}
        <button
          type="button"
          data-interactive-ui="true"
          disabled={!isIdle}
          aria-hidden={!isIdle}
          onClick={onIgnite}
          className={[
            'group relative inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-semibold tracking-wide transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            isIdle
              ? 'cursor-pointer bg-accent text-neutral-950 shadow-[0_8px_24px_-8px_var(--color-accent)] hover:bg-accent-soft active:scale-95'
              : 'pointer-events-none invisible opacity-0',
          ].join(' ')}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
          <span>Push to prod</span>
        </button>
      </div>
    );
  },
);
