# Dynamic lighting and reflections (v0.5.7)

Spells, impacts, specials and boss transformations now light the arena around them. Armour reads as metal, characters keep a readable edge against the floor, and every warrior casts a soft shadow. The work favours the cheapest techniques that change the picture most: one shader loop, one shared environment map and a few instanced quads. It adds no extra render passes.

The [independent implementation review](lighting-review.md) records the follow-up ownership fixes, visual comparisons and performance measurements.

## What lights the scene

| Layer | Technique | Cost control |
| --- | --- | --- |
| Base | Existing hemisphere, key and edge lights. Specials push element colour up from the floor (hemisphere ground colour). Awakenings dim the arena while the boss gathers power, then flash on the reveal. | Derived from the snapshot every frame, so nothing accumulates. Pause, replay, renderer switches and cinematics always restore the correct state. |
| Spell lights | A pool of 4 light slots evaluated by a short loop patched into character, floor, bronze and font materials only. The loop is a wrapped Lambert term plus a normalized Blinn-Phong highlight. The highlight is skipped on rough floor stone. | The slot count is fixed in the shader. Profiles light 1–4 slots and set their reach, and unused slots are skipped. No `PointLight` objects are added. |
| Environment | Three prefiltered environments (arena dusk, molten, void) built once at load with `PMREMGenerator` from a tiny procedural sky with a sun, fill and torch glints. | About 80–120 ms once at load in software WebGL. Never rebuilt per frame. Swapping between them changes a texture only. |
| Reflections | Applied to the warriors' and enemies' armour, trim and joints, and to companions. | Off on Low. Kept off the floor and arena stone: there they cost about 7% of a Low frame for a sheen that was barely visible. Kept off the Colossus too, because it fills much of the screen in its reveals; its reflections cost about 10% of a Medium boss frame. |
| Rim light | Fresnel term in the emissive stage of character materials, tinted per element. Stronger at night. | One `pow` per fragment, characters only. |
| Luminous accents | Element glow materials breathe and flare when the hero casts, holds a full charge or fires a special. The Colossus glow rises with each phase. | Uniform changes only. |
| Glow cards | Soft camera-facing additive quads on every requested light (including those over budget) and on torches. These replace full-screen bloom. | One instanced draw. 10–40 cards depending on the profile. No depth write, no tone mapping. |
| Shadows | A redesigned soft contact shadow plus a cast shadow stretched away from the key light. | Part of the existing rig instancing. The old contact disc faded linearly from its centre, so it was almost invisible. |

### Who gets light first

`src/three/light-plan.js` is a pure function of the game snapshot. It ranks requests by gameplay importance:

finale and awakening (100) › special (96) › blend (94) › boss impact (88) › spell impact (78) › kill (72) › player projectile (70) › companion attack (64) › boss wind-up (60) › cast flash (56) › enemy projectile (46) › enemy wind-up (36) › decorative (20–30: boss phase ambience, burning enemies).

When camera tracking is active, or Auto has lowered the render scale, decorative requests are dropped before anything else. Tests cover the budget, element colours, flash decay, the Reduced Motion behaviour for lightning, boss phases and Versus.

### Element palettes

| Element | Light | Flash | Notes |
| --- | --- | --- | --- |
| Fire | `#ff6a24` | `#ffc27a` | Warm orange-red. Phoenix Inferno lights the targets and the caster. |
| Water | `#3cbcff` | `#c8f6ff` | Cool cyan. Polished blue armour reflects it. |
| Earth | `#6edb4c` | `#e2c087` | Emerald light, with a low, wide warm-stone wash on impact. |
| Lightning | `#9b6bff` | `#f1eaff` | Violet and white. Specials pulse between 72% and 100% so they never black out. Reduced Motion holds a steady light. |

Blends light with both elements' colours. Companion attacks use the companion's colour. Boss phases use rift pink, molten orange and void violet.

## Graphics profiles

