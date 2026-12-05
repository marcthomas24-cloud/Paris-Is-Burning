// Procedural canvas textures — no external image assets are required.
import * as THREE from 'three';

let anisotropy = 4;
export function setAnisotropy(a) { anisotropy = a; }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

// Deterministic RNG so the city looks the same every run.
export function mulberry(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(ctx, w, h, amount, rnd, alpha = 0.08) {
  for (let i = 0; i < amount; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * rnd()})`;
    const s = 1 + rnd() * 2.5;
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

function grime(ctx, w, h, rnd, strength = 0.25) {
  // vertical rain streaks and darker base
  for (let i = 0; i < 40; i++) {
    const x = rnd() * w, len = h * (0.1 + rnd() * 0.5), y = rnd() * h;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(40,35,30,0)');
    g.addColorStop(0.3, `rgba(40,35,30,${0.12 * strength})`);
    g.addColorStop(1, 'rgba(40,35,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 2 + rnd() * 8, len);
  }
}

// Ground floor shop fronts — 6 m wide, 4.5 m tall.
const SHOPS = [
  { name: 'CAFÉ', bg: '#1f3b2e', fg: '#e8d9a8', glow: '#c99a55' },
  { name: 'BOULANGERIE', bg: '#5a2a1f', fg: '#f0e0c0', glow: '#e2b06a' },
  { name: 'PHARMACIE', bg: '#e8e8e2', fg: '#1a7b3c', glow: '#c8e6d0', cross: true },
  { name: 'TABAC · PRESSE', bg: '#7d1515', fg: '#ffffff', glow: '#d7a05a' },
  { name: 'BRASSERIE', bg: '#14202e', fg: '#d8b863', glow: '#d39b4a' },
  { name: '', bg: '#3b3d40', fg: '#fff', shutter: true },
  { name: 'LIBRAIRIE', bg: '#22324a', fg: '#efe5cc', glow: '#cfae76' },
  { name: '', bg: '#3b3d40', fg: '#fff', shutter: true, tag: true },
];
export const SHOP_COUNT = SHOPS.length;

export function shopTexture(i) {
  const s = SHOPS[i];
  const rnd = mulberry(500 + i * 31);
  const W = 512, H = 384;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#cdbfa4'; ctx.fillRect(0, 0, W, H);
  noise(ctx, W, H, 5000, rnd, 0.08);
  // rusticated stone bands
  ctx.fillStyle = 'rgba(70,60,45,0.22)';
  for (let y = 20; y < H; y += 34) ctx.fillRect(0, y, W, 3);
  // pillars left/right
  ctx.fillStyle = '#d8ccb2'; ctx.fillRect(0, 0, 38, H); ctx.fillRect(W - 38, 0, 38, H);
  // sign band
  ctx.fillStyle = s.bg; ctx.fillRect(38, 40, W - 76, 62);
  if (s.name) {
    ctx.fillStyle = s.fg; ctx.font = 'bold 40px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.name, W / 2, 73, W - 110);
  }
  if (s.shutter) {
    // lowered metal shutter
    ctx.fillStyle = '#6c6e70'; ctx.fillRect(48, 108, W - 96, H - 108);
    for (let y = 108; y < H; y += 9) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(48, y, W - 96, 2); ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(48, y + 3, W - 96, 1); }
    // graffiti
    const cols = ['#e53935', '#111', '#2c6ef2', '#f2f2f2', '#16a34a'];
    ctx.lineCap = 'round';
    for (let k = 0; k < 5; k++) {
      ctx.strokeStyle = cols[(k + i) % cols.length]; ctx.lineWidth = 5 + rnd() * 6;
      ctx.beginPath();
      let x = 70 + rnd() * 300, y = 160 + rnd() * 150; ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) { x += -30 + rnd() * 70; y += -40 + rnd() * 80; ctx.quadraticCurveTo(x + 20, y - 30, x, y); }
      ctx.stroke();
    }
    if (s.tag) { ctx.fillStyle = '#f2f2f2'; ctx.font = 'bold 54px Impact, sans-serif'; ctx.save(); ctx.translate(W / 2, 260); ctx.rotate(-0.08); ctx.textAlign = 'center'; ctx.fillText('ON LÂCHE RIEN', 0, 0, 380); ctx.restore(); }
  } else {
    // glazing with warm interior
    const g = ctx.createLinearGradient(0, 110, 0, H);
    g.addColorStop(0, s.glow); g.addColorStop(0.3, '#3a2d20'); g.addColorStop(1, '#17120d');
    ctx.fillStyle = g; ctx.fillRect(50, 112, W - 100, H - 130);
    // interior shapes (shelves / people silhouettes)
    for (let k = 0; k < 7; k++) { ctx.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.3})`; ctx.fillRect(60 + rnd() * 360, 200 + rnd() * 80, 20 + rnd() * 50, 100); }
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.moveTo(60, 112); ctx.lineTo(160, 112); ctx.lineTo(80, H - 18); ctx.lineTo(50, H - 18); ctx.fill();
    // door frame + mullions
    ctx.strokeStyle = '#1e1e1e'; ctx.lineWidth = 6; ctx.strokeRect(50, 112, W - 100, H - 130);
    ctx.beginPath(); ctx.moveTo(W / 2, 112); ctx.lineTo(W / 2, H - 18); ctx.stroke();
    if (s.cross) {
      ctx.fillStyle = '#18a548';
      ctx.fillRect(W - 110, 120, 20, 56); ctx.fillRect(W - 128, 138, 56, 20);
    }
    // cracked glass on some shops
    if (rnd() < 0.5) {
      ctx.strokeStyle = 'rgba(230,240,255,0.55)'; ctx.lineWidth = 1.5;
      const cx = 120 + rnd() * 260, cy = 180 + rnd() * 120;
      for (let k = 0; k < 10; k++) { const a = rnd() * 6.28; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (30 + rnd() * 70), cy + Math.sin(a) * (30 + rnd() * 70)); ctx.stroke(); }
    }
  }
  grime(ctx, W, H, rnd, 1.2);
  return tex(c);
}

