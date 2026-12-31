import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import * as THREE from 'three';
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
import { AlphaCompositeEffect, WaterReflectionEffect } from './waterReflectionEffect';

const MAX_SMOKE = 26;
const MAX_FLASHES = 28;
const MAX_ROCKETS = 40;

type RGB = readonly [number, number, number];
type PerfTierName = 'high' | 'medium' | 'low';

interface PerfTierConfig {
  name: PerfTierName;
  dprCap: number;
  maxSparks: number;
  burstDensity: number;
  sizeBoost: number;
  bloomScale: number;
  bloomLevels: number;
}

const PERF_TIERS: Record<PerfTierName, PerfTierConfig> = {
  high: {
    name: 'high',
    dprCap: 1.75,
    maxSparks: 6500,
    burstDensity: 1.0,
    sizeBoost: 1.0,
    bloomScale: 0.5,
    bloomLevels: 6,
  },
  medium: {
    name: 'medium',
    dprCap: 1.35,
    maxSparks: 4200,
    burstDensity: 0.78,
    sizeBoost: 1.06,
    bloomScale: 0.4,
    bloomLevels: 5,
  },
  low: {
    name: 'low',
    dprCap: 1.0,
    maxSparks: 2800,
    burstDensity: 0.62,
    sizeBoost: 1.14,
    bloomScale: 0.35,
    bloomLevels: 4,
  },
};

function detectPerfTier(renderer: THREE.WebGLRenderer): PerfTierConfig {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return PERF_TIERS.medium;
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = navigator.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 4;
  const isMobile =
    Math.min(window.innerWidth, window.innerHeight) <= 520 ||
    window.matchMedia?.('(pointer: coarse)').matches === true;

  let gpuStr = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      gpuStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    }
  } catch {
    gpuStr = '';
  }

  const isWeakGpu =
    gpuStr.includes('swiftshader') ||
    gpuStr.includes('llvmpipe') ||
    gpuStr.includes('mali-4') ||
    gpuStr.includes('adreno 3') ||
    gpuStr.includes('adreno 4') ||
    gpuStr.includes('adreno 5') ||
    gpuStr.includes('powervr') ||
    gpuStr.includes('intel(r) hd') ||
    gpuStr.includes('intel hd');

  if (isWeakGpu || cores <= 4 || memory <= 3) {
    return PERF_TIERS.low;
  }
  if (isMobile || cores <= 6 || memory <= 4) {
    return PERF_TIERS.medium;
  }
  return PERF_TIERS.high;
}

function createSmokeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const center = size * 0.5;
    // Pre-baked multi-lobe wispy cloud puff (deterministic LCG)
    let seed = 1337;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 18; i++) {
      const ang = next() * Math.PI * 2;
      const dist = next() * size * 0.22;
      const cx = center + Math.cos(ang) * dist;
      const cy = center + Math.sin(ang) * dist;
      const rad = size * (0.16 + next() * 0.18);
      const alpha = 0.12 + next() * 0.14;

      const grad = ctx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 255, 255, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const WHITE_HOT: RGB = [1.0, 0.985, 0.955];
const EMBER_COOL: RGB = [0.92, 0.34, 0.045];

const CHRYSANTHEMUM_COLORS: readonly RGB[] = [
  [0.14, 0.85, 0.96], // neon cyan
  [0.98, 0.38, 0.72], // magenta
  [0.2, 0.88, 0.6],   // emerald
  [1.0, 0.74, 0.14],  // amber
  [0.68, 0.52, 1.0],  // violet
];

const WILLOW_COLORS: readonly RGB[] = [
  [1.0, 0.94, 0.54],  // #fef08a
  [0.98, 0.65, 0.08], // #f59e0b
  [0.88, 0.48, 0.04], // #d97706
];

// Kamuro / silver-gold Palm Glitter palette (#FFF8E7 / #FCD34D / #E2E8F0)
const PALM_COMET_COLORS: readonly RGB[] = [
  [1.0, 0.973, 0.906], // #FFF8E7
  [0.988, 0.827, 0.302], // #FCD34D
  [0.886, 0.91, 0.941], // #E2E8F0
];

// Center -> outward gradient for Claude Starburst (#FFF5EB -> #F6C8A8 -> #E8926C -> #D97757)
const CLAUDE_STARBURST_GRADIENT: readonly RGB[] = [
  [1.0, 0.96, 0.92],
  [0.965, 0.784, 0.659],
  [0.91, 0.573, 0.424],
  [0.851, 0.467, 0.341],
];

// Contrasting [ringColor, coreColor] pairs for Saturn double-ring shells
const RING_PALETTES: readonly (readonly [RGB, RGB])[] = [
  [[0.16, 0.9, 1.0], [1.0, 0.34, 0.72]],  // electric cyan + hot magenta
  [[1.0, 0.84, 0.28], [0.66, 0.46, 1.0]], // bright gold + violet
  [[0.22, 0.94, 0.62], [0.24, 0.72, 1.0]], // emerald + sky blue
];

// Vibrant colors for splitting crossette comet stars
const CROSSETTE_COLORS: readonly RGB[] = [
  [1.0, 0.48, 0.46], // neon coral/rose
  [0.2, 0.92, 1.0],  // electric cyan
  [0.92, 0.98, 0.38], // lime-gold
  [0.88, 0.48, 1.0], // violet-pink
];

// Champagne white-gold -> royal gold -> antique amber for brocade crown canopies
const BROCADE_COLORS: readonly RGB[] = [
  [1.0, 0.96, 0.82],
  [1.0, 0.82, 0.36],
  [0.92, 0.58, 0.18],
];

// Spark kind codes stored in Uint8Array
const KIND_STANDARD = 0;
const KIND_WILLOW = 1;
const KIND_CLAUDE = 2;
const KIND_EMBER = 3;
const KIND_FLASH = 4;
const KIND_TAIL = 5;
const KIND_STARDUST = 6;
const KIND_PALM = 7;

const SPARK_VERT = /* glsl */ `
uniform float uCamZ;

attribute vec3 aHead;
attribute vec3 aTail;
attribute vec3 aColor;
attribute vec4 aParams; // x: width, y: alpha, z: coreHotness, w: roundness

varying vec2 vLocal;
varying float vSegLen;
varying float vHalfW;
varying vec3 vColor;
varying float vAlpha;
varying float vCoreHotness;
varying float vRoundness;

void main() {
  vec4 headV = modelViewMatrix * vec4(aHead, 1.0);
  vec4 tailV = modelViewMatrix * vec4(aTail, 1.0);

  vec2 delta = headV.xy - tailV.xy;
  float segLen = length(delta);
  vec2 dir = segLen > 0.001 ? delta / segLen : vec2(0.0, 1.0);
  vec2 perp = vec2(-dir.y, dir.x);

  float rawHalfW = max(0.35, aParams.x * 0.5);
  float minHalfW = 0.85 * (-headV.z / max(uCamZ, 1.0));
  float halfW = max(minHalfW, rawHalfW);
  float aaScale = clamp(rawHalfW / halfW, 0.35, 1.0);
  float along = (position.x + 0.5) * (segLen + halfW * 2.0) - halfW;
  float across = position.y * halfW * 2.0;

  vec2 posV = tailV.xy + dir * along + perp * across;
  float zV = mix(tailV.z, headV.z, clamp(position.x + 0.5, 0.0, 1.0));

  vLocal = vec2(along, across);
  vSegLen = segLen;
  vHalfW = halfW;
  vColor = aColor;
  vAlpha = aParams.y * aaScale;
  vCoreHotness = aParams.z;
  vRoundness = aParams.w;

  gl_Position = projectionMatrix * vec4(posV, zV, 1.0);
}
`;

const SPARK_FRAG = /* glsl */ `
varying vec2 vLocal;
varying float vSegLen;
varying float vHalfW;
varying vec3 vColor;
varying float vAlpha;
varying float vCoreHotness;
varying float vRoundness;

void main() {
  float h = clamp(vLocal.x / max(vSegLen, 0.0001), 0.0, 1.0);
  float dist = length(vec2(vLocal.x - h * vSegLen, vLocal.y));
  float r = max(0.35, vHalfW * mix(0.24 + 0.76 * vRoundness, 1.0, h));

  float edge = smoothstep(r, r * 0.06, dist);
  float core = smoothstep(r * 0.52, 0.0, dist);
  // Fast ALU taper curve replacing pow(h, 0.78)
  float taper = mix(0.14, 1.0, mix(h, sqrt(h), 0.45));

  vec3 col = vColor * mix(0.5, 1.2 + vCoreHotness * 0.65, core);
  float headGlow = smoothstep(0.66, 1.0, h) * 0.65;
  col += vColor * headGlow * core;

  float a = edge * taper * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * a, a);
}
`;

const SMOKE_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec2 aSizeAlpha;
attribute vec3 aColor;
attribute float aSeed;

varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;

void main() {
  float c = cos(aSeed);
  float s = sin(aSeed);
  vec2 centered = uv - 0.5;
  vUv = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c) + 0.5;
  vAlpha = aSizeAlpha.y;
  vColor = aColor;

  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  mv.xy += position.xy * aSizeAlpha.x;
  gl_Position = projectionMatrix * mv;
}
`;

const SMOKE_FRAG = /* glsl */ `
uniform sampler2D uSmokeTex;

varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;