Budgets live in `GRAPHICS_PROFILES[profile].lighting` (`src/graphics-quality.js`).

| Profile | Spell lights | Reach | Glow cards | Torch glow | Reflections | Rim |
| --- | --- | --- | --- | --- | --- | --- |
| Low | 1 | 0.8× | 10 | — | off | 0.8× |
| Medium | 2 | 0.8× | 16 | — | 1× | 1× |
| High | 3 | 1× | 32 | ✓ | 1× | 1× |
| Ultra | 4 | 1.05× | 40 | ✓ | 1.1× | 1.05× |
| Auto | Follows Low, Medium or High. Drops decorative light first when it lowers render scale. Uses Low while the camera tracks. | | | | | |

The renderer queues both shader variants at load with `WebGLRenderer.compile()`, including the Colossus and every companion. The engine can link GPU programs in parallel where the driver supports it. The renderer does not start a separate readiness poll, so quitting, switching renderers, or losing the context during warm-up cannot leave the poll running. Switching between the already warmed profiles reuses the cached programs.

## Ownership and frame updates

Each Three.js renderer owns one PMREM target per atmosphere and one glow-card batch. The environment builder disposes its temporary geometry and materials after each bake. A failed bake or texture upload releases the resources acquired so far, and renderer teardown removes and disposes the batch and all three targets. Quality and boss-phase changes reuse those objects. Materials registered after warm-up inherit the current reflection and rim strengths.

The camera rig updates the view matrix before lighting consumes it. The renderer samples the current special atmosphere once for both the scenery and light update. Light requests contain numeric data only, so pooled requests cannot pin a past run or its effects in memory. Glow cards stop at the configured budget and upload only the active matrix and color ranges. The lighting color list is formatted when diagnostics read it.

### Bloom and real shadow maps: considered, not shipped

- **Full-screen bloom** would add a bright pass, at least four blur passes and a composite, at up to 3.6 million pixels on Ultra. It would also wash out damage numbers and lane warnings. Glow cards give the same local glow on spells, torches and boss energy at the cost of one instanced draw.
- **Shadow maps** would add a depth pass for every character draw and change every lit shader on a profile switch. Soft contact and cast shadows ground the characters at no measurable cost.

Both could become Ultra-only options after measurements on physical desktop GPUs.

## Measurements (software WebGL)

Chromium with SwiftShader at 1920 × 1080 and DPR 1. Each page uses a seeded RNG and hand-stepped frames (`test_lighting.py`), so `main` and this branch render identical game states. A sample is one frame: simulation, render submission and a one-pixel read that waits for the GPU. These figures show *relative* cost only: SwiftShader rasterises on the CPU and exaggerates texture sampling. They are not physical-device frame rates.

Interleaved A/B runs: each profile alternates `main` and this branch twice in fresh browsers, so machine drift hits both builds equally. A plain before-then-after run, hours apart, swung by as much as 15% from drift alone. Samples: 300 combat, 80 special and 240 boss frames per build and profile.

| Profile | Scene | main median / p95 / p99 (ms) | Lighting median / p95 / p99 (ms) | Median overhead |
| --- | --- | --- | --- | --- |
| Low | Waves combat | 46.8 / 56.1 / 66.1 | 48.5 / 62 / 66.9 | +3.6% |
| Low | Level 3 special | 46.9 / 53.3 / 56.2 | 47.4 / 55.5 / 63.5 | +1.1% |
| Low | Boss awakening | 41.7 / 51.4 / 55.7 | 44.9 / 56.4 / 66 | +7.7% |
| Medium | Waves combat | 78.9 / 95.6 / 107.2 | 85.5 / 99.2 / 110.7 | +8.4% |
| Medium | Level 3 special | 79.9 / 94.1 / 101.6 | 82.8 / 96.6 / 104.3 | +3.6% |
| Medium | Boss awakening | 75.5 / 101.9 / 111.4 | 78.9 / 97 / 107.6 | +4.5% |
| High | Waves combat | 128.4 / 173.4 / 210.6 | 137.2 / 156.5 / 175.1 | +6.9% |
| High | Level 3 special | 132.8 / 168.8 / 199.2 | 141.6 / 180.1 / 214.1 | +6.6% |
| High | Boss awakening | 123.5 / 151.3 / 173.8 | 128.3 / 160.7 / 194.2 | +3.9% |
| Ultra | Waves combat | 150.0 / 174.3 / 191.8 | 164.3 / 187.6 / 201.5 | +9.5% |
| Ultra | Level 3 special | 153.8 / 176.5 / 188.2 | 162.6 / 193.1 / 215.8 | +5.7% |
| Ultra | Boss awakening | 137.6 / 157.4 / 189.3 | 146.0 / 170.4 / 178.7 | +6.1% |

