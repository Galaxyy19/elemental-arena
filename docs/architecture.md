# Renderer architecture and roadmap

`main.js` advances single-player combat on a 60 Hz fixed step and flushes the HUD once after catch-up. Its foreground clock caps a single catch-up window at 250 ms and resets on document visibility changes. Versus keeps its own fixed-step match loop. The renderer receives the same gameplay snapshot plus a foreground presentation clock for menu and results animations. Renderers read the same run, enemy, projectile, cooldown, guard, and damage state. The 3D view projects the original three lanes into world space. Camera shake and rig movement affect presentation only. Wave clear supplies the victory pose because Survival has no final victory state.

`presentation.js` keeps a bounded, run-scoped record of the actual secondary targets hit by chain lightning. The game resolves damage in its original order. The renderer reads the event for the brief arc and never writes to the run or consumes an event needed by another renderer.

`buddies.js` defines the wave-15 companion choices and targeting. The simulation advances companion cooldowns only during active combat with enemies. An impact stores one run-scoped snapshot of the actual targets in `presentation.js`, which both renderers read independently from special and blend effects.

`boss.js` owns the Rift Colossus phase schedule, locked lanes, staggered meteor timing, and warning calculation. The duel resolves attacks through the existing projectile, dodge, shield, damage, and perfect-block logic. The arena-wide Singularity is one impact. Both renderers consume bounded impact snapshots, so a dodged strike still lands visually. Boss builds reuse the Spirit Shop purchase rules and keep their 150-Spirit budget separate from Waves progression and scores.

The boss simulation clamps damage at the 66% and 33% thresholds and begins an awakening before any subsequent hit can bypass that form. The cinematic advances on its own elapsed timer (4 and 4.35 seconds) while gameplay clocks and combat input are suspended. It clears incoming attacks, honors manual and tracking-loss pause, and triggers neutral rearming for motion input. Both renderers sample the camera and atmosphere timelines in `src/boss-cinematic.js`. The independent `src/three/camera-rig.js` rebuilds the gameplay pose and projection from the current aspect and layers the current sequence over it. Invalidating the viewport while paused reframes the same cinematic sample. A run-scoped cast event keeps the attack pose active through a short projectile hit. The sky cache creates procedural phase textures on demand. Three.js adds directional lighting, fog, pooled particles and reveal rings. Classic 2D uses a pan, zoom and Canvas effects. The active sky persists with its form, and the atmospheric clock accounts for the time spent in each reveal. Reduced motion keeps normal framing and omits moving atmospheric highlights.

The [visual polish notes](visual-polish.md) describe the shared spell geometry, limited accent pools, special camera envelope and matched captures for v0.5.13.

