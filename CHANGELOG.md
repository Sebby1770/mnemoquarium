# Changelog

All notable changes to **mnemoquarium** are documented here.

## [2.0.0] - 2026-12-23 — Refit & resupply

The Remembering. The phrase you typed is down there now, and it can be found.

- **A story with an ending.** Every word of the phrase lies somewhere in the band its fish came from. Ping and it answers; go to it, put the lamps out, hold still, and it writes itself in the water. Find them all and a door opens on the deepest floor. The goal chain runs all the way there.
- **Paid work.** A notice board at the Hull with three slips at a time: a particular fish, a depth reading, a photograph, a long way in the dark.
- **A living sea floor.** Plants, corals and glowing growths that react to the boat, light that falls on the ground below 150 m, and schools of hundreds of small fish.
- **A real cockpit.** Instruments set into the steel round the window, a sonar scope that remembers what a ping touched, and the whole water column down the edge of the glass.
- **Your own settings.** Move any key but Escape, change the field of view, the size of the instruments and how much may move, and keep a sea in a file.
- **Fixed:** between 520 and 980 m a coarse sheet of terrain covered the true floor over about a fifth of the area, by up to 125 m, hiding plants, boulders and landmarks.
- **Fixed:** the best lamps burned a nearby wall out to flat white; panels sat off-centre on phones.

Old saves carry on as they were, and start the story from the beginning.

## [1.12.0] - 2026-10-13 — Refit & resupply

- Whales, squid, mythical wildlife and smaller animals now take weapon damage, show health when aimed at, flee when hurt and sink when defeated. Fish can also be struck; capturing still requires a beam or net.
- Separate Shipyard, Armoury, Exchange and research terminals, with service checks at the transaction boundary. Torpedoes cost 75 credits each, with single-round and magazine-fill purchases.
- Rebuilt the Shipyard around component categories, stat comparisons, prices, installation feedback, and a rotating fitted/next-mark preview.
- Streamlined submarine sail, swept hydroplanes, curved armour petals, integrated cargo and battery fairings, and recessed launch tubes. Reduced film grain and colour fringing.
- Added wildlife projectile, terrain occlusion, death/respawn, model geometry and ammunition economy regression coverage.

## [1.11.0] - 2026-10-03 — The research vessel

- Rebuilt the walkable submarine as three connected bays: panoramic bridge, research and engineering, and aft crew quarters. Added detailed pressure bulkheads, brass portholes, live instruments, passive wildlife hydrophone, specimen canisters, modular cells, a berth and a wheel-lock airlock.
- Switch between working lights and a quiet night watch at the aft lighting panel. The boat continues to hold position while you explore.
- The Hull now has a fitted service bench, spare thruster trolley, oxygen stores, pipework, gantry braces, lit walking routes and a furnished observatory. Static fittings are batched by material.
- Added peaceful humpback pairs, orca pods, giant squid with ink-and-jet escapes, rare glass serpents and cathedral rays. Each has a distinct model, animation, habitat and first-sighting reward.
- A marine field guide is available aboard and in the observatory, with habitats and saved discovery status. Sightings are also listed in the manifest; terrain blocks observation rewards through the seabed.
- Large wildlife placement checks body clearance and nearby terrain. Mythical sightings have limited populations and slower respawn attempts.

## [1.10.0] - 2026-10-01 — A boat to live in

- Walk inside the submarine: helm, engineering console, battery bank, specimen storage, and an access hatch. Enter with V, d-pad right, or the pause menu. The boat holds position while you explore; the hatch only opens when docked.
- A Shipyard tab with a rotatable 3D preview, component locations, installation prices, and visible fitted parts. Upgrades appear both outside and in the cabin. Installation requires docking.
- Dock and cabin rendering bypass the HDR bloom/MSAA path to address black rendering artifacts; indoor work lights are less harsh.
- Removed the bright sun flare, reflected sun glitter, and screen-space glare.
- Sound is off by default unless explicitly enabled; added a saved volume slider and softened the continuous drone.
- Rebuilt reef shark fins and tail in their correct planes, with countershading, black tips, eyes and gills.
- Added butterflyfish, lionfish and pipefish body plans, seeded markings, and modeled eyes while retaining instanced shoals.

## [1.9.0] - 2026-09-30 — A home above the water

- A dedicated website: an illustrated homepage, phrase generator, daily sea,
  and field guide covering the first dive, controls, depth bands and saves.
- The game has its own `play.html` entry. Old `?phrase=` and `?daily` links
  still reach the game, and saves stay on the same origin.
- Offline installs now require a complete shell. Offline game links receive
  the game page, and failed asset requests no longer receive HTML.
- Deployment validates the game and publishes a commit-stamped build record.
- Research continues after the first-dive goals: the objective names a missing
  codex stamp, prioritizing nearly finished plates within the boat's depth
  rating. Completed collections receive a completion message.
