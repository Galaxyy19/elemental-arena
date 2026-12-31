# Arena fidelity review · v0.5.15

The left column shows v0.5.14 (e03ac9f). The right column shows the same
seeded fight on High after the art pass. Both columns use the same camera,
boss HP thresholds and presentation clock. These are WebGL canvas readbacks
at a 1280 × 720 viewport with the DOM HUD outside the capture.

![Normal, Obsidian and Void forms, before and after](screenshots/fidelity/colossus.jpg)

![Late wave and a simultaneous companion attack, blend and triple hit](screenshots/fidelity/arena.jpg)

## Art and cost decisions

- The original shoulder and chest lights dominated the Colossus close-up.
  Four indexed meshes add a ridged mask, horns, overlapping chest armor
  and two independently articulated pauldrons. The material uses vertex
  colors and the existing rim and spell shading. A rotating escapement frames
  the core, accelerating during wind-up. The eyes track each form's energy.
- The Caster's quills, the Charger's swept fins, the Heavy's furnace slits and
  the Guardian's compass halo separate the silhouettes. Core fractures spread at
  50% and 25% health and reset on reuse. Anticipation and recoil use the
  existing pose clock. The second art pass moved obscured eye slits forward
  and added enamel and layered plates to the side of each warrior facing the
  combat camera.
- Warm central slate falls off toward cooler outer stones. This is baked into
  instance tints at construction. Each elemental well carries a split crystal.
  Painted rings use top faces only. Bronze mouldings retain their relief.
  The lighting pool spends spare slots on enemy cores and elongated gradients
  above torches after actual spell requests. Tracking suppresses decorative light.
- Impacts send out a hot inner spray and longer, falling tinted splinters.
  They occupy at most 48 slots in the existing gem batch. Hit events in Waves
  and Boss Battle and the hit timer in Versus drive them. Reduced motion skips
  the spray. The extra sparks and atmospheric lighting have separate settings.
- One traversal of visible joints composes matrices directly into instance
  batches. Rigid attachments keep their local transforms, with animated cloth,
  cores and pivots left live. Opaque fighters submit depth before the arena.
  Mote matrices upload the live prefix. No new texture, shadow pass, post-process,
  downloaded asset or required extension was added.
- The existing short opening, seeded sky, phase-specific reflections, cinematic
  camera curves, elemental evolutions, spirit companions and motion feedback
  already integrate with the presentation timeline. This pass leaves their
  timing intact. Game state, controls, scores, camera acquisition, frame
  freshness, pose assignment and the fixed-step simulation are unchanged.

## Profiles and diagnostics

| Selection | Initial DPR cap | Pixel budget | Suggested starting point |
| --- | ---: | ---: | --- |
| Performance | 0.79 | 380k | Older phones and integrated GPUs, sustained heat |
| Balanced | 1 | 790k | Recent phones and tablets without the camera, laptops |
| High | 1.45 | 1.45M | Recent desktops and powerful mobile devices |
| Ultra | 2 | 3.6M | Dedicated GPU with measured headroom |
| Auto | Adaptive | Adaptive | First choice for camera play or unknown hardware |
| Classic 2D | Fixed field | 960 × 500 | WebGL unavailable or under pressure |

Existing saved low and medium choices map to Performance and Balanced. Auto
starts at Balanced unless CPU count, memory or texture limit indicates a
constrained device. A slow 1.5 s window trims scenery first. Two slow windows
reduce tier or resolution. Severe stalls retain the immediate reduction path.
Four fast windows allow recovery. Manual choices remain fixed. Auto reserves
a smaller buffer for tracking. There is no camera data collection.

Settings → Performance diagnostics shows the host animation frame rate,
average frame time and reciprocal mean of the slowest 1% of up to 240
foreground intervals. Draw reports actual 3D submission frequency. Particles/FX
counts active pooled effect instances and arena motes and flows, including
non-particle effects such as rings. It excludes separate line and seal meshes.
GPU times measure render submission on the GPU only where the browser exposes
EXT_disjoint_timer_query_webgl2. One query at most can be pending. Unavailable
and disjoint samples show a dash. Closing diagnostics releases the query.
The panel is off at startup.

## Reproduction

Use the existing Playwright setup, the same Chromium executable and the
pinned Three.js r170 module on both checkouts. All images and frame samples
use synthetic fixtures, including artificially high health to keep the fight
running. Measure without screen capture.

```sh
python benchmark_visuals.py . /tmp/arena-low
python benchmark_fidelity.py . --against ../fidelity-base --width 640 --frames 16 --restarts 2
python benchmark_fidelity.py . --width 1280 --frames 2 --restarts 1 --capture /tmp/arena-high
FIDELITY_CAPTURES=/tmp/arena-mobile python test_fidelity.py
```

