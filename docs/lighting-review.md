# Independent lighting implementation review

Baseline is merged main `4a75831`. [PR #47](https://github.com/Galaxyy19/elemental-arena/pull/47) introduced the lighting in `d9e5487` and integrated the camera coach in `3737038`. The review covered the renderer and shader changes, art and tone updates, quality settings and diagnostics, the versioned entry points, and the screenshots, tests, and benchmark notes in the original PR.

## Findings

| Area | Findings and changes |
| --- | --- |
| Shader warm-up | Three r170's `compileAsync()` calls `compile()` immediately, then polls material readiness. Immediate disposal with parallel-compile capability disabled reproduced an uncaught `isReady` error on the baseline. Both variants still queue at load. There is no polling timer and the initial reflection state is restored if variant warm-up fails. |
| Resource ownership | A failed second PMREM bake left temporary objects and a completed target undisposed. A failed glow texture upload left the texture and all three targets undisposed. Fault injection now verifies cleanup, including removal of the glow batch and idempotent disposal. |
| Late materials | A material patched between atmospheric or quality changes had default rim and reflection gains until another global change. New materials now receive the active gains as soon as they are registered. The existing armor, floor and effects are already registered at startup. |
| Request pool | An unused key retained references to shots, presentation events and entire runs in inactive slots. Requests now contain numeric data only and reuse the same storage. Ranking and insertion order are preserved. |
| Frame work | Lighting reads the view matrix already computed by the camera rig. The scenery and lights share one sample of the special atmosphere. The renderer formats light colors only when it publishes diagnostics. Glow cards stop gathering when their quota is reached and upload only the live prefix of both instance buffers. |

The original four-slot shader, shared uniforms, material-specific cache keys, prefiltered environments, stable ranking, and single instanced glow draw were appropriate. The shader equations, budgets, color and intensity constants, placement, material finishes, layouts and gameplay data were retained. The two compiled material variants are needed because Low omits environment sampling. Swapping arenas or boss-phase environments reuses maps in the current context. Returning from Classic 2D creates a new context and its own resources.

The card arrays reserve 3,648 bytes in total for 48 matrix and color instances. On subsequent uploads, ten active cards now update 760 bytes, sixteen update 1,216 bytes, and forty update 3,040 bytes. These figures describe buffer traffic, measured separately from frame-time variation. The initial GPU allocation is still sized for the pool.

## Independent validation

The checkout ran Chromium 156.0.8078.79 with SwiftShader and DPR 1. This runner uses software rendering and gave highly variable timings under load. Results from an actual laptop GPU, iPhone Safari, Nex, or a physical webcam were unavailable.

### Frame time and resource counts

The short matched sample used Low at 568 × 320 CSS pixels and a 437 × 205 drawing buffer. Each build used the same seeded three-enemy scene, level-three spell and virtual frame step, with four warm-up draws and twelve measured draws. The larger Low/High A/B run hit its time limit before producing paired samples.

| Build | Mean / median throughput (frames/s) | Median / p95 / p99 (ms) | Frame-time standard deviation (ms) | JS heap at sample end |
| --- | --- | --- | --- | --- |
| Merged lighting | 0.60 / 0.58 | 1,719 / 2,722 / 2,722 | 660 | 9.37 MiB |
| Reviewed lighting | 0.80 / 0.74 | 1,343 / 2,156 / 2,156 | 587 | 10.78 MiB |

The two samples used the same 145 draw calls, 52,251 triangles, 30 geometries, eight textures, and 41 shader programs. The sample size makes p95 and p99 the same bucket. CPU contention, the small sample, and the single end-of-run heap reading prevent conclusions about FPS, tail latency, or steady-state heap growth.

Real pinned MediaPipe Lite inference ran against the same local one-person image fixture alongside 3D rendering at 844 × 390. The baseline completed one inference at 7,377 ms. The review completed four with a 1,280 ms median and a 2,740 ms p95. The counts and timing spread are too small and variable for a latency comparison. The two-pose 3D run timed out during the Versus setup. The separate synthetic shared-camera Chromium suite completed on both builds. Pose fixtures were processed locally.

### Visual comparison

The four warriors' cast frames and all twelve special evolution frames were captured at 1366 × 768. Fewer than 0.57% of pixels changed per capture and the maximum difference in any RGB channel was 11 out of 255. The captures showed small animation-phase offsets and no visible change in the lighting or material finish. The animated main menu and character selection frames differed in a few animation details. Their UI, CSS and menu animation code were identical in both builds.

All five graphics settings and the second Colossus phase reveal were pixel-identical at 1280 × 720. All six blends at 844 × 390 and all three companion attacks at 390 × 844 were also pixel-identical once the camera canvas resized after layout.

[Warrior ultimate comparisons](screenshots/lighting-review-waves.webp) · [Arena and effect comparisons](screenshots/lighting-review-arena.webp)

### Test status

| Suite | Merged lighting | Reviewed lighting |
| --- | --- | --- |
| Node | 102 passed | 103 passed |
| Browser | Camera coach failed to count a synthetic repetition after earlier checks passed | Same assertion failed |
| 3D | WebGL failure paths, crowd pacing and enemy health labels passed. Full run exceeded its time limit. | The same checks passed. Full run exceeded its time limit. |
| Versus | Keyboard match passed. Full suite reached its time limit. | Full suite reached its time limit. |
| Dual motion, Chromium | Passed | Passed |
| Dual motion, Playwright WebKit | Synthetic match passed, then a simulated restart was unable to calibrate | Two-sided cast damage assertion failed during the simulated match |
| Lighting | Full run reached its time limit | Both new focused WebGL regressions passed. The full suite hit a page navigation timeout. |

No existing assertion was weakened. The browser suite's camera-coach failure reproduced on the unchanged commit. WebKit had shared-camera failures on both builds at different points, so the review cannot establish WebKit parity. Extended gameplay and GPU resource growth were only partially validated. The warm-up, failure cleanup and one-frame resource counts are reproducible.

## Reproducing the checks

- Run `npm test` for the Node suite. Use `node --test --test-isolation=none` to show the individual test count on Node 24.
- Run `python test_lighting.py --resources` for the fault-injection and real WebGL immediate-disposal checks. Run `npm run test:lighting` for the broader integration suite.
- Run `python test_lighting_visuals.py /path/to/checkout /tmp/lighting-frames` from this branch for seeded captures of either build. `--group waves|blends|spirits|boss` limits the capture. Set `CHROMIUM_EXECUTABLE` and `THREE_MODULE_PATH` to the same browser and the project's pinned Three.js r170 module for both builds. The capture clock stays fixed during startup. The WebGL buffer is preserved for PNG readback.
- Run `python test_lighting.py --ab /path/to/baseline low,high 2` for the longer matched timing run. Use an otherwise idle runner. Its hand-stepped timing includes simulation, render submission, and pixel readback.

## Future experiments

Profile native GPU fragment work and actual camera-to-action latency before changing shader tiers or reflection resolution. Reflections on the arena floor or the Colossus, shadow maps, and full-screen bloom would change the approved picture and should get separate art review if revisited. A dedicated browser performance runner would also make tail latency and long-session heap comparisons more reliable.