- The manifest lists missing stamps in text, including the exact depth needed,
  so research requirements are readable without hovering over tiny dots.
- Naturally mythic species can complete their rarity stamp by catching a
  mythic specimen; the old rule required an impossible higher rarity.

## [1.8.0] - 2026-09-28 — The Living Deep

### Fixed
- **Everything below the kelp rendered as a black screen with white dots.**
  The colour grade applied contrast to the picture while it was still linear
  light, around linear 0.5 — which is sRGB 188 — so every value darker than
  about sRGB 70 was pushed below zero and clipped. Open water past a hundred
  metres, the floodlight beams at every depth and the lamp-lit floor past six
  hundred all came out pure black, and only the unlit marine snow survived.
  Contrast now runs in display space as a curve that keeps black black and
  white white, and the deep bands are graded *softer*, with a faint ink-blue
  lift, instead of harder. Shoals, beams and silhouettes are back.
- **The deep floor was painted dark as well as lit dark.** Abyssal ooze is
  pale — it is made of shells — so the silt and rock below 300 m are now a
  tinted grey the lamps can find, and the missing light does the darkening.
- **The floodlights stopped dead at their rated range.** three's cutoff leaves
  nothing at the cutoff distance, so the pool of light had a hard rim at
  exactly 34 m. The floods now fade out past their rating instead.
- **Returning players could be served a stale mix of old and new modules** for
  up to ten minutes after a deploy: the service worker's "network first" still
  went through the browser's HTTP cache. It revalidates every request now, and
  a test fails if a module is ever missing from the offline shell.
- **Pressure made the boat sound like it was being torn apart nine times a
  second** from the first metre past the casing, while the hull dropped one
  point every three seconds. The pressure trickle is batched, marked as
  continuous, and has its own voice — a long bent-metal creak that grows with
  how far past you are — instead of the same swell that welcomed you to the
  last band.
- **The band swell always played the band you had just left.**
- **A roar or an explosion blasted the pause menu and the death screen back to
  full volume** a second after they opened. Loud events now duck through their
  own gain on the audio clock, the voice cap is actually enforced (by
  priority), and a limiter catches stacked peaks.
- **The hunting chord was built and never played.** Nothing ever told the audio
  how close the hunters were; now it does.
- Phones and iPads most likely never started the sound: the unlock retried once,
  on an event that does not count as a gesture for touch. It keeps listening on
  every event that does until the context actually runs, recovers from iOS
  interruptions, and parks the sound when the tab is hidden.
- **Everything the game taught while you were docked went into a log nobody
  could see**, and was pruned before you surfaced. Lines written aboard now get
  their full life from the moment they can be read, and toasts show over the
  station panels.

### Added
- **Bioluminescent plankton.** Below the twilight the water is full of cells
  that flash when disturbed: the bow wave throws sparks past the glass, the
  boat trails blue fire, and a hunter closing in the dark glitters before the
  sonar ever paints it. Cut the lamps and the marine snow goes out with them —
  the deep is lit by its own life. One draw call; the count follows the
  graphics setting.
- **The twilight has a sky.** Open water used to be one flat colour in every
  direction, so looking up at three hundred metres showed nothing brighter
  than looking sideways, and nothing could ever stand out against anything.
  Now the light still falling from the surface is a faint blue glow overhead,
  strongest through the twilight and gone by the abyss, the water below you
  goes darker, and seamounts, shoals and hunters above you rise as black
  shapes against it. The surface's underside, which had been drawing a black
  ceiling down to 900 m, stops at 200 m where the backdrop takes over.
- **The Hull calls you home.** A soft two-note chirp from wherever the station
  is, landing on its beacon light's flash, audible out to about 350 m and
  panned so you can turn toward it. With a full hold or a low cell it calls
  twice as often.
- **Sonar answers.** Every contact the ping reaches replies as the painted
  front touches it — hunters rough and doubled, big bodies low and long, the
  Hull with its two notes, a landmark with an open fifth, the floor with a
  fathometer's knock — each from where it is.
- **A codex.** Every fish was already rolled with a lineage — generation,
  inherited mutations, a rarity that can be promoted — and none of it was ever
  collected. Each species now carries four stamps on the manifest: caught, a
  rarer one than usual, a mutant, and one brought up from the deep of its own
  band. None can be ground out on the shelf. A new stamp is logged; the last
  one on a species pays for a full plate.
- **One to a sea, at last.** Old Grey, Grandmother Tooth, the Ninefold, the
  Tidewarden and The Sounding were always meant to be singular, but nothing
  read the flag, so they respawned like reef sharks. Now there is never more
  than one, and once killed they are gone from that sea for good.
- **The Sounding swims.** The sperm whale had a body and a swim and was in no
  spawn table. It now crosses the twilight and the midnight on its own errand,
  and will not turn for you — it only hurts if you are in its way, or if you
  hurt it first.
