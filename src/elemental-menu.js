const TAU = Math.PI * 2;
const schools = [
  { color: '#ffad75', glow: '#e95f32', angle: -2.37 },
  { color: '#8fe5fa', glow: '#2489ae', angle: -.79 },
  { color: '#b4e5a0', glow: '#397e5f', angle: 2.37 },
  { color: '#d4baff', glow: '#7452cc', angle: .79 }
];

function stroke(ctx, points, color, width) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function outline(ctx, points, color, edge) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = .9;
  ctx.stroke();
}

function arc(ctx, radius, start, end, color, width) {
  ctx.beginPath();
  ctx.arc(0, 0, radius, start, end);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawFire(ctx, t, color) {
  for (let i = 0; i < 3; i++) {
    const flicker = Math.sin(t * 1.7 + i) * 5;
    ctx.beginPath();
    ctx.moveTo(-31 + i * 14, 22);
    ctx.bezierCurveTo(-34 + i * 15, -2, 9 + i * 6 + flicker, -1, 5 + i * 10, -30 + i * 7);
    ctx.strokeStyle = `${color}${['a8', 'ec', '77'][i]}`;
    ctx.lineWidth = 4 - i;
    ctx.stroke();
  }
}

function drawWater(ctx, t, color) {
  for (let i = 0; i < 3; i++) {
    const swell = Math.sin(t * 1.5 + i) * 5;
    ctx.beginPath();
    ctx.moveTo(-35, -9 + i * 12);
    ctx.bezierCurveTo(-13, -39 + i * 12, 6, 17 + i * 11 + swell, 35, -12 + i * 12);
    ctx.strokeStyle = `${color}${['dd', 'aa', '59'][i]}`;
    ctx.lineWidth = 3 - i * .6;
    ctx.stroke();
  }
}

function drawEarth(ctx, t, color) {
  for (const [x, h, w] of [[-24, 20, 9], [0, 31, 16], [25, 16, 8]]) {
    const y = Math.sin(t * 1.15 + x * .08) * 2;
    outline(ctx, [[x-w, 12+y], [x-w*.79, -h*.38+y], [x+w*.39, -h+y], [x+w, 14+y], [x, 23+y]], '#203933', `${color}cb`);
    stroke(ctx, [[x+w*.39, -h+y], [x, 23+y]], `${color}8f`, 1.1);
  }
}

function drawLightning(ctx, t, color) {
  const sway = Math.sin(t * 4.5) * 4;
  const branch = [[-29, -19], [-12, -8], [-21, 2], [8+sway, -2], [0, 12], [31, 24]];
  stroke(ctx, branch, `${color}38`, 8);
  stroke(ctx, branch, color, 2);
  stroke(ctx, [[8+sway, -2], [20, -11], [29, -11]], `${color}a0`, 1.3);
}

const motifs = [drawFire, drawWater, drawEarth, drawLightning];

export function createElementalMenu(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.hidden = true;
    return () => {};
  }
  let dirty = true, lastPaint = -Infinity, wasVisible = false, lastReduced;
  const invalidate = () => { dirty = true; };
  canvas.addEventListener('contextlost', () => { canvas.hidden = true; });
  canvas.addEventListener('contextrestored', () => {
    canvas.hidden = false;
    invalidate();
  });
  if (typeof ResizeObserver === 'function') new ResizeObserver(invalidate).observe(canvas);
  else addEventListener('resize', invalidate);

  const KEYS = ['fire', 'water', 'earth', 'lightning'];
  function embers(t, width, height) {
    // Element motes rise across the whole menu, in the four school colours.
    for (let i = 0; i < 42; i++) {
      const school = schools[i % 4];
      const seed = Math.sin(i * 78.233) * 43758.5453;
      const r = seed - Math.floor(seed);
      const speed = 14 + r * 22;
      const y = height + 20 - ((t * speed + r * height * 1.3) % (height + 40));
      const x = (r * 1.7 % 1) * width + Math.sin(t * .6 + i) * 18;
      const life = 1 - y / height;
      ctx.globalAlpha = Math.max(0, Math.min(.75, life * 1.4)) * (.4 + .6 * ((i * 7) % 5) / 4);
      ctx.fillStyle = school.color;
      const size = 1.2 + (i % 3) * .9;
      ctx.fillRect(x, y, size, size * 1.8);
    }
    ctx.globalAlpha = 1;
  }

  function paint(t, width, height, chosen) {
    const portrait = width < height;
    const x = width * (portrait ? .58 : .74);
    const y = height * (portrait ? .29 : .51);
    const radius = Math.min(width * (portrait ? .43 : .23), height * (portrait ? .39 : .44));
    const fill = ctx.createRadialGradient(x, y, 0, x, y, radius * 1.95);
    fill.addColorStop(0, '#202836');
    fill.addColorStop(.55, '#151d26');
    fill.addColorStop(1, '#101417');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#859aaf15';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let px = x % 34; px < width; px += 34) { ctx.moveTo(px, 0); ctx.lineTo(px, height); }
    for (let py = y % 34; py < height; py += 34) { ctx.moveTo(0, py); ctx.lineTo(width, py); }
    ctx.stroke();
    embers(t, width, height);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(radius / 180, radius / 180);
    // A slow outer rune ring turns around the sigil.
    ctx.save();
    ctx.rotate(t * .06);
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      ctx.save();
      ctx.rotate(a);
      outline(ctx, [[0, -201], [4, -195], [0, -189], [-4, -195]], '#d4bc9444', '#d4bc9488');
      ctx.restore();
    }
    ctx.restore();
    arc(ctx, 167, 0, TAU, '#778d9d54', 1);
    arc(ctx, 129, 0, TAU, '#778d9d42', 1);
    arc(ctx, 86, 0, TAU, '#778d9d48', 1);
    for (let i = 0; i < 36; i++) {
      const a = i * TAU / 36;
      const r = i % 3 ? 176 : 183;
      stroke(ctx, [[Math.cos(a) * 171, Math.sin(a) * 171], [Math.cos(a) * r, Math.sin(a) * r]], '#8794a35c', 1);
    }

    schools.forEach(({ color, glow, angle }, i) => {
      const a = angle + Math.sin(t * .45 + i * .4) * .08;
      if (KEYS[i] === chosen) {
        // Your current element burns brighter.
        const pulse = .6 + .4 * Math.sin(t * 2.2);
        const sx = Math.cos(angle) * 105, sy = Math.sin(angle) * 105;
        const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, 96);
        halo.addColorStop(0, `${glow}${Math.round(80 + pulse * 60).toString(16)}`);
        halo.addColorStop(1, `${glow}00`);
        ctx.fillStyle = halo;
        ctx.fillRect(sx - 96, sy - 96, 192, 192);
        arc(ctx, 150, a - .6, a + .6, `${color}`, 5);
      }
      arc(ctx, 150, a - .54, a + .54, `${glow}24`, 23);
      arc(ctx, 150, a - .52, a + .36, `${glow}a0`, 3);
      arc(ctx, 150, a + .43, a + .55, `${color}dd`, 4);
      arc(ctx, 117, a - .38, a + .16, `${color}62`, 1.5);
      const sx = Math.cos(angle) * 105, sy = Math.sin(angle) * 105;
      const aura = ctx.createRadialGradient(sx, sy, 0, sx, sy, 72);
      aura.addColorStop(0, `${glow}55`);
      aura.addColorStop(1, `${glow}00`);
      ctx.fillStyle = aura;
      ctx.fillRect(sx - 72, sy - 72, 144, 144);
      ctx.save();
      ctx.translate(sx, sy);
      motifs[i](ctx, t, color);
      ctx.restore();
      for (let dot = 0; dot < 7; dot++) {
        const wave = t * (.17 + dot * .025) + dot * 2.1 + i;
        const bearing = angle + Math.sin(wave) * .54;
        const r = 62 + dot * 20 + Math.cos(wave * 1.3) * 7;
        ctx.fillStyle = `${color}${dot % 3 ? '91' : 'd7'}`;
        ctx.fillRect(Math.cos(bearing) * r, Math.sin(bearing) * r, dot % 3 ? 1.5 : 3, dot % 3 ? 1.5 : 3);
      }
    });

    const breath = 1 + Math.sin(t * 1.3) * .035;
    ctx.scale(breath, breath);
    outline(ctx, [[0, -58], [47, 0], [0, 58], [-47, 0]], '#1c2430', '#bec8ca9c');
    outline(ctx, [[0, -40], [32, 0], [0, 40], [-32, 0]], '#11171f', '#d4bc94ca');
    outline(ctx, [[0, -19], [15, 0], [0, 19], [-15, 0]], '#bfa985', '#f0d9b1');
    ctx.restore();
  }

  let lastChosen;
  return function render(time, visible, reduced, chosen) {
    if (!visible || canvas.hidden) { wasVisible = false; return; }
    const still = reduced === lastReduced && chosen === lastChosen && wasVisible && !dirty;
    if (still && (reduced || time - lastPaint < 1000 / 28)) return;
    if (dirty || !wasVisible) {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth || !clientHeight) return;
      const scale = Math.min(devicePixelRatio, 1.35, 1050 / clientWidth, 760 / clientHeight);
      canvas.width = Math.round(clientWidth * scale);
      canvas.height = Math.round(clientHeight * scale);
      dirty = false;
    }
    wasVisible = true;
    lastReduced = reduced;
    lastChosen = chosen;
    lastPaint = time;
    paint(reduced ? 0 : time / 1000, canvas.width, canvas.height, chosen);
  };
}
