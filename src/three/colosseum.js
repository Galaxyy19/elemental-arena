import { createCrowd } from './crowd.js';
import { bannerTexture, skyTexture, stoneTexture } from './textures.js';

const TAU = Math.PI * 2;
export const LANE_X = [-3.6, 0, 3.6];
export const PLAYER_Z = 5.5;
export const worldX = x => (x - 480) / 50;
export const worldZ = y => (y - 390) / 24 + PLAYER_Z;
const polar = (radius, angle) => [Math.sin(angle) * radius, Math.cos(angle) * radius];

function mountainRidge(T, own) {
  const positions = [], uv = [], indices = [];
  for (let i = 0; i <= 84; i++) {
    const angle = .72 + i * .058;
    const prominence = .8 + (1 - Math.cos(angle * 9.4)) * .74 + Math.sin(angle * 16.7) * .49;
    for (let row = 0; row < 7; row++) {
      const radius = 21.5 + row * 2.7 + Math.cos(i * .61 + row * 1.5) * .75;
      const [x, z] = polar(radius, angle + Math.sin(i + row * 3) * .015);
      const height = -.85 + Math.sin(row * Math.PI / 7) * (1.7 + prominence * (row * .37))
        + Math.cos(i * 1.4 + row) * .37;
      positions.push(x, height, z);
      uv.push(i * .09, row * .14);
      if (i && row < 6) {
        const near = (i - 1) * 7 + row, next = near + 7;
        indices.push(near, near + 1, next, next, near + 1, next + 1);
      }
    }
  }
  const geometry = own(new T.BufferGeometry());
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildColosseum(T, art, scene, onBackdropReady) {
  const { geo, own, material, flat, mesh } = art;
  const stoneMap = stoneTexture(T, own);
  // Weathered stone: spell light falls on the floor, bronze inlays and fonts. Environment
  // reflections stay on the characters: on the floor they cost ~7% of a Low frame
  // (software WebGL) for a barely visible sheen.
  const basalt = material(0x293746, { map: stoneMap, lit: { boost: 2, diffuse: true } });
  const foundation = material(0x414955, { map: stoneMap });
  const limestone = material(0x68707a, { map: stoneMap });
  const cutEdge = material(0x99928a, { map: stoneMap });
  const bronze = material(0xa37a4b, { metalness: .48, roughness: .52, lit: { boost: 1.6 } });
  const slate = material(0xffffff, { map: stoneMap, roughness: .78, lit: { boost: 2.4, diffuse: true } });
  const stone = [0x525963, 0x50575d, 0x626269, 0x66606a, 0x575761];
  const dark = material(0x172434);
  const gold = flat(0xceaa73);
  const lane = flat(0x72bbbf, { transparent: true, opacity: .56, depthWrite: false });
  const fire = material(0x9a3618, { emissive: 0xdf4010, emissiveIntensity: .65 });
  const water = material(0x0a435e, { emissive: 0x075071, emissiveIntensity: .57, metalness: .34, roughness: .3, lit: {} });
  const elements = [
    { pool: fire, jewel: flat(0xff8d39), rock: material(0x4c3232, { lit: {} }), accent: 0xff7930 },
    { pool: water, jewel: flat(0x6de4ff), rock: material(0x32708a, { metalness: .25, roughness: .4, lit: {} }), accent: 0x64d9ff },
    { pool: basalt, jewel: flat(0xaee26a), rock: material(0x374d3d, { lit: {} }), accent: 0xa8d970 },
    { pool: dark, jewel: flat(0xc593ff), rock: material(0x564670, { roughness: .5, lit: {} }), accent: 0xca8aff }
  ];
  const batches = new Map(), transform = new T.Object3D();
  const seats = [], torches = [];
  function place(geometry, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, tint = null) {
    if (!batches.has(geometry)) batches.set(geometry, new Map());
    const materials = batches.get(geometry);
    if (!materials.has(mat)) materials.set(mat, []);
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    materials.get(mat).push({ matrix: transform.matrix.clone(), tint });
  }
  // Painted lines need only the top face. Match the outline of the cast
  // bronze mouldings without their back faces or a second transparent layer.
  const inlay = own(new T.RingGeometry(.973, 1.027, 72));
  function ring(radius, mat, y) {
    place(mat === gold || mat === lane ? inlay : geo.ring, mat, 0, y, 0, radius, radius, .30, -Math.PI / 2);
  }

  const sky = mesh(scene, geo.plane, flat(0xffffff, {
    map: skyTexture(T, own, onBackdropReady), transparent: true, depthWrite: false, fog: false, toneMapped: false
  }), 0, 15.7, -55, 222, 89, 1);
  sky.renderOrder = -10;
  const skyTint = new T.Color(0xfff7f1);
  const nightTint = new T.Color(0x4a5f96);

  // Night sky: stars over the painted backdrop and a moon with a soft halo.
  const starPositions = [];
  for (let i = 0; i < 260; i++) {
    const r = Math.sin(i * 12.9898) * 43758.5453, u = r - Math.floor(r);
    const q = Math.sin(i * 78.233) * 12345.678, v = q - Math.floor(q);
    starPositions.push(-105 + u * 210, 12 + v * 24, -54.4);
  }
  const starGeometry = own(new T.BufferGeometry());
  starGeometry.setAttribute('position', new T.Float32BufferAttribute(starPositions, 3));
  const starMaterial = own(new T.PointsMaterial({
    color: 0xe8eeff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false
  }));
  const stars = new T.Points(starGeometry, starMaterial);
  stars.renderOrder = -9;
  stars.visible = false;
  scene.add(stars);
  const moonGlow = mesh(scene, geo.disc, flat(0x9fb6ff, { transparent: true, opacity: 0, depthWrite: false, fog: false, blending: T.AdditiveBlending }),
    -32, 15.8, -54.2, 7, .01, 7);
  moonGlow.rotation.x = Math.PI / 2;
  const moon = mesh(scene, geo.disc, flat(0xf4f1e6, { transparent: true, opacity: 0, depthWrite: false, fog: false }),
    -32, 15.8, -54.1, 2.2, .01, 2.2);
  moon.rotation.x = Math.PI / 2;
  moonGlow.renderOrder = moon.renderOrder = -9;

  place(geo.disc, dark, 0, -.86, 0, 22, .8, 22);
  place(geo.disc, foundation, 0, -.35, 0, 13.33, .62, 13.33);
  place(geo.disc, basalt, 0, -.075, 0, 12.94, .16, 12.94);
  ring(12.3, gold, .063);
  ring(11.85, bronze, .055);
  ring(6.7, bronze, .04);
  ring(2.8, bronze, .042);
  ring(2.59, lane, .05);

  // An engraved astrolabe divides the broad brass band into four sectors.
  // Reuse the existing gold gem batch. These stay below danger marks.
  for (let i = 0; i < 64; i++) {
    const angle = i * TAU / 64;
    const major = i % 8 === 0;
    const [x, z] = polar(major ? 6.29 : 6.41, angle);
    place(geo.gem, gold, x, .047, z, major ? .105 : .035, .009, major ? .32 : .115, 0, angle);
    if (i % 4 === 0) {
      for (const side of [-1, 1]) {
        const a = angle + side * .026;
        const [u, v] = polar(6.92, a);
        place(geo.gem, gold, u, .047, v, .031, .009, .205, 0, a + side * .69);
      }
    }
  }

  // Offset slate blocks keep the painted rings and lane marks legible.
  // Bake a cool occlusion gradient under the outer parapet. The warm stone
  // through the centre frames the combatants at no additional fragment cost.
  const floorShade = new T.Color(), penumbra = new T.Color(0x252a40);
  for (let row = -6; row <= 6; row++) {
    for (let col = -6; col <= 6; col++) {
      const x = col * 1.83 + (row % 2 ? .52 : 0), z = row * 1.83;
      const radius = Math.hypot(x, z);
      if (radius > 11.05) continue;
      const tint = Math.abs(row * 17 + col * 11 + row * col) % stone.length;
      const width = 1.77 - .027 * (tint % 3);
      floorShade.setHex(stone[tint]).multiplyScalar(1.14).lerp(penumbra, .69 * (radius / 11.05) ** 3);
      place(geo.panel, slate, x, .006, z, width, .045, 1.755, 0, tint * Math.PI / 2 + .008 * (tint - 2), 0, floorShade.getHex());
    }
  }
  for (let i = 0; i < 72; i++) {
    const a = i * TAU / 72;
    const [x, z] = polar(11.42, a);
    place(geo.panel, i % 4 ? bronze : gold, x, .052, z, .055, .027, i % 4 ? .38 : .73, 0, a);
    const [u, v] = polar(12.96, a);
    place(geo.stone, i % 3 ? foundation : limestone, u, .06, v, .67, .25, .37, 0, a);
  }
  // Thin lane inlays only need their upper face. Rotate in the plane first,
  // then lay it on the floor at the original top surface.
  function laneMark(x, y, z, width, length, angle = 0) {
    place(geo.plane, lane, x, y, z, width, length, 1, -Math.PI / 2, 0, angle);
  }
  for (const x of LANE_X) {
    for (const side of [-1, 1]) {
      for (let z = -6.9; z < 7.2; z += .83) {
        laneMark(x + side * 1.52, .0525, z, .034, .45);
      }
    }
    for (const z of [-4.8, 5.5]) {
      place(inlay, lane, x, .055, z, .82, .82, .38, -Math.PI / 2);
      for (const side of [-1, 1]) {
        laneMark(x + side * .17, .062, z - .06, .05, .44, side * .68);
      }
    }
  }
  // Inlaid compass rose and perimeter runes sit below combat indicators.
  for (let i = 0; i < 16; i++) {
    const angle = i * TAU / 16;
    const [x, z] = polar(i % 2 ? 1.04 : 1.34, angle);
    place(geo.gem, i % 2 ? bronze : gold, x, .053, z, i % 2 ? .11 : .20, .010, i % 2 ? .44 : .87, 0, angle);
    const [u, v] = polar(2.26, angle);
    place(geo.panel, bronze, u, .054, v, .053, .012, .24, 0, angle + (i % 2 ? .4 : -.4));
    const [px, pz] = polar(11.06, angle);
    place(geo.gem, gold, px, .052, pz, .14, .011, .31, 0, angle);
  }
  place(geo.gem, gold, 0, .054, 0, .38, .012, .38, 0, Math.PI / 4);

  const pillar = own(new T.CylinderGeometry(.48, .60, 4.58, 40));
  const pillarVertices = pillar.attributes.position;
  for (let i = 0; i < pillarVertices.count; i++) {
    const x = pillarVertices.getX(i), z = pillarVertices.getZ(i);
    const flute = .95 + .075 * Math.cos(10 * Math.atan2(x, z));
    pillarVertices.setX(i, x * flute);
    pillarVertices.setZ(i, z * flute);
  }
  pillar.computeVertexNormals();
  const canal = own(new T.RingGeometry(13.35, 15.55, 72, 1, 0, TAU / 4 + .008));
  for (let i = 0; i < 4; i++) {
    const e = elements[i];
    place(canal, e.pool, 0, -.405, 0, 1, 1, 1, -Math.PI / 2, 0, Math.PI * (i / 2 + .25));
  }
  ring(15.67, foundation, -.325);
  const banners = flat(0xffffff, { map: bannerTexture(T, own), side: T.DoubleSide });
  const hanging = new T.Shape();
  hanging.moveTo(0, 0); hanging.lineTo(.5, .095); hanging.lineTo(1, 0);
  hanging.lineTo(1, 1); hanging.lineTo(0, 1); hanging.closePath();
  const tapestry = own(new T.ShapeGeometry(hanging));
  tapestry.translate(-.5, -.5, 0);
  const statue = material(0x475d69);
  const wedge = new T.Shape();
  wedge.moveTo(-.39, -.46); wedge.lineTo(.39, -.46); wedge.lineTo(.52, .46); wedge.lineTo(-.52, .46); wedge.closePath();
  const voussoir = own(new T.ExtrudeGeometry(wedge, { depth: .82, bevelThickness: .05, bevelSize: .055, bevelSegments: 1 }));
  voussoir.translate(0, 0, -.41);

  for (let i = 0; i < 14; i++) {
    // An open foreground keeps the low behind-the-warrior camera free of pillars.
    const a = .15 + i * (TAU - .30) / 14;
    if (Math.cos(a) > .69) continue;
    const [x, z] = polar(16.36, a);
    const h = i % 3 ? 1 : 1.17;
    place(geo.panel, basalt, x, .00, z, 2.04, .64, 1.86, 0, a);
    place(geo.cap, cutEdge, x, .39, z, 1.37, .40, 1.37, 0, a);
    place(pillar, limestone, x, .47 + 2.29 * h, z, 1, h, 1, 0, a);
    for (const y of [.65, 4.92 * h]) {
      place(geo.cap, foundation, x, y, z, 1.1, .13, 1.1, 0, a);
    }
    for (const y of [.82, 4.63 * h]) {
      place(geo.cap, bronze, x, y, z, 1.1, .13, 1.1, 0, a);
    }
    const top = .73 + 4.58 * h;
    place(geo.panel, cutEdge, x, top, z, 1.5, .34, 1.45, 0, a);
    place(geo.panel, bronze, x, top - .20, z, 1.35, .08, 1.39, 0, a);
    place(geo.cap, bronze, x, top + .27, z, .87, .3, .87);
    place(geo.gem, elements[i % 4].jewel, x, top + .60, z, .22, .37, .22, 0, a);
    if (i % 2 || Math.cos(a) < -.94) {
      const [bx, bz] = polar(15.72, a);
      place(geo.panel, bronze, bx, 4.48, bz, 1.30, .093, .11, 0, a);
      place(tapestry, banners, bx, 3.33, bz, 1.05, 2.30, 1, 0, a);
    }
    const [lx, lz] = polar(15.70, a);
    place(geo.panel, cutEdge, lx, 1.25, lz, .73, .16, .54, 0, a);
    place(geo.cap, bronze, lx, 1.49, lz, .48, .25, .48, 0, a);
    place(geo.gem, fire, lx, 1.62, lz, .14, .26, .14, 0, a);
    torches.push({ x: lx, y: 1.72, z: lz });
    if (i % 2 === 0 && i < 12) {
      const [xx, zz] = polar(16.36, a + (TAU - .30) / 14);
      const mx = (xx + x) / 2, mz = (zz + z) / 2;
      const dx = xx - x, dz = zz - z;
      const yaw = -Math.atan2(dz, dx);
      // A keystone and two suspended pendants pick out each arch at dusk.
      place(geo.gem, gold, mx, 6.36, mz, .16, .37, .16, 0, yaw);
      for (const side of [-1, 1]) {
        const k = side * .22;
        place(geo.gem, gold, mx + dx * k, 6.08, mz + dz * k, .026, .5, .026, 0, yaw);
        place(geo.gem, gold, mx + dx * k, 5.6, mz + dz * k, .065, .16, .065, 0, yaw);
      }
      for (let j = 1; j < 16; j++) {
        const q = (j / 16 - .5) * Math.PI;
        const k = Math.sin(q) / 2;
        place(voussoir, j % 4 ? limestone : cutEdge, mx + dx * k, 4.84 + Math.cos(q) * 2.15,
          mz + dz * k, .73, j === 8 ? .91 : .74, .98, 0, yaw, -q * .78);
        place(geo.panel, bronze, (mx + dx * k) * .966, 4.63 + Math.cos(q) * 2.15,
          (mz + dz * k) * .966, .57, .073, .12, 0, yaw, -q * .78);
      }
      place(geo.gem, bronze, mx, 7.10, mz, .35, .67, .38);
    }
  }
  // Broken amphitheater tiers stay outside the canals and combat silhouette.
  for (let i = 0; i < 31; i++) {
    const a = 1.03 + i * .14;
    const [x, z] = polar(18.1, a);
    place(geo.panel, basalt, x, .55, z, 2.40, 2.49, 1.20, 0, a);
    place(geo.panel, limestone, x, 1.84, z, 2.51, .19, 1.32, 0, a);
    const [u, v] = polar(19.0, a);
    const broken = i % 7 === 6;
    if (!broken) {
      // Three spectators stand on each intact tier.
      for (const k of [-1, 0, 1]) {
        const [cx, cz] = polar(19.0, a + k * .042);
        seats.push({ x: cx, y: 3.11 + (i % 3) * .135, z: cz, a });
      }
      place(geo.panel, foundation, u, 2.28, v, 2.53, 1.36 + (i % 3) * .27, 1.12, 0, a);
      place(geo.panel, cutEdge, u, 3.03 + (i % 3) * .135, v, 2.58, .16, 1.23, 0, a);
    }
    if (i % 3 === 1) {
      const [wx, wz] = polar(17.41, a);
      place(geo.panel, dark, wx, 1.00, wz, .67, 1.17, .055, 0, a);
      place(geo.gem, gold, wx, 1.64, wz, .15, .16, .055, 0, a);
    }
    const [sx, sz] = polar(17.47, a);
    place(geo.panel, foundation, sx, .16, sz, 2.32, .20, .21, 0, a);
    if (!broken) place(geo.panel, basalt, u, 2.34, v, 2.55, .09, 1.15, 0, a);
  }
  for (const x of [-7.7, 7.7]) {
    const z = -10.1;
    place(geo.cap, foundation, x, .42, z, 1.67, .72, 1.67);
    place(geo.cap, cutEdge, x, .73, z, 1.46, .14, 1.46);
    place(geo.stone, statue, x, 1.27, z, .62, .89, .47);
    place(geo.stone, limestone, x, 2.29, z, .57, .65, .40);
    place(geo.gem, cutEdge, x, 2.37, z + .38, .32, .35, .10);
    place(geo.gem, statue, x, 3.08, z, .34, .46, .33);
    place(geo.limb, bronze, x * 1.10, 1.97, z + .22, .19, 3.18, .19);
    place(geo.gem, gold, x * 1.10, 3.67, z + .22, .19, .40, .15);
    for (const side of [-1, 1]) {
      place(geo.stone, statue, x + side * .56, 2.08, z, .26, .72, .25, 0, 0, side * .19);
      place(geo.gem, gold, x + side * .10, 3.10, z + .27, .069, .038, .05);
      place(geo.gem, cutEdge, x + side * .26, 1.50, z + .39, .091, .57, .095, 0, 0, side * .17);
    }
    place(geo.panel, bronze, x, .39, z + .66, .65, .21, .06);
    place(geo.gem, gold, x, .40, z + .708, .10, .087, .025);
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
    // A split crown around each elemental well. Offset the two lower shards
    // to expose the facets of the taller, inward-leaning central crystal.
    place(geo.gem, element.jewel, x, 1.07, z, .21, .59, .22, .12, index, Math.sign(x) * .14);
    for (const side of [-1, 1]) {
      place(geo.gem, element.jewel, x + side * .28, .94, z + .1, .102, .344, .13, .25, index, -side * .56);
      place(geo.gem, gold, x + side * .41, .78, z + .18, .081, .23, .104, .14, index, -side * .82);
    }
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5;
      place(geo.stone, element.rock, x + Math.sin(a) * .43, .70, z + Math.cos(a) * .43, .19, .25, .18, .17, a);
      drift.push({ x, z, a, r: .45, phase: i * 1.12 + index, color: element.accent });
    }
  }
  const terrain = material(0x384451, { map: stoneMap });
  mesh(scene, mountainRidge(T, own), terrain, 0, 0, 0);
  // Broken retaining walls sit between the close masonry and the painted hills.
  // The center of the far skyline stays open for enemy silhouettes.
  for (const first of [2.06, 3.77]) {
    for (let i = 0; i < 7; i++) {
      const angle = first + i * .079;
      const [x, z] = polar(25.7, angle);
      const h = 2.0 + (i % 4) * .53;
      place(geo.panel, terrain, x, h * .48, z, 2.03, h, 1.37, 0, angle);
      place(geo.panel, foundation, x, h, z, 1.74, .15, 1.42, 0, angle);
      if (i % 3 === 0) place(geo.stone, terrain, x, h + .25, z, .59, .38, .68, .19, angle, .22);
    }
  }
  for (let i = 0; i < 36; i++) {
    const a = i * 2.39996;
    const [x, z] = polar(19.7 + i % 6, a);
    const size = .46 + i % 7 * .18;
    place(geo.stone, terrain, x, .22, z, size * 1.44, size * .71, size * 1.10, .17, a, -.23);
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

  const color = new T.Color();
  for (const [geometry, materials] of batches) {
    for (const [mat, transforms] of materials) {
      const batch = new T.InstancedMesh(geometry, mat, transforms.length);
      own(batch);
      transforms.forEach(({ matrix, tint }, i) => {
        batch.setMatrixAt(i, matrix);
        if (tint !== null) batch.setColorAt(i, color.setHex(tint));
      });
      batch.instanceMatrix.needsUpdate = true;
      // The solid arena sits on three nested slabs. Submit them after the
      // opaque tiles, top to bottom, so depth rejects covered fragments.
      if (geometry === geo.disc) batch.renderOrder = mat === basalt ? 1 : mat === foundation ? 2 : 3;
      scene.add(batch);
    }
  }
  const moteMat = flat(0xffffff, { transparent: true, opacity: .67, depthWrite: false });
  const motes = own(new T.InstancedMesh(geo.gem, moteMat, drift.length + 16));
  motes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  motes.name = 'arena-motes';
  // Keep the shader variant stable even when starting with Reduced motion.
  motes.instanceColor = new T.InstancedBufferAttribute(new Float32Array(motes.count * 3), 3);
  motes.count = 0;
  motes.frustumCulled = false;
  scene.add(motes);
  const flows = own(new T.InstancedMesh(geo.gem, flat(0xffffff, {
    transparent: true, opacity: .52, depthWrite: false
  }), 36));
  flows.instanceMatrix.setUsage(T.DynamicDrawUsage);
  flows.frustumCulled = false;
  for (let i = 0; i < 36; i++) flows.setColorAt(i, color.setHex(i < 18 ? 0xff9241 : 0x7ee4fd));
  scene.add(flows);

  const crowd = createCrowd(T, art, scene, seats, torches);
  const arc = own(new T.BufferGeometry());
  const vertices = new Float32Array(24);
  arc.setAttribute('position', new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage));
  const arcs = new T.Line(arc, flat(0xdcadff));
  arcs.frustumCulled = false;
  scene.add(arcs);

  return {
    torches,
    get particles() { return motes.count + flows.count; },
    backdrop: sky.material.map.image,
    animate(t, quality, reduced, excitement = 0, night = 0) {
      crowd.animate(t, quality, reduced, excitement);
      // Special casts tint the haze above the distant rocks as well as the arena; night cools it.
      sky.material.color.copy(scene.background).multiplyScalar(3.8).lerp(skyTint, .76).lerp(nightTint, night * .85);
      const starsOut = Math.max(0, (night - .25) / .65);
      stars.visible = moon.visible = moonGlow.visible = starsOut > 0;
      starMaterial.opacity = starsOut * (reduced ? .85 : .7 + .15 * Math.sin(t * 1.7));
      moon.material.opacity = starsOut;
      moonGlow.material.opacity = starsOut * .22;
      fire.emissiveIntensity = .62 + Math.sin(t * 1.9) * .19 + excitement * .7 + night * .55;
      water.emissiveIntensity = .46 + Math.sin(t * 1.15) * .16;
      for (const { rock, phase } of floating) {
        rock.position.y = 1.95 + Math.sin(t * .7 + phase) * .35;
        rock.rotation.y = t * .29 + phase;
      }
      const count = reduced ? 0 : Math.floor(drift.length * [0.32, .64, 1][quality]);
      // Four brief glints follow the engraved circle. Static colour slots
      // follow each tier's drift prefix, so update them only on tier changes.
      const glints = reduced || !quality ? 0 : quality === 1 ? 8 : 16;
      if (motes.count !== count + glints) {
        for (let i = 0; i < count; i++) motes.setColorAt(i, color.setHex(drift[i].color));
        for (let i = 0; i < glints; i++) motes.setColorAt(count + i, color.setHex(elements[i % 4].accent));
        motes.instanceColor.needsUpdate = true;
      }
      motes.count = count + glints;
      for (let i = 0; i < count; i++) {
        const p = drift[i], a = p.a + t * .042;
        transform.position.set((p.x ?? 0) + Math.sin(a) * p.r, .28 + ((t * .6 + p.phase) % 2.25), (p.z ?? 0) + Math.cos(a) * p.r);
        transform.rotation.set(t * .8, a, 0);
        const life = (transform.position.y - .28) / 2.25;
        const size = (.027 + (i % 3) * .015) * Math.min(1, life * 6, (1 - life) * 4);
        transform.scale.set(size, size * 2.6, size);
        transform.updateMatrix();
        motes.setMatrixAt(i, transform.matrix);
      }
      for (let i = 0; i < glints; i++) {
        const band = i >> 2;
        const a = i % 4 * TAU / 4 + t * .26 - band * .046;
        transform.position.set(Math.sin(a) * 6.7, .057, Math.cos(a) * 6.7);
        transform.rotation.set(0, a, 0);
        transform.scale.set(.22 - band * .045, .012, .047 - band * .008);
        transform.updateMatrix();
        motes.setMatrixAt(count + i, transform.matrix);
      }
      if (motes.count) {
        motes.instanceMatrix.clearUpdateRanges();
        motes.instanceMatrix.addUpdateRange(0, motes.count * 16);
        motes.instanceMatrix.needsUpdate = true;
      }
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