- **Sonar paints the floor.** A ping sweeps a front of light out across the
  seabed at a watchable speed and leaves ten-metre contour lines glowing behind
  it for a few seconds, so for the price of some charge you can see the shape of
  the canyon you are in.
- **A goal, always.** A new player gets one line that says what to do next and
  which way it is, worded for whatever they are holding — mouse, pad or touch —
  from the first fish, home to sell, the pressure casing, the Kelp Cathedral
  (with a bearing to where the floor actually drops), a first sighting, a first
  survey, the second casing and the Twilight Drift. A cyan diamond on the
  compass marks where the goal lies. Each step is read from state the save
  already keeps, so progress survives a reload and old saves land on the right
  step. First descents into the kelp and the twilight pay a little.
- **Warnings before the bite.** Every hostile already paused before it struck;
  now the pause says so. A rising hiss from the side it is coming from ends
  exactly on the strike, a red chevron round the crosshair points at it, and a
  blow that lands leaves a chevron pointing where it came from. Anything that
  starts hunting you is heard turning toward you, placed left or right.

### Changed
- **Climb out of the boat facing what you came for** — the market when there is
  something in the hold, the drydock when a casing is paid for — instead of the
  hatch back into the boat. That terminal breathes until you walk up to it, and
  the goal line sits under your credits.
- **The drydock recommends a refit**, pinned first with its reason. The game has
  always said "pressure casing first"; the casing used to sort ninth.
- **The Hull tows new boats home for free** until the first casing. Dying while
  you are still learning costs the hold, not the savings.
- **Starting credits are 180**, so the first dock always offers one real
  purchase instead of a drydock full of grey buttons.
- Teaching is remembered per sea. Continue no longer replays the tutorial.
- A goal step is announced the moment it happens, in whatever order — the
  kelp's first descent at 90 m, not later at the drydock counter.
- The objective line stays on screen on a phone held landscape.
- The CSS vignette is lighter; the composite already vignettes.

### Fixed (review)
- Backing out of a hostile's reach and letting it close again let it skip its
  attack cooldown and bite up to twice as often.
- The death panel still quoted a tow fee during the free-tow period.
- The hunting chord kept playing under the pause menu and the death screen.

## [1.7.0] - 2026-09-25

### Fixed
- **The station was a black blob.** The Hull's exterior was bare metal, and
  metal under water has nothing to reflect, so from the boat it read as a black
  capsule on black legs behind a glowing ring. It is rebuilt as a proper seabed
  station: a painted hub with a glass observation dome and its name on the
  band, three habitat modules on connecting tubes with lit portholes, a docking
  bay with a lit door and guide lights chasing in to the ring, legs on footings,
  a beacon mast, red and green running lights, white strobes, and an umbilical
  cable climbing to a buoy on the surface. About fifteen draw calls, and solid:
  the boat now collides with it instead of flying through.
- **Stepping out into the Hull faced a wall of sail.** You now come out beside
  the pool, looking along the boat into the room.
- **Sound never started.** Nothing called the audio engine on a dive, so even
  a player who had switched sound on had it silently off after every reload.
  It now starts on the Dive click (with a first-gesture retry for Safari).
- **Opening a shared link erased your run.** There was one save slot, so
  diving a friend's `?phrase=` link overwrote whatever you were playing. Every
  sea now keeps its own save; the old single save is adopted into a slot the
  first time the game sees it, rather than overwritten.
- The tank's glass read as frosted once the room had reflections.

### Added
- **Sound on by default.** Saves from before were muted by default rather than
  by choice, so they get sound back; ticking the box off is remembered.
- **Photo mode** (`P`): the sea holds still, the instruments go away, and the
  shot is taken at full resolution with a caption — the phrase, the depth and
  band, and where to grow your own sea — then saved, shared (the image itself,
  on phones), or its sea's link copied.
- **Today's sea**: one phrase for everybody, from the date. `?daily` links to it.
- **Share** on the menu, and *Your seas*: every sea you have played, one click
  back to each.
- Link previews: Open Graph and Twitter card tags with a 1200×630 image, so a
  shared link shows the station and the title instead of a bare URL.
- Optional, cookie-free analytics (GoatCounter): off until `SITE.goatcounter`
  is set, honours Do Not Track, never sends phrases.
- `SITE.support` and `SITE.community` in the config: set them and the menu
  grows *support the game* and *join the crew* links.
- `scripts/package_itch.py` and a *Package for itch.io* workflow; a press-shot
  generator (`scripts/press-shots.mjs`); and `marketing/` with the itch.io page
  copy, a press kit, and launch post drafts.

## [1.6.0] - 2026-09-24

