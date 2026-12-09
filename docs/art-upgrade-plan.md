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

## Slice 4: Level 3 district façades (done)

- The district's five façade styles now have their windows in relief, like the boulevard's.
  The wall textures are painted plain (with brick and stone course normal maps), and each
  window is geometry:
  - brick: atlas windows in white stone surrounds, with deep lintels and sills;
  - render: thin surrounds and slatted wooden shutters, folded back or one closed, and
    Juliet railings on about half the windows;
  - stone: Haussmann jambs and heads, pediments over the main floor, keystones, and
    balconnettes where there is no continuous balcony;
  - Art Deco: three-pane windows with metal mullions between full-height pilasters, and
    spandrel panels;
  - glass curtain wall: keeps its painted glass and gains aluminium fins and ledges.
- Mansard dormers get windows. The rotunda keeps its painted windows (its own material).
- Lit rooms still use the district's glowing panes (same draws from the layout stream). The
  relief puts the window frame in front of the glow.
- Cost: the district's meshes go from 115k to 278k triangles (the whole scene is several
  million) and seven more merged meshes. No measurable change in frame time in the test
  browser.
- Seeded runs: Level 3 gives the same crowd fingerprint and random state after 12 s as
  before, and so do Levels 5 and 6. Everything new is built in `artQuietly()`, and the new
  batches (`drot`, `dshut:*`) are merged off the main stream.
- Before and after: `docs/art-upgrade-slice4.jpg`.

## Slice 5: dirty streets (done)

- `src/grime.js` scatters what a night of rioting leaves on the ground over each level's
  walkable areas: the boulevard and its side streets (Levels 1 and 2), the district (3), the
  quays (5) and the square (6).
  - Flat decals from one generated atlas: broken glass (window and bottle), cigarette ends,
    crumpled paper, flyers and tracts (some with footprints), wrappers, dead leaves, oil, wet
    patches, scorch marks, spilt drinks, chewing gum, mud, skid marks and ash. Glass, oil and
    wet cells are glossy, so they catch the sky and the street lights.
  - Small 3D pieces: glass shards that flash in the light, bottles, cans (some crushed),
    paper cups, paper balls and broken bricks.
  - "Aftermath" spots (a smashed window, a burnt bin): glass, bricks, bottles and flyers
    round one place, sometimes a scorch mark. Litter and leaves drift against the kerbs.
  - Decals are never laid across a kerb. Nothing collides and nothing affects play.
- The road, paving and cobble textures are dirtier too: oil drips and tyre tracks in each
  lane, grime along the kerbs, dirt in the paving joints and trodden-in chewing gum.
- Cost: three merged meshes per level. On the boulevard: about 9k decal triangles, 19k glass
  and 35k litter.
- Seeded runs are unchanged: everything is made on the art stream with a generator of its
  own, and the texture marks use their own seeds. The Level 1 bot run gives the same score,
  time, health and crowd positions, and Levels 1, 2, 3, 5 and 6 match for 12 s.
- Before and after: `docs/art-upgrade-slice5.jpg`.

## Slice 6: street dressing (done)

- `src/dressing.js`, used on Levels 1 to 6:
  - **Paris street lamps.** Every lamp post (`World._lamp`) gets a fluted cast-iron foot,
    collars, a scrolled bracket and a six-sided lantern, or a lantern on top where it stands
    free. The district's candelabras get the same foot, curved arms and hanging lanterns. The
    lantern glass is the `lamp` material, so it glows with each level's lighting.
  - **Boulevard lamps.** The boulevard never had any: the old loop's spacing never met its own
    test. It now has a lamp every 28 m along both kerbs, arms out over the road.
  - **Kerbs and gutters.** Granite kerb stones along every pavement edge that meets a road or
    square, and a strip of setts in the gutter beside them.
  - **Potelets.** Slim cast-iron bollards near both ends of every long kerb run, where the
    pavement meets a corner or a crossing.
  - **Wallace fountains.** Four caryatids under a scalloped dome: four on the boulevard, up to
    four in the district, three on the quays, two on the square of Level 6.
  - **Newspaper kiosks.** Shut and tagged, with a sign frieze, magazine panels and a domed
    roof: one by the Rue de Malte, one on the district's square, one on Level 6.
  - The Morris columns get mouldings, a scalloped crown and a finial.