export function stoneTexture() {
  const rnd = mulberry(7);
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#c8bb9f'; ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, 4000, rnd, 0.09);
  ctx.fillStyle = 'rgba(70,60,45,0.15)';
  for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y, 256, 2);
  grime(ctx, 256, 256, rnd, 1);
  return tex(c);
}

export function asphaltTexture(lanes) {
  const rnd = mulberry(lanes ? 21 : 22);
  const S = 512;
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#48494b'; ctx.fillRect(0, 0, S, S);
  noise(ctx, S, S, 26000, rnd, 0.12);
  // patches and stains
  for (let i = 0; i < 10; i++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? 0 : 70},${rnd() < 0.5 ? 0 : 70},${rnd() < 0.5 ? 0 : 70},0.08)`; ctx.beginPath(); ctx.ellipse(rnd() * S, rnd() * S, 20 + rnd() * 80, 10 + rnd() * 40, rnd() * 3, 0, 7); ctx.fill(); }
  // cracks
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1;
  for (let i = 0; i < 12; i++) { let x = rnd() * S, y = rnd() * S; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 0; j < 8; j++) { x += -12 + rnd() * 24; y += -12 + rnd() * 24; ctx.lineTo(x, y); } ctx.stroke(); }
  if (lanes) {
    // texture spans 18 m across (u) and 18 m along (v)
    ctx.fillStyle = 'rgba(225,225,215,0.75)';
    const lane = S / 4;
    for (let k = 1; k < 4; k++) {
      const x = k * lane;
      if (k === 2) { ctx.fillRect(x - 4, 0, 3, S); ctx.fillRect(x + 2, 0, 3, S); }
      else for (let y = 0; y < S; y += 128) ctx.fillRect(x - 2, y, 4, 64);
    }
    ctx.fillRect(10, 0, 4, S); ctx.fillRect(S - 14, 0, 4, S);
  }
  roadDirt(ctx, S, lanes);
  return tex(c);
}

// Years of traffic (its own random stream, so the older marks above stay put): oil drips
// down the middle of each lane, darker tyre tracks, grime along the kerbs, scuffed lines.
function roadDirt(ctx, S, lanes) {
  const rnd = mulberry(lanes ? 23 : 24), R = (a, b) => a + (b - a) * rnd();
  const lane = S / 4;
  for (let k = 0; k < 4; k++) {
    const cx = k * lane + lane / 2;
    // tyre tracks either side of the drip line
    for (const o of [-0.28, 0.28]) { const g = ctx.createLinearGradient(cx + o * lane - 14, 0, cx + o * lane + 14, 0); g.addColorStop(0, 'rgba(15,15,16,0)'); g.addColorStop(0.5, 'rgba(15,15,16,0.13)'); g.addColorStop(1, 'rgba(15,15,16,0)'); ctx.fillStyle = g; ctx.fillRect(cx + o * lane - 14, 0, 28, S); }
    for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(8,8,10,${R(0.08, 0.25)})`; ctx.beginPath(); ctx.ellipse(cx + R(-10, 10), R(0, S), R(3, 12), R(5, 22), R(-0.3, 0.3), 0, 7); ctx.fill(); }
  }
  // grime washed against the kerbs
  for (const x0 of [0, S - 30]) { const g = ctx.createLinearGradient(x0, 0, x0 + 30, 0); const a = x0 ? 0 : 0.28, b = x0 ? 0.28 : 0; g.addColorStop(0, `rgba(30,26,20,${a})`); g.addColorStop(1, `rgba(30,26,20,${b})`); ctx.fillStyle = g; ctx.fillRect(x0, 0, 30, S); }
  // dark stains and pale scuffs over the paint
  for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(10,10,10,${R(0.06, 0.16)})`; ctx.beginPath(); ctx.ellipse(R(0, S), R(0, S), R(15, 60), R(8, 30), R(0, 3), 0, 7); ctx.fill(); }
  for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(30,30,30,${R(0.2, 0.5)})`; ctx.fillRect(R(0, S), R(0, S), R(1, 4), R(1, 4)); }
}

