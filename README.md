# Elemental Arena v0.5.15 — Forged armor and arena lighting

A three-lane elemental combat game with optional camera motion controls and interchangeable Three.js and Canvas 2D graphics. Publish the repository root with `index.html`, its stylesheets, `src/`, and `assets/` together. No build step. The existing local high score storage keys are unchanged.

The 3D Colosseum features layered, weathered armor, carved stone archways, and a painted mountain backdrop. Look for moving glints on the engraved floor, a pulse in enemy cores as attacks wind up, and faceted special attacks. See the [visual comparisons and performance checks](docs/visual-polish.md).

The [arena fidelity report](docs/fidelity.md) compares the new Colossus regalia, Rift enemies, and battle effects against v0.5.14. Look for brighter seams spreading from enemy cores at half and quarter health.

## Choose a mode

The game opens with a 3.7-second cinematic. Fire, Water, Earth and Lightning converge on the golden seal. The impact reveals the Colosseum and sends a shockwave across the floor. Select **Skip intro**, press any key or tap anywhere to go straight to the main menu. Play it again from **Settings → Replay intro**; with sound on, the replay has its own score. Animations are on at every launch. Only the in-game **Reduced motion** setting in Settings turns them off, and that choice is saved. If your system asks for less motion, Settings shows a reminder next to the setting but nothing is switched off for you. With Reduced motion on, **Enable animations** on the main menu restores the animated background and replays the intro.

- **Waves** is the survival run. Choose an element and earn Spirits as you clear waves.
- **Boss Battle** is a duel with the **Rift Colossus**. Choose an element and difficulty, then spend up to **150 Spirits** on the normal blessings, special ranks, and companion ranks. You can also pick one free blend and one free spirit buddy. **View stats** shows the build, **Reset build** restores the budget, and **Fight boss** starts the duel. **Rematch** reuses the build after the fight, and **Edit build** lets you adjust it.
- **Versus** is a two-player duel on one screen using a shared camera, keyboard, or touch. Choose elements and confirm independently. Either player can pick any element.

The Rift Colossus powers up at **66%** and **33%** health. The first transformation takes four seconds as the camera drops low and pushes in beneath a molten sun. The second takes just over four seconds as the camera sweeps around the levitating boss under a violet eclipse. Each sky stays through its combat phase. Combat stops during both reveals, incoming attacks clear, and large hits land at the next health threshold. Enable **Reduced motion** in Settings to keep the camera steady and suppress moving atmospheric effects while retaining the new skies.

| Health | Form | New attack |
|---|---|---|
| 66% | **Obsidian Ascendant** grows a molten crown and heavy obsidian armor. | **Obsidian Eruption** raises two staggered pillars in nearby lanes. |
| 33% | **Void Incarnate** gains a silver mask, a violet halo, and serrated wings. | **Void Crossfire** strikes both outer lanes, then the center. |

Each power-up shortens recovery and makes attacks stronger. The Colossus can't be interrupted mid-windup, and stuns and delays take at most one second off its recovery. After any interrupt, an enemy resists further interrupts for five seconds. Dodge Rift Cleave into the unmarked lane, move between the staggered Meteor Crown impacts, and shield when Singularity marks all three lanes. Choose **Easy**, **Normal**, or **Hard** in the boss build screen. Difficulty scales boss health, damage, and attack timing. Waves has a separate difficulty setting and high scores.

## Local Versus

Choose **Versus**, select an element for each player, and press both **Ready** buttons. A three-second countdown starts each round. The first player to win two rounds wins the match. Each round lasts 90 seconds of active play. A knockout wins the round, or the higher health percentage wins when time expires. A double knockout or exact tie replays the round.

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move between lanes | A / D | ← / → |
| Cast, hold to repeat | F | L |
| Hold shield | S | ↓ |
| Special | Q | P |

Use **Keyboard bindings** in the setup screen to change any binding. Each key belongs to one action and player. Touch buttons work independently for both players. Escape pauses or resumes, and losing focus pauses and releases both players' inputs.

