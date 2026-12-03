// Statistics: how each goal went over the last 7 or 30 days, plus streaks.

import { getState } from '../store.js';
import { todayKey, addDays } from '../dates.js';
import { rangeStats, streaks } from '../logic.js';
import { esc } from '../util.js';

let range = 7;

function goalLabel(goal) {
  return `${goal.emoji ? esc(goal.emoji) + ' ' : ''}${esc(goal.name)}`;
}

export function render(root) {
  const state = getState();
  const today = todayKey();
  const from = addDays(today, -(range - 1));
  const rows = rangeStats(state, from, today);

  const done = rows.reduce((n, r) => n + r.done, 0);
  const total = rows.reduce((n, r) => n + r.total, 0);
  const overall = total ? Math.round((done / total) * 100) : 0;

  const best = rows[0];
  const worst = rows[rows.length - 1];
  const showBestWorst = rows.length >= 2 && best.rate !== worst.rate;

  root.innerHTML = `
    <header class="top plain">
      <div class="top-title"><h1>Stats</h1><p>How your goals are going</p></div>
    </header>

    <div class="seg wide" id="range">
      <button data-range="7" class="${range === 7 ? 'on' : ''}">Last 7 days</button>
      <button data-range="30" class="${range === 30 ? 'on' : ''}">Last 30 days</button>
    </div>

    ${!rows.length ? '<p class="muted center pad">Nothing to show yet. Add a goal and tick it off to see your stats here.</p>' : `
      <section class="card overall">
        <div class="overall-num">${overall}%</div>
        <div class="overall-text"><b>${done} of ${total}</b><span>goals completed</span></div>
      </section>

      ${showBestWorst ? `
        <section class="tiles two-up">
          <div class="tile left"><span>Doing best</span><b class="small">${goalLabel(best.goal)}</b><em class="good">${Math.round(best.rate * 100)}%</em></div>
          <div class="tile left"><span>Needs attention</span><b class="small">${goalLabel(worst.goal)}</b><em class="bad">${Math.round(worst.rate * 100)}%</em></div>
        </section>` : ''}

      <section class="card stat-list">
        ${rows.map((r) => {
          const s = streaks(state, r.goal, today);
          return `
            <div class="stat-row">
              <div class="stat-top">
                <span class="stat-name">${goalLabel(r.goal)}${r.goal.archivedAt ? ' <small>(removed)</small>' : ''}</span>
                <span class="stat-pct">${Math.round(r.rate * 100)}%</span>
              </div>
              <div class="bar"><i style="width:${r.rate * 100}%"></i></div>
              <div class="stat-foot">
                <span>${r.done} of ${r.total} days</span>
                ${r.goal.archivedAt ? '' : `<span>🔥 ${s.current} now · best ${s.best}</span>`}
              </div>
            </div>`;
        }).join('')}
      </section>`}`;

  root.querySelectorAll('#range button').forEach((b) =>
    b.addEventListener('click', () => {
      range = Number(b.dataset.range);
      render(root);
    }));
}
