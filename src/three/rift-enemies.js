import { easeOut, RIFT_TIMING } from '../rift-motion.js';

// The Rift-touched: Waves enemies built from the shared armour kit so they stay in the
// rig batches, each with its own silhouette and motion.
//   Caster    hooded, masked and robed; glides; casts through a floating spell focus.
//   Charger   low, forward-leaning and swept back like a blade; forearm blades.
//   Heavy     boulder shoulders, sunken head, a stone maul dragged at its side.
//   Guardian  tall and ornate; gold winged pauldrons, a glaive and a halo of core shards.
// Every one carries a violet core shard in its chest. Deeper waves reveal more crystal
// growth (tiers 1-3); the parts are built once and only shown or hidden.
const clamp01 = value => Math.min(1, Math.max(0, value));

function skeleton(kit, type, scale, broad, hip = 1, waist = 1.02, head = 1.245) {
  const { T } = kit;
  const root = new T.Group(), body = new T.Group(), upper = new T.Group(), helm = new T.Group();
  root.scale.setScalar(scale);
  root.add(body);
  body.add(upper);
  upper.position.y = waist;
  upper.add(helm);
  helm.position.y = head;
  kit.ground(root, broad);
  const legs = [], arms = [];
  const tiers = [[], [], []];
  // Tier parts: mesh() then remember it so setRiftTier can show it from that tier on.
  const grow = (tier, ...args) => {
    const part = kit.mesh(...args);
    part.visible = false;
    tiers[tier - 1].push(part);
    return part;
  };
  const shield = new T.Group();
  shield.visible = false;
  return { type, root, body, upper, helm, arms, legs, shield, tiers, tier: 0, hip, grow, rift: {}, pose: {} };
}

function limb(kit, parent, x, y, z = 0) {
  const group = new kit.T.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function coreShard(kit, a, y, z, size = 1) {
  const { mesh, geo, rift } = kit;
  const p = kit.paint[a.type];
  a.core = mesh(a.upper, geo.gem, rift.crystal, 0, y, z, .11 * size, .17 * size, .07 * size);
  a.coreScale = a.core.scale.clone();
  // A fracture spreads out from the socket at half and quarter vitality.
  // Use the existing glow batch. Never mutate a material shared between actors.
  a.fractures = [];
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const seam = mesh(a.upper, geo.gem, p.glow, side * (.14 + j * .069) * size,
        y + side * (.033 + .053 * j) * size, z + (.075 - j * .018) * size,
        .014 * size, .074 * size, .017);
      seam.rotation.z = j === 1 ? -.35 : -1.2;
      seam.visible = false;
      a.fractures.push(seam);
    }
  }
  // Two gold/iron prongs frame the shard as its silhouette swells on a wind-up.
  for (const side of [-1, 1]) {
    mesh(a.upper, geo.gem, p.trim, side * .135 * size, y, z + .023,
      .031 * size, .133 * size, .042 * size).rotation.z = -.34 * side;
  }
  mesh(a.upper, geo.ring, p.trim, 0, y, z - .02, .17 * size, .23 * size, .5);
}

