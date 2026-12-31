import { soundEngine } from './audio';
import {
  buildDetonationBarrage,
  getDigitGlyphPoints,
  getYear2027Layout,
  ROCKET_HANG_MS,
  YEAR_2027_FINALE_DELAY_MS,
  type BurstType,
  type DigitBurstType,
  type RocketLaunchOptions,
} from './types';

const MAX_PARTICLES = 750;
const MAX_ROCKETS = 30;
const MAX_SHOCKWAVES = 10;
const MAX_SMOKE_PUFFS = 18;
const MAX_SKY_FLASHES = 12;
const MAX_MUZZLE_FLASHES = 8;

type RGB = readonly [number, number, number];

const WHITE_HOT: RGB = [255, 252, 245];
const EMBER_COOL: RGB = [234, 88, 12];
const SMOKE_BASE: RGB = [132, 146, 166];

const CHRYSANTHEMUM_COLORS: readonly RGB[] = [
  [34, 211, 238],
  [244, 114, 182],
  [52, 211, 153],
  [251, 191, 36],
  [167, 139, 250],
];

const WILLOW_COLORS: readonly RGB[] = [
  [254, 240, 138],
  [245, 158, 11],
  [217, 119, 6],
];

const PALM_COMET_COLORS: readonly RGB[] = [
  [255, 248, 231], // #FFF8E7
  [252, 211, 77],  // #FCD34D
  [226, 232, 240], // #E2E8F0
];

const CLAUDE_STARBURST_GRADIENT: readonly RGB[] = [
  [255, 245, 235],
  [246, 200, 168],
  [232, 146, 108],
  [217, 119, 87],
];

const RING_PALETTES: readonly (readonly [RGB, RGB])[] = [
  [[41, 230, 255], [255, 87, 184]],  // electric cyan + hot magenta
  [[255, 214, 71], [168, 117, 255]], // bright gold + violet
  [[56, 240, 158], [61, 184, 255]],  // emerald + sky blue
];

const CROSSETTE_COLORS: readonly RGB[] = [
  [255, 122, 117], // neon coral/rose
  [51, 235, 255],  // electric cyan
  [235, 250, 97],  // lime-gold
  [224, 122, 255], // violet-pink
];

const BROCADE_COLORS: readonly RGB[] = [
  [255, 245, 209], // champagne white-gold
  [255, 209, 92],  // royal gold
  [235, 148, 46],  // antique amber
];

type ParticleKind = 'standard' | 'willow' | 'claude' | 'palm' | 'ember' | 'flash' | 'tail' | 'stardust';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  trailX: number[];
  trailY: number[];
  maxTrail: number;
  ageMs: number;
  lifeMs: number;
  size: number;
  depthScale: number;
  drag: number;
  gravity: number;
  color: RGB;
  core: RGB;
  twinklePhase: number;
  twinkleAmp: number;
  kind: ParticleKind;
  hasCrackled: boolean;
  holdMs: number;
  targetGravity: number;
  whiteHotMs: number;
}

interface Rocket {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  trailX: number[];
  trailY: number[];
  ageMs: number;
  durationMs: number;
  hangMs: number;
  wobbleAmp: number;
  wobbleFreq: number;
  wobblePhase: number;
  burstType: BurstType;
  tailAccum: number;
  tint: RGB;
  boomIntensity: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  ageMs: number;
  lifeMs: number;
  color: RGB;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  ageMs: number;
  lifeMs: number;
  baseAlpha: number;
}

interface SkyFlash {
  x: number;
  y: number;
  radius: number;
  ageMs: number;
  lifeMs: number;
  peakAlpha: number;
  color: RGB;
}

interface MuzzleFlash {
  x: number;
  y: number;
  radius: number;
  ageMs: number;
  lifeMs: number;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickWeightedBurstType(): BurstType {
  const r = Math.random();
  if (r < 0.22) return 'chrysanthemum';
  if (r < 0.38) return 'willow_crackle';
  if (r < 0.58) return 'claude_starburst';
  if (r < 0.7) return 'palm_glitter';
  if (r < 0.8) return 'double_ring';
  if (r < 0.9) return 'crossette';
  return 'brocade_crown';
}

function lerpRgb(a: RGB, b: RGB, t: number): string {
  const u = clamp(t, 0, 1);
  const r = Math.round(a[0] + (b[0] - a[0]) * u);
  const g = Math.round(a[1] + (b[1] - a[1]) * u);
  const bl = Math.round(a[2] + (b[2] - a[2]) * u);
  return `${r}, ${g}, ${bl}`;
}

function rgbStr(c: RGB): string {
  return `${c[0]}, ${c[1]}, ${c[2]}`;
}

export class FireworksEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;

