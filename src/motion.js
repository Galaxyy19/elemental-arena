import { $, clamp } from './shared.js';
import {
  visible, features, classify, calibrationSample, createCalibration, createGestureTracker,
  cameraLaneBounds, cameraLane, createCameraLaneTracker
} from './gestures.js';

import { createDetectorLoader } from './detector-loader.js';
import { createCameraDevicePicker, playCamera } from './camera-playback.js';
import { createInferencePacer } from './motion-timing.js';
import { createMotionLab } from './motion-lab.js';
import { DEFAULT_MODEL, loadPoseDetector } from './motion-models.js';
import {
  createLessonPlan, framingReport, lessonHint, readCoachRecord, saveCoachRecord, stanceTip
} from './motion-coach.js';
import { createCoachUI } from './coach-ui.js';

const NAMES = {
  neutral: 'Ready · neutral stance', cast: 'CAST · one arm extended',
  block: 'SHIELD · wrists crossed', left: 'DODGE LEFT', right: 'DODGE RIGHT',
  special: 'SPECIAL · both arms extended', confirm: 'CONFIRM · hands overhead',
  uncertain: 'Hold a clear pose · keep your arms in view'
};
const STRIP_HINTS = {
  mode: 'Lean left or right to choose · Both hands up to pick',
  menu: 'Lean left or right to choose · Both hands up to start',
  upgrade: 'Lean left or right to choose · Both hands up to buy',
  play: 'Arm out: Cast · Cross wrists: Shield · Step: Move · Both arms out: Special',
  paused: 'Both hands up to resume',
  end: 'Both hands up to play again'
};
const COACH_RENDER_MS = 80;
const BODY_LINKS = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
const BODY_POINTS = [11,12,13,14,15,16,23,24,25,26,27,28];
const DIAGNOSTIC_POINTS = [11,12,13,14,15,16,23,24];
const STALE_VIDEO_MS = 150;
const MAX_SAMPLE_GAP_MS = 220;
const FRAME_CALLBACK_TIMEOUT_MS = 350;
const PREVIEW_INTERVAL_MS = 65;
const PREVIEW_WIDTH = 480;
const CALIBRATION_GAP_MS = 550;

