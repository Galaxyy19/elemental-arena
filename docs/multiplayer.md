# Local Versus architecture and roadmap

## v0.5.0 foundation

`src/versus.js` owns the duel. It advances on fixed 60 Hz simulation steps and reads no DOM, physical devices, or wall clock. Each combatant has a stable `p1` or `p2` ID. The match owns round timing, readiness, scores, and projectiles. Players own their element, health, charge, shield, statuses, upgrade ranks, and held or pending actions. Round resets preserve identity and loadout. Rematches also clear match scores.

`src/combat-core.js` shares combatant initialization, shield drain and recovery, perfect-block timing, and projectile advancement with Waves and Boss Battle. PvE still owns enemy AI, scaling, score, rewards, shop progression, and boss transformations. PvP durations, shield chip, and damage live in `src/versus-rules.js`. The same elemental names and colors identify the spells in each mode.

Each tick updates both players' lanes and defenses before either can deal damage. Projectiles record the owner, target, element, and locked lane mask when cast. Both players make launch decisions before arrivals resolve. Round outcomes are evaluated after all impacts and burn damage in that tick. Simultaneous knockouts draw, and timeout compares health fractions. A draw replays the same scored round number.

Every projectile takes time to reach its target. Specials can cover two lanes and always leave an escape lane. Movement has a cooldown longer than dodge protection. Slows preserve movement and expire without stacking. Blocking consumes energy, a perfect block spends energy, and depleted shields need recovery. Basic attacks and defense build charge.

The input contract is `setAction(playerId, action, down, source)`. A player can hold the same action through more than one physical source. Releasing one source leaves the others active. Key rebinding checks both players' assignments. Blur, pause, round transitions, exit, and replay release all pending or held actions. The adapter drops keyboard repeats and keeps one-shot movement and specials separate from held cast and shield.

`src/versus-ui.js` handles local keyboard and pointer events, readiness, menus, and HUD. The renderer manager routes the duel to the Canvas painter while preserving the single-player renderer preference. Each fighter has a team marker and stable facing. The painter uses shared arena art and reads the players, lanes, shots, and round result. It never mutates them. Starting Versus releases any single-player camera session.

## Next milestones

1. **Two-player tracking.** Prototype bounded, local pose sampling for one camera. Assign players to home slots during calibration and retain assignments across crossing and brief occlusion using torso position, scale, and continuity. Treat MediaPipe result order as unstable. Route accepted actions through the existing player-ID contract. Keep calibration, neutral rearm, gesture history, confidence, and active holds per slot. Pause both players when either assignment is lost for too long. Validate phone and Nex inference costs before selecting a model and cadence.
2. **Two-warrior 3D presentation.** Use the same snapshot to drive two opposed rigs keyed by player ID. Keep team cues, directional telegraphs, same-element readability, and the Classic 2D fallback. Measure memory and rendering costs alongside two-player inference on hardware before claiming support.
3. **PvP builds.** Add separate budgets and available upgrade recipes per player in setup. Validate each build before readiness. The combatant already has independent upgrade fields, and round reset preserves them. Add special evolution profiles, then optional blends and spirit companions with local cooldowns, bounded effects, and independent PvP prices. Playtest each path against stock characters before enabling it by default.

## Playtest checklist

- Play one same-element match, then an asymmetric matchup. Have both players cast, move, and shield together.
- Use keyboard remapping for an occupied key and an unused key. Reload and confirm the saved binding.
- Leave the window mid-round. Resume and verify both players need fresh inputs.
- Try both touch groups with the phone in landscape, then rotate to portrait. Check the timer, meters, lane markers, and result messages.
- Rematch, change elements, and return to Waves and a 3D Boss Battle. If a camera was enabled before Versus, enable it again after returning to single player.

Automated browser checks cover mobile viewports and software WebGL fallback. Physical iPhone Safari, Nex Playground, and the keyboard hardware's simultaneous-key rollover remain unverified.
