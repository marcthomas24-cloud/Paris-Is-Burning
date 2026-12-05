// Street grime: what a night of rioting leaves on the ground. Broken glass, litter, flyers,
// cans, bricks, oil and wet stains, scorch marks, skid marks and chewing gum, scattered over
// a level's walkable rectangles. Mostly flat decals from one canvas atlas, plus small 3D
// pieces (glass shards that catch the light, cans, cups, paper balls, broken bricks).
//
// Everything is built on the art upgrade's own random stream (artQuietly) and placed by a
// generator of its own, so seeded runs are unchanged. Each call adds three merged meshes to
// `parent` (decals, glass, litter) and nothing else: no colliders, no gameplay.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry } from './textures.js';
import { artQuietly } from './world.js';

// ------------------------------------------------------------------ the decal atlas
// 4 x 4 cells of 256 px. Row 0: glass (three clusters) and cigarette ends; row 1: paper,
// flyers, wrappers, dead leaves; row 2: oil, wet patch, scorch, spill; row 3: gum, mud,
// skid mark, ash.
const CELL = 256, N = 4;
export const GRIME = {
  glass: [[0, 0], [1, 0], [2, 0]], butts: [[3, 0]],
  paper: [[0, 1]], flyers: [[1, 1]], wrappers: [[2, 1]], leaves: [[3, 1]],
  oil: [[0, 2]], wet: [[1, 2]], scorch: [[2, 2]], spill: [[3, 2]],
  gum: [[0, 3]], mud: [[1, 3]], skid: [[2, 3]], ash: [[3, 3]],
};
// cells drawn wet or glassy: low roughness, so they pick up the sky and the street lights
const GLOSSY = new Set(['0,0', '1,0', '2,0', '0,2', '1,2']);

