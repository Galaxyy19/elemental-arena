import { clamp, lanes, playerY as py } from './shared.js';
import { healthPercent } from './combat-display.js';
import { E } from './rules.js';
import { BUDDIES, BUDDY_OFFSET } from './buddies.js';
import { BOSS_FORMS, BOSS_MOVES, bossAppearance, bossWarnings } from './boss.js';
import { BOSS_SKIES, awakeningShot, bossAtmosphere } from './boss-cinematic.js';
import { paintBossSky } from './boss-sky.js';
import { bossImpacts, buddyAttack, recentImpacts, recentMoments, specialEvent, specialWorld } from './presentation.js';
import { createVersusPainter } from './versus-render.js';

export function createCanvasRenderer(canvas) {
  let ctx = canvas.getContext('2d');
  const { width: W, height: H } = canvas;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const arenas = new Map();
  let lastState, lastGame, lastTime, lastChoice, lastReduced;
  function ellipse(x, y, rx, ry, fill, stroke) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI*2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill()
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.stroke()
    }
  }
  function line(x, y, x2, y2, c, w = 1) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke()
  }
  function label(s, x, y, c = '#fff', size = 16, align = 'center') {
    ctx.fillStyle = c;
    ctx.font = `700 ${size}px system-ui`;
    ctx.textAlign = align;
    ctx.fillText(s, x, y)
  }
  function poly(points, c) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y): ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill()
  }
  function orb(x, y, r, c) {
    let gr = ctx.createRadialGradient(x, y, 0, x, y, r*2.5);
    gr.addColorStop(0, c);
    gr.addColorStop(.3, c+'aa');
    gr.addColorStop(1, c+'00');
    ellipse(x, y, r*2.5, r*2.5, gr);
    ellipse(x, y, r, r, c);
    ellipse(x-2, y-2, r*.45, r*.45, '#fff6da')
  }
  function paintArena(phase, versus) {
    let bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#141a30');
    bg.addColorStop(.5, '#414052');
    bg.addColorStop(1, '#131a29');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (phase > 1) ctx.drawImage(paintBossSky(phase), 0, 182, 1024, 242, 0, 0, W, 196);
    for (let i = 0; i < 11; i++) {
      let x = i*104-35;
      poly([[x-60, 180], [x+28, 35+(i%3)*25], [x+100, 180]], i%2 ? '#262b42': '#303448')
    }
    // distant arches and elemental obelisks
    for (let i = 0; i < 9; i++) {
      let x = 45+i*109;
      ctx.fillStyle = '#22293b';
      ctx.fillRect(x-13, 75+(i%2)*15, 26, 140);
      ctx.fillStyle = '#42485c';
      ctx.fillRect(x-17, 72+(i%2)*15, 34, 7)
    }
    let colors = ['#ff9b56', '#76d9ff', '#a5e78d', '#d3a2ff'];
    for (let i = 0; i < 4; i++) {
      let x = [115, 342, 618, 845][i], y = [192, 116, 116, 192][i];
      ellipse(x, y+45, 30, 8, '#0e1423aa');
      poly([[x-16, y+40], [x+16, y+40], [x+12, y-8], [x, y-33], [x-12, y-8]], '#58647c');
      poly([[x-12, y-8], [x, y-33], [x, y+23], [x-12, y+12]], colors[i]);
      poly([[x, y-33], [x+12, y-8], [x+12, y+12], [x, y+23]], colors[i]+'a0');
      orb(x, y-3, 5, colors[i])
    }
    ellipse(480, 303, 437, 186, '#111827');
    ellipse(480, 283, 432, 179, '#707185');
    ellipse(480, 279, 410, 165, '#303b4e', '#afb1c344');
    ellipse(480, 279, 388, 150, '#3c4659', '#858b9c88');
    for (let i = 0; i < 20; i++) {
      let a = i*Math.PI/10;
      line(480+Math.cos(a)*350, 279+Math.sin(a)*132, 480+Math.cos(a)*409, 279+Math.sin(a)*163, '#1e293d', 2)
    }
    ellipse(480, 279, 320, 112, null, '#969ab133');
    ellipse(480, 279, 170, 66, null, '#999ca555');
    for (let i = 0; i < 4; i++) {
      let a = Math.PI*(.25+i*.5);
      let x = 480+Math.cos(a)*290, y = 279+Math.sin(a)*112;
      ellipse(x, y, 44, 12, colors[i]+'18', colors[i]+'99');
      line(x-23, y, x+23, y, colors[i]+'99', 2)
    }
    if (versus) return;
    for (let i = 0; i < 3; i++) {
      let x = lanes[i];
      line(x, 163, x, 402, '#c2d5f323', 2);
      ellipse(x, py+16, 42, 13, '#151d2c99', '#b9c8e04a')
    }
  }
  function arenaLayer(phase, versus = false) {
    const key = versus ? 'versus' : phase;
    if (!arenas.has(key)) {
      const layer = document.createElement('canvas');
      layer.width = W;
      layer.height = H;
      const onscreen = ctx;
      ctx = layer.getContext('2d');
      try { paintArena(phase, versus); }
      finally { ctx = onscreen; }
      arenas.set(key, layer);
    }
    return arenas.get(key);
  }
  function arena(world) {
    if (!world || world.mix >= 1 || world.from === world.to) {
      ctx.drawImage(arenaLayer(world?.to ?? 1), 0, 0);
      return;
    }
    ctx.drawImage(arenaLayer(world.from), 0, 0);
    if (world.mix > 0) {
      ctx.globalAlpha = world.mix;
      ctx.drawImage(arenaLayer(world.to), 0, 0);
      ctx.globalAlpha = 1;
    }
  }
  function character(x, y, c, enemy = false, heavy = false, flash = false, element) {
    let scale = heavy ? 1.35: 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ellipse(0, 17, 29, 9, '#080d1c99');
    poly([[-14, -23], [-25, 8], [0, 15], [25, 8], [14, -23]], enemy ? '#742f52': '#1c263d');
    poly([[-13, -24], [-18, 5], [0, 10], [18, 5], [13, -24]], flash ? '#fff': c);
    poly([[-9, -22], [0, -9], [9, -22], [0, -30]], '#e5edf9');
    line(-14, -19, -29, -6, c, 8);
    line(14, -19, 29, -7, c, 8);
    ellipse(0, -39, 13, 15, flash ? '#fff': '#222d45', c);
    line(-6, -40, 6, -40, enemy ? '#ffd0d8': '#e4f2ff', 3);
    for (const side of [-1, 1]) {
      if (element === 'fire') {
        poly([[side * 8, -47], [side * 17, -61], [side * 14, -43]], c);
        line(side * 9, -11, side * 15, 1, '#ffb568', 2);
      } else if (element === 'water') {
        poly([[side * 14, -19], [side * 27, -35], [side * 27, -15], [side * 18, -11]], '#ceefff');
      } else if (element === 'earth') {
        poly([[side * 10, -25], [side * 24, -28], [side * 33, -15], [side * 20, -10]], '#55716d');
        poly([[side * 18, -22], [side * 25, -33], [side * 27, -17]], c);
      } else if (element === 'lightning') {
        poly([[side * 7, -45], [side * 17, -59], [side * 16, -41], [side * 10, -39]], c);
        line(side * 18, -14, side * 29, -6, '#ead4ff', 2);
      }
    }
    orb(enemy ? -29: 29, -9, 4, c);
    ctx.restore()
  }
  function lightningPath(x, y, endX, endY, tint, width, seed) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 1; i < 7; i++) {
      const fraction = i / 7;
      const offset = Math.sin(seed + i * 12) * 19 * Math.sin(fraction * Math.PI);
      ctx.lineTo(x + (endX - x) * fraction + offset, y + (endY - y) * fraction - offset * .25);
    }
    ctx.lineTo(endX, endY);
    ctx.strokeStyle = tint;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawBuddy(game, reduced) {
    const id = game.buddy;
    if (!id) return;
    const { color } = BUDDIES[id];
    const x = game.x + BUDDY_OFFSET;
    const hop = reduced ? 0 : Math.sin(game.time * 4.8) * 3;
    const y = py - (id === 'moonjelly' ? 30 : 4) + hop;
    ellipse(x, py + 9, 17, 5, '#10182790', `${color}a0`);
    ctx.save();
    ctx.translate(x, y);
    if (id === 'cinderfox') {
      poly([[-5, 4], [-25, 6], [-30, -9], [-20, -5], [-4, -7]], '#f77e4c');
      poly([[-30, -9], [-20, -5], [-23, 1], [-28, -3]], '#fff2bd');
      poly([[-14, 3], [-11, -8], [8, -10], [14, 3], [7, 9], [-2, 5], [-9, 9]], '#a74930');
      poly([[4, -11], [7, -25], [14, -16], [21, -24], [21, -12], [27, -7], [18, 0], [7, -3]], color);
      line(14, -9, 17, -9, '#25202a', 2);
    } else if (id === 'moonjelly') {
      for (let i = -2; i <= 2; i++) {
        const tip = i * 5 + (i % 2 ? hop : -hop);
        ctx.beginPath();
        ctx.moveTo(i * 5, 0);
        ctx.quadraticCurveTo(tip + 6, 10, tip, 17 + (i % 2) * 3);
        ctx.lineWidth = 2;
        ctx.strokeStyle = i % 2 ? '#bdc9ff' : color;
        ctx.stroke();
      }
      ellipse(0, -6, 17, 12, '#4382ad', color);
      ellipse(0, -10, 10, 5, '#a2e2fc');
      for (const side of [-1, 1]) ellipse(side * 5, -2, 1.7, 2.2, '#203044');
    } else {
      ellipse(-6, -2, 17, 11, '#4e6658', color);
      ellipse(13, 1, 8, 6, '#a0b595');
      ellipse(15, 0, 1.6, 1.6, '#203044');
      for (let i = -2; i <= 0; i++) {
        const dx = i * 6;
        poly([[dx - 4, -8], [dx, -27 + Math.abs(i + 1) * 5], [dx + 5, -9]], color);
      }
    }
    ctx.restore();
  }

  function drawBuddyAttack(game, reduced) {
    const event = buddyAttack(game);
    if (!event) return;
    const p = (game.time - event.time) / event.duration;
    const phase = reduced ? .38 : p;
    const { id, primary, targets } = event;
    const { color } = BUDDIES[id];
    ctx.save();
    ctx.globalAlpha = 1 - p;
    if (id === 'cinderfox') {
      if (!reduced) {
        const x = event.x + BUDDY_OFFSET;
        for (let i = 0; i < 9; i++) {
          const f = .26 + i * .078;
          ellipse(x + (primary.x - x) * f, py + (primary.y - py) * f - Math.sin(f * Math.PI) * 28,
            4 + i * .31, 5 + i * .55, i % 2 ? color : '#fff1bc');
        }
      }
      for (let i = -1; i <= 1; i++) {
        const x = primary.x + i * 15 + phase * 13, y = primary.y - 16 + i * 6;
        poly([[x - 22, y + 22], [x - 10, y + 2], [x + 24, y - 43], [x + 3, y + 7]], color);
        line(x - 14, y + 13, x + 17, y - 33, '#fff1bc', 3);
      }
    } else if (id === 'moonjelly') {
      const radius = 37 + phase * 78;
      for (const { x, y } of targets) {
        ctx.lineWidth = 4;
        ellipse(x, y + 7, radius, radius * .31, `${color}26`, color);
        ctx.lineWidth = 2;
        ellipse(x, y - 3, radius * .71, radius * .24, null, '#e0d7ff');
      }
      const front = py - 25 - phase * 210;
      const origin = event.x + BUDDY_OFFSET;
      ctx.beginPath();
      ctx.moveTo(origin - 25 - phase * 360, front + 21);
      ctx.quadraticCurveTo(origin, front - 56, origin + 25 + phase * 360, front + 21);
      ctx.strokeStyle = color;
      ctx.lineWidth = 7;
      ctx.stroke();
    } else {
      for (const { x, y } of targets) {
        const radius = 30 + phase * 55;
        ctx.lineWidth = 3;
        ellipse(x, y + 10, radius, radius * .27, `${color}30`, color);
        for (let i = -1; i <= 1; i++) {
          const dx = x + i * (.27 * radius + 13);
          const height = (i === 0 ? 68 : 45) * (1 - phase * .64);
          poly([[dx - 11, y + 12], [dx - 7, y - height * .59], [dx + 3, y - height], [dx + 12, y + 12]], '#55725c');
          poly([[dx - 5, y + 2], [dx + 2, y - height * .65], [dx + 5, y + 1]], color);
        }
      }
    }
    ctx.restore();
  }

  function drawSpecial(game, reduced) {
    const event = specialEvent(game);
    if (!event) return;
    const { element, duration, level, targets, x, blend } = event;
    const tint = E[element].color;
    const progress = 1 - Math.min(1, game.specialFx / duration);
    const swell = reduced ? .55 : Math.sin(Math.PI * Math.min(progress * 1.16, .98));
    const fade = Math.max(.12, 1 - progress);
    ctx.save();
    ctx.globalAlpha = Math.min(.92, fade * 1.45);
    ctx.lineWidth = 2 + level;
    const radius = 34 + progress * 425;
    ellipse(x, py, radius, 12 + progress * 139, null, tint);
    if (level > 1) {
      ctx.lineWidth = 2;
      ellipse(x, py, radius * .78, 9 + progress * 106, null, blend ? E[blend.elements[1]].color : '#fff2cb');
    }
    if (!reduced) {
      const sealX = Math.min(104, radius * .83), sealY = sealX * .29;
      const angle = progress * .92;
      ctx.globalAlpha = fade * .76;
      ctx.lineWidth = 1;
      ellipse(x, py, sealX, sealY, null, tint);
      for (let i = 0; i < 8; i++) {
        const a = angle + i * Math.PI / 4, ax = Math.cos(a), ay = Math.sin(a);
        line(x + ax * sealX * .83, py + ay * sealY * .83, x + ax * sealX, py + ay * sealY, tint, 2);
      }
      ctx.globalAlpha = Math.min(.92, fade * 1.45);
    }

    for (const effect of blend?.elements ?? [element]) {
      const tint = E[effect].color;
      let previous;
      targets.forEach(({ x: tx, y: ty }, index) => {
        ctx.lineWidth = 2;
        ellipse(tx, ty + 13, 25 + progress * 39, 8 + progress * 11, tint + '24', tint);
        if (effect === 'lightning') {
          const high = Math.max(12, ty - 40 - level * 28);
          lightningPath(tx - 16, high, tx, ty, tint, 6 - progress * 3, index * 7);
          lightningPath(tx - 16, high, tx, ty, '#f8ecff', 2, index * 7);
          if (previous && level > 1 && !reduced) lightningPath(previous.x, previous.y - 15, tx, ty - 15, tint, 3, 11);
          if (level === 3 && !reduced) lightningPath(tx + 39, high + 16, tx, ty - 5, '#ddadff', 3, 15 + index);
          previous = { x: tx, y: ty };
          return;
        }
        const count = reduced ? 2 : 2 + level * 2;
        for (let i = 0; i < count; i++) {
          const angle = i * Math.PI * 2 / count + (effect === element ? 0 : .58);
          const dx = tx + Math.sin(angle) * 38, dy = ty + 10 + Math.cos(angle) * 12;
          const height = (28 + level * 13 + i % 3 * 12) * swell + 5;
          if (effect === 'earth') {
            poly([[dx - 11, dy], [dx - 8, dy - height * .70], [dx + 2, dy - height],
              [dx + 11, dy - height * .60], [dx + 11, dy]], i % 2 ? '#62766d' : '#8e9e89');
            poly([[dx - 4, dy - height * .65], [dx + 2, dy - height], [dx + 6, dy - height * .60]], tint);
          } else if (effect === 'water') {
            poly([[dx - 8, dy], [dx - 6, dy - height * .66], [dx + Math.sin(angle) * 14, dy - height],
              [dx + 9, dy - height * .40], [dx + 7, dy]], i % 2 ? '#e1faff' : tint);
          } else {
            poly([[dx - 9, dy], [dx - 5, dy - height * .60], [dx + Math.sin(angle) * 9, dy - height],
              [dx + 8, dy - height * .48], [dx + 11, dy]], i % 2 ? '#ffe49a' : '#ff793f');
          }
        }
      });

    }
    if (blend?.clear === 'all' && !reduced) {
      for (const { x: tx, y: ty } of targets) {
        ellipse(tx, ty - 12 - progress * 20, 18 + progress * 39, 8 + progress * 15, '#ffe8d441');
      }
    }

    if (element === 'fire' && level === 3 && !reduced) {
      const y = py - 40 - progress * 210;
      poly([[x, y - 25], [x + 9, y], [x + 3, y + 29], [x - 6, y + 25], [x - 8, y]], '#fff0b0');
      for (const side of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          const dx = x + side * i * 15, dy = y - i * i * .45;
          poly([[dx, dy], [dx + side * 30, dy - 16], [dx + side * 22, dy + 8],
            [dx + side * 12, dy + 22]], i % 2 ? '#ffb04e' : '#ff7350');
        }
      }
    }
    ctx.restore();
  }

  function drawSpecialWorld(game, reduced) {
    const world = specialWorld(game);
    if (!world) return;
    const strength = world.intensity * (reduced ? .55 : 1);
    ctx.save();
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, world.colors.sky);
    sky.addColorStop(.65, world.colors.floor);
    ctx.globalAlpha = strength * .60;
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = strength * .55;
    ctx.lineWidth = world.level + 1;
    ellipse(480, 281, 400, 165, null, world.colors.accent);
    if (world.level > 1) {
      const count = world.level === 3 ? 16 : 8;
      for (let i = 0; i < count; i++) {
        const angle = Math.PI + i / (count - 1) * Math.PI;
        const x = 480 + Math.cos(angle) * 405, y = 274 + Math.sin(angle) * 151;
        const height = (world.level === 3 ? 64 : 31) * strength * (1 + i % 4 * .21);
        const drift = reduced ? 0 : Math.sin(world.time * 2.6 + i * 1.7) * 4;
        const element = world.elements?.[i % world.elements.length] ?? world.element;
        const accent = world.elements ? E[element].color : world.colors.accent;
        if (element === 'lightning') {
          lightningPath(x - 12, y - height, x, y, accent, 3, i);
        } else {
          const wide = element === 'earth' ? 15 : 9;
          poly([[x - wide, y], [x - wide * .6, y - height * .61], [x + drift, y - height],
            [x + wide * .62, y - height * .47], [x + wide, y]], accent);
        }
      }
    }
    ctx.restore();
  }

  function colossus(boss, game, reduced) {
    const { x, y } = boss;
    const phase = bossAppearance(game);
    const shift = game.bossAwakening;
    const p = shift ? shift.elapsed / shift.duration : 0;
    const lift = shift && !reduced ? Math.sin(p * Math.PI) * (shift.phase === 3 ? 23 : 14) : 0;
    const tint = boss.move && boss.wind > 0 ? BOSS_MOVES[boss.move].color : BOSS_FORMS[phase - 1].color;
    const stone = boss.flash > 0 ? '#beaab3' : ['#444055', '#594136', '#44386c'][phase - 1];
    ctx.save();
    ctx.translate(x, y + 31 - lift - (phase === 3 ? 8 : 0));
    if (shift && !reduced) ctx.scale(1 + lift / 250, 1 + lift / 450);
    ellipse(0, 10, 83, 15, '#110e1bd1');
    poly([[-64, -77], [-46, -92], [46, -92], [64, -77], [49, -12], [18, 12], [-18, 12], [-49, -12]], '#2a2438');
    for (const side of [-1, 1]) {
      poly([[side * 13, -25], [side * 43, -26], [side * 49, 12], [side * 14, 13]], stone);
      poly([[side * 42, -89], [side * 81, -95], [side * 99, -62], [side * 58, -50]], stone);
      poly([[side * 51, -82], [side * 82, -91], [side * 73, -111], [side * 66, -92]], '#d28376');
      poly([[side * 68, -56], [side * 97, -62], [side * 92, -26], [side * 65, -27]], '#6b4353');
      line(side * 73, -49, side * 86, -32, tint, 4);
      poly([[side * 17, -90], [side * 40, -99], [side * 44, -127], [side * 27, -111]], '#c28667');
    }
    poly([[-51, -78], [-36, -94], [36, -94], [51, -78], [33, -38], [0, -22], [-33, -38]], stone);
    poly([[-26, -102], [-20, -119], [20, -119], [26, -102], [18, -89], [-18, -89]], '#372a42');
    line(-14, -104, 14, -104, tint, 4);
    ctx.lineWidth = 3;
    ellipse(0, -132, 37, 10, '#4e2b6170', tint);
    orb(0, -63, boss.wind > 0 && !reduced ? 8 + 11 * (1 - boss.wind / boss.windMax) : 8, tint);
    if (phase === 2) {
      for (const side of [-1, 1]) {
        poly([[side * 52, -86], [side * 83, -115], [side * 104, -72], [side * 72, -54]], '#3a2a2e');
        poly([[side * 60, -81], [side * 84, -108], [side * 91, -76]], tint);
        poly([[side * 13, -112], [side * 20, -153], [side * 31, -117]], '#f1964d');
        line(side * 15, -60, side * 38, -81, tint, 4);
      }
      line(-14, -102, 14, -102, tint, 5);
    } else if (phase === 3) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const tip = 112 + i * 9;
          const top = -54 - i * 18;
          poly([[side * 34, -55], [side * tip, top], [side * 75, top + 22]], '#594b89');
          line(side * 53, -48, side * tip, top, tint, 3);
        }
      }
      ellipse(0, -123, 60, 31, null, '#eee5ff');
      line(-15, -101, 15, -101, '#f3ecff', 6);
    }
    if (shift) {
      const count = reduced ? 6 : 14;
      const spin = reduced ? 0 : p * (shift.phase === 2 ? 3 : 9);
      const aura = BOSS_FORMS[shift.phase - 1].color;
      ellipse(0, -56, 107 + (reduced ? 0 : p * 59), 21 + (reduced ? 0 : p * 18), null, aura);
      for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count + spin;
        const dx = Math.sin(a) * (110 + (i % 2 ? 13 : 0));
        const dy = -59 + Math.cos(a) * 47 - (i % 4) * lift;
        poly([[dx - 6, dy], [dx + 1, dy - 13], [dx + 8, dy + 2], [dx - 1, dy + 7]], aura);
      }
    }
    ctx.restore();
  }

  function bossProjectile(shot, p, reduced) {
    const tint = BOSS_MOVES[shot.move].color;
    const { tx, ty } = shot;
    if (shot.move === 'meteor') {
      const x = tx + (shot.lane - 1) * 96 * (1 - p), y = ty - 340 * (1 - p * p);
      for (let i = 6; i > 0; i--) {
        if (reduced && i % 2) continue;
        const tail = i * 9;
        ellipse(x + (shot.lane - 1) * tail * .31, y - tail, 20 - i * 2, 17 - i * 2,
          i % 2 ? '#ff722888' : '#ffb35dbb');
      }
      poly([[x - 21, y - 8], [x - 12, y - 21], [x + 12, y - 19], [x + 22, y + 5], [x + 4, y + 19], [x - 15, y + 16]], '#753040');
      orb(x, y, 12, tint);
    } else if (shot.move === 'cleave') {
      const y = shot.y + (ty - shot.y) * p;
      poly([[tx - 73, y - 21], [tx - 32, y + 6], [tx + 20, y + 9], [tx + 72, y - 16],
        [tx + 42, y + 22], [tx - 4, y + 34], [tx - 47, y + 21]], '#9a4c83');
      line(tx - 58, y - 4, tx + 49, y + 11, tint, 8);
      line(tx - 39, y + 2, tx + 44, y + 11, '#fff0db', 3);
    } else if (shot.move === 'eruption') {
      ctx.lineWidth = 4;
      ellipse(tx, ty + 10, 51 - p * 11, 16, '#bf543954', tint);
      for (const offset of [-29, 0, 29]) {
        const height = Math.max(4, (p - .23) * (offset ? 72 : 105));
        poly([[tx + offset - 11, ty + 9], [tx + offset - 6, ty - height * .72], [tx + offset + 4, ty - height],
          [tx + offset + 12, ty + 9]], '#733d3b');
        line(tx + offset + 4, ty - height, tx + offset + 10, ty + 2, tint, 3);
      }
    } else if (shot.move === 'void') {
      const y = shot.y + (ty - shot.y) * p, size = 21 + p * 25;
      ctx.lineWidth = 5;
      ellipse(tx, y, size * 1.24, size * .52, '#8070c39c', tint);
      poly([[tx - size * 1.4, y + 5], [tx, y - size * .71], [tx + size * 1.4, y + 4], [tx, y + 14]], '#b49affd7');
      line(tx - size, y + 3, tx + size, y + 3, '#f6ecff', 4);
    } else {
      ctx.lineWidth = 7;
      ellipse(480, shot.y + p * 130, 45 + 380 * p, 16 + 120 * p, '#8e56c82e', tint);
      ctx.lineWidth = 2;
      ellipse(480, shot.y + p * 128, 35 + 325 * p, 12 + 101 * p, null, '#f7dcff');
    }
  }

  function bossStage(game, reduced, world) {
    const { from, to, mix, pulse } = world;
    ctx.fillStyle = `${BOSS_SKIES[from - 1].haze}22`;
    ctx.fillRect(0, 177, W, H - 177);
    if (from !== to) {
      ctx.globalAlpha = mix;
      ctx.fillStyle = `${BOSS_SKIES[to - 1].haze}38`;
      ctx.fillRect(0, 177, W, H - 177);
      ctx.globalAlpha = 1;
    }
    if (!reduced && to >= 2) {
      const phase = mix < .5 ? from : to;
      if (phase >= 2) {
        const time = game.time + (game.bossSceneTime ?? 0) + (game.bossAwakening?.elapsed ?? 0);
        const tint = BOSS_SKIES[phase - 1].rim;
        ctx.globalAlpha = (to === phase ? mix : 1 - mix) * .75;
        for (let i = 0; i < 24; i++) {
          const x = 45 + i * 133.73 % 870;
          const y = phase === 3 ? 35 + (i * 44 % 152) + Math.sin(i + time) * 18
            : 169 - ((time * 32 + i * 71.7) % 154);
          if (phase === 3) poly([[x - 3, y + 4], [x + 1, y - 5], [x + 5, y + 1], [x, y + 6]], tint);
          else line(x, y, x + 3, y - 6, tint, 2);
        }
      }
      if (pulse !== null) {
        ctx.globalAlpha = (1 - pulse) * .73;
        ctx.lineWidth = 4;
        ellipse(480, game.enemies[0].y + 25, 48 + pulse * 452, 16 + pulse * 110, null, BOSS_SKIES[to - 1].rim);
        ctx.lineWidth = 1;
      }
      ctx.globalAlpha = 1;
    }
    bossWarnings(game).forEach((remaining, lane) => {
      if (!Number.isFinite(remaining)) return;
      const x = lanes[lane], tint = remaining < .26 ? '#ffdeb8' : '#ff9da5';
      ctx.fillStyle = '#da4a5f48';
      ctx.fillRect(x - 49, 159, 98, 249);
      line(x - 42, 211, x - 42, py + 19, tint, 3);
      line(x + 42, 211, x + 42, py + 19, tint, 3);
      ellipse(x, py + 16, 48, 18, '#b8425c7e', tint);
      label('!', x, py + 24, '#fff0d6', 27);
    });
    if (game.bossAwakening) return;
    for (const event of bossImpacts(game)) {
      const progress = (game.time - event.time) / .65;
      if (progress >= 1) continue;
      const wide = event.lane === null;
      const radius = (wide ? 170 : 35) + progress * (wide ? 220 : 82);
      const tint = BOSS_MOVES[event.move].color;
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.lineWidth = 4;
      ellipse(event.x, event.y + 16, radius, 14 + progress * 19, `${tint}44`, tint);
      if (event.move === 'eruption') {
        const rise = (1 - progress) * 93;
        poly([[event.x - 29, event.y + 15], [event.x - 18, event.y - rise * .71], [event.x + 3, event.y - rise],
          [event.x + 25, event.y + 15]], '#6c383e');
        line(event.x - 12, event.y + 7, event.x + 3, event.y - rise, tint, 5);
      }
      for (let i = 0; i < (reduced ? 5 : 10); i++) {
        const angle = i * 2.3999;
        const x = event.x + Math.cos(angle) * radius, y = event.y - 18 - progress * (18 + i * 3);
        poly([[x - 5, y + 7], [x + 1, y - 13], [x + 6, y + 4]], tint);
      }
      ctx.restore();
    }
  }

  // Charge runes around the hero's feet and short afterimages while dodging.
  let trailGame, trail = [];
  function heroDetails(g, tint, reduced) {
    if (g.bossAwakening || g.hp <= 0) return;
    const ready = g.charge >= 100;
    const lit = g.charge / 12.5;
    const spin = ready && !reduced ? g.time * 1.6 : 0;
    const pulse = ready ? (reduced ? .6 : .5 + .5 * Math.sin(g.time * 5.2)) : 0;
    if (ready) {
      ctx.globalAlpha = .25 + pulse * .3;
      ellipse(g.x, py + 16, 58 + pulse * 5, 20 + pulse * 2, tint + '33', tint);
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + spin;
      const fill = clamp(lit - i, 0, 1);
      const x = g.x + Math.sin(a) * 52, y = py + 16 + Math.cos(a) * 17;
      const s = 3 + fill * 1.5 + pulse * 1.2;
      ctx.globalAlpha = .35 + fill * .65;
      poly([[x, y - s * 1.6], [x + s, y], [x, y + s * 1.6], [x - s, y]], fill > 0 ? tint : '#3a414b');
    }
    ctx.globalAlpha = 1;
    if (trailGame !== g) { trailGame = g; trail = []; }
    if (!trail.length || g.time - trail[trail.length - 1].time >= .018) trail.push({ x: g.x, time: g.time });
    if (trail.length > 8) trail.shift();
    if (reduced || g.dodge <= 0) return;
    const strength = g.dodge / .27;
    for (let i = 1; i <= 4 && i < trail.length; i++) {
      const sample = trail[trail.length - 1 - i];
      if (g.time - sample.time > .16 || Math.abs(sample.x - g.x) < 6) continue;
      ctx.globalAlpha = strength * .32 * (1 - i / 5);
      ellipse(sample.x, py - 22, 17, 36, tint, tint);
    }
    ctx.globalAlpha = 1;
  }

  const KILL_COLORS = { caster: '#dc8fc1', charger: '#70e0b0', heavy: '#f9ad70', guardian: '#ffce75', colossus: '#ffa9cc' };
  // Kill shatter and perfect-block ring, read from gameplay moments.
  function drawMoments(g, reduced) {
    recentMoments(g).forEach((m, index) => {
      const age = g.time - m.time;
      if (m.kind === 'kill' && age >= 0 && age < .6) {
        const col = KILL_COLORS[m.type] ?? '#ffffff';
        const big = m.type === 'guardian' || m.type === 'heavy';
        const p = age / .6;
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = 2;
        ellipse(m.x, m.y + 8, 20 + p * (big ? 70 : 46), 7 + p * (big ? 22 : 15), null, col);
        const count = reduced ? 5 : big ? 14 : 10;
        for (let i = 0; i < count; i++) {
          const seed = Math.sin((index + 1) * 91.7 + i * 12.9898) * 43758.5453;
          const r = seed - Math.floor(seed);
          const a = i / count * Math.PI * 2 + r;
          const d = age * (110 + r * 90) * (big ? 1.3 : 1);
          const x = m.x + Math.cos(a) * d, y = m.y - 20 + Math.sin(a) * d * .6 + age * age * 260;
          const sz = (4 + r * 4) * (1 - p * .5);
          poly([[x, y - sz], [x + sz * .6, y], [x, y + sz], [x - sz * .6, y]], i % 2 ? col : '#ffffff');
        }
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1;
      } else if (m.kind === 'spawn' && age >= 0 && age < .75) {
        const col = KILL_COLORS[m.type] ?? '#ffffff';
        const open = Math.sin(Math.min(1, age / .75 * 1.4) * Math.PI);
        ctx.globalAlpha = .35 + open * .5;
        ctx.lineWidth = 2;
        ellipse(m.x, m.y + 10, 14 + open * 40, 5 + open * 13, col + '33', col);
        const beam = Math.max(0, 1 - age / .75 * 1.6);
        if (beam > 0 && !reduced) {
          ctx.fillStyle = col + '88';
          ctx.fillRect(m.x - 10 * beam, 0, 20 * beam, m.y + 10);
        }
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1;
      } else if (m.kind === 'perfect' && age >= 0 && age < .4) {
        const p = age / .4;
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = 3;
        ellipse(m.x, py - 20, 40 + p * 60, 48 + p * 60, null, '#ffe9b5');
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1;
      }
    });
  }

  function drawSpellImpacts(game, reduced) {
    for (const hit of recentImpacts(game)) {
      const p = (game.time - hit.time) / .38;
      if (p < 0 || p >= 1) continue;
      const x = hit.x, y = hit.y - 18, tint = E[hit.element].color;
      const size = hit.chained ? .64 : 1;
      const reach = (11 + p * 31) * size;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2;
      if (hit.element === 'fire') {
        ellipse(x, y + 8, reach, reach * .45, null, tint);
      } else if (hit.element === 'water') {
        ellipse(x, y + 12, reach * 1.2, reach * .36, null, tint);
        if (!reduced) ellipse(x, y + 12, reach * .72, reach * .22, null, '#ddfaff');
      } else if (hit.element === 'earth') {
        ellipse(x, y + 18, reach * 1.25, reach * .39, null, tint);
      } else {
        line(x - reach, y, x + reach, y, tint, 2);
        ellipse(x, y, 7 + 4 * (1 - p), 5, '#f8e6ff');
      }
      if (reduced) continue;

      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + hit.time;
        const dx = Math.cos(a) * reach, dy = Math.sin(a) * reach * .6;
        if (hit.element === 'fire') {
          const rise = p * (19 + i * 3);
          line(x + dx * .65, y + dy * .65 - rise, x + dx, y + dy - rise - 9 * size, i % 2 ? '#ffdb94' : tint, 3);
        } else if (hit.element === 'water') {
          const fall = 20 * (p * p - p) * (1 + i * .2);
          ellipse(x + dx, y + dy + fall + 8, 2.4 * size, (4 - p * 2) * size, i % 2 ? '#e0faff' : tint);
        } else if (hit.element === 'earth') {
          const ground = y + 18;
          line(x + dx * .35, ground + dy * .2, x + dx * .75, ground + dy * .53, '#cab890', 2);
          line(x + dx * .75, ground + dy * .53, x + dx, ground + dy * .44, tint, 2);
          const lift = Math.sin(p * Math.PI) * (8 + i * 2);
          ctx.fillStyle = i % 2 ? '#ccb598' : tint;
          ctx.fillRect(x + dx, ground + dy - lift, 4 * size, 3 * size);
        } else {
          const knotX = x + dx * .55, knotY = y + dy * .55 + (i % 2 ? 5 : -5);
          line(x, y, knotX, knotY, '#f8e6ff', 2);
          line(knotX, knotY, x + dx, y + dy, tint, 2);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
  }

  function drawFrame({ game: g, chosen }, reduced) {
    const world = bossAtmosphere(g);
    arena(world);
    const e = E[chosen];
    if (!g) {
      character(480, py, e.color, false, false, false, chosen);
      return
    }
    // Waves fall from sunset into night, matching the 3D arena.
    const night = g.mode === 'boss' ? 0 : Math.min(1, Math.max(0, (g.wave - 1) / 22)) * .9;
    if (night > 0) {
      ctx.globalAlpha = night * .6;
      ctx.fillStyle = '#0b1430';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    drawSpecialWorld(g, reduced);
    if (world) bossStage(g, reduced, world);
    for (const a of g.enemies) {
      if (a.type === 'colossus') {
        colossus(a, g, reduced);
        continue;
      }
      if (a.wind > 0) {
        for (const lane of a.targets) {
          let x = lanes[lane];
          ctx.fillStyle = '#ff6b6b26';
          ctx.fillRect(x-38, 167, 76, 239);
          ellipse(x, py+16, 48, 18, '#ff727c55', '#ff9090');
          label('!', x, py+22, '#fff', 25);
          line(a.x, a.y+12, x, py-15, '#ff7c7c88', 2)
        }
      }
      let col = a.type === 'guardian' ? '#ffce75': a.type === 'heavy' ? '#f9ad70': a.type === 'charger' ? '#70e0b0': '#dc8fc1';
      if (a.type === 'guardian') {
        ctx.lineWidth = 3;
        ellipse(a.x, a.y-20, 65, 58, '#ffbd6320', '#ffc870aa');
        ctx.lineWidth = 1
      }
      character(a.x, a.y, col, true, a.type === 'heavy' || a.type === 'guardian', a.flash > 0);
      label(a.type.toUpperCase(), a.x, a.y+34, col, 11);
      const percent = healthPercent(a);
      const barY = Math.max(55, a.y - (a.type === 'guardian' ? 102 : 83));
      ctx.fillStyle = '#101415f5';
      ctx.fillRect(a.x - 62, barY - 4, 124, 27);
      if (a.wind > 0) label('!', a.x, barY - 8, '#ffcf9c', 22);
      ctx.fillStyle = '#5b5253';
      ctx.fillRect(a.x - 54, barY + 2, 108, 15);
      ctx.fillStyle = percent <= 25 ? '#ffbf71' : '#ff8f91';
      ctx.fillRect(a.x - 54, barY + 2, 1.08 * percent, 15);
      if (a.slow > 0 && a.wind <= 0) label('SLOWED', a.x, barY - 11, '#a5e9ff', 15);
    }
    for (const s of g.shots) {
      let p = clamp(s.life/s.duration, 0, 1), x = s.x+(s.tx-s.x)*p, y = s.y+(s.ty-s.y)*p, px = s.x+(s.tx-s.x)*Math.max(0, p-.17), pyy = s.y+(s.ty-s.y)*Math.max(0, p-.17);
      if (s.attack === 'colossus') {
        bossProjectile(s, p, reduced);
        continue;
      }
      let col = s.kind === 'enemy' ? (s.attack === 'charger' ? '#81f0b0': s.attack === 'guardian' ? '#ffc470': '#ff8aa1'): E[s.element].color;
      line(px, pyy, x, y, col+'88', 7);
      line(px, pyy, x, y, col, 2);
      if (s.kind === 'player' && s.element === 'earth') {
        poly([[x-12, y-6], [x-4, y-13], [x+10, y-9], [x+14, y+3], [x+4, y+12], [x-10, y+7]], col);
        line(x-4, y-13, x+4, y+12, '#3a5641', 2)
      } else if (s.kind === 'player' && s.element === 'water') {
        poly([[x, y-13], [x+8, y], [x, y+13], [x-8, y]], col);
        line(x, y-13, x, y+13, '#e2faff', 2)
      } else if (s.kind === 'player' && s.element === 'lightning') {
        line(px, pyy, (px+x)/2+10, (pyy+y)/2-7, col, 4);
        line((px+x)/2+10, (pyy+y)/2-7, x, y, '#f1ddff', 3);
        orb(x, y, 6, col)
      } else orb(x, y, s.kind === 'enemy' ? 8: 10, col)
    }
    drawSpecial(g, reduced);
    drawBuddyAttack(g, reduced);
    ellipse(g.x, py+16, 42, 13, e.color+'22', e.color);
    heroDetails(g, e.color, reduced);
    character(g.x, py, e.color, false, false, g.hit > 0, chosen);
    drawBuddy(g, reduced);
    if (g.block) {
      ctx.lineWidth = 3;
      ellipse(g.x, py-20, 48, 57, e.color+'19', e.color);
      ctx.lineWidth = 1;
      label('SHIELD', g.x, py+46, e.color, 12)
    } else label(e.title.toUpperCase(), g.x, py+46, e.color, 12);
    for (const p of g.fx) {
      ctx.globalAlpha = clamp(p.life/p.max, 0, 1);
      ellipse(p.x, p.y, 3, 3, p.color)
    }
    ctx.globalAlpha = 1;
    for (const f of g.texts) {
      ctx.globalAlpha = clamp(f.life*2, 0, 1);
      label(f.t, f.x, f.y, f.c, 17)
    }
    ctx.globalAlpha = 1;
    drawMoments(g, reduced);
    drawSpellImpacts(g, reduced);
    // Combo meter and wave title cards are shared page overlays (renderer-manager.js).
  }
  const drawVersus = createVersusPainter(ctx, {
    arena: () => ctx.drawImage(arenaLayer(1, true), 0, 0), ellipse, line, label, orb, character, lightningPath
  });

  function render(time, snapshot, settings) {
    if (!snapshot.versus && lastState === 'versus') {
      arenas.delete('versus');
      lastState = undefined;
    }
    if (snapshot.state === 'mode') return;
    const reduced = settings?.reduced ?? reducedMotion.matches;
    if (snapshot.versus) {
      lastState = 'versus';
      drawVersus(time, snapshot.versus, reduced);
      return;
    }
    const { state, game, chosen } = snapshot;
    const still = state === 'paused' || state === 'upgrade' || state === 'end';
    if (still && game === lastGame && game?.time === lastTime && state === lastState && chosen === lastChoice && reduced === lastReduced) return;
    lastState = state;
    lastGame = game;
    lastTime = game?.time;
    lastChoice = chosen;
    lastReduced = reduced;
    const shot = reduced ? null : awakeningShot(snapshot.game?.bossAwakening);
    if (shot) {
      ctx.save();
      ctx.translate(480 - shot.side * 19, 135 + shot.aim * 27);
      ctx.scale(1 + shot.push * .76, 1 + shot.push * .76);
      ctx.translate(-480, -135);
    } else if (snapshot.game) {
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(1.055, 1.055);
      ctx.translate(-W / 2, -H / 2);
    }
    drawFrame(snapshot, reduced);
    if (shot || snapshot.game) ctx.restore();
  }
  return { render };
}
