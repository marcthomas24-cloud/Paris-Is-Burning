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
class SceneFXPass extends RenderPass {
  constructor(scene, camera, fxScene, soft) { super(scene, camera); this.fxScene = fxScene; this.soft = soft; }
  render(renderer, writeBuffer, readBuffer, dt, mask) {
    super.render(renderer, writeBuffer, readBuffer, dt, mask);
    if (!this.fxScene) return;
    const cam = this.camera;
    FXU.tDepth.value = this.soft ? readBuffer.depthTexture : null;
    FXU.uDepthP.value.set(cam.near, cam.far, this.soft ? 1 : 0, 1);
    FXU.uRes.value.set(readBuffer.width, readBuffer.height);
    FXU.uSunV.value.copy(FXU.sunW).transformDirection(cam.matrixWorldInverse);
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.render(this.fxScene, cam);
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
const LookShader = {
  uniforms: { tDiffuse: { value: null }, uSmoke: { value: 0 }, uTime: { value: 0 }, uHurt: { value: 0 }, toneMappingExposure: { value: 1 } },
  vertexShader: `precision highp float;
    uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
    attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `precision highp float;
    uniform sampler2D tDiffuse; uniform float uSmoke, uTime, uHurt;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 look(vec2 uv){
      vec3 c = texture2D(tDiffuse, uv).rgb;           // linear HDR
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
    void main(){
      vec2 uv = vUv;
      // faint chromatic fringing towards the edges
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      vec2 o = d * 0.0035 * (1.0 + uHurt * 4.0);
      vec3 c = vec3(look(uv + o).r, look(uv).g, look(uv - o).b);
      float vig = smoothstep(0.85, 0.18, r2 * 1.6);
      c *= mix(0.62, 1.0, vig);
      float g = hash(uv * vec2(1920.0, 1080.0) + fract(uTime * 7.3)) - 0.5;
      c += g * 0.035;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
class LookPass extends Pass {
  constructor(renderer) {
    super();
    this.uniforms = THREE.UniformsUtils.clone(LookShader.uniforms);
    const defines = {};
    if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) defines.SRGB_TRANSFER = '';
    if (renderer.toneMapping === THREE.ACESFilmicToneMapping) defines.ACES_FILMIC_TONE_MAPPING = '';
    this.material = new THREE.RawShaderMaterial({ name: 'LookShader', uniforms: this.uniforms, defines, vertexShader: LookShader.vertexShader, fragmentShader: LookShader.fragmentShader, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); this.quad.dispose(); }
}

export class Post {
  // touch: phones and tablets: no heat shimmer, a smaller bloom
  constructor(renderer, scene, camera, fx = null, { touch = false } = {}) {
    this.bloomDiv = touch ? 4 : 2.5;
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 2 });
    // the scene's depth, for the particles' soft edges and the heat shimmer. Read while the
    // particles draw, it must not be the buffer they draw into: only safe multisampled.
    const soft = !!fx && renderer.capabilities.maxSamples > 0;
    if (soft) rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.addPass(new SceneFXPass(scene, camera, fx && fx.fxScene, soft));
    this.haze = soft && !touch ? new HazePass(camera, fx) : null;
    if (this.haze) this.composer.addPass(this.haze);
    this.ao = new GameAO(scene, camera, Math.floor(size.x / 2), Math.floor(size.y / 2), undefined, { radius: 2.2, distanceExponent: 1.5, thickness: 2.5, scale: 1.7, samples: 12 }, { samples: 12, rings: 2, radius: 6 });
    this.ao.blendIntensity = 1;
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / this.bloomDiv, size.y / this.bloomDiv), 0.55, 0.6, 0.92);
    this.composer.addPass(this.bloom);
    this.look = new LookPass(renderer);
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
