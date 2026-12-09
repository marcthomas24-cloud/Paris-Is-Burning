// Cinematic post-processing: the scene and its particles (soft-edged against its depth), heat
// shimmer over the nearest fires, half-resolution bloom for fire and lights, a
// filmic colour grade (cool shadows, warm highlights, restrained saturation),
// then tone mapping, vignette and fine film grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FXU } from './effects.js';

// Ambient occlusion (GTAO): contact shading where walls meet the street, under balconies and
// cars, between people. Worked out at half resolution, then denoised and blended into the HDR
// image before bloom. Its depth and normal pass leaves out what has no solid surface of its
// own: transparent and alpha-cut materials (leaves, railings, glass, smoke) and shader
// materials (sky, particles), which would otherwise darken the street as solid squares.
// The list of what to hide is cached and rebuilt about once a second, walking the scene
// without descending into skeletons: the characters' bones are most of its ~37,000 objects,
// and two full traversals a frame (three.js's default) cost more than the pass itself.
const noSurface = (o) => {
  const m = o.material;
  return o.isPoints || o.isLine || o.isSprite || (m && !Array.isArray(m) && (m.transparent || m.alphaTest > 0 || m.isShaderMaterial));
};
class GameAO extends GTAOPass {
  overrideVisibility() {
    if (!this._hide || ++this._age > 60) {
      this._hide = []; this._age = 0;
      const walk = (o) => { if (noSurface(o)) this._hide.push(o); for (const c of o.children) if (!c.isBone) walk(c); };
      walk(this.scene);
    }
    this._hidden = this._hidden || [];
    for (const o of this._hide) if (o.visible) { o.visible = false; this._hidden.push(o); }
  }
  restoreVisibility() {
    for (const o of this._hidden) o.visible = true;
    this._hidden.length = 0;
  }
  setSize(w, h) { super.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2))); }
}

