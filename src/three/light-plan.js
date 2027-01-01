import { HAND_OFFSET, spellX, spellY } from './spell-path.js';
// Which spells, impacts and boss moments light the arena this frame. Pure: it reads the
// game snapshot and returns light requests ranked by gameplay importance, so the budget
// and every element's look can be tested without WebGL. Nothing here allocates per
// request beyond the small reusable list below.
import { BOSS_FORMS, BOSS_MOVES } from '../boss.js';
import { BUDDIES } from '../buddies.js';
import { bossImpacts, buddyAttack, castPose, recentImpacts, recentMoments, specialEvent } from '../presentation.js';
import { PLAYER_Z, worldX, worldZ } from './colosseum.js';
import { DUEL_Z } from './duel.js';
import { lanes } from '../shared.js';

// Slots compiled into the shader. Profiles light at most this many at once; unused slots
// cost one skipped loop iteration, and the count never changes, so no shader variants.
export const LIGHT_SLOTS = 4;

// Core combat feedback outranks atmosphere: when the budget is tight, decorative light
// (boss ambience, burning enemies, torches) goes first.
export const PRIORITY = Object.freeze({
  finale: 100, awakening: 100, special: 96, blend: 94, bossImpact: 88, impact: 78, kill: 72,
  playerShot: 70, buddy: 64, bossWindup: 60, cast: 56, enemyShot: 46, enemyWindup: 36,
  decorative: 20
});
export const DECORATIVE = 40;

// Distinct warm, cool, emerald and violet palettes. `flash` is the brief bright core.
export const ELEMENT_LIGHT = Object.freeze({
  fire: { color: 0xff6a24, flash: 0xffc27a },
  water: { color: 0x3cbcff, flash: 0xc8f6ff },
  earth: { color: 0x6edb4c, flash: 0xe2c087 },
  lightning: { color: 0x9b6bff, flash: 0xf1eaff },
  caster: { color: 0xff5fae, flash: 0xffc2e2 },
  charger: { color: 0x4dffb2, flash: 0xc8ffe6 },
  heavy: { color: 0xff8f45, flash: 0xffd3a5 },
  guardian: { color: 0xffb54d, flash: 0xffe6b8 },
  colossus: { color: 0xff6fae, flash: 0xffd1ea }
});
const BOSS_PHASE_LIGHT = [0xd55dff, 0xff6a1e, 0x7a58ff];
const hex = color => parseInt(color.slice(1), 16);
const MOVE_LIGHT = Object.fromEntries(Object.entries(BOSS_MOVES).map(([id, move]) => [id, hex(move.color)]));
const BUDDY_LIGHT = Object.fromEntries(Object.entries(BUDDIES).map(([id, buddy]) => [id, hex(buddy.color)]));
const byImportance = (a, b) => b.priority - a.priority || b.intensity - a.intensity;

const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
// Quick rise, smooth decay: the shape of every flash.
const flash = (age, length) => age < 0 || age >= length ? 0 : Math.min(1, age / .035) * (1 - age / length) ** 1.6;

