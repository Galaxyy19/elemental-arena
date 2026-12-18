// These small textures are baked once per renderer. The seeded pattern keeps
// the arena artwork consistent across graphics settings and replays.
function noise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function bake(T, own, width, height, draw, tiled = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = own(new T.CanvasTexture(canvas));
  texture.colorSpace = T.SRGBColorSpace;
  if (tiled) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}

export function stoneTexture(T, own) {
  return bake(T, own, 256, 256, (ctx, size) => {
    const rand = noise(537);
    ctx.fillStyle = '#d5d5d5';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 160; i++) {
      const x = rand() * size, y = rand() * size, radius = 6 + rand() * 41;
      const shade = i % 2 ? '0,0,0' : '255,255,255';
      // Wrap broad mineral patches over the edges for masonry with tiled UVs.
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) {
          const px = x + col * size, py = y + row * size;
          if (px + radius < 0 || py + radius < 0 || px - radius > size || py - radius > size) continue;
          const patch = ctx.createRadialGradient(px, py, 0, px, py, radius);
          patch.addColorStop(0, `rgba(${shade},.095)`);
          patch.addColorStop(1, `rgba(${shade},0)`);
          ctx.fillStyle = patch;
          ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
        }
      }
    }
    for (let i = 0; i < 2650; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(40,40,40,.10)' : 'rgba(255,255,255,.18)';
      ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 2);
    }
    for (let i = 0; i < 34; i++) {
      const x = rand() * size, y = rand() * size, span = 4 + rand() * 19;
      const bend = rand() * 10 - 5;
      for (const [offset, tint] of [[1.4, '#e9e9e967'], [0, '#50505086']]) {
        ctx.strokeStyle = tint;
        ctx.beginPath();
        ctx.moveTo(x, y + offset);
        ctx.lineTo(x + span * .46, y + bend + offset);
        ctx.lineTo(x + span, y + bend - 5 + offset);
        ctx.stroke();
      }
    }
    // Worn bevels catch the sunset at the joints without extra mesh edges.
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fbedd063';
    ctx.strokeRect(2, 2, size - 4, size - 4);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2c283459';
    ctx.strokeRect(5, 5, size - 10, size - 10);
    for (let i = 0; i < 4; i++) {
      ctx.translate(size, 0);
      ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = '#52443955';
      ctx.beginPath();
      ctx.moveTo(11, 38);
      ctx.lineTo(11, 11);
      ctx.lineTo(38, 11);
      ctx.stroke();
    }
  }, true);
}

export function armorTexture(T, own) {
  return bake(T, own, 256, 256, (ctx, size) => {
    const rand = noise(1703);
    ctx.fillStyle = '#e7e7e7';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3600; i++) {
      const x = rand() * size, y = rand() * size;
      ctx.fillStyle = i % 3 ? '#ffffff38' : '#4e4e4e36';
      ctx.fillRect(x, y, .6 + rand() * 3, .8 + rand() * 2);
    }
    for (let i = 0; i < 126; i++) {
      const x = rand() * size, y = rand() * size, length = 1 + rand() ** 3 * 16;
      const grain = ctx.createLinearGradient(x, y, x + length, y + 3);
      grain.addColorStop(0, '#40404000');
      grain.addColorStop(.32, i % 2 ? '#4545458c' : '#ffffffda');
      grain.addColorStop(1, '#40404000');
      ctx.strokeStyle = grain;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length, y + 3);
      ctx.stroke();
    }
  }, true);
}

