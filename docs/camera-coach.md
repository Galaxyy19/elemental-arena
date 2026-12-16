# Camera coach

The camera coach turns one-player camera setup into five guided steps, then teaches each move before the first match. It replaces the paragraph of gesture instructions that the Motion panel used to show.

## Steps

| Step | What the player sees | Moves on when |
| --- | --- | --- |
| 1 Camera | Setup tips (device at chest height, two to three steps back, light in front, video stays on the device) and **Start camera setup** | The pose model has loaded |
| 2 Get in frame | A large live preview, a four-item checklist and one specific correction | Calibration samples start |
| 3 Hold still | A meter tracking the 1.5-second neutral calibration, and a stance tip | A baseline is set |
| 4 Learn moves | One move at a time: pictogram, how-to, a "how close" meter, a correction, repetition dots | All six moves succeed, or the player skips |
| 5 Play | Move cards, **Play Waves** / **Choose an element** / **Resume battle**, **Replay lessons** | — |

Returning players skip step 4. Their progress is saved in `localStorage` under `elementalArenaMotionCoach` as `{lessons: 'done' | 'skipped', sensitivity}`. The Training Room hides the coach and keeps its own layout.

## How the coaching works

All coaching logic is in `src/motion-coach.js`. It is a pure function of landmarks and `features()` output, with no DOM or MediaPipe access, and is tested with synthetic frames in `tests/motion-coach.test.js`.

- **Framing** (`framingReport`) checks shoulders and hips, both elbows and wrists, horizontal room for a full arm reach (about 1.6 shoulder widths past each shoulder), whether the hips are in the middle third, body size (too close or too far), and landmark confidence (lighting). It returns the single highest-priority fix.
- **Lesson hints** (`lessonHint`) measure progress toward each pose using the same thresholds as `classify()`. They name the main miss: elbow bent, hand too high or low, reach too short, other arm not out, wrists not crossed at chest height, hands not high enough, or leaning instead of stepping.
- **Reach fitting.** If a player comes within 60–99% of the Cast, Special or lane-step threshold for six seconds without succeeding, `fittedSensitivity` raises sensitivity once per lesson so the threshold sits at 90% of their best attempt. It only ever makes moves easier and stops at 82. The value is saved and restored.
- **Lesson plan** (`createLessonPlan`) counts rising edges of accepted gestures, needs a neutral stance between repetitions (or the Center zone for lane steps), and holds only the current lesson's counters.

## Safety

- Lessons classify like combat (no menu leaning) and never call `dispatch()`. Hands up in a lesson does not pick a menu item, and steps do not change lanes.
- Lessons run only while the panel is open and no battle is live. Closing the panel or resuming a battle hands gestures back to the game.
- Stopping the camera resets the lesson plan. No pose history is stored.
- During play, an unclear pose in the camera strip names the framing problem ("Hold a clear pose · Keep both hands in view").

## Not yet tested on hardware

The coach is tested with synthetic poses in Chromium. The thresholds for "too close", "too far" and room to reach come from MediaPipe's normalized coordinates and still need checking with real players on a laptop webcam and on iPhone. Versus uses its own two-player calibration screen and is unchanged.
