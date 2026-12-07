// Street dressing: the cast iron and stone that make a street read as Paris.
//  - parisLamp / lantern: fluted bases, collars, scrolled brackets and six-sided lanterns,
//    added to the existing lamp posts (World._lamp, the district's candelabras).
//  - kerbs: granite kerb stones along every pavement edge that meets a road, and a gutter of
//    setts beside them.
//  - Wallace fountains, a newspaper kiosk and corner bollards (potelets): new street furniture,
//    each with a collider.
//
// Everything is made inside artQuietly() (the art upgrade's own random stream) and goes into
// the world's batches under keys that are merged off the main stream (QUIET_BATCHES), so the
// layout of every level and its seeded runs are unchanged by the geometry itself. The new
// furniture's colliders are the one thing that can touch play.
import * as THREE from 'three';
import { artQuietly } from './world.js';
import { mulberry } from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);
// its batches (xIron, xLamp, xGreen, xGranite, xSett, xKiosk) are in world.js's QUIET_BATCHES

// ------------------------------------------------------------------ materials
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat = true) { const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; }

function graniteTexture() {
  const rnd = mulberry(7301), [c, x] = canvas(256, 64);
  x.fillStyle = '#9d9a93'; x.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 5000; i++) { const v = rnd() < 0.5 ? 40 : 230; x.fillStyle = `rgba(${v},${v},${v},${0.25 * rnd()})`; x.fillRect(rnd() * 256, rnd() * 64, 1.5, 1.5); }
  for (let k = 0; k < 256; k += 64) { x.fillStyle = 'rgba(30,28,25,0.55)'; x.fillRect(k, 0, 2, 64); } // joints every metre
  x.fillStyle = 'rgba(25,22,18,0.25)'; x.fillRect(0, 50, 256, 14); // road grime on the face
  return tex(c);
}

function kioskTexture() {
  const rnd = mulberry(7302), [c, x] = canvas(512, 384);
  x.fillStyle = '#23402f'; x.fillRect(0, 0, 512, 384);
  // frieze with the sign
  x.fillStyle = '#183024'; x.fillRect(0, 0, 512, 70);
  x.strokeStyle = '#c9a24a'; x.lineWidth = 3; x.strokeRect(12, 10, 488, 50);
  x.fillStyle = '#e6c46a'; x.font = 'bold 34px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('JOURNAUX · PRESSE', 256, 36);
  // the closed shutter, tagged
  x.fillStyle = '#5d6264'; x.fillRect(40, 84, 432, 286);
  for (let y = 84; y < 370; y += 9) { x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(40, y, 432, 2); x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(40, y + 2, 432, 1); }
  // magazines and front pages clipped to the side panels
  for (const px of [6, 478]) for (let k = 0; k < 6; k++) { x.fillStyle = ['#c0392b', '#f2efe6', '#2a64c8', '#e6b41e', '#f2efe6', '#7a2ac8'][(k + (px > 100 ? 2 : 0)) % 6]; x.fillRect(px, 90 + k * 46, 28, 40); x.fillStyle = 'rgba(20,20,20,0.6)'; x.fillRect(px + 3, 96 + k * 46, 22, 5); x.fillRect(px + 3, 106 + k * 46, 16, 3); }
  // graffiti over the shutter
  x.save(); x.translate(256, 240); x.rotate(-0.08);
  x.strokeStyle = '#e8e8e8'; x.lineWidth = 9; x.lineJoin = 'round'; x.beginPath();
  let px = -150; x.moveTo(px, 0); for (let i = 0; i < 9; i++) { px += 34; x.lineTo(px, (rnd() - 0.5) * 70); } x.stroke();
  x.strokeStyle = '#d0342c'; x.lineWidth = 6; x.beginPath(); x.moveTo(-120, 50); x.quadraticCurveTo(0, -60, 130, 40); x.stroke();
  x.restore();
  x.fillStyle = 'rgba(20,18,15,0.35)'; for (let i = 0; i < 20; i++) x.fillRect(rnd() * 512, 300 + rnd() * 84, 2 + rnd() * 6, 84); // grime at the foot
  return tex(c, false);
}

