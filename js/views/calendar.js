// The calendar: one month at a time, each day shows how much of it was completed.

import { getState } from '../store.js';
import { todayKey, keyOf, monthName, WEEK } from '../dates.js';
import { dayScore } from '../logic.js';
import { icons } from '../util.js';
import { setDay } from './day.js';
import { go } from '../nav.js';

const now = new Date();
let year = now.getFullYear();
let month = now.getMonth();

export function render(root) {
  const state = getState();
  const today = todayKey();
  const thisMonth = new Date().getFullYear() * 12 + new Date().getMonth();
  const atLatest = year * 12 + month >= thisMonth;

  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let perfect = 0;
  let tracked = 0;
  let sum = 0;
  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push('<span class="cal-blank"></span>');
  for (let d = 1; d <= daysInMonth; d += 1) {
    const key = keyOf(new Date(year, month, d));
    if (key > today) {
      cells.push(`<span class="cal-day future"><b>${d}</b></span>`);
      continue;
    }
    const score = dayScore(state, key);
    const fraction = score.total ? score.done / score.total : 0;
    if (score.total) {
      tracked += 1;
      sum += fraction;
      if (fraction === 1) perfect += 1;
    }
    const classes = ['cal-day'];
    if (!score.total) classes.push('none');
    if (fraction === 1) classes.push('full');
    if (key === today) classes.push('today');
    cells.push(`
      <button class="${classes.join(' ')}" data-day="${key}" style="--p:${fraction}"
        aria-label="${d}: ${score.done} of ${score.total} done"><b>${d}</b></button>`);
  }

  root.innerHTML = `
    <header class="top">
      <button class="icon-btn" id="prev-month" aria-label="Previous month">${icons.left}</button>
      <div class="top-title"><h1>${monthName(year, month)}</h1><p>Tap a day to see or change it</p></div>
      <button class="icon-btn" id="next-month" aria-label="Next month" ${atLatest ? 'disabled' : ''}>${icons.right}</button>
    </header>

    <section class="card calendar">
      <div class="cal-head">${WEEK.map((d) => `<span>${d.short}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>
    </section>

    <section class="tiles">
      <div class="tile"><b>${perfect}</b><span>perfect days</span></div>
      <div class="tile"><b>${tracked ? Math.round((sum / tracked) * 100) : 0}%</b><span>average day</span></div>
      <div class="tile"><b>${tracked}</b><span>days tracked</span></div>
    </section>

    <p class="legend"><i class="lg lg-0"></i> nothing <i class="lg lg-1"></i> some <i class="lg lg-2"></i> all done</p>`;

  root.querySelector('#prev-month').addEventListener('click', () => {
    month -= 1;
    if (month < 0) { month = 11; year -= 1; }
    render(root);
  });
  root.querySelector('#next-month').addEventListener('click', () => {
    month += 1;
    if (month > 11) { month = 0; year += 1; }
    render(root);
  });
  root.querySelectorAll('button.cal-day').forEach((cell) => {
    cell.addEventListener('click', () => {
      setDay(cell.dataset.day);
      go('today');
    });
  });
}
