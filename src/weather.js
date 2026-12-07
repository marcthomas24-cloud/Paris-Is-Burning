// Weather (art upgrade, slice 11): rain and wet streets.
//  - Wet ground: a patch on the street materials (road, setts, paving, the canal) that darkens
//    them, makes them glossy, lets water stand in puddles (from a noise in world space) and in
//    the joints, rings the puddles with ripples while it rains, and draws the street lamps and
//    fires into the wet surface as long streaks running towards the viewer.
//  - Rain: thin streaks falling through a box that follows the camera (GPU only: one instanced
//    quad per drop, moved in the vertex shader), lit by the nearest lamps and fires, and small
//    splashes on the ground around the camera.
//  - Everything else gets darker and a little glossier when wet (colour and roughness only).
// Nothing here touches the simulation or Math.random: the objects are made on the art stream,
// the splashes draw from their own generator and everything moves on the render clock.
import * as THREE from 'three';
import { mulberry } from './textures.js';

// presets: wet (0 dry .. 1 soaked), rain (0 .. 1: how hard it is falling)
export const WEATHER = {
  dry: { wet: 0, rain: 0 },
  wet: { wet: 0.85, rain: 0 },       // it has stopped raining: the streets are still wet
  drizzle: { wet: 0.9, rain: 0.4 },
  rain: { wet: 1, rain: 1 },
};

export const RN = 12; // lights reflected in the wet ground and lighting the rain: 8 lamps, 4 fires
export const WET = {
  uWet: { value: 0 }, uRain: { value: 0 }, uWetT: { value: 0 },
  uWetSky: { value: new THREE.Vector3(1, 1, 1) },
  uWetSun: { value: 1 }, // how much of the sun's shine a wet street keeps (night: the "sun" is a fill light, not a moon to mirror) // the sky light wet streets mirror (the street maps' environment is a fixed dusk sky)
  uRefl: { value: Array.from({ length: RN }, () => new THREE.Vector4()) },  // position, size of the image
  uReflC: { value: Array.from({ length: RN }, () => new THREE.Vector3()) }, // colour x intensity
};

// ------------------------------------------------------------------ the wet-ground patch
const WET_COMMON = /* glsl */ `
uniform float uWet, uRain, uWetT, uWetSun; uniform vec3 uWetSky;
uniform vec4 uRefl[${RN}]; uniform vec3 uReflC[${RN}];
varying vec3 vWetP;
float wH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wH(i), wH(i + vec2(1.0, 0.0)), f.x), mix(wH(i + vec2(0.0, 1.0)), wH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// rain on standing water: one drop per cell at a time, a ring running out from it (two layers
// of cells, offset); returns the slope of the surface (world x, z)
vec2 wRipples(vec2 p, float t) {
  vec2 g = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 q = p * 3.1 + fk * vec2(0.37, 0.71);
    vec2 c = floor(q), f = fract(q);
    float h = wH(c + fk * 7.13);
    float ph = fract(t * (0.85 + 0.3 * h) + h * 5.0);
    vec2 o = vec2(wH(c + 3.3 + fk), wH(c + 5.7 - fk)) * 0.5 + 0.25;
    vec2 d = f - o; float r = length(d);
    float x = r - ph * 0.42;
    float a = (1.0 - ph) * (1.0 - ph) * smoothstep(0.45, 0.3, r);
    g += d / (r + 1e-3) * sin(x * 70.0) * exp(-x * x * 900.0) * a;
  }
  return g;
}
`;

// three's light loop with the sun's shine on wet ground scaled by uWetSun (directional lights only)
const DIR_DAMPED = (() => {
  const src = THREE.ShaderChunk.lights_fragment_begin, at = src.indexOf('NUM_DIR_LIGHTS > 0');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const i = src.indexOf(call, at);
  if (at < 0 || i < 0) return src; // (another three.js: leave it as it is)
  return src.slice(0, i) + `{ vec3 wS0 = reflectedLight.directSpecular; ${call}
    reflectedLight.directSpecular = wS0 + (reflectedLight.directSpecular - wS0) * mix(1.0, uWetSun, max(wDamp, wPud)); }` + src.slice(i + call.length);
})();

