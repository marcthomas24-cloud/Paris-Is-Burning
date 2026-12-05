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

## Slice 2: plane trees (done)

- The sphere clusters are now plane trees: a trunk with mottled plane-tree bark forking into
  limbs and boughs, and four crowns of alpha-cut leaf cards from a leaf-cluster atlas.
- Each crown's normals point outwards from the crown, not off the cards. The crown shades as
  one soft mass, both faces of a card included (the foliage shader turns off three.js's
  back-face flip).
- The leaves flutter in the wind (vertex shader, two frequencies, phase by position) and cast
  dappled shadows.
- One builder, `World.planeTree`, serves every level: the boulevard and Level 3 (`World._tree`),
  the canal (`quays.js`) and the square (`republique.js`). Each `_tree` keeps exactly the old
  draws from its layout stream (the old crowns' sizes and centres now place the new crowns).
  Each crown is one geometry, like the sphere it replaces, and the limbs are built on the art
  stream. Seeded runs are unchanged: the Level 1 bot run gives the same result, and Levels 2,
  3, 5 and 6 match for 12 s.
- Cost: about 20k triangles for all the boulevard's trees, about what the spheres used. No
  measurable frame-time change with the trees shown or hidden.
- Before and after: `docs/art-upgrade-slice2.jpg`.

## Slice 3: lighting (done)

- **Ambient occlusion** (`post.js`, GTAO): soft contact shading under cars and vans, where
  walls meet the street, in window reveals and between people. It's worked out at half
  resolution, denoised, and blended into the HDR image before bloom.
  - The depth and normal pass leaves out transparent, alpha-cut and shader materials
    (leaves, railings, glass, smoke, sky), which would otherwise print as solid squares.
  - The list of objects to hide is cached and rebuilt about once a second, without walking
    into skeletons. three.js's default walks all ~37,000 objects twice a frame, which alone
    cost 34 ms.
  - On by default on desktops, off on touch devices. There's a switch in Options
    ("Ambient occlusion"). A machine that drops below about 48 fps loses AO before anything
    else (`_adaptResolution`). Switching it back on in Options overrides that.
  - Cost in the test browser: about +26 ms on a 49 ms frame, almost all of it the extra
    depth and normal render of the scene. The AO shader itself is negligible.
- **Sky light** (`World.skyEnvironment`): `scene.environment` is prefiltered from the current
  sky over a dark ground. Paint, metal, helmets and stone pick up the level's sky colour.
  It's remade when the lighting preset changes, at most every 2 s (Level 6's dawn).
  Intensity is `ENV_INTENSITY` in `main.js`.
- Leaf cards use alpha-to-coverage with the existing MSAA, for soft leaf edges.
- Seeded runs are unchanged (Level 1 bot run; Levels 2, 3, 5 and 6). Everything here is
  rendering only, and its objects are made on the art stream.
- Before and after: `docs/art-upgrade-slice3.jpg`.

## Next slices (proposed order)

1. **Level 3 district façades** (`district.js`) get the same relief treatment. Their windows
   are still painted.
2. **Street dressing.** Proper Paris street lamps, Wallace fountains, kiosks, bollards, gutters
   with kerb height, and decals (wet patches, soot, graffiti, posters).
3. **Vehicles.** Rounded car bodies with wheel arches and glass. Optionally CC0 glTF models,
   each logged in `release-readiness.md`.
4. **Characters.** Better materials and wrinkle normals on the riot gear. The crowd impostors
   at distance.
5. **Effects.** Fire and smoke from flipbook textures with soft particles, embers, and heat
   haze.

## Asset sourcing

Everything so far is generated in code, so there are no licence questions. If a slice needs
downloaded assets (CC0 textures, HDRIs or models from Poly Haven, ambientCG or Kenney), ask
before downloading and record each one in `docs/release-readiness.md`.