- Each new piece checks for colliders before it is placed, so nothing lands on a bench, a
  tree or a terrace.
- The geometry is built on the art stream, into batches merged off the main stream. With
  the new colliders switched off, every level replays exactly as before.
- **Play changes slightly.** The lamps, fountains, kiosks and potelets have colliders, so
  people walk round them, and seeded crowd positions differ a little from slice 5. The
  navigation check reaches every landmark on Levels 3, 5 and 6, with no closed-off pockets.
  Level 1's navigation is as before (its few unreachable cells along the north edge were
  there already). The Level 1 bot run still finishes the level, now with 6873 points and full
  health (5683 before).
- Before and after: `docs/art-upgrade-slice6.jpg`.

## Slice 7: vehicles (done)

- `src/vehicles.js` builds every parked car, van, and the moving vans of Levels 3 and 5, from
  lofted cross-sections instead of an extruded side view:
  - **Bodywork.** Rounded in plan at the nose and tail (superellipse corners), barrelled down
    the sides and tucked under, rolling over the shoulders onto a crowned bonnet. The nose and
    tail are rounded in side view too. Bumper lips and sills are black.
  - **Wheel arches.** Cut through the body as wells, with a rolled lip round each arch, a black
    liner inside and a back plate, so the arch reads as a well and not a hole.
  - **Glasshouse.** A second loft, narrower towards the roof, with flush glass framed in
    black, body-colour A and C pillars (an estate also gets its quarter windows), a black B
    pillar and a rounded roof. The glass is dark, with sky reflections at a glancing angle.
  - **Details laid onto the surface** by casting rays at it, so they follow its curves:
    headlamps and tail lamps on black surrounds, indicators, a grille with a bright strip,
    number plates (no longer mirrored on the rear), door shut lines and handles. The vans get
    the same: framed windscreen and windows, rear door windows and split, rubbing strips.
  - **Wheels.** Turned tyres with rounded sidewalls, rims with five spokes and a centre cap,
    set a little inside the arches.
  - **Paint** is a base coat under a clear coat (`MeshPhysicalMaterial`). A burning car's
    clear coat goes dull as it chars (`burn.js`).
  - **Burnt-out shells.** Charred black, the roof, bonnet and boot burnt through to rust,
    sitting on bare rims.
- Each shape is built once per type, merged per material and cloned after that. The van
  liveries (police band, SAMU and fire stripes) are shortened to stay clear of the rounded
  ends.
- Cost: about 4.6k to 5k triangles per car or van (the old ones were about 2k). Level 1 has
  117 vehicles, so about +350k triangles in merged meshes.
- Seeded runs are unchanged. The new shapes are built on the art stream, and each call draws
  from the caller's stream exactly as many numbers as the old builder did. A van is still
  handed over in its old number of parts (merged, padded with empty ones), because Level 3's
  transfer van and crew van and Level 5's fire engine draw one uuid per part. Levels 1, 2, 3,
  5 and 6 match for 12 s, and the Level 1 bot run gives the same result.
- Before and after: `docs/art-upgrade-slice7.jpg`.

## Slice 8: characters (done)

- **CRS kit** (`humans.js`, `crsMaps`). The officer's texture is no longer one recolour with
  one roughness. Each texel is sorted by colour into armour plate, uniform cloth, black cloth
  and rubber, webbing straps or metal fittings, and three maps come out of that:
  - colour: satin charcoal plates with slightly worn edges, the old paint chips turned into
    pale scuffs; a dark navy uniform; black straps; gunmetal buckles. The sci-fi red stripes
    are gone.
  - roughness and metalness per texel (plates have a sheen, cloth is matt, buckles are metal).
  - a cloth mask, where a tiling weave-and-crease normal map and folds go.
  - The visor is smoked polycarbonate with a clear coat, and the kit takes the level's sky
    light (`scene.environment`) instead of the old fixed sky.
- **Folds** (`FOLDS_GLSL`): creases worked out in the shader from the body's rest-pose
  position, bunched at the elbows, wrists, knees, ankles and waist, applied as a bump and
  faded out with distance. On the officer's uniform and on the generated garments (shirt,
  hoodie, coat; the quilted puffer keeps its quilting).