The High fixture crosses both boss thresholds, then stages wave 24 with
three occupied lanes, three impacts, a level-three Moonjelly attack, Magma
Bastion, and 180 synthetic sparks. Increase --restarts to extend the run.
The comparison alternates four-frame blocks across two checkouts.

## Device checklist

1. On an iPhone or iPad, load the HTTPS build in Safari. Check Settings for
   v0.5.15. Start on Auto, try all four elements, rotate in the shop and during
   play, and check both touch zones and health bars. Repeat with Reduced motion.
   Compare Balanced with Performance after the phone has warmed up.
2. Enable the front camera, calibrate, cast, dodge, block, then step out of
   frame. Check the safety pause, neutral rearm, and a tab switch. Repeat in
   shared-camera Versus with two players. Compare inference time and motion
   response with atmospheric lighting and sparks enabled and disabled.
3. On a laptop or Mac, check Classic and 3D at windowed and fullscreen sizes.
   Switch presets in a late wave and during both Colossus transformations.
   Inspect the eyes and chest core, attack tells and health bars. No phase
   effect should obscure the lanes. Verify a keyboard and a touch rematch.
4. On a dedicated GPU, confirm browser acceleration first. Use High then Ultra
   at native display scaling. Monitor Draw FPS, 1% lows and GPU timing for at
   least 15 minutes. Compare a loaded wave to an empty arena before changing
   global quality. Investigate persistent frame costs above 16.7 ms at 60 Hz.

Further work should start with on-device traces. In particular, measure the
cost of layered transparency during blends and projected character size at
high DPR before adding further geometry. A depth-aware bloom pass or additional
reflection targets would need a separate bandwidth and thermal budget.

## Measurements and interpretation

All numbers below are from Chromium 156.0.8078.79 with ANGLE SwiftShader
on a two-CPU cloud host, DPR 1, 640 × 360 viewport, no camera. The simulation
is hand-stepped at 30 Hz and each timed frame includes a blocking one-pixel
readback. The software timings cannot predict hardware FPS. Measurements include
three warm-up frames then 16 samples per scene per start. Browser scheduling
and shared-host variation are substantial.

| Scene | Median frame time in ms, baseline → pass | Calls | Triangles |
| --- | ---: | ---: | ---: |
| Performance, normal | 238.1 → 152.5 | 142 → 142 | 46,877 → 44,877 |
| Performance, late blend | 270.2 → 170.2 | 159 → 159 | 60,555 → 58,555 |
| Performance, Guardian special | 302.2 → 168.5 | 162 → 162 | 60,323 → 58,387 |
| High, Colossus | 241.5 → 240.4 | 111 → 114 | 47,933 → 46,599 |
| High, Obsidian | 249.2 → 242.9 | 120 → 123 | 53,959 → 52,633 |
| High, Void | 249.6 → 247.1 | 124 → 127 | 55,335 → 54,017 |

Performance used separate runs at 494 × 237 before the last buffer sharing
and draw-order changes. A reduction of about 2,000 triangles is reproducible
from the geometry. The much larger wall-clock difference should not be
attributed to it. High used 626 × 300. Separate High runs initially suggested
slower boss rendering, so the table uses the interleaved comparison to limit
host drift. Boss medians were close. The extra armor costs three draw calls
and one precompiled material variant. No new textures are required.

A saturated burst did regress in the first interleaved run, from 234.6 to
257.0 ms median across two starts. At peak the new effects used 32 cards
compared with 18 on the baseline. The final revision fades secondary glow
cards as the special lights the world and reuses the sky plane and existing
box geometry for light cards and boss cracks. This also addresses a measured
37-geometry high-water mark against the 36-geometry Waves regression limit.

The follow-up used the same High resolution and scene settings with
`--waves-only --against ../fidelity-base --width 640 --frames 16 --restarts 2`.
Both checkouts ran in the same browser with alternating four-frame blocks.
There are 32 measured samples per row per build. The second run isolates
Waves without first priming the boss scenes. The two runs have different
warm-up histories, so compare columns within a row.

| Final High test | Median ms, baseline → pass | Mean ms | p95 ms | Draw calls | Triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Occupied lanes | 188.8 → 188.1 | 189.2 → 195.4 | 219.4 → 291.4 | 141 → 141 | 53,793 → 51,837 |
| Simultaneous burst | 228.3 → 233.4 | 234.6 → 237.5 | 291.5 → 284.5 | 162–164 → 162–164 | 69,501–74,703 → 67,661–72,895 |