// kind 'ground': puddles in the noise and the joints; 'water': all of it is water (the canal)
export function addWet(mat, kind = 'ground') {
  const water = kind === 'water';
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, { uWet: WET.uWet, uRain: WET.uRain, uWetT: WET.uWetT, uWetSky: WET.uWetSky, uWetSun: WET.uWetSun, uRefl: WET.uRefl, uReflC: WET.uReflC });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWetP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WET_COMMON)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wPud = 0.0, wDamp = 0.0;
        if (uWet > 0.0) {
          ${water ? 'wPud = uWet;' : `
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          float n = wN(vWetP.xz * 0.21) * 0.62 + wN(vWetP.xz * 0.83 + 17.0) * 0.38;
          float th = 0.74 - 0.16 * uWet;
          wPud = smoothstep(th, th + 0.035, n) * uWet;
          wPud = max(wPud, (1.0 - smoothstep(0.04, 0.16, lum)) * 0.55 * uWet); // the joints and cracks hold water
          wDamp = uWet;
          diffuseColor.rgb *= mix(1.0, 0.58, wDamp);                             // soaked stone and asphalt darken
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3 + 0.003, wPud); // standing water: a dark mirror`}
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.3), wDamp * 0.85);
        roughnessFactor = mix(roughnessFactor, 0.035, wPud);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uWet > 0.0) {
          vec3 wUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          normal = normalize(mix(normal, wUp, wPud * 0.92)); // water lies flat over the texture's relief
          if (uRain > 0.0) {
            vec2 g = wRipples(vWetP.xz, uWetT) * uRain * (wPud + 0.12 * wDamp);
            normal = normalize(normal + (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz * 0.55);
          }
        }`)
      .replace('#include <lights_fragment_begin>', water ? '#include <lights_fragment_begin>' : DIR_DAMPED)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        ${water ? '' : 'radiance *= mix(vec3(1.0), uWetSky, max(wDamp, wPud));'}`)
      .replace('#include <opaque_fragment>', `
        if (uWet > 0.0) {
          // the lamps and fires drawn into the wet surface: a reflection blurred far more along
          // the view (a long streak towards the viewer) than across it
          vec3 wV = normalize(cameraPosition - vWetP);
          vec3 wNw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 wR = reflect(-wV, wNw);
          vec2 wRh = normalize(wR.xz + 1e-4);
          float wSa = 0.0007 + 0.006 * roughnessFactor, wSe = 0.012 + 0.12 * roughnessFactor;
          float wK = (wPud + 0.4 * wDamp) * (0.45 + 0.55 * pow(1.0 - max(dot(wV, vec3(0.0, 1.0, 0.0)), 0.0), 2.0));
          vec3 wAdd = vec3(0.0);
          for (int i = 0; i < ${RN}; i++) {
            vec4 L = uRefl[i];
            if (L.w <= 0.0) continue;
            vec3 dl = L.xyz - vWetP; float dd = length(dl); dl /= dd;
            float az = 1.0 - dot(normalize(dl.xz + 1e-4), wRh);
            float el = dl.y - wR.y;
            float s = exp(-az / (wSa * L.w) - el * el / wSe) / (1.0 + dd * dd * 0.0015);
            wAdd += uReflC[i] * s;
          }
          outgoingLight += wAdd * wK;
        }
        #include <opaque_fragment>`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + '|wet:' + kind;
  mat.userData.wet = kind;
  return mat;
}

