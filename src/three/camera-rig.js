import { awakeningShot } from '../boss-cinematic.js';
import { recentMoments, specialEvent } from '../presentation.js';
import { clamp } from '../shared.js';
import { worldZ } from './colosseum.js';

const mix = (from, to, amount) => from + (to - from) * amount;

function blendAspect(aspect, narrow, square, wide) {
  const fromNarrow = clamp((aspect - 1.02) / .23, 0, 1);
  const fromSquare = clamp((aspect - 1.42) / .27, 0, 1);
  return mix(mix(narrow, square, fromNarrow), wide, fromSquare);
}

export function frameCamera(camera, aspect, snapshot, settings, finale = -1) {
  const { game, state, versus } = snapshot;
  const { reduced, shake } = settings;
  let mode = 'combat';
  let x = 0, y, z, targetX = 0, targetY, targetZ, roll = 0, zoom;

  if (versus) {
    mode = 'versus';
    y = blendAspect(aspect, 10.2, 8.6, 7.7);
    z = blendAspect(aspect, 16.8, 14.2, 12.4);
    zoom = blendAspect(aspect, 1, 1.06, 1.06);
    targetY = .9;
    targetZ = mix(-.4, -1.5, clamp((aspect - 1.02) / .23, 0, 1));
    if (!reduced && shake && versus.phase === 'fight') {
      const amount = Math.max(versus.players[0].hit, versus.players[1].hit) * .18;
      x += Math.sin(versus.time * 83) * amount;
      y += Math.cos(versus.time * 63) * amount;
    }
  } else if (!game) {
    mode = 'preview';
    const wide = aspect >= 1.15;
    y = 3.8;
    z = wide ? 10.8 : 11.6;
    targetX = wide ? -.95 : 0;
    targetY = wide ? 1.65 : .2;
    targetZ = .3;
    zoom = 1;
  } else {
    const boss = game.mode === 'boss';
    y = 5.85;
    z = blendAspect(aspect, 17.4, 15.2, 13.5) + (boss ? .85 : 0);
    targetY = boss ? 2.24 : 1.17;
    targetZ = -2.1;
    zoom = blendAspect(aspect, 1.04, 1.04, 1.08);
    if (game.bossAwakening) {
      mode = reduced ? 'awakening-steady' : 'awakening';
      const shot = !reduced && awakeningShot(game.bossAwakening);
      if (shot && game.enemies[0]) {
        const bossZ = worldZ(game.enemies[0].y);
        x = shot.side;
        y += shot.height;
        z = mix(z, bossZ + blendAspect(aspect, 10.8, 9.65, 9.65), shot.push);
        targetY += shot.aim + .30 * shot.push;
        targetZ = mix(targetZ, bossZ, shot.push);
        zoom = mix(zoom, 1, shot.push);
        roll = shot.roll;
      }
    } else if (!reduced && state !== 'end') {
      if (game.waveText > 1) {
        mode = 'wave-intro';
        const t = Math.min(1, game.waveText - 1);
        const rise = t * t * (3 - 2 * t);
        y += rise * 2.1;
        z += rise * 3.2;
        x += Math.sin(rise * Math.PI) * 1.4;
      }
      if (shake) {
        // One small axial push follows the spell envelope. Leave side-to-side
        // movement to damage feedback, without disturbing the player's aim.
        const spell = specialEvent(game);
        if (spell) {
          const progress = 1 - clamp(game.specialFx / spell.duration, 0, 1);
          z -= (.07 + spell.level * .04) * Math.sin(progress * Math.PI) ** 2;
        }
        const amount = game.hit * .22;
        x += Math.sin(game.time * 83) * amount;
        y += Math.cos(game.time * 63) * amount;
        let punch = 0;
        for (const { time, kind, type } of recentMoments(game)) {
          const age = game.time - time;
          if (age < 0 || age > .2 || kind === 'spawn') continue;
          const strength = kind === 'perfect' ? .55 : type === 'guardian' || type === 'colossus' ? .7 : .3;
          punch = Math.max(punch, strength * (1 - age / .2) ** 2);
        }
        z -= punch;
        y -= punch * .25;
      }
    }
    if (finale >= 0) {
      mode = reduced ? 'victory-steady' : 'victory';
      if (!reduced) {
        const dolly = Math.sin(Math.PI * clamp(finale / 3.4, 0, 1));
        y += .32 * dolly;
        z -= .65 * dolly;
        targetY += .14 * dolly;
      }
    }
  }

  if (camera.aspect !== aspect || camera.zoom !== zoom) {
    camera.aspect = aspect;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }
  camera.position.set(x, y, z);
  camera.lookAt(targetX, targetY, targetZ);
  if (roll) camera.rotateZ(roll);
  camera.updateMatrixWorld();
  return mode;
}