### Added
- **The Hull, on foot.** Docking used to open a menu over the sea. Now the
  clamps take the boat into a moon pool and you climb out: a steel hangar with
  the boat floating under a gantry, railings, pipes, work lamps, and windows
  onto the sea; the market terminal by the door; the drydock console at the
  bow; a hatch back into the boat; and through a door, the ops room with the
  manifest and **the tank**, where two of every species you have ever brought
  home swim in a glass box. Walk with WASD (Shift runs), look with the mouse,
  use with `E` — or the sticks and `A`, or a thumb and a tap. Terminals open
  the old station panels with the room behind them; *Walk the Hull* or `Esc`
  goes back. The room has its own lighting, its own reflections (a generated
  environment map, since the addon one is not vendored) and its own grade.
- **Refits you can see.** The boat in the drydock is built from your upgrade
  levels: armour plates, frame rings, a bigger screw, then a duct, then side
  pods, cargo pods, lit cell racks, more lamps, a growing sonar dome, the
  capture ring, a longer deck gun, torpedo doors, a net drum, a repair drone, a
  reactor glow, glass wipers and the shock lattice. Buying one swings the
  gantry over it and welds.
- **Marine life that is not money or teeth**: octopus that crawl the floor,
  change colour, and ink and jet away when you come close; moon jellies that
  climb on their own pulse and glow in the dark; mantas; green turtles. One
  InstancedMesh per kind, animated entirely in the vertex shader — four draw
  calls for all of them. The first good look at each pays a sighting fee.
- **Three new hostiles.** The **Ink Widow** walks the floor like the harmless
  octopus until it wraps itself over your glass, holds the boat nearly still
  for a few seconds, and inks the window black. **Razorfin** barracuda hunt the
  shelf and kelp in packs. The **Stinging Choir** is a drifting swarm of lit
  bells from the twilight down that stings the cell.
- **Two refits to answer them**: *Ink Scrubbers* (fully fitted, the glass
  clears in under a third of the time, and from the middle out), and the *Shock Lattice* (anything that
  grabs the hull is thrown off and hurt, for a little charge).
- **Light shafts** fan down from the surface in shallow water, drifting, and
  fade out by 160 m. **Floodlight beams** are visible in the water at depth,
  shaded per pixel from the cone's true normal so the mesh never shows.
- **Ink on the glass**: blotches that clear from the centre outward.

### Changed
- Reviving, and blowing the hold from the pause panel, now wake you on foot in
  the Hull rather than at the menu.

## [1.5.0] - 2026-09-24

### Added
- **A sea chart (`M`).** The key was bound but did nothing; now it holds the
  boat and opens a chart of the whole sea: the floor shaded from the same
  heightfield you fly over, with contours every hundred metres and a brighter
  line at each band, the Hull, your position and heading, and the way you came
  since you left the clamps. An amber line marks where the floor drops past
  your casing's rating, so you can see which ground you can reach and which you
  are buying a casing for. Surveyed landmarks are named; the rest are rumours —
  a dashed circle somewhere near the truth, never the point, so the survey fee
  is still for going there. Scroll zooms, drag pans, double-click finds the
  boat. The readout gives the bearing home and to the nearest rumour.
- **Adaptive resolution.** The scene renders into an HDR target with 4x MSAA
  and a bloom chain at up to 2x device pixels, which a laptop GPU cannot fill
  at 60. A governor now watches the real frame time and trades resolution for
  it — quick to drop, slow to climb, and it will not retry a scale that just
  failed. A *Graphics* setting on the pause panel (Auto / Sharp / Fast) pins it
  if you would rather.
- `Q` and the mouse wheel step through the weapon rack, skipping anything the
  drydock has not fitted.
- **Gamepads.** Standard mapping: sticks fly and look (radial deadzone, curved
  response), triggers fire and hold the beam, face buttons rise, dive, ping
  and switch the lamps, bumpers step through the rack, `Back` opens the chart,
  `Start` pauses. `A`/`Start` press each panel's primary button, including Dive
  on the menu, so a whole run works from the sofa except the shopping.
- **Touch controls.** The game said it was responsive down to a phone, and it
  was — you just could not steer. Controls now appear on the first touch: a
  floating left-thumb joystick (push past the rim to boost), drag-to-look on
  the right, held `FIRE`/`BEAM`/`▲`/`▼`, and four small buttons for pause,
  chart, sonar and lamps. The weapon rack, the hold gauge and the dock prompt
  become pressable instead of spending three more buttons on them. The pointer
  is never locked for a touch player, because under pointer lock the browser
  reports every touch at (0, 0). A touchscreen laptop goes back to the mouse
  the moment the mouse clicks.

### Changed
- **Slow machines play in real time.** Frame time used to be clamped to
  1/20 s, so anything under 20 fps ran in slow motion. A slow frame is now cut
  into up to four steps of at most 1/20 s each: the boat still never moves far
  enough in one step to go through a wall, and a hitch is still capped rather
  than replayed.

### Fixed
- **Surveyed landmarks were forgotten on reload**, and paid their survey fee
  again every session: the save migration kept a whitelist of stats and
  `landmarks` was not on it.