function caster(kit) {
  const { mesh, geo, forged, plates, rift, joint, T } = kit;
  const p = kit.paint.caster;
  const a = skeleton(kit, 'caster', .94, .9);
  const { body, upper, helm, grow } = a;
  // A flared robe and no legs: the Caster glides.
  mesh(body, kit.robe, p.cloth, 0, .64, 0, 1, 1, .86);
  mesh(body, forged.splitMantle, p.cloth, 0, .62, .17, .6, .74, .7).rotation.y = Math.PI;
  mesh(body, geo.ring, p.trim, 0, 1.03, 0, .36, .31, .7).rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) mesh(body, geo.panel, p.trim, side * .17, .58, .37, .035, 1.08, .02).rotation.set(-.24, 0, side * .1);
  for (const side of [-1, 0, 1]) mesh(body, geo.gem, p.glow, side * .19, 1.03, .3 - Math.abs(side) * .07, .04, .07, .03);
  for (const side of [-1, 1]) a.legs.push(limb(kit, body, side * .2, 1));
  mesh(upper, forged.cuirass, p.armor, 0, .44, 0, .78, .98, .82);
  coreShard(kit, a, .5, .29);
  mesh(upper, geo.cap, p.trim, 0, .92, 0, .5, .2, .46);
  for (const side of [-1, 1]) {
    mesh(upper, geo.wedge, p.trim, side * .24, 1.05, -.1, .09, .42, .07).rotation.z = -side * .38;
    const arm = limb(kit, upper, side * .42, .76);
    mesh(arm, forged.spaulder, p.armor, side * .06, .03, 0, .72, .8, .72).rotation.z = side * .3;
    mesh(arm, geo.gem, p.trim, side * .17, .2, 0, .05, .2, .05).rotation.z = -side * .4;
    mesh(arm, geo.cap, p.cloth, 0, -.36, 0, .3, .64, .3);
    mesh(arm, geo.cap, p.trim, 0, -.62, 0, .25, .07, .25);
    mesh(arm, geo.gem, p.armor, 0, -.76, .03, .1, .16, .09);
    mesh(arm, geo.gem, p.glow, 0, -.84, .07, .03, .06, .03);
    grow(1, arm, geo.gem, rift.crystal, side * .17, .26, -.06, .06, .19, .06).rotation.z = -side * .5;
    grow(1, arm, geo.gem, rift.crystal, side * .05, .27, -.12, .045, .13, .045).rotation.z = -side * .2;
    a.arms.push(arm);
  }
  // Pointed hood over a bone mask with slit eyes and a third, corrupted eye.
  // Split veil and swept pink quills frame the floating mask.
  for (const side of [-1, 1]) {
    mesh(helm, geo.gem, p.trim, side * .225, -.21, .16, .062, .32, .09).rotation.z = side * .28;
    mesh(helm, geo.gem, p.glow, side * .303, .27, -.10, .048, .383, .07).rotation.z = -side * .71;
    for (let j = 0; j < 3; j++) {
      mesh(upper, geo.gem, p.trim, side * (.32 + j * .108), .83 - j * .097, .183,
        .056, .245, .06).rotation.z = -side * 1.13;
    }
  }
  mesh(helm, geo.stone, joint, 0, -.02, 0, .25, .27, .25);
  mesh(helm, geo.wedge, p.cloth, 0, .17, -.05, .37, .8, .4).rotation.x = -.22;
  mesh(helm, geo.cap, p.trim, 0, -.17, -.02, .64, .1, .62);
  mesh(helm, plates.visor, p.trim, 0, -.03, .19, .78, 1.05, .7);
  for (const side of [-1, 1]) {
    mesh(helm, geo.gem, p.glow, side * .102, .015, .351, .105, .039, .04).rotation.z = side * .25;
    grow(2, helm, geo.wedge, p.trim, side * .23, .05, .12, .055, .34, .055).rotation.z = -side * .95;
  }
  mesh(helm, geo.gem, rift.crystal, 0, .12, .265, .035, .065, .025);
  a.runes = limb(kit, helm, 0, .1, -.22);
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    mesh(a.runes, geo.gem, rift.crystal, Math.sin(angle) * .44, Math.cos(angle) * .44, 0, .04, .09, .03).rotation.z = -angle;
  }
  grow(3, helm, geo.ring, rift.hot, 0, .12, -.3, .5, .5, .7);
  a.cape = mesh(upper, forged.mantle, p.cloth, 0, -.3, -.3, .8, 1.15, 1);
  // The spell focus floats before the chest and rises with the cast.
  // The spell focus floats at the Caster's side and rises overhead with the cast.
  a.focus = limb(kit, body, .66, 1.3, .32);
  a.focusSpin = limb(kit, a.focus, 0, 0);
  mesh(a.focusSpin, geo.gem, p.glow, 0, 0, 0, .16, .25, .16);
  mesh(a.focusSpin, geo.ring, p.trim, 0, 0, 0, .32, .32, .9);
  mesh(a.focusSpin, geo.ring, p.trim, 0, 0, 0, .27, .27, .9).rotation.y = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    mesh(a.focusSpin, geo.gem, rift.crystal, Math.sin(angle) * .33, 0, Math.cos(angle) * .33, .03, .07, .03);
    grow(3, a.focusSpin, geo.gem, rift.hot, Math.sin(angle + 1) * .46, .1, Math.cos(angle + 1) * .46, .03, .08, .03);
  }
  for (const [x, z] of [[-.42, .2], [.4, .24], [0, .5]]) grow(1, body, geo.gem, rift.crystal, x, .14, z, .06, .16, .06);
  for (let i = 0; i < 3; i++) grow(2, upper, geo.gem, rift.crystal, 0, .42 + i * .16, -.31, .05, .16, .05).rotation.x = -.5;
  a.focusBase = a.focus.position.clone();
  return a;
}

