import { $ } from './shared.js';

const OPENING_MS = 4200;

// This one-shot title sequence owns no renderer, audio context, or animation frame loop.
export function playOpening(onFinish) {
  const opening = $('opening');
  const skip = $('skipOpening');
  const main = document.querySelector('main');
  const nativeModal = typeof opening.showModal === 'function';
  try {
    opening.toggleAttribute('data-reduced', JSON.parse(localStorage.getItem('elementalArenaGraphics'))?.reduced === true);
  } catch { /* The system preference still works when storage is unavailable. */ }
  opening.style.setProperty('--opening-duration', `${OPENING_MS}ms`);
  if (nativeModal) opening.showModal();
  else {
    main.hidden = true;
    opening.setAttribute('open', '');
    skip.focus();
  }
  let timer;

  function finish() {
    clearTimeout(timer);
    opening.removeEventListener('cancel', cancel);
    skip.removeEventListener('keydown', fallbackEscape);
    skip.removeEventListener('click', finish);
    if (nativeModal) opening.close();
    else {
      opening.removeAttribute('open');
      main.hidden = false;
    }
    $('wavesMode').focus({ preventScroll: true });
    onFinish();
  }

  function cancel(event) {
    event.preventDefault();
    finish();
  }

  function fallbackEscape(event) {
    if (event.key === 'Escape') cancel(event);
  }

  if (nativeModal) opening.addEventListener('cancel', cancel);
  else skip.addEventListener('keydown', fallbackEscape);
  skip.addEventListener('click', finish);
  timer = setTimeout(finish, OPENING_MS);
}