- **Headwear and kit** (`src/headwear.js`), in place of the spheres, torus and box:
  - a beanie with a turned-up ribbed cuff and knit ribs;
  - a six-panel cap with a button and a curved peak;
  - a hood with a face opening and a rolled hem, worn up;
  - a headscarf closed under the chin and spread over the neck, with a soft drape round the
    neck in place of the old ring;
  - a scarf wound twice round the neck with a hanging end;
  - a rounded backpack with a front pocket and a grab handle;
  - riot shields of curved polycarbonate.
- **Far crowd** (`impostors.js`): a soft contact shadow under every distant figure, and
  occlusion baked into its colours (darker towards the feet, under the arms and between the
  legs). The static background crowd now stands on the ground height, so its figures no
  longer sink into the raised pavements.
- Cost: each piece of headwear is one shared geometry: about 1k triangles for a backpack or a
  neck drape, 2k for a cap, beanie or scarf, 4k for a hood or headscarf (the spheres were
  about 200). They are drawn only on the near crowd's full figures, a few dozen at a time. One
  more instanced mesh per far crowd (the shadows). The fold and cloth shading costs a few
  instructions per pixel.
- Seeded runs are unchanged. The new textures and geometries are made on a random stream of
  their own (`charQuietly` in `humans.js`). The caller's stream still gives up the numbers the
  replaced primitives took (`drawLegacy`). Levels 1, 2, 3, 5 and 6 match for 12 s, and the
  Level 1 bot run gives the same result.
- Before and after: `docs/art-upgrade-slice8.jpg`.

## Slice 9: effects (done)

- **Particles in their own pass** (`post.js`, `SceneFXPass`). Smoke and fire now live in a
  scene of their own (`effects.fxScene`), drawn straight after the main scene into the same
  image. Between the two renders the scene's depth is resolved from the multisampled buffer
  into a depth texture, which the particles read: smoke and flame fade where they meet the
  street, a wall, a car or a barricade, instead of cutting a hard line through it (soft
  particles). The ambient occlusion pass no longer has to hide the particles.
- **Flames** (`effects.js`, `FRAG_FIRE`): tongues carved out of a teardrop by two layers of
  noise rising through them (warped, so they lick), carved harder towards the top so tongues
  split off and burn away, more as the particle ages. Coloured from their own palette in
  linear light: a red rim, an orange body and a yellow-white core that fades as the particle
  cools. Dense flame partly hides what is behind it (premultiplied blending), so fires read as
  orange flame instead of washing out to a white glow over a bright street. Sparks and the
  round glows still simply add.
- **Smoke** (`FRAG_SMOKE`): each puff is a union of spheres baked into the atlas with its
  relief, lit by the level's sun (wrapped, since smoke scatters) and from below by the fire and
  blast lights nearby, which also give a column an orange base. Puffs churn, thin from their
  edges as they spread, and break up into irregular billows. A smoke column fades in over its
  first metres, so the flames show beneath it.
- **Sparks and embers**: drawn as streaks along their motion on screen (about 1/20 s of
  travel, wind included); embers flicker as they drift.
- **Heat shimmer** (`post.js`, `HazePass`): the picture wavers in a widening, rising column
  above the six strongest fires within 32 m (burning bins, barricades, cars, petrol pools),
  only where the scene lies behind the heat. Skipped when no fire is near.
- Fixed in passing: the atlas cells were read upside down (frame 1 of every flame was the round
  glow, and sparks drew a flame), and a smoke column's near-source puffs were tinted a light
  tan that hid the fire.
- Cost: the particles now draw in a render call of their own after the scene, plus one depth
  resolve a frame; a full-screen shimmer pass only when a fire is close. The particle
  shaders take two or three more texture reads per pixel (noise, depth). Textures: a 512²
  flame atlas and a 512² smoke atlas (were 256²) and a 128² tiling noise, all generated at
  start-up. Particle counts and budgets are unchanged.
