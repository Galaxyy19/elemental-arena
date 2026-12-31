// Each form adds new pieces to the same rig. The original armor and animation
// stay attached while the active silhouette is selected from the game state.
export function buildColossusForms(T, { mesh, geo, material, flat }, { upper, helm, arms }) {
  const build = () => [upper, helm, ...arms].map(parent => {
    const part = new T.Group();
    part.visible = false;
    parent.add(part);
    return part;
  });
  const obsidian = build(), voidArmor = build();
  const basalt = material(0x251f28, { lit: { rim: 0x3a2a40 } });
  const gold = material(0xb07030, { metalness: .42, roughness: .48, lit: { rim: 0x6a3a28 } });
  const magma = flat(0xffb453, { vertexColors: true });
  const violet = material(0x453379, { metalness: .25, roughness: .5, lit: { rim: 0x5a3aa0 } });
  const light = flat(0xc5aeff);
  const silver = flat(0xf6ebff);

  // The Ascendant adds heavy plates, a furnace face, and a tall split crown.
  mesh(obsidian[0], geo.stone, basalt, 0, .44, .35, .56, .47, .21);
  mesh(obsidian[0], geo.ring, gold, 0, .52, .53, .35, .29, 1.2);
  mesh(obsidian[0], geo.gem, magma, 0, .51, .56, .17, .31, .095);
  mesh(obsidian[1], geo.stone, basalt, 0, .02, .28, .31, .28, .16);

  for (const side of [-1, 1]) {
    const arm = obsidian[(side + 1) / 2 + 2];
    mesh(obsidian[1], geo.gem, magma, side * .139, .057, .567, .132, .047, .044).rotation.z = side * .28;
    // Forged cheek ridges and narrow vents below the furnace slit.
    mesh(obsidian[1], geo.gem, gold, side * .19, -.04, .39, .046, .158, .039).rotation.z = -side * .48;
    mesh(obsidian[1], geo.gem, magma, side * .057, -.06, .43, .018, .093, .028);
    mesh(obsidian[1], geo.wedge, magma, side * .26, .60, .01, .105, .56, .12).rotation.z = -side * .30;
    mesh(obsidian[0], geo.gem, magma, side * .34, .44, .474, .046, .31, .06).rotation.z = side * .52;
    mesh(arm, geo.stone, basalt, side * .27, .12, 0, .54, .36, .43);
    mesh(arm, geo.gem, gold, side * .42, .31, .12, .21, .46, .24).rotation.z = -side * .58;
    mesh(arm, geo.gem, magma, side * .49, .35, .23, .10, .27, .085).rotation.z = -side * .54;
    mesh(arm, geo.cap, gold, 0, -.58, .12, .65, .23, .59);
  }

  // The final form has a silver mask, a rotating halo, and serrated wings.
  const halo = new T.Group();
  halo.position.set(0, 1.10, -.34);
  voidArmor[0].add(halo);
  mesh(halo, geo.ring, light, 0, 0, 0, .88, .84, 1.6);
  mesh(halo, geo.ring, violet, 0, 0, -.09, 1.03, .98, 1.3);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    mesh(halo, geo.gem, light, Math.sin(a) * .89, Math.cos(a) * .85, .01,
      .028, i % 3 ? .066 : .155, .039).rotation.z = -a;
  }
  mesh(voidArmor[0], geo.gem, silver, 0, .51, .575, .137, .225, .085);
  mesh(voidArmor[1], geo.gem, violet, 0, .015, .26, .33, .35, .24);
  mesh(voidArmor[1], geo.gem, silver, 0, .28, .531, .041, .084, .029);
  for (const side of [-1, 1]) {
    const arm = voidArmor[(side + 1) / 2 + 2];
    mesh(voidArmor[1], geo.gem, light, side * .139, .057, .567, .132, .047, .044).rotation.z = side * .28;
    mesh(arm, geo.gem, violet, side * .24, .04, .12, .26, .35, .26).rotation.z = -side * .67;
    mesh(arm, geo.gem, light, side * .12, -.59, .22, .13, .28, .12).rotation.z = -side * .18;
    for (let rank = 0; rank < 4; rank++) {
      const angle = -side * (1.02 - rank * .26);
      const x = side * (.75 + rank * .14), y = .26 + rank * .23;
      mesh(voidArmor[0], geo.gem, violet, x, y, -.24, .20, .62 - rank * .03, .18).rotation.z = angle;
      mesh(voidArmor[0], geo.gem, light, x + side * .055, y + .10, -.15, .069, .47 - rank * .03, .08).rotation.z = angle;
    }
    mesh(voidArmor[1], geo.wedge, silver, side * .40, .43, .03, .10, .49, .12).rotation.z = -side * .66;
  }
  return { obsidian, voidArmor, halo };
}

export function showColossusForm(actor, phase, time, motion) {
  if (!actor.forms) return;
  const { obsidian, voidArmor, halo } = actor.forms;
  actor.crown.visible = phase === 1;
  for (const part of obsidian) part.visible = phase === 2;
  for (const part of voidArmor) part.visible = phase === 3;
  halo.rotation.set(0, motion ? Math.sin(time * .9) * .32 : .13, motion ? time * .29 : 0);
}
