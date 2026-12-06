// Procedural vehicles (art upgrade, slice 7). Each body is lofted from cross-sections rather
// than extruded from a side view: the bodywork is rounded in plan (nose and tail curve round
// the corners), barrels out along the sides and tucks under, and rolls over its shoulders onto
// a crowned bonnet. The wheel wells are cut through the loft and lined in black. A car's
// glasshouse is a second loft, narrower towards the roof (tumblehome), with flush glass
// framed in black. Its pillars are body colour (the B pillar black). Lights, grille, plates,
// shut lines and handles are thin patches laid onto the finished surface by casting rays at it,
// so they follow its curves. The wheels have turned tyres and spoked rims.
//
// Parts are returned in vehicle space (front towards +z, ground at y = 0) as
// [materialKey, indexed geometry] pairs, so the world can merge them into its per-material
// batches. Each shape is built once per type and cloned after that.
//
// Seeded runs: three.js gives every geometry a random uuid, drawn from Math.random. The new
// builders run on the art stream (artQuietly), and each call then draws exactly as many numbers
// from the caller's stream as the old builders did, so nothing after a vehicle moves.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { artQuietly } from './world.js';

// Car types, loosely after common French cars (city car, hatchback, saloon, estate).
const CAR_TYPES = {
  city: { L: 3.65, W: 1.66, wb: 2.36, fo: 0.68, H: 1.5, hood: 0.72, ws: 0.72, belt: 0.95, wr: 0.29, tail: 'hatch', roofRear: 0.5 },
  hatch: { L: 4.05, W: 1.76, wb: 2.56, fo: 0.84, H: 1.46, hood: 0.92, ws: 0.78, belt: 0.93, wr: 0.31, tail: 'hatch', roofRear: 0.58 },
  sedan: { L: 4.6, W: 1.8, wb: 2.72, fo: 0.92, H: 1.44, hood: 1.12, ws: 0.82, belt: 0.92, wr: 0.32, tail: 'sedan', roofRear: 1.2 },
  estate: { L: 4.6, W: 1.8, wb: 2.75, fo: 0.9, H: 1.5, hood: 1.05, ws: 0.8, belt: 0.93, wr: 0.32, tail: 'estate', roofRear: 0.22 },
};
const CAR_WEIGHTS = [['hatch', 0.4], ['city', 0.25], ['sedan', 0.2], ['estate', 0.15]];

// Deterministic per-position choice: vehicles must not draw from the world's random
// stream, so the rest of the street layout stays exactly where it was.
export function hash2(x, z) { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); }
export function carTypeAt(x, z) {
  let r = hash2(x, z), acc = 0;
  for (const [k, w] of CAR_WEIGHTS) { acc += w; if (r < acc) return k; }
  return 'hatch';
}

// Math.random draws per call of the old (extruded) builders: one uuid (four draws) per
// geometry they made. Drawn again here so seeded runs replay as before.
const LEGACY_DRAWS = { car: 204, carBurnt: 100, civ: 152, service: 136 };
function drawLegacy(n) { for (let i = 0; i < n; i++) Math.random(); }
// The old vans came in this many parts. Callers that turn each part into a geometry of their
// own (Level 3's transfer van and crew van, Level 5's fire engine) draw one uuid per part, so a
// van's parts are merged per material and padded to the old count with empty geometries.
const LEGACY_VAN_PARTS = { civ: 33, service: 31 };

const BODY = '#body'; // stands for the body material until a prototype is cloned
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const roundUp = (e) => Math.sqrt(Math.max(0, 1 - (1 - clamp(e, 0, 1)) ** 2)); // quarter circle, 0 -> 1
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function indexed(g) {
  if (!g.index) { const n = g.attributes.position.count; const idx = new Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(idx); }
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  return g;
}

// turn a geometry inside out (it is seen from within: wheel-arch liners)
function inside(g) {
  const idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return g;
}

