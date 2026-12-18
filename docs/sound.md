# Sound

All sound is synthesized with the Web Audio API in `src/audio.js`. There are no audio files. This page covers the first two steps of the sound redesign: the foundation (mixer, voice limits, variation, panning, settings) and the combat sounds. Enemy warnings, boss cues, menus, Versus, camera confirmations and music come in later steps.

## Mixer

```
sounds ─▶ Effects bus (Effects volume × 0.55) ─┐
UI beeps ─▶ UI bus (Effects volume × 0.44) ────┤
music, intro score ─▶ Music bus ─▶ duck ───────┼─▶ Master (Master volume, 0 when off) ─▶ limiter ─▶ speakers
```

- **Limiter.** A compressor at −10 dB with a 12:1 ratio keeps a busy wave from clipping.
- **Ducking.** The music dips by 55% under a hit, 45% under specials and blends, 30–50% under heavy and guardian defeats, and 60% during the boss victory, then recovers over about a quarter of a second.
- **Panning.** Every sound plays through its own stereo panner: lane 0 is left (−0.45), lane 1 centre and lane 2 right (+0.45). Casts, blocks and hits use the player's lane, impacts and defeats the enemy's lane, and a dodge pans from the old lane to the new one.
- **Variation.** Each sound varies its pitch by up to ±5% and its level by up to ±10%. The variation has its own random generator, so seeded game runs and captures are identical with sound on or off.

## Voice limits

The voice manager keeps a short list of the sounds that are playing. A sound is skipped when the same sound started a moment ago, or when too many of its kind are already playing.

| Kind | At once | Same sound again after |
| --- | --- | --- |
| Cast | 4 | 30 ms |
| Impact | 5 | 40 ms |
| Special | 3 | 100 ms |
| Blend | 2 | 150 ms |
| Spirit companion | 2 | 80 ms |
| Enemy defeat | 3 | 30 ms |
| Hit, block, perfect block | 2 | 50–60 ms |
| Dodge | 2 | 60 ms |
| Shield break | 1 | 300 ms |

Above 24 sounds in total, only player feedback plays: hits, blocks, perfect blocks, shield breaks, the heartbeat and the special-ready chime. These are never dropped. Timing uses the wall clock rather than the audio clock, which stands still while audio is suspended before the first tap on iPhone.

## Sounds

| Sound | When | Recipe |
| --- | --- | --- |
| Fire cast, impact, special | Casting, hitting, special | A rising band-pass whoosh with ember crackles; a low thump and burst; a swelling roar with driven sawtooths, embers and a closing boom. |
| Water cast, impact, special | | A rising sine bloop and bubbles; a band-pass splash, spray and bubbles; a wave that swells, crests and sprays. |
| Earth cast, impact, special | | A falling triangle and gritty noise (a hurled stone); a deep thud, driven crunch and gravel; a trembling quake rumble with three cracks. |
| Lightning cast, impact, special | | A frequency-modulated square zap with a crack; a sharp snap with a buzzing sizzle; a thunderclap, a buzz and a long rumble. |
| Blend | Blend move | Both elements' specials, 70 ms apart, tied together by a swelling open fifth. |
| Spirit companion | Buddy attack | A lighter, higher cast of its element and a two-note chime. |
| Hit | Taking damage | A heavy falling sine, a driven smack and a sour minor-second sting. The loudest feedback. |
| Block | A normal block | A triangle thud, a short noise knock and a metal ring. |
| Perfect block | A timed block | A two-partial bell with a high shimmer. |
| Dodge | Changing lanes | A band-pass whoosh panned from the old lane to the new one. |
| Shield break | The shield runs out | A glassy crack, falling shards and a dull thud. |
| Enemy defeats | Caster, charger, heavy, guardian | A crystal shatter; a snap and whoosh; a stone crumble; a toppling statue with rubble. |
| Special ready | The special meter fills | A rising two-note chime. |
| Heartbeat | At or below 25% health | A soft, low double beat about once a second. |

Combo milestones, the wave-clear crowd, the boss victory, the adaptive music and the intro score are unchanged, apart from running through the new mixer. The placeholder beeps that played on top of enemy defeats are gone. Interface beeps (the shop, wave clear) remain until the interface step.

## Levels

Measured with `OfflineAudioContext` at the default volumes (Master 80%, Effects 100%), centre lane, peak level:

| Sound | Peak |
| --- | --- |
| Hit | −11 dB |
| Specials | −10 to −12 dB |
| Guardian defeat | −13 dB |
| Blend | −15 dB |
| Impacts, kills, shield break, perfect block | −17 to −23 dB |
| Casts, block | −23 to −26 dB |
| Dodge, spirit companion | −29 dB |

## Cost

Setting up a sound takes 0.4–0.6 ms on the main thread (median; 1.5 ms worst) on a two-core virtual machine, against 0.1–0.2 ms for the old single-layer sounds. A fight triggers a handful of sounds a second, and the voice limits stop pile-ups, so this stays well under 1% of the frame budget. The audio itself renders on the browser's audio thread.

## Settings

Sound on/off and the three volumes are saved under `elementalArenaSound` in local storage (`src/sound-settings.js`). Sound starts off. A remembered "on" doesn't start the audio engine at load: the first key press or tap does, which also satisfies iPhone Safari's rule that audio starts inside a gesture. The volume sliders are in **Settings → Sound**. Letting go of Master or Effects plays an impact at the new level.

## Sound lab

`sound-lab.html` plays every sound, grouped as elements, blends, companions, defence, defeats and feedback. **Before** plays the version from before the redesign, loaded from commit `3fa9508`. The page also has a lane switch, volume sliders, a music bed to hear ducking and a busy-wave test (40 casts and hits in three seconds) to hear the voice limits.

## Tests

- `tests/audio.test.js` uses a stand-in for Web Audio. It checks that nothing is created while sound is off, and that every sound schedules valid automation (no exponential ramps to zero, no non-finite times) without touching `Math.random`. It also checks that the four elements have distinct signatures, the lane panning and the dodge sweep, the voice caps and the priority for hits, and that volumes, muting and ducking reach the mixer. It covers saving and reading the settings too.
- `npm run test:sound` runs in Chromium:
  - silence through a fight with sound off;
  - lane-panned combat sound with sound on, the heartbeat at low health, and muting;
  - settings that survive a reload and wait for a gesture;
  - the sliders at five screen sizes;
  - every sound lab button.
- The levels and spectrograms above came from offline renders in headless Chromium. None of it has been listened to on a phone or with headphones yet.
