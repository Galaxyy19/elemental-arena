import { recentMoments } from './presentation.js';
import { RIFT_TIMING, easeOut, riftPose, riftTier, trackRift } from './rift-motion.js';

// Classic 2D Rift enemies: the same four silhouettes as the 3D rigs (rift-enemies.js), in
// flat shapes that read at 960 × 500. Poses come from the shared timeline in
// rift-motion.js, so wind-ups, follow-through and defeats line up with gameplay.
const COLORS = {
  caster: { body: '#3d2149', armor: '#4a3658', trim: '#e2d3e6', glow: '#ff77bc', scale: 1 },
  charger: { body: '#24403e', armor: '#2f4a48', trim: '#a9cbb9', glow: '#76ffc2', scale: 1 },
  heavy: { body: '#5a4a40', armor: '#6a5546', trim: '#c4864f', glow: '#ffa86c', scale: 1.3 },
  guardian: { body: '#3d3550', armor: '#2f2840', trim: '#e2b465', glow: '#ffca70', scale: 1.4 }
};
const SHARD = '#b85cff', HOT = '#ff9cf2';

// `context` returns the renderer's current 2D context (it swaps it for cached layers).
export function createRiftPainter(context) {
  let ctx = context();
  const memory = new WeakMap();
  const pose = {};

  function shape(points, fill, stroke, width = 1.5) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) i ? ctx.lineTo(points[i], points[i + 1]) : ctx.moveTo(points[i], points[i + 1]);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function stroke(x, y, x2, y2, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function oval(x, y, rx, ry, fill, line, width = 1.5) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function gem(x, y, size, color, glow) {
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
    }
    shape([x, y - size * 1.5, x + size, y, x, y + size * 1.5, x - size, y], color);
    ctx.shadowBlur = 0;
  }
  function glowOrb(x, y, r, color) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
    gradient.addColorStop(0, '#fff6fb');
    gradient.addColorStop(.25, color);
    gradient.addColorStop(1, color + '00');
    oval(x, y, r * 2.6, r * 2.6, gradient);
  }

  function caster(c, w, k, t, tier) {
    const hover = -4 - Math.sin(t * 1.7) * 2;
    ctx.translate(0, hover);
    shape([-10, -22, 10, -22, 22, 15, -22, 15], c.body, null);
    stroke(-9, -21, -19, 14, c.trim, 1.5);
    stroke(9, -21, 19, 14, c.trim, 1.5);
    stroke(-12, -6, 12, -6, c.trim, 2);
    const lift = w * w * (3 - 2 * w);
    for (const side of [-1, 1]) {
      shape([side * 9, -24, side * 19, -22, side * 15, -16], c.armor, null);
      stroke(side * 14, -20, side * (16 - lift * 2), -6 - lift * 44 + k * 10, c.body, 6);
    }
    shape([-12, -24, 0, -64, 12, -24], '#52265a', null);
    oval(0, -33, 8, 9, '#140b18');
    oval(0, -33, 6.5, 8, c.trim);
    stroke(-4.5, -35, -1.5, -33.5, c.glow, 2);
    stroke(1.5, -33.5, 4.5, -35, c.glow, 2);
    gem(0, -42, 2, SHARD);
    gem(0, -11, 3.5, SHARD, 6);
    if (tier >= 1) for (const side of [-1, 1]) gem(side * 16, -27, 2.2, SHARD, 4);
    if (tier >= 2) for (const side of [-1, 1]) shape([side * 7, -30, side * 15, -44, side * 9, -28], c.trim, null);
    // The focus floats at its side, rises overhead through the wind-up, then is flung.
    const fx = 26 * (1 - lift) * (1 - k), fy = -24 - lift * 50 + k * 26 + Math.sin(t * 2.1) * 2;
    const r = 4.5 * (1 + w * .5);
    glowOrb(fx, fy, r, c.glow);
    oval(fx, fy, r * 1.9, r * 1.9, null, c.trim, 1.2);
    if (tier >= 3) oval(0, -40, 15, 15, null, HOT, 1.5);
  }

  function charger(c, w, k, t, tier) {
    const step = Math.sin(t * 5.2);
    ctx.translate(0, 3 + Math.abs(step) * 1.5 + w * 5);
    for (const side of [-1, 1]) {
      stroke(side * 7, -2, side * 16, 8, c.armor, 5);
      stroke(side * 16, 8, side * 12, 16, c.armor, 5);
    }
    shape([-6, -30, 0, -56, 6, -30], c.trim, null);
    shape([-13, -24, -17, -46, -5, -27], c.trim, null);
    shape([13, -24, 17, -46, 5, -27], c.trim, null);
    if (tier >= 3) for (const x of [-11, 0, 11]) gem(x, -40 + Math.abs(x) * .4, 1.8, HOT, 5);
    shape([-15, -24, 15, -24, 10, 2, -10, 2], c.armor, null);
    oval(0, -31, 10, 8.5, c.armor);
    shape([-7, -36, -20, -54, -3, -39], c.trim, null);
    shape([7, -36, 20, -54, 3, -39], c.trim, null);
    stroke(-7, -33, -2, -30.5, c.glow, 2.2);
    stroke(7, -33, 2, -30.5, c.glow, 2.2);
    gem(0, -12, 3, SHARD, 6);
    if (tier >= 1) for (const side of [-1, 1]) gem(side * 15, -25, 2.2, SHARD, 4);
    // Blades: low and wide at rest, raised in the wind-up, thrust on release.
    for (const side of [-1, 1]) {
      const hx = side * 17, hy = -6;
      const tx = side * (40 - w * 8 - k * 22), ty = 14 - w * 46 + k * 18;
      stroke(side * 12, -20, hx, hy, c.armor, 5);
      shape([hx, hy - 2, tx, ty, hx + side * 3, hy + 3], c.trim, c.glow, 1);
      if (tier >= 2) shape([side * 10, -14, side * 22, -20, side * 13, -10], c.trim, null);
    }
  }

  function heavy(c, w, k, t, tier) {
    const breathe = Math.sin(t * 1.25);
    ctx.translate(0, breathe * .8);
    for (const side of [-1, 1]) shape([side * 5, 0, side * 15, 0, side * 16, 16, side * 4, 16], c.armor, null);
    shape([-20, -24, 20, -24, 16, 6, -16, 6], c.body, null);
    stroke(-17, 0, 17, 0, c.trim, 2.5);
    gem(0, -10, 3.5, SHARD, 6);
    const lift = w * w * (3 - 2 * w);
    // Maul: hanging at its side, raised overhead, then slammed down.
    const mx = 30 - lift * 26 - k * 8, my = 14 - lift * 78 + k * 6;
    stroke(20, -16, mx - 2, my - 8, c.trim, 3);
    shape([mx - 9, my - 8, mx + 9, my - 9, mx + 10, my + 5, mx - 8, my + 6], '#433c48', '#2a2530', 1);
    gem(mx, my - 1, 2.6, c.glow, 4);
    stroke(-20, -16, -24 + lift * 10, -2 - lift * 40, c.armor, 7);
    for (const side of [-1, 1]) {
      shape([side * 12, -32, side * 26, -36, side * 34, -26, side * 30, -14, side * 16, -14], c.armor, '#3a302a', 1.5);
      if (tier >= 1) {
        gem(side * 24, -38, 2.6, SHARD, 5);
        gem(side * 30, -34, 1.8, SHARD, 4);
      }
    }
    oval(0, -30, 8.5, 7.5, '#3a3048');
    shape([-6, -32, 6, -32, 5, -24, 0, -22, -5, -24], c.trim, null);
    stroke(-5, -29, -2, -28, c.glow, 2.2);
    stroke(2, -28, 5, -29, c.glow, 2.2);
    for (const side of [-1, 1]) shape([side * 6, -35, side * 14, -42, side * 9, -32], '#433c48', null);
    if (tier >= 2) for (const x of [-8, 0, 8]) gem(x, -27 - (x ? 0 : 3), 1.8, SHARD, 4);
    if (tier >= 3) glowOrb(0, -10, 3, HOT);
  }

  function guardian(c, w, k, t, tier, spawn) {
    const unfold = Math.min(1, Math.max(0, (spawn - .35) / .5));
    const halo = (6 + 14 * easeOut(unfold)) * (1 + w * .25);
    ctx.lineWidth = 3.2;
    oval(0, -42, halo, halo, null, c.trim, 3.2);
    if (tier >= 2) oval(0, -42, halo * 1.22, halo * 1.22, null, HOT, 1.4);
    const shards = 6 + (tier >= 1 ? 3 : 0);
    for (let i = 0; i < shards; i++) {
      const a = i / shards * Math.PI * 2 + t * .6 + w * w * 4;
      gem(Math.sin(a) * (halo + 5), -42 + Math.cos(a) * (halo + 5), 1.6, SHARD, 4);
    }
    shape([-15, -24, 15, -24, 22, 14, -22, 14], '#6a2440', null);
    for (const side of [-1, 1]) shape([side * 4, 0, side * 12, 0, side * 12, 16, side * 4, 16], c.armor, c.trim, 1);
    shape([-15, -26, 15, -26, 12, 4, -12, 4], c.body, null);
    stroke(-13, -2, 13, -2, c.trim, 2);
    gem(0, -13, 4.5, SHARD, 8);
    oval(0, -13, 6.5, 8, null, c.trim, 1.5);
    const spread = Math.sin(unfold * Math.PI);
    for (const side of [-1, 1]) {
      shape([side * 13, -26, side * 30, -42, side * 24, -20], c.trim, null);
      if (tier >= 3) shape([side * 12, -20, side * 34, -30, side * 28, -10], HOT + 'aa', null);
    }
    stroke(-14, -22, -26 - (spread + w) * 8, -6 - (spread + w) * 16, c.armor, 5);
    // Glaive: upright at rest, raised in the wind-up, swept across on release.
    const gx = 22 - k * 20, top = -62 - w * 14 + k * 30;
    stroke(gx + k * 6, 14, gx, top, c.trim, 2.6);
    shape([gx - 4, top, gx, top - 14, gx + 4, top], c.trim, c.glow, 1);
    oval(0, -37, 8, 9, c.body);
    shape([-6, -40, 6, -40, 5, -31, 0, -28, -5, -31], c.trim, null);
    stroke(-4, -37, 4, -37, c.glow, 2);
    shape([-3, -45, 0, -58, 3, -45], c.glow, null);
    for (const side of [-1, 1]) shape([side * 4, -44, side * 10, -54, side * 7, -42], c.trim, null);
  }

  const PAINT = { caster, charger, heavy, guardian };

  function figure(type, w, k, t, tier, spawn = 1, hit = 0) {
    const c = COLORS[type];
    ctx.scale(c.scale, c.scale);
    oval(0, 17, type === 'charger' ? 26 : 24, 7, '#080d1c99');
    if (hit) ctx.translate(0, -hit * 3);
    PAINT[type](c, w, k, t, tier, spawn);
  }

  return {
    // A living enemy. Returns false for types this painter does not draw.
    draw(enemy, game, reduced) {
      if (!PAINT[enemy.type]) return false;
      ctx = context();
      let mine = memory.get(enemy);
      if (!mine) memory.set(enemy, mine = {});
      trackRift(mine, enemy, game.time);
      riftPose(mine, enemy, game.time, !reduced, pose);
      const rise = easeOut(pose.spawn);
      ctx.save();
      ctx.translate(enemy.x, enemy.y + (1 - rise) * 26);
      ctx.globalAlpha = .25 + rise * .75;
      if (enemy.flash > 0) ctx.filter = 'brightness(2.2)';
      figure(enemy.type, pose.wind, pose.strike, pose.phase, riftTier(game.wave), pose.spawn, pose.hit);
      ctx.restore();
      return true;
    },
    // Defeated enemies sink and fade where they fell, timed like the 3D defeats.
    drawDefeats(game, reduced) {
      if (reduced || game.mode === 'boss') return;
      ctx = context();
      for (const moment of recentMoments(game)) {
        if (moment.kind !== 'kill' || !PAINT[moment.type]) continue;
        const progress = (game.time - moment.time) / RIFT_TIMING[moment.type].defeat;
        if (progress < 0 || progress >= 1) continue;
        ctx.save();
        ctx.translate(moment.x, moment.y + progress * 18);
        ctx.globalAlpha = (1 - progress) * .85;
        ctx.scale(1, 1 - progress * .35);
        figure(moment.type, 0, 0, 0, riftTier(game.wave));
        ctx.restore();
      }
    }
  };
}