// ------------------------------------------------------------------ rain
const RAIN_VS = /* glsl */ `
attribute vec4 aDrop;
uniform vec3 uCam; uniform float uT, uLen, uPix, uK, uA; uniform vec3 uVel; uniform vec2 uBox;
uniform vec4 uRefl[${RN}]; uniform vec3 uReflC[${RN}]; uniform vec3 uAmb;
varying float vA; varying vec3 vC; varying vec2 vQ;
void main() {
  float sp = 0.82 + 0.36 * aDrop.w;
  vec3 p = vec3(aDrop.x * uBox.x, aDrop.y * uBox.y, aDrop.z * uBox.x) + uVel * sp * uT;
  vec3 o = vec3(uCam.x - uBox.x * 0.5, -0.4, uCam.z - uBox.x * 0.5);
  p = o + mod(p - o, vec3(uBox.x, uBox.y, uBox.x));
  float on = step(fract(aDrop.w * 13.7 + aDrop.x * 3.1), uK);   // lighter rain: fewer drops
  vec3 dir = normalize(uVel);
  vec3 a = (viewMatrix * vec4(p, 1.0)).xyz;
  vec3 b = (viewMatrix * vec4(p - dir * uLen * sp, 1.0)).xyz;
  float dist = max(-a.z, 0.05);
  // about a pixel wide; a drop thinner than that covers less of it
  float w = max(0.0035, dist * uPix);
  vec3 side = normalize(cross(b - a, a));
  vec3 v = mix(a, b, position.y) + side * w * position.x;
  float hd = length(p.xz - uCam.xz);
  float fade = smoothstep(0.35, 1.4, dist) * (1.0 - smoothstep(uBox.x * 0.28, uBox.x * 0.48, hd));
  vA = uA * on * fade * min(1.0, 0.0035 / w * 1.6);
  // lit by the ambient light and the nearest lamps and fires
  vec3 c = uAmb;
  for (int i = 0; i < ${RN}; i++) {
    vec4 L = uRefl[i];
    if (L.w <= 0.0) continue;
    vec3 d = L.xyz - p;
    c += uReflC[i] * 0.9 / (1.0 + dot(d, d) * 0.12);
  }
  vC = c; vQ = position.xy;
  gl_Position = projectionMatrix * vec4(v, 1.0);
}`;
const RAIN_FS = /* glsl */ `
varying float vA; varying vec3 vC; varying vec2 vQ;
void main() {
  float a = vA * (1.0 - vQ.x * vQ.x) * mix(1.0, 0.25, vQ.y);
  if (a < 0.002) discard;
  gl_FragColor = vec4(vC, a);
  #include <colorspace_fragment>
}`;

// splashes: a ring spreading on the ground and a few droplets thrown up (a camera-facing card)
const SPLASH_VS = /* glsl */ `
attribute vec4 aSp; attribute vec2 aSp2; attribute float aPart;
uniform float uT; uniform vec3 uCam; uniform vec3 uCol; uniform float uA;
uniform vec4 uRefl[${RN}]; uniform vec3 uReflC[${RN}];
varying vec2 vQ; varying float vAge, vPart, vSeed, vA; varying vec3 vC;
void main() {
  float age = (uT - aSp.w) / 0.38;
  vAge = age; vPart = aPart; vSeed = aSp2.y; vQ = position.xy;
  float s = aSp2.x;
  vec3 p = aSp.xyz;
  vec3 v;
  if (aPart < 0.5) v = p + vec3(position.x, 0.0, position.y) * s;            // flat on the ground
  else {
    vec3 f = normalize(vec3(uCam.x - p.x, 0.0, uCam.z - p.z));
    vec3 r = vec3(f.z, 0.0, -f.x);
    v = p + r * position.x * s * 0.8 + vec3(0.0, (position.y * 0.5 + 0.5) * s * 0.9, 0.0); // standing, facing the camera
  }
  float dist = length(v - uCam);
  vA = uA * (1.0 - smoothstep(10.0, 17.0, dist)) * step(0.0, age) * step(age, 1.0);
  vec3 c = uCol;
  for (int i = 0; i < ${RN}; i++) {
    vec4 L = uRefl[i];
    if (L.w <= 0.0) continue;
    vec3 d = L.xyz - p;
    c += uReflC[i] * 0.9 / (1.0 + dot(d, d) * 0.12);
  }
  vC = c;
  gl_Position = projectionMatrix * viewMatrix * vec4(v, 1.0);
}`;
const SPLASH_FS = /* glsl */ `
varying vec2 vQ; varying float vAge, vPart, vSeed, vA; varying vec3 vC;
void main() {
  if (vA <= 0.0) discard;
  float a = 0.0, t = clamp(vAge, 0.0, 1.0);
  if (vPart < 0.5) {
    float r = length(vQ), R = 0.15 + 0.8 * sqrt(t);
    a = smoothstep(0.08, 0.0, abs(r - R)) * (1.0 - t) * (1.0 - t) * 0.4;
  } else {
    // five droplets on short arcs out of the impact
    for (int k = 0; k < 5; k++) {
      float fk = float(k), h = fract(sin(vSeed * 91.7 + fk * 13.1) * 4375.5);
      float ang = (fk / 4.0 - 0.5) * 1.8 + (h - 0.5) * 0.4;
      vec2 c = vec2(sin(ang) * t * 0.9, -1.0 + (2.6 * t - 2.4 * t * t) * (0.8 + 0.4 * h) * 1.6);
      a += smoothstep(0.11, 0.03, length(vQ - c));
    }
    a *= (1.0 - t * t) * 0.9;
  }
  a *= vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vC, a);
  #include <colorspace_fragment>
}`;

