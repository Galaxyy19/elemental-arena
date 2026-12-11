import { BOSS_SKIES } from '../boss-cinematic.js';
import { paintBossSky } from '../boss-sky.js';

export function createBossWorld(T, scene, art, key, edge, landscape) {
  const { own, flat, mesh, geo } = art;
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

  const rings = Array.from({ length: 2 }, () => {
    const ring = mesh(scene, geo.ring, flat(0xffffff, { transparent: true, depthWrite: false }), 0, .078, 0);
    ring.rotation.x = -Math.PI / 2;
    return ring;
  });

  function update(world, time, tier, reduced, bossZ) {
    for (const backdrop of skies.values()) backdrop.visible = false;
    for (const ring of rings) ring.visible = false;
    flecks.visible = false;
    if (!world) return;

    const { from, to, mix, pulse } = world;
    if (from !== to && mix < 1) sky(from, 1);
    sky(to, mix);
    for (const [color, name, strength] of lightMix) {
      color.lerp(tone.copy(tones[from - 1][name]).lerp(tones[to - 1][name], mix), strength);
    }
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