// ---------------------------------------------------------------- surfaces
// Rows of points (all rows the same length, each a closed loop) -> one smooth surface, split
// into parts by classify(row, segment, centre) -> material key (null leaves the quad out).
// Normals are smoothed over the whole surface before it is split, so material changes don't
// show a crease.
function loftSurface(rows, classify, parts) {
  const R = rows.length, M = rows[0].length, n = R * M;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < M; j++) {
    const p = rows[i][j], k = i * M + j;
    pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
    uv[k * 2] = i / (R - 1); uv[k * 2 + 1] = j / M;
    cx += p[0]; cy += p[1]; cz += p[2];
  }
  cx /= n; cy /= n; cz /= n;
  const quads = [], all = [];
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < M; j++) {
    const j2 = (j + 1) % M, q = [i * M + j, i * M + j2, (i + 1) * M + j2, (i + 1) * M + j, i, j];
    quads.push(q); all.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(all); g.computeVertexNormals();
  const nrm = g.attributes.normal.array;
  g.dispose();
  // wound outwards? (the shapes are convex enough for their centroid to tell)
  let s = 0;
  for (let k = 0; k < n; k++) s += (pos[k * 3] - cx) * nrm[k * 3] + (pos[k * 3 + 1] - cy) * nrm[k * 3 + 1] + (pos[k * 3 + 2] - cz) * nrm[k * 3 + 2];
  const flip = s < 0;
  if (flip) for (let k = 0; k < nrm.length; k++) nrm[k] = -nrm[k];
  const groups = new Map();
  for (const [a, b, c, d, i, j] of quads) {
    const cen = [0, 1, 2].map((e) => (pos[a * 3 + e] + pos[b * 3 + e] + pos[c * 3 + e] + pos[d * 3 + e]) / 4);
    const key = classify(i, j, cen);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    const t = groups.get(key);
    if (flip) t.push(a, c, b, a, d, c); else t.push(a, b, c, a, c, d);
  }
  for (const [key, tri] of groups) {
    const map = new Map(), P = [], N = [], U = [], I = [];
    for (const v of tri) {
      let k = map.get(v);
      if (k === undefined) { k = map.size; map.set(v, k); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]); U.push(uv[v * 2], uv[v * 2 + 1]); }
      I.push(k);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I);
    parts.push([key, geo]);
  }
}

// A thin patch laid onto the surface: rays from the plane through `o` (axes U, V) along D,
// over the quadrilateral `c` ([u, v] corners in order), each point lifted `off` off the surface.
const _rc = new THREE.Raycaster();
function patch(targets, o, U, V, D, c, nu, nv, off, flipU = false) {
  const P = [], UV = [], I = [], pt = new THREE.Vector3();
  let lastD = 1;
  for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) {
    const s = a / nu, t = b / nv;
    const u = (1 - s) * (1 - t) * c[0][0] + s * (1 - t) * c[1][0] + s * t * c[2][0] + (1 - s) * t * c[3][0];
    const v = (1 - s) * (1 - t) * c[0][1] + s * (1 - t) * c[1][1] + s * t * c[2][1] + (1 - s) * t * c[3][1];
    pt.copy(o).addScaledVector(U, u).addScaledVector(V, v);
    _rc.set(pt, D);
    const hit = _rc.intersectObjects(targets, false)[0];
    let p;
    if (hit) { lastD = hit.distance; p = hit.point.clone().addScaledVector(hit.normal || D.clone().negate(), off); }
    else p = pt.clone().addScaledVector(D, lastD - off);
    P.push(p.x, p.y, p.z); UV.push(flipU ? 1 - s : s, t);
  }
  for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) {
    const i0 = b * (nu + 1) + a, i1 = i0 + 1, i2 = i0 + nu + 2, i3 = i0 + nu + 1;
    I.push(i0, i1, i2, i0, i2, i3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  // face back along the rays, towards whoever looks at it
  const n0 = new THREE.Vector3().fromArray(g.attributes.normal.array, 0);
  let sum = 0; const na = g.attributes.normal.array;
  for (let k = 0; k < na.length; k += 3) sum += na[k] * D.x + na[k + 1] * D.y + na[k + 2] * D.z;
  if (sum > 0 || (sum === 0 && n0.dot(D) > 0)) inside(g);
  return g;
}

function targetsOf(parts) {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  return parts.map(([, g]) => new THREE.Mesh(g, m));
}

// patch helpers for the four faces of a vehicle
function faces(targets, f, W) {
  const X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1);
  return {
    // (u runs left to right as seen from in front of the face: +x at the front, -x at the rear)
    front: (c, nu, nv, off) => patch(targets, V3(0, 0, f + 2), X, Y, V3(0, 0, -1), c, nu, nv, off),
    rear: (c, nu, nv, off) => patch(targets, V3(0, 0, -f - 2), X, Y, V3(0, 0, 1), c, nu, nv, off, true),
    side: (sx, c, nu, nv, off) => patch(targets, V3(sx * (W + 2), 0, 0), Z, Y, V3(-sx, 0, 0), c, nu, nv, off),
    along: (o, U, V, D, c, nu, nv, off) => patch(targets, o, U, V, D, c, nu, nv, off),
  };
}
const mirrorX = (c) => c.map(([u, v]) => [-u, v]).reverse();
const grow = (c, e) => { const cu = c.reduce((s, p) => s + p[0], 0) / c.length, cv = c.reduce((s, p) => s + p[1], 0) / c.length; return c.map(([u, v]) => [u + Math.sign(u - cu) * e, v + Math.sign(v - cv) * e]); };

// ---------------------------------------------------------------- lower body
// The body below the windows, lofted along z. S describes it: length 2f, half width W/2,
// plan rounding over bF / bR at the ends (superellipse exponents pF / pR), top line yTop(z),
// underside y0(z) (rising through the wheel arches), side barrel sideK(y), shoulder radius rs.
function arches(S) { return S.axles.map((za) => [za, S.ar]); }

