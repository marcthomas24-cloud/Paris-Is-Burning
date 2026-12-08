// Billboard particle systems (instanced quads), fire lights, embers, debris,
// projectiles, explosions and firework mortars.
//
// The particles draw in a pass of their own after the scene (post.js), so they can read the
// scene's depth: smoke and flame fade out where they meet the street, a wall or a car instead
// of cutting a hard line through it. Flames are tongues eaten away by rising noise, hot at the
// core and breaking into wisps as they age; smoke puffs carry a baked relief, lit by the sun
// and from below by the fires, and dissolve as they spread; sparks stretch into streaks along
// their motion. post.js adds the heat shimmer above the nearest fires.
import * as THREE from 'three';
import { mulberry } from './textures.js';

// The objects this file adds (the noise texture, the particles' own scene) draw their uuids
// from a stream of their own, so seeded runs replay exactly as before.
const FXQ = mulberry(7351);
function fxQuietly(fn) {
  const r = Math.random;
  Math.random = FXQ;
  try { return fn(); } finally { Math.random = r; }
}

// Uniforms shared by both particle materials and the heat shimmer. post.js fills in the depth
// texture and the screen size each frame; main.js points sunW at the level's sun.
export const FXU = {
  tDepth: { value: null },
  uDepthP: { value: new THREE.Vector4(0.1, 1000, 0, 1) }, // near, far, soft edges on, unused
  uRes: { value: new THREE.Vector2(1, 1) },
  uNoise: { value: null },
  uSunV: { value: new THREE.Vector3(0, 1, 0) },           // sun direction in view space
  uLights: { value: Array.from({ length: 7 }, () => new THREE.Vector4()) }, // fire and flash lights: xyz, intensity
  uLightC: { value: Array.from({ length: 7 }, () => new THREE.Color()) },
  sunW: new THREE.Vector3(-30, 70, -38).normalize(),
};

