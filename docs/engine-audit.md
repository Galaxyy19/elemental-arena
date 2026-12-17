# Engine audit · v0.5.12

Review target [e8ad2d3](https://github.com/Galaxyy19/elemental-arena/commit/e8ad2d3), after #53. This is a maintenance branch. It keeps the current release identifier, play rules, presentation, artwork, settings and static Pages deployment.

## Integration review and priorities

| Priority | Finding | Decision |
| --- | --- | --- |
| High | A throwing single-player Lite graph survived Stop in the detector loader. Retrying could return the same failed instance. | Invalidate it on failure after pausing, stopping tracks and clearing inputs. Keep normal Lite reuse. A synthetic retry must load a second model, recalibrate and stay paused. |
| Medium | A throw during art creation escaped the Three renderer cleanup boundary. | Construct the art inside the guarded region. Check both disposal and context release with an injected construction failure. The manager still owns canvas replacement and Classic fallback. |
| Medium | The #50 Rift actors composed every rigid child matrix every frame. | Compose rigid local matrices once. Continue world propagation, posing and instance uploads. Keep pivots, the caster cape and the moving core live. Compare every cached matrix against full recomposition through all four tiers including defeat and reuse. |
| Medium | Versus wrote disabled and hidden attributes at camera frequency and readiness attributes at display frequency. | Synchronize controls on start, model readiness and teardown. Compare ready values before writing. A MutationObserver watches the calibration path. Keep tracking feedback and announcements live. |
| Low | At capacity the Waves spawn retry built a mapped array, Set and filtered array up to 60 times per second. | Return early when all three lanes are occupied. Keep the type RNG draw before the guard. With room, check at most three enemies in lane order. |
| Low | Software WebGL is hard to identify on a slow machine. | Only when diagnostics are open, check explicit software rasterizer names once per canvas. Cache just the boolean in a WeakMap. Closing the panel dismisses the advice. Missing, masked or restricted identification produces no warning. The reported desktop acceleration issue was resolved by browser configuration. |

### Systems deliberately retained

- **#47 and #48**. See [lighting](lighting.md) and the [previous audit](lighting-review.md). The fixed spell pool, shared uniforms, cached reflection variants, three environment targets, glow limits, contact shadows and warm-up restoration already address common overhead. Boss phase transitions need their environment swaps. Skipping them, changing rim math, discarding transparent layers, changing draw order or merging independently animated pieces could change pixels. No new shader, light budget, geometry simplification or shadow changes.
- **#49**. The HUD already coalesces updates after catch-up and checks many text/style changes. The opening boss card intentionally precedes the health bar by 1.2 simulation seconds. Preserve its accessible progress element and live cues. Retain touch hit areas, keyboard focus and the saved Reduced motion option. Automated geometry checks cannot establish screen reader quality, TV legibility or full WCAG contrast on moving backgrounds. Test these before any visible redesign.
- **#50 through #53**. The pillars revision gave way to the title slam and shorter 7.7 s opening. The local arena plate and backdrop are small WebPs (roughly 68 and 84 KiB), with a local display font. The opening gates initial WebGL setup, ends via animation or fallback, and replay suspends the gameplay frame path. No evidence to justify re-encoding images or changing the composited reveal, shockwave or SVG timing. Avoid preloading the camera model or starting WebGL behind the opening.
- **Rendering**. Existing material/geometry instance batches upload only live prefixes. Enemy spare lists cap at five per type. Static local matrices are safe even under rotating joints. Reducing triangle counts, changing fragment lookups, or culling by actor origin risks silhouette, glow or reflection changes. Auto uses 1.5 s windows, separate promotion/demotion thresholds, resolution scaling and Low while tracking. Manual Low/Medium/High/Ultra retain 1/2/3/4 spell slots and their existing DPR and pixel caps. Ultra remains manual.
- **Simulation and tracking**. Keep 60 Hz simulation, 250 ms catch-up bound, visibility resets and same-tick Versus resolution. Boss gates, target snapshots, companion and blend timers, shop costs, scores and effects stay unchanged. MediaPipe Tasks Vision 0.10.21 CPU runs locally on fresh frames. Do not change confidence thresholds, neutral rearming, side assignment, bounded histories or opt-in video-only capture. Worker transfer, timestamp skew and stale inference can hurt responsiveness. Prototype with a one-frame mailbox, discard late session IDs and benchmark capture-to-action latency on iOS before adopting workers.
- **Loading**. Three r170 is deferred and camera downloads are opt-in. Entry version tags and release label help diagnose deployment skew but do not fingerprint every transitive ES module. Publish the complete tree together and verify a cached reload against a fresh tab. Do not independently version imports of a stateful module, which can create two game instances. No runtime dependency, backend, recording or telemetry added.

## Measurements

Two-CPU cloud container, Linux Chromium 156.0.8078.79, software ANGLE SwiftShader. Compare the same pinned Three module locally in both trees. No physical GPU timer, VRAM, battery or thermal data. Frame costs include a one-pixel synchronous readback using the seeded clock in `test_lighting.py`. They measure throughput under forced synchronization. The game's synthetic 30 Hz clock is independent of wall time.

One sequential pass per build, Low, 640 × 360 CSS, DPR 1, 494 × 237 buffer, camera off, three warm-up and 16 measured frames per scene. Fire + the seeded three-enemy fixture in `test_lighting_visuals.py`, then wave 22 with Moonjelly and Magma, then a Guardian with rank-three special and a later wind-up. Counters are end samples, equal on both builds.

| Scene | FPS before → after | Median ms | Calls | Triangles | Geometries | JS heap MiB |
| --- | --- | --- | --- | --- | --- | --- |
| Normal | 9.49 → 8.25 | 95.85 → 101.8 | 141 | 47,001 | 30 | 14.69 → 14.93 |
| Wave 22 | 9.35 → 7.62 | 102.95 → 110.25 | 159 | 63,839 | 34 | 14.45 → 14.72 |
| Guardian | 8.92 → 8.53 | 94.35 → 107.85 | 162 | 60,999 | 36 | 21.57 → 21.85 |
| Wind-up | 11.85 → 9.16 | 84.0 → 104.3 | 127 | 44,393 | 36 | 17.65 → 17.62 |

Each scene retained 8 textures and 31 programs. Combined 64 frames per version gave 9.79 → 8.35 FPS, median 95.25 → 107.2 ms, p95 174.9 → 172.3 ms, p99 298 → 355.9 ms, 1% low 3.36 → 2.81 FPS (one worst frame at this sample size). Single localhost DOMContentLoaded 529 → 640 ms excludes intro and WebGL warm-up. These short runs showed lower throughput on the branch. They do not establish a reliable change in player FPS or startup speed.

**CPU isolation.** Node 24, real Three r170, one Caster, Charger, Heavy and Guardian, pose and batch only. Local compositions 285 → 49 per iteration. The active instance matrix byte stream had identical SHA-256 across 500 poses at tiers 0/1/2/3/0. Alternating ABBA, one warm-up block then ten 1,000-iteration samples per version, median process CPU time 47.45 → 42.64 ms at tier 0 and 43.27 → 40.22 ms at tier 3. Ranges overlap. The robust result is 236 fewer compositions in this fixture, just a few microseconds of median savings per four actors.

**Single pose.** `benchmark_motion.py --mode 3d --models lite --effects --seconds 5` with local pinned assets, public still fixture, 844 × 390 DPR 1, 655 × 260 buffer. Real inference detected a pose in 28/28 → 17/17 samples. Median/p95 147.7/308.7 → 292.1/531.8 ms, host 10.7 → 5.3 FPS. This is a concerning slower sample under CPU contention. The harness calls the detector directly, bypassing the changed retry path. It cannot attribute the slowdown to that path or measure gesture accuracy. Physical camera validation remains necessary.

## Reference frames

[Paired captures](screenshots/engine-comparison.webp) show main on the left and the branch on the right within each pair. Compare original decoded RGB before assembling thumbnails. All 35 seeded captures matched exactly, covering menu, selection, four casts, 12 special ranks, six blends, three companions, five quality choices and three boss views. Four additional Low gameplay screenshots including HUD matched. Reproduce using `python test_lighting_visuals.py /path/to/checkout /tmp/frames` separately for each tree with the same browser and THREE_MODULE_PATH.

### Opening capture procedure

The first immediate screenshots differed during the arena reveal at 3,800 and 4,960 ms. To control asset readiness, wait for `opening-colosseum.webp` to decode and `document.fonts.ready`, pause the Web Animations timelines, seek to the same timestamp and allow 120 ms for paint. On recapture 2,100, 3,800, 4,960 and 6,100 ms were pixel-identical. No runtime intro, CSS or asset changes were needed. This checks sampled frames, not video of every transition.

## Verification scope

The package defines nine test commands including Node. The separate `bench:lighting` script is a benchmark. For matched comparisons use the deterministic lighting harness described above. On this host, running full-resolution SwiftShader suites alongside camera timing tests was a poor predictor of isolated behavior. Retain the following failures in the release record.

- `npm test` passed 18 files. Node 24 with `--test-isolation=none` reported 112 individual passing tests.
- `test:3d` passed WebGL/load/backdrop fallbacks, crowd pacing and enemy-health layouts at four phone sizes before the 115 s bound.
- `test:rift` passed 236 rigid-transform checks per sampled pose set, intro timing, skip, replay, sound, reduced motion and title layouts through 4K. The full 3D roster loop exceeded the bound.
- `test:lighting` passed partial initialization, warm-up rollback, instance uploads and immediate disposal. The longer combat loop exceeded the bound.
- `test:versus` completed the keyboard match, remapping, focus pause, rematch and return to Waves. The 115 s process limit expired before mobile/3D completion.
- `test:hud` failed the cinematic HUD visibility assertion on **both** e8ad2d3 and the branch. Preserve the assertion. Verify computed transition state on accelerated Chrome with the same stepped clock before changing CSS.
- Chromium synthetic `test:dual-motion` passed, including independent calibration, camera failure/teardown, overlap, neutral recovery and session-control mutation checks. Two loaded WebKit runs stopped at different points, once waiting for stream retry after cancellation and once awaiting the frozen-camera pause. Main passed its WebKit run. The branch again failed on retry in isolation. Reusing the single-player cloned-track fixture as a separate experiment also timed out before the second detector request. Keep the original assertions and check stream playback, camera retry and frozen-feed safety on Safari before shipping.
- Separate Classic smoke checks passed on Linux Chrome 159.0.8154.58, Edge 159.0.4402.55, Playwright Firefox 153 and WebKit 26.5. Open, skip, start Waves, dispatch Space and Escape and check page width at 390 × 844, 844 × 390 and 1366 × 768. These do not validate 3D, real camera permissions, native Safari or physical devices on those browsers.
- `test:browser` passed the detector retry and pause check, training, fallback and camera lifecycle on a run that reached the coach. On unchanged main the coach fixture changed poses immediately after calibration before the 130 ms neutral rearm. The targeted coach scenario passed after waiting for observed neutral samples without changing any gesture assertion. Full reruns later timed out waiting for `game.block`. The isolated play scenario with instrumented shield polling passed in both trees. The full command remains unverified beyond that point.
- `test:platform` reached the boss HUD check after the 11 menu and shop sizes at DPR 2. The bar was still hidden at the assertion. The test leaves the viewport at 3840 × 2160 and waits on a wall-clock deadline while the card duration uses simulation time. The isolated layout-only rerun passed on both trees at all 11 sizes, including DPR 2, shop, boss HUD, live resize, diagnostics, zoom and supported fullscreen. The cause under load is unconfirmed. The remaining 3D and clock portions of that suite are outstanding. No HUD behavior was changed.

### Isolated cross-check and resource bounds

After other suites exited, repeat the three-enemy wave 22 scene in two pages in one Chromium process. Use five warm-up frames each and six 12-frame batches per build in ABBA order repeated three times. Bring the sampled page forward each time. Calls and triangles matched at each corresponding endpoint (159–164 calls, 55,235–63,931 triangles).

| Metric, 72 synchronized frames each | Main | Branch |
| --- | ---: | ---: |
| Mean throughput, FPS | 10.10 | 10.42 |
| Median, ms | 97.60 | 93.65 |
| p95, ms | 137.4 | 140.7 |
| p99, ms | 196.0 | 266.4 |
| 1% low, FPS | 5.10 | 3.75 |

The median moved in the opposite direction from the sequential test. The branch still had a worse worst frame. Sample counts are insufficient to infer a tail regression or claim a general speedup. Test with hardware acceleration before shipping.

- Start 16 more runs per build cycling the four elements and pump two frames per run. At every fourth run both builds had 35 geometries, 8 textures and 41 cumulative program creations (distinct from 31 active programs). Main heap samples 13.13, 12.52, 12.83, 13.19 MiB. Branch 12.27, 12.49, 12.95, 12.43 MiB. No progressive increase observed. This checks repeated initialization, not long-duration GPU memory.
- Run `test_platform.stress_combat` independently against both builds. Each 1,800 simulated seconds of Classic gameplay produced 16 matches, 73 shop visits, highest wave 13, peaks of 3 enemies, 3 shots, 126 effects and 9 text events. Collected JS heap before/after 1.95/2.58 MiB main and 1.94/2.47 MiB branch. Matching seeded outcomes support the full-lane guard. This accelerated simulation does not measure 30 minutes of actual camera capture or rendering.

- Supplemental Chromium WebGL lifecycle at 640 × 360 passed. Open and close the software-renderer advice, switch Medium/High/Ultra/Auto/Low twice, switch to Classic and back twice, then invoke WEBGL_lose_context, confirm Classic fallback and restore 3D during combat. Every quality budget matched with 41 cumulative shader creations. The two rebuilds and loss recovery had 8/8/8 textures, 30/30/28 geometries and 31/31/31 active programs with visible spell-light activity. An initial four-frame budget read caught the old diagnostics sample. Allow 18 steps at 30 Hz to cross the existing 500 ms reporting interval before comparing.

### Two-pose workload

Classic 2D Versus, 844 × 390 DPR 1, Chromium 156, real MediaPipe Lite CPU with two poses, mirrored copies of the public sample on a 640 × 480 canvas, five warm-up detections then eight seconds with the inference pacer. Both poses detected 71/71 → 62/62 times. Inference 8.8 → 7.7 Hz, median 94.9 → 109.4 ms, p95 123.1 → 144.6 ms. Host rAF 19.6 → 16.4 Hz, p95 interval 116.7 → 133.4 ms. This direct detector workload runs beside a duel. It does not send the fixture through the calibration UI or prove two-person identity stability. The slower result merits a longer hardware comparison. No change to model, delegate, frame scheduling or motion thresholds was made on the basis of these runs.

## Portability and physical sign-off

This review establishes no Nex compatibility. The SDK, tracking coordinate convention, timing, memory and packaging requirements are unknown. Versus already has stable player IDs and separate rules. The frame clock, gesture classification, lesson plan, dual assignment, wave timing and elemental configuration make good portable test fixtures. Move Waves and Boss side effects out of `game.js` incrementally when touching those paths. Its import currently binds DOM controls, audio, storage and HUD. Keep a small boundary for input actions, ticks, snapshots and presentation events. Use recorded **synthetic** actions and expected outcomes as a reference when translating to another runtime.

A future SDK adapter must convert camera orientation, monotonic timestamps, confidence, missing poses and stable player identity before recognition. Keep per-player calibration, frame freshness, overlap rejection and neutral rearm independent of the tracker. The current capture/playback adapters depend on browser media APIs, MediaPipe, JS and WASM. A native renderer could reuse the timing, colors and rig recipes, but Three.js material hooks, procedural meshes, Canvas textures, CSS, Web Audio and DOM HUD are engine-specific. Review font and asset licenses before redistribution. Confirm the target hardware and SDK first.

1. Serve both worktrees over localhost or HTTPS, confirm the runtime release, leave the same quality, DPR, viewport and motion settings selected, and alternate runs. Start on Auto. Try Low or Classic on integrated/thermal-limited hardware, Medium on laptops and High then Ultra on a dedicated GPU. On the RTX 5070 Ti PC verify browser acceleration first. Capture several equal warm runs with diagnostics open on both builds.
2. On an iPhone and tablet rotate during the intro, shop, boss bar and both reveals. Check notch clearance, button reach, keyboard focus, zoom, fullscreen where supported, Reduced motion and VoiceOver. Repeat on a TV at viewing distance. Skip and replay the opening with sound on and off.
3. With clear floor space, opt in to a front camera and test ordinary relaxed poses. Deny permission, stop and retry, obscure the camera, background the browser and disconnect an external laptop camera. Confirm safe pauses, no surprise cast, explicit resume and neutral rearm. In Versus calibrate independently, overlap and separate, then switch to touch and keyboard. Never collect or export video or landmarks.
4. Sustain late Waves, blends, companions and repeated boss transformations for 20–30 real minutes. Switch profiles and 2D/3D, resize and simulate context loss. Compare settled resource counters after returning to identical scenes and check thermals, inference cadence and input delay. Use a real hardware GPU trace before considering changes to overdraw, reflection resolution or effect density that might affect appearance.