function hwAt(S, z) {
  const W2 = S.W / 2;
  if (z > S.f - S.bF) { const s = clamp((z - (S.f - S.bF)) / S.bF, 0, 1); return W2 * Math.max(0, 1 - s ** S.pF) ** (1 / S.pF); }
  if (z < -S.f + S.bR) { const s = clamp((-S.f + S.bR - z) / S.bR, 0, 1); return W2 * Math.max(0, 1 - s ** S.pR) ** (1 / S.pR); }
  return W2;
}

function y0At(S, z) {
  let y = S.yb;
  for (const za of S.axles) { const d = z - za; if (Math.abs(d) < S.ar) y = Math.max(y, S.yb + Math.sqrt(S.ar * S.ar - d * d) * (S.wr + S.ar - S.yb) / S.ar); }
  const dF = S.f - z, dR = z + S.f;
  if (dF < S.tipF[0]) y = Math.max(y, S.yb + (S.tipF[1] - S.yb) * (1 - dF / S.tipF[0]) ** 2);
  if (dR < S.tipR[0]) y = Math.max(y, S.yb + (S.tipR[1] - S.yb) * (1 - dR / S.tipR[0]) ** 2);
  return y;
}

function sectionZs(S) {
  const zs = [], K = 8;
  for (let k = K; k >= 1; k--) zs.push(-S.f + S.bR - S.bR * Math.sin((k / K) * Math.PI / 2) ** (2 / S.pR));
  let z = -S.f + S.bR; const end = S.f - S.bF;
  zs.push(z);
  const A = arches(S);
  while (z < end - 1e-4) {
    const inArch = A.some(([za, ar]) => Math.abs(z - za) < ar + 0.03);
    let st = inArch ? 0.085 : S.step;
    const slope = Math.abs(S.yTop(z + 0.01) - S.yTop(z - 0.01)) / 0.02;
    st = Math.min(st, 0.08 / Math.max(0.01, slope));
    for (const [za, ar] of A) { const a0 = za - ar - 0.03; if (z < a0 - 1e-4 && z + st > a0) st = a0 - z; }
    z = Math.min(end, z + Math.max(0.02, st));
    zs.push(z);
  }
  for (let k = 1; k <= K; k++) zs.push(S.f - S.bF + S.bF * Math.sin((k / K) * Math.PI / 2) ** (2 / S.pF));
  return zs;
}

// one cross-section: right half from the underside edge up the side, over the shoulder to the
// crown, then the left half back down; the last segment (left underside to right) is the floor
function section(S, z) {
  const hw = hwAt(S, z), y0 = y0At(S, z), yT = S.yTop(z);
  const rs = Math.min(S.rs, hw * 0.45, (yT - y0) * 0.35);
  const yS = yT - rs, ya = y0 + Math.min(0.03, (yS - y0) * 0.15);
  const half = [[hw * S.sideK(y0) * 0.9, y0], [hw * S.sideK(ya) * 0.975, ya]];
  for (const t of [0.22, 0.5, 0.78, 1]) { const y = lerp(ya, yS, t); half.push([hw * S.sideK(y), y]); }
  const xs = hw * S.sideK(yS), cxs = Math.max(0, xs - rs);
  for (const a of [Math.PI / 6, Math.PI / 3, Math.PI / 2]) half.push([cxs + rs * Math.cos(a), yS + rs * Math.sin(a)]);
  half.push([cxs * 0.5, yT + S.crown * 0.75], [0, yT + S.crown]);
  const loop = half.map(([x, y]) => [x, y, z]);
  for (let k = half.length - 2; k >= 0; k--) loop.push([-half[k][0], half[k][1], z]);
  return loop;
}

function lowerBody(S, classify, parts) {
  const zs = sectionZs(S), rows = zs.map((z) => section(S, z));
  const M = rows[0].length;
  loftSurface(rows, (i, j, c) => classify(j === M - 1, c), parts);
}

