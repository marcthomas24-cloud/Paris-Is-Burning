// Shaped headwear and kit for the skinned characters, in place of the spheres, torus and
// box they used to wear: a knitted beanie with a turned-up ribbed cuff, a six-panel cap
// with a curved peak, a hood with a face opening and a rolled hem (also the headscarf), a
// scarf wound twice round the neck with a hanging end, a rounded backpack with a front
// pocket and a grab handle, and the riot shield's curved polycarbonate.
//
// Frames are the ones the old shapes used: the head socket (origin about the middle of the
// skull, y up, z forward), the chest socket at the neck for the scarf, the chest socket
// behind the back for the pack (outer face towards -z), the spine socket for the shield.
//
// Every builder makes several geometries and merges them, so it must run on a random
// stream of its own (three.js draws a uuid per geometry): see characters.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Grid surface: f(u, v) -> [x, y, z] for u, v in [0, 1]. wrapU: the u = 0 and u = 1 columns
// meet, so their normals are averaged (no seam in the shading). flip: reverse the winding.
function surface(nu, nv, f, { wrapU = false, flip = false } = {}) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    pos.push(...f(u, v)); uv.push(u, v);
  }
  const w = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (wrapU) {
    const N = g.attributes.normal;
    for (let j = 0; j <= nv; j++) {
      const a = j * w, b = a + nu;
      const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), L = Math.hypot(x, y, z) || 1;
      N.setXYZ(a, x / L, y / L, z / L); N.setXYZ(b, x / L, y / L, z / L);
    }
  }
  return g;
}

// Make a surface face the way want(p) -> [x, y, z] says (roughly): if most of its vertex
// normals point against it, reverse the winding and the normals.
function orient(g, want) {
  const P = g.attributes.position, N = g.attributes.normal;
  let agree = 0;
  for (let i = 0; i < P.count; i++) {
    const w = want(P.getX(i), P.getY(i), P.getZ(i));
    agree += Math.sign(N.getX(i) * w[0] + N.getY(i) * w[1] + N.getZ(i) * w[2]);
  }
  if (agree >= 0) return g;
  const I = g.index.array;
  for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  return g;
}
const away = (c) => (x, y, z) => [x - c[0], y - c[1], z - c[2]];
const toward = (c) => (x, y, z) => [c[0] - x, c[1] - y, c[2] - z];

// A tube swept along a curve with an elliptical section (a across, b out of the curve's
// plane), both functions of t. Uses the curve's Frenet frames.
function sweep(curve, closed, nSeg, nRad, a, b) {
  const fr = curve.computeFrenetFrames(nSeg, closed);
  const P = new THREE.Vector3();
  const centre = [];
  const g = surface(nRad, nSeg, (u, v) => {
    const k = Math.round(v * nSeg), t = k / nSeg;
    curve.getPointAt(closed ? t % 1 : t, P);
    const ang = u * TAU, ca = Math.cos(ang) * a(t), sb = Math.sin(ang) * b(t);
    const N = fr.normals[k], B = fr.binormals[k];
    centre.push([P.x, P.y, P.z]);
    return [P.x + N.x * ca + B.x * sb, P.y + N.y * ca + B.y * sb, P.z + N.z * ca + B.z * sb];
  }, { wrapU: true });
  // outward from the curve: vertex i was made from centre[i]
  let n = 0;
  return orient(g, (x, y, z) => { const c = centre[n++]; return [x - c[0], y - c[1], z - c[2]]; });
}

function merged(list) {
  const out = mergeGeometries(list.map((g) => {
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); // RoundedBoxGeometry isn't indexed
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    return g;
  }));
  out.computeBoundingSphere();
  return out;
}