- **The drift net could not be selected.** The rack labels it `4` and the README
  says `4`, but only `1`–`3` were bound.
- The distance-to-the-Hull readout on the compass was written into the 2 px
  needle and wrapped one character per line across the tape.
- Before the first sonar ping, an empty sonar pill sat on top of the speed
  instrument.
- Selecting the drift net without one fitted said "no tubes fitted".
- On narrow screens the objective line sat underneath the stacked zone plate.

## [1.4.0] - 2026-09-23

### Added
- **A sky, and a surface you can come up through.** The boat used to hit a
  ceiling at -1.4 m under a bright sheet of scrolling blobs with light cones
  hanging off it. Now there is a real sea surface — a wave field you can float
  on — and a sky with a sun and moving cloud above it. Hold Space and the tower
  breaks the surface; the boat rides the swell and rocks with it, and the
  diesel charges the cell for free while you sit up there. C takes you down.
- **Snell's window.** From underneath, the surface is the bright disc of sky
  you only see looking up inside about 48 degrees of vertical, bent by the
  waves, with the rest of the underside mirroring the dark water below. The
  swell the boat floats on and the swell you see are the same function.
- **Post-processing, with no addons**: the scene renders to a half-float target
  so a lamp, a vent or the sun can be brighter than white, and a dual-filter
  bloom lets that bleed into the water. The composite tone-maps and grades
  contrast and saturation per depth band — saturated on the shelf, drained in
  the abyss — with a vignette and a little grain. Measured cost on top of the
  frame: 0 to 1.7 ms at a 2400 x 1520 buffer.
- **A reef.** Branching staghorn with bright growing tips, brain coral with
  meandering grooves, tiered table coral, and tube sponges, in reef colours
  that the water drains with depth the way it really does.
- **Reef bommies** built out of coral heads stacked into a mound around a
  rock core, instead of one displaced column (which read as a giant blue egg).
- **Kelp you can get lost in**: stands of giant kelp with blades up the stipe,
  and sea fans, swaying in the shader.

### Changed
- **Rocks are rocks.** Displaced by three scales of noise with cracks cut in,
  welded so they shade smooth rather than faceted, with baked ambient occlusion
  (dark in the hollows and underneath) and moss on the tops that thins out with
  depth and gives way to silt.
- **Sharks swim.** Every fish-shaped creature bends with a travelling wave that
  starts at nothing at the snout and grows toward the tail, computed in the
  creature's own frame so fins and tail bend with the body instead of coming
  apart. Whales wave up and down. Countershading and a lamp rim-light come with
  it. The shark lost the separate belly mesh that made it look like a beluga,
  and got a darker back and a pointed snout.
- **Weed, kelp and fans sway on the GPU.** The old sea-fan and kelp fields were
  one draw call per clump — about 300 of them — for CPU sway. Now they are
  streamed and instanced like the rest of the scenery: **354 draw calls down to
  51** while adding 1,400 kelp stalks and 650 fans, with fewer triangles.
- The god-ray cones and the old surface sheet are gone.
- The cockpit glass streaks are gone: against a bright sky they read as white
  bars across the view.
- Vent fields carry a warm halo that survives the water, so they read as a glow
  in the black from a hundred metres off; fish bioluminescence is a soft round
  glow instead of a square.

### Fixed
- The world clamp still had its own "the surface is not an exit" ceiling at
  -2.5 m, and hitting it logged "the current leans on you", which was about the
  edge of the world, not the top of it.
- The Tidewarden and the Ninefold never had their follow-the-leader trail
  seeded (only the leviathan did), so their bodies started collapsed onto the
  head.

## [1.3.0] - 2026-09-22

### Fixed
- **You could not see the big scenery, because it was not there.** Nine hundred
  props scattered over fifty-five square kilometres put a measured *two* of
  them within 120 m of the boat, against a fog-limited view of about 150. The
  field is streamed now: the world is cut into cells, a cell's contents are a
  pure function of (seed, cell), and only the cells near the boat are written
  into the instance buffers. Same determinism, same draw-call budget — and 21
  props within 150 m instead of 2, the nearest at 24 m.
- **The drift net could never reach anything.** It shed 92% of its speed every
  second and stopped twelve metres out, and it opened so slowly that fish it
  started next to had fled before it could close. Drag only applies once it is
  open and is gentler, it opens in a quarter of a second, and it throws
  further. It now takes its full capacity out of a shoal.

### Added
- **The drift net** (`4`). The capture beam takes one fish while something with
  teeth decides what it thinks of you holding still; the net takes a whole
  shoal for one throw and one cell's worth of charge. Bought in the drydock,
  three fish a cast at mark 1 and twelve at mark 4. A full net keeps the dear
  ones and lets the rest through the mesh.
