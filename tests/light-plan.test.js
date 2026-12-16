import test from 'node:test';
import assert from 'node:assert/strict';
import { createLightPlan, DECORATIVE, ELEMENT_LIGHT, LIGHT_SLOTS, PRIORITY } from '../src/three/light-plan.js';
import { recordBossImpact, recordImpact, recordMoment, recordSpecial, recordBlend } from '../src/presentation.js';
import { GRAPHICS_PROFILES } from '../src/graphics-quality.js';
const LIGHTING_PROFILES = Object.fromEntries(Object.entries(GRAPHICS_PROFILES).map(([name, profile]) => [name, profile.lighting]));

function game(extra = {}) {
  return {
    mode: 'waves', time: 10, x: 480, lane: 1, enemies: [], shots: [], charge: 0, cd: 0, specialFx: 0, ...extra
  };
}
const enemy = (type, x = 480, y = 120, extra = {}) => ({ type, x, y, lane: 1, wind: 0, burn: 0, slow: 0, ...extra });
const shot = (element, kind = 'player') => ({ kind, element, attack: kind === 'enemy' ? 'caster' : undefined,
  x: 480, y: 360, tx: 480, ty: 120, life: .05, duration: .2 });

test('profiles stay within the compiled light pool and grow with quality', () => {
  const order = ['low', 'medium', 'high', 'ultra'];
  for (const [i, name] of order.entries()) {
    const profile = LIGHTING_PROFILES[name];
    assert.ok(profile.lights >= 1 && profile.lights <= LIGHT_SLOTS, name);
    if (i) assert.ok(profile.lights >= LIGHTING_PROFILES[order[i - 1]].lights, name);
  }
  assert.equal(LIGHTING_PROFILES.low.torches, false);
  assert.equal(LIGHTING_PROFILES.low.env, 0, 'Low draws without environment reflections');
  for (const name of order) assert.ok(LIGHTING_PROFILES[name].reach > 0 && LIGHTING_PROFILES[name].reach <= 1.1);
});

test('an empty arena requests no light', () => {
  const plan = createLightPlan();
  assert.deepEqual(plan.plan(game(), 'fire'), []);
  assert.deepEqual(plan.plan(null, 'fire'), []);
  assert.equal(plan.requested, 0);
});

test('each element lights with its own colour', () => {
  const plan = createLightPlan();
  const colours = new Set();
  for (const element of ['fire', 'water', 'earth', 'lightning']) {
    const [light] = plan.plan(game({ shots: [shot(element)] }), element);
    assert.equal(light.color, ELEMENT_LIGHT[element].color);
    assert.equal(light.priority, PRIORITY.playerShot);
    colours.add(light.color);
  }
  assert.equal(colours.size, 4);
  // Warm, cool, green and violet: the dominant channel differs.
  const channel = hex => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].indexOf(Math.max((hex >> 16) & 255, (hex >> 8) & 255, hex & 255));
  assert.equal(channel(ELEMENT_LIGHT.fire.color), 0);
  assert.equal(channel(ELEMENT_LIGHT.water.color), 2);
  assert.equal(channel(ELEMENT_LIGHT.earth.color), 1);
  assert.equal(channel(ELEMENT_LIGHT.lightning.color), 2);
});

test('the budget keeps the most important light and never exceeds the pool', () => {
  const plan = createLightPlan();
  const g = game({ shots: Array.from({ length: 20 }, () => shot('fire')), enemies: [enemy('caster', 480, 120, { wind: .4, windMax: 1.2 })] });
  recordImpact(g, 'water', 480, 130);
  recordMoment(g, 'kill', 420, 140, 'charger');
  recordSpecial(g, 'fire', 3, [{ x: 480, y: 120 }]);
  g.time += .05;
  g.specialFx = .9;
  for (let budget = 0; budget <= LIGHT_SLOTS; budget++) {
    const lights = plan.plan(g, 'fire', { budget });
    assert.equal(lights.length, budget);
  }
  const [first, second] = plan.plan(g, 'fire', { budget: 2 });
  assert.equal(first.priority, PRIORITY.special);
  assert.ok(second.priority >= PRIORITY.impact);
  assert.ok(plan.requested > LIGHT_SLOTS, 'more requested than lit');
  // Reusing the plan does not grow its request storage beyond what one frame needed.
  const before = plan.requests.length;
  for (let i = 0; i < 50; i++) plan.plan(g, 'fire');
  assert.equal(plan.requests.length, before);
});

test('the light pool reuses numeric requests without retaining previous runs or effects', () => {
  const plan = createLightPlan();
  const g = game({ shots: [shot('fire')] });
  recordSpecial(g, 'fire', 3, [{ x: 480, y: 120 }]);
  g.specialFx = .5;
  plan.plan(g, 'fire');
  const previous = plan.requests.slice();
  assert.ok(previous.length >= 3);
  assert.ok(previous.every(request => Object.values(request).every(value => typeof value === 'number')));

  const next = game({ shots: [shot('water')] });
  const [light] = plan.plan(next, 'water');
  assert.equal(light, previous[0]);
  assert.equal(light.color, ELEMENT_LIGHT.water.color);
  assert.equal(plan.requested, 1);
});