- `art.js` owns reusable geometry, materials, and articulated procedural rigs.
- `rift-enemies.js` builds the Waves enemies (Caster, Charger, Heavy, Guardian) from the same kit, with corruption tiers shown or hidden by wave. `../rift-motion.js` is their DOM-free animation timeline, shared with Classic 2D (`../rift-render.js`). See [opening and enemies](opening-and-enemies.md). Rigid mesh local matrices are composed at build time. Animate their parent joints or explicitly keep a mesh dynamic alongside the cape and core. Run the full recomposition check in `test_rift.py` after rig changes.
- `armorer.js` makes shared curved armor profiles and folded fabric. `warrior-detail.js` adds elemental crests and shape details. `buddy-art.js` builds companions on demand and uses the same instance batches.
- `colosseum.js` groups masonry, terraces, flags, and floor inlays into instances and animates a bounded pool of environmental motes. The background combines a painted mountain vista with a 3D foothill mesh. Specials tint the vista and boss phases composite it into their own skies.
- `crowd.js` limits spectator and torch animation to 12, 20, or 30 updates per second by graphics tier. Low draws half the seats as simpler silhouettes. Reduced Motion holds the spectator poses still and updates the torch glow only when the flare changes appreciably.
- `textures.js` bakes stone, cloth banners, a shared armor finish, and a fallback sky. The local WebP matte replaces the fallback image in the same texture after decoding. The art resource tracker disposes of these assets on renderer switches. All graphics presets share the textures.
- `regalia.js` generates indexed strips on the Colossus joints. Their vertex colours share one alloy material. The rig batch composes only visible subtrees, parent before child, and writes them directly into the matching instance buffer. Enemy core cards read these world transforms after submission.
- `gpu-timer.js` samples only while diagnostics are open. A single optional WebGL 2 timer query is polled on subsequent draws and released on close or disposal. Gameplay and quality selection never read it.
- `effects.js` combines opaque instances that share geometry and material. Each effect keeps its own slot budget, and translucent layers keep their draw order. Telegraphs are allocated before optional effects. GPU uploads cover the active instances and line segments, including the victory finale. No shadow maps, post-processing, or render-to-texture passes run during a match.
- `lighting.js` and `light-plan.js` light the scene. The plan ranks reusable numeric requests from the snapshot without retaining the game or its effects. `lighting.js` feeds the top requests into a four-slot shader loop on character, floor and font materials. Each renderer owns three prefiltered environment maps (arena, molten, void) and the instanced glow batch. It queues both reflection shader variants at load, including the Colossus and companions, and reuses them across the budgets in `graphics-quality.js`. See [lighting](lighting.md).
- `spell-seals.js` draws up to six repeating runic seals as one instanced mesh. The detailed 3D accents are quality-gated and the 2D renderer draws its own lightweight Canvas seal. Both use presentation events from the actual cast.
- `renderer.js` owns actor mapping, pooled HUD projection nodes, and buffer sizing. `graphics-quality.js` starts Auto conservatively on small devices, trims decorative lighting and scenery after one slow sample window, and uses two slow windows to lower quality, four fast windows to raise it, and a fast path for severe stalls. Low, Medium, High, and Ultra have separate pixel budgets. Auto with tracking uses the Low detail profile and can lower render resolution. Expensive frames leave time for camera inference and browser input. Enemy rigs are reclaimed on replay, and the renderer disposes of GPU resources and the resize observer on switching.
- `renderer-manager.js` keeps the existing 2D canvas available, loads the pinned Three.js module asynchronously, and creates a fresh WebGL canvas on retry. A renderer failure leaves game state and camera input connected to the original simulation.
- `hud.css` is the combat interface layer: meters, boss bar, transformation title cards, wave cards and the action dock. `renderer-manager.js` publishes `data-scene`, `data-mode`, `data-cinematic` and `data-hints` on `.game-screen` when they change, and the layer keys off them. See [combat interface](interface.md).
- `interface.css` styles the shared UI. `elemental-menu.js` draws the four elements with Canvas and updates only in the main menu. It caps resolution and animation cadence, supports Reduced Motion, and leaves the covered 3D scene idle.
- `combat-display.js` normalizes health for the 3D and Classic 2D enemy bars. The boss HUD uses a progress bar with phase notches. Both renderers use a slight gameplay zoom. The boss cinematics use their dedicated framing.
- `rules.js` owns Waves Spirit rewards and exposes current skill ranks, caps, and offers for the shop. The chart presents the same purchases used in Boss Battle, where builds start with 150 Spirits.

Active combat retains projectile order as it compacts live projectiles, particles, and damage text in place. Expired projectiles resolve only after they have been removed from the live list, so a boss awakening can still cancel the remaining impacts on that tick. The shared title and combo animations change transform and opacity without synchronously measuring layout.

Local Versus shares the frame loop and uses the selected 3D or Canvas 2D renderer. Each view supplies its own two-player framing and team cues. Versus accepts a two-player state snapshot and draws both fighters by player ID. See the [multiplayer architecture](multiplayer.md).

## Next milestones

1. Playtest on iPhone Safari and profile MediaPipe inference, frame time percentiles, touch latency, thermals, and battery use under Auto and Low.
2. Validate lane and Guardian cues at television viewing distance. Tune framing, silhouette contrast, and effect density using player feedback.
3. Measure driver-level GPU memory on repeat runs and investigate further character batching on slower phones. Evaluate self-hosting the pinned graphics and tracking runtime for offline resilience.
4. Validate the native Nex SDK, input APIs, camera privacy requirements, and performance budgets on target hardware before planning a port.