- **Eighteen landmarks**, seven kinds, placed by the phrase from 57 m to
  1,431 m: wrecks broken in two with a gap you can fly through, hydrothermal
  vent fields, whale falls, rock arches, deep kelp groves, drowned lights still
  turning, and boneyards. Finding one pays a survey fee that scales with depth.
  Geometry is built when you come within 460 m and given back when you leave.
- **Five more creatures with bodies of their own** — Old Grey and Grandmother
  Tooth (scarred apex sharks), The Sounding (a sperm whale that is not hunting
  you and will not turn for you), The Ninefold (nine bells on one chain), and
  The Tidewarden. Fifteen creature types now, all with distinct silhouettes.

### Changed
- **The shark is an animal instead of a missile.** Its body was a symmetric
  spindle — widest in the middle, pointed at both ends — which is the shape of
  a torpedo. Girth now peaks a third back from a blunt snout and runs down a
  long taper to a narrow peduncle, the back half is squeezed flat sideways, the
  tail is a crescent with a much longer upper lobe, and it has an underslung
  mouth, five gill slits, an eye and a second dorsal.
- Boulders are rounder; they were stretching into slabs.

## [1.2.0] - 2026-09-13

### Added
- **Four new things that want you dead.**
  - **Static Lamprey** — arrives as a knot of six to eleven. One is nothing,
    which is the point; they are what the Sonar Lance is for.
  - **Trapjaw** — lies flat in the silt wearing the colours of the floor and
    does not move at all until you are within about fifty metres, then lunges
    at four times its cruising speed. "the floor opens. it was never the floor."
  - **Gulper** — mostly mouth, with an animal apologising behind it. A thin
    line of light down the tail is the only warning.
  - **Hull-Light Siren** — hangs a slowly turning docking ring in the abyss,
    the same warm colour as the Hull's. There is no dock.
- **Big scenery you fly between rather than over**: boulder clusters 10-30 m
  across, coral towers up to 40 m on the shelf, and curtains of weed thick
  enough that going through is a decision. Four instanced draw calls for the
  whole field.

### Changed
- **A much wider view out of the boat.** Field of view raised from 68 to 78,
  and the cockpit window is now cut to the actual frustum rather than pinned to
  fixed coordinates — so it frames whatever screen you are on instead of eating
  a chunk of it, and the two heavy diagonal struts are down to slivers in the
  top corners. It re-cuts itself on resize and when boost widens the view.
- **The drydock is a list, not a wall of cards.** One row per refit carrying
  only what you need to decide — what it is, where it is now, where it goes,
  what it costs — with the ones you can actually afford sorted to the top and
  the rest dimmed.
