import { lanes, playerY } from './shared.js';

const all = [0, 1, 2];
const adjacent = (lane, sequence) => lane === 1 ? (sequence % 2 ? 0 : 2) : 1;
const opposite = (lane, sequence) => lane === 1 ? adjacent(lane, sequence) : 2 - lane;

export const WAVE_ATTACKS = {
  bolt: { style: 'bolt', wind: .8, flights: [.72], damage: [15], targets: lane => [lane] },
  rush: { name: 'Lancer Rush', cue: 'Step out of the marked lane', style: 'rush', color: '#86f3c7',
    wind: .65, flights: [.38], damage: [21], targets: lane => [lane] },
  return: { name: 'Rebound Dash', cue: 'Two lanes strike in sequence', style: 'rush', color: '#9cfff5',
    wind: .78, flights: [.43, .94], damage: [18, 17], targets: (lane, sequence) => [lane, opposite(lane, sequence)] },
  hammer: { name: 'Hammerfall', cue: 'Step off the fracture', style: 'stone', color: '#ffbd82',
    wind: 1.02, flights: [.65], damage: [27], targets: lane => [lane] },
  fault: { name: 'Fault Line', cue: 'Watch for a second fracture', style: 'stone', color: '#ffd495',
    wind: 1.14, flights: [.60, 1.12], damage: [24, 20], targets: (lane, sequence) => [lane, adjacent(lane, sequence)] },
  sweep: { name: 'Solar Sweep', cue: 'Take the open lane', style: 'rune', color: '#ffcc74',
    wind: 1.14, flights: [.62, .62], damage: [31, 31], targets: (lane, sequence) => [lane, adjacent(lane, sequence)] },
  volley: { name: 'Rune Volley', cue: 'Move between the falling runes', style: 'rune', color: '#ffd5a3',
    wind: 1.12, flights: [.59, 1.09, 1.59], damage: [26, 24, 22], targets: lane => [lane, ...all.filter(other => other !== lane)] },
  pulse: { name: 'Guardian Pulse', cue: 'All lanes · shield the wave', style: 'pulse', color: '#fff0a2',
    wind: 1.38, flights: [.57], damage: [33], targets: () => [null] }
};

const patterns = { caster: ['bolt'], charger: ['rush', 'return'], heavy: ['hammer', 'fault'], guardian: ['sweep', 'volley', 'pulse'] };

export function beginWaveAttack(enemy, lane, wave) {
  const pattern = patterns[enemy.type] ?? patterns.caster;
  const count = enemy.type === 'guardian' && wave < 10 ? 2 : enemy.type === 'charger' && wave < 4 ? 1 : pattern.length;
  enemy.attackSequence = (enemy.attackSequence ?? 0) + 1;
  const key = pattern[(enemy.attackSequence - 1) % count];
  const attack = WAVE_ATTACKS[key];
  enemy.waveMove = key;
  enemy.wind = enemy.windMax = attack.wind;
  enemy.targets = attack.targets(lane, enemy.attackSequence);
  return attack;
}

export function releaseWaveAttack(enemy) {
  const key = enemy.waveMove ?? (patterns[enemy.type] ?? patterns.caster)[0];
  const attack = WAVE_ATTACKS[key];
  return enemy.targets.slice(0, attack.flights.length).map((lane, index) => ({
    kind: 'enemy', attack: enemy.type, waveMove: key,
    x: enemy.x, y: enemy.y + 18, tx: lanes[lane ?? 1], ty: playerY - 25, lane,
    damage: attack.damage[index], duration: attack.flights[index], life: 0
  }));
}

// Show the first group during windup, then introduce later lanes as their own
// strike approaches. Both renderers use actual projectile time remaining.
export function waveThreats(game) {
  const warnings = [Infinity, Infinity, Infinity];
  let featured = null, soonest = Infinity;
  if (game?.mode !== 'waves') return { warnings, featured };

  function mark(lane, remaining) {
    if (lane === null) {
      for (const zone of all) warnings[zone] = Math.min(warnings[zone], remaining);
    } else warnings[lane] = Math.min(warnings[lane], remaining);
  }

  function feature(attack, remaining) {
    if (!attack?.name || remaining >= soonest) return;
    featured = attack;
    soonest = remaining;
  }

  for (const enemy of game.enemies) {
    if (!(enemy.wind > 0)) continue;
    const attack = WAVE_ATTACKS[enemy.waveMove];
    enemy.targets?.forEach((lane, index) => {
      if (!attack || attack.flights[index] === attack.flights[0]) mark(lane, enemy.wind);
    });
    feature(attack, enemy.wind + (attack?.flights[0] ?? 0));
  }
  for (const shot of game.shots) {
    const attack = WAVE_ATTACKS[shot.waveMove];
    if (!attack?.name) continue;
    const remaining = shot.duration - shot.life;
    if (remaining > .65) continue;
    mark(shot.lane, remaining);
    feature(attack, remaining);
  }
  return { warnings, featured };
}