// ---------------------------------------------------------------- beanie
// Old envelope: ellipsoid (0.109, 0.121, 0.119) about (0, 0.02, -0.01), rim at y ~ 0.
function beanie() {
  const C = [0, 0.02, -0.01], R = [0.108, 0.122, 0.118];
  // rim: just above the eyebrows at the front, lower over the nape
  const rimY = (th) => -0.004 - 0.024 * (1 - Math.cos(th)) / 2;
  const at = (th, y, grow) => {
    const s = Math.sqrt(Math.max(0, 1 - ((y - C[1]) / R[1]) ** 2));
    return [Math.sin(th) * R[0] * s * grow, y, C[2] + Math.cos(th) * R[2] * s * grow];
  };
  const cuffH = 0.036;
  // crown: from the top down to the top of the cuff, a little slouch at the back
  const dome = surface(40, 14, (u, v) => {
    const th = u * TAU, y1 = rimY(th) + cuffH;
    const ytop = C[1] + R[1] * 1.04;
    const y = ytop + (y1 - ytop) * Math.sin(v * Math.PI / 2);
    const rib = 1 + 0.006 * Math.cos(th * 30) * smooth(0.25, 1, v); // knit ribs down the sides
    const p = at(th, y, 1.06 * rib);
    p[1] += 0.014 * Math.max(0, -Math.cos(th)) * Math.sin(v * Math.PI); // slouch
    return p;
  }, { wrapU: true });
  // turned-up cuff: a thicker ribbed band with a rounded top and bottom edge
  const cuff = surface(40, 8, (u, v) => {
    const th = u * TAU, y0 = rimY(th);
    const ang = v * Math.PI; // round the fold: bottom edge, out, up
    const y = y0 + cuffH * (1 - Math.cos(ang)) / 2;
    const out = 1.075 + 0.03 * Math.sin(ang) + 0.008 * Math.cos(th * 40) * Math.sin(ang);
    return at(th, y, out);
  }, { wrapU: true });
  return merged([orient(dome, away(C)), orient(cuff, away(C))]);
}

// ---------------------------------------------------------------- cap
// Old crown: ellipsoid (0.104, 0.097, 0.114) about (0, 0.032, -0.006), down to the equator;
// old peak: a half disc of radius 0.1 about (0, 0.035, 0.07).
function cap() {
  const C = [0, 0.03, -0.006], R = [0.104, 0.098, 0.114];
  const crown = surface(48, 12, (u, v) => {
    const th = u * TAU, ph = v * Math.PI * 0.5;
    const seam = Math.pow(Math.abs(Math.cos(th * 3)), 24); // six panels: a dip along each seam
    const k = 1 - 0.035 * seam * Math.sin(ph);
    return [Math.sin(th) * Math.sin(ph) * R[0] * k, C[1] + Math.cos(ph) * R[1], C[2] + Math.cos(th) * Math.sin(ph) * R[2] * k];
  }, { wrapU: true });
  const button = new THREE.SphereGeometry(0.009, 8, 4, 0, TAU, 0, Math.PI / 2);
  button.scale(1, 0.6, 1); button.translate(0, C[1] + R[1] - 0.001, C[2]);
  const band = surface(48, 2, (u, v) => { // the sweatband edge
    const th = u * TAU, y = C[1] - 0.006 * v;
    return [Math.sin(th) * R[0] * 1.004, y, C[2] + Math.cos(th) * R[2] * 1.004];
  }, { wrapU: true });
  // peak: outline in the head's xz plane, curved down at the sides, thickness with a
  // rounded edge, pitched a touch down at the tip
  const W = 0.096, D = 0.112, T = 0.006, z0 = 0.075;
  const peakY = (x, z) => 0.034 - 1.6 * x * x - 0.12 * Math.max(0, z - z0);
  const top = surface(20, 6, (u, v) => {
    const a = (u - 0.5) * Math.PI, r = v; // a across, r out from the crown
    const x = Math.sin(a) * W * (0.6 + 0.4 * r), z = z0 - 0.02 + Math.cos(a) * D * r + 0.02 * (1 - r);
    return [x, peakY(x, z) + T / 2, z];
  });
  const under = surface(20, 6, (u, v) => {
    const a = (u - 0.5) * Math.PI, r = v;
    const x = Math.sin(a) * W * (0.6 + 0.4 * r), z = z0 - 0.02 + Math.cos(a) * D * r + 0.02 * (1 - r);
    return [x, peakY(x, z) - T / 2, z];
  });
  const edge = surface(20, 4, (u, v) => {
    const a = (u - 0.5) * Math.PI, e = v * Math.PI;
    const x0 = Math.sin(a) * W, z0e = z0 - 0.02 + Math.cos(a) * D;
    const n = [Math.sin(a), Math.cos(a)];
    const x = x0 + n[0] * Math.sin(e) * T * 0.5, z = z0e + n[1] * Math.sin(e) * T * 0.5;
    return [x, peakY(x0, z0e) + Math.cos(e) * T / 2, z];
  });
  const ctr = [0, 0.034, z0];
  return { crown: merged([orient(crown, away(C)), button, orient(band, away(C))]), brim: merged([orient(top, () => [0, 1, 0]), orient(under, () => [0, -1, 0]), orient(edge, away(ctr))]) };
}