// The scene, then the particles (effects.js) into the same image. Drawn second, the particles
// can read the scene's depth, resolved from the multisampled buffer between the two renders:
// smoke and flame fade where they meet a surface instead of cutting through it.
//
// Half resolution (phones and tablets, `half`): smoke and fire are mostly large, soft, overlapping
// billboards, so their cost is the pixels they cover, several layers deep. They draw instead into
// a target half the size each way (a quarter of the pixels), which keeps what they add (colour)
// and how much of the scene still shows through (alpha, starting at 1), then that is laid over
// the scene: scene × alpha + colour. The target gets a depth of its own first, the farthest of
// each 2×2 block of the scene's, so smoke behind a building is still skipped before it is shaded
// (most of it, on a street lined with burning cars); the soft edges, read from the full-size
// depth, then hide exactly what lies behind a surface. The particles move exactly as before;
// only how they are drawn changes.
const _cc = new THREE.Color();
class SceneFXPass extends RenderPass {
  constructor(scene, camera, fxScene, soft, half = false) {
    super(scene, camera); this.fxScene = fxScene; this.soft = soft; this.half = half && soft;
    // made here, not on first use: new render objects draw uuids, and Post is built on the art stream
    this.pRT = this.half ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true }) : null;
    this.zq = new FullScreenQuad(new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { tDepth: { value: null } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform highp sampler2D tDepth; out highp vec4 oc;
        void main(){
          ivec2 m = textureSize(tDepth, 0) - 1, p = ivec2(gl_FragCoord.xy) * 2;
          float a = texelFetch(tDepth, min(p, m), 0).x, b = texelFetch(tDepth, min(p + ivec2(1, 0), m), 0).x;
          float c = texelFetch(tDepth, min(p + ivec2(0, 1), m), 0).x, d = texelFetch(tDepth, min(p + ivec2(1, 1), m), 0).x;
          gl_FragDepth = max(max(a, b), max(c, d)); oc = vec4(0.0);
        }`,
      depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, colorWrite: false,
    }));
    this.comp = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tFX: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D tFX; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tFX, vUv); }',
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
  }
  // the particles' blending: as designed for the scene, or keeping what shows through in alpha
  _blend(half) {
    if (this._blendHalf === half) return;
    this._blendHalf = half;
    for (const o of this.fxScene.children) {
      const m = o.material;
      if (!m) continue;
      if (m.userData.blend0 === undefined) m.userData.blend0 = [m.blending, m.blendSrc, m.blendDst];
      const [b, s, d] = m.userData.blend0;
      if (half) {
        m.blending = THREE.CustomBlending;
        if (b === THREE.NormalBlending) { m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; }
        m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
      } else {
        m.blending = b; m.blendSrc = s; m.blendDst = d; m.blendSrcAlpha = null; m.blendDstAlpha = null;
      }
    }
  }
  render(renderer, writeBuffer, readBuffer, dt, mask) {
    super.render(renderer, writeBuffer, readBuffer, dt, mask);
    if (!this.fxScene) return;
    // no particles: no pass (even an empty render into the multisampled buffer pays for resolving it)
    if (!this.fxScene.children.some((o) => o.visible && o.geometry && o.geometry.instanceCount > 0)) return;
    const cam = this.camera;
    // (a buffer that is not multisampled can't be read for depth while drawn into: own layer then)
    const half = this.soft && (this.half || !readBuffer.samples);
    this._blend(half);
    FXU.tDepth.value = this.soft ? readBuffer.depthTexture : null;
    FXU.uDepthP.value.set(cam.near, cam.far, this.soft ? 1 : 0, 1);
    FXU.uSunV.value.copy(FXU.sunW).transformDirection(cam.matrixWorldInverse);
    const ac = renderer.autoClear;
    const out = this.renderToScreen ? null : readBuffer;
    if (half) {
      const w = Math.max(1, Math.ceil(readBuffer.width / 2)), h = Math.max(1, Math.ceil(readBuffer.height / 2));
      if (this.pRT.width !== w || this.pRT.height !== h) this.pRT.setSize(w, h);
      FXU.uRes.value.set(w, h);
      renderer.getClearColor(_cc); const ca = renderer.getClearAlpha();
      renderer.setRenderTarget(this.pRT);
      renderer.setClearColor(0x000000, 1); renderer.clear(true, false, false);
      renderer.autoClear = false;
      this.zq.material.uniforms.tDepth.value = readBuffer.depthTexture;
      this.zq.render(renderer);
      renderer.render(this.fxScene, cam);
      renderer.setClearColor(_cc, ca);
      this.comp.material.uniforms.tFX.value = this.pRT.texture;
      renderer.setRenderTarget(out);
      this.comp.render(renderer);
    } else {
      FXU.uRes.value.set(readBuffer.width, readBuffer.height);
      renderer.autoClear = false;
      renderer.setRenderTarget(out);
      renderer.render(this.fxScene, cam);
    }
    renderer.autoClear = ac;
  }
}

// Heat shimmer: the picture wavers in a rising column above each of the nearest fires (up to
// six), only where the scene lies behind the heat. Off when no fire is close enough to show it.
const HAZE_N = 6;
const HazeShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, uNoise: FXU.uNoise, uTime: { value: 0 }, uAspect: { value: 1 },
    uCam: { value: new THREE.Vector2(0.1, 1000) },
    uF: { value: Array.from({ length: HAZE_N }, () => new THREE.Vector4()) }, // centre (uv), radius (uv height), view depth
    uK: { value: new Array(HAZE_N).fill(0) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform sampler2D uNoise;
    uniform float uTime; uniform float uAspect; uniform vec2 uCam;
    uniform vec4 uF[${HAZE_N}]; uniform float uK[${HAZE_N}];
    varying vec2 vUv;
    void main(){
      float sz = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).x, uCam.x, uCam.y);
      vec2 off = vec2(0.0);
      for (int i = 0; i < ${HAZE_N}; i++) {
        if (uK[i] <= 0.0) continue;
        vec4 F = uF[i];
        vec2 d = (vUv - F.xy) * vec2(uAspect, 1.0) / F.z;  // in fire radii, upward = +y
        float w = 1.0 + max(d.y, 0.0) * 0.3;                 // the column widens as it rises
        float m = smoothstep(-0.5, 0.4, d.y) * smoothstep(4.0, 1.2, d.y) * smoothstep(1.0, 0.35, abs(d.x) / w);
        m *= smoothstep(F.w - 1.2, F.w - 0.2, sz);           // only behind the heat
        if (m <= 0.0) continue;
        vec2 q = vec2(d.x * 0.22, d.y * 0.16 - uTime * 0.55) + float(i) * 0.37;
        vec2 n = vec2(texture2D(uNoise, q).r, texture2D(uNoise, q * 1.9 + 0.5).g) - 0.5;
        off += n * m * uK[i] * F.z;
      }
      gl_FragColor = texture2D(tDiffuse, vUv + off * vec2(0.05 / uAspect, 0.05));
    }`,
};
class HazePass extends Pass {
  constructor(camera, fx) {
    super();
    this.camera = camera; this.fx = fx;
    this.material = new THREE.ShaderMaterial({ ...HazeShader, depthTest: false, depthWrite: false }); // (one pass: its uniforms are its own)
    this.quad = new FullScreenQuad(this.material);
    this._v = new THREE.Vector3(); this._list = [];
  }
  // the nearest fires in front of the camera, strongest first; false when there are none
  prepare(time) {
    const cam = this.camera, U = this.material.uniforms, v = this._v, list = this._list;
    list.length = 0;
    const add = (pos, h, r, k) => {
      const d = cam.position.distanceTo(pos);
      if (d > 32 || k <= 0) return;
      v.set(pos.x, pos.y + h, pos.z).applyMatrix4(cam.matrixWorldInverse);
      const z = -v.z;
      if (z < 0.5) return;
      v.applyMatrix4(cam.projectionMatrix);
      if (Math.abs(v.x) > 1.6 || v.y > 1.4 || v.y < -2.5) return;
      list.push([v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, r * cam.projectionMatrix.elements[5] * 0.5 / z, z, k * Math.min(1, (32 - d) / 10)]);
    };
    for (const f of this.fx.world.fires) { const s = f.scale * (f.boost || 1); add(f.pos, 0.9 * s, 0.75 * s, Math.min(1.4, s)); }
    for (const f of this.fx.flames) { const k = 1 - f.t / f.life; add(f.pos, 1.1, f.radius * 0.45, 1.2 * k); }
    if (!list.length) return false;
    list.sort((a, b) => b[4] - a[4]);
    for (let i = 0; i < HAZE_N; i++) {
      const e = list[i];
      if (e) { U.uF.value[i].set(e[0], e[1], e[2], e[3]); U.uK.value[i] = e[4]; } else U.uK.value[i] = 0;
    }
    U.uTime.value = time;
    U.uAspect.value = cam.aspect;
    U.uCam.value.set(cam.near, cam.far);
    return true;
  }
  render(renderer, writeBuffer, readBuffer) {
    const U = this.material.uniforms;
    U.tDiffuse.value = readBuffer.texture;
    U.tDepth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); this.quad.dispose(); }
}

