# Motion reliability review

Base [0e01ae1](https://github.com/Galaxyy19/elemental-arena/commit/0e01ae1) includes PR #54. The changes leave spell costs, damage, cooldowns, model selection, graphics profiles, animation clocks, keyboard, touch and saved preferences alone.

## Findings

| Risk | Cause | Correction and limit |
| --- | --- | --- |
| Unintended attack | During an uneven two-arm lift, one wrist satisfied Cast while the second hand was already near shoulder height. Only Versus had a conflict check. | Share the two-arm guard. Both wrists high with only one straight arm are ambiguous. Keep the free arm down to cast. An extended lead arm with the other still at rest can legitimately cast before a special. |
| Intermittent casts | Entry and exit both required reach above 0.53 shoulder widths. A small fluctuation reset the dwell for a held cast. | Keep entry and Special at 0.53. An established cast can stay active above 0.48, scaled by the same sensitivity. A different gesture, invalid arm or reset cancels the allowance. Do not smooth away the leading edge. |
| False calibration | Crossed wrists below the shoulder line could pass the rest check. Vertical movement and torso size were not checked. A sparse feed could show 100% before eight samples. | Require a neutral arm classification. Reject vertical hip or torso changes beyond the relative tolerance. Average hip height and torso length for identity continuity. Keep the 1.5 s, eight-sample minimum. Cap pending progress at 99%. |
| Stale input | A late synchronous inference could reach the controller before the watchdog ran. Muted tracks and changed aspect ratios could leave obsolete body anchors active. | Ignore muted video, pause on single-camera mute and recalibrate when the camera aspect changes by over 0.08. A calibrated single-player result taking 220 ms or longer cannot dispatch. Expire a 1.2 s loss even if the next result arrives before the watchdog. Keep the slower pre-calibration window. |
| Playback timeout | The headless WebKit retry test sometimes stalled before a second detector request. The old startup path waited on one play promise for five seconds. | If still at HAVE_NOTHING after two seconds, rebind the **same** live stream once, only while still owned by this element. Keep the original deadline. Metadata already in flight, replaced streams and rejected permissions do not initiate a second bind. No second permission request. This is a bounded recovery path, not a diagnosis of Safari hardware. |
| PvP shield returning | After a deliberate release, a subsequent unclear frame could reuse the old grace timestamp. | Clear grace on an explicit different pose. Still tolerate up to 300 ms of unclear frames during a continuous shield. |
| Cross-player ambiguity | A hidden wrist exempted the visible elbow on that arm from reach-zone checks. | Test all visible arm joints, even in the one-arm shield exception. Keep calibrated home slots, identity continuity, pair disarming and fault recovery. There is no biometric identity. Two similar people swapping while entirely off camera are inherently ambiguous. Return to original sides and recalibrate. |
| Practice safety | One calibrated side could use the 800 ms calibration gap while fighting. Pause retained an armed flag. | Apply the 250 ms combat gap with one active practice player. Cancel unfinished calibration on stale frames. Re-earn neutral across pause. A vacant practice slot still does not pause the match. |
| Timing and overhead | Floating-point subtraction at 30/60 Hz can put a 100 ms cast fractionally below the threshold. Idle Versus players ran all arm checks twice. | Allow a one-nanosecond comparison tolerance for the 100 ms gate. Evaluate only lean after arm classification returns neutral. Use a direct joint loop instead of temporary arrays. |

## Developer tools

Open the locally served game with **?motionDebug=1**. Expand **Motion diagnostics** below the header. Collapse or switch sides to reach covered controls. Open Motion or Shared camera separately and grant permission only when ready. Without this exact flag the module is never imported. There is no authentication boundary on static Pages.

- Toggle Skeleton, Confidence, Trails, Zones, Timing and Actions independently. Solid lines show calibrated lane bounds or the two home zones. Dashed markers are approximate basic reach and height thresholds. Joint numbers on the skeleton are confidence percentages. The visualization alone cannot establish a gesture. Extension, confidence, conflict checks, dwell and rearming still apply.
- Camera FPS counts observed video frame keys. Inference FPS counts processed results. Host rAF and the 3D renderer's sampled draw rate can differ. Process time runs from inference start through local handling, excluding camera exposure, pre-callback delay, compositor and display. The all-input spell count uses presentation events and duel cast counters and can miss events between renders. Losses count transitions into unavailable tracking. The side status distinguishes calibration, neutral gating and held gestures.
- No real replay, export, storage or network sink. Wrist trails use up to 12 points per wrist, clear on closing the panel, and reset on stop. Camera permission stays opt-in. The ordinary privacy, training and tracking-loss controls remain authoritative.

Run `node replay-motion.js` for synthetic cases. Run `node replay-motion.js transition 30 step` to advance by Enter or `node replay-motion.js jitter 24 0.5` for half speed. The final argument changes display pacing only. Valid rates are 15, 24, 30 and 60. The CLI compares expected versus actual actions and lane order and returns nonzero on mismatch. It runs the real feature, classification, dwell and lane primitives with a known neutral reference, not MediaPipe or a match. For A/B copy only the replay script and fixture into an isolated base checkout with the same directory structure. The tests in `tests/dual-tracking.test.js` also run the real duel and include twelve seeded six-minute simulations.

## Synthetic comparison

Use `tests/fixtures/motion-replay.js` with the seeds and parameters in `tests/motion-replay.test.js`. At each rate, 100 runs per case alternate mirroring, leading arm, scale 0.65–1.37 and small coordinate noise. Failures count entire sequences. The near-threshold fixture deliberately alternates 0.515 and 0.545 after a strong cast. The transition fixture holds a partly lifted second arm for 180 ms. These are adversarial examples, not estimates of real-player error rates.

| Test across four rates | Main | Branch |
| --- | ---: | ---: |
| Basic cast during special transition | 400/400 | 0/400 |
| Interrupted edge holds | 400/400 | 0/400 |
| Missed unambiguous basic casts | 0/400 | 0/400 |
| Mean recognition delay at 15/24/30/60 Hz, ms | 66.7 / 41.7 / 33.3 / 33.3 | 66.7 / 41.7 / 33.3 / 33.3 |
| Shield accepted for calibration | Yes | No |
| Shield reappears after release + one unclear frame | Yes | No |

These intervals begin with the first observed pose. A camera callback, detector runtime and display add latency. The 60 Hz fixture exercises the pure recognizer. Actual 640 × 480 ideal camera requests cap at 30 Hz single and 24 ideal / 30 maximum shared, subject to browser negotiation and a 26 ms minimum inference interval. After inference the pacer reserves 7 ms for other work. There is no queued frame backlog.

A trial One Euro filter on each normalized image coordinate (1.4 Hz minimum cutoff, beta 0.5, derivative cutoff 1 Hz) pushed mean first-cast times to 133.3 / 125 / 100 / 105.2 ms. In these specific transitions, the filtered second wrist lagged the leading arm and all 400 leaked a basic cast. This tuning was rejected. The Training Room retains its configurable smoothing, time-based velocity, acceleration, world-depth constraints, per-arm range learning and movement machines. No experimental gesture was enabled in combat.

## Processing and stability measurements

Matched single runs used headless Linux Chromium 156.0.8078.79, two cloud CPUs, SwiftShader, 844 × 390 CSS pixels at DPR 1, 640 × 480 canvas input, CPU MediaPipe Tasks Vision 0.10.21 Lite and five warm-up detections. Both use the production pacer and real inference on a public [pose image](https://storage.googleapis.com/mediapipe-assets/pose.jpg). The two-person test draws two independently translated crops. Neither benchmark sends detections into combat. They measure scheduling pressure, not recognition, camera capture or response to actual players.

| Main → branch | One pose, Low 3D, 6 s | Two poses, Classic Versus, 8 s |
| --- | ---: | ---: |
| Samples with required number of poses | 29/29 → 26/26 | 66/66 → 68/68 |
| Inferences/s | 4.8 → 4.3 | 8.2 → 8.5 |
| Inference p50, ms | 175.9 → 193.3 | 103.6 → 98.8 |
| Inference p95, ms | 272.8 → 346.2 | 141.0 → 132.9 |
| Main-loop FPS | 9.4 → 7.7 | 17.3 → 18.0 |
| Main-loop interval p95, ms | 278.3 → 335.1 | 133.3 → 116.7 |

Reproduce with `python benchmark_motion.py --assets CACHE --mode 3d --models lite --effects --seconds 6` and `python benchmark_dual_motion.py --assets CACHE`. For the latter copy the harness to the base checkout. Use the cache layout from `benchmark_motion.py --help` and the same browser and Three.js file in both runs. The effects scenario has three casters, overlapping impacts, status effects and repeated highest-tier specials. Both 3D runs used 655 × 260, 115 median draw calls, 32 geometries and eight textures. The 1% low was 3.2 → 2.7 FPS and the JS heap snapshot 25.0 → 24.1 MiB.

**No rendering or inference speedup established.** The 3D run was slower and exceeded the live safety budget at the tail. The shared-camera run was slightly faster. These short runs bypass the changed gesture code and are sensitive to host scheduling. Slow software WebGL may disarm input frequently. The measurements cannot show how often real players will experience stalls. Neither GPU utilization nor physical camera latency was measured. No model, resolution or graphics downgrade was made.

- Node 24 paired tracker microbenchmark with prebuilt idle, cast, shield, lean and special poses, 20,000 samples per batch, interleaved ABBA order, two warm-up cycles and ten measured batches per revision. Median process CPU time per pair was 1.647 → 1.646 µs with overlapping ranges under browser load. Treat this as neutral.
- A separate reorder test alternated the casting side 6,000 times after 1,000 warm-up cycles. Seed 35 shuffled the two poses every frame, with eight idle frames and ten cast frames at 33.33 ms each. Both versions had zero misrouted casts and zero missed sequences. Node heap after forced GC at each 1,000 cycles ranged from 4,214–4,246 KiB on main and 4,196–4,266 KiB here. These are short synthetic heap samples, not a long-term camera leak test. Model accuracy through real occlusion remains unknown.

## Regression record

All nine package test commands were invoked. The automated camera scenarios use generated frames and landmarks. Linux Playwright WebKit is a browser engine check, not an iPhone test. No hardware camera, iPhone, accelerated GPU, or Nex device was available.

| Check | Result |
| --- | --- |
| `npm test` and Node with `--test-isolation=none` | 133 individual tests passed. The replay CLI matched expected events and lane order in all 44 scenario/rate combinations. |
| `npm run test:browser` | One complete Chromium pass. Under concurrent load a repeat timed out confirming play. The isolated repeat passed the motion checks and stopped at the companion shop button height. That assertion passed separately on both revisions. The rest of the suite passed separately on the branch. Covers Waves, coach, camera lifecycle and failures, stalls, switching, training, touch, upgrades, boss and audio. |
| `npm run test:dual-motion` | Passed Chromium and isolated Playwright WebKit. Earlier WebKit runs timed out on retry after a model failure or safely paused after a frame gap under load. One isolated pass does not establish a hardware fix. |
| `python test_motion_debug.py` | Passed in Chromium. Covers opt-in module loading, toggles, delayed inference with a held pose, mute, camera rotation, teardown and both player slots. |
| `npm run test:versus` | Keyboard match and mobile 3D/touch scenarios passed. The 105 s bound expired. Final camera isolation scenario passed independently. |
| `npm run test:3d` | Fallback and layout checks passed. Replay geometry count reached 37 against a limit of 36 on both branch and unchanged base. The separate `ARENA_MOTION_ONLY=1` run passed calibration, stepping, casting, shielding, recovery and companion selection and upgrade. |
| `npm run test:hud` | Boss cinematic HUD visibility assertion failed. This is also recorded in the [baseline audit](engine-audit.md). |
| `npm run test:platform` | 11 viewports, high DPI, resizing, shop, fullscreen, desktop fill, 10 Hz cinematics and tab pause passed before the 85 s bound. The standalone accelerated 30-minute simulation passed with 16 matches, 73 shop visits, a peak of 126 effects and collected heap of 1.94 → 2.54 MiB. It does not exercise physical inference. |
| `npm run test:lighting` | Initialization, rollback, uploads and disposal checks passed before the 85 s bound. A separate tracking-priority check failed the active combat light assertion on both the branch and unchanged main. On the branch the special fired, but its 16-frame synchronous batch ended paused with a seven-second gap since detection. Yielding between pairs of frames in a diagnostic probe still encountered a safety pause on the first pair. Do not relax the camera watchdog. Verify this on accelerated hardware. |
| `npm run test:rift` | Rigid transforms and opening checks passed before the 80 s bound. Remaining renderer cases unverified. |

No rendering assertions were changed. Recheck the incomplete graphics suites on an accelerated machine before release.

## Physical checks before release

1. Use HTTPS on iPhone Safari, a laptop with an integrated and USB camera, and desktop Chrome with acceleration enabled. Record browser, model, viewport, quality and rates, never images or landmarks. Compare with and without the panel. Start from a fresh tab and a returning profile.
2. Stand comfortably with shoulders, wrists and hips in view. Try near/far positions, either leading arm, slow and quick lifts, seated upper-body poses where hips remain visible, mirrored and rear cameras. Hold near extension, relax, shield, lift both arms for a charged special and use overhead blend. Verify no activation while calibrating. Check three step zones separately. Seated dodging is not guaranteed.
3. Use two people at safe separation. Reverse detection order by moving independently within home zones, test simultaneous casts, leans, shields and specials, then briefly approach the center without contact. Check that ambiguity suppresses attacks. Leave, return to original sides, recalibrate and rearm before resuming. Check solo practice and keyboard/touch fallback.
4. Deny permission, unplug, mute and reconnect the camera, change aspect, background the app and retry after cancellation. Verify inactive tracks, safe pause, cleared input and neutral recovery. Try both boss transformations and late-wave effects. Check thermal behavior over a sustained session.
5. Before considering workers, compare end-to-end age with a single in-flight transferable frame, no queue and cancellation by session ID. Measure iOS frame-copy and WASM startup costs. Retain the current path until age, compatibility and power use justify a change. Confirm the SDK contract before considering a Nex adapter.
