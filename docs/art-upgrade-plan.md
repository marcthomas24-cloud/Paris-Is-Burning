# Art upgrade plan (three.js)

Goal: make the city look less blocky and more real, while keeping the game in three.js and in
the browser. Work goes in slices. Each slice must keep seeded runs identical (new geometry is
built inside `quietly()` and draws on its own random stream), cost little frame time, and
work on phones.

## Slice 1: Haussmann façades in relief (done)

- Windows are now geometry instead of paint: framed French windows from a window atlas
  (dark, net curtains, shutters, lit), stone surrounds, sills, keystones, pediments over the
  second floor, wrought-iron balconnettes with handrails, and string courses.
- Ground-floor stone piers between shop bays; dormers on the mansard roofs; plain zinc with
  standing seams in place of the painted dormers.
- Normal maps generated from the canvases: wall courses, paving joints, cobbles, asphalt
  cracks, zinc seams.
- Window glass reflects the sky (env map). The rooms behind the lit windows glow by level:
  `windowGlow` in each `LIGHTING` preset (low at dusk and dawn, high at night).
- Applies to every level built from `World._building`: 1, 2, 5 and 6.
- Cost on Level 1: about +13% triangles (1.72M to 1.95M), three more merged meshes (window,
  trim, handrail), and no measurable change in frame time in the test browser.
- Seeded runs are unchanged: the Level 1 bot run (seed 1) gives the same score, stats and
  crowd fingerprint as before, and Levels 2, 5 and 6 replay identically for 12 s. Every new
  three.js object is created inside `artQuietly()`, a random stream of its own. It can't
  share `quietly()`'s stream, because later builds draw from that one (Level 6's crowd
  takes its blink timers from it).
- Before and after: `docs/art-upgrade-slice1.jpg`.

## Next slices (proposed order)

1. **Trees.** Replace the sphere clusters with plane trees: a branching trunk and alpha-cut
   leaf cards, swaying in the wind. They're the most "blocky" thing left on screen.
2. **Level 3 district façades** (`district.js`) get the same relief treatment. Their windows
   are still painted.
3. **Lighting and post.** Ambient occlusion (GTAO at half resolution, desktop only, part of
   the dynamic-resolution budget); the scene environment map applied to all materials;
   SMAA in place of the 2× MSAA.
4. **Street dressing.** Proper Paris street lamps, Wallace fountains, kiosks, bollards, gutters
   with kerb height, and decals (wet patches, soot, graffiti, posters).
5. **Vehicles.** Rounded car bodies with wheel arches and glass. Optionally CC0 glTF models,
   each logged in `release-readiness.md`.
6. **Characters.** Better materials and wrinkle normals on the riot gear. The crowd impostors
   at distance.
7. **Effects.** Fire and smoke from flipbook textures with soft particles, embers, and heat
   haze.

## Asset sourcing

Everything so far is generated in code, so there are no licence questions. If a slice needs
downloaded assets (CC0 textures, HDRIs or models from Poly Haven, ambientCG or Kenney), ask
before downloading and record each one in `docs/release-readiness.md`.
