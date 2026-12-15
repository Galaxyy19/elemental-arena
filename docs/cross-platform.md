# Cross-platform optimization, v0.5.2–v0.5.4

## Chrome findings

| Reproduction | Cause | Fix |
| --- | --- | --- |
| Boss phase-one reveal at 1366 × 768 with callbacks every 100 ms took 8,438 ms in Chromium. | The main loop kept at most 50 ms of a frame. The same discarded time slowed cooldowns, projectiles, companions, effects, and combat cinematics. | Single-player uses 60 Hz steps with at most 250 ms of catch-up. HUD updates once after the batch. The explicit single-step simulation entry point remains available. Visibility changes reset the frame clock. The same probe completed in 4,020 ms. The first Google Chrome 159 run measured 4,084 and 4,452 ms for the two reveals. A later run under concurrent test load measured 4,712 and 4,937 ms. |
| The attack pose could disappear on a slow frame, particularly for Lightning. | The pose depended on whether a live projectile existed when the renderer finally drew. | Record the cast at launch and give that pose its own short animation envelope. Damage and impact timing remain in combat rules. |
| A reveal switched zoom at the first and last moving sample. Rapid resize across aspect thresholds could snap the gameplay angle. | The camera treated the existence of a cinematic sample as a zoom switch and used fixed aspect buckets. | Rebuild gameplay framing each draw, blend in the cinematic position and zoom, and interpolate across aspect thresholds. An interrupted or ended sequence restores gameplay framing. |
| Saved Reduced Motion and the system setting gave different results across the opening, combat particles, and title overlays. | Presentation code read the system preference independently and some CSS overrode the in-game choice. | Apply the game setting consistently (v0.5.4 stops using the system preference as the initial value; see below). Steady boss reveals retain the form, atmosphere, and text. |
| On a short landscape laptop, the arena could push combat buttons below the fold. Classic 2D Versus could stretch when the surface aspect changed. | The responsive width budget did not account for the HUD and controls, and the Canvas fallback used `object-fit: fill` in landscape. | Budget the playfield width against viewport height, preserve the Classic 2D aspect, and respect safe-area margins. |

The first four rows concern the game camera and animation system. The physical webcam has its own startup, tracking, and interruption path. Previous WebKit runs reproduced a live capture stream with no video dimensions after a restart. Shared-camera teardown now replaces the detached video node between sessions. A five-second playback deadline also recovers from a stream that opens with no usable video. The device picker shows named cameras after permission when the browser exposes multiple inputs. It applies to single-player and shared-camera Versus and keeps device names and IDs on the machine.

## Performance comparison

Before is `4fdcfad`. After includes the fixed clock, camera rig, quality controller, and camera budgets. The same headless Chromium 156 instance used SwiftShader, fixed Low settings, DPR 1, 844 × 390, a 655 × 260 render buffer, and three enemies. Each row was one eight-second sample. Lite processed 640 × 480 local frames from MediaPipe’s public sample photo. The game did not receive camera input in this benchmark. CPU submission is the time inside the software WebGL render call. The 1% low is the inverse mean of the slowest 1% of frame intervals.

| Configuration | Average host FPS | 1% low | Host p95 | CPU submit | Lite inference p50 / p95 | Heap sample |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Low, no inference | 9.6 → 9.1 | 2.7 → 3.2 | 157.5 → 200.5 ms | 7.9 → 31.0 ms | — | 11.8 → 11.5 MiB |
| Low, Lite inference | 8.5 → 11.6 | 2.2 → 3.6 | 368.5 → 236.8 ms | 28.4 → 4.7 ms | 198.6 / 419.9 → 163.8 / 249.0 ms | 21.1 → 25.5 MiB |

Both builds reported 103 median draw calls, 45,973 median triangles, 26 geometries, and 4 textures. Lite returned poses in 34/34 and 41/41 frames. The quiet sample’s host frame time worsened, and the short samples vary enough that these data do not establish faster hardware rendering. The reproducible result is the corrected slow-frame timing. GPU time, shader warm-up cost, driver memory, battery, and thermal behavior need hardware measurements.

Repeat the profile with `CHROMIUM_EXECUTABLE=/usr/bin/chromium THREE_MODULE_PATH=/path/to/three.module.min.js python benchmark_motion.py --assets /path/to/mediapipe-cache --mode 3d --models none lite --seconds 8`. The benchmark accepts a longer sample with `--seconds`. Memory values are instantaneous Chromium JS heap estimates.

## Compatibility and layout results

