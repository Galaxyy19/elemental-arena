# Elemental Arena: Survival — v0.3.1

Browser-based prototype with camera motion controls. Publish the repository root with `index.html`, `styles.css`, and `src/` together. No build step. The existing local high score storage keys are unchanged.

## Play on iPhone
1. Open the HTTPS GitHub Pages site in Safari; refresh and verify the header reads Early access 0.3.1.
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
- Return to neutral between special, dodge and menu gestures. Keep both wrists and elbows visible for arm gestures. Start with Casual difficulty.
- Motion-held shield releases promptly when tracking is interrupted. A sustained loss of tracking pauses the match. Return into view, hold a neutral stance briefly, then raise hands or tap Resume.

## Development

Run `python -m http.server 8000` from the project root and visit `http://localhost:8000`. GitHub Pages uses HTTPS for camera access. The game uses native browser modules and has no bundling step.

- `src/game.js` owns run state, game rules, the HUD, and keyboard/touch bindings.
- `src/render.js` implements the Canvas 2D renderer. The animation loop in `src/main.js` passes game state into its `render(time, state)` interface. A Three.js renderer can implement that interface later.
- `src/motion.js` manages the camera and detector, draws the skeleton, and translates gesture commands into player actions. `src/gestures.js` contains landmark geometry, calibration, and gesture timing without a camera or DOM dependency.
- The motion adapter owns calibration and gesture history per input source. A future two-player implementation needs stable pose assignment and player-specific action routing before increasing the detector's pose count. The current gameplay and detector both use one player.

## What's new in v0.3.1

Calibration now checks position, lean, and apparent shoulder width for a stable stance. Low-confidence arm poses no longer count as neutral or trigger a one-arm cast. A short loss releases a motion-held shield before the longer match-pause threshold. One-shot gestures require a settled neutral stance between uses, and lean has separate entry and release thresholds to reduce jitter. The game skips skeleton drawing while the panel is hidden and avoids rewriting unchanged HUD text. Keyboard and pointer cast holds are tracked separately.

Switching cameras, enabling or stopping motion during combat, and changing calibration pause the match. When a camera or model fails, use the pause menu to continue with touch or keyboard. To resume with motion, wait for tracking, stand neutral, then raise both hands. A confirmed neutral stance is also required after tracking recovery before combat gestures can fire.

## Tests

- `npm test` runs the landmark, calibration, and gesture timing tests with Node 22+.
- Install Python Playwright with `python -m pip install playwright`, then run `python -m playwright install chromium` and `npm run test:browser`. Set `CHROMIUM_EXECUTABLE` to use a system Chromium binary.
- To run the browser suite with the Playwright WebKit engine, install it using `python -m playwright install webkit` and run `PLAYWRIGHT_ENGINE=webkit npm run test:browser`.
- The browser suite serves the shipped modules over localhost and substitutes a synthetic stream and detector. It checks camera switching and restart, permission denial, stream interruption and stalls, model failure and retry, ignored gestures during calibration and recovery, touch and keyboard controls, all elemental abilities, upgrades, replay, and local high scores. The Node suite also checks model timeouts and cleanup.

## Safari and performance

Use HTTPS and a current version of iPhone Safari. The camera uses muted inline video. When supported, video-frame callbacks distinguish a frozen picture from an advancing media clock. Older browsers fall back to the media clock, which can miss a stalled picture until the browser signals an interruption or tracking degrades.

MediaPipe inference runs synchronously on the main thread alongside the game loop. The full arena redraws even on menus and pause screens. Visible skeletons also redraw at camera resolution. Profile inference, rendering, and input latency on a physical iPhone before adjusting inference cadence or moving work to a worker.

Live MediaPipe downloads, real-camera inference, and lighting and latency on physical iPhones require device testing. Three.js, two-player gameplay, and native Nex publishing are future work.