// ---------------------------------------------------------------- wheels
function wheel(parts, x, z, r, w, K) {
  const side = Math.sign(x), h = w / 2, rr = r * 0.64;
  const at = (g, dx = 0) => { g.translate(x + side * dx, r, z); return indexed(g); };
  if (!K.burnt) {
    // tyre: a rounded section turned round the axle
    const c = Math.min(0.045, h * 0.4);
    const prof = [[rr * 0.98, -h * 0.86], [r - c * 1.5, -h], [r - c * 0.45, -h + c * 0.45], [r, -h + c * 1.5], [r, h - c * 1.5], [r - c * 0.45, h - c * 0.45], [r - c * 1.5, h], [rr * 0.98, h * 0.86]]
      .map(([a, b]) => new THREE.Vector2(a, b));
    const t = new THREE.LatheGeometry(prof, 14); t.rotateZ(Math.PI / 2);
    parts.push(['tyre', at(t)]);
    // rim: a dished face with five dark openings between the spokes and a centre cap
    const face = new THREE.CylinderGeometry(rr, rr, 0.03, 12); face.rotateZ(Math.PI / 2); parts.push(['rim', at(face, h - 0.04)]);
    for (let k = 0; k < 5; k++) {
      const a0 = (k / 5) * Math.PI * 2 + 0.25, g = new THREE.RingGeometry(rr * 0.34, rr * 0.84, 3, 1, a0, (Math.PI * 2 / 5) * 0.56);
      g.rotateY(side * Math.PI / 2); parts.push(['plastic', at(g, h - 0.022)]);
    }
    const cap = new THREE.CylinderGeometry(r * 0.13, r * 0.15, 0.03, 10); cap.rotateZ(Math.PI / 2); parts.push(['rim', at(cap, h - 0.012)]);
  } else {
    // tyres burnt away: bare, rusted rims (the body sinks onto them)
    const rim = new THREE.CylinderGeometry(rr * 1.03, rr * 1.03, w * 0.8, 14); rim.rotateZ(Math.PI / 2); rim.translate(x, rr * 1.03, z); parts.push(['rust', indexed(rim)]);
    for (let k = 0; k < 5; k++) {
      const g = new THREE.RingGeometry(rr * 0.34, rr * 0.84, 3, 1, (k / 5) * Math.PI * 2 + 0.25, (Math.PI * 2 / 5) * 0.56);
      g.rotateY(side * Math.PI / 2); g.translate(x + side * (w * 0.4 + 0.004), rr * 1.03, z); parts.push(['charred', indexed(g)]);
    }
  }
}

// black liner inside a wheel arch, and a half disc behind the wheel so the arch reads as a well
function archLiner(parts, sx, za, S, K) {
  const r = S.wr + S.ar - S.yb, xi = S.W / 2 - 0.06;
  const liner = new THREE.CylinderGeometry(S.ar - 0.004, S.ar - 0.004, 0.36, 12, 1, true, 0, Math.PI);
  liner.rotateZ(Math.PI / 2); liner.scale(1, r / S.ar, 1); liner.translate(sx * (xi - 0.18), S.yb, za);
  parts.push([K.plastic, inside(indexed(liner))]);
  const back = new THREE.CircleGeometry(S.ar, 12, 0, Math.PI);
  back.scale(1, r / S.ar, 1); back.rotateY(sx * Math.PI / 2); back.translate(sx * (xi - 0.36), S.yb, za);
  parts.push([K.plastic, indexed(back)]);
}

// a rolled lip round a wheel arch, on the body side
function archLip(parts, sx, za, S, key) {
  const r = S.wr + S.ar - S.yb, pts = [];
  for (let k = 0; k <= 12; k++) {
    const a = Math.PI * (k / 12), y = S.yb + Math.sin(a) * r + 0.012, zz = za + Math.cos(a) * (S.ar + 0.012);
    pts.push(V3(sx * (hwAt(S, zz) * S.sideK(y) - 0.012), y, zz));
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, S.lip, 4, false);
  parts.push([key, indexed(g)]);
}

// ---------------------------------------------------------------- cars
function carSpec(T) {
  const { L, W, wb, fo, H, hood, belt, wr, tail } = T;
  const f = L / 2, fa = f - fo, ra = fa - wb, cowl = f - hood;
  const sedan = tail === 'sedan';
  const yN = belt - 0.25, yH = belt - 0.07, yB = belt + 0.02, yBR = belt + (sedan ? 0.07 : 0.05), yTl = belt - (sedan ? 0.1 : 0.15);
  const rn = 0.32, rt = sedan ? 0.2 : 0.16, tailStart = -f + rt;
  return {
    f, W, wr, ar: wr + 0.06, yb: 0.27, axles: [fa, ra], fa, ra, cowl,
    bF: L < 3.8 ? 0.4 : 0.45, pF: 3.2, bR: 0.36, pR: 3.4, rs: 0.09, crown: 0.03, lip: 0.022, step: 0.24,
    tipF: [0.38, 0.4], tipR: [0.32, 0.44],
    sideK: (y) => { const u = (y - 0.58) / 0.42; return 1 - 0.03 * u * u - (y < 0.35 ? (0.35 - y) * 0.25 : 0); },
    yTop: (z) => {
      const dF = f - z;
      if (dF < rn) return yN + (yH - yN) * roundUp(dF / rn);
      if (z > cowl) { const t = clamp((dF - rn) / (f - rn - cowl), 0, 1); return yH + (yB - yH) * t * t * (3 - 2 * t); }
      if (z > tailStart) return yB + (yBR - yB) * (cowl - z) / (cowl - tailStart);
      return yTl + (yBR - yTl) * roundUp((z + f) / rt);
    },
  };
}

