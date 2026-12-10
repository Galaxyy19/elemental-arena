export const PALETTES = {
  fire: { metal: 0x33303a, trim: 0x9b4930, light: 0xff732c, cloth: 0x7e2e22 },
  water: { metal: 0x426b8a, trim: 0xafddf0, light: 0x75eeff, cloth: 0x234768 },
  earth: { metal: 0x3f5146, trim: 0x859078, light: 0x91eb64, cloth: 0x2c4832 },
  lightning: { metal: 0x25233b, trim: 0x7667a5, light: 0xca8aff, cloth: 0x432d69 },
  caster: { metal: 0x44344b, trim: 0xc578a4, light: 0xff77bc, cloth: 0x432538 },
  charger: { metal: 0x314b4c, trim: 0x84baad, light: 0x76ffc2, cloth: 0x21413f },
  heavy: { metal: 0x54332e, trim: 0xc9805f, light: 0xffa86c, cloth: 0x4c2b21 },
  guardian: { metal: 0x3b3443, trim: 0xc1955b, light: 0xffca70, cloth: 0x5d372c }
};

export function createArt(T) {
  const resources = new Set();
  const own = resource => (resources.add(resource), resource);
  const material = (color, options = {}) => own(new T.MeshStandardMaterial({ color, roughness: 0.75, ...options }));
  const flat = (color, options = {}) => own(new T.MeshBasicMaterial({ color, ...options }));
  const cylinder = (top, bottom, height, sides = 8) => own(new T.CylinderGeometry(top, bottom, height, sides));
  const geo = {
    panel: own(new T.BoxGeometry(1, 1, 1)),
    stone: own(new T.DodecahedronGeometry(1, 0)),
    facet: own(new T.IcosahedronGeometry(1, 0)),
    gem: own(new T.OctahedronGeometry(1, 0)),
    cap: cylinder(0.52, 0.64, 1, 8),
    limb: cylinder(0.63, 0.5, 1, 7),
    disc: cylinder(1, 1, 1, 72),
    ring: own(new T.TorusGeometry(1, 0.027, 5, 64)),
    halo: own(new T.RingGeometry(0.81, 1, 48)),
    wedge: own(new T.ConeGeometry(1, 1, 5))
  };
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
  const breast = plate('breast', [[-.31,-.33],[-.53,.07],[-.53,.35],[-.23,.53],[.23,.53],[.53,.35],[.53,.07],[.31,-.33]], .46);
  const visor = plate('visor', [[-.33,.18],[-.23,.28],[.23,.28],[.33,.18],[.26,-.18],[0,-.27],[-.26,-.18]], .13);
  const mantle = plate('mantle', [[-.52,0],[-.35,.83],[.35,.83],[.52,0],[0,-.15]], .045);
  const shieldPlate = plate('shield', [[-.35,.67],[-.66,.31],[-.57,-.43],[0,-.91],[.57,-.43],[.66,.31],[.35,.67]], .095);
  const paint = {};
  for (const [key, p] of Object.entries(PALETTES)) {
    paint[key] = {
      armor: material(p.metal, { metalness: .37 }),
      trim: material(p.trim, { metalness: .43, roughness: .49 }),
      cloth: material(p.cloth),
      glow: material(p.light, { emissive: p.light, emissiveIntensity: .85 }),
      shield: flat(p.light, { transparent: true, opacity: .28, depthWrite: false, side: T.DoubleSide })
    };
  }
  const joint = material(0x151b24);
  const shadow = flat(0x060916, { transparent: true, opacity: .47, depthWrite: false });
  const groundDisc = own(new T.CircleGeometry(1, 22));
  function warrior(key) {
    const p = paint[key];
    const root = new T.Group(), body = new T.Group(), upper = new T.Group();
    const typeScale = { guardian: 1.37, heavy: 1.13, caster: .87, charger: .90 }[key] ?? 1;
    const broad = { earth: 1.21, heavy: 1.18, guardian: 1.29, lightning: .89, charger: .88 }[key] ?? 1;
    root.scale.setScalar(typeScale);
    root.add(body);
    body.add(upper);
    upper.position.y = 1.02;
    mesh(root, groundDisc, shadow, 0, .017, 0, .72 * broad, .60, 1).rotation.x = -Math.PI / 2;
    mesh(upper, breast, p.armor, 0, .44, -.23, broad, 1, 1);
    mesh(upper, geo.gem, p.glow, 0, .55, .29, .14, .22, .052);
    mesh(upper, geo.gem, p.trim, 0, .51, -.29, .25, .31, .09);
    mesh(upper, geo.cap, p.trim, 0, .12, 0, .67 * broad, .16, .52);
    mesh(upper, geo.gem, p.glow, 0, .10, -.31, .13, .19, .045);
    const cape = mesh(upper, mantle, p.cloth, 0, -.28, -.29, broad, 1.13, 1);
    cape.rotation.x = -.13;
    const helm = new T.Group();
    helm.position.y = 1.31;
    upper.add(helm);
    mesh(helm, geo.stone, p.armor, 0, .02, 0, .36, .40, .32);
    mesh(helm, visor, p.trim, 0, -.02, .15, .81, .82, .7);
    for (const side of [-1, 1]) {
      const eye = mesh(helm, geo.gem, p.glow, side * .105, .077, .291, .126, .034, .018);
      eye.rotation.z = side * .17;
    }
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
    const arms = [];
    const legs = [];
    for (const side of [-1, 1]) {
      const arm = new T.Group();
      upper.add(arm);
      arm.position.set(side * .56 * broad, .74, 0);
      mesh(arm, geo.limb, joint, 0, -.28, 0, .25, .56, .25);
      const pauldron = mesh(arm, geo.stone, p.trim, side * .06, .01, 0, .36 * broad, .22, .36);
      pauldron.rotation.z = side * .24;
      mesh(arm, geo.gem, p.glow, side * .19, .10, -.07, .11, .19, .11).rotation.z = -side * .36;
      mesh(arm, geo.cap, p.armor, 0, -.49, 0, .46, .35, .43);
      mesh(arm, geo.stone, p.trim, 0, -.70, .04, .16, .15, .17);
      mesh(arm, geo.gem, p.glow, 0, -.48, -.22, .076, .14, .046);
      arms.push(arm);
      const leg = new T.Group();
      body.add(leg);
      leg.position.set(side * .23 * broad, 1, 0);
      mesh(leg, geo.limb, joint, 0, -.32, 0, .38, .63, .37);
      mesh(leg, geo.cap, p.armor, 0, -.57, 0, .52 * broad, .59, .54);
      mesh(leg, geo.gem, p.trim, 0, -.41, .27, .21, .26, .072);
      mesh(leg, geo.stone, p.trim, 0, -.85, .11, .24 * broad, .16, .34);
      legs.push(leg);
    }
    const focus = key === 'caster' || key === 'guardian' || key === 'heavy' || key === 'charger';
    if (focus) {
      const hand = arms[1];
      mesh(hand, geo.limb, p.trim, 0, -.42, .21, .14, key === 'caster' ? 1.74 : 1.13, .14);
      mesh(hand, key === 'heavy' ? geo.stone : geo.gem, p.trim, 0, .26, .21, .30, .36, .23);
      mesh(hand, geo.gem, p.glow, 0, .47, .22, .16, .25, .16);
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
    return { root, upper, body, arms, legs, helm, cape, shield };
  }

  // Rigs remain articulated Object3D trees. Draw their visible parts through
  // pooled instances so the number of actors does not multiply draw calls.
  function rigBatch(scene) {
    const byGeometry = new Map();
    const batches = [];
    function collect(mesh) {
      if (!mesh.isMesh) return;
      if (!byGeometry.has(mesh.geometry)) byGeometry.set(mesh.geometry, new Map());
      const byMaterial = byGeometry.get(mesh.geometry);
      let batch = byMaterial.get(mesh.material);
      if (!batch) {
        batch = own(new T.InstancedMesh(mesh.geometry, mesh.material, 96));
        batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
        batch.frustumCulled = false;
        batch.count = 0;
        byMaterial.set(mesh.material, batch);
        batches.push(batch);
        scene.add(batch);
      }
      if (batch.count < 96) batch.setMatrixAt(batch.count++, mesh.matrixWorld);
    }
    return {
      begin() { for (const batch of batches) batch.count = 0; },
      add(root) {
        if (!root.visible) return;
        root.updateMatrixWorld(true);
        root.traverseVisible(collect);
      },
      end() {
        for (const batch of batches) {
          batch.visible = batch.count > 0;
          if (batch.visible) batch.instanceMatrix.needsUpdate = true;
        }
      }
    };
  }

  return { own, material, flat, geo, mesh, warrior, rigBatch, dispose: () => resources.forEach(resource => resource.dispose()) };
}
