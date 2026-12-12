# Local Versus architecture and roadmap

## v0.5.0 foundation

`src/versus.js` owns the duel. It advances on fixed 60 Hz simulation steps and reads no DOM, physical devices, or wall clock. Each combatant has a stable `p1` or `p2` ID. The match owns round timing, readiness, scores, and projectiles. Players own their element, health, charge, shield, statuses, upgrade ranks, and held or pending actions. Round resets preserve identity and loadout. Rematches also clear match scores.

`src/combat-core.js` shares combatant initialization, shield drain and recovery, perfect-block timing, and projectile advancement with Waves and Boss Battle. PvE still owns enemy AI, scaling, score, rewards, shop progression, and boss transformations. PvP durations, shield chip, and damage live in `src/versus-rules.js`. The same elemental names and colors identify the spells in each mode.

Each tick updates both players' lanes and defenses before either can deal damage. Projectiles record the owner, target, element, and locked lane mask when cast. Both players make launch decisions before arrivals resolve. Round outcomes are evaluated after all impacts and burn damage in that tick. Simultaneous knockouts draw, and timeout compares health fractions. A draw replays the same scored round number.

Every projectile takes time to reach its target. Specials can cover two lanes and always leave an escape lane. Movement has a cooldown longer than dodge protection. Slows preserve movement and expire without stacking. Blocking consumes energy, a perfect block spends energy, and depleted shields need recovery. Basic attacks and defense build charge.

The input contract is `setAction(playerId, action, down, source)`. A player can hold the same action through more than one physical source. Releasing one source leaves the others active. Key rebinding checks both players' assignments. Blur, pause, round transitions, exit, and replay release all pending or held actions. The adapter drops keyboard repeats and keeps one-shot movement and specials separate from held cast and shield.

`src/versus-ui.js` handles local keyboard and pointer events, readiness, menus, and HUD. The renderer manager routes the duel to the Canvas painter while preserving the single-player renderer preference. Each fighter has a team marker and stable facing. The painter uses shared arena art and reads the players, lanes, shots, and round result. It never mutates them. Starting Versus releases any single-player camera session.

## v0.5.1 shared camera

`src/versus-motion.js` owns one video-only stream and one pinned MediaPipe Lite detector configured for two poses. It schedules fresh frames without building an inference queue, paces capture when inference runs slowly, and paints the optional preview at up to about 15 FPS. The camera remains attached to one inline video element while gameplay and settings toggle. A session token prevents a late permission request or model load from replacing a newer session.

`src/dual-tracking.js` checks torso, hips, elbows, and wrists and assigns the two skeletons to disjoint zones in the displayed camera orientation. Position, body scale, and recent torso geometry guard that assignment. MediaPipe may reorder its array freely. Players maintain their original sides throughout the duel. A detected crossing, overlap, or sudden change in body geometry pauses for recalibration. Identical silhouettes that trade places entirely between valid samples cannot reliably be distinguished by pose geometry alone.

Both players get separate calibration and gesture dwell state. The tracker releases only the shared-camera action source when a pose temporarily disappears or processing is stale. Both players must return to neutral before camera actions can resume. Loss lasting about half a second or an ambiguous assignment pauses the whole simulation, which releases all inputs and freezes the round clock. Players can recalibrate and resume or stop the camera and continue with keyboard or touch. Versus uses small shoulder leans within a player's zone. The three full-body step zones in the single-player Motion Lab stay independent.

## Next milestones

1. **On-device motion tuning.** Measure actual response time and sustained inference on iPhone and Nex with two players. Compare short/long reach, similar silhouettes, side lighting, and partial occlusion. Tune dwell, spacing, and cadence from those sessions.
2. **Two-warrior 3D presentation.** Use the same snapshot to drive two opposed rigs keyed by player ID. Keep team cues, directional telegraphs, same-element readability, and the Classic 2D fallback. Measure memory and rendering costs alongside two-player inference on hardware before claiming support.
3. **PvP builds.** Add separate budgets and available upgrade recipes per player in setup. Validate each build before readiness. The combatant already has independent upgrade fields, and round reset preserves them. Add special evolution profiles, then optional blends and spirit companions with local cooldowns, bounded effects, and independent PvP prices. Playtest each path against stock characters before enabling it by default.

## Playtest checklist

- On a landscape iPhone, enable the shared camera and calibrate the players in either order. Check simultaneous casts, blocks, dodges in opposite directions, and both specials at full charge.
- During combat, cover a wrist briefly. Check that both camera inputs release and rearm only when both players relax. Then walk into the same zone or obstruct the camera for at least half a second. Verify pause, return to original sides, recalibrate, and resume.
- Interrupt permissions, switch tabs, or stop the stream. Verify the stream releases and keyboard and touch still work after resuming. Restart the camera from the pause screen and check both calibrations start fresh.
- Play one same-element match, then an asymmetric matchup. Have both players cast, move, and shield together.
- Use keyboard remapping for an occupied key and an unused key. Reload and confirm the saved binding.
- Leave the window mid-round. Resume and verify both players need fresh inputs.
- Try both touch groups with the phone in landscape, then rotate to portrait. Check the timer, meters, lane markers, and result messages.
- Rematch, change elements, and return to Waves and a 3D Boss Battle. If a camera was enabled before Versus, enable it again after returning to single player.

The automated dual-camera browser checks use generated video and synthetic landmarks on Chromium and Playwright WebKit. Seeded simulation checks include 1,000 transient gesture sequences and 72 simulated minutes of combat. Physical iPhone Safari, Nex Playground, and keyboard hardware rollover remain unverified.

## Shared-camera performance sample

A headless Chromium 156 run used the pinned Lite model with two pose slots, an active Classic 2D Versus match at 844 × 390, and composited 640 × 480 frames from MediaPipe's public pose image. After five warm-up frames, the model returned two skeletons in 67 of 67 samples over eight seconds. The Cloud host had an AMD EPYC 9V74 and a two-CPU quota. [Public pose image](https://storage.googleapis.com/mediapipe-assets/pose.jpg)

| Measure | Cloud sample |
| --- | ---: |
| Pose samples per second | 8.4 |
| Inference p50 / p95 | 100.8 / 133.5 ms |
| Animation callbacks per second | 16.4 |
| Animation callback interval p95 | 133.3 ms |

The test measured inference and animation scheduling. End-to-end motion latency also includes camera capture, gesture dwell, and rendering. The two-pose model runs synchronously on the browser main thread, and CPU contention can leave too few fresh frames for combat. The tracker releases camera inputs and pauses for sustained loss in that case. Use physical iPhone and Nex playtests to measure gesture precision, battery, thermals, and sustained responsiveness.
