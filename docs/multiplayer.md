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

## v0.5.2 two-warrior 3D presentation

Versus now follows the player's renderer choice. In 3D (`src/three/duel.js`), the same match snapshot drives two warrior rigs keyed by player ID and element, so mirror matches get two distinct rigs. P1 fights from the near side with its back to the camera, and P2 faces it from across the arena, at the same depths as the Classic 2D duel. The renderer reads the snapshot and never mutates it.

- **Camera.** It sits higher than the single-player view, so P2 stays visible over P1's shoulders when both share a lane.
- **Team cues.** Each fighter has a team ring under its feet, a P1 or P2 tag overhead, and the latest callout (Dodge, Blocked, Perfect block, or damage taken).
- **Projectiles.** Each spell travels in an arc in its element's style: a flame orb with a fire trail, an ice shard with vapor, a tumbling stone, or a lightning bolt from the caster.
- **Lane warnings.** Every lane in a shot's mask gets a warning strip that brightens as the shot closes in.
- **Defense and state.** Guards raise a team-colored ward facing the opponent. Perfect blocks flash a ring. Burns and slows use the PvE status visuals, a halo marks full charge, and dodges leave afterimages.
- **Hits and results.** Hits throw sparks. A decided round raises the winner's arms, drops the loser, and makes the crowd roar.

Rendering has its own pacing path. Setup and pause draw only on change. Rounds cap at 30 FPS on Low or outside the fight phase. When the shared camera runs and Graphics is Auto, the renderer applies the same tracking priority as the single-player camera: low tier, yielding frames to pose inference, and stepping down resolution under contention. Classic 2D remains available and can be selected mid-match.

In software WebGL (headless Chromium with SwiftShader, not a device), a duel frame drew 88 calls, compared with 103 for Waves. Memory, thermals and frame time alongside two-pose inference on iPhone and Nex are unmeasured.

## v0.5.3 calibration fixes

Field report: two players could not calibrate, and Ready stayed locked, so the match never started.

- **Never camera-gated.** Ready and Resume always work. Camera actions stay off until both players are calibrated and neutral, and after a tracking fault until Recalibrate, so the safety rules are unchanged.
- **Per-side calibration.** Before calibration, a problem on one side (a body in the middle band, arms reaching across, two people on one side) restarts only that side. After calibration, any ambiguity still pauses the whole duel.
- **Jitter-tolerant calibration.** Shared-camera calibration compares samples with the running mean, not the first sample, and allows 30% of shoulder width of drift (single player keeps 20% and the first-sample anchor). In a seeded check with landmark noise of ±0.8% of the frame, the old rule calibrated within 3 s in 15 of 40 runs, and in 0 of 40 at ±1.1%. The new rule calibrated in 40 of 40 at both levels.
- **Guidance.** Each player's line says what to fix: not detected, step back until your hips are in view, move out of the middle, one person per side, take a step outward, keep both arms in view, lower both arms. A portrait camera frame asks to turn the device sideways.
- **Detection threshold.** The two-pose detector accepts detection, presence and tracking confidence of 0.4 instead of 0.55, because the second player usually stands further back. Gesture code still requires each landmark's own visibility.

**One player at a time.** A checkbox in the Shared camera panel (remembered on the device) lets each side calibrate, arm and control its fighter on its own, for testing or solo practice. An empty side never pauses the match and uses touch or keyboard. A side that loses its player, or gets crowded or ambiguous, releases only that player's camera actions until that player stands neutral again. Stale or slow frames release every camera action without pausing. The default stays strict for two-player matches: any loss or ambiguity pauses the duel and needs both players to recalibrate.

**Setup tips:** Put the device in landscape at about chest height, 2.5–3 m from the players. Stand side by side about an arm's length apart, each in your own half of the preview, with hips visible. Use even, front-facing light.

## Shared-camera review notes

- **Main-thread inference.** `detectForVideo` runs synchronously on the main thread, at about 100 ms per frame in the Cloud sample. It blocks rendering and input while it runs. The 3D duel now yields to it, but moving detection into a Web Worker (with a transferred `ImageBitmap`) would remove the stall. That change needs device validation.
- **"Capture age" is inference time.** `tracker.sample(..., received - now)` passes inference duration, not frame age, as `captureAge`. The behavior is conservative (slow inference pauses the duel), but the name suggests otherwise.
- **Brief tracking loss rearms only after both players return to neutral.** This matches the documented design. Expect a short dead time after a one-frame dropout in real lighting.

## Next milestones

1. **On-device motion tuning.** Measure actual response time and sustained inference on iPhone and Nex with two players. Compare short/long reach, similar silhouettes, side lighting, and partial occlusion. Tune dwell, spacing, and cadence from those sessions.
2. **Two-warrior 3D on hardware.** The presentation exists (v0.5.2). Measure memory and rendering costs alongside two-pose inference on iPhone and Nex before calling it supported, and consider moving inference to a worker.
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