test('specials and blends light the arena, stronger at higher levels', () => {
  const plan = createLightPlan();
  const strength = level => {
    const g = game();
    recordSpecial(g, 'earth', level, [{ x: 400, y: 120 }, { x: 560, y: 120 }]);
    g.specialFx = [.55, .8, 1][level - 1] * .5;
    return { ...plan.plan(g, 'earth')[0] };
  };
  assert.ok(strength(3).intensity > strength(1).intensity);
  assert.ok(strength(3).radius > strength(1).radius);
  const g = game();
  recordBlend(g, { elements: ['fire', 'water'], colors: {} }, [{ x: 480, y: 120 }]);
  g.specialFx = .6;
  const colours = plan.plan(g, 'fire').map(light => light.color);
  assert.ok(colours.includes(ELEMENT_LIGHT.fire.color) && colours.includes(ELEMENT_LIGHT.water.color));
});

test('lightning flashes are controlled and steady with Reduced motion', () => {
  const plan = createLightPlan();
  const intensities = reduced => Array.from({ length: 12 }, (_, i) => {
    const g = game({ time: 10 + i * .017 });
    recordSpecial(g, 'lightning', 3, [{ x: 480, y: 120 }]);
    g.specialFx = .5;
    return plan.plan(g, 'lightning', { reduced })[0].intensity;
  });
  const live = intensities(false), calm = intensities(true);
  assert.ok(Math.max(...live) - Math.min(...live) > .1, 'live lightning pulses');
  assert.ok(Math.min(...live) >= Math.max(...live) * .7, 'pulses never black out');
  assert.equal(new Set(calm.map(value => value.toFixed(4))).size, 1, 'reduced motion holds steady');
});

test('impact flashes decay to nothing', () => {
  const plan = createLightPlan();
  const g = game();
  recordImpact(g, 'fire', 480, 120);
  const at = age => { g.time = 10 + age; return plan.plan(g, 'fire')[0]?.intensity ?? 0; };
  assert.ok(at(.03) > at(.2));
  assert.ok(at(.2) > 0);
  assert.equal(at(.5), 0);
});

test('decorative light yields first when headroom is needed', () => {
  const plan = createLightPlan();
  const g = game({ enemies: [enemy('caster', 480, 120, { burn: 2 })] });
  assert.equal(plan.plan(g, 'fire')[0].priority, PRIORITY.decorative);
  assert.deepEqual(plan.plan(g, 'fire', { decorative: false }), []);
  assert.ok(PRIORITY.decorative < DECORATIVE && PRIORITY.enemyShot >= DECORATIVE);
});

test('boss awakenings build, flash at the reveal and fade', () => {
  const plan = createLightPlan();
  const boss = enemy('colossus', 480, 135, { phase: 2, wind: 0, windMax: 1 });
  const at = p => {
    const g = game({ mode: 'boss', enemies: [boss], bossAwakening: { phase: 2, elapsed: p * 4, duration: 4 } });
    return { ...plan.plan(g, 'fire')[0] }; // requests are reused between frames
  };
  const early = at(.05), late = at(.4), reveal = at(.62), end = at(.98);
  assert.equal(early.priority, PRIORITY.awakening);
  assert.ok(late.intensity > early.intensity);
  assert.ok(reveal.intensity > late.intensity);
  assert.ok(end.intensity < reveal.intensity);
  // Each phase carries its own ambient tone once the cinematic ends.
  const tones = [1, 2, 3].map(phase => plan.plan(game({ mode: 'boss', enemies: [{ ...boss, phase }] }), 'fire')[0].color);
  assert.equal(new Set(tones).size, 3);
  const g = game({ mode: 'boss', enemies: [boss] });
  recordBossImpact(g, { move: 'meteor', lane: 1, tx: 480, ty: 360 });
  g.time += .05;
  assert.equal(plan.plan(g, 'fire')[0].priority, PRIORITY.bossImpact);
});

test('versus shots and guards light their fighters', () => {
  const plan = createLightPlan();
  const match = {
    shots: [{ element: 'water', ownerId: 'p1', targetId: 'p2', fromX: 480, lane: 1, life: .1, duration: .4 }],
    players: [{ id: 'p1', x: 480, element: 'water', castFlash: .1 }, { id: 'p2', x: 480, element: 'earth', block: true, castFlash: 0 }]
  };
  const lights = plan.plan(null, null, { duel: match });
  assert.equal(lights.length, 3);
  assert.ok(lights.some(light => light.color === ELEMENT_LIGHT.earth.color));
});
