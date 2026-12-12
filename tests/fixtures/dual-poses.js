// Synthetic normalized landmarks. No images or recorded body data are used.
export function dualPose(x, gesture = 'neutral', options = {}) {
  const { scale = 1, y = 0, mirrored = false, jitter = () => 0 } = options;
  const points = [];
  const point = (index, dx, py) => {
    const px = x + dx * scale + jitter();
    points[index] = { x: mirrored ? 1 - px : px, y: py + y + jitter(), visibility: 1, presence: 1 };
  };
  const lean = gesture === 'left' ? -.035 : gesture === 'right' ? .035 : 0;
  point(11, .060 + lean, .35);
  point(12, -.060 + lean, .35);
  point(23, .05, .65);
  point(24, -.05, .65);
  point(13, .071 + lean, .49);
  point(14, -.071 + lean, .49);
  point(15, .076 + lean, .63);
  point(16, -.076 + lean, .63);
  if (gesture === 'cast' || gesture === 'special' || gesture === 'partial' || gesture === 'special-start') {
    point(13, .108, .35);
    point(15, .165, .35);
  }
  if (gesture === 'special-start') point(16, -.076, .39);
  if (gesture === 'special') {
    point(14, -.108, .35);
    point(16, -.165, .35);
  }
  if (gesture === 'block') {
    point(15, -.03, .445);
    point(16, .03, .445);
  }
  if (gesture === 'partial') points[16].visibility = .2;
  return points;
}

export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
