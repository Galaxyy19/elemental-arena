import {
  raiseGuard, breakGuard, protecting, playerContact, recordBlend, recordBossImpact, recordCast,
  recordBuddyAttack, recordChain, recordImpact, recordMoment, recordSpecial
} from './presentation.js';
import { createGameAudio } from './audio.js';
import { readSoundSettings, saveSoundSettings } from './sound-settings.js';
import { createCombatStepper } from './frame-clock.js';
import { BLENDS, BLEND_WAVE, BLEND_COOLDOWN, blendDamage, blendOptions, blendVictims, selectBlend } from './blends.js';
import { BUDDIES, BUDDY_WAVE, buddyAttackSummary, buddyProfile, buddyTargets, chooseBuddy } from './buddies.js';
import { BOSS_BUDGET, BOSS_DIFFICULTIES, BOSS_FORMS, BOSS_MOVES, BOSS_NAME,
  beginAwakening, makeColossus, tickColossus } from './boss.js';
import { $, clamp, lanes, playerY as py } from './shared.js';
import { E, D, SPECIALS, buyWithSpirits, enemySpirits, spiritSkills, waveSpirits } from './rules.js';
import { SKILL_GROUP, skillReadout } from './shop-display.js';
import { collectArrivals, createCombatant, spendShield, updateShield, usePerfectBlock } from './combat-core.js';
let chosen = 'fire', state = 'mode', game = null, held = new Set(), blocks = new Set();
let shopBetweenWaves = false;
let bossLoadout;
let best = 0, difficulty = 'normal', soundOn = false;
let motionHoldUntil = 0;
const MOTION_HOLD_MS = 150;
const finishedShots = [];
const simulation = createCombatStepper();
const audio = createGameAudio();
const { tone } = audio;
// Sound is off until the player turns it on; their choice and volumes are remembered.
const soundSettings = readSoundSettings();
audio.setVolume(soundSettings);

function readBest() {
  try {
    best = Number(localStorage.getItem('elementalArenaBest2:'+difficulty)) || 0
  } catch {
    best = 0
  }
  $('best').textContent = best
}
readBest();
$('difficulty').onchange = () => {
  difficulty = $('difficulty').value;
  readBest()
};
function showSound() {
  $('sound').textContent = soundOn ? 'Sound on': 'Sound off';
  $('sound').setAttribute('aria-pressed', String(soundOn));
}
soundOn = soundSettings.on;
audio.setEnabled(soundOn);
showSound();
$('sound').onclick = () => {
  soundOn = !soundOn;
  audio.setEnabled(soundOn);
  showSound();
  soundSettings.on = soundOn;
  saveSoundSettings(soundSettings);
  if (soundOn) tone(440, .12)
};
// Volume sliders (0–100). Letting go of Master or Effects plays a sample at the new level.
for (const [id, key] of [['volumeMaster', 'master'], ['volumeEffects', 'effects'], ['volumeMusic', 'music']]) {
  const slider = $(id);
  slider.value = Math.round(soundSettings[key] * 100);
  slider.oninput = () => {
    soundSettings[key] = Number(slider.value) / 100;
    audio.setVolume(soundSettings);
    saveSoundSettings(soundSettings);
  };
  if (key !== 'music') slider.onchange = () => { if (soundOn) audio.spell([chosen], 'impact'); };
}

function gainCharge(n) {
  const before = game.charge;
  game.charge = clamp(game.charge+n*game.focus, 0, 100)
  if (before < 100 && game.charge >= 100) audio.specialReady();
}

const stage = document.querySelector('.stage');

const rnd = (a, b) => a+Math.random()*(b-a);

const say = s => {
  $('hint').textContent = s;
  $('live').textContent = s
};
for (const [k, e] of Object.entries(E)) {
  let b = document.createElement('button');
  b.className = 'element';
  b.style.setProperty('--color', e.color);
  b.dataset.element = k;
  b.innerHTML = `<span class="glyph" aria-hidden="true">${e.glyph}</span><strong>${e.name}</strong><small>${e.role}</small>`;
  b.setAttribute('aria-pressed', String(k === chosen));
  b.onclick = () => select(k);
  $('choices').append(b)
}

function select(k) {
  chosen = k;
  if (game) game.element = k;
  const e = E[k];
  document.documentElement.style.setProperty('--accent', e.color);
  $('selectedName').textContent = e.name+' / '+e.title;
  $('selectedDesc').textContent = e.desc;
  $('loadout').textContent = 'Special: '+SPECIALS[k][0].name+' · '+e.role;
  document.querySelectorAll('.element').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.element === k)));
  if (state === 'upgrade' && game.mode === 'boss') {
    if (game.blend && !BLENDS[game.blend].elements.includes(k)) game.blend = null;
    renderSpiritShop();
    document.querySelector(`[data-element="${k}"]`).focus({ preventScroll: true });
    hud();
  }
}

function createRun(mode = 'waves') {
  const boss = mode === 'boss';
  return {
    ...createCombatant({ element: chosen }), mode, wave: 1, score: 0, time: 0,
    combo: 0, kills: 0, spirits: boss ? BOSS_BUDGET : 0, specialFx: 0,
    blend: null, blendUnlocked: boss, blendCooldown: 0,
    buddy: null, buddyLevel: 0, buddyUnlocked: boss, buddyTimer: 0,
    enemies: [], shots: [], fx: [], texts: [],
    spawnLeft: 0, spawnTimer: 0, breakTimer: -1, waveText: 0
  };
}

function start() {
  game = createRun();
  launch();
}

function launch() {
  simulation.reset();
  difficulty = $('difficulty').value;
  readBest();
  state = 'play';
  $('modeMenu').hidden = true;
  $('menu').hidden = true;
  $('end').hidden = true;
  delete $('end').dataset.outcome;
  $('upgrade').hidden = true;
  $('pause').disabled = false;
  $('pause').textContent = 'Pause';
  $('pause').setAttribute('aria-label', 'Pause game');
  held.clear();
  blocks.clear();
  if (game.mode === 'boss') {
    game.enemies.push(makeColossus(game.bossDifficulty));
    say(`Face the ${BOSS_NAME}. Watch for marked lanes and shield the arena-wide blast.`);
  } else newWave();
  hud();
  $('pause').focus();
  tone(330, .15)
}

function startBoss(save = true) {
  if (save) {
    const { maxHp, upgrades, spirits, spiritPurchases, power, haste, guard, focus, mastery,
      specialLevel, blend, buddy, buddyLevel, buddyTimer, bossDifficulty } = game;
    bossLoadout = { maxHp, upgrades, spirits, spiritPurchases: { ...spiritPurchases }, power, haste, guard,
      focus, mastery, specialLevel, blend, buddy, buddyLevel, buddyTimer, bossDifficulty };
  }
  game = freshBossBuild(bossLoadout);
  launch();
}

function freshBossBuild(loadout) {
  const build = createRun('boss');
  build.bossDifficulty = $('bossDifficulty').value;
  if (loadout) Object.assign(build, loadout, { hp: loadout.maxHp, spiritPurchases: { ...loadout.spiritPurchases } });
  return build;
}