- **The menu is quieter.** One line says what the sea is ("5 species · Sunlit
  Shelf down to The Forgetting · best 48 cr"), the species cards are tighter,
  and the controls and the phrase box fold away so the eye lands on Dive.
- Hostile budgets raised in the three deepest bands, and the spawn tables
  rebalanced so every band has something new in it.

## [1.1.0] - 2026-09-13

### Added
- **Real underwater light.** Distance fog is a lie that reads as smoke; water
  eats light one colour at a time. Every lit surface now runs per-channel
  Beer-Lambert absorption with in-scattering, patched into three's shaders via
  `onBeforeCompile` (no addons), so red dies within metres, blue carries, and
  distance goes the colour of the water rather than the colour of fog.
  In-scattered light also dies with the sunlight that causes it, which is what
  stops a thousand metres down from looking like bright haze.
- **Caustics** projected onto the seabed and anything else facing up, fading
  out with the daylight by about 150 m.
- **Silt**: the water thickens near the floor, where you stir it up.

### Changed
- **The world is a margin, not a bowl.** Depth used to be essentially a
  function of distance from the Hull, so every heading was the same journey.
  There is now a continental shelf on one side and a basin on the other, chosen
  by the phrase: at 2 km out the floor ranges from about 200 m on the shelf
  side to 1,300 m over the basin.
- **Grown from 1.5 km to 4.2 km across**, with the depth bands mapping onto
  real distance — the Sunlit Shelf starts a few hundred metres from the Hull
  and The Forgetting is a two-and-a-half kilometre swim.
- **A shelf break** you can navigate by: a genuine escarpment, over 200 m of
  drop in 120 m of travel, wandering across the map rather than ringing it.
- **Two trench arms** that meet, instead of one meander.
- **Seamounts**: 9-13 isolated peaks, some rising 400 m off the basin floor and
  breaking up out of the dark into the twilight, visible from a long way out.
- Terrain is domain-warped, so ridgelines wander instead of reading as noise.
- Terrain now streams: a 1.76 km detail tile at 10 m resolution follows the sub
  over a coarse backdrop, rebuilt a couple of rows per frame (about 2.8 ms
  while it runs, and it only runs for a second or so every twenty seconds of
  travel). `heightAt` reads that tile, so what you collide with agrees with
  what you can see to within 0.7 m — at the old grid it had drifted to 2 m.
- The seabed is darker and shaded by slope, so sand, rock and silt read apart.
- Nothing breaches the surface any more.

### Fixed
- The game could hang forever on "flooding the tanks" if it was opened in a
  background tab: boot waited on `requestAnimationFrame`, which a tab that is
  not painting never fires. It now takes whichever of the frame or a short
  timeout arrives first.

## [1.0.0] - 2026-09-13

### Changed
- **The game is the site now.** `web/deep/` moved up to `web/`, so
  https://sebby1770.github.io/mnemoquarium/ opens straight into The Deep
  instead of a landing page in front of it.
- **No phrase to type.** The front menu is a title, a **Dive** button, and a
  quiet panel showing what the sea it picked for you has in it. A returning
  player gets **Continue** with their credits and deepest dive on it instead.
  Seas are drawn from a curated list; *show me another sea* rerolls, and
  *Grow a sea from your own words* at the bottom still takes any phrase — it
  is just no longer a thing you must deal with before you can play.
- **Dive starts in the water.** Previously the first thing after the menu was
  the station panel; now you spawn outside the Hull with the dock prompt
  within reach, so the shop is a choice rather than a gate.
- Starting a new sea, or typing a different one, asks for confirmation before
  it overwrites a run worth keeping.

### Removed
- **The 2D side-view tank** (`web/index.html`, `web/tank.js`, `web/app.js` and
  its stylesheet). The browser half of the project is the game now.
- `web/engine.js` stays, and is unchanged: it is the genetics both the game and
  the Python simulator grow fish by, not part of the old tank's UI.

### Kept
- The terminal simulator (`mnemoquarium` on the CLI) and its 32 tests are
  untouched. It remains the reference implementation `web/engine.js` mirrors.

## [0.9.0] - 2026-09-13

### Added
- **The Deep** (`web/deep/`) — the aquarium turned inside out. You are in a
  first-person submarine, in a sea grown from the same phrase, and the fish are
  worth money. Net them with a capture beam, sell them at the Hull, refit, and
  find out what lives below your pressure rating. No build step; three.js r160
  is vendored, so it runs off a static file server and offline.
- The genetics are not re-implemented for the game: `web/engine.js` now also
  publishes itself on `globalThis.MnemoEngine`, and the game's `ecology.js`
  grows every species through the same `makeSpecies` / `inheritGenome` /
  `pointMutation` rules the 2D tank uses. A word of your phrase becomes a
  species; its expressed traits become a body, a temper, and a price. A fish
  that carries an inherited mutation sells for more than its siblings, which is
  heredity finally showing up on an invoice.
- **Five depth bands**, each with its own light, fog, flora, residents and
  monsters: the Sunlit Shelf, the Kelp Cathedral, the Twilight Drift, the
  Midnight Reach, and The Forgetting. The seabed is one deterministic
  heightfield that slopes from 62 m under the station to 1,400 m at the rim, so
  every band is reached by swimming, not by a menu.
- **Twelve upgrades** in the drydock: hull plating, pressure casing, impeller,
  cargo hold, cell array, floodlights, sonar array, capture beam, harpoon,
  torpedo tubes, repair drone, trickle reactor. Pressure rating gates depth,
  depth gates money, money buys rating.
- **Six things that hunt you**: reef sharks, glass squid that clamp on and
  drain the cell, lantern anglers that wait in the dark with a light on, a
  segmented leviathan, a Forgetting Wraith that takes a specimen out of the
  hold and out of the record, and the Kraken of Static in the abyss.
- Three weapons (harpoon, torpedo, sonar lance), a sonar ping that paints
  contacts on the HUD, a compass that always knows the bearing home, a rolling
  log, a market, a manifest of the species you have actually caught, and a save
  that survives the tab.
- Tests for the parts that run without a GPU (`web/tests/deep.test.mjs`):
  determinism, the water column never being empty, depth and mutation pricing,
  the upgrade table, and a save file that degrades instead of throwing.
- `web/tests/parse-modules.mjs` compiles every deep module eagerly in CI.
  `node --check` pre-parses function bodies lazily and will pass a file the
  browser then refuses with an unattributed `SyntaxError`; this catches it.

### Changed
- The 2D lab links out to the dive, and the dive links back. Nothing about the
  tank's behaviour changed — same engine, same tests, same tank.

## [0.8.0] - 2026-09-02

### Added
- **Heredity.** The eight low bits of every genome are an expressed region
  that children inherit from their parent. A point mutation flips exactly one
  bit, so a mutant's descendants carry a visibly different appetite,
  curiosity, thrift, or hue until the line mutates again. Every advantage
  has a cost (bigger appetite burns energy, thrift delays breeding), so
  selection has tension instead of one winning genome.
- Organisms record `generation`, `parent`, `born`, and `lineage_mutations`;
  `World.genealogy()` and `World.lineage_of()` summarise who descends from
  whom. Census, snapshots, history CSV, and the Markdown field report all
  include generation depth and mutant counts, and snapshots now round-trip
  the mutation/predation/extinction counters.
- `--lineage PATH` writes a JSON genealogy with every living organism's
  ancestry pointers and expressed traits.
- Browser lab: a **census strip** (stacked population history by species,
  with nutrient shading and weather markers; key C), a **tick-stamped log**,
  a **lineage inspector** (generation, inherited mutations, living
  ancestors, trait chips), and a **shelf** of saved tanks in localStorage.
- Mutant fish shimmer with an iridescent sheen; hue and girth express the
  inherited traits so siblings look alike.
- Installable offline: web manifest, service worker, and an SVG icon.
- Browser engine test suite (`node --test web/tests`) and a CI job for it.

### Changed
- Version bumped to 0.8.0. `mnemoquarium` exports `Traits` and
  `genome_traits`. Population dynamics are a little leaner than 0.7 because
  traits now trade off against each other.

## [0.7.0] - 2026-08-25

### Changed
- **Slow cinema tank** — default tempo is much slower (~2s per tick). Fish
  glide between cells instead of darting; tails, fins, bubbles, and caustics
  move at aquarium pace. Tap-the-glass startle is gentler.
- **More realistic fish** — larger bodies, scale rows, gill slit, lateral line,
  belly/dorsal highlights, and an iris that matches species hue.
- Version bumped to 0.7.0.

## [0.6.0] - 2026-08-25

### Added
- Living tank in the browser lab: day/night cycle from season, tick, and
  wall-clock, with a smooth blend, moon/stars in the room, and a HUD clock.
- Themes — reef, kelp forest, moonlit — with a hood picker and `theme=` in
  the share URL hash.
- Loose schooling for tetras and guppies (same-species alignment/cohesion).
- Save photo downloads a PNG of the canvas; keyboard S.
- Optional Web Audio (off by default): bubble pops and a low water bed,
  started only from the Sound toggle.
- Keyboard: F feed, T tap, L lights, Space play/pause, S snapshot.
- `prefers-reduced-motion` damps bob, caustics, and plant sway.
- Hang-on filter and heater gadgets on the glass.
- HUD shows phase, clock, and theme; SVG specimens get a moonlit night tint.

### Changed
- Version bumped to 0.6.0.

## [0.5.0] - 2026-08-25

### Added
- Side-view aquarium in the browser lab: glass tank, hood lights, sand bed,
  branching coral, anemones, kelp, bubbles, shrimp, and a glass snail.
- Six fish morphologies (tetra, guppy, angelfish, betta, catfish, eel) derived
  from species traits, with smooth swimming between ticks.
- Feed flakes, tap-the-glass startle, click-to-inspect, lights, fullscreen.
- Compare mode now draws two live mini-tanks.
- SVG specimen export is a side-view tank (sand, coral, fish) instead of a
  glyph grid.

### Changed
- Version bumped to 0.5.0.

## [0.4.1] - 2026-08-18

### Added
- Browser lab on GitHub Pages: live habitat canvas, play/step, share links,
  and phrase compare. Source lives in `web/`.

## [0.4.0] - 2026-08-18

### Added
- Seasons (spring / summer / autumn / winter) that change weather cadence
- `--seed` to override the phrase-derived world seed
- Census includes the current season

## [0.3.0] - 2026-08-18

### Added
- Mutations on split (genome flicker; occasional species drift)
- Predation when a hungrier organism shares a cell with a weaker neighbour
- Drought weather on tick 41
- Extinction tracking and a JSON `--census` report
- Tests for drought and census

### Changed
- Snapshots include mutations, predations, and extinctions
- Version bumped to 0.3.0

## [0.2.0] - 2026-07-04

### Added
- JSON snapshot replay via `--replay`
- Rich JSON exports with full world state (organisms, nutrients, species catalog)
- History exports: `--record-history`, `--history-csv`, `--history-interval`
- Standalone HTML gallery export (`--export-html`) with React Bits–inspired aurora UI
- Phrase comparison mode: `--compare "phrase a" "phrase b"`
- Population sparkline on stderr (`--sparkline`)
- Shared `display.py` and `snapshot.py` modules
- CLI validation, TTY-safe animation, and `--max-species`
- Overcrowded cell count indicators in terminal and SVG
- 15 tests and GitHub Actions CI across Python 3.10–3.13
- `CHANGELOG.md`

### Changed
- Species exports now include `seed` and `ansi_color` for faithful replay
- Unique glyph assignment even with long phrase word lists
- Version bumped to 0.2.0

## [0.1.0] - 2026-07-04

### Added
- Deterministic phrase-fed artificial life simulation
- ANSI terminal rendering and SVG/JSON/Markdown exporters
- Installable CLI (`mnemoquarium`) and core test suite