// DOM view for the camera coach. motion.js decides what to show; this only renders it,
// and skips writes when nothing changed so it can run at tracking rate.
import { $ } from './shared.js';
import { coachFigure } from './coach-figures.js';

const STEPS = ['camera', 'frame', 'still', 'learn', 'ready'];
const MOVE_FIGURES = { cast: 'cast', block: 'block', left: 'right', special: 'special', confirm: 'confirm', lean: 'left' };

export function createCoachUI() {
  const panel = $('motionPanel'), root = $('motionCoach');
  const meter = $('coachMeter'), checks = $('coachChecks'), reps = $('coachReps');
  const steps = [...$('coachSteps').children];
  let figure, checksKey, repsKey, celebrateTimer;

  for (const card of $('legacyMotionHelp').querySelectorAll('[data-move]')) {
    card.insertAdjacentHTML('afterbegin', coachFigure(MOVE_FIGURES[card.dataset.move]));
  }

  const text = (id, value) => {
    const node = $(id);
    if (node.textContent !== value) node.textContent = value;
  };

  function render(view) {
    root.hidden = view.step === 'off';
    if (panel.dataset.coach !== view.step) panel.dataset.coach = view.step;
    if (view.step === 'off') return;
    const current = STEPS.indexOf(view.step);
    steps.forEach((item, index) => {
      const state = index < current ? 'done' : index === current ? 'current' : 'todo';
      if (item.dataset.state === state) return;
      item.dataset.state = state;
      if (state === 'current') item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    if (figure !== view.figure) {
      figure = view.figure;
      $('coachFigure').innerHTML = coachFigure(figure);
    }
    text('coachKicker', view.kicker ?? '');
    text('coachTitle', view.title);
    text('coachHow', view.how ?? '');
    text('coachTip', view.tip ?? '');

    const nextChecks = JSON.stringify(view.checks ?? []);
    if (checksKey !== nextChecks) {
      checksKey = nextChecks;
      checks.replaceChildren(...(view.checks ?? []).map(check => {
        const item = document.createElement('li');
        item.textContent = check.label;
        if (check.ok) item.dataset.ok = '';
        return item;
      }));
      checks.hidden = !view.checks?.length;
    }

    meter.hidden = view.meter === undefined;
    if (view.meter !== undefined) {
      const value = String(Math.round(Math.max(0, Math.min(1, view.meter)) * 100));
      if (meter.getAttribute('aria-valuenow') !== value) {
        meter.setAttribute('aria-valuenow', value);
        meter.style.setProperty('--progress', value + '%');
      }
    }

    const nextReps = view.reps ? `${view.reps.done}/${view.reps.total}` : '';
    if (repsKey !== nextReps) {
      repsKey = nextReps;
      reps.replaceChildren(...Array.from({ length: view.reps?.total ?? 0 }, (_, index) => {
        const dot = document.createElement('span');
        if (index < view.reps.done) dot.dataset.done = '';
        return dot;
      }));
      reps.hidden = !view.reps || view.reps.total < 2;
    }

    for (const [id, shown] of Object.entries({
      coachStart: view.buttons?.start, coachPlay: view.buttons?.play, coachSkip: view.buttons?.skip,
      coachSkipAll: view.buttons?.skipAll, coachReplay: view.buttons?.replay
    })) $(id).hidden = !shown;
    if (view.playLabel) text('coachPlay', view.playLabel);
  }

  function celebrate() {
    const card = root.querySelector('.coach-card');
    card.removeAttribute('data-celebrate');
    void card.offsetWidth;
    card.setAttribute('data-celebrate', '');
    clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(() => card.removeAttribute('data-celebrate'), 700);
  }

  return { render, celebrate };
}