// ---------------------------------------------------------------- hood
// Up, round the head, open at the face, a rolled hem round the opening; it comes down to
// the jaw so it can't cut into the shoulders when the head turns. Old envelope: ellipsoid
// (0.135, 0.142, 0.151) about (0, 0, -0.035).
function hood({ R = [0.132, 0.142, 0.152], C = [0, 0.0, -0.035], PH = Math.PI * 0.74, open = (ph) => 0.98 * smooth(Math.PI * 0.2, Math.PI * 0.42, ph), flare = 0, nv = 16 } = {}) {
  const at = (u, v, inset) => {
    const ph = v * PH, w = open(ph);
    const th = w + u * (TAU - 2 * w); // from the left edge round the back to the right edge
    const rx = R[0] - inset, ry = R[1] - inset, rz = R[2] - inset;
    // below the ears the cloth falls straight and a little in, towards the neck; a
    // headscarf then spreads out over the neck and shoulders (flare)
    const fall = smooth(Math.PI * 0.5, Math.PI * 0.74, ph);
    const spread = flare * smooth(Math.PI * 0.68, PH, ph);
    const s = Math.sin(ph) * (1 - 0.1 * fall) + spread, y = C[1] + Math.cos(ph) * ry - 0.03 * fall;
    // a soft point at the back of the crown and loose fabric over the back of the head
    const point = 0.012 * Math.exp(-((th - Math.PI) ** 2) / 0.25) * Math.exp(-((ph - 0.6) ** 2) / 0.12);
    const drape = 0.004 * Math.sin(th * 5 + ph * 3) * smooth(0.6, 1.6, ph) + 0.006 * spread * Math.sin(th * 7);
    const k = 1 + point / R[0] + drape;
    return [Math.sin(th) * s * rx * k, y + point * 0.6, C[2] + Math.cos(th) * s * rz * k];
  };
  const outer = surface(40, nv, (u, v) => at(u, v, 0));
  const inner = surface(40, nv, (u, v) => at(u, v, 0.012));
  // hem round the opening: up one side, over the brow, down the other (or round the face)
  const pts = [], ends = [0, 1];
  let v0 = 0, v1 = 1;
  while (v0 < 1 && open(v0 * PH) < 0.02) v0 += 0.01;
  while (v1 > v0 && open(v1 * PH) < 0.02) v1 -= 0.01;
  const closedBelow = v1 < 0.99;
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const side = t < 0.5 ? 0 : 1, f = t < 0.5 ? 1 - t * 2 : (t - 0.5) * 2;
    const v = Math.max(0.0001, closedBelow ? v0 + (v1 - v0) * f : f);
    pts.push(new THREE.Vector3(...at(ends[side], v, 0.006)));
  }
  const hem = sweep(new THREE.CatmullRomCurve3(pts, closedBelow), closedBelow, 48, 8, () => 0.0085, () => 0.0085);
  return merged([orient(outer, away(C)), orient(inner, toward(C)), hem]);
}

// A headscarf: the hood's shape round a face-sized opening, closed under the chin and
// spread over the neck and shoulders.
function headscarf() {
  return hood({
    R: [0.122, 0.135, 0.142], C: [0, 0.0, -0.025], PH: Math.PI * 0.88, flare: 0.55, nv: 22,
    open: (ph) => 0.92 * smooth(Math.PI * 0.2, Math.PI * 0.36, ph) * (1 - smooth(Math.PI * 0.6, Math.PI * 0.7, ph)),
  });
}

