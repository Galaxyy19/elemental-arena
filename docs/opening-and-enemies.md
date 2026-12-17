# Opening cinematic and the Rift enemies

## Opening cinematic

The opening plays at every launch and lasts about 10 seconds. Skip ends it at once, and so do
any key, a tap or click anywhere, and Escape. Tab only moves focus. It is HTML, CSS and SVG:
it runs before the game starts and before any WebGL, so the menu never waits for the renderer.

| Time | Scene | What happens |
| --- | --- | --- |
| 0.4–3.2 s | The Awakening | In darkness with drifting motes, Fire ignites as a flickering flame with embers. Water follows as an orb with ripples, Earth as a crystal cluster that hovers, and Lightning as a crackling bolt with a brief, capped flicker. |
| 3.2–6.0 s | The Elemental Core | A rune seal draws itself in, and the four energies glide onto its pedestals. Each pedestal feeds a beam into a crystal core, which pulses faster until one soft burst. |
| 6.0–8.0 s | The Colosseum | The burst reveals the arena with a slow push-in. The seal settles onto the arena floor and light from each element washes across. Then the arena's four crystal fonts erupt in turn, Fire, Earth, Lightning and Water, each into a pillar of its element's light. |
| 8.0–10.4 s | Title | The four pillars swing in like searchlights and meet at the title's centre, which ignites in a soft flare: "Elemental Arena" in metallic Cinzel with a light sweep, four element gems and the tagline *Four elements. One arena. Your power awakens.* Then the menu fades in. |

- **Reduced motion.** With the in-game Reduced motion setting, the opening is a still title card for 4.2 seconds. Every element's resting style is its final frame, so nothing moves or flashes.
- **Sound.** Sound is off until the player turns it on, so the first opening is silent, which also satisfies autoplay rules. **Graphics → Replay intro** with sound on plays a short synthesized score timed to the scenes: a drone, each element as it ignites, a riser into the burst, and a chord under the title. Skip silences it.
- **Layouts.** The seal and title are sized in viewport units. The arena image sits in a 16:9 plate that covers the screen the way `background-size: cover` would, so the pillars stay on their fonts at any shape. Each pillar's lean and length are computed in CSS (`atan2()` and `hypot()`) from where its font lands and where the title sits, so the four tips meet at the title's centre on every screen; `test_rift.py` checks this from 375 × 667 through 3840 × 2160. On a portrait phone the image is cropped to the centre arch, so the pillars stand on the visible floor instead. Portrait also stacks the title.
- **Assets.** One image: the arena at dusk (`assets/opening-colosseum.webp`, 83 KB), rendered from the game's own 3D scene by `render_opening_assets.py`, which drives `render-opening-assets.html`. Run it again whenever the arena changes; if the crystal fonts move in the render, update their `--fx`/`--fy` positions in `opening.css`. The pillars are CSS gradients and need no images.

## The Rift enemies

The Waves enemies are the Rift-touched: fallen Colosseum champions corrupted by shards of
the shattered Elemental Core. Every one carries a violet core shard in its chest, and its
armour is dark iron and basalt. Each keeps its own energy colour, which is also the colour of
its attack, so a projectile always reads back to its source.

| Type | Silhouette | Moves | Attack |
| --- | --- | --- | --- |
| Caster | Pointed hood over a bone mask with a third, corrupted eye. A flared robe with no legs, and a spell focus with two rings floating at its side. | Glides above the floor. Rises out of a rift turning. Sinks back into it on defeat. | The focus lifts overhead and spins faster through the wind-up, then is flung forward. |
| Charger | Low, wide crouch with a spiked crest and horns sweeping up and out. Long forearm blades held low and wide. | Restless bounce and weight shifts. Leaps in from the back of the arena. Stumbles and falls forward. | Crouches and raises its blades as anticipation, then lunges (the existing charge offset) and thrusts. |
| Heavy | Boulder shoulders, a small horned head sunk between them behind a bronze face plate, and a stone maul dragged at its side. | Slow breathing. Rises from the floor and lands with a stomp. Drops to its knees, then topples back. | Hoists the maul overhead, leaning back, then slams it down. |
| Guardian | Tall and ornate: gold winged pauldrons, a crested helm, a glaive taller than itself, and a halo of core shards on a gold band. | Rises from a wide rift. The halo assembles as it spreads its arms. Kneels and sinks as the halo scatters. | Spreads its arms and raises the glaive as the halo swells, then sweeps across both lanes. |

