import { HAND_OFFSET, spellX, spellY } from './spell-path.js';
import { PALETTES } from './art.js';
import { BUDDIES, BUDDY_OFFSET } from '../buddies.js';
import { BOSS_FORMS, BOSS_MOVES, bossWarnings } from '../boss.js';
import { LANE_X, PLAYER_Z, worldX, worldZ } from './colosseum.js';
import { guardState, protecting, bossImpacts, buddyAttack, chainEvents, recentImpacts, recentMoments, specialEvent } from '../presentation.js';
import { createSpellSeals } from './spell-seals.js';
import { DUEL_Z, TEAM } from './duel.js';
import { lanes } from '../shared.js';
import { RIFT_TIMING } from '../rift-motion.js';

// The violet of the shattered Elemental Core, carried by every Rift enemy.
const RIFT_SHARD = 0xb85cff;

export function createEffects(T, scene, art) {
  const { geo, flat, own } = art;
  const seals = createSpellSeals(T, scene, art);
  const vivid = flat(0xffffff, { vertexColors: true });
  const translucent = flat(0xffffff, { transparent: true, opacity: .55, depthWrite: false, side: T.DoubleSide });
  const transform = new T.Object3D(), color = new T.Color();
  const lightning = own(new T.BufferGeometry());
  const vertices = new Float32Array(12 * 3 * 2 * 8);
  const positions = new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage);
  lightning.setAttribute('position', positions);
  const bolts = new T.LineSegments(lightning, flat(0xdcc8ff));
  bolts.frustumCulled = false;
  scene.add(bolts);

  const pools = [], groups = [];
  function pool(geometry, material, limit) {
    // Transparent layers keep their own meshes to preserve their draw order.
    let group = material.transparent ? null : groups.find(group => group.geometry === geometry && group.material === material);
    if (!group) {
      group = { geometry, material, capacity: 0, batch: null };
      groups.push(group);
    }
    group.capacity += limit;
    const slots = { group, limit, count: 0 };
    pools.push(slots);
    return slots;
  }
  const sparks = pool(geo.facet, vivid, 220);
  const stones = pool(geo.stone, vivid, 44);
  const shards = pool(geo.gem, vivid, 96);
  const rings = pool(geo.ring, flat(0xffffff), 16);
  const marks = pool(geo.panel, translucent, 18);
  const flames = pool(geo.wedge, vivid, 64);
  const mist = flat(0xffffff, { transparent: true, opacity: .28, depthWrite: false });
  const vapor = pool(geo.facet, mist, 24);
  const wisps = pool(geo.facet, mist, 16);
  const riftHalos = pool(geo.halo, translucent, 12);
  const slash = new T.Shape();
  slash.moveTo(-1.42, -.22);
  slash.quadraticCurveTo(-.78, .55, .65, .33);
  slash.lineTo(1.45, -.05);
  slash.quadraticCurveTo(.03, .43, -1.42, -.22);
  const riftBlades = pool(own(new T.ShapeGeometry(slash, 9)), translucent, 8);
  // Hero-only pools so charge runes and afterimages never compete with spell effects for slots.
  const pips = pool(geo.gem, vivid, 10);
  const heroGlow = pool(geo.halo, translucent, 3);
  const afterglow = flat(0xffffff, { transparent: true, opacity: .5, depthWrite: false, blending: T.AdditiveBlending });
  const ghosts = pool(geo.facet, afterglow, 10);
  const debris = pool(geo.gem, vivid, 72);
  const prints = pool(geo.gem, vivid, 24);
  const glowMat = flat(0xffffff, { transparent: true, opacity: .42, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
  const floorGlow = pool(geo.halo, glowMat, 28);
  const floorCore = pool(geo.softDisc, flat(0xffffff, {
    vertexColors: true, transparent: true, opacity: .49, depthWrite: false, blending: T.AdditiveBlending
  }), 20);
  function spill(x, y, z, width, depth, tint) {
    add(floorCore, x, y, z, width, depth, 1, tint, -Math.PI / 2);
  }
  // Local Versus: a team-coloured ward disc in front of each guarding fighter.
  const wards = pool(geo.disc, glowMat, 4);
  const rays = pool(geo.gem, vivid, 48);
  const hits = pool(geo.gem, vivid, 90);
  const hitFlames = pool(geo.wedge, vivid, 40);
  const auraMotes = pool(geo.gem, afterglow, 18);
  const statusFlames = pool(geo.wedge, vivid, 40);
  const frost = pool(geo.gem, vivid, 60);
  // Separate allowance for fine accents, sharing the other opaque gem draw.
  const filaments = pool(geo.gem, vivid, 72);
  for (const group of groups) {
    const batch = group.batch = own(new T.InstancedMesh(group.geometry, group.material, group.capacity));
    batch.count = 0;
    batch.visible = false;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.instanceColor = new T.InstancedBufferAttribute(new Float32Array(group.capacity * 3), 3).setUsage(T.DynamicDrawUsage);
    scene.add(batch);
  }
  const steps = [];
  let lastStep = -Infinity;
  const heroTrail = Array.from({ length: 8 }, () => ({ x: 0, time: -Infinity }));
  let trailHead = 0, trailGame;
  const tideRibbon = own(new T.BufferGeometry());
  const tidePositions = new T.BufferAttribute(new Float32Array(42 * 3), 3).setUsage(T.DynamicDrawUsage);
  const tideIndices = [];
  for (let i = 0; i < 40; i += 2) tideIndices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  tideRibbon.setIndex(tideIndices);
  tideRibbon.setAttribute('position', tidePositions);
  const tide = new T.Mesh(tideRibbon, flat(0x9cefff, { transparent: true, depthWrite: false, side: T.DoubleSide }));
  tide.frustumCulled = false;
  scene.add(tide);
  const phoenixOutline = new T.Shape();
  const wing = [
    [.24, .72], [.80, .45], [1.68, .76], [3.05, 1.54],
    [2.72, .72], [3.22, .89], [2.76, .06], [2.24, -.25], [2.66, -.33],
    [1.71, -.70], [.73, -.49], [.37, -.32], [.17, -.92]
  ];
  phoenixOutline.moveTo(0, 1.08);
  for (const [x, y] of wing) phoenixOutline.lineTo(x, y);
  phoenixOutline.lineTo(0, -1.34);
  for (const [x, y] of wing.slice().reverse()) phoenixOutline.lineTo(-x, y);
  phoenixOutline.closePath();
  const phoenixForm = new T.Mesh(
    own(new T.ShapeGeometry(phoenixOutline)),
    flat(0xff8c3e, { transparent: true, depthWrite: false, side: T.DoubleSide })
  );
  scene.add(phoenixForm);
  function add(pool, x, y, z, sx, sy, sz, tint, rx = 0, ry = 0, rz = 0) {
    if (pool.count >= pool.limit) return;
    pool.count++;
    const { batch } = pool.group;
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
      add(marks, x + side * .26, .103, PLAYER_Z + 1.25, .10, .02, .68, 0xffebc6, 0, side * .92);
    }
    add(rings, x, .11, PLAYER_Z, .86, .86, .32, 0xffa273, -Math.PI / 2);
  }

  function projectile(shot, time, quality, reduced) {
    const p = Math.min(1, shot.life / shot.duration);
    if (shot.attack === 'colossus') {
      colossusProjectile(shot, p, time, quality, reduced);
      return;
    }
    // Arm 1 faces screen left in the rear camera. Offset both the head and
    // trail at launch only, converging exactly on the original impact point.
    const player = shot.kind === 'player';
    const x = spellX(shot, p);
    const z = worldZ(shot.y + (shot.ty - shot.y) * p);
    const y = player ? spellY(p) : 1.11 + Math.sin(p * Math.PI) * .43;
    const element = shot.kind === 'player' ? shot.element : shot.attack;
    const tint = PALETTES[element]?.light ?? 0xff8468;
    // Light pooled on the floor under each projectile grounds it and reads as cast light.
    const spread = .5 + Math.sin(p * Math.PI) * .25;
    spill(x, .035, z, spread * .55, spread * .55, tint);
    if (quality > 0) add(floorGlow, x, .04, z, spread * 1.1, spread * 1.1, 1, tint, -Math.PI / 2);
    const dx = worldX(shot.tx) - worldX(shot.x), dz = worldZ(shot.ty) - worldZ(shot.y);
    const angle = Math.atan2(dx, dz);
    if (player && !reduced) {
      const hand = worldX(shot.x) - HAND_OFFSET;
      const z0 = PLAYER_Z - .76;
      const fade = 1 - p;
      const reach = .31 + p * .44;
      add(rings, hand, 1.8, z0, reach, reach, fade, tint, -.22, 0, p);
      add(sparks, hand, 1.8, z0, .22 * fade, .34 * fade, .2 * fade, 0xfff4c2);
      // A fan of cinders, twin curling streams, tumbling chips or a fork.
      if (element === 'lightning') {
        bolt(hand, 1.8, z0, x, y, z, time, .14);
      } else for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + p * (element === 'water' ? 4 : 1);
        const r = .22 + p * .48;
        const f = i / 9;
        const u = hand + (x - hand) * f + Math.cos(a) * r;
        const v = 1.8 + (y - 1.8) * f + Math.sin(a) * r;
        const w = z0 + (z - z0) * f;
        const size = .105 * fade;
        if (element === 'earth') add(stones, u, v - p * p, w, size, size, size, tint, a, p * 6);
        else add(filaments, u, v + (element === 'fire' ? p * .42 : 0), w,
          size * .65, size * (element === 'water' ? 3.3 : 2), size, i % 2 ? tint : 0xfff7dc, 1, angle, a);
      }
    }
    if (element === 'earth' || element === 'heavy') {
      add(stones, x, y, z, .34, .30, .28, 0x99a57b, time * 9, time * 11, angle);
      add(shards, x + .10, y + .09, z, .12, .20, .11, tint, time * 9, angle);
    } else if (element === 'water') {
      add(shards, x, y, z, .17, .54, .17, tint, Math.PI / 2, angle);
      for (const side of [-1, 1]) {
        add(shards, x + Math.cos(angle) * side * .19, y, z - Math.sin(angle) * side * .19,
          .073, .32, .073, 0xe7ffff, Math.PI / 2, angle + side * .21);
      }
    } else if (element === 'fire') {
      add(sparks, x, y, z, .24, .24, .28, 0xffa251, time * 6);
      add(sparks, x, y, z, .14, .15, .31, 0xfff0a8);
      if (!reduced) {
        add(flames, x - Math.sin(angle) * .21, y, z - Math.cos(angle) * .21,
          .23, .83, .23, tint, -Math.PI / 2, angle, 0);
      }
    } else {
      add(sparks, x, y, z, .24, .24, .28, tint, time * 6);
      add(sparks, x, y, z, .14, .15, .31, 0xfef2f5);
    }
    const trail = [3, 5, 8][quality];
    for (let i = 1; i <= trail; i++) {
      // No trail ahead of the release point. The old clamped samples
      // accumulated in a bright clump at the wrist on the first frame.
      const f = p - i * .024;
      if (f < 0) break;
      const size = .15 * (1 - i / (trail + 1));
      const a = (reduced ? 0 : time) * 9 + i * 1.7;
      const trailPool = element === 'water' ? shards : element === 'earth' ? stones : sparks;
      const trailColor = element === 'earth' && i % 2 === 0 ? 0xb3a784 :
        element === 'fire' ? (i < 3 ? 0xffda86 : 0xff5729) :
        element === 'water' && i % 2 ? 0xe3ffff : tint;
      add(trailPool, spellX(shot, f) + Math.sin(a) * size,
        (player ? spellY(f) : 1.12 + Math.sin(f * Math.PI) * .40) + Math.cos(a) * .12,
        worldZ(shot.y + (shot.ty - shot.y) * f), size, size * 1.45, size, trailColor, a);
    }
    if (element === 'lightning') {
      bolt(x - dx * .16, y, z - dz * .16, x, y, z, reduced ? 0 : time);
      if (quality > 0 && !reduced) bolt(x - dx * .08 + .37, y + .36, z - dz * .08, x, y, z, time + .13);
    }
    if (quality && !reduced && shot.kind === 'player') {
      const tx = x - Math.sin(angle) * .34, tz = z - Math.cos(angle) * .34;
      if (element === 'fire') add(wisps, tx, y, tz, .23, .21, .33, 0xff7438, 0, angle);
      if (element === 'water') add(wisps, tx, y, tz, .24, .11, .40, 0x91ddf5, 0, angle);
      if (element === 'earth') add(wisps, tx, y - .10, tz, .28, .19, .30, 0xc4ad8e, 0, angle);
    }
  }

  function awakeningVisual(boss, shift, quality, reduced) {
    const form = BOSS_FORMS[shift.phase - 1];
    const p = shift.elapsed / shift.duration, reveal = form.reveal;
    const energy = reduced ? .56 : Math.min(1, p / reveal);
    const burst = Math.max(0, (p - reveal) / (1 - reveal));
    const z = worldZ(boss.y), earth = shift.phase === 2;
    const radius = reduced ? 1.8 : 1.2 + energy * .86 + burst * 2.14;
    add(riftHalos, 0, .12, z, radius, radius, 1, form.color, -Math.PI / 2);
    add(rings, 0, .23, z, radius * .82, radius * .82, 1.1, form.color, -Math.PI / 2);
    add(rings, 0, 3.25 + energy * .42, z + .85, radius * .65, radius * .43, .95, form.color, .16, 0, .23);
    // The transformation overtakes the inscribed circle and breaks it
    // into four streams. The streams follow cinematic time while play pauses.
    if (!reduced && quality > 0) {
      seals.place(0, z, radius * 1.34, p * (earth ? 1.7 : -2.8), form.color, .95, .105);
      const flare = Math.sin(p * Math.PI);
      for (let i = 0; i < 24; i++) {
        const j = i >> 2, a = i % 4 * Math.PI / 2 + (earth ? 1 : -1) * (p * 4.1 - j * .105);
        const reach = radius + j * .095;
        const width = (.034 - j * .004) * flare;
        add(filaments, Math.sin(a) * reach, .24 + (1 - j / 6) * flare * 2.45,
          z + Math.cos(a) * reach, width, width * 6, width, j ? form.color : 0xfff1cf, 0, a, -.75);
      }
    }
    const count = reduced ? 6 : [12, 18, 24][quality];
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count + (reduced ? 0 : p * (earth ? 2.6 : 9.6));
      const r = radius * (.78 + (i % 3) * .12);
      const y = .38 + energy * (i % 4) * 1.13 + burst * .81;
      const pool = earth && i % 2 ? stones : shards;
      add(pool, Math.sin(angle) * r, y, z + Math.cos(angle) * r * .72,
        .15 + i % 3 * .052, .24 + energy * .38, .12 + i % 2 * .07,
        earth && i % 2 ? 0x6f3f2b : form.color, .35, angle, -.23);
    }
    if (!earth && !reduced) {
      bolt(-2.5, 4.9, z + .2, -.35, 3.8, z + .9, shift.elapsed, .37);
      bolt(2.5, 5.4, z - .1, .35, 3.8, z + .9, shift.elapsed + .22, .42);
    }
  }

  function colossusProjectile(shot, p, time, quality, reduced) {
    const x = worldX(shot.tx), z = worldZ(shot.ty);
    const color = BOSS_MOVES[shot.move].color;
    if (shot.move === 'cleave') {
      const front = worldZ(shot.y) * (1 - p) + z * p;
      add(riftBlades, x, 1.15, front, .93, 2.5, 1, color, -.55, 0, shot.lane % 2 ? .22 : -.24);
      add(riftBlades, x, .67, front + .31, 1.05, 1.7, 1, 0xf989d6, -.85, 0, -.08);
      for (let i = -3; i <= 3; i++) {
        const height = .78 + (3 - Math.abs(i)) * .24;
        add(shards, x + i * .37, height, front + Math.abs(i) * .063,
          .120, .62, .23, i % 2 ? color : 0xffeddb, .52, 0, 1.36 - i * .14);
      }
      add(rings, x, .30, front, 1.42, .37, .95, color, -.34, 0, .15);
    } else if (shot.move === 'meteor') {
      const fall = p * p;
      const mx = x + (shot.lane - 1) * (1 - fall) * 1.42;
      const my = 6.9 - fall * 6.2, mz = z - (1 - fall) * 3.1;
      add(stones, mx, my, mz, .52, .57, .48, 0x852d36, p * 7, p * 8, 0);
      add(sparks, mx, my, mz, .41, .49, .43, 0xff9c5a);
      add(riftHalos, mx, my, mz, .88, .75, .70, 0xff8d75, .15, 0, p * 2);
      for (let i = 1; i <= (reduced ? 4 : [7, 9, 12][quality]); i++) {
        const a = i * 2.4 + (reduced ? 0 : time * 3);
        const spread = .18 + i * .058;
        add(flames, mx + Math.sin(a) * spread, my + i * .29, mz - i * .23,
          .18, .64 - i * .032, .20, i % 2 ? 0xff6d54 : 0xffc97b, -.54, a, .18);
      }
    } else if (shot.move === 'eruption') {
      const radius = 1.34 - p * .42, height = Math.max(0, (p - .32) * 2.6);
      add(riftHalos, x, .17, z, radius, radius, 1, 0xffa44d, -Math.PI / 2);
      for (let i = 0; i < (reduced ? 4 : 7); i++) {
        const a = i * 2.3999;
        const offset = (i % 2 ? .67 : .41) * radius;
        const size = height * (.64 + i % 3 * .22);
        add(stones, x + Math.sin(a) * offset, size * .69 + .08, z + Math.cos(a) * offset,
          .27, size + .22, .26, 0x773b36, .26, a, -.18);
        add(shards, x + Math.sin(a) * offset, size * 1.39 + .17, z + Math.cos(a) * offset + .06,
          .105, size * .38 + .08, .12, color, .26, a, -.18);
      }
    } else if (shot.move === 'void') {
      const center = shot.lane === 1;
      const from = worldZ(shot.y), front = from + (z - from) * p;
      const side = center ? 1 : Math.sign(shot.lane - 1);
      add(riftBlades, x, 1.48, front, .99, 2.3, 1, color, .48, 0, side * (center ? .06 : .52));
      add(riftHalos, x, 1.20, front, .94, 1.15, 1, 0x9d8cff, 0, 0, p * side);
      for (let i = 0; i < (reduced ? 4 : 7); i++) {
        const a = i * 2.3999 + (reduced ? 0 : p * 4);
        add(shards, x + Math.cos(a) * .87, 1.16 + Math.sin(a) * .79, front - (i % 2) * .40,
          .13, .48, .16, i % 2 ? color : 0xefe6ff, .78, a, .30);
      }
      if (!reduced && quality > 0) bolt(x - 1.14 * side, 1.3, front - 1.5, x, 1.4, front, time, .27);
    } else {
      const origin = worldZ(shot.y), radius = 1.15 + p * 10.5;
      add(riftHalos, 0, .16, origin, radius, radius * .76, 1, 0xa770fc, -Math.PI / 2);
      add(riftHalos, 0, .21, origin, radius * .75, radius * .57, 1, 0xc67ffc, -Math.PI / 2);
      add(rings, 0, .27, origin, radius, radius * .76, 1.15, 0xe3d1ff, -Math.PI / 2);
      add(rings, 0, .12, origin, radius * .82, radius * .63, .65, 0xc482ff, -Math.PI / 2);
      const count = reduced ? 8 : [12, 16, 23][quality];
      for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count;
        add(shards, Math.sin(a) * radius, .38 + (i % 3) * .34, origin + Math.cos(a) * radius * .76,
          .17, .72, .13, i % 2 ? color : 0xf7e5ff, .31, a, .42);
      }
    }
  }

  // Each form has its own presence: rift sparks, dripping magma, or orbiting void shards.
  function bossPresence(boss, time, quality, reduced) {
    const z = worldZ(boss.y);
    if (boss.phase === 1) {
      spill(0, .05, z + .4, 2.3, 1.8, 0x5c2a4a);
      if (!reduced && quality > 0 && Math.sin(time * 7.3) > .55) {
        const side = Math.sin(time * 2.1) > 0 ? 1 : -1;
        bolt(side * 1.7, 2.3, z + .7, side * (2.2 + Math.sin(time * 5)), .1, z + 1.2, time, .25);
      }
    } else if (boss.phase === 2) {
      add(floorGlow, 0, .06, z + .4, 3.2, 2.5, 1, 0xff7a2a, -Math.PI / 2);
      spill(0, .05, z + .4, 2.4, 1.9, 0xff8f3a);
      if (reduced) return;
      for (let i = 0; i < [3, 5, 7][quality]; i++) {
        const side = i % 2 ? 1 : -1;
        const fall = (time * .9 + i * .37) % 1;
        const x = side * (1.35 + (i % 3) * .25), y = 3.7 - fall * 3.6;
        add(flames, x, y, z + .8, .09, .2 + fall * .14, .09, fall < .5 ? 0xffc067 : 0xff6a1f, 0, 0, Math.PI);
        if (fall > .9) spill(x, .06, z + .8, .35, .3, 0xff8a2a);
      }
      for (let i = 0; i < [1, 2, 3][quality]; i++) {
        const rise = (time * .35 + i / 3) % 1;
        add(wisps, (i % 2 ? 1.2 : -1.2) + Math.sin(time + i) * .2, 4.3 + rise * 2.5, z + .2, .4 + rise * .9, .3 + rise * .5, .4 + rise * .9, 0x4a3530);
      }
    } else {
      add(floorGlow, 0, .06, z + .4, 3.4, 2.7, 1, 0x7d5cff, -Math.PI / 2);
      const n = reduced ? 4 : [6, 8, 10][quality];
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + (reduced ? 0 : time * .8);
        const y = 3 + Math.sin(a * 2 + time) * .9;
        add(shards, Math.cos(a) * 2.5, y, z + .4 + Math.sin(a) * 1.4, .12, .5, .12,
          i % 2 ? 0xc5aeff : 0xf6ebff, 0, a, Math.sin(time + i) * .6);
      }
    }
  }

  // Armor chunks breaking off (moments) and the rubble they leave around the boss's feet.
  const CHIP_GEM = [0xff9cc8, 0xffa34d, 0xb49bff];
  function chipRest(i, z) {
    const a = (hash(i + 200) - .5) * 2.6;
    const r = 1.7 + hash(i + 210) * 1.6;
    return [Math.sin(a) * r, z + .6 + Math.cos(a) * r * .55];
  }
  function bossRubble(game, boss, z) {
    const falling = new Set();
    for (const moment of recentMoments(game)) {
      if (moment.kind !== 'chip') continue;
      const age = game.time - moment.time;
      if (age < 0 || age > .75) continue;
      falling.add(moment.type);
      const i = moment.type;
      const [rx, rz] = chipRest(i, z);
      const sx = (hash(i + 220) - .5) * 2.4, sy = 2.6 + hash(i + 230) * 1.8;
      const p = age / .75;
      const y = Math.max(.15, sy * (1 - p * p) + Math.sin(p * Math.PI) * .6);
      add(stones, sx + (rx - sx) * p, y, z + .8 + (rz - z - .8) * p, .32, .26, .3, 0x3a3040, p * 9, i, p * 6);
      if (age < .2) {
        const flash = 1 - age / .2;
        add(hits, sx, sy, z + 1, .5 * flash, .5 * flash, .5 * flash, 0xffffff, age * 20, 0, 0);
        for (let k = 0; k < 5; k++) {
          const a = k / 5 * Math.PI * 2;
          add(sparks, sx + Math.cos(a) * age * 4, sy + Math.sin(a) * age * 4, z + 1, .07, .07, .07, CHIP_GEM[Math.min(2, Math.floor(i / 4))]);
        }
      }
    }
    for (let i = 0; i < (boss?.chips ?? 0); i++) {
      if (falling.has(i)) continue;
      const [rx, rz] = chipRest(i, z);
      add(stones, rx, .15, rz, .32, .24, .3, 0x3a3040, i, i * 2, i);
      add(debris, rx + .08, .3, rz + .05, .08, .15, .08, CHIP_GEM[Math.min(2, Math.floor(i / 4))], 0, i, .4);
    }
  }

  function colossusVisual(game, quality, reduced) {
    const boss = game.enemies[0];
    if (boss) bossRubble(game, boss, worldZ(boss.y));
    if (boss && game.bossAwakening) {
      awakeningVisual(boss, game.bossAwakening, quality, reduced);
      return;
    }
    if (boss) bossPresence(boss, game.time, quality, reduced);
    if (boss?.wind > 0) {
      const p = 1 - boss.wind / boss.windMax;
      const z = worldZ(boss.y), y = 3.9 + p * .52;
      const tint = BOSS_MOVES[boss.move].color;
      const radius = boss.move === 'singularity' ? 1.1 + p * 1.08 : 1.0 + p * .70;
      for (let i = 0; i < (reduced ? 6 : 11); i++) {
        const a = i * Math.PI * 2 / 11 + (reduced ? 0 : game.time * 1.7);
        add(shards, Math.cos(a) * radius, y + Math.sin(a) * radius * .65, z + .92,
          .11, .26, .10, tint, .44, a, a);
      }
      add(rings, 0, y, z + .92, radius, radius * .65, .92, tint);
      if (boss.move === 'singularity') {
        add(sparks, 0, y, z + 1.15, .24 + p * .53, .24 + p * .53, .24 + p * .53, 0x4f267e, p * 4);
        add(rings, 0, y, z + 1.4, radius * .55, radius * .55, .98, 0xffd2f5, .45, 0, .34);
        if (!reduced && quality > 0) bolt(-2.2, y - .8, z + 1, 0, y, z + 1.1, game.time, .52);
      }
    }
    for (const impact of bossImpacts(game)) {
      const p = (game.time - impact.time) / .68;
      if (p >= 1) continue;
      const x = worldX(impact.x), z = worldZ(impact.y);
      const wide = impact.move === 'singularity';
      const r = (wide ? 3.75 : .62) + p * (wide ? 4.8 : 2.15);
      const color = BOSS_MOVES[impact.move].color;
      add(rings, x, .17, z, r, r * .82, (1 - p) * .96 + .12, color, -Math.PI / 2);
      add(riftHalos, x, .16, z, r, r * .82, 1, color, -Math.PI / 2);
      if (impact.move === 'meteor') {
        add(flames, x, .55 + (1 - p) * .62, z, .42 * (1 - p), 2.7 * (1 - p), .42 * (1 - p), 0xffa967, .15, p * 2, .10);
      } else if (impact.move === 'eruption') {
        for (const side of [-1, 0, 1]) {
          const height = (1 - p) * (side ? 1.58 : 2.52);
          add(stones, x + side * .63, height * .58, z, .33, height, .37, 0x55323a, .12, p, side * -.20);
          add(shards, x + side * .72, height * 1.06, z + .22, .16, height * .45, .13, color, 0, p, side * -.22);
        }
      } else if (impact.move === 'void') {
        add(riftHalos, x, 1.36, z, r * .88, r * .71, 1, color, .14, 0, p * .62);
        add(riftBlades, x, 1.15, z + .10, 1.2, 1 - p, 1, 0xe5e1ff, .55);
      }
      for (let i = 0; i < (reduced ? 4 : 9); i++) {
        const a = i * 2.3999;
        const height = (1 - p) * (.35 + (i % 3) * .45);
        add(impact.move === 'meteor' ? stones : shards, x + Math.cos(a) * r, .25 + height,
          z + Math.sin(a) * r * .62, .13, height + .07, .13, color, p * 3, a, -.31);
      }
    }
  }

  // Burning enemies are wreathed in flame; slowed enemies are frozen into an ice shell.
  function status(enemy, x, z, t, reduced) {
    const big = enemy.type === 'guardian' ? 1.45 : enemy.type === 'heavy' ? 1.2 : enemy.type === 'colossus' ? 2.2 : 1;
    if (enemy.burn > 0) {
      const heat = Math.min(1, enemy.burn / .6);
      spill(x, .045, z, .9 * big * heat, .7 * big * heat, 0xff6a1f);
      const tongues = reduced ? 4 : 8;
      for (let i = 0; i < tongues; i++) {
        // Tongues sit on the camera-facing half so the body never hides them.
        const a = (i / (tongues - 1) - .5) * 2.6;
        const flicker = reduced ? .8 : .7 + .3 * Math.sin(t * 19 + i * 2.3);
        const h = (.6 + (i % 3) * .2) * flicker * heat * big;
        const y = (.25 + (i % 3) * .5) * big;
        add(statusFlames, x + Math.sin(a) * .5 * big, y + h / 2, z + Math.cos(a) * .42 * big,
          .2 * big * heat, h, .2 * big * heat, i % 2 ? 0xff6a1f : 0xffb347, 0, a, Math.sin(a) * -.25);
      }
      for (let i = 0; i < (reduced ? 2 : 5); i++) {
        const fraction = (t * 1.4 + i * .21) % 1;
        const a = i * 2.4 + t * 3;
        add(sparks, x + Math.sin(a) * .5 * big, .4 + fraction * 2.2 * big, z + Math.cos(a) * .4 * big,
          .06, .12, .06, fraction < .5 ? 0xffd27a : 0xff6a1f, fraction * 2, a);
      }
    }
    if (enemy.slow > 0) {
      const chill = Math.min(1, enemy.slow / .6);
      spill(x, .05, z, 1.05 * big * chill, .8 * big * chill, 0x9ae8ff);
      add(rings, x, .1, z, .95 * big, .72 * big, .5, 0xd8f7ff, -Math.PI / 2);
      // Crystals lean outward from the feet, growing as the slow takes hold.
      const n = reduced ? 6 : 11;
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + .4;
        const h = (.55 + (i % 3) * .25) * chill * big;
        const lean = .5 + (i % 2) * .25;
        add(frost, x + Math.sin(a) * .48 * big, h * .4, z + Math.cos(a) * .4 * big + .1,
          .17 * big, h, .15 * big, i % 3 ? 0xaeefff : 0xf2fdff, Math.cos(a) * lean, a, -Math.sin(a) * lean);
      }
      if (!reduced) for (let i = 0; i < 3; i++) {
        const fraction = (t * .5 + i / 3) % 1;
        add(frost, x + Math.sin(t + i * 2) * .5, 2 * big - fraction * 1.8 * big, z + Math.cos(t * .7 + i) * .4,
          .045, .045, .045, 0xffffff, t * 2 + i, i, 0);
      }
    }
  }

  function aura(game, chosen, reduced) {
    const t = game.time;
    for (const enemy of game.enemies) {
      const x = worldX(enemy.x), z = worldZ(enemy.y);
      if (enemy.flash > 0) add(rings, x, .19, z, .68, .68, .4, 0xffd495, -Math.PI / 2);
      status(enemy, x, z, t, reduced);
    }
    const px = worldX(game.x);
    const state = guardState(game);
    const tint = PALETTES[chosen].light;
    const broken = t - (state?.broken ?? -Infinity);
    if (!protecting(game)) {
      if (broken < .32 && !reduced) {
        const p = broken / .32;
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6;
          add(filaments, px + Math.cos(a) * (1.26 + p * .53),
            Math.max(.08, 1.22 + Math.sin(a) - p * p * 2.6), PLAYER_Z - .45 + p * .8,
            .105 * (1 - p), .32 * (1 - p), .08, i % 2 ? tint : 0xff955b, p * 5, a, a + p * 4);
        }
      }
      return;
    }
    // Broken arcs stay outside the silhouette, even when the plate is hidden
    // behind the shoulders. Contact waves travel outward from the incoming side.
    const age = t - (state?.raised ?? -Infinity);
    const form = reduced ? 1 : Math.min(1, age / .14);
    const radius = 1.25 + .24 * (1 - form) ** 2;
    for (let i = 0; i < 20; i++) {
      const a = i * Math.PI / 10;
      const x = Math.cos(a);
      let flare = 0, perfect = false;
      if (state) for (const contact of state.contacts) {
        const since = t - contact.time;
        const delay = reduced ? 0 : Math.abs(x - contact.side) * .092;
        const pulse = Math.max(0, 1 - Math.abs(since - delay) / .104);
        if (pulse > flare) { flare = pulse; perfect = contact.perfect; }
      }
      const r = radius + (reduced ? 0 : flare * .21);
      const width = .044 + flare * .095 + (1 - form) * .04;
      add(filaments, px + x * r, 1.22 + Math.sin(a) * r * .91, PLAYER_Z - .56,
        width, .196 + flare * .12, width, flare > .14 ? (perfect ? 0xffdb74 : 0xffffff) : tint, 0, 0, a);
    }
    if (game.block && chosen === 'lightning' && !reduced) {
      bolt(px - .73, .45, PLAYER_Z - .72, px + .73, 1.87, PLAYER_Z - .72, t);
    }
  }

  function specialImpact(event, element, progress, reduced, detail, angularOffset = 0) {
    const { level, targets } = event;
    const tint = PALETTES[element].light;
    const glow = Math.max(.015, 1 - progress);
    const lift = reduced ? .5 : Math.sin(Math.PI * Math.min(progress * 1.16, .99));
    let previous;
    for (const target of targets) {
      const x = worldX(target.x), z = worldZ(target.y);
      const spread = .46 + progress * (1.25 + level * .23);
      add(rings, x, .13, z, spread, spread, glow * .7, tint, -Math.PI / 2);
      if (level > 1 && detail && !angularOffset) {
        seals.place(x, z, spread * 1.2, -progress * .9, tint, glow * .8);
      }
      if (element === 'lightning') {
        const top = (2.6 + 1.65 * level) * glow + 1.2;
        bolt(x - .28, top, z - .38, x, .2, z, progress * .6, .34 + level * .14);
        add(shards, x, .31 + lift * .8, z, .12 + level * .06, top * .27, .16, 0xf8efff, 0, 0, .08);
        if (previous && level > 1 && !reduced) {
          bolt(previous.x, 1.2, previous.z, x, 1.1, z, progress * .5 + level, .6);
        }
        if (level === 3 && !reduced) {
          bolt(x + 1.06, top * .71, z + 1.2, x, .6, z, progress * .4 + .13, .60);
          if (detail) add(wisps, x, .24, z, .40, .23 + glow * .41, .37, 0xb7a2ff);
        }
        previous = { x, z };
        continue;
      }

      // Every tier remains readable on Low; upgrade ranks add taller,
      // more elaborate silhouettes rather than a bright full-screen flash.
      const count = reduced ? 2 : 2 + level * 2;
      for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count + angularOffset;
        const distance = spread * (.46 + (i % 2) * .20);
        const dx = x + Math.cos(a) * distance, dz = z + Math.sin(a) * distance;
        const height = (.60 + level * .40 + (i % 3) * .23) * lift + .12;
        if (element === 'fire') {
          add(flames, dx, height, dz, .29 * glow, height * 1.75, .29 * glow, tint, .15, a, .28);
          add(sparks, dx, height * .75, dz, .14, height * .52, .12, 0xffdc87, 0, a);
          if (detail && i % 2 === 0) add(wisps, dx, height * .58, dz, .32, height * .85, .29, 0xff8150, .2, a);
        } else if (element === 'water') {
          add(shards, dx, height * .73, dz, .17 + level * .05, height * .91, .24, tint, .26, a, .39);
          if (level === 3 && !reduced) {
            add(shards, dx, height * 1.22, dz, .11, height * .31, .11, 0xf1ffff, .32, a, -.25);
          }
          if (detail && i % 2 === 0) add(wisps, dx, .24 + height * .22, dz, .39, .20, .34, 0xbbeaff, 0, a);
        } else {
          add(stones, dx, height * .50, dz, .23 + level * .108, height * .66, .31, 0x68786d, .15, a, .20);
          add(shards, dx, height * 1.02, dz, .14, height * .45, .17, tint, 0, a, .28);
          if (detail && i % 2 === 0) add(wisps, dx, .19 + height * .25, dz, .38, .21, .39, 0xba9e76, .2, a);
        }
      }
    }
  }

  function phoenix(x, progress) {
    const z = PLAYER_Z - (1 + progress * 10.2);
    const altitude = 1.45 + Math.sin(progress * Math.PI) * .92;
    const spread = .78 + Math.sin(progress * Math.PI) * .38;
    const fade = Math.max(.16, 1 - progress);
    phoenixForm.visible = true;
    phoenixForm.position.set(x, altitude, z);
    phoenixForm.rotation.x = -.32;
    phoenixForm.rotation.z = Math.sin(progress * Math.PI * 2) * .10;
    phoenixForm.scale.setScalar(spread * (.86 + .28 * fade));
    phoenixForm.material.opacity = Math.min(.86, fade * 1.55);
    add(shards, x, altitude + .27, z + .14, .19, .67, .19, 0xffe5a8, Math.PI / 3);
    for (const side of [-1, 1]) {
      for (let i = 1; i <= 9; i++) {
        const part = i / 9;
        const wingX = x + side * part * 3.65 * spread;
        const wingY = altitude + part * part * (1.05 + Math.sin(progress * 8) * .42);
        const wingZ = z + .25 + part * part * 1.25;
        add(filaments, wingX, wingY - .15, wingZ + .22, .053, (.34 + part * .37) * fade, .04,
          0xffedaa, 1.14, side * .48, side * -.59);
        add(flames, wingX, wingY, wingZ, .28 * fade + .11, .92 - part * .35,
          .24, i % 2 ? 0xffca69 : 0xff713c, 1.19, side * .48, side * -.59);
      }
    }
  }

  function specialVisual(game, quality, reduced) {
    const event = specialEvent(game);
    if (!event) return;
    const { x, element, level, duration, blend } = event;
    const px = worldX(x);
    const tint = PALETTES[element].light;
    const progress = 1 - Math.min(1, game.specialFx / duration);
    const radius = .8 + progress * 12.9;
    const thickness = Math.max(.055, (1 - progress) * .38);
    const detail = quality > 0 && !reduced;
    add(rings, px, .17, PLAYER_Z, radius, radius, thickness, tint, -Math.PI / 2);
    if (detail) {
      seals.place(px, PLAYER_Z, Math.min(2.8, radius), progress * .92, tint, (1 - progress) * .77);
    }
    if (level > 1) {
      add(rings, px, .12, PLAYER_Z, radius * .76, radius * .76, thickness, blend ? PALETTES[blend.elements[1]].light : 0xf9e4c1, -Math.PI / 2);
    }
    specialImpact(event, element, progress, reduced, detail);
    if (blend) specialImpact(event, blend.elements[1], progress, reduced, detail, .56);
    if (reduced) return;
    if (blend?.clear === 'all') {
      for (const { x: tx, y: ty } of event.targets) {
        const size = .36 + progress * .85;
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * 2 / 5;
          add(vapor, worldX(tx) + Math.sin(a) * size, .8 + progress * 2.7 + i % 2 * .34,
            worldZ(ty) + Math.cos(a) * size, size, size * .58, size, 0xffe7dc, 0, a);
        }
      }
    }
    if (element === 'fire' && level === 3) phoenix(px, progress);
    // Echo the opening's four converging paths in the upgraded shock front.
    // Streaks extend along the tangent of the ring and fade by tapering.
    if (detail && level > 1) {
      const arms = level === 3 ? 4 : 2;
      const size = Math.sin(progress * Math.PI) * .048;
      for (let i = 0; i < arms; i++) {
        const light = blend ? PALETTES[blend.elements[i % 2]].light : tint;
        for (let j = 0; j < 6; j++) {
          const a = i * Math.PI * 2 / arms + progress * 3.5 - j * .112;
          const r = radius * (1 - j * .042), width = size * (1 - j * .143);
          add(filaments, px + Math.sin(a) * r, .20 + width * 7, PLAYER_Z + Math.cos(a) * r,
            width, Math.min(.68, r * .069), width, j ? light : 0xfff3d6, 0, a, Math.PI / 2);
        }
      }
    }
    const count = [8, 12, 17][quality];
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count;
      const size = .15 * (1 - progress) + .04;
      const pool = element === 'water' ? shards : sparks;
      add(pool, px + Math.sin(a) * radius, .26 + Math.sin(progress * Math.PI) * (i % 3) * .52,
        PLAYER_Z + Math.cos(a) * radius, size, size * 1.85, size, tint, progress * 5 + i, a);
    }
  }

  function spiritVisual(game, quality, reduced) {
    const event = buddyAttack(game);
    if (!event) return;
    const p = (game.time - event.time) / event.duration;
    const phase = reduced ? .36 : p;
    const fade = Math.max(.03, 1 - p);
    const tint = BUDDIES[event.id].color;
    const px = worldX(event.primary.x), pz = worldZ(event.primary.y);
    if (event.id === 'cinderfox') {
      // Three luminous claw marks cut through the target as the tail of fire dissipates.
      for (let i = -1; i <= 1; i++) {
        const x = px + i * .49 + phase * .40, z = pz + i * .20;
        add(shards, x, 1.28 + phase * .8 + i * .19, z, .23 * fade + .04, 1.58 * fade + .24,
          .16 * fade + .02, tint, .32, -.25, -.63);
        add(shards, x - .046, 1.34 + phase * .8 + i * .19, z + .095, .067 * fade, .99 * fade + .16,
          .052, 0xffe6ae, .32, -.25, -.63);
      }
      const radius = .75 + phase * 2.9;
      add(rings, px, .22, pz, radius, radius, fade * .46, 0xffc279, -Math.PI / 2);
      const origin = worldX(event.x + BUDDY_OFFSET);
      const count = reduced ? 3 : [6, 9, 13][quality];
      for (let i = 0; i < count; i++) {
        const f = .23 + i / count * .77;
        const size = (.14 + f * .18) * fade;
        add(flames, origin + (px - origin) * f, .33 + Math.sin(f * Math.PI) * .85 + phase * .6,
          PLAYER_Z + (pz - PLAYER_Z) * f, size, size * 3.2, size, i % 3 ? 0xf48137 : 0xffe6a6, .38, f, .23);
      }
    } else if (event.id === 'moonjelly') {
      const origin = worldX(event.x + BUDDY_OFFSET);
      const front = PLAYER_Z - phase * 9;
      const count = reduced ? 6 : [10, 15, 21][quality];
      const spread = 1.1 + phase * 7.5;
      tide.visible = true;
      tide.material.opacity = fade * .72;
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20 - .5) * Math.PI;
        const cos = Math.cos(a), x = Math.sin(a) * spread + origin;
        const z = front + (1 - cos) * 1.7;
        tidePositions.setXYZ(i * 2, x, .31 + cos * .45, z);
        tidePositions.setXYZ(i * 2 + 1, x, .17 + cos * .19, z + .46);
      }
      tidePositions.needsUpdate = true;
      for (let i = 0; i < count; i++) {
        const a = (i / (count - 1) - .5) * Math.PI;
        const size = .064 + fade * (.10 + i % 3 * .035);
        add(shards, origin + Math.sin(a) * spread, .35 + Math.cos(a) * .53,
          front + (1 - Math.cos(a)) * 1.7, size, size * 3.3, size, i % 3 ? tint : 0xedffff, .38, -a, .30);
      }
      for (const target of event.targets) {
        const x = worldX(target.x), z = worldZ(target.y), radius = .67 + phase * 1.5;
        add(rings, x, .18, z, radius, radius, fade * .43, tint, -Math.PI / 2);
        add(rings, x, .29, z, radius * .73, radius * .73, fade * .35, 0xded6ff, -Math.PI / 2);
      }
    } else {
      const lift = Math.min(1, fade * 1.66);
      const count = reduced ? 3 : quality === 0 ? 4 : 6;
      for (const target of event.targets) {
        const x = worldX(target.x), z = worldZ(target.y), radius = .78 + phase * 2.7;
        add(rings, x, .17, z, radius, radius, fade * .52, tint, -Math.PI / 2);
        for (let i = 0; i < count; i++) {
          const a = i * Math.PI * 2 / count + .61;
          const dx = x + Math.cos(a) * (.63 + phase * .61), dz = z + Math.sin(a) * (.63 + phase * .61);
          const height = (.78 + i % 3 * .30) * lift;
          add(stones, dx, height * .58, dz, .29, height, .31, 0x617653, .22, a, -.18);
          add(shards, dx + .09, height * 1.23, dz, .12, height * .38, .13, tint, .34, a, -.32);
          const crack = 1.16 + phase * .92;
          add(shards, x + Math.cos(a) * crack, .22, z + Math.sin(a) * crack,
            .075, .54 * fade, .09, 0xcfe39e, Math.PI / 2, Math.PI / 2 - a, 0);
        }
      }
    }
  }

  const PIP_COUNT = 8;
  const dim = new T.Color(0x2c323b);
  function hero(game, chosen, quality, reduced) {
    if (game.bossAwakening || game.hp <= 0) return;
    const px = worldX(game.x), t = game.time;
    const tint = PALETTES[chosen].light;
    const ready = game.charge >= 100;
    const lit = game.charge / (100 / PIP_COUNT);
    const spin = ready && !reduced ? t * 1.6 : 0;
    const pulse = ready && !reduced ? .5 + .5 * Math.sin(t * 5.2) : ready ? .6 : 0;
    // Eight runes orbit the hero's feet and light up as special charge builds.
    for (let i = 0; i < PIP_COUNT; i++) {
      const a = i / PIP_COUNT * Math.PI * 2 + spin;
      const fill = Math.max(0, Math.min(1, lit - i));
      const size = .075 + fill * .035 + pulse * .025;
      const y = .16 + (ready && !reduced ? Math.sin(t * 4 + i) * .05 : 0);
      color.set(tint).lerp(dim, 1 - fill);
      add(pips, px + Math.sin(a) * 1.02, y, PLAYER_Z + Math.cos(a) * .78, size, size * 1.7, size,
        color.getHex(), 0, a, 0);
    }
    if (ready) {
      const r = 1.18 + pulse * .12;
      add(heroGlow, px, .07, PLAYER_Z, r, r * .77, 1, tint, -Math.PI / 2);
      if (quality > 0) add(heroGlow, px, .09, PLAYER_Z, r * .72, r * .55, 1, 0xfff3dc, -Math.PI / 2);
    }

    // Afterimages: sample recent positions, then draw fading ghosts while a dodge is active.
    if (trailGame !== game) {
      trailGame = game;
      for (const sample of heroTrail) sample.time = -Infinity;
    }
    const last = heroTrail[(trailHead + heroTrail.length - 1) % heroTrail.length];
    if (t - last.time >= .018) {
      heroTrail[trailHead].x = px;
      heroTrail[trailHead].time = t;
      trailHead = (trailHead + 1) % heroTrail.length;
    }
    footsteps(game, chosen, px, t, quality);
    if (reduced || game.dodge <= 0) return;
    const strength = game.dodge / .27;
    const copies = [2, 3, 5][quality];
    for (let i = 1; i <= copies; i++) {
      const sample = heroTrail[(trailHead + heroTrail.length - 1 - i) % heroTrail.length];
      if (t - sample.time > .16 || Math.abs(sample.x - px) < .12) continue;
      const fade = strength * (1 - i / (copies + 1));
      add(ghosts, sample.x, .98, PLAYER_Z, .34 * fade + .08, .92 * fade + .2, .24, tint);
      add(ghosts, sample.x, .32, PLAYER_Z, .26 * fade + .05, .30 * fade + .05, .30, tint);
    }
  }

  // Elemental footprints: scorch, frost, cracked stone or static, left while changing lanes.
  const STEP_LOOK = {
    fire: [0xff7a2e, 0xffc266], water: [0xbff4ff, 0x7fdcff], earth: [0x8f8a5c, 0x5f7a45], lightning: [0xd9b5ff, 0x9d7bff]
  };
  function footsteps(game, chosen, px, t, quality) {
    if (steps.game !== game) { steps.length = 0; steps.game = game; lastStep = -Infinity; }
    const moving = Math.abs(px - LANE_X[game.lane]) > .2;
    if (moving && t - lastStep > .06) {
      lastStep = t;
      steps.push({ x: px + (steps.length % 2 ? .22 : -.22), time: t, side: steps.length % 2 });
      if (steps.length > 12) steps.shift();
    }
    const [main, edge] = STEP_LOOK[chosen];
    for (const step of steps) {
      const age = (t - step.time) / 1.4;
      if (age >= 1 || age < 0) continue;
      const fade = 1 - age;
      const ry = step.side ? .25 : -.25;
      add(prints, step.x, .045, PLAYER_Z + .1, .24 * fade + .05, .012, .34 * fade + .06, main, 0, ry, 0);
      if (quality > 0) add(prints, step.x + .1, .05, PLAYER_Z - .05, .10 * fade, .012, .18 * fade, edge, 0, -ry, 0);
    }
  }

  // Kills shatter the armor into tinted shards; perfect blocks ring out around the hero.
  function momentBursts(game, quality, reduced) {
    const t = game.time;
    recentMoments(game).forEach((moment, index) => {
      const age = t - moment.time;
      if (moment.kind === 'kill') {
        // The Colossus gets its own finale instead of the regular shatter.
        if (age > .9 || age < 0 || moment.type === 'colossus') return;
        const palette = PALETTES[moment.type] ?? PALETTES.caster;
        const x = worldX(moment.x), z = worldZ(moment.y);
        const big = moment.type === 'guardian' || moment.type === 'heavy' || moment.type === 'colossus';
        const count = reduced ? 5 : [9, 13, 18][quality] + (big ? 5 : 0);
        const p = age / .9;
        // A bright pop for the first instant sells the hit.
        if (age < .14) {
          const pop = (1 - age / .14) * (big ? 1.3 : .9);
          add(debris, x, 1.3, z, pop * .55, pop * .55, pop * .55, 0xffffff, age * 20, age * 14, 0);
        }
        for (let i = 0; i < count; i++) {
          // Deterministic per-shard spread so the burst stays stable between frames.
          const seed = Math.sin((index + 1) * 91.7 + i * 12.9898) * 43758.5453;
          const r = seed - Math.floor(seed);
          const a = i / count * Math.PI * 2 + r;
          const speed = (big ? 2.6 : 2) * (.6 + r * .7);
          const rise = 2.2 + r * 2.2;
          const height = Math.max(.1, 1.3 + rise * age - 4.6 * age * age);
          const size = (.15 + r * .12) * (1 - p * .7) * (big ? 1.35 : 1);
          // Armour, energy and the violet core shard every Rift enemy carries.
          const tint = i % 4 === 0 ? palette.light : i % 4 === 1 ? palette.trim : i % 4 === 2 ? RIFT_SHARD : palette.metal;
          add(debris, x + Math.sin(a) * speed * age, height, z + Math.cos(a) * speed * age * .8,
            size, size * 1.7, size, tint, age * 9 + i, a, age * 7);
        }
        const ring = .5 + Math.min(1, p * 1.6) * (big ? 2.4 : 1.6);
        add(rings, x, .15, z, ring, ring, (1 - p) * .7 + .05, palette.light, -Math.PI / 2);
      } else if (moment.kind === 'perfect') {
        if (age > .45 || age < 0) return;
        const p = age / .45, x = worldX(moment.x);
        const r = .9 + p * 2.4;
        add(rings, x, 1.1, PLAYER_Z - .6, r, r, (1 - p) * .9 + .05, 0xfff0c4, 0, 0, 0);
        add(heroGlow, x, .08, PLAYER_Z, r * 1.1, r * .85, 1, 0xffe1a0, -Math.PI / 2);
        if (reduced) return;
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * Math.PI * 2;
          add(debris, x + Math.cos(a) * r * .8, 1.1 + Math.sin(a) * r * .8, PLAYER_Z - .6,
            .05, .22 * (1 - p) + .04, .05, i % 2 ? 0xffffff : 0xffd98a, 0, 0, a + Math.PI / 2);
        }
      }
    });
  }

  function starburst(x, y, z, age, tint, quality, index) {
    // Short hot needles lead longer, falling elemental splinters. The
    // centre stays open, leaving the target and wind-up readable.
    const count = 4 + quality * 2;
    for (let i = 0; i < count; i++) {
      const hot = i % 2 === 0;
      const life = age / (hot ? .17 : .31);
      if (life >= 1) continue;
      const a = index + i * 2.4 + .46;
      const d = .21 + (1 - (1 - life) ** 2) * (hot ? 1.38 : .96);
      const w = .046 * (1 - life);
      add(rays, x + Math.sin(a) * d, y + Math.cos(a) * d - life * life * .37,
        z + .12 + life * .43, w, (hot ? .38 : .24) * (1 - life), w,
        hot ? 0xfff7d8 : tint, 0, 0, -a + life * .38);
    }
  }

  // Element-specific hit reactions on enemies.
  function spellImpacts(game, quality, reduced, impactRays) {
    const t = game.time;
    recentImpacts(game).forEach((hit, index) => {
      const age = t - hit.time;
      if (age < 0 || age > .42) return;
      const p = age / .42, fade = 1 - p;
      const x = worldX(hit.x), z = worldZ(hit.y) + .7, y = 1.2;
      const tint = PALETTES[hit.element].light;
      const scale = hit.chained ? 1 : 1.7;
      const n = reduced ? 3 : [5, 7, 9][quality];
      const detail = quality > 0 && !reduced && !hit.chained;
      if (impactRays && !reduced && !hit.chained && age < .31) {
        starburst(x, y, z, age, tint, quality, index);
      }
      if (detail && (hit.element === 'earth' || hit.element === 'lightning')) {
        // Brief forked fractures anchored to the actual impact, under warnings.
        for (let i = 0; i < 5; i++) {
          const a = i * 2.51 + index;
          const reach = Math.min(1, p * 4) * (.65 + (i % 3) * .19);
          add(filaments, x + Math.sin(a) * reach, .056, z - .7 + Math.cos(a) * reach,
            .048 * fade, .009, reach * .92, tint, 0, a + .19);
          add(filaments, x + Math.sin(a) * reach * 1.77, .055, z - .7 + Math.cos(a) * reach * 1.77,
            .035 * fade, .009, reach * .52, tint, 0, a - .48);
        }
      }
      const bloom = (.4 + p * 1.1) * scale;
      spill(x, .04, z - .7, bloom, bloom, color.set(tint).multiplyScalar(fade));
      if (hit.element === 'fire') {
        // A low flare leads the rising embers. The outer edge cools first.
        if (detail) add(floorGlow, x, .08, z - .55, .7 + p * 1.6, .58 + p * 1.1, 1, 0xff7838, -Math.PI / 2);
        if (age < .12) add(hits, x, y, z, .4 * scale * (1 - age / .12) + .1, .4 * scale, .4 * scale, 0xfff1b0, age * 30, 0, 0);
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2 + index;
          const d = .2 + p * .75 * scale;
          add(hitFlames, x + Math.sin(a) * d, y + p * (.48 + (i % 3) * .32), z + Math.cos(a) * d * .6, (.12 * fade + .03) * scale,
            .45 * fade * scale + .05, (.12 * fade + .03) * scale, i % 2 ? 0xff7a2e : 0xffc35c, Math.cos(a) * .9, 0, -Math.sin(a) * .9);
        }
      } else if (hit.element === 'water') {
        // A splash crown of ice droplets and a widening ripple.
        const r = (.3 + p * .9) * scale;
        add(rings, x, .12, z - .7, r * 1.3, r * 1.3, fade * .6 + .05, tint, -Math.PI / 2);
        if (detail) add(floorGlow, x, .09, z - .7, r * .86, r * .86, 1, 0xb8eaff, -Math.PI / 2);
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2 + index;
          const h = y - .3 + Math.sin(p * Math.PI) * .7 * scale;
          add(hits, x + Math.sin(a) * r, h, z + Math.cos(a) * r * .6, .06 * scale, (.16 * fade + .05) * scale, .06 * scale,
            i % 2 ? 0xe9ffff : tint, Math.cos(a) * .5, a, 0);
        }
      } else if (hit.element === 'earth') {
        // Rock chunks fly out and fall; dust puffs low.
        for (let i = 0; i < n; i++) {
          const seed = Math.sin((index + 3) * 17.3 + i * 9.1) * 9999;
          const r = seed - Math.floor(seed);
          const a = i / n * Math.PI * 2 + r;
          const d = (1.1 + r) * age * 2 * scale;
          const h = Math.max(.08, y - .2 + (2.4 + r) * age - 7 * age * age);
          add(stones, x + Math.sin(a) * d, h, z + Math.cos(a) * d * .6, (.1 + r * .06) * scale, .09 * scale, .1 * scale, i % 2 ? 0x8b8a6a : 0x6d7458, age * 12, a, 0);
        }
        if (detail) {
          const dust = .48 + p * .83;
          add(wisps, x - p * .44, .18 + p * .24, z, dust * 1.35, .2, dust, 0xb9a98a);
          add(wisps, x + p * .51, .17 + p * .13, z - .38, dust, .16, dust * .77, 0x8e8e70);
        }
      } else {
        // A bolt drops onto the target and a spark star snaps outward.
        if (age < .18 && !reduced) {
          bolt(x + .3, 3.2, z - .4, x, y, z, t + index, .3 * scale);
          if (detail) bolt(x, y, z, x - .62 * scale, .14, z + .52, t + index + .04, .12 * scale);
        }
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2 + index * .7;
          const d = .15 + p * .9 * scale;
          add(hits, x + Math.cos(a) * d, y + Math.sin(a) * d * .8, z, .035 * scale, (.22 * fade + .04) * scale, .035 * scale,
            i % 2 ? 0xffffff : tint, 0, 0, a - Math.PI / 2);
        }
      }
    });
  }

  // Spawn portals: a rift opens on the floor for as long as the enemy takes to emerge
  // (rift-motion.js); the Guardian's is wider and slower, ringed in core violet.
  function spawnPortals(game, quality, reduced) {
    for (const moment of recentMoments(game)) {
      if (moment.kind !== 'spawn') continue;
      const age = game.time - moment.time;
      const span = Math.max(.75, RIFT_TIMING[moment.type]?.spawn ?? .75);
      if (age < 0 || age > span) continue;
      const p = age / span;
      const open = Math.sin(Math.min(1, p * 1.4) * Math.PI);
      const palette = PALETTES[moment.type] ?? PALETTES.caster;
      const x = worldX(moment.x), z = worldZ(moment.y);
      const big = moment.type === 'guardian' ? 1.5 : moment.type === 'heavy' ? 1.2 : 1;
      const r = (.4 + open * 1.0) * big;
      add(floorGlow, x, .05, z, r, r, 1, palette.light, -Math.PI / 2);
      add(rings, x, .09, z, r * .78, r * .78, .9, palette.trim, -Math.PI / 2);
      add(rings, x, .07, z, r * .96, r * .96, .7, RIFT_SHARD, -Math.PI / 2);
      spill(x, .045, z, r * .7, r * .7, palette.light);
      const beam = Math.max(0, 1 - p * 1.6);
      if (beam > 0) add(hits, x, 2.4, z, .4 * beam * big, 2.6, .4 * beam * big, palette.light);
      if (reduced) continue;
      const n = [4, 6, 8][quality];
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + p * 4;
        add(hits, x + Math.sin(a) * r * .9, .2 + p * 1.6 + (i % 2) * .3, z + Math.cos(a) * r * .7, .05, .14, .05, palette.light, 0, a, 0);
      }
    }
  }

  // Idle elemental presence around the hero: embers, snow, orbiting pebbles or static.
  function heroAura(game, chosen, quality) {
    if (game.bossAwakening || game.hp <= 0) return;
    const px = worldX(game.x), t = game.time;
    const tint = PALETTES[chosen].light;
    const n = [4, 7, 10][quality];
    for (let i = 0; i < n; i++) {
      const phase = i * 2.399;
      if (chosen === 'fire') {
        const f = (t * .7 + i / n) % 1;
        add(auraMotes, px + Math.sin(phase + t * 1.3) * (.5 + f * .2), .3 + f * 2.1, PLAYER_Z + Math.cos(phase) * .35,
          .04 * (1 - f) + .015, .08 * (1 - f) + .02, .04, i % 3 ? tint : 0xffe08a, 0, 0, t + i);
      } else if (chosen === 'water') {
        const f = (t * .35 + i / n) % 1;
        add(auraMotes, px + Math.sin(phase + t * .8) * .7, 2.3 - f * 2.1, PLAYER_Z + Math.cos(phase + t * .5) * .45,
          .035, .035, .035, i % 2 ? 0xffffff : tint, t * 2 + i, t + i, 0);
      } else if (chosen === 'earth') {
        const a = phase + t * .9;
        add(auraMotes, px + Math.sin(a) * .85, .35 + (i % 3) * .3 + Math.sin(t * 2 + i) * .06, PLAYER_Z + Math.cos(a) * .55,
          .06, .05, .06, i % 2 ? tint : 0xb7a77e, t + i, a, 0);
      } else {
        const blink = Math.sin(t * 17 + phase * 5) > .55;
        if (!blink) continue;
        const a = phase + t * 3;
        add(auraMotes, px + Math.sin(a) * .55, .6 + (i % 4) * .35, PLAYER_Z + Math.cos(a) * .35, .02, .14, .02, i % 2 ? 0xffffff : tint, 0, 0, a);
      }
    }
  }

  const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const FINALE_TINTS = [0xc5aeff, 0xffa9cc, 0xffb453, 0xf6ebff];
  // Boss victory: explosions crack across the Colossus, light breaks out of its core, then
  // it shatters into a ring of debris, shockwaves roll out and golden dust drifts down at dawn.
  function finaleDraw(elapsed, shatter, bossZ, quality, reduced) {
    const z = bossZ + .9, core = 3.1;
    if (elapsed < shatter) {
      const build = elapsed / shatter;
      const step = reduced ? .3 : .11;
      const last = Math.floor(elapsed / step);
      for (let j = Math.max(0, last - 3); j <= last; j++) {
        const age = elapsed - j * step;
        if (age < 0 || age > .3) continue;
        const px = (hash(j) - .5) * 3.2, py = 1.2 + hash(j + 9) * 4.2, pz = z + hash(j + 17) * .6;
        const r = .3 + age * 3;
        add(hits, px, py, pz, r * .5, r * .5, r * .5, hash(j + 3) > .5 ? 0xffffff : FINALE_TINTS[j % 4], age * 9, j, 0);
        add(rings, px, py, pz, r, r, (1 - age / .3) * .8 + .05, FINALE_TINTS[(j + 1) % 4]);
      }
      // Beams of light split the armor and lengthen as the finale builds.
      const beams = reduced ? 4 : [6, 8, 10][quality];
      for (let i = 0; i < beams; i++) {
        const a = i / beams * Math.PI * 2 + .3;
        const length = (.6 + build * 3.6) * (.7 + hash(i + 40) * .5);
        add(hits, Math.sin(a) * length * .5, core + Math.cos(a) * length * .5, z + .3,
          .07 + build * .08, length, .07 + build * .08, i % 2 ? 0xffffff : 0xffe2a8, 0, 0, -a);
      }
      spill(0, .05, bossZ + .6, 2 + build * 3, 1.6 + build * 2.4, 0x6e5232);
      return;
    }
    const t = elapsed - shatter;
    if (t < .5) {
      const flash = 1 - t / .5;
      // A rounded burst of light (facets, not gems) and a thin pillar into the sky.
      add(sparks, 0, core, z, 2.6 * flash + .2, 2.6 * flash + .2, 2.6 * flash + .2, 0xffffff, t * 4, t * 3, 0);
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2 + t * 2;
        add(sparks, Math.cos(a) * 1.6 * (1 - flash * .5), core + Math.sin(a) * 1.6 * (1 - flash * .5), z, .7 * flash + .1, .7 * flash + .1, .7 * flash + .1, 0xffe9c2);
      }
      add(hits, 0, 9, z - .5, .38 * flash, 18, .38 * flash, 0xfff1cf);
    }
    for (let k = 0; k < 3; k++) {
      const p = (t - k * .18) / 1.4;
      if (p < 0 || p >= 1) continue;
      const r = 1.5 + p * 14;
      add(rings, 0, .14 + k * .03, bossZ + .6, r, r * .8, (1 - p) * 1.3 + .1, k === 1 ? 0xffe2a8 : 0xc5aeff, -Math.PI / 2);
      if (k === 0) add(floorGlow, 0, .06, bossZ + .6, r, r * .8, 1, 0x8f78c8, -Math.PI / 2);
    }
    if (t < 1.6) {
      const count = reduced ? 14 : [26, 40, 56][quality];
      for (let i = 0; i < count; i++) {
        const a = hash(i + 60) * Math.PI * 2;
        const speed = 3 + hash(i + 80) * 6;
        const rise = 3 + hash(i + 90) * 6;
        const h = core + rise * t - 6 * t * t;
        if (h < .1) continue;
        const size = (.18 + hash(i + 70) * .3) * (1 - t / 1.8);
        add(debris, Math.cos(a) * speed * t, h, z + Math.sin(a) * speed * t * .7,
          size, size * 1.6, size, FINALE_TINTS[i % 4], t * 6 + i, a, t * 4);
      }
    }
    if (reduced) return;
    // Golden dust settles over the arena as the sky clears.
    const motes = [8, 12, 18][quality];
    for (let i = 0; i < motes; i++) {
      const fall = (t * .45 + hash(i + 120)) % 1;
      add(auraMotes, (hash(i + 130) - .5) * 16, 7 - fall * 7, (hash(i + 140) - .5) * 10 - 1,
        .05, .05, .05, i % 2 ? 0xffe2a8 : 0xffffff, t + i, i, 0);
    }
  }

  function upload(attribute, count) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
  }

  // Local Versus: lane warnings, element projectiles, guards, statuses and team rings.
  const duelTrail = { p1: [], p2: [] };
  function duelDraw(match, quality, reduced, impactRays) {
    const t = match.time;
    for (const shot of match.shots) {
      const p = Math.min(1, shot.life / shot.duration);
      const palette = PALETTES[shot.element];
      const tint = palette.light;
      const fromZ = DUEL_Z[shot.ownerId], toZ = DUEL_Z[shot.targetId];
      const toward = Math.sign(fromZ - toZ);
      // Warning strips on every lane the spell covers, brightening as it closes in.
      for (let lane = 0; lane < 3; lane++) {
        if (!(shot.laneMask & (1 << lane))) continue;
        const lx = worldX(lanes[lane]);
        spill(lx, .04, toZ + toward * 1.1, .8 + p * .25, 1.5 + p * .6, tint);
        const r = 1.25 - p * .4;
        add(rings, lx, .1, toZ, r, r * .78, .25 + p * .75, p > .7 ? 0xffffff : tint, -Math.PI / 2);
      }
      const x0 = worldX(shot.fromX), x1 = worldX(lanes[shot.lane]);
      const x = x0 + (x1 - x0) * p, z = fromZ + (toZ - fromZ) * p;
      const y = 1.35 + Math.sin(p * Math.PI) * (shot.special ? .9 : .55);
      const size = shot.special ? 1.6 : 1;
      spill(x, .035, z, .5 * size, .5 * size, tint);
      if (shot.element === 'fire') {
        add(sparks, x, y, z, .3 * size, .3 * size, .3 * size, 0xfff0b0, t * 9, t * 7);
        add(sparks, x, y, z, .48 * size, .48 * size, .48 * size, palette.trim);
        const trail = reduced ? 2 : [3, 5, 7][quality];
        for (let i = 1; i <= trail; i++) {
          const back = i * .045;
          add(flames, x, y + .05, z + toward * back * Math.abs(toZ - fromZ), (.22 - i * .02) * size, (.42 - i * .03) * size, (.22 - i * .02) * size,
            i % 2 ? 0xff7a2e : 0xffc35c, toward * 1.4, 0, 0);
        }
      } else if (shot.element === 'water') {
        add(shards, x, y, z, .17 * size, .55 * size, .17 * size, 0xe9ffff, -toward * 1.57, 0, 0);
        add(shards, x, y, z, .28 * size, .34 * size, .28 * size, tint, t * 4, t * 3, 0);
        if (!reduced) for (let i = 1; i <= [2, 3, 4][quality]; i++) {
          add(vapor, x, y, z + toward * i * .35, .22 + i * .06, .18, .22 + i * .06, 0xc9f4ff);
        }
      } else if (shot.element === 'earth') {
        const spin = reduced ? 0 : shot.life * 9;
        add(stones, x, y, z, .42 * size, .38 * size, .4 * size, palette.metal, spin, spin * .7, 0);
        add(shards, x, y + .05, z, .12 * size, .28 * size, .12 * size, tint, spin, 0, .5);
        if (!reduced) add(stones, x - .25, y - .1, z + toward * .4, .14, .12, .14, 0x8b8a6a, spin * 2, 0, 0);
      } else {
        bolt(x0, 1.45, fromZ, x, y, z, t, shot.special ? .55 : .32);
        add(sparks, x, y, z, .22 * size, .22 * size, .22 * size, 0xffffff);
        add(shards, x, y, z, .05, .5 * size, .05, tint, 0, 0, t * 20);
      }
    }
    for (const player of match.players) {
      const x = worldX(player.x), z = DUEL_Z[player.id];
      const tint = PALETTES[player.element].light;
      const facing = player.id === 'p1' ? -1 : 1;
      add(rings, x, .08, z, 1.05, .8, .9, TEAM[player.id], -Math.PI / 2);
      spill(x, .03, z, .9, .7, TEAM[player.id]);
      status({ burn: player.burn, slow: player.slow, type: 'warrior' }, x, z, t, reduced);
      if (player.block) {
        // The ward faces the opponent, team-coloured, with a bright rim.
        add(wards, x, 1.3, z + facing * .85, 1.05, .02, 1.25, TEAM[player.id], Math.PI / 2);
        add(rings, x, 1.3, z + facing * .87, 1.05, 1.25, .9, 0xffffff);
        if (quality > 0 && !reduced) {
          for (let i = 0; i < 3; i++) {
            const a = Math.PI * 2 * i / 3 + t * .65;
            add(pips, x + Math.cos(a) * 1.02, 1.3 + Math.sin(a) * 1.15, z + facing * .88,
              .072, .13, .055, TEAM[player.id], 0, 0, a);
          }
        }
      }
      if (player.feedback === 'Perfect block' && player.feedbackTime > .4) {
        const p = 1 - (player.feedbackTime - .4) / .25;
        add(rings, x, 1.3, z + facing * .9, 1 + p * 1.6, 1 + p * 1.6, (1 - p) * .9 + .05, 0xfff0c4);
      }
      if (player.charge >= 100) {
        const pulse = reduced ? .6 : .5 + .5 * Math.sin(t * 5.2);
        add(heroGlow, x, .07, z, 1.25 + pulse * .12, (1.25 + pulse * .12) * .77, 1, tint, -Math.PI / 2);
      }
      if (player.castFlash > 0 && !reduced) {
        const p = 1 - player.castFlash / (player.castKind === 'special' ? .32 : .16);
        add(rings, x, 1.4, z + facing * .5, .4 + p * .9, .4 + p * .9, (1 - p) * .8 + .05, tint);
      }
      if (player.hit > 0) {
        const p = 1 - player.hit / .23;
        if (impactRays && !reduced) starburst(x, 1.3, z, p * .31, 0xff8a7a, quality, 0);
        for (let i = 0; i < (reduced ? 3 : 7); i++) {
          const a = i / 7 * Math.PI * 2;
          add(sparks, x + Math.cos(a) * p * 1.2, 1.3 + Math.sin(a) * p * 1, z, .09, .09, .09, i % 2 ? 0xffffff : 0xff8a7a);
        }
      }
      // Afterimages while a dodge is active.
      const trail = duelTrail[player.id];
      if (!trail.length || t - trail[trail.length - 1].time >= .018) trail.push({ x, time: t });
      if (trail.length > 8) trail.shift();
      if (reduced || player.dodge <= 0) continue;
      const strength = player.dodge / .22;
      for (let i = 1; i <= [2, 3, 4][quality]; i++) {
        const sample = trail[trail.length - 1 - i];
        if (!sample || t - sample.time > .16 || Math.abs(sample.x - x) < .12) continue;
        const fade = strength * (1 - i / 5);
        add(ghosts, sample.x, .98, z, .34 * fade + .08, .92 * fade + .2, .24, tint);
      }
    }
  }

  let instances = 0;
  function sync(game, chosen, quality, reduced, finale, shatter, bossZ, duel, impactRays = true, death = -1) {
    instances = 0;
    for (const pool of pools) pool.count = 0;
    for (const { batch } of groups) batch.count = 0;
    seals.begin();
    phoenixForm.visible = false;
    tide.visible = false;
    segments = 0;
    if (death >= 0) {
      if (death < 1) {
        const radius = 1.4 * (1 - death ** 2);
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8 + death;
          const size = .086 * (1 - death);
          add(filaments, worldX(game.x) + Math.cos(a) * radius,
            .1 + Math.sin(death * Math.PI) * (i % 2 ? 1.7 : .75),
            PLAYER_Z + Math.sin(a) * radius, size, size * 3, size, PALETTES[chosen].light, a, death * 3);
        }
      }
    } else if (game) {
      const time = game.time;
      const warnings = bossWarnings(game);
      for (const enemy of game.enemies) {
        if (enemy.type !== 'colossus' && enemy.wind > 0) {
          for (const lane of enemy.targets) warnings[lane] = Math.min(warnings[lane], enemy.wind);
        }
      }
      for (let lane = 0; lane < 3; lane++) if (Number.isFinite(warnings[lane])) marker(lane, warnings[lane]);
      for (const shot of game.shots) projectile(shot, time, reduced ? 0 : quality, reduced);
      if (game.mode === 'boss') colossusVisual(game, quality, reduced);
      aura(game, chosen, reduced);
      hero(game, chosen, reduced ? 0 : quality, reduced);
      momentBursts(game, reduced ? 0 : quality, reduced);
      spellImpacts(game, reduced ? 0 : quality, reduced, impactRays);
      spawnPortals(game, reduced ? 0 : quality, reduced);
      if (!reduced && quality > 0) heroAura(game, chosen, quality);
      specialVisual(game, quality, reduced);
      spiritVisual(game, quality, reduced);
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
    if (duel) duelDraw(duel, quality, reduced, impactRays);
    if (finale >= 0) finaleDraw(finale, shatter, bossZ, quality, reduced);
    bolts.visible = segments > 0;
    lightning.setDrawRange(0, segments * 2);
    seals.finish();
    if (segments) upload(positions, segments * 2);
    for (const { batch } of groups) {
      batch.visible = batch.count > 0;
      if (!batch.count) continue;
      instances += batch.count;
      upload(batch.instanceMatrix, batch.count);
      upload(batch.instanceColor, batch.count);
    }
  }

  return { sync, get instances() { return instances; } };
}
