// Shop interiors behind the ground-floor shop fronts (art upgrade, slice 10).
//
// The shop fronts are flat quads with a painted texture. Where that texture is transparent (its
// glazing), the fragment shader traces the view ray into a box room behind the glass ("interior
// mapping") and shades what it hits: the back wall, a side wall, the floor or the ceiling, with
// two cut-out layers of furniture standing in the room in front of the back wall (a counter, a
// display, tables). No geometry is added; the room moves with the view like a real one.
//
// Each pane of each bay is intact, cracked, smashed through or gone, from a hash of the bay:
// cracks radiate from an impact point, a hole has a jagged edge with frosted glass round it, a
// gone pane keeps a ragged rim of teeth in its frame. The glass reflects the sky (low roughness)
// and darkens what is behind it; a hole shows the room alone.
//
// Rendering only: the atlas is drawn on its own seeded stream and the texture object is made on
// the art stream (world.js artQuietly), so seeded runs replay exactly as before.
import * as THREE from 'three';
import { mulberry } from './textures.js';

// shared by every shop material: the room atlas and the level's light (main.js applyLighting)
export const INT = { uIntAtlas: { value: null }, uIntGlow: { value: 0.5 } };

// atlas rows: one room theme each; columns: back wall, side wall, floor, ceiling, near layer, far layer
export const THEME = { cafe: 0, bakery: 1, pharmacy: 2, shelves: 3, fashion: 4, lobby: 5, gutted: 6, laundry: 7 };
const COLS = 6, ROWS = 8, C = 192;