void main() {
  float density = texture2D(uSmokeTex, vUv).a;
  float a = density * vAlpha;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

const FLASH_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec2 aSizeAlpha;
attribute vec3 aColor;
attribute float aMode; // 0: sky flash, 1: shockwave ring, 2: muzzle flash

varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
varying float vMode;

void main() {
  vUv = uv;
  vAlpha = aSizeAlpha.y;
  vColor = aColor;
  vMode = aMode;

  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  mv.xy += position.xy * aSizeAlpha.x;
  gl_Position = projectionMatrix * mv;
}
`;

const FLASH_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
varying float vMode;

void main() {
  vec2 c = vUv - 0.5;
  float d = length(c) * 2.0;
  if (d >= 1.0) discard;

  float mask = 0.0;
  vec3 col = vColor;

  if (vMode < 0.5) {
    float inv = 1.0 - d;
    mask = inv * inv * (0.3 + 0.7 * inv);
    float core = inv * inv * inv * inv;
    col = mix(vColor, vec3(1.0, 0.98, 0.94), core * 0.75);
  } else if (vMode < 1.5) {
    float dr1 = (d - 0.86) / 0.08;
    float dr2 = (d - 0.86) / 0.025;
    float ring = exp(-(dr1 * dr1));
    float inner = exp(-(dr2 * dr2));
    mask = ring * 0.55 + inner * 0.95;
    col = mix(vColor, vec3(1.0, 0.97, 0.9), inner);
  } else {
    float inv = 1.0 - d;
    mask = inv * inv;
    col = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.97, 0.86), inv * inv * inv);
  }

  float a = mask * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(col * a, a);
}
`;

interface Rocket {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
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

interface SmokePuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  maxSize: number;
  ageMs: number;
  lifeMs: number;
  baseAlpha: number;
  color: RGB;
  seed: number;
}

interface FlashItem {
  x: number;
  y: number;
  z: number;
  size: number;
  maxSize: number;
  ageMs: number;
  lifeMs: number;
  peakAlpha: number;
  color: RGB;
  mode: number;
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

function uploadRange(attr: THREE.InstancedBufferAttribute, count: number): void {
  attr.clearUpdateRanges();
  if (count > 0) {
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }
}

export class ThreeFireworksEngine {
  private webglCanvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private waterEffect: WaterReflectionEffect;
  private smokeTex: THREE.CanvasTexture;

  private tier: PerfTierConfig;
  private maxSparks: number;
  private dynamicDensity = 1.0;
  private currentDprScale = 1.0;
  private lastDprAdjustMs = 0;
  private avgFrameMs = 16.67;
  private slowFrameStreak = 0;
  private reducedMotion = false;
  private baseCameraZ = 800;
  private camRecoilZ = 0;
  private camRecoilVelZ = 0;
  private camShakeX = 0;
  private camShakeY = 0;
  private camShakeEnergy = 0;
  private warmupIdleId: number | null = null;
  private warmupTimeoutId: number | null = null;
  private warmedUp = false;

  // Spark GPU-instanced ribbons
  private sparkGeo: THREE.InstancedBufferGeometry;
  private sparkMat: THREE.ShaderMaterial;
  private sparkHeadAttr: THREE.InstancedBufferAttribute;
  private sparkTailAttr: THREE.InstancedBufferAttribute;
  private sparkColorAttr: THREE.InstancedBufferAttribute;
  private sparkParamsAttr: THREE.InstancedBufferAttribute;
  private sparkHeadArr: Float32Array;
  private sparkTailArr: Float32Array;
  private sparkColorArr: Float32Array;
  private sparkParamsArr: Float32Array;

  // Smoke GPU-instanced quads
  private smokeGeo: THREE.InstancedBufferGeometry;
  private smokeMat: THREE.ShaderMaterial;
  private smokePosAttr: THREE.InstancedBufferAttribute;
  private smokeSizeAlphaAttr: THREE.InstancedBufferAttribute;
  private smokeColorAttr: THREE.InstancedBufferAttribute;
  private smokeSeedAttr: THREE.InstancedBufferAttribute;
  private smokePosArr: Float32Array;
  private smokeSizeAlphaArr: Float32Array;
  private smokeColorArr: Float32Array;
  private smokeSeedArr: Float32Array;

  // Flash & shockwave GPU-instanced quads
  private flashGeo: THREE.InstancedBufferGeometry;
  private flashMat: THREE.ShaderMaterial;
  private flashPosAttr: THREE.InstancedBufferAttribute;
  private flashSizeAlphaAttr: THREE.InstancedBufferAttribute;
  private flashColorAttr: THREE.InstancedBufferAttribute;
  private flashModeAttr: THREE.InstancedBufferAttribute;
  private flashPosArr: Float32Array;
  private flashSizeAlphaArr: Float32Array;
  private flashColorArr: Float32Array;
  private flashModeArr: Float32Array;

  // Flat GC-free spark simulation pool
  private sparkCount = 0;
  private ringCursor = 0;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private tx: Float32Array;
  private ty: Float32Array;
  private tz: Float32Array;
  private ageMs: Float32Array;
  private lifeMs: Float32Array;
  private size: Float32Array;
  private drag: Float32Array;
  private gravity: Float32Array;
  private targetGravity: Float32Array;
  private holdMs: Float32Array;
  private lagFactor: Float32Array;
  private baseR: Float32Array;
  private baseG: Float32Array;
  private baseB: Float32Array;
  private kind: Uint8Array;
  private twinklePhase: Float32Array;
  private twinkleAmp: Float32Array;
  private whiteHotMs: Float32Array;
  private hasCrackled: Uint8Array;
  private hdrBoost: Float32Array;

  private rockets: Rocket[] = [];
  private smokePuffs: SmokePuff[] = [];
  private flashes: FlashItem[] = [];
  private pendingTimers = new Set<number>();
  private barrageTimers = new Set<number>();

  private width = 1;
  private height = 1;
  private waterStrength = 0;
  private targetWaterStrength = 0;
  private totalTimeSec = 0;

  private rafId: number | null = null;
  private lastTime = 0;
  private hasDirtyPixels = false;
  private contextLost = false;
  private destroyed = false;

  private onBurstGetter: () => ((type: BurstType) => void) | undefined;

  constructor(
    webglCanvas: HTMLCanvasElement,
    onBurstGetter: () => ((type: BurstType) => void) | undefined,
  ) {
    this.webglCanvas = webglCanvas;
    this.onBurstGetter = onBurstGetter;

    this.renderer = new THREE.WebGLRenderer({
      canvas: webglCanvas,
      antialias: false,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
      stencil: false,
      depth: false,
    });
    this.renderer.setClearColor(0x000000, 0);

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

    this.tier = detectPerfTier(this.renderer);
    this.maxSparks = this.tier.maxSparks;

    this.px = new Float32Array(this.maxSparks);
    this.py = new Float32Array(this.maxSparks);
    this.pz = new Float32Array(this.maxSparks);
    this.vx = new Float32Array(this.maxSparks);
    this.vy = new Float32Array(this.maxSparks);
    this.vz = new Float32Array(this.maxSparks);
    this.tx = new Float32Array(this.maxSparks);
    this.ty = new Float32Array(this.maxSparks);
    this.tz = new Float32Array(this.maxSparks);
    this.ageMs = new Float32Array(this.maxSparks);
    this.lifeMs = new Float32Array(this.maxSparks);
    this.size = new Float32Array(this.maxSparks);
    this.drag = new Float32Array(this.maxSparks);
    this.gravity = new Float32Array(this.maxSparks);
    this.targetGravity = new Float32Array(this.maxSparks);
    this.holdMs = new Float32Array(this.maxSparks);
    this.lagFactor = new Float32Array(this.maxSparks);
    this.baseR = new Float32Array(this.maxSparks);
    this.baseG = new Float32Array(this.maxSparks);
    this.baseB = new Float32Array(this.maxSparks);
    this.kind = new Uint8Array(this.maxSparks);
    this.twinklePhase = new Float32Array(this.maxSparks);
    this.twinkleAmp = new Float32Array(this.maxSparks);
    this.whiteHotMs = new Float32Array(this.maxSparks);
    this.hasCrackled = new Uint8Array(this.maxSparks);
    this.hdrBoost = new Float32Array(this.maxSparks);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 4500);

    // Disable 4x MSAA on EffectComposer for big mobile/low-end GPU savings
    this.composer = new EffectComposer(this.renderer, {
      depthBuffer: false,
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const bloomEffect = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.16,
      luminanceSmoothing: 0.22,
      intensity: 1.45,
      radius: 0.72,
      resolutionScale: this.tier.bloomScale,
      levels: this.tier.bloomLevels,
    });
    this.waterEffect = new WaterReflectionEffect();
    const toneMappingEffect = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });
    const alphaCompositeEffect = new AlphaCompositeEffect();
    this.composer.addPass(
      new EffectPass(
        this.camera,
        bloomEffect,
        this.waterEffect,
        toneMappingEffect,
        alphaCompositeEffect,
      ),
    );

    const baseQuad = new THREE.PlaneGeometry(1, 1);

    // --- 1. Smoke Mesh (pre-baked 128x128 CanvasTexture, single texture fetch!) ---
    this.smokeTex = createSmokeTexture();
    this.smokeGeo = new THREE.InstancedBufferGeometry();
    this.smokeGeo.index = baseQuad.index;
    this.smokeGeo.setAttribute('position', baseQuad.getAttribute('position'));
    this.smokeGeo.setAttribute('uv', baseQuad.getAttribute('uv'));

    this.smokePosArr = new Float32Array(MAX_SMOKE * 3);
    this.smokeSizeAlphaArr = new Float32Array(MAX_SMOKE * 2);
    this.smokeColorArr = new Float32Array(MAX_SMOKE * 3);
    this.smokeSeedArr = new Float32Array(MAX_SMOKE);

    this.smokePosAttr = new THREE.InstancedBufferAttribute(this.smokePosArr, 3);
    this.smokeSizeAlphaAttr = new THREE.InstancedBufferAttribute(this.smokeSizeAlphaArr, 2);
    this.smokeColorAttr = new THREE.InstancedBufferAttribute(this.smokeColorArr, 3);
    this.smokeSeedAttr = new THREE.InstancedBufferAttribute(this.smokeSeedArr, 1);

    this.smokePosAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeSizeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeColorAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeSeedAttr.setUsage(THREE.DynamicDrawUsage);

    this.smokeGeo.setAttribute('aPos', this.smokePosAttr);
    this.smokeGeo.setAttribute('aSizeAlpha', this.smokeSizeAlphaAttr);
    this.smokeGeo.setAttribute('aColor', this.smokeColorAttr);
    this.smokeGeo.setAttribute('aSeed', this.smokeSeedAttr);
    this.smokeGeo.instanceCount = 0;

    this.smokeMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      uniforms: {
        uSmokeTex: { value: this.smokeTex },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const smokeMesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
    smokeMesh.frustumCulled = false;
    smokeMesh.renderOrder = 0;
    this.scene.add(smokeMesh);

    // --- 2. Flash & Shockwave Mesh ---
    this.flashGeo = new THREE.InstancedBufferGeometry();
    this.flashGeo.index = baseQuad.index;
    this.flashGeo.setAttribute('position', baseQuad.getAttribute('position'));
    this.flashGeo.setAttribute('uv', baseQuad.getAttribute('uv'));

    this.flashPosArr = new Float32Array(MAX_FLASHES * 3);
    this.flashSizeAlphaArr = new Float32Array(MAX_FLASHES * 2);
    this.flashColorArr = new Float32Array(MAX_FLASHES * 3);
    this.flashModeArr = new Float32Array(MAX_FLASHES);

    this.flashPosAttr = new THREE.InstancedBufferAttribute(this.flashPosArr, 3);
    this.flashSizeAlphaAttr = new THREE.InstancedBufferAttribute(this.flashSizeAlphaArr, 2);
    this.flashColorAttr = new THREE.InstancedBufferAttribute(this.flashColorArr, 3);
    this.flashModeAttr = new THREE.InstancedBufferAttribute(this.flashModeArr, 1);

    this.flashPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.flashSizeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.flashColorAttr.setUsage(THREE.DynamicDrawUsage);
    this.flashModeAttr.setUsage(THREE.DynamicDrawUsage);

    this.flashGeo.setAttribute('aPos', this.flashPosAttr);
    this.flashGeo.setAttribute('aSizeAlpha', this.flashSizeAlphaAttr);
    this.flashGeo.setAttribute('aColor', this.flashColorAttr);
    this.flashGeo.setAttribute('aMode', this.flashModeAttr);
    this.flashGeo.instanceCount = 0;

    this.flashMat = new THREE.ShaderMaterial({
      vertexShader: FLASH_VERT,
      fragmentShader: FLASH_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const flashMesh = new THREE.Mesh(this.flashGeo, this.flashMat);
    flashMesh.frustumCulled = false;
    flashMesh.renderOrder = 1;
    this.scene.add(flashMesh);

    // --- 3. GPU-Instanced Spark Ribbons Mesh ---
    this.sparkGeo = new THREE.InstancedBufferGeometry();
    this.sparkGeo.index = baseQuad.index;
    this.sparkGeo.setAttribute('position', baseQuad.getAttribute('position'));
    this.sparkGeo.setAttribute('uv', baseQuad.getAttribute('uv'));

    const totalCap = this.maxSparks + MAX_ROCKETS;
    this.sparkHeadArr = new Float32Array(totalCap * 3);
    this.sparkTailArr = new Float32Array(totalCap * 3);
    this.sparkColorArr = new Float32Array(totalCap * 3);
    this.sparkParamsArr = new Float32Array(totalCap * 4);

    this.sparkHeadAttr = new THREE.InstancedBufferAttribute(this.sparkHeadArr, 3);
    this.sparkTailAttr = new THREE.InstancedBufferAttribute(this.sparkTailArr, 3);
    this.sparkColorAttr = new THREE.InstancedBufferAttribute(this.sparkColorArr, 3);
    this.sparkParamsAttr = new THREE.InstancedBufferAttribute(this.sparkParamsArr, 4);

    this.sparkHeadAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkTailAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkColorAttr.setUsage(THREE.DynamicDrawUsage);
    this.sparkParamsAttr.setUsage(THREE.DynamicDrawUsage);

    this.sparkGeo.setAttribute('aHead', this.sparkHeadAttr);
    this.sparkGeo.setAttribute('aTail', this.sparkTailAttr);
    this.sparkGeo.setAttribute('aColor', this.sparkColorAttr);
    this.sparkGeo.setAttribute('aParams', this.sparkParamsAttr);
    this.sparkGeo.instanceCount = 0;

    this.sparkMat = new THREE.ShaderMaterial({
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      uniforms: {
        uCamZ: { value: this.baseCameraZ },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const sparkMesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
    sparkMesh.frustumCulled = false;
    sparkMesh.renderOrder = 2;
    this.scene.add(sparkMesh);

    baseQuad.dispose();

    this.resize();
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.webglCanvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.webglCanvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.scheduleWarmup();
  }

  private getEffectiveDensity(): number {
    return this.tier.burstDensity * this.dynamicDensity;
  }

  private scaleCount(baseCount: number): number {
    return Math.max(8, Math.round(baseCount * this.getEffectiveDensity()));
  }

  private handleVisibilityChange = (): void => {
    this.lastTime = 0;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.smokeTex.needsUpdate = true;
    this.resize();
    if (this.hasActiveEntities()) {
      this.ensureLoop();
    }
  };

  private scheduleWarmup(): void {
    const run = () => {
      this.warmupIdleId = null;
      this.warmupTimeoutId = null;
      this.warmup();
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      this.warmupIdleId = win.requestIdleCallback(run, { timeout: 600 });
    } else {
      this.warmupTimeoutId = window.setTimeout(run, 120);
    }
  }

  private warmup(): void {
    if (this.warmedUp || this.destroyed || this.contextLost || this.hasActiveEntities()) {
      return;
    }
    this.warmedUp = true;

    // Upload 1 zero-alpha dummy instance per pipeline to compile GLSL & allocate HalfFloat FBOs
    this.smokePosArr[0] = 0;
    this.smokePosArr[1] = 0;
    this.smokePosArr[2] = 0;
    this.smokeSizeAlphaArr[0] = 1;
    this.smokeSizeAlphaArr[1] = 0;
    this.smokeColorArr[0] = 0;
    this.smokeColorArr[1] = 0;
    this.smokeColorArr[2] = 0;
    this.smokeSeedArr[0] = 0;
    this.smokeGeo.instanceCount = 1;
    uploadRange(this.smokePosAttr, 1);
    uploadRange(this.smokeSizeAlphaAttr, 1);
    uploadRange(this.smokeColorAttr, 1);
    uploadRange(this.smokeSeedAttr, 1);

    this.flashPosArr[0] = 0;
    this.flashPosArr[1] = 0;
    this.flashPosArr[2] = 0;
    this.flashSizeAlphaArr[0] = 1;
    this.flashSizeAlphaArr[1] = 0;
    this.flashColorArr[0] = 0;
    this.flashColorArr[1] = 0;
    this.flashColorArr[2] = 0;
    this.flashModeArr[0] = 0;
    this.flashGeo.instanceCount = 1;
    uploadRange(this.flashPosAttr, 1);
    uploadRange(this.flashSizeAlphaAttr, 1);
    uploadRange(this.flashColorAttr, 1);
    uploadRange(this.flashModeAttr, 1);

    this.sparkHeadArr[0] = 0;
    this.sparkHeadArr[1] = 0;
    this.sparkHeadArr[2] = 0;
    this.sparkTailArr[0] = 0;
    this.sparkTailArr[1] = 1;
    this.sparkTailArr[2] = 0;
    this.sparkColorArr[0] = 0;
    this.sparkColorArr[1] = 0;
    this.sparkColorArr[2] = 0;
    this.sparkParamsArr[0] = 1;
    this.sparkParamsArr[1] = 0;
    this.sparkParamsArr[2] = 0;
    this.sparkParamsArr[3] = 0;
    this.sparkGeo.instanceCount = 1;
    uploadRange(this.sparkHeadAttr, 1);
    uploadRange(this.sparkTailAttr, 1);
    uploadRange(this.sparkColorAttr, 1);
    uploadRange(this.sparkParamsAttr, 1);

    this.composer.render();

    this.smokeGeo.instanceCount = 0;
    this.flashGeo.instanceCount = 0;
    this.sparkGeo.instanceCount = 0;
    this.clearCanvas();
  }

  private applyCameraImpulse(intensity: number): void {
    const scale = this.reducedMotion ? 0.2 : 1.0;
    const p = clamp(intensity, 0.2, 2.0) * scale;
    this.camRecoilVelZ -= p * 0.82;
    this.camShakeEnergy = Math.min(1.6, Math.max(this.camShakeEnergy, p * 0.9));
  }

  private applyDpr(): void {
    const baseDpr = Math.min(window.devicePixelRatio || 1, this.tier.dprCap);
    this.renderer.setPixelRatio(Math.max(0.75, baseDpr * this.currentDprScale));
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setSize(this.width, this.height);
  }

  private screenToWorldX(sx: number): number {
    return sx - this.width * 0.5;
  }

  private screenToWorldY(sy: number): number {
    return this.height * 0.5 - sy;
  }

  private getPan(sx: number): number {
    return clamp((sx / Math.max(1, this.width)) * 2 - 1, -0.85, 0.85);
  }

  public setWaterReflection(enabled: boolean): void {
    this.targetWaterStrength = enabled ? 1 : 0;
    if (!this.hasActiveEntities()) {
      this.waterStrength = this.targetWaterStrength;
      this.waterEffect.setStrength(this.waterStrength);
    }
  }

  public resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    this.width = width;
    this.height = height;
    this.baseCameraZ = (height * 0.5) / Math.tan(THREE.MathUtils.degToRad(25));

    this.camera.aspect = width / height;
    this.camera.position.set(this.camShakeX, this.camShakeY, this.baseCameraZ + this.camRecoilZ);
    this.camera.lookAt(this.camShakeX * 0.15, this.camShakeY * 0.15, 0);
    this.camera.updateProjectionMatrix();

    if (this.sparkMat.uniforms.uCamZ) {
      this.sparkMat.uniforms.uCamZ.value = this.baseCameraZ;
    }

    this.applyDpr();

    const waterPx = width >= 640 ? 56 : 48;
    this.waterEffect.setWaterHeight(waterPx / height);

    if (!this.hasActiveEntities()) {
      this.clearCanvas();
    }
  }

  private clearCanvas(): void {
    if (!this.contextLost) {
      this.renderer.setRenderTarget(null);
      this.renderer.clear();
    }
    this.hasDirtyPixels = false;
  }

  private hasActiveEntities(): boolean {
    return (
      this.rockets.length > 0 ||
      this.sparkCount > 0 ||
      this.smokePuffs.length > 0 ||
      this.flashes.length > 0 ||
      Math.abs(this.camRecoilZ) > 0.08 ||
      Math.abs(this.camRecoilVelZ) > 0.01 ||
      this.camShakeEnergy > 0.01
    );
  }

  private ensureLoop(): void {
    if (this.destroyed || this.contextLost || this.rafId !== null) return;
    this.lastTime = 0;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    lifeMs: number,
    size: number,
    drag: number,
    gravity: number,
    color: RGB,
    kind: number,
    lagFactor: number,
    twinkleAmp: number,
    whiteHotMs: number,
    hdrBoost: number,
    holdMs = 0,
    targetGravity = gravity,
  ): void {
    let idx: number;
    if (this.sparkCount < this.maxSparks) {
      idx = this.sparkCount++;
    } else {
      idx = this.ringCursor;
      this.ringCursor = (this.ringCursor + 1) % this.maxSparks;
    }

    this.px[idx] = x;
    this.py[idx] = y;
    this.pz[idx] = z;
    this.vx[idx] = vx;
    this.vy[idx] = vy;
    this.vz[idx] = vz;
    this.tx[idx] = x;
    this.ty[idx] = y;
    this.tz[idx] = z;
    this.ageMs[idx] = 0;
    this.lifeMs[idx] = lifeMs;
    this.size[idx] = size * this.tier.sizeBoost;
    this.drag[idx] = drag;
    this.gravity[idx] = gravity;
    this.targetGravity[idx] = targetGravity;
    this.holdMs[idx] = holdMs;
    this.lagFactor[idx] = lagFactor;
    this.baseR[idx] = color[0];
    this.baseG[idx] = color[1];
    this.baseB[idx] = color[2];
    this.kind[idx] = kind;
    this.twinklePhase[idx] = Math.random() * Math.PI * 2;
    this.twinkleAmp[idx] = twinkleAmp;
    this.whiteHotMs[idx] = whiteHotMs;
    this.hasCrackled[idx] = kind === KIND_WILLOW ? 0 : 1;
    this.hdrBoost[idx] = hdrBoost;
  }

  private removeSparkSwap(idx: number): void {
    const last = --this.sparkCount;
    if (idx === last) return;

    this.px[idx] = this.px[last];
    this.py[idx] = this.py[last];
    this.pz[idx] = this.pz[last];
    this.vx[idx] = this.vx[last];
    this.vy[idx] = this.vy[last];
    this.vz[idx] = this.vz[last];
    this.tx[idx] = this.tx[last];
    this.ty[idx] = this.ty[last];
    this.tz[idx] = this.tz[last];
    this.ageMs[idx] = this.ageMs[last];
    this.lifeMs[idx] = this.lifeMs[last];
    this.size[idx] = this.size[last];
    this.drag[idx] = this.drag[last];
    this.gravity[idx] = this.gravity[last];
    this.targetGravity[idx] = this.targetGravity[last];
    this.holdMs[idx] = this.holdMs[last];
    this.lagFactor[idx] = this.lagFactor[last];
    this.baseR[idx] = this.baseR[last];
    this.baseG[idx] = this.baseG[last];
    this.baseB[idx] = this.baseB[last];
    this.kind[idx] = this.kind[last];
    this.twinklePhase[idx] = this.twinklePhase[last];
    this.twinkleAmp[idx] = this.twinkleAmp[last];
    this.whiteHotMs[idx] = this.whiteHotMs[last];
    this.hasCrackled[idx] = this.hasCrackled[last];
    this.hdrBoost[idx] = this.hdrBoost[last];
  }

  private spawnSmoke(x: number, y: number, count: number, spread: number, color: RGB, baseAlpha = 0.14): void {
    for (let i = 0; i < count; i++) {
      this.smokePuffs.push({
        x: x + rand(-spread, spread),
        y: y + rand(-spread * 0.7, spread * 0.7),
        z: rand(-40, 20),
        vx: rand(-0.18, 0.18),
        vy: rand(0.14, 0.42),
        maxSize: rand(180, 300),
        ageMs: 0,
        lifeMs: rand(1800, 3000),
        baseAlpha: baseAlpha * rand(0.75, 1.2),
        color,
        seed: Math.random() * Math.PI * 2,
      });
    }
    while (this.smokePuffs.length > MAX_SMOKE) {
      this.smokePuffs.shift();
    }
  }

  private spawnFlash(
    x: number,
    y: number,
    maxSize: number,
    color: RGB,
    peakAlpha: number,
    lifeMs: number,
    mode: number,
    z = -10,
  ): void {
    this.flashes.push({
      x,
      y,
      z,
      size: mode === 1 ? 16 : maxSize * 0.65,
      maxSize,
      ageMs: 0,
      lifeMs,
      peakAlpha,
      color,
      mode,
    });
    if (this.flashes.length > MAX_FLASHES) {
      this.flashes.shift();
    }
  }

  private tick = (now: number): void => {
    if (this.destroyed || this.contextLost) {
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
    this.totalTimeSec += dtMs * 0.001;

    // Live adaptive frame-time guard (particle density + DPR scaling)
    if (this.hasActiveEntities() && rawDtMs > 0 && rawDtMs < 200) {
      this.avgFrameMs = this.avgFrameMs * 0.9 + rawDtMs * 0.1;
      if (this.avgFrameMs > 28) {
        this.slowFrameStreak++;
        if (this.slowFrameStreak > 12) {
          this.dynamicDensity = Math.max(0.62, this.dynamicDensity - 0.03);
        }
        if (
          this.avgFrameMs > 32 &&
          this.slowFrameStreak > 18 &&
          now - this.lastDprAdjustMs >= 1500 &&
          this.currentDprScale > 0.72
        ) {
          this.currentDprScale = this.currentDprScale > 0.9 ? 0.85 : 0.72;
          this.lastDprAdjustMs = now;
          this.applyDpr();
        }
      } else if (this.avgFrameMs < 18) {
        this.slowFrameStreak = Math.max(0, this.slowFrameStreak - 1);
        this.dynamicDensity = Math.min(1.0, this.dynamicDensity + 0.015);
        if (
          this.slowFrameStreak === 0 &&
          now - this.lastDprAdjustMs >= 2500 &&
          this.currentDprScale < 1.0
        ) {
          this.currentDprScale = this.currentDprScale < 0.8 ? 0.85 : 1.0;
          this.lastDprAdjustMs = now;
          this.applyDpr();
        }
      }
    }

    // Damped spring camera recoil & micro-shake
    const springK = 0.016;
    const damping = Math.pow(0.84, dt);
    this.camRecoilVelZ += -this.camRecoilZ * springK * dt;
    this.camRecoilVelZ *= damping;
    this.camRecoilZ += this.camRecoilVelZ * dt;
    if (Math.abs(this.camRecoilZ) < 0.05 && Math.abs(this.camRecoilVelZ) < 0.008) {
      this.camRecoilZ = 0;
      this.camRecoilVelZ = 0;
    }

    if (this.camShakeEnergy > 0.01) {
      const shakeDecay = Math.pow(0.86, dt);
      const amp = this.camShakeEnergy * 4.5;
      this.camShakeX =
        (Math.sin(this.totalTimeSec * 47.0) * 0.65 + Math.cos(this.totalTimeSec * 73.0) * 0.35) * amp;
      this.camShakeY =
        (Math.cos(this.totalTimeSec * 53.0) * 0.65 + Math.sin(this.totalTimeSec * 67.0) * 0.35) * amp;
      this.camShakeEnergy *= shakeDecay;
    } else {
      this.camShakeX = 0;
      this.camShakeY = 0;
      this.camShakeEnergy = 0;
    }

    this.camera.position.set(this.camShakeX, this.camShakeY, this.baseCameraZ + this.camRecoilZ);
    this.camera.lookAt(this.camShakeX * 0.15, this.camShakeY * 0.15, 0);

    this.waterStrength += (this.targetWaterStrength - this.waterStrength) * Math.min(1, dt * 0.14);
    this.waterEffect.setTime(this.totalTimeSec);
    this.waterEffect.setStrength(this.waterStrength);

    if (this.hasActiveEntities()) {
      this.hasDirtyPixels = true;

      this.updateRockets(dtMs);
      this.updateSparks(dt, dtMs);
      this.updateSmoke(dt, dtMs);
      this.updateFlashes(dtMs);

      this.uploadAndRenderWebGL();
    }

    if (!this.hasActiveEntities()) {
      if (this.hasDirtyPixels) {
        this.clearCanvas();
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
      r.prevX = r.x;
      r.prevY = r.y;
      r.ageMs += dtMs;

      const climbT = Math.min(1, r.ageMs / r.durationMs);
      const easedY = 1 - Math.pow(1 - climbT, 2.35);
      const wobble =
        Math.sin(climbT * Math.PI * 2 * r.wobbleFreq + r.wobblePhase) *
        r.wobbleAmp *
        Math.sin(climbT * Math.PI);

      r.x = r.startX + (r.targetX - r.startX) * climbT + wobble;
      r.y = r.startY + (r.targetY - r.startY) * easedY;

      if (climbT < 1) {
        r.tailAccum += dtMs;
        while (r.tailAccum >= 16) {
          r.tailAccum -= 16;
          const tailCol: RGB = Math.random() < 0.72 ? [1.0, 0.72, 0.2] : r.tint;
          this.spawnSpark(
            r.x + rand(-2, 2),
            r.y + rand(-3, 1),
            rand(-10, 10),
            rand(-0.55, 0.55),
            rand(-2.2, -0.9),
            rand(-0.4, 0.4),
            rand(170, 320),
            rand(2.0, 3.2),
            0.93,
            0.055,
            tailCol,
            KIND_TAIL,
            0.22,
            0.28,
            40,
            2.1,
          );
        }
      }

      if (r.ageMs >= r.durationMs + r.hangMs) {
        expired.push(r);
        this.rockets.splice(i, 1);
      }
    }

    for (const r of expired) {
      const screenX = r.targetX + this.width * 0.5;
      const pan = this.getPan(screenX);
      this.spawnBurst(r.targetX, r.targetY, r.burstType, pan);
      if (r.boomIntensity >= 1.05) {
        this.applyCameraImpulse(r.boomIntensity * 0.55);
      }
      soundEngine.playBoom(r.boomIntensity, pan, r.burstType);
      this.onBurstGetter()?.(r.burstType);
    }
  }

  private updateSparks(dt: number, dtMs: number): void {
    let i = 0;
    const countSnapshot = this.sparkCount;
    const linearDragOk = dt <= 1.25;

    while (i < this.sparkCount) {
      if (i >= countSnapshot && this.ageMs[i] === 0) {
        i++;
        continue;
      }

      const nextAge = this.ageMs[i] + dtMs;
      if (nextAge >= this.lifeMs[i]) {
        this.removeSparkSwap(i);
        continue;
      }
      this.ageMs[i] = nextAge;

      const k = this.kind[i];
      let g = this.gravity[i];
      let d = this.drag[i];

      if (k === KIND_CLAUDE) {
        if (nextAge < this.holdMs[i]) {
          g = 0.008;
        } else {
          const ramp = clamp((nextAge - this.holdMs[i]) / 260, 0, 1);
          g = 0.008 + (this.targetGravity[i] - 0.008) * ramp;
          d = 0.97;
        }
      }

      const lagBase = this.lagFactor[i];
      const lag = linearDragOk ? lagBase * dt : 1 - Math.pow(1 - lagBase, dt);
      this.tx[i] += (this.px[i] - this.tx[i]) * lag;
      this.ty[i] += (this.py[i] - this.ty[i]) * lag;
      this.tz[i] += (this.pz[i] - this.tz[i]) * lag;

      const dragPow = linearDragOk ? 1 - (1 - d) * dt : Math.pow(d, dt);
      this.vx[i] *= dragPow;
      this.vy[i] = this.vy[i] * dragPow - g * dt;
      this.vz[i] *= dragPow;

      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;

      // Cascading white-gold strobe micro-crackles near end of willow life
      if (
        k === KIND_WILLOW &&
        this.hasCrackled[i] === 0 &&
        nextAge / this.lifeMs[i] > 0.6 &&
        Math.random() < 0.065 * dt
      ) {
        this.hasCrackled[i] = 1;
        const flashes = Math.random() < 0.55 ? 2 : 3;
        for (let m = 0; m < flashes; m++) {
          const ang = Math.random() * Math.PI * 2;
          const elev = rand(-0.6, 0.6);
          const spd = rand(1.9, 4.4);
          this.spawnSpark(
            this.px[i],
            this.py[i],
            this.pz[i],
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            elev * spd,
            rand(130, 240),
            rand(2.4, 3.6),
            0.89,
            0.04,
            [1.0, 0.96, 0.78],
            KIND_FLASH,
            0.32,
            0.7,
            75,
            3.6,
          );
        }
      }

      // Fine shimmering stardust shedding off Claude starburst rays
      if (
        k === KIND_CLAUDE &&
        nextAge > 110 &&
        nextAge < 780 &&
        this.sparkCount < this.maxSparks - 200 &&
        Math.random() < 0.024 * dt
      ) {
        this.spawnSpark(
          this.px[i] + rand(-2, 2),
          this.py[i] + rand(-2, 2),
          this.pz[i] + rand(-3, 3),
          rand(-0.35, 0.35),
          rand(-0.55, -0.05),
          rand(-0.2, 0.2),
          rand(240, 420),
          rand(1.5, 2.3),
          0.94,
          0.025,
          [0.98, 0.82, 0.68],
          KIND_STARDUST,
          0.35,
          0.55,
          45,
          2.2,
        );
      }

      // Occasional silver-white glitter crumbs shedding from Palm Comet arms
      if (
        k === KIND_PALM &&
        nextAge > 140 &&
        this.sparkCount < this.maxSparks - 180 &&
        Math.random() < 0.032 * dt
      ) {
        this.spawnSpark(
          this.px[i] + rand(-2, 2),
          this.py[i] + rand(-2, 2),
          this.pz[i] + rand(-2, 2),
          rand(-0.6, 0.6),
          rand(-0.8, 0.2),
          rand(-0.4, 0.4),
          rand(280, 520),
          rand(1.6, 2.4),
          0.935,
          0.045,
          PALM_COMET_COLORS[2],
          KIND_FLASH,
          0.34,
          0.78,
          65,
          2.9,
        );
      }

      i++;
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
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
  }

  private updateFlashes(dtMs: number): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.ageMs += dtMs;
      if (f.ageMs >= f.lifeMs) {
        this.flashes.splice(i, 1);
        continue;
      }
      const t = f.ageMs / f.lifeMs;
      if (f.mode === 1) {
        f.size = f.maxSize * (1 - Math.pow(1 - t, 3));
      } else {
        f.size = f.maxSize * (0.72 + 0.36 * t);
      }
    }
  }

  private uploadAndRenderWebGL(): void {
    // 1. Smoke instances
    const smokeCount = this.smokePuffs.length;
    for (let i = 0; i < smokeCount; i++) {
      const s = this.smokePuffs[i];
      const t = s.ageMs / s.lifeMs;
      const env = Math.sin(clamp(t, 0, 1) * Math.PI);
      const curSize = s.maxSize * (0.34 + 0.66 * (1 - (1 - t) * (1 - t)));

      let r = s.color[0] * 0.35 + 0.22;
      let g = s.color[1] * 0.35 + 0.24;
      let b = s.color[2] * 0.35 + 0.3;
      let boost = 0;

      for (let j = 0; j < this.flashes.length; j++) {
        const f = this.flashes[j];
        if (f.mode !== 0) continue;
        const dist = Math.hypot(s.x - f.x, s.y - f.y);
        if (dist < 460) {
          const fEnv = 1 - f.ageMs / f.lifeMs;
          const w = (1 - dist / 460) * fEnv * 0.72;
          r += (f.color[0] - r) * w;
          g += (f.color[1] - g) * w;
          b += (f.color[2] - b) * w;
          boost = Math.max(boost, w * 0.14);
        }
      }

      const i3 = i * 3;
      const i2 = i * 2;
      this.smokePosArr[i3] = s.x;
      this.smokePosArr[i3 + 1] = s.y;
      this.smokePosArr[i3 + 2] = s.z;
      this.smokeSizeAlphaArr[i2] = curSize;
      this.smokeSizeAlphaArr[i2 + 1] = Math.min(0.28, s.baseAlpha * env + boost);
      this.smokeColorArr[i3] = r;
      this.smokeColorArr[i3 + 1] = g;
      this.smokeColorArr[i3 + 2] = b;
      this.smokeSeedArr[i] = s.seed;
    }
    this.smokeGeo.instanceCount = smokeCount;
    if (smokeCount > 0) {
      uploadRange(this.smokePosAttr, smokeCount);
      uploadRange(this.smokeSizeAlphaAttr, smokeCount);
      uploadRange(this.smokeColorAttr, smokeCount);
      uploadRange(this.smokeSeedAttr, smokeCount);
    }

    // 2. Flash & shockwave instances
    const flashCount = this.flashes.length;
    for (let i = 0; i < flashCount; i++) {
      const f = this.flashes[i];
      const t = f.ageMs / f.lifeMs;
      const inv = 1 - t;
      const alpha = f.peakAlpha * inv * inv;
      const i3 = i * 3;
      const i2 = i * 2;
      this.flashPosArr[i3] = f.x;
      this.flashPosArr[i3 + 1] = f.y;
      this.flashPosArr[i3 + 2] = f.z;
      this.flashSizeAlphaArr[i2] = f.size;
      this.flashSizeAlphaArr[i2 + 1] = alpha;
      const boost = f.mode === 1 ? 2.4 : f.mode === 2 ? 2.6 : 1.65;
      this.flashColorArr[i3] = f.color[0] * boost;
      this.flashColorArr[i3 + 1] = f.color[1] * boost;
      this.flashColorArr[i3 + 2] = f.color[2] * boost;
      this.flashModeArr[i] = f.mode;
    }
    this.flashGeo.instanceCount = flashCount;
    if (flashCount > 0) {
      uploadRange(this.flashPosAttr, flashCount);
      uploadRange(this.flashSizeAlphaAttr, flashCount);
      uploadRange(this.flashColorAttr, flashCount);
      uploadRange(this.flashModeAttr, flashCount);
    }

    // 3. Spark + Rocket instances
    const sc = this.sparkCount;
    for (let i = 0; i < sc; i++) {
      const progress = this.ageMs[i] / this.lifeMs[i];
      const inv = 1 - progress;
      const k = this.kind[i];
      // Fast algebraic fade replacing Math.pow(progress, 1.38/1.8)
      let alpha = k === KIND_CLAUDE ? inv * (0.35 + 0.65 * inv * inv) : inv * (0.45 + 0.55 * inv);

      const amp = this.twinkleAmp[i];
      if (amp > 0) {
        const endBoost = progress > 0.72 ? 1.35 : 1.0;
        const aAmp = Math.min(0.84, amp * endBoost);
        const tw = 1 - aAmp + aAmp * (0.5 + 0.5 * Math.sin(this.ageMs[i] * 0.038 + this.twinklePhase[i]));
        alpha *= tw;
      }

      const whMs = this.whiteHotMs[i];
      const br = this.baseR[i];
      const bg = this.baseG[i];
      const bb = this.baseB[i];
      let cr: number;
      let cg: number;
      let cb: number;
      let hdr: number;
      let coreHot: number;

      if (this.ageMs[i] < whMs) {
        const m = this.ageMs[i] / Math.max(1, whMs);
        cr = WHITE_HOT[0] + (br - WHITE_HOT[0]) * m * 0.6;
        cg = WHITE_HOT[1] + (bg - WHITE_HOT[1]) * m * 0.6;
        cb = WHITE_HOT[2] + (bb - WHITE_HOT[2]) * m * 0.6;
        hdr = 2.9 + (this.hdrBoost[i] - 2.9) * m * 0.5;
        coreHot = 1.0;
      } else if (progress > 0.75) {
        const m = (progress - 0.75) * 4;
        cr = br + (EMBER_COOL[0] - br) * m * 0.85;
        cg = bg + (EMBER_COOL[1] - bg) * m * 0.85;
        cb = bb + (EMBER_COOL[2] - bb) * m * 0.85;
        hdr = 0.9 + (this.hdrBoost[i] * 0.75 - 0.9) * (1 - m);
        coreHot = 0.35 * (1 - m);
      } else {
        cr = br;
        cg = bg;
        cb = bb;
        hdr = this.hdrBoost[i];
        coreHot = 0.85;
      }

      const i3 = i * 3;
      const i4 = i * 4;
      this.sparkHeadArr[i3] = this.px[i];
      this.sparkHeadArr[i3 + 1] = this.py[i];
      this.sparkHeadArr[i3 + 2] = this.pz[i];
      this.sparkTailArr[i3] = this.tx[i];
      this.sparkTailArr[i3 + 1] = this.ty[i];
      this.sparkTailArr[i3 + 2] = this.tz[i];
      this.sparkColorArr[i3] = cr * hdr;
      this.sparkColorArr[i3 + 1] = cg * hdr;
      this.sparkColorArr[i3 + 2] = cb * hdr;
      this.sparkParamsArr[i4] = this.size[i] * (1 - progress * 0.28);
      this.sparkParamsArr[i4 + 1] = Math.max(0, Math.min(1, alpha));
      this.sparkParamsArr[i4 + 2] = coreHot;
      this.sparkParamsArr[i4 + 3] = k === KIND_STARDUST || k === KIND_FLASH ? 0.95 : 0.28;
    }

    // Append active ascending rockets into the same draw call
    let totalInstances = sc;
    const maxCap = this.maxSparks + MAX_ROCKETS;
    for (let i = 0; i < this.rockets.length && totalInstances < maxCap; i++) {
      const r = this.rockets[i];
      const inHang = r.ageMs > r.durationMs;
      const hangAlpha = inHang ? Math.max(0.3, 1 - (r.ageMs - r.durationMs) / Math.max(1, r.hangMs)) : 1;

      const i3 = totalInstances * 3;
      const i4 = totalInstances * 4;
      this.sparkHeadArr[i3] = r.x;
      this.sparkHeadArr[i3 + 1] = r.y;
      this.sparkHeadArr[i3 + 2] = 0;
      this.sparkTailArr[i3] = r.prevX - (r.x - r.prevX) * 2.2;
      this.sparkTailArr[i3 + 1] = r.prevY - (r.y - r.prevY) * 2.2;
      this.sparkTailArr[i3 + 2] = 0;
      this.sparkColorArr[i3] = (WHITE_HOT[0] * 0.7 + r.tint[0] * 0.3) * 3.4;
      this.sparkColorArr[i3 + 1] = (WHITE_HOT[1] * 0.7 + r.tint[1] * 0.3) * 3.4;
      this.sparkColorArr[i3 + 2] = (WHITE_HOT[2] * 0.7 + r.tint[2] * 0.3) * 3.4;
      this.sparkParamsArr[i4] = 5.4 * this.tier.sizeBoost;
      this.sparkParamsArr[i4 + 1] = hangAlpha;
      this.sparkParamsArr[i4 + 2] = 1.0;
      this.sparkParamsArr[i4 + 3] = 0.25;
      totalInstances++;
    }

    this.sparkGeo.instanceCount = totalInstances;
    if (totalInstances > 0) {
      uploadRange(this.sparkHeadAttr, totalInstances);
      uploadRange(this.sparkTailAttr, totalInstances);
      uploadRange(this.sparkColorAttr, totalInstances);
      uploadRange(this.sparkParamsAttr, totalInstances);
    }

    this.composer.render();
  }

  private spawnBurst(wx: number, wy: number, type: BurstType, pan: number): void {
    const scale = clamp(Math.min(this.width, this.height) / 760, 0.72, 1.15);

    switch (type) {
      case 'chrysanthemum':
        this.spawnChrysanthemum(wx, wy, scale);
        break;
      case 'willow_crackle':
        this.spawnWillowCrackle(wx, wy, scale, pan);
        break;
      case 'claude_starburst':
        this.spawnClaudeStarburst(wx, wy, scale);
        break;
      case 'palm_glitter':
        this.spawnPalmGlitter(wx, wy, scale);
        break;
      case 'double_ring':
        this.spawnDoubleRing(wx, wy, scale);
        break;
      case 'crossette':
        this.spawnCrossette(wx, wy, scale, pan);
        break;
      case 'brocade_crown':
        this.spawnBrocadeCrown(wx, wy, scale);
        break;
      case 'digit_2':
      case 'digit_0':
      case 'digit_7':
        this.spawnDigitBurst(wx, wy, type);
        break;
    }
  }

  private spawnDigitBurst(wx: number, wy: number, digit: DigitBurstType): void {
    const { halfW, halfH } = getYear2027Layout(this.width, this.height)[0];
    const spacing = this.tier.name === 'low' ? 0.13 : 0.095;
    const points = getDigitGlyphPoints(digit, spacing);
    const d = 0.865;
    const invReach = (1 - d) / d;
    const palette: readonly RGB[] = [
      [1.0, 0.92, 0.58],
      [1.0, 0.80, 0.32],
      [1.0, 0.56, 0.28],
    ];
    const size = clamp(halfH * 0.062, 3.2, 4.8);

    this.spawnFlash(wx, wy, halfH * 3.1, palette[1], 0.34, 290, 0);
    this.spawnFlash(wx, wy, halfH * 2.2, palette[0], 0.32, 380, 1);
    this.spawnSmoke(wx, wy, 2, 26, palette[2], 0.12);

    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const vx = (pt.x * halfW + rand(-0.025, 0.025) * halfW) * invReach;
      // Three.js world space is +Y UP while DigitPoint y=-1 is top and y=+1 is bottom
      const vy = -(pt.y * halfH + rand(-0.025, 0.025) * halfH) * invReach;
      const vz = rand(-0.08, 0.08);
      const color = palette[i % palette.length];

      this.spawnSpark(
        wx,
        wy,
        0,
        vx,
        vy,
        vz,
        rand(2850, 3450),
        size,
        d,
        0.008,
        color,
        KIND_CLAUDE,
        0.30,
        0.28,
        130,
        2.85,
        1750,
        0.034,
      );
    }
  }

  private spawnChrysanthemum(wx: number, wy: number, scale: number): void {
    const shellCount = this.scaleCount(rand(200, 275));
    const primary = pick(CHRYSANTHEMUM_COLORS);
    let secondary = pick(CHRYSANTHEMUM_COLORS);
    if (secondary === primary) {
      secondary = CHRYSANTHEMUM_COLORS[(CHRYSANTHEMUM_COLORS.indexOf(primary) + 2) % CHRYSANTHEMUM_COLORS.length];
    }
    const hasPistil = Math.random() < 0.65;

    this.spawnFlash(wx, wy, rand(280, 410) * scale, primary, 0.34, 240, 0);
    this.spawnSmoke(wx, wy, 2, 30, primary, 0.14);

    for (let i = 0; i < shellCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const speed = rand(6.4, 8.2) * rand(0.92, 1.08) * scale;

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * speed,
        sinPhi * Math.sin(theta) * speed,
        cosPhi * speed,
        rand(1050, 1620),
        rand(2.8, 4.1),
        0.962,
        0.046,
        primary,
        KIND_STANDARD,
        0.18,
        0.28,
        85,
        rand(1.8, 2.5),
      );
    }

    if (hasPistil) {
      const pistilCount = this.scaleCount(72);
      for (let i = 0; i < pistilCount; i++) {
        const cosPhi = rand(-1, 1);
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const theta = rand(0, Math.PI * 2);
        const speed = rand(2.9, 4.1) * scale;

        this.spawnSpark(
          wx,
          wy,
          0,
          sinPhi * Math.cos(theta) * speed,
          sinPhi * Math.sin(theta) * speed,
          cosPhi * speed,
          rand(850, 1250),
          rand(2.5, 3.6),
          0.958,
          0.04,
          secondary,
          KIND_STANDARD,
          0.22,
          0.34,
          80,
          rand(1.9, 2.6),
        );
      }
    }

    const glitterCount = this.scaleCount(34);
    for (let i = 0; i < glitterCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const speed = rand(4.2, 8.8) * scale;

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * speed,
        sinPhi * Math.sin(theta) * speed,
        cosPhi * speed,
        rand(650, 1180),
        rand(1.8, 2.5),
        0.95,
        0.055,
        WHITE_HOT,
        KIND_FLASH,
        0.28,
        0.68,
        90,
        2.9,
      );
    }
  }

  private spawnWillowCrackle(wx: number, wy: number, scale: number, pan: number): void {
    const count = this.scaleCount(rand(170, 215));
    this.spawnFlash(wx, wy, rand(260, 380) * scale, WILLOW_COLORS[1], 0.3, 250, 0);
    this.spawnSmoke(wx, wy, 2, 28, WILLOW_COLORS[1], 0.15);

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
      const speed = rand(3.5, 7.6) * scale;
      const color = pick(WILLOW_COLORS);

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * speed,
        sinPhi * Math.sin(theta) * speed,
        cosPhi * speed,
        rand(1420, 2200),
        rand(2.6, 3.8),
        0.971,
        0.088,
        color,
        KIND_WILLOW,
        0.1,
        0.36,
        80,
        rand(1.75, 2.35),
      );
    }
  }

  private spawnClaudeStarburst(wx: number, wy: number, scale: number): void {
    const spokeCount = Math.random() < 0.5 ? 11 : 12;
    const steps = Math.max(10, Math.round(rand(18, 22) * (0.65 + 0.35 * this.getEffectiveDensity())));
    const baseRotation = Math.random() * Math.PI * 2;
    const maxVarianceRad = (1.8 * Math.PI) / 180;

    const targetRadius = rand(128, 166) * scale;
    const baseSpeed = targetRadius * (1 - 0.875);

    this.spawnFlash(wx, wy, rand(320, 440) * scale, CLAUDE_STARBURST_GRADIENT[3], 0.38, 270, 0);
    this.spawnFlash(wx, wy, targetRadius * 1.1, CLAUDE_STARBURST_GRADIENT[2], 0.42, 340, 1);
    this.spawnSmoke(wx, wy, 2, 26, CLAUDE_STARBURST_GRADIENT[3], 0.13);

    this.spawnSpark(
      wx,
      wy,
      0,
      0,
      0,
      0,
      1280,
      6.8,
      0.9,
      0.008,
      CLAUDE_STARBURST_GRADIENT[0],
      KIND_CLAUDE,
      0.4,
      0.16,
      90,
      3.4,
      420,
      0.065,
    );

    for (let s = 0; s < spokeCount; s++) {
      const spokeAngle =
        baseRotation + (s / spokeCount) * Math.PI * 2 + rand(-maxVarianceRad, maxVarianceRad);
      const spokeLen = rand(0.93, 1.07);
      const cos = Math.cos(spokeAngle);
      const sin = Math.sin(spokeAngle);

      for (let i = 1; i <= steps; i++) {
        const fraction = i / steps;
        const speed = baseSpeed * spokeLen * (0.26 + 0.74 * fraction);
        const gIdx = Math.min(
          CLAUDE_STARBURST_GRADIENT.length - 1,
          Math.floor(fraction * CLAUDE_STARBURST_GRADIENT.length),
        );
        const color = CLAUDE_STARBURST_GRADIENT[gIdx];
        const hdr = i <= 4 ? 2.9 : 2.1 - fraction * 0.35;

        this.spawnSpark(
          wx,
          wy,
          0,
          cos * speed,
          sin * speed,
          rand(-0.18, 0.18),
          rand(1320, 1820) + (1 - fraction) * 160,
          3.4 + (1 - fraction) * 1.4,
          0.875,
          0.008,
          color,
          KIND_CLAUDE,
          0.14,
          0.2,
          85,
          hdr,
          420,
          0.065,
        );
      }
    }
  }

  private spawnPalmGlitter(wx: number, wy: number, scale: number): void {
    // Kamuro / silver-gold Palm Tree shell:
    // 10–14 thick arcing golden-silver comet arms + shimmering titanium strobe crown
    const armCount = Math.floor(rand(10, 15));
    const baseRotation = Math.random() * Math.PI * 2;

    this.spawnFlash(wx, wy, rand(290, 410) * scale, PALM_COMET_COLORS[1], 0.36, 250, 0);
    this.spawnFlash(wx, wy, rand(180, 260) * scale, PALM_COMET_COLORS[2], 0.44, 340, 1);
    this.spawnSmoke(wx, wy, 2, 28, PALM_COMET_COLORS[1], 0.15);

    for (let a = 0; a < armCount; a++) {
      const ang = baseRotation + (a / armCount) * Math.PI * 2 + rand(-0.14, 0.14);
      const speed = rand(6.4, 8.8) * scale;
      const elevZ = rand(-0.42, 0.42) * speed;
      const col = a % 3 === 0 ? PALM_COMET_COLORS[2] : a % 2 === 0 ? PALM_COMET_COLORS[0] : PALM_COMET_COLORS[1];

      // Thick blazing main comet head for each palm frond
      this.spawnSpark(
        wx,
        wy,
        0,
        Math.cos(ang) * speed,
        Math.sin(ang) * speed + rand(0.6, 1.8),
        elevZ,
        rand(1350, 1950),
        rand(4.4, 5.6),
        0.964,
        0.095,
        col,
        KIND_PALM,
        0.08, // Long silky trailing golden-silver frond arc
        0.32,
        105,
        rand(2.4, 3.1),
      );

      // Paired inner trail spark riding just behind each arm for rich frond thickness
      this.spawnSpark(
        wx,
        wy,
        0,
        Math.cos(ang) * speed * 0.84,
        Math.sin(ang) * speed * 0.84 + rand(0.5, 1.4),
        elevZ * 0.84,
        rand(1100, 1650),
        rand(3.0, 4.0),
        0.958,
        0.09,
        PALM_COMET_COLORS[0],
        KIND_PALM,
        0.1,
        0.38,
        90,
        2.2,
      );
    }

    // Shimmering crown of 55–80 bright white-silver titanium strobe glitter micro-sparks
    const crownCount = this.scaleCount(rand(55, 81));
    for (let i = 0; i < crownCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const speed = rand(2.2, 6.2) * scale;

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * speed,
        sinPhi * Math.sin(theta) * speed,
        cosPhi * speed,
        rand(780, 1450),
        rand(1.9, 2.9),
        0.952,
        0.052,
        i % 4 === 0 ? PALM_COMET_COLORS[1] : PALM_COMET_COLORS[2],
        KIND_FLASH,
        0.3,
        0.78, // Crisp white-silver titanium strobe glitter
        95,
        rand(2.6, 3.4),
      );
    }
  }

  private spawnDoubleRing(wx: number, wy: number, scale: number): void {
    const [ringColor, coreColor] = pick(RING_PALETTES);
    const tiltX = rand(-0.85, 0.85);
    const tiltZ = rand(-0.55, 0.55);
    const cosX = Math.cos(tiltX);
    const sinX = Math.sin(tiltX);
    const cosZ = Math.cos(tiltZ);
    const sinZ = Math.sin(tiltZ);

    this.spawnFlash(wx, wy, rand(260, 360) * scale, ringColor, 0.36, 240, 0);
    this.spawnFlash(wx, wy, rand(150, 220) * scale, coreColor, 0.42, 310, 1);
    this.spawnSmoke(wx, wy, 2, 24, ringColor, 0.14);

    // Outer tilted Saturn ring
    const ringCount = this.scaleCount(rand(72, 97));
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2;
      const spd = rand(6.4, 7.1) * scale;
      const lx = Math.cos(ang) * spd;
      const ly = Math.sin(ang) * spd;
      // Rotate around X then Z
      const y1 = ly * cosX;
      const z1 = ly * sinX;
      const vx = lx * cosZ - y1 * sinZ;
      const vy = lx * sinZ + y1 * cosZ;
      const vz = z1;

      this.spawnSpark(
        wx,
        wy,
        0,
        vx,
        vy,
        vz,
        rand(1250, 1750),
        rand(3.0, 4.1),
        0.958,
        0.038,
        ringColor,
        KIND_STANDARD,
        0.16,
        0.34,
        105,
        2.75,
      );
    }

    // Inner contrasting spherical core
    const coreCount = this.scaleCount(rand(56, 77));
    for (let i = 0; i < coreCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const spd = rand(3.2, 4.2) * scale;

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * spd,
        sinPhi * Math.sin(theta) * spd,
        cosPhi * spd,
        rand(950, 1350),
        rand(2.4, 3.4),
        0.946,
        0.045,
        coreColor,
        KIND_FLASH,
        0.22,
        0.46,
        85,
        2.6,
      );
    }
  }

  private spawnCrossette(wx: number, wy: number, scale: number, pan: number): void {
    const color = pick(CROSSETTE_COLORS);
    const cometCount = Math.floor(rand(10, 13));
    const comets: Array<{ vx: number; vy: number; vz: number }> = [];

    this.spawnFlash(wx, wy, rand(220, 310) * scale, color, 0.32, 220, 0);
    this.spawnSmoke(wx, wy, 2, 24, color, 0.13);

    for (let i = 0; i < cometCount; i++) {
      const cosPhi = 1 - ((i + 0.5) / cometCount) * 2;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = i * 2.3999632 + rand(-0.18, 0.18);
      const spd = rand(6.2, 7.6) * scale;
      const vx = sinPhi * Math.cos(theta) * spd;
      const vy = sinPhi * Math.sin(theta) * spd;
      const vz = cosPhi * spd;
      comets.push({ vx, vy, vz });

      this.spawnSpark(
        wx,
        wy,
        0,
        vx,
        vy,
        vz,
        325,
        rand(4.0, 5.0),
        0.955,
        0.045,
        color,
        KIND_PALM,
        0.1,
        0.25,
        90,
        2.8,
      );
    }

    const splitTimer = window.setTimeout(() => {
      this.pendingTimers.delete(splitTimer);
      if (this.destroyed || this.contextLost) return;

      const sFactor = (1 - Math.pow(0.955, 18.6)) / (1 - 0.955);
      const drop = 5.6;

      for (const c of comets) {
        const sx = wx + c.vx * sFactor;
        const sy = wy + c.vy * sFactor - drop;
        const sz = c.vz * sFactor;
        const rot = rand(0, Math.PI * 2);
        const dirs = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

        this.spawnFlash(sx, sy, 68 * scale, color, 0.34, 150, 1);

        for (const dAng of dirs) {
          const ang = rot + dAng;
          const spd = rand(2.8, 3.4) * scale;
          this.spawnSpark(
            sx,
            sy,
            sz,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            rand(-0.7, 0.7) * scale,
            rand(780, 1150),
            rand(2.6, 3.6),
            0.948,
            0.055,
            color,
            KIND_FLASH,
            0.22,
            0.62,
            75,
            2.9,
          );
        }
      }

      soundEngine.playCrackleCluster(6, 0.16, pan);
      this.ensureLoop();
    }, 310);
    this.pendingTimers.add(splitTimer);
  }

  private spawnBrocadeCrown(wx: number, wy: number, scale: number): void {
    const canopyCount = this.scaleCount(rand(170, 211));
    this.spawnFlash(wx, wy, rand(300, 420) * scale, BROCADE_COLORS[1], 0.38, 280, 0);
    this.spawnFlash(wx, wy, rand(180, 260) * scale, BROCADE_COLORS[0], 0.44, 360, 1);
    this.spawnSmoke(wx, wy, 3, 30, BROCADE_COLORS[2], 0.15);

    for (let i = 0; i < canopyCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const spd = rand(4.2, 7.8) * scale;
      const color = i % 5 === 0 ? BROCADE_COLORS[0] : i % 3 === 0 ? BROCADE_COLORS[2] : BROCADE_COLORS[1];

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * spd,
        sinPhi * Math.sin(theta) * spd + rand(0.2, 0.9),
        cosPhi * spd,
        rand(1750, 2450),
        rand(2.6, 3.9),
        0.968,
        0.068,
        color,
        KIND_PALM,
        0.09,
        0.42,
        105,
        rand(2.4, 3.0),
      );
    }

    const coreCount = this.scaleCount(rand(30, 41));
    for (let i = 0; i < coreCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const spd = rand(1.6, 3.8) * scale;

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * spd,
        sinPhi * Math.sin(theta) * spd,
        cosPhi * spd,
        rand(1050, 1650),
        rand(2.0, 3.0),
        0.952,
        0.048,
        BROCADE_COLORS[0],
        KIND_FLASH,
        0.26,
        0.72,
        90,
        2.9,
      );
    }
  }

  public launchRocket(
    targetX: number,
    targetY: number,
    forcedType?: BurstType,
    options?: RocketLaunchOptions,
  ): void {
    if (this.destroyed || this.contextLost) return;

    if (this.rockets.length >= MAX_ROCKETS) {
      this.rockets.shift();
    }

    const clampedX = clamp(targetX, 24, Math.max(24, this.width - 24));
    const clampedY = clamp(targetY, 36, Math.max(36, this.height - 60));
    const startScreenX =
      options?.startX !== undefined
        ? clamp(options.startX, 16, Math.max(16, this.width - 16))
        : clamp(clampedX + rand(-34, 34), 20, Math.max(20, this.width - 20));
    const durationMs =
      options?.durationMs !== undefined ? clamp(options.durationMs, 220, 900) : 360;
    const boomIntensity = options?.boomIntensity ?? 0.85;
    const silentWhistle = options?.silentWhistle ?? false;
    const burstType = forcedType ?? pickWeightedBurstType();

    let tint: RGB = [1.0, 0.76, 0.22];
    if (burstType === 'claude_starburst') tint = CLAUDE_STARBURST_GRADIENT[2];
    else if (burstType === 'palm_glitter') tint = PALM_COMET_COLORS[1];
    else if (burstType === 'double_ring') tint = RING_PALETTES[0][0];
    else if (burstType === 'crossette') tint = pick(CROSSETTE_COLORS);
    else if (burstType === 'brocade_crown') tint = BROCADE_COLORS[1];
    else if (burstType === 'chrysanthemum') tint = pick(CHRYSANTHEMUM_COLORS);
    else if (burstType === 'digit_2' || burstType === 'digit_0' || burstType === 'digit_7') {
      tint = [1.0, 0.88, 0.45];
    }

    const startWX = this.screenToWorldX(startScreenX);
    const startWY = this.screenToWorldY(this.height + 10);
    const targetWX = this.screenToWorldX(clampedX);
    const targetWY = this.screenToWorldY(clampedY);

    const pan = this.getPan(startScreenX);
    this.spawnFlash(startWX, this.screenToWorldY(this.height - 6), rand(120, 175), [1.0, 0.68, 0.25], 0.42, 145, 2, -5);
    soundEngine.playMortarThump(pan);
    if (!silentWhistle) {
      soundEngine.playLaunchWhistle(0.35, pan);
    }

    this.rockets.push({
      startX: startWX,
      startY: startWY,
      targetX: targetWX,
      targetY: targetWY,
      x: startWX,
      y: startWY,
      prevX: startWX,
      prevY: startWY,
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
    if (this.destroyed || this.contextLost) return;

    const power = clamp(intensity, 0.3, 2.5);
    const count = Math.max(2, Math.round(rand(3, 5.5) * power));
    const wx = this.screenToWorldX(x);
    const wy = this.screenToWorldY(y);

    for (let i = 0; i < count; i++) {
      const angle = Math.PI * 0.5 + rand(-1.35, 1.35);
      const speed = rand(1.6, 5.4) * Math.sqrt(power);
      const hot = Math.random();
      const color: RGB =
        hot < 0.35
          ? [1.0, 0.96, 0.82]
          : hot < 0.72
            ? [1.0, 0.74, 0.18]
            : [1.0, 0.44, 0.08];

      this.spawnSpark(
        wx + rand(-2, 2),
        wy + rand(-2, 2),
        0,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed + rand(0.4, 1.5),
        rand(-0.3, 0.3),
        rand(180, 360),
        rand(2.0, 3.2),
        0.93,
        0.14,
        color,
        KIND_EMBER,
        0.22,
        0.3,
        60,
        2.8,
      );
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
    if (this.destroyed || this.contextLost) return;

    const scale = clamp(Math.min(this.width, this.height) / 760, 0.72, 1.2);
    const pan = this.getPan(originX);
    const wx = this.screenToWorldX(originX);
    const wy = this.screenToWorldY(originY);

    // Massive real pyrotechnic origin explosion (zero words!)
    this.spawnFlash(wx, wy, Math.max(this.width, this.height) * 0.88, [1.0, 0.56, 0.18], 0.5, 340, 0);
    this.spawnFlash(wx, wy, Math.max(this.width, this.height) * 0.95, [1.0, 0.65, 0.25], 0.6, 560, 1);
    this.spawnSmoke(wx, wy, 4, 52, [1.0, 0.48, 0.18], 0.19);

    // Golden-crimson 3D chrysanthemum core blast
    const coreCount = this.scaleCount(160);
    for (let i = 0; i < coreCount; i++) {
      const cosPhi = rand(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const theta = rand(0, Math.PI * 2);
      const speed = rand(5.2, 13.5) * scale;
      const isCrimson = i % 3 === 0;
      const col: RGB = isCrimson ? [0.98, 0.26, 0.22] : [1.0, 0.74, 0.18];

      this.spawnSpark(
        wx,
        wy,
        0,
        sinPhi * Math.cos(theta) * speed,
        sinPhi * Math.sin(theta) * speed,
        cosPhi * speed,
        rand(520, 1180),
        rand(3.0, 4.5),
        0.942,
        0.072,
        col,
        KIND_STANDARD,
        0.15,
        0.3,
        95,
        2.8,
      );
    }

    // Silver-gold palm fronds fanning outward from the blast
    this.spawnPalmGlitter(wx, wy, scale * 1.12);
    this.onBurstGetter()?.('palm_glitter');

    soundEngine.playBoom(1.35, pan);
    this.applyCameraImpulse(1.45);
    this.ensureLoop();

    // Schedule 3-wave choreographed barrage (~11.6s of launches, ~14-15s total show)
    this.cancelBarrage();
    const barrage = buildDetonationBarrage();
    for (const cue of barrage) {
      const timerId = window.setTimeout(() => {
        this.barrageTimers.delete(timerId);
        if (this.destroyed || this.contextLost) return;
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
        if (this.destroyed || this.contextLost) return;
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
    this.sparkCount = 0;
    this.ringCursor = 0;
    this.smokePuffs = [];
    this.flashes = [];
    this.camRecoilZ = 0;
    this.camRecoilVelZ = 0;
    this.camShakeX = 0;
    this.camShakeY = 0;
    this.camShakeEnergy = 0;
    this.camera.position.set(0, 0, this.baseCameraZ);
    this.camera.lookAt(0, 0, 0);
    this.sparkGeo.instanceCount = 0;
    this.smokeGeo.instanceCount = 0;
    this.flashGeo.instanceCount = 0;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.clearCanvas();
  }

  public destroy(): void {
    this.destroyed = true;
    const win = window as Window & {
      cancelIdleCallback?: (id: number) => void;
    };
    if (this.warmupIdleId !== null && typeof win.cancelIdleCallback === 'function') {
      win.cancelIdleCallback(this.warmupIdleId);
      this.warmupIdleId = null;
    }
    if (this.warmupTimeoutId !== null) {
      window.clearTimeout(this.warmupTimeoutId);
      this.warmupTimeoutId = null;
    }
    this.clear();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.webglCanvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.webglCanvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.smokeTex.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.flashGeo.dispose();
    this.flashMat.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