function prepareBoss(loadout) {
  game = freshBossBuild(loadout);
  $('bossDifficulty').value = game.bossDifficulty;
  updateBossDifficulty();
  $('modeMenu').hidden = true;
  $('menu').hidden = true;
  $('end').hidden = true;
  showSpiritShop('Build for Boss Battle', 'Pick your element, then build for the duel.', 'Fight boss', true);
}

function updateBossDifficulty() {
  if (game?.mode !== 'boss') return;
  game.bossDifficulty = $('bossDifficulty').value;
  const { hp, damage } = BOSS_DIFFICULTIES[game.bossDifficulty];
  const pace = { easy: 'longer warnings', normal: 'standard warnings', hard: 'shorter warnings' }[game.bossDifficulty];
  setText($('bossDifficultyDetail'), `${hp.toLocaleString()} HP · ${Math.round(damage * 100)}% damage · ${pace}`);
}

function newWave() {
  let g = game;
  g.bossWave = g.wave%5 === 0;
  g.spawnLeft = g.bossWave ? 1: Math.min(12, 2+g.wave);
  g.spawnTimer = .18;
  g.breakTimer = -1;
  g.waveText = 2;
  g.shield = 100;
  g.shieldLock = 0;
  say(g.bossWave ? `Wave ${g.wave} — Colosseum Guardian! Watch for two-lane attacks.`: `Wave ${g.wave} — watch the marked lanes. Shield just before impact for a perfect block.`)
}

function spawn() {
  let g = game, r = Math.random(), type = g.bossWave ? 'guardian': g.wave >= 4 && r < .25 ? 'heavy': g.wave >= 2 && r < .55 ? 'charger': 'caster';
  // A full field retries every simulation tick. Keep the type roll above
  // this guard so a seeded run consumes the same random sequence.
  if (g.enemies.length === lanes.length) return false;
  const free = [0, 1, 2].filter(lane => !g.enemies.some(enemy => enemy.lane === lane));
  if (!free.length) return false;
  let lane = type === 'guardian' ? 1: free[Math.floor(Math.random()*free.length)];
  // Linear growth, then +4% compounding per wave after wave 25 so endless runs end.
  const late = Math.pow(1.04, Math.max(0, g.wave - 25));
  let hp = Math.round(((type === 'guardian' ? 220: type === 'heavy' ? 86: type === 'charger' ? 48: 38)+(g.wave-1)*(type === 'guardian' ? 20: 6))*D[difficulty].hp*late);
  const y = type === 'guardian' ? 155: type === 'heavy' ? 153: type === 'charger' ? 173: 135;
  recordMoment(g, 'spawn', lanes[lane], y, type);
  g.enemies.push({ lane, x: lanes[lane], y, hp, max: hp, type, wind: 0, timer: rnd(1.2, 2.1), target: 1, targets: [], burn: 0, slow: 0, flash: 0 });
  return true
}

function fx(x, y, color, n = 14) {
  for (let i = 0; i < (stage.hasAttribute('data-reduced') ? Math.min(n, 5): n); i++) {
    let a = rnd(0, Math.PI*2), v = rnd(30, 150);
    game.fx.push({ x, y, vx: Math.cos(a)*v, vy: Math.sin(a)*v, life: rnd(.15, .48), max: .48, color })
  }
}

function float(x, y, t, c = '#fff') {
  game.texts.push({ x, y, t, c, life: .8 })
}

function target() {
  let bestEnemy;
  for (const enemy of game.enemies) {
    if (!bestEnemy || compareThreat(enemy, bestEnemy, game.lane) < 0) bestEnemy = enemy;
  }
  return bestEnemy;
}

function compareThreat(a, b, lane) {
  return Number(b.wind > 0) - Number(a.wind > 0)
    || Math.abs(a.lane - lane) - Math.abs(b.lane - lane)
    || a.hp - b.hp;
}

function hurt(e, d, kind = chosen, quiet = false) {
  let g = game;
  if (!g.enemies.includes(e) || g.bossAwakening) return;
  const before = e.hp;
  e.hp -= d;
  if (e.type === 'colossus') {
    // Every twelfth of the Colossus's health breaks off an armor chunk (presentation only).
    const chips = Math.floor((1 - Math.max(0, e.hp) / e.max) * 12);
    for (let chip = e.chips ?? 0; chip < chips && chip < 12; chip++) recordMoment(g, 'chip', e.x, e.y, chip);
    e.chips = Math.max(e.chips ?? 0, chips);
  }
  if (e.type === 'colossus' && g.hp > 0) awaken(e);
  if (!quiet) {
    e.flash = .13;
    fx(e.x, e.y, E[kind].color, 9);
    float(e.x, e.y-30, Math.round(before - e.hp), E[kind].color)
  }
  if (e.hp <= 0) {
    g.enemies = g.enemies.filter(x => x !== e);
    recordMoment(g, 'kill', e.x, e.y, e.type);
    audio.kill(e.type, { lane: e.lane });
    g.combo++;
    g.bestCombo = Math.max(g.bestCombo ?? 0, g.combo);
    if ([5, 10, 20, 30, 50].includes(g.combo)) audio.combo(g.combo);
    g.kills++;
    if (g.mode === 'boss') g.shots = g.shots.filter(shot => shot.kind !== 'enemy');
    else g.spirits += enemySpirits(e.type);
    g.score += 100+Math.min(g.combo-1, 10)*10+(e.type === 'guardian' ? 650: e.type === 'heavy' ? 50: 0);
    gainCharge(8);
    fx(e.x, e.y, E[kind].color, 25);
  }
}

function awaken(enemy) {
  const shift = beginAwakening(enemy);
  if (!shift) return false;
  game.bossAwakening = shift;
  game.shots.length = game.fx.length = game.texts.length = 0;
  game.block = false;
  game.dodge = game.hit = game.specialFx = 0;
  held.clear();
  blocks.clear();
  const form = BOSS_FORMS[shift.phase - 1];
  say(`${BOSS_NAME} is transforming into ${form.name}.`);
  audio.spell(shift.phase === 2 ? ['earth', 'fire'] : ['lightning', 'water'], 'special');
  return true;
}

// The Rift Colossus cannot be interrupted mid-windup and only loses up to a second of recovery.
// After an interrupt, enemies resist further interrupts for 5 s, so stuns can't chain forever.
function interrupt(enemy, delay) {
  if (enemy.stunGuard > 0) return;
  if (enemy.type === 'colossus') {
    if (enemy.wind <= 0) enemy.timer = Math.max(enemy.timer, Math.min(delay, 1));
    enemy.stunGuard = 5;
    return;
  }
  enemy.wind = 0;
  enemy.timer = Math.max(enemy.timer, delay);
  enemy.stunGuard = 5;
}

function moveToLane(next) {
  if (next === game.lane) return;
  audio.dodge({ from: game.lane, to: next });
  game.lane = next;
  // Changing direction can redirect an existing dodge without refreshing its protection.
  if (game.dodge <= 0) game.dodge = .27;
  fx(game.x, py, '#a7c8ff', 7);
}

function selectMotionLane(lane) {
  if (state === 'play' && !game.bossAwakening && Number.isInteger(lane) && lane >= 0 && lane < lanes.length) moveToLane(lane);
}

