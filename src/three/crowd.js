// Spectators on the upper tiers and flickering torches on the arena pillars.
// Both are single instanced batches. `excitement` (0–1) comes from the renderer:
// the crowd jumps and raises its arms, and the torches flare.
const CLOTH = [0x6b3a3a, 0x3a4f6b, 0x55603c, 0x5f456e, 0x7a5b37, 0x41615f, 0x704a5a, 0x4b4b58];
const SKIN = [0xc79a7a, 0x9c6d50, 0xe0b897, 0x6e4a36];

export function createCrowd(T, art, scene, seats, torches) {
  const { geo, own, flat, material } = art;
  const transform = new T.Object3D(), color = new T.Color();
  const n = seats.length;
  const bodies = own(new T.InstancedMesh(geo.cap, material(0xffffff, { roughness: .95 }), n));
  const heads = own(new T.InstancedMesh(geo.facet, material(0xffffff, { roughness: .9 }), n));
  const arms = own(new T.InstancedMesh(geo.limb, material(0xffffff, { roughness: .95 }), n * 2));
  for (const batch of [bodies, heads, arms]) {
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled = false;
    scene.add(batch);
  }
  seats.forEach((seat, i) => {
    seat.phase = (i * 2.39996) % (Math.PI * 2);
    seat.eager = .55 + ((i * 7) % 10) / 22;
    bodies.setColorAt(i, color.setHex(CLOTH[(i * 5) % CLOTH.length]));
    heads.setColorAt(i, color.setHex(SKIN[(i * 3) % SKIN.length]));
    arms.setColorAt(i * 2, color.setHex(CLOTH[(i * 5) % CLOTH.length]));
    arms.setColorAt(i * 2 + 1, color.setHex(CLOTH[(i * 5) % CLOTH.length]));
  });

  const flameMat = flat(0xffb15a, { transparent: true, opacity: .85, depthWrite: false, blending: T.AdditiveBlending });
  const flames = own(new T.InstancedMesh(geo.wedge, flameMat, torches.length * 2));
  flames.instanceMatrix.setUsage(T.DynamicDrawUsage);
  flames.frustumCulled = false;
  torches.forEach((_, i) => {
    flames.setColorAt(i * 2, color.setHex(0xff7a2a));
    flames.setColorAt(i * 2 + 1, color.setHex(0xffe08a));
  });
  scene.add(flames);

  let drawn = -1;
  function animate(t, quality, reduced, excitement) {
    const still = reduced ? 0 : 1;
    // Low quality seats every other spectator; the batch count trims the rest.
    const step = quality === 0 ? 2 : 1;
    let count = 0;
    for (let i = 0; i < n; i += step) {
      const seat = seats[i];
      const cheer = excitement * seat.eager * still;
      const bounce = Math.max(0, Math.sin(t * 8.5 + seat.phase)) * cheer * .22;
      const sway = Math.sin(t * 1.3 + seat.phase) * .03 * still;
      const y = seat.y + bounce;
      transform.rotation.set(0, seat.a, sway);
      transform.position.set(seat.x, y + .2, seat.z);
      transform.scale.set(.19, .40, .16);
      transform.updateMatrix();
      bodies.setMatrixAt(count, transform.matrix);
      transform.position.set(seat.x, y + .5, seat.z);
      transform.scale.setScalar(.105);
      transform.updateMatrix();
      heads.setMatrixAt(count, transform.matrix);
      // Arms hang at rest and swing overhead as excitement builds.
      for (const side of [-1, 1]) {
        const lift = Math.min(1, cheer * 1.6) * (.7 + .3 * Math.sin(t * 7 + seat.phase + side));
        const angle = side * (.25 + lift * 2.5);
        const ox = Math.cos(seat.a) * side * .13, oz = -Math.sin(seat.a) * side * .13;
        transform.position.set(seat.x + ox, y + .34 + lift * .1, seat.z + oz);
        transform.rotation.set(0, seat.a, angle);
        transform.scale.set(.05, .28, .05);
        transform.translateY(-.14);
        transform.updateMatrix();
        arms.setMatrixAt(count * 2 + (side > 0), transform.matrix);
      }
      count++;
    }
    bodies.count = heads.count = count;
    arms.count = count * 2;
    if (count !== drawn || !reduced) {
      drawn = count;
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = arms.instanceMatrix.needsUpdate = true;
    }

    torches.forEach((torch, i) => {
      const flicker = reduced ? .5 : .5 + .25 * Math.sin(t * 13 + i * 1.7) + .25 * Math.sin(t * 21.3 + i * 4.1);
      const flare = 1 + excitement * 1.3;
      for (let layer = 0; layer < 2; layer++) {
        const inner = layer === 1;
        const h = (inner ? .2 : .34) * (.8 + flicker * .45) * flare;
        transform.position.set(torch.x, torch.y + h / 2, torch.z);
        transform.rotation.set(0, t * (inner ? -2 : 1.5) * still, Math.sin(t * 5 + i) * .08 * still);
        transform.scale.set(inner ? .07 : .12, h, inner ? .07 : .12);
        transform.updateMatrix();
        flames.setMatrixAt(i * 2 + layer, transform.matrix);
      }
    });
    flames.instanceMatrix.needsUpdate = true;
  }
  return { animate };
}