function charger(kit) {
  const { mesh, geo, forged, plates, rift, joint } = kit;
  const p = kit.paint.charger;
  const a = skeleton(kit, 'charger', .96, .9, .9, .94, 1.16);
  const { body, upper, helm, grow } = a;
  // Crouched legs: thigh forward, shin back, so it always looks ready to spring.
  for (const side of [-1, 1]) {
    const leg = limb(kit, body, side * .29, .9);
    leg.rotation.z = side * .12;
    mesh(leg, geo.limb, joint, 0, -.2, .1, .34, .48, .34).rotation.x = -.45;
    mesh(leg, geo.gem, p.trim, 0, -.4, .25, .09, .15, .07);
    mesh(leg, forged.greave, p.armor, 0, -.6, .1, .85, .74, .9).rotation.x = .3;
    mesh(leg, forged.sabaton, p.armor, 0, -.84, .12, .85, .9, 1.12);
    mesh(leg, geo.gem, p.trim, 0, -.87, .42, .07, .04, .12);
    a.legs.push(leg);
  }
  mesh(upper, forged.cuirass, p.armor, 0, .42, 0, .86, .92, .95);
  mesh(upper, geo.cap, joint, 0, .05, 0, .5, .3, .42);
  coreShard(kit, a, .5, .3, .9);
  // A ridge of spines down the back, rising highest behind the head.
  for (let i = 0; i < 4; i++) {
    mesh(upper, geo.wedge, p.trim, 0, .86 - i * .2, -.24 - i * .03, .08 - i * .01, .5 - i * .09, .14).rotation.x = -.45 - i * .15;
    grow(3, upper, geo.gem, rift.hot, 0, .84 - i * .2, -.32 - i * .03, .03, .18, .03).rotation.x = -.45 - i * .15;
  }
  for (const [y, z] of [[.58, -.33], [.34, -.34]]) grow(1, upper, geo.gem, rift.crystal, .12, y, z, .06, .17, .05).rotation.set(-.6, 0, -.3);
  for (const side of [-1, 1]) {
    const arm = limb(kit, upper, side * .48, .72, .02);
    mesh(arm, geo.limb, joint, 0, -.26, 0, .22, .5, .22);
    mesh(arm, forged.spaulder, p.armor, side * .08, .02, 0, .78, .8, .8).rotation.z = side * .35;
    mesh(arm, geo.wedge, p.trim, side * .22, .28, -.02, .08, .5, .08).rotation.z = -side * .55;
    mesh(arm, forged.gauntlet, p.armor, 0, -.47, 0, .9, .95, .9);
    // A pair of backswept fins stretch the silhouette along the lunge.
    for (let j = 0; j < 2; j++) {
      const fin = mesh(arm, geo.gem, j ? p.trim : p.glow, side * (.32 + j * .095),
        .28 - j * .16, -.18, .063, .507 - j * .11, .104);
      fin.rotation.set(-.66, 0, -side * .8);
    }
    mesh(arm, geo.gem, p.glow, side * .02, -.515, .2, .065, .2, .035).rotation.z = -side * .28;
    // Long forearm blades swept down and out, edged in the charger's acid green.
    mesh(arm, geo.gem, p.trim, side * .2, -.86, .12, .06, .62, .13).rotation.set(.35, 0, side * .45);
    mesh(arm, geo.gem, p.glow, side * .22, -.86, .17, .016, .54, .03).rotation.set(.35, 0, side * .45);
    grow(1, arm, geo.gem, rift.crystal, side * .16, .25, -.08, .05, .16, .05).rotation.z = -side * .5;
    grow(2, arm, geo.wedge, p.trim, side * .1, -.3, -.16, .05, .34, .05).rotation.x = 1.9;
    a.arms.push(arm);
  }
  // A low helm with slanted eyes, a crest, and horns sweeping up and out.
  mesh(helm, forged.helmet, p.armor, 0, 0, .02, .92, .8, 1.12);
  mesh(helm, plates.visor, p.trim, 0, -.12, .22, .72, .55, .55);
  mesh(helm, geo.gem, p.trim, 0, .3, -.05, .035, .22, .34);
  for (const side of [-1, 1]) {
    mesh(helm, geo.gem, p.glow, side * .113, .03, .407, .126, .044, .041).rotation.z = side * .32;
    mesh(helm, geo.gem, p.trim, side * .135, .113, .362, .162, .046, .057).rotation.z = side * .4;
    mesh(helm, geo.gem, p.trim, side * .163, -.098, .322, .038, .15, .039).rotation.z = -side * .41;
    mesh(helm, geo.wedge, p.trim, side * .24, .24, -.08, .075, .62, .075).rotation.set(-.45, 0, -side * .62);
    grow(2, helm, geo.gem, rift.crystal, side * .16, .2, -.05, .04, .1, .04).rotation.z = -side * .4;
  }
  a.cape = mesh(upper, forged.splitMantle, p.cloth, 0, .12, -.36, .78, .95, 1);
  return a;
}

