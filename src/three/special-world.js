import { PALETTES } from './art.js';

export function createSpecialWorld(T, scene, art, key, edge) {
  const colors = { sky: scene.background.clone(), fog: scene.fog.color.clone(), key: key.color.clone(), edge: edge.color.clone() };
  // Day colours and the night they fade toward as waves climb (see setNight).
  const day = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, color.clone()]));
  const night = { sky: new T.Color(0x0d1628), fog: new T.Color(0x18233c), key: new T.Color(0x9db4ff), edge: new T.Color(0x6f8dff) };
  function setNight(amount) {
    for (const name of Object.keys(colors)) colors[name].copy(day[name]).lerp(night[name], amount);
  }
  const tone = new T.Color();
  const transform = new T.Object3D();
  const { own, flat, geo } = art;

  const floorMaterial = flat(0xffffff, { vertexColors: true, transparent: true, depthWrite: false });
  const floor = art.mesh(scene, geo.softDisc, floorMaterial, 0, .034, 0, 12.6, 12.6, 1);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -2;

  const rimMaterial = flat(0xffffff, { transparent: true, depthWrite: false });
  const rim = art.mesh(scene, geo.halo, rimMaterial, 0, .058, 0, 12.2, 12.2, 1);
  rim.rotation.x = -Math.PI / 2;
  rim.renderOrder = -1;

  function formations(geometry) {
    const material = flat(0xffffff, { vertexColors: true, transparent: true, depthWrite: false });
    const batch = own(new T.InstancedMesh(geometry, material, 36));
    batch.count = 0;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(batch);
    return batch;
  }

  const byElement = {
    fire: formations(geo.wedge),
    water: formations(geo.gem),
    earth: formations(geo.stone),
    lightning: formations(geo.gem)
  };

  const formationsList = Object.values(byElement);
  const skyLines = own(new T.BufferGeometry());
  const points = [];
  for (let span = 0; span < 4; span++) {
    let x = -16 + span * 9, y = 8.1, z = -13;
    for (let i = 1; i <= 7; i++) {
      const nextX = -16 + span * 9 + i * 1.4;
      const nextY = 7.8 + Math.sin(i * 7 + span * 4) * 1.1;
      const nextZ = -13 - Math.sin(i * Math.PI / 7) * 3;
      points.push(x, y, z, nextX, nextY, nextZ);
      x = nextX; y = nextY; z = nextZ;
    }
  }
  skyLines.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const arcs = own(new T.LineBasicMaterial({ color: 0xecc8ff, transparent: true, depthWrite: false }));
  const storm = new T.LineSegments(skyLines, arcs);
  scene.add(storm);

  function update(world, quality, reduced) {
    const strength = (world?.intensity ?? 0) * (reduced ? .55 : 1);
    const active = strength > 0;
    floor.visible = active;
    rim.visible = active && world.level > 1;
    storm.visible = active && world.level === 3 && (world.elements?.includes('lightning') ?? world.element === 'lightning');
    for (const batch of formationsList) {
      batch.visible = false;
      batch.count = 0;
    }

    scene.background.copy(colors.sky);
    scene.fog.color.copy(colors.fog);
    scene.fog.density = .029;
    key.color.copy(colors.key);
    edge.color.copy(colors.edge);
    if (!active) return;

    scene.background.lerp(tone.set(world.colors.sky), strength * .93);
    scene.fog.color.lerp(tone, strength * .86);
    scene.fog.density += strength * .007;
    key.color.lerp(tone.set(world.colors.light), strength * .77);
    edge.color.lerp(tone.set(world.colors.accent), strength * .9);
    floorMaterial.color.set(world.colors.floor);
    // The spell lights now carry most of the floor glow; keep the flat wash light.
    floorMaterial.opacity = strength * .34;
    rimMaterial.color.set(world.colors.accent);
    rimMaterial.opacity = strength * .45;
    arcs.opacity = strength * .91;

    if (world.level === 1) return;
    const count = world.level === 3 ? (quality === 0 ? 12 : 18) : 8;
    const rise = Math.min(1, strength * 1.8);
    for (let i = 0; i < count; i++) {
      const element = world.elements?.[i % world.elements.length] ?? world.element;
      const batch = byElement[element];
      if (!batch.visible) {
        batch.visible = true;
        batch.material.color.set(world.elements ? PALETTES[element].light : world.colors.accent);
        batch.material.opacity = strength * .8;
      }
      // Keep elevated scenery to the sides and behind the enemies.
      const angle = .97 + i / (count - 1) * 4.34;
      const radius = 13.7 + (i % 3) * .75;
      const height = (world.level === 3 ? 2.35 : 1.35) * rise * (1 + (i % 4) * .28);
      const drift = reduced ? 0 : Math.sin(world.time * 2.6 + i * 1.7) * .19;
      const wide = element === 'earth' ? .82 : .48;
      transform.position.set(Math.sin(angle) * radius, height * .70 + drift, Math.cos(angle) * radius);
      transform.rotation.set(.18 + drift * .3, angle, .19 * (i % 2 ? -1 : 1));
      transform.scale.set(wide, height, wide);
      transform.updateMatrix();
      batch.setMatrixAt(batch.count++, transform.matrix);
      // A smaller split shard frames the silhouette. It shares the existing
      // draw and stays outside the three lanes, including during blends.
      if (quality > 0 && world.level === 3 && !reduced) {
        const side = i % 2 ? 1 : -1;
        transform.position.x += Math.cos(angle) * side * .69;
        transform.position.z -= Math.sin(angle) * side * .69;
        transform.position.y *= .62;
        transform.rotation.z = -side * .43 + drift * .36;
        transform.scale.multiplyScalar(.52);
        transform.updateMatrix();
        batch.setMatrixAt(batch.count++, transform.matrix);
      }
    }
    for (const batch of formationsList) {
      if (batch.visible) batch.instanceMatrix.needsUpdate = true;
    }
  }

  return { update, setNight };
}