function glasshouse(T, S, K, parts) {
  const { W, H, belt, ws, tail, roofRear } = T, f = S.f, cowl = S.cowl;
  const estate = tail === 'estate';
  const roofF = cowl - ws, roofR = -f + roofRear;
  const rearBase = tail === 'sedan' ? -f + 0.86 : estate ? -f + 0.1 : -f + 0.16;
  const ybot = belt - 0.03, ytop = H - 0.075, hw0 = (W / 2) * S.sideK(belt) - 0.1, tumble = 0.12;
  const rcTop = 0.3, zC = roofR + rcTop + 0.2 + (estate ? 0.45 : 0), zB = lerp(roofF - rcTop, zC, estate ? 0.36 : 0.42);
  const lv = [];
  const ys = [ybot, belt + 0.08];
  for (let k = 1; k <= 4; k++) ys.push(lerp(belt + 0.08, H - 0.13, k / 5));
  ys.push(H - 0.13, ytop);
  for (const y of ys) {
    const t = clamp((y - ybot) / (ytop - ybot), 0, 1);
    lv.push({ y, hw: hw0 - tumble * t ** 1.4, zF: lerp(cowl, roofF, t) + 0.1 * t * (1 - t), zR: lerp(rearBase, roofR, t) - (estate ? 0.02 : 0.08) * t * (1 - t), rc: lerp(0.2, rcTop, t) });
  }
  const top = lv[lv.length - 1];
  for (const [dy, sh] of [[0.03, 0.025], [0.055, 0.07], [0.07, 0.15]]) lv.push({ y: ytop + dy, hw: top.hw - sh, zF: top.zF - sh, zR: top.zR + sh, rc: top.rc });

  // right half of one level's plan: [x, z], with the label of the segment that follows
  const labs = [];
  const half = (L) => {
    const { hw, zF, zR, rc } = L, pts = [], lab = [];
    const fb = (x) => -0.05 * (x / hw) ** 2, rb = (x) => 0.04 * (x / hw) ** 2;
    pts.push([0, zF]); lab.push('ws');
    pts.push([(hw - rc) * 0.5, zF + fb((hw - rc) * 0.5)]); lab.push('ws');
    for (let k = 0; k <= 4; k++) {
      const a = (Math.PI / 2) * (1 - k / 4), x = hw - rc + rc * Math.cos(a);
      pts.push([x, zF - rc + rc * Math.sin(a) + fb(x)]);
      if (k < 4) lab.push((Math.PI / 2) * (1 - (k + 0.5) / 4) > 0.44 ? 'ws' : 'A');
    }
    const sA = zF - rc, side = [[lerp(sA, zB + 0.05, 0.5), 'g'], [zB + 0.05, 'B'], [zB - 0.05, 'g'], [lerp(zB - 0.05, zC, 0.5), 'g'], [zC, 'C']];
    if (estate) side.push([zC - 0.1, 'g']);
    lab.push('g');
    for (const [z, l] of side) { pts.push([hw, z]); lab.push(l); }
    for (let k = 0; k <= 4; k++) {
      const a = (Math.PI / 2) * (k / 4), x = hw - rc + rc * Math.cos(a);
      pts.push([x, zR + rc - rc * Math.sin(a) + rb(x)]);
      if (k < 4) lab.push((Math.PI / 2) * ((k + 0.5) / 4) < (estate ? 0.44 : 0.87) ? 'C' : 'rw');
    }
    lab.push('rw'); pts.push([(hw - rc) * 0.5, zR + rb((hw - rc) * 0.5)]);
    lab.push('rw'); pts.push([0, zR]);
    labs.length = 0; labs.push(...lab); // lab[i]: the segment from point i to point i + 1
    return pts;
  };
  const rows = [];
  let n = 0;
  for (const L of lv) {
    const h = half(L); n = h.length - 1;
    const loop = h.map(([x, z]) => [x, L.y, z]);
    for (let k = n - 1; k >= 1; k--) loop.push([-h[k][0], L.y, h[k][1]]);
    rows.push(loop);
  }
  const cap = [0, ytop + 0.078, (top.zF + top.zR) / 2];
  rows.push(rows[0].map(() => cap));
  const M = 2 * n, ri = (p) => (p <= n ? p : 2 * n - p);
  const G = ys.length - 2; // rows 1..G-1 are glass, row G-1.. frame
  loftSurface(rows, (i, j, c) => {
    const l = labs[Math.min(ri(j), ri((j + 1) % M))];
    const glassy = l === 'ws' || l === 'g' || l === 'rw';
    if (i === 0) return K.plastic;
    if (i < G) return glassy ? K.glass : l === 'B' ? K.plastic : K.body;
    if (i === G) return glassy || l === 'B' ? K.plastic : K.body;
    return K.rusty && i > G + 1 ? 'rust' : K.body;
  }, parts);
  return { hw0, zB, roofF, roofR };
}

