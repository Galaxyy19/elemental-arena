import { lanes } from './shared.js';
import { E } from './rules.js';

const POS_Y = { p1: 397, p2: 185 };
const TEAM = { p1: '#8ee6ee', p2: '#ff9db9' };
const MARK = { p1: 'P1', p2: 'P2' };

export function createVersusPainter(ctx, { arena, ellipse, line, label, orb, character, lightningPath }) {
  let result, resultAt;
  let horizontalScale = 1, laneSpacing = 1;
  const shortLandscape = matchMedia('(max-height: 500px) and (orientation: landscape)');
  function size() {
    const { clientWidth, clientHeight, width, height } = ctx.canvas;
    horizontalScale = shortLandscape.matches && clientWidth && clientHeight
      ? Math.min(1, (clientHeight / clientWidth) * (width / height)) : 1;
    laneSpacing = Math.min(1.4, 1 / horizontalScale);
  }
  const laneX = x => 480 + (x - 480) * laneSpacing;
  if (typeof ResizeObserver === 'function') new ResizeObserver(size).observe(ctx.canvas);
  else addEventListener('resize', size);

  return function drawVersus(time, match, reduced) {
    arena();
    if (match.result !== result) {
      result = match.result;
      resultAt = time;
    }
    // Let the scenery fill short screens while fighters retain their proportions.
    ctx.save();
    ctx.translate(480, 0);
    ctx.scale(horizontalScale, 1);
    ctx.translate(-480, 0);
    for (const lane of lanes) {
      const x = laneX(lane);
      line(x, 172, x, 419, '#d0e5f653', 2);
      ellipse(x, POS_Y.p1 + 19, 48, 12, '#12283bbb', '#8ee6ee66');
      ellipse(x, POS_Y.p2 + 19, 48, 12, '#311e36bb', '#ff9db966');
    }
    for (const shot of match.shots) {
      const targetY = POS_Y[shot.targetId];
      const color = E[shot.element].color;
      const progress = Math.min(1, shot.life / shot.duration);
      for (let lane = 0; lane < lanes.length; lane++) {
        if (!(shot.laneMask & (1 << lane))) continue;
        const x = laneX(lanes[lane]);
        ellipse(x, targetY + 20, shot.special ? 60 : 46, 15, color + (progress > .7 ? '69' : '35'), color);
        line(x - 40, targetY + 42, x - 40 + 80 * progress, targetY + 42, color, 3);
      }
      const x = laneX(shot.fromX + (lanes[shot.lane] - shot.fromX) * progress);
      const y = POS_Y[shot.ownerId] - 17 + (targetY - POS_Y[shot.ownerId]) * progress;
      if (shot.element === 'lightning') {
        lightningPath(x, y - 20, x, y + 20, color, shot.special ? 5 : 3, reduced ? 0 : shot.life * 28);
      } else if (shot.element === 'earth') {
        ctx.save();
        ctx.translate(x, y);
        if (!reduced) ctx.rotate(shot.life * 5);
        ctx.fillStyle = color;
        const size = shot.special ? 22 : 14;
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      } else {
        orb(x, y, shot.special ? 12 : 7, color);
        if (!reduced) orb(x, y + (shot.ownerId === 'p1' ? 14 : -14), 4, color);
      }
    }
    for (const player of match.players) {
      const { id, hp, element, block, hit } = player;
      const x = laneX(player.x);
      const y = POS_Y[id], team = TEAM[id], color = E[element].color;
      ellipse(x, y + 18, 34, 9, team + '66', team);
      ctx.save();
      ctx.translate(x, y);
      const fall = hp <= 0 ? (reduced ? 1 : Math.min(1, (time - resultAt) / 310)) : 0;
      if (fall) {
        ctx.rotate((id === 'p1' ? -1 : 1) * fall * 1.15);
        ctx.globalAlpha = 1 - fall * .42;
      }
      character(0, 0, color, id === 'p2', element === 'earth', hit > 0, element);
      ctx.restore();
      if (block) ellipse(x, y - 23, 44, 51, team + '32', team);
      if (player.burn > 0) ellipse(x, y + 6, 33, 9, null, '#ffad68');
      if (player.slow > 0) ellipse(x, y + 3, 34, 11, null, '#a7e7ff');
      if (player.castFlash > 0 && !reduced) ellipse(x, y + 7, 41, 12, null, color);
      ctx.fillStyle = '#111723';
      ctx.fillRect(x - 18, y + 9, 36, 20);
      label(MARK[id], x, y + 24, team, 16);
      if (player.feedbackTime > 0) {
        const pop = reduced ? 0 : (1 - player.feedbackTime / .65) * 15;
        const top = y - (element === 'earth' ? 84 : 64) - pop;
        ctx.fillStyle = '#0e121be6';
        ctx.fillRect(x - 68, top - 20, 136, 24);
        label(player.feedback, x, top - 2, hit > 0 ? '#ffc0bb' : team, 16);
      }
    }
    ctx.restore();
  };
}