// ---------------------------------------------------------------- textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// periodic value noise summed over octaves, values 0..1 on an N x N grid that tiles
function tileFbm(N, rnd, octaves = [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]]) {
  const out = new Float32Array(N * N);
  for (const [cells, amp] of octaves) {
    const g = new Float32Array(cells * cells).map(() => rnd());
    const s = N / cells;
    for (let y = 0; y < N; y++) {
      const fy = y / s, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < N; x++) {
        const fx = x / s, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const c0 = x0 % cells, c1 = (x0 + 1) % cells;
        const a = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx;
        const b = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx;
        out[y * N + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  return out;
}

// Tiling noise for the flames' turbulence, the smoke's churn and the heat shimmer: two
// independent fields in R and G.
function noiseTexture() {
  const N = 128, a = tileFbm(N, mulberry(31)), b = tileFbm(N, mulberry(57));
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { data[i * 4] = Math.min(255, a[i] * 255); data[i * 4 + 1] = Math.min(255, b[i] * 255); data[i * 4 + 2] = 128; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// 2x2 atlas of smoke puffs, 256 px a cell. Each puff is a union of spheres (billows on
// billows); R holds its density, G and B the slope of its relief for lighting.
function smokeAtlas() {
  const S = 512, H = 256;
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S), D = img.data;
  const rnd = mulberry(11);
  const detail = tileFbm(H, mulberry(13), [[8, 0.5], [16, 0.3], [32, 0.2]]);
  for (let k = 0; k < 4; k++) {
    const ox = (k % 2) * H, oy = Math.floor(k / 2) * H;
    const h = new Float32Array(H * H), soft = new Float32Array(H * H);
    const blobs = [[128, 132, 58]];
    for (let i = 0; i < 30; i++) {
      const a = rnd() * 6.28, r = Math.pow(rnd(), 0.6) * 62;
      blobs.push([128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.85, (16 + rnd() * 30) * (1 - r / 95)]);
    }
    for (const [bx, by, br] of blobs) {
      for (let y = Math.max(0, Math.floor(by - br)); y < Math.min(H, Math.ceil(by + br)); y++) {
        for (let x = Math.max(0, Math.floor(bx - br)); x < Math.min(H, Math.ceil(bx + br)); x++) {
          const q = 1 - ((x - bx) ** 2 + (y - by) ** 2) / (br * br);
          if (q > 0) { const v = br * Math.sqrt(q); if (v > h[y * H + x]) h[y * H + x] = v; soft[y * H + x] += br * q * q / 28; }
        }
      }
    }
    // small-scale lumps on the surface, and a soft rim so no puff shows its square
    for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) {
      const i = y * H + x, rr = Math.hypot(x - 128, y - 128);
      const dn = detail[((y + k * 61) % H) * H + ((x + k * 97) % H)];
      h[i] = h[i] * (1 - smooth(96, 124, rr)) + (h[i] > 0 ? dn * 9 : 0);
      soft[i] = Math.min(1, soft[i] * (0.7 + 0.6 * dn)) * (1 - smooth(90, 122, rr));
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) {
      const i = y * H + x;
      const hx = h[y * H + Math.min(H - 1, x + 1)] - h[y * H + Math.max(0, x - 1)];
      const hy = h[Math.min(H - 1, y + 1) * H + x] - h[Math.max(0, y - 1) * H + x];
      // texture v runs up the canvas, so the canvas's +y slope is the puff's downward one
      let nx = -hx * 0.5, ny = hy * 0.5, nz = 4;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l;
      const dens = soft[i]; // thick in the middle, thinning smoothly to nothing at the rim
      const o = ((oy + y) * S + ox + x) * 4;
      D[o] = dens * 255; D[o + 1] = (nx * 0.5 + 0.5) * 255; D[o + 2] = (ny * 0.5 + 0.5) * 255; D[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

// 2x2 atlas: three flame tongues and a round glow (sparks, flashes, distant fires).
// R is the flame's density, G its hot core.
function fireAtlas() {
  const S = 512, H = 256;
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S), D = img.data;
  const rnd = mulberry(5);
  const detail = tileFbm(H, mulberry(7), [[4, 0.5], [8, 0.3], [16, 0.2]]);
  for (let k = 0; k < 4; k++) {
    const ox = (k % 2) * H, oy = Math.floor(k / 2) * H;
    const ph = rnd() * 6.28, bend = 0.1 + rnd() * 0.1, fat = 0.42 + rnd() * 0.1;
    for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) {
      const u = (x - 128) / 128, v = 1 - y / H;
      let dens, core;
      if (k === 3) {
        const r = Math.hypot(u, v * 2 - 1);
        dens = Math.exp(-r * r * 6) * (1 - smooth(0.85, 1, r));
        core = Math.exp(-r * r * 28);
      } else {
        const s = Math.max(0, Math.min(1, (v - 0.04) / 0.92));
        const w = fat * 2 * Math.pow(s, 0.35) * Math.pow(1 - s, 0.7) + 1e-3;
        const uu = u - bend * s * s * Math.sin(s * 4 + ph);
        const n = detail[((y + k * 83) % H) * H + ((x + k * 41) % H)];
        const e = Math.abs(uu) / w;
        dens = Math.pow(Math.max(0, 1 - e * e), 0.6) * smooth(0, 0.1, s) * (0.8 + 0.3 * n);
        const e2 = Math.abs(uu) / (w * 0.55);
        core = Math.max(0, 1 - e2 * e2) * Math.pow(1 - s, 1.3) * smooth(0, 0.14, s);
      }
      const o = ((oy + y) * S + ox + x) * 4;
      D[o] = Math.min(1, dens) * 255; D[o + 1] = Math.min(1, core) * 255; D[o + 2] = 0; D[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- particles
const VERT = (fire) => `
  attribute vec3 iOff; attribute vec4 iCol; attribute vec3 iSz; attribute vec3 iVel; attribute vec4 iAux;
  varying vec2 vUv; varying vec2 vLp; varying vec4 vCol; varying float vFog; varying float vNear;
  varying vec4 vAux; varying float vZ; varying vec2 vRot; varying vec3 vGlow; varying float vF; varying float vSpark;
  uniform float fogDensity; uniform vec4 uLights[7]; uniform vec3 uLightC[7];
  void main(){
    float f = iSz.z; vF = f; vSpark = 0.0;
    // frame f is cell f of the 2x2 atlas, counted from its top left (the canvas is flipped: v runs up)
    vUv = uv * 0.5 + vec2(mod(f, 2.0), 1.0 - floor(f / 2.0)) * 0.5;
    vLp = uv; vCol = iCol; vAux = iAux;
    vec4 mv = modelViewMatrix * vec4(iOff, 1.0);
    float ang = iSz.y;
    ${fire ? 'if (f < 2.5) ang = sin(iSz.y) * 0.22; // flames stand upright, swaying a little' : ''}
    float c = cos(ang), s = sin(ang); vRot = vec2(c, s);
    vec2 p = vec2(position.x*c - position.y*s, position.x*s + position.y*c) * iSz.x;
    ${fire ? `
    // sparks and embers: streaks along their motion on screen (about 1/20 s of travel)
    if (f > 2.5 && iSz.x < 0.2) {
      vec2 sv = (modelViewMatrix * vec4(iVel, 0.0)).xy;
      float L = length(sv);
      float len = max(iSz.x, L * 0.05);
      vec2 dir = L > 1e-4 ? sv / L : vec2(0.0, 1.0);
      p = dir * position.y * len + vec2(dir.y, -dir.x) * position.x * iSz.x * 0.8; // (same winding as the quad)
      vSpark = 1.0;
    }` : ''}
    mv.xy += p;
    float d = -mv.z; vZ = d;
    vFog = 1.0 - exp(-fogDensity*fogDensity*d*d);
    // fade billboards that are about to fill the screen (overdraw + clipping)
    vNear = smoothstep(0.6, 2.5 + iSz.x * 0.25, d);
    vec3 gl = vec3(0.0);
    ${fire ? '' : `// light from the fires and blasts nearby, strongest close to them
    for (int i = 0; i < 7; i++) { vec3 dd = iOff - uLights[i].xyz; gl += uLightC[i] * (uLights[i].w / (1.0 + dot(dd, dd) * 0.3)); }`}
    vGlow = gl;
    gl_Position = projectionMatrix * mv;
    // nothing to draw (faded right out, or too close): off screen, so none of it is shaded
    if (iCol.a * vNear <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const FRAG_COMMON = `
  #include <packing>
  uniform sampler2D map; uniform sampler2D uNoise; uniform vec3 fogColor; uniform vec3 uTint;
  uniform sampler2D tDepth; uniform vec4 uDepthP; uniform vec2 uRes; uniform vec3 uSunV; uniform float uSoft;
  varying vec2 vUv; varying vec2 vLp; varying vec4 vCol; varying float vFog; varying float vNear;
  varying vec4 vAux; varying float vZ; varying vec2 vRot; varying vec3 vGlow; varying float vF; varying float vSpark;
  // soft edges: fade out where the billboard comes close to the scene behind it
  float softFade(){
    if (uDepthP.z < 0.5) return 1.0;
    float dz = texture2D(tDepth, gl_FragCoord.xy / uRes).x;
    float sz = -perspectiveDepthToViewZ(dz, uDepthP.x, uDepthP.y);
    return clamp((sz - vZ) / uSoft, 0.0, 1.0);
  }`;

const FRAG_FIRE = `${FRAG_COMMON}
  void main(){
    vec4 t = texture2D(map, vUv);
    float k = vAux.x, age = vAux.y, seed = vAux.z;
    float soft = softFade();
    vec3 rgb; float occ = 0.0;
    if (vF < 2.5) {
      // flame tongue: its shape eaten away by noise rising through it, more as it ages
      vec2 w = vLp + (texture2D(uNoise, vLp * 0.9 + vec2(seed * 5.1, -age * 0.6)).rg - 0.5) * 0.35; // warped, so it licks
      float n1 = texture2D(uNoise, w * vec2(2.6, 0.9) + vec2(seed * 7.13, -age * 1.3)).r;
      float n2 = texture2D(uNoise, w * vec2(5.2, 1.9) + vec2(seed * 3.71, -age * 2.6)).g;
      float turb = clamp((n1 * 0.62 + n2 * 0.38 - 0.5) * 2.4 + 0.5, 0.0, 1.0);
      // carved harder towards the top, so tongues split off and burn away as they rise
      float e = t.r - (1.0 - turb) * (0.3 + 0.95 * vLp.y) - k * 0.3 - abs(vLp.x - 0.5) * vLp.y * 0.9;
      float m = smoothstep(0.0, 0.2, e);
      // its own palette (linear light), dimming as the particle's colour cools: red rim,
      // orange body, yellow-white core
      float tmp = clamp(vCol.g / 0.72, 0.0, 1.0) * vCol.r;
      vec3 col = mix(vec3(0.6, 0.06, 0.0), vec3(1.0, 0.24, 0.015), smoothstep(0.02, 0.3, e)) * tmp;
      col = mix(col, vec3(1.0, 0.6, 0.18) * 1.5, smoothstep(0.3, 0.7, e) * t.g * (1.0 - k) * (1.0 - k));
      float a = vCol.a * vNear * soft;
      rgb = col * m * a;
      occ = m * a * 0.45; // dense flame hides part of what is behind it, so it reads as fire, not a glow
    } else {
      float a = vCol.a * t.r * vNear * soft;
      // embers flicker as they tumble
      if (vAux.w > 0.5) a *= 0.6 + 0.4 * sin(age * 21.0 + seed * 40.0);
      rgb = vSpark > 0.5 ? vCol.rgb * a * 1.8 + vec3(1.0, 0.8, 0.5) * t.g * a * 0.6 // a streak: hot core, bright enough to bloom
        : vCol.rgb * a * a * 1.6 + vec3(1.0, 0.9, 0.7) * t.g * a * 0.4;
    }
    rgb *= 1.0 - vFog * 0.7;
    if (max(rgb.r, max(rgb.g, rgb.b)) < 0.002) discard;
    gl_FragColor = vec4(rgb, occ); // premultiplied: glows and sparks (occ 0) simply add
  }`;

const FRAG_SMOKE = `${FRAG_COMMON}
  void main(){
    vec4 t = texture2D(map, vUv);
    float k = vAux.x, age = vAux.y, seed = vAux.z;
    // the puff churns slowly and thins from its edges inward as it spreads
    float n = texture2D(uNoise, vLp * 0.65 + vec2(seed * 5.3, seed * 2.1 - age * 0.035)).r * 0.6
            + texture2D(uNoise, vLp * 1.7 + vec2(seed * 3.1, -age * 0.07)).g * 0.4;
    float dens = t.r * (0.15 + 1.7 * n);
    // column puffs (vAux.w) hold together: a fuller, less eroded body
    float body = vAux.w;
    dens = mix(dens, t.r * (0.55 + 1.1 * n), body * 0.85);
    float er = k * mix(0.25, 0.16, body);
    float m = smoothstep(er, er + 0.45, dens);
    // relief lit by the sun (wrapped, smoke scatters) and by fire from below
    vec2 nxy = t.gb * 2.0 - 1.0;
    nxy = vec2(nxy.x * vRot.x - nxy.y * vRot.y, nxy.x * vRot.y + nxy.y * vRot.x);
    vec3 N = normalize(vec3(nxy * 1.6, 0.6));
    float diff = dot(N, uSunV) * 0.5 + 0.5;
    float lit = mix(0.58, 1.2, diff);
    float under = clamp(0.55 - N.y * 0.9, 0.0, 1.0);
    vec3 col = vCol.rgb * lit * uTint + vGlow * (0.25 + 0.75 * under) * (1.0 - k * 0.6);
    float a = vCol.a * m * min(1.0, t.r * 2.2) * vNear * softFade();
    col = mix(col, fogColor, vFog * 0.6);
    if (a < 0.003) discard;
    gl_FragColor = vec4(col, a);
  }`;

class ParticleSystem {
  constructor(scene, max, additive, tex) {
    this.max = max;
    this.additive = additive;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    this.off = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.sz = new Float32Array(max * 3); // size, rotation, frame
    this.vel = new Float32Array(max * 3);
    this.aux = new Float32Array(max * 4); // life fraction, age, seed, ember
    const A = (k, arr, n) => geo.setAttribute(k, new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    A('iOff', this.off, 3); A('iCol', this.col, 4); A('iSz', this.sz, 3); A('iVel', this.vel, 3); A('iAux', this.aux, 4);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) },
        uSoft: { value: additive ? 0.35 : 1.4 },
        tDepth: FXU.tDepth, uDepthP: FXU.uDepthP, uRes: FXU.uRes, uNoise: FXU.uNoise, uSunV: FXU.uSunV, uLights: FXU.uLights, uLightC: FXU.uLightC,
      },
      vertexShader: VERT(additive),
      fragmentShader: additive ? FRAG_FIRE : FRAG_SMOKE,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mat = mat;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    scene.add(this.mesh);
    this.p = [];
    // priority of new particles (0 distant / ambient, 1 normal, 2 never evicted for a lower one)
    this.pri = 1;
    this.evicted = 0; this.dropped = 0;
    this.serial = 0; // each particle's noise offset (not Math.random: seeded runs replay exactly)
  }
  spawn(o) {
    const pri = o.pri ?? this.pri;
    if (this.p.length >= this.max) this._evict(pri);
    const q = { age: 0, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.8, drag: 0.5, grow: 1, frame: o.frame ?? Math.floor(Math.random() * 3.99), ...o, pri, pos: o.pos.clone(), vel: o.vel ? o.vel.clone() : new THREE.Vector3() };
    q.seed = this.serial = (this.serial + 0.6180339887) % 1;
    if (this.p.length >= this.max) { this.dropped++; return q; } // everything left outranks it
    this.p.push(q);
    return q;
  }
  // full pool: make room by dropping the lowest priority first (oldest first within one),
  // never anything that outranks the newcomer
  _evict(pri) {
    let need = 1 + Math.floor(this.max * 0.02);
    for (let lv = 0; lv <= pri && need > 0; lv++) {
      let w = 0;
      for (let i = 0; i < this.p.length; i++) {
        const q = this.p[i];
        if (need > 0 && q.pri === lv) { need--; this.evicted++; continue; }
        this.p[w++] = q;
      }
      this.p.length = w;
    }
  }
  update(dt, wind, fog, glowFn) {
    this.mat.uniforms.fogColor.value.copy(fog.color);
    this.mat.uniforms.fogDensity.value = fog.density;
    let n = 0;
    let w = 0;
    for (let i = 0; i < this.p.length; i++) { const q = this.p[i]; q.age += dt; if (q.age < q.life) this.p[w++] = q; }
    this.p.length = w;
    const tc = new THREE.Color();
    for (const q of this.p) {
      const k = q.age / q.life;
      q.vel.y += (q.buoy || 0) * dt - (q.grav || 0) * dt;
      q.vel.multiplyScalar(Math.exp(-q.drag * dt));
      q.pos.addScaledVector(q.vel, dt);
      if (wind) q.pos.addScaledVector(wind, dt * (q.windK ?? 1) * Math.min(1, 0.3 + q.pos.y * 0.12));
      if (q.grav && q.pos.y < 0.03) { q.pos.y = 0.03; q.vel.y *= -0.3; q.vel.x *= 0.5; q.vel.z *= 0.5; }
      q.rot += q.spin * dt;
      const size = q.size * (1 + (q.grow - 1) * (1 - (1 - k) * (1 - k)));
      const fadeIn = Math.min(1, q.age / (q.fadeIn || 0.08));
      const a = q.alpha * fadeIn * (q.fadeCurve === 'late' ? 1 - k * k : 1 - k);
      tc.copy(q.color); if (q.color2) tc.lerp(q.color2, Math.min(1, k * (q.colorK || 1)));
      if (q.glow) { const gl = q.glow * Math.max(0, 1 - q.age / (q.glowT || 1.5)); tc.r += gl * 0.42; tc.g += gl * 0.11; tc.b += gl * 0.015; }
      this.off[n * 3] = q.pos.x; this.off[n * 3 + 1] = q.pos.y; this.off[n * 3 + 2] = q.pos.z;
      this.col[n * 4] = tc.r; this.col[n * 4 + 1] = tc.g; this.col[n * 4 + 2] = tc.b; this.col[n * 4 + 3] = a;
      this.sz[n * 3] = size; this.sz[n * 3 + 1] = q.rot; this.sz[n * 3 + 2] = q.frame;
      // wind carries embers too, so their streaks follow the drift
      const wk = wind ? (q.windK ?? 1) * Math.min(1, 0.3 + q.pos.y * 0.12) : 0;
      this.vel[n * 3] = q.vel.x + (wind ? wind.x * wk : 0); this.vel[n * 3 + 1] = q.vel.y; this.vel[n * 3 + 2] = q.vel.z + (wind ? wind.z * wk : 0);
      this.aux[n * 4] = k; this.aux[n * 4 + 1] = q.age; this.aux[n * 4 + 2] = q.seed; this.aux[n * 4 + 3] = this.additive ? (q.buoy && q.frame === 3 ? 1 : 0) : (q.body || 0); // fire: ember; smoke: column body
      n++;
    }
    this.geo.instanceCount = n;
    for (const k of ['iOff', 'iCol', 'iSz', 'iVel', 'iAux']) { const at = this.geo.attributes[k]; at.needsUpdate = true; at.updateRanges && (at.clearUpdateRanges(), at.addUpdateRange(0, n * at.itemSize)); }
  }
  clear() { this.p.length = 0; }
}

const C = (r, g, b) => new THREE.Color(r, g, b);
const R = (a, b) => a + Math.random() * (b - a);

// Fire and smoke budget. Each fire picks a tier from its distance to the camera:
//  near  full flame tongues (about 35 particles each)
//  mid   two or three large flame cards
//  far   one glow sprite
// with a 10 m blend at each boundary so nothing pops. Smoke columns thin out with distance
// (fewer, bigger puffs) and columns close together merge past `smokeMerge`. Distant tiers,
// embers and haze spawn at priority 0, so a full pool drops them first.
export const FX = {
  fireMax: 2400, smokeMax: 3000,
  near: 35, mid: 110, far: 170, blend: 10,
  smokeNear: 20, smokeThin: 50, smokeMerge: 35, smokeFar: 230, mergeR: 8,
  emberR: 40,
  burningCap: 24, fireCap: 60, // addFire: fires at full strength, and all of them with the smoulders
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class Effects {
  constructor(scene, world, audio) {
    this.scene = scene; this.world = world; this.audio = audio;
    // the particles' own scene, drawn after the main one (post.js) so they can read its depth
    this.fxScene = fxQuietly(() => { FXU.uNoise.value = noiseTexture(); return new THREE.Scene(); });
    this.smoke = new ParticleSystem(this.fxScene, FX.smokeMax, false, smokeAtlas());
    this.fire = new ParticleSystem(this.fxScene, FX.fireMax, true, fireAtlas());
    this.stats = { near: 0, mid: 0, far: 0, columns: 0, merged: 0 }; // last emission step (__fireBudget)
    this.heat = 0;     // fire around the camera: drives the shared ember field
    this.heatT = 0;
    this.clusterT = 0; this.clusterN = -1;
    this.wind = new THREE.Vector3(0.9, 0, -0.5); // steady wind blowing smoke north-east
    this.emitAcc = 0;
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 14, 1.6);
      scene.add(l);
      this.lights.push({ light: l, t: 0, life: 0, intensity: 0, flicker: true });
    }
    this.fireLights = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight(0xff7a30, 0, 20, 1.5); scene.add(l); return l; });
    this.flames = [];       // temporary area fires {pos, radius, t, life}
    this.projectiles = [];
    this.tracers = [];      // firework mortars
    this.debris = [];
    const dg = new THREE.BoxGeometry(0.07, 0.04, 0.05);
    this.debrisMesh = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 1 }), 160);
    this.debrisMesh.count = 0; this.debrisMesh.frustumCulled = false;
    scene.add(this.debrisMesh);
    this.tmpM = new THREE.Matrix4();
    this.smokiness = 0;
    this.dynamicFires = [];
  }

  reset() {
    this.flames.length = 0;
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles.length = 0;
    this.tracers.length = 0;
    this.debris.length = 0;
    this.fire.clear();
    for (const f of this.dynamicFires) { const i = this.world.fires.indexOf(f.fire); if (i >= 0) this.world.fires.splice(i, 1); const j = this.world.smokes.indexOf(f.smoke); if (j >= 0) this.world.smokes.splice(j, 1); }
    this.dynamicFires.length = 0;
    for (const l of this.lights) { l.life = 0; l.light.intensity = 0; }
  }

  flash(pos, color, intensity, life, dist = 16) {
    let slot = this.lights.find((l) => l.life <= l.t) || this.lights.reduce((a, b) => (a.life - a.t < b.life - b.t ? a : b));
    slot.t = 0; slot.life = life; slot.intensity = intensity;
    slot.light.color.set(color); slot.light.position.copy(pos); slot.light.distance = dist;
  }

  dust(pos, n = 8, color = 0x9a9080) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      this.smoke.spawn({ pos: pos.clone().add(new THREE.Vector3(R(-0.2, 0.2), R(0, 0.3), R(-0.2, 0.2))), vel: new THREE.Vector3(R(-1, 1), R(0, 1.2), R(-1, 1)), size: R(0.35, 0.65), grow: 3, life: R(0.9, 1.5), alpha: 0.35, color: c, drag: 2.5, windK: 0.3 });
    }
  }

  impact(pos) {
    for (let i = 0; i < 8; i++) this.fire.spawn({ pos, vel: new THREE.Vector3(R(-1.5, 1.5), R(0, 2.5), R(-1.5, 1.5)), size: 0.06, life: R(0.18, 0.3), alpha: 0.9, color: C(1, 0.9, 0.7), grav: 9, drag: 1, frame: 3 });
    this.dust(pos, 4, 0xbab0a0);
  }

  spawnDebris(pos, n = 10, speed = 4) {
    for (let i = 0; i < n; i++) {
      if (this.debris.length > 150) this.debris.shift();
      this.debris.push({ pos: pos.clone(), vel: new THREE.Vector3(R(-0.5, 0.5) * speed, Math.random() * speed, R(-0.5, 0.5) * speed), rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), spin: Math.random() * 10, life: R(5, 9), age: 0 });
    }
  }

  // Explosion burst (flash, fireball, sparks, expanding smoke, dust ring, debris)
  explosion(pos, s = 1, opts = {}) {
    const p = pos.clone();
    this.fire.pri = this.smoke.pri = 2; // a blast is never thinned out for scenery
    // brief flash
    this.fire.spawn({ pos: p.clone().setY(p.y + 0.8), size: 7 * s, grow: 1.4, life: 0.14, alpha: 1, color: C(1, 0.92, 0.75), frame: 3, drag: 0, fadeIn: 0.01 });
    this.flash(p.clone().setY(p.y + 1.5), 0xffb060, 55 * s, 0.45, 30 * s);
    // fireball
    for (let i = 0; i < 46 * s; i++) {
      const a = Math.random() * 6.28, el = R(0.1, 1.2), sp = R(2, 6) * s;
      this.fire.spawn({ pos: p.clone().add(new THREE.Vector3(0, 0.3, 0)), vel: new THREE.Vector3(Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp * 0.9 + 1.5, Math.sin(a) * Math.cos(el) * sp), size: R(0.8, 1.7) * s, grow: 1.8, life: R(0.45, 0.95), alpha: 1, color: C(1, 0.8, 0.45), color2: C(0.75, 0.16, 0.02), drag: 3, buoy: 4, frame: Math.floor(Math.random() * 3) });
    }
    // sparks
    for (let i = 0; i < 40 * s; i++) {
      this.fire.spawn({ pos: p.clone().setY(p.y + 0.3), vel: new THREE.Vector3(R(-7, 7), R(2, 9), R(-7, 7)).multiplyScalar(s), size: R(0.05, 0.1), life: R(0.5, 1.4), alpha: 1, color: C(1, 0.82, 0.45), color2: C(1, 0.35, 0.05), grav: 9.8, drag: 0.6, frame: 3 });
    }
    // expanding smoke cloud
    for (let i = 0; i < 26 * s; i++) {
      const a = Math.random() * 6.28, sp = R(1.5, 5) * s;
      this.smoke.spawn({ pos: p.clone().add(new THREE.Vector3(R(-0.5, 0.5), R(0.4, 1.6), R(-0.5, 0.5))), vel: new THREE.Vector3(Math.cos(a) * sp, R(1, 3.5), Math.sin(a) * sp), size: R(1.2, 2.2) * s, grow: 4, life: R(4, 7), alpha: 0.62, color: C(0.07, 0.065, 0.06), color2: C(0.3, 0.29, 0.28), drag: 1.4, buoy: 0.25, windK: 1, glow: 1.2, glowT: 0.9, fadeCurve: 'late' });
    }
    // dust ring
    for (let i = 0; i < 18 * s; i++) {
      const a = (i / (18 * s)) * 6.28;
      this.smoke.spawn({ pos: p.clone().setY(0.25), vel: new THREE.Vector3(Math.cos(a) * 6 * s, 0.3, Math.sin(a) * 6 * s), size: 0.8 * s, grow: 4, life: R(1.5, 2.5), alpha: 0.35, color: C(0.45, 0.42, 0.38), drag: 3, windK: 0.4 });
    }
    this.fire.pri = this.smoke.pri = 1;
    if (!opts.noDebris) this.spawnDebris(p.clone().setY(0.3), Math.round(12 * s), 5 * s);
  }

  // Short-lived pool of fire from a petrol bomb.
  ignite(pos, radius = 3.2, life = 6) {
    this.flames.push({ pos: pos.clone().setY(0.05), radius, t: 0, life });
    this.explosion(pos, radius / 3.2);
    this.flash(pos.clone().setY(0.8), 0xff7a20, 14, life, 18);
    for (let i = 0; i < 18; i++) this.fire.spawn({ pos: pos.clone().setY(0.2), vel: new THREE.Vector3(R(-6, 6), R(0, 3), R(-6, 6)), size: 0.05, life: 0.4, alpha: 1, color: C(0.7, 1, 0.8), grav: 12, drag: 0.5, frame: 3 }); // glass
  }

  // A new persistent fire (a shop, a bin, an arena's). Returns its handle; fire.smoke is its column.
  // own: its owner runs its life (vehicle fires, burn.js) and it never counts against the cap.
  // Past FX.burningCap fires the oldest dies down to a smoulder instead of vanishing; only past
  // FX.fireCap is the oldest smoulder taken away.
  addFire(pos, scale = 1, smokeRate = 1.5, { own = false } = {}) {
    const fire = { pos: pos.clone(), scale, dynamic: true };
    const smoke = { pos: pos.clone().setY(pos.y + 1), rate: smokeRate, scale: 1 + scale * 0.4 };
    fire.smoke = smoke;
    this.world.fires.push(fire); this.world.smokes.push(smoke);
    this.dynamicFires.push({ fire, smoke, own, smoulder: false });
    const capped = this.dynamicFires.filter((f) => !f.own);
    const live = capped.filter((f) => !f.smoulder);
    if (live.length > FX.burningCap) {
      const old = live[0];
      old.smoulder = true; old.fire.scale *= 0.4; old.smoke.rate *= 0.5;
    }
    if (capped.length > FX.fireCap) this.removeFire(capped.find((f) => f.smoulder).fire);
    return fire;
  }

  // Firework mortar: a rising tracer that bursts in the air.
  mortar(from, to, onBurst) {
    const T = R(0.9, 1.3);
    const vel = new THREE.Vector3((to.x - from.x) / T, (to.y - from.y + 4.9 * T * T) / T, (to.z - from.z) / T);
    this.tracers.push({ pos: from.clone(), vel, t: 0, T, onBurst, color: [C(1, 0.3, 0.25), C(0.4, 1, 0.5), C(1, 1, 0.9), C(1, 0.8, 0.3)][Math.floor(Math.random() * 4)] });
  }

  throwProjectile(from, to, type, onImpact, flightTime) {
    const dist = from.distanceTo(to);
    const T = flightTime || Math.max(0.55, Math.min(1.4, dist / 13));
    const g = 9.8;
    const vel = new THREE.Vector3((to.x - from.x) / T, (to.y - from.y + 0.5 * g * T * T) / T, (to.z - from.z) / T);
    let mesh;
    if (type === 'petrol') mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x2f6a3a, roughness: 0.2, transparent: true, opacity: 0.85 }));
    else if (type === 'canister') mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0x3c4a3a, roughness: 0.5, metalness: 0.4 }));
    else if (type === 'bottle') mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0x4a3a1a, roughness: 0.2 }));
    else mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0x6a6660 }));
    mesh.castShadow = true;
    mesh.position.copy(from);
    this.scene.add(mesh);
    const p = { mesh, vel, type, onImpact, age: 0, spin: new THREE.Vector3(8 + Math.random() * 6, Math.random() * 4, 0), alive: true };
    this.projectiles.push(p);
    return p;
  }

  update(dt, t, camPos) {
    const fogObj = this.scene.fog;
    this.emitAcc += dt;
    const step = 1 / 30;
    // smoke columns close together share one column at a distance (re-grouped when the list
    // changes, and once a second for fires that move)
    this.clusterT -= dt;
    if (this.clusterN !== this.world.smokes.length || this.clusterT <= 0) this._clusterSmokes();
    // fire around the camera, for the ember field (four times a second is plenty)
    this.heatT -= dt;
    if (this.heatT <= 0) {
      this.heatT = 0.25;
      let h = 0;
      for (const f of this.world.fires) { const d = Math.hypot(f.pos.x - camPos.x, f.pos.z - camPos.z); if (d < FX.emberR) h += f.scale * (f.boost || 1) * Math.exp(-d / 12); }
      this.heat = h;
    }
    while (this.emitAcc > step) {
      this.emitAcc -= step;
      const st = this.stats; st.near = st.mid = st.far = st.columns = st.merged = 0;
      for (const f of this.world.fires) {
        const d = Math.hypot(f.pos.x - camPos.x, f.pos.z - camPos.z);
        if (d > FX.far) continue;
        const sc = f.scale * (f.boost || 1);
        // tier weights: nearK for the tongues, midK for the cards, the rest is the glow
        const nearK = clamp01((FX.near + FX.blend / 2 - d) / FX.blend);
        const farK = clamp01((d - FX.mid + FX.blend / 2) / FX.blend);
        const midK = 1 - nearK - farK;
        if (nearK > 0) {
          st.near++;
          // flame tongues
          const n = sc > 1.6 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            if (Math.random() < 0.9 * nearK) this.fire.spawn({ pos: f.pos.clone().add(new THREE.Vector3(R(-0.4, 0.4) * sc, R(-0.1, 0.2), R(-0.4, 0.4) * sc)), vel: new THREE.Vector3(R(-0.2, 0.2), R(1.2, 2.6), R(-0.2, 0.2)), size: R(0.6, 1.1) * sc, grow: 0.5, life: R(0.4, 0.8), alpha: 0.85, color: C(1, 0.72, 0.32), color2: C(0.8, 0.14, 0.02), drag: 1, windK: 0.5, frame: Math.floor(Math.random() * 3), spin: R(-0.3, 0.3) });
          }
          // embers off the fire itself (the field round the camera adds the rest)
          if (d < 18 && Math.random() < 0.18 * sc) this.fire.spawn({ pos: f.pos.clone().add(new THREE.Vector3(R(-0.5, 0.5), 0.6, R(-0.5, 0.5))), vel: new THREE.Vector3(R(-0.8, 0.8), R(1.5, 3.5), R(-0.8, 0.8)), size: R(0.04, 0.08), life: R(1.5, 3.2), alpha: 1, color: C(1, 0.6, 0.2), color2: C(0.6, 0.1, 0), drag: 0.6, windK: 1.4, frame: 3, buoy: 0.2, pri: 0 });
        }
        if (midK > 0) {
          st.mid++;
          // a few large flame cards stand in for the tongues
          if (Math.random() < 0.2 * midK) this.fire.spawn({ pos: f.pos.clone().add(new THREE.Vector3(R(-0.25, 0.25) * sc, R(0.2, 0.5) * sc, R(-0.25, 0.25) * sc)), vel: new THREE.Vector3(0, R(0.9, 1.6), 0), size: R(1.6, 2.3) * sc, grow: 0.6, life: R(0.5, 0.8), alpha: 1, color: C(1, 0.7, 0.3), color2: C(0.8, 0.15, 0.02), drag: 1, windK: 0.4, frame: Math.floor(Math.random() * 3), spin: R(-0.2, 0.2), pri: 0 });
        }
        if (farK > 0) {
          st.far++;
          if (Math.random() < 0.08 * farK) this.fire.spawn({ pos: f.pos.clone().setY(f.pos.y + 0.5 * sc), size: R(2.6, 3.4) * sc, grow: 1.1, life: R(0.5, 0.8), alpha: 0.6, color: C(1, 0.55, 0.2), color2: C(0.8, 0.2, 0.03), drag: 0, frame: 3, pri: 0 });
        }
      }
      // shared ember field: sparks drifting through the air round the camera, denser near fire
      if (this.heat > 0.05 && Math.random() < Math.min(0.9, 0.12 * this.heat)) {
        const a = Math.random() * 6.28, r = R(2, 16);
        this.fire.spawn({ pos: new THREE.Vector3(camPos.x + Math.cos(a) * r, R(0.4, 3.5), camPos.z + Math.sin(a) * r), vel: new THREE.Vector3(R(-0.6, 0.6), R(0.8, 2.2), R(-0.6, 0.6)), size: R(0.03, 0.07), life: R(2, 4), alpha: 1, color: C(1, 0.6, 0.2), color2: C(0.6, 0.1, 0), drag: 0.6, windK: 1.6, frame: 3, buoy: 0.15, pri: 0 });
      }
      for (const s of this.world.smokes) {
        const d = Math.hypot(s.pos.x - camPos.x, s.pos.z - camPos.z);
        if (d > FX.smokeFar) continue;
        // merged into a nearby column's leader at a distance
        if (d > FX.smokeMerge && s._mk === 0) { st.merged++; continue; }
        st.columns++;
        // rate falls to a quarter between smokeNear and smokeThin; puffs grow to keep the column whole
        const k = d < FX.smokeNear ? 1 : d < FX.smokeThin ? 1 - 0.75 * (d - FX.smokeNear) / (FX.smokeThin - FX.smokeNear) : d < 150 ? 0.25 : 0.18;
        const big = 1 / Math.sqrt(k), lead = d > FX.smokeMerge ? (s._mk || 1) : 1;
        const sc = (s.scale || 1) * big * (lead > 1 ? 1.2 : 1);
        const rate = s.rate * k * (1 + 0.5 * (lead - 1));
        // tall dark column: thin over the flames (fading in through its first metres), then
        // dense, widening and greying as it rises
        if (Math.random() < 0.15 * rate) this.smoke.spawn({ pos: s.pos.clone().add(new THREE.Vector3(R(-0.5, 0.5), 0, R(-0.5, 0.5))), vel: new THREE.Vector3(R(-0.3, 0.3), R(2.2, 3.2), R(-0.3, 0.3)), size: R(2.0, 2.8) * sc * 1.1, grow: 8.1 / (1 + (big - 1) * 0.5), life: R(11, 16), alpha: 0.9, color: C(0.035, 0.032, 0.03), color2: C(0.2, 0.19, 0.185), colorK: 1.1, drag: 0.12, buoy: 0.05, windK: 1.5, glow: 1.4, glowT: 1.6, fadeIn: 1.5, fadeCurve: 'late', body: 1, pri: d > FX.smokeThin ? 0 : 1 });
        // low haze rolling downwind through the street
        if (d < 45 && Math.random() < 0.025 * s.rate) this.smoke.spawn({ pos: s.pos.clone().add(new THREE.Vector3(R(-2, 2), R(-0.6, 0.6), R(-2, 2))), vel: new THREE.Vector3(R(-0.3, 0.3), 0.05, R(-0.3, 0.3)), size: R(5, 8), grow: 1.6, life: R(12, 16), alpha: 0.11, color: C(0.24, 0.23, 0.22), drag: 0.1, windK: 1.0, fadeIn: 3, pri: 0 });
      }
      // ambient drifting street haze (tear gas remnants) around the camera
      if (Math.random() < 0.14) {
        const a = Math.random() * 6.28, r = 8 + Math.random() * 34;
        const p = new THREE.Vector3(camPos.x + Math.cos(a) * r, 0.5 + Math.random() * 1.8, camPos.z + Math.sin(a) * r);
        p.x = Math.max(-14, Math.min(14, p.x));
        this.smoke.spawn({ pos: p, vel: new THREE.Vector3(0, 0.05, 0), size: R(3.5, 7), grow: 1.6, life: 10, alpha: 0.06, color: C(0.55, 0.53, 0.5), drag: 0.1, windK: 0.8, fadeIn: 3, pri: 0 });
      }
      // temporary petrol fires: they can hurt, so they are never thinned out for scenery
      this.fire.pri = this.smoke.pri = 2;
      for (const f of this.flames) {
        const k = 1 - f.t / f.life;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * f.radius * (0.55 + 0.45 * k);
          this.fire.spawn({ pos: f.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.1, Math.sin(a) * r)), vel: new THREE.Vector3(0, R(1.5, 3.2), 0), size: R(0.6, 1.2) * (0.5 + k), grow: 0.4, life: R(0.4, 0.8), alpha: 0.95, color: C(1, 0.75, 0.35), color2: C(0.85, 0.16, 0.02), drag: 1, frame: Math.floor(Math.random() * 3) });
        }
        if (Math.random() < 0.35) this.smoke.spawn({ pos: f.pos.clone().add(new THREE.Vector3(R(-0.5, 0.5) * f.radius, 1.4, R(-0.5, 0.5) * f.radius)), vel: new THREE.Vector3(0, 2, 0), size: 1.4, grow: 5, life: R(5, 8), alpha: 0.5, color: C(0.06, 0.055, 0.05), color2: C(0.3, 0.29, 0.28), drag: 0.25, windK: 1.3, glow: 1.2, fadeCurve: 'late' });
        if (Math.random() < 0.3) this.fire.spawn({ pos: f.pos.clone().setY(0.4), vel: new THREE.Vector3(R(-1, 1), R(2, 4), R(-1, 1)), size: 0.06, life: R(1, 2), alpha: 1, color: C(1, 0.6, 0.2), drag: 0.6, windK: 1.2, frame: 3 });
      }
      this.fire.pri = this.smoke.pri = 1;
    }
    for (let i = this.flames.length - 1; i >= 0; i--) { this.flames[i].t += dt; if (this.flames[i].t > this.flames[i].life) this.flames.splice(i, 1); }
    for (const f of this.world.fires) if (f.boost) { f.boostT -= dt; if (f.boostT <= 0) f.boost = 0; }

    // flickering light on the nearest persistent fires
    const list = this.world.fires.map((f) => [f, f.pos.distanceToSquared(camPos)]).sort((a, b) => a[1] - b[1]);
    this.fireLights.forEach((light, i) => {
      const e = list[i];
      if (!e || e[1] > 70 * 70) { light.intensity = 0; return; }
      const f = e[0];
      light.position.copy(f.pos).setY(f.pos.y + 1.0);
      light.intensity = (7 + Math.sin(t * 17 + i) * 1.8 + Math.sin(t * 29 + i * 2) * 1.4) * f.scale * (f.boost || 1) * (this.fireLightMul || 1);
    });
    // smokiness around the camera (drives fog/haze in main)
    let sm = 0;
    for (const s of this.world.smokes) { const d = Math.sqrt((s.pos.x - camPos.x) ** 2 + (s.pos.z - camPos.z) ** 2); sm += (s.rate || 1) * Math.exp(-d / 22); }
    this.smokiness += (Math.min(1.5, sm) - this.smokiness) * Math.min(1, dt * 0.8);

    for (const l of this.lights) {
      if (l.t < l.life) { l.t += dt; const k = 1 - l.t / l.life; l.light.intensity = l.intensity * k * (l.flicker ? 0.8 + Math.random() * 0.4 : 1); }
      else l.light.intensity = 0;
    }
    // the same lights glow on the smoke
    [...this.fireLights, ...this.lights.map((l) => l.light)].forEach((L, i) => {
      FXU.uLights.value[i].set(L.position.x, L.position.y, L.position.z, Math.min(0.1, L.intensity * 0.008));
      FXU.uLightC.value[i].copy(L.color);
    });

    // mortars
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const m = this.tracers[i];
      m.t += dt; m.vel.y -= 9.8 * dt; m.pos.addScaledVector(m.vel, dt);
      this.fire.spawn({ pos: m.pos, size: 0.18, life: 0.35, alpha: 1, color: C(1, 0.85, 0.6), drag: 0, frame: 3 });
      if (m.t >= m.T * 0.82) {
        this.tracers.splice(i, 1);
        for (let k = 0; k < 70; k++) {
          const v = new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(R(5, 9));
          this.fire.spawn({ pos: m.pos, vel: v, size: R(0.1, 0.18), life: R(0.8, 1.5), alpha: 1, color: m.color, color2: C(0.6, 0.15, 0.05), grav: 3, drag: 1.4, frame: 3 });
        }
        this.fire.spawn({ pos: m.pos, size: 6, life: 0.15, alpha: 1, color: m.color, frame: 3, drag: 0 });
        this.flash(m.pos, m.color.getHex(), 30, 0.35, 34);
        for (let k = 0; k < 6; k++) this.smoke.spawn({ pos: m.pos.clone().add(new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1))), size: 2, grow: 3, life: 5, alpha: 0.25, color: C(0.5, 0.48, 0.46), drag: 0.5, windK: 1.4 });
        if (m.onBurst) m.onBurst(m.pos.clone());
      }
    }

    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      p.vel.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt;
      if (p.type === 'petrol') {
        this.fire.spawn({ pos: p.mesh.position, vel: new THREE.Vector3(0, 0.6, 0), size: 0.32, life: 0.28, alpha: 1, color: C(1, 0.7, 0.3), color2: C(0.9, 0.2, 0), drag: 1, frame: 0 });
        if (Math.random() < 0.5) this.smoke.spawn({ pos: p.mesh.position, vel: new THREE.Vector3(0, 0.4, 0), size: 0.3, grow: 4, life: 1.6, alpha: 0.45, color: C(0.12, 0.11, 0.1), drag: 1 });
      }
      // a gas canister already fuming in flight
      if (p.type === 'canister' && Math.random() < 0.6) this.smoke.spawn({ pos: p.mesh.position, vel: new THREE.Vector3(0, 0.3, 0), size: 0.25, grow: 3, life: 1.4, alpha: 0.3, color: C(0.7, 0.72, 0.7), drag: 1 });
      const pos = p.mesh.position;
      const hitGround = pos.y <= this.world.groundHeight(pos.x, pos.z) + 0.05;
      const hitWall = this.world.blocked(pos.x, pos.z, 0.05, pos.y) && pos.y < 3;
      const hitCustom = p.alive && p.check ? p.check(pos) : false;
      if (hitGround || hitWall || hitCustom || p.age > 5) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose(); p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
        if (p.onImpact) p.onImpact(pos.clone(), p, hitCustom);
      }
    }

    // debris
    let n = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) { const d = this.debris[i]; d.age += dt; if (d.age > d.life) this.debris.splice(i, 1); }
    for (const d of this.debris) {
      if (d.pos.y > 0.03 || Math.abs(d.vel.y) > 0.1) {
        d.vel.y -= 9.8 * dt; d.pos.addScaledVector(d.vel, dt);
        d.rot.x += d.spin * dt;
        if (d.pos.y < 0.03) { d.pos.y = 0.03; d.vel.multiplyScalar(0.4); d.vel.y = Math.abs(d.vel.y) * 0.3; d.spin *= 0.5; }
      }
      this.tmpM.makeRotationFromEuler(d.rot).setPosition(d.pos);
      this.debrisMesh.setMatrixAt(n++, this.tmpM);
    }
    this.debrisMesh.count = n;
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    this.smoke.update(dt, this.wind, fogObj);
    this.fire.update(dt, this.wind, fogObj);
  }

  // Group smoke sources within mergeR of each other: the first of a group leads (_mk = group
  // size) and the rest follow (_mk = 0). Past smokeMerge only leaders emit, as one larger column.
  _clusterSmokes() {
    const S = this.world.smokes, r2 = FX.mergeR * FX.mergeR;
    this.clusterN = S.length; this.clusterT = 1;
    for (const s of S) s._mk = -1;
    for (let i = 0; i < S.length; i++) {
      const a = S[i];
      if (a._mk !== -1) continue;
      a._mk = 1;
      for (let j = i + 1; j < S.length; j++) {
        const b = S[j];
        if (b._mk === -1 && (a.pos.x - b.pos.x) ** 2 + (a.pos.z - b.pos.z) ** 2 < r2) { b._mk = 0; a._mk++; }
      }
    }
  }

  // remove a fire added with addFire (boss arenas take theirs down when the fight ends)
  removeFire(fire) {
    const k = this.dynamicFires.findIndex((f) => f.fire === fire);
    if (k < 0) return;
    const f = this.dynamicFires.splice(k, 1)[0];
    const i = this.world.fires.indexOf(f.fire); if (i >= 0) this.world.fires.splice(i, 1);
    const j = this.world.smokes.indexOf(f.smoke); if (j >= 0) this.world.smokes.splice(j, 1);
  }

  inFire(pos) {
    for (const f of this.flames) {
      const r = f.radius * (1 - (f.t / f.life) * 0.4);
      if ((pos.x - f.pos.x) ** 2 + (pos.z - f.pos.z) ** 2 < r * r) return true;
    }
    return false;
  }
}