// ------------------------------------------------------------------ the atlas
// Each cell is drawn in room units, y up: a wall cell spans the room's width (about 5.5 m) by
// its height (about 3.5 m); a side wall cell spans its depth (window at u 0) by the height; the
// floor and ceiling span the width by the depth (window at v 0).
export function interiorAtlas() {
  const cv = document.createElement('canvas'); cv.width = COLS * C; cv.height = ROWS * C;
  const ctx = cv.getContext('2d');
  const rnd = mulberry(10601);
  const R = (a, b) => a + (b - a) * rnd();
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  // y-up unit drawing inside one cell
  const cell = (col, row, clear, fn) => {
    ctx.save();
    if (clear) ctx.clearRect(col * C, row * C, C, C);
    ctx.beginPath(); ctx.rect(col * C, row * C, C, C); ctx.clip();
    ctx.translate(col * C, row * C + C); ctx.scale(C, -C);
    fn();
    ctx.restore();
  };
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const grad = (y0, y1, c0, c1) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; };
  const wall = (c0, c1) => rect(0, 0, 1, 1, grad(0, 1, c0, c1));
  const skirting = (c, h = 0.035) => rect(0, 0, 1, h, c);
  const cornice = (c) => { rect(0, 0.955, 1, 0.045, c); rect(0, 0.945, 1, 0.006, 'rgba(0,0,0,0.25)'); };
  const shade = (y0, y1, a) => rect(0, y0, 1, y1 - y0, `rgba(0,0,0,${a})`);
  // shelving: uprights and boards from y0 to y1, items on each board
  const shelving = (x0, x1, y0, y1, boards, frame, items, fill = 0.85, sz = [0.008, 0.03, 0.35, 0.8]) => {
    const bh = (y1 - y0) / boards;
    for (let b = 0; b < boards; b++) {
      const y = y0 + b * bh;
      rect(x0, y, x1 - x0, 0.012, frame);
      let x = x0 + 0.005;
      while (x < x1 - 0.01) {
        const w = R(sz[0], sz[1]), h = R(sz[2], sz[3]) * bh;
        if (rnd() < fill) rect(x, y + 0.012, Math.min(w, x1 - x - 0.005), h, pick(items));
        x += w + R(0, 0.006);
      }
    }
    rect(x0, y1, x1 - x0, 0.014, frame);
    for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 0.18))) rect(x - 0.004, y0, 0.008, y1 - y0 + 0.014, frame);
  };
  const tiles = (n, a, b, grout) => {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) rect(i / n, j / n, 1 / n, 1 / n, (i + j) % 2 ? a : b);
    if (grout) { for (let i = 0; i <= n; i++) { rect(i / n - 0.002, 0, 0.004, 1, grout); rect(0, i / n - 0.002, 1, 0.004, grout); } }
  };
  const planks = (cs, n) => { for (let i = 0; i < n; i++) { rect(i / n, 0, 1 / n, 1, pick(cs)); rect(i / n, 0, 0.003, 1, 'rgba(0,0,0,0.3)'); for (let k = 0; k < 3; k++) rect(i / n, R(0, 1), 1 / n, 0.004, 'rgba(0,0,0,0.25)'); } };
  const lamps = (pts, r, c = '#fffbe8') => { for (const [x, y] of pts) { const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3); g.addColorStop(0, 'rgba(255,245,220,0.55)'); g.addColorStop(1, 'rgba(255,245,220,0)'); ctx.fillStyle = g; ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); } };
  const panels = (rows, c = '#fbfbf6') => { for (const [x, y, w, h] of rows) { rect(x - 0.01, y - 0.01, w + 0.02, h + 0.02, 'rgba(0,0,0,0.25)'); rect(x, y, w, h, c); } };
  const dirt = (n, a) => { for (let i = 0; i < n; i++) { ctx.fillStyle = `rgba(20,15,10,${R(0, a)})`; ctx.beginPath(); ctx.ellipse(R(0, 1), R(0, 1), R(0.02, 0.12), R(0.01, 0.06), R(0, 3), 0, 7); ctx.fill(); } };
  const chair = (x, s, c) => { rect(x, 0, 0.008, 0.13, c); rect(x + 0.07 * s, 0, 0.008, 0.13, c); rect(x - 0.004, 0.125, 0.082 * s + 0.008, 0.012, c); rect(x, 0.13, 0.008, 0.14, c); rect(x - 0.002, 0.2, 0.012, 0.012, c); };
  const table = (x, c, top) => { rect(x - 0.004, 0, 0.008, 0.21, c); rect(x - 0.03, 0, 0.06, 0.008, c); rect(x - 0.06, 0.205, 0.12, 0.014, top); };
  const person = (x, h, c) => { // a figure in silhouette, h in units of height
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, h * 0.93, 0.018, 0.035, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 0.035, h * 0.82); ctx.lineTo(x + 0.035, h * 0.82); ctx.lineTo(x + 0.03, h * 0.45); ctx.lineTo(x + 0.02, 0); ctx.lineTo(x - 0.02, 0); ctx.lineTo(x - 0.03, h * 0.45); ctx.fill();
  };
  const debris = (n, cs) => { for (let i = 0; i < n; i++) { ctx.save(); ctx.translate(R(0, 1), R(0.05, 1)); ctx.rotate(R(0, 3)); rect(-0.02, -0.01, R(0.01, 0.06), R(0.008, 0.04), pick(cs)); ctx.restore(); } };
  const shards = (n) => { for (let i = 0; i < n; i++) { const x = R(0, 1), y = R(0, 0.35), s = R(0.006, 0.02); ctx.fillStyle = `rgba(210,230,240,${R(0.4, 0.9)})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s, y + s * R(0.2, 1)); ctx.lineTo(x + s * R(-0.5, 0.5), y + s * 1.3); ctx.fill(); } };
  const goods = ['#c8102e', '#f2f2f2', '#1b6ef2', '#e8c840', '#2f8a3a', '#d8d0c0', '#7a3a8a', '#f28a1a', '#202020', '#e05a8a'];

  // 0 café / brasserie: panelled walls, a mirror and bottles behind a zinc bar, bistro tables
  cell(0, 0, false, () => {
    wall('#4a2c1a', '#5a3a22'); rect(0, 0.36, 1, 0.56, grad(0.36, 0.92, '#7c8a8c', '#a8b0aa'));
    for (let k = 0; k < 3; k++) shelving(0.18, 0.82, 0.48 + k * 0.12, 0.48 + k * 0.12 + 0.1, 1, '#c8b070', ['#3a6a2a', '#8a1a1a', '#d8a050', '#e8e0c8', '#2a2a2a', '#c87a2a'], 0.95);
    rect(0, 0.33, 1, 0.03, '#2a1a0e'); rect(0.0, 0.36, 0.015, 0.56, '#2a1a0e'); rect(0.985, 0.36, 0.015, 0.56, '#2a1a0e');
    lamps([[0.12, 0.8], [0.88, 0.8]], 0.022); cornice('#3a2414'); skirting('#1e120a');
  });
  cell(1, 0, false, () => {
    wall('#4a2c1a', '#5e3e24'); rect(0, 0.33, 1, 0.012, '#2a1a0e');
    for (const x of [0.12, 0.42, 0.72]) { rect(x, 0.45, 0.16, 0.3, '#2a1a0e'); rect(x + 0.012, 0.462, 0.136, 0.276, pick(['#c8a050', '#8a2a1a', '#2a4a6a', '#d8c8a0'])); }
    lamps([[0.3, 0.82], [0.62, 0.82]], 0.02); cornice('#3a2414'); skirting('#1e120a');
  });
  cell(2, 0, false, () => { tiles(14, '#e8e2d4', '#1e1e1e'); dirt(18, 0.12); });
  cell(3, 0, false, () => { rect(0, 0, 1, 1, '#d8c8a8'); lamps([[0.25, 0.3], [0.75, 0.3], [0.25, 0.75], [0.75, 0.75]], 0.03); rect(0.49, 0, 0.02, 1, '#b8a888'); });
  cell(4, 0, true, () => { // near: bistro tables and chairs
    for (const x of [0.18, 0.5, 0.82]) { table(x, '#1a1a1a', '#a8a8a8'); chair(x - 0.14, 1, '#2a1a10'); chair(x + 0.06, 1, '#2a1a10'); }
  });
  cell(5, 0, true, () => { // far: the bar
    rect(0.1, 0, 0.8, 0.3, '#3a2414'); rect(0.08, 0.3, 0.84, 0.025, '#b8bcc0'); rect(0.1, 0.02, 0.8, 0.012, '#c8a050');
    for (let x = 0.14; x < 0.88; x += 0.08) rect(x, 0.04, 0.05, 0.24, '#4a2e1a');
    rect(0.62, 0.325, 0.12, 0.1, '#9aa0a6'); rect(0.64, 0.425, 0.08, 0.02, '#6a6e72');
    person(0.35, 0.5, '#20160f');
  });

  // 1 bakery: cream tiles, racks of bread, a glass display counter
  cell(0, 1, false, () => {
    wall('#e8dcc0', '#f0e6d0');
    for (let k = 0; k < 4; k++) {
      const y = 0.36 + k * 0.13; rect(0.1, y, 0.8, 0.015, '#8a5a2a');
      for (let x = 0.12; x < 0.88; x += R(0.025, 0.04)) { ctx.save(); ctx.translate(x, y + 0.015); ctx.rotate(R(-0.3, 0.3)); rect(-0.006, 0, 0.014, R(0.07, 0.11), pick(['#c8902a', '#d8a24a', '#b87a2a'])); ctx.restore(); }
    }
    rect(0.08, 0.34, 0.02, 0.56, '#8a5a2a'); rect(0.9, 0.34, 0.02, 0.56, '#8a5a2a');
    cornice('#d8c8a0'); skirting('#8a5a2a');
  });
  cell(1, 1, false, () => { wall('#e8dcc0', '#f0e6d0'); for (let y = 0.04; y < 0.4; y += 0.05) rect(0, y, 1, 0.004, '#d0c4a8'); rect(0.3, 0.5, 0.35, 0.25, '#2a2a28'); for (let k = 0; k < 5; k++) rect(0.33, 0.7 - k * 0.04, R(0.12, 0.28), 0.012, '#e8e8e0'); cornice('#d8c8a0'); skirting('#8a5a2a'); });
  cell(2, 1, false, () => { tiles(10, '#b8603a', '#c8704a', '#8a4a2a'); dirt(10, 0.1); });
  cell(3, 1, false, () => { rect(0, 0, 1, 1, '#f0ece0'); panels([[0.15, 0.2, 0.25, 0.12], [0.6, 0.2, 0.25, 0.12], [0.15, 0.65, 0.25, 0.12], [0.6, 0.65, 0.25, 0.12]]); });
  cell(4, 1, true, () => { // the display counter: cakes behind glass
    rect(0.1, 0, 0.8, 0.14, '#e8dcc0'); rect(0.1, 0.14, 0.8, 0.012, '#8a5a2a');
    for (let x = 0.13; x < 0.86; x += 0.07) { rect(x, 0.152, 0.05, 0.03, pick(['#d4202f', '#c8902a', '#f2e0c0', '#5a2a1a', '#e05a8a'])); rect(x, 0.182, 0.05, 0.008, '#f8f0e0'); }
    rect(0.1, 0.152, 0.8, 0.13, 'rgba(200,225,235,0.25)'); rect(0.1, 0.28, 0.8, 0.008, '#c8c8c8');
  });
  cell(5, 1, true, () => { rect(0.55, 0, 0.35, 0.3, '#8a5a2a'); rect(0.55, 0.3, 0.35, 0.015, '#d8c8a0'); rect(0.7, 0.315, 0.08, 0.06, '#2a2a2a'); person(0.45, 0.48, '#3a3026'); });

  // 2 pharmacy / optician: white shelving full of small boxes, a central gondola
  const BOX = [0.016, 0.034, 0.2, 0.45]; // small boxes, not books
  const pharm = ['#f4f4f4', '#e8f4ee', '#2f9a5a', '#1b6ef2', '#e05a8a', '#f2c230', '#ffffff', '#c8dce8'];
  cell(0, 2, false, () => { wall('#eef0ee', '#f8f8f6'); shelving(0.04, 0.96, 0.06, 0.84, 7, '#d8dcd8', pharm, 0.9, BOX); rect(0, 0.88, 1, 0.06, '#2f9a5a'); cornice('#e8e8e4'); skirting('#c8ccc8'); });
  cell(1, 2, false, () => { wall('#eef0ee', '#f8f8f6'); shelving(0.05, 0.95, 0.06, 0.84, 7, '#d8dcd8', pharm, 0.9, BOX); cornice('#e8e8e4'); skirting('#c8ccc8'); });
  cell(2, 2, false, () => { tiles(6, '#d8dad8', '#e0e2e0', '#b8bab8'); dirt(6, 0.06); });
  cell(3, 2, false, () => { rect(0, 0, 1, 1, '#f4f4f2'); panels([[0.1, 0.15, 0.8, 0.06], [0.1, 0.5, 0.8, 0.06], [0.1, 0.85, 0.8, 0.06]], '#ffffff'); });
  cell(4, 2, true, () => { shelving(0.25, 0.75, 0.0, 0.38, 4, '#c8ccc8', pharm, 0.9, BOX); rect(0.25, 0, 0.5, 0.04, '#b8bcb8'); });
  cell(5, 2, true, () => { rect(0.15, 0, 0.7, 0.29, '#f4f4f2'); rect(0.15, 0.05, 0.7, 0.04, '#2f9a5a'); rect(0.13, 0.29, 0.74, 0.015, '#d8dcd8'); rect(0.3, 0.305, 0.07, 0.07, '#2a2a2e'); person(0.6, 0.5, '#e8ece8'); });

  // 3 tabac / bookshop / grocer: dense wooden shelving, magazines, a counter
  const dense = ['#c8102e', '#1b6ef2', '#e8c840', '#2f6a3a', '#f2f2f2', '#7a3a8a', '#f28a1a', '#3a2a1a', '#d8c8a0', '#e05a8a', '#4a7aa0'];
  cell(0, 3, false, () => { wall('#3a2a1e', '#4a3626'); shelving(0.03, 0.97, 0.05, 0.86, 8, '#6a4a2a', dense, 0.95); cornice('#2a1e14'); skirting('#1a120c'); });
  cell(1, 3, false, () => { wall('#3a2a1e', '#4a3626'); for (let k = 0; k < 4; k++) for (let x = 0.05; x < 0.95; x += 0.09) { ctx.save(); ctx.translate(x, 0.3 + k * 0.14); ctx.rotate(-0.15); rect(0, 0, 0.07, 0.1, pick(dense)); rect(0.008, 0.07, 0.05, 0.012, '#f2f2f2'); ctx.restore(); } cornice('#2a1e14'); skirting('#1a120c'); });
  cell(2, 3, false, () => { planks(['#7a5634', '#6e4c2e', '#84603c'], 12); dirt(14, 0.15); });
  cell(3, 3, false, () => { rect(0, 0, 1, 1, '#4a4036'); lamps([[0.2, 0.25], [0.5, 0.25], [0.8, 0.25], [0.2, 0.7], [0.5, 0.7], [0.8, 0.7]], 0.018); });
  cell(4, 3, true, () => { shelving(0.12, 0.42, 0.0, 0.46, 5, '#6a4a2a', dense, 0.9); shelving(0.6, 0.88, 0.0, 0.42, 5, '#6a4a2a', dense, 0.9); });
  cell(5, 3, true, () => { rect(0.3, 0, 0.6, 0.3, '#5a3a22'); rect(0.28, 0.3, 0.64, 0.02, '#2a1e14'); rect(0.65, 0.32, 0.14, 0.18, '#1a1a1e'); rect(0.66, 0.34, 0.12, 0.14, '#3a7ab0'); rect(0.34, 0.32, 0.18, 0.05, '#c8102e'); person(0.2, 0.5, '#2a2018'); });

  // 4 fashion / department store: rails of clothes, folded stacks, mannequins
  const cloth = ['#c8102e', '#f2f2f2', '#1a1a1a', '#8a9a6a', '#2a4a7a', '#e0b0a0', '#d8c040', '#6a3a5a', '#a0a8b0'];
  const rail = (x0, x1, y) => { rect(x0, y, x1 - x0, 0.008, '#8a8f94'); for (let x = x0 + 0.01; x < x1 - 0.02; x += R(0.018, 0.03)) rect(x, y - R(0.18, 0.28), 0.02, R(0.18, 0.28), pick(cloth)); };
  cell(0, 4, false, () => { wall('#ece8e2', '#f6f4f0'); rail(0.05, 0.48, 0.62); rail(0.52, 0.95, 0.62); shelving(0.08, 0.92, 0.7, 0.9, 2, '#d8d4cc', cloth, 0.8); cornice('#e0dcd4'); skirting('#b8b4ac'); });
  cell(1, 4, false, () => { wall('#ece8e2', '#f6f4f0'); for (let k = 0; k < 5; k++) for (let x = 0.06; x < 0.94; x += 0.12) { rect(x, 0.12 + k * 0.14, 0.09, 0.012, '#c8c4bc'); for (let j = 0; j < 4; j++) rect(x + 0.005, 0.132 + k * 0.14 + j * 0.016, 0.08, 0.014, pick(cloth)); } cornice('#e0dcd4'); skirting('#b8b4ac'); });
  cell(2, 4, false, () => { planks(['#c8b090', '#d0b898', '#bca484'], 10); dirt(6, 0.08); });
  cell(3, 4, false, () => { rect(0, 0, 1, 1, '#f4f2ee'); lamps([[0.15, 0.2], [0.38, 0.2], [0.62, 0.2], [0.85, 0.2], [0.15, 0.7], [0.38, 0.7], [0.62, 0.7], [0.85, 0.7]], 0.014); });
  cell(4, 4, true, () => { person(0.2, 0.52, '#e8e4dc'); person(0.8, 0.52, '#e8e4dc'); rect(0.17, 0.25, 0.06, 0.18, '#c8102e'); rect(0.77, 0.25, 0.06, 0.18, '#1a1a1a'); rect(0.4, 0, 0.2, 0.22, '#d8d4cc'); for (let j = 0; j < 4; j++) rect(0.42, 0.22 + j * 0.018, 0.16, 0.016, pick(cloth)); });
  cell(5, 4, true, () => { rail(0.1, 0.45, 0.45); rail(0.55, 0.9, 0.45); for (const x of [0.1, 0.45, 0.55, 0.9]) rect(x - 0.004, 0, 0.008, 0.45, '#8a8f94'); });

  // 5 lobby (hotel, cinema, launderette): panelled walls, a desk, an armchair, a plant
  cell(0, 5, false, () => { wall('#5a4636', '#6a5442'); rect(0.3, 0.3, 0.4, 0.45, '#2a2018'); rect(0.32, 0.32, 0.36, 0.41, grad(0.32, 0.73, '#8a6a4a', '#c8a070')); for (let x = 0.05; x < 0.3; x += 0.06) rect(x, 0.1, 0.04, 0.7, 'rgba(0,0,0,0.12)'); for (let x = 0.73; x < 0.97; x += 0.06) rect(x, 0.1, 0.04, 0.7, 'rgba(0,0,0,0.12)'); lamps([[0.18, 0.62], [0.82, 0.62]], 0.02); cornice('#3a2a1e'); skirting('#2a1e14'); });
  cell(1, 5, false, () => { wall('#5a4636', '#6a5442'); for (const x of [0.15, 0.55]) { rect(x, 0.4, 0.2, 0.3, '#c8a050'); rect(x + 0.012, 0.412, 0.176, 0.276, pick(['#8a2a1a', '#2a3a5a', '#c8b890'])); } lamps([[0.45, 0.65], [0.85, 0.65]], 0.02); cornice('#3a2a1e'); skirting('#2a1e14'); });
  cell(2, 5, false, () => { tiles(8, '#e8e2d8', '#9a8a78', '#7a6a58'); dirt(8, 0.08); });
  cell(3, 5, false, () => { rect(0, 0, 1, 1, '#e8dcc8'); lamps([[0.5, 0.5]], 0.06); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; lamps([[0.5 + Math.cos(a) * 0.1, 0.5 + Math.sin(a) * 0.1]], 0.012); } });
  cell(4, 5, true, () => { rect(0.12, 0, 0.16, 0.12, '#6a2a1e'); rect(0.12, 0, 0.03, 0.22, '#6a2a1e'); rect(0.25, 0, 0.03, 0.16, '#6a2a1e'); rect(0.78, 0, 0.06, 0.1, '#5a3a2a'); ctx.fillStyle = '#2f5a2a'; for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.ellipse(0.81 + R(-0.05, 0.05), R(0.14, 0.32), 0.03, 0.012, R(0, 3), 0, 7); ctx.fill(); } });
  cell(5, 5, true, () => { rect(0.25, 0, 0.5, 0.3, '#4a2e1a'); rect(0.23, 0.3, 0.54, 0.025, '#d8c8a0'); rect(0.3, 0.05, 0.4, 0.2, '#5a3a22'); lamps([[0.65, 0.36]], 0.012); person(0.45, 0.5, '#1e1812'); });

  // 6 gutted: looted and burnt; bare shelves, scorched walls, debris and glass on the floor
  cell(0, 6, false, () => {
    wall('#8a8478', '#6a6460'); shelving(0.05, 0.95, 0.05, 0.8, 6, '#6a6660', ['#8a8a84', '#4a4a48', '#c8102e', '#d8d0c0'], 0.12);
    rect(0, 0.55, 1, 0.45, grad(0.55, 1.0, 'rgba(10,8,6,0)', 'rgba(10,8,6,0.85)'));
    ctx.strokeStyle = '#d8d8d0'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(0.2, 0.3); ctx.quadraticCurveTo(0.35, 0.45, 0.5, 0.28); ctx.quadraticCurveTo(0.6, 0.2, 0.75, 0.36); ctx.stroke();
    ctx.strokeStyle = '#c8102e'; ctx.beginPath(); ctx.moveTo(0.25, 0.18); ctx.lineTo(0.7, 0.22); ctx.stroke();
    skirting('#2a2826');
  });
  cell(1, 6, false, () => { wall('#8a8478', '#6a6460'); ctx.save(); ctx.translate(0.55, 0.0); ctx.rotate(0.35); shelving(0, 0.35, 0.0, 0.55, 4, '#6a6660', ['#4a4a48', '#8a8a84'], 0.2); ctx.restore(); rect(0, 0.5, 1, 0.5, grad(0.5, 1.0, 'rgba(10,8,6,0)', 'rgba(10,8,6,0.8)')); for (let k = 0; k < 4; k++) rect(R(0, 0.9), R(0.3, 0.6), 0.08, 0.1, 'rgba(230,225,215,0.5)'); skirting('#2a2826'); });
  cell(2, 6, false, () => { rect(0, 0, 1, 1, '#8a857c'); tiles(8, 'rgba(0,0,0,0.05)', 'rgba(255,255,255,0.04)'); dirt(30, 0.35); debris(70, ['#d8d0c0', '#8a6a4a', '#c8102e', '#1b6ef2', '#f2f2f2', '#2a2a2a', '#e8c840']); shards(60); });
  cell(3, 6, false, () => { rect(0, 0, 1, 1, '#4a4640'); dirt(20, 0.5); panels([[0.15, 0.2, 0.25, 0.12], [0.6, 0.65, 0.25, 0.12]], '#6a6660'); ctx.save(); ctx.translate(0.6, 0.25); ctx.rotate(0.4); rect(0, 0, 0.25, 0.12, '#5a5650'); ctx.restore(); });
  cell(4, 6, true, () => { // near: overturned shelf, boxes, a chair on its side
    ctx.save(); ctx.translate(0.08, 0.0); ctx.rotate(0.2); rect(0, 0, 0.32, 0.06, '#6a6660'); rect(0, 0.06, 0.32, 0.012, '#4a4844'); ctx.restore();
    for (let k = 0; k < 6; k++) { ctx.save(); ctx.translate(R(0.45, 0.95), 0); ctx.rotate(R(-0.4, 0.4)); rect(0, 0, R(0.04, 0.08), R(0.03, 0.07), pick(['#b89a6a', '#a08458', '#d8d0c0', '#c8102e'])); ctx.restore(); }
    ctx.save(); ctx.translate(0.6, 0.06); ctx.rotate(1.4); chair(0, 1, '#2a2622'); ctx.restore();
  });
  cell(5, 6, true, () => { ctx.save(); ctx.translate(0.15, 0.0); ctx.rotate(-0.5); shelving(0, 0.3, 0.0, 0.5, 4, '#6a6660', ['#4a4a48', '#8a8a84', '#d8d0c0'], 0.25); ctx.restore(); rect(0.55, 0, 0.35, 0.26, '#4a4440'); rect(0.53, 0.26, 0.39, 0.02, '#2a2826'); rect(0.6, 0.06, 0.12, 0.1, '#1a1816'); });

  // 7 launderette: washing machines and dryers along the wall, a bench, a folding table
  const machine = (x, y, w, h, door) => { rect(x, y, w, h, '#e8eae8'); rect(x, y + h - 0.03, w, 0.03, '#c8ccc8'); rect(x + w * 0.65, y + h - 0.025, w * 0.25, 0.012, '#3a3e42'); ctx.fillStyle = '#7a8086'; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.42, w * 0.36, w * 0.36 * 1.55, 0, 0, 7); ctx.fill(); ctx.fillStyle = door; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.42, w * 0.28, w * 0.28 * 1.55, 0, 0, 7); ctx.fill(); rect(x, y, w, 0.006, 'rgba(0,0,0,0.3)'); };
  const doors = ['#2a3a4a', '#3a5a7a', '#5a6a7a', '#2a2e34', '#8a5a6a'];
  cell(0, 7, false, () => { wall('#d8e4ea', '#e8f0f2'); for (let x = 0.03; x < 0.95; x += 0.105) machine(x, 0.0, 0.095, 0.26, pick(doors)); for (let x = 0.03; x < 0.95; x += 0.105) machine(x, 0.46, 0.095, 0.2, '#2a2e34'); rect(0, 0.27, 1, 0.012, '#9aa4aa'); rect(0.02, 0.32, 0.25, 0.1, '#f2f2f2'); for (let k = 0; k < 4; k++) rect(0.04, 0.34 + k * 0.02, R(0.08, 0.2), 0.008, '#3a6ab0'); cornice('#c8d4da'); skirting('#8a949a'); });
  cell(1, 7, false, () => { wall('#d8e4ea', '#e8f0f2'); for (let y = 0.04; y < 0.5; y += 0.06) rect(0, y, 1, 0.004, '#b8c4ca'); rect(0.2, 0.45, 0.4, 0.25, '#b89a6a'); for (let k = 0; k < 7; k++) rect(R(0.22, 0.52), R(0.47, 0.64), 0.06, 0.05, pick(['#f2f2f2', '#f2e040', '#e05a8a', '#8ac8f2'])); rect(0.72, 0.3, 0.1, 0.32, '#3a6ab0'); cornice('#c8d4da'); skirting('#8a949a'); });
  cell(2, 7, false, () => { tiles(10, '#9aa0a4', '#a8aeb2', '#7a8084'); dirt(10, 0.1); });
  cell(3, 7, false, () => { rect(0, 0, 1, 1, '#e8eef0'); panels([[0.1, 0.2, 0.8, 0.04], [0.1, 0.5, 0.8, 0.04], [0.1, 0.8, 0.8, 0.04]], '#ffffff'); });
  cell(4, 7, true, () => { rect(0.1, 0.11, 0.35, 0.025, '#b89a6a'); rect(0.12, 0, 0.02, 0.11, '#3a3e42'); rect(0.41, 0, 0.02, 0.11, '#3a3e42'); rect(0.62, 0, 0.12, 0.09, '#d8d8d0'); rect(0.63, 0.09, 0.1, 0.04, '#e05a8a'); person(0.25, 0.4, '#3a3a40'); });
  cell(5, 7, true, () => { rect(0.3, 0, 0.45, 0.24, '#e8eae8'); rect(0.28, 0.24, 0.49, 0.02, '#c8ccc8'); for (let k = 0; k < 4; k++) rect(0.32 + k * 0.1, 0.26, 0.08, 0.02 + k * 0.008, pick(['#f2f2f2', '#8ac8f2', '#e8c840'])); });

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------ the shader
const VERT_HEAD = /* glsl */`
varying vec3 vIntV;
varying vec3 vIntN;`;
const VERT_BODY = /* glsl */`
vIntV = mvPosition.xyz;
vIntN = normalize(normalMatrix * normal);`;

const FRAG_HEAD = /* glsl */`
#define IPI 6.2831853
uniform sampler2D uIntAtlas;
uniform float uIntGlow;
uniform vec4 uIntRect;  // the glazing in the shop texture: u0 v0 u1 v1
uniform vec4 uIntKind;  // theme row, chance its lights are on, breakage (0..1), smashed (every pane broken)
uniform vec3 uIntTint;  // the colour of its lights
varying vec3 vIntV;
varying vec3 vIntN;
float iH(float n) { return fract(sin(n * 91.3458 + 47.853) * 43758.5453); }
vec4 iTex(float row, float col, vec2 uv, float lod) {
  uv = clamp(uv, 0.008, 0.992);
  return textureLod(uIntAtlas, vec2((col + uv.x) / ${COLS}.0, (${ROWS - 1}.0 - row + uv.y) / ${ROWS}.0), lod);
}
// The room behind a shop window. muv: the shop texture's uv (u: bay number + position across
// it; v: metres per u-unit x10 + height); pix: metres per pixel on the glass. Returns the
// light from the room (rgb) and the glass left in the frame (a); crack: white cracks and frost.
vec4 shopInterior(vec2 muv, float pix, out float crack) {
  crack = 0.0;
  float mu = floor(muv.y) > 0.5 ? floor(muv.y) * 0.1 : 6.0; // metres per u-unit
  float mv = 4.5;                                            // metres per v-unit
  float fu = fract(muv.x), fv = fract(muv.y);
  float seed = iH(floor(muv.x) * 1.618 + floor(muv.y) * 0.37);
  // the room's frame in view space: x along the front, y up, z into the building
  vec3 N = normalize(vIntN);
  vec3 Up = normalize(viewMatrix[1].xyz);
  vec3 T = normalize(cross(Up, N));
  vec3 rv = normalize(vIntV);
  vec3 rd = vec3(dot(rv, T), dot(rv, Up), max(-dot(rv, N), 1e-3));
  if (abs(rd.x) < 1e-4) rd.x = 1e-4;
  if (abs(rd.y) < 1e-4) rd.y = 1e-4;
  float x0 = uIntRect.x * mu - 0.35, x1 = uIntRect.z * mu + 0.35;
  float y1 = uIntRect.w * mv + 0.3;
  float D = 3.6 + 2.6 * iH(seed + 1.3);
  vec3 o = vec3(fu * mu, fv * mv, 0.0);
  float tx = ((rd.x > 0.0 ? x1 : x0) - o.x) / rd.x;
  float ty = ((rd.y > 0.0 ? y1 : 0.0) - o.y) / rd.y;
  float tz = D / rd.z;
  float th = min(tx, min(ty, tz));
  vec3 h = o + rd * th;
  vec2 W = vec2(x1 - x0, y1);
  bool mirror = iH(seed + 5.1) < 0.5;
  float hx = mirror ? (x1 - h.x) / W.x : (h.x - x0) / W.x;
  // lights on or off; the gutted theme never
  bool smashed = uIntKind.w > 0.5;
  float gut = smashed || iH(seed + 6.6) < uIntKind.z * 0.35 ? 1.0 : 0.0;
  float row = gut > 0.5 ? 6.0 : uIntKind.x;
  float on = gut < 0.5 && iH(seed + 4.4) < uIntKind.y ? 1.0 : 0.0;
  float lod = log2(max(pix * (1.0 + th / max(length(vIntV), 0.1)) * 34.0, 1e-3));
  // each face its own share of the light: the floor most, the side walls and ceiling less
  vec4 c; float e, fk;
  if (th == tz) { c = iTex(row, 0.0, vec2(hx, h.y / W.y), lod); e = min(min(h.x - x0, x1 - h.x), min(h.y, y1 - h.y)); fk = 0.85; }
  else if (th == tx) { c = iTex(row, 1.0, vec2(h.z / D, h.y / W.y), lod); e = min(min(h.y, y1 - h.y), D - h.z); fk = 0.68; }
  else if (rd.y < 0.0) { c = iTex(row, 2.0, vec2(hx, h.z / D), lod); e = min(min(h.x - x0, x1 - h.x), D - h.z); fk = 1.0; }
  else { c = iTex(row, 3.0, vec2(hx, h.z / D), lod); e = min(min(h.x - x0, x1 - h.x), D - h.z); fk = 0.6; }
  vec3 col = c.rgb * fk * mix(0.35, 1.0, smoothstep(0.0, 0.9, e));
  // furniture: two cut-out layers across the room
  float z1 = 0.9 + 0.7 * iH(seed + 2.1), z2 = min(z1 + 1.1 + 0.7 * iH(seed + 3.7), D - 0.25);
  float zh = h.z;
  if (z2 < zh) {
    vec3 p = o + rd * (z2 / rd.z);
    if (p.y > 0.0 && p.y < y1 && p.x > x0 && p.x < x1) {
      float u = mirror ? (x1 - p.x) / W.x : (p.x - x0) / W.x;
      vec4 m = iTex(row, 5.0, vec2(u, p.y / W.y), lod);
      col = mix(col, m.rgb * 0.85, m.a);
    }
  }
  if (z1 < zh) {
    vec3 p = o + rd * (z1 / rd.z);
    if (p.y > 0.0 && p.y < y1 && p.x > x0 && p.x < x1) {
      float u = mirror ? (x1 - p.x) / W.x : (p.x - x0) / W.x;
      vec4 m = iTex(row, 4.0, vec2(u, p.y / W.y), lod);
      col = mix(col, m.rgb * 0.8, m.a);
    }
  }
  // light: the shop's own (falling off towards the back) or the street's, spilling in
  float dk = zh / D;
  vec3 Lc = on > 0.5 ? uIntTint * (0.2 + 0.28 * uIntGlow) * (1.0 - 0.4 * dk)
                     : vec3(0.75 / (1.0 + 2.6 * uIntGlow)) * (1.0 - 0.55 * dk);
  vec3 room = col * Lc;

  // the glass: two panes, each intact, cracked, holed or gone
  float s = (fu - uIntRect.x) / (uIntRect.z - uIntRect.x), t = (fv - uIntRect.y) / (uIntRect.w - uIntRect.y);
  float pane = step(0.5, s);
  vec2 q = vec2(fract(clamp(s, 0.0, 0.9999) * 2.0), t);
  vec2 ps = vec2((uIntRect.z - uIntRect.x) * mu * 0.5, (uIntRect.w - uIntRect.y) * mv);
  float sp = seed * 3.7 + pane * 1.91;
  float r0 = iH(sp + 0.5), brk = uIntKind.z;
  float state = smashed ? (r0 < 0.45 ? 3.0 : 2.0) : r0 < 0.1 * brk ? 3.0 : r0 < 0.3 * brk ? 2.0 : r0 < 0.62 * brk ? 1.0 : 0.0;
  if (gut > 0.5 && state < 2.0) state = 2.0;
  float hole = 0.0;
  if (state > 0.5) {
    vec2 c0 = vec2(0.25 + 0.5 * iH(sp + 7.7), 0.2 + 0.5 * iH(sp + 8.8));
    vec2 d = (q - c0) * ps; float r = length(d), a = atan(d.y, d.x);
    float w = max(0.005, pix * 0.9);
    float R = 0.0;
    if (state > 1.5 && state < 2.5) {
      float K = 9.0, sa = (a / IPI + 0.5) * K, k0 = floor(sa), f = sa - k0;
      float R0 = 0.3 + 0.4 * iH(sp + 9.9);
      R = R0 * (0.35 + 0.65 * mix(iH(sp + k0 * 1.37), iH(sp + mod(k0 + 1.0, K) * 1.37), f));
      hole = step(r, R);
      crack = max(crack, (1.0 - smoothstep(0.0, 0.05, r - R)) * 0.35);
    }
    if (state > 2.5) {
      vec2 ed = vec2(min(q.x, 1.0 - q.x) * ps.x, min(q.y, 1.0 - q.y) * ps.y);
      bool vert = ed.x < ed.y;
      float e = min(ed.x, ed.y);
      float pp = vert ? q.y * ps.y + (q.x < 0.5 ? 0.0 : 7.0) : q.x * ps.x + (q.y < 0.5 ? 13.0 : 19.0);
      float sg = pp / 0.22, k0 = floor(sg), f = sg - k0;
      float jag = mix(iH(sp + k0 * 2.13), iH(sp + (k0 + 1.0) * 2.13), f);
      float rim = 0.02 + 0.32 * jag * jag * (q.y < 0.5 && !vert ? 1.4 : 1.0);
      hole = step(rim, e);
      crack = max(crack, (1.0 - smoothstep(w * 0.5, w * 2.0, abs(e - rim))) * 0.8);
    } else {
      // cracks: radial lines from the impact, two broken rings
      float reach = state > 1.5 ? 1.0 : 0.6;
      for (int i = 0; i < 11; i++) {
        float fi = float(i);
        float ai = (fi + iH(sp + fi * 2.3)) / 11.0 * IPI - IPI * 0.5;
        float L = reach * (0.25 + 1.3 * iH(sp + fi * 4.1));
        float da = a - ai;
        float along = cos(da) * r;
        float dist = abs(sin(da) * r + 0.012 * sin(along * 23.0 + fi * 5.0));
        crack = max(crack, (1.0 - smoothstep(w * 0.4, w * 1.4, dist)) * step(0.0, along) * (1.0 - smoothstep(L * 0.6, L, along)));
      }
      for (int j = 0; j < 2; j++) {
        float fj = float(j);
        float rr = (0.1 + 0.16 * fj) * (state > 1.5 ? 2.2 : 1.0) * (0.8 + 0.4 * iH(sp + floor((a / IPI + 0.5) * 11.0) + fj * 11.0));
        crack = max(crack, (1.0 - smoothstep(w * 0.4, w * 1.4, abs(r - rr))) * 0.8);
      }
    }
    crack *= 1.0 - hole;
  }
  return vec4(room, 1.0 - hole);
}`;

// Patch a shop-front material: its map's transparent texels become windows onto a room.
// spec: { rect: [u0, v0, u1, v1] of the glazing, theme, lights (chance on), tint, breakage, smashed }
export function addInterior(mat, spec) {
  const u = {
    uIntRect: { value: new THREE.Vector4(...spec.rect) },
    uIntKind: { value: new THREE.Vector4(spec.theme, spec.lights ?? 0.6, spec.breakage ?? 0.6, spec.smashed ? 1 : 0) },
    uIntTint: { value: new THREE.Color(spec.tint ?? 0xffe2b8) },
  };
  const std = !mat.isMeshBasicMaterial;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, INT);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>${VERT_HEAD}`)
      .replace('#include <project_vertex>', `#include <project_vertex>${VERT_BODY}`);
    sh.fragmentShader = sh.fragmentShader
      // cracks catch the light: the scene's on a lit material, a little of the room's on an unlit one
      .replace('#include <common>', `#include <common>
#define I_CRACK ${std ? '0.65' : '0.16'}${FRAG_HEAD}`)
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
  // derivatives first, outside any branch
  float iPix = max(length(dFdx(vIntV)), length(dFdy(vIntV)));
  float iA = 1.0, iCrack = 0.0;
  vec4 iRoom = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_MAP
  iA = sampledDiffuseColor.a;
  if (iA < 0.995) {
    iRoom = shopInterior(vMapUv, iPix, iCrack);
    // a hole takes the grime on the glass with it, not the frame
    iA = iA > 0.97 ? iA : iA * iRoom.a;
    diffuseColor.rgb = mix(vec3(0.004 + I_CRACK * iCrack), diffuseColor.rgb, iA);
    diffuseColor.a = 1.0;
  }
  #endif`)
      .replace('#include <opaque_fragment>', /* glsl */`
  if (iA < 0.995) {
    float iT = mix(0.78 * (1.0 - 0.85 * iCrack), 1.0, 1.0 - iRoom.a);
    outgoingLight = mix(outgoingLight * iRoom.a + iRoom.rgb * iT, outgoingLight, iA);
  }
  #include <opaque_fragment>`);
    if (std) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
  roughnessFactor = mix(mix(0.04, 0.5, iCrack), roughnessFactor, iA);`);
  };
  mat.customProgramCacheKey = () => `shopInterior:${std ? 'std' : 'basic'}`;
  mat.needsUpdate = true;
  return mat;
}
