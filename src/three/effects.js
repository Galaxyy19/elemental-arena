import { PALETTES } from './art.js';
import { LANE_X, PLAYER_Z, worldX, worldZ } from './colosseum.js';
import { chainEvents } from '../presentation.js';

export function createEffects(T, scene, art) {
  const { geo, flat, own } = art;
  const vivid = flat(0xffffff);
  const translucent = flat(0xffffff, { transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide });
  const transform = new T.Object3D(), color = new T.Color();
  const lightning = own(new T.BufferGeometry());
  const vertices = new Float32Array(12 * 3 * 2 * 8);
  const positions = new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage);
  lightning.setAttribute('position', positions);
  const bolts = new T.LineSegments(lightning, flat(0xdcc8ff));
  bolts.frustumCulled = false;
  scene.add(bolts);

  function pool(geometry, material, limit) {
    const batch = own(new T.InstancedMesh(geometry, material, limit));
    batch.count = 0;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(batch);
    return { batch, limit };
  }
  const sparks = pool(geo.facet, vivid, 220);
  const stones = pool(geo.stone, vivid, 26);
  const shards = pool(geo.gem, vivid, 96);
  const rings = pool(geo.ring, vivid, 16);
  const marks = pool(geo.panel, translucent, 18);
  const pools = [sparks, stones, shards, rings, marks];
  function add(pool, x, y, z, sx, sy, sz, tint, rx = 0, ry = 0, rz = 0) {
    const { batch, limit } = pool;
    if (batch.count >= limit) return;
    const i = batch.count++;
    transform.position.set(x, y, z);
    transform.rotation.set(rx, ry, rz);
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    batch.setMatrixAt(i, transform.matrix);
    batch.setColorAt(i, color.set(tint));
  }

  let segments = 0;
  function bolt(x, y, z, tx, ty, tz, time, strength = .23) {
    if (segments + 8 > positions.count / 2) return;
    let ax = x, ay = y, az = z;
    for (let i = 1; i <= 8; i++) {
      const p = i / 8;
      const amplitude = Math.sin(p * Math.PI) * strength;
      const bx = x + (tx - x) * p + Math.sin(time * 42 + i * 11.1) * amplitude;
      const by = y + (ty - y) * p + Math.cos(time * 38 + i * 19.4) * amplitude;
      const bz = z + (tz - z) * p;
      const index = segments++ * 6;
      vertices[index] = ax; vertices[index + 1] = ay; vertices[index + 2] = az;
      vertices[index + 3] = bx; vertices[index + 4] = by; vertices[index + 5] = bz;
      ax = bx; ay = by; az = bz;
    }
  }

  function marker(lane, timer) {
    const x = LANE_X[lane];
    if (x === undefined) return;
    const tint = timer < .26 ? 0xffbe67 : 0xff4d48;
    add(marks, x, .071, .05, 2.74, .012, 13.7, tint);
    for (const side of [-1, 1]) {
      add(marks, x + side * 1.29, .09, .05, .08, .021, 13.7, 0xffebc6);
    }
    add(rings, x, .11, PLAYER_Z, .86, .86, .32, 0xffa273, -Math.PI / 2);
  }

  function projectile(shot, time, quality) {
    const p = Math.min(1, shot.life / shot.duration);
    const x = worldX(shot.x + (shot.tx - shot.x) * p);
    const z = worldZ(shot.y + (shot.ty - shot.y) * p);
    const y = 1.11 + Math.sin(p * Math.PI) * .43;
    const element = shot.kind === 'player' ? shot.element : shot.attack;
    const tint = PALETTES[element]?.light ?? 0xff8468;
    const dx = worldX(shot.tx) - worldX(shot.x), dz = worldZ(shot.ty) - worldZ(shot.y);
    const angle = Math.atan2(dx, dz);
    if (element === 'earth' || element === 'heavy') {
      add(stones, x, y, z, .34, .30, .28, 0x99a57b, time * 9, time * 11, angle);
      add(shards, x + .10, y + .09, z, .12, .20, .11, tint, time * 9, angle);
    } else if (element === 'water') {
      add(shards, x, y, z, .17, .54, .17, tint, Math.PI / 2, angle);
      add(shards, x + .15, y, z + .09, .073, .26, .073, 0xe7ffff, Math.PI / 2, angle);
    } else {
      add(sparks, x, y, z, .24, .24, .28, tint, time * 6);
      add(sparks, x, y, z, .14, .15, .31, element === 'fire' ? 0xfff0a8 : 0xfef2f5);
    }
    const trail = [3, 5, 8][quality];
    for (let i = 1; i <= trail; i++) {
      const f = Math.max(0, p - i * .024);
      const size = .15 * (1 - i / (trail + 1));
      const a = time * 9 + i * 1.7;
      add(element === 'water' ? shards : sparks, worldX(shot.x + (shot.tx - shot.x) * f) + Math.sin(a) * size,
        1.12 + Math.sin(f * Math.PI) * .40 + Math.cos(a) * .12,
        worldZ(shot.y + (shot.ty - shot.y) * f), size, size * 1.45, size, tint, a);
    }
    if (element === 'lightning') bolt(x - dx * .16, y, z - dz * .16, x, y, z, time);
  }

  function aura(game, chosen, quality, reduced) {
    const t = game.time, tint = PALETTES[chosen].light;
    for (const enemy of game.enemies) {
      const x = worldX(enemy.x), z = worldZ(enemy.y);
      if (enemy.flash > 0) add(rings, x, .19, z, .68, .68, .4, 0xffd495, -Math.PI / 2);
      for (let i = 0; i < (reduced ? 2 : 5); i++) {
        if (!enemy.burn && !enemy.slow) break;
        const a = i * 2.4 + t * 6;
        const fraction = (t * 2.6 + i * .23) % 1;
        const burn = enemy.burn > 0;
        add(burn ? sparks : shards, x + Math.sin(a) * .54, .13 + fraction * (burn ? 1.76 : .62),
          z + Math.cos(a) * .49, .10, .19, .11, burn ? 0xff7835 : 0x9cefff, fraction * 2, a);
      }
    }
    const px = worldX(game.x);
    if (game.block && chosen === 'lightning' && !reduced) {
      bolt(px - .73, .45, PLAYER_Z - .72, px + .73, 1.87, PLAYER_Z - .72, t);
    }
    if (!game.specialFx) return;
    const progress = 1 - game.specialFx / .55;
    const radius = .8 + progress * 12.9;
    add(rings, px, .17, PLAYER_Z, radius, radius, .21, tint, -Math.PI / 2);
    add(rings, px, .12, PLAYER_Z, radius * .86, radius * .86, .112, 0xf9e4c1, -Math.PI / 2);
    const count = reduced ? 0 : [10, 19, 27][quality];
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      const x = px + Math.sin(a) * radius, z = PLAYER_Z + Math.cos(a) * radius;
      const size = .21 * (1 - progress) + .06;
      add(chosen === 'earth' ? stones : chosen === 'water' ? shards : sparks,
        x, .26 + Math.sin(progress * Math.PI) * (i % 3) * .52, z,
        size, size * (chosen === 'fire' ? 3 : 1.8), size, tint, progress * 5 + i, a);
      if (chosen === 'lightning' && i % 5 === 0) bolt(px, .26, PLAYER_Z, x, .56, z, t, .53);
    }
  }

  function sync(game, chosen, quality, reduced) {
    for (const { batch } of pools) batch.count = 0;
    segments = 0;
    if (game) {
      const time = game.time;
      const warnings = [Infinity, Infinity, Infinity];
      for (const enemy of game.enemies) {
        if (enemy.wind > 0) for (const lane of enemy.targets) warnings[lane] = Math.min(warnings[lane], enemy.wind);
      }
      for (let lane = 0; lane < 3; lane++) if (Number.isFinite(warnings[lane])) marker(lane, warnings[lane]);
      for (const shot of game.shots) projectile(shot, time, reduced ? 0 : quality);
      aura(game, chosen, quality, reduced);
      for (const arc of chainEvents(game)) {
        if (time - arc.time > .21) continue;
        bolt(worldX(arc.from.x), 1.25, worldZ(arc.from.y), worldX(arc.to.x), 1.35, worldZ(arc.to.y), time, .36);
      }
      const cap = reduced ? 20 : [55, 105, 170][quality];
      for (let i = Math.max(0, game.fx.length - cap); i < game.fx.length; i++) {
        const fx = game.fx[i], size = .035 + fx.life * .32;
        add(sparks, worldX(fx.x), .20 + fx.life * 2.7,
          worldZ(fx.y), size, size * 1.5, size, fx.color, time * 5 + i);
      }
    }
    lightning.setDrawRange(0, segments * 2);
    if (segments) positions.needsUpdate = true;
    for (const { batch } of pools) {
      if (!batch.count) continue;
      batch.instanceMatrix.needsUpdate = true;
      batch.instanceColor.needsUpdate = true;
    }
  }

  return { sync };
}