| Profile | Draw calls | Triangles | Geometries | Textures | Shader programs | Spell lights in combat / boss | Glow cards |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Low | 112 → 114 | 49,035 → 50,297 | 27 → 28 | 4 → 8 | 15 → 41 | 1/1 / 1/1 | 3 |
| Medium | 116 → 118 | 56,575 → 57,837 | 28 → 29 | 4 → 8 | 16 → 41 | 2/2 / 2/2 | 3 |
| High | 116 → 118 | 57,043 → 58,327 | 28 → 29 | 4 → 8 | 16 → 41 | 3/3 / 2/3 | 14 |
| Ultra | 116 → 118 | 57,043 → 58,327 | 28 → 29 | 4 → 8 | 16 → 41 | 3/4 / 2/4 | 14 |

Resource counts are from the end of the combat run. Shader programs include five used once by the environment builder and the Low no-reflection variants compiled at load. Environment build time at load: low 118 ms, medium 87 ms, high 88 ms, ultra 89 ms (software WebGL).

Every profile stayed under the 10% median target. The light count never exceeded the profile budget, and no shaders were compiled during combat (`combatNewPrograms` 0 at every profile). Textures go from 4 to 8: the glow card texture and three environment maps.

Motion inference was not measured here: the real pose model cannot be downloaded in this environment and the synthetic detector costs nothing. The checks above confirm that camera tracking drops decorative light first and that frame-yield behaviour is unchanged. Inference latency on real devices is in **Graphics → Performance diagnostics** next to the light count.

## Tests

- `npm test` includes `tests/light-plan.test.js`: budgets, element colours, priorities, decay, Reduced Motion lightning, boss phases, Versus and request reuse.
- `npm run test:lighting` (Chromium, software WebGL) checks:
  - failed PMREM and glow texture initialization, immediate disposal after shader warm-up, and the active buffer upload range (`python3 test_lighting.py --resources` runs this subset);
  - each element's special light at Low and at High, within budget;
  - quality switching with no new shaders;
  - boss environments through pause and resume, and their reset on replay;
  - 2D/3D switching and context loss without leaked textures;
  - 600 frames of overlapping spells, specials and companions with stable shaders, textures and heap;
  - decorative light giving way while the camera tracks.
- `npm run bench:lighting` writes a single-build benchmark to `lighting-bench.json`.
- `python3 test_lighting.py --ab <path to a main checkout> low,medium,high,ultra 2` runs the interleaved A/B comparison used for the table above and writes `lighting-ab.json`.

## Recommended physical-device checks

- Integrated laptop GPU (Intel Iris Xe or similar) on Medium and Auto, with and without the camera. Watch the diagnostics: `Spell lights a/b`, frame time, tracking inference.
- iPhone Safari on Auto (Low while tracking). Confirm frame pacing during a Level 3 special and both awakenings.
- Desktop GPU on Ultra at 4K. Check glow and rim strength and that damage numbers stay readable.
- Photosensitivity: watch Lightning specials and the Void Incarnate reveal with Reduced Motion off and on.