Attacks mark their target lanes before impact. Step into a clear lane or shield just before impact for a perfect block. Release shield to recover energy. Basic casts, clean hits, dodges, and blocks build charge independently. Fire burns, Water slows, Earth restores some shield on its special, and Lightning strikes quickly. Each round resets health, shield, and charge.

Versus, Waves, and Boss Battle use the saved graphics setting and support Classic 2D and 3D. Entering Versus stops the single-player camera. See the [multiplayer architecture and roadmap](docs/multiplayer.md) and [Versus screenshots](docs/screenshots/README.md#local-versus).

### Use a shared camera in Versus

1. On the Versus setup screen, select **Shared camera → Enable camera**. Choose the front or rear camera before enabling it. In landscape, set the phone on a stable surface so both players can fit their shoulders, hips, elbows, and wrists in the preview with comfortable space between them.
2. Player 1 stays on the left of the displayed preview and Player 2 stays on the right. Hold a relaxed stance for about 1.5 seconds each. The two calibrations can finish separately. Wait for **Both players tracked**, select **Done**, and confirm both **Ready** buttons.
3. Extend one arm sideways to cast, cross your wrists near your chest to shield, lean gently toward an adjacent lane to dodge, or extend both arms sideways for a full-charge special. Lower both arms between dodges or specials. Stay in your own preview area, including when you lean or extend an arm.
4. If tracking pauses the duel, return to your original sides, open **Camera**, and choose **Recalibrate**. Once both players are tracked, select **Done**, then **Resume**. Choose **Stop camera** to resume with keyboard or touch. **Show video** can hide the picture while retaining the skeleton and calibration feedback.

The shared camera is optional and video-only. Pose inference stays on the device. The game stops the camera when you leave Versus, finish a match, or background the page. A brief tracking gap releases both players' camera actions together and requires a neutral stance from both before rearming. An overlap, crossing, or sustained loss pauses the duel for recalibration.

## Play Waves and Boss Battle on iPhone
1. Open the HTTPS GitHub Pages site in Safari. Use **Settings → Auto** for the first match. If the view stutters, try **Performance** or **Classic 2D**. The match and controls carry over.
2. Tap **Motion**, then **Start camera setup**. Allow camera access. The first time, the tracking code, WebAssembly runtime and model download. After permission, a device selector appears if the browser lists several named cameras.
3. Follow the **camera coach**. It shows five steps:
   - **Get in frame:** a live checklist (shoulders and hips, both hands, room to reach, standing in the middle) with one specific correction at a time, such as "Take a step back so your arms have room to reach out."
   - **Hold still:** relax your arms in the Center zone for about 1.5 seconds while a meter fills.
   - **Learn moves:** the first time, the coach teaches Cast, Shield, Move left, Move right, Special and Hands up, one at a time. A meter shows how close each attempt is, a tip names the fix ("Straighten your elbow", "Move your feet. Leaning alone does not change lanes"), and dots count repetitions. If you keep coming close for a few seconds, the coach lowers the threshold to match your reach and saves that sensitivity. Lessons never act on the game. **Skip this move** and **Skip lessons** are always available, and **Replay lessons** brings them back later.
   - **Play:** **Play Waves** (or **Resume battle**) closes the panel.
4. During play, the camera strip names the moves for the current screen ("Lean left or right to choose · Both hands up to start") and says what is wrong when a pose is unclear. Touch and keyboard remain available.

The landscape layout expands the arena while keeping the HUD and touch buttons in view. A phone works best on a stable surface, ideally in landscape.

| Gesture | Action |
|---|---|
| One arm straight out sideways, near shoulder height | Repeated basic spell |
| Cross wrists over chest | Hold shield |
| Step into the Left, Center, or Right camera zone | Move to the matching lane |
| Both arms straight out sideways | Special (requires full charge; return to neutral to rearm) |
| Lean in selection menu | Previous/next element or upgrade |
| Both wrists above shoulders, hold | Confirm selection, start, replay or resume |

## Motion Training Room

Open **Motion → Training room** to practice forward thrusts, horizontal and upward sweeps, downward slams, alternating strikes, and charge-and-release sequences. Use the live skeleton, recognition feedback, and optional **Teach comfortable reach** calibration. Training has independent sensitivity and smoothing controls. **Developer diagnostics** reports tracking rate, inference latency, point confidence, and recent gestures.

Experimental gestures are isolated from combat. Lite remains the default, with Full and Heavy available for comparison in the Training Room. See the [Motion Engine architecture, benchmark, and playtest limitations](docs/motion-engine.md).

For developers, add `?motionDebug=1` to inspect both camera adapters locally, or run `node replay-motion.js` for synthetic gesture checks without a camera. See the [motion reliability review and testing guide](docs/motion-reliability.md).

## Spirit Shop

In Waves, earn **3 Spirits per clear**, plus **1** for each Caster or Charger, **2** for a Heavy, and **7** for a Guardian. Tap the **Spirits** counter to pause and open the shop. The shop also appears after even waves and guardians. Skills are grouped by elemental power, basic spells, and survival. Compare current and next values, check rank progress, and see exactly how many more Spirits a locked purchase needs. Use **View stats** to check health, spell damage, and run totals. Buy multiple upgrades or leave and save your balance. Spirits and purchases reset each run.

Standard blessings start at 8–12 Spirits, and repeat purchases cost 3 more each time. Arcane Force caps at 8 ranks, Vital Heart at 6 and Elemental Focus at 3. Basic spells build special charge at the same rate per second for every element and casting speed. Waves grow tougher without limit: enemy health compounds after wave 25, and enemy damage rises after wave 10. Special Level 2 costs 28 Spirits and the Level 3 ultimate costs 65. Specials still need full charge. Higher levels also transform the arena for longer after a cast, with changes to the sky, floor, lighting, and elemental scenery.

The Boss Battle build screen shows both your remaining and spent Spirits. For example, a max-level Special and a Level 2 buddy cost 123 combined, leaving 27 for basic spells or defenses. Taking a buddy to Level 3 instead costs 90, leaving room for a Level 2 Special and other upgrades.

| Element | Level 2 | Level 3 |
|---|---|---|
| Fire | Magma Eruption | Phoenix Inferno |
| Water | Glacial Surge | Crystal Storm |
| Earth | Faultline | Monolith Rise |
| Lightning | Thunderfall | Tempest Conduit |

## Elemental blends

After clearing wave 10, the Spirit Shop offers three compatible second elements. Pick one free blend per run, or save the choice for a later shop visit. Cast your hybrid with **E**, the **Blend** button, or by holding both hands overhead during combat. Blends have a 12-second cooldown and leave your special charge intact. Turn on **Sound** for distinct synthesized cast, impact, special, and hybrid effects.

| Elements | Hybrid spell |
|---|---|
| Fire + Water | Steam Nova |
| Fire + Earth | Magma Bastion |
| Fire + Lightning | Plasma Chain |
| Water + Earth | Glacier Wall |
| Water + Lightning | Tempest Surge |
| Earth + Lightning | Thunderquake |

## Spirit buddies

Defeat the wave-15 Guardian to choose one free spirit buddy at level 1. You can make the choice on a later visit. The buddy stays for the run and attacks automatically while enemies are present.

Buy level 2 for **30 Spirits** and level 3 for **60 Spirits**. Each level improves your buddy’s passive, attack damage, status duration, and attack interval. The Spirit Shop shows the next level’s stats and cost, and **View stats** shows your current level and effects.

| Buddy | Passive | Automatic attack |
| --- | --- | --- |
| Cinderfox | +15% basic spell damage | **Ember Pounce** claws and burns the most threatening enemy every 8 seconds. |
| Moonjelly | +30% shield regeneration | **Moon Tide** hits and slows every enemy every 11 seconds. |
| Thornback | 18% less health damage from enemy attacks | **Runestone Crash** erupts in the target and adjacent lanes and interrupts windups every 12 seconds. |

## Sound

Sound starts off: select the **Sound off** button in the header to turn it on. The game remembers your choice, and on iPhone sound starts with your first tap. **Settings → Sound** has separate **Master**, **Effects** and **Music** volumes, also remembered. Every effect is synthesized in the browser, so there is nothing extra to download.

- **Elements.** Each element has its own voice. Fire whooshes and crackles, Water bloops and splashes, Earth thuds and crunches, and Lightning zaps and snaps. Casts, impacts and specials are distinct sounds, and a blend combines its two elements.
- **Defence.** Getting hit is the loudest sound in the game. A block is a solid thud, a perfect block rings like a bell, changing lanes whooshes from one side to the other, and a broken shield cracks.
- **Feedback.** Each enemy type breaks differently when defeated. A chime tells you your special is ready, and a soft heartbeat plays at low health.
- **Mix.** Sounds come from the left, centre or right with their lane, and vary slightly each time so repeats don't sound robotic. The music dips under hits and specials, and a limiter keeps busy waves from distorting.

Open `sound-lab.html` to hear every sound and compare it with the version before this redesign. See [sound](docs/sound.md) for how the mixer works.

## Graphics

On laptops and desktops, the arena fills the screen. The meters sit in one slim row, and the combat buttons form a compact dock in the arena's lower corners so the lanes stay clear. Keyboard keys are shown on each button, and fills along the buttons show special charge, shield energy and the blend cooldown.

The interface stays out of the way. The duel shows a slim boss bar named for the Colossus's current form. During a transformation, letterbox bars close in, the meters and buttons step aside, and the new form's name appears in the lower bar. Combat shows no instructions. Turn on **Settings → Combat tips** to show callouts and wave instructions while you learn. Screen readers always hear them. On phones held upright, the 3D arena gets a taller stage while you fight. See [combat interface](docs/interface.md).

Spells light the arena around them: fire glows orange on the stone, water casts cool cyan, earth lands with an emerald and warm-stone wash, and lightning flashes violet and white. Armour reflects the dusk sky, characters keep a soft rim and cast shadows, and each boss phase brings its own light and reflections. Lower settings light fewer spells at once but keep the glow. See [lighting](docs/lighting.md).

The 3D Colosseum features carved stone, tiered walls, heraldic banners, and a moonlit backdrop. Armor details distinguish the four warriors. The Waves enemies are the Rift-touched, Colosseum champions corrupted by the shattered Elemental Core: a hooded Caster with a floating spell focus, a crouched Charger with forearm blades, a boulder-shouldered Heavy with a stone maul, and a haloed Guardian with a glaive. Each has its own entrance, wind-up, follow-through and defeat, timed to the real attack, and deeper waves show more crystal corruption. Classic 2D draws the same four silhouettes. Fire impacts shed embers, Water leaves ripples and falling ice, Earth throws debris, and Lightning branches from the point of impact. Higher graphics settings add secondary detail. Directional chevrons mark threatened lanes during enemy windups.

3D loads by default on WebGL 2-capable browsers. Use **Settings** to choose Classic 2D, quality, reduced motion, camera shake, and combat tips. A failed download, unavailable WebGL 2, or context loss falls back to 2D during the current match. Select 3D again to retry. Reduced motion keeps combat cues and disables camera shake even if the shake checkbox remains checked.

- **Auto** begins at Balanced (Performance on constrained hardware) and adapts the pixel budget and effects to measured animation-frame cadence. With motion active, it uses a smaller buffer to leave more time for pose inference.
- **Performance** uses a smaller render buffer and caps scene updates around 30 FPS on a 60 Hz host loop. Input and simulation continue on the existing loop.
- **Balanced** increases detail and caps the initial device pixel ratio at 1. Start here on a modern laptop with integrated graphics.
- **High** increases the resolution and effects budget. Use it on a dedicated GPU when the frame graph stays steady.
- **Ultra** retains High effects and allows up to 3.6 million render pixels and DPR 2. Use it on a desktop GPU with room to spare, especially for high-DPI or television output.
- **Classic 2D** runs the same combat rules with lower GPU load. Select it if WebGL fails or frame times remain too high during motion play.

**Atmospheric lighting** controls decorative glows and **Impact sparks** controls the extra burst on hits. Both are optional. Older Low and Medium preferences load as Performance and Balanced.

Open **Settings → Performance diagnostics** to inspect FPS, average frame cost, 1% low FPS, optional GPU timing, pooled particle and effect counts, render resolution, draw calls, camera inference, and the current cinematic. The version in Settings identifies the running entry module. On browsers that provide the Fullscreen API, use **Settings → Fullscreen**. [Cross-platform results and device checklist](docs/cross-platform.md)

[Screenshots](docs/screenshots/README.md) · [Renderer architecture and roadmap](docs/architecture.md) · [Dependency and art credits](docs/credits.md)

## Camera privacy
Camera is opt-in, video only. The game has no frame upload or recording code. It loads pinned MediaPipe Tasks Vision 0.10.21 from jsDelivr and the Lite pose model from Google Storage. Normal requests to those hosts expose ordinary connection metadata. No face recognition model is loaded; pose inference itself can output head points, which the game does not use or draw. Hide camera image to show only body skeleton; this does not stop tracking. Tap Stop to release the camera. Leaving the page also releases the stream. Re-enable after returning. Third-party code is not independently audited. For a production release, consider self-hosting the pinned model/runtime and verifying hashes.

## Troubleshooting
- Use HTTPS and Safari rather than the GitHub source file preview.
- Allow camera access in Safari website settings; if denied, re-enable and retry.
- If calibration shows **Body partly in view**, follow the framing cue. Step back until both shoulders, hips, elbows, and wrists are visible, then stand in the center with your arms relaxed.
- If tracking is slow, close other tabs and apps; use good lighting and the default Lite model. Sensitivity controls gesture thresholds, not camera quality.
- If a step moves you the wrong way, toggle Mirror controls and recalibrate.
- The Motion Lab preview marks all three combat zones and highlights your current one. Two matching camera samples move you straight to the new lane. Stepping back into Center moves you to the middle lane. A held casting pose repeats the spell when its cooldown ends. Return to neutral between special and menu gestures. Keep both wrists and elbows visible for arm gestures. Start with Casual difficulty.
- Motion-held shield releases promptly when tracking is interrupted. A sustained loss of tracking pauses the match. Return into view, hold a neutral stance briefly, then raise hands or tap Resume.

## Development

Run `python -m http.server 8000` from the project root and visit `http://localhost:8000`. GitHub Pages uses HTTPS for camera access. The game uses native browser modules and has no bundling step.

- `src/game.js` owns run state, game rules, the HUD, and keyboard/touch bindings.
- `src/opening.js` runs the opening cinematic (`opening.css`; see [opening and enemies](docs/opening-and-enemies.md)). `render_opening_assets.py` re-renders the arena image from the 3D scene. `src/shop-display.js` previews upgrades with the same rules used to apply purchases.
- `src/render.js` implements the Canvas 2D renderer. `src/renderer-manager.js` selects the renderer and handles lifecycle. `src/three/` owns procedural scenery, rigs, GPU resources, and effects.
- `src/motion.js` manages the camera and detector, draws the skeleton, and translates gesture commands into player actions. `src/gestures.js` contains landmark geometry, calibration, and gesture timing without a camera or DOM dependency.
- Versus uses the separate shared-camera adapter in `src/versus-motion.js`. Its device-independent tracker in `src/dual-tracking.js` assigns poses to calibrated preview zones and isolates motion input from keyboard and touch.

## Tracking safety

Switching cameras, enabling or stopping motion during combat, and changing calibration pause the match. When a camera or model fails, use the pause menu to continue with touch or keyboard. To resume with motion, wait for tracking, stand neutral, then raise both hands. A confirmed neutral stance is also required after tracking recovery before combat gestures can fire.

## Tests

- Run `npm run test:dual-motion` for the shared-camera browser regression. Set `PLAYWRIGHT_ENGINE=webkit` for Playwright WebKit, or `DUAL_CAPTURES` to save calibration layouts. These runs use generated video and synthetic landmarks.
- Run `npm run test:versus` for a full keyboard duel, input remapping, pause and replay, two touch players, mobile layouts, and return to Waves and 3D Boss Battle. Set `VERSUS_CAPTURES` to save screenshots.

- `npm test` runs the landmark, calibration, and gesture timing tests with Node 22+.
- Install Python Playwright with `python -m pip install playwright`, then run `python -m playwright install chromium` and `npm run test:browser`. Set `CHROMIUM_EXECUTABLE` to use a system Chromium binary.
- Run `npm run test:platform` for desktop arena fill and the compact HUD and action dock (seven laptop and desktop sizes), eleven CSS viewport sizes, live resize, fullscreen, zoom emulation, diagnostics, and 3D cinematic pause and recovery. Set `PLATFORM_CAPTURES` for screenshots and `PLATFORM_RECORD` for a Chromium WebM.
- Run `python test_fidelity.py` for repeated matches and the new settings. Run `python benchmark_fidelity.py . --frames 16 --restarts 3` for the deterministic stress sequence.
- Run `npm run test:lighting` for light budgets per profile, element colours, quality switching without new shaders, boss phase lighting through pause and replay, renderer switching and context loss, and a long fight with overlapping effects. `npm run bench:lighting` writes a software-WebGL frame-time benchmark to `lighting-bench.json`, and `python3 test_lighting.py --ab <main checkout> low,medium 2` compares against another checkout with interleaved runs.
- Run `npm run test:sound` for sound off and on through a fight (lane panning, muting), remembered settings that wait for a tap, the volume sliders from 375 px to desktop, and every sound lab button.
- Run `npm run test:rift` for the opening cinematic (timing, every way to skip, reduced motion, the replay score, layouts) and the Rift enemies (every type and tier through a full lifecycle with no new shaders or geometry, Classic 2D, renderer switching).
- Run `npm run test:hud` for the cinematic HUD. It covers the boss bar and title cards, the HUD fading out and back during transformations, pausing mid-transformation, contextual meters and button fills, Combat tips, reduced motion, the mirrored Versus HUD, and placement at 11 viewports from 320 × 568 to 3840 × 2160.
- Run `npm run test:3d` for real WebGL lifecycle, all four elements, replays, mobile layouts and synthetic motion through the 3D renderer. The test uses Chromium software WebGL for reproducibility. Set `THREE_MODULE_PATH` to a local copy of the exact Three.js module to test without downloading the CDN script. Set `ARENA_CAPTURES` to export screenshots.
- To run the browser suite with the Playwright WebKit engine, install it using `python -m playwright install webkit` and run `PLAYWRIGHT_ENGINE=webkit npm run test:browser`.
- The browser suite serves the shipped modules over localhost and substitutes a synthetic stream and detector. It checks camera switching and restart, permission denial, stream interruption and stalls, model failure and retry, ignored gestures during calibration and recovery, touch and keyboard controls, all elemental abilities, upgrades, replay, and local high scores. The Node suite also checks model timeouts and cleanup.

## Safari and performance

Use HTTPS and a current version of iPhone Safari. The camera uses muted inline video. When supported, motion tracking reads fresh video frames as they arrive. Inference leaves a short gap for input and rendering and returns to full camera cadence as soon as processing allows. Single-player skeleton previews refresh at up to about 15 FPS independently of gesture sampling. Lane changes, cast, and shield still require matching pose samples. Video-frame callbacks also distinguish a frozen picture from an advancing media clock. Older browsers fall back to the media clock, which can miss a stalled picture until the browser signals an interruption or tracking degrades.

MediaPipe inference and drawing both use the browser main thread. On iPhone, test all four elements, a Guardian wave, pause/replay, switching renderers mid-match, and stepping out of view. Repeat with the Motion panel collapsed and compare Auto, Low, and Classic 2D. Check both orientations and verify touch controls remain usable with the camera stopped.

Physical iPhone and Nex camera performance, lighting tolerance, and end-to-end gesture latency require on-device testing.

## Engine verification

See the [v0.5.12 engine audit](docs/engine-audit.md) for matched captures, measurements, portability risks and hardware checks. If performance is unexpectedly low, open the performance overlay in Settings. A software WebGL message appears only when the browser reports a known software renderer. Check graphics acceleration and restart the browser if you change it. Close the overlay to dismiss the message. A missing message does not confirm GPU acceleration.
