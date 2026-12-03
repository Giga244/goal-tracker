// Statistics: perfect days, how each goal went over the last 7 or 30 days, streaks,
// and small charts of the last 7 days of steps and of calories.

import { getState, caloriesGoal } from '../store.js';
import { todayKey, addDays, shortWeekday } from '../dates.js';
import { rangeStats, streaks, perfectDays, lastDays, isDone, isWeekly, scheduleLabel } from '../logic.js';
import { esc, fmt, shortNumber } from '../util.js';
import { stepsGoal } from '../steps.js';

let range = 7;

function goalLabel(goal) {
  return `${goal.emoji ? esc(goal.emoji) + ' ' : ''}${esc(goal.name)}`;
}

// Seven bars, one per day, with a dashed line at the target.
function weekChart(state, goal, today) {
  const days = lastDays(state, goal.id, today, 7);
  const top = Math.max(goal.target, ...days.map((d) => d.value));
  const total = days.reduce((n, d) => n + d.value, 0);
  return `
    <h2 class="section">${goalLabel(goal)}, last 7 days</h2>
    <section class="card chart-card">
      <div class="chart">
        <div class="chart-target" style="bottom:calc((100% - 18px) * ${goal.target / top})"></div>
        ${days.map((d) => `
          <div class="chart-col">
            <span class="chart-val">${d.value ? shortNumber(d.value) : ''}</span>
            <i class="chart-bar ${isDone(goal, d.value) ? 'hit' : ''}" style="height:calc((100% - 18px) * ${d.value / top})"></i>
          </div>`).join('')}
      </div>
      <div class="chart-days">
        ${days.map((d) => `<span class="${d.day === today ? 'now' : ''}">${shortWeekday(d.day)}</span>`).join('')}
      </div>
      <p class="hint">Average: ${fmt(Math.round(total / 7))} ${esc(goal.unit)} a day. The dashed line is your target (${fmt(goal.target)}).</p>
    </section>`;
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

  const perfect = perfectDays(state, today);
  const steps = stepsGoal();
  const eaten = caloriesGoal();

  root.innerHTML = `
    <header class="top plain">
      <div class="top-title"><h1>Stats</h1><p>How your goals are going</p></div>
    </header>

    ${!state.goals.length ? '<p class="muted center pad">Nothing to show yet. Add a goal and tick it off to see your stats here.</p>' : `
      <section class="tiles two-up first">
        <div class="tile"><b>${perfect.count}</b><span>perfect ${perfect.count === 1 ? 'day' : 'days'}</span></div>
        <div class="tile"><b>${perfect.streak} ${perfect.streak === 1 ? 'day' : 'days'}</b><span>perfect-day streak</span></div>
      </section>
      <p class="hint center">A perfect day is a day where you completed every goal.</p>

      <div class="seg wide" id="range">
        <button data-range="7" class="${range === 7 ? 'on' : ''}">Last 7 days</button>
        <button data-range="30" class="${range === 30 ? 'on' : ''}">Last 30 days</button>
      </div>

      ${!rows.length ? '<p class="muted center pad">No goals were planned in these days.</p>' : `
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
            const weekly = isWeekly(r.goal);
            return `
              <div class="stat-row">
                <div class="stat-top">
                  <span class="stat-name">${goalLabel(r.goal)}${weekly ? ` <small>· ${scheduleLabel(r.goal).toLowerCase()}</small>` : ''}${r.goal.archivedAt ? ' <small>(removed)</small>' : ''}</span>
                  <span class="stat-pct">${Math.round(r.rate * 100)}%</span>
                </div>
                <div class="bar"><i style="width:${r.rate * 100}%"></i></div>
                <div class="stat-foot">
                  <span>${weekly ? `${r.count} of ${r.total} times` : `${r.done} of ${r.total} days`}</span>
                  ${r.goal.archivedAt ? '' : `<span>🔥 ${s.current}${weekly ? (s.current === 1 ? ' week' : ' weeks') : ''} now · best ${s.best}</span>`}
                </div>
              </div>`;
          }).join('')}
        </section>`}

      ${steps ? weekChart(state, steps, today) : ''}
      ${eaten ? weekChart(state, eaten, today) : ''}`}`;

  root.querySelectorAll('#range button').forEach((b) =>
    b.addEventListener('click', () => {
      range = Number(b.dataset.range);
      render(root);
    }));
}
