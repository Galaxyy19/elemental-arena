# v0.4 renderer architecture and roadmap

`main.js` advances the existing simulation and hands the current snapshot to the renderer manager. Renderers read the same run, enemy, projectile, cooldown, guard, and damage state. The 3D view projects the original three lanes into world space. Camera shake and rig movement affect presentation only. Wave clear supplies the victory pose because Survival has no final victory state.

`presentation.js` keeps a bounded, run-scoped record of the actual secondary targets hit by chain lightning. The game resolves damage in its original order. The renderer reads the event for the brief arc and never writes to the run or consumes an event needed by another renderer.

`buddies.js` defines the wave-15 companion choices and targeting. The simulation advances companion cooldowns only during active combat with enemies. An impact stores one run-scoped snapshot of the actual targets in `presentation.js`, which both renderers read independently from special and blend effects.

`boss.js` owns the Rift Colossus phase schedule, locked lanes, staggered meteor timing, and warning calculation. The duel resolves attacks through the existing projectile, dodge, shield, damage, and perfect-block logic. The arena-wide Singularity is one impact. Both renderers consume bounded impact snapshots, so a dodged strike still lands visually. A boss move advances the pattern when it releases, so an interrupt delays the attack. Boss builds reuse the Spirit Shop purchase rules and keep their 150-Spirit budget separate from Waves progression and scores.

The boss simulation clamps damage at the 66% and 33% thresholds and begins an awakening before any subsequent hit can bypass that form. The cinematic advances on its own elapsed timer (4 and 4.35 seconds) while gameplay clocks and combat input are suspended. It clears incoming attacks, honors manual and tracking-loss pause, and triggers neutral rearming for motion input. Both renderers sample the camera and atmosphere timelines in `src/boss-cinematic.js` and lazily cache the procedural skies. Three.js adds directional lighting, fog, pooled particles and reveal rings. Classic 2D uses a pan, zoom and Canvas effects. The active sky persists with its form, and the atmospheric clock accounts for the time spent in each reveal. Reduced motion keeps normal framing and omits moving atmospheric highlights.

`wave-attacks.js` defines enemy attack sequences and locks lanes when the windup begins. The same projectile timing supplies the lane highlights and HUD cue. Staggered volleys reveal follow-up lanes close to their own impact time. An arena-wide pulse uses the existing shieldable all-lane impact. The renderers use the actual windup, release, and bounded impact snapshots for the lunge, hammer strike, and Guardian animations.

- `art.js` owns reusable geometry, materials, and articulated procedural rigs.
- `armorer.js` makes shared curved armor profiles and folded fabric. `warrior-detail.js` adds elemental crests and shape details. `buddy-art.js` builds companions on demand and uses the same instance batches.
- `colosseum.js` groups masonry, terraces, flags, and floor inlays into instances and animates a bounded pool of environmental motes. The background combines a painted mountain vista with a 3D foothill mesh. Specials tint the vista and boss phases composite it into their own skies.
- `textures.js` bakes stone, cloth banners, a shared armor finish, and a fallback sky. The local WebP matte replaces the fallback image in the same texture after decoding. The art resource tracker disposes of these assets on renderer switches. All graphics presets share the textures.
- `effects.js` reuses fixed-size instanced batches and a dynamic line buffer. Telegraphs are allocated before optional effects. No shadows, post-processing, or render-to-texture passes run during a match.
- `spell-seals.js` draws up to six repeating runic seals as one instanced mesh. The detailed 3D accents are quality-gated and the 2D renderer draws its own lightweight Canvas seal. Both use presentation events from the actual cast.
- `renderer.js` owns the camera, actor mapping, reusable HUD projection nodes, render sizing, and quality controls. Pool sizes and pixel budgets are capped. Auto reserves a callback for camera inference after expensive draws. Enemy rigs are reclaimed on replay, and the renderer disposes of GPU resources and the resize observer on switching.
- `renderer-manager.js` keeps the existing 2D canvas available, loads the pinned Three.js module asynchronously, and creates a fresh WebGL canvas on retry. A renderer failure leaves game state and camera input connected to the original simulation.
- `interface.css` styles the shared UI. `elemental-menu.js` draws the four elements with Canvas and updates only in the main menu. It caps resolution and animation cadence, supports Reduced Motion, and leaves the covered 3D scene idle.
- `combat-display.js` normalizes health for the 3D and Classic 2D enemy bars. The boss HUD uses a progress bar. Both renderers use a slight gameplay zoom. The boss cinematics use their dedicated framing.
- `rules.js` owns Waves Spirit rewards and exposes current skill ranks, caps, and offers for the shop. The chart presents the same purchases used in Boss Battle, where builds start with 150 Spirits.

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
