import { $ } from './shared.js';
import { createVersusMotion } from './versus-motion.js';
import { E } from './rules.js';
import { createVersusMatch } from './versus.js';
import { bindingLabel, createVersusBindings } from './versus-bindings.js';
import { PLAYER_IDS, VERSUS_ACTIONS, VERSUS_RULES } from './versus-rules.js';

const STORAGE = 'elementalArenaVersusKeys';
const ACTION_LABEL = { left: '←', right: '→', cast: 'Cast', shield: 'Shield', special: 'Special' };
const ACTION_NAME = { ...ACTION_LABEL, left: 'Move left', right: 'Move right' };
const PLAYER_NAME = { p1: 'Player 1', p2: 'Player 2' };

function savedKeys() {
  try { return JSON.parse(localStorage.getItem(STORAGE)); }
  catch { return null; }
}

function text(node, value) {
  const label = String(value);
  if (node.textContent !== label) node.textContent = label;
}

function meter(node, value, max) {
  if (node.max !== max) node.max = max;
  const rounded = Math.ceil(value);
  if (node.value !== rounded) node.value = rounded;
}

function controlButton(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  return button;
}

export function createVersusUI({ debug, enter, leave, stopMotion, playSound }) {
  const screen = document.querySelector('.game-screen');
  const bindings = createVersusBindings(savedKeys());
  const setup = $('versusSetup'), hud = $('versusHud'), overlay = $('versusOverlay');
  const controls = $('versusControls'), pause = $('versusPause');
  const keyPanel = $('versusBindings'), keyStatus = $('versusKeyStatus');
  const actionBar = $('versusOutcomeActions');
  text($('versusRules'), `Best of ${VERSUS_RULES.bestOf} · ${VERSUS_RULES.roundSeconds}-second rounds · Classic 2D`);
  let match, capture, previousPhase, previousPaused, cameraNotice = '';
  const keys = new Map();
  const motion = createVersusMotion({
    debug,
    send: (...args) => match?.setAction(...args),
    clear: source => match?.clearSource(source),
    fault: reason => {
      if (!match) return;
      cameraNotice = reason;
      if (match.state.phase === 'setup') {
        for (const player of match.state.players) match.ready(player.id, false);
      } else togglePause(true);
    },
    getState: () => match?.state,
    onClose: closeCamera
  });
  setup.parentElement.append(motion.panel);
  const cameraBadge = controlButton('Camera');
  cameraBadge.id = 'versusCamera';
  cameraBadge.hidden = true;
  cameraBadge.setAttribute('aria-controls', 'versusCameraPanel');
  cameraBadge.setAttribute('aria-expanded', 'false');
  motion.panel.id = 'versusCameraPanel';
  pause.before(cameraBadge);
  cameraBadge.onclick = () => motion.open ? closeCamera() : openCamera();
  const setupCamera = controlButton('Shared camera');
  setupCamera.onclick = openCamera;
  $('versusSetupBack').before(setupCamera);

  const rows = PLAYER_IDS.map((id, i) => {
    const name = PLAYER_NAME[id];
    const pick = document.createElement('section');
    pick.className = 'versus-pick';
    pick.dataset.player = id;
    pick.innerHTML = `<label><strong>${name}</strong><select aria-label="${name} element"></select></label>`;
    const select = pick.querySelector('select');
    for (const [element, info] of Object.entries(E)) select.add(new Option(info.name, element));
    select.addEventListener('change', () => { match?.select(id, select.value); sync(); });
    const ready = controlButton('Ready');
    ready.className = 'versus-ready';
    ready.setAttribute('aria-label', `${name} ready`);
    ready.addEventListener('click', () => { if (!match) return; match.ready(id, !match.state.players[i].ready); sync(); });
    pick.append(ready);
    $('versusPicks').append(pick);

    const card = $(`versusPlayer${i + 1}`);
    card.dataset.player = id;
    card.innerHTML = `<div class="versus-player-name"><strong>${name}</strong><span></span><small></small></div>
      <div class="versus-meter health"><span>HP</span><progress aria-label="${name} health"></progress><b></b></div>
      <div class="versus-meter shield"><span>Shield</span><progress aria-label="${name} shield"></progress></div>
      <div class="versus-meter charge"><span>Special</span><progress max="100" aria-label="${name} special charge"></progress></div>`;

    const group = document.createElement('div');
    group.className = 'versus-control-group';
    group.dataset.player = id;
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', `${name} controls`);
    const heading = document.createElement('strong');
    heading.textContent = name;
    group.append(heading);
    const actionKeys = document.createElement('div');
    actionKeys.className = 'versus-action-keys';
    group.append(actionKeys);
    controls.append(group);

    const keyGroup = document.createElement('div');
    keyGroup.className = 'versus-key-group';
    const keyHeading = document.createElement('strong');
    keyHeading.textContent = name;
    keyGroup.append(keyHeading);
    $('versusKeyRows').append(keyGroup);

    const buttons = VERSUS_ACTIONS.map(action => {
      const button = controlButton(ACTION_LABEL[action]);
      const key = document.createElement('kbd');
      button.append(key);
      button.dataset.versusAction = action;
      button.setAttribute('aria-label', `${name} ${ACTION_NAME[action]}`);
      actionKeys.append(button);
      addHoldEvents(button, id, action);
      const bind = controlButton('');
      bind.dataset.versusBind = action;
      bind.dataset.player = id;
      bind.addEventListener('click', () => {
        capture = { id, action };
        text(keyStatus, `Press a key for ${name} · ${ACTION_NAME[action]}`);
      });
      keyGroup.append(bind);
      return { action, button, key, bind };
    });
    return {
      id, select, ready, card, buttons, element: card.querySelector('.versus-player-name span'),
      wins: card.querySelector('small'), hp: card.querySelector('.health b'),
      health: card.querySelector('.health progress'), shield: card.querySelector('.shield progress'),
      charge: card.querySelector('.charge progress'), lastCast: 0, lastFeedback: 0
    };
  });

  function addHoldEvents(button, id, action) {
    const send = (down, source) => match?.setAction(id, action, down, source);
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      if (send(true, event.pointerId)) button.setPointerCapture(event.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => send(false, event.pointerId));
    }
    for (const type of ['keydown', 'keyup']) {
      button.addEventListener(type, event => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) send(type === 'keydown', 'button');
      });
    }
    button.addEventListener('blur', () => send(false, 'button'));
    button.addEventListener('click', event => {
      if (event.detail !== 0) return;
      send(true, 'activate');
      send(false, 'activate');
    });
  }

  function syncBindings() {
    for (const { id, buttons } of rows) {
      for (const { action, key, bind } of buttons) {
        const label = bindingLabel(bindings.bindings[id][action]);
        text(key, label);
        text(bind, `${ACTION_NAME[action]} · ${label}`);
      }
    }
  }

  function saveKeys() {
    try { localStorage.setItem(STORAGE, JSON.stringify(bindings.bindings)); }
    catch { /* Storage is optional. */ }
    syncBindings();
  }

  function start() {
    if (match || !enter()) return;
    stopMotion();
    match = createVersusMatch();
    motion.panel.hidden = false;
    cameraNotice = '';
    screen.toggleAttribute('data-versus', true);
    $('motionToggle').hidden = true;
    previousPhase = previousPaused = undefined;
    for (const row of rows) row.lastCast = row.lastFeedback = 0;
    keyPanel.open = false;
    capture = null;
    text(keyStatus, '');
    sync();
  }

  function exit() {
    if (!match) return;
    motion.stop('', false);
    motion.setOpen(false);
    motion.panel.hidden = true;
    cameraBadge.hidden = true;
    cameraBadge.setAttribute('aria-expanded', 'false');
    match.clearInputs();
    match = capture = null;
    keys.clear();
    screen.removeAttribute('data-versus');
    $('motionToggle').hidden = false;
    setup.hidden = hud.hidden = overlay.hidden = pause.hidden = controls.hidden = true;
    leave();
  }

  function openCamera() {
    if (!match || match.state.phase === 'finished') return;
    capture = null;
    togglePause(true);
    motion.setOpen(true);
    cameraBadge.setAttribute('aria-expanded', 'true');
  }

  function closeCamera() {
    motion.setOpen(false);
    cameraBadge.setAttribute('aria-expanded', 'false');
    if (match?.state.paused && !$('versusResume').disabled) $('versusResume').focus({ preventScroll: true });
    else cameraBadge.focus({ preventScroll: true });
  }

  function togglePause(value) {
    if (match?.pause(value)) {
      keys.clear();
      if (!match.state.paused) cameraNotice = '';
      sync();
    }
  }

  function sync() {
    if (!match) return;
    const { phase, paused, players, phaseTime, remaining, round, result, winner } = match.state;
    const changed = phase !== previousPhase || paused !== previousPaused;
    const selecting = phase === 'setup';
    const fighting = phase === 'fight' && !paused;
    const finished = phase === 'finished';
    motion.setFighting(fighting);
    if (finished && motion.active) {
      motion.stop('', false);
      motion.setOpen(false);
    }
    if (cameraBadge.hidden !== finished) cameraBadge.hidden = finished;
    text(cameraBadge, motion.label);
    // The camera is never required to play: players can ready up and resume while it is
    // still calibrating or after a tracking fault. Camera actions stay off until both
    // players are calibrated and neutral, and after a fault until Recalibrate.
    for (const row of rows) if (row.ready.disabled) row.ready.disabled = false;
    if ($('versusResume').disabled) $('versusResume').disabled = false;
    if (changed) {
      setup.hidden = !selecting;
      hud.hidden = selecting;
      overlay.hidden = selecting || fighting;
      controls.hidden = selecting || finished;
      pause.hidden = selecting || finished;
      text(pause, paused ? 'Resume' : 'Pause');
      actionBar.hidden = !paused && !finished;
      $('versusResume').hidden = !paused;
      $('versusRematch').hidden = $('versusEdit').hidden = !finished;
      overlay.toggleAttribute('data-passive', !paused && !finished);
      for (const row of rows) for (const { button } of row.buttons) button.disabled = !fighting;
      if (selecting) rows[0].select.focus({ preventScroll: true });
      else if (paused) $('versusResume').focus({ preventScroll: true });
      else if (finished) $('versusRematch').focus({ preventScroll: true });
      else if (document.activeElement?.closest('#versusSetup, #versusOverlay')) pause.focus({ preventScroll: true });
      if (!selecting) capture = null;
      if (!fighting) keys.clear();
      previousPhase = phase;
      previousPaused = paused;
    }
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], player = players[i];
      if (selecting) {
        if (row.select.value !== player.element) row.select.value = player.element;
        if (row.select.disabled !== player.ready) row.select.disabled = player.ready;
        const pressed = String(player.ready);
        if (row.ready.getAttribute('aria-pressed') !== pressed) row.ready.setAttribute('aria-pressed', pressed);
        text(row.ready, player.ready ? 'Ready ✓' : 'Ready');
        continue;
      }
      text(row.element, E[player.element].name);
      text(row.wins, `${player.wins} ${player.wins === 1 ? 'win' : 'wins'}`);
      text(row.hp, Math.ceil(player.hp));
      meter(row.health, player.hp, player.maxHp);
      meter(row.shield, player.shield, player.maxShield);
      meter(row.charge, player.charge, 100);
      row.card.toggleAttribute('data-charged', player.charge >= 100);
      for (const { action, button } of row.buttons) {
        if (action === 'special') {
          const disabled = !fighting || player.charge < 100;
          if (button.disabled !== disabled) button.disabled = disabled;
        }
        button.classList.toggle('active', fighting && player.input.held[action].size > 0);
      }
      if (player.castCount !== row.lastCast) playSound(player.castKind, player.element);
      if (player.feedbackCount !== row.lastFeedback && player.feedback === 'Perfect block') playSound(player.feedback);
      row.lastCast = player.castCount;
      row.lastFeedback = player.feedbackCount;
    }
    if (selecting) return;
    text($('versusRound'), `Round ${round}`);
    const seconds = Math.ceil(remaining);
    text($('versusClock'), `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    if (fighting) return;
    let title, detail = '';
    if (paused) {
      title = 'Versus paused';
      detail = cameraNotice;
    }
    else if (finished) {
      title = `${PLAYER_NAME[winner]} wins the match`;
      detail = `${players[0].wins}–${players[1].wins} · ${result.reason === 'time' ? 'Time expired' : 'Knockout'}`;
    } else if (phase === 'between') {
      title = result.winner ? `${PLAYER_NAME[result.winner]} wins round ${result.round}` : 'Round tied';
      detail = result.winner ? (result.reason === 'time' ? 'Time expired' : 'Knockout') : 'Replay this round';
    } else {
      title = Math.max(1, Math.ceil(phaseTime));
      detail = `Round ${round}`;
    }
    text($('versusMessage'), title);
    text($('versusDetail'), detail);
  }

  $('versusMode').addEventListener('click', start);
  $('versusSetupBack').addEventListener('click', exit);
  $('versusBack').addEventListener('click', exit);
  pause.addEventListener('click', () => togglePause());
  $('versusResume').addEventListener('click', () => togglePause(false));
  $('versusRematch').addEventListener('click', () => { match?.rematch(); sync(); });
  $('versusEdit').addEventListener('click', () => { match?.changeElements(); sync(); });
  $('versusDefaultKeys').addEventListener('click', () => {
    bindings.reset();
    capture = null;
    text(keyStatus, 'Default keys restored.');
    saveKeys();
  });
  keyPanel.addEventListener('toggle', () => {
    if (!keyPanel.open && capture) {
      capture = null;
      text(keyStatus, '');
    }
  });
  addEventListener('keydown', event => {
    if (!match || event.altKey || event.ctrlKey || event.metaKey) return;
    if (motion.open) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closeCamera();
      }
      return;
    }
    if (capture) {
      event.preventDefault();
      if (event.repeat) return;
      const error = event.code === 'Escape' ? '' : bindings.bind(capture.id, capture.action, event.code);
      if (error) { text(keyStatus, error); return; }
      text(keyStatus, event.code === 'Escape' ? 'Key change cancelled.' : 'Key assigned.');
      capture = null;
      saveKeys();
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (match.state.phase === 'setup') exit();
      else togglePause();
      return;
    }
    const owner = bindings.owner(event.code);
    if (!owner || match.state.phase === 'setup' || match.state.phase === 'finished') return;
    event.preventDefault();
    if (event.repeat || keys.has(event.code)) return;
    if (match.setAction(owner.id, owner.action, true, event.code)) keys.set(event.code, owner);
  });
  addEventListener('keyup', event => {
    const owner = keys.get(event.code);
    if (!owner) return;
    match?.setAction(owner.id, owner.action, false, event.code);
    keys.delete(event.code);
  });
  addEventListener('blur', () => togglePause(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });
  syncBindings();

  return {
    get state() { return match?.state; },
    // Lets the 3D renderer give the shared camera's pose inference priority.
    get cameraActive() { return motion.active; },
    cameraDiagnostics: motion.diagnostics,
    update(dt) {
      if (!match) return;
      match.update(Math.min(dt, .25));
      sync();
    }
  };
}