export function bannerTexture(T, own) {
  return bake(T, own, 128, 256, ctx => {
    const field = ctx.createLinearGradient(0, 0, 128, 0);
    field.addColorStop(0, '#251d28');
    field.addColorStop(.32, '#793538');
    field.addColorStop(.6, '#48242e');
    field.addColorStop(.83, '#8d4140');
    field.addColorStop(1, '#43262d');
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = '#d8ae69';
    ctx.lineWidth = 5;
    ctx.strokeRect(9, 6, 110, 250);
    ctx.lineWidth = 2;
    ctx.strokeRect(17, 14, 94, 242);
    ctx.beginPath();
    ctx.arc(64, 105, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e6bc75';
    ctx.beginPath();
    ctx.moveTo(64, 60);
    ctx.lineTo(76, 93);
    ctx.lineTo(102, 105);
    ctx.lineTo(76, 117);
    ctx.lineTo(64, 150);
    ctx.lineTo(52, 117);
    ctx.lineTo(26, 105);
    ctx.lineTo(52, 93);
    ctx.closePath();
    ctx.fill();
    for (let y = 165; y < 220; y += 16) {
      const length = 48 - (y - 165) * .45;
      ctx.fillRect(64 - length / 2, y, length, 3);
    }
    ctx.fillStyle = 'rgba(18,14,21,.16)';
    for (let y = 0; y < 256; y += 3) ctx.fillRect(0, y, 128, 1);
  });
}

export function skyTexture(T, own, onReady) {
  const texture = bake(T, own, 1536, 768, (ctx, width, height) => {
    ctx.scale(1.5, 1.5);
    width /= 1.5;
    height /= 1.5;
    const rand = noise(413);
    const horizon = ctx.createLinearGradient(0, 0, 0, height);
    horizon.addColorStop(0, '#12182e');
    horizon.addColorStop(.42, 'rgba(30,48,72,.60)');
    horizon.addColorStop(.71, 'rgba(120,151,179,.47)');
    horizon.addColorStop(1, 'rgba(112,151,178,.22)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 150; i++) {
      const x = rand() * width, y = rand() * height * .74;
      ctx.fillStyle = `rgba(218,236,255,${.15 + rand() * .55})`;
      ctx.fillRect(x, y, 1 + rand() * 1.6, 1 + rand() * 1.6);
    }
    const mx = 583, my = 297;
    const halo = ctx.createRadialGradient(mx, my, 9, mx, my, 111);
    halo.addColorStop(0, 'rgba(212,235,255,.57)');
    halo.addColorStop(.35, 'rgba(142,200,245,.16)');
    halo.addColorStop(1, 'rgba(142,200,245,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(mx - 111, my - 111, 222, 222);
    ctx.save();
    ctx.beginPath();
    ctx.arc(mx, my, 26, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#e3e9ee';
    ctx.fillRect(mx - 26, my - 26, 52, 52);
    for (let i = 0; i < 13; i++) {
      ctx.beginPath();
      ctx.ellipse(mx + rand() * 42 - 21, my + rand() * 42 - 21, 2 + rand() * 7, 2 + rand() * 6, rand(), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(119,154,184,.19)';
      ctx.fill();
    }
    ctx.restore();
    for (let i = 0; i < 36; i++) {
      const x = rand() * width, y = 290 + rand() * 144, radius = 40 + rand() * 117;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-.07);
      ctx.scale(1, .13 + rand() * .14);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      cloud.addColorStop(0, 'rgba(145,172,201,.23)');
      cloud.addColorStop(1, 'rgba(145,172,201,0)');
      ctx.fillStyle = cloud;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }
  });
  const matte = new Image();
  matte.onload = () => {
    const canvas = texture.image;
    const ctx = canvas.getContext('2d');
    ctx.resetTransform();
    ctx.drawImage(matte, 0, 0, canvas.width, canvas.height);
    // Paint distant, mist-softened spires directly into the existing matte.
    // The foreground arches occlude them naturally. The boss skies inherit
    // the same landmarks. No extra texture, shader or per-frame parallax.
    ctx.save();
    ctx.scale(canvas.width / 1024, canvas.height / 512);
    const light = ctx.createRadialGradient(556, 302, 2, 556, 302, 94);
    light.addColorStop(0, '#ffdea473');
    light.addColorStop(.35, '#ffb67730');
    light.addColorStop(1, '#ffbe8000');
    ctx.fillStyle = light;
    ctx.fillRect(462, 208, 188, 188);
    for (const [x, y, scale] of [[307, 326, .8], [411, 312, .74], [592, 318, .53], [675, 310, .95]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      const haze = ctx.createLinearGradient(0, -61, 0, 6);
      haze.addColorStop(0, '#332942c9');
      haze.addColorStop(.52, '#604453bc');
      haze.addColorStop(1, '#80617200');
      for (let i = -2; i <= 2; i++) {
        const u = i * 10, h = [18, 30, 44, 24, 16][i + 2];
        ctx.fillStyle = haze;
        ctx.beginPath();
        ctx.moveTo(u - 5, 6);
        ctx.lineTo(u - 3, -h);
        ctx.lineTo(u - 5, -h - 3);
        ctx.lineTo(u - 2, -h - 4);
        ctx.lineTo(u, -h * 1.4);
        ctx.lineTo(u + 3, -h - 4);
        ctx.lineTo(u + 5, -h - 3);
        ctx.lineTo(u + 3, -h);
        ctx.lineTo(u + 5, 6);
        ctx.fill();
        ctx.fillStyle = '#ffdca687';
        ctx.fillRect(u, 2 - h, .9, 3.5);
      }
      ctx.restore();
    }
    ctx.restore();
    texture.needsUpdate = true;
    onReady();
  };
  own({ dispose() { matte.onload = null; } });
  matte.src = new URL('../../assets/colosseum-dusk.webp', import.meta.url).href;
  return texture;
}
