import { clamp, lanes, playerY } from './shared.js';

export const BOSS_NAME = 'Rift Colossus';
export const BOSS_BUDGET = 150;
export const BOSS_DIFFICULTIES = {
  easy: { name: 'Easy', hp: 820, damage: .76, pace: .82, telegraph: 1.20 },
  normal: { name: 'Normal', hp: 1050, damage: 1, pace: 1, telegraph: 1 },
  hard: { name: 'Hard', hp: 1320, damage: 1.24, pace: 1.24, telegraph: .90 }
};

export const BOSS_FORMS = [
  { name: 'Rift Colossus', color: '#ffa9cc', recovery: 1.70, windScale: 1, damage: 1 },
  { name: 'Obsidian Ascendant', color: '#ffb65e', threshold: .66, duration: 2.35,
    reveal: .46, attack: 'eruption', recovery: 1.42, windScale: .94, damage: 1.13 },
  { name: 'Void Incarnate', color: '#beadff', threshold: .33, duration: 2.60,
    reveal: .49, attack: 'void', recovery: 1.18, windScale: .87, damage: 1.27 }
];
export const BOSS_MOVES = {
  cleave: { name: 'Rift Cleave', cue: 'Find the unmarked lane', color: '#ffa9cc', wind: 1.09, damage: 28, flights: [.48, .52] },
  meteor: { name: 'Meteor Crown', cue: 'The impact lanes light up in sequence', color: '#ffbe76',
    wind: 1.14, damage: 23, flights: [.62, 1.00, 1.38], firstLanes: 1 },
  singularity: { name: 'Singularity', cue: 'All lanes · shield the blast', color: '#d1b7ff', wind: 1.37, damage: 35, flights: [.48] },
  eruption: { name: 'Obsidian Eruption', cue: 'Dodge two rising pillars in sequence', color: '#ffbb68',
    wind: 1.18, damage: 30, flights: [.59, 1.08], firstLanes: 1 },
  void: { name: 'Void Crossfire', cue: 'Center first, then step out', color: '#c1b4ff',
    wind: 1.32, damage: 31, flights: [.61, .61, 1.21], firstLanes: 2 }
};

const patterns = [
  ['cleave', 'meteor'], ['eruption', 'singularity', 'meteor', 'cleave'], ['void', 'singularity', 'eruption', 'meteor', 'cleave']
];
const allLanes = [0, 1, 2];

export function makeColossus(difficulty = 'normal') {
  const { hp } = BOSS_DIFFICULTIES[difficulty];
  return { type: 'colossus', lane: 1, x: lanes[1], y: 135, hp, max: hp, phase: 1,
    move: null, sequence: 0, timer: 1.6, wind: 0, windMax: 0, targets: [], burn: 0, slow: 0, flash: 0 };
}

export function beginAwakening(boss) {
  const next = BOSS_FORMS[boss.phase];
  if (!next || boss.hp > boss.max * next.threshold) return null;
  boss.hp = boss.max * next.threshold;
  boss.phase++;
  boss.sequence = 0;
  boss.wind = 0;
  boss.move = null;
  boss.targets = [];
  boss.timer = .72;
  return { phase: boss.phase, elapsed: 0, duration: next.duration };
}

export function bossAppearance(game) {
  const shift = game.bossAwakening;
  if (shift && shift.elapsed / shift.duration < BOSS_FORMS[shift.phase - 1].reveal) return shift.phase - 1;
  return game.enemies[0]?.phase ?? 1;
}

export function awakeningZoom(shift) {
  if (!shift) return 0;
  const p = shift.elapsed / shift.duration;
  const ease = value => {
    const x = clamp(value, 0, 1);
    return x * x * (3 - 2 * x);
  };
  return ease(p / .26) * ease((1 - p) / .24);
}

export function tickColossus(boss, lane, dt, { pace, telegraph }) {
  const form = BOSS_FORMS[boss.phase - 1];
  if (boss.wind > 0) {
    boss.wind = Math.max(0, boss.wind - dt);
    if (boss.wind > 0) return;
    const move = BOSS_MOVES[boss.move];
    boss.timer = Math.max(form.recovery / pace, move.flights[move.flights.length - 1] + .16);
    const targetLanes = boss.move === 'singularity' ? [null] : boss.targets;
    return { shots: targetLanes.map((target, i) => ({
      kind: 'enemy', attack: 'colossus', move: boss.move, lane: target,
      x: boss.x, y: boss.y + 18, tx: lanes[target ?? 1], ty: playerY - 13,
      life: 0, duration: move.flights[i], damage: move.damage * form.damage
    })) };
  }
  boss.timer -= dt * (boss.slow > 0 ? .56 : 1);
  if (boss.timer > 0) return;
  const pattern = patterns[boss.phase - 1];
  const move = pattern[boss.sequence++ % pattern.length];
  boss.move = move;
  boss.wind = boss.windMax = BOSS_MOVES[move].wind * form.windScale * telegraph;
  if (move === 'cleave' || move === 'eruption') {
    boss.targets = [lane, lane === 1 ? (boss.sequence % 2 ? 0 : 2) : 1];
  } else if (move === 'meteor') {
    boss.targets = [lane, ...allLanes.filter(other => other !== lane)];
  } else if (move === 'void') boss.targets = [0, 2, 1];
  else boss.targets = allLanes;
  return { move };
}

export function bossWarnings(game) {
  const warnings = [Infinity, Infinity, Infinity];
  if (game?.mode !== 'boss' || game.bossAwakening) return warnings;
  const boss = game.enemies[0];
  if (boss?.wind > 0) {
    const first = BOSS_MOVES[boss.move].firstLanes;
    const targets = first ? boss.targets.slice(0, first) : boss.targets;
    for (const lane of targets) warnings[lane] = boss.wind;
  }
  for (const shot of game.shots) {
    if (shot.attack !== 'colossus') continue;
    const remaining = shot.duration - shot.life;
    if (BOSS_MOVES[shot.move].firstLanes && remaining > .72) continue;
    for (const lane of shot.lane === null ? allLanes : [shot.lane]) warnings[lane] = Math.min(warnings[lane], remaining);
  }
  return warnings;
}