## Software WebGL measurements

Headless Chromium with ANGLE SwiftShader, DPR 1, Auto graphics, a running match, and camera disabled. Samples were read after roughly 10 seconds of settling. The host cadence includes browser scheduling and GPU backpressure. Submission time measures CPU work inside the renderer call only.

| Viewport | Adaptive tier and buffer | Host frame interval | Draw calls | Geometry / textures |
| --- | --- | ---: | ---: | ---: |
| 620 × 750 | Low, 264 × 137 | 17.4 ms | 82 | 17 / 0 |
| 1440 × 900 | Low, 484 × 252 | 66.7 ms | 82 | 17 / 0 |

The narrow sample approached a 60 Hz host cadence while the Low graphics tier limited draw submissions. The wider sample missed the 30 FPS target in software WebGL. These figures do not establish rendering FPS on a physical device. Repeated replay and renderer-switch checks covered resource counts, canvas detachment, and context recovery. They did not sample driver memory or thermals.

### Rendering performance review

Compared main at `ee0786b` with the performance pass in headless Chromium 156 using ANGLE SwiftShader. Each sample ran for six seconds at an 844 × 390 viewport, DPR 1, a fixed 655 × 262 Low graphics buffer, and three enemies. MediaPipe Lite processed a local image fixture while the game ran. `benchmark_motion.py --mode 3d --effects` adds repeatable overlapping specials, impacts, and enemy status effects. The quiet run uses the same encounter without those effects.

| Scene with Lite inference | Median draw calls | Median triangles | Host interval p95 | Inference p95 |
| --- | ---: | ---: | ---: | ---: |
| Quiet | 105 → 103 | 48,269 → 45,973 | 199.8 → 209.0 ms | 198.8 → 215.9 ms |
| Overlapping effects | 121 → 113 | 68,957 → 62,039 | 202.7 → 257.7 ms | 199.5 → 253.0 ms |

Low graphics submitted fewer draws and triangles in both scenes. End-to-end timing regressed in these short software-rendered samples, so the review does not establish an input latency improvement. The Lite model produced image and world landmarks for every inference sample. The fixture does not exercise a physical camera, graphics driver, or Safari.

An isolated Node 24 run used Three.js r170 to pose 81 spectators and 14 torches across 1,800 simulated Low frames at 30 Hz. Median CPU time over six runs fell from 34.66 to 5.60 ms for that loop, and matrix writes fell from 345,600 to 66,000. This excludes WebGL submission, rasterization, and all combat work.

### Player combat feedback

Waves and Boss Battle use the same player rig. The camera sees the back of the
left gauntlet, so the projectile head, trail and point light use the offset in
`src/three/spell-path.js`. Only a spawned shot starts a release. Tracking
provides a classified gesture, not a world-space wrist or charge-up phase.
No pose samples enter the renderer.

`src/presentation.js` stores per-run timestamps in a WeakMap. Perfect blocks
consume the combat block age, so shield formation has its own timestamp.
The two newest contacts drive a single segmented rim. Source X relative to
the target selects the side. A straight hit uses the center. Blocks with
chip damage still use the shield cue. Unblocked damage updates one bounded
recoil envelope. Normal release immediately removes the rim. Running out of
energy breaks it into falling pieces instead.

The death pose and collapsing motes use the presentation clock because the
simulation stops at defeat. The last pose is drawn before rendering goes idle.
Retry is available throughout. Reduced motion selects the settled pose directly.
The new shapes use existing effect batches and the existing HUD edge layer.

Run `python test_combat_beats.py` with the same Chromium and Three.js
environment as the 3D suite. Set `BEAT_FRAMES` to an empty directory for
the 844 × 390 scripted encounter only. The optional export never includes
camera input. [Watch the 30 fps timing reference](combat-beats.mp4).
