import { lanes, playerY } from './shared.js';

export const BOSS_NAME = 'Rift Colossus';
export const BOSS_BUDGET = 150;
export const BOSS_PHASES = ['Awakening', 'Fracture', 'Rift Unbound'];
export const BOSS_MOVES = {
  cleave: { name: 'Rift Cleave', cue: 'Find the unmarked lane', color: '#ffa9cc', wind: 1.09, damage: 28 },
  meteor: { name: 'Meteor Crown', cue: 'The impact lanes light up in sequence', color: '#ffbe76', wind: 1.14, damage: 23 },
  singularity: { name: 'Singularity', cue: 'All lanes · shield the blast', color: '#d1b7ff', wind: 1.37, damage: 35 }
};

const patterns = [
  ['cleave', 'meteor'], ['singularity', 'meteor', 'cleave'], ['meteor', 'cleave', 'singularity']
];
const allLanes = [0, 1, 2];

export function makeColossus(healthFactor) {
  const hp = Math.round(1050 * healthFactor);
  return { type: 'colossus', lane: 1, x: lanes[1], y: 135, hp, max: hp, phase: 1,
    move: null, sequence: 0, timer: 1.6, wind: 0, windMax: 0, targets: [], burn: 0, slow: 0, flash: 0 };
}

export function tickColossus(boss, lane, dt, pace) {
  const health = boss.hp / boss.max;
  const phase = health <= .34 ? 3 : health <= .67 ? 2 : 1;
  if (phase !== boss.phase) {
    boss.phase = phase;
    boss.sequence = 0;
  }
  if (boss.wind > 0) {
    boss.wind = Math.max(0, boss.wind - dt);
    if (boss.wind > 0) return;
    const move = BOSS_MOVES[boss.move];
    boss.timer = [1.70, 1.38, 1.08][phase - 1] / pace;
    const targetLanes = boss.move === 'singularity' ? [null] : boss.targets;
    const flights = boss.move === 'meteor' ? [.62, 1.00, 1.38] : [.48, .52];
    return { shots: targetLanes.map((target, i) => ({
      kind: 'enemy', attack: 'colossus', move: boss.move, lane: target,
      x: boss.x, y: boss.y + 18, tx: lanes[target ?? 1], ty: playerY - 13,
      life: 0, duration: flights[i], damage: move.damage + (phase - 1) * 2
    })) };
  }
  boss.timer -= dt * (boss.slow > 0 ? .56 : 1);
  if (boss.timer > 0) return;
  const pattern = patterns[phase - 1];
  const move = pattern[boss.sequence++ % pattern.length];
  boss.move = move;
  boss.wind = boss.windMax = BOSS_MOVES[move].wind / (1 + (phase - 1) * .09);
  if (move === 'cleave') {
    boss.targets = [lane, lane === 1 ? (boss.sequence % 2 ? 0 : 2) : 1];
  } else if (move === 'meteor') {
    boss.targets = [lane, ...allLanes.filter(other => other !== lane)];
  } else boss.targets = allLanes;
  return { move };
}

export function bossWarnings(game) {
  const warnings = [Infinity, Infinity, Infinity];
  if (game?.mode !== 'boss') return warnings;
  const boss = game.enemies[0];
  if (boss?.wind > 0) {
    const targets = boss.move === 'meteor' ? boss.targets.slice(0, 1) : boss.targets;
    for (const lane of targets) warnings[lane] = boss.wind;
  }
  for (const shot of game.shots) {
    if (shot.attack !== 'colossus') continue;
    const remaining = shot.duration - shot.life;
    if (shot.move === 'meteor' && remaining > .72) continue;
    for (const lane of shot.lane === null ? allLanes : [shot.lane]) warnings[lane] = Math.min(warnings[lane], remaining);
  }
  return warnings;
}