| Browser | Automated coverage |
| --- | --- |
| Google Chrome 159 on Linux | All eleven CSS viewport sizes at DPR 2. Pinch-scale emulation at 125%, fullscreen, and 3D cinematic resizing, pause, live DPR changes, Ultra and Low, and steady Reduced Motion framing. |
| Chromium 156 on Linux | Full single-player, 3D, and Versus suites. Shared-camera and named-device lifecycle tests used generated video and poses. Software WebGL context loss and recovery passed. |
| Microsoft Edge 159 on Linux | All eleven Classic 2D layout sizes. A separate check initialized software WebGL 2 and entered Waves. |
| Playwright Firefox 153 on Linux | All eleven Classic 2D layout sizes. The application entered Waves through Classic 2D when WebGL 2 failed to initialize in this headless environment. |
| Playwright WebKit on Linux | All eleven layout sizes and the complete synthetic shared-camera suite. A separate check initialized WebGL 2 and entered Waves. |

Viewport checks passed at 320 × 568, 390 × 844, 844 × 390, 1024 × 768, 1280 × 720, 1366 × 768, 1440 × 900, 1920 × 1080, 2560 × 1440, 3440 × 1440, and 3840 × 2160. The checks cover navigation, boss builds, arena bounds, visible controls, and horizontal overflow. Chrome also resized a paused 3D reveal at each size and checked the canvas aspect, camera state, live DPR transition, and recovery. Zoom and display scaling were emulated. The viewport sizes represent CSS pixels, including the television size.

All 82 Node tests passed. The baseline also passed its 76 tests and existing browser suites. The first revised Chromium browser run exposed the exact-step API regression. The fix preserved that call and the original assertion passed in the complete rerun. Existing 3D tests rendered every element and special rank, all six blends, and all three companion attacks. They checked boss awakenings, paused recovery, drawing resource counts across replay, and renderer and WebGL context switching.

An accelerated Waves run covered 30 simulated minutes across 16 matches and 73 Spirit Shop visits. It reached wave 13 and peaked at three enemies, three projectiles, 126 particles, and nine damage labels. The collected Chromium JavaScript heap was 1.86 MiB before and 2.47 MiB after the accelerated run. Fixed-step tests also cover 30 simulated minutes at 10, 30, 60, 120, and 144 Hz. The shared-camera simulation suite exercises repeated match and tracking recovery. These checks exercise bounded gameplay objects and resource counts. They do not represent a 30-minute GPU or driver-memory soak.

Desktop Safari, physical iPhone Safari, Android and television hardware, real integrated or virtual cameras, hardware-accelerated frame rates, and the reported laptop remain untested. Software rendering stayed below the 30 FPS fallback target in the measured 3D scene. The Classic 2D fallback and stable foreground timing are available under these conditions.

## Captures

- [Phone portrait at 390 × 844](screenshots/platform/phone-portrait.jpg) and [phone landscape at 844 × 390](screenshots/platform/phone-landscape.jpg)
- [Laptop at 1366 × 768](screenshots/platform/laptop.jpg), [ultrawide at 3440 × 1440](screenshots/platform/ultrawide.jpg), and [television at 3840 × 2160](screenshots/platform/television.jpg)
- [3D Obsidian Ascendant reveal](screenshots/platform/boss-awakening.jpg) and [short Chrome recording of the camera resuming](screenshots/platform/awakening-resume.webm)

## Graphics setup

| Hardware and use | Start with | What to compare |
| --- | --- | --- |
| Older laptop, integrated GPU, shared or single webcam | Auto or Low | Try Classic 2D if framing or inference still misses the response you need. |
| Recent laptop or tablet | Auto or Medium | Compare the frame-time graph during boss reveals and while tracking. |
| Gaming PC with dedicated GPU | High | Try Ultra for high-DPI or television output if sustained frame times support it. |
| WebGL unavailable or unstable | Classic 2D | Try Three.js again after updating the browser or display driver. |

Auto targets a sustained frame budget with hysteresis. Tracking keeps essential character and boss animations while lowering render resolution and decorative detail. Ultra gives the highest pixel budget with the High effects tier. Boss information, telegraphs, and shields remain present at Low. The diagnostics overlay starts disabled and retains only a rolling frame-time buffer.

## Manual device checks