function act(a) {
  if (state !== 'play' || game.bossAwakening) return;
  let g = game, e = E[chosen];
  if (a === 'left' || a === 'right') {
    if (g.dodge <= 0) moveToLane(clamp(g.lane + (a === 'left' ? -1 : 1), 0, 2));
    return
  }
  if (a === 'cast' && g.cd <= 0 && !g.block) {
    let t = target();
    if (!t) return;
    g.cd = e.cd*g.haste;
    recordCast(g);
    g.shots.push({ kind: 'player', element: chosen, x: g.x, y: py-32, tx: t.x, ty: t.y, target: t, life: 0, duration: chosen === 'lightning'?.12: .20 });
    fx(g.x, py-32, e.color, 6);
    audio.spell([chosen], 'cast', { lane: g.lane });
    return
  }
  if (a === 'blend') {
    castBlend(g);
    return;
  }
  if (a === 'special' && g.charge >= 100 && g.enemies.length && !g.block) {
    const level = g.specialLevel;
    const special = SPECIALS[chosen][level - 1];
    const victims = [...g.enemies];
    g.charge = 0;
    recordSpecial(g, chosen, level, victims);
    for (const t of victims) {
      hurt(t, special.damage * (1 + g.mastery * .15));
      if (special.slow) t.slow = special.slow;
      if (special.burn) t.burn = special.burn;
      if (special.delay) interrupt(t, special.delay);
    }
    if (special.heal) {
      g.shield = 100;
      g.shieldLock = 0;
      g.hp = Math.min(g.maxHp, g.hp + special.heal + g.mastery * 2);
    }
    g.shots = g.shots.filter(s => s.kind !== 'enemy');
    fx(g.x, py, e.color, 45);
    audio.spell([chosen], 'special', { lane: g.lane });
    say(`${special.name} unleashed! Incoming attacks cleared.`);
  }
}

function castBlend(g) {
  const blend = BLENDS[g.blend];
  if (!blend || g.blendCooldown > 0 || g.block) return;
  const primary = target();
  if (!primary) return;

  const victims = blendVictims(blend, g.enemies, primary);
  g.blendCooldown = BLEND_COOLDOWN;
  recordBlend(g, blend, victims);
  for (const enemy of victims) {
    hurt(enemy, blendDamage(blend, enemy, enemy === primary), chosen);
    if (blend.burn) enemy.burn = Math.max(enemy.burn || 0, blend.burn);
    if (blend.slow) enemy.slow = Math.max(enemy.slow || 0, blend.slow);
    if (blend.delay) interrupt(enemy, blend.delay);
  }
  if (blend.shield) {
    g.shield = Math.min(100, g.shield + blend.shield);
    g.shieldLock = 0;
  }
  if (blend.clear) {
    g.shots = g.shots.filter(shot => shot.kind !== 'enemy' || (blend.clear === 'lane' && shot.lane !== g.lane && shot.lane !== null));
  }
  fx(g.x, py, E[blend.elements[0]].color, 20);
  fx(g.x, py, E[blend.elements[1]].color, 20);
  audio.spell(blend.elements, 'blend', { lane: game.lane });
  say(`${blend.name} unleashed!`);
}

function blockOn(id) {
  if (state !== 'play' || !game || game.bossAwakening) return;
  let first = !blocks.size;
  blocks.add(id);
  if (first && game.shield > 0 && game.shieldLock <= 0) {
    game.block = true;
    raiseGuard(game);
    game.blockAge = 0
  }
}

function blockOff(id) {
  blocks.delete(id);
  if (game && !blocks.size) game.block = false
}

function holdMotion(action) {
  if (state !== 'play' || game.bossAwakening) return;
  motionHoldUntil = performance.now() + MOTION_HOLD_MS;
  if (action === 'block') blockOn('motion');
  else if (!held.has('motion')) {
    held.add('motion');
    act('cast');
  }
}

function releaseMotionCast() {
  held.delete('motion');
}

function advanceBuddy(g, dt) {
  const buddy = buddyProfile(g);
  if (!buddy || !g.enemies.length) return;
  g.buddyTimer = Math.max(0, g.buddyTimer - dt);
  if (g.buddyTimer > 0) return;
  const primary = target();
  const victims = buddyTargets(buddy, g.enemies, primary);
  g.buddyTimer = buddy.interval;
  recordBuddyAttack(g, primary, victims);
  for (const enemy of victims) {
    hurt(enemy, buddy.damage, buddy.element);
    if (buddy.burn) enemy.burn = Math.max(enemy.burn, buddy.burn);
    if (buddy.slow) enemy.slow = Math.max(enemy.slow, buddy.slow);
    if (buddy.delay) interrupt(enemy, buddy.delay);
  }
  audio.spell([buddy.element], 'spirit', { lane: primary?.lane });
  say(`${buddy.name} used ${buddy.attack}!`);
}

function impact(s) {
  let g = game, e = E[chosen];
  const buddy = buddyProfile(g);
  if (s.kind === 'player') {
    if (!g.enemies.includes(s.target)) return;
    let t = s.target;
    // Resolve the shot with the element it was cast with, not the current selection.
    const element = s.element;
    const power = g.power * (buddy?.spellPower ?? 1);
    recordImpact(g, element, t.x, t.y);
    hurt(t, E[element].damage * power, element);
    audio.spell([element], 'impact', { lane: t.lane });
    // Charge per second, not per hit: fast casters and Quick Casting no longer multiply special uptime.
    gainCharge(5 * E[element].cd * g.haste / .5);
    if (element === 'fire') t.burn = 2.2+g.mastery*.5;
    if (element === 'water') t.slow = 2.4+g.mastery*.7;
    if (element === 'lightning') {
      for (const other of g.enemies.filter(x => x !== t).slice(0, g.mastery >= 3 ? 2: 1)) {
        recordChain(g, t, other);
        recordImpact(g, 'lightning', other.x, other.y, true);
        hurt(other, (5+g.mastery*2)*power, 'lightning');
      }
    }
    return
  }
  if (s.attack === 'colossus') recordBossImpact(g, s);
  if (s.lane !== null && (s.lane !== g.lane || g.dodge > 0)) {
    g.score += 20;
    gainCharge(4);
    float(g.x, py-55, 'DODGE +20', '#a5e8ff');
    return
  }
  const scaling = g.mode === 'boss' ? BOSS_DIFFICULTIES[g.bossDifficulty].damage : D[difficulty].damage;
  const d = Math.ceil(s.damage * scaling) * (buddy?.damageTaken ?? 1);
  if (g.block && g.shield > 0) {
    if (usePerfectBlock(g)) {
      g.score += 75;
      gainCharge(16);
      float(g.x, py-55, 'PERFECT +75', '#ffe4a4');
      playerContact(g, s, 'perfect');
      recordMoment(g, 'perfect', g.x, py, chosen);
      audio.perfect({ lane: g.lane });
      fx(g.x, py-30, e.color, 18);
      return
    }
    g.hp = Math.max(0, g.hp-Math.ceil(d*e.shield*(chosen === 'earth' ? Math.max(.55, 1-g.mastery*.10): 1)));
    playerContact(g, s, 'block');
    spendShield(g, 15);
    if (!g.shield) breakGuard(g);
    gainCharge(6);
    float(g.x, py-55, 'BLOCK', '#9fe5ff');
    audio.block({ lane: g.lane });
    fx(g.x, py-30, e.color, 15)
  } else {
    const taken = Math.ceil(d);
    g.hp = Math.max(0, g.hp-taken);
    g.combo = 0;
    playerContact(g, s, 'hurt', taken);
    g.hit = .25;
    float(g.x, py-55, '−'+taken, '#ff8797');
    fx(g.x, py-30, '#ff8797', 16);
    audio.hit({ lane: g.lane })
  }
}