### Waves get more corrupted

Tier parts are built into every rig once and only shown or hidden, so they cost no new
geometry or shaders.

| Waves | Tier | Adds |
| --- | --- | --- |
| 1–5 | 0 | The base design |
| 6–11 | 1 | Core-crystal growths on shoulders and hems. More halo shards on the Guardian. |
| 12–19 | 2 | Elite armour: horns, extra blades, crystal spines. The Guardian gains a second halo ring. |
| 20+ | 3 | Ascendant: hot-pink crystal (a crown, spine shards, a glowing maul). The Guardian gains crystal wings. |

Guardians arrive at waves 5, 10, 15 and 20, so each one looks grander than the last. The
corruption deepens with the night that already falls through the waves.

### Timing stays with gameplay

`src/rift-motion.js` is a pure, DOM-free timeline shared by both renderers:

- **Wind-up** is exactly the enemy's gameplay wind-up timer.
- **Follow-through** starts on the frame the attack leaves. The simulation fires on the same update that the timer reaches zero.
- **Spawn and defeat** are presentation only. The enemy is active on its first frame and out of play the frame it falls. The defeat pose plays where it fell.

Enemy statistics, timings, AI, damage, hit detection, lanes, telegraphs and waves are
unchanged.

| Type | Spawn | Recovery | Defeat |
| --- | --- | --- | --- |
| Caster | 0.7 s | 0.45 s | 0.7 s |
| Charger | 0.55 s | 0.4 s | 0.6 s |
| Heavy | 0.9 s | 0.6 s | 0.9 s |
| Guardian | 1.6 s | 0.7 s | 1.2 s |

With Reduced motion there is no idle motion, entrance or fall, but wind-up poses still show,
because they carry information.

### Rendering and cost

- **3D.** `src/three/rift-enemies.js` builds the rigs from the shared armour kit in `art.js`: curved shells, plates, gems, stones, cones and one new open robe shape. They draw through the existing instanced rig batches. Four shared Rift materials (corrupted iron, basalt, core crystal and hot crystal) are created and lit at load, so spell light, rim light, environment reflections on the iron, contact shadows and the glow breathing apply automatically. One of each enemy, with every tier part showing, is built at load so no shader compiles mid-wave. The instance pool grows from 96 to 160 per batch, and only the instances in use are uploaded each frame.
- **Effects.** Spawn rifts last as long as each type takes to emerge and are ringed in core violet. Kill shatters include violet core shards.
- **Classic 2D.** `src/rift-render.js` paints the same four silhouettes, tiers, wind-ups and defeats in flat shapes.

## Tests

- `npm test` includes `tests/rift-motion.test.js`: the wind-up matches the gameplay timer, follow-through starts on release, spawns and defeats are timed, tiers, reduced motion, and no allocations.
- `npm run test:rift` (Chromium) covers:
  - the opening's 10 s run with no WebGL until it ends;
  - every way to skip (key, tap, Escape, button, and Tab that does not);
  - the reduced still card, and the replay score with sound on only;
  - the title layout from 375 px to 4K;
  - every enemy type and tier through spawn, wind-up, release, hit and defeat at Low and High, with no new shaders, geometry or textures and bounded draw calls;
  - Classic 2D line-ups, and switching renderers mid-wave.
- `capture_rift.py` takes the before and after captures on seeded, hand-stepped frames.

## Physical-device checks

1. iPhone Safari, portrait and landscape: opening smoothness, the title against the notch, and tap-to-skip.
2. A television at 4K: title sharpness and silhouette scale.
3. A late wave (20+) with three enemies on a mid-range phone at Low and Medium, using Graphics → Performance diagnostics.
4. Replay intro with sound on, through speakers, to check the mix level against the menu music.
