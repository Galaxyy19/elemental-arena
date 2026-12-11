import { $, clamp } from './shared.js';
import { DRILLS, createMotionEngine } from './motion-engine.js';

const PHASES = {
  calibrating: 'Relax your arms and hold still', rearm: 'Return to a relaxed stance', ready: 'Ready to practice',
  started: 'Movement started', progressing: 'Keep the movement smooth', range: 'Move your arms within a comfortable range',
  lost: 'Tracking unclear. Bring both arms and your torso into view', conflict: 'Two movements overlapped. Try one at a time',
  cancelled: 'Movement cancelled. Return to your starting stance', cooldown: 'Gesture complete. Relax between attempts',
  complete: 'Gesture recognized'
};

export function createMotionLab() {
  const room = $('trainingRoom'), toggle = $('motionTraining'), drill = $('trainingDrill');
  const diagnostics = $('motionDiagnostics');
  const costs = new Float32Array(90);
  const events = [];
  let engine, active = false, cursor = 0, count = 0, lastMetrics = -Infinity, latest = '', recognized = 0;

  for (const [id, item] of Object.entries(DRILLS)) drill.add(new Option(item.name, id));
  drill.value = 'sweep';

  function setText(id, text) {
    const node = $(id);
    if (node.textContent !== text) node.textContent = text;
  }

  function cue() {
    setText('trainingCue', DRILLS[drill.value].cue);
    setText('trainingSensitivityValue', $('trainingSensitivity').value);
    setText('trainingSmoothingValue', `${$('trainingSmoothing').value} ms`);
    engine?.interrupt();
  }
  drill.onchange = cue;
  $('trainingSensitivity').oninput = cue;
  $('trainingSmoothing').oninput = cue;
  cue();

  function reset() {
    engine?.reset();
    events.length = 0;
    costs.fill(0);
    count = cursor = recognized = 0;
    lastMetrics = -Infinity;
    latest = '';
    $('motionGestureHistory').replaceChildren();
    $('trainingConfidence').value = 0;
    $('trainingProgress').value = 0;
    $('trainingRange').disabled = true;
    setText('trainingPhase', 'Enable the camera to practice');
    setText('trainingResult', 'No gesture recognized yet');
    setText('trainingDepth', 'Depth unavailable');
    for (const id of ['motionDiagFps', 'motionDiagLatency', 'motionDiagConfidence', 'motionDiagGesture']) setText(id, '—');
  }

  function show(value) {
    active = value;
    if (active) engine ??= createMotionEngine();
    reset();
    room.hidden = !active;
    $('legacyMotionHelp').hidden = active;
    $('legacySensitivity').hidden = active;
    $('calProgress').hidden = active;
    toggle.setAttribute('aria-pressed', String(active));
    setText('motionTraining', active ? 'Leave training' : 'Training room');
  }

  function record(name, time) {
    if (latest === name && time - (events[events.length - 1]?.time ?? 0) < 800) return;
    latest = name;
    if (events.length === 8) events.shift();
    events.push({ name, time });
    if (diagnostics.open) drawHistory();
  }

  function drawHistory() {
    const nodes = events.slice().reverse().map(({ name }) => {
      const row = document.createElement('li');
      row.textContent = name;
      return row;
    });
    $('motionGestureHistory').replaceChildren(...nodes);
  }
  diagnostics.addEventListener('toggle', () => { if (diagnostics.open) drawHistory(); });

  function metrics(cost, fps, confidence, time) {
    if (Number.isFinite(cost)) {
      costs[cursor] = cost;
      cursor = (cursor + 1) % costs.length;
      count = Math.min(count + 1, costs.length);
    }
    if (!diagnostics.open || time - lastMetrics < 250) return;
    lastMetrics = time;
    const sorted = costs.slice(0, count).sort();
    const mean = sorted.reduce((sum, value) => sum + value, 0) / Math.max(1, count);
    setText('motionDiagLatency', count ? `${mean.toFixed(1)} ms avg · ${sorted[Math.ceil(count * .95) - 1].toFixed(1)} ms p95` : '—');
    setText('motionDiagFps', `${fps} FPS`);
    setText('motionDiagConfidence', `${Math.round(clamp(confidence, 0, 1) * 100)}%`);
    setText('motionDiagGesture', latest || '—');
  }

  function observe(input) {
    const result = engine.observe(input, { drill: drill.value,
      sensitivity: Number($('trainingSensitivity').value), smoothing: Number($('trainingSmoothing').value) });
    if (!result) return 0;
    setText('trainingPhase', result.cue || PHASES[result.phase]);
    setText('trainingDepth', result.depth ? 'World depth available' : 'Depth unavailable');
    $('trainingProgress').value = Math.round((result.progress ?? 0) * 100);
    $('trainingConfidence').value = Math.round(result.confidence * 100);
    $('trainingRange').disabled = !engine.baseline || ['lost', 'range'].includes(result.phase);
    if (result.event) {
      const name = DRILLS[result.event.id].name;
      setText('trainingResult', `${name} recognized · ${Math.round(result.event.confidence * 100)}% landmark confidence · ${++recognized} this session`);
      record(name, input.time);
    }
    return result.confidence;
  }

  $('trainingRange').onclick = () => {
    if (!engine?.beginRange(performance.now())) return;
    $('trainingRange').disabled = true;
    setText('trainingPhase', 'Move within a comfortable range for a few seconds');
  };

  return { show, reset, observe, metrics, record, get active() { return active; }, get diagnostics() { return diagnostics.open; } };
}