export function pavingTexture() {
  const rnd = mulberry(31);
  const S = 256;
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#8e8a82'; ctx.fillRect(0, 0, S, S);
  const t = 32;
  for (let y = 0; y < S; y += t) for (let x = 0; x < S; x += t) {
    const v = 125 + rnd() * 25;
    ctx.fillStyle = `rgb(${v},${v - 3},${v - 8})`; ctx.fillRect(x + 1, y + 1, t - 2, t - 2);
  }
  noise(ctx, S, S, 4000, rnd, 0.1);
  for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(30,25,20,0.12)'; ctx.beginPath(); ctx.ellipse(rnd() * S, rnd() * S, 10 + rnd() * 30, 6 + rnd() * 16, rnd() * 3, 0, 7); ctx.fill(); }
  // dirt in the joints, trodden-in chewing gum and drip stains (a stream of their own)
  const r2 = mulberry(32), R = (a, b) => a + (b - a) * r2();
  ctx.fillStyle = 'rgba(35,30,24,0.35)';
  for (let k = 0; k <= S; k += t) { ctx.fillRect(k - 1.5, 0, 3, S); ctx.fillRect(0, k - 1.5, S, 3); }
  for (let i = 0; i < 70; i++) { const v = Math.floor(R(45, 95)); ctx.fillStyle = `rgba(${v},${v},${v - 4},${R(0.45, 0.8)})`; ctx.beginPath(); ctx.ellipse(R(0, S), R(0, S), R(1.5, 3.5), R(1.2, 3), R(0, 3), 0, 7); ctx.fill(); }
  for (let i = 0; i < 5; i++) { ctx.fillStyle = `rgba(25,22,18,${R(0.08, 0.16)})`; ctx.beginPath(); ctx.ellipse(R(0, S), R(0, S), R(8, 26), R(5, 14), R(0, 3), 0, 7); ctx.fill(); }
  return tex(c);
}

export function cobbleTexture() {
  const rnd = mulberry(41);
  const S = 256;
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#3c3a37'; ctx.fillRect(0, 0, S, S);
  const t = 16;
  for (let y = 0; y < S; y += t) for (let x = (y / t) % 2 ? t / 2 : 0; x < S + t; x += t) {
    const v = 85 + rnd() * 40;
    ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
    ctx.beginPath(); ctx.roundRect(x - t / 2 + 1, y + 1, t - 2, t - 2, 4); ctx.fill();
  }
  noise(ctx, S, S, 3000, rnd, 0.1);
  // grime in the gaps and dark patches (a stream of their own)
  const r2 = mulberry(42), R = (a, b) => a + (b - a) * r2();
  for (let i = 0; i < 8; i++) { ctx.fillStyle = `rgba(20,18,15,${R(0.1, 0.22)})`; ctx.beginPath(); ctx.ellipse(R(0, S), R(0, S), R(12, 40), R(8, 24), R(0, 3), 0, 7); ctx.fill(); }
  return tex(c);
}

// --- Clothing / props -------------------------------------------------------

