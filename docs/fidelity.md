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
