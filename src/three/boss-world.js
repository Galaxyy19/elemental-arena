import { BOSS_SKIES } from '../boss-cinematic.js';
import { paintBossSky } from '../boss-sky.js';

export function createBossWorld(T, scene, art, key, edge, landscape) {
  const { own, flat, mesh, geo, material } = art;
  const tones = BOSS_SKIES.map(sky => Object.fromEntries(
    Object.entries(sky).map(([name, color]) => [name, new T.Color(color)])));
  const skyGeometry = own(new T.PlaneGeometry(1, 1));
  const skies = new Map();
  const transform = new T.Object3D();
  const tone = new T.Color();
  const lightMix = [
    [scene.background, 'haze', .58], [scene.fog.color, 'haze', .53],
    [key.color, 'key', .61], [edge.color, 'edge', .72]
  ];

  function sky(phase, opacity) {
    if (phase < 2 || opacity <= 0) return;
    if (!skies.has(phase)) {
      const map = own(new T.CanvasTexture(paintBossSky(phase, landscape)));
      map.colorSpace = T.SRGBColorSpace;
      const backdrop = mesh(scene, skyGeometry, flat(0xffffff, {
        map, transparent: true, depthWrite: false, fog: false, toneMapped: false
      }), phase === 2 ? -6 : 5, 19.7, -54.9, 228, 74, 1);
      backdrop.renderOrder = -11 + phase;
      skies.set(phase, backdrop);
    }
    const backdrop = skies.get(phase);
    backdrop.visible = true;
    backdrop.material.opacity = opacity;
  }

  const flecks = own(new T.InstancedMesh(geo.gem, flat(0xffffff, {
    transparent: true, depthWrite: false, toneMapped: false
  }), 30));
  flecks.frustumCulled = false;
  flecks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for (let i = 0; i < 30; i++) flecks.setColorAt(i, tone.setScalar(i % 3 ? 1 : .56));
  scene.add(flecks);

  // Floor cracks spread from the Colossus when it becomes the Obsidian Ascendant (magma)
  // and stay for the Void Incarnate (void light). Deterministic, built once.
  const crackGeometry = own(new T.BoxGeometry(1, 1, 1));
  const segments = [];
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  function branch(x, z, angle, steps, width, depth) {
    for (let i = 0; i < steps; i++) {
      angle += (random() - .5) * .7;
      const length = .7 + random() * .7;
      const nx = x + Math.sin(angle) * length, nz = z + Math.cos(angle) * length;
      if (Math.hypot(nx, nz - 3.9) > 11.6) return; // keep inside the arena floor (boss sits ~3.9 behind centre)
      segments.push({ x: (x + nx) / 2, z: (z + nz) / 2, angle, length, width, order: depth + i });
      if (random() < .28 && width > .05) branch(nx, nz, angle + (random() < .5 ? -.9 : .9), steps - i - 2, width * .62, depth + i + 1);
      x = nx; z = nz; width *= .9;
    }
  }
  for (let i = 0; i < 9; i++) branch(0, 0, (i / 9) * Math.PI * 2 + random() * .3, 8, .15, 0);
  const crackDepth = Math.max(...segments.map(segment => segment.order)) + 1;
  const crackMat = flat(0xffffff, { transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const glowMat = flat(0xffffff, { transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: .22 });
  const cracks = own(new T.InstancedMesh(crackGeometry, crackMat, segments.length));
  const crackGlow = own(new T.InstancedMesh(crackGeometry, glowMat, segments.length));
  for (const batch of [cracks, crackGlow]) {
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.visible = false;
    scene.add(batch);
  }

  // Void Incarnate: arena rubble lifts into a slow orbit and rifts tear open behind the boss.
  const rubble = own(new T.InstancedMesh(geo.stone, material(0x2a2433, { roughness: .9 }), 18));
  const cores = own(new T.InstancedMesh(geo.gem, flat(0xb9a2ff, { transparent: true, depthWrite: false, blending: T.AdditiveBlending }), 18));
  const rifts = own(new T.InstancedMesh(geo.gem, flat(0xffffff, { transparent: true, depthWrite: false, blending: T.AdditiveBlending }), 6));
  for (const batch of [rubble, cores, rifts]) {
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.visible = false;
    scene.add(batch);
  }
  for (let i = 0; i < 6; i++) rifts.setColorAt(i, tone.set(i % 2 ? 0xffffff : 0x9a7cff));
  const dawnTones = { haze: new T.Color(0xf3b47e), key: new T.Color(0xffe3b4), edge: new T.Color(0xffc38c) };

  function scars(phase, grow, time, reduced, bossZ) {
    if (phase < 2 || grow <= 0) return;
    const color = phase === 2 ? 0xff7a2a : 0x8467ee; // void cracks stay dimmer than lane warnings
    crackMat.color.set(color);
    glowMat.color.set(color);
    crackMat.opacity = (reduced ? .85 : .7 + .3 * Math.sin(time * (phase === 2 ? 3.1 : 1.6))) * Math.min(1, grow * 1.4);
    let count = 0;
    for (const segment of segments) {
      const reveal = Math.min(1, Math.max(0, grow * (crackDepth + 2) - segment.order));
      if (reveal <= 0) continue;
      transform.position.set(segment.x, .05, bossZ + 1.2 + segment.z);
      transform.rotation.set(0, segment.angle, 0);
      transform.scale.set(segment.width, .012, segment.length * reveal);
      transform.updateMatrix();
      cracks.setMatrixAt(count, transform.matrix);
      transform.scale.set(segment.width * 5, .01, segment.length * reveal);
      transform.position.y = .045;
      transform.updateMatrix();
      crackGlow.setMatrixAt(count, transform.matrix);
      count++;
    }
    cracks.count = crackGlow.count = count;
    cracks.visible = crackGlow.visible = count > 0;
    cracks.instanceMatrix.needsUpdate = crackGlow.instanceMatrix.needsUpdate = true;
  }

  function voidDebris(lift, time, reduced, bossZ) {
    if (lift <= 0) return;
    rubble.visible = cores.visible = rifts.visible = true;
    for (let i = 0; i < 18; i++) {
      // Spread over the back half of the arena so nothing drifts between camera and fight.
      const angle = Math.PI * (1.04 + (i / 17) * .92) + (reduced ? 0 : Math.sin(time * .12 + i) * .05);
      const radius = 10 + (i % 4) * 1.2;
      const height = (1.4 + (i % 5) * .9 + (reduced ? 0 : Math.sin(time * .9 + i) * .25)) * lift;
      const size = .35 + (i % 3) * .22;
      transform.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
      transform.rotation.set(time * .3 + i, i, time * .2);
      transform.scale.setScalar(size);
      transform.updateMatrix();
      rubble.setMatrixAt(i, transform.matrix);
      transform.scale.setScalar(size * .38);
      transform.updateMatrix();
      cores.setMatrixAt(i, transform.matrix);
    }
    rubble.instanceMatrix.needsUpdate = cores.instanceMatrix.needsUpdate = true;
    cores.material.opacity = lift * .9;
    // Three rifts hang in the air behind the boss, each a violet tear with a white core.
    [[-6.5, 6.2, .4], [0, 8.4, -.15], [6.5, 6.6, .3]].forEach(([x, y, tilt], i) => {
      const open = lift * (reduced ? 1 : .85 + .15 * Math.sin(time * 2.3 + i * 2));
      for (let layer = 0; layer < 2; layer++) {
        transform.position.set(x, y, bossZ - 5.5);
        transform.rotation.set(0, 0, tilt);
        transform.scale.set((layer ? .12 : .42) * open, (layer ? 2.4 : 3.1) * open, .05);
        transform.updateMatrix();
        rifts.setMatrixAt(i * 2 + layer, transform.matrix);
      }
    });
    rifts.instanceMatrix.needsUpdate = true;
    rifts.material.opacity = lift * .85;
  }

  const rings = Array.from({ length: 2 }, () => {
    const ring = mesh(scene, geo.ring, flat(0xffffff, { transparent: true, depthWrite: false }), 0, .078, 0);
    ring.rotation.x = -Math.PI / 2;
    return ring;
  });

  function update(world, time, tier, reduced, bossZ) {
    for (const backdrop of skies.values()) backdrop.visible = false;
    for (const ring of rings) ring.visible = false;
    flecks.visible = false;
    cracks.visible = crackGlow.visible = rubble.visible = cores.visible = rifts.visible = false;
    if (!world) return;

    const { from, to, mix, pulse } = world;
    const dawn = world.dawn ?? 0;
    if (from !== to && mix < 1) sky(from, 1 - dawn);
    sky(to, mix * (1 - dawn));
    for (const [color, name, strength] of lightMix) {
      color.lerp(tone.copy(tones[from - 1][name]).lerp(tones[to - 1][name], mix), strength);
      // Victory: the void lifts and dawn light floods the arena.
      if (dawn > 0) color.lerp(dawnTones[name], dawn * .8);
    }
    // Cracks grow in during the first awakening; rubble and rifts during the second.
    const crackGrow = to === 2 ? mix : to === 3 ? 1 : 0;
    scars(to === 3 && mix < .5 ? 2 : to, crackGrow * (1 - dawn), time, reduced, bossZ);
    voidDebris(to === 3 ? mix * (1 - dawn) : 0, time, reduced, bossZ);
    if (to < 2 || reduced) return;

    const phase = mix < .5 ? from : to;
    if (phase < 2) return;
    const voidSky = phase === 3;
    flecks.visible = true;
    flecks.count = [12, 20, 30][tier];
    flecks.material.color.copy(tones[phase - 1].rim);
    flecks.material.opacity = (from === phase && from !== to ? 1 - mix : mix) * .8;
    for (let i = 0; i < flecks.count; i++) {
      const angle = i * 2.39996 + time * (voidSky ? .15 : .035);
      const radius = 8.8 + i % 5 * 1.65;
      const height = voidSky ? 2.6 + i % 7 * .86 + Math.sin(time * 1.4 + i) * .48
        : .22 + ((time * (1.1 + i % 4 * .28) + i * .65) % 6.4);
      transform.position.set(Math.cos(angle) * radius, height, -3.8 + Math.sin(angle) * radius);
      transform.rotation.set(voidSky ? time * .8 + i : .18, angle, voidSky ? i : Math.cos(angle) * .38);
      const size = .027 + (i % 5) * .014;
      transform.scale.set(size * (voidSky ? 1.7 : .62), size * (voidSky ? 2.15 : 4.3), size);
      transform.updateMatrix();
      flecks.setMatrixAt(i, transform.matrix);
    }
    flecks.instanceMatrix.needsUpdate = true;

    if (pulse === null) return;
    rings.forEach((ring, index) => {
      const travel = pulse * 1.25 - index * .19;
      if (travel < 0 || travel >= 1) return;
      ring.visible = true;
      ring.position.z = bossZ;
      ring.scale.set(1.3 + travel * 17.5, 1.3 + travel * 17.5, 1);
      ring.material.color.copy(tones[to - 1].rim);
      ring.material.opacity = (1 - travel) * (index ? .38 : .70);
    });
  }

  return { update };
}