function materials(w) {
  const m = w.materials;
  if (m.xGreen) return m;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...o });
  m.xIron = m.black; // cast iron, painted near-black like the posts it dresses
  m.xLamp = m.lamp;  // lantern glass glows with the level's lamp setting (applyLighting)
  m.xGreen = std({ color: 0x2b5a3d, roughness: 0.38, metalness: 0.5 }); // Wallace fountains, kiosks, potelets
  m.xGranite = std({ map: graniteTexture(), roughness: 0.75 });
  m.xSett = std({ map: m.cobble.map, normalMap: m.cobble.normalMap || null, color: 0xb4ada2, roughness: 0.85 });
  m.xKiosk = std({ map: kioskTexture(), roughness: 0.55, metalness: 0.2 });
  return m;
}

// ------------------------------------------------------------------ geometry helpers
const cylAt = (rt, rb, h, x, y, z, seg = 12, open = false) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); g.translate(x, y, z); return g; };
function rod(a, b, r, seg = 5) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  const c = a.clone().add(b).multiplyScalar(0.5); g.translate(c.x, c.y, c.z);
  return g;
}
const tube = (pts, r, seg = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 5);

// A six-sided Paris lantern centred at (x, y, z): glass widening upwards, iron ribs, a
// conical cap with a hook, a tapered foot and a finial. hang: it hangs from a bracket (the hook
// on top); otherwise it stands on a post.
export function lantern(w, x, y, z, s = 1, hang = true) {
  materials(w);
  w.addLampSpot(x, y, z); // its light in the wet street (weather.js)
  const A = (k, g) => w.add(k, g);
  const rb = 0.15 * s, rt = 0.24 * s, gh = 0.45 * s;
  A('xLamp', cylAt(rt, rb, gh, x, y, z, 6));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    A('xIron', rod(new THREE.Vector3(x + Math.cos(a) * (rb + 0.01), y - gh / 2, z + Math.sin(a) * (rb + 0.01)), new THREE.Vector3(x + Math.cos(a) * (rt + 0.01), y + gh / 2, z + Math.sin(a) * (rt + 0.01)), 0.012 * s, 4));
  }
  A('xIron', cylAt(rt + 0.04 * s, rt + 0.04 * s, 0.035 * s, x, y + gh / 2 + 0.02 * s, z, 6));
  A('xIron', cylAt(0.03 * s, rt + 0.03 * s, 0.24 * s, x, y + gh / 2 + 0.15 * s, z, 6));
  A('xIron', cylAt(rb + 0.02 * s, rb + 0.02 * s, 0.03 * s, x, y - gh / 2 - 0.01 * s, z, 6));
  A('xIron', cylAt(rb, 0.04 * s, 0.13 * s, x, y - gh / 2 - 0.09 * s, z, 6));
  const fin = new THREE.SphereGeometry(0.035 * s, 6, 4); fin.translate(x, y - gh / 2 - 0.18 * s, z); A('xIron', fin);
  if (hang) A('xIron', cylAt(0.018 * s, 0.018 * s, 0.14 * s, x, y + gh / 2 + 0.33 * s, z, 5));
  else { const top = new THREE.SphereGeometry(0.045 * s, 6, 4); top.translate(x, y + gh / 2 + 0.3 * s, z); A('xIron', top); }
}

