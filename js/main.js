// Kai's Fan Factory — boot.

import { Game } from './ui.js';

window.addEventListener('error', (e) => {
  // Surface unexpected errors once, quietly, instead of a blank screen.
  console.error('[kai-fan-factory]', e.message);
});

try {
  window.game = new Game();
} catch (err) {
  console.error(err);
  document.getElementById('app').innerHTML =
    '<p style="padding:2rem;font-family:system-ui">The factory had a power cut. Reload to fix it!</p>';
}