// The calendar: one month at a time. Each day is coloured by how much of it was completed
// (dark = little, bright green = everything). A small dot marks days with a mood or a note.

import { getState } from '../store.js';
import { todayKey, keyOf, monthName, WEEK } from '../dates.js';
import { dayScore, heatLevel } from '../logic.js';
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
    const level = heatLevel(score.done, score.total);
    if (score.total) {
      tracked += 1;
      sum += score.done / score.total;
      if (score.done === score.total) perfect += 1;
    }
    const classes = ['cal-day', level == null ? 'none' : `h${level}`];
    if (key === today) classes.push('today');
    if (state.days[key]) classes.push('noted');
    cells.push(`
      <button class="${classes.join(' ')}" data-day="${key}"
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

    <p class="legend">
      <span>Little</span>
      <i class="lg h0"></i><i class="lg h1"></i><i class="lg h2"></i><i class="lg h3"></i><i class="lg h4"></i>
      <span>Everything</span>
    </p>
    <p class="legend small">A dot marks a day with a mood or a note.</p>

    <section class="tiles">
      <div class="tile"><b>${perfect}</b><span>perfect days</span></div>
      <div class="tile"><b>${tracked ? Math.round((sum / tracked) * 100) : 0}%</b><span>average day</span></div>
      <div class="tile"><b>${tracked}</b><span>days tracked</span></div>
    </section>`;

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