// PSG-style home shirt: navy with a central red band edged in white.
export function psgShirtTexture(variant = 0) {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = '#132447'; ctx.fillRect(0, 0, 128, 128);
  const w = variant === 1 ? 48 : 40;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(64 - w / 2 - 6, 0, w + 12, 128);
  ctx.fillStyle = '#d4202f'; ctx.fillRect(64 - w / 2, 0, w, 128);
  // collar trim + small badge circle (generic, no logo)
  ctx.fillStyle = '#d4202f'; ctx.fillRect(0, 0, 128, 5);
  ctx.fillStyle = '#f2f2f2'; ctx.beginPath(); ctx.arc(30, 30, 7, 0, 7); ctx.fill();
  ctx.fillStyle = '#132447'; ctx.beginPath(); ctx.arc(30, 30, 4.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold 13px Arial'; ctx.textAlign = 'center';
  ctx.fillText('PARIS', 64, 64);
  return tex(c, { repeat: false });
}

// Palestinian flag: black / white / green with red triangle at the hoist.
export function palestineFlagTexture() {
  const W = 256, H = 128;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#111111'; ctx.fillRect(0, 0, W, H / 3);
  ctx.fillStyle = '#f5f5f5'; ctx.fillRect(0, H / 3, W, H / 3);
  ctx.fillStyle = '#0a8a3d'; ctx.fillRect(0, (2 * H) / 3, W, H / 3 + 1);
  ctx.fillStyle = '#d61f26';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.38, H / 2); ctx.lineTo(0, H); ctx.fill();
  return tex(c, { repeat: false });
}

// Algerian flag: green (hoist) and white halves, red crescent and star.
export function algeriaFlagTexture() {
  const W = 256, H = 170;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#006233'; ctx.fillRect(0, 0, W / 2, H);
  ctx.fillStyle = '#f7f7f7'; ctx.fillRect(W / 2, 0, W / 2, H);
  const cx = W / 2, cy = H / 2, r = H * 0.25;
  ctx.fillStyle = '#d21034';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // cut the inner circle to form the crescent (paint with the background halves)
  ctx.save(); ctx.beginPath(); ctx.arc(cx + r * 0.25, cy, r * 0.8, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#006233'; ctx.fillRect(0, 0, W / 2, H);
  ctx.fillStyle = '#f7f7f7'; ctx.fillRect(W / 2, 0, W / 2, H);
  ctx.restore();
  // five-pointed star inside the crescent
  ctx.fillStyle = '#d21034';
  const sx = cx + r * 0.32, sy = cy, R1 = r * 0.36, R2 = R1 * 0.4;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? R2 : R1; ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
  return tex(c, { repeat: false });
}

export function franceFlagTexture() {
  const [c, ctx] = canvas(192, 128);
  ctx.fillStyle = '#1f3fa0'; ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#f5f5f5'; ctx.fillRect(64, 0, 64, 128);
  ctx.fillStyle = '#e1262d'; ctx.fillRect(128, 0, 64, 128);
  return tex(c, { repeat: false });
}

// Red trade-union strike flag with a white slogan.
export function unionFlagTexture(text = 'GRÈVE') {
  const W = 256, H = 170;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#c8161d'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, H - 18, W, 18);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = text.split('\n');
  const size = lines.length > 1 ? 50 : 64;
  ctx.font = `900 ${size}px Impact, Arial Black, sans-serif`;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * (size + 4), W - 24));
  return tex(c, { repeat: false });
}

export function keffiyehTexture() {
  const [c, ctx] = canvas(64, 64);
  ctx.fillStyle = '#f0ede6'; ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 2;
  for (let i = -64; i < 128; i += 8) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 64, 64); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i + 64, 0); ctx.lineTo(i, 64); ctx.stroke(); }
  return tex(c);
}

export function placardTexture(text, bg = '#f4f1ea', fg = '#151515') {
  const [c, ctx] = canvas(256, 180);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 180);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 174);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = text.split('\n');
  const size = lines.length > 1 ? 44 : 52;
  ctx.font = `900 ${size}px Impact, Arial Black, sans-serif`;
  lines.forEach((l, i) => ctx.fillText(l, 128, 90 + (i - (lines.length - 1) / 2) * (size + 6), 236));
  return tex(c, { repeat: false });
}

export function bannerTexture(text, bg = '#f2efe8', fg = '#b31b1b') {
  const [c, ctx] = canvas(1024, 192);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1024, 192);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 112px Impact, Arial Black, sans-serif';
  ctx.fillText(text, 512, 100, 980);
  // painted drips
  const rnd = mulberry(text.length * 13);
  for (let i = 0; i < 14; i++) { ctx.fillRect(80 + rnd() * 860, 140, 4, 10 + rnd() * 40); }
  return tex(c, { repeat: false });
}

