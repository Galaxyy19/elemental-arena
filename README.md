# Elemental Arena — Combat Lab v0.1

## Run
Open `index.html` in a modern web browser (Chrome, Edge, Firefox, or Safari). The prototype is a single self-contained file with no external libraries or network calls. On iOS, if the Files preview does not run JavaScript, use a browser-hosted copy (for example GitHub Pages). Landscape is recommended. Desktop: A/D or arrow keys dodge, Space casts (hold to repeat), hold S to shield, Q triggers the special at 100%. Esc pauses. Touch buttons provide the same controls.

## Design decisions
- One arena, four selectable elements, endless solo waves. No campaign, story, online play, or unlock system.
- Player and enemies use three lanes. An enemy signals its targeted lane before releasing an attack. Players can shift lanes or block. Basic spells automatically target enemies; hand aiming is deferred until gesture accuracy is tested.
- Fire: burn damage; water: slows casting; earth: strong shielding and powerful attacks; lightning: chains between enemies. All special attacks clear hostile projectiles and damage all enemies. Values are early tuning assumptions, not final balance.
- Charge comes from successful hits, dodges, blocks and kills. Score rewards kills, combos, dodges and wave clears. Wave clears restore some health.
- The prototype uses original procedural 2D graphics as a stand-in for a future Unity 3D arena.

## Motion design and Unity migration
Use a common `CombatAction` interface with Cast, BlockStart, BlockEnd, Special, DodgeLeft, DodgeRight, Pause. Build the keyboard and motion adapters separately. In Unity, keep combat logic independent of the tracking package.

Proposed gestures (unvalidated):
| Action | Gesture | Recognition approach |
| --- | --- | --- |
| Cast | One hand pushes forward | Relative wrist movement from calibrated resting pose; confidence threshold and debounce; depth accuracy needs validation |
| Block | Cross forearms in front of chest | Hold pose and release with hysteresis |
| Special | Sweep both arms outward | Require a complete deliberate movement and full charge |
| Dodge | Lean left or right | Relative shoulder/hip center; trigger once until returning to neutral |

Avoid overlapping gestures: prioritize blocking, then special, then cast; dodge can be independent. Calibrate body size and neutral pose, include adjustable gesture thresholds, allow seated alternatives, pause when reliable tracking is lost, and avoid requiring physical steps or jumps. Test both hands, different lighting, varied body sizes and reduced range of motion.

### Suggested Unity structure
```
Assets/ElementalArena/
  Scenes/          MainMenu, Arena
  Scripts/
    Core/          MatchController, WaveDirector, ScoreService
    Combat/        PlayerCombat, EnemyCombat, Projectile, Health
    Input/         CombatAction, KeyboardInput, MotionInputAdapter
    Elements/      ElementDefinition (ScriptableObject), Effects
    UI/            Hud, ElementSelect, Results
  Prefabs/         Player, Caster, Heavy, Projectile, Arena
  Art/             Materials, Models, VFX
  Audio/
  Tests/           Combat rules, input debounce, wave progression
```

## Next milestone
Port one battle to Unity using primitive meshes, then add webcam tracking in a separate adapter and calibrate gestures. Add all elements, tune with playtests, and polish visuals only after the controls feel responsive. Nex console deployment is not included: the official Nex development tools and permission would be needed for that step.