- Seeded runs are unchanged: every particle still draws the same random numbers, the new noise
  offsets come from a counter, and the new objects (the noise texture, the particles' scene)
  are made on a stream of their own (`fxQuietly`). Levels 1, 2, 3, 5 and 6 match for 12 s, and
  the Level 1 bot run gives the same result.
- Before and after: `docs/art-upgrade-slice9.jpg`.
- Follow-up, thicker smoke columns: a column's puffs start 10% larger and spread to about 1.5
  times their old width, start a little more opaque (0.9, was 0.82) and reach full density
  slightly lower (1.5 s, was 1.8 s). In the shader they hold together as a fuller body that
  erodes less as it spreads (flagged per particle in `iAux.w`, which only fire used, for its
  embers). Other smoke (street haze, blasts, tear gas) is unchanged. Particle counts and random
  draws are unchanged; the replays and the bot run still match. Before and after:
  `docs/art-upgrade-smoke-columns.jpg`.

## Slice 10: shop interiors (done)

- **Rooms behind the glass** (`interiors.js`). The ground-floor shop fronts are still flat
  quads, but their glazing is now transparent in the texture, and the fragment shader traces
  the view ray into a box room behind it ("interior mapping"): back wall, side walls, floor and
  ceiling, plus two cut-out layers of furniture standing in the room (a bar and bistro tables,
  a cake counter, a gondola, racks, mannequins, a reception desk). The room shifts with the
  view like a real one; no geometry is added.
- **Eight room themes** in one 1152x1536 atlas drawn at start-up: café, bakery, pharmacy,
  shelves (tabac, bookshop, grocer), clothes, lobby (hotel, cinema), launderette and a looted
  one (bare shelves, scorched walls, debris and glass on the floor). Each bay varies its depth,
  furniture positions, mirroring and whether its lights are on, from a hash of its number.
- **Broken glass, per pane**: intact, cracked (radial cracks and broken rings from an impact
  point), holed (a jagged hole with frosted glass round it) or gone (a ragged rim of teeth left
  in the frame). The cracks and holes are drawn by the shader, not painted, so each bay
  differs. The old painted cracks, shards and the painted gradient "interior" are gone.
- **Light**: a lit shop takes the colour of its sign's light and the level's window glow
  (dim at dusk, bright at night); an unlit one gets daylight spilling in from the street, less
  at night, and falls off towards the back. Each face of the room takes its own share (the
  floor most, the side walls and ceiling less) with darker corners. Intact glass reflects the
  sky (low roughness); a hole shows the room alone. Level 3's lit shops (an unlit material)
  get the same rooms, its looted ones the looted room, and its launderette its own.
- **Bay numbers**: every shop bay's u coordinate carries a number of its own and its v the
  bay's width (in decimetres), so the shader knows the room's size and which room it is
  without new attributes. The textures repeat, so nothing else changes.
- Cost: one 1152x1536 texture (about 9 MB with mipmaps); per glass pixel a ray-box
  intersection, up to three atlas reads and the crack pattern (up to 13 short loops). Pixels
  outside the glazing skip it all. Shutters and boarded fronts are unchanged.
- Seeded runs are unchanged: the atlas texture is made on the art stream and drawn from its own
  seed; the bay numbers come from counters. Levels 1, 2, 3, 5 and 6 match for 12 s, and the
  Level 1 bot run gives the same result.
- Before and after: `docs/art-upgrade-slice10.jpg`.

## Slice 11: rain and wet weather (done)

New file `src/weather.js`; hooks in `world.js`, `dressing.js`, `quays.js`, `levels.js`,
`main.js`, `audio.js`, `index.html`.

- **Weather per level** ("As the story", the default): Level 1 dry (the original dusk), Level 2
  raining, Level 3 wet streets after the rain, Level 4 wet outside the station, Level 5 a
  drizzle on the canal, Level 6 wet at dawn. Options has a Weather setting (as the story,
  always dry, always raining); a developer page can force one with `?weather=rain|drizzle|wet|dry`.
  A change of setting eases in over a few seconds.
- **Wet streets** (road, setts, paving, a patch on their materials): darker, glossier, with
  water standing in puddles (a noise in world space, more of them the wetter it is) and in the
  joints and cracks. Puddles lie flat over the texture's relief and ring with ripples while it
  rains. The street lamps and the nearest fires are drawn into the wet surface as long streaks
  running towards the viewer (up to 8 lamps and 4 fires, the nearest the middle of the view).
  At night the sky they mirror is darker and the moonlight fill doesn't shine on them; the
  painted pools of lamp light on the ground are dimmer.
- **Rain**: thin streaks in a box that follows the camera (one instanced quad per drop, moved
  on the GPU: 10,000 on desktop, 4,500 on touch), about a pixel wide, leaning with the smoke's
  wind and lit by the same lamps and fires. Splashes (a ring and a few droplets) round the
  middle of the view, on the canal's water as well as the street.
- **Everything else** is a little darker and glossier when wet (colour and roughness only).
- **Light in the rain**: less sun, thicker fog, a greyer sky.
- **Sound**: a looped bed of hiss and drops on the ambience bus, as loud as the rain is hard.
- Seeded runs are unchanged: the objects are made on the art stream, the splashes and the rain
  sound draw from their own generators, and everything moves on the render clock. Levels 1, 2,
  3, 5 and 6 match for 12 s, and the Level 1 bot run gives the same result.
- Before and after: `docs/art-upgrade-slice11.jpg`.

## Slice 12: frame rate on phones and tablets (done)

Changes in `post.js`, `crowd.js`, `impostors.js`, `world.js`, `weather.js`, `main.js`. Most of
them apply only in touch mode; the merged finishing pass helps every device.

- **One finishing pass instead of three.** The colour grade, tone mapping, sRGB conversion,
  colour fringe, vignette, grain and hurt flash were three full-screen passes; they are now one
  (`LookPass`). It cost about 1–1.5 ms on the test machine against 7–8 ms before. The picture
  is the same: frames from a fixed camera differ by 0.2–0.3 out of 255 on average.
- **Cheaper post on touch.** Bloom is worked out at a quarter of the screen size (was 1/2.5) and
  the smoke haze pass is skipped.
- **Far crowd culled to the view.** The far crowd's impostors (about 1.2 million triangles on a
  busy level) were all drawn, including those behind the camera. Now only those inside the view
  plus a margin are, and everything within 6 m. The background crowd also rebuilds when the
  camera turns. On touch the impostor cells are coarser (0.1 and 0.2, were 0.06 and 0.12).
