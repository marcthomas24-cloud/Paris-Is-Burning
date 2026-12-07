// Levels: per-level configuration, lighting presets and progression.
//  Level 1 · the existing mission (Missions), late afternoon.
//  Level 2 · the same boulevard later that night (Level2), pushing back down
//            the boulevard from Rue Oberkampf. Increment 1 lays out its route only.
// Lighting presets only change colours, intensities, fog and uniforms; they
// never add or remove lights, so switching does not recompile any shaders.
import { Missions, PHASES } from './missions.js';
import { Level2, L2_PHASES } from './level2.js';
import { Level3, L3_PHASES, L3_CROWD, L3_EVENTS } from './level3.js';
import { DISTRICT } from './district.js';
import { Level4, L4_PHASES, L4_CROWD, L4_EVENTS } from './level4.js';
import { STATION, stationArea } from './station.js';
import { Level5, L5_PHASES, L5_CROWD, L5_EVENTS } from './level5.js';
import { QUAYS, quaysArea } from './quays.js';
import { Level6, L6_PHASES, L6_CROWD, L6_EVENTS } from './level6.js';
import { REP, repArea } from './republique.js';

export const LIGHTING = {
  // the original look, values unchanged
  dusk: {
    hemiSky: 0xc4c6ca, hemiGround: 0x5a5044, hemiI: 1.7,
    sunColor: 0xffd6a8, sunI: 2.4, sunOffset: [-30, 70, -38],
    exposure: 1.15, baseFog: 0.0088, fogA: 0x7f786f, fogB: 0x6e6258,
    sky: { horizon: [0.62, 0.56, 0.50], low: [0.50, 0.47, 0.45], top: [0.24, 0.27, 0.31], glow: [0.9, 0.55, 0.28], glowK: 0.45, haze: [0.38, 0.33, 0.30] },
    lamp: 0.4, beaconOn: 14, beaconOff: 2, fireLight: 1, windowGlow: 0.5, puddleEnv: 0.32, smokeTint: [1, 1, 1],
  },
  // night: cool moonlight fill, sodium lamps, fire and beacons do the lighting.
  // Kept bright enough that silhouettes read against the street (gameplay first).
  night: {
    hemiSky: 0x4a5a80, hemiGround: 0x2a2018, hemiI: 1.05,
    sunColor: 0x9db4e8, sunI: 0.75, sunOffset: [26, 70, -30],
    exposure: 1.3, baseFog: 0.0105, fogA: 0x23262e, fogB: 0x3a2c22,
    sky: { horizon: [0.20, 0.13, 0.09], low: [0.08, 0.08, 0.10], top: [0.02, 0.03, 0.05], glow: [0.75, 0.32, 0.12], glowK: 0.35, haze: [0.16, 0.10, 0.07] },
    lamp: 3.2, beaconOn: 24, beaconOff: 3, fireLight: 1.7, windowGlow: 1.8, puddleEnv: 0.5, smokeTint: [0.42, 0.39, 0.38],
  },
  // Level 3: later the same night, a large square. Cooler and a little clearer than `night`,
  // so the far side of the square and its landmarks still read through the haze.
  night3: {
    hemiSky: 0x52648c, hemiGround: 0x2a2420, hemiI: 1.15,
    sunColor: 0xa6bce8, sunI: 0.8, sunOffset: [26, 70, -30],
    exposure: 1.35, baseFog: 0.0092, fogA: 0x252a34, fogB: 0x3a2e26,
    sky: { horizon: [0.17, 0.14, 0.13], low: [0.08, 0.09, 0.12], top: [0.02, 0.03, 0.06], glow: [0.55, 0.28, 0.14], glowK: 0.28, haze: [0.14, 0.12, 0.11] },
    lamp: 3.6, beaconOn: 26, beaconOff: 3, fireLight: 1.5, windowGlow: 1.8, puddleEnv: 0.6, smokeTint: [0.44, 0.42, 0.42],
  },
  // Level 4: a station at night. The same lights do an interior's work: the "sun" comes almost
  // straight down like the hall's lamps (the roofs cast no shadow), the fill is warm and even.
  station: {
    hemiSky: 0xb9c0cc, hemiGround: 0x8a8274, hemiI: 1.7,
    sunColor: 0xfff0d8, sunI: 1.35, sunOffset: [8, 70, 14],
    exposure: 1.2, baseFog: 0.0065, fogA: 0x1c2028, fogB: 0x30281f,
    sky: { horizon: [0.16, 0.12, 0.10], low: [0.07, 0.08, 0.11], top: [0.02, 0.03, 0.05], glow: [0.6, 0.28, 0.12], glowK: 0.3, haze: [0.13, 0.11, 0.10] },
    lamp: 3.4, beaconOn: 24, beaconOff: 3, fireLight: 1.4, windowGlow: 1.4, puddleEnv: 0.4, smokeTint: [0.5, 0.48, 0.47],
  },
  // Level 5: the canal an hour before dawn. Mist on the water, the lamps along the promenades,
  // a cold moon high over the quays.
  canal: {
    hemiSky: 0x66769a, hemiGround: 0x46403a, hemiI: 1.7,
    sunColor: 0xa9bfe6, sunI: 1.25, sunOffset: [-24, 70, 30],
    exposure: 1.22, baseFog: 0.0095, fogA: 0x141a24, fogB: 0x2a2420,
    sky: { horizon: [0.12, 0.13, 0.17], low: [0.06, 0.08, 0.13], top: [0.02, 0.03, 0.07], glow: [0.5, 0.3, 0.18], glowK: 0.22, haze: [0.12, 0.12, 0.14] },
    lamp: 3.8, beaconOn: 24, beaconOff: 3, fireLight: 1.6, windowGlow: 1.6, puddleEnv: 0.55, smokeTint: [0.42, 0.42, 0.44],
  },
  // Level 6: Place de la République from 05h10 (the blue hour) to 05h40 (first light). The level
  // moves from `dawn0` to `dawn` as it is played (mixLighting): the same lights, other values.
  dawn0: {
    hemiSky: 0x5a6a92, hemiGround: 0x3a342e, hemiI: 1.45,
    sunColor: 0xa8bce6, sunI: 0.9, sunOffset: [40, 40, 60],
    exposure: 1.3, baseFog: 0.0085, fogA: 0x2a3142, fogB: 0x3a3230,
    sky: { horizon: [0.24, 0.22, 0.28], low: [0.11, 0.13, 0.2], top: [0.03, 0.05, 0.11], glow: [0.6, 0.36, 0.3], glowK: 0.3, haze: [0.18, 0.17, 0.2] },
    lamp: 3.2, beaconOn: 22, beaconOff: 3, fireLight: 1.3, windowGlow: 1.4, puddleEnv: 0.55, smokeTint: [0.5, 0.5, 0.54],
  },
  dawn: {
    hemiSky: 0xa9b6cc, hemiGround: 0x6a5a4a, hemiI: 1.75,
    sunColor: 0xffc49a, sunI: 1.9, sunOffset: [60, 22, 50],
    exposure: 1.18, baseFog: 0.0075, fogA: 0x8a8c96, fogB: 0x8a7464,
    sky: { horizon: [0.86, 0.6, 0.48], low: [0.56, 0.52, 0.56], top: [0.26, 0.34, 0.48], glow: [1.0, 0.62, 0.36], glowK: 0.55, haze: [0.6, 0.5, 0.46] },
    lamp: 0.6, beaconOn: 14, beaconOff: 2, fireLight: 1, windowGlow: 0.35, puddleEnv: 0.4, smokeTint: [0.85, 0.8, 0.78],
  },
};

