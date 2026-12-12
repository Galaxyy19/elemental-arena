import { clamp, lanes } from './shared.js';
import { collectArrivals, createCombatant, spendShield, updateShield, usePerfectBlock } from './combat-core.js';
import { PLAYER_IDS, VERSUS_ACTIONS, VERSUS_BALANCE as B, VERSUS_RULES } from './versus-rules.js';

const STEP = 1 / 60;
const FEEDBACK_SECONDS = .65;
const CENTER_MASK = 1 << 1;
const actionSources = () => Object.fromEntries(VERSUS_ACTIONS.map(action => [action, new Set()]));

function makePlayer(id, element, rules) {
  return {
    ...createCombatant({ id, element, health: rules.health, shield: rules.shield }),
    ready: false, wins: 0, moveCooldown: 0, shieldRearm: 0, burn: 0, burnDps: 0, slow: 0,
    feedback: '', feedbackTime: 0, feedbackCount: 0, castFlash: 0, castCount: 0, castKind: '',
    input: { held: actionSources(), pressed: actionSources() }
  };
}

export function createVersusMatch(overrides = {}) {
  const rules = { ...VERSUS_RULES, ...overrides };
  const winsNeeded = Math.ceil(rules.bestOf / 2);
  const players = PLAYER_IDS.map((id, i) => makePlayer(id, i ? 'water' : 'fire', rules));
  const byId = new Map(players.map(player => [player.id, player]));
  const state = {
    mode: 'versus', rules, players, phase: 'setup', paused: false,
    round: 1, remaining: rules.roundSeconds, phaseTime: 0, time: 0, winner: null, result: null, shots: []
  };
  const arrivals = [];
  let accumulator = 0;

  function clearInputs() {
    for (const player of players) {
      for (const action of VERSUS_ACTIONS) {
        player.input.held[action].clear();
        player.input.pressed[action].clear();
      }
      player.block = false;
      player.blockAge = Infinity;
    }
  }

  function clearSource(source) {
    for (const player of players) {
      const { held, pressed } = player.input;
      for (const action of VERSUS_ACTIONS) {
        held[action].delete(source);
        pressed[action].delete(source);
      }
      if (player.block && !held.shield.size && !pressed.shield.size) {
        player.block = false;
        player.blockAge = Infinity;
      }
    }
  }

  function select(id, element) {
    const player = byId.get(id);
    if (state.phase !== 'setup' || !player || player.ready || !Object.prototype.hasOwnProperty.call(B.elements, element)) return false;
    player.element = element;
    return true;
  }

  function ready(id, value) {
    const player = byId.get(id);
    if (state.phase !== 'setup' || !player) return false;
    player.ready = Boolean(value);
    if (players.every(p => p.ready)) startRound();
    return true;
  }

  function setAction(id, action, down, source = 'direct') {
    const input = byId.get(id)?.input;
    if (!input || !VERSUS_ACTIONS.includes(action)) return false;
    const sources = input.held[action];
    if (!down) return sources.delete(source);
    if (state.phase !== 'fight' || state.paused || sources.has(source)) return false;
    const queued = input.pressed[action];
    if (!sources.size || queued.size) queued.add(source);
    sources.add(source);
    return true;
  }

  function startRound() {
    clearInputs();
    state.shots.length = 0;
    state.remaining = rules.roundSeconds;
    state.time = 0;
    state.phase = 'countdown';
    state.phaseTime = rules.countdownSeconds;
    for (const p of players) {
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.lane = 1;
      p.x = lanes[1];
      p.cd = p.dodge = p.hit = p.charge = p.perfect = 0;
      p.burn = p.burnDps = p.slow = p.moveCooldown = p.shieldLock = p.shieldRearm = 0;
      p.feedbackTime = p.castFlash = 0;
      p.feedback = p.castKind = '';
    }
  }

  function resetMatch(elements) {
    if (state.phase !== 'finished') return false;
    accumulator = 0;
    state.round = 1;
    state.winner = state.result = null;
    for (const p of players) {
      p.wins = 0;
      p.ready = !elements;
    }
    startRound();
    if (elements) state.phase = 'setup';
    return true;
  }

  function pause(value = !state.paused) {
    if (state.phase === 'setup' || state.phase === 'finished' || state.paused === value) return false;
    state.paused = value;
    accumulator = 0;
    clearInputs();
    return true;
  }

  function charge(player, amount) {
    player.charge = clamp(player.charge + amount * player.focus, 0, 100);
  }

  function feedback(player, message) {
    player.feedback = message;
    player.feedbackCount++;
    player.feedbackTime = FEEDBACK_SECONDS;
  }

  function prepare(player) {
    const { held, pressed } = player.input;
    const slowed = player.slow > 0 ? B.slowRate : 1;
    player.slow = Math.max(0, player.slow - STEP);
    player.cd = Math.max(0, player.cd - STEP * slowed);
    player.moveCooldown = Math.max(0, player.moveCooldown - STEP * slowed);
    player.dodge = Math.max(0, player.dodge - STEP);
    player.hit = Math.max(0, player.hit - STEP);
    player.feedbackTime = Math.max(0, player.feedbackTime - STEP);
    player.castFlash = Math.max(0, player.castFlash - STEP);
    player.shieldRearm = Math.max(0, player.shieldRearm - STEP);
    const step = Number(pressed.right.size > 0) - Number(pressed.left.size > 0);
    if (step && player.moveCooldown <= 0) {
      const lane = clamp(player.lane + step, 0, lanes.length - 1);
      if (lane !== player.lane) {
        player.lane = lane;
        player.dodge = B.dodge;
        player.moveCooldown = B.moveCooldown;
      }
    }
    player.x += (lanes[player.lane] - player.x) * Math.min(1, STEP * 18);
    const wantsShield = held.shield.size > 0 || pressed.shield.size > 0;
    const canRaise = player.shieldRearm <= 0 && player.shieldLock <= 0 && player.shield > B.shieldRaiseCost;
    const raises = wantsShield && !player.block && canRaise;
    if (raises) {
      player.blockAge = 0;
      spendShield(player, B.shieldRaiseCost, B.shieldBreak);
      player.shieldRearm = B.shieldRearm;
    }
    updateShield(player, wantsShield && (player.block || raises), STEP,
      wantsShield ? 0 : B.shieldRecovery, B.shieldDrain, B.shieldBreak);
  }

  function launch(player, opponent) {
    const { held, pressed } = player.input;
    const special = pressed.special.size > 0 && player.charge >= 100;
    const cast = player.cd <= 0 && (held.cast.size > 0 || pressed.cast.size > 0);
    for (const action of VERSUS_ACTIONS) pressed[action].clear();
    if (player.block || (!special && !cast)) return;
    const element = B.elements[player.element];
    const spell = special ? element.special : element.basic;
    player.cd = element.basic.cooldown * player.haste;
    player.castFlash = special ? .32 : .16;
    player.castCount++;
    player.castKind = special ? 'special' : 'cast';
    if (special) {
      player.charge = 0;
      if (spell.restore) player.shield = Math.min(player.maxShield, player.shield + spell.restore);
    } else charge(player, B.castCharge * element.basic.cooldown / .65);
    let laneMask = 1 << opponent.lane;
    if (spell.spread) laneMask |= opponent.lane === 1 ? 1 << (player.lane === 2 ? 2 : 0) : CENTER_MASK;
    state.shots.push({
      ownerId: player.id, targetId: opponent.id, element: player.element, special,
      fromX: player.x, lane: opponent.lane, laneMask, life: 0, duration: spell.travel,
      damage: spell.damage * player.power, burn: spell.burn, burnDps: spell.burnDps, slow: spell.slow
    });
  }

  function impact(shot) {
    const owner = byId.get(shot.ownerId);
    const target = byId.get(shot.targetId);
    if (!(shot.laneMask & (1 << target.lane)) || target.dodge > 0) {
      charge(target, B.dodgeCharge);
      feedback(target, 'Dodge');
      return;
    }
    if (target.block && target.shield > 0) {
      if (usePerfectBlock(target, B.perfectWindow)) {
        spendShield(target, B.perfectCost, B.shieldBreak);
        charge(target, B.perfectCharge);
        feedback(target, 'Perfect block');
        return;
      }
      spendShield(target, B.shieldHitCost, B.shieldBreak);
      target.hp = Math.max(0, target.hp - Math.ceil(shot.damage * B.elements[target.element].shieldChip));
      charge(target, B.blockCharge);
      feedback(target, 'Blocked');
      return;
    }
    target.hp = Math.max(0, target.hp - shot.damage);
    target.hit = .23;
    if (!shot.special) charge(owner, B.hitCharge);
    if (shot.burn && (target.burn <= 0 || shot.burnDps >= target.burnDps)) {
      target.burn = Math.max(target.burn, shot.burn);
      target.burnDps = shot.burnDps;
    }
    if (shot.slow) target.slow = Math.max(target.slow, shot.slow);
    feedback(target, `−${Math.round(shot.damage)}`);
  }

  function endRound(winner, reason) {
    state.result = { winner: winner?.id ?? null, reason, round: state.round };
    if (winner) winner.wins++;
    clearInputs();
    state.shots.length = 0;
    if (winner?.wins >= winsNeeded) {
      state.phase = 'finished';
      state.winner = winner.id;
    } else {
      state.phase = 'between';
      state.phaseTime = rules.roundBreakSeconds;
    }
  }

  function tick() {
    if (state.phase === 'countdown' || state.phase === 'between') {
      state.phaseTime = Math.max(0, state.phaseTime - STEP);
      if (state.phaseTime > 1e-8) return;
      if (state.phase === 'countdown') {
        clearInputs();
        state.phase = 'fight';
        state.result = null;
      } else {
        if (state.result.winner) state.round++;
        startRound();
      }
      return;
    }
    if (state.phase !== 'fight') return;
    const [a, b] = players;
    state.time += STEP;
    state.remaining = Math.max(0, state.remaining - STEP);

    // Both players take their movement, defense, and launch decisions from this tick.
    // No lethal hit can suppress the other player's attack or its already locked lane.
    prepare(a);
    prepare(b);
    collectArrivals(state.shots, arrivals, STEP);
    launch(a, b);
    launch(b, a);
    for (const player of players) {
      player.hp = Math.max(0, player.hp - Math.min(player.burn, STEP) * player.burnDps);
      player.burn = Math.max(0, player.burn - STEP);
    }
    for (const shot of arrivals) impact(shot);
    arrivals.length = 0;

    if (a.hp === 0 || b.hp === 0) {
      endRound(a.hp === b.hp ? null : a.hp > 0 ? a : b, 'knockout');
    } else if (state.remaining <= 1e-8) {
      state.remaining = 0;
      const difference = a.hp / a.maxHp - b.hp / b.maxHp;
      endRound(difference === 0 ? null : difference > 0 ? a : b, 'time');
    }
  }

  function update(dt) {
    if (state.paused || state.phase === 'setup' || state.phase === 'finished' || !Number.isFinite(dt) || dt <= 0) return;
    accumulator += dt;
    while (accumulator + 1e-8 >= STEP) {
      accumulator -= STEP;
      tick();
      if (state.phase === 'finished') {
        accumulator = 0;
        break;
      }
    }
  }

  return { state, select, ready, setAction, clearInputs, clearSource, pause, update,
    rematch: () => resetMatch(false), changeElements: () => resetMatch(true) };
}
