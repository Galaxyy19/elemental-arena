# Elemental Arena development

- Keep the game deployable from the repository root on GitHub Pages without a build step. Use relative asset and module URLs and serve the project over HTTP on localhost during development.
- Preserve single-player arena rules, elemental effects, progression and the `elementalArenaBest2:<difficulty>` local score keys unless a task explicitly changes them. Maintain keyboard and touch equivalents for combat and menu actions.
- Keep camera access opt-in and video-only. Never record footage, upload frames or landmarks, or make camera access a prerequisite for play. Stop tracks on explicit stop, page hide, and tab backgrounding.
- Keep pose classification and dwell logic independent of the DOM and MediaPipe. Test changes with synthetic frames, including short transients, occlusion, recovery, mirroring, and neutral rearming.
- Until physically playtested, keep Motion Engine 2.0 drills in the Training Room without a combat dispatch path. Keep motion history bounded and clear it on session or mode changes. Record the renderer, browser, input source, and environment for any model comparison.
- Keep rendering behind the renderer interface, and accept gameplay state as input. Keep motion calibration and gesture history per input source. Preserve the independent one-player camera adapter used by Waves and Boss Battle. For Versus, assign poses by calibrated preview side and continuity. Clear both motion inputs on ambiguous tracking and reacquire both neutral stances before rearming.
- Run `npm test` with Node 22+ and `npm run test:browser` with Python Playwright and Chromium before opening a PR. Record any untested device or browser behavior. For camera or gesture changes, validate on physical iPhone Safari when hardware is available.

- 3D lives in `src/three/`. Preserve the Canvas 2D fallback and keep gameplay updates, gesture dispatch, and renderer pacing independent. Record any new presentation events at the actual gameplay impact.
- Use original procedural artwork or add source and license information to `docs/credits.md`. Run `npm run test:3d` for rendering changes and inspect captures in landscape and portrait. Mark clearly whether performance data comes from software WebGL or a physical device.

- Keep Versus inputs routed by stable player ID through the simulation adapter. Keep PvP tuning in `src/versus-rules.js`. Resolve all same-tick attacks before deciding knockouts. Run `npm run test:versus` for duel or input changes. Run `npm run test:dual-motion` in Chromium and Playwright WebKit for shared-camera changes.
