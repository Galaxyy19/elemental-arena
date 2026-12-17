# Assets and dependencies

Arena meshes, warriors, enemy rigs, surface finishes, lighting, particles, projectiles, and the animated main-menu artwork are original procedural work in this repository. The dusk mountain matte at `assets/colosseum-dusk.webp` was generated for Elemental Arena with OpenAI ImageGen and is included locally. The opening's `assets/opening-colosseum.webp` and `assets/opening-heroes.webp` are renders of this repository's own 3D arena and warriors (`render_opening_assets.py`); the arena render includes that matte as its sky. Combat tones are synthesized with Web Audio.

| Dependency | Version and source | License |
| --- | --- | --- |
| Three.js | [0.170.0 browser module](https://unpkg.com/three@0.170.0/build/three.module.min.js) | [MIT](three-MIT.txt) |
| MediaPipe Tasks Vision | [0.10.21 browser and WASM modules](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.21) | Apache-2.0 |
| MediaPipe Pose Landmarker | Float16 revision 1 [Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task), [Full](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task), and [Heavy](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task) | [Upstream model and terms](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker#models) |
| Cinzel (variable, Latin subset) | [@fontsource-variable/cinzel 5.3.1](https://www.npmjs.com/package/@fontsource-variable/cinzel), from [The Cinzel Project](https://github.com/NDISCOVER/Cinzel), at `assets/fonts/cinzel-latin-wght.woff2` | [SIL OFL 1.1](cinzel-OFL.txt) |
| Playwright | Browser automation used in development only | Apache-2.0 |

The Three.js CDN request downloads code only, independently of camera permission. Camera frames and landmarks stay in the browser. The 2D fallback needs no graphics dependency.