// The fluted cast-iron foot and collars of a lamp post standing at (x, y0, z).
export function postBase(w, x, y0, z, s = 1, collars = [2.8, 4.6]) {
  materials(w);
  const A = (g) => w.add('xIron', g);
  A(cylAt(0.25 * s, 0.28 * s, 0.16 * s, x, y0 + 0.08 * s, z, 16));
  A(cylAt(0.2 * s, 0.25 * s, 0.1 * s, x, y0 + 0.21 * s, z, 16));
  A(cylAt(0.12 * s, 0.2 * s, 0.75 * s, x, y0 + 0.63 * s, z, 16));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; A(rod(new THREE.Vector3(x + Math.cos(a) * 0.2 * s, y0 + 0.28 * s, z + Math.sin(a) * 0.2 * s), new THREE.Vector3(x + Math.cos(a) * 0.12 * s, y0 + 0.98 * s, z + Math.sin(a) * 0.12 * s), 0.018 * s, 4)); } // flutes
  A(cylAt(0.14 * s, 0.14 * s, 0.06 * s, x, y0 + 1.02 * s, z, 16));
  A(cylAt(0.11 * s, 0.11 * s, 0.05 * s, x, y0 + 1.1 * s, z, 16));
  for (const c of collars) A(cylAt(0.1 * s, 0.1 * s, 0.07 * s, x, y0 + c * s, z, 12));
}

// World._lamp's post: base, collars, a scrolled bracket out to the lantern (side: which way it
// reaches; 0: the lantern stands on top of the post).
export function parisLamp(w, x, z, side) {
  artQuietly(() => {
    postBase(w, x, 0, z);
    if (!side) { w.add('xIron', cylAt(0.08, 0.08, 0.06, x, 5.52, z, 12)); lantern(w, x, 5.9, z, 1.05, false); return; }
    const lx = x - side * 1.0, V = (dx, y) => new THREE.Vector3(x - side * dx, y, z);
    w.add('xIron', tube([V(0, 4.9), V(0.05, 5.35), V(0.35, 5.62), V(0.75, 5.68), V(1.0, 5.6)], 0.035, 14));
    w.add('xIron', tube([V(0, 4.75), V(0.25, 4.95), V(0.55, 5.3), V(0.62, 5.5)], 0.022, 10)); // the brace under the arm
    const scroll = new THREE.TorusGeometry(0.11, 0.016, 5, 14); scroll.rotateY(side > 0 ? 0 : Math.PI); scroll.translate(x - side * 0.28, 5.12, z); w.add('xIron', scroll);
    w.add('xIron', cylAt(0.075, 0.075, 0.1, x, 5.5, z, 10)); // cap of the post
    lantern(w, lx, 5.12, z);
  });
}

// A whole Paris street lamp where there was none (the boulevard): the post as well as its
// dressing, all on the art stream, and a collider like World._lamp's.
export function streetLamp(w, x, z, side, y0 = 0.14) {
  artQuietly(() => {
    materials(w);
    w.add('xIron', cylAt(0.06, 0.1, 5.5 - y0, x, y0 + (5.5 - y0) / 2, z, 8));
  });
  parisLamp(w, x, z, side);
  w.addCollider(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 5);
}