function simulate(dt) {
  let g = game;
  if (g.bossAwakening) {
    const { phase, duration } = g.bossAwakening;
    g.bossAwakening.elapsed += dt;
    if (g.bossAwakening.elapsed >= duration) {
      g.bossSceneTime = (g.bossSceneTime ?? 0) + duration;
      g.bossAwakening = null;
      const attack = BOSS_MOVES[BOSS_FORMS[phase - 1].attack];
      say(`${attack.name} · ${attack.cue}`);
    }
    return;
  }
  if (g.mode === 'boss' && g.hp > 0 && g.enemies[0] && awaken(g.enemies[0])) {
    return;
  }
  g.time += dt;
  g.cd = Math.max(0, g.cd-dt);
  g.dodge = Math.max(0, g.dodge-dt);
  g.hit = Math.max(0, g.hit-dt);
  g.waveText = Math.max(0, g.waveText-dt);
  g.specialFx = Math.max(0, (g.specialFx || 0)-dt);
  g.blendCooldown = Math.max(0, g.blendCooldown - dt);
  g.x += (lanes[g.lane]-g.x)*Math.min(1, dt*15);
  if ((held.has('motion') || blocks.has('motion')) && performance.now() >= motionHoldUntil) {
    releaseMotionCast();
    blockOff('motion');
  }
  const shieldRecovery = 22 * (buddyProfile(g)?.shieldRecovery ?? 1);
  const guarded = protecting(g);
  updateShield(g, blocks.size > 0, dt, shieldRecovery);
  if (!guarded && protecting(g)) raiseGuard(g);
  if (guarded && g.shield === 0) breakGuard(g);
  // A broken shield cracks once; low health beats like a heart about once a second.
  if (g.shieldLock > 0 && !g.shieldBroken) {
    g.shieldBroken = true;
    audio.shieldBreak({ lane: g.lane });
  } else if (g.shieldLock <= 0) g.shieldBroken = false;
  if (g.hp > 0 && g.hp <= g.maxHp * .25) {
    g.heartTimer = (g.heartTimer ?? 0) - dt;
    if (g.heartTimer <= 0) {
      audio.heartbeat();
      g.heartTimer = .95;
    }
  } else g.heartTimer = 0;
  if (held.size > 0) act('cast');
  if (g.spawnLeft > 0) {
    g.spawnTimer -= dt;
    if (g.spawnTimer <= 0 && spawn()) {
      g.spawnLeft--;
      g.spawnTimer = .75
    }
  }
  // Defeated enemies are removed by replacing the array, so this iterator remains stable.
  for (const t of g.enemies) {
    t.flash = Math.max(0, t.flash-dt);
    t.slow = Math.max(0, t.slow-dt);
    t.stunGuard = Math.max(0, (t.stunGuard || 0)-dt);
    if (t.burn > 0) {
      t.burn -= dt;
      hurt(t, (7+g.mastery*2.5)*dt, 'fire', true);
      if (g.bossAwakening) return;
      if (!g.enemies.includes(t)) continue
    }
    if (t.type === 'colossus') {
      const event = tickColossus(t, g.lane, dt, BOSS_DIFFICULTIES[g.bossDifficulty]);
      if (event?.move) say(`${BOSS_MOVES[event.move].name} · ${BOSS_MOVES[event.move].cue}`);
      if (event?.shots) {
        g.shots.push(...event.shots);
        audio.spell([t.move === 'eruption' ? 'earth' : t.move === 'meteor' ? 'fire' : 'lightning'], 'special', { lane: event.shots[0]?.lane ?? undefined });
      }
      continue;
    }
    if (t.wind > 0) {
      t.wind -= dt;
      if (t.wind <= 0) {
        // Late waves hit harder: +2% per wave after wave 10, up to double damage.
        let d = (t.type === 'guardian' ? 31: t.type === 'heavy' ? 25: t.type === 'charger' ? 21: 15) * Math.min(2, 1 + Math.max(0, g.wave - 10) * .02);
        for (const lane of t.targets) g.shots.push({ kind: 'enemy', x: t.x, y: t.y+18, tx: lanes[lane], ty: py-25, lane, damage: d, life: 0, duration: t.type === 'charger'?.36: .72, attack: t.type });
        t.timer = rnd(1.7, 2.9)/(Math.min(2.2, 1+(g.wave-1)*.05)*D[difficulty].pace)
      }
    } else {
      t.timer -= dt*(t.slow > 0?.65: 1);
      if (t.timer <= 0) {
        // windMax lets renderers ease the windup pose from 0 to 1 over the real duration.
        t.wind = t.windMax = t.type === 'charger'?.65: t.type === 'guardian' ? 1.15: .8;
        t.target = g.lane;
        t.targets = [g.lane];
        if (t.type === 'guardian') t.targets.push([0, 1, 2].filter(x => x !== g.lane)[Math.floor(Math.random()*2)])
      }
    }
  }
  collectArrivals(g.shots, finishedShots, dt);
  try {
    for (const s of finishedShots) {
      if (s.attack !== 'colossus' || g.enemies.length) impact(s);
      if (g.bossAwakening) break;
    }
  } finally {
    finishedShots.length = 0;
  }
  if (g.bossAwakening) return;
  if (g.hp > 0) advanceBuddy(g, dt);
  if (g.bossAwakening) return;
  let liveEffects = 0;
  for (const p of g.fx) {
    p.x += p.vx*dt;
    p.y += p.vy*dt;
    p.vy += 50*dt;
    p.life -= dt;
    if (p.life > 0) g.fx[liveEffects++] = p;
  }
  g.fx.length = liveEffects;
  let liveTexts = 0;
  for (const t of g.texts) {
    t.y -= 32*dt;
    t.life -= dt;
    if (t.life > 0) g.texts[liveTexts++] = t;
  }
  g.texts.length = liveTexts;
  if (g.hp <= 0) {
    finish();
    return
  }
  if (g.mode === 'boss') {
    if (!g.enemies.length) finish(true);
    return;
  }
  if (!g.spawnLeft && !g.enemies.length && !g.shots.some(s => s.kind === 'enemy')) {
    if (g.breakTimer < 0) {
      g.score += g.wave*75;
      g.spirits += waveSpirits;
      g.hp = Math.min(g.maxHp, g.hp+12);
      g.breakTimer = 1.4;
      say(`Wave cleared! +12 health · +${waveSpirits} Spirits.`);
      tone(660, .18);
      audio.cheer();
    }
    g.breakTimer -= dt;
    if (g.breakTimer <= 0) {
      if (g.wave%2 === 0 || g.bossWave) {
        openSpiritShop(true);
        return
      }
      g.wave++;
      newWave()
    }
  }
}