export function streetSignTexture(line1, line2) {
  const [c, ctx] = canvas(256, 96);
  ctx.fillStyle = '#1d3f7a'; ctx.beginPath(); ctx.roundRect(0, 0, 256, 96, 10); ctx.fill();
  ctx.strokeStyle = '#e8eef7'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(6, 6, 244, 84, 8); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = '13px Arial'; ctx.fillText(line1, 128, 30);
  ctx.font = 'bold 26px Arial'; ctx.fillText(line2, 128, 66, 232);
  return tex(c, { repeat: false });
}

export function shieldTexture() {
  const [c, ctx] = canvas(128, 256);
  ctx.fillStyle = 'rgba(200,215,230,0.35)'; ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = 'bold 30px Arial'; ctx.textAlign = 'center';
  ctx.fillText('POLICE', 64, 150);
  ctx.strokeStyle = 'rgba(30,40,60,0.8)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 122, 250);
  return tex(c, { repeat: false });
}

export function vestTexture(text) {
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = '#1a2233'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#e8e8e8'; ctx.font = 'bold 22px Arial'; ctx.textAlign = 'center';
  ctx.fillText(text, 64, 72);
  ctx.fillStyle = '#c9a53a'; ctx.fillRect(0, 100, 128, 6);
  return tex(c, { repeat: false });
}

export function policeTextTexture() {
  const [c, ctx] = canvas(256, 80);
  ctx.clearRect(0, 0, 256, 80);
  ctx.fillStyle = '#e9edf2'; ctx.font = 'bold 58px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('POLICE', 128, 42, 240);
  return tex(c, { repeat: false });
}

export function hairTexture() {
  const rnd = mulberry(91);
  const [c, ctx] = canvas(128, 128);
  ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const v = 90 + rnd() * 140; ctx.strokeStyle = `rgba(${v},${v},${v},0.5)`; ctx.lineWidth = 1;
    const x = rnd() * 128, y = rnd() * 128; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 4, y + 3 + rnd() * 6); ctx.stroke();
  }
  return tex(c);
}

export function sootTexture() {
  const rnd = mulberry(55);
  const [c, ctx] = canvas(128, 256);
  for (let i = 0; i < 40; i++) {
    const x = 64 + (rnd() - 0.5) * 50, y = 60 + rnd() * 190, r = 20 + rnd() * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.08 + (y / 256) * 0.1;
    g.addColorStop(0, `rgba(12,10,9,${a})`); g.addColorStop(1, 'rgba(12,10,9,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return tex(c, { repeat: false });
}

export function vanTexture() {
  // CRS van side: white/blue with stripes and POLICE lettering
  const [c, ctx] = canvas(512, 192);
  ctx.fillStyle = '#e9ecef'; ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#16337a'; ctx.fillRect(0, 108, 512, 34);
  ctx.fillStyle = '#d4202f'; ctx.fillRect(0, 142, 512, 8);
  ctx.fillStyle = '#16337a'; ctx.font = 'bold 54px Arial'; ctx.textAlign = 'center'; ctx.fillText('POLICE', 256, 90);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 22px Arial'; ctx.fillText('C R S', 256, 133);
  // windows grilles
  ctx.fillStyle = '#1b222a'; ctx.fillRect(20, 14, 90, 46);
  ctx.strokeStyle = '#888'; ctx.lineWidth = 2;
  for (let x = 24; x < 110; x += 8) { ctx.beginPath(); ctx.moveTo(x, 14); ctx.lineTo(x, 60); ctx.stroke(); }
  return tex(c, { repeat: false });
}

export function plateTexture() {
  // French number plate: white with the blue EU band on the left
  const [c, ctx] = canvas(256, 56);
  ctx.fillStyle = '#f4f4f0'; ctx.fillRect(0, 0, 256, 56);
  ctx.fillStyle = '#1f3fa0'; ctx.fillRect(0, 0, 26, 56); ctx.fillRect(230, 0, 26, 56);
  ctx.fillStyle = '#111'; ctx.font = 'bold 34px Arial'; ctx.textAlign = 'center'; ctx.fillText('AB-123-CD', 128, 40);
  return tex(c, { repeat: false });
}

export function softSpriteTexture() {
  const [c, ctx] = canvas(128, 128);
  const rnd = mulberry(77);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  // break up the disc with soft blobs for a smoky look
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    const x = rnd() * 128, y = rnd() * 128, r = 6 + rnd() * 18;
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(0,0,0,0.35)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  return tex(c, { repeat: false, srgb: false });
}

export function ringTexture() {
  const [c, ctx] = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 30, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false, srgb: false });
}