// ------------------------------------------------------------------ kerbs and gutters
// sidewalks: [{x0, z0, x1, z1}] raised 0.14 m; isRoad(x, z): a road or square is there;
// heightAt(x, z): the ground's height.
export function kerbs(w, sidewalks, isRoad, heightAt, { bollards = true } = {}) {
  artQuietly(() => {
    materials(w);
    const H = 0.14;
    for (const s of sidewalks) {
      const edges = [
        { a: [s.x0, s.z0], b: [s.x0, s.z1], n: [-1, 0] }, { a: [s.x1, s.z0], b: [s.x1, s.z1], n: [1, 0] },
        { a: [s.x0, s.z0], b: [s.x1, s.z0], n: [0, -1] }, { a: [s.x0, s.z1], b: [s.x1, s.z1], n: [0, 1] },
      ];
      for (const e of edges) {
        const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); if (L < 0.4) continue;
        const dx = (e.b[0] - e.a[0]) / L, dz = (e.b[1] - e.a[1]) / L;
        const road = (t) => { const ox = e.a[0] + dx * t + e.n[0] * 0.35, oz = e.a[1] + dz * t + e.n[1] * 0.35; return isRoad(ox, oz) && heightAt(ox, oz) === 0; };
        let run = null;
        const emit = (t0, t1) => {
          t0 = Math.max(0, t0 - 0.25); t1 = Math.min(L, t1 + 0.25); const len = t1 - t0; if (len < 0.5) return;
          const mx = e.a[0] + dx * (t0 + t1) / 2, mz = e.a[1] + dz * (t0 + t1) / 2, ry = Math.atan2(-dz, dx);
          // the kerb stone: its face just proud of the pavement's edge, its top a little above it
          const k = new THREE.BoxGeometry(len, H + 0.012, 0.2);
          const uv = k.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 4);
          k.rotateY(ry); k.translate(mx - e.n[0] * 0.095, (H + 0.012) / 2, mz - e.n[1] * 0.095); w.add('xGranite', k);
          // the gutter: a strip of setts on the road along the kerb
          const g = new THREE.PlaneGeometry(len, 0.42); g.rotateX(-Math.PI / 2); g.rotateY(ry);
          g.translate(mx + e.n[0] * 0.215, 0.008, mz + e.n[1] * 0.215);
          const p = g.attributes.position, gu = g.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setXY(i, p.getX(i) / 2.4, p.getZ(i) / 2.4);
          w.add('xSett', g);
          // potelets near each end of a long run, where the pavement meets a corner or crossing
          if (bollards && len >= 7) for (const t of [0.9, 2.3, 3.7, len - 3.7, len - 2.3, len - 0.9]) {
            const bx = e.a[0] + dx * (t0 + t) - e.n[0] * 0.35, bz = e.a[1] + dz * (t0 + t) - e.n[1] * 0.35;
            if (free(w, bx, bz, 0.3)) potelet(w, bx, bz, H);
          }
        };
        for (let t = 0.25; t <= L; t += 0.5) {
          if (road(t)) { if (!run) run = [t, t]; else run[1] = t; } else if (run) { emit(run[0], run[1]); run = null; }
        }
        if (run) emit(run[0], run[1]);
      }
    }
  });
}

// ------------------------------------------------------------------ street furniture
// A Wallace fountain: four caryatids holding up a scalloped dome, on a fluted pedestal.
export function wallaceFountain(w, x, z, y0 = 0, collider = true) {
  artQuietly(() => {
    materials(w);
    const A = (g) => w.add('xGreen', g);
    A(cylAt(0.42, 0.46, 0.16, x, y0 + 0.08, z, 8));
    A(cylAt(0.34, 0.4, 0.22, x, y0 + 0.27, z, 8));
    A(cylAt(0.24, 0.32, 0.75, x, y0 + 0.75, z, 8));
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; A(cylAt(0.05, 0.07, 0.5, x + Math.cos(a) * 0.29, y0 + 0.75, z + Math.sin(a) * 0.29, 6)); } // dolphins, simplified
    A(cylAt(0.34, 0.28, 0.12, x, y0 + 1.18, z, 8));
    // the caryatids: robed figures, back to back, arms raised to the dome
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2, fx = x + Math.cos(a) * 0.17, fz = z + Math.sin(a) * 0.17;
      A(cylAt(0.075, 0.12, 0.72, fx, y0 + 1.6, fz, 8));
      A(cylAt(0.06, 0.075, 0.16, fx, y0 + 2.04, fz, 8));
      const head = new THREE.SphereGeometry(0.065, 8, 6); head.translate(fx, y0 + 2.18, fz); A(head);
      A(rod(new THREE.Vector3(fx, y0 + 2.08, fz), new THREE.Vector3(x + Math.cos(a) * 0.22, y0 + 2.36, z + Math.sin(a) * 0.22), 0.025, 5));
    }
    // the dome: a scalloped rim, the cupola, a finial
    A(cylAt(0.38, 0.38, 0.07, x, y0 + 2.4, z, 16));
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, b = new THREE.SphereGeometry(0.06, 6, 4); b.scale(1, 0.6, 1); b.translate(x + Math.cos(a) * 0.38, y0 + 2.34, z + Math.sin(a) * 0.38); A(b); }
    const dome = new THREE.SphereGeometry(0.34, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.85, 1); dome.translate(x, y0 + 2.43, z); A(dome);
    A(cylAt(0.03, 0.07, 0.2, x, y0 + 2.8, z, 8));
    const f = new THREE.SphereGeometry(0.05, 8, 6); f.translate(x, y0 + 2.93, z); A(f);
    // the cup on its chain, and the drain grate below
    A(rod(new THREE.Vector3(x, y0 + 1.24, z + 0.05), new THREE.Vector3(x, y0 + 1.42, z + 0.05), 0.012, 4));
    if (collider) w.addCollider(x - 0.45, z - 0.45, x + 0.45, z + 0.45, 3, 'prop');
  });
}