// The look, in one full-screen pass (it was three: grade, OutputPass, finish; on phones each
// pass is a full read and write of the frame, which costs more than the arithmetic):
// a filmic colour grade (cool shadows, warm highlights, restrained saturation), ACES tone
// mapping and the sRGB transfer as three's OutputPass does them, then chromatic fringing towards
// the edges, a vignette and fine film grain. The fringe reads the image at three points, so
// each of them is graded and tone-mapped before its channel is taken.
// Phones and tablets (FXAA): the scene is drawn without multisampling, so its edges are smoothed
// here instead (FXAA after Timothy Lottes: where the brightness steps, blend along the edge).
// The fringe is left out there, as its channels would be read off the unsmoothed image, except
// while the officer is hurt, when it is part of the effect.
const LookShader = {
  uniforms: { tDiffuse: { value: null }, uSmoke: { value: 0 }, uTime: { value: 0 }, uHurt: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) }, toneMappingExposure: { value: 1 } },
  vertexShader: `precision highp float;
    uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
    attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `precision highp float;
    uniform sampler2D tDiffuse; uniform float uSmoke, uTime, uHurt; uniform vec2 uPx;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 grade(vec3 c){                               // linear HDR in, display out
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // split toning: teal-grey shadows, amber highlights
      vec3 shadowTint = vec3(0.90, 0.98, 1.06);
      vec3 highTint = vec3(1.07, 1.0, 0.9);
      float k = smoothstep(0.02, 0.6, l);
      c *= mix(shadowTint, highTint, k);
      // restrained saturation, a little more in the fire-lit highlights
      c = mix(vec3(l), c, 0.82 + k * 0.15);
      // smoke-heavy streets wash out towards a brown haze
      c = mix(c, vec3(l) * vec3(1.05, 0.98, 0.9), uSmoke * 0.18);
      // gentle S-curve in log space
      c = pow(c, vec3(1.06));
      c = ACESFilmicToneMapping(c);
      return sRGBTransferOETF(vec4(c, 1.0)).rgb;
    }
    vec3 look(vec2 uv){ return grade(texture2D(tDiffuse, uv).rgb); }
    #ifdef FXAA
    vec3 T(vec2 uv){ return texture2D(tDiffuse, uv).rgb; }
    // perceptual brightness of an HDR colour, roughly as it will be seen after tone mapping
    float Y(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return sqrt(l / (1.0 + l)); }
    vec3 fxaa(vec2 uv){
      vec3 m = T(uv);
      float lNW = Y(T(uv + vec2(-1.0, -1.0) * uPx)), lNE = Y(T(uv + vec2(1.0, -1.0) * uPx));
      float lSW = Y(T(uv + vec2(-1.0, 1.0) * uPx)), lSE = Y(T(uv + vec2(1.0, 1.0) * uPx)), lM = Y(m);
      float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
      if (lMax - lMin < max(0.0312, lMax * 0.125)) return m;   // no edge here
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uPx;
      vec3 a = 0.5 * (T(uv - dir / 6.0) + T(uv + dir / 6.0));
      vec3 b = a * 0.5 + 0.25 * (T(uv - dir * 0.5) + T(uv + dir * 0.5));
      float lB = Y(b);
      return (lB < lMin || lB > lMax) ? a : b;
    }
    #endif
    void main(){
      vec2 uv = vUv;
      // faint chromatic fringing towards the edges
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      vec2 o = d * 0.0035 * (1.0 + uHurt * 4.0);
      #ifdef FXAA
      vec3 c = uHurt > 0.001 ? vec3(look(uv + o).r, look(uv).g, look(uv - o).b) : grade(fxaa(uv));
      #else
      vec3 c = vec3(look(uv + o).r, look(uv).g, look(uv - o).b);
      #endif
      float vig = smoothstep(0.85, 0.18, r2 * 1.6);
      c *= mix(0.62, 1.0, vig);
      float g = hash(uv * vec2(1920.0, 1080.0) + fract(uTime * 7.3)) - 0.5;
      c += g * 0.035;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
class LookPass extends Pass {
  constructor(renderer, { fxaa = false } = {}) {
    super();
    this.uniforms = THREE.UniformsUtils.clone(LookShader.uniforms);
    const defines = {};
    if (fxaa) defines.FXAA = '';
    if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = '';
    if (renderer.toneMapping === THREE.ACESFilmicToneMapping) defines.ACES_FILMIC_TONE_MAPPING = '';
    this.material = new THREE.RawShaderMaterial({ name: 'LookShader', uniforms: this.uniforms, defines, vertexShader: LookShader.vertexShader, fragmentShader: LookShader.fragmentShader, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.uPx.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); this.quad.dispose(); }
}

export class Post {
  // touch: phones and tablets: no multisampling (FXAA in the look pass instead), smoke and fire
  // at half resolution, no heat shimmer, a smaller bloom
  constructor(renderer, scene, camera, fx = null, { touch = false } = {}) {
    this.bloomDiv = touch ? 4 : 2.5;
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    // every draw into a multisampled buffer ends with resolving it into a texture (about 1.3 ms
    // a time on the test machine, twice a frame): phones skip it
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: touch ? 0 : 2 });
    // the scene's depth, for the particles' soft edges and the heat shimmer. Read while the
    // particles draw, it must not be the buffer they draw into: safe when it is multisampled
    // (they read the resolved copy) or when they draw into a layer of their own (touch)
    const soft = !!fx && (touch || renderer.capabilities.maxSamples > 0);
    if (soft) rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.sceneFX = new SceneFXPass(scene, camera, fx && fx.fxScene, soft, touch);
    this.composer.addPass(this.sceneFX);
    this.haze = soft && !touch ? new HazePass(camera, fx) : null;
    if (this.haze) this.composer.addPass(this.haze);
    this.ao = new GameAO(scene, camera, Math.floor(size.x / 2), Math.floor(size.y / 2), undefined, { radius: 2.2, distanceExponent: 1.5, thickness: 2.5, scale: 1.7, samples: 12 }, { samples: 12, rings: 2, radius: 6 });
    this.ao.blendIntensity = 1;
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / this.bloomDiv, size.y / this.bloomDiv), 0.55, 0.6, 0.92);
    this.composer.addPass(this.bloom);
    this.look = new LookPass(renderer, { fxaa: touch });
    this.composer.addPass(this.look);
  }
  setAO(on) { this.ao.enabled = !!on; }
  setSize(w, h) {
    this.composer.setSize(w, h);
    this.bloom.setSize(w / this.bloomDiv, h / this.bloomDiv);
  }
  render(dt, time, smoke, hurt) {
    const U = this.look.uniforms;
    U.uSmoke.value = smoke; U.uTime.value = time; U.uHurt.value = hurt;
    if (this.haze) this.haze.enabled = this.haze.prepare(time);
    this.composer.render(dt);
  }
}