function heavy(kit) {
  const { mesh, geo, forged, plates, rift, joint } = kit;
  const p = kit.paint.heavy;
  const a = skeleton(kit, 'heavy', 1.18, 1.32, .82, .86, .98);
  const { body, upper, helm, grow } = a;
  for (const side of [-1, 1]) {
    const leg = limb(kit, body, side * .34, .82);
    mesh(leg, geo.limb, joint, 0, -.22, 0, .46, .46, .46);
    mesh(leg, forged.greave, p.armor, 0, -.48, 0, 1.4, .78, 1.35);
    mesh(leg, geo.stone, rift.stone, 0, -.3, .2, .17, .14, .12);
    mesh(leg, forged.sabaton, p.armor, 0, -.72, .04, 1.35, .95, 1.2);
    a.legs.push(leg);
  }
  mesh(body, forged.mantle, p.cloth, 0, .52, .3, .62, .5, .8).rotation.y = Math.PI;
  mesh(upper, forged.cuirass, p.armor, 0, .4, 0, 1.38, 1, 1.25);
  mesh(upper, geo.cap, p.trim, 0, .06, 0, .92, .14, .72);
  mesh(upper, geo.stone, rift.stone, 0, .62, .2, .36, .22, .16);
  coreShard(kit, a, .4, .37);
  mesh(upper, geo.panel, rift.stone, 0, .55, -.34, .78, .7, .16).rotation.x = .12;
  for (const [x, y] of [[-.22, .8], [0, .95], [.22, .8]]) grow(2, upper, geo.gem, rift.crystal, x, y, -.42, .09, .32, .09).rotation.x = -.35;
  for (const side of [-1, 1]) grow(3, upper, geo.gem, rift.hot, side * .2, .4, .36, .015, .2, .015).rotation.z = side * .7;
  for (const side of [-1, 1]) {
    const arm = limb(kit, upper, side * .72, .66);
    mesh(arm, geo.stone, p.armor, side * .1, .1, 0, .5, .42, .5);
    // Hammered copper straps sandwich a furnace slit in each stone shoulder.
    for (let j = 0; j < 3; j++) {
      mesh(arm, geo.gem, j === 1 ? p.glow : p.trim, side * .12,
        .14 + (j - 1) * .112, .455, .39, j === 1 ? .042 : .087, .079).rotation.z = -side * .27;
    }
    mesh(arm, geo.gem, p.trim, side * .09, -.61, .316, .184, .29, .074);
    mesh(arm, geo.gem, p.glow, side * .09, -.61, .38, .078, .13, .031);
    mesh(arm, geo.stone, rift.stone, side * .22, .2, -.05, .3, .26, .32);
    mesh(arm, geo.cap, p.trim, 0, -.12, 0, .55, .09, .52);
    mesh(arm, geo.limb, joint, 0, -.3, 0, .42, .6, .42);
    mesh(arm, forged.gauntlet, p.armor, 0, -.62, 0, 1.55, 1.2, 1.5);
    mesh(arm, geo.stone, joint, 0, -.86, .05, .22, .2, .22);
    grow(1, arm, geo.gem, rift.crystal, side * .18, .42, 0, .08, .24, .08).rotation.z = -side * .35;
    grow(1, arm, geo.gem, rift.crystal, side * .02, .38, -.1, .06, .18, .06).rotation.z = -side * .1;
    a.arms.push(arm);
  }
  // The maul hangs from the right fist with its head near the ground.
  const hand = a.arms[1];
  mesh(hand, geo.limb, p.trim, 0, -1.0, .18, .13, .68, .13);
  mesh(hand, geo.stone, rift.stone, 0, -1.36, .18, .56, .44, .5);
  mesh(hand, geo.cap, p.trim, 0, -1.36, .18, .62, .12, .58);
  mesh(hand, geo.gem, p.glow, 0, -1.34, .64, .16, .2, .08);
  mesh(hand, geo.gem, rift.crystal, .3, -1.2, .2, .07, .2, .07).rotation.z = -.6;
  grow(3, hand, geo.gem, rift.hot, 0, -1.12, .2, .06, .2, .06);
  // A small horned helm sunk between the shoulders.
  mesh(helm, forged.helmet, rift.iron, 0, 0, .04, 1, .82, .98);
  mesh(helm, plates.visor, p.trim, 0, -.04, .2, .86, .9, .7);
  mesh(helm, geo.panel, p.trim, 0, .13, .26, .5, .08, .1);
  for (const side of [-1, 1]) mesh(helm, geo.gem, p.glow, side * .115, .023, .392, .122, .046, .037).rotation.z = side * .25;
  for (const side of [-1, 1]) {
    mesh(helm, geo.wedge, rift.stone, side * .28, .12, .05, .1, .42, .1).rotation.set(.5, 0, -side * 1);
    grow(2, helm, geo.gem, rift.crystal, side * .36, .3, .12, .05, .14, .05).rotation.z = -side * .7;
  }
  for (let i = 0; i < 3; i++) grow(3, helm, geo.gem, rift.hot, (i - 1) * .16, .32 + (i === 1) * .06, -.02, .035, .12, .035);
  a.cape = mesh(upper, geo.panel, rift.stone, 0, .2, -.32, .7, .3, .1);
  return a;
}