// A newspaper kiosk, shut and tagged: green cast-iron body, a sign frieze, a domed roof.
// ry: the direction its front faces (0: +z).
export function newsKiosk(w, x, z, ry, y0 = 0) {
  artQuietly(() => {
    materials(w);
    const W = 2.4, D = 1.7, Hb = 2.25, c = Math.cos(ry), s = Math.sin(ry);
    const place = (g, lx, ly, lz) => { g.rotateY(ry); g.translate(x + lx * c + lz * s, y0 + ly, z - lx * s + lz * c); return g; };
    w.add('xGreen', place(new THREE.BoxGeometry(W, Hb, D), 0, Hb / 2, 0));
    w.add('xGreen', place(new THREE.BoxGeometry(W + 0.1, 0.18, D + 0.1), 0, 0.09, 0)); // plinth
    // the panels: front and back full width, the ends narrower
    const panel = (pw, lx, lz, face) => { const g = new THREE.PlaneGeometry(pw, Hb - 0.25); g.rotateY(face); w.add('xKiosk', place(g, lx, 0.2 + (Hb - 0.25) / 2, lz)); };
    panel(W - 0.04, 0, D / 2 + 0.006, 0); panel(W - 0.04, 0, -D / 2 - 0.006, Math.PI);
    panel(D - 0.04, W / 2 + 0.006, 0, Math.PI / 2); panel(D - 0.04, -W / 2 - 0.006, 0, -Math.PI / 2);
    for (const [lx, lz] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) w.add('xGreen', place(cylAt(0.06, 0.06, Hb, 0, 0, 0, 8), lx, Hb / 2, lz)); // corner posts
    // cornice and dome
    w.add('xGreen', place(new THREE.BoxGeometry(W + 0.35, 0.16, D + 0.35), 0, Hb + 0.08, 0));
    const dome = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale((W + 0.25) / 2, 0.6, (D + 0.25) / 2);
    w.add('xGreen', place(dome, 0, Hb + 0.16, 0));
    w.add('xGreen', place(cylAt(0.05, 0.12, 0.3, 0, 0, 0, 8), 0, Hb + 0.88, 0));
    const ball = new THREE.SphereGeometry(0.08, 8, 6); w.add('xGreen', place(ball, 0, Hb + 1.08, 0));
    w.addColliderRotated(x, z, W + 0.2, D + 0.2, ry, 3);
  });
}

// A Paris potelet: a slim cast-iron bollard with a ring and a ball on top.
export function potelet(w, x, z, y0 = 0.14) {
  artQuietly(() => {
    materials(w);
    w.add('xGreen', cylAt(0.05, 0.065, 0.82, x, y0 + 0.41, z, 8));
    w.add('xGreen', cylAt(0.07, 0.07, 0.05, x, y0 + 0.66, z, 8));
    const b = new THREE.SphereGeometry(0.065, 8, 6); b.translate(x, y0 + 0.88, z); w.add('xGreen', b);
    w.addCollider(x - 0.08, z - 0.08, x + 0.08, z + 0.08, 1, 'prop');
  });
}

// Place `fn(x, z)` at the first candidate spot with room (radius r) and none of the given
// colliders' boxes in the way; returns whether it placed one.
export function placeFree(w, spots, r, fn) {
  for (const [x, z] of spots) if (free(w, x, z, r)) { fn(x, z); return true; }
  return false;
}
// no collider within r of (x, z) (the level's bounds are not checked: a district may be built
// while another level is in play)
function free(w, x, z, r) {
  for (const c of w.near(x, z, r + 1)) if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
  return true;
}
