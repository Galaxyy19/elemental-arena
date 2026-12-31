import { forgeRegalia } from './regalia.js';
import { detailWarrior } from './warrior-detail.js';
import { buildColossusForms } from './colossus-forms.js';
import { forgeArmor } from './armorer.js';
import { armorTexture } from './textures.js';
import { buildRiftEnemy } from './rift-enemies.js';

export const PALETTES = {
  fire: { metal: 0x433039, trim: 0xb36d4f, light: 0xff732c, cloth: 0x662823 },
  water: { metal: 0x527589, trim: 0xbad1dc, light: 0x75eeff, cloth: 0x245063 },
  earth: { metal: 0x515b4d, trim: 0x938765, light: 0x91eb64, cloth: 0x394b32 },
  lightning: { metal: 0x373042, trim: 0x9180ae, light: 0xca8aff, cloth: 0x423252 },
  // The Rift-touched (rift-enemies.js): dark corrupted armour; each keeps the energy colour
  // of its attack so a projectile always reads back to its source.
  caster: { metal: 0x4a3658, trim: 0xd8c6dc, light: 0xff77bc, cloth: 0x52265a },
  charger: { metal: 0x2f4a48, trim: 0xa9cbb9, light: 0x76ffc2, cloth: 0x1f403d },
  heavy: { metal: 0x6a5546, trim: 0xc4864f, light: 0xffa86c, cloth: 0x4a2a1c },
  guardian: { metal: 0x3d3550, trim: 0xe2b465, light: 0xffca70, cloth: 0x6a2440 },
  colossus: { metal: 0x2c2436, trim: 0xcd815c, light: 0xff7fb5, cloth: 0x59274c }
};

const STANCES = {
  fire: { build: [1, 1.10, .96], head: [.92, .91, .95], shoulder: .94 },
  water: { build: [.95, 1.16, .89], head: [.83, .96, .88], shoulder: .76 },
  earth: { build: [1.07, 1.02, 1.06], head: [1.09, .87, 1.03], shoulder: 1.11 },
  lightning: { build: [.94, 1.17, .86], head: [.82, .99, .86], shoulder: .80 },
  caster: { build: [.95, 1.13, .87], head: [1.02, 1.07, 1.09], shoulder: .79 },
  charger: { build: [.92, 1.13, .89], head: [.94, .92, .93], shoulder: .84 },
  heavy: { build: [1.06, 1, 1.06], head: [1.02, .95, 1], shoulder: 1.12 }
};