function guardian(kit) {
  const { mesh, geo, forged, plates, rift, joint, T } = kit;
  const p = kit.paint.guardian;
  const a = skeleton(kit, 'guardian', 1.42, 1.25, 1, 1.02, 1.27);
  const { body, upper, helm, grow } = a;
  for (const side of [-1, 1]) {
    const leg = limb(kit, body, side * .27, 1, side * .06);
    mesh(leg, geo.limb, joint, 0, -.32, 0, .4, .63, .38);
    mesh(leg, forged.greave, p.armor, 0, -.55, 0, 1.15, 1, 1.1);
    mesh(leg, geo.cap, p.trim, 0, -.3, 0, .48, .07, .44);
    mesh(leg, geo.gem, p.trim, 0, -.33, .23, .16, .18, .07);
    mesh(leg, forged.sabaton, p.armor, 0, -.83, .01, 1.15, 1, 1.05);
    a.legs.push(leg);
  }
  for (const [x, z, turn] of [[-.24, .25, -.25], [.24, .25, .25], [0, -.28, Math.PI]]) {
    mesh(body, plates.lame, p.trim, x, .98, z, .55, .62, .5).rotation.set(.18, turn, 0);
  }
  mesh(upper, forged.cuirass, p.armor, 0, .44, 0, 1.25, 1.1, 1.12);
  mesh(upper, geo.cap, p.trim, 0, .14, 0, .82, .12, .6);
  mesh(upper, geo.cap, p.trim, 0, .9, 0, .6, .1, .5);
  coreShard(kit, a, .52, .37, 1.5);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + i * Math.PI / 2;
    mesh(upper, geo.gem, p.trim, Math.sin(angle) * .3, .52 + Math.cos(angle) * .36, .33, .035, .12, .03).rotation.z = -angle;
  }
  for (const side of [-1, 1]) {
    const arm = limb(kit, upper, side * .66, .78);
    mesh(arm, geo.limb, joint, 0, -.28, 0, .27, .56, .27);
    mesh(arm, forged.spaulder, p.armor, side * .1, .04, 0, 1.15, 1.05, 1.1).rotation.z = side * .22;
    // Gold wing feathers rise off each pauldron.
    for (let i = 0; i < 3; i++) {
      mesh(arm, geo.gem, p.trim, side * (.22 + i * .07), .26 + i * .1, -.05 - i * .03, .06, .36 - i * .05, .05).rotation.z = -side * (.6 + i * .25);
    }
    mesh(arm, forged.gauntlet, p.armor, 0, -.48, 0, 1.15, 1.05, 1.15);
    mesh(arm, geo.cap, p.trim, 0, -.4, 0, .5, .09, .48);
    grow(1, arm, geo.gem, rift.crystal, side * .12, .3, .1, .06, .2, .06).rotation.z = -side * .3;
    a.arms.push(arm);
  }
  // A glaive taller than the Guardian, held upright.
  const hand = a.arms[1];
  mesh(hand, geo.limb, p.trim, 0, -.35, .25, .1, 2.3, .1);
  mesh(hand, geo.gem, p.trim, 0, 1.05, .25, .12, .55, .05);
  mesh(hand, geo.gem, p.glow, 0, 1.05, .29, .035, .45, .02);
  mesh(hand, geo.gem, p.trim, 0, .76, .25, .22, .06, .06);
  mesh(hand, geo.gem, p.trim, 0, -1.5, .25, .07, .12, .07);
  mesh(helm, forged.helmet, p.armor, 0, .02, 0, 1.05, 1.08, 1.02);
  mesh(helm, plates.visor, p.trim, 0, -.04, .21, .92, 1, .8);
  mesh(helm, geo.gem, p.glow, 0, .04, .375, .24, .036, .03);
  mesh(helm, geo.gem, p.glow, 0, -.06, .375, .025, .1, .03);
  mesh(helm, geo.gem, p.glow, 0, .42, .02, .08, .3, .07);
  for (const side of [-1, 1]) {
    mesh(helm, geo.wedge, p.trim, side * .14, .32, -.02, .07, .34, .07).rotation.z = -side * .3;
    grow(2, helm, geo.wedge, p.trim, side * .3, .38, -.04, .08, .52, .08).rotation.z = -side * .55;
  }
  // A halo of core shards behind the head.
  a.halo = limb(kit, helm, 0, .2, -.36);
  mesh(a.halo, geo.halo, p.trim, 0, 0, 0, .74, .74, 1);
  mesh(a.halo, geo.ring, p.glow, 0, 0, .02, .58, .58, 1.4);
  grow(2, a.halo, geo.ring, rift.hot, 0, 0, -.02, .9, .9, .8);
  // Four long compass points remain aligned with the stationary outer halo.
  for (let i = 0; i < 8; i++) {
    const a0 = i * Math.PI / 4;
    mesh(a.halo, geo.gem, p.trim, Math.sin(a0) * .79, Math.cos(a0) * .79, 0,
      .063, i % 2 ? .17 : .34, .061).rotation.z = -a0;
  }
  a.shards = limb(kit, a.halo, 0, 0);
  for (let i = 0; i < 9; i++) {
    const angle = i * Math.PI * 2 / (i < 6 ? 6 : 3) + (i < 6 ? 0 : .5);
    const radius = i < 6 ? .82 : .98;
    const args = [a.shards, geo.gem, rift.crystal, Math.sin(angle) * radius, Math.cos(angle) * radius, 0, .05, .14, .04];
    (i < 6 ? mesh(...args) : grow(1, ...args)).rotation.z = -angle;
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      grow(3, upper, geo.gem, rift.hot, side * (.3 + i * .2), .72 + i * .12, -.42, .07, .5 - i * .08, .05).rotation.z = -side * (.5 + i * .25);
    }
  }
  a.cape = mesh(upper, forged.tornMantle, p.cloth, 0, -.3, -.38, 1.25, 1.25, 1);
  mesh(a.cape, geo.gem, p.trim, 0, .34, -.1, .3, .36, .06);
  return a;
}