let atlas = null;
function grimeAtlas() {
  if (atlas) return atlas;
  const rnd = mulberry(6061);
  const S = CELL * N;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const R = (a, b) => a + (b - a) * rnd();
  const poly = (cx, cy, r, n, jit) => { x.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + R(-jit, jit), rr = r * R(0.45, 1); i ? x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.closePath(); };
  const blob = (cx, cy, r, col, soft = 0.6) => { const g = x.createRadialGradient(cx, cy, r * (1 - soft), cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
  const cell = (cx, cy, fn) => { x.save(); x.translate(cx * CELL, cy * CELL); x.beginPath(); x.rect(0, 0, CELL, CELL); x.clip(); fn(); x.restore(); };
  const M = CELL / 2;

  // glass clusters: big shards near the middle, a spray of splinters round them
  const glass = (tint, n) => {
    for (let i = 0; i < n; i++) {
      const d = Math.pow(rnd(), 1.6) * 110, a = rnd() * 7, cx = M + Math.cos(a) * d, cy = M + Math.sin(a) * d;
      const r = (1 - d / 130) * R(5, 22) + 2;
      poly(cx, cy, r, 3 + Math.floor(rnd() * 3), 0.9);
      const t = tint[Math.floor(rnd() * tint.length)];
      x.fillStyle = `rgba(${t},${R(0.35, 0.7)})`; x.fill();
      x.strokeStyle = `rgba(255,255,255,${R(0.5, 0.95)})`; x.lineWidth = R(0.8, 1.8); x.stroke();
    }
    for (let i = 0; i < n * 3; i++) { const d = R(10, 125), a = rnd() * 7; x.fillStyle = `rgba(235,250,255,${R(0.4, 0.9)})`; x.fillRect(M + Math.cos(a) * d, M + Math.sin(a) * d, R(1, 3), R(1, 3)); }
  };
  cell(0, 0, () => glass(['200,225,230', '220,240,240', '180,205,215'], 70));
  cell(1, 0, () => glass(['205,230,228', '235,245,245'], 45));
  cell(2, 0, () => glass(['60,110,55', '110,70,30', '90,140,80', '200,225,230'], 55)); // bottles
  cell(3, 0, () => {
    for (let i = 0; i < 26; i++) { // cigarette ends, filters and a few caps
      x.save(); x.translate(R(15, 240), R(15, 240)); x.rotate(rnd() * 7);
      if (rnd() < 0.88) { x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(-9, -2, 20, 6); x.fillStyle = '#e9e5da'; x.fillRect(-10, -3, 13, 5); x.fillStyle = '#c98a43'; x.fillRect(3, -3, 7, 5); x.fillStyle = '#555'; x.fillRect(-11, -3, 2, 5); }
      else { x.fillStyle = 'rgba(0,0,0,0.3)'; x.beginPath(); x.arc(1.5, 1.5, 6.5, 0, 7); x.fill(); x.fillStyle = ['#a8a8a8', '#9a8a50', '#7a3030'][Math.floor(rnd() * 3)]; x.beginPath(); x.arc(0, 0, 6, 0, 7); x.fill(); }
      x.restore();
    }
    for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(60,58,55,${R(0.2, 0.5)})`; x.fillRect(R(0, 256), R(0, 256), 1.5, 1.5); } // ash
  });
  // paper: crumpled sheets and receipts, with a contact shadow
  cell(0, 1, () => {
    for (let i = 0; i < 7; i++) {
      const cx = R(40, 216), cy = R(40, 216), r = R(16, 38);
      x.save(); x.translate(3, 4); poly(cx, cy, r, 7, 0.4); x.fillStyle = 'rgba(0,0,0,0.35)'; x.fill(); x.restore();
      poly(cx, cy, r, 7, 0.4); const v = Math.floor(R(170, 215)); x.fillStyle = `rgb(${v},${v - 4},${v - 12})`; x.fill();
      x.strokeStyle = 'rgba(90,85,75,0.5)'; x.lineWidth = 1;
      for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(cx + R(-r, r) * 0.6, cy + R(-r, r) * 0.6); x.lineTo(cx + R(-r, r) * 0.6, cy + R(-r, r) * 0.6); x.stroke(); }
    }
  });
  // flyers and tracts: printed sheets, some trodden on
  cell(1, 1, () => {
    for (let i = 0; i < 6; i++) {
      x.save(); x.translate(R(50, 206), R(50, 206)); x.rotate(rnd() * 7);
      const w = R(44, 62), h = w * 1.4, bg = ['#d8d4c8', '#d8bc34', '#c84034', '#d8d4c8', '#bccad4'][Math.floor(rnd() * 5)];
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(-w / 2 + 2, -h / 2 + 3, w, h);
      x.fillStyle = bg; x.fillRect(-w / 2, -h / 2, w, h);
      x.fillStyle = bg === '#e8463a' ? '#fff' : '#1a1a1a'; x.fillRect(-w / 2 + 5, -h / 2 + 6, w - 10, h * 0.16);
      x.fillStyle = 'rgba(30,30,30,0.6)'; for (let k = 0; k < 6; k++) x.fillRect(-w / 2 + 6, -h / 2 + h * 0.3 + k * h * 0.1, (w - 12) * R(0.5, 1), 2);
      if (rnd() < 0.6) { x.fillStyle = 'rgba(60,50,40,0.35)'; x.beginPath(); x.ellipse(R(-8, 8), R(-10, 10), 12, 22, R(0, 3), 0, 7); x.fill(); } // footprint
      x.restore();
    }
  });
  // wrappers: flattened cups, crisp packets, a squashed can
  cell(2, 1, () => {
    for (let i = 0; i < 6; i++) {
      x.save(); x.translate(R(40, 216), R(40, 216)); x.rotate(rnd() * 7);
      const k = i % 3;
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(-18, -12, 40, 28);
      if (k === 0) { x.fillStyle = '#f2f0ea'; x.beginPath(); x.moveTo(-20, -14); x.lineTo(20, -10); x.lineTo(16, 12); x.lineTo(-16, 14); x.fill(); x.fillStyle = ['#b3121b', '#1b6e3a', '#d4a017'][Math.floor(rnd() * 3)]; x.fillRect(-6, -10, 12, 22); }
      else if (k === 1) { x.fillStyle = ['#d23a2a', '#2a64c8', '#e6b41e', '#7a2ac8'][Math.floor(rnd() * 4)]; poly(0, 0, 22, 6, 0.3); x.fill(); x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(-12, -4, 18, 4); }
      else { x.fillStyle = '#c8c8cc'; x.beginPath(); x.ellipse(0, 0, 20, 9, 0, 0, 7); x.fill(); x.fillStyle = ['#c0151b', '#1a5fb4', '#2b8a3e'][Math.floor(rnd() * 3)]; x.fillRect(-10, -7, 14, 14); }
      x.restore();
    }
  });
  // dead plane leaves, blown into drifts
  cell(3, 1, () => {
    for (let i = 0; i < 22; i++) {
      x.save(); x.translate(R(20, 236), R(20, 236)); x.rotate(rnd() * 7); const s = R(0.6, 1.2); x.scale(s, s);
      x.fillStyle = ['#8a6a2c', '#a07a34', '#6e5226', '#b08a3e', '#5a4a26'][Math.floor(rnd() * 5)];
      x.beginPath(); x.moveTo(0, -16); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k / 4) * Math.PI - Math.PI / 2; x.lineTo(Math.cos(a) * 16, Math.sin(a) * 14 - 2); x.lineTo(Math.cos(a + 0.35) * 8, Math.sin(a + 0.35) * 7); } x.closePath(); x.fill();
      x.strokeStyle = 'rgba(50,35,15,0.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 12); x.lineTo(0, -12); x.stroke();
      x.restore();
    }
  });
  // oil: dark core with a faint rainbow rim
  cell(0, 2, () => {
    for (let i = 0; i < 4; i++) blob(M + R(-40, 40), M + R(-40, 40), R(40, 80), 'rgba(12,12,14,0.55)', 0.7);
    const g = x.createRadialGradient(M, M, 70, M, M, 110); g.addColorStop(0, 'rgba(90,40,120,0)'); g.addColorStop(0.5, 'rgba(60,120,110,0.12)'); g.addColorStop(1, 'rgba(140,110,40,0)');
    x.fillStyle = g; x.fillRect(0, 0, CELL, CELL);
  });
  // wet patch: soft dark irregular blot
  cell(1, 2, () => { for (let i = 0; i < 14; i++) blob(M + R(-60, 60), M + R(-50, 50), R(25, 60), 'rgba(15,17,20,0.32)', 0.9); });
  // scorch: black centre, brown edge, ash flecks (a burnt bin, a petrol bomb)
  cell(2, 2, () => {
    for (let i = 0; i < 6; i++) blob(M + R(-25, 25), M + R(-25, 25), R(50, 105), 'rgba(8,6,5,0.5)', 0.8);
    for (let i = 0; i < 8; i++) blob(M + R(-70, 70), M + R(-70, 70), R(15, 35), 'rgba(70,45,25,0.25)', 0.9);
    for (let i = 0; i < 220; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '200,200,195' : '30,28,26'},${R(0.3, 0.7)})`; x.fillRect(R(30, 226), R(30, 226), R(1, 3.5), R(1, 3.5)); }
  });
  // spilt drink: amber splash with droplets
  cell(3, 2, () => {
    blob(M, M, 60, 'rgba(70,45,15,0.4)', 0.5);
    for (let i = 0; i < 30; i++) { const a = rnd() * 7, d = R(55, 115); blob(M + Math.cos(a) * d, M + Math.sin(a) * d, R(3, 10), 'rgba(70,45,15,0.45)', 0.4); }
  });
  // chewing gum: flattened grey-black dots
  cell(0, 3, () => { for (let i = 0; i < 70; i++) { const r = R(2.5, 7); x.fillStyle = `rgba(${Math.floor(R(40, 90))},${Math.floor(R(40, 88))},${Math.floor(R(40, 85))},${R(0.5, 0.85)})`; x.beginPath(); x.ellipse(R(10, 246), R(10, 246), r, r * R(0.7, 1), rnd() * 3, 0, 7); x.fill(); } });
  // mud and footprints
  cell(1, 3, () => {
    for (let i = 0; i < 10; i++) blob(M + R(-60, 60), M + R(-60, 60), R(18, 45), 'rgba(60,45,30,0.3)', 0.8);
    for (let i = 0; i < 9; i++) { x.save(); x.translate(40 + i * 22, M + (i % 2 ? 14 : -14)); x.fillStyle = 'rgba(45,35,25,0.45)'; x.beginPath(); x.ellipse(0, 0, 10, 5, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(-14, 0, 5, 4, 0, 0, 7); x.fill(); x.restore(); }
  });
  // skid marks: two rubber strips along the cell (stretched along a road)
  cell(2, 3, () => {
    for (const cx of [70, 186]) { const g = x.createLinearGradient(cx - 28, 0, cx + 28, 0); g.addColorStop(0, 'rgba(10,10,10,0)'); g.addColorStop(0.3, 'rgba(10,10,10,0.5)'); g.addColorStop(0.7, 'rgba(10,10,10,0.5)'); g.addColorStop(1, 'rgba(10,10,10,0)'); x.fillStyle = g; x.fillRect(cx - 28, 0, 56, CELL); }
    x.globalCompositeOperation = 'destination-out'; const g = x.createLinearGradient(0, 0, 0, CELL); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.15, 'rgba(0,0,0,0)'); g.addColorStop(0.85, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); x.fillStyle = g; x.fillRect(0, 0, CELL, CELL); x.globalCompositeOperation = 'source-over';
  });
  // ash and charred paper
  cell(3, 3, () => {
    for (let i = 0; i < 5; i++) blob(M + R(-50, 50), M + R(-50, 50), R(30, 60), 'rgba(55,52,50,0.3)', 0.9);
    for (let i = 0; i < 14; i++) { poly(R(30, 226), R(30, 226), R(6, 16), 5, 0.6); x.fillStyle = rnd() < 0.5 ? 'rgba(25,22,20,0.8)' : 'rgba(150,145,138,0.7)'; x.fill(); }
  });

  // roughness: glassy and wet cells are smooth
  const rc = document.createElement('canvas'); rc.width = rc.height = S;
  const rx = rc.getContext('2d');
  for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++) { rx.fillStyle = GLOSSY.has(`${cx},${cy}`) ? 'rgb(40,40,40)' : 'rgb(235,235,235)'; rx.fillRect(cx * CELL, cy * CELL, CELL, CELL); }
  const t = (cv, srgb) => { const tx = new THREE.CanvasTexture(cv); if (srgb) tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.needsUpdate = true; return tx; };
  atlas = { map: t(c, true), roughness: t(rc, false) };
  return atlas;
}