export function createArt(T) {
  const resources = new Set();
  const own = resource => (resources.add(resource), resource);
  // `lit` marks materials the lighting system upgrades: spell light, rim, reflections.
  // They are patched before the first frame; later ones are patched on creation.
  const lit = [];
  let onLit = null;
  const material = (color, { lit: role, ...options } = {}) => {
    const made = own(new T.MeshStandardMaterial({ color, roughness: 0.75, ...options }));
    if (role) {
      lit.push([made, role]);
      onLit?.(made, role);
    }
    return made;
  };
  const flat = (color, options = {}) => own(new T.MeshBasicMaterial({ color, ...options }));
  const cylinder = (top, bottom, height, sides = 8) => own(new T.CylinderGeometry(top, bottom, height, sides));
  const geo = {
    panel: own(new T.BoxGeometry(1, 1, 1)),
    plane: own(new T.PlaneGeometry(1, 1)),
    stone: own(new T.DodecahedronGeometry(1, 0)),
    facet: own(new T.IcosahedronGeometry(1, 0)),
    gem: own(new T.OctahedronGeometry(1, 0)),
    cap: cylinder(0.52, 0.64, 1, 8),
    limb: cylinder(0.63, 0.5, 1, 7),
    disc: cylinder(1, 1, 1, 72),
    ring: own(new T.TorusGeometry(1, 0.027, 4, 56)),
    halo: own(new T.RingGeometry(0.81, 1, 48)),
    wedge: own(new T.ConeGeometry(1, 1, 5))
  };
  // Bake contrast into spell facets once. Only unlit effects opt into these
  // colours. Character and scenery materials keep their own light response.
  for (const shape of [geo.gem, geo.wedge, geo.facet, geo.stone]) {
    const { position, normal } = shape.attributes;
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const face = .81 + normal.getY(i) * .39 - normal.getX(i) * .32;
      const light = Math.max(.23, face + position.getY(i) * .22);
      colors.set([light, light, light * 1.04], i * 3);
    }
    shape.setAttribute('color', new T.BufferAttribute(colors, 3));
  }
  const mesh = (parent, geometry, mat, x, y, z, sx = 1, sy = sx, sz = sx) => {
    const object = new T.Mesh(geometry, mat);
    object.position.set(x, y, z);
    object.scale.set(sx, sy, sz);
    parent.add(object);
    return object;
  };
  const shapes = {};
  function plate(key, points, depth) {
    if (shapes[key]) return shapes[key];
    const outline = new T.Shape();
    points.forEach(([x, y], i) => i ? outline.lineTo(x, y) : outline.moveTo(x, y));
    outline.closePath();
    return shapes[key] = own(new T.ExtrudeGeometry(outline, {
      depth, bevelEnabled: true, bevelThickness: 0.055, bevelSize: 0.048, bevelSegments: 1
    }));
  }
  const forged = forgeArmor(T, own);
  const visor = plate('visor', [[-.33,.12],[-.25,.19],[0,.09],[.25,.19],[.33,.12],[.21,-.14],[0,-.26],[-.21,-.14]], .09);
  const lame = plate('lame', [[-.39,.18],[-.21,.29],[.20,.27],[.39,.09],[.33,-.08],[.15,-.17],[-.15,-.14],[-.34,-.02]], .12);
  const shieldPlate = plate('shield', [[-.35,.67],[-.66,.31],[-.57,-.43],[0,-.91],[.57,-.43],[.66,.31],[.35,.67]], .095);
  const artisanMap = armorTexture(T, own);
  const paint = {};
  // Forged metal plate, polished trim, matte cloth and luminous accents. Earth and the
  // heavy brute wear stone, so they stay rough and barely reflect.
  for (const [key, p] of Object.entries(PALETTES)) {
    const stoneArmor = key === 'earth' || key === 'heavy';
    // The Colossus fills much of the screen in its reveals: it keeps spell light and rim
    // but skips environment reflections, which cost ~10% of a Medium boss frame.
    const giant = key === 'colossus';
    const rim = new T.Color(p.light).lerp(new T.Color(0xbcd4ff), .55).multiplyScalar(.42).getHex();
    paint[key] = {
      armor: material(p.metal, { map: artisanMap, metalness: stoneArmor ? .14 : .58, roughness: stoneArmor ? .8 : .42,
        lit: { rim, reflect: giant ? 0 : stoneArmor ? .3 : 1.3 } }),
      trim: material(p.trim, { map: artisanMap, metalness: giant ? .5 : .78, roughness: .3, lit: { rim, reflect: giant ? 0 : 1.7 } }),
      cloth: material(p.cloth, { map: artisanMap, roughness: .98, side: T.DoubleSide, lit: { rim } }),
      glow: material(p.light, { emissive: p.light, emissiveIntensity: 1.05, roughness: .35, lit: { spell: false } }),
      shield: flat(p.light, { transparent: true, opacity: .28, depthWrite: false, side: T.DoubleSide })
    };
    paint[key].glow.userData.glow = key;
  }
  const joint = material(0x191820, { map: artisanMap, metalness: .2, roughness: .6, lit: { rim: 0x2c3444, reflect: .3 } });
  // Shared by every Rift enemy: corrupted iron, basalt, and the violet core-shard crystal
  // (hotter in the deepest waves). Created up front so they are patched and compiled at load.
  const rift = {
    iron: material(0x3a3048, { map: artisanMap, metalness: .62, roughness: .38, lit: { rim: 0x3a2c52, reflect: 1.1 } }),
    stone: material(0x433c48, { map: artisanMap, metalness: .06, roughness: .86, lit: { rim: 0x2d2638, reflect: .2 } }),
    crystal: material(0xb85cff, { emissive: 0x9a3cff, emissiveIntensity: 1.15, roughness: .3, lit: { spell: false } }),
    hot: material(0xffa3f0, { emissive: 0xff7ae6, emissiveIntensity: 1.5, roughness: .3, lit: { spell: false } })
  };
  rift.crystal.userData.glow = 'rift';
  rift.hot.userData.glow = 'rift';
  const shadow = flat(0x060916, { transparent: true, opacity: .70, depthWrite: false, vertexColors: true });
  // A soft shadow cast away from the key light (renderer.js places it at (-9, 16, 10)).
  const castShadow = flat(0x0a0d1c, { transparent: true, opacity: .34, depthWrite: false, vertexColors: true });
  const KEY_YAW = Math.atan2(9, -10);
  // Soft shadow disc: a dark core that holds to about half the radius, then feathers out.
  // (A plain fan faded linearly from the centre, so only the part under the feet showed.)
  function softDisc(profile, segments = 24) {
    const positions = [0, 0, 0], colors = [1, 1, 1, profile[0][1]], indices = [];
    for (let ring = 1; ring < profile.length; ring++) {
      const [radius, alpha] = profile[ring];
      for (let i = 0; i < segments; i++) {
        const angle = i / segments * Math.PI * 2;
        positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
        colors.push(1, 1, 1, alpha);
        const current = 1 + (ring - 1) * segments + i, next = 1 + (ring - 1) * segments + (i + 1) % segments;
        if (ring === 1) indices.push(0, current, next);
        else {
          const inner = current - segments, innerNext = next - segments;
          indices.push(inner, current, next, inner, next, innerNext);
        }
      }
    }
    const geometry = own(new T.BufferGeometry());
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    return geometry;
  }
  const groundDisc = softDisc([[0, 1], [.42, .92], [.7, .55], [.88, .18], [1, 0]]);
  geo.softDisc = groundDisc;
  let regalia;
  function warrior(key) {
    const p = paint[key];
    const root = new T.Group(), body = new T.Group(), upper = new T.Group();
    const stance = STANCES[key];
    const shoulder = stance?.shoulder ?? 1;
    const typeScale = { colossus: 2.36, guardian: 1.37, heavy: 1.13, caster: .87, charger: .90 }[key] ?? 1;
    const broad = { earth: 1.21, heavy: 1.18, guardian: 1.29, colossus: 1.39, lightning: .89, charger: .88 }[key] ?? 1;
    root.scale.setScalar(typeScale);
    root.add(body);
    if (stance) body.scale.set(...stance.build);
    body.add(upper);
    upper.position.y = 1.02;
    ground(root, broad);
    mesh(upper, forged.cuirass, p.armor, 0, .44, 0, broad, 1.04, 1);
    mesh(upper, geo.gem, p.trim, 0, .54, .327, .22, .26, .072);
    mesh(upper, geo.gem, p.glow, 0, .54, .389, .104, .153, .040);
    mesh(upper, geo.cap, p.trim, 0, .12, 0, .67 * broad, .16, .52);
    mesh(upper, geo.cap, joint, 0, .993, 0, .32, .32, .33);
    mesh(upper, geo.cap, p.trim, 0, .873, 0, .48, .095, .45);
    const drape = key === 'fire' || key === 'colossus' ? forged.tornMantle
      : key === 'lightning' || key === 'charger' || key === 'water' ? forged.splitMantle : forged.mantle;
    const cape = mesh(upper, drape, p.cloth, 0, -.28, -.35, broad, key === 'earth' ? .91 : 1.12, 1);
    cape.rotation.x = -.13;
    mesh(cape, geo.gem, p.trim, 0, .33, -.097, .29, .35, .052);
    for (const side of [-1, 1]) {
      mesh(cape, geo.gem, p.trim, side * .31, .16, -.082, .058, .35, .021).rotation.z = side * .19;
      mesh(upper, geo.gem, p.trim, side * .30 * broad, .47, .271, .095, .30, .041).rotation.z = side * -.54;
      mesh(upper, geo.gem, p.armor, side * .36 * broad, -.12, .205, .18, .33, .069).rotation.z = side * .18;
      mesh(upper, geo.gem, p.trim, side * .44 * broad, -.112, .212, .077, .27, .050).rotation.z = side * .19;
    }
    const helm = new T.Group();
    helm.position.y = 1.245;
    if (stance) helm.scale.set(...stance.head);
    upper.add(helm);
    mesh(helm, forged.helmet, p.armor, 0, .02, 0, key === 'heavy' ? 1.11 : 1, key === 'caster' ? 1.2 : 1, 1);
    mesh(helm, visor, joint, 0, -.02, .207, .87, .88, .78);
    mesh(helm, visor, p.trim, 0, -.15, .234, .65, .42, .46);
    for (const side of [-1, 1]) {
      const eye = mesh(helm, geo.gem, p.glow, side * .113, .077, .329, .142, .025, .022);
      eye.rotation.z = side * .17;
      mesh(helm, geo.gem, p.trim, side * .224, -.062, .235, .061, .21, .071).rotation.z = -side * .36;
      mesh(helm, geo.gem, p.trim, side * .126, .156, .285, .143, .038, .047).rotation.z = side * .31;
    }
    mesh(helm, geo.gem, p.armor, 0, .03, .336, .042, .137, .048);
    if (key === 'fire' || key === 'guardian') {
      for (const side of [-1, 1]) {
        mesh(helm, geo.wedge, p.trim, side * .29, .32, -.03, .12, .46, .11).rotation.z = -side * .46;
        mesh(upper, geo.gem, p.glow, side * .32, .45, -.24, .064, .29, .056).rotation.z = side * .38;
      }
    } else if (key === 'water' || key === 'lightning' || key === 'caster') {
      for (const side of [-1, 0, 1]) {
        mesh(helm, geo.gem, side === 0 ? p.glow : p.trim,
          side * .18, .33, .02, .08, .22 + .09 * (side === 0), .10).rotation.z = -side * .3;
      }
    } else {
      mesh(helm, geo.gem, p.glow, 0, .28, .06, .19, .25, .16);
      mesh(helm, geo.cap, p.trim, 0, -.16, 0, .56, .19, .51);
    }
    if (key === 'guardian') {
      mesh(helm, geo.gem, p.glow, 0, .41, .06, .16, .29, .11);
      mesh(helm, geo.cap, p.trim, 0, .24, 0, .73, .13, .65);
    }
    const arms = [];
    const legs = [];
    for (const side of [-1, 1]) {
      const arm = new T.Group();
      upper.add(arm);
      arm.position.set(side * .56 * broad, .74, 0);
      mesh(arm, geo.limb, joint, 0, -.28, 0, .25, .56, .25);
      const pauldron = mesh(arm, forged.spaulder, p.armor, side * .094, .019, 0, broad * shoulder, 1, shoulder);
      pauldron.rotation.z = side * .24;
      if (key !== 'earth' && key !== 'heavy') {
        const shoulderBand = mesh(arm, lame, p.trim, side * .14, -.103, .325 * shoulder, .61 * broad * shoulder, .49, .57);
        shoulderBand.rotation.set(-.23, side * .17, side * .24);
        const shoulderRear = mesh(arm, lame, p.trim, side * .12, -.092, -.308 * shoulder, .61 * broad * shoulder, .44, .51);
        shoulderRear.rotation.set(.13, side * .21, -side * .24);
        shoulderRear.rotateY(Math.PI);
      }
      if (key === 'earth' || key === 'heavy' || key === 'guardian') {
        mesh(arm, geo.stone, p.armor, side * .23, .11, .01, .29, .23, .29).rotation.z = side * .36;
        mesh(arm, geo.gem, p.glow, side * .24, .30, -.07, .13, .27, .12).rotation.z = -side * .35;
      } else if (key === 'fire' || key === 'water') {
        const fin = key === 'fire' ? geo.wedge : geo.gem;
        mesh(arm, fin, p.glow, side * .20, .18, -.11, .090, .38, .11).rotation.z = -side * .60;
        mesh(arm, fin, p.trim, side * .33, .10, .06, .095, .32, .12).rotation.z = -side * .89;
      } else if (key === 'lightning' || key === 'charger') {
        mesh(arm, geo.gem, p.trim, side * .30, .09, -.10, .25, .095, .21).rotation.z = side * .22;
        mesh(arm, geo.gem, p.glow, side * .22, .13, -.25, .18, .038, .048).rotation.z = side * .37;
      }
      mesh(arm, geo.gem, p.glow, side * .19, .10, -.07, .11, .19, .11).rotation.z = -side * .36;
      mesh(arm, forged.gauntlet, p.armor, 0, -.48, 0, 1, 1, 1);
      mesh(arm, geo.cap, p.trim, 0, -.398, 0, .44, .085, .43);
      mesh(arm, geo.stone, joint, 0, -.697, .047, .155, .13, .163);
      mesh(arm, geo.gem, p.trim, 0, -.652, .157, .138, .076, .063);
      mesh(arm, geo.gem, p.glow, 0, -.48, -.22, .076, .14, .046);
      arms.push(arm);
      const leg = new T.Group();
      body.add(leg);
      leg.position.set(side * .258 * broad, 1, side * .061);
      mesh(leg, geo.limb, joint, 0, -.32, 0, .38, .63, .37);
      mesh(leg, forged.greave, p.armor, 0, -.55, 0, broad, 1, 1);
      mesh(leg, geo.gem, p.trim, 0, -.33, .21, .17, .18, .071);
      mesh(leg, geo.gem, p.trim, 0, -.57, -.206, .088, .26, .044);
      mesh(leg, forged.sabaton, p.armor, 0, -.832, .008, broad, 1, 1);
      for (const [y, z] of [[-.846, .278], [-.863, .334]]) {
        mesh(leg, geo.gem, p.trim, 0, y, z, .189 * broad, .027, .074);
      }
      legs.push(leg);
    }
    if (key === 'caster' || key === 'guardian' || key === 'heavy' || key === 'charger') {
      const hand = arms[1];
      const hilt = mesh(hand, geo.limb, p.trim, 0, -.42, .21, .14, key === 'caster' ? 1.74 : 1.13, .14);
      hilt.rotation.x = key === 'charger' ? .24 : 0;
      if (key === 'caster') {
        mesh(hand, geo.ring, p.trim, 0, .54, .21, .29, .37, .68);
        mesh(hand, geo.gem, p.glow, 0, .54, .21, .14, .24, .13);
      } else if (key === 'heavy') {
        mesh(hand, geo.stone, p.armor, 0, .26, .21, .42, .32, .28);
        mesh(hand, geo.gem, p.glow, 0, .28, .44, .27, .11, .084);
      } else {
        mesh(hand, geo.gem, p.trim, 0, .46, .30, .25, .57, .16);
        mesh(hand, geo.gem, p.glow, 0, .56, .39, .075, .33, .09);
        mesh(hand, geo.cap, p.trim, 0, .12, .23, .62, .09, .27);
      }
    }
    const shield = new T.Group();
    shield.position.set(0, 1.15, .61);
    body.add(shield);
    mesh(shield, key === 'earth' ? geo.stone : shieldPlate, p.shield, 0, 0, 0, 1.24, 1.29, .62);
    if (key === 'earth') {
      for (const side of [-1, 0, 1]) {
        mesh(shield, geo.stone, p.armor, side * .52, .04, .06, .36, .77 - Math.abs(side) * .11, .24);
        mesh(shield, geo.gem, p.glow, side * .52, .32, .23, .10, .19, .04);
      }
    }
    if (key === 'water') {
      for (const side of [-1, 1]) {
        mesh(shield, geo.gem, p.glow, side * .42, .25, .05, .13, .66, .16).rotation.z = -side * .36;
        mesh(shield, geo.gem, p.trim, side * .30, -.34, .09, .10, .40, .12).rotation.z = side * .50;
      }
    }
    mesh(shield, geo.ring, p.glow, 0, 0, .12, .64, .83, .8);
    mesh(shield, geo.gem, p.glow, 0, 0, .19, .16, .26, .045);
    shield.visible = false;
    detailWarrior({ mesh, geo }, key, { upper, helm, cape, arms, legs, shield }, p);
    let crown, forms, reactor;
    if (key === 'colossus') {
      regalia ??= forgeRegalia(T, own, material);
      mesh(helm, regalia.mask, regalia.alloy, 0, 0, 0);
      mesh(upper, regalia.breastplate, regalia.alloy, 0, 0, 0);
      // A recessed, rotating escapement frames the current form's heart.
      reactor = new T.Group();
      reactor.position.set(0, .51, .58);
      upper.add(reactor);
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        mesh(reactor, geo.gem, p.trim, Math.sin(angle) * .242, Math.cos(angle) * .242, 0,
          .041, i % 3 ? .058 : .096, .037).rotation.z = -angle + .26;
      }
      forms = buildColossusForms(T, { mesh, geo, material, flat }, { upper, helm, arms });
      crown = new T.Group();
      crown.position.set(0, .61, -.18);
      helm.add(crown);
      mesh(crown, geo.ring, p.glow, 0, 0, 0, .51, .32, .55).rotation.x = Math.PI / 2;
      // Satellite shards turn with the existing crown pivot.
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        mesh(crown, geo.gem, p.glow, Math.sin(a) * .51, 0, Math.cos(a) * .32,
          .026, i % 2 ? .043 : .082, .026);
      }
      mesh(crown, geo.gem, p.glow, 0, .22, 0, .11, .29, .11);
      mesh(upper, geo.ring, p.trim, 0, .51, .534, .265, .265, 1.64);
      mesh(upper, geo.gem, p.glow, 0, .51, .506, .138, .215, .075);
      for (const side of [-1, 1]) {
        const arm = arms[(side + 1) / 2];
        mesh(arm, regalia.mantle[(side + 1) / 2], regalia.alloy, 0, 0, .055);
        mesh(helm, geo.gem, p.glow, side * .139, .057, .54, .126, .044, .038).rotation.z = side * .28;
        mesh(arm, geo.gem, p.glow, side * .27, .244, .47, .165, .022, .024).rotation.z = -side * .21;
        const leg = legs[(side + 1) / 2];
        mesh(leg, geo.gem, p.trim, 0, -.52, .237, .113, .26, .045);
        for (const edge of [-1, 1]) {
          mesh(leg, geo.gem, p.trim, edge * .137, -.69, .207, .047, .21, .058).rotation.z = -edge * .38;
          mesh(leg, geo.gem, p.glow, edge * .086, -.852, .383, .098, .025, .034).rotation.z = edge * .28;
        }
        mesh(helm, geo.wedge, p.glow, side * .21, .39, .04, .08, .39, .095).rotation.z = -side * .23;
        mesh(arm, geo.stone, p.armor, side * .20, .10, -.07, .38, .27, .39).rotation.z = side * .58;
        mesh(arm, geo.gem, p.trim, side * .25, .23, .02, .20, .42, .24).rotation.z = -side * .67;
        mesh(arm, geo.gem, p.glow, side * .30, .46, .04, .13, .26, .13).rotation.z = -side * .58;
        mesh(arm, geo.cap, p.trim, 0, -.46, .01, .61, .22, .57);
        mesh(arm, geo.gem, p.glow, 0, -.78, .11, .146, .23, .13);
        mesh(upper, geo.gem, p.trim, side * .51, .07, .17, .20, .40, .14).rotation.z = side * .42;
      }
    }
    // Joints, crown, reactor and form pivots remain animated. Their mesh
    // attachments inherit those transforms. Only the cloth moves locally.
    root.traverse(part => {
      if (!part.isMesh || part === cape) return;
      part.updateMatrix();
      part.matrixAutoUpdate = false;
    });
    return { root, upper, body, arms, legs, helm, cape, shield, crown, forms, reactor };
  }

  // Waves enemies have their own rigs; they share this kit so they batch with the heroes.
  const ground = (root, broad) => {
    mesh(root, groundDisc, shadow, 0, .017, 0, .62 * broad, .5, 1).rotation.x = -Math.PI / 2;
    const castPivot = new T.Group();
    castPivot.position.y = .016;
    root.add(castPivot);
    mesh(castPivot, groundDisc, castShadow, 0, 0, .72, .55 * broad, 1.05, 1).rotation.x = -Math.PI / 2;
    root.userData.castPivot = castPivot;
  };
  const enemyKit = {
    T, mesh, geo, forged, paint, joint, rift, ground,
    plates: { visor, lame, shield: shieldPlate },
    robe: own(new T.CylinderGeometry(.27, .6, 1.28, 10, 1, true))
  };
  const enemy = type => buildRiftEnemy(enemyKit, type);

  // Rigs remain articulated Object3D trees. Draw their visible parts through
  // pooled instances so the number of actors does not multiply draw calls.
  // Room for a full field of Rift enemies (their crystals share one batch) plus defeats.
  const BATCH = 160;
  function rigBatch(scene) {
    const byGeometry = new Map();
    const batches = [];
    function submit(node, parent) {
      if (!node.visible) return;
      if (node.matrixAutoUpdate) node.updateMatrix();
      if (parent) node.matrixWorld.multiplyMatrices(parent, node.matrix);
      else node.matrixWorld.copy(node.matrix);
      if (node.isMesh) collect(node);
      for (let i = 0; i < node.children.length; i++) submit(node.children[i], node.matrixWorld);
    }
    function collect(mesh) {
      if (!byGeometry.has(mesh.geometry)) byGeometry.set(mesh.geometry, new Map());
      const byMaterial = byGeometry.get(mesh.geometry);
      let batch = byMaterial.get(mesh.material);
      if (!batch) {
        batch = own(new T.InstancedMesh(mesh.geometry, mesh.material, BATCH));
        batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
        // Write actor depth before the opaque arena so the floor and stands
        // behind the fighters can fail early depth. Preserve transparent order.
        if (!mesh.material.transparent) batch.renderOrder = -1;
        batch.frustumCulled = false;
        batch.count = 0;
        byMaterial.set(mesh.material, batch);
        batches.push(batch);
        scene.add(batch);
      }
      if (batch.count < BATCH) batch.setMatrixAt(batch.count++, mesh.matrixWorld);
    }
    return {
      begin() { for (const batch of batches) batch.count = 0; },
      add(root) {
        if (!root.visible) return;
        // Keep the cast shadow pointing away from the key light whichever way the actor faces.
        const pivot = root.userData.castPivot;
        if (pivot) pivot.rotation.y = KEY_YAW - root.rotation.y;
        submit(root, null);
      },
      end() {
        for (const batch of batches) {
          batch.visible = batch.count > 0;
          if (!batch.visible) continue;
          // Upload only the instances drawn this frame, not the whole pool.
          batch.instanceMatrix.clearUpdateRanges();
          batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
          batch.instanceMatrix.needsUpdate = true;
        }
      }
    };
  }

  return {
    own, material, flat, geo, mesh, warrior, enemy, rigBatch, lit,
    set onLit(callback) { onLit = callback; },
    dispose: () => resources.forEach(resource => resource.dispose())
  };
}
