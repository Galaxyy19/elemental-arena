// Small stick-figure pictograms for the camera coach and move cards. Drawn as the
// player sees themselves in the mirrored preview. Original artwork, no assets.
const ARMS = {
  neutral: ['36,32 32,52 32,70', '64,32 68,52 68,70'],
  cast: ['36,32 32,52 32,70', '64,32 80,32 96,32'],
  block: ['36,32 44,50 60,42', '64,32 56,50 40,42'],
  special: ['36,32 20,32 4,32', '64,32 80,32 96,32'],
  confirm: ['36,32 32,16 38,2', '64,32 68,16 62,2']
};
const EXTRAS = {
  cast: '<circle class="spark" cx="96" cy="32" r="5"/>',
  block: '<path class="spark" d="M50 30 l12 6 v10 q0 10 -12 16 q-12 -6 -12 -16 v-10 z"/>',
  special: '<circle class="spark" cx="4" cy="32" r="5"/><circle class="spark" cx="96" cy="32" r="5"/>',
  confirm: '<path class="spark" d="M50 -4 l3 6 6 1 -5 4 1 6 -5 -3 -5 3 1 -6 -5 -4 6 -1z"/>'
};

function figure(arms, dx = 0) {
  return `<g transform="translate(${dx} 0)">`
    + '<circle cx="50" cy="18" r="9"/>'
    + '<polyline points="50,28 50,70"/><polyline points="36,32 64,32"/><polyline points="42,70 58,70"/>'
    + '<polyline points="44,70 40,108"/><polyline points="56,70 60,108"/>'
    + arms.map(points => `<polyline points="${points}"/>`).join('')
    + '</g>';
}

export function coachFigure(kind) {
  let body;
  if (kind === 'left' || kind === 'right') {
    const dx = kind === 'left' ? -18 : 18;
    const arrow = kind === 'left' ? 'M40 116 h-34 m10 -7 l-10 7 10 7' : 'M60 116 h34 m-10 -7 l10 7 -10 7';
    body = `<g class="ghost">${figure(ARMS.neutral)}</g>${figure(ARMS.neutral, dx)}<path class="spark-line" d="${arrow}"/>`;
  } else if (kind === 'frame') {
    body = figure(ARMS.neutral)
      + '<path class="spark-line" d="M2 18 V2 H18 M82 2 H98 V18 M98 102 V118 H82 M18 118 H2 V102"/>';
  } else if (kind === 'still') {
    body = figure(ARMS.neutral) + '<circle class="spark-ring" cx="50" cy="60" r="56"/>';
  } else {
    body = figure(ARMS[kind] ?? ARMS.neutral) + (EXTRAS[kind] ?? '');
  }
  return `<svg class="coach-figure" viewBox="-6 -10 112 136" aria-hidden="true" focusable="false">${body}</svg>`;
}