// The soft folds of a headscarf round the neck (chest socket, at the base of the neck).
function cowl() {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU;
    pts.push(new THREE.Vector3(Math.sin(a) * 0.094, -0.01 + 0.006 * Math.sin(a * 4), Math.cos(a) * 0.1 + 0.004));
  }
  return sweep(new THREE.CatmullRomCurve3(pts, true), true, 48, 12, () => 0.017, () => 0.034);
}

// ---------------------------------------------------------------- scarf
// Wound twice round the neck, the end tucked down the front. Old: torus of radius 0.075
// (scaled 1.05 x 1.1) with a 0.03 tube, flat at y = 0.
function scarf() {
  const loop = (rx, rz, y, tilt, ph) => {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU;
      pts.push(new THREE.Vector3(Math.sin(a) * rx, y + Math.cos(a) * tilt + 0.004 * Math.sin(a * 3 + ph), Math.cos(a) * rz));
    }
    return new THREE.CatmullRomCurve3(pts, true);
  };
  const L1 = sweep(loop(0.079, 0.083, -0.012, -0.012, 0), true, 48, 10, () => 0.03, () => 0.02);
  const L2 = sweep(loop(0.083, 0.088, 0.02, 0.01, 1.7), true, 48, 10, () => 0.027, () => 0.018);
  const tail = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.0, 0.085), new THREE.Vector3(0.035, -0.05, 0.11),
    new THREE.Vector3(0.04, -0.12, 0.115), new THREE.Vector3(0.045, -0.2, 0.11),
  ]);
  const T = sweep(tail, false, 16, 10, (t) => 0.034 + 0.008 * t, () => 0.008);
  return merged([L1, L2, T]);
}

// ---------------------------------------------------------------- backpack
// Old: a 0.3 x 0.38 x 0.15 box, thinner towards top and bottom. Outer face towards -z.
function pack() {
  const body = new RoundedBoxGeometry(0.3, 0.38, 0.14, 3, 0.04);
  const P = body.attributes.position;
  for (let i = 0; i < P.count; i++) { // fuller at the bottom, flat against the back
    const y = P.getY(i), z = P.getZ(i);
    if (z < 0) P.setZ(i, z * (1 - (y / 0.38) * 0.5) * (1 - Math.abs(y) * 0.5));
  }
  body.computeVertexNormals();
  const pocket = new RoundedBoxGeometry(0.22, 0.15, 0.05, 2, 0.02);
  pocket.translate(0, -0.085, -0.08);
  const handle = new THREE.TorusGeometry(0.03, 0.007, 6, 10, Math.PI);
  handle.translate(0, 0.19, 0.0);
  return merged([body, pocket, handle]);
}

// ---------------------------------------------------------------- shield
// Polycarbonate curved round the holder (convex away from the officer, +z), the same size and
// texture mapping as the old flat 0.56 x 1.0 slab.
function shield() {
  const g = new THREE.PlaneGeometry(0.56, 1.0, 14, 1);
  const P = g.attributes.position, Rb = 0.95;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), a = x / Rb;
    P.setXYZ(i, Math.sin(a) * Rb, P.getY(i), (Math.cos(a) - 1) * Rb);
  }
  g.computeVertexNormals();
  return g;
}

export function headwearGeometries() {
  const c = cap();
  // the hood worn up: close over the crown, a round brow, falling open onto the neck
  const up = hood({ R: [0.124, 0.132, 0.146], C: [0, -0.005, -0.03], PH: Math.PI * 0.84, flare: 0.3, nv: 20,
    open: (ph) => 0.95 * smooth(Math.PI * 0.15, Math.PI * 0.3, ph) });
  return { beanie: beanie(), cap: c.crown, brim: c.brim, hood: up, headscarf: headscarf(), cowl: cowl(), scarf: scarf(), pack: pack() };
}
export { shield as shieldGeometry };
