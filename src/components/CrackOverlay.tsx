import { useEffect, useMemo, useState } from 'react';
import type { FuseTipPoint } from '../engine/types';

export interface CrackOverlayProps {
  active: boolean;
  origin: FuseTipPoint | null;
  detonationId: number;
}

interface CrackSegment {
  d: string;
  width: number;
  opacity: number;
}

function createRng(seed: number): () => number {
  let state = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function buildCrackGeometry(
  originX: number,
  originY: number,
  width: number,
  height: number,
  seed: number,
): CrackSegment[] {
  const rng = createRng(seed + 17);
  const maxDist = Math.hypot(
    Math.max(originX, width - originX),
    Math.max(originY, height - originY),
  );
  const segments: CrackSegment[] = [];
  const mainCount = 13;
  const rays: Array<Array<{ x: number; y: number }>> = [];

  for (let i = 0; i < mainCount; i += 1) {
    const baseAngle = (Math.PI * 2 * i) / mainCount + (rng() - 0.5) * 0.28;
    const steps = 6 + Math.floor(rng() * 4);
    const points: Array<{ x: number; y: number }> = [{ x: originX, y: originY }];
    let angle = baseAngle;
    let dist = 0;

    for (let s = 1; s <= steps; s += 1) {
      const targetDist = (maxDist * (0.14 + 0.88 * (s / steps))) * (0.85 + rng() * 0.3);
      const stepLen = Math.max(24, targetDist - dist);
      dist += stepLen;
      angle += (rng() - 0.5) * 0.22;
      const x = originX + Math.cos(angle) * dist;
      const y = originY + Math.sin(angle) * dist;
      points.push({ x, y });

      // Secondary fork branches off mid-segments
      if (s >= 2 && s <= steps - 1 && rng() > 0.42) {
        const forkAngle = angle + (rng() > 0.5 ? 1 : -1) * (0.35 + rng() * 0.45);
        const forkLen = stepLen * (0.85 + rng() * 1.15);
        const fx1 = x + Math.cos(forkAngle) * forkLen * 0.55;
        const fy1 = y + Math.sin(forkAngle) * forkLen * 0.55;
        const fx2 =
          fx1 + Math.cos(forkAngle + (rng() - 0.5) * 0.3) * forkLen * 0.65;
        const fy2 =
          fy1 + Math.sin(forkAngle + (rng() - 0.5) * 0.3) * forkLen * 0.65;
        segments.push({
          d: `M ${x.toFixed(1)} ${y.toFixed(1)} L ${fx1.toFixed(1)} ${fy1.toFixed(1)} L ${fx2.toFixed(1)} ${fy2.toFixed(1)}`,
          width: 0.9 + rng() * 0.8,
          opacity: 0.55 + rng() * 0.3,
        });
      }
    }

    rays.push(points);
    const d = points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
    segments.push({
      d,
      width: 1.4 + rng() * 1.4,
      opacity: 0.78 + rng() * 0.22,
    });
  }

  // Concentric spiderweb cross-fractures linking adjacent rays
  for (let ring = 1; ring <= 3; ring += 1) {
    const pts: string[] = [];
    for (let i = 0; i <= mainCount; i += 1) {
      const ray = rays[i % mainCount];
      const idx = Math.min(ring, ray.length - 1);
      const pt = ray[idx];
      if (i === 0) {
        pts.push(`M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      } else if (rng() > 0.12) {
        pts.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      } else {
        pts.push(`M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      }
    }
    segments.push({
      d: pts.join(' '),
      width: ring === 1 ? 1.5 : 0.95,
      opacity: ring === 1 ? 0.8 : 0.52,
    });
  }

  return segments;
}

export function CrackOverlay({ active, origin, detonationId }: CrackOverlayProps) {
  const [visible, setVisible] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }

    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    setViewport({ width: w, height: h });
    setVisible(true);

    const endTimer = window.setTimeout(() => {
      setVisible(false);
    }, 2100);

    return () => {
      window.clearTimeout(endTimer);
    };
  }, [active, detonationId]);

  const impactX = origin?.x ?? viewport.width / 2;
  const impactY = origin?.y ?? viewport.height * 0.48;

  const segments = useMemo(
    () => buildCrackGeometry(impactX, impactY, viewport.width, viewport.height, detonationId),
    [impactX, impactY, viewport.width, viewport.height, detonationId],
  );

  if (!active || !visible) {
    return null;
  }

  return (
    <div
      key={detonationId}
      className="fixed inset-0 z-40 pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Frame-exact CSS flashbang respecting --flash-peak-opacity */}
      <div className="flashbang-burst absolute inset-0 bg-white" />

      {/* Full-viewport cracked-glass SVG radiating from detonation origin */}
      <svg
        className="crack-lifecycle absolute inset-0 h-full w-full"
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        preserveAspectRatio="none"
      >
        <defs>
          <radialGradient
            id={`crack-impact-${detonationId}`}
            cx={impactX}
            cy={impactY}
            r={Math.min(viewport.width, viewport.height) * 0.22}
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.9)" />
            <stop offset="18%" stopColor="rgba(226, 232, 240, 0.42)" />
            <stop offset="55%" stopColor="rgba(255, 255, 255, 0.08)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
          </radialGradient>
        </defs>

        <circle
          cx={impactX}
          cy={impactY}
          r={Math.min(viewport.width, viewport.height) * 0.22}
          fill={`url(#crack-impact-${detonationId})`}
        />

        {/* Dark shadow edge for depth against bright flashes */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {segments.map((seg, idx) => (
            <path
              key={`shadow-${idx}`}
              d={seg.d}
              stroke="rgba(9, 9, 11, 0.65)"
              strokeWidth={seg.width + 1.4}
              strokeOpacity={seg.opacity * 0.7}
            />
          ))}
        </g>

        {/* Crisp white/ice specular glass fracture lines */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {segments.map((seg, idx) => (
            <path
              key={`glass-${idx}`}
              d={seg.d}
              stroke="rgba(241, 245, 249, 0.95)"
              strokeWidth={seg.width}
              strokeOpacity={seg.opacity}
            />
          ))}
        </g>

        {/* Shattered center impact core */}
        <circle cx={impactX} cy={impactY} r={10} fill="rgba(255,255,255,0.85)" />
        <circle
          cx={impactX}
          cy={impactY}
          r={22}
          fill="none"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth={1.6}
          strokeDasharray="6 4"
        />
      </svg>
    </div>
  );
}