export function beamTexture() {
  const [c, ctx] = canvas(64, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0.9)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
  const h = ctx.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = h; ctx.fillRect(0, 0, 64, 256);
  return tex(c, { repeat: false, srgb: false });
}

export function railingTexture() {
  const [c, ctx] = canvas(256, 64);
  ctx.clearRect(0, 0, 256, 64);
  ctx.strokeStyle = '#151517'; ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.lineWidth = 2;
  for (let x = 8; x < 256; x += 10) { ctx.beginPath(); ctx.moveTo(x, 4); ctx.lineTo(x, 60); ctx.stroke(); }
  for (let x = 32; x < 256; x += 64) { ctx.beginPath(); ctx.arc(x, 32, 14, 0, 7); ctx.stroke(); }
  return tex(c, { srgb: true });
}

// ---------------------------------------------------------------------------
// Relief. A tangent-space normal map from a canvas, reading its brightness as height
// (dark = recessed: mortar joints, paving gaps, cracks). Not sRGB: it holds vectors.
export function normalFromCanvas(src, strength = 2) {
  const W = src.width, H = src.height;
  const s = src.getContext('2d').getImageData(0, 0, W, H).data;
  const h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) h[i] = (s[i * 4] * 0.3 + s[i * 4 + 1] * 0.59 + s[i * 4 + 2] * 0.11) / 255;
  const [c, ctx] = canvas(W, H);
  const img = ctx.createImageData(W, H), o = img.data;
  const at = (x, y) => h[((y + H) % H) * W + ((x + W) % W)]; // wraps: the maps tile
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * W + x) * 4;
    // canvas y runs down, texture v up: green flips
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}
export function normalFromTexture(t, strength) { return normalFromCanvas(t.image, strength); }

// Haussmann wall without painted windows (the windows are geometry, World._building):
// one 6 m bay across, five floors up, dressed-stone courses and rain streaks under the two
// window columns at u = 0.25 and 0.75. Returns { map, normalMap }.
export function facadeWallTexture(variant) {
  const rnd = mulberry(900 + variant * 13);
  const W = 512, H = 1024;
  const [c, ctx] = canvas(W, H), [hc, hx] = canvas(W, H);
  const stones = ['#d9ccb2', '#cfc2a6', '#e0d6c2', '#c7b99c'];
  ctx.fillStyle = stones[variant % stones.length]; ctx.fillRect(0, 0, W, H);
  hx.fillStyle = '#c8c8c8'; hx.fillRect(0, 0, W, H);
  // dressed blocks: each a touch lighter or darker, the joints sunk in the height map
  const course = 26;
  for (let y = 0, row = 0; y < H; y += course, row++) {
    const len = 70 + rnd() * 50;
    for (let x = -(row % 2) * len / 2; x < W; x += len) {
      const v = rnd() * 0.08 - 0.04;
      ctx.fillStyle = v > 0 ? `rgba(255,250,240,${v})` : `rgba(60,50,35,${-v})`;
      ctx.fillRect(x, y, len, course);
      hx.fillStyle = '#5a5a5a'; hx.fillRect(x, y, 2, course);
    }
    hx.fillStyle = '#4a4a4a'; hx.fillRect(0, y, W, 2);
    ctx.fillStyle = 'rgba(90,75,55,0.16)'; ctx.fillRect(0, y, W, 1.5);
  }
  noise(ctx, W, H, 12000, rnd, 0.07);
  noise(hx, W, H, 9000, rnd, 0.18);
  // soot and rain: streaks below each window, darker towards the street
  const floorH = H / 5;
  for (let f = 0; f < 5; f++) for (const u of [0.25, 0.75]) {
    const sill = H - f * floorH - floorH * 0.18;
    for (let k = 0; k < 5; k++) {
      const x = u * W - 50 + rnd() * 100, len = floorH * (0.2 + rnd() * 0.5);
      const g = ctx.createLinearGradient(0, sill, 0, sill + len);
      g.addColorStop(0, 'rgba(45,38,30,0.16)'); g.addColorStop(1, 'rgba(45,38,30,0)');
      ctx.fillStyle = g; ctx.fillRect(x, sill, 3 + rnd() * 10, len);
    }
  }
  const base = ctx.createLinearGradient(0, H * 0.7, 0, H);
  base.addColorStop(0, 'rgba(40,34,28,0)'); base.addColorStop(1, 'rgba(40,34,28,0.18)');
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  grime(ctx, W, H, rnd, 0.7);
  return { map: tex(c), height: hc }; // the caller turns `height` into a normal map (normalFromCanvas)
}