- **Fewer shadow casters on touch.** Small detail (trim, plastic, tyres, rims, ironwork,
  railings, glass, lamps, kiosks, charred and rusted bits) no longer goes into the shadow map.
- **Fewer full characters at the start on touch.** 14 skinned characters at first (was 24); the
  frame-rate check raises it towards 24 when there is time to spare. The lowest resolution scale
  on touch is 0.7 (0.85 elsewhere).
- **Rain reflections on touch**: 4 lamps and 2 fires (8 and 4 elsewhere).

Measured in touch mode at 1024×768 and resolution scale 1 on the development machine (an AMD
integrated GPU, not a phone; no real phone was tested). GPU times vary a lot between runs, so
each run was set against a fixed calibration job; take the GPU column as a rough guide. The
triangle, draw-call and CPU figures are steady.

| Level | Triangles (before → after) | Draw calls | CPU ms per frame | GPU ms (calibrated) |
|---|---|---|---|---|
| 1 | 3,523k → 2,424k | 500 → 447 | 18.6 → 13.4 | noisy, about 40% less |
| 2 | 3,683k → 2,155k | 419 → 378 | 25 → 14.4 | no clear change |
| 3 | 3,570k → 2,122k | 416 → 378 | 9.4 → 8.4 | about 25% less |
| 5 | 958k → 726k | 247 → 231 | 2.6 → 2.7 | about 15% less |
| 6 | 1,257k → 936k | 378 → 324 | 5.9 → 5.0 | about 30% less |

Still costly and not touched: the particles (smoke, fire, sparks: 4–16 ms of GPU time on the
test machine) and the crowd's animation on the CPU (about 3 ms).

Seeded runs are unchanged: Levels 1, 2, 3, 5 and 6 match for 12 s, and the Level 1 bot run
gives the same result.

## Slice 13: cheaper smoke and fire on phones and tablets (done)

Changes in `post.js` and `effects.js`.

The cost is the smoke. Its billboards are large and soft and stack up: summed, they cover the
screen about 18 times over on Levels 1 and 3 and about 46 times on Level 2 (before the depth
test throws out what is behind buildings). Fire is a few per cent of that.