export function createLightPlan() {
  const requests = [], ranked = [];
  let used = 0;

  function push(priority, x, y, z, color, intensity, radius) {
    if (!(intensity > .02)) return;
    let request = requests[used];
    if (!request) requests[used] = request = {};
    used++;
    request.priority = priority;
    request.x = x; request.y = y; request.z = z;
    request.color = color;
    request.intensity = intensity;
    request.radius = radius;
  }

  function special(game, reduced) {
    const event = specialEvent(game);
    if (!event) return;
    const progress = 1 - Math.min(1, game.specialFx / event.duration);
    const swell = reduced ? .7 : Math.sin(Math.PI * Math.min(.999, progress * 1.08)) ** .6;
    const level = event.blend ? 3 : event.level;
    const targets = event.targets;
    let cx = 0, cy = 0;
    for (const target of targets) { cx += target.x; cy += target.y; }
    cx = worldX(targets.length ? cx / targets.length : event.x);
    const cz = worldZ(targets.length ? cy / targets.length : 260);
    const elements = event.blend?.elements;
    const count = elements?.length ?? 1;
    for (let i = 0; i < count; i++) {
      const element = elements ? elements[i] : event.element;
      const palette = ELEMENT_LIGHT[element];
      // Lightning strikes in controlled pulses; Reduced motion holds a steady light.
      const pulse = element === 'lightning' && !reduced ? .72 + .28 * Math.max(0, Math.sin(game.time * 31 + i)) : 1;
      const strength = (2.4 + level * 1.5) * swell * pulse;
      push(i ? PRIORITY.blend : PRIORITY.special, cx + (i ? 1.6 : -.4) * (count > 1), 1.6 + level * .45,
        cz, palette.color, strength, 6 + level * 1.2);
    }
    // The caster glows with the spell's light as it leaves their hands.
    const near = ELEMENT_LIGHT[elements ? elements[0] : event.element];
    push(PRIORITY.special - 2, worldX(event.x), 1.7, PLAYER_Z - .8, near.flash,
      (1.5 + level * .6) * Math.max(0, 1 - progress * 1.7), 4.2);
  }

  function boss(game, reduced) {
    const colossus = game.enemies[0]?.type === 'colossus' ? game.enemies[0] : null;
    const shift = game.bossAwakening;
    if (colossus && shift) {
      const form = BOSS_FORMS[shift.phase - 1];
      const p = shift.elapsed / shift.duration, reveal = form.reveal;
      const gather = ease(p / reveal);
      const burst = p >= reveal ? flash((p - reveal) * shift.duration, 1.6) : 0;
      const color = BOSS_PHASE_LIGHT[shift.phase - 1];
      push(PRIORITY.awakening, 0, 3.6 + gather * .8, worldZ(colossus.y) + 1.4, color,
        (reduced ? 1.4 : 1.2 + gather * 2.2) + burst * 4.5, 8 + burst * 3);
      return;
    }
    if (colossus) {
      // Each phase keeps its own low light: rift pink, magma from the cracks, void violet.
      const z = worldZ(colossus.y);
      const breathe = reduced ? 1 : .85 + .15 * Math.sin(game.time * (colossus.phase === 2 ? 2.7 : 1.3));
      push(PRIORITY.decorative + 10, 0, colossus.phase === 2 ? .5 : 2.4, z + 1.6,
        BOSS_PHASE_LIGHT[colossus.phase - 1], (colossus.phase === 1 ? 1.1 : 1.8) * breathe, 7.5);
      if (colossus.wind > 0) {
        const charge = 1 - colossus.wind / colossus.windMax;
        push(PRIORITY.bossWindup, 0, 3.9 + charge * .5, z + 1.1,
          MOVE_LIGHT[colossus.move], 1 + charge * 2.6, 6);
      }
    }
    for (const impact of bossImpacts(game)) {
      const age = game.time - impact.time;
      const wide = impact.move === 'singularity';
      push(PRIORITY.bossImpact, worldX(impact.x), .9, worldZ(impact.y),
        MOVE_LIGHT[impact.move], flash(age, .62) * (wide ? 6 : 4.5), wide ? 9 : 6);
    }
  }

  function combat(game, chosen, reduced) {
    for (const shot of game.shots) {
      if (shot.attack === 'colossus') continue;
      const p = Math.min(1, shot.life / shot.duration);
      const element = shot.kind === 'player' ? shot.element : shot.attack;
      const palette = ELEMENT_LIGHT[element] ?? ELEMENT_LIGHT.caster;
      push(shot.kind === 'player' ? PRIORITY.playerShot : PRIORITY.enemyShot,
        spellX(shot, p), shot.kind === 'player' ? spellY(p) : 1.15 + Math.sin(p * Math.PI) * .43, worldZ(shot.y + (shot.ty - shot.y) * p),
        palette.color, shot.kind === 'player' ? 2.1 : 1.3, 4.2);
    }
    for (const impact of recentImpacts(game)) {
      const age = game.time - impact.time;
      const palette = ELEMENT_LIGHT[impact.element];
      const bolt = impact.element === 'lightning';
      // Earth lands heavy: a low, wide wash of warm stone light across the floor.
      const low = impact.element === 'earth';
      push(PRIORITY.impact, worldX(impact.x), low ? .45 : 1.1, worldZ(impact.y),
        age < .06 ? palette.flash : palette.color, flash(age, bolt ? .2 : .36) * (bolt ? 4.2 : 3.2), low ? 5.6 : 4.4);
    }
    for (const moment of recentMoments(game)) {
      if (moment.kind !== 'kill') continue;
      const age = game.time - moment.time;
      const palette = ELEMENT_LIGHT[moment.type] ?? ELEMENT_LIGHT.guardian;
      push(PRIORITY.kill, worldX(moment.x), 1.2, worldZ(moment.y), palette.flash, flash(age, .45) * 3.6, 5);
    }
    const buddy = buddyAttack(game);
    if (buddy) {
      const age = game.time - buddy.time;
      push(PRIORITY.buddy, worldX(buddy.primary.x), 1.1, worldZ(buddy.primary.y),
        BUDDY_LIGHT[buddy.id], flash(age, .8) * 3.2, 5);
    }
    const cast = castPose(game);
    if (cast > 0 && ELEMENT_LIGHT[chosen]) {
      push(PRIORITY.cast, worldX(game.x) - HAND_OFFSET, 1.8, PLAYER_Z - .76, ELEMENT_LIGHT[chosen].flash, cast * 1.7, 3.4);
    }
    for (const enemy of game.enemies) {
      if (enemy.type === 'colossus') continue;
      const z = worldZ(enemy.y), x = worldX(enemy.x);
      if (enemy.wind > 0) {
        const charge = 1 - enemy.wind / (enemy.windMax ?? 1.2);
        push(PRIORITY.enemyWindup, x, 1.9, z + .5, ELEMENT_LIGHT[enemy.type]?.color ?? 0xffb54d, charge * 1.6, 3.5);
      } else if (enemy.burn > 0 && !reduced) {
        push(PRIORITY.decorative, x, .8, z + .4, 0xff7a2a, (.8 + .3 * Math.sin(game.time * 17 + x)) * Math.min(1, enemy.burn / .6), 3);
      }
    }
  }

  // Local Versus: each fighter's spell lights its path; guards glow in the team colour.
  function versus(match, reduced) {
    for (const shot of match.shots) {
      const p = Math.min(1, shot.life / shot.duration);
      const fromZ = DUEL_Z[shot.ownerId], toZ = DUEL_Z[shot.targetId];
      const x0 = worldX(shot.fromX), x1 = worldX(lanes[shot.lane]);
      push(shot.special ? PRIORITY.special : PRIORITY.playerShot, x0 + (x1 - x0) * p,
        1.35 + Math.sin(p * Math.PI) * .6, fromZ + (toZ - fromZ) * p, ELEMENT_LIGHT[shot.element].color,
        shot.special ? 4.5 : 2.2, shot.special ? 6.5 : 4.2);
    }
    for (const player of match.players) {
      if (player.castFlash > 0 && !reduced) {
        push(PRIORITY.cast, worldX(player.x), 1.5, DUEL_Z[player.id], ELEMENT_LIGHT[player.element].flash,
          Math.min(1, player.castFlash / .16) * 2, 3.6);
      } else if (player.block) {
        push(PRIORITY.enemyWindup, worldX(player.x), 1.3, DUEL_Z[player.id], ELEMENT_LIGHT[player.element].color, 1.2, 3.2);
      }
    }
  }

  // Requests for this frame, highest priority first, trimmed to `budget`. `decorative`
  // false drops atmosphere-only light first when Auto or camera tracking needs headroom.
  function plan(game, chosen, { budget = LIGHT_SLOTS, reduced = false, decorative = true, finale = -1, bossZ = 0, duel = null } = {}) {
    used = 0;
    if (duel) versus(duel, reduced);
    if (game && game.hp !== 0) {
      if (game.mode === 'boss') boss(game, reduced);
      special(game, reduced);
      combat(game, chosen, reduced);
    }
    if (finale >= 0) {
      // The Colossus's core breaks open, then the light settles into dawn.
      const burst = finale < 1.25 ? ease(finale / 1.25) : flash(finale - 1.25, 2.2);
      push(PRIORITY.finale, 0, 3.2, bossZ + 1, finale < 1.25 ? 0xffe0a8 : 0xfff2d6, 2 + burst * 7, 9.5);
    }
    ranked.length = 0;
    for (let i = 0; i < used; i++) {
      if (decorative || requests[i].priority >= DECORATIVE) ranked.push(requests[i]);
    }
    ranked.sort(byImportance);
    if (ranked.length > budget) ranked.length = Math.max(0, budget);
    return ranked;
  }

  // Every request this frame before the budget (for glow cards and diagnostics):
  // `requests[0 .. requested - 1]`.
  return { plan, requests, get requested() { return used; } };
}
