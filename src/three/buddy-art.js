import { BUDDIES, BUDDY_OFFSET } from '../buddies.js';
import { buddyAttack } from '../presentation.js';
import { PLAYER_Z, worldX } from './colosseum.js';

// Models use the same geometry and rig batching as combatants. Only the chosen
// companion is submitted, and a run never needs a second companion slot.
export function createBuddyArt(T, art) {
  const { mesh, geo, material, flat } = art;
  const models = new Map();

  function build(id) {
    const root = new T.Group();
    const body = new T.Group();
    root.add(body);
    const glow = flat(BUDDIES[id].color);
    const eyes = flat(0x13202c);
    const moving = [];
    if (id === 'cinderfox') {
      const fur = material(0x87391d), cream = material(0xffd8a4);
      mesh(body, geo.stone, fur, 0, .02, -.08, .29, .27, .45);
      mesh(body, geo.stone, fur, 0, .20, .24, .26, .24, .24);
      mesh(body, geo.gem, cream, 0, .13, .42, .23, .13, .25);
      mesh(body, geo.gem, eyes, 0, .14, .60, .077, .062, .061);
      for (const side of [-1, 1]) {
        mesh(body, geo.wedge, fur, side * .18, .46, .22, .134, .29, .13).rotation.z = -side * .31;
        mesh(body, geo.gem, glow, side * .166, .26, .407, .064, .040, .030);
        mesh(body, geo.cap, cream, side * .19, -.20, .21, .13, .23, .15);
        mesh(body, geo.cap, fur, side * .18, -.20, -.29, .15, .20, .17);
      }
      const tail = new T.Group();
      body.add(tail);
      tail.position.set(0, .11, -.36);
      mesh(tail, geo.gem, fur, .03, .12, -.24, .21, .31, .45).rotation.x = .38;
      mesh(tail, geo.gem, glow, .06, .31, -.54, .15, .21, .25).rotation.x = .53;
      moving.push(tail);
    } else if (id === 'moonjelly') {
      const bell = material(0x6bb0d3, { emissive: 0x295b8c, emissiveIntensity: .6, roughness: .38 });
      const ribbon = material(0x73bfe5, { emissive: 0x4274c0, emissiveIntensity: .7 });
      mesh(body, geo.stone, bell, 0, .14, 0, .48, .33, .43);
      mesh(body, geo.ring, glow, 0, .045, 0, .427, .407, 1.6).rotation.x = Math.PI / 2;
      mesh(body, geo.gem, glow, 0, .41, 0, .13, .16, .14);
      for (const side of [-1, 1]) mesh(body, geo.gem, eyes, side * .16, .14, .36, .055, .063, .039);
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;
        const tentacle = new T.Group();
        tentacle.position.set(Math.sin(angle) * .29, -.05, Math.cos(angle) * .29);
        tentacle.rotation.y = angle;
        body.add(tentacle);
        mesh(tentacle, geo.gem, ribbon, 0, -.14, .03, .061, .22, .068).rotation.x = -.31;
        mesh(tentacle, geo.gem, glow, 0, -.36 - (i % 2) * .06, .07, .044, .13, .048);
        moving.push(tentacle);
      }
    } else {
      const shell = material(0x3c6044, { roughness: .96 }), stone = material(0x84976c);
      mesh(body, geo.stone, shell, 0, .12, -.11, .47, .29, .46);
      mesh(body, geo.stone, stone, 0, .005, .35, .22, .18, .23);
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
    moving.forEach((part, i) => { part.rotation.z = Math.sin(time * 4 + i) * .24; });
    rigs.add(root);
  }

  return { sync };
}
