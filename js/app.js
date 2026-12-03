// Starts the app: draws the current screen, handles the tab bar, and turns on offline mode.

import { subscribe } from './store.js';
import { onNavigate } from './nav.js';
import { initSteps } from './steps.js';
import { isSheetOpen } from './sheet.js';
import { todayKey } from './dates.js';
import * as day from './views/day.js';
import * as calendar from './views/calendar.js';
import * as stats from './views/stats.js';
import * as settings from './views/settings.js';

const views = { today: day, calendar, stats, settings };
const viewEl = document.getElementById('view');
const tabButtons = document.querySelectorAll('#tabs button');
let current = 'today';

function render() {
  views[current].render(viewEl);
  tabButtons.forEach((b) => b.classList.toggle('on', b.dataset.tab === current));
}

function show(tab) {
  current = tab;
  render();
  window.scrollTo(0, 0);
}

tabButtons.forEach((b) =>
  b.addEventListener('click', () => {
    // Tapping "Today" always goes back to the real today.
    if (b.dataset.tab === 'today') day.setDay(todayKey());
    show(b.dataset.tab);
  }));

onNavigate(show);
subscribe(render);

// When the app comes back to the front (for example the next morning), show fresh data.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !isSheetOpen() && !viewEl.contains(document.activeElement)) render();
});

render();
initSteps();

// Ask the browser to keep the saved data safe from automatic clean-up.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// Offline mode. Skipped on a developer's computer unless the address ends in ?sw=1.
const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);
if ('serviceWorker' in navigator && (!isLocal || window.location.search.includes('sw=1'))) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.error('Offline mode failed to start', err));
  });
}