  private rockets: Rocket[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private smokePuffs: SmokePuff[] = [];
  private skyFlashes: SkyFlash[] = [];
  private muzzleFlashes: MuzzleFlash[] = [];
  private pendingTimers = new Set<number>();
  private barrageTimers = new Set<number>();

  private rafId: number | null = null;
  private lastTime = 0;
  private hasDirtyPixels = false;
  private destroyed = false;

  private onBurstGetter: () => ((type: BurstType) => void) | undefined;

  constructor(
    canvas: HTMLCanvasElement,
    onBurstGetter: () => ((type: BurstType) => void) | undefined,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.onBurstGetter = onBurstGetter;

    this.resize();
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handleVisibilityChange = (): void => {
    this.lastTime = 0;
  };

  private getPan(x: number): number {
    return clamp((x / Math.max(1, this.width)) * 2 - 1, -0.85, 0.85);
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    this.width = width;
    this.height = height;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.hasActiveEntities()) {
      this.ctx.clearRect(0, 0, width, height);
      this.hasDirtyPixels = false;
    }
  }

  private hasActiveEntities(): boolean {
    return (
      this.rockets.length > 0 ||
      this.particles.length > 0 ||
      this.shockwaves.length > 0 ||
      this.smokePuffs.length > 0 ||
      this.skyFlashes.length > 0 ||
      this.muzzleFlashes.length > 0
    );
  }

  private pushParticle(p: Particle): void {
    this.particles.push(p);
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
  }

  private spawnSmoke(x: number, y: number, count: number, spread: number, baseAlpha = 0.14): void {
    for (let i = 0; i < count; i++) {
      this.smokePuffs.push({
        x: x + rand(-spread, spread),
        y: y + rand(-spread * 0.7, spread * 0.7),
        vx: rand(-0.22, 0.22),
        vy: rand(-0.42, -0.14),
        radius: rand(18, 34),
        maxRadius: rand(68, 124),
        ageMs: 0,
        lifeMs: rand(1700, 2900),
        baseAlpha: baseAlpha * rand(0.8, 1.2),
      });
    }
    while (this.smokePuffs.length > MAX_SMOKE_PUFFS) {
      this.smokePuffs.shift();
    }
  }

  private spawnSkyFlash(x: number, y: number, radius: number, color: RGB, peakAlpha: number, lifeMs: number): void {
    this.skyFlashes.push({ x, y, radius, ageMs: 0, lifeMs, peakAlpha, color });
    if (this.skyFlashes.length > MAX_SKY_FLASHES) {
      this.skyFlashes.shift();
    }
  }

  private spawnMuzzleFlash(x: number): void {
    this.muzzleFlashes.push({ x, y: this.height - 6, radius: rand(56, 84), ageMs: 0, lifeMs: 145 });
    if (this.muzzleFlashes.length > MAX_MUZZLE_FLASHES) {
      this.muzzleFlashes.shift();
    }
  }

  private ensureLoop(): void {
    if (this.destroyed || this.rafId !== null) return;
    this.lastTime = 0;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    if (this.destroyed) {
      this.rafId = null;
      return;
    }

    if (document.hidden) {
      this.lastTime = now;
      this.rafId = window.requestAnimationFrame(this.tick);
      return;
    }

    if (this.lastTime === 0) {
      this.lastTime = now;
    }

    const rawDtMs = Math.max(0, now - this.lastTime);
    const dt = Math.min(rawDtMs / 16.667, 2.5);
    const dtMs = dt * 16.667;
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    if (this.hasActiveEntities()) {
      this.hasDirtyPixels = true;

      this.updateRockets(dtMs);
      this.updateParticles(dt, dtMs);
      this.updateShockwaves(dtMs);
      this.updateSmoke(dt, dtMs);
      this.updateFlashes(dtMs);

      this.renderSmoke(ctx);
      this.renderSkyFlashes(ctx);
      this.renderShockwaves(ctx);
      this.renderMuzzleFlashes(ctx);
      this.renderRockets(ctx);
      this.renderParticles(ctx);
    }

    if (!this.hasActiveEntities()) {
      if (this.hasDirtyPixels) {
        ctx.clearRect(0, 0, this.width, this.height);
        this.hasDirtyPixels = false;
      }
      this.rafId = null;
      return;
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private updateRockets(dtMs: number): void {
    const expired: Rocket[] = [];

    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.ageMs += dtMs;

      const climbT = Math.min(1, r.ageMs / r.durationMs);
      const easedY = 1 - Math.pow(1 - climbT, 2.35);
      const wobble = Math.sin(climbT * Math.PI * 2 * r.wobbleFreq + r.wobblePhase) * r.wobbleAmp * Math.sin(climbT * Math.PI);
      r.x = r.startX + (r.targetX - r.startX) * climbT + wobble;
      r.y = r.startY + (r.targetY - r.startY) * easedY;

      r.trailX.push(r.x);
      r.trailY.push(r.y);
      if (r.trailX.length > 7) {
        r.trailX.shift();
        r.trailY.shift();
      }

      if (climbT < 1) {
        r.tailAccum += dtMs;
        while (r.tailAccum >= 18) {
          r.tailAccum -= 18;
          this.pushParticle({
            x: r.x + rand(-1.8, 1.8),
            y: r.y + rand(0, 4),
            vx: rand(-0.6, 0.6),
            vy: rand(0.9, 2.1),
            trailX: [r.x],
            trailY: [r.y],
            maxTrail: 3,
            ageMs: 0,
            lifeMs: rand(160, 290),
            size: rand(1.3, 2.2),
            depthScale: 0.9,
            drag: 0.93,
            gravity: 0.055,
            color: Math.random() < 0.72 ? [245, 158, 11] : r.tint,
            core: [255, 244, 214],
            twinklePhase: rand(0, Math.PI * 2),
            twinkleAmp: 0.25,
            kind: 'tail',
            hasCrackled: true,
            holdMs: 0,
            targetGravity: 0.055,
            whiteHotMs: 35,
          });
        }
      }

      if (r.ageMs >= r.durationMs + r.hangMs) {
        expired.push(r);
        this.rockets.splice(i, 1);
      }
    }

    for (const r of expired) {
      const pan = this.getPan(r.targetX);
      this.spawnBurst(r.targetX, r.targetY, r.burstType, pan);
      soundEngine.playBoom(r.boomIntensity, pan, r.burstType);
      this.onBurstGetter()?.(r.burstType);
    }
  }

  private updateParticles(dt: number, dtMs: number): void {
    const newSparks: Particle[] = [];

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.ageMs += dtMs;
      if (p.ageMs >= p.lifeMs) {
        this.particles.splice(i, 1);
        continue;
      }

      let currentGravity = p.gravity;
      let currentDrag = p.drag;

      if (p.kind === 'claude') {
        if (p.ageMs < p.holdMs) {
          currentGravity = 0.008;
          currentDrag = p.drag;
        } else {
          const ramp = clamp((p.ageMs - p.holdMs) / 260, 0, 1);
          currentGravity = 0.008 + (p.targetGravity - 0.008) * ramp;
          currentDrag = 0.97;
        }
      }

      p.trailX.push(p.x);
      p.trailY.push(p.y);
      if (p.trailX.length > p.maxTrail) {
        p.trailX.shift();
        p.trailY.shift();
      }

      const dragPow = Math.pow(currentDrag, dt);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.vy += currentGravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (
        p.kind === 'willow' &&
        !p.hasCrackled &&
        p.ageMs / p.lifeMs > 0.62 &&
        Math.random() < 0.085 * dt
      ) {
        p.hasCrackled = true;
        const flashes = Math.random() < 0.55 ? 2 : 3;
        for (let k = 0; k < flashes; k++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = rand(1.6, 4.1);
          newSparks.push({
            x: p.x,
            y: p.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            trailX: [p.x],
            trailY: [p.y],
            maxTrail: 3,
            ageMs: 0,
            lifeMs: rand(120, 220),
            size: rand(1.6, 2.5),
            depthScale: p.depthScale,
            drag: 0.89,
            gravity: 0.04,
            color: [254, 249, 195],
            core: WHITE_HOT,
            twinklePhase: rand(0, Math.PI * 2),
            twinkleAmp: 0.65,
            kind: 'flash',
            hasCrackled: true,
            holdMs: 0,
            targetGravity: 0.04,
            whiteHotMs: 65,
          });
        }
      }

      if (
        p.kind === 'claude' &&
        p.ageMs > 110 &&
        p.ageMs < 760 &&
        this.particles.length + newSparks.length < MAX_PARTICLES - 40 &&
        Math.random() < 0.025 * dt
      ) {
        newSparks.push({
          x: p.x + rand(-2, 2),
          y: p.y + rand(-2, 2),
          vx: rand(-0.35, 0.35),
          vy: rand(0.1, 0.55),
          trailX: [p.x],
          trailY: [p.y],
          maxTrail: 2,
          ageMs: 0,
          lifeMs: rand(220, 380),
          size: rand(0.9, 1.4),
          depthScale: 0.85,
          drag: 0.94,
          gravity: 0.025,
          color: [246, 200, 168],
          core: [255, 245, 235],
          twinklePhase: rand(0, Math.PI * 2),
          twinkleAmp: 0.5,
          kind: 'stardust',
          hasCrackled: true,
          holdMs: 0,
          targetGravity: 0.025,
          whiteHotMs: 40,
        });
      }
    }

    for (const s of newSparks) {
      this.pushParticle(s);
    }
  }

  private updateShockwaves(dtMs: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.ageMs += dtMs;
      if (sw.ageMs >= sw.lifeMs) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.ageMs / sw.lifeMs;
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - t, 3));
    }
  }

  private updateSmoke(dt: number, dtMs: number): void {
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.ageMs += dtMs;
      if (s.ageMs >= s.lifeMs) {
        this.smokePuffs.splice(i, 1);
        continue;
      }
      const t = s.ageMs / s.lifeMs;
      s.radius = s.maxRadius * (0.28 + 0.72 * (1 - Math.pow(1 - t, 2)));
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
  }

  private updateFlashes(dtMs: number): void {
    for (let i = this.skyFlashes.length - 1; i >= 0; i--) {
      const f = this.skyFlashes[i];
      f.ageMs += dtMs;
      if (f.ageMs >= f.lifeMs) {
        this.skyFlashes.splice(i, 1);
      }
    }
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      const m = this.muzzleFlashes[i];
      m.ageMs += dtMs;
      if (m.ageMs >= m.lifeMs) {
        this.muzzleFlashes.splice(i, 1);
      }
    }
  }

  private renderSmoke(ctx: CanvasRenderingContext2D): void {
    if (this.smokePuffs.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    for (const s of this.smokePuffs) {
      const t = s.ageMs / s.lifeMs;
      const env = Math.sin(clamp(t, 0, 1) * Math.PI);
      const alpha = s.baseAlpha * env * (1 - t * 0.3);
      if (alpha <= 0.005) continue;

      let r = SMOKE_BASE[0];
      let g = SMOKE_BASE[1];
      let b = SMOKE_BASE[2];
      let boost = 0;

      for (const f of this.skyFlashes) {
        const dist = Math.hypot(s.x - f.x, s.y - f.y);
        if (dist < 420) {
          const fEnv = 1 - f.ageMs / f.lifeMs;
          const weight = (1 - dist / 420) * fEnv * 0.65;
          r += (f.color[0] - r) * weight;
          g += (f.color[1] - g) * weight;
          b += (f.color[2] - b) * weight;
          boost = Math.max(boost, weight * 0.14);
        }
      }

      const grad = ctx.createRadialGradient(s.x, s.y, s.radius * 0.1, s.x, s.y, s.radius);
      const rgb = `${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}`;
      const centerAlpha = Math.min(0.32, alpha + boost);
      grad.addColorStop(0, `rgba(${rgb}, ${centerAlpha.toFixed(3)})`);
      grad.addColorStop(0.58, `rgba(${rgb}, ${(centerAlpha * 0.42).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  private renderSkyFlashes(ctx: CanvasRenderingContext2D): void {
    if (this.skyFlashes.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.skyFlashes) {
      const t = f.ageMs / f.lifeMs;
      const alpha = f.peakAlpha * Math.pow(1 - t, 1.85);
      if (alpha <= 0.005) continue;

      const rad = f.radius * (0.72 + 0.36 * t);
      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
      const rgb = rgbStr(f.color);
      grad.addColorStop(0, `rgba(255, 250, 240, ${(alpha * 0.92).toFixed(3)})`);
      grad.addColorStop(0.28, `rgba(${rgb}, ${(alpha * 0.65).toFixed(3)})`);
      grad.addColorStop(0.7, `rgba(${rgb}, ${(alpha * 0.18).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);

      ctx.beginPath();
      ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    if (this.shockwaves.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of this.shockwaves) {
      const progress = sw.ageMs / sw.lifeMs;
      const alpha = (1 - progress) * (1 - progress) * 0.72;
      if (alpha <= 0.01) continue;

      const lineW = Math.max(1.4, (1 - progress) * 14);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgbStr(sw.color)}, ${(alpha * 0.42).toFixed(3)})`;
      ctx.lineWidth = lineW * 2.1;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 248, 232, ${alpha.toFixed(3)})`;
      ctx.lineWidth = lineW * 0.55;
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderMuzzleFlashes(ctx: CanvasRenderingContext2D): void {
    if (this.muzzleFlashes.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.muzzleFlashes) {
      const t = m.ageMs / m.lifeMs;
      const alpha = Math.pow(1 - t, 1.8) * 0.55;
      if (alpha <= 0.01) continue;

      const r = m.radius * (0.65 + t * 0.6);
      const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
      grad.addColorStop(0, `rgba(255, 248, 215, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(251, 146, 60, ${(alpha * 0.5).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(251, 146, 60, 0)');

      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }

  private renderRockets(ctx: CanvasRenderingContext2D): void {
    if (this.rockets.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const r of this.rockets) {
      const inHang = r.ageMs > r.durationMs;
      const hangAlpha = inHang ? Math.max(0.25, 1 - (r.ageMs - r.durationMs) / Math.max(1, r.hangMs)) : 1;

      if (r.trailX.length >= 2) {
        const tailStartX = r.trailX[0];
        const tailStartY = r.trailY[0];

        ctx.beginPath();
        ctx.moveTo(tailStartX, tailStartY);
        for (let i = 1; i < r.trailX.length; i++) {
          ctx.lineTo(r.trailX[i], r.trailY[i]);
        }
        ctx.strokeStyle = `rgba(251, 191, 36, ${(0.34 * hangAlpha).toFixed(3)})`;
        ctx.lineWidth = 4.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(tailStartX, tailStartY);
        for (let i = 1; i < r.trailX.length; i++) {
          ctx.lineTo(r.trailX[i], r.trailY[i]);
        }
        ctx.strokeStyle = `rgba(255, 248, 220, ${(0.88 * hangAlpha).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(r.x, r.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgbStr(r.tint)}, ${(0.35 * hangAlpha).toFixed(3)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 252, 240, ${(0.96 * hangAlpha).toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const progress = p.ageMs / p.lifeMs;
      const inv = 1 - progress;
      let alpha = p.kind === 'claude' ? inv * (0.35 + 0.65 * inv * inv) : inv * (0.45 + 0.55 * inv);
      alpha *= clamp(0.62 + p.depthScale * 0.38, 0.55, 1.12);

      if (p.twinkleAmp > 0) {
        const endBoost = progress > 0.72 ? 1.35 : 1.0;
        const amp = Math.min(0.82, p.twinkleAmp * endBoost);
        const twinkle = 1 - amp + amp * (0.5 + 0.5 * Math.sin(p.ageMs * 0.036 + p.twinklePhase));
        alpha *= twinkle;
      }

      if (alpha <= 0.01) continue;
      alpha = Math.min(1, alpha);

      let haloRgb: string;
      let coreRgb: string;

      if (p.ageMs < p.whiteHotMs) {
        const hotMix = p.ageMs / Math.max(1, p.whiteHotMs);
        haloRgb = lerpRgb(WHITE_HOT, p.color, hotMix * 0.8);
        coreRgb = rgbStr(WHITE_HOT);
      } else if (progress > 0.75) {
        const coolMix = (progress - 0.75) * 4;
        haloRgb = lerpRgb(p.color, EMBER_COOL, coolMix * 0.85);
        coreRgb = lerpRgb(p.core, p.color, coolMix * 0.85);
      } else {
        haloRgb = rgbStr(p.color);
        coreRgb = rgbStr(p.core);
      }

      const size = Math.max(0.7, p.size * p.depthScale * (1 - progress * 0.28));
      const trailLen = p.trailX.length;

      if (trailLen >= 1 && p.kind !== 'stardust') {
        const startX = p.trailX[0];
        const startY = p.trailY[0];

        ctx.beginPath();
        ctx.moveTo(startX, startY);
        for (let k = 1; k < trailLen; k++) {
          ctx.lineTo(p.trailX[k], p.trailY[k]);
        }
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = `rgba(${haloRgb}, ${(alpha * (p.kind === 'willow' || p.kind === 'palm' ? 0.36 : 0.32)).toFixed(3)})`;
        ctx.lineWidth = size * (p.kind === 'claude' || p.kind === 'palm' ? 2.45 : 2.15);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(startX, startY);
        for (let k = 1; k < trailLen; k++) {
          ctx.lineTo(p.trailX[k], p.trailY[k]);
        }
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = `rgba(${coreRgb}, ${(alpha * 0.88).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.85, size * 0.78);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * 2.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${haloRgb}, ${(alpha * 0.34).toFixed(3)})`;
        ctx.fill();
      }

      if (p.depthScale >= 0.78 || p.kind === 'claude' || p.kind === 'flash' || p.kind === 'stardust') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * (p.kind === 'claude' || p.kind === 'palm' ? 1.05 : 0.86), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${coreRgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private spawnBurst(x: number, y: number, type: BurstType, pan: number): void {
    const scaleFactor = clamp(Math.min(this.width, this.height) / 760, 0.72, 1.15);

    switch (type) {
      case 'chrysanthemum':
        this.spawnChrysanthemum(x, y, scaleFactor);
        break;
      case 'willow_crackle':
        this.spawnWillowCrackle(x, y, scaleFactor, pan);
        break;
      case 'claude_starburst':
        this.spawnClaudeStarburst(x, y, scaleFactor);
        break;
      case 'palm_glitter':
        this.spawnPalmGlitter(x, y, scaleFactor);
        break;
      case 'double_ring':
        this.spawnDoubleRing(x, y, scaleFactor);
        break;
      case 'crossette':
        this.spawnCrossette(x, y, scaleFactor, pan);
        break;
      case 'brocade_crown':
        this.spawnBrocadeCrown(x, y, scaleFactor);
        break;
      case 'digit_2':
      case 'digit_0':
      case 'digit_7':
        this.spawnDigitBurst(x, y, type);
        break;
    }
  }

  private spawnDigitBurst(x: number, y: number, digit: DigitBurstType): void {
    const { halfW, halfH } = getYear2027Layout(this.width, this.height)[0];
    const points = getDigitGlyphPoints(digit, 0.135);
    const d = 0.865;
    const invReach = (1 - d) / d;
    const palette: readonly RGB[] = [
      [254, 240, 138],
      [251, 191, 36],
      [255, 138, 101],
    ];
    const size = clamp(halfH * 0.048, 2.3, 3.6);

    this.spawnSkyFlash(x, y, halfH * 2.9, palette[1], 0.28, 280);
    this.spawnSmoke(x, y, 2, 22, 0.11);

    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const vx = (pt.x * halfW + rand(-0.025, 0.025) * halfW) * invReach;
      // 2D Canvas screen space is +Y DOWN, matching DigitPoint directly
      const vy = (pt.y * halfH + rand(-0.025, 0.025) * halfH) * invReach;
      const color = palette[i % palette.length];

      this.pushParticle({
        x,
        y,
        vx,
        vy,
        trailX: [x],
        trailY: [y],
        maxTrail: 3,
        ageMs: 0,
        lifeMs: rand(2750, 3300),
        size,
        depthScale: 1.08,
        drag: d,
        gravity: 0.008,
        color,
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.28,
        kind: 'claude',
        hasCrackled: true,
        holdMs: 1750,
        targetGravity: 0.034,
        whiteHotMs: 120,
      });
    }
  }

  private spawnChrysanthemum(x: number, y: number, scale: number): void {
    const shellCount = Math.floor(rand(62, 78));
    const primary = pick(CHRYSANTHEMUM_COLORS);
    let secondary = pick(CHRYSANTHEMUM_COLORS);
    if (secondary === primary) {
      secondary = CHRYSANTHEMUM_COLORS[(CHRYSANTHEMUM_COLORS.indexOf(primary) + 2) % CHRYSANTHEMUM_COLORS.length];
    }
    const hasPistil = Math.random() < 0.6;

    this.spawnSkyFlash(x, y, rand(240, 340) * scale, primary, 0.25, 250);
    this.spawnSmoke(x, y, 2, 26, 0.13);

    for (let i = 0; i < shellCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const depthScale = clamp(0.65 + ((cosPhi + 1) * 0.5) * 0.6, 0.65, 1.25);
      const speed = rand(6.1, 7.5) * rand(0.9, 1.1) * scale;

      this.pushParticle({
        x,
        y,
        vx: sinPhi * Math.cos(theta) * speed,
        vy: sinPhi * Math.sin(theta) * speed,
        trailX: [x],
        trailY: [y],
        maxTrail: 5,
        ageMs: 0,
        lifeMs: rand(980, 1520),
        size: rand(1.9, 2.7),
        depthScale,
        drag: 0.964,
        gravity: 0.044,
        color: primary,
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.22,
        kind: 'standard',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.044,
        whiteHotMs: 85,
      });
    }

    if (hasPistil) {
      for (let i = 0; i < 24; i++) {
        const cosPhi = rand(-1, 1);
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const theta = rand(0, Math.PI * 2);
        const depthScale = clamp(0.65 + ((cosPhi + 1) * 0.5) * 0.6, 0.65, 1.25);
        const speed = rand(2.6, 3.6) * scale;

        this.pushParticle({
          x,
          y,
          vx: sinPhi * Math.cos(theta) * speed,
          vy: sinPhi * Math.sin(theta) * speed,
          trailX: [x],
          trailY: [y],
          maxTrail: 4,
          ageMs: 0,
          lifeMs: rand(820, 1180),
          size: rand(1.8, 2.4),
          depthScale,
          drag: 0.96,
          gravity: 0.04,
          color: secondary,
          core: WHITE_HOT,
          twinklePhase: rand(0, Math.PI * 2),
          twinkleAmp: 0.28,
          kind: 'standard',
          hasCrackled: true,
          holdMs: 0,
          targetGravity: 0.04,
          whiteHotMs: 80,
        });
      }
    }
  }

  private spawnWillowCrackle(x: number, y: number, scale: number, pan: number): void {
    const count = Math.floor(rand(56, 68));
    this.spawnSkyFlash(x, y, rand(220, 310) * scale, WILLOW_COLORS[1], 0.22, 260);
    this.spawnSmoke(x, y, 2, 24, 0.14);

    const crackleTimer = window.setTimeout(() => {
      this.pendingTimers.delete(crackleTimer);
      if (this.destroyed) return;
      soundEngine.playCrackleCluster(24, 0.85, pan);
    }, 440);
    this.pendingTimers.add(crackleTimer);

    for (let i = 0; i < count; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const depthScale = clamp(0.65 + ((cosPhi + 1) * 0.5) * 0.6, 0.65, 1.25);
      const speed = rand(3.6, 6.8) * scale;
      const color = pick(WILLOW_COLORS);

      this.pushParticle({
        x,
        y,
        vx: sinPhi * Math.cos(theta) * speed,
        vy: sinPhi * Math.sin(theta) * speed,
        trailX: [x],
        trailY: [y],
        maxTrail: 6,
        ageMs: 0,
        lifeMs: rand(1350, 2100),
        size: rand(1.9, 2.6),
        depthScale,
        drag: 0.972,
        gravity: 0.088,
        color,
        core: [255, 248, 210],
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.34,
        kind: 'willow',
        hasCrackled: false,
        holdMs: 0,
        targetGravity: 0.088,
        whiteHotMs: 80,
      });
    }
  }

  private spawnClaudeStarburst(x: number, y: number, scale: number): void {
    const spokeCount = Math.random() < 0.5 ? 11 : 12;
    const steps = Math.floor(rand(8, 11));
    const baseRotation = Math.random() * Math.PI * 2;
    const maxVarianceRad = (1.8 * Math.PI) / 180;

    const targetRadius = rand(122, 158) * scale;
    const baseSpeed = targetRadius * (1 - 0.875);

    this.spawnSkyFlash(x, y, rand(280, 380) * scale, [217, 119, 87], 0.3, 280);
    this.spawnSmoke(x, y, 2, 22, 0.11);

    this.shockwaves.push({
      x,
      y,
      radius: 4,
      maxRadius: targetRadius * 0.45,
      ageMs: 0,
      lifeMs: 320,
      color: [232, 146, 108],
    });
    if (this.shockwaves.length > MAX_SHOCKWAVES) {
      this.shockwaves.shift();
    }

    this.pushParticle({
      x,
      y,
      vx: 0,
      vy: 0,
      trailX: [x],
      trailY: [y],
      maxTrail: 2,
      ageMs: 0,
      lifeMs: 1200,
      size: 4.3,
      depthScale: 1.15,
      drag: 0.9,
      gravity: 0.008,
      color: CLAUDE_STARBURST_GRADIENT[1],
      core: CLAUDE_STARBURST_GRADIENT[0],
      twinklePhase: 0,
      twinkleAmp: 0.15,
      kind: 'claude',
      hasCrackled: true,
      holdMs: 400,
      targetGravity: 0.065,
      whiteHotMs: 85,
    });

    for (let s = 0; s < spokeCount; s++) {
      const spokeAngle =
        baseRotation + (s / spokeCount) * Math.PI * 2 + rand(-maxVarianceRad, maxVarianceRad);
      const spokeLengthFactor = rand(0.92, 1.08);
      const cos = Math.cos(spokeAngle);
      const sin = Math.sin(spokeAngle);

      for (let i = 1; i <= steps; i++) {
        const fraction = i / steps;
        const speed = baseSpeed * spokeLengthFactor * (0.28 + 0.72 * fraction);
        const gradIdx = Math.min(
          CLAUDE_STARBURST_GRADIENT.length - 1,
          Math.floor(fraction * CLAUDE_STARBURST_GRADIENT.length),
        );
        const color = CLAUDE_STARBURST_GRADIENT[gradIdx];
        const core =
          i <= 3
            ? CLAUDE_STARBURST_GRADIENT[0]
            : CLAUDE_STARBURST_GRADIENT[Math.max(0, gradIdx - 1)];

        this.pushParticle({
          x,
          y,
          vx: cos * speed,
          vy: sin * speed,
          trailX: [x],
          trailY: [y],
          maxTrail: 6,
          ageMs: 0,
          lifeMs: rand(1280, 1760) + (1 - fraction) * 140,
          size: 2.2 + (1 - fraction) * 0.9,
          depthScale: 1.05,
          drag: 0.875,
          gravity: 0.008,
          color,
          core,
          twinklePhase: rand(0, Math.PI * 2),
          twinkleAmp: 0.2,
          kind: 'claude',
          hasCrackled: true,
          holdMs: 400,
          targetGravity: 0.065,
          whiteHotMs: 85,
        });
      }
    }
  }

  private spawnPalmGlitter(x: number, y: number, scale: number): void {
    const armCount = Math.floor(rand(10, 15));
    const baseRotation = Math.random() * Math.PI * 2;

    this.spawnSkyFlash(x, y, rand(240, 340) * scale, PALM_COMET_COLORS[1], 0.28, 250);
    this.spawnSmoke(x, y, 2, 24, 0.14);

    for (let a = 0; a < armCount; a++) {
      const ang = baseRotation + (a / armCount) * Math.PI * 2 + rand(-0.14, 0.14);
      const speed = rand(5.8, 8.2) * scale;
      const col = a % 3 === 0 ? PALM_COMET_COLORS[2] : PALM_COMET_COLORS[1];

      this.pushParticle({
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - rand(0.6, 1.6),
        trailX: [x],
        trailY: [y],
        maxTrail: 6,
        ageMs: 0,
        lifeMs: rand(1300, 1900),
        size: rand(2.8, 3.6),
        depthScale: 1.1,
        drag: 0.964,
        gravity: 0.095,
        color: col,
        core: PALM_COMET_COLORS[0],
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.34,
        kind: 'palm',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.095,
        whiteHotMs: 95,
      });
    }

    for (let i = 0; i < 36; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = rand(1.8, 5.4) * scale;

      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        trailX: [x],
        trailY: [y],
        maxTrail: 3,
        ageMs: 0,
        lifeMs: rand(700, 1300),
        size: rand(1.5, 2.3),
        depthScale: 0.95,
        drag: 0.95,
        gravity: 0.05,
        color: i % 3 === 0 ? PALM_COMET_COLORS[1] : PALM_COMET_COLORS[2],
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.78,
        kind: 'flash',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.05,
        whiteHotMs: 90,
      });
    }
  }

  private spawnDoubleRing(x: number, y: number, scale: number): void {
    const [ringColor, coreColor] = pick(RING_PALETTES);
    const tiltX = rand(-0.85, 0.85);
    const tiltZ = rand(-0.55, 0.55);
    const cosX = Math.cos(tiltX);
    const cosZ = Math.cos(tiltZ);
    const sinZ = Math.sin(tiltZ);

    this.spawnSkyFlash(x, y, rand(220, 310) * scale, ringColor, 0.28, 240);
    this.spawnSmoke(x, y, 2, 22, 0.13);

    const ringCount = 34;
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2;
      const spd = rand(6.2, 6.9) * scale;
      const lx = Math.cos(ang) * spd;
      const ly = Math.sin(ang) * spd * cosX;
      const vx = lx * cosZ - ly * sinZ;
      const vy = lx * sinZ + ly * cosZ;

      this.pushParticle({
        x,
        y,
        vx,
        vy,
        trailX: [x],
        trailY: [y],
        maxTrail: 5,
        ageMs: 0,
        lifeMs: rand(1200, 1650),
        size: rand(2.3, 3.2),
        depthScale: 1.05,
        drag: 0.958,
        gravity: 0.038,
        color: ringColor,
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.32,
        kind: 'standard',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.038,
        whiteHotMs: 95,
      });
    }

    const coreCount = 24;
    for (let i = 0; i < coreCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rand(2.8, 4.0) * scale;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        trailX: [x],
        trailY: [y],
        maxTrail: 3,
        ageMs: 0,
        lifeMs: rand(900, 1300),
        size: rand(1.9, 2.7),
        depthScale: 0.95,
        drag: 0.946,
        gravity: 0.045,
        color: coreColor,
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.45,
        kind: 'flash',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.045,
        whiteHotMs: 80,
      });
    }
  }

  private spawnCrossette(x: number, y: number, scale: number, pan: number): void {
    const color = pick(CROSSETTE_COLORS);
    const cometCount = 10;
    const comets: Array<{ vx: number; vy: number }> = [];

    this.spawnSkyFlash(x, y, rand(200, 280) * scale, color, 0.26, 220);
    this.spawnSmoke(x, y, 2, 22, 0.12);

    for (let i = 0; i < cometCount; i++) {
      const ang = (i / cometCount) * Math.PI * 2 + rand(-0.18, 0.18);
      const spd = rand(5.8, 7.2) * scale;
      const vx = Math.cos(ang) * spd;
      const vy = Math.sin(ang) * spd;
      comets.push({ vx, vy });

      this.pushParticle({
        x,
        y,
        vx,
        vy,
        trailX: [x],
        trailY: [y],
        maxTrail: 5,
        ageMs: 0,
        lifeMs: 325,
        size: rand(2.8, 3.6),
        depthScale: 1.08,
        drag: 0.955,
        gravity: 0.045,
        color,
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.25,
        kind: 'palm',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.045,
        whiteHotMs: 85,
      });
    }

    const splitTimer = window.setTimeout(() => {
      this.pendingTimers.delete(splitTimer);
      if (this.destroyed) return;

      const sFactor = (1 - Math.pow(0.955, 18.6)) / (1 - 0.955);
      const drop = 5.6;

      for (const c of comets) {
        const sx = x + c.vx * sFactor;
        const sy = y + c.vy * sFactor + drop;
        const rot = rand(0, Math.PI * 2);
        const dirs = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

        this.spawnSkyFlash(sx, sy, 52 * scale, color, 0.28, 150);

        for (const dAng of dirs) {
          const ang = rot + dAng;
          const spd = rand(2.6, 3.3) * scale;
          this.pushParticle({
            x: sx,
            y: sy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            trailX: [sx],
            trailY: [sy],
            maxTrail: 4,
            ageMs: 0,
            lifeMs: rand(750, 1100),
            size: rand(2.0, 2.8),
            depthScale: 1.0,
            drag: 0.948,
            gravity: 0.055,
            color,
            core: WHITE_HOT,
            twinklePhase: rand(0, Math.PI * 2),
            twinkleAmp: 0.6,
            kind: 'flash',
            hasCrackled: true,
            holdMs: 0,
            targetGravity: 0.055,
            whiteHotMs: 75,
          });
        }
      }

      soundEngine.playCrackleCluster(6, 0.16, pan);
      this.ensureLoop();
    }, 310);
    this.pendingTimers.add(splitTimer);
  }

  private spawnBrocadeCrown(x: number, y: number, scale: number): void {
    this.spawnSkyFlash(x, y, rand(250, 350) * scale, BROCADE_COLORS[1], 0.3, 260);
    this.spawnSmoke(x, y, 2, 26, 0.14);

    const canopyCount = 46;
    for (let i = 0; i < canopyCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rand(3.8, 7.2) * scale;
      const color = i % 5 === 0 ? BROCADE_COLORS[0] : i % 3 === 0 ? BROCADE_COLORS[2] : BROCADE_COLORS[1];

      this.pushParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rand(0.2, 0.8),
        trailX: [x],
        trailY: [y],
        maxTrail: 7,
        ageMs: 0,
        lifeMs: rand(1650, 2300),
        size: rand(2.2, 3.2),
        depthScale: 1.08,
        drag: 0.968,
        gravity: 0.068,
        color,
        core: BROCADE_COLORS[0],
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.42,
        kind: 'palm',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.068,
        whiteHotMs: 100,
      });
    }

    const coreCount = 16;
    for (let i = 0; i < coreCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = rand(1.4, 3.4) * scale;

      this.pushParticle({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        trailX: [x],
        trailY: [y],
        maxTrail: 3,
        ageMs: 0,
        lifeMs: rand(950, 1500),
        size: rand(1.6, 2.4),
        depthScale: 0.95,
        drag: 0.952,
        gravity: 0.048,
        color: BROCADE_COLORS[0],
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.72,
        kind: 'flash',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.048,
        whiteHotMs: 85,
      });
    }
  }

  public launchRocket(
    targetX: number,
    targetY: number,
    forcedType?: BurstType,
    options?: RocketLaunchOptions,
  ): void {
    if (this.destroyed) return;

    if (this.rockets.length >= MAX_ROCKETS) {
      this.rockets.shift();
    }

    const clampedX = clamp(targetX, 24, Math.max(24, this.width - 24));
    const clampedY = clamp(targetY, 36, Math.max(36, this.height - 60));
    const startX =
      options?.startX !== undefined
        ? clamp(options.startX, 16, Math.max(16, this.width - 16))
        : clamp(clampedX + rand(-34, 34), 20, Math.max(20, this.width - 20));
    const durationMs =
      options?.durationMs !== undefined ? clamp(options.durationMs, 220, 900) : 360;
    const boomIntensity = options?.boomIntensity ?? 0.85;
    const silentWhistle = options?.silentWhistle ?? false;
    const burstType = forcedType ?? pickWeightedBurstType();

    let tint: RGB = [251, 191, 36];
    if (burstType === 'claude_starburst') tint = [232, 146, 108];
    else if (burstType === 'palm_glitter') tint = PALM_COMET_COLORS[1];
    else if (burstType === 'double_ring') tint = RING_PALETTES[0][0];
    else if (burstType === 'crossette') tint = pick(CROSSETTE_COLORS);
    else if (burstType === 'brocade_crown') tint = BROCADE_COLORS[1];
    else if (burstType === 'chrysanthemum') tint = pick(CHRYSANTHEMUM_COLORS);
    else if (burstType === 'digit_2' || burstType === 'digit_0' || burstType === 'digit_7') {
      tint = [253, 224, 71];
    }

    const pan = this.getPan(startX);
    this.spawnMuzzleFlash(startX);
    soundEngine.playMortarThump(pan);
    if (!silentWhistle) {
      soundEngine.playLaunchWhistle(0.35, pan);
    }

    this.rockets.push({
      startX,
      startY: this.height + 10,
      targetX: clampedX,
      targetY: clampedY,
      x: startX,
      y: this.height + 10,
      trailX: [startX],
      trailY: [this.height + 10],
      ageMs: 0,
      durationMs,
      hangMs: ROCKET_HANG_MS,
      wobbleAmp: rand(5, 11),
      wobbleFreq: rand(1.1, 1.8),
      wobblePhase: rand(0, Math.PI * 2),
      burstType,
      tailAccum: 0,
      tint,
      boomIntensity,
    });

    this.ensureLoop();
  }

  public emitFuseSparks(x: number, y: number, intensity = 1): void {
    if (this.destroyed) return;

    const power = clamp(intensity, 0.3, 2.5);
    const count = Math.max(1, Math.round(rand(2, 4.2) * power));

    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + rand(-1.35, 1.35);
      const speed = rand(1.6, 5.1) * Math.sqrt(power);
      const hot = Math.random();
      const color: RGB =
        hot < 0.33
          ? [255, 250, 220]
          : hot < 0.72
            ? [251, 191, 36]
            : [249, 115, 22];

      this.pushParticle({
        x: x + rand(-2, 2),
        y: y + rand(-2, 2),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(0.4, 1.6),
        trailX: [x],
        trailY: [y],
        maxTrail: 4,
        ageMs: 0,
        lifeMs: rand(170, 350),
        size: rand(1.2, 2.2),
        depthScale: 0.95,
        drag: 0.93,
        gravity: 0.14,
        color,
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.25,
        kind: 'ember',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.14,
        whiteHotMs: 55,
      });
    }

    this.ensureLoop();
  }

  public cancelBarrage(): void {
    for (const timerId of this.barrageTimers) {
      window.clearTimeout(timerId);
    }
    this.barrageTimers.clear();
  }

  public triggerDetonation(originX: number, originY: number): void {
    if (this.destroyed) return;

    const scale = clamp(Math.min(this.width, this.height) / 760, 0.72, 1.2);
    const pan = this.getPan(originX);

    this.spawnSkyFlash(originX, originY, Math.max(this.width, this.height) * 0.44, [251, 146, 60], 0.34, 300);
    this.spawnSmoke(originX, originY, 3, 38, 0.19);

    this.shockwaves.push({
      x: originX,
      y: originY,
      radius: 12,
      maxRadius: Math.max(this.width, this.height) * 0.45,
      ageMs: 0,
      lifeMs: 560,
      color: [251, 146, 60],
    });
    if (this.shockwaves.length > MAX_SHOCKWAVES) {
      this.shockwaves.shift();
    }

    this.spawnPalmGlitter(originX, originY, scale * 1.15);
    this.onBurstGetter()?.('palm_glitter');

    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + rand(-0.08, 0.08);
      const speed = rand(5.2, 12.6) * scale;
      this.pushParticle({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        trailX: [originX],
        trailY: [originY],
        maxTrail: 5,
        ageMs: 0,
        lifeMs: rand(440, 940),
        size: rand(2.1, 3.4),
        depthScale: rand(0.85, 1.2),
        drag: 0.935,
        gravity: 0.075,
        color: i % 3 === 0 ? [254, 240, 138] : [251, 146, 60],
        core: WHITE_HOT,
        twinklePhase: rand(0, Math.PI * 2),
        twinkleAmp: 0.22,
        kind: 'ember',
        hasCrackled: true,
        holdMs: 0,
        targetGravity: 0.075,
        whiteHotMs: 90,
      });
    }

    soundEngine.playBoom(1.35, pan);
    this.ensureLoop();

    this.cancelBarrage();
    const barrage = buildDetonationBarrage();
    for (const cue of barrage) {
      const timerId = window.setTimeout(() => {
        this.barrageTimers.delete(timerId);
        if (this.destroyed) return;
        const opts: RocketLaunchOptions | undefined =
          cue.startXNorm !== undefined
            ? { ...cue.options, startX: this.width * cue.startXNorm }
            : cue.options;
        this.launchRocket(
          this.width * cue.xNorm,
          this.height * cue.yNorm,
          cue.burstType,
          opts,
        );
      }, Math.max(80, cue.delayMs));

      this.barrageTimers.add(timerId);
    }

    // Schedule the 4 "2027" pyrotechnic numeral finale shells
    for (let idx = 0; idx < 4; idx++) {
      const timerId = window.setTimeout(() => {
        this.barrageTimers.delete(timerId);
        if (this.destroyed) return;
        const slot = getYear2027Layout(this.width, this.height)[idx];
        this.launchRocket(slot.x, slot.y, slot.burstType, {
          startX: slot.x,
          durationMs: 520,
          boomIntensity: idx === 1 || idx === 2 ? 1.15 : 0.95,
          silentWhistle: idx !== 0,
        });
      }, YEAR_2027_FINALE_DELAY_MS + idx * 95);

      this.barrageTimers.add(timerId);
    }
  }

  public clear(): void {
    this.cancelBarrage();
    for (const timerId of this.pendingTimers) {
      window.clearTimeout(timerId);
    }
    this.pendingTimers.clear();

    this.rockets = [];
    this.particles = [];
    this.shockwaves = [];
    this.smokePuffs = [];
    this.skyFlashes = [];
    this.muzzleFlashes = [];

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.ctx.clearRect(0, 0, this.width, this.height);
    this.hasDirtyPixels = false;
  }

  public destroy(): void {
    this.destroyed = true;
    this.clear();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }
}