function cameraError(error) {
  switch (error?.name) {
    case 'NotAllowedError': return 'Camera permission denied. Allow camera access in website settings, then try again.';
    case 'NotFoundError': return 'No camera was found. Try another device.';
    case 'NotReadableError': return 'Camera is busy or unavailable. Close other camera apps and retry.';
    default: return 'Motion setup failed. Check your connection and retry. Touch and keyboard are still available.';
  }
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function calibrationFramingCue(pose) {
  const shoulders = visible(pose, 11, .55) && visible(pose, 12, .55);
  const hips = visible(pose, 23, .55) && visible(pose, 24, .55);
  if (shoulders && !hips) return 'Step back until both hips are in view';
  if (hips && !shoulders) return 'Keep both shoulders in view';
  return '';
}

export function createMotionControls(actions, getGameState, debug) {
  const video = $('poseVideo'), canvas = $('poseCanvas'), context = canvas.getContext('2d');
  const panel = $('motionPanel'), preview = $('motionPreview'), facing = $('cameraFacing');
  const mirror = $('mirrorMotion'), sensitivity = $('motionSensitivity');
  const device = $('cameraDevice');
  const devices = createCameraDevicePicker(device, $('cameraDeviceLabel'));
  const calibration = createCalibration(), tracker = createGestureTracker();
  const laneTracker = createCameraLaneTracker(), laneGuide = $('motionLaneGuide');
  const lab = createMotionLab(), modelChoice = $('trainingModel');
  // Calibration and gesture history belong to this input source, independently of the shared detector.
  const getDetector = createDetectorLoader(loadPoseDetector);
  let detector, stream, session = 0, running = false, frameHandle, videoFrameHandle;
  let model = DEFAULT_MODEL, trainingMissingAt = -Infinity;
  let inferencePacer, lastPreview, inferenceMs = 0;
  let usesVideoFrameCallback, lastPlaybackTime, cameraTrack, lastAspect, debugGesture;
  let baseline, lastSeen, lastFrame, lastFrameAt, lastSampleAt, lastBlockSeen, lastState, menuIndex;
  let lost, recoveryFrames, fps, fpsSince, fpsCount, laneGuideColumns;
  // Camera coach: framing checks, then lessons the first time. Lessons never dispatch moves.
  const coachUI = createCoachUI(), plan = createLessonPlan();
  let coachRecord = readCoachRecord();
  let learning = !['done', 'skipped'].includes(coachRecord.lessons);
  let stopReason = '', framing, coachBody, coachHint, coachNote, coachNoteUntil = 0, lastCoachRender = -Infinity;
  if (Number.isFinite(coachRecord.sensitivity)) {
    sensitivity.value = String(coachRecord.sensitivity);
    setText($('sensitivityValue'), sensitivity.value);
  }

  function badge(text) {
    setText($('motionBadge'), text);
    setText($('motionStripStatus'), text);
  }

  function feedback(text) {
    setText($('motionFeedback'), text);
    setText($('motionStripAction'), text);
  }

  function status(text) {
    setText($('motionStatus'), text);
  }

  function progress(value) {
    const rounded = String(Math.round(clamp(value, 0, 100)));
    const bar = $('calProgress');
    if (bar.getAttribute('aria-valuenow') === rounded) return;
    bar.setAttribute('aria-valuenow', rounded);
    $('calFill').style.width = rounded + '%';
  }

  function controls() {
    $('cameraStart').disabled = running;
    $('cameraStop').disabled = !running;
    $('motionCalibrate').disabled = !running || !detector;
    $('motionToggle').setAttribute('aria-expanded', String(!panel.hidden));
    setText($('motionToggle'), running ? 'Motion on' : 'Motion');
    $('motionStrip').hidden = !running;
    laneGuide.hidden = !running || lab.active;
    renderCoach(performance.now(), true);
  }

  function note(text, time, duration = 1600) {
    coachNote = text;
    coachNoteUntil = time + duration;
  }

  function playLabel() {
    const state = getGameState().state;
    return state === 'mode' ? 'Play Waves' : state === 'menu' ? 'Choose an element'
      : state === 'paused' ? 'Resume battle' : 'Close';
  }

  function coachView(time) {
    if (lab.active) return { step: 'off' };
    if (!running) {
      return { step: 'camera', figure: 'frame', kicker: 'About one minute', title: 'Play with your body',
        how: 'Your camera turns your moves into spells. Before you start:',
        checks: [
          { label: 'Prop the device up at chest height' },
          { label: 'Stand 2 to 3 steps back with room to stretch your arms' },
          { label: 'Face a light. Avoid a bright window behind you' },
          { label: 'Video stays on this device. Nothing is recorded or uploaded' }
        ], tip: stopReason, buttons: { start: true } };
    }
    if (!detector) {
      return { step: 'camera', figure: 'frame', kicker: 'Step 1 of 5', title: 'Starting the camera',
        how: 'Allow camera access if your browser asks. The body-tracking model downloads the first time.' };
    }
    const message = time < coachNoteUntil ? coachNote : '';
    if (!baseline) {
      const checks = framing?.checks ?? [];
      const calibrating = Number($('calProgress').getAttribute('aria-valuenow')) > 0;
      if (calibrating) {
        return { step: 'still', figure: 'still', kicker: 'Step 3 of 5', title: 'Hold still',
          how: 'Relax your arms by your sides. The coach is learning your normal stance.',
          meter: Number($('calProgress').getAttribute('aria-valuenow')) / 100, tip: stanceTip(coachBody) };
      }
      return { step: 'frame', figure: 'frame', kicker: 'Step 2 of 5', title: 'Get in frame',
        how: 'Stand facing the camera in the middle zone, far enough back for your whole upper body.',
        checks, tip: framing?.tip || stanceTip(coachBody) };
    }
    if (lessonsOpen(getGameState().state)) {
      const lesson = plan.lesson;
      const tip = message || (lesson.lane === undefined && !plan.rearmed
        ? 'Relax your arms, then go again.' : coachHint?.tip ?? lesson.how);
      return { step: 'learn', figure: lesson.id,
        kicker: `Move ${plan.index + 1} of ${plan.count}`, title: lesson.title, how: lesson.how,
        meter: coachHint?.progress ?? 0, tip, reps: { done: plan.reps, total: lesson.reps },
        buttons: { skip: true, skipAll: true } };
    }
    const finished = coachRecord.lessons === 'done';
    return { step: 'ready', figure: 'confirm', kicker: 'Step 5 of 5',
      title: finished ? 'You are ready to play' : 'Tracking is ready',
      how: 'Use the moves below in Waves or Boss Battle. In menus, lean to choose and raise both hands to pick.',
      tip: message, buttons: { play: true, replay: true }, playLabel: playLabel() };
  }

  // Lessons run only while the coach is on screen and no battle is live.
  function lessonsOpen(state) {
    return learning && !plan.done && !panel.hidden && state !== 'play';
  }

  function renderCoach(time, force = false) {
    if (!force && (panel.hidden || time - lastCoachRender < COACH_RENDER_MS)) return;
    lastCoachRender = time;
    coachUI.render(coachView(time));
  }

  function finishLessons(time, status = 'done') {
    learning = false;
    coachRecord = saveCoachRecord({ lessons: status });
    if (status === 'done') {
      coachUI.celebrate();
      note('All six moves learned. Nice work!', time, 4000);
    }
    renderCoach(time, true);
  }

  function coachLesson(body, aspect, accepted, time) {
    const lesson = plan.lesson;
    const level = Number(sensitivity.value);
    coachHint = lessonHint(lesson, body, baseline, level, aspect);
    const result = plan.observe({ accepted, lane: laneTracker.lane, hint: coachHint, time, sensitivity: level });
    if (result.rep) {
      coachUI.celebrate();
      if (result.done) finishLessons(time);
      else if (result.next) note(`Great ${lesson.title}! Next move.`, time);
      else note('Nice! Relax, then do it once more.', time);
      coachHint = null;
    }
    if (result.sensitivity) {
      sensitivity.value = String(result.sensitivity);
      setText($('sensitivityValue'), sensitivity.value);
      coachRecord = saveCoachRecord({ sensitivity: result.sensitivity });
      note(`Made moves a little easier to match your reach (sensitivity ${result.sensitivity}).`, time, 3500);
    }
    feedback(learning ? `Coach · ${plan.lesson?.title ?? 'done'}` : 'Ready');
    renderCoach(time, Boolean(result.rep || result.sensitivity));
  }

  function resetGestures() {
    tracker.reset();
    laneTracker.reset();
    delete laneGuide.dataset.lane;
    actions.releaseMotionCast();
    actions.blockOff('motion');
  }

  function pauseCombat() {
    if (getGameState().state === 'play') actions.pause();
  }

  function stop(reason = 'Camera stopped. Touch and keyboard still work.') {
    if (running) pauseCombat();
    stopReason = reason;
    session++;
    running = false;
    baseline = null;
    lastState = null;
    resetGestures();
    lab.reset();
    plan.reset();
    framing = coachBody = coachHint = undefined;
    coachNoteUntil = 0;
    cancelAnimationFrame(frameHandle);
    cancelVideoCallback();
    stream?.getTracks().forEach(track => track.stop());
    stream = cameraTrack = null;
    debug?.reset?.();
    video.pause();
    video.srcObject = null;
    detector = null;
    if (model !== DEFAULT_MODEL) getDetector.reset();
    context.clearRect(0, 0, canvas.width, canvas.height);
    progress(0);
    status(reason);
    badge('Camera off');
    feedback('Motion off');
    controls();
  }

  function startCalibration() {
    if (!running || !detector || !stream) return;
    resetGestures();
    debug?.reset?.();
    lastAspect = 0;
    calibration.reset();
    baseline = null;
    lost = false;
    recoveryFrames = 0;
    lastSeen = lastSampleAt = lastBlockSeen = performance.now();
    progress(0);
    badge('Calibrating');
    lab.reset();
    trainingMissingAt = -Infinity;
    if (lab.active) {
      status('Training is separate from combat controls. Face the camera and relax your arms.');
      feedback('Motion Training Room');
      pauseCombat();
      controls();
      return;
    }
    showLaneGuide(cameraLaneBounds(), null);
    status('Stand in the center zone with your arms relaxed. Hold still for about 1.5 seconds.');
    feedback('Waiting for neutral stance');
    pauseCombat();
    controls();
  }

  async function startCamera() {
    if (running) return;
    panel.hidden = false;
    controls();
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      status('Camera access requires HTTPS or localhost.');
      return;
    }

    pauseCombat();
    const id = ++session;
    running = true;
    detector = null;
    lastFrame = -1;
    lastPreview = -Infinity;
    fps = fpsCount = inferenceMs = 0;
    inferencePacer = createInferencePacer();
    controls();
    badge('Requesting camera');
    status('Allow camera access when prompted.');
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...devices.constraints(facing.value), width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } }
      });
      if (id !== session) {
        opened.getTracks().forEach(track => track.stop());
        return;
      }
      stream = opened;
      const tracks = stream.getVideoTracks();
      if (!tracks.some(track => track.readyState === 'live')) throw new DOMException('Camera stream ended', 'NotReadableError');
      cameraTrack = tracks.find(track => track.readyState === 'live');
      for (const track of tracks) {
        track.addEventListener('mute', () => {
          if (id !== session || !detector) return;
          resetGestures();
          calibration.reset();
          pauseCombat();
          missingPose(performance.now());
          debug?.lost?.('Camera muted');
        });
        track.addEventListener('ended', () => {
          if (id !== session) return;
          stop('Camera disconnected. Re-enable it to continue motion play.');
        }, { once: true });
      }
      await playCamera(video, stream);
      if (id !== session) return;
      void devices.refresh();
      badge('Loading AI model');
      const requested = lab.active ? modelChoice.value : DEFAULT_MODEL;
      if (model !== requested) getDetector.reset();
      model = requested;
      status(`Loading the ${model} body-tracking model. First use requires internet.`);
      const loaded = await getDetector(model);
      if (id !== session) return;
      detector = loaded;
      startCalibration();
      fpsSince = lastFrameAt = performance.now();
      lastPlaybackTime = video.currentTime;
      usesVideoFrameCallback = typeof video.requestVideoFrameCallback === 'function';
      if (usesVideoFrameCallback) {
        function onVideoFrame(_time, metadata) {
          if (id !== session || !usesVideoFrameCallback) return;
          videoFrameHandle = video.requestVideoFrameCallback(onVideoFrame);
          sampleFrame(metadata?.presentedFrames || (metadata?.mediaTime ?? video.currentTime));
        }
        videoFrameHandle = video.requestVideoFrameCallback(onVideoFrame);
      }
      frameHandle = requestAnimationFrame(watchStream);
    } catch (error) {
      if (id === session) stop(cameraError(error));
    }
  }

  function draw(pose) {
    const width = Math.min(PREVIEW_WIDTH, video.videoWidth);
    const height = Math.max(1, Math.round(width * video.videoHeight / video.videoWidth));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      preview.style.aspectRatio = video.videoWidth + '/' + video.videoHeight;
    }
    context.clearRect(0, 0, width, height);
    if (!pose) return;
    context.lineWidth = Math.max(2, width / 160);
    context.strokeStyle = '#9bf6ce';
    context.fillStyle = '#e7fff5';
    context.beginPath();
    for (const [a, b] of BODY_LINKS) {
      if (!visible(pose, a, 0.45) || !visible(pose, b, 0.45)) continue;
      context.moveTo(pose[a].x * width, pose[a].y * height);
      context.lineTo(pose[b].x * width, pose[b].y * height);
    }
    context.stroke();
    const radius = Math.max(2.25, width / 110);
    context.beginPath();
    for (const index of BODY_POINTS) {
      if (!visible(pose, index, 0.45)) continue;
      const x = pose[index].x * width, y = pose[index].y * height;
      context.moveTo(x + radius, y);
      context.arc(x, y, radius, 0, Math.PI * 2);
    }
    context.fill();
  }

  // Every visible shop row, in order. Unavailable rows stay in the list so the selection
  // keeps its place after a purchase, but stepping skips over them.
  function shopChoices() {
    const offers = $('shopBrowse').hidden ? [] : [...$('upgrades').querySelectorAll('button:not(:disabled)')]
      .filter(button => !button.closest('[hidden]'));
    if (!$('buildActions').hidden) {
      const elements = $('shopBrowse').hidden ? [] : $('choices').children;
      return [...elements, ...offers, $('buildReset'), $('buildBack'), $('viewStats'), $('leaveShop')];
    }
    return [...offers, $('viewStats'), $('leaveShop')];
  }

  function syncState(state) {
    if (lastState === state) return;
    lastState = state;
    setText($('motionStripHint'), STRIP_HINTS[state] ?? '');
    menuIndex = 0;
    resetGestures();
    panel.ownerDocument.querySelectorAll('.motion-selected').forEach(button => button.classList.remove('motion-selected'));
  }

  function dispatch(gesture, accepted, time, { state, chosen, game }) {
    if (gesture !== 'cast') actions.releaseMotionCast();
    if (gesture !== 'block' && time - lastBlockSeen >= 70) actions.blockOff('motion');
    if (!accepted) return;
    if (accepted !== 'block') actions.blockOff('motion');
    if (accepted !== 'neutral') lab.record(accepted, time);

    if (state === 'play') {
      if (accepted === 'block' || accepted === 'cast') actions.holdMotion(accepted);
      else if (accepted === 'special') {
        if (game.charge < 100) feedback('Special needs 100% charge');
        actions.act(accepted);
      } else if (accepted === 'confirm' && game.blend) {
        actions.act('blend');
      }
      return;
    }
    if (accepted === 'confirm') {
      if (state === 'paused') actions.pause();
      if (state === 'mode') ($('modeChoices').querySelector('.motion-selected') || $('wavesMode')).click();
      if (state === 'upgrade') {
        const selected = shopChoices().find(button => button.classList.contains('motion-selected'));
        if (selected?.getAttribute('aria-disabled') === 'true') {
          feedback('Not enough Spirits for that. Point left or right to pick another.');
          return;
        }
        (selected ?? ($('shopStats').hidden ? $('leaveShop') : $('viewStats'))).click();
      }
      if (state === 'menu' || state === 'end') {
        panel.hidden = true;
        controls();
        if (state === 'end') actions.retry();
        else actions.start();
        window.scrollTo(0, 0);
      }
      return;
    }
    if ((accepted !== 'left' && accepted !== 'right') || !['mode', 'menu', 'upgrade'].includes(state)) return;
    const buttons = state === 'mode' ? [...$('modeChoices').children] : state === 'menu' ? [...$('choices').children] : shopChoices();
    if (!buttons.length) return;
    if (state === 'menu') menuIndex = buttons.findIndex(button => button.dataset.element === chosen);
    else {
      const selected = buttons.findIndex(button => button.classList.contains('motion-selected'));
      menuIndex = selected < 0 ? (state === 'mode' ? 0 : buttons.length - 1) : selected;
    }
    const step = accepted === 'left' ? -1 : 1;
    const usable = button => button.getAttribute('aria-disabled') !== 'true';
    if (!buttons.some(usable)) return;
    do menuIndex = (menuIndex + step + buttons.length) % buttons.length;
    while (!usable(buttons[menuIndex]));
    if (state === 'menu') actions.select(buttons[menuIndex].dataset.element);
    buttons.forEach((button, index) => button.classList.toggle('motion-selected', index === menuIndex));
    const selected = buttons[menuIndex];
    if (state === 'upgrade' && $('shopBrowse').contains(selected)) {
      selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    feedback('Selected: ' + selected.innerText.replace(/\n/g, ' '));
  }

  function showLaneGuide(bounds, lane) {
    if (panel.hidden) return;
    const columns = `${bounds.left * 100}% 1fr ${(1 - bounds.right) * 100}%`;
    if (laneGuideColumns !== columns) {
      laneGuideColumns = columns;
      laneGuide.style.gridTemplateColumns = columns;
    }
    if (lane === null) delete laneGuide.dataset.lane;
    else if (laneGuide.dataset.lane !== String(lane)) laneGuide.dataset.lane = String(lane);
  }

  function trackLane(body, aspect, bounds, time, { state, game }) {
    const reading = cameraLane(body, baseline, aspect, bounds, laneTracker.lane);
    laneTracker.observe(reading, time);
    showLaneGuide(bounds, reading === null ? null : laneTracker.lane);
    const target = laneTracker.target;
    if (state !== 'play' || !tracker.ready || target === null || reading !== target) return;
    if (target !== game.lane) actions.selectMotionLane(target);
    laneTracker.clearTarget();
  }

  function missingPose(time, framing = '') {
    debug?.lost?.(framing || 'Missing pose or stale camera');
    if (lab.active) {
      if (time - trainingMissingAt >= 180) {
        trainingMissingAt = time;
        lab.observe({ time });
        lab.metrics(undefined, 0, 0, time);
        if (!panel.hidden) context.clearRect(0, 0, canvas.width, canvas.height);
        badge('Player not found');
      }
      return;
    }
    recoveryFrames = 0;
    tracker.reset();
    laneTracker.interrupt();
    actions.releaseMotionCast();
    delete laneGuide.dataset.lane;
    if (!baseline) {
      calibration.reset();
      progress(0);
    }
    if (time - lastSeen >= STALE_VIDEO_MS) resetGestures();
    if (framing || time - lastSeen >= 500) {
      badge(framing ? 'Body partly in view' : 'Player not found');
      feedback(framing || 'Step into view · shoulders and hips');
    }
    if (baseline && !lost && time - lastSeen >= 1200) {
      lost = true;
      pauseCombat();
      status('Tracking lost. Return to view and stand neutral, then raise both hands or tap Resume.');
    }
  }

  function accept(pose, world, time) {
    const aspect = video.videoWidth / video.videoHeight;
    // Anchors use aspect-scaled coordinates. A rotated feed needs a new baseline.
    if (lastAspect && Math.abs(lastAspect - aspect) > .08) startCalibration();
    lastAspect = aspect;
    const body = features(pose, aspect, mirror.checked);
    if (lab.active) {
      if (body) lastSeen = time;
      const confidence = lab.observe({ pose: body ? pose : undefined, world, time, aspect, mirror: mirror.checked,
        relaxed: Boolean(calibrationSample(body)) });
      badge(body ? `Training · ${fps} fps` : 'Player not found');
      return confidence;
    }
    if (!body) {
      debugGesture = 'missing';
      if (!baseline || learning) {
        framing = framingReport(pose, aspect);
        coachBody = null;
        renderCoach(time);
      }
      missingPose(time, baseline ? '' : calibrationFramingCue(pose));
      return;
    }
    if (time - lastSeen >= (baseline ? MAX_SAMPLE_GAP_MS : CALIBRATION_GAP_MS)) {
      resetGestures();
      if (!baseline) calibration.reset();
    }
    lastSeen = time;
    if (lost) {
      if (++recoveryFrames < 4) return;
      lost = false;
      resetGestures();
      status('Player found. Stand neutral, then raise both hands or tap Resume.');
    }
    if (!baseline) {
      framing = framingReport(pose, aspect);
      coachBody = body;
      renderCoach(time);
      badge('Calibrating');
      const { left, right } = cameraLaneBounds();
      const position = body.hc.x / aspect;
      if (position < left || position > right) {
        calibration.reset();
        progress(0);
        feedback('Step into the center zone to calibrate');
        return;
      }
      const sample = calibrationSample(body);
      if (!sample) {
        calibration.reset();
        progress(0);
        feedback(body.l && body.r ? 'Relax both arms and face forward' : 'Keep both elbows and wrists in view');
        return;
      }
      const result = calibration.observe(sample, time);
      progress(result.progress);
      if (result.baseline) {
        baseline = result.baseline;
        lastBlockSeen = time;
        badge('Tracking ready');
        showLaneGuide(cameraLaneBounds(baseline, aspect, Number(sensitivity.value)), 1);
        status('Calibrated. Step into a zone to move to that lane during combat.');
        renderCoach(time, true);
      }
      return;
    }

    const snapshot = getGameState();
    if (snapshot.game?.bossAwakening && snapshot.state === 'play') {
      if (lastState !== 'awakening') resetGestures();
      lastState = 'awakening';
      feedback('Boss transforming · relax your arms');
      return;
    }
    const level = Number(sensitivity.value);
    syncState(snapshot.state);
    // Lessons classify like combat (no menu leaning) and never reach the game.
    const lesson = lessonsOpen(snapshot.state);
    const gesture = classify(body, baseline, level, tracker.active, !lesson && snapshot.state !== 'play');
    if (gesture === 'block') lastBlockSeen = time;
    badge('Tracking · ' + fps + ' fps');
    let label = gesture === 'confirm' && snapshot.state === 'play' && snapshot.game.blend
      ? 'BLEND · hands overhead' : NAMES[gesture];
    if (gesture === 'uncertain') {
      // Name what is wrong instead of a generic retry message.
      const report = framingReport(pose, aspect);
      if (report.tip) label = 'Hold a clear pose · ' + report.tip.split('. ')[0].replace(/\.$/, '');
    }
    feedback(label);
    const accepted = tracker.observe(gesture, time);
    if (debug) debugGesture = gesture;
    trackLane(body, aspect, cameraLaneBounds(baseline, aspect, level), time, lesson ? { ...snapshot, state: 'coach' } : snapshot);
    if (lesson) {
      coachLesson(body, aspect, accepted, time);
      return;
    }
    dispatch(gesture, accepted, time, snapshot);
  }

  function cancelVideoCallback() {
    if (videoFrameHandle !== undefined) video.cancelVideoFrameCallback?.(videoFrameHandle);
    videoFrameHandle = undefined;
  }

  function polledFrame() {
    const frames = video.getVideoPlaybackQuality?.().totalVideoFrames;
    return frames > 0 ? frames : video.currentTime;
  }

  function watchStream() {
    if (!running || !detector || !stream) return;
    frameHandle = requestAnimationFrame(watchStream);
    if (document.hidden) return;
    if (!usesVideoFrameCallback) sampleFrame(polledFrame());
    else if (performance.now() - lastFrameAt >= FRAME_CALLBACK_TIMEOUT_MS && video.currentTime > lastPlaybackTime) {
      // Some live feeds keep advancing even when their frame callback stops.
      // Switch once per session and wait for the next frame before sampling.
      usesVideoFrameCallback = false;
      cancelVideoCallback();
      lastFrame = polledFrame();
    }
    const now = performance.now();
    if (!baseline && !lab.active) {
      // Slow fresh samples still count toward the neutral calibration dwell.
      if (now - lastSampleAt >= CALIBRATION_GAP_MS) missingPose(now);
      return;
    }
    const stalePose = now - lastSeen;
    if (stalePose >= MAX_SAMPLE_GAP_MS || (stalePose >= STALE_VIDEO_MS && now - lastFrameAt >= STALE_VIDEO_MS)) {
      missingPose(now);
    }
  }

  function sampleFrame(frameKey) {
    if (document.hidden || cameraTrack?.muted || video.readyState < 2 || !video.videoWidth || !video.videoHeight || !Number.isFinite(frameKey) || lastFrame === frameKey) return;
    const time = performance.now();
    debug?.camera?.();
    lastFrame = frameKey;
    lastFrameAt = time;
    lastPlaybackTime = video.currentTime;
    if (!inferencePacer.begin(time)) return;
    try {
      const result = detector.detectForVideo(video, time);
      const received = performance.now();
      lastSampleAt = received;
      const cost = received - time;
      inferenceMs = cost;
      inferencePacer.finish(cost);
      // A blocked main thread can delay both the watchdog and the next
      // detector callback. Expire held input before consuming a late sample.
      if (baseline && received - lastSeen >= 1200) missingPose(received);
      if (baseline && cost >= MAX_SAMPLE_GAP_MS) {
        // Include rejected work in the developer latency display. Never pass
        // its stale skeleton to either gesture recognition or the overlay.
        debug?.sample?.(time, cost, mirror.checked, video.videoWidth / video.videoHeight,
          [{ hint: 'Slow camera frame' }]);
        missingPose(received, 'Slow camera frame');
        return;
      }
      const pose = result.landmarks?.[0];
      fpsCount++;
      if (time - fpsSince >= 1000) {
        fps = Math.round(fpsCount * 1000 / (time - fpsSince));
        fpsCount = 0;
        fpsSince = time;
      }
      debugGesture = null;
      const trainingConfidence = accept(pose, result.worldLandmarks?.[0], received);
      const confidence = trainingConfidence ?? (lab.diagnostics ? Math.min(...DIAGNOSTIC_POINTS.map(index => {
        const point = pose?.[index];
        return visible(pose, index, 0) ? Math.min(point.visibility ?? 1, point.presence ?? 1) : 0;
      })) : 0);
      lab.metrics(cost, fps, confidence, received);
      debug?.sample?.(time, cost, mirror.checked, video.videoWidth / video.videoHeight,
        [{ pose: debugGesture === 'missing' ? null : pose, gesture: debugGesture, sensitivity: Number(sensitivity.value),
          progress: $('calProgress').getAttribute('aria-valuenow'),
          hint: debugGesture === 'missing' ? 'Shoulders or hips missing' :
            lab.active ? $('trainingPhase').textContent : $('motionStripAction').textContent,
          ready: tracker.ready, phase: tracker.phase }], cameraLaneBounds(baseline, video.videoWidth / video.videoHeight, Number(sensitivity.value)));
      if (!panel.hidden && received - lastPreview >= PREVIEW_INTERVAL_MS) {
        lastPreview = received;
        draw(pose);
      }
    } catch {
      stop('Tracking stopped unexpectedly. Re-enable camera or use touch controls.');
      // A failed Lite instance can keep throwing on every subsequent session.
      getDetector.reset();
    }
  }

  function updateMirror() {
    video.classList.toggle('mirrored', mirror.checked);
    canvas.classList.toggle('mirrored', mirror.checked);
  }

  function showTraining(active) {
    if (active === lab.active) return;
    lab.show(active);
    pauseCombat();
    resetGestures();
    lastState = null;
    if (!active && model !== DEFAULT_MODEL) {
      modelChoice.value = DEFAULT_MODEL;
      stop('Training camera stopped. Enable the camera again for combat.');
    } else startCalibration();
    controls();
  }

  $('motionToggle').onclick = () => {
    panel.hidden = !panel.hidden;
    if (panel.hidden) showTraining(false);
    controls();
    if (!panel.hidden) panel.scrollIntoView({ block: 'nearest' });
  };
  $('motionCollapse').onclick = () => {
    panel.hidden = true;
    showTraining(false);
    controls();
    $('motionToggle').focus();
  };
  $('motionSettings').onclick = () => {
    panel.hidden = false;
    controls();
    panel.scrollIntoView({ block: 'nearest' });
  };
  $('cameraStart').onclick = startCamera;
  $('coachStart').onclick = () => {
    startCamera();
    panel.scrollIntoView({ block: 'nearest' });
  };
  $('coachSkip').onclick = () => {
    const time = performance.now();
    coachHint = null;
    if (plan.skip(time)) finishLessons(time, 'skipped');
    else renderCoach(time, true);
  };
  $('coachSkipAll').onclick = () => finishLessons(performance.now(), 'skipped');
  $('coachReplay').onclick = () => {
    plan.reset();
    resetGestures();
    learning = true;
    coachHint = null;
    renderCoach(performance.now(), true);
  };
  $('coachPlay').onclick = () => {
    const state = getGameState().state;
    panel.hidden = true;
    controls();
    window.scrollTo(0, 0);
    if (state === 'mode') $('wavesMode').click();
    else if (state === 'paused') actions.pause();
  };
  $('cameraStop').onclick = () => stop();
  $('motionQuickStop').onclick = () => stop();
  $('motionCalibrate').onclick = startCalibration;
  $('motionTraining').onclick = () => showTraining(!lab.active);
  modelChoice.onchange = () => {
    if (!lab.active || !running) return;
    stop('Training model changed.');
    startCamera();
  };
  device.onchange = () => {
    if (!running) return;
    stop('Camera changed.');
    startCamera();
  };
  facing.onchange = () => {
    device.value = '';
    const wasRunning = running;
    stop('Camera changed.');
    mirror.checked = facing.value === 'user';
    updateMirror();
    if (wasRunning) startCamera();
  };
  mirror.onchange = () => { updateMirror(); startCalibration(); };
  $('showVideo').onchange = () => video.classList.toggle('private', !$('showVideo').checked);
  sensitivity.oninput = () => {
    setText($('sensitivityValue'), sensitivity.value);
    coachRecord = saveCoachRecord({ sensitivity: Number(sensitivity.value) });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) stop('Camera stopped when the page was hidden. Re-enable to continue.');
  });
  addEventListener('pagehide', () => stop());
  updateMirror();
  controls();
  return {
    active: () => running && !!detector,
    diagnostics: () => running && detector ? { fps, inferenceMs } : null,
    suspend() {
      if (running) stop('Camera disabled in Local Versus. Re-enable it in a single-player mode.');
      showTraining(false);
      panel.hidden = true;
      controls();
    }
  };
}
