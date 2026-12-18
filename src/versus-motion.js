import { createDualTracking, DUAL_HINTS, DUAL_TIMING, DUAL_ZONES } from './dual-tracking.js';
import { createDetectorLoader } from './detector-loader.js';
import { createCameraDevicePicker, playCamera } from './camera-playback.js';
import { DEFAULT_MODEL, loadPoseDetector } from './motion-models.js';
import { createInferencePacer } from './motion-timing.js';
import { visible } from './gestures.js';

const FRAME_CALLBACK_TIMEOUT = 350;
const BONES = [[11,12], [11,13], [13,15], [12,14], [14,16], [11,23], [12,24], [23,24], [23,25], [25,27], [24,26], [26,28]];
const COLOR = ['#8ee6ee', '#ff9db9'];
const ACTION = {
  neutral: 'Neutral', uncertain: 'Waiting for a clear pose', cast: 'Cast', block: 'Shield',
  left: 'Dodge left', right: 'Dodge right', special: 'Special', confirm: 'Relax your arms'
};

function text(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function createVersusMotion({ debug, send, clear, fault, getState, onClose }) {
  const panel = document.createElement('section');
  panel.className = 'dual-motion';
  panel.hidden = true;
  panel.inert = true;
  panel.setAttribute('aria-labelledby', 'dualCameraTitle');
  panel.innerHTML = `<div class="dual-shell">
    <div class="dual-heading"><h2 id="dualCameraTitle">Shared camera</h2><button type="button" class="dual-done">Done</button></div>
    <p>Player 1 stands on the left of the preview and Player 2 stands on the right. Keep your shoulders, hips, elbows, and wrists in your own area.</p>
    <div class="dual-camera-actions">
      <label>Camera <select aria-label="Versus camera"><option value="user">Front / webcam</option><option value="environment">Rear</option></select></label>
      <label class="dual-device" hidden>Device <select aria-label="Versus video device"><option value="">Default</option></select></label>
      <label><input type="checkbox" class="dual-mirror" checked> Mirror</label>
      <label><input type="checkbox" class="dual-show" checked> Show video</label>
      <label title="Each side calibrates and controls its own fighter. An empty side never pauses the match."><input type="checkbox" class="dual-solo"> One player at a time</label>
      <button type="button" class="dual-enable">Enable camera</button>
      <button type="button" class="dual-stop" disabled>Stop camera</button>
      <button type="button" class="dual-reset" disabled>Recalibrate</button>
    </div>
    <div class="dual-preview" hidden>
      <video autoplay muted playsinline aria-hidden="true"></video>
      <canvas width="320" height="180" aria-label="Two-player skeleton preview"></canvas>
      <div class="dual-zones" aria-hidden="true"></div>
    </div>
    <p class="dual-status" role="status"></p>
    <div class="dual-player-status"><span data-player="p1"></span><span data-player="p2"></span></div>
    <p>Extend one arm to cast, cross wrists (or bring them together) at your chest to shield, lean to dodge, or extend both arms for special. Return to neutral after a dodge or special. Video stays on this device.</p>
  </div>`;
  const query = selector => panel.querySelector(selector);
  let video = query('video');
  const canvas = query('canvas'), preview = query('.dual-preview');
  const ctx = canvas.getContext('2d');
  const enable = query('.dual-enable'), stopButton = query('.dual-stop'), resetButton = query('.dual-reset');
  const facing = query('select'), mirror = query('.dual-mirror'), show = query('.dual-show'), status = query('.dual-status');
  const device = query('.dual-device select');
  const devices = createCameraDevicePicker(device, query('.dual-device'));
  const solo = query('.dual-solo');
  const done = query('.dual-done');
  const labels = [...panel.querySelectorAll('.dual-player-status span')];
  for (let i = 0; i < DUAL_ZONES.length; i++) {
    const zone = DUAL_ZONES[i];
    const guide = document.createElement('span');
    guide.style.left = `${zone.reachMin * 100}%`;
    guide.style.width = `${(zone.reachMax - zone.reachMin) * 100}%`;
    guide.textContent = `P${i + 1}`;
    query('.dual-zones').append(guide);
  }
  const getDetector = createDetectorLoader(loadPoseDetector);
  const tracker = createDualTracking({ send, clear, fault });
  let stream, cameraTrack, detector, running = false, pending = false, open = false;
  let session = 0, raf, vf, pacer, usesCallbacks;
  let lastFrame, lastPlaybackTime, lastFrameAt, lastDraw, lastAspect;
  let note = '';
  let fps = 0, samples = 0, rateStart = 0, inferenceMs = 0;

  // Only session transitions change these controls. Keep reflected DOM
  // attributes out of the per-sample feedback path.
  function syncControls() {
    enable.disabled = running;
    stopButton.disabled = !running;
    resetButton.disabled = !detector;
    facing.disabled = mirror.disabled = device.disabled = running;
    preview.hidden = !running;
  }

  function refresh(now = performance.now()) {
    const waiting = !pending && running && now - lastFrameAt >= DUAL_TIMING.calibrationGap;
    const message = note || (!running ? 'Camera off. Keyboard and touch are available.'
      : pending ? 'Connecting the camera and loading the pose model…'
      : tracker.needsReset ? `${tracker.reason} Return to your original sides and tap Recalibrate.`
      : waiting ? 'Waiting for fresh camera frames.'
      : tracker.reason || (tracker.independent ? 'One player at a time: each side gets camera controls once calibrated. An empty side uses touch or keyboard.'
        : !tracker.calibrated ? 'Each player: stand in your half, step back until your hips show, arms relaxed. You can ready up and play with touch meanwhile.'
        : !tracker.ready ? 'Both players relax their arms to enable camera controls.'
        : 'Both players tracked.'));
    text(status, message);
    if (open && running && !pending) {
      const slots = tracker.status;
      for (let i = 0; i < labels.length; i++) {
        const { progress, gesture, hint, visible: found } = slots[i];
        // Before calibration, say exactly what this player needs to fix.
        const calibrating = tracker.independent ? progress < 100 : !tracker.calibrated;
        const label = calibrating
          ? (progress > 0 ? `${progress}% calibrated, ${DUAL_HINTS.hold}` : DUAL_HINTS[hint] ?? DUAL_HINTS.missing)
          : found ? ACTION[gesture] : tracker.independent ? DUAL_HINTS[hint] ?? DUAL_HINTS.away : 'Out of view';
        text(labels[i], `P${i + 1} · ${label}`);
      }
    } else {
      for (const label of labels) text(label, '');
    }
  }

  function cancelCallback() {
    if (vf !== undefined) video.cancelVideoFrameCallback?.(vf);
    vf = undefined;
  }

  function stop(message = '', notify = true) {
    const wasRunning = running;
    session++;
    running = pending = false;
    cancelAnimationFrame(raf);
    cancelCallback();
    tracker.setFighting(false);
    tracker.reset();
    if (stream) {
      video.pause();
      video.srcObject = null;
      for (const track of stream.getTracks()) track.stop();
      // WebKit can retain the old MediaStream playback pipeline after a retry.
      // Keep the video stable during a session and replace it after detaching.
      const replacement = video.cloneNode(false);
      replacement.muted = true;
      video.replaceWith(replacement);
      video = replacement;
    }
    stream = cameraTrack = detector = null;
    debug?.reset?.();
    syncControls();
    getDetector.reset();
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    note = message;
    if (wasRunning && notify) fault(message || 'Camera stopped. Resume with keyboard or touch.');
    refresh();
  }

  function frameAspect(aspect) {
    if (lastAspect && Math.abs(aspect - lastAspect) > .08) {
      if (tracker.calibrated && !tracker.independent) tracker.invalid(performance.now(), 'Camera framing changed.', true);
      else tracker.reset();
    }
    if (lastAspect !== aspect) {
      lastAspect = aspect;
      preview.style.aspectRatio = String(aspect);
      canvas.height = Math.max(1, Math.round(canvas.width / aspect));
    }
  }

  function draw(readings, time) {
    if (!ctx || !open || time - lastDraw < 65) return;
    lastDraw = time;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!readings) return;
    const w = canvas.width, h = canvas.height, flipped = mirror.checked;
    ctx.lineWidth = 2;
    for (let i = 0; i < readings.length; i++) {
      const pose = readings[i]?.pose;
      if (!pose) continue;
      ctx.strokeStyle = COLOR[i];
      ctx.beginPath();
      for (const [a, b] of BONES) {
        if (!visible(pose, a, .45) || !visible(pose, b, .45)) continue;
        const left = pose[a], right = pose[b];
        ctx.moveTo((flipped ? 1 - left.x : left.x) * w, left.y * h);
        ctx.lineTo((flipped ? 1 - right.x : right.x) * w, right.y * h);
      }
      ctx.stroke();
    }
  }

  function sample(key) {
    if (!running || !detector || cameraTrack?.muted || document.hidden || video.readyState < 2 || !video.videoWidth
      || !video.videoHeight || !Number.isFinite(key) || key === lastFrame) return;
    const now = performance.now();
    debug?.camera?.();
    lastFrame = key;
    lastFrameAt = now;
    lastPlaybackTime = video.currentTime;
    if (!pacer.begin(now) || tracker.needsReset) return;
    try {
      const aspect = video.videoWidth / video.videoHeight;
      frameAspect(aspect);
      if (tracker.needsReset) { refresh(); return; }
      const result = detector.detectForVideo(video, now);
      const received = performance.now();
      inferenceMs = received - now;
      pacer.finish(inferenceMs);
      samples++;
      if (received - rateStart >= 1000) {
        fps = Math.round(samples * 1000 / (received - rateStart));
        rateStart = received;
        samples = 0;
      }
      const readings = tracker.sample(result.landmarks, aspect, mirror.checked, received, received - now);
      debug?.sample?.(now, inferenceMs, mirror.checked, aspect,
        tracker.status.map((slot, i) => ({ ...slot, pose: readings?.[i]?.pose,
          hint: tracker.reason || DUAL_HINTS[slot.hint], ready: tracker.readyFor(i), phase: tracker.phaseFor(i) })));
      draw(readings, received);
      refresh(received);
    } catch {
      stop('Tracking stopped unexpectedly. Enable the camera again or use keyboard and touch.');
    }
  }

  function polledFrame() {
    const frames = video.getVideoPlaybackQuality?.()?.totalVideoFrames;
    return frames > 0 ? frames : video.currentTime;
  }

  function watch(id) {
    if (id !== session || !running || !detector) return;
    if (!usesCallbacks) sample(polledFrame());
    else if (performance.now() - lastFrameAt >= FRAME_CALLBACK_TIMEOUT && video.currentTime > lastPlaybackTime) {
      usesCallbacks = false;
      cancelCallback();
      // Wait for another real frame after switching clocks.
      lastFrame = polledFrame();
    }
    const now = performance.now();
    if (now - lastFrameAt >= DUAL_TIMING.gap) {
      tracker.tick(now);
      debug?.lost?.(tracker.reason || 'Camera gap');
      draw(null, now);
      refresh(now);
    }
    if (id === session && running) raf = requestAnimationFrame(() => watch(id));
  }

  async function start() {
    if (running || !getState()) return;
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      note = 'Camera access requires HTTPS or localhost.';
      refresh();
      return;
    }
    const id = ++session;
    tracker.reset();
    note = '';
    running = pending = true;
    syncControls();
    fault('Camera enabled. Calibrate both players before starting or resuming.');
    refresh();
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        ...devices.constraints(facing.value), width: { ideal: 640 }, height: { ideal: 480 },
        frameRate: { ideal: 24, max: 30 }
      } });
      if (id !== session) {
        for (const track of opened.getTracks()) track.stop();
        return;
      }
      stream = opened;
      const tracks = stream.getVideoTracks();
      if (!tracks.some(track => track.readyState === 'live')) throw new Error('Camera ended');
      cameraTrack = tracks.find(track => track.readyState === 'live');
      for (const track of tracks) {
        track.addEventListener('ended', () => {
          if (id === session) stop('Camera disconnected. Enable it again or resume with keyboard and touch.');
        }, { once: true });
        track.addEventListener('mute', () => {
          if (id !== session || !detector) return;
          tracker.invalid(performance.now(), 'Camera interrupted.', true);
          refresh();
        });
      }
      await playCamera(video, stream);
      if (id !== session) return;
      void devices.refresh();
      const loaded = await getDetector(DEFAULT_MODEL, 2);
      if (id !== session) return;
      detector = loaded;
      pending = false;
      syncControls();
      pacer = createInferencePacer();
      lastFrame = null;
      lastAspect = 0;
      lastPlaybackTime = video.currentTime;
      lastFrameAt = rateStart = performance.now();
      fps = samples = inferenceMs = 0;
      lastDraw = -Infinity;
      usesCallbacks = typeof video.requestVideoFrameCallback === 'function';
      if (usesCallbacks) {
        function onFrame(_time, meta) {
          if (id !== session || !usesCallbacks) return;
          vf = video.requestVideoFrameCallback(onFrame);
          sample(meta?.presentedFrames || (meta?.mediaTime ?? video.currentTime));
        }
        vf = video.requestVideoFrameCallback(onFrame);
      }
      raf = requestAnimationFrame(() => watch(id));
      refresh();
    } catch (error) {
      if (id === session) stop(error?.name === 'NotAllowedError'
        ? 'Camera permission denied. Keyboard and touch are available.'
        : 'Camera or pose model unavailable. Try again or use keyboard and touch.');
    }
  }

  function setOpen(value) {
    if (open === value) return;
    open = value;
    panel.toggleAttribute('data-open', value);
    panel.inert = !value;
    if (value) (running ? done : enable).focus({ preventScroll: true });
    refresh();
  }

  enable.onclick = start;
  stopButton.onclick = () => stop();
  resetButton.onclick = () => {
    note = '';
    tracker.reset();
    debug?.reset?.();
    fault('Recalibrating both players.');
    refresh();
  };
  done.onclick = onClose;
  const updateMirror = () => video.classList.toggle('dual-mirrored', mirror.checked);
  mirror.onchange = updateMirror;
  facing.onchange = () => { device.value = ''; mirror.checked = facing.value === 'user'; updateMirror(); };
  show.onchange = () => video.classList.toggle('dual-private', !show.checked);
  // Remember the practice setting; switching it recalibrates both sides from scratch.
  try { solo.checked = localStorage.getItem('elementalArenaDualSolo') === '1'; } catch { /* Storage is optional. */ }
  tracker.setIndependent(solo.checked);
  solo.onchange = () => {
    try { localStorage.setItem('elementalArenaDualSolo', solo.checked ? '1' : '0'); } catch { /* Storage is optional. */ }
    tracker.setIndependent(solo.checked);
    refresh();
  };
  updateMirror();
  syncControls();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) stop('Camera stopped when the page was hidden.');
  });
  addEventListener('pagehide', () => { if (running) stop(); });
  return { panel, stop, setOpen, setFighting: tracker.setFighting,
    get open() { return open; }, get active() { return running; }, get ready() { return tracker.ready && !pending; },
    diagnostics: () => running && detector ? { fps, inferenceMs } : null,
    get label() { return running && tracker.needsReset ? 'Camera · Recalibrate' : 'Camera'; } };
}