// Window atlas: four 1.1 x 2 m French windows side by side (u = k/4 .. (k+1)/4).
//  0, 1 dark glass with net curtains, 2 shutters half closed, 3 lit (warm room behind).
// emissive: black except the lit window's glass, so one material shows them all and a
// lighting preset turns the evening lamps up or down (emissiveIntensity).
export function windowAtlasTexture() {
  const rnd = mulberry(77);
  const CW = 128, H = 256, W = CW * 4;
  const [c, ctx] = canvas(W, H), [e, ex] = canvas(W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) {
    const x0 = k * CW, f = 8;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (k === 3) { g.addColorStop(0, '#8a6a40'); g.addColorStop(1, '#4a3420'); }
    else { g.addColorStop(0, '#53606c'); g.addColorStop(0.45, '#1c232a'); g.addColorStop(1, '#2a3036'); }
    ctx.fillStyle = g; ctx.fillRect(x0, 0, CW, H);
    // sky reflection: a pale diagonal sheen in the upper panes
    ctx.fillStyle = 'rgba(200,210,220,0.10)';
    ctx.beginPath(); ctx.moveTo(x0, 30); ctx.lineTo(x0 + CW, 0); ctx.lineTo(x0 + CW, 40); ctx.lineTo(x0, 90); ctx.fill();
    if (k === 3) {
      const eg = ex.createRadialGradient(x0 + CW / 2, H * 0.4, 5, x0 + CW / 2, H * 0.45, H * 0.6);
      eg.addColorStop(0, '#ffd59a'); eg.addColorStop(1, '#7a4a1c');
      ex.fillStyle = eg; ex.fillRect(x0 + f, f, CW - 2 * f, H - 2 * f);
    }
    if (k < 2 || k === 3) { // net curtains
      ctx.fillStyle = k === 3 ? 'rgba(255,230,190,0.35)' : 'rgba(225,220,205,0.30)';
      ctx.fillRect(x0 + f + 4, f + 6, 26, H - 2 * f - 12); ctx.fillRect(x0 + CW - f - 30, f + 6, 26, H - 2 * f - 12);
      ex.fillStyle = 'rgba(0,0,0,0.45)'; if (k === 3) { ex.fillRect(x0 + f + 4, f + 6, 26, H - 2 * f - 12); ex.fillRect(x0 + CW - f - 30, f + 6, 26, H - 2 * f - 12); }
    }
    if (k === 2) { // persiennes: grey-green slatted shutters folded half across
      for (const sx of [x0 + f, x0 + CW - f - 38]) {
        ctx.fillStyle = '#6f776a'; ctx.fillRect(sx, f, 38, H - 2 * f);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = f + 4; y < H - f; y += 7) ctx.fillRect(sx, y, 38, 2);
      }
    }
    // frame, central meeting rail and three glazing bars per leaf
    ctx.strokeStyle = '#ece8df'; ctx.lineWidth = f; ctx.strokeRect(x0 + f / 2, f / 2, CW - f, H - f);
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x0 + CW / 2, 0); ctx.lineTo(x0 + CW / 2, H); ctx.stroke();
    ctx.lineWidth = 3;
    for (let j = 1; j < 4; j++) { ctx.beginPath(); ctx.moveTo(x0, (H * j) / 4); ctx.lineTo(x0 + CW, (H * j) / 4); ctx.stroke(); }
    ex.strokeStyle = '#000'; ex.lineWidth = f; ex.strokeRect(x0 + f / 2, f / 2, CW - f, H - f);
    ex.lineWidth = 5; ex.beginPath(); ex.moveTo(x0 + CW / 2, 0); ex.lineTo(x0 + CW / 2, H); ex.stroke();
    ex.lineWidth = 3; for (let j = 1; j < 4; j++) { ex.beginPath(); ex.moveTo(x0, (H * j) / 4); ex.lineTo(x0 + CW, (H * j) / 4); ex.stroke(); }
  }
  noise(ctx, W, H, 1500, rnd, 0.05);
  const map = tex(c, { repeat: false }), emissiveMap = tex(e, { repeat: false });
  return { map, emissiveMap };
}