function advanceCombat(dt) {
  if (state !== 'play') {
    simulation.reset();
    return;
  }
  const activeRun = game;
  let stepped = false;
  simulation.advance(dt, step => {
    stepped = true;
    simulate(step);
    return state === 'play' && game === activeRun;
  });
  if (stepped && state === 'play') hud();
}

function update(dt) {
  if (state !== 'play') return;
  simulate(dt);
  if (state === 'play') hud();
}

function openSpiritShop(betweenWaves = false) {
  if (state !== 'play' || game.mode === 'boss') return;
  shopBetweenWaves = betweenWaves;
  if (betweenWaves && game.wave >= BLEND_WAVE) game.blendUnlocked = true;
  if (betweenWaves && game.wave >= BUDDY_WAVE) game.buddyUnlocked = true;
  showSpiritShop('Spirit Shop', betweenWaves ? `Wave ${game.wave} cleared` : 'Combat paused',
    betweenWaves ? 'Next wave' : 'Resume combat');
}

function showSpiritShop(title, intro, action, build = false) {
  state = 'upgrade';
  held.clear();
  blocks.clear();
  game.block = false;
  $('pause').disabled = true;
  const panel = $('upgrade');
  panel.toggleAttribute('data-build', build);
  panel.hidden = false;
  $('buildSetup').hidden = !build;
  $('buildActions').hidden = !build;
  $('waveDifficulty').hidden = build;
  $('bossDifficultyRow').hidden = !build;
  $(build ? 'buildSetup' : 'waveSetup').append($('elementSetup'));
  panel.scrollTop = 0;
  $('shopBrowse').scrollTop = 0;
  showShopStats(false);
  setText($('shopTitle'), title);
  setText($('upgradeIntro'), intro);
  setText($('leaveShop'), action);
  resetShopRows();
  renderSpiritShop();
  hud();
  panel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('shopTitle').focus({ preventScroll: true });
}

// Shop rows persist for the whole visit and update in place, so focus, the camera
// selection and the scroll position never jump to an item the player didn't pick.
const shopRows = new Map();
function resetShopRows() {
  shopRows.clear();
  for (const id of ['buddyChoices', 'blendChoices', ...new Set(Object.values(SKILL_GROUP))]) $(id).replaceChildren();
}

let usedRows = new Set();
function shopRow(key, parent, className = '') {
  usedRows.add(key);
  let row = shopRows.get(key);
  if (!row || row.parentElement !== parent) {
    row?.remove();
    row = document.createElement('button');
    row.type = 'button';
    shopRows.set(key, row);
    parent.append(row);
  }
  row.className = className;
  return row;
}

function setUnavailable(row, unavailable) {
  if (unavailable) row.setAttribute('aria-disabled', 'true');
  else row.removeAttribute('aria-disabled');
}

function flashRow(row) {
  row.classList.remove('shop-bought');
  if (stage.hasAttribute('data-reduced')) return;
  void row.offsetWidth;
  row.classList.add('shop-bought');
}

