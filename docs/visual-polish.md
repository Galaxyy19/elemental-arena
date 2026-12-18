# Elemental convergence · v0.5.13

The opening used to run for 7.7 seconds. Its title landed 4.8 seconds after launch.
The new sequence runs for 3.7 seconds, with a collision at 1.52 and the title at 2.04.
The in-game Reduced motion card lasts 2.6 seconds, down from 4.2. See the
[opening timeline](opening-and-enemies.md) for controls and audio.

[Watch the 3.7-second opening](screenshots/visual-polish/intro.mp4). This silent review
clip steps the browser animations at 30 samples per second. It shows the intended
timing, independent of the recording machine's frame rate.

## Visual review

The left column shows main at `e78d117`. The right column shows this pass. These files
are review artifacts. The game loads none of them.

![Opening with four paths around the seal, collision and title](screenshots/visual-polish/intro.jpg)

The launch frames are at 22%, 42% and 72% of **each** timeline on a 1366 × 768
viewport. The browser clock is held before navigation and the CSS animation times
are set explicitly. This prevents the timeout from advancing the short opening
during a slow screenshot.

![Arena in High, then the two boss transformations](screenshots/visual-polish/colosseum.jpg)

The dusk skyline used to flatten into a single dark band. New silhouettes sit in
the far haze and leave the central targeting area open. Paired inlays, arch pendants,
bronze collars and glints give the floor and architecture a common motif.
The Rift enemies' chest crystals pulse on the existing wind-up and hit curves.
The Colossus gains a split furnace mask, halo markings and four streams around its
seal. Both transformations above are sampled at 63% of the existing cutscene.

![Earth, Fire, Lightning and Water rank-three specials](screenshots/visual-polish/spells.jpg)

Large unlit projectiles and formations looked like solid cutouts, especially during
Earth and Water specials. Facet shading recovers their shape. The streams echo the
opening at higher ranks. A small axial camera movement replaces the rapid special
shake. It depends only on the remaining event time, returns to zero, and respects
both Reduced motion and the shake switch. The special shots share the same game
timestamps and camera settings. The framing varies slightly with this intentional
camera change. The spell sheet was captured before the last floor batching pass.

## Rendering constraints

- The new stone edges and skyline are drawn once onto existing texture canvases.
  There are no new light sources, reflection maps, render targets or screen passes.
- The sky and lane marks reuse a unit plane. Each dash keeps its top surface and
  needs two triangles instead of twelve. Opaque arena slabs render under the tiles
  in depth order so covered fragments can fail the depth test before shading.
- Each renderer bakes grayscale highlights with a slight cool tint into four
  shared shapes. Only selected materials use those vertex colors. Shadow falloff
  geometry also supplies the light under projectiles, status effects and Versus
  attacks, as well as the special floor wash. Expiring hits dim in place.
- Rings of moving light use 0, 8 or 16 extra instances in the existing mote batch.
  Its color buffer updates on a detail change. Explicit initialization covers both
  first launch at maximum detail and loading with Reduced motion.
- A separate limit of 72 accents in the shared gem draw protects combat effect
  slots. The split rank-three formations use at most 36 instances per element.
  Low and Reduced motion omit the extra formations and moving floor glints.
  Profile selection, automatic adaptation, pooled spell lights and shadow budgets
  are unchanged. Classic 2D shares the opening and retains its existing combat art.
- Shields, projectiles, companions, enemies and specials read existing game state.
  Camera capture, gesture recognition, input mappings, saved scores, cooldowns,
  hit timing, targeting and the arena layout are unchanged.

## Matched measurements

Chromium 156.0.8078.79 on Linux, two CPU cores, **SwiftShader software WebGL**,
Three.js r170, Low, 640 × 360 CSS pixels, DPR 1, 494 × 237 drawing buffer.
The camera was off. Each scene used the same seeded simulation, three warm-up
frames and 16 measured frames stepped at 30 Hz. The measured interval includes
one pixel of synchronous readback. The equivalent FPS is 1,000 divided by mean
frame cost. It is independent of the simulated 30 Hz clock.

