// Imported only by ?motionDebug=1. No capture, storage, telemetry or combat dispatch.
import { features, visible } from './gestures.js';
import { DUAL_ZONES } from './dual-tracking.js';
import { lastCastTime, specialEvent } from './presentation.js';

const joints = [11,12,13,14,15,16,23,24];
const bones = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];
const colors = ['#87f4e5','#ffaecc'];

export function createMotionDebug() {
  const panel = document.createElement('details');
  panel.id = 'motionDebug';
  panel.style.cssText = 'position:fixed;right:max(6px,env(safe-area-inset-right));top:calc(58px + env(safe-area-inset-top));z-index:9999;background:#081321ed;color:white;font:12px/1.4 monospace;padding:7px;max-height:60vh;max-width:87vw;overflow:auto;border-radius:8px';
  panel.innerHTML = '<summary style="cursor:pointer">Motion diagnostics</summary>';
  const move = document.createElement('button');
  move.textContent = 'Switch side';
  move.style.cssText = 'font:inherit;min-height:26px;padding:2px 6px;margin:4px 0';
  move.onclick = () => {
    const left = panel.style.right !== 'auto';
    panel.style.left = left ? 'max(6px,env(safe-area-inset-left))' : 'auto';
    panel.style.right = left ? 'auto' : 'max(6px,env(safe-area-inset-right))';
  };
  panel.append(move, document.createElement('br'));
  const options = {};
  for (const name of ['Skeleton','Confidence','Trails','Zones','Timing','Actions']) {
    const label = document.createElement('label');
    label.style.cssText = 'display:inline-block;margin-right:6px';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = true;
    label.append(input, name);
    panel.append(label);
    if (name === 'Trails') panel.append(document.createElement('br'));
    options[name] = input;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 240;
  canvas.style.cssText = 'display:block;aspect-ratio:auto;width:min(310px,80vw);background:#101e31';
  const ctx = canvas.getContext('2d');
  const text = document.createElement('div');
  text.style.cssText = 'white-space:pre-wrap;width:min(310px,80vw)';
  panel.append(canvas, text);
  document.querySelector('main').append(panel);

  const trails = Array.from({ length: 4 }, () => []);
  let start, frames, captures, inferences, timing, lastDraw, costMs, latencyMs, lossCount, missing;
  let states, counts, run, lastCast, lastSpecial;
  function reset() {
    for (const trail of trails) trail.length = 0;
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    start = performance.now();
    frames = captures = inferences = costMs = latencyMs = lossCount = 0;
    timing = 'Waiting for camera';
    missing = true;
    lastDraw = -Infinity;
    states = [];
    counts = [0,0];
    run = lastCast = lastSpecial = undefined;
    text.textContent = timing;
  }
  reset();

  function lost(reason) {
    if (missing && states[0] === reason) return;
    if (!missing) lossCount++;
    missing = true;
    states = [reason];
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    trails.forEach(t => { t.length = 0; });
  }

  function drawPlayer(slot, i, mirror, aspect) {
    const pose = slot.pose;
    const x = j => (mirror ? 1 - pose[j].x : pose[j].x) * canvas.width;
    const y = j => pose[j].y * canvas.height;
    ctx.fillStyle = ctx.strokeStyle = colors[i];
    ctx.font = '13px monospace';
    ctx.lineWidth = 2;
    if (options.Zones.checked) {
      // Dashed lines show the wrist reach and height tests. Straightness,
      // the other hand, confidence and dwell still gate the actual gesture.
      const body = features(pose, aspect, mirror);
      if (body) {
        const reach = .53 * (1 + (50 - (slot.sensitivity ?? 50)) * .006);
        const span = body.torso * .48;
        ctx.save();
        ctx.setLineDash([4,4]);
        ctx.beginPath();
        for (const shoulder of [body.ls, body.rs]) {
          const side = Math.sign(shoulder.x - body.sc.x);
          const limit = (shoulder.x + side * reach * body.width) * canvas.width / aspect;
          ctx.moveTo(limit, (body.sc.y - span) * canvas.height);
          ctx.lineTo(limit, (body.sc.y + span) * canvas.height);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    if (options.Skeleton.checked) {
      ctx.beginPath();
      for (const [a,b] of bones) if (visible(pose,a,.45) && visible(pose,b,.45)) {
        ctx.moveTo(x(a), y(a));
        ctx.lineTo(x(b), y(b));
      }
      ctx.stroke();
      if (visible(pose,11)) ctx.fillText('P' + (i+1), x(11), y(11)-14);
    }
    for (const j of joints) {
      if (!options.Confidence.checked || !visible(pose,j,0)) continue;
      const confidence = Math.min(pose[j].presence ?? 1, pose[j].visibility ?? 1);
      ctx.fillStyle = confidence < .55 ? '#ff926b' : colors[i];
      ctx.fillText(String(Math.round(confidence * 100)), x(j), y(j));
    }
    for (const j of [15,16]) {
      const trail = trails[2*i+j-15];
      if (!options.Trails.checked || !visible(pose,j,.45)) { trail.length = 0; continue; }
      if (trail.length >= 12) trail.shift();
      trail.push([x(j),y(j)]);
      ctx.beginPath();
      for (const point of trail) ctx.lineTo(...point);
      ctx.stroke();
    }
  }

  function sample(time, cost, mirror, aspect, slots, bounds) {
    inferences++;
    costMs = cost;
    latencyMs = performance.now() - time;
    if (slots.every(s => !s.pose)) { lost(slots[0]?.hint || 'Pose missing'); return; }
    missing = false;
    if (!panel.open) return;
    states = slots.map((s,i) => {
      const status = s.progress < 100 ? s.progress + '% calibrated' : s.ready ? s.phase : 'wait for neutral';
      let reason = '';
      if (!s.ready || !s.pose) reason = s.hint;
      else if (s.gesture === 'uncertain') {
        const missingJoint = joints.find(j => !visible(s.pose,j,.45));
        reason = missingJoint ? 'Low confidence at joint ' + missingJoint : 'Ambiguous pose or mid-transition';
      }
      return 'P' + (i+1) + ' ' + status + ' · ' + (s.gesture || 'waiting') +
        (reason ? '\n' + reason : '');
    });
    if (!ctx || time - lastDraw < 65) return;
    lastDraw = time;
    const height = Math.min(800, Math.round(canvas.width / aspect));
    if (canvas.height !== height) canvas.height = height;
    ctx.clearRect(0,0,canvas.width,height);
    if (options.Zones.checked) {
      const lines = bounds ? [bounds.left,bounds.right] : DUAL_ZONES.flatMap(z => [z.min,z.max]);
      ctx.fillStyle = '#ffd987';
      for (const line of lines) ctx.fillRect(line * canvas.width, 0, 1, height);
    }
    slots.forEach((s,i) => drawPlayer(s,i,mirror,aspect));
  }

  function frame(now, { game, versus }) {
    frames++;
    if (versus) {
      for (const [i,p] of versus.players.entries()) counts[i] = p.castCount;
    } else if (game) {
      if (game !== run) {
        run = game;
        counts[0] = 0;
        lastCast = lastSpecial = undefined;
      }
      const cast = lastCastTime(game), spell = specialEvent(game);
      if (cast !== undefined && cast !== lastCast) counts[0]++;
      if (spell && spell !== lastSpecial) counts[0]++;
      lastCast = cast;
      lastSpecial = spell;
    }
    if (now - start < 500) return;
    const rate = count => Math.round(count * 1000 / (now - start));
    timing = 'FPS camera ' + rate(captures) + ' · infer ' + rate(inferences) + ' · rAF ' + rate(frames);
    frames = captures = inferences = 0;
    start = now;
    if (!panel.open) return;
    const lines = [...states];
    if (options.Timing.checked) {
      lines.push(timing, 'Inference ' + costMs.toFixed(1) + ' ms · process ' + latencyMs.toFixed(1) + ' ms');
      const arena = document.getElementById('arena3d');
      if (!arena.hidden) lines.push('3D draw FPS ' + (arena.dataset.renderFps ?? '—'));
    }
    if (options.Actions.checked) lines.push('Losses ' + lossCount + ' · Spells (all inputs) ' +
      counts.slice(0, versus ? 2 : 1).join(' / '));
    text.textContent = lines.join('\n');
  }

  panel.ontoggle = () => {
    if (!panel.open) {
      trails.forEach(t => { t.length = 0; });
      ctx?.clearRect(0,0,canvas.width,canvas.height);
    }
  };
  return { frame, sample, lost, reset, camera() { captures++; } };
}