const BUILDERS = { caster, charger, heavy, guardian };
export const RIFT_TYPES = Object.keys(BUILDERS);

export function buildRiftEnemy(kit, type) {
  const actor = BUILDERS[type](kit);
  // Rigid armor inherits its animated parent's world transform. Only the cape
  // and core meshes animate locally. Keep every joint and shadow pivot live.
  actor.root.traverse(part => {
    if (!part.isMesh || part === actor.cape || part === actor.core) return;
    part.updateMatrix();
    part.matrixAutoUpdate = false;
  });
  return actor;
}

export function setRiftTier(actor, tier) {
  if (actor.tier === tier) return;
  actor.tier = tier;
  actor.tiers.forEach((parts, index) => {
    for (const part of parts) part.visible = tier > index;
  });
}

// Pose from the shared timeline (rift-motion.js). `fall` is defeat progress, 0..1.
export function poseRift(a, s, fall = 0) {
  const { type, root, body, upper, helm, arms, legs } = a;
  const t = s.phase, w = s.wind, k = s.strike, h = s.hit;
  const lean = RIFT_TIMING[type].lean;
  const damage = s.damage ?? 0;
  if (a.damage !== damage) {
    a.damage = damage;
    for (let i = 0; i < a.fractures.length; i++) a.fractures[i].visible = i < damage * 3;
  }
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  upper.rotation.set(lean, 0, 0);
  helm.rotation.set(0, 0, 0);
  for (const limbGroup of arms) limbGroup.rotation.set(0, 0, 0);
  for (const limbGroup of legs) limbGroup.rotation.set(0, 0, 0);
  root.rotation.y = 0;
  const side = arms[0], main = arms[1];
  if (type === 'caster') {
    const e = easeOut(s.spawn);
    root.position.y -= 2.6 * (1 - e);
    root.rotation.y = (1 - e) * Math.PI * 1.5;
    body.position.y = (.14 + Math.sin(t * 1.7) * .05) * e;
    body.rotation.z = Math.sin(t * 1.1) * .03;
    body.rotation.x = -w * .12 + k * .16 - h * .3;
    const sway = Math.sin(t * 1.3);
    side.rotation.set(-w * 2 - k * 1.35 - sway * .05, 0, -.12 - w * .35 + sway * .04);
    main.rotation.set(-w * 2.2 - k * 1.35 + sway * .05, 0, .12 + w * .35 - sway * .04);
    // Side, then overhead through the wind-up, then flung forward on release.
    const lift = w * w * (3 - 2 * w);
    a.focus.position.set(a.focusBase.x * (1 - lift) * (1 - k), a.focusBase.y + lift * 1.3 + Math.sin(t * 2.1) * .05 - fall * 1.2,
      a.focusBase.z + k * .7);
    a.focus.scale.setScalar((1 + w * .55 + k * .3) * (1 - fall * .9));
    a.focusSpin.rotation.set(0, t * 1.6 + w * w * 7, t * .7);
    a.runes.rotation.z = t * .9 + w * 3;
    helm.rotation.x = -w * .15 + h * .2;
    a.cape.rotation.x = -.1 - Math.sin(t * 2) * .06;
    if (fall) {
      root.position.y -= fall * fall * 1.9;
      body.rotation.y = fall * 2.6;
    }
  } else if (type === 'charger') {
    // Spawn: leaps in from the back of the arena and lands in a crouch.
    const leap = clamp01(s.spawn);
    root.position.z -= (1 - easeOut(leap)) * 3.2;
    root.position.y += Math.sin(leap * Math.PI) * 1.1;
    const step = Math.sin(t * 5.2);
    body.position.y = -.06 + Math.abs(step) * .05 - w * .2 + k * .05;
    body.rotation.z = Math.sin(t * 2.6) * .05;
    upper.rotation.x = lean + step * .03 + w * .25 - k * .12 - h * .35;
    helm.rotation.x = -lean * .6 - w * .1;
    legs[0].rotation.x = -.15 - w * .3 + step * .06;
    legs[1].rotation.x = .2 + w * .15 - step * .06;
    side.rotation.set(-.35 + w * 1.3 - k * 1.2 + Math.sin(t * 5.2 + 1) * .05, 0, -.35 - w * .4 + k * .2);
    main.rotation.set(-.4 + w * 1.3 - k * 1.3, 0, .35 + w * .4 - k * .2);
    a.cape.rotation.x = -.75 - Math.sin(t * 7) * .08 - k * .3;
    if (fall) {
      upper.rotation.x += fall * 1.0;
      body.position.y -= fall * .45;
      body.rotation.x = fall * .9;
      root.position.z += fall * .5;
    }
  } else if (type === 'heavy') {
    const e = easeOut(s.spawn);
    root.position.y -= 2.9 * (1 - e);
    // The last beat of the spawn lands as a stomp.
    const stomp = s.spawn > .8 && s.spawn < 1 ? Math.sin((s.spawn - .8) / .2 * Math.PI) : 0;
    const breathe = Math.sin(t * 1.25);
    body.position.y = breathe * .025 - stomp * .12;
    upper.rotation.x = lean + breathe * .03 - w * .22 + k * .38 - h * .08;
    side.rotation.set(-w * 2.4 - k * .6, 0, -.22 + breathe * .03 + w * .3);
    main.rotation.set(-w * 2.75 - k * .7, 0, .2 - w * .25);
    legs[0].rotation.x = -w * .15;
    legs[1].rotation.x = w * .15;
    helm.rotation.x = -w * .2 + k * .15;
    if (fall) {
      const kneel = Math.min(1, fall / .5), topple = Math.max(0, (fall - .5) / .5);
      body.position.y -= kneel * .45;
      upper.rotation.x -= topple * 1.1;
      body.rotation.x = -topple * .5;
      legs[0].rotation.x = legs[1].rotation.x = kneel * .9;
    }
  } else {
    // Guardian: rises from the rift, then spreads its arms as the halo assembles.
    const rise = easeOut(s.spawn / .4), unfold = clamp01((s.spawn - .35) / .5);
    const spread = Math.sin(unfold * Math.PI);
    root.position.y -= 4.2 * (1 - rise);
    body.position.y = Math.sin(t * 1.4) * .02;
    upper.rotation.x = -w * .08 + k * .12 - h * .1;
    side.rotation.set(-spread * .4 - k * .3, 0, -.15 - spread * 1.1 - w * 1.2 - k * .5);
    main.rotation.set(-spread * .3 - w * 1.2 - k * 1.3, 0, .15 + spread * .9 + w * .9 - k * .9);
    helm.rotation.x = -spread * .2 + h * .1;
    const halo = (.2 + .8 * easeOut(unfold)) * (1 + w * .3 + fall * 1.6);
    a.halo.scale.setScalar(halo);
    a.shards.rotation.z = t * .6 + (1 - unfold) * 4 + w * w * 6 + fall * 5;
    a.core.scale.copy(a.coreScale).multiplyScalar(1 + Math.sin(t * 3) * .08 + w * .55 + k * .25 + h * .38);
    if (fall) {
      body.position.y -= fall * .5;
      upper.rotation.x += fall * .35;
      root.position.y -= Math.max(0, (fall - .55) / .45) * 3.2;
    }
    return;
  }
  // Secondary motion opposes the casting arm and recoils on a real impact.
  helm.rotation.z += .034 * Math.sin(t * 2.8) * (1 - w) + h * .165;
  upper.rotation.y += (type === 'charger' ? -.22 : .15) * w - k * .13;
  if (a.core) a.core.scale.copy(a.coreScale).multiplyScalar(1 + Math.sin(t * 3 + 1) * .07 + w * .46 + h * .38);
}
