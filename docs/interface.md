# Combat interface

The arena, the warriors and the effects are the picture; the interface frames them. Combat
shows the numbers a player acts on and leaves everything else to the animation, sound and lane
telegraphs. Detailed instructions are one setting away (**Settings → Combat tips**) and stay in
the camera coach, the Motion Training Room and the Spirit Shop descriptions.

`hud.css` holds the interface layer and loads after the other stylesheets. `renderer-manager.js`
publishes the screen state on `.game-screen` once per frame, writing only on change. `game.js`
writes the values.

| Attribute | Values | Drives |
| --- | --- | --- |
| `data-scene` | the game state: `mode`, `menu`, `play`, `paused`, `upgrade`, `end`, `versus` | the element blurb, the portrait arena shape |
| `data-mode` | `waves`, `boss`, `versus` | which meters show |
| `data-cinematic` | present while a boss transformation plays | HUD fade, letterbox |
| `data-hints` | present when Combat tips is on | tips caption, title card instructions |

## Components

| Component | Shows | Removed from combat |
| --- | --- | --- |
| Meters | Vitality and Special with thin bars. Waves adds the wave number with an enemies-left note, Score and the Spirit Shop. Boss Battle shows Vitality and Special only. | Boxed cells, the status line ("8 enemies remaining", "Boss Battle · Normal", buddy level), the Defeated and Upgrades counters, and the element blurb under the arena. They appear in the Spirit Shop stats and the results card. |
| Boss bar | The current form's name in Cinzel, a thin phase-coloured bar with diamond finials, a damage trail, and notches at 66% and 33%. Thresholds already passed fade out. It rises in after the opening "Rift Colossus" card. | The panel, "Phase 2 · Obsidian Ascendant" (screen readers still hear "Phase 2 of 3"), and the attack sentence under the bar. |
| Transformation title | The new form's name only. It appears with the reveal inside the lower letterbox bar, flanked by gilded rules in the phase colours: molten amber for Obsidian Ascendant, violet starlight for Void Incarnate. | "Power-up · 66% health", "New attack · Void Crossfire", and the rectangular card over the boss. |
| Wave cards | "Wave 7", "Guardian / Wave 10", "Wave 7 / Cleared" with the reward line. They sit high, between the arches and the enemies. | "Incoming", and instructions such as "watch the marked lanes". These appear only with Combat tips on. |
| Action buttons | The name and a keycap on keyboard devices, plus a fill along the bottom: special charge (gold when ready), shield energy (red and "Recovering" while locked) and the blend cooldown. Cast carries a small sigil and edge in the chosen element's colour. | "Q · 64%", "100% · Hold S" and the backdrop blur. |
| Enemy labels | A slim health bar and the type in quiet small caps. | The dark box. |
| Versus | Mirrored fighter bars: Player 2's meters fill from the right. A Cinzel round clock sits between them. | Boxed panels. |

Pause, Sound, Motion, Graphics, the camera strip and all motion-tracking feedback are unchanged
and stay visible during transformations.

## Boss transformations

The simulation already stops combat during an awakening. The interface follows the same window:

1. On the first frame, letterbox bars close in over 0.8 seconds. Meters, buttons, enemy labels, the combo counter and tips fade out over 0.3 seconds.
2. The title card stays hidden while the energy gathers (`data-beat="gather"`). At the reveal (the form's `reveal` fraction minus 0.1) the name fades and rises into the lower bar and the rules extend outward (`title`).
3. At 88% of the cinematic the title fades out (`out`). When the awakening ends, the bars open and the HUD fades back. Cast, Shield and Special are enabled on the same frame the simulation resumes.

Pausing mid-transformation shows the HUD again for the pause card. Resuming continues the cinematic.
With Reduced motion, the bars and the HUD switch without transitions and the title only fades.
Nothing flashes.

## Combat tips

**Settings → Combat tips** (off by default, saved with the graphics settings):

- shows the latest callout as a caption at the top of the arena, below the boss bar in a duel;
- shows instructions on the wave and boss cards.

Screen readers receive every callout through the `#live` region whether tips are on or off.

## Layout

- **Laptops and desktops:** the status row is gone, so the arena gains its height. Meters and the dock keep their compact sizes from the desktop layout.
- **Ultrawide and television:** the boss bar, titles and cards scale with the viewport and cap at large sizes. Meters and buttons use the existing `--bar-zoom`.
- **Phone portrait:** while fighting, the 3D arena is 4:5 instead of 960:500, capped so the buttons stay on screen. The capture gallery covers 375 × 667 and 390 × 844, and the HUD tests also cover 320 × 568. Keyboard keycaps are hidden on touch screens. Buttons stay at least 44 px.
- **Phone landscape:** the meters stay on one line, and tips sit at the top of the arena, clear of the hero and the buttons.
- **Classic 2D** keeps its 960:500 field everywhere.

## Typography

Names and titles use Cinzel, a variable font licensed under the SIL Open Font License. The Latin
subset is 25 KB, preloaded from `assets/fonts` and shown with `font-display: swap`. Numbers,
labels and buttons stay in the system sans for legibility at small sizes.

## Performance

The layer animates opacity and transforms only. It uses no backdrop blur (the old dock blurred
the WebGL canvas behind every button), no animated shadows and no layout reads per frame.
Values are written only when they change. Button fills are quantised to 2% steps, so the style
changes when the bar visibly moves.

## Captures

Before and after, on the same seeded game states: [boss](screenshots/hud-boss.jpg), [Waves and Versus](screenshots/hud-combat.jpg), [phone portrait](screenshots/hud-portrait.jpg), [phone landscape](screenshots/hud-landscape.jpg), [desktop, ultrawide and television](screenshots/hud-screens.jpg).

## Tests and device checks

`npm run test:hud` (Chromium, software WebGL) covers:

- the compact boss bar, and the name-only title card in the letterbox;
- the HUD fading out and coming back, and the controls re-enabling;
- pausing mid-transformation;
- contextual Waves meters, button fills, Combat tips persistence and reduced motion;
- the mirrored Versus HUD;
- placement at 11 viewports from 320 × 568 to 3840 × 2160: no horizontal overflow, the boss bar inside the arena and clear of the buttons, 44 px touch targets, buttons on screen, and the title fitting its letterbox.

On physical devices, check:

1. Title legibility from a couch on a television at 1080p and 4K.
2. iPhone Safari portrait and landscape with the notch, home indicator and Dynamic Type.
3. That the button fills are readable in bright light.
4. Camera play with Combat tips off, confirming the coach and the camera strip still say what they need to.