The burst used 18–19 cards on both builds. Its median cost was 2.2% higher.
The lane median was almost unchanged, but the slower tail is worth checking
on hardware. At this sample size the nearest-rank p95 is the second slowest
frame. The results do not establish a frame-rate increase. The clearest
savings are the roughly 1,800–2,000 fewer submitted triangles in these
scenes while retaining the same Waves draw-call count.

In the final Waves-only comparison the warmed renderer held 35 geometries
and 8 textures on both builds. Cumulative program creations were 45 → 46.
The JS heap sampled after the second burst was 14.7 → 14.8 MiB without
forced GC. The separate accelerated simulation covered 1,800 seconds,
16 matches and 73 shop visits, with collected heap moving from 1.97 to
2.62 MiB. Neither measurement establishes long-term GPU memory stability.

## Browser and lifecycle findings

- WebKit could shrink the Classic canvas container to 4 × 2 CSS pixels on
  desktop. Giving the grid item a definite height restores sizing. The boss
  meter now centers in layout so a running rise animation cannot reuse an
  old horizontal translation after rotation. Chromium and Playwright WebKit
  passed the 11-size DPR 2 layout, shop, diagnostics and resize suite from
  320 × 568 to 3840 × 2160. WebKit ran Classic. Chromium also exercised 3D
  resize during a paused transformation, tier changes and tab recovery.
- A WebGL context can be lost before the browser dispatches the corresponding
  event. The render loop now checks for loss before touching scene resources.
  The event handler owns fallback to Classic and a manual retry gets a fresh
  canvas. The regression test forces a scheduled render inside that gap.
- Synthetic camera input exercises the browser adapters. No webcam, trained
  model latency, physical iPhone, iPad, Mac, Edge or dedicated GPU was tested.
  Verify Safari memory pressure, thermal behavior, camera contention and
  hardware timer support on devices. The WebGL timing path is optional.

## Verification

- Node passed 143 of 143 tests. The site still loads ES modules directly
  from its static root. No build, new library or asset download is required.
- Browser, Versus, shared-camera, platform, HUD and sound suites passed.
  This includes synthetic camera interruptions, keyboard, touch, shop,
  companions, elemental loadouts, local scores and mid-match renderer changes.
  Shared-camera and platform checks ran in both Chromium and Playwright WebKit.
- `python test_fidelity.py` passed 12 starts with the four final evolutions,
  an all-preset cycle, settings persistence, rotation, diagnostics, forced
  context loss and manual retry. All three four-start groups finished at
  8 textures, 35 geometries and 46 cumulative program creations. No shader
  errors or warnings were observed by that check.
- In a separate forced-loss probe the restored canvas reported submitted
  draws while SwiftShader held the next animation frame for 8.6 seconds.
  The new quality was saved immediately and applied on that first frame.
  The 3D integration check now requires the restored frame before timing
  quality changes. The HUD test drains pending GPU work before sampling
  CSS transitions. Neither synchronization step runs in the shipped game.
- All 3D scenarios passed across split runs. The full invocation reached
  the blend check after passing four loadouts, replay resource counts,
  renderer switching, context loss, quality switching and mobile layouts.
  A direct blend fixture edit could leave the button disabled until the
  first animation frame. After synchronizing the fixture with that frame,
  the remaining scenario group passed all six blends, three companions,
  both boss awakenings, reduced motion, replay, synthetic calibration,
  dodge, cast, block, tracking recovery and buddy upgrades. The combined
  command was not rerun end to end after this test-only change.
- The full lighting suite exceeded its 205-second software rendering
  budget. The isolated resource checks passed partial initialization,
  shader warm-up rollback, instance uploads and disposal during warm-up.
  The full Rift run measured 4,559 ms for its 3,500–4,400 ms intro assertion
  under load. The isolated intro test passed with the 3.7-second timeline,
  immediate skipping, replay, reduced motion, sound and layout checks.
  Matrix parity passed with 306 rigid parts cached, including reused limbs.
  First-frame and quality-switch floor glint checks passed.
- The isolated Classic roster and mid-wave renderer switching check passed.
  The long 3D Rift enemy lifecycle loop and full lighting soak remain
  unverified. Run both entire suites on accelerated Chromium before release.
- In the isolated lighting priority scenario, tight batches of SwiftShader
  submissions starved the live synthetic camera on **both** e03ac9f and the
  branch. Both traces showed a successful cast followed by a tracking-loss
  pause with 0.517 seconds of the special remaining. A new video timestamp
  alone did not prevent a later queue stall. The test now waits for a new
  video frame, drains each submitted draw and checks play stays active
  throughout. With that synchronization the original assertions passed.
  Tracking dropped decorative light and retained combat light. This verifies
  lighting priority under controlled input. A long stall can still trigger
  the intended safety pause. Test sustained real camera use on hardware.