export class Weather {
  constructor(game) {
    this.game = game;
    this.U = WET; // (developer tools)
    this.wet = 0; this.rain = 0;   // what is showing (eases towards the target)
    this.want = WEATHER.dry;
    this.t = 0;
    this.rng = mulberry(11011);
    const touch = game.input && game.input.touch;
    const N = touch ? 4500 : 10000;

    // rain streaks
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const r = mulberry(5303), drops = new Float32Array(N * 4);
    for (let i = 0; i < drops.length; i++) drops[i] = r();
    g.setAttribute('aDrop', new THREE.InstancedBufferAttribute(drops, 4));
    g.instanceCount = N;
    this.u = {
      uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uLen: { value: 0.48 }, uPix: { value: 0.001 },
      uK: { value: 0 }, uA: { value: 0.5 }, uVel: { value: new THREE.Vector3(0.9, -9.5, -0.5) }, uBox: { value: new THREE.Vector2(34, 15) },
      uRefl: WET.uRefl, uReflC: WET.uReflC, uAmb: { value: new THREE.Color(0.4, 0.42, 0.45) },
    };
    this.rainMat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.rainMesh = new THREE.Mesh(g, this.rainMat);
    this.rainMesh.frustumCulled = false; this.rainMesh.renderOrder = 6; this.rainMesh.visible = false; this.rainMesh.name = 'rain';
    game.scene.add(this.rainMesh);

    // splashes: a pool written round-robin
    const S = this.S = touch ? 160 : 360;
    const sg = new THREE.InstancedBufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    sg.setAttribute('aPart', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
    sg.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
    this.sp = new THREE.InstancedBufferAttribute(new Float32Array(S * 4).fill(-1e4), 4); this.sp.setUsage(THREE.DynamicDrawUsage);
    this.sp2 = new THREE.InstancedBufferAttribute(new Float32Array(S * 2), 2); this.sp2.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('aSp', this.sp); sg.setAttribute('aSp2', this.sp2);
    sg.instanceCount = S;
    this.su = { uT: this.u.uT, uCam: this.u.uCam, uCol: { value: new THREE.Color(0.5, 0.52, 0.55) }, uA: { value: 0 }, uRefl: WET.uRefl, uReflC: WET.uReflC };
    this.splashMat = new THREE.ShaderMaterial({ uniforms: this.su, vertexShader: SPLASH_VS, fragmentShader: SPLASH_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    this.splashMesh = new THREE.Mesh(sg, this.splashMat);
    this.splashMesh.frustumCulled = false; this.splashMesh.renderOrder = 5; this.splashMesh.visible = false; this.splashMesh.name = 'splashes';
    game.scene.add(this.splashMesh);
    this.spI = 0; this.spAcc = 0;

    this._dry = new Map(); // materials' dry colour and roughness
    this._v = new THREE.Vector3(); this._f = new THREE.Vector3();
    this._lamps = [];
  }

  // the weather to ease into (instant: switch now, as a level loads)
  set(name, instant = true) {
    this.want = WEATHER[name] || WEATHER.dry;
    this.name = WEATHER[name] ? name : 'dry';
    if (instant) { this.wet = this.want.wet; this.rain = this.want.rain; }
    this._applyMaterials();
  }

  // everything that isn't a wet street material: darker and glossier when wet. Colour and
  // roughness only, from the values each material had when first seen dry.
  _applyMaterials() {
    const k = this.wet, mats = this.game.world.materials;
    const each = (m) => {
      if (!m || !m.isMeshStandardMaterial || m.userData.wet || m.userData.vburn || m.transparent) return;
      let d = this._dry.get(m);
      if (!d) {
        if (m.roughness < 0.5 || m.metalness > 0.5 || (m.emissiveIntensity > 0 && m.emissive.getHex() !== 0)) return;
        d = { c: m.color.clone(), r: m.roughness }; this._dry.set(m, d);
      }
      m.color.copy(d.c).multiplyScalar(1 - 0.2 * k);
      m.roughness = d.r * (1 - 0.32 * k);
    };
    for (const v of Object.values(mats)) Array.isArray(v) ? v.forEach(each) : each(v);
    // the painted pools of lamp light on the ground: a wet street throws the light on, away from
    // the eye, so they are dimmer (not the police flashers, whose opacity is animated)
    for (const m of [mats.dpool && mats.dpool[0], mats.dpool && mats.dpool[1], mats.qPool && mats.qPool[0]]) {
      if (!m) continue;
      if (!this._dry.has(m)) this._dry.set(m, { o: m.opacity });
      m.opacity = this._dry.get(m).o * (1 - 0.5 * k);
    }
  }

  // lighting preset in the rain: overcast (less sun), thicker fog, a greyer sky; wet
  // streets reflect more of it
  modifyLighting(L) {
    const r = this.rain, w = this.wet;
    if (!r && !w) return L;
    const grey = (hex, k, dim = 1) => {
      const c = new THREE.Color(hex), l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      return c.lerp(new THREE.Color(l * 0.95, l, l * 1.08), k).multiplyScalar(dim).getHex();
    };
    const greyA = (a, k, dim = 1) => { const l = a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11; return [l * 0.95, l, l * 1.08].map((g, i) => (a[i] + (g - a[i]) * k) * dim); };
    const s = L.sky;
    return {
      ...L,
      sunI: L.sunI * (1 - 0.5 * r), hemiI: L.hemiI * (1 - 0.06 * r),
      baseFog: L.baseFog * (1 + 0.55 * r),
      fogA: grey(L.fogA, 0.45 * r, 1 - 0.08 * r), fogB: grey(L.fogB, 0.45 * r, 1 - 0.08 * r),
      sky: { ...s, horizon: greyA(s.horizon, 0.45 * r, 1 - 0.1 * r), low: greyA(s.low, 0.45 * r, 1 - 0.1 * r), top: greyA(s.top, 0.4 * r), haze: greyA(s.haze, 0.45 * r), glowK: s.glowK * (1 - 0.6 * r) },
      puddleEnv: L.puddleEnv * (1 + 0.3 * w),
    };
  }

  // the lamps that show: the ones nearest the middle of the view, in districts that are shown
  _nearLamps(focus, n) {
    const out = this._lamps; out.length = 0;
    for (const set of this.game.world.lampSets || []) {
      let o = set.parent, vis = true;
      while (o) { if (!o.visible) { vis = false; break; } o = o.parent; }
      if (!vis) continue;
      for (const p of set.spots) { const d = (p[0] - focus.x) ** 2 + (p[2] - focus.z) ** 2; if (d < 70 * 70) out.push([d, p]); }
    }
    out.sort((a, b) => a[0] - b[0]);
    return out.slice(0, n);
  }

  update(dt, camera) {
    const g = this.game, W = this.want;
    // ease towards the target (a few seconds), so a change of setting doesn't snap
    const e = Math.min(1, dt * 0.6);
    this.wet += (W.wet - this.wet) * e; this.rain += (W.rain - this.rain) * e;
    if (Math.abs(W.wet - this.wet) < 0.002) this.wet = W.wet;
    if (Math.abs(W.rain - this.rain) < 0.002) this.rain = W.rain;
    // (the lighting preset follows the rain while it eases: main.applyLighting asks modifyLighting)
    if (this._shownWet !== this.wet || this._shownRain !== this.rain) {
      this._shownWet = this.wet; this._shownRain = this.rain;
      this._applyMaterials();
      if (g.lightingBase) g.applyLighting(g.lightingBase);
    }
    this.t += dt;
    WET.uWet.value = this.wet; WET.uRain.value = this.rain; WET.uWetT.value = this.t;
    const on = this.rain > 0.01, wetOn = this.wet > 0.01;
    this.rainMesh.visible = on; this.splashMesh.visible = on;
    if (!on && !wetOn) return;

    const cam = camera.position, f = camera.getWorldDirection(this._f);
    const focus = this._v.copy(cam).addScaledVector(f.setY(0).normalize(), 14);
    // the lights in the wet: lamps (sodium, the level's lamp strength) and the fire lights
    const L = g.lighting || {}, sky = L.sky;
    // the wet streets mirror this sky, not the fixed one in their maps (about 0.58 grey at the horizon)
    const night = Math.min(1, Math.max(0, ((L.lamp ?? 0.4) - 0.6) / 2.6)); // lamps lit: night
    WET.uWetSun.value = 1 - 0.88 * night;
    // (at night what a wet street mirrors is mostly dark sky; the lamps and fires are added apart)
    if (sky) WET.uWetSky.value.set(...sky.horizon.map((c, i) => Math.min(1.3, (c * 0.6 + sky.low[i] * 0.4) / 0.58) * (1 - 0.6 * night)));
    const lampK = Math.min(1.6, 0.15 + (L.lamp ?? 1) * 0.32);
    // (phones and tablets: half as many lights in the wet, 4 lamps and 2 fires)
    const touch = g.input && g.input.touch, lamps = this._nearLamps(focus, touch ? 4 : 8);
    for (let i = 0; i < 8; i++) {
      const R = WET.uRefl.value[i], C = WET.uReflC.value[i], p = lamps[i] && lamps[i][1];
      if (!p) { R.w = 0; continue; }
      R.set(p[0], p[1], p[2], 1); C.set(1.0, 0.72, 0.4).multiplyScalar(lampK);
    }
    const fires = g.effects ? g.effects.fireLights : [];
    for (let i = 0; i < 4; i++) {
      const R = WET.uRefl.value[8 + i], C = WET.uReflC.value[8 + i], l = fires[i];
      if (!l || l.intensity <= 0 || (touch && i >= 2)) { R.w = 0; continue; }
      R.set(l.position.x, l.position.y, l.position.z, 1.6); C.set(l.color.r, l.color.g, l.color.b).multiplyScalar(Math.min(0.9, l.intensity * 0.04));
    }
    if (!on) return;

    // rain: drops on the render clock; the wind leans them
    const u = this.u, h = g.renderer.domElement.height || 1080;
    u.uT.value = this.t; u.uCam.value.copy(cam);
    u.uPix.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h * g.renderer.getPixelRatio();
    u.uK.value = Math.min(1, this.rain * 1.1);
    const wind = g.effects ? g.effects.wind : null;
    if (wind) u.uVel.value.set(wind.x * 1.3, -9.5, wind.z * 1.3);
    // their light: the sky's and the street's (ambient), brighter at dusk than at night
    // (drops catch light from all round them: brighter than the sky behind them)
    const amb = u.uAmb.value.set(L.hemiSky ?? 0x808080).multiplyScalar((L.hemiI ?? 1.5) * 0.9).addScalar(0.05);
    u.uA.value = 0.3 + 0.16 * this.rain;
    this.su.uCol.value.copy(amb).multiplyScalar(1.3);
    this.su.uA.value = 0.4 * Math.min(1, this.rain * 1.4);

    // splashes round the middle of the view, on whatever the street is there
    const w = g.world, rate = 900 * this.rain * (this.S / 360);
    this.spAcc += rate * dt;
    let n = Math.min(this.S, Math.floor(this.spAcc)); this.spAcc -= n;
    if (n > 0) {
      const sp = this.sp.array, sp2 = this.sp2.array, rnd = this.rng;
      const cx = cam.x + f.x * 6, cz = cam.z + f.z * 6;
      while (n--) {
        const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 13, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        const y = (w.surfaceAt && w.surfaceAt(x, z)) ?? w.groundHeight(x, z);
        const i = this.spI; this.spI = (this.spI + 1) % this.S;
        sp[i * 4] = x; sp[i * 4 + 1] = y + 0.01; sp[i * 4 + 2] = z; sp[i * 4 + 3] = this.t - rnd() * dt;
        sp2[i * 2] = 0.05 + rnd() * 0.05; sp2[i * 2 + 1] = rnd();
      }
      this.sp.needsUpdate = true; this.sp2.needsUpdate = true;
    }
  }
}
