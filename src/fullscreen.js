import { $ } from './shared.js';

export function setupFullscreen() {
  const button = $('fullscreen');
  const main = document.querySelector('main');
  if (!document.fullscreenEnabled || typeof main.requestFullscreen !== 'function') return;
  button.hidden = false;
  const sync = () => {
    const active = document.fullscreenElement === main;
    button.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
    button.setAttribute('aria-pressed', String(active));
  };
  document.addEventListener('fullscreenchange', sync);
  button.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await main.requestFullscreen();
    } catch {
      $('graphicsStatus').textContent = 'Fullscreen is unavailable in this browser window.';
    }
  });
  sync();
}
