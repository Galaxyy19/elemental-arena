function glow(ctx, x, y, radius, color) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `${color}bb`);
  gradient.addColorStop(.40, `${color}55`);
  gradient.addColorStop(1, `${color}00`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function disk(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

// An original backdrop shared by both renderers. Bake once per phase rather
// than drawing clouds and the eclipse on every frame.
export function paintBossSky(phase, landscape) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const earth = phase === 2;
  const horizon = ctx.createLinearGradient(0, 166, 0, 465);
  horizon.addColorStop(0, earth ? '#231226' : '#0b0a28');
  horizon.addColorStop(.53, earth ? '#59202b' : '#241951');
  horizon.addColorStop(1, earth ? '#c75a25' : '#533b8a');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 0, 1024, 512);
  if (landscape) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = .55;
    ctx.drawImage(landscape, 0, 20, 1024, 492);
    ctx.restore();
  }

  const x = earth ? 650 : 389, y = earth ? 309 : 302;
  glow(ctx, x, y + 4, earth ? 166 : 183, earth ? '#ff8140' : '#9274ff');
  for (let i = 0; i < 151; i++) {
    const px = i * 133.717 % 1024;
    const py = 76 + (i * i * 8.347 % 324);
    ctx.fillStyle = earth ? '#ffd18677' : i % 4 ? '#dbd5ffaa' : '#f6efffee';
    const size = .55 + (i % 8) * .17;
    ctx.fillRect(px, py, size, earth ? size * 1.6 : size);
  }

  if (earth) {
    const sun = ctx.createLinearGradient(x, y - 38, x, y + 38);
    sun.addColorStop(0, '#fff1ae');
    sun.addColorStop(.47, '#ffc478');
    sun.addColorStop(1, '#ef7447');
    disk(ctx, x, y, 38, sun);
    for (const [ox, oy, width] of [[-46, 7, 91], [-48, 16, 79], [-22, 28, 66]]) {
      ctx.fillStyle = '#923328';
      ctx.fillRect(x + ox, y + oy, width, 2.5);
    }
  } else {
    glow(ctx, x + 4, y, 108, '#a57aff');
    disk(ctx, x, y, 49, '#bba6ff');
    disk(ctx, x - 5, y - 4, 48.5, '#100e31');
    ctx.beginPath();
    ctx.arc(x, y, 58, .10 * Math.PI, 1.52 * Math.PI);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#c4b3ff';
    ctx.stroke();
  }

  for (let i = 0; i < 26; i++) {
    const cx = i * 148.37 % 1140 - 54;
    const cy = 271 + (i * i * 11.451 % 179);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(earth ? -.10 + Math.sin(i) * .074 : -.28 + Math.sin(i) * .085);
    ctx.scale(1.65, .12 + i % 3 * .031);
    glow(ctx, 0, 0, 36 + (i * 13.8 % 81), earth ? (i % 2 ? '#9d4638' : '#381b2b') : (i % 2 ? '#7467ce' : '#1b163d'));
    ctx.restore();
  }
  // Fractured light across the void sky. The lines are steady, including when
  // Reduced Motion is enabled.
  if (!earth) {
    for (const [sx, sy, length, direction] of [[646, 245, 124, 1], [207, 236, 105, -1], [827, 326, 85, 1]]) {
      const points = Array.from({ length: 10 }, (_, i) => [sx + i * length / 9 * direction, sy + Math.sin(i * 3.2) * 8 + i * 5]);
      ctx.beginPath();
      points.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
      ctx.strokeStyle = '#9372fb49';
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.strokeStyle = '#d4baffcb';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  return canvas;
}