let mats = null;
function grimeMaterials() {
  if (mats) return mats;
  const a = grimeAtlas();
  mats = {
    // flat decals: blended over the ground, never writing depth, drawn just above it
    decal: new THREE.MeshStandardMaterial({ map: a.map, roughnessMap: a.roughness, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    // shards and bottles: clear glass that flashes in the lights
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.6, envMapIntensity: 2.2, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    // cans, cups, paper balls, broken bricks
    litter: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }),
  };
  mats.decal.name = 'grimeDecal';
  return mats;
}

// ------------------------------------------------------------------ scattering
// rects: [[x0, z0, x1, z1], ...] where people walk; heightAt(x, z): the ground's height there.
// opts.density scales everything (1 = a street after a night of rioting).
export function scatterGrime(parent, rects, heightAt, seed, opts = {}) {
  return artQuietly(() => build(parent, rects, heightAt, seed, opts));
}

function build(parent, rects, heightAt, seed, opts) {
  const rng = mulberry(seed), R = (a, b) => a + (b - a) * rng(), pick = (a) => a[Math.floor(rng() * a.length)];
  const dens = opts.density ?? 1, M = grimeMaterials();
  const decals = [], glass = [], litter = [];
  const col = new THREE.Color();
  const inRects = (x, z) => rects.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);

  // a flat decal of `kind`, size w x d, turned by ry. Skipped where it would straddle a kerb.
  const decal = (kind, x, z, w, d, ry) => {
    const h = heightAt(x, z), c = Math.cos(ry), s = Math.sin(ry);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = x + (u * w * c + v * d * s) / 2, pz = z + (-u * w * s + v * d * c) / 2;
      if (heightAt(px, pz) !== h || !inRects(px, pz)) return false;
    }
    const [cx, cy] = pick(GRIME[kind]);
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.rotateY(ry); g.translate(x, h + 0.012, z);
    const uv = g.attributes.uv, u0 = cx / N, v0 = 1 - (cy + 1) / N, m = 0.004;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + m + uv.getX(i) * (1 / N - 2 * m), v0 + m + uv.getY(i) * (1 / N - 2 * m));
    decals.push(g);
    return true;
  };
  const tint = (g, hex, jit = 0.08) => {
    col.set(hex); col.offsetHSL(0, 0, R(-jit, jit));
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  // a solid piece: non-indexed, no uvs, coloured, turned and set on the ground
  const piece = (list, g, hex, x, z, lift, ry, rx = 0, rz = 0) => {
    let p = g.index ? g.toNonIndexed() : g; if (p !== g) g.dispose();
    p.deleteAttribute('uv');
    p.rotateX(rx); p.rotateZ(rz); p.rotateY(ry); p.translate(x, heightAt(x, z) + lift, z);
    list.push(tint(p, hex));
  };
  // a scatter of glass shards: small flat triangles, a little tilted
  const shards = (x, z, r, n) => {
    const h = heightAt(x, z), pos = [], nor = [], cols = [];
    for (let i = 0; i < n; i++) {
      const d = Math.pow(rng(), 1.5) * r, a = rng() * 7, sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d;
      if (heightAt(sx, sz) !== h || !inRects(sx, sz)) continue;
      const sz0 = R(0.03, 0.11), base = rng() * 7, tilt = R(-0.35, 0.35);
      const v = [];
      for (let k = 0; k < 3; k++) { const b = base + (k / 3) * Math.PI * 2 + R(-0.6, 0.6), rr = sz0 * R(0.5, 1); v.push([sx + Math.cos(b) * rr, h + 0.006 + Math.max(0, Math.sin(b) * rr * tilt), sz + Math.sin(b) * rr]); }
      const e1 = new THREE.Vector3(v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]), e2 = new THREE.Vector3(v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]);
      const nn = e2.cross(e1).normalize(); if (nn.y < 0) nn.negate();
      col.set(rng() < 0.15 ? pick([0x3c7a3a, 0x7a4a1c]) : 0xd8ece8);
      for (const p of v) { pos.push(...p); nor.push(nn.x, nn.y, nn.z); cols.push(col.r, col.g, col.b); }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    glass.push(g);
  };
  const bottle = (x, z) => {
    const g = new THREE.CylinderGeometry(0.034, 0.034, 0.2, 7); const nk = new THREE.CylinderGeometry(0.013, 0.03, 0.09, 6); nk.translate(0, 0.145, 0);
    const hex = pick([0x2f5a2a, 0x5a3412, 0x9fb8b0]);
    const ry = rng() * 7;
    piece(glass, g, hex, x, z, 0.034, ry, 0, Math.PI / 2); piece(glass, nk, hex, x, z, 0.034, ry, 0, Math.PI / 2);
  };
  const can = (x, z) => {
    const g = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 8);
    if (rng() < 0.5) g.scale(1, 0.55, 1.25); // crushed
    piece(litter, g, pick([0xb3121b, 0xb9b9be, 0x1d5fb0, 0x2b8a3e, 0xd8a01a]), x, z, 0.03, rng() * 7, 0, Math.PI / 2);
  };
  const cup = (x, z) => piece(litter, new THREE.CylinderGeometry(0.045, 0.033, 0.1, 8, 1, true), pick([0xf2f0ea, 0xf2f0ea, 0xb3121b]), x, z, 0.04, rng() * 7, 0, Math.PI / 2 + R(-0.2, 0.2));
  const paperBall = (x, z) => { const g = new THREE.IcosahedronGeometry(R(0.04, 0.07), 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * R(0.8, 1.2), p.getY(i) * R(0.7, 1.1), p.getZ(i) * R(0.8, 1.2)); piece(litter, g, pick([0xe8e6df, 0xd9d4c4, 0xf2d43a]), x, z, 0.035, rng() * 7); };
  const brick = (x, z) => { const s = R(0.5, 1); piece(litter, new THREE.BoxGeometry(0.2 * s, 0.065, 0.1 * s), pick([0x8a3b28, 0x7a6e62, 0x5c5650, 0x9a4a30]), x, z, 0.032, rng() * 7, 0, R(-0.15, 0.15)); };

  for (const [x0, z0, x1, z1] of rects) {
    const area = (x1 - x0) * (z1 - z0);
    const at = () => [R(x0, x1), R(z0, z1)];
    // the aftermath of something: a smashed window, a fight, a burnt bin. Glass, bricks,
    // cans and paper round one spot.
    const spots = Math.round((area / 140) * dens);
    for (let i = 0; i < spots; i++) {
      const [sx, sz] = at(), r = R(2, 4.5);
      const near = () => { const a = rng() * 7, d = Math.sqrt(rng()) * r; return [sx + Math.cos(a) * d, sz + Math.sin(a) * d]; };
      for (let k = 0, n = 2 + Math.floor(rng() * 4); k < n; k++) { const [x, z] = near(), s = R(0.8, 1.6); if (decal('glass', x, z, s, s, rng() * 7)) shards(x, z, s * 0.6, 6 + Math.floor(rng() * 8)); }
      for (let k = 0, n = 3 + Math.floor(rng() * 4); k < n; k++) { const [x, z] = near(), s = R(0.9, 1.5); decal(pick(['paper', 'flyers', 'flyers', 'wrappers']), x, z, s, s, rng() * 7); }
      for (let k = 0, n = 1 + Math.floor(rng() * 5); k < n; k++) { const [x, z] = near(); if (inRects(x, z)) brick(x, z); }
      for (let k = 0, n = 1 + Math.floor(rng() * 4); k < n; k++) { const [x, z] = near(); if (inRects(x, z)) pick([bottle, can, cup, paperBall])(x, z); }
      if (rng() < 0.3) { const s = R(1.6, 2.6); decal('scorch', sx, sz, s, s, rng() * 7); }
    }
    // everywhere: stains, litter and loose glass
    for (let i = 0, n = Math.round((area / 9) * dens); i < n; i++) { const [x, z] = at(), s = R(0.8, 2.2); decal(pick(['wet', 'wet', 'oil', 'spill', 'gum', 'mud', 'ash']), x, z, s, s * R(0.7, 1.3), rng() * 7); }
    for (let i = 0, n = Math.round((area / 7) * dens); i < n; i++) { const [x, z] = at(), k = pick(['paper', 'flyers', 'wrappers', 'butts', 'leaves', 'paper']), s = k === 'butts' ? R(0.35, 0.6) : R(0.7, 1.4); decal(k, x, z, s, s, rng() * 7); }
    for (let i = 0, n = Math.round((area / 22) * dens); i < n; i++) { const [x, z] = at(), s = R(0.6, 1.3); if (decal('glass', x, z, s, s, rng() * 7)) shards(x, z, s * 0.5, 4 + Math.floor(rng() * 6)); }
    for (let i = 0, n = Math.round((area / 11) * dens); i < n; i++) { const [x, z] = at(); pick([can, can, cup, paperBall, paperBall, bottle, brick])(x, z); }
    // the gutters: litter, leaves and cigarette ends washed against the kerbs
    for (let i = 0, n = Math.round((area / 3) * dens); i < n; i++) {
      const [x, z] = at(), h = heightAt(x, z);
      if (h !== 0 || ![[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([dx, dz]) => heightAt(x + dx, z + dz) > h)) continue;
      const k = pick(['leaves', 'paper', 'butts', 'wrappers', 'leaves', 'mud']), s = R(0.4, 0.75);
      decal(k, x, z, s, s, rng() * 7);
      if (rng() < 0.18) pick([can, cup, paperBall, bottle])(x, z);
    }
    // skid marks where cars can go
    for (let i = 0, n = Math.round((area / 400) * dens); i < n; i++) { const [x, z] = at(); if (heightAt(x, z) === 0) decal('skid', x, z, R(1.4, 1.9), R(4, 9), (x1 - x0 > z1 - z0 ? Math.PI / 2 : 0) + R(-0.25, 0.25)); }
  }

  const out = [];
  const mesh = (list, mat, name) => {
    if (!list.length) return;
    const g = mergeGeometries(list, false); list.forEach((x) => x.dispose());
    if (!g) { console.warn('grime merge failed', name); return; }
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false;
    if (mat === M.decal) m.renderOrder = 1; // after the ground, before the glass
    parent.add(m); out.push(m);
  };
  mesh(decals, M.decal, 'grime:decals');
  mesh(glass, M.glass, 'grime:glass');
  mesh(litter, M.litter, 'grime:litter');
  return out;
}
