const TAU = Math.PI * 2;
export const LANE_X = [-3.6, 0, 3.6];
export const PLAYER_Z = 5.5;
export const worldX = x => (x - 480) / 50;
export const worldZ = y => (y - 390) / 24 + PLAYER_Z;
const polar = (radius, angle) => [Math.sin(angle) * radius, Math.cos(angle) * radius];

export function buildColosseum(T, art, scene) {
  const { geo, own, material, flat, mesh } = art;
  const basalt = material(0x263341);
  const foundation = material(0x36434e);
  const limestone = material(0x495663);
  const cutEdge = material(0x68707a);
  const bronze = material(0x896647, { metalness: .48, roughness: .52 });
  const stone = [0x354452, 0x384854, 0x3c4c57, 0x42505a, 0x34434e].map(color => material(color));
  const dark = material(0x172434);
  const gold = flat(0xbb9864);
  const lane = flat(0x72bbbf, { transparent: true, opacity: .56, depthWrite: false });
  const fire = material(0x9a3618, { emissive: 0xdf4010, emissiveIntensity: .65 });
  const water = material(0x0a435e, { emissive: 0x075071, emissiveIntensity: .57, metalness: .34, roughness: .3 });
  const elements = [
    { pool: fire, jewel: flat(0xff8d39), rock: material(0x4c3232), accent: 0xff7930 },
    { pool: water, jewel: flat(0x6de4ff), rock: material(0x32708a, { metalness: .25 }), accent: 0x64d9ff },
    { pool: basalt, jewel: flat(0xaee26a), rock: material(0x374d3d), accent: 0xa8d970 },
    { pool: dark, jewel: flat(0xc593ff), rock: material(0x564670), accent: 0xca8aff }
  ];
  const batches = new Map(), transform = new T.Object3D();
  function place(geometry, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    if (!batches.has(geometry)) batches.set(geometry, new Map());
    const materials = batches.get(geometry);
    if (!materials.has(mat)) materials.set(mat, []);
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    materials.get(mat).push(transform.matrix.clone());
  }
  function ring(radius, mat, y) {
    place(geo.ring, mat, 0, y, 0, radius, radius, .30, -Math.PI / 2);
  }
  place(geo.disc, dark, 0, -.86, 0, 22, .8, 22);
  place(geo.disc, foundation, 0, -.35, 0, 13.33, .62, 13.33);
  place(geo.disc, basalt, 0, -.075, 0, 12.94, .16, 12.94);
  ring(12.3, gold, .063);
  ring(11.85, bronze, .055);
  ring(6.7, bronze, .04);
  ring(2.8, bronze, .042);
  ring(2.59, lane, .05);

  // Offset slate blocks keep the painted rings and lane marks legible.
  for (let row = -6; row <= 6; row++) {
    for (let col = -6; col <= 6; col++) {
      const x = col * 1.83 + (row % 2 ? .52 : 0), z = row * 1.83;
      if (Math.hypot(x, z) > 11.05) continue;
      const tint = Math.abs(row * 17 + col * 11 + row * col) % stone.length;
      place(geo.panel, stone[tint], x, .006, z, 1.77, .045, 1.76);
    }
  }
  for (let i = 0; i < 72; i++) {
    const a = i * TAU / 72;
    const [x, z] = polar(11.42, a);
    place(geo.panel, i % 4 ? bronze : gold, x, .052, z, .055, .027, i % 4 ? .38 : .73, 0, a);
    const [u, v] = polar(12.96, a);
    place(geo.stone, i % 3 ? foundation : limestone, u, .06, v, .67, .25, .37, 0, a);
  }
  for (const x of LANE_X) {
    for (const side of [-1, 1]) {
      for (let z = -6.9; z < 7.2; z += .83) {
        place(geo.panel, lane, x + side * 1.52, .044, z, .034, .017, .45);
      }
    }
    for (const z of [-4.8, 5.5]) {
      place(geo.ring, lane, x, .055, z, .82, .82, .38, -Math.PI / 2);
      for (const side of [-1, 1]) {
        place(geo.panel, lane, x + side * .17, .056, z - .06, .05, .012, .44, 0, side * .68);
      }
    }
  }
  // The radial mosaic reads as four nested diamonds from the combat camera.
  for (let i = 0; i < 8; i++) {
    const angle = i * TAU / 8;
    const [x, z] = polar(1.68, angle);
    place(geo.panel, i % 2 ? bronze : gold, x, .054, z, .075, .016, 1.3, 0, angle);
    place(geo.gem, bronze, x, .05, z, .23, .018, .23, 0, angle);
  }

  const pillar = own(new T.CylinderGeometry(.46, .58, 4.58, 10));
  const canal = own(new T.RingGeometry(13.35, 15.55, 72, 1, 0, TAU / 4 + .008));
  for (let i = 0; i < 4; i++) {
    const e = elements[i];
    place(canal, e.pool, 0, -.405, 0, 1, 1, 1, -Math.PI / 2, 0, Math.PI * (i / 2 + .25));
  }
  ring(15.67, foundation, -.325);
  const banners = flat(0x455b79, { side: T.DoubleSide });
  const bannerTrim = flat(0xbf9359, { side: T.DoubleSide });
  const statue = material(0x475d69);

  for (let i = 0; i < 14; i++) {
    // An open foreground keeps the low behind-the-warrior camera free of pillars.
    const a = .15 + i * (TAU - .30) / 14;
    if (Math.cos(a) > .69) continue;
    const [x, z] = polar(16.36, a);
    const h = i % 3 ? 1 : 1.17;
    place(geo.panel, basalt, x, .00, z, 2.04, .64, 1.86, 0, a);
    place(geo.cap, cutEdge, x, .39, z, 1.37, .40, 1.37, 0, a);
    place(pillar, limestone, x, .47 + 2.29 * h, z, 1, h, 1, 0, a);
    for (const y of [.65, 2.1, 4.92 * h]) {
      place(geo.cap, foundation, x, y, z, 1.1, .17, 1.1, 0, a);
    }
    const top = .73 + 4.58 * h;
    place(geo.panel, cutEdge, x, top, z, 1.5, .34, 1.45, 0, a);
    place(geo.cap, bronze, x, top + .27, z, .87, .3, .87);
    place(geo.gem, elements[i % 4].jewel, x, top + .60, z, .22, .37, .22, 0, a);
    if (i % 2) {
      const [bx, bz] = polar(15.75, a);
      place(geo.panel, banners, bx, 3.58, bz, .67, 1.85, .03, 0, a);
      place(geo.gem, bannerTrim, bx, 3.79, bz, .21, .37, .045, 0, a);
    }
    if (i % 2 === 0 && i < 12) {
      const [xx, zz] = polar(16.36, a + (TAU - .30) / 14);
      const mx = (xx + x) / 2, mz = (zz + z) / 2;
      const dx = xx - x, dz = zz - z;
      for (let j = 1; j < 12; j++) {
        const q = (j / 12 - .5) * Math.PI;
        const k = Math.sin(q) / 2;
        place(geo.panel, j % 3 ? limestone : cutEdge, mx + dx * k, 4.84 + Math.cos(q) * 2.15,
          mz + dz * k, .81, .58, .95, 0, -Math.atan2(dz, dx), -q * .72);
      }
      place(geo.gem, bronze, mx, 7.10, mz, .35, .67, .38);
    }
  }
  for (const x of [-7.7, 7.7]) {
    const z = -10.1;
    place(geo.cap, foundation, x, .42, z, 1.67, .72, 1.67);
    place(geo.stone, statue, x, 1.27, z, .62, .89, .47);
    place(geo.stone, limestone, x, 2.29, z, .57, .65, .40);
    place(geo.gem, statue, x, 3.08, z, .34, .46, .33);
    for (const side of [-1, 1]) {
      place(geo.stone, statue, x + side * .56, 2.08, z, .26, .72, .25, 0, 0, side * .19);
      place(geo.gem, gold, x + side * .10, 3.10, z + .27, .069, .038, .05);
    }
  }

  const floating = [];
  const drift = [];
  const fonts = [
    { x: -7.65, z: 2.3, index: 0 }, { x: 7.65, z: 2.3, index: 1 },
    { x: -8.35, z: -4.6, index: 2 }, { x: 8.35, z: -4.6, index: 3 }
  ];
  for (const { x, z, index } of fonts) {
    const element = elements[index];
    place(geo.cap, foundation, x, .21, z, 1.46, .34, 1.46);
    place(geo.cap, bronze, x, .49, z, 1.28, .29, 1.28);
    place(geo.cap, element.pool, x, .65, z, .89, .17, .89);
    place(geo.gem, element.jewel, x, .97, z, .24, .51, .24, .19, index);
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5;
      place(geo.stone, element.rock, x + Math.sin(a) * .43, .70, z + Math.cos(a) * .43, .19, .25, .18, .17, a);
      drift.push({ x, z, a, r: .45, phase: i * 1.12 + index, color: element.accent });
    }
  }
  const terrain = material(0x263747);
  for (let i = 0; i < 44; i++) {
    const a = i * 2.39996;
    const [x, z] = polar(20 + i % 7, a);
    place(geo.stone, terrain, x, 1.3, z, 2.7, 2 + i % 5, 2.1, .17, a, -.23);
  }
  for (let i = 0; i < 28; i++) {
    const a = i * TAU / 28;
    const e = elements[Math.floor(i / 7)];
    const [x, z] = polar(15.1 + (i % 3) * .18, a);
    place(geo.stone, e.rock, x, -.14, z, .64, .51, .53, .22, a);
    if (i % 7 > 1) {
      const h = .52 + (i % 4) * .18;
      place(geo.gem, e.rock, x, h * .46, z, .34, h, .32, .17, a, .2);
      place(geo.gem, e.jewel, x + .20, h * .82, z, .16, .48, .19, -.14, a, -.25);
    }
    if (i % 7 === 2) {
      const rock = mesh(scene, geo.stone, e.rock, x, 2.2, z, .67, .41, .56);
      floating.push({ rock, phase: a });
    }
    for (let j = 0; j < 4; j++) {
      drift.push({ a: a + j * .035, r: 13.5 + j * .42, phase: i * 1.73 + j * .7, color: e.accent });
    }
  }

  for (const [geometry, materials] of batches) {
    for (const [mat, transforms] of materials) {
      const batch = new T.InstancedMesh(geometry, mat, transforms.length);
      own(batch);
      transforms.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
      batch.instanceMatrix.needsUpdate = true;
      scene.add(batch);
    }
  }
  const moteMat = flat(0xffffff, { transparent: true, opacity: .67, depthWrite: false });
  const motes = own(new T.InstancedMesh(geo.gem, moteMat, drift.length));
  const color = new T.Color();
  drift.forEach((entry, i) => motes.setColorAt(i, color.setHex(entry.color)));
  motes.frustumCulled = false;
  scene.add(motes);
  const flows = own(new T.InstancedMesh(geo.gem, flat(0xffffff, {
    transparent: true, opacity: .52, depthWrite: false
  }), 36));
  flows.instanceMatrix.setUsage(T.DynamicDrawUsage);
  flows.frustumCulled = false;
  for (let i = 0; i < 36; i++) flows.setColorAt(i, color.setHex(i < 18 ? 0xff9241 : 0x7ee4fd));
  scene.add(flows);

  const arc = own(new T.BufferGeometry());
  const vertices = new Float32Array(24);
  arc.setAttribute('position', new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage));
  const arcs = new T.Line(arc, flat(0xdcadff));
  arcs.frustumCulled = false;
  scene.add(arcs);

  return {
    animate(t, quality, reduced) {
      fire.emissiveIntensity = .62 + Math.sin(t * 1.9) * .19;
      water.emissiveIntensity = .46 + Math.sin(t * 1.15) * .16;
      for (const { rock, phase } of floating) {
        rock.position.y = 1.95 + Math.sin(t * .7 + phase) * .35;
        rock.rotation.y = t * .29 + phase;
      }
      const count = reduced ? 0 : Math.floor(drift.length * [0.32, .64, 1][quality]);
      motes.count = count;
      for (let i = 0; i < count; i++) {
        const p = drift[i], a = p.a + t * .042;
        transform.position.set((p.x ?? 0) + Math.sin(a) * p.r, .28 + ((t * .6 + p.phase) % 2.25), (p.z ?? 0) + Math.cos(a) * p.r);
        transform.rotation.set(t * .8, a, 0);
        const size = .027 + (i % 3) * .015;
        transform.scale.set(size, size * 2.6, size);
        transform.updateMatrix();
        motes.setMatrixAt(i, transform.matrix);
      }
      motes.instanceMatrix.needsUpdate = count > 0;
      flows.count = reduced ? 0 : quality === 0 ? 24 : 36;
      for (let i = 0; i < flows.count; i++) {
        const start = i < 18 ? 0 : Math.PI / 2;
        const a = start + Math.PI / 4 + ((i * .122 + t * .21) % 1.45);
        const r = 13.55 + (i % 5) * .44;
        transform.position.set(Math.cos(a) * r, -.381, -Math.sin(a) * r);
        transform.rotation.set(0, a, 0);
        transform.scale.set(.10, .014, .33 + (i % 3) * .19);
        transform.updateMatrix();
        flows.setMatrixAt(i, transform.matrix);
      }
      if (flows.count) flows.instanceMatrix.needsUpdate = true;
      arcs.visible = !reduced && quality > 0 && Math.sin(t * 2.1) > .68;
      if (arcs.visible) {
        for (let i = 0; i < 8; i++) {
          vertices[i * 3] = 13.15 + i * .43;
          vertices[i * 3 + 1] = 1 + Math.sin(i * 8.7 + t * 19) * .33;
          vertices[i * 3 + 2] = 0.43 - i * .7;
        }
        arc.attributes.position.needsUpdate = true;
      }
    }
  };
}
