import { BUDDIES, BUDDY_OFFSET } from '../buddies.js';
import { buddyAttack } from '../presentation.js';
import { PLAYER_Z, worldX } from './colosseum.js';

// Models use the same geometry and rig batching as combatants. Only the chosen
// companion is submitted, and a run never needs a second companion slot.
export function createBuddyArt(T, art) {
  const { mesh, geo, material, flat, own } = art;
  const models = new Map();
  const rounded = own(new T.SphereGeometry(1, 12, 8));

  function build(id) {
    const root = new T.Group();
    const body = new T.Group();
    root.add(body);
    const glow = flat(BUDDIES[id].color);
    const eyes = flat(0x13202c);
    const moving = [];
    if (id === 'cinderfox') {
      const fur = material(0x964822, { lit: { rim: 0x8a4a28 } }), cream = material(0xe8bc89, { lit: { rim: 0x8a4a28 } });
      const soot = material(0x48302d, { lit: {} });
      mesh(body, rounded, fur, 0, .02, -.08, .248, .245, .45);
      mesh(body, rounded, fur, 0, .20, .24, .224, .224, .264);
      mesh(body, geo.gem, cream, 0, .13, .42, .197, .112, .22);
      mesh(body, geo.gem, eyes, 0, .14, .60, .077, .062, .061);
      for (const side of [-1, 1]) {
        mesh(body, geo.wedge, fur, side * .155, .422, .22, .111, .31, .12).rotation.z = -side * .31;
        mesh(body, geo.gem, soot, side * .16, .43, .30, .052, .11, .048).rotation.z = -side * .34;
        mesh(body, geo.gem, cream, side * .185, .112, .306, .15, .10, .18).rotation.y = side * .33;
        mesh(body, geo.gem, glow, side * .166, .26, .407, .064, .040, .030);
        mesh(body, geo.cap, soot, side * .16, -.19, .20, .13, .28, .15);
        mesh(body, geo.cap, fur, side * .16, -.20, -.29, .20, .24, .21);
        mesh(body, rounded, cream, side * .16, -.30, .253, .074, .058, .117);
        mesh(body, rounded, soot, side * .16, -.30, -.24, .081, .064, .116);
      }
      const tail = new T.Group();
      body.add(tail);
      tail.position.set(0, .11, -.36);
      mesh(tail, rounded, fur, .03, .12, -.24, .182, .205, .43).rotation.x = .43;
      mesh(tail, geo.gem, glow, .065, .32, -.51, .13, .17, .26).rotation.x = .61;
      moving.push(tail);
    } else if (id === 'moonjelly') {
      const bell = material(0x6bb0d3, { emissive: 0x295b8c, emissiveIntensity: .6, roughness: .2, lit: { rim: 0x3a7ab8, reflect: .9 } });
      const ribbon = material(0x73bfe5, { emissive: 0x4274c0, emissiveIntensity: .7, lit: { rim: 0x3a7ab8 } });
      mesh(body, rounded, bell, 0, .14, 0, .48, .29, .43);
      mesh(body, rounded, ribbon, 0, .056, 0, .431, .119, .395);
      mesh(body, geo.ring, glow, 0, .045, 0, .427, .407, 1.6).rotation.x = Math.PI / 2;
      mesh(body, geo.gem, glow, 0, .41, 0, .13, .16, .14);
      for (const side of [-1, 1]) mesh(body, geo.gem, eyes, side * .16, .14, .36, .055, .063, .039);
      const filament = new T.CatmullRomCurve3([[0, 0, 0], [.032, -.16, .04], [-.043, -.32, .049], [.07, -.48, .09]]
        .map(point => new T.Vector3(...point)));
      const tendon = own(new T.TubeGeometry(filament, 7, .028, 5));
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        const tentacle = new T.Group();
        tentacle.position.set(Math.sin(angle) * .29, -.05, Math.cos(angle) * .29);
        tentacle.rotation.y = angle;
        body.add(tentacle);
        mesh(tentacle, tendon, ribbon, 0, 0, 0, 1, 1 + (i % 2) * .13, 1);
        mesh(tentacle, geo.gem, glow, .07, -.45 - (i % 2) * .06, .083, .033, .063, .035);
        moving.push(tentacle);
      }
    } else {
      const shell = material(0x3c6044, { roughness: .96, lit: { rim: 0x3a6a3a } }), stone = material(0x84976c, { lit: {} });
      mesh(body, rounded, shell, 0, .10, -.11, .47, .29, .46);
      mesh(body, geo.stone, stone, 0, .005, .35, .22, .18, .23);
      for (let i = 0; i < 7; i++) {
        const angle = i * Math.PI * 2 / 7;
        mesh(body, geo.stone, stone, Math.sin(angle) * .30, .24, Math.cos(angle) * .31 - .11,
          .17, .091, .16).rotation.y = angle;
      }
      for (const side of [-1, 1]) {
        mesh(body, geo.stone, stone, side * .31, -.16, .21, .16, .12, .23);
        mesh(body, geo.stone, stone, side * .31, -.16, -.28, .15, .12, .18);
        mesh(body, geo.gem, eyes, side * .115, .03, .53, .043, .051, .041);
        mesh(body, geo.gem, glow, side * .24, .33, -.09, .11, .24, .12).rotation.z = -side * .38;
      }
      mesh(body, geo.gem, glow, 0, .42, -.12, .17, .32, .16);
    }
    const floor = mesh(root, geo.halo, flat(BUDDIES[id].color, { transparent: true, opacity: .53, depthWrite: false }),
      0, .022, 0, .48, .48, 1);
    floor.rotation.x = -Math.PI / 2;
    return { root, body, moving };
  }

  function sync(game, rigs, reduced) {
    if (!game?.buddy) return;
    const id = game.buddy;
    if (!models.has(id)) models.set(id, build(id));
    const { root, body, moving } = models.get(id);
    const time = reduced ? 0 : game.time;
    const event = buddyAttack(game);
    const pulse = event && !reduced ? Math.max(0, 1 - (game.time - event.time) * 2.25) : 0;
    root.position.set(worldX(game.x + BUDDY_OFFSET), .021, PLAYER_Z - .15 - pulse * .52);
    body.rotation.y = Math.PI + .30 + Math.sin(time * 2) * .18;
    body.position.y = (id === 'moonjelly' ? 1.17 : .45) + Math.sin(time * 3.2) * (id === 'moonjelly' ? .13 : .048) + pulse * .33;
    body.rotation.x = pulse * -.35;
    // Different weight and cadence for each spirit. Keep its target anchor fixed.
    body.rotation.z = id === 'moonjelly' ? Math.sin(time * 2.2) * .105 :
      Math.sin(time * (id === 'thornback' ? 2.4 : 4.6)) * .044;
    const breath = reduced ? 0 : Math.sin(time * (id === 'moonjelly' ? 3.2 : 3.9)) * .029;
    body.scale.set(1 - breath * .5, 1 + breath + pulse * .063, 1 - breath * .5);
    moving.forEach((part, i) => { part.rotation.z = Math.sin(time * 4 + i) * .24; });
    rigs.add(root);
  }

  // Build every companion once so their shaders compile at load, not on first summon.
  function prewarm(rigs) {
    for (const id of Object.keys(BUDDIES)) {
      if (!models.has(id)) models.set(id, build(id));
      rigs.add(models.get(id).root);
    }
  }

  return { sync, prewarm };
}