- **Smoke and fire drawn at half resolution on touch** (a quarter of the pixels), then laid over
  the scene. The half-size layer keeps both what the particles add and how much of the scene
  still shows through, so the result is the same blend. It gets a depth of its own first (the
  farthest of each 2×2 block of the scene's), so smoke behind a building is still skipped before
  it is shaded; the soft edges, read from the full-size depth, do the exact hiding.
- **No particle pass on frames without particles** (every device). An empty draw into the
  multisampled scene buffer still costs a resolve of the whole buffer, about 1.3 ms here.
- **Billboards with nothing to show are not drawn** (every device): faded right out, or too
  close to the camera. They used to be rasterised and thrown away pixel by pixel.
- The particles are simulated exactly as before, so there are as many as before and seeded runs
  are unchanged. Spawning fewer would have drawn fewer random numbers and made touch runs drift
  from desktop ones.

GPU time of the particle drawing alone, touch mode, 1024×768, alternating the two ways of
drawing on the same frame (development machine, AMD integrated GPU; not a phone):

| View | Full resolution | Half resolution |
|---|---|---|
| Level 2, street | 14.7 ms | 8.5 ms |
| Level 2, play camera | 15.8 ms | 8.0 ms |
| Level 1, street | 10.6 ms | 7.9 ms |
| Level 1, play camera | 10.7 ms | 7.7 ms |
| Level 3, street | 8.2 ms | 5.9 ms |
| Level 3, play camera | 9.6 ms | 8.3 ms |

Each figure includes fixed costs of about 4.5 ms (full) and 5.5 ms (half) that are paid even
with nothing to draw: mostly resolving the multisampled buffer, plus the half-size layer's
depth, clear and blend. Without them the smoke itself goes from about 10 ms to about 3 ms on
Level 2 and from about 6 ms to about 2.5 ms on Level 1. A phone, which is usually limited by
pixels shaded, should gain more than this machine, but that is untested. Whole frames on this
machine barely change (0–10%), because here they are held up elsewhere.

The picture: from a fixed camera, the same frame drawn both ways differs by about 0.1 out of 255
on average; close up, flame edges are a touch softer and there are no halos round people or
cars. Levels 1, 2, 3, 5 and 6 match for 12 s, and the Level 1 bot run gives the same result.

## Slice 14: no multisampling on phones and tablets (done)

Changes in `post.js` only; desktop is unchanged.

- **The scene is drawn without multisampling on touch.** The 2× multisampled, half-float scene
  buffer cost twice: drawing into it, and resolving it into a texture after every draw into it
  (about 1.3 ms a time here, twice a frame).
- **FXAA instead**, folded into the look pass, so there is no extra full-screen pass: where the
  brightness steps between neighbouring pixels it blends along the edge (after Timothy Lottes'
  FXAA); flat areas cost one extra test. Edges look about as smooth as with multisampling; leaves
  and lamp glints are a little crisper.
- **The faint colour fringe towards the screen's edges is left out on touch**, as its red and
  blue would be read off the unsmoothed image and bring the jagged edges back in colour. It
  still comes in while the officer is hurt, where it is part of the effect.
- Without multisampling, the particles can't read the scene's depth while drawing into the
  scene's own buffer, so on touch they always take the half-size layer (slice 13), which they
  were doing already.

Whole frames, GPU time, touch mode, 1024×768, development machine (AMD integrated GPU, not a
phone); the same calibration each run, medians of two or three runs:

| Level | Multisampled | No multisampling + FXAA |
|---|---|---|
| 1 | 42 ms | 33 ms |
| 2 | 35 ms | 25 ms |
| 3 | 37 ms | 27 ms |

About a quarter less on each. Seeded runs are unchanged (Levels 1, 2, 3, 5 and 6 match for 12 s,
and the Level 1 bot run gives the same result).

## Next slices

Candidates if the upgrade continues: a test on a real phone.

## Asset sourcing

Everything so far is generated in code, so there are no licence questions. If a slice needs
downloaded assets (CC0 textures, HDRIs or models from Poly Haven, ambientCG or Kenney), ask
before downloading and record each one in `docs/release-readiness.md`.
