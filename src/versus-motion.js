import { createDualTracking, assignDualPoses } from './dual-tracking.js';
import { createDetectorLoader } from './detector-loader.js';
import { DEFAULT_MODEL, loadPoseDetector } from './motion-models.js';
import { createInferencePacer } from './motion-timing.js';

// One opt-in video stream and detector for both players. This adapter owns all
// browser resources; the pure controller never sees the DOM or media stream.
export function createVersusMotion({ send, clear, fault, getState, onChange }) {
  const panel = document.createElement('section');
  panel.className = 'dual-motion';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Shared camera controls');
  panel.innerHTML = `<details><summary>Shared camera (experimental)</summary>
    <p>Stand on separate sides, facing the camera. Keep arms inside your own zone. Lean gently to dodge; extend one arm to cast, cross wrists to shield, spread both arms for special.</p>
    <div class="dual-camera-actions">
      <label>Camera <select aria-label="Versus camera"><option value="user">Front / webcam</option><option value="environment">Rear</option></select></label>
      <label><input type="checkbox" class="dual-mirror" checked> Mirror</label>
      <label><input type="checkbox" class="dual-show" checked> Show video</label>
      <button type="button" class="dual-enable">Enable camera</button>
      <button type="button" class="dual-stop" disabled>Stop</button>
      <button type="button" class="dual-reset" disabled>Recalibrate</button>
    </div>
    <div class="dual-preview" hidden>
      <video autoplay muted playsinline aria-hidden="true"></video>
      <canvas width="320" height="180" aria-label="Two-player skeleton preview"></canvas>
      <div class="dual-zones"><span>P1 · left</span><span>P2 · right</span></div>
    </div>
    <p class="dual-status" role="status">Camera off. Keyboard and touch work normally.</p>
    <div class="dual-player-status"><span data-player="p1"></span><span data-player="p2"></span></div>
  </details>`;
  const q = s => panel.querySelector(s);
  const details = q('details'), video = q('video'), canvas = q('canvas'), preview = q('.dual-preview');
  const ctx = canvas.getContext('2d');
  const enable = q('.dual-enable'), stopButton = q('.dual-stop'), resetButton = q('.dual-reset');
  const facing = q('select'), mirror = q('.dual-mirror'), show = q('.dual-show'), status = q('.dual-status');
  const labels = [...panel.querySelectorAll('.dual-player-status span')];
  const getDetector = createDetectorLoader(loadPoseDetector);
  let stream, detector, running = false, session = 0, raf = 0, vf = 0;
  let pacer, lastFrame, lastClock, lastCallback, useCallbacks, lastDraw = 0;
  let lastAspect = 0, pending = false;
  const set = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const tracker = createDualTracking({ send, clear, fault(reason) { fault(reason); refresh(); } });
  function refresh() {
    enable.disabled = running;
    stopButton.disabled = !running;
    resetButton.disabled = !detector;
    facing.disabled = mirror.disabled = running;
    preview.hidden = !running;
    video.style.visibility = show.checked ? 'visible' : 'hidden';
    const list = tracker.status;
    labels.forEach((label, i) => {
      const s = list[i];
      set(label, running ? `P${i+1} · ${s.progress < 100 ? s.progress+'% calibrated' : s.gesture}` : '');
    });
    set(status, !running ? 'Camera off. Keyboard and touch work normally.'
      : pending ? 'Connecting camera and loading the pose model…'
      : tracker.needsReset ? 'Tracking lost or ambiguous. Both players return to their original sides, then Recalibrate.'
      : !tracker.calibrated ? 'Stand neutral in your own zone for 1.5 seconds.'
      : !tracker.ready ? 'Both players relax their arms to arm controls.'
      : 'Both players tracked. Ready to play.');
    onChange?.();
  }
  function stop(message = '', notify = true) {
    const wasRunning = running;
    session++;
    running = pending = false;
    cancelAnimationFrame(raf);
    if (vf && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(vf);
    vf = 0;
    tracker.reset();
    if (wasRunning) clear();
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    detector = null;
    getDetector.reset();
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    if (wasRunning && notify) fault(message || 'Camera stopped. Resume with keyboard or touch.');
    refresh();
    if (message) set(status, message);
  }
  function draw(poses, time) {
    if (!ctx || panel.hidden || !details.open || !preview.getClientRects().length || time-lastDraw<65) return;
    lastDraw = time;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const aspect = video.videoWidth / video.videoHeight;
    const w = canvas.width, h = canvas.height;
    const valid = assignDualPoses(poses, aspect, mirror.checked);
    for (const pose of poses || []) {
      const hip = (pose?.[23]?.x + pose?.[24]?.x)/2;
      if (!Number.isFinite(hip)) continue;
      const x = mirror.checked ? 1-hip : hip;
      ctx.strokeStyle = ctx.fillStyle = !valid ? '#eee' : x < .5 ? '#8ee6ee' : '#ff9db9';
      ctx.lineWidth = 2;
      const point = i => {
        const p = pose[i];
        return p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= .45
          ? [(mirror.checked ? 1-p.x : p.x)*w,p.y*h] : null;
      };
      for (const [a,b] of [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]]) {
        const p=point(a), r=point(b); if (!p || !r) continue;
        ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...r); ctx.stroke();
      }
    }
  }
  function sample(key) {
    if (!running || !detector || !stream || video.readyState < 2 || !video.videoHeight || key === lastFrame) return;
    const now = performance.now();
    if (!pacer.begin(now)) return;
    lastFrame = key;
    try {
      const aspect = video.videoWidth / video.videoHeight;
      if (lastAspect && Math.abs(aspect-lastAspect) > .08) {
        tracker.reset(); clear(); fault('Camera framing changed. Recalibrate both players.');
      }
      lastAspect = aspect;
      const result = detector.detectForVideo(video, now);
      const received = performance.now();
      pacer.finish(received-now);
      tracker.sample(result.landmarks, aspect, mirror.checked, received, getState() || {});
      draw(result.landmarks, received);
      refresh();
    } catch { stop('Motion tracking failed. Enable camera again or use keyboard and touch.'); }
  }
  function loop(id, time) {
    if (id !== session || !running || !detector) return;
    const clock = video.currentTime;
    if (useCallbacks && clock !== lastClock && time-lastCallback > 350) {
      useCallbacks = false;
      if (vf && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(vf);
      vf = 0;
      lastFrame = null;
    }
    lastClock = clock;
    if (!useCallbacks) sample(clock);
    tracker.tick(performance.now());
    refresh();
    if (id === session && running) raf = requestAnimationFrame(t => loop(id,t));
  }
  async function start() {
    if (running || !getState()) return;
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      set(status,'Camera requires HTTPS or localhost. Keyboard and touch remain available.');
      return;
    }
    clear();
    fault('Camera enabled. Calibrate both players before resuming.');
    const id = ++session;
    tracker.reset();
    running = pending = true;
    refresh();
    try {
      const opened = await navigator.mediaDevices.getUserMedia({audio:false,video:{
        facingMode:{ideal:facing.value},width:{ideal:640},height:{ideal:480},frameRate:{ideal:30,max:30}
      }});
      if (id !== session) { opened.getTracks().forEach(t=>t.stop()); return; }
      stream = opened;
      const tracks = stream.getVideoTracks();
      if (!tracks.some(t=>t.readyState==='live')) throw Error('Camera ended');
      for (const t of tracks) t.addEventListener('ended',()=>{if(id===session)stop('Camera disconnected.');},{once:true});
      video.srcObject = stream;
      await video.play();
      if (id !== session) return;
      detector = await getDetector(DEFAULT_MODEL,2);
      if (id !== session) return;
      pending = false;
      pacer = createInferencePacer();
      lastFrame = null; lastAspect = 0; lastClock = video.currentTime; lastCallback = performance.now();
      useCallbacks = typeof video.requestVideoFrameCallback === 'function';
      if (useCallbacks) {
        function onFrame(_time, meta) {
          if(id!==session || !useCallbacks) return;
          lastCallback = performance.now();
          vf = video.requestVideoFrameCallback(onFrame);
          sample(meta?.presentedFrames ?? meta?.mediaTime ?? video.currentTime);
        }
        vf = video.requestVideoFrameCallback(onFrame);
      }
      raf = requestAnimationFrame(t=>loop(id,t));
      refresh();
    } catch(e) {
      if(id===session)stop(e?.name==='NotAllowedError'?'Camera permission denied. Try again or use keyboard and touch.':'Camera or model unavailable. Try again or use keyboard and touch.');
    }
  }
  enable.onclick = start;
  stopButton.onclick = () => stop();
  resetButton.onclick = () => { clear(); fault('Recalibrating both players.'); tracker.reset(); refresh(); };
  mirror.onchange = () => { video.style.transform = mirror.checked ? 'scaleX(-1)' : ''; };
  mirror.onchange();
  facing.onchange = () => { mirror.checked = facing.value==='user'; mirror.onchange(); };
  show.onchange = refresh;
  document.addEventListener('visibilitychange',()=>{if(document.hidden && running)stop('Camera stopped when the page was hidden.');});
  addEventListener('pagehide',()=>{if(running)stop();});
  return {panel, details, stop, refresh, get active(){return running;},get ready(){return tracker.ready && !pending;},
    get label(){return running ? tracker.needsReset ? 'Recalibrate' : tracker.ready ? 'Camera ready' : 'Calibrating / neutral' : '';},
    resetControls(){tracker.reset();refresh();}};
}