function buildCar(type, burnt) {
  const T = CAR_TYPES[type] || CAR_TYPES.hatch;
  const S = carSpec(T), { f, W, wr, fa, ra, cowl } = S, belt = T.belt;
  const K = burnt
    ? { burnt, body: 'charred', plastic: 'charred', glass: 'burntGlass' }
    : { burnt, body: BODY, plastic: 'plastic', glass: 'glass' };
  const parts = [];
  // a burnt shell: the sides charred black, the roof, bonnet and boot burnt through to rust
  K.rusty = burnt;
  lowerBody(S, (floor, c) => {
    if (floor) return K.plastic;
    if (burnt && c[1] > S.yTop(c[2]) - 0.035 && Math.abs(c[0]) < hwAt(S, c[2]) * 0.8) return 'rust';
    if (c[1] < 0.37 && c[2] > fa + S.ar * 0.9) return K.plastic;          // front bumper's lower lip
    if (c[1] < 0.41 && c[2] < ra - S.ar * 0.9) return K.plastic;          // rear bumper's
    if (c[1] < S.yb + 0.065 && c[2] < fa - S.ar && c[2] > ra + S.ar) return K.plastic; // sills
    return K.body;
  }, parts);
  const lower = parts.slice();
  const G = glasshouse(T, S, K, parts);
  const P = faces(targetsOf(lower), f, W), W2 = W / 2;

  for (const sx of [-1, 1]) {
    for (const za of [fa, ra]) { archLiner(parts, sx, za, S, K); archLip(parts, sx, za, S, K.body); wheel(parts, sx * (W2 - 0.14), za, wr, 0.21, K); }
    // door mirrors
    const m = new THREE.SphereGeometry(1, 8, 5); m.scale(0.05, 0.065, 0.11); m.translate(sx * (G.hw0 + 0.1), belt + 0.13, cowl - 0.24); parts.push([K.body, indexed(m)]);
    parts.push([K.plastic, indexed(new THREE.BoxGeometry(0.1, 0.035, 0.06).translate(sx * (G.hw0 + 0.04), belt + 0.1, cowl - 0.2))]);
  }

  if (!burnt) {
    // lamps: lens on a black surround, the outer edge swept up
    const head = [[0.5 * W2, belt - 0.25], [0.92 * W2, belt - 0.21], [0.93 * W2, belt - 0.13], [0.52 * W2, belt - 0.16]];
    const tailL = [[0.56 * W2, belt - 0.22], [0.95 * W2, belt - 0.22], [0.95 * W2, belt - 0.07], [0.58 * W2, belt - 0.1]];
    for (const c of [head, mirrorX(head)]) { parts.push(['plastic', P.front(grow(c, 0.018), 4, 2, 0.006)]); parts.push(['headlight', P.front(c, 4, 2, 0.011)]); }
    for (const c of [tailL, mirrorX(tailL)]) { parts.push(['plastic', P.rear(grow(c, 0.015), 4, 2, 0.006)]); parts.push(['taillight', P.rear(c, 4, 2, 0.011)]); }
    for (const c of [[[0.74 * W2, 0.4], [0.9 * W2, 0.4], [0.9 * W2, 0.45], [0.74 * W2, 0.45]]]) for (const cc of [c, mirrorX(c)]) parts.push(['amber', P.front(cc, 2, 1, 0.01)]);
    // grille, with a bright strip along its top; number plates
    parts.push(['plastic', P.front([[-0.42 * W2, 0.49], [0.42 * W2, 0.49], [0.46 * W2, belt - 0.3], [-0.46 * W2, belt - 0.3]], 6, 2, 0.007)]);
    parts.push(['rim', P.front([[-0.46 * W2, belt - 0.315], [0.46 * W2, belt - 0.315], [0.46 * W2, belt - 0.295], [-0.46 * W2, belt - 0.295]], 6, 1, 0.01)]);
    parts.push(['plate', P.front([[-0.26, 0.35], [0.26, 0.35], [0.26, 0.46], [-0.26, 0.46]], 3, 1, 0.012)]);
    parts.push(['plate', P.rear([[-0.26, belt - 0.33], [0.26, belt - 0.33], [0.26, belt - 0.22], [-0.26, belt - 0.22]], 3, 1, 0.012)]);
    // shut lines (front door, between the doors, rear door) and door handles
    const yLo = S.yb + 0.08, yHi = belt - 0.03;
    const zFD = fa - S.ar - 0.07, zRD = ra + S.ar + 0.07;
    for (const sx of [-1, 1]) {
      for (const z of [zFD, G.zB, zRD]) parts.push(['plastic', P.side(sx, [[z - 0.006, yLo], [z + 0.006, yLo], [z + 0.006, yHi], [z - 0.006, yHi]], 1, 4, 0.003)]);
      for (const z of [G.zB + 0.09, zRD + 0.09]) parts.push(['plastic', P.side(sx, [[z, belt - 0.095], [z + 0.13, belt - 0.095], [z + 0.13, belt - 0.065], [z, belt - 0.065]], 2, 1, 0.008)]);
    }
  }
  const sink = burnt ? wr * 0.34 : 0; // burnt-out shells sit on their rims
  if (sink) for (const p of parts) p[1].translate(0, -sink, 0);
  return { parts, W, L: T.L, H: T.H - sink };
}

