var it=Object.defineProperty;var rt=(A,t,s)=>t in A?it(A,t,{enumerable:!0,configurable:!0,writable:!0,value:s}):A[t]=s;var r=(A,t,s)=>rt(A,typeof t!="symbol"?t+"":t,s);import{E as st,B as et,U,W as ht,S as ot,P as nt,a as lt,H as ct,R as mt,b as pt,T as dt,c as ut,d as ft,e as kt,I as X,f as b,D as P,g as Y,A as V,M as Z,h as At,C as vt,i as J}from"./three-vendor-b8QUvvtp.js";import{s as E,R as gt}from"./index-CmUT0rLF.js";const Mt=`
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
`;class wt extends st{constructor(){const s=new U(0),e=new U(.075),o=new U(0);super("WaterReflectionEffect",Mt,{blendFunction:et.NORMAL,uniforms:new Map([["uTime",s],["uWaterHeight",e],["uStrength",o]])});r(this,"uTime");r(this,"uWaterHeight");r(this,"uStrength");this.uTime=s,this.uWaterHeight=e,this.uStrength=o}setTime(s){this.uTime.value=s}setWaterHeight(s){this.uWaterHeight.value=Math.max(.05,Math.min(.14,s))}setStrength(s){this.uStrength.value=Math.max(0,Math.min(1,s))}getStrength(){return this.uStrength.value}}const St=`
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float peak = max(max(inputColor.r, inputColor.g), inputColor.b);
  float srgbPeak = pow(clamp(peak, 0.0, 1.0), 0.45454545);
  float a = clamp(max(inputColor.a, srgbPeak), 0.0, 1.0);
  outputColor = vec4(inputColor.rgb, a);
}
`;class Ct extends st{constructor(){super("AlphaCompositeEffect",St,{blendFunction:et.NORMAL})}}const G=26,W=28,O=40,_={high:{name:"high",dprCap:1.75,maxSparks:6500,burstDensity:1,sizeBoost:1,bloomScale:.5,bloomLevels:6},medium:{name:"medium",dprCap:1.35,maxSparks:4200,burstDensity:.78,sizeBoost:1.06,bloomScale:.4,bloomLevels:5},low:{name:"low",dprCap:1,maxSparks:2800,burstDensity:.62,sizeBoost:1.14,bloomScale:.35,bloomLevels:4}};function yt(A){var h;if(typeof window>"u"||typeof navigator>"u")return _.medium;const t=navigator,s=navigator.hardwareConcurrency||4,e=t.deviceMemory??4,o=Math.min(window.innerWidth,window.innerHeight)<=520||((h=window.matchMedia)==null?void 0:h.call(window,"(pointer: coarse)").matches)===!0;let n="";try{const p=A.getContext(),c=p.getExtension("WEBGL_debug_renderer_info");c&&(n=String(p.getParameter(c.UNMASKED_RENDERER_WEBGL)||"").toLowerCase())}catch{n=""}return n.includes("swiftshader")||n.includes("llvmpipe")||n.includes("mali-4")||n.includes("adreno 3")||n.includes("adreno 4")||n.includes("adreno 5")||n.includes("powervr")||n.includes("intel(r) hd")||n.includes("intel hd")||s<=4||e<=3?_.low:o||s<=6||e<=4?_.medium:_.high}function xt(){const t=document.createElement("canvas");t.width=128,t.height=128;const s=t.getContext("2d");if(s){s.clearRect(0,0,128,128);const o=128*.5;let n=1337;const i=()=>(n=n*16807%2147483647,(n-1)/2147483646);for(let h=0;h<18;h++){const p=i()*Math.PI*2,c=i()*128*.22,m=o+Math.cos(p)*c,l=o+Math.sin(p)*c,d=128*(.16+i()*.18),u=.12+i()*.14,k=s.createRadialGradient(m,l,d*.08,m,l,d);k.addColorStop(0,`rgba(255, 255, 255, ${u.toFixed(3)})`),k.addColorStop(.55,`rgba(255, 255, 255, ${(u*.45).toFixed(3)})`),k.addColorStop(1,"rgba(255, 255, 255, 0)"),s.beginPath(),s.arc(m,l,d,0,Math.PI*2),s.fillStyle=k,s.fill()}}const e=new vt(t);return e.wrapS=J,e.wrapT=J,e.needsUpdate=!0,e}const z=[1,.985,.955],N=[.92,.34,.045],I=[[.14,.85,.96],[.98,.38,.72],[.2,.88,.6],[1,.74,.14],[.68,.52,1]],K=[[1,.94,.54],[.98,.65,.08],[.88,.48,.04]],T=[[1,.973,.906],[.988,.827,.302],[.886,.91,.941]],R=[[1,.96,.92],[.965,.784,.659],[.91,.573,.424],[.851,.467,.341]],q=0,j=1,L=2,bt=3,H=4,Pt=5,tt=6,$=7,Tt=`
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
`,zt=`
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
`,Ft=`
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
`,Rt=`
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
`,It=`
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
`,Et=`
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
`;function a(A,t){return A+Math.random()*(t-A)}function y(A,t,s){return Math.max(t,Math.min(s,A))}function B(A){return A[Math.floor(Math.random()*A.length)]}function Gt(){const A=Math.random();return A<.35?"chrysanthemum":A<.6?"willow_crackle":A<.85?"claude_starburst":"palm_glitter"}function M(A,t){A.clearUpdateRanges(),t>0&&(A.addUpdateRange(0,t*A.itemSize),A.needsUpdate=!0)}class Dt{constructor(t,s){r(this,"webglCanvas");r(this,"renderer");r(this,"scene");r(this,"camera");r(this,"composer");r(this,"waterEffect");r(this,"smokeTex");r(this,"tier");r(this,"maxSparks");r(this,"dynamicDensity",1);r(this,"currentDprScale",1);r(this,"lastDprAdjustMs",0);r(this,"avgFrameMs",16.67);r(this,"slowFrameStreak",0);r(this,"reducedMotion",!1);r(this,"baseCameraZ",800);r(this,"camRecoilZ",0);r(this,"camRecoilVelZ",0);r(this,"camShakeX",0);r(this,"camShakeY",0);r(this,"camShakeEnergy",0);r(this,"warmupIdleId",null);r(this,"warmupTimeoutId",null);r(this,"warmedUp",!1);r(this,"sparkGeo");r(this,"sparkMat");r(this,"sparkHeadAttr");r(this,"sparkTailAttr");r(this,"sparkColorAttr");r(this,"sparkParamsAttr");r(this,"sparkHeadArr");r(this,"sparkTailArr");r(this,"sparkColorArr");r(this,"sparkParamsArr");r(this,"smokeGeo");r(this,"smokeMat");r(this,"smokePosAttr");r(this,"smokeSizeAlphaAttr");r(this,"smokeColorAttr");r(this,"smokeSeedAttr");r(this,"smokePosArr");r(this,"smokeSizeAlphaArr");r(this,"smokeColorArr");r(this,"smokeSeedArr");r(this,"flashGeo");r(this,"flashMat");r(this,"flashPosAttr");r(this,"flashSizeAlphaAttr");r(this,"flashColorAttr");r(this,"flashModeAttr");r(this,"flashPosArr");r(this,"flashSizeAlphaArr");r(this,"flashColorArr");r(this,"flashModeArr");r(this,"sparkCount",0);r(this,"ringCursor",0);r(this,"px");r(this,"py");r(this,"pz");r(this,"vx");r(this,"vy");r(this,"vz");r(this,"tx");r(this,"ty");r(this,"tz");r(this,"ageMs");r(this,"lifeMs");r(this,"size");r(this,"drag");r(this,"gravity");r(this,"targetGravity");r(this,"holdMs");r(this,"lagFactor");r(this,"baseR");r(this,"baseG");r(this,"baseB");r(this,"kind");r(this,"twinklePhase");r(this,"twinkleAmp");r(this,"whiteHotMs");r(this,"hasCrackled");r(this,"hdrBoost");r(this,"rockets",[]);r(this,"smokePuffs",[]);r(this,"flashes",[]);r(this,"pendingTimers",new Set);r(this,"width",1);r(this,"height",1);r(this,"waterStrength",0);r(this,"targetWaterStrength",0);r(this,"totalTimeSec",0);r(this,"rafId",null);r(this,"lastTime",0);r(this,"hasDirtyPixels",!1);r(this,"contextLost",!1);r(this,"destroyed",!1);r(this,"onBurstGetter");r(this,"handleVisibilityChange",()=>{this.lastTime=0});r(this,"handleContextLost",t=>{t.preventDefault(),this.contextLost=!0,this.rafId!==null&&(window.cancelAnimationFrame(this.rafId),this.rafId=null)});r(this,"handleContextRestored",()=>{this.contextLost=!1,this.smokeTex.needsUpdate=!0,this.resize(),this.hasActiveEntities()&&this.ensureLoop()});r(this,"tick",t=>{if(this.destroyed||this.contextLost){this.rafId=null;return}if(document.hidden){this.lastTime=t,this.rafId=window.requestAnimationFrame(this.tick);return}this.lastTime===0&&(this.lastTime=t);const s=Math.max(0,t-this.lastTime),e=Math.min(s/16.667,2.5),o=e*16.667;this.lastTime=t,this.totalTimeSec+=o*.001,this.hasActiveEntities()&&s>0&&s<200&&(this.avgFrameMs=this.avgFrameMs*.9+s*.1,this.avgFrameMs>28?(this.slowFrameStreak++,this.slowFrameStreak>12&&(this.dynamicDensity=Math.max(.62,this.dynamicDensity-.03)),this.avgFrameMs>32&&this.slowFrameStreak>18&&t-this.lastDprAdjustMs>=1500&&this.currentDprScale>.72&&(this.currentDprScale=this.currentDprScale>.9?.85:.72,this.lastDprAdjustMs=t,this.applyDpr())):this.avgFrameMs<18&&(this.slowFrameStreak=Math.max(0,this.slowFrameStreak-1),this.dynamicDensity=Math.min(1,this.dynamicDensity+.015),this.slowFrameStreak===0&&t-this.lastDprAdjustMs>=2500&&this.currentDprScale<1&&(this.currentDprScale=this.currentDprScale<.8?.85:1,this.lastDprAdjustMs=t,this.applyDpr())));const n=.016,i=Math.pow(.84,e);if(this.camRecoilVelZ+=-this.camRecoilZ*n*e,this.camRecoilVelZ*=i,this.camRecoilZ+=this.camRecoilVelZ*e,Math.abs(this.camRecoilZ)<.05&&Math.abs(this.camRecoilVelZ)<.008&&(this.camRecoilZ=0,this.camRecoilVelZ=0),this.camShakeEnergy>.01){const h=Math.pow(.86,e),p=this.camShakeEnergy*4.5;this.camShakeX=(Math.sin(this.totalTimeSec*47)*.65+Math.cos(this.totalTimeSec*73)*.35)*p,this.camShakeY=(Math.cos(this.totalTimeSec*53)*.65+Math.sin(this.totalTimeSec*67)*.35)*p,this.camShakeEnergy*=h}else this.camShakeX=0,this.camShakeY=0,this.camShakeEnergy=0;if(this.camera.position.set(this.camShakeX,this.camShakeY,this.baseCameraZ+this.camRecoilZ),this.camera.lookAt(this.camShakeX*.15,this.camShakeY*.15,0),this.waterStrength+=(this.targetWaterStrength-this.waterStrength)*Math.min(1,e*.14),this.waterEffect.setTime(this.totalTimeSec),this.waterEffect.setStrength(this.waterStrength),this.hasActiveEntities()&&(this.hasDirtyPixels=!0,this.updateRockets(o),this.updateSparks(e,o),this.updateSmoke(e,o),this.updateFlashes(o),this.uploadAndRenderWebGL()),!this.hasActiveEntities()){this.hasDirtyPixels&&this.clearCanvas(),this.rafId=null;return}this.rafId=window.requestAnimationFrame(this.tick)});var l;this.webglCanvas=t,this.onBurstGetter=s,this.renderer=new ht({canvas:t,antialias:!1,alpha:!0,premultipliedAlpha:!0,powerPreference:"high-performance",stencil:!1,depth:!1}),this.renderer.setClearColor(0,0),this.reducedMotion=typeof window<"u"&&((l=window.matchMedia)==null?void 0:l.call(window,"(prefers-reduced-motion: reduce)").matches)===!0,this.tier=yt(this.renderer),this.maxSparks=this.tier.maxSparks,this.px=new Float32Array(this.maxSparks),this.py=new Float32Array(this.maxSparks),this.pz=new Float32Array(this.maxSparks),this.vx=new Float32Array(this.maxSparks),this.vy=new Float32Array(this.maxSparks),this.vz=new Float32Array(this.maxSparks),this.tx=new Float32Array(this.maxSparks),this.ty=new Float32Array(this.maxSparks),this.tz=new Float32Array(this.maxSparks),this.ageMs=new Float32Array(this.maxSparks),this.lifeMs=new Float32Array(this.maxSparks),this.size=new Float32Array(this.maxSparks),this.drag=new Float32Array(this.maxSparks),this.gravity=new Float32Array(this.maxSparks),this.targetGravity=new Float32Array(this.maxSparks),this.holdMs=new Float32Array(this.maxSparks),this.lagFactor=new Float32Array(this.maxSparks),this.baseR=new Float32Array(this.maxSparks),this.baseG=new Float32Array(this.maxSparks),this.baseB=new Float32Array(this.maxSparks),this.kind=new Uint8Array(this.maxSparks),this.twinklePhase=new Float32Array(this.maxSparks),this.twinkleAmp=new Float32Array(this.maxSparks),this.whiteHotMs=new Float32Array(this.maxSparks),this.hasCrackled=new Uint8Array(this.maxSparks),this.hdrBoost=new Float32Array(this.maxSparks),this.scene=new ot,this.camera=new nt(50,1,1,4500),this.composer=new lt(this.renderer,{depthBuffer:!1,frameBufferType:ct,multisampling:0}),this.composer.addPass(new mt(this.scene,this.camera));const e=new pt({mipmapBlur:!0,luminanceThreshold:.16,luminanceSmoothing:.22,intensity:1.45,radius:.72,resolutionScale:this.tier.bloomScale,levels:this.tier.bloomLevels});this.waterEffect=new wt;const o=new dt({mode:ut.ACES_FILMIC}),n=new Ct;this.composer.addPass(new ft(this.camera,e,this.waterEffect,o,n));const i=new kt(1,1);this.smokeTex=xt(),this.smokeGeo=new X,this.smokeGeo.index=i.index,this.smokeGeo.setAttribute("position",i.getAttribute("position")),this.smokeGeo.setAttribute("uv",i.getAttribute("uv")),this.smokePosArr=new Float32Array(G*3),this.smokeSizeAlphaArr=new Float32Array(G*2),this.smokeColorArr=new Float32Array(G*3),this.smokeSeedArr=new Float32Array(G),this.smokePosAttr=new b(this.smokePosArr,3),this.smokeSizeAlphaAttr=new b(this.smokeSizeAlphaArr,2),this.smokeColorAttr=new b(this.smokeColorArr,3),this.smokeSeedAttr=new b(this.smokeSeedArr,1),this.smokePosAttr.setUsage(P),this.smokeSizeAlphaAttr.setUsage(P),this.smokeColorAttr.setUsage(P),this.smokeSeedAttr.setUsage(P),this.smokeGeo.setAttribute("aPos",this.smokePosAttr),this.smokeGeo.setAttribute("aSizeAlpha",this.smokeSizeAlphaAttr),this.smokeGeo.setAttribute("aColor",this.smokeColorAttr),this.smokeGeo.setAttribute("aSeed",this.smokeSeedAttr),this.smokeGeo.instanceCount=0,this.smokeMat=new Y({vertexShader:Ft,fragmentShader:Rt,uniforms:{uSmokeTex:{value:this.smokeTex}},transparent:!0,depthWrite:!1,depthTest:!1,blending:V});const h=new Z(this.smokeGeo,this.smokeMat);h.frustumCulled=!1,h.renderOrder=0,this.scene.add(h),this.flashGeo=new X,this.flashGeo.index=i.index,this.flashGeo.setAttribute("position",i.getAttribute("position")),this.flashGeo.setAttribute("uv",i.getAttribute("uv")),this.flashPosArr=new Float32Array(W*3),this.flashSizeAlphaArr=new Float32Array(W*2),this.flashColorArr=new Float32Array(W*3),this.flashModeArr=new Float32Array(W),this.flashPosAttr=new b(this.flashPosArr,3),this.flashSizeAlphaAttr=new b(this.flashSizeAlphaArr,2),this.flashColorAttr=new b(this.flashColorArr,3),this.flashModeAttr=new b(this.flashModeArr,1),this.flashPosAttr.setUsage(P),this.flashSizeAlphaAttr.setUsage(P),this.flashColorAttr.setUsage(P),this.flashModeAttr.setUsage(P),this.flashGeo.setAttribute("aPos",this.flashPosAttr),this.flashGeo.setAttribute("aSizeAlpha",this.flashSizeAlphaAttr),this.flashGeo.setAttribute("aColor",this.flashColorAttr),this.flashGeo.setAttribute("aMode",this.flashModeAttr),this.flashGeo.instanceCount=0,this.flashMat=new Y({vertexShader:It,fragmentShader:Et,transparent:!0,depthWrite:!1,depthTest:!1,blending:V});const p=new Z(this.flashGeo,this.flashMat);p.frustumCulled=!1,p.renderOrder=1,this.scene.add(p),this.sparkGeo=new X,this.sparkGeo.index=i.index,this.sparkGeo.setAttribute("position",i.getAttribute("position")),this.sparkGeo.setAttribute("uv",i.getAttribute("uv"));const c=this.maxSparks+O;this.sparkHeadArr=new Float32Array(c*3),this.sparkTailArr=new Float32Array(c*3),this.sparkColorArr=new Float32Array(c*3),this.sparkParamsArr=new Float32Array(c*4),this.sparkHeadAttr=new b(this.sparkHeadArr,3),this.sparkTailAttr=new b(this.sparkTailArr,3),this.sparkColorAttr=new b(this.sparkColorArr,3),this.sparkParamsAttr=new b(this.sparkParamsArr,4),this.sparkHeadAttr.setUsage(P),this.sparkTailAttr.setUsage(P),this.sparkColorAttr.setUsage(P),this.sparkParamsAttr.setUsage(P),this.sparkGeo.setAttribute("aHead",this.sparkHeadAttr),this.sparkGeo.setAttribute("aTail",this.sparkTailAttr),this.sparkGeo.setAttribute("aColor",this.sparkColorAttr),this.sparkGeo.setAttribute("aParams",this.sparkParamsAttr),this.sparkGeo.instanceCount=0,this.sparkMat=new Y({vertexShader:Tt,fragmentShader:zt,uniforms:{uCamZ:{value:this.baseCameraZ}},transparent:!0,depthWrite:!1,depthTest:!1,blending:V});const m=new Z(this.sparkGeo,this.sparkMat);m.frustumCulled=!1,m.renderOrder=2,this.scene.add(m),i.dispose(),this.resize(),document.addEventListener("visibilitychange",this.handleVisibilityChange),this.webglCanvas.addEventListener("webglcontextlost",this.handleContextLost,!1),this.webglCanvas.addEventListener("webglcontextrestored",this.handleContextRestored,!1),this.scheduleWarmup()}getEffectiveDensity(){return this.tier.burstDensity*this.dynamicDensity}scaleCount(t){return Math.max(8,Math.round(t*this.getEffectiveDensity()))}scheduleWarmup(){const t=()=>{this.warmupIdleId=null,this.warmupTimeoutId=null,this.warmup()},s=window;typeof s.requestIdleCallback=="function"?this.warmupIdleId=s.requestIdleCallback(t,{timeout:600}):this.warmupTimeoutId=window.setTimeout(t,120)}warmup(){this.warmedUp||this.destroyed||this.contextLost||this.hasActiveEntities()||(this.warmedUp=!0,this.smokePosArr[0]=0,this.smokePosArr[1]=0,this.smokePosArr[2]=0,this.smokeSizeAlphaArr[0]=1,this.smokeSizeAlphaArr[1]=0,this.smokeColorArr[0]=0,this.smokeColorArr[1]=0,this.smokeColorArr[2]=0,this.smokeSeedArr[0]=0,this.smokeGeo.instanceCount=1,M(this.smokePosAttr,1),M(this.smokeSizeAlphaAttr,1),M(this.smokeColorAttr,1),M(this.smokeSeedAttr,1),this.flashPosArr[0]=0,this.flashPosArr[1]=0,this.flashPosArr[2]=0,this.flashSizeAlphaArr[0]=1,this.flashSizeAlphaArr[1]=0,this.flashColorArr[0]=0,this.flashColorArr[1]=0,this.flashColorArr[2]=0,this.flashModeArr[0]=0,this.flashGeo.instanceCount=1,M(this.flashPosAttr,1),M(this.flashSizeAlphaAttr,1),M(this.flashColorAttr,1),M(this.flashModeAttr,1),this.sparkHeadArr[0]=0,this.sparkHeadArr[1]=0,this.sparkHeadArr[2]=0,this.sparkTailArr[0]=0,this.sparkTailArr[1]=1,this.sparkTailArr[2]=0,this.sparkColorArr[0]=0,this.sparkColorArr[1]=0,this.sparkColorArr[2]=0,this.sparkParamsArr[0]=1,this.sparkParamsArr[1]=0,this.sparkParamsArr[2]=0,this.sparkParamsArr[3]=0,this.sparkGeo.instanceCount=1,M(this.sparkHeadAttr,1),M(this.sparkTailAttr,1),M(this.sparkColorAttr,1),M(this.sparkParamsAttr,1),this.composer.render(),this.smokeGeo.instanceCount=0,this.flashGeo.instanceCount=0,this.sparkGeo.instanceCount=0,this.clearCanvas())}applyCameraImpulse(t){const s=this.reducedMotion?.2:1,e=y(t,.2,2)*s;this.camRecoilVelZ-=e*.82,this.camShakeEnergy=Math.min(1.6,Math.max(this.camShakeEnergy,e*.9))}applyDpr(){const t=Math.min(window.devicePixelRatio||1,this.tier.dprCap);this.renderer.setPixelRatio(Math.max(.75,t*this.currentDprScale)),this.renderer.setSize(this.width,this.height,!1),this.composer.setSize(this.width,this.height)}screenToWorldX(t){return t-this.width*.5}screenToWorldY(t){return this.height*.5-t}getPan(t){return y(t/Math.max(1,this.width)*2-1,-.85,.85)}setWaterReflection(t){this.targetWaterStrength=t?1:0,this.hasActiveEntities()||(this.waterStrength=this.targetWaterStrength,this.waterEffect.setStrength(this.waterStrength))}resize(){const t=Math.max(1,window.innerWidth),s=Math.max(1,window.innerHeight);this.width=t,this.height=s,this.baseCameraZ=s*.5/Math.tan(At.degToRad(25)),this.camera.aspect=t/s,this.camera.position.set(this.camShakeX,this.camShakeY,this.baseCameraZ+this.camRecoilZ),this.camera.lookAt(this.camShakeX*.15,this.camShakeY*.15,0),this.camera.updateProjectionMatrix(),this.sparkMat.uniforms.uCamZ&&(this.sparkMat.uniforms.uCamZ.value=this.baseCameraZ),this.applyDpr();const e=t>=640?56:48;this.waterEffect.setWaterHeight(e/s),this.hasActiveEntities()||this.clearCanvas()}clearCanvas(){this.contextLost||(this.renderer.setRenderTarget(null),this.renderer.clear()),this.hasDirtyPixels=!1}hasActiveEntities(){return this.rockets.length>0||this.sparkCount>0||this.smokePuffs.length>0||this.flashes.length>0||Math.abs(this.camRecoilZ)>.08||Math.abs(this.camRecoilVelZ)>.01||this.camShakeEnergy>.01}ensureLoop(){this.destroyed||this.contextLost||this.rafId!==null||(this.lastTime=0,this.rafId=window.requestAnimationFrame(this.tick))}spawnSpark(t,s,e,o,n,i,h,p,c,m,l,d,u,k,v,g,w=0,S=m){let f;this.sparkCount<this.maxSparks?f=this.sparkCount++:(f=this.ringCursor,this.ringCursor=(this.ringCursor+1)%this.maxSparks),this.px[f]=t,this.py[f]=s,this.pz[f]=e,this.vx[f]=o,this.vy[f]=n,this.vz[f]=i,this.tx[f]=t,this.ty[f]=s,this.tz[f]=e,this.ageMs[f]=0,this.lifeMs[f]=h,this.size[f]=p*this.tier.sizeBoost,this.drag[f]=c,this.gravity[f]=m,this.targetGravity[f]=S,this.holdMs[f]=w,this.lagFactor[f]=u,this.baseR[f]=l[0],this.baseG[f]=l[1],this.baseB[f]=l[2],this.kind[f]=d,this.twinklePhase[f]=Math.random()*Math.PI*2,this.twinkleAmp[f]=k,this.whiteHotMs[f]=v,this.hasCrackled[f]=d===j?0:1,this.hdrBoost[f]=g}removeSparkSwap(t){const s=--this.sparkCount;t!==s&&(this.px[t]=this.px[s],this.py[t]=this.py[s],this.pz[t]=this.pz[s],this.vx[t]=this.vx[s],this.vy[t]=this.vy[s],this.vz[t]=this.vz[s],this.tx[t]=this.tx[s],this.ty[t]=this.ty[s],this.tz[t]=this.tz[s],this.ageMs[t]=this.ageMs[s],this.lifeMs[t]=this.lifeMs[s],this.size[t]=this.size[s],this.drag[t]=this.drag[s],this.gravity[t]=this.gravity[s],this.targetGravity[t]=this.targetGravity[s],this.holdMs[t]=this.holdMs[s],this.lagFactor[t]=this.lagFactor[s],this.baseR[t]=this.baseR[s],this.baseG[t]=this.baseG[s],this.baseB[t]=this.baseB[s],this.kind[t]=this.kind[s],this.twinklePhase[t]=this.twinklePhase[s],this.twinkleAmp[t]=this.twinkleAmp[s],this.whiteHotMs[t]=this.whiteHotMs[s],this.hasCrackled[t]=this.hasCrackled[s],this.hdrBoost[t]=this.hdrBoost[s])}spawnSmoke(t,s,e,o,n,i=.14){for(let h=0;h<e;h++)this.smokePuffs.push({x:t+a(-o,o),y:s+a(-o*.7,o*.7),z:a(-40,20),vx:a(-.18,.18),vy:a(.14,.42),maxSize:a(180,300),ageMs:0,lifeMs:a(1800,3e3),baseAlpha:i*a(.75,1.2),color:n,seed:Math.random()*Math.PI*2});for(;this.smokePuffs.length>G;)this.smokePuffs.shift()}spawnFlash(t,s,e,o,n,i,h,p=-10){this.flashes.push({x:t,y:s,z:p,size:h===1?16:e*.65,maxSize:e,ageMs:0,lifeMs:i,peakAlpha:n,color:o,mode:h}),this.flashes.length>W&&this.flashes.shift()}updateRockets(t){var e;const s=[];for(let o=this.rockets.length-1;o>=0;o--){const n=this.rockets[o];n.prevX=n.x,n.prevY=n.y,n.ageMs+=t;const i=Math.min(1,n.ageMs/n.durationMs),h=1-Math.pow(1-i,2.35),p=Math.sin(i*Math.PI*2*n.wobbleFreq+n.wobblePhase)*n.wobbleAmp*Math.sin(i*Math.PI);if(n.x=n.startX+(n.targetX-n.startX)*i+p,n.y=n.startY+(n.targetY-n.startY)*h,i<1)for(n.tailAccum+=t;n.tailAccum>=16;){n.tailAccum-=16;const c=Math.random()<.72?[1,.72,.2]:n.tint;this.spawnSpark(n.x+a(-2,2),n.y+a(-3,1),a(-10,10),a(-.55,.55),a(-2.2,-.9),a(-.4,.4),a(170,320),a(2,3.2),.93,.055,c,Pt,.22,.28,40,2.1)}n.ageMs>=n.durationMs+n.hangMs&&(s.push(n),this.rockets.splice(o,1))}for(const o of s){const n=o.targetX+this.width*.5,i=this.getPan(n);this.spawnBurst(o.targetX,o.targetY,o.burstType,i),o.boomIntensity>=1.05&&this.applyCameraImpulse(o.boomIntensity*.55),E.playBoom(o.boomIntensity,i,o.burstType),(e=this.onBurstGetter())==null||e(o.burstType)}}updateSparks(t,s){let e=0;const o=this.sparkCount,n=t<=1.25;for(;e<this.sparkCount;){if(e>=o&&this.ageMs[e]===0){e++;continue}const i=this.ageMs[e]+s;if(i>=this.lifeMs[e]){this.removeSparkSwap(e);continue}this.ageMs[e]=i;const h=this.kind[e];let p=this.gravity[e],c=this.drag[e];if(h===L)if(i<this.holdMs[e])p=.008;else{const u=y((i-this.holdMs[e])/260,0,1);p=.008+(this.targetGravity[e]-.008)*u,c=.97}const m=this.lagFactor[e],l=n?m*t:1-Math.pow(1-m,t);this.tx[e]+=(this.px[e]-this.tx[e])*l,this.ty[e]+=(this.py[e]-this.ty[e])*l,this.tz[e]+=(this.pz[e]-this.tz[e])*l;const d=n?1-(1-c)*t:Math.pow(c,t);if(this.vx[e]*=d,this.vy[e]=this.vy[e]*d-p*t,this.vz[e]*=d,this.px[e]+=this.vx[e]*t,this.py[e]+=this.vy[e]*t,this.pz[e]+=this.vz[e]*t,h===j&&this.hasCrackled[e]===0&&i/this.lifeMs[e]>.6&&Math.random()<.065*t){this.hasCrackled[e]=1;const u=Math.random()<.55?2:3;for(let k=0;k<u;k++){const v=Math.random()*Math.PI*2,g=a(-.6,.6),w=a(1.9,4.4);this.spawnSpark(this.px[e],this.py[e],this.pz[e],Math.cos(v)*w,Math.sin(v)*w,g*w,a(130,240),a(2.4,3.6),.89,.04,[1,.96,.78],H,.32,.7,75,3.6)}}h===L&&i>110&&i<780&&this.sparkCount<this.maxSparks-200&&Math.random()<.024*t&&this.spawnSpark(this.px[e]+a(-2,2),this.py[e]+a(-2,2),this.pz[e]+a(-3,3),a(-.35,.35),a(-.55,-.05),a(-.2,.2),a(240,420),a(1.5,2.3),.94,.025,[.98,.82,.68],tt,.35,.55,45,2.2),h===$&&i>140&&this.sparkCount<this.maxSparks-180&&Math.random()<.032*t&&this.spawnSpark(this.px[e]+a(-2,2),this.py[e]+a(-2,2),this.pz[e]+a(-2,2),a(-.6,.6),a(-.8,.2),a(-.4,.4),a(280,520),a(1.6,2.4),.935,.045,T[2],H,.34,.78,65,2.9),e++}}updateSmoke(t,s){for(let e=this.smokePuffs.length-1;e>=0;e--){const o=this.smokePuffs[e];if(o.ageMs+=s,o.ageMs>=o.lifeMs){this.smokePuffs.splice(e,1);continue}o.x+=o.vx*t,o.y+=o.vy*t}}updateFlashes(t){for(let s=this.flashes.length-1;s>=0;s--){const e=this.flashes[s];if(e.ageMs+=t,e.ageMs>=e.lifeMs){this.flashes.splice(s,1);continue}const o=e.ageMs/e.lifeMs;e.mode===1?e.size=e.maxSize*(1-Math.pow(1-o,3)):e.size=e.maxSize*(.72+.36*o)}}uploadAndRenderWebGL(){const t=this.smokePuffs.length;for(let i=0;i<t;i++){const h=this.smokePuffs[i],p=h.ageMs/h.lifeMs,c=Math.sin(y(p,0,1)*Math.PI),m=h.maxSize*(.34+.66*(1-(1-p)*(1-p)));let l=h.color[0]*.35+.22,d=h.color[1]*.35+.24,u=h.color[2]*.35+.3,k=0;for(let w=0;w<this.flashes.length;w++){const S=this.flashes[w];if(S.mode!==0)continue;const f=Math.hypot(h.x-S.x,h.y-S.y);if(f<460){const F=1-S.ageMs/S.lifeMs,C=(1-f/460)*F*.72;l+=(S.color[0]-l)*C,d+=(S.color[1]-d)*C,u+=(S.color[2]-u)*C,k=Math.max(k,C*.14)}}const v=i*3,g=i*2;this.smokePosArr[v]=h.x,this.smokePosArr[v+1]=h.y,this.smokePosArr[v+2]=h.z,this.smokeSizeAlphaArr[g]=m,this.smokeSizeAlphaArr[g+1]=Math.min(.28,h.baseAlpha*c+k),this.smokeColorArr[v]=l,this.smokeColorArr[v+1]=d,this.smokeColorArr[v+2]=u,this.smokeSeedArr[i]=h.seed}this.smokeGeo.instanceCount=t,t>0&&(M(this.smokePosAttr,t),M(this.smokeSizeAlphaAttr,t),M(this.smokeColorAttr,t),M(this.smokeSeedAttr,t));const s=this.flashes.length;for(let i=0;i<s;i++){const h=this.flashes[i],c=1-h.ageMs/h.lifeMs,m=h.peakAlpha*c*c,l=i*3,d=i*2;this.flashPosArr[l]=h.x,this.flashPosArr[l+1]=h.y,this.flashPosArr[l+2]=h.z,this.flashSizeAlphaArr[d]=h.size,this.flashSizeAlphaArr[d+1]=m;const u=h.mode===1?2.4:h.mode===2?2.6:1.65;this.flashColorArr[l]=h.color[0]*u,this.flashColorArr[l+1]=h.color[1]*u,this.flashColorArr[l+2]=h.color[2]*u,this.flashModeArr[i]=h.mode}this.flashGeo.instanceCount=s,s>0&&(M(this.flashPosAttr,s),M(this.flashSizeAlphaAttr,s),M(this.flashColorAttr,s),M(this.flashModeAttr,s));const e=this.sparkCount;for(let i=0;i<e;i++){const h=this.ageMs[i]/this.lifeMs[i],p=1-h,c=this.kind[i];let m=c===L?p*(.35+.65*p*p):p*(.45+.55*p);const l=this.twinkleAmp[i];if(l>0){const x=h>.72?1.35:1,Q=Math.min(.84,l*x),at=1-Q+Q*(.5+.5*Math.sin(this.ageMs[i]*.038+this.twinklePhase[i]));m*=at}const d=this.whiteHotMs[i],u=this.baseR[i],k=this.baseG[i],v=this.baseB[i];let g,w,S,f,F;if(this.ageMs[i]<d){const x=this.ageMs[i]/Math.max(1,d);g=z[0]+(u-z[0])*x*.6,w=z[1]+(k-z[1])*x*.6,S=z[2]+(v-z[2])*x*.6,f=2.9+(this.hdrBoost[i]-2.9)*x*.5,F=1}else if(h>.75){const x=(h-.75)*4;g=u+(N[0]-u)*x*.85,w=k+(N[1]-k)*x*.85,S=v+(N[2]-v)*x*.85,f=.9+(this.hdrBoost[i]*.75-.9)*(1-x),F=.35*(1-x)}else g=u,w=k,S=v,f=this.hdrBoost[i],F=.85;const C=i*3,D=i*4;this.sparkHeadArr[C]=this.px[i],this.sparkHeadArr[C+1]=this.py[i],this.sparkHeadArr[C+2]=this.pz[i],this.sparkTailArr[C]=this.tx[i],this.sparkTailArr[C+1]=this.ty[i],this.sparkTailArr[C+2]=this.tz[i],this.sparkColorArr[C]=g*f,this.sparkColorArr[C+1]=w*f,this.sparkColorArr[C+2]=S*f,this.sparkParamsArr[D]=this.size[i]*(1-h*.28),this.sparkParamsArr[D+1]=Math.max(0,Math.min(1,m)),this.sparkParamsArr[D+2]=F,this.sparkParamsArr[D+3]=c===tt||c===H?.95:.28}let o=e;const n=this.maxSparks+O;for(let i=0;i<this.rockets.length&&o<n;i++){const h=this.rockets[i],c=h.ageMs>h.durationMs?Math.max(.3,1-(h.ageMs-h.durationMs)/Math.max(1,h.hangMs)):1,m=o*3,l=o*4;this.sparkHeadArr[m]=h.x,this.sparkHeadArr[m+1]=h.y,this.sparkHeadArr[m+2]=0,this.sparkTailArr[m]=h.prevX-(h.x-h.prevX)*2.2,this.sparkTailArr[m+1]=h.prevY-(h.y-h.prevY)*2.2,this.sparkTailArr[m+2]=0,this.sparkColorArr[m]=(z[0]*.7+h.tint[0]*.3)*3.4,this.sparkColorArr[m+1]=(z[1]*.7+h.tint[1]*.3)*3.4,this.sparkColorArr[m+2]=(z[2]*.7+h.tint[2]*.3)*3.4,this.sparkParamsArr[l]=5.4*this.tier.sizeBoost,this.sparkParamsArr[l+1]=c,this.sparkParamsArr[l+2]=1,this.sparkParamsArr[l+3]=.25,o++}this.sparkGeo.instanceCount=o,o>0&&(M(this.sparkHeadAttr,o),M(this.sparkTailAttr,o),M(this.sparkColorAttr,o),M(this.sparkParamsAttr,o)),this.composer.render()}spawnBurst(t,s,e,o){const n=y(Math.min(this.width,this.height)/760,.72,1.15);switch(e){case"chrysanthemum":this.spawnChrysanthemum(t,s,n);break;case"willow_crackle":this.spawnWillowCrackle(t,s,n,o);break;case"claude_starburst":this.spawnClaudeStarburst(t,s,n);break;case"palm_glitter":this.spawnPalmGlitter(t,s,n);break}}spawnChrysanthemum(t,s,e){const o=this.scaleCount(a(200,275)),n=B(I);let i=B(I);i===n&&(i=I[(I.indexOf(n)+2)%I.length]);const h=Math.random()<.65;this.spawnFlash(t,s,a(280,410)*e,n,.34,240,0),this.spawnSmoke(t,s,2,30,n,.14);for(let c=0;c<o;c++){const m=a(-1,1),l=Math.sqrt(Math.max(0,1-m*m)),d=a(0,Math.PI*2),u=a(6.4,8.2)*a(.92,1.08)*e;this.spawnSpark(t,s,0,l*Math.cos(d)*u,l*Math.sin(d)*u,m*u,a(1050,1620),a(2.8,4.1),.962,.046,n,q,.18,.28,85,a(1.8,2.5))}if(h){const c=this.scaleCount(72);for(let m=0;m<c;m++){const l=a(-1,1),d=Math.sqrt(Math.max(0,1-l*l)),u=a(0,Math.PI*2),k=a(2.9,4.1)*e;this.spawnSpark(t,s,0,d*Math.cos(u)*k,d*Math.sin(u)*k,l*k,a(850,1250),a(2.5,3.6),.958,.04,i,q,.22,.34,80,a(1.9,2.6))}}const p=this.scaleCount(34);for(let c=0;c<p;c++){const m=a(-1,1),l=Math.sqrt(Math.max(0,1-m*m)),d=a(0,Math.PI*2),u=a(4.2,8.8)*e;this.spawnSpark(t,s,0,l*Math.cos(d)*u,l*Math.sin(d)*u,m*u,a(650,1180),a(1.8,2.5),.95,.055,z,H,.28,.68,90,2.9)}}spawnWillowCrackle(t,s,e,o){const n=this.scaleCount(a(170,215));this.spawnFlash(t,s,a(260,380)*e,K[1],.3,250,0),this.spawnSmoke(t,s,2,28,K[1],.15);const i=window.setTimeout(()=>{this.pendingTimers.delete(i),!this.destroyed&&E.playCrackleCluster(24,.85,o)},440);this.pendingTimers.add(i);for(let h=0;h<n;h++){const p=a(-1,1),c=Math.sqrt(Math.max(0,1-p*p)),m=a(0,Math.PI*2),l=a(3.5,7.6)*e,d=B(K);this.spawnSpark(t,s,0,c*Math.cos(m)*l,c*Math.sin(m)*l,p*l,a(1420,2200),a(2.6,3.8),.971,.088,d,j,.1,.36,80,a(1.75,2.35))}}spawnClaudeStarburst(t,s,e){const o=Math.random()<.5?11:12,n=Math.max(10,Math.round(a(18,22)*(.65+.35*this.getEffectiveDensity()))),i=Math.random()*Math.PI*2,h=1.8*Math.PI/180,p=a(128,166)*e,c=p*(1-.875);this.spawnFlash(t,s,a(320,440)*e,R[3],.38,270,0),this.spawnFlash(t,s,p*1.1,R[2],.42,340,1),this.spawnSmoke(t,s,2,26,R[3],.13),this.spawnSpark(t,s,0,0,0,0,1280,6.8,.9,.008,R[0],L,.4,.16,90,3.4,420,.065);for(let m=0;m<o;m++){const l=i+m/o*Math.PI*2+a(-h,h),d=a(.93,1.07),u=Math.cos(l),k=Math.sin(l);for(let v=1;v<=n;v++){const g=v/n,w=c*d*(.26+.74*g),S=Math.min(R.length-1,Math.floor(g*R.length)),f=R[S],F=v<=4?2.9:2.1-g*.35;this.spawnSpark(t,s,0,u*w,k*w,a(-.18,.18),a(1320,1820)+(1-g)*160,3.4+(1-g)*1.4,.875,.008,f,L,.14,.2,85,F,420,.065)}}}spawnPalmGlitter(t,s,e){const o=Math.floor(a(10,15)),n=Math.random()*Math.PI*2;this.spawnFlash(t,s,a(290,410)*e,T[1],.36,250,0),this.spawnFlash(t,s,a(180,260)*e,T[2],.44,340,1),this.spawnSmoke(t,s,2,28,T[1],.15);for(let h=0;h<o;h++){const p=n+h/o*Math.PI*2+a(-.14,.14),c=a(6.4,8.8)*e,m=a(-.42,.42)*c,l=h%3===0?T[2]:h%2===0?T[0]:T[1];this.spawnSpark(t,s,0,Math.cos(p)*c,Math.sin(p)*c+a(.6,1.8),m,a(1350,1950),a(4.4,5.6),.964,.095,l,$,.08,.32,105,a(2.4,3.1)),this.spawnSpark(t,s,0,Math.cos(p)*c*.84,Math.sin(p)*c*.84+a(.5,1.4),m*.84,a(1100,1650),a(3,4),.958,.09,T[0],$,.1,.38,90,2.2)}const i=this.scaleCount(a(55,81));for(let h=0;h<i;h++){const p=a(-1,1),c=Math.sqrt(Math.max(0,1-p*p)),m=a(0,Math.PI*2),l=a(2.2,6.2)*e;this.spawnSpark(t,s,0,c*Math.cos(m)*l,c*Math.sin(m)*l,p*l,a(780,1450),a(1.9,2.9),.952,.052,h%4===0?T[1]:T[2],H,.3,.78,95,a(2.6,3.4))}}launchRocket(t,s,e,o){if(this.destroyed||this.contextLost)return;this.rockets.length>=O&&this.rockets.shift();const n=y(t,24,Math.max(24,this.width-24)),i=y(s,36,Math.max(36,this.height-60)),h=(o==null?void 0:o.startX)!==void 0?y(o.startX,16,Math.max(16,this.width-16)):y(n+a(-34,34),20,Math.max(20,this.width-20)),p=(o==null?void 0:o.durationMs)!==void 0?y(o.durationMs,220,900):360,c=(o==null?void 0:o.boomIntensity)??.85,m=(o==null?void 0:o.silentWhistle)??!1,l=e??Gt();let d=[1,.76,.22];l==="claude_starburst"?d=R[2]:l==="palm_glitter"?d=T[1]:l==="chrysanthemum"&&(d=B(I));const u=this.screenToWorldX(h),k=this.screenToWorldY(this.height+10),v=this.screenToWorldX(n),g=this.screenToWorldY(i),w=this.getPan(h);this.spawnFlash(u,this.screenToWorldY(this.height-6),a(120,175),[1,.68,.25],.42,145,2,-5),E.playMortarThump(w),m||E.playLaunchWhistle(.35,w),this.rockets.push({startX:u,startY:k,targetX:v,targetY:g,x:u,y:k,prevX:u,prevY:k,ageMs:0,durationMs:p,hangMs:gt,wobbleAmp:a(5,11),wobbleFreq:a(1.1,1.8),wobblePhase:a(0,Math.PI*2),burstType:l,tailAccum:0,tint:d,boomIntensity:c}),this.ensureLoop()}emitFuseSparks(t,s,e=1){if(this.destroyed||this.contextLost)return;const o=y(e,.3,2.5),n=Math.max(2,Math.round(a(3,5.5)*o)),i=this.screenToWorldX(t),h=this.screenToWorldY(s);for(let p=0;p<n;p++){const c=Math.PI*.5+a(-1.35,1.35),m=a(1.6,5.4)*Math.sqrt(o),l=Math.random(),d=l<.35?[1,.96,.82]:l<.72?[1,.74,.18]:[1,.44,.08];this.spawnSpark(i+a(-2,2),h+a(-2,2),0,Math.cos(c)*m,Math.sin(c)*m+a(.4,1.5),a(-.3,.3),a(180,360),a(2,3.2),.93,.14,d,bt,.22,.3,60,2.8)}this.ensureLoop()}triggerDetonation(t,s){var l;if(this.destroyed||this.contextLost)return;const e=y(Math.min(this.width,this.height)/760,.72,1.2),o=this.getPan(t),n=this.screenToWorldX(t),i=this.screenToWorldY(s);this.spawnFlash(n,i,Math.max(this.width,this.height)*.88,[1,.56,.18],.5,340,0),this.spawnFlash(n,i,Math.max(this.width,this.height)*.95,[1,.65,.25],.6,560,1),this.spawnSmoke(n,i,4,52,[1,.48,.18],.19);const h=this.scaleCount(160);for(let d=0;d<h;d++){const u=a(-1,1),k=Math.sqrt(Math.max(0,1-u*u)),v=a(0,Math.PI*2),g=a(5.2,13.5)*e,S=d%3===0?[.98,.26,.22]:[1,.74,.18];this.spawnSpark(n,i,0,k*Math.cos(v)*g,k*Math.sin(v)*g,u*g,a(520,1180),a(3,4.5),.942,.072,S,q,.15,.3,95,2.8)}this.spawnPalmGlitter(n,i,e*1.12),(l=this.onBurstGetter())==null||l("palm_glitter"),E.playBoom(1.35,o),this.applyCameraImpulse(1.45),this.ensureLoop();const p=7,c=["claude_starburst","claude_starburst","chrysanthemum","willow_crackle","chrysanthemum","willow_crackle","palm_glitter"];for(let d=c.length-1;d>0;d--){const u=Math.floor(Math.random()*(d+1)),k=c[d];c[d]=c[u],c[u]=k}const m=[.16,.29,.42,.54,.66,.77,.86];for(let d=0;d<p;d++){const u=200+d*310+a(-45,55),k=m[d*2%m.length],v=this.width*y(k+a(-.07,.07),.14,.86),g=this.height*a(.16,.42),w=c[d],S=window.setTimeout(()=>{this.pendingTimers.delete(S),!this.destroyed&&this.launchRocket(v,g,w)},Math.max(80,u));this.pendingTimers.add(S)}}clear(){for(const t of this.pendingTimers)window.clearTimeout(t);this.pendingTimers.clear(),this.rockets=[],this.sparkCount=0,this.ringCursor=0,this.smokePuffs=[],this.flashes=[],this.camRecoilZ=0,this.camRecoilVelZ=0,this.camShakeX=0,this.camShakeY=0,this.camShakeEnergy=0,this.camera.position.set(0,0,this.baseCameraZ),this.camera.lookAt(0,0,0),this.sparkGeo.instanceCount=0,this.smokeGeo.instanceCount=0,this.flashGeo.instanceCount=0,this.rafId!==null&&(window.cancelAnimationFrame(this.rafId),this.rafId=null),this.clearCanvas()}destroy(){this.destroyed=!0;const t=window;this.warmupIdleId!==null&&typeof t.cancelIdleCallback=="function"&&(t.cancelIdleCallback(this.warmupIdleId),this.warmupIdleId=null),this.warmupTimeoutId!==null&&(window.clearTimeout(this.warmupTimeoutId),this.warmupTimeoutId=null),this.clear(),document.removeEventListener("visibilitychange",this.handleVisibilityChange),this.webglCanvas.removeEventListener("webglcontextlost",this.handleContextLost),this.webglCanvas.removeEventListener("webglcontextrestored",this.handleContextRestored),this.smokeTex.dispose(),this.sparkGeo.dispose(),this.sparkMat.dispose(),this.smokeGeo.dispose(),this.smokeMat.dispose(),this.flashGeo.dispose(),this.flashMat.dispose(),this.composer.dispose(),this.renderer.dispose()}}export{Dt as ThreeFireworksEngine};
