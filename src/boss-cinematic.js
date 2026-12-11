import { BOSS_FORMS } from './boss.js';
import { clamp } from './shared.js';

const normal = [0, 0, 0, 0, 0];
// Time, push-in, lateral position, height offset, aim height, and roll.
const shots = {
  2: [
    [0, ...normal], [.23, .82, -2.80, -2.15, .99, -.028],
    [.44, 1, -1.88, -1.69, 1.13, -.016], [.74, .93, -.33, -1.04, 1.07, 0],
    [1, ...normal]
  ],
  3: [
    [0, ...normal], [.22, .73, 3.25, -.22, 1.52, .032],
    [.46, .95, 1.88, -.69, 1.66, .019], [.61, 1, .72, -.54, 1.78, .008],
    [.78, .83, -.66, .16, 1.52, -.009], [1, ...normal]
  ]
};

export const BOSS_SKIES = [
  { haze: '#674963', rim: '#d6a7ed', key: '#ffd29a', edge: '#a0beff' },
  { haze: '#963d28', rim: '#ffad60', key: '#ffaf6e', edge: '#ff7968' },
  { haze: '#473776', rim: '#b8a1ff', key: '#c8b4ff', edge: '#856cff' }
];

const ease = value => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

export function awakeningShot(shift) {
  if (!shift) return null;
  const track = shots[shift.phase];
  const time = clamp(shift.elapsed / shift.duration, 0, 1);
  if (!time || time === 1) return null;
  const end = track.findIndex(frame => frame[0] >= time);
  const a = track[end - 1], b = track[end];
  const mix = ease((time - a[0]) / (b[0] - a[0]));
  const [push, side, height, aim, roll] = a.slice(1).map((value, index) => value + (b[index + 1] - value) * mix);
  return { push, side, height, aim, roll };
}

export function bossAtmosphere(game) {
  if (game?.mode !== 'boss') return null;
  const shift = game.bossAwakening;
  const to = shift?.phase ?? game.enemies[0]?.phase ?? (game.won ? 3 : 1);
  if (!shift) return { from: to, to, mix: 1, pulse: null };
  const reveal = BOSS_FORMS[to - 1].reveal;
  const time = shift.elapsed / shift.duration;
  const pulse = (time - reveal) / .29;
  return { from: to - 1, to, mix: ease((time - .10) / (reveal + .025 - .10)),
    pulse: pulse >= 0 && pulse < 1 ? pulse : null };
}
