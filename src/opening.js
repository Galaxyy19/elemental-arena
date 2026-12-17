import { $ } from './shared.js';

// The cinematic runs about 10 s (opening.css has the scene timeline). With Reduced motion
// it is a still title card for a few seconds. Any key, a tap or Skip goes straight to the menu.
const OPENING_MS = 10400;
const STILL_MS = 4200;
const IGNORED_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

// `score` (optional) starts the synthesized soundtrack and returns a stop function. Sound is
// off until the player turns it on, so only a replay can play it, which also satisfies
// browser autoplay rules (the replay is a click).
export function playOpening(onFinish, reduced, { score } = {}) {
  const opening = $('opening');
  if (opening.hasAttribute('open')) return;
  const skip = $('skipOpening');
  const main = document.querySelector('main');
  const nativeModal = typeof opening.showModal === 'function';
  const duration = reduced ? STILL_MS : OPENING_MS;
  let timer, frame, stopScore, finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    try { stopScore?.(); } catch {}
    opening.removeEventListener('animationend', animationEnd);
    opening.removeEventListener('cancel', cancel);
    document.removeEventListener('keydown', anyKey, true);
    opening.removeEventListener('click', anywhere);
    skip.removeEventListener('click', finish);
    if (nativeModal) opening.close();
    else {
      opening.removeAttribute('open');
      main.hidden = false;
    }
    opening.removeAttribute('data-waiting');
    onFinish();
    $('wavesMode').focus({ preventScroll: true });
  }

  function animationEnd(event) {
    if (event.target === opening && event.animationName === 'opening-reveal-menu') finish();
  }

  function cancel(event) {
    event.preventDefault();
    finish();
  }

  function anyKey(event) {
    if (IGNORED_KEYS.has(event.key) || event.repeat) return;
    event.preventDefault();
    finish();
  }

  function anywhere(event) {
    if (event.target !== skip) finish();
  }

  opening.toggleAttribute('data-reduced', reduced);
  opening.setAttribute('data-waiting', '');
  opening.style.setProperty('--opening-duration', `${duration}ms`);
  opening.addEventListener('animationend', animationEnd);
  // On the document, so a key still skips after Tab has moved focus out of the dialog.
  document.addEventListener('keydown', anyKey, true);
  opening.addEventListener('click', anywhere);
  if (nativeModal) {
    opening.addEventListener('cancel', cancel);
    opening.showModal();
  } else {
    main.hidden = true;
    opening.setAttribute('open', '');
  }
  skip.focus();
  skip.addEventListener('click', finish);
  // Begin the timeline on a foreground paint opportunity.
  frame = requestAnimationFrame(() => {
    opening.removeAttribute('data-waiting');
    if (!reduced && score) {
      try { stopScore = score(); } catch {}
    }
    timer = setTimeout(finish, duration + (reduced ? 0 : 100));
  });
}
