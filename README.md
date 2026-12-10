# Elemental Arena: Survival — v0.3

Browser-based prototype with camera motion controls. Deploy `index.html` at the root of your existing GitHub Pages repository. No build step. The existing local high score storage keys are unchanged.

## Play on iPhone
1. Open the HTTPS GitHub Pages site in Safari; refresh and verify the header reads Early access 0.3.
2. Tap Motion, then Enable camera. Allow camera access. First use downloads the tracking code, WebAssembly runtime and model.
3. Set the phone on a stable surface, ideally in landscape, with shoulders, hips, elbows and wrists visible. Stand with relaxed arms until calibration completes (approximately 1.5 seconds of valid neutral frames).
4. Hide settings or hold both hands overhead for about one second to start. Use the live action label to practice. Touch and keyboard remain available.

| Gesture | Action |
|---|---|
| One arm straight out sideways, near shoulder height | Repeated basic spell |
| Cross wrists over chest | Hold shield |
| Lean left/right, then return to neutral | Move one lane |
| Both arms straight out sideways | Special (requires full charge; return to neutral to rearm) |
| Lean in selection menu | Previous/next element or upgrade |
| Both wrists above shoulders, hold | Confirm selection, start, replay or resume |

## Camera privacy
Camera is opt-in, video only. The game has no frame upload or recording code. It loads pinned MediaPipe Tasks Vision 0.10.21 from jsDelivr and the Lite pose model from Google Storage. Normal requests to those hosts expose ordinary connection metadata. No face recognition model is loaded; pose inference itself can output head points, which the game does not use or draw. Hide camera image to show only body skeleton; this does not stop tracking. Tap Stop to release the camera. Leaving the page also releases the stream. Re-enable after returning. Third-party code is not independently audited. For a production release, consider self-hosting the pinned model/runtime and verifying hashes.

## Troubleshooting
- Use HTTPS and Safari rather than the GitHub source file preview.
- Allow camera access in Safari website settings; if denied, re-enable and retry.
- If tracking is slow, close other tabs and apps; use good lighting and the default Lite model. Sensitivity controls gesture thresholds, not camera quality.
- If leaning goes the wrong direction, toggle Mirror controls and recalibrate.
- Return to neutral between special, dodge and menu gestures. Start with Casual difficulty.
- When tracking is lost, the match pauses. Return into view, hold a neutral stance briefly, then raise hands or tap Resume.

## Tests and known limitations
Automated Chromium tests used a synthetic video stream and stubbed MediaPipe output; all seven gesture classifications, calibration, menu navigation, cast, shield, dodge, special, upgrade selection, tracking-loss pause, resume, shutdown and mobile touch fallback passed. The live model download and physical iPhone camera inference could not be exercised in the test environment. Real-device sensitivity, lighting, latency and pose accuracy require playtesting. Native Nex publishing and 3D graphics are not part of this release.

See `test_motion.py` for the synthetic tests. Install Python Playwright and Chromium; adjust the executable path if required. Run the test from any directory after extracting the files. The test intentionally replaces camera and inference code in memory only, not the shipped HTML.