// A preset between two others (k 0: a, 1: b), for a level whose light changes while it is
// played (Level 6's dawn). Colours mix in RGB; everything else is linear.
const lerpHex = (a, b, k) => {
  const c = (h, s) => (h >> s) & 255;
  return [16, 8, 0].reduce((v, s) => v | (Math.round(c(a, s) + (c(b, s) - c(a, s)) * k) << s), 0);
};
const lerpArr = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export function mixLighting(a, b, k) {
  const A = LIGHTING[a], B = LIGHTING[b], out = { sky: {} };
  for (const key of Object.keys(A)) {
    const x = A[key], y = B[key];
    if (key === 'sky') { for (const s of Object.keys(x)) out.sky[s] = Array.isArray(x[s]) ? lerpArr(x[s], y[s], k) : x[s] + (y[s] - x[s]) * k; }
    else if (Array.isArray(x)) out[key] = lerpArr(x, y, k);
    else if (/^(hemiSky|hemiGround|sunColor|fogA|fogB)$/.test(key)) out[key] = lerpHex(x, y, k);
    else out[key] = x + (y - x) * k;
  }
  return out;
}

export const LEVELS = {
  1: {
    id: 1, name: 'BOULEVARD DE LA RÉPUBLIQUE', tag: 'Boulevard de la République · 18h47',
    Missions, phases: PHASES, lighting: 'dusk',
    start: { x: 0.5, z: 141, heading: Math.PI },
  },
  2: {
    id: 2, name: 'NUIT', tag: 'Boulevard de la République · 01h12',
    Missions: Level2, phases: L2_PHASES, lighting: 'night', weather: 'rain', hazardDir: 1,
    policeOff: ['injured', 'guard'], // the cut-off officers were extracted at the end of Level 1
    reserveCrews: true,              // extra looting crews along the Level 2 route
    music: true,                     // synthesised score (music.js); Level 1 keeps its original soundscape
    start: { x: -1.5, z: -100, heading: 0 },
  },
  // The escort mission (Level3), with the Fixer's fight. Completing Level 2 unlocks it.
  3: {
    id: 3, name: 'THE BREAKOUT', tag: 'Place du Château-d\'Eau · 02h20',
    Missions: Level3, phases: L3_PHASES, lighting: 'night3', weather: 'wet', hazardDir: 1,
    policeOff: ['injured', 'guard'], reserveCrews: true, districtCrews: true, music: true, musicTheme: 'l3',
    start: { x: 4.2, z: 170.5, heading: 0 }, bounds: DISTRICT.bounds, // beside the transfer van, south of the CRS vans parked across the lane
    district: 'l3', cordonOpen: true, brawls: false,
    crowdLayout: L3_CROWD, events: L3_EVENTS, sirenLanes: [240, 395, 470],
  },
  // The station (Level4): no boss, a crush to prevent. Completing Level 3 unlocks it.
  4: {
    id: 4, name: 'LAST TRAIN', tag: 'Gare de l\'Est · 03h10',
    Missions: Level4, phases: L4_PHASES, lighting: 'station', weather: 'wet', hazardDir: 1,
    policeOff: ['line', 'squad', 'injured', 'guard'], music: true, musicTheme: 'l3',
    start: STATION.start, bounds: STATION.bounds,
    district: 'l4', brawls: false, direct: true, // direct: the officer can point and call (F)
    crowdLayout: L4_CROWD, events: L4_EVENTS, sirenLanes: [560, 585],
    layout: STATION, areaAt: stationArea, // developer tools
  },
  // The canal (Level5): a squad of four to place along two quays. Completing Level 4 unlocks it.
  5: {
    id: 5, name: 'THE QUAYS', tag: 'Canal Saint-Martin · 04h05',
    Missions: Level5, phases: L5_PHASES, lighting: 'canal', weather: 'drizzle', hazardDir: 1,
    policeOff: ['line', 'injured', 'guard'], music: true, musicTheme: 'l3',
    start: QUAYS.start, bounds: QUAYS.bounds,
    district: 'l5', brawls: false, order: true, // order: the officer commands a squad (1 / 2 / 3)
    crowdLayout: L5_CROWD, events: L5_EVENTS, sirenLanes: [-880, -520],
    layout: QUAYS, areaAt: quaysArea, // developer tools
  },
  // The square at dawn (Level6): no fight to win, a night to end. Completing Level 5 unlocks it.
  6: {
    id: 6, name: 'DAWN', tag: 'Place de la République · 05h10',
    Missions: Level6, phases: L6_PHASES, lighting: 'dawn0', weather: 'wet', hazardDir: 1,
    policeOff: [], music: true, musicTheme: 'l3',
    start: REP.start, bounds: REP.bounds,
    district: 'l6', brawls: false, direct: true, order: true, talk: true, // talk: E with the baton down
    crowdLayout: L6_CROWD, events: L6_EVENTS, sirenLanes: [-1100, -1080],
    layout: REP, areaAt: repArea, // developer tools
  },
};

