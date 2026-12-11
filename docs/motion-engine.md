# Motion Engine 2.0

Open **Motion → Training room → Enable camera**. Face the camera with shoulders, hips, elbows, and wrists visible. Relax your arms until the room is ready. Pick a drill and use the feedback to practice short, comfortable movements. **Teach comfortable reach** samples a few seconds of gentle arm movements and adjusts the two arms independently. Sensitivity changes the recognition thresholds. Smoothing trades jitter reduction for responsiveness. The camera image can be hidden while the skeleton remains visible.

Training interrupts the match and releases motion shielding. The experimental engine emits training feedback only. It has no combat action callback. Existing camera poses, lane tracking, inputs, and gameplay continue through their existing paths outside training. Leaving training with Full or Heavy loaded stops the stream and releases that model. Re-enable the camera to return to Lite for combat.

## Implementation

- `motion.js` owns the local camera session, watchdog, fresh-frame scheduling, calibration and recovery for existing controls, and combat dispatch. `motion-models.js` pins MediaPipe Tasks Vision 0.10.21 and the float16 revision 1 Lite, Full and Heavy variants on the CPU delegate. Variant changes close the old graph, and a late result from a cancelled or timed-out load is closed.
- `motion-history.js` stores the last 48 timestamped samples in fixed-size typed arrays. Each sample includes wrist, elbow, shoulder, hip, and torso position, velocity, acceleration, direction, and confidence. Image-plane coordinates are aspect-corrected. Depth is estimated from the world landmarks, with positive movement toward the camera. Derivatives restart on gaps and lost landmarks. No frame, landmark, or diagnostic history is uploaded or stored across sessions.
- `motion-calibration.js` measures stable shoulders, torso, and both arms in the neutral stance. It uses per-arm lengths, an optional bounded reach sample, and a robust percentile to set a comfortable motion threshold. Estimated world arm lengths are calibrated separately from image geometry.
- `motion-engine.js` uses configurable movement rules with initiation, progression, completion, timeouts, cancellation, and cooldown. It requires relaxed rearming and rejects ambiguous simultaneous strokes, large torso shifts, and short transients. An alternating strike takes precedence over its initial sweep in **All drills**. Practice a specific sweep to get immediate feedback without the short combination window. A charge requires a hold and a two-arm release.
- `motion-lab.js` draws recognition feedback and keeps a bounded history of eight gesture names. Optional diagnostics show sampled tracking rate, rolling mean and 95th-percentile inference latency, MediaPipe's point reliability, and the most recent accepted gestures.

Forward thrusts require confident world landmarks, a roughly front-facing torso, relative wrist depth, and elbow extension. World depth is monocular estimation. A side-on stance, foreshortening, an obscured elbow, or an unstable estimate can suppress recognition. Image-only tracking can still practice the other drills. Physical playtesting across devices, player heights, lighting, camera angles, and movement ranges is needed before connecting any drill to combat.

## Model benchmark

Ran `python benchmark_motion.py --assets /tmp/motion2-assets` in headless Chromium 156.0.8078.79 on an AMD EPYC 9V74 Cloud instance with a two-CPU quota. Chromium used ANGLE SwiftShader and a 844 × 390 viewport at DPR 1. Three.js ran on Low at 655 × 262. The game rendered an active match with three enemies. Each run used five warm-up inferences, then a seven-second sample with the normal inference pacer. Inputs were 640 × 480 canvas frames with small translations of MediaPipe's [public pose fixture](https://storage.googleapis.com/mediapipe-assets/pose.jpg). Each measured inference yielded both image and world landmarks. The fixture stays out of the repository.

| Renderer | Model | Inference samples/s | Inference p50 / p95 | Main-loop FPS | Main-loop interval p95 | 3D CPU submit |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 2D | Off | — | — | 13.4 | 120.3 ms | — |
| 2D | Lite | 6.6 | 112.2 / 187.2 ms | 12.7 | 169.5 ms | — |
| 2D | Full | 6.4 | 117.8 / 194.1 ms | 11.8 | 181.4 ms | — |
| 2D | Heavy | 5.0 | 195.4 / 219.2 ms | 5.0 | 225.8 ms | — |
| 3D | Off | — | — | 14.0 | 106.7 ms | 2.1 ms |
| 3D | Lite | 7.0 | 113.7 / 184.7 ms | 12.7 | 171.9 ms | 1.8 ms |
| 3D | Full | 7.0 | 118.0 / 182.0 ms | 11.9 | 180.4 ms | 2.7 ms |
| 3D | Heavy | 4.6 | 207.4 / 256.3 ms | 4.6 | 268.0 ms | 2.2 ms |

Main-loop timing measures animation callbacks and includes rendering, browser scheduling, and inference contention. CPU submit is the time spent inside the renderer's submission call. Physical iPhone performance, recognition accuracy, and thermals remain unverified. Lite remains the default because it had the lowest median inference time in both renderers and the smallest model download. Full and Heavy are selectable in training for comparison. A long frame gap cancels an in-flight gesture, which can limit practice on a slow device.

Run `CHROMIUM_EXECUTABLE=/usr/bin/chromium python benchmark_motion.py` from the repository root with Playwright and an internet connection. For a repeatable local run, pass an asset directory containing the pinned `vision_bundle.mjs`, its `wasm/` files from jsDelivr, `lite.task`, `full.task`, `heavy.task`, and `pose.jpg`. Set `THREE_MODULE_PATH` to a local copy of the pinned Three.js module to remove its CDN request. The script prints JSON Lines with the model, sample counts, and timing results.