// ---------------------------------------------------------------- vans
// High-roof panel van (CRS / ambulance / fire service / tradesman): one loft, nose to roof.
function vanSpec() {
  const L = 5.5, W = 2.04, H = 2.5, wb = 3.45, fo = 0.82, wr = 0.36;
  const f = L / 2, fa = f - fo, ra = fa - wb;
  const yN = 0.85, yH = 1.1;
  return {
    L, W, H, f, wr, ar: wr + 0.08, yb: 0.36, axles: [fa, ra], fa, ra,
    bF: 0.38, pF: 3, bR: 0.1, pR: 5, rs: 0.1, crown: 0.025, lip: 0.03, step: 0.22,
    tipF: [0.3, 0.45], tipR: [0.12, 0.42],
    sideK: (y) => (y < 0.5 ? 1 - (0.5 - y) * 0.2 : y > 2.15 ? 1 - 0.14 * (y - 2.15) : 1),
    yTop: (z) => {
      const dF = f - z, dR = z + f;
      if (dF < 0.3) return yN + (yH - yN) * roundUp(dF / 0.3);
      if (dF < 0.82) return yH + (1.32 - yH) * (dF - 0.3) / 0.52;                 // bonnet
      if (dF < 1.42) return 1.32 + (H - 0.14 - 1.32) * (dF - 0.82) / 0.6;        // windscreen
      if (dF < 1.8) return H - 0.14 + 0.14 * roundUp((dF - 1.42) / 0.38);        // over onto the roof
      if (dR < 0.15) return H - 0.15 + 0.15 * roundUp(dR / 0.15);
      return H;
    },
  };
}

