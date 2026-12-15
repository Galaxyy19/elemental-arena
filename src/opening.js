import { $ } from './shared.js';

const OPENING_MS = 4200;

export function playOpening(onFinish, reduced) {
  const opening = $('opening');
  if (opening.hasAttribute('open')) return;
  const skip = $('skipOpening');
  const main = document.querySelector('main');
  const nativeModal = typeof opening.showModal === 'function';
  let timer, frame, finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    opening.removeEventListener('animationend', animationEnd);
    opening.removeEventListener('cancel', cancel);
    skip.removeEventListener('keydown', fallbackEscape);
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

  function fallbackEscape(event) {
    if (event.key === 'Escape') cancel(event);
  }

  opening.toggleAttribute('data-reduced', reduced);
  opening.setAttribute('data-waiting', '');
  opening.style.setProperty('--opening-duration', `${OPENING_MS}ms`);
  opening.addEventListener('animationend', animationEnd);
  if (nativeModal) {
    opening.addEventListener('cancel', cancel);
    opening.showModal();
  } else {
    main.hidden = true;
    opening.setAttribute('open', '');
    skip.addEventListener('keydown', fallbackEscape);
    skip.focus();
  }
  skip.addEventListener('click', finish);
  // Begin the timeline on a foreground paint opportunity.
  frame = requestAnimationFrame(() => {
    opening.removeAttribute('data-waiting');
    timer = setTimeout(finish, OPENING_MS + (reduced ? 0 : 100));
  });
}