| Staged scene | Median ms | Equivalent FPS | Draw calls | Triangles | Geometries | JS heap MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Waves, three enemies | 125.5 → 106.5 | 5.93 → 8.67 | 141 → 142 | 47,001 → 46,877 | 30 → 30 | 17.93 → 18.24 |
| Wave 22, Magma and Moonjelly | 115.3 → 137.1 | 6.95 → 7.22 | 159 → 159 | 63,839 → 60,555 | 34 → 33 | 17.76 → 18.98 |
| Wave 25, rank-three Fire | 111.4 → 111.7 | 7.37 → 8.04 | 162 → 162 | 60,999 → 60,323 | 36 → 35 | 17.24 → 18.48 |
| Guardian wind-up | 104.3 → 100.8 | 9.06 → 9.35 | 127 → 126 | 44,393 → 43,525 | 36 → 35 | 20.57 → 21.69 |

The final pair had an overall median of 112.2 → 111.0 ms across 64 frames per
revision. Textures stayed at eight. Renderer program count rose from 31 to 35
with the additional shaded variants and was constant across these samples.
Heap values are uncollected point samples. The late-wave median increased by
about 22 ms, even though its average cost fell. A preliminary pass on the same
host measured 98.4 ms on main and 102.4 ms before the last refinements.
Short samples, host scheduling and outliers make speed comparisons inconclusive.
The reduced triangle counts are repeatable work counts. Verify the late-wave
scene, shader startup, memory over longer sessions and camera contention on
accelerated hardware before making frame-rate claims.

Reproduce with the same Chromium and local r170 file for both runs. Run these
commands from the new checkout with a separate main checkout at the stated SHA.

```sh
python benchmark_visuals.py ../baseline /tmp/arena-before
python benchmark_visuals.py . /tmp/arena-after
python test_lighting_visuals.py . /tmp/arena-spells
RIFT_SIZES=laptop,portrait python capture_rift.py . /tmp/arena-intro opening
```

The harnesses use the existing Playwright environment, `CHROMIUM_EXECUTABLE` and
optionally `THREE_MODULE_PATH`. Use `--group boss` to isolate the five profile
captures and the awakenings. The spell harness also covers the four warriors,
all twelve special ranks, six blends at 844 × 390 and three companions at 390 × 844.

## Verification and release checks

- All 134 Node tests passed. Chromium passed the browser, Versus, dual-motion and
  platform suites, plus the opt-in motion diagnostics check. Versus and platform
  were rerun with CPU Canvas 2D rasterization and SwiftShader WebGL after timing
  issues under load. Platform covered eleven viewports including 1366 × 768,
  1920 × 1080, 2560 × 1440, phone portrait and landscape, high DPI, fullscreen,
  paused cinematic resizing, both 10 Hz boss sequences and tab recovery.
- The accelerated 1,800-second simulation ran 16 matches and 73 shop visits.
  Collected JS heap went from 1.99 to 2.58 MiB. A separate Low WebGL check
  restarted all four warriors three times. After eight and twelve starts the
  renderer reported the same 8 textures, 33 geometries and 35 programs.
  Forced WebGL loss fell back to Classic 2D. These are short GPU checks.
- The isolated opening, rigid-transform and glint checks passed in Chromium.
  Tests cover the natural duration, pointer, touch, keyboard and Skip, reduced
  still, sound-enabled replay, collision alignment and layout through 4K.
  Playwright WebKit reached the menu after natural playback in portrait and
  a landscape tap. This was a browser simulation with Classic 2D.
- The complete 3D and lighting suites exceeded their software-rendering limits.
  Fallback, crowd, phone health labels, partial initialization, warm-up rollback
  and disposal checks passed before those limits. The full Rift run missed a
  timed Skip click under load. The focused opening checks passed with immediate
  input, but the long enemy lifecycle and Classic switching run is unverified.
  The HUD suite failed during the transformation transition, initially on hidden
  HUD visibility and on a second run at the final letterbox transform. The
  [prior audit](engine-audit.md) also reported a HUD visibility failure.
  Preserve those assertions and verify on accelerated Chrome.
- Single-player synthetic motion in 3D was inconsistent. Earlier branch runs
  stopped at the landscape touch-target check, reaching active play or cast
  charge. In a final paired run of the motion scenario, both main and branch
  calibrated, moved left, returned to center and registered a cast. Both timed
  out waiting for the shield. By timeout the run had ended with 13 charge on
  each checkout. A separate 844 × 390 WebGL check passed the touch-target
  assertion. This reproduces the shield symptom on main but leaves its cause
  and real camera behavior unverified.

Before release, check the opening over a cold connection, both boss title cards,
late-wave spells with real camera inference, a two-player duel and HUD recovery
on a laptop, a dedicated GPU and iPhone Safari. Repeat with shake disabled and
Reduced motion enabled. Playwright does not verify physical camera performance
or Nex Playground support.