1. **Laptop.** Open Chrome at its normal zoom, then test a narrower window, browser zoom, and fullscreen. Select Auto and open Performance diagnostics. Check the renderer, current quality, frame graph, and canvas size. Play Waves through a cast, shield, special, and dodge. In Boss Battle, lower the boss to both transformation thresholds. Resize and pause during a reveal and check that the shot resumes from the same phase. Compare the default webcam with an external or virtual webcam using the device picker, then disconnect and reconnect it.
2. **iPhone.** Open the HTTPS site in Safari. Test portrait and landscape, front and rear cameras, touch and motion controls, and camera interruption by backgrounding the page. Check that calibrating and resuming require neutral poses. Try solo and shared-camera play with room for both players. Compare Auto, Low, and Classic 2D over several matches and check comfort, heat, and responsiveness.
3. **Gaming PC.** Compare High and Ultra at native resolution and on a high-refresh or high-DPI display. Play Waves, Boss Battle, and 3D Versus. Switch to Classic 2D and back mid-match. Exercise all special ranks, a blend, a companion, and both boss reveals with Reduced Motion enabled and disabled. Repeat under normal load and while streaming or recording.

## GitHub Pages and version checks

The public Pages HTML and JavaScript responses included `Cache-Control: max-age=600` and ETags. v0.5.2 versions the HTML’s entry script and styles and reports the entry-module version in Graphics and diagnostics. Nested modules still use normal Pages caching. If the site briefly shows mixed behavior after deployment, reload after the edge cache expires and compare the Graphics version. No build system, service worker, or backend is required.

## v0.5.4 — laptop and desktop screens

| Finding | Cause | Change |
| --- | --- | --- |
| On a Windows laptop, the intro, animated menu and arena stayed still until **Enable animations** was clicked. | With no saved choice, Reduced Motion defaulted to the operating system's `prefers-reduced-motion`. Windows reports *reduce* when **Animation effects** is off, and some battery-saver, remote-desktop and managed setups turn it off too. One stylesheet rule also followed the system setting directly. | Animations start on. Only the in-game **Reduced motion** checkbox turns them off, and that choice persists. The system preference now only shows a hint in Graphics. Quality, renderer and camera-shake changes never save a motion preference. |
| The game used under half of a 1366 × 768 laptop screen, and the action row fell below the fold. | `main` was capped at a width computed from `(100vh − 250px) × 1.92`. The canvas kept a 960 × 500 aspect ratio, so the HUD and controls (about 290 px tall) did not fit in the reserved 250 px. The main menu kept the same small box even though it hides the HUD. | On landscape screens at least 900 × 501 CSS px, the game screen is one viewport tall and the stage takes the flexible grid row (`desktop.css`). The 3D canvas fills the stage. The renderer already sizes its buffer from the canvas, and `camera-rig.js` reframes from the aspect, so nothing stretches. Classic 2D keeps 960 × 500 and centres. Fullscreen no longer caps width. On very large displays, text-sized interface elements grow with `zoom`. Phone and short-landscape layouts are unchanged. |

Arena share of the viewport in Chrome (3D, Low quality):

| Viewport | Menu before → after | Combat before → after |
| --- | --- | --- |
| 1280 × 720 | 45% → 87% | 45% → 58% |
| 1366 × 768 | 48% → 88% | 48% → 61% |
| 1440 × 900 | 59% → 89% | 59% → 66% |
| 1920 × 1080 | 53% → 91% | 53% → 70% |
| 2560 × 1440 | 62% → 92% | 62% → 73% |
| 3440 × 1440 | 46% → 92% | 46% → 73% |
| 3840 × 2160 | 62% → 93% | 62% → 79% |
| 390 × 844, 844 × 390 | unchanged | unchanged |

On ultrawide screens, the 3D camera keeps its vertical framing and shows more of the colosseum at the sides, so gameplay is never cropped. These measurements use software WebGL in headless Chrome. Physical laptops, high-DPI monitors and iPhone still need checking.

## v0.5.5 — compact desktop HUD and action dock

On laptop and desktop screens (landscape ≥ 900 × 501 CSS px), the play screen gives more room to the arena:

- **Meters:** each stat shows its label and value on one line with a 4 px bar beneath. The row is about 38 px tall instead of 68 px.
- **Status line:** the latest tip sits in the middle of the run line, between the enemy count and the defeated/upgrades count. It no longer takes its own row under the buttons.
- **Action dock:** the combat buttons are 44 px tall (the touch-target minimum) and sit over the arena's lower corners. Left and Right are bottom-left. Cast, Shield, Special and Blend are bottom-right. The hero and the middle lane stay clear. In Versus, each player's buttons take one corner. Result, pause and shop screens hide the dock so it never covers their buttons. Classic 2D puts the dock in the letterbox beside the field.

At 1366 × 768 the arena grows from 61% to 81% of the screen in Waves and Boss Battle, and from 69% to 79% in Versus. Phone layouts are unchanged.