function renderSpiritShop(focusKey, fromMotion = false) {
  setText($('shopBalance'), `${game.spirits} Spirits`);
  const spent = $('buildSpent');
  spent.hidden = game.mode !== 'boss';
  if (!spent.hidden) setText(spent, `${BOSS_BUDGET - game.spirits} / ${BOSS_BUDGET} spent`);
  const body = $('shopBrowse');
  const top = body.scrollTop;
  const buddies = $('buddyChoices');
  const blends = $('blendChoices');
  const buddyOffers = $('shopBuddyOffers');
  usedRows = new Set();
  buddies.parentElement.hidden = !game.buddyUnlocked || Boolean(game.buddy);
  buddyOffers.parentElement.hidden = !game.buddy;
  blends.parentElement.hidden = !game.blendUnlocked || Boolean(game.blend);
  const equipped = $('shopBlendEquipped');
  equipped.hidden = !game.blend;
  if (game.blend) setText(equipped, `${BLENDS[game.blend].name} equipped · Blend, E, or raise both hands`);
  if (!buddies.parentElement.hidden) {
    for (const [id, buddy] of Object.entries(BUDDIES)) {
      const button = shopRow(`buddy:${id}`, buddies);
      button.dataset.buddy = id;
      button.style.setProperty('--buddy-color', buddy.color);
      button.innerHTML = `<strong><span aria-hidden="true">${buddy.glyph}</span> ${buddy.name}</strong><span class="shop-price">Free</span><small>${buddy.passive}<br>${buddy.description} · ${buddy.interval}s</small>`;
      button.onclick = () => {
        if (state !== 'upgrade' || !chooseBuddy(game, id)) return;
        setText($('upgradeIntro'), `${buddy.name} joined at Lv. 1`);
        renderSpiritShop('skill:buddy', button.classList.contains('motion-selected'));
        hud();
        tone(550, .18);
      };
    }
  }
  if (!blends.parentElement.hidden) {
    for (const [id, blend] of blendOptions(chosen)) {
      const partner = blend.elements.find(element => element !== chosen);
      const button = shopRow(`blend:${id}`, blends);
      button.dataset.blend = id;
      button.style.setProperty('--blend-color', E[partner].color);
      button.innerHTML = `<strong>${blend.name}</strong><span class="shop-price">Free</span><small>+${E[partner].name} · ${blend.description}</small>`;
      button.onclick = () => {
        if (state !== 'upgrade' || !selectBlend(game, chosen, id)) return;
        setText($('upgradeIntro'), `${blend.name} unlocked · use Blend, E, or raise both hands`);
        renderSpiritShop('equipped', button.classList.contains('motion-selected'));
        hud();
        tone(550, .18);
      };
    }
  }
  for (const skill of spiritSkills(game, chosen)) {
    const { id, name, current: equipped, level, max, color, offer } = skill;
    const readout = skillReadout(game, chosen, skill);
    const shortfall = offer ? Math.max(0, offer.cost - game.spirits) : 0;
    const row = shopRow(`skill:${id}`, $(SKILL_GROUP[id]), `skill-row${offer ? '' : ' skill-max'}${shortfall ? ' skill-short' : ''}`);
    row.dataset.skill = id;
    if (color) row.style.setProperty('--skill-color', color);
    // The shortfall line is always present (empty when affordable) so rows never change height.
    row.innerHTML = `<strong class="skill-name">${name}${equipped ? ` <span>· ${equipped}</span>` : ''}</strong>
      <span class="shop-price"><span class="shop-cost">${offer ? `${offer.cost} Spirits` : 'Max'}</span><span class="shop-shortfall">${shortfall ? `Need ${shortfall} more` : ''}</span></span>
      <span class="skill-progress"><span>${level} / ${max}</span><progress value="${level}" max="${max}" aria-label="${name} rank ${level} of ${max}"></progress></span>
      <small class="skill-details"><span class="skill-compare">${readout.current}${offer ? ` <span aria-label="becomes">→</span> <b>${readout.next}</b>` : ''}</span>
      ${readout.effect ? `<span class="skill-effect">${readout.effect}</span>` : ''}</small>`;
    if (offer) row.dataset.upgrade = id;
    else delete row.dataset.upgrade;
    setUnavailable(row, !offer || shortfall > 0);
    row.onclick = () => {
      if (state !== 'upgrade') return;
      if (!offer) { setText($('upgradeIntro'), `${name} is maxed`); return; }
      if (shortfall > 0) { setText($('upgradeIntro'), `${name} needs ${shortfall} more Spirits`); return; }
      if (!buyWithSpirits(game, chosen, id)) return;
      setText($('upgradeIntro'), `${name} upgraded · ${readout.next}`);
      renderSpiritShop(`skill:${id}`, row.classList.contains('motion-selected'));
      flashRow(row);
      hud();
      tone(550, .18);
    };
  }
  // Drop rows that no longer apply: a buddy or blend choice once made, or blends after
  // changing element in a boss build.
  for (const [key, row] of shopRows) {
    if (usedRows.has(key)) continue;
    row.remove();
    shopRows.delete(key);
  }
  body.scrollTop = top;
  if (!focusKey) return;
  // Keep focus (and the camera selection) on the row the player used. When a choice
  // section closes, move to what it unlocked: the buddy's upgrade row or the blend note.
  const target = focusKey === 'equipped' ? equipped : shopRows.get(focusKey);
  if (!target || target.closest('[hidden]')) return;
  if (focusKey === 'equipped') target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (fromMotion) {
    $('upgrade').querySelectorAll('.motion-selected').forEach(node => node.classList.remove('motion-selected'));
    if (target.tagName === 'BUTTON') target.classList.add('motion-selected');
  }
  if (fromMotion || focusKey === 'skill:buddy' || focusKey === 'equipped') target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderRunStats() {
  const element = E[chosen];
  const special = SPECIALS[chosen][game.specialLevel - 1];
  const buddy = buddyProfile(game);
  setText($('statsWaveLabel'), game.mode === 'boss' ? 'Mode' : 'Wave');
  setText($('statsWave'), game.mode === 'boss' ? 'Boss Battle' : shopBetweenWaves ? `${game.wave} cleared` : game.wave);
  setText($('statsScore'), game.score.toLocaleString());
  setText($('statsKills'), game.kills);
  setText($('statsPerfect'), game.perfect);
  setText($('statsUpgrades'), game.upgrades);
  setText($('statsHealth'), `${Math.ceil(game.hp)} / ${game.maxHp}`);
  setText($('statsShield'), `${Math.floor(game.shield)}%`);
  setText($('statsDamage'), Number((element.damage * game.power * (buddy?.spellPower ?? 1)).toFixed(1)));
  setText($('statsCooldown'), `${(element.cd * game.haste).toFixed(2)}s`);
  setText($('statsChargeGain'), `${Math.round(game.focus * 100)}%`);
  setText($('statsShieldDrain'), `${Math.round(game.guard * 100)}%`);
  setText($('statsMastery'), game.mastery);
  setText($('statsSpecial'), `${special.name} · Lv. ${game.specialLevel}`);
  $('statsBlendRow').hidden = !game.blend;
  if (game.blend) setText($('statsBlend'), BLENDS[game.blend].name);
  $('statsBuddyRow').hidden = !buddy;
  $('statsBuddyAttackRow').hidden = !buddy;
  if (buddy) {
    setText($('statsBuddy'), `${buddy.name} · Lv. ${game.buddyLevel || 1} · ${buddy.passive}`);
    setText($('statsBuddyAttack'), `${buddy.attack} · ${buddyAttackSummary(buddy)}`);
  }
}

function showShopStats(show) {
  $('shopBrowse').hidden = show;
  $('shopStats').hidden = !show;
  const button = $('viewStats');
  const longShop = game.mode === 'boss' || game.buddyUnlocked || game.blendUnlocked;
  $('jumpSkills').hidden = show || !longShop;
  button.setAttribute('aria-expanded', String(show));
  setText(button, show ? 'Back to shop' : 'View stats');
  $('upgrade').querySelectorAll('.motion-selected').forEach(node => node.classList.remove('motion-selected'));
  if (show) {
    renderRunStats();
    $('shopStats').scrollTop = 0;
    $('statsTitle').focus({ preventScroll: true });
  }
}

function jumpToSkills() {
  if (state !== 'upgrade' || $('shopBrowse').hidden) return;
  const browse = $('shopBrowse');
  const heading = $('skillPathHeading');
  browse.scrollTop += heading.getBoundingClientRect().top - browse.getBoundingClientRect().top - 7;
  heading.focus({ preventScroll: true });
}

function toggleShopStats() {
  if (state !== 'upgrade') return;
  const show = $('shopStats').hidden;
  showShopStats(show);
  if (!show) $('viewStats').focus({ preventScroll: true });
}

function leaveSpiritShop() {
  if (state !== 'upgrade') return;
  if (game.mode === 'boss') {
    startBoss();
    return;
  }
  state = 'play';
  $('upgrade').hidden = true;
  $('pause').disabled = false;
  if (shopBetweenWaves) {
    game.wave++;
    newWave();
  }
  hud();
  $('pause').focus();
}

// Avoid rewriting text and querying the controls on every animation frame.

const specialButton = $('special');
const blendButton = $('blend');
const combatButtons = [...document.querySelectorAll('[data-action]')];
const primaryButtons = combatButtons.filter(button => button !== specialButton && button !== blendButton);
const shieldLabel = $('block').querySelector('small');
const specialLabel = specialButton.querySelector('small');
const blendLabel = blendButton.querySelector('small');
const healthBar = $('healthBar'), chargeBar = $('chargeBar');

function setText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

function setWidth(node, value) {
  if (node.style.width !== value) node.style.width = value;
}

function setMeter(node, fraction) {
  // Scale inside a fixed track so updating a meter doesn't change its layout.
  const scale = Math.round(clamp(fraction, 0, 1) * 1000) / 1000;
  const transform = `scaleX(${scale})`;
  if (node.style.transform !== transform) node.style.transform = transform;
}

// Buttons draw their charge, shield or cooldown as a fill (CSS --fill). Quantised so the style
// only changes when the bar visibly moves.
function setFill(node, fraction) {
  const value = (Math.round(clamp(fraction, 0, 1) * 50) / 50).toFixed(2);
  if (node.dataset.fill !== value) {
    node.dataset.fill = value;
    node.style.setProperty('--fill', value);
  }
}

function setDisabled(button, disabled) {
  if (button.disabled !== disabled) button.disabled = disabled;
}

function setHidden(node, hidden) {
  if (node.hidden !== hidden) node.hidden = hidden;
}

function musicLevel(g) {
  if (state !== 'play' || !soundOn) return 0;
  const danger = g.hp < g.maxHp * .3 ? .2 : 0;
  if (g.mode === 'boss') return .55 + ((g.enemies[0]?.phase ?? 1) - 1) * .2 + danger;
  return .2 + Math.min(.6, g.wave * .03) + danger;
}

function hud() {
  if (!game) { audio.setMusic(0); return; }
  let g = game;
  audio.setMusic(musicLevel(g));
  const boss = g.mode === 'boss' ? g.enemies[0] : null;
  const bossMode = g.mode === 'boss';
  const awakening = g.bossAwakening;
  const scene = $('bossCinematic');
  setHidden(scene, !awakening || state !== 'play');
  if (!scene.hidden) {
    const form = BOSS_FORMS[awakening.phase - 1];
    if (scene.dataset.form !== String(awakening.phase)) scene.dataset.form = awakening.phase;
    setText($('bossTransformName'), form.name);
    // The name lands with the new form's reveal and clears before control returns. The
    // camera, sky and armour carry the rest of the transformation.
    const time = awakening.elapsed / awakening.duration;
    const beat = time < form.reveal - .1 ? 'gather' : time < .88 ? 'title' : 'out';
    if (scene.dataset.beat !== beat) scene.dataset.beat = beat;
  }
  const bossHud = $('bossHud');
  // The bar rises in as the opening "Rift Colossus" card fades (renderer-manager.js).
  setHidden(bossHud, !boss || state !== 'play' || Boolean(awakening) || g.time < 1.2);
  if (!bossHud.hidden) {
    const move = boss.wind > 0 ? boss.move : g.shots.find(shot => shot.attack === 'colossus')?.move;
    const callout = BOSS_MOVES[move];
    // The bar is named for the current form. The attack cue shows only with Combat tips on;
    // the lane telegraphs and #live carry it otherwise.
    setText($('bossName'), BOSS_FORMS[boss.phase - 1].name);
    setText($('bossPhase'), `Phase ${boss.phase} of ${BOSS_FORMS.length}`);
    setText($('bossWarning'), callout ? `${callout.name} · ${callout.cue}` : '');
    if ($('bossHealth').value !== 100 * boss.hp / boss.max) $('bossHealth').value = 100 * boss.hp / boss.max;
    // The bar carries the phase colour and a trailing "damage taken" segment (CSS eases it).
    if (bossHud.dataset.phase !== String(boss.phase)) bossHud.dataset.phase = boss.phase;
    setWidth($('bossHealthTrail'), 100 * Math.max(0, boss.hp) / boss.max + '%');
  }
  setText($('hp'), Math.ceil(g.hp)+'/'+g.maxHp);
  setMeter(healthBar, g.hp / g.maxHp);
  healthBar.toggleAttribute('data-critical', g.hp > 0 && g.hp <= g.maxHp * .3);
  setText($('roundLabel'), bossMode ? 'Phase' : 'Wave');
  setText($('wave'), bossMode ? boss?.phase ?? '—' : g.wave);
  const left = g.spawnLeft + g.enemies.length;
  setText($('waveLeft'), bossMode || g.breakTimer > 0 || !left ? '' : g.bossWave ? 'Guardian' : `${left} left`);
  setText($('score'), g.score);
  setText($('charge'), Math.floor(g.charge)+'%');
  setMeter(chargeBar, g.charge / 100);
  chargeBar.toggleAttribute('data-ready', g.charge >= 100);
  setText($('kills'), g.kills);
  setText($('upgradeCount'), g.upgrades);
  setText($('spiritCount'), g.spirits);
  setDisabled($('spiritShop'), state !== 'play' || bossMode);
  const buddy = buddyProfile(g);
  const status = bossMode ? `Boss Battle · ${BOSS_DIFFICULTIES[g.bossDifficulty].name}` : g.bossWave ? 'Guardian encounter' : g.breakTimer > 0 ? 'Wave complete' : `${g.spawnLeft+g.enemies.length} enemies remaining`;
  setText($('status'), buddy ? `${status} · ${buddy.name} Lv. ${g.buddyLevel || 1}` : status);
  const canFight = state === 'play' && !awakening;
  for (const button of primaryButtons) setDisabled(button, !canFight);
  setDisabled(specialButton, !canFight || g.charge < 100);
  setText($('specialLevel'), g.specialLevel === 1 ? '' : ` Lv. ${g.specialLevel}`);
  const specialName = SPECIALS[chosen][g.specialLevel - 1].name;
  if (specialButton.title !== specialName) specialButton.title = specialName;
  const blend = BLENDS[g.blend];
  setHidden(blendButton, !blend);
  setDisabled(blendButton, !canFight || !blend || g.blendCooldown > 0);
  blendButton.parentElement.classList.toggle('has-blend', Boolean(blend));
  if (blend) {
    if (blendButton.title !== blend.name) blendButton.title = blend.name;
    setText(blendLabel, g.blendCooldown > 0 ? `${Math.ceil(g.blendCooldown)}s` : 'E');
    setFill(blendButton, 1 - g.blendCooldown / BLEND_COOLDOWN);
    blendButton.toggleAttribute('data-cooling', g.blendCooldown > 0);
  }
  // Keys on the buttons; the fills show charge, shield energy and cooldowns.
  const block = $('block');
  block.classList.toggle('active', g.block);
  block.toggleAttribute('data-locked', g.shieldLock > 0);
  setFill(block, g.shield / 100);
  setText(shieldLabel, g.shieldLock > 0 ? 'Recovering' : 'Hold S');
  setFill(specialButton, g.charge / 100);
  specialButton.toggleAttribute('data-ready', g.charge >= 100);
  setText(specialLabel, 'Q')
}

function finish(won = false) {
  state = 'end';
  held.clear();
  blocks.clear();
  game.block = false;
  game.won = won;
  const boss = game.mode === 'boss';
  const record = !boss && game.score > best && game.score > 0;
  if (!boss && game.score > best) {
    best = game.score;
    try {
      localStorage.setItem('elementalArenaBest2:'+difficulty, String(best))
    } catch {
    }
    $('best').textContent = best
  }
  $('pause').disabled = true;
  $('endLabel').textContent = boss ? 'Boss Battle' : 'Arena report';
  $('endTitle').textContent = boss ? (won ? 'Rift Colossus defeated' : 'The Colossus wins') : `Fallen at wave ${game.wave}`;
  // The tiles carry the numbers; the line under the title names the run.
  const level = boss ? BOSS_DIFFICULTIES[game.bossDifficulty].name : $('difficulty').selectedOptions[0]?.textContent ?? difficulty;
  $('result').textContent = `${E[chosen].name} · ${level}${record ? '' : best ? ` · Best ${best.toLocaleString()}` : ''}`;
  $('end').dataset.outcome = won ? 'victory' : 'defeat';
  $('end').dataset.mode = boss ? 'boss' : 'waves';
  if (boss && won) audio.victory();
  $('newBest').hidden = !record;
  // Results tiles, revealed one after another by CSS.
  const minutes = Math.floor(game.time / 60), seconds = Math.floor(game.time % 60);
  const tiles = boss
    ? [['Time', `${minutes}:${String(seconds).padStart(2, '0')}`], ['Perfect blocks', game.perfect],
      ['Best combo', game.bestCombo ?? 0], ['Health left', Math.max(0, Math.round(game.hp))]]
    : [['Score', game.score.toLocaleString()], ['Wave', game.wave], ['Defeated', game.kills],
      ['Best combo', game.bestCombo ?? 0], ['Perfect blocks', game.perfect], ['Time', `${minutes}:${String(seconds).padStart(2, '0')}`]];
  $('endStats').replaceChildren(...tiles.map(([label, value], i) => {
    const tile = document.createElement('div');
    tile.className = 'end-stat';
    tile.style.setProperty('--i', i);
    tile.innerHTML = '<span></span><strong></strong>';
    tile.firstChild.textContent = label;
    tile.lastChild.textContent = value;
    return tile;
  }));
  $('retry').textContent = boss ? 'Rematch' : 'Play again';
  $('choose').textContent = boss ? 'Main menu' : 'Choose element';
  $('choose').hidden = false;
  $('editBuild').hidden = !boss;
  $('end').hidden = false;
  $('retry').focus();
  hud();
  say(boss ? 'Duel complete. Rematch or edit your build.' : 'Battle complete. Play again or try another element.')
}

function pause() {
  simulation.reset();
  if (state === 'play') {
    state = 'paused';
    held.clear();
    blocks.clear();
    game.block = false;
    $('pause').textContent = 'Resume';
    $('pause').setAttribute('aria-label', 'Resume game');
    $('endLabel').textContent = 'Combat paused';
    $('endTitle').textContent = 'Take a break';
    $('result').textContent = 'Your match is paused.';
    $('retry').textContent = 'Resume match';
    $('choose').hidden = true;
    $('editBuild').hidden = true;
    $('end').hidden = false;
    $('retry').focus();
    hud()
  } else if (state === 'paused') {
    state = 'play';
    $('end').hidden = true;
    $('pause').textContent = 'Pause';
    $('pause').setAttribute('aria-label', 'Pause game');
    $('pause').focus();
    hud()
  }
}

function menu(main = false) {
  state = main ? 'mode' : 'menu';
  game = null;
  audio.setMusic(0);
  $('modeMenu').hidden = !main;
  $('menu').hidden = main;
  $('end').hidden = true;
  $('upgrade').hidden = true;
  $('bossHud').hidden = true;
  $('bossCinematic').hidden = true;
  $('waveSetup').append($('elementSetup'));
  $('waveDifficulty').hidden = false;
  $('bossDifficultyRow').hidden = true;
  $('pause').disabled = true;
  $('hp').textContent = '100';
  $('kills').textContent = '0';
  $('upgradeCount').textContent = '0';
  $('spiritCount').textContent = '0';
  $('spiritShop').disabled = true;
  $('status').textContent = 'Ready to battle';
  $('roundLabel').textContent = 'Wave';
  $('wave').textContent = '1';
  $('score').textContent = '0';
  $('charge').textContent = '0%';
  setMeter(healthBar, 1);
  setMeter(chargeBar, 0);
  healthBar.removeAttribute('data-critical');
  chargeBar.removeAttribute('data-ready');
  $('special').disabled = true;
  blendButton.hidden = true;
  blendButton.parentElement.classList.remove('has-blend');
  $('block').querySelector('small').textContent = 'Hold S';
  say(main ? 'Choose a battle mode.' : 'Choose an element to begin.');
  (main ? $('wavesMode') : document.querySelector('[data-element="'+chosen+'"]')).focus();
}
$('wavesMode').onclick = () => menu();
$('bossMode').onclick = () => prepareBoss();
$('wavesBack').onclick = $('buildBack').onclick = () => menu(true);
$('buildReset').onclick = () => prepareBoss();
$('bossDifficulty').onchange = updateBossDifficulty;
$('editBuild').onclick = () => prepareBoss(bossLoadout);
$('start').onclick = start;
$('spiritShop').onclick = () => openSpiritShop();
$('leaveShop').onclick = leaveSpiritShop;
$('viewStats').onclick = toggleShopStats;
$('jumpSkills').onclick = jumpToSkills;
$('pause').onclick = pause;
function retry() {
  if (state === 'paused') pause();
  else if (game?.mode === 'boss') startBoss(false);
  else start();
}
$('retry').onclick = retry;
$('choose').onclick = () => menu(game?.mode === 'boss');

const keymap = { a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', ' ': 'cast', s: 'block', arrowdown: 'block', q: 'special', e: 'blend' };

addEventListener('keydown', ev => {
  let k = ev.key.toLowerCase();
  if (k === 'escape' && state === 'upgrade') {
    ev.preventDefault();
    if (!ev.repeat) {
      if (!$('shopStats').hidden) toggleShopStats();
      else if (game.mode === 'boss') menu(true);
      else leaveSpiritShop();
    }
    return;
  }
  if (k === 'escape' && state === 'menu') {
    ev.preventDefault();
    if (!ev.repeat) menu(true);
    return;
  }
  if (k === 'escape' && (state === 'play' || state === 'paused')) {
    ev.preventDefault();
    if (!ev.repeat) pause();
    return
  }
  let a = keymap[k];
  if (!a || state !== 'play' || game.bossAwakening || (ev.target.tagName === 'BUTTON' && k === ' ' && ev.target !== $('pause'))) return;
  ev.preventDefault();
  if (a === 'block') blockOn('key:'+k);
  else if (a === 'cast') {
    held.add('key:'+k);
    if (!ev.repeat) act(a)
  } else if (!ev.repeat)act(a)
});

addEventListener('keyup', ev => {
  let k = ev.key.toLowerCase(), a = keymap[k];
  if (a === 'block') blockOff('key:'+k);
  if (a === 'cast') held.delete('key:'+k)
});

addEventListener('blur', () => {
  held.clear();
  blocks.clear();
  if (state === 'play') pause()
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'play') pause()
});
for (const b of combatButtons) {
  let a = b.dataset.action;
  let release = e => {
    if (a === 'block') blockOff('pointer:'+e.pointerId);
    if (a === 'cast') held.delete('pointer:'+e.pointerId);
    b.classList.remove('active')
  };
  b.addEventListener('pointerdown', e => {
    if (state !== 'play') return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    b.classList.add('active');
    if (a === 'block') blockOn('pointer:'+e.pointerId);
    else {
      if (a === 'cast') held.add('pointer:'+e.pointerId);
      act(a)
    }
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(event, release);
  b.addEventListener('click', e => {
    if (e.detail === 0 && a !== 'block') act(a)
  });
  b.addEventListener('keydown', e => {
    if ((e.key === ' ' || e.key === 'Enter') && a === 'block') {
      e.preventDefault();
      blockOn('button')
    }
  });
  b.addEventListener('keyup', e => {
    if ((e.key === ' ' || e.key === 'Enter') && a === 'block') {
      e.preventDefault();
      blockOff('button')
    }
  })
}
select('fire');
for (const button of combatButtons) button.disabled = true;
// The renderer sees the current run, while adapters use named game actions.

export function getGameState() {
  return { state, chosen, game };
}

export function enterVersus() {
  if (state !== 'mode') return false;
  state = 'versus';
  $('modeMenu').hidden = true;
  return true;
}

export function leaveVersus() {
  if (state === 'versus') menu(true);
}

export function duelSound(kind, element) {
  if (kind === 'Perfect block') audio.perfect();
  else if (kind === 'cast' || kind === 'special') audio.spell([element], kind);
}

// The opening's soundtrack plays only when the player has turned sound on.
export const openingScore = () => soundOn ? audio.opening() : null;

export const playerActions = { act, blockOn, blockOff, holdMotion, releaseMotionCast, selectMotionLane, pause, start, retry, select };

export { advanceCombat, update };
