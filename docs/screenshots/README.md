# Elemental Arena captures

## v0.5.14 sound redesign, part 1

The new **Settings → Sound** panel on a laptop and a phone, and spectrograms of the new combat sounds rendered offline in headless Chromium: each element has its own shape (Fire's ember crackles, Water's rising bubbles, Earth's cracks and rumble, Lightning's snap and roll). See [sound](../sound.md).

![Sound settings on a laptop and a phone](sound-settings.jpg)

![Spectrograms of the new sounds](sound-spectrograms.png)

## v0.5.13 Elemental convergence

[Matched comparisons, scene details and measurements](../visual-polish.md). Left is `e78d117`, right is the new presentation.

- [Opening preview, silent, 3.7 seconds](visual-polish/intro.mp4)
- [Opening at 22%, 42% and 72%](visual-polish/intro.jpg)
- [High quality arena and both boss awakenings](visual-polish/colosseum.jpg)
- [Rank-three Earth, Fire, Lightning and Water](visual-polish/spells.jpg)

## v0.5.12 a shorter opening

Before (main `a9f0c8c`) and after: the first 2.7 s, where the elements light up one by one in the dark, is cut. The opening now starts on the rune seal with the elements fading in already lit, and runs about 7.7 s. Frames seeked through the Web Animations API in headless Chromium.

![The opening's timeline, before and after](opening-trim.jpg)

## v0.5.11 the title slam

Before (main `56b4594`, the pillars) and after, from `capture_rift.py` with the opening frames moved to the end of the cinematic (6.9–9.7 s). The title now slams down onto the arena at 7.5 s: a shockwave across the floor rune, a flash and ring from the title, sparks and a short shake. See [opening and enemies](../opening-and-enemies.md).

![Opening ending, before and after](slam-laptop.jpg)

[Phone portrait](slam-portrait.jpg) · [Desktop 1920 × 1080](slam-desktop.jpg)

## v0.5.10 elemental pillars in the opening

Before (main `abe0680`) and after, from `capture_rift.py` with the opening frames moved to the end of the cinematic (6.4–9.7 s). The warrior silhouettes are gone: the arena's four crystal fonts erupt in pillars of light that swing in and meet at the title. See [opening and enemies](../opening-and-enemies.md).

![Opening ending, before and after](pillars-laptop.jpg)

[Phone portrait, after](pillars-portrait.jpg) · [Phone portrait, before](pillars-portrait-before.jpg) · [Desktop 1920 × 1080](pillars-desktop.jpg)

## v0.5.9 opening cinematic and Rift enemies

Before (main `0d5484a`) and after, from `capture_rift.py`: seeded, hand-stepped pages in headless Chromium with software WebGL, the same staged line-ups on both builds. Opening frames are seeked through the Web Animations API. See [opening and enemies](../opening-and-enemies.md).

![Opening cinematic frames](opening-after.jpg)

[Opening before](opening-before.jpg) · [Opening on a phone](opening-portrait.jpg) · [Enemy line-up, wind-up, release and late waves](rift-enemies.jpg) · [Guardian](rift-guardian.jpg) · [Combat at laptop, desktop and in Classic 2D](rift-combat.jpg) · [Phone landscape](rift-landscape.jpg) · [Phone portrait](rift-portrait.jpg)

## v0.5.8 cinematic HUD

Before (main `d73afe6`) and after, from seeded, hand-stepped pages in headless Chromium with software WebGL (`capture_hud.py`, the same game states on both builds). See [combat interface](../interface.md).

![Boss bar and transformation title cards before and after](hud-boss.jpg)

[Waves, wave card, special and Versus](hud-combat.jpg) · [Phone portrait](hud-portrait.jpg) · [Phone landscape](hud-landscape.jpg) · [Desktop, ultrawide and television](hud-screens.jpg)

## Local Versus

`npm run test:versus` captures the shared Classic 2D arena in Chromium. The same-element duel shows both players casting at once. Player 2's Cast binding has been changed to Z for that capture.

![Two Fire players exchange projectiles in Local Versus](versus-duel.jpg)

[Ready screen](versus-setup.jpg) · [Landscape touch controls](versus-landscape.jpg) · [Portrait touch controls](versus-portrait.jpg)

## v0.4 Three.js captures

These screenshots are from the running Three.js scene in headless Chromium with software WebGL. The combat captures use a controlled test encounter containing a Caster, Charger and Guardian so the lane cues and elemental effects are easy to compare.

![Colosseum with Guardian attack lanes](arena.jpg)

| Warrior | Element selection | Combat |
| --- | --- | --- |
| Inferno | [Preview](preview-fire.jpg) | [Flame wave](combat-fire.jpg) |
| Frost | [Preview](preview-water.jpg) | [Tidal burst](combat-water.jpg) |
| Titan | [Preview](preview-earth.jpg) | [Ground slam](combat-earth.jpg) |
| Storm | [Preview](preview-lightning.jpg) | [Chain shock](combat-lightning.jpg) |

[Mobile-size landscape capture](landscape.jpg)
