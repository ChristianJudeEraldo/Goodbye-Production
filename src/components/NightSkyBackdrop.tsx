import { useMemo } from 'react';

export interface NightSkyBackdropProps {
  visible: boolean;
  pyromusicalActive?: boolean;
}

interface StarDef {
  cx: number;
  cy: number;
  r: number;
  fill: string;
  opacity: number;
  twinkle: boolean;
  delay: string;
  duration: string;
}

interface WindowDef {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  opacity: number;
}

interface BuildingDef {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  hasSpire?: boolean;
  hasLitTop?: boolean;
}

function createRng(seed: number): () => number {
  let state = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

const FAR_BUILDINGS: BuildingDef[] = [
  { x: -10, y: 122, w: 66, h: 98, fill: '#0b142a' },
  { x: 52, y: 98, w: 54, h: 122, fill: '#091124' },
  { x: 112, y: 74, w: 62, h: 146, fill: '#0b142a', hasSpire: true },
  { x: 180, y: 108, w: 58, h: 112, fill: '#0a1226' },
  { x: 246, y: 66, w: 70, h: 154, fill: '#0d1630', hasLitTop: true },
  { x: 324, y: 92, w: 52, h: 128, fill: '#0a1226' },
  { x: 382, y: 58, w: 64, h: 162, fill: '#0c152d', hasSpire: true },
  { x: 454, y: 104, w: 68, h: 116, fill: '#091124' },
  { x: 530, y: 84, w: 56, h: 136, fill: '#0b142a' },
  { x: 594, y: 116, w: 66, h: 104, fill: '#091124' },
  { x: 668, y: 94, w: 58, h: 126, fill: '#0b142a', hasLitTop: true },
  { x: 734, y: 124, w: 76, h: 96, fill: '#091124' },
  { x: 822, y: 136, w: 88, h: 84, fill: '#0a1328' },
  { x: 924, y: 146, w: 78, h: 74, fill: '#091124' },
  { x: 1196, y: 142, w: 74, h: 78, fill: '#0a1328' },
  { x: 1278, y: 116, w: 68, h: 104, fill: '#0b142a' },
  { x: 1352, y: 98, w: 96, h: 122, fill: '#091124' },
];

const NEAR_BUILDINGS: BuildingDef[] = [
  { x: 12, y: 142, w: 58, h: 78, fill: '#050b18' },
  { x: 80, y: 118, w: 52, h: 102, fill: '#040914', hasLitTop: true },
  { x: 146, y: 134, w: 62, h: 86, fill: '#050b18' },
  { x: 222, y: 98, w: 58, h: 122, fill: '#040914', hasSpire: true },
  { x: 292, y: 132, w: 56, h: 88, fill: '#050b18' },
  { x: 358, y: 108, w: 66, h: 112, fill: '#040914' },
  { x: 436, y: 126, w: 58, h: 94, fill: '#050b18' },
  { x: 506, y: 102, w: 54, h: 118, fill: '#040914', hasLitTop: true },
  { x: 572, y: 136, w: 68, h: 84, fill: '#050b18' },
  { x: 650, y: 122, w: 64, h: 98, fill: '#040914' },
  { x: 726, y: 144, w: 72, h: 76, fill: '#050b18' },
  { x: 808, y: 158, w: 94, h: 62, fill: '#040914' },
  { x: 912, y: 168, w: 72, h: 52, fill: '#050b18' },
  // Open baywalk vista around the iconic MOA Eye Ferris Wheel (cx = 1090)
  { x: 1018, y: 192, w: 144, h: 28, fill: '#040914' },
  { x: 1182, y: 164, w: 82, h: 56, fill: '#050b18' },
  { x: 1272, y: 138, w: 76, h: 82, fill: '#040914' },
  { x: 1356, y: 122, w: 92, h: 98, fill: '#050b18', hasLitTop: true },
];

const WHEEL_CX = 1090;
const WHEEL_CY = 122;
const WHEEL_R = 62;
const WHEEL_SPOKES = 16;

const REFLECTION_BARS = [
  { left: '6%', top: '18%', w: '14%', delay: '0s', duration: '4.2s', tint: 'rgba(186, 230, 253, 0.22)' },
  { left: '11%', top: '44%', w: '10%', delay: '1.1s', duration: '3.6s', tint: 'rgba(226, 232, 240, 0.26)' },
  { left: '22%', top: '66%', w: '18%', delay: '0.6s', duration: '4.8s', tint: 'rgba(253, 224, 71, 0.16)' },
  { left: '36%', top: '28%', w: '16%', delay: '1.8s', duration: '4.0s', tint: 'rgba(251, 191, 36, 0.18)' },
  { left: '48%', top: '54%', w: '20%', delay: '0.3s', duration: '5.1s', tint: 'rgba(249, 115, 22, 0.18)' },
  { left: '68%', top: '24%', w: '14%', delay: '1.4s', duration: '3.9s', tint: 'rgba(217, 119, 87, 0.26)' },
  { left: '71%', top: '50%', w: '11%', delay: '0.8s', duration: '3.4s', tint: 'rgba(253, 224, 71, 0.22)' },
  { left: '74%', top: '74%', w: '15%', delay: '2.1s', duration: '4.5s', tint: 'rgba(56, 189, 248, 0.20)' },
  { left: '88%', top: '38%', w: '9%', delay: '1.2s', duration: '4.3s', tint: 'rgba(253, 224, 71, 0.16)' },
];

export function NightSkyBackdrop({
  visible,
  pyromusicalActive = false,
}: NightSkyBackdropProps) {
  const { stars, windows } = useMemo(() => {
    const rng = createRng(2026);
    const starList: StarDef[] = [];
    const palette = ['#f8fafc', '#e2e8f0', '#fef3c7', '#bae6fd'];

    for (let i = 0; i < 54; i += 1) {
      starList.push({
        cx: 18 + rng() * 1404,
        cy: 16 + rng() * 485,
        r: 0.65 + rng() * 1.15,
        fill: palette[Math.floor(rng() * palette.length)],
        opacity: 0.4 + rng() * 0.38,
        twinkle: i < 18,
        delay: `${(rng() * 4.5).toFixed(2)}s`,
        duration: `${(2.6 + rng() * 3.4).toFixed(2)}s`,
      });
    }

    const windowList: WindowDef[] = [];
    const windowColors = ['#fde68a', '#fbbf24', '#fcd34d', '#7dd3fc', '#f8fafc'];
    for (const b of NEAR_BUILDINGS) {
      if (b.h < 56) continue;
      const cols = Math.max(2, Math.floor((b.w - 14) / 10));
      const rows = Math.max(3, Math.floor((b.h - 24) / 11));
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          if (rng() > 0.34) continue;
          windowList.push({
            x: b.x + 8 + c * 10,
            y: b.y + 12 + r * 11,
            w: 3.5,
            h: 4.5,
            fill: windowColors[Math.floor(rng() * windowColors.length)],
            opacity: 0.35 + rng() * 0.5,
          });
        }
      }
    }

    return { stars: starList, windows: windowList };
  }, []);

  const rimColors = ['#fef08a', '#38bdf8', '#D97757', '#fbbf24'];

  return (
    <div
      className={[
        'pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-700 ease-out',
        visible ? 'opacity-100' : 'sky-paused opacity-0',
      ].join(' ')}
      aria-hidden="true"
    >
      {/* 1. Rich Manila Bay midnight sky gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #020512 0%, #071128 42%, #111d3a 74%, #1c1a2e 92%, #24192b 100%)',
        }}
      />

      {/* Subtle warm horizon ambience boosted softly during Pyromusical */}
      <div
        className="absolute inset-x-0 bottom-10 h-56 transition-opacity duration-700 sm:bottom-12"
        style={{
          opacity: pyromusicalActive ? 0.85 : 0.42,
          background: pyromusicalActive
            ? 'radial-gradient(ellipse 75% 100% at 50% 100%, rgba(217, 119, 87, 0.28), rgba(245, 158, 11, 0.14) 45%, transparent 78%)'
            : 'radial-gradient(ellipse 70% 100% at 50% 100%, rgba(245, 158, 11, 0.16), rgba(56, 189, 248, 0.08) 45%, transparent 78%)',
        }}
      />

      {/* 2. Deterministic twinkling starfield (only 18 hero stars animate opacity) */}
      <svg
        viewBox="0 0 1440 800"
        preserveAspectRatio="xMidYMin slice"
        className="absolute inset-0 h-full w-full"
      >
        {stars.map((s, idx) => (
          <circle
            key={idx}
            cx={s.cx}
            cy={s.cy}
            r={s.r}
            fill={s.fill}
            opacity={s.twinkle ? undefined : s.opacity}
            className={s.twinkle ? 'star-twinkle' : undefined}
            style={
              s.twinkle
                ? {
                    animationDelay: s.delay,
                    animationDuration: s.duration,
                  }
                : undefined
            }
          />
        ))}
      </svg>

      {/* 3. Subtle glowing crescent moon (clear of top controls on mobile & desktop) */}
      <div className="absolute top-[15%] left-[9%] sm:top-[13%] sm:left-[11%]">
        <div
          className="absolute -inset-6 rounded-full opacity-45 blur-xl"
          style={{
            background:
              'radial-gradient(circle, rgba(254, 243, 199, 0.55), rgba(186, 230, 253, 0.18) 55%, transparent 75%)',
          }}
        />
        <svg
          width="40"
          height="40"
          viewBox="0 0 48 48"
          className="relative block sm:h-12 sm:w-12"
        >
          <path
            d="M 30 6 A 18 18 0 1 0 41 34 A 14.5 14.5 0 1 1 30 6 Z"
            fill="#fef3c7"
            opacity="0.92"
          />
        </svg>
      </div>

      {/* 4a. Static distant skyline towers + MOA Eye A-frame legs (cached GPU layer) */}
      <svg
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-12 h-[150px] w-full sm:bottom-14 sm:h-[210px]"
      >
        {/* Distant skyline towers */}
        <g>
          {FAR_BUILDINGS.map((b, idx) => (
            <g key={`far-${idx}`}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={b.fill} />
              {b.hasSpire && (
                <line
                  x1={b.x + b.w / 2}
                  y1={b.y}
                  x2={b.x + b.w / 2}
                  y2={b.y - 24}
                  stroke="#0b142a"
                  strokeWidth="2.5"
                />
              )}
              {b.hasLitTop && (
                <rect
                  x={b.x + 6}
                  y={b.y + 4}
                  width={b.w - 12}
                  height={2}
                  fill="#fbbf24"
                  opacity="0.32"
                />
              )}
            </g>
          ))}
        </g>

        {/* MOA Eye ambient halo & static support A-frame legs */}
        <g>
          <circle
            cx={WHEEL_CX}
            cy={WHEEL_CY}
            r={WHEEL_R + 14}
            fill={
              pyromusicalActive
                ? 'rgba(217, 119, 87, 0.14)'
                : 'rgba(56, 189, 248, 0.09)'
            }
          />
          <line
            x1={WHEEL_CX}
            y1={WHEEL_CY}
            x2={WHEEL_CX - 34}
            y2={208}
            stroke="#060c1b"
            strokeWidth="5"
          />
          <line
            x1={WHEEL_CX}
            y1={WHEEL_CY}
            x2={WHEEL_CX + 34}
            y2={208}
            stroke="#060c1b"
            strokeWidth="5"
          />
        </g>
      </svg>

      {/* 4b. Isolated rotating MOA Eye rotor (prevents skyline SVG repaints) */}
      <svg
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-12 h-[150px] w-full will-change-transform sm:bottom-14 sm:h-[210px]"
      >
        <g
          className="ferris-spin"
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        >
          <circle
            cx={WHEEL_CX}
            cy={WHEEL_CY}
            r={WHEEL_R}
            fill="none"
            stroke="#0f172a"
            strokeWidth="4.5"
          />
          <circle
            cx={WHEEL_CX}
            cy={WHEEL_CY}
            r={WHEEL_R - 8}
            fill="none"
            stroke="#1e293b"
            strokeWidth="1.5"
          />
          {Array.from({ length: WHEEL_SPOKES }).map((_, i) => {
            const angle = (Math.PI * 2 * i) / WHEEL_SPOKES;
            const gx = WHEEL_CX + Math.cos(angle) * WHEEL_R;
            const gy = WHEEL_CY + Math.sin(angle) * WHEEL_R;
            return (
              <g key={i}>
                <line
                  x1={WHEEL_CX}
                  y1={WHEEL_CY}
                  x2={gx}
                  y2={gy}
                  stroke="#1e293b"
                  strokeWidth="1.1"
                />
                <circle
                  cx={gx}
                  cy={gy}
                  r="2.6"
                  fill={rimColors[i % rimColors.length]}
                  opacity={pyromusicalActive ? 0.92 : 0.72}
                />
              </g>
            );
          })}
        </g>
        {/* Fixed center hub */}
        <circle cx={WHEEL_CX} cy={WHEEL_CY} r="5.5" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.2" />
      </svg>

      {/* 4c. Static foreground Metro Manila towers, windows & seawall */}
      <svg
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-12 h-[150px] w-full sm:bottom-14 sm:h-[210px]"
      >
        {/* Foreground Metro Manila towers */}
        <g>
          {NEAR_BUILDINGS.map((b, idx) => (
            <g key={`near-${idx}`}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={b.fill} />
              {b.hasSpire && (
                <>
                  <line
                    x1={b.x + b.w / 2}
                    y1={b.y}
                    x2={b.x + b.w / 2}
                    y2={b.y - 28}
                    stroke="#040914"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx={b.x + b.w / 2}
                    cy={b.y - 29}
                    r="2"
                    fill="#ef4444"
                    opacity="0.85"
                  />
                </>
              )}
              {b.hasLitTop && (
                <rect
                  x={b.x + 6}
                  y={b.y + 4}
                  width={b.w - 12}
                  height={2}
                  fill="#fde68a"
                  opacity="0.45"
                />
              )}
            </g>
          ))}
        </g>

        {/* Warm & cyan lit office windows */}
        <g>
          {windows.map((w, idx) => (
            <rect
              key={`win-${idx}`}
              x={w.x}
              y={w.y}
              width={w.w}
              height={w.h}
              fill={w.fill}
              opacity={w.opacity}
              rx="0.6"
            />
          ))}
        </g>

        {/* Baywalk seawall promenade + pinprick lampposts */}
        <rect x="0" y="206" width="1440" height="14" fill="#020612" />
        {Array.from({ length: 24 }).map((_, i) => (
          <circle
            key={`lamp-${i}`}
            cx={32 + i * 60}
            cy={206}
            r="1.8"
            fill={i % 3 === 0 ? '#fde68a' : '#fb923c'}
            opacity="0.72"
          />
        ))}
      </svg>

      {/* 5. Manila Bay dark water reflection strip */}
      <div
        className="absolute inset-x-0 bottom-0 h-12 overflow-hidden border-t border-slate-700/25 sm:h-14"
        style={{
          background:
            'linear-gradient(180deg, #071022 0%, #050b18 52%, #02050d 100%)',
        }}
      >
        {/* Warm shimmering glow strip during Pyromusical */}
        <div
          className="absolute inset-0 transition-opacity duration-700"
          style={{
            opacity: pyromusicalActive ? 0.65 : 0.2,
            background:
              'linear-gradient(90deg, transparent 5%, rgba(217, 119, 87, 0.22) 32%, rgba(253, 224, 71, 0.28) 50%, rgba(217, 119, 87, 0.22) 68%, transparent 95%)',
          }}
        />
        {REFLECTION_BARS.map((bar, idx) => (
          <span
            key={idx}
            className="water-shimmer absolute block h-[2px] rounded-full"
            style={{
              left: bar.left,
              top: bar.top,
              width: bar.w,
              backgroundColor:
                pyromusicalActive && idx % 2 === 0
                  ? 'rgba(253, 224, 71, 0.36)'
                  : bar.tint,
              animationDelay: bar.delay,
              animationDuration: bar.duration,
            }}
          />
        ))}
      </div>
    </div>
  );
}
