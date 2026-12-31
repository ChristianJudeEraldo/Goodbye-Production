import { BlendFunction, Effect } from 'postprocessing';
import { Uniform } from 'three';

const WATER_REFLECTION_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uWaterHeight;
uniform float uStrength;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (uStrength <= 0.001 || uv.y > uWaterHeight) {
    outputColor = inputColor;
    return;
  }

  float d = (uWaterHeight - uv.y) / max(0.001, uWaterHeight);
  float refY = clamp(uWaterHeight + (uWaterHeight - uv.y) * 5.2, uWaterHeight + 0.002, 0.995);

  float wave1 = sin(uv.y * 165.0 - uTime * 4.2 + uv.x * 10.0);
  float wave2 = sin(uv.y * 310.0 + uTime * 2.8 - uv.x * 18.0);
  float rippleX = (wave1 * 0.007 + wave2 * 0.003) * (0.4 + d * 1.1);
  float dx = 0.0038 + d * 0.0042;
  float dy = 0.0045 + d * 0.0055;

  vec2 uvC  = vec2(clamp(uv.x + rippleX, 0.002, 0.998), refY);
  vec2 uvL1 = vec2(clamp(uv.x + rippleX - dx, 0.002, 0.998), clamp(refY + dy * 0.4, uWaterHeight + 0.002, 0.995));
  vec2 uvR1 = vec2(clamp(uv.x + rippleX + dx, 0.002, 0.998), clamp(refY - dy * 0.4, uWaterHeight + 0.002, 0.995));
  vec2 uvL2 = vec2(clamp(uv.x + rippleX - dx * 2.0, 0.002, 0.998), clamp(refY - dy, uWaterHeight + 0.002, 0.995));
  vec2 uvR2 = vec2(clamp(uv.x + rippleX + dx * 2.0, 0.002, 0.998), clamp(refY + dy, uWaterHeight + 0.002, 0.995));

  vec3 reflColor =
    texture2D(inputBuffer, uvC).rgb * 0.34 +
    texture2D(inputBuffer, uvL1).rgb * 0.21 +
    texture2D(inputBuffer, uvR1).rgb * 0.21 +
    texture2D(inputBuffer, uvL2).rgb * 0.12 +
    texture2D(inputBuffer, uvR2).rgb * 0.12;

  float sparkle = 0.76 + 0.24 * sin(uv.y * 230.0 - uTime * 5.2 + wave1 * 0.8);
  float fade = smoothstep(0.0, 0.14, d) * (1.0 - d * 0.42);

  vec3 added = reflColor * sparkle * fade * 0.72 * uStrength;
  outputColor = vec4(inputColor.rgb + added, inputColor.a);
}
`;

export class WaterReflectionEffect extends Effect {
  private uTime: Uniform<number>;
  private uWaterHeight: Uniform<number>;
  private uStrength: Uniform<number>;

  constructor() {
    const uTime = new Uniform(0);
    const uWaterHeight = new Uniform(0.075);
    const uStrength = new Uniform(0);

    super('WaterReflectionEffect', WATER_REFLECTION_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform<number>>([
        ['uTime', uTime],
        ['uWaterHeight', uWaterHeight],
        ['uStrength', uStrength],
      ]),
    });

    this.uTime = uTime;
    this.uWaterHeight = uWaterHeight;
    this.uStrength = uStrength;
  }

  public setTime(timeSec: number): void {
    this.uTime.value = timeSec;
  }

  public setWaterHeight(normalizedHeight: number): void {
    this.uWaterHeight.value = Math.max(0.05, Math.min(0.14, normalizedHeight));
  }

  public setStrength(strength: number): void {
    this.uStrength.value = Math.max(0, Math.min(1, strength));
  }

  public getStrength(): number {
    return this.uStrength.value;
  }
}

const ALPHA_COMPOSITE_FRAGMENT = /* glsl */ `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float peak = max(max(inputColor.r, inputColor.g), inputColor.b);
  float srgbPeak = pow(clamp(peak, 0.0, 1.0), 0.45454545);
  float a = clamp(max(inputColor.a, srgbPeak), 0.0, 1.0);
  outputColor = vec4(inputColor.rgb, a);
}
`;

export class AlphaCompositeEffect extends Effect {
  constructor() {
    super('AlphaCompositeEffect', ALPHA_COMPOSITE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
    });
  }
}