// Zinc for the mansards, standing seams every 40 cm, no painted dormers (they are geometry).
export function zincTexture() {
  const rnd = mulberry(12);
  const [c, ctx] = canvas(256, 256), [hc, hx] = canvas(256, 256);
  ctx.fillStyle = '#5f676e'; ctx.fillRect(0, 0, 256, 256);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    const v = rnd() * 0.1 - 0.05;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; ctx.fillRect(x, 0, 16, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(x + 2, 0, 1, 256);
    hx.fillStyle = '#ffffff'; hx.fillRect(x, 0, 2, 256);
  }
  noise(ctx, 256, 256, 2500, rnd, 0.06);
  // streaks of oxidation running down the slope
  for (let i = 0; i < 30; i++) { ctx.fillStyle = `rgba(200,205,200,${0.03 + rnd() * 0.05})`; ctx.fillRect(rnd() * 256, rnd() * 256, 3 + rnd() * 6, 40 + rnd() * 120); }
  return { map: tex(c), height: hc };
}

// Plane-tree bark (platane): grey-olive with the flaking cream and khaki patches. u runs round
// the trunk, v up it.
export function planeBarkTexture() {
  const rnd = mulberry(303);
  const W = 128, H = 256;
  const [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#7a776a'; ctx.fillRect(0, 0, W, H);
  const cols = ['#b9b08e', '#a39a74', '#8c8a70', '#d2c9a8', '#6a6a58', '#9a9c84'];
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W, y = rnd() * H, rx = 6 + rnd() * 18, ry = 8 + rnd() * 26;
    ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
    for (const dx of [-W, 0, W]) { ctx.beginPath(); ctx.ellipse(x + dx, y, rx, ry, rnd() * 0.6 - 0.3, 0, 7); ctx.fill(); }
  }
  noise(ctx, W, H, 2500, rnd, 0.12);
  return tex(c);
}

// Plane-tree foliage for the leaf cards: a 2 x 2 atlas of loose clusters of lobed leaves on
// transparency (alphaTest), each quadrant a different clump. Leaves deeper in a clump are
// darker, as they are shaded by the ones in front.
export function leafAtlasTexture() {
  const rnd = mulberry(404);
  const S = 512, Q = S / 2;
  const [c, ctx] = canvas(S, S);
  ctx.clearRect(0, 0, S, S);
  const leaf = (x, y, s, a, col) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = col;
    ctx.beginPath();
    // five pointed lobes (a palmate plane leaf), drawn as a star with curved flanks
    for (let i = 0; i <= 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? s * 0.45 : s * (i === 0 || i === 10 ? 1 : i === 4 || i === 6 ? 0.75 : 0.9);
      const px = Math.cos(ang) * r, py = Math.sin(ang) * r * 0.9 + s * 0.15;
      if (i === 0) ctx.moveTo(px, py); else ctx.quadraticCurveTo(Math.cos(ang - 0.3) * r * 0.8, Math.sin(ang - 0.3) * r * 0.75 + s * 0.15, px, py);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,40,15,0.35)'; ctx.lineWidth = 1; // the stalk and midrib
    ctx.beginPath(); ctx.moveTo(0, s * 0.7); ctx.lineTo(0, -s * 0.7); ctx.stroke();
    ctx.restore();
  };
  for (let qy = 0; qy < 2; qy++) for (let qx = 0; qx < 2; qx++) {
    const cx = qx * Q + Q / 2, cy = qy * Q + Q / 2;
    // twigs first, under the leaves
    ctx.strokeStyle = '#4a4232'; ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const a = rnd() * 6.28; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * Q * 0.38, cy + Math.sin(a) * Q * 0.38); ctx.stroke(); }
    const n = 150;
    for (let i = 0; i < n; i++) {
      const depth = i / n; // back to front: later leaves are nearer and lighter
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * Q * 0.42;
      const g = 70 + depth * 70 + rnd() * 25, red = g * (0.55 + rnd() * 0.15), blue = g * 0.35;
      const yellow = rnd() < 0.06; // a few leaves already turning
      const col = yellow ? `rgb(${Math.round(g * 1.25)},${Math.round(g * 1.05)},${Math.round(blue * 0.8)})` : `rgb(${Math.round(red)},${Math.round(g)},${Math.round(blue)})`;
      leaf(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 9 + rnd() * 9, rnd() * 6.28, col);
    }
  }
  const t = tex(c, { repeat: false });
  t.premultiplyAlpha = false;
  return t;
}