function buildVan(variant) {
  const S = vanSpec(), { f, W, H, wr, fa, ra } = S, W2 = W / 2;
  const K = { burnt: false, body: BODY, plastic: 'plastic', glass: 'glass' };
  const parts = [];
  lowerBody(S, (floor, c) => {
    if (floor) return 'plastic';
    if (c[1] < 0.64 && c[2] > fa + S.ar * 0.9) return 'plastic';
    if (c[1] < 0.62 && c[2] < ra - S.ar * 0.9) return 'plastic';
    if (c[1] < S.yb + 0.1 && c[2] < fa - S.ar && c[2] > ra + S.ar) return 'plastic';
    return BODY;
  }, parts);
  const P = faces(targetsOf(parts.slice()), f, W);
  // windscreen, laid along its own slope
  {
    const a = [f - 0.82, 1.32], b = [f - 1.42, H - 0.14], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const Vd = V3(0, (b[1] - a[1]) / len, (b[0] - a[0]) / len), n = V3(0, -Vd.z, Vd.y);
    const o = V3(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2).addScaledVector(n, 2);
    const c = [[-0.93, -0.53], [0.93, -0.53], [0.86, 0.5], [-0.86, 0.5]];
    parts.push(['plastic', P.along(o, V3(1, 0, 0), Vd, n.clone().negate(), grow(c, 0.045), 6, 3, 0.006)]);
    parts.push(['glass', P.along(o, V3(1, 0, 0), Vd, n.clone().negate(), c, 6, 3, 0.011)]);
  }
  for (const sx of [-1, 1]) {
    const cab = [[f - 0.98, 1.4], [f - 2.15, 1.4], [f - 2.15, H - 0.24], [f - 1.5, H - 0.24]];
    const wins = [cab];
    if (variant === 'civ') wins.push([[f - 2.35, 1.5], [-f + 0.35, 1.5], [-f + 0.35, H - 0.32], [f - 2.35, H - 0.32]]);
    for (const c of wins) { parts.push(['plastic', P.side(sx, grow(c, 0.035), 4, 3, 0.005)]); parts.push(['glass', P.side(sx, c, 4, 3, 0.01)]); }
    // shut lines: cab door, its rear edge, the sliding door's rear edge; rubbing strip
    for (const [z, y0, y1] of [[fa - S.ar - 0.06, 0.62, 1.38], [f - 2.22, 0.46, H - 0.16], [-0.62, 0.46, H - 0.16]]) parts.push(['plastic', P.side(sx, [[z - 0.007, y0], [z + 0.007, y0], [z + 0.007, y1], [z - 0.007, y1]], 1, 5, 0.003)]);
    parts.push(['plastic', P.side(sx, [[fa - S.ar - 0.04, 0.9], [ra + S.ar + 0.04, 0.9], [ra + S.ar + 0.04, 0.98], [fa - S.ar - 0.04, 0.98]], 8, 1, 0.006)]);
    // big mirrors, wheels
    const m = new THREE.SphereGeometry(1, 8, 5); m.scale(0.05, 0.14, 0.1); m.translate(sx * (W2 + 0.14), 1.66, f - 1.0); parts.push(['plastic', indexed(m)]);
    parts.push(['plastic', indexed(new THREE.BoxGeometry(0.16, 0.04, 0.05).translate(sx * (W2 + 0.06), 1.55, f - 1.0))]);
    for (const za of [fa, ra]) { archLiner(parts, sx, za, S, K); archLip(parts, sx, za, S, 'plastic'); wheel(parts, sx * (W2 - 0.15), za, wr, 0.24, K); }
  }
  // rear doors' windows and their split
  for (const c0 of [[[0.1, 1.55], [0.86, 1.55], [0.86, H - 0.3], [0.1, H - 0.3]]]) for (const c of [c0, mirrorX(c0)]) { parts.push(['plastic', P.rear(grow(c, 0.035), 3, 3, 0.005)]); parts.push(['glass', P.rear(c, 3, 3, 0.01)]); }
  parts.push(['plastic', P.rear([[-0.007, 0.5], [0.007, 0.5], [0.007, H - 0.08], [-0.007, H - 0.08]], 1, 6, 0.003)]);
  // lamps, grille, plates
  const head = [[0.55 * W2, 0.93], [0.93 * W2, 0.93], [0.93 * W2, 1.06], [0.55 * W2, 1.06]];
  for (const c of [head, mirrorX(head)]) { parts.push(['plastic', P.front(grow(c, 0.02), 4, 2, 0.006)]); parts.push(['headlight', P.front(c, 4, 2, 0.011)]); }
  const tl = [[0.84 * W2, 0.75], [0.97 * W2, 0.75], [0.97 * W2, 1.2], [0.84 * W2, 1.2]];
  for (const c of [tl, mirrorX(tl)]) parts.push(['taillight', P.rear(c, 1, 4, 0.01)]);
  parts.push(['plastic', P.front([[-0.5, 0.66], [0.5, 0.66], [0.52, 0.86], [-0.52, 0.86]], 6, 2, 0.007)]);
  parts.push(['rim', P.front([[-0.52, 0.795], [0.52, 0.795], [0.52, 0.815], [-0.52, 0.815]], 6, 1, 0.01)]);
  parts.push(['plate', P.front([[-0.26, 0.45], [0.26, 0.45], [0.26, 0.56], [-0.26, 0.56]], 3, 1, 0.012)]);
  parts.push(['plate', P.rear([[-0.26, 0.68], [0.26, 0.68], [0.26, 0.79], [-0.26, 0.79]], 3, 1, 0.012)]);
  return { parts, W, L: S.L, H, f, cabZ: f - 2.2 };
}

// ---------------------------------------------------------------- public
// one geometry per material: fewer parts to clone, merge and tag
function byMaterial(proto, pad = 0) {
  const by = new Map();
  for (const [k, g] of proto.parts) { if (!by.has(k)) by.set(k, []); by.get(k).push(g); }
  const parts = [];
  for (const [k, list] of by) { parts.push([k, list.length > 1 ? mergeGeometries(list, false) : list[0]]); if (list.length > 1) list.forEach((g) => g.dispose()); }
  while (parts.length < pad) {
    const g = new THREE.BufferGeometry();
    for (const [a, n] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(a, new THREE.Float32BufferAttribute([], n));
    g.setIndex([]);
    parts.push([parts[parts.length % 2][0], g]);
  }
  if (pad && parts.length !== pad) console.warn('vanParts: more materials than the old van had parts', parts.length, pad);
  return { ...proto, parts };
}

const CACHE = new Map();
function cloneOf(key, build, body) {
  let proto = CACHE.get(key);
  if (!proto) CACHE.set(key, (proto = build()));
  return { ...proto, parts: proto.parts.map(([k, g]) => [k === BODY ? body : k, g.clone()]) };
}

export function carParts(type, { body = 'cars:0', burnt = false } = {}) {
  const t = CAR_TYPES[type] ? type : 'hatch';
  const out = artQuietly(() => cloneOf(`car:${t}:${burnt ? 1 : 0}`, () => byMaterial(buildCar(t, burnt)), body));
  drawLegacy(burnt ? LEGACY_DRAWS.carBurnt : LEGACY_DRAWS.car);
  return out;
}

export function vanParts(variant, body) {
  const v = variant === 'civ' ? 'civ' : 'service';
  const out = artQuietly(() => cloneOf(`van:${v}`, () => byMaterial(buildVan(v), LEGACY_VAN_PARTS[v]), body));
  drawLegacy(LEGACY_DRAWS[v]);
  return out;
}