// Unlocks and records persist on this device. Storage can be unavailable (private windows,
// blocked site data), so every access is guarded and failure means "locked" and "no record".
//   { unlocked: { 2: true }, records: { 1: { plays, wins, bestScore, bestMedal, bestTime, bestRun, last } },
//     lastPlayed: 1, finaleSeen: true }
// Saves from before the campaign hold only `unlocked`; they read as they are.
const KEY = 'parisBurning.progress.v1';
export const Progress = {
  _read() { try { const p = JSON.parse(localStorage.getItem(KEY)); return p && typeof p === 'object' ? p : {}; } catch { return {}; } },
  _write(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* not persisted */ } },
  // (a save that finished the level before, made when the campaign was shorter, opens the next one)
  unlocked(id) { const p = this._read(), prev = (p.records || {})[id - 1]; return id === 1 || !!(p.unlocked || {})[id] || !!(LEVELS[id] && prev && prev.wins); },
  unlock(id) { if (!LEVELS[id]) return; const p = this._read(); p.unlocked = { ...(p.unlocked || {}), [id]: true }; this._write(p); },
  // completed: won at least once (or, in a save from before records, the next level is unlocked)
  completed(id) { const r = this.record(id); return !!(r && r.wins) || this.unlocked(id + 1) && !!LEVELS[id + 1]; },
  record(id) { const r = (this._read().records || {})[id]; return r && typeof r === 'object' ? r : null; },
  lastPlayed() { const id = +this._read().lastPlayed; return LEVELS[id] ? id : null; },
  finaleSeen() { return !!this._read().finaleSeen; },
  setFinaleSeen() { const p = this._read(); p.finaleSeen = true; this._write(p); },
  // One finished run (won or failed) with its medal. Only completed runs set bests, and a worse run
  // never replaces a better one. Returns what it improved, for the results' NEW BEST tags.
  addRun(id, run, medal) {
    if (!LEVELS[id]) return {};
    const p = this._read(), recs = p.records = p.records || {};
    const r = recs[id] = { plays: 0, wins: 0, bestScore: 0, bestMedal: -1, bestTime: null, bestRun: null, last: null, ...(recs[id] || {}) };
    r.plays++;
    p.lastPlayed = id;
    const out = { firstWin: false, score: false, medal: false, time: false };
    if (run.win) {
      const sum = { score: run.score, arrests: run.arrests, damage: run.damage, peaceful: run.peaceful, home: run.home, trampled: run.trampled, squad: run.squad, burnt: run.burnt, agreed: run.agreed, blows: run.blows, cleared: run.cleared, time: Math.round(run.time), medal, win: true };
      out.firstWin = !r.wins;
      out.score = run.score > r.bestScore; out.medal = medal > r.bestMedal; out.time = r.bestTime === null || run.time < r.bestTime;
      r.wins++;
      if (out.score) r.bestScore = run.score;
      if (out.time) r.bestTime = Math.round(run.time);
      // the best run is the one with the best medal (the higher score breaks a tie)
      if (out.medal || (medal === r.bestMedal && (!r.bestRun || run.score > r.bestRun.score))) r.bestRun = sum;
      if (out.medal) r.bestMedal = medal;
      r.last = sum;
    }
    this._write(p);
    return out;
  },
  reset() { this._write({}); },
};
