// The main screen: the goals of one day (today by default) and the daily score.

import { getState, setValue, setDayNote, lastValueChange } from '../store.js';
import { todayKey, addDays, longDate, weekdayName } from '../dates.js';
import { goalsForDay, dayScore, valueOf, isDone, progress, streaks, groupByCategory, backupIsOld } from '../logic.js';
import { esc, fmt, icons, parseNum, MOODS } from '../util.js';
import { openEditor } from '../editor.js';
import { celebrate } from '../confetti.js';
import { startSync, isSyncPending, openPasteSheet, syncedText } from '../steps.js';
import { saveBackup } from '../backup.js';

const RING_LENGTH = 2 * Math.PI * 52;

let day = todayKey();
let followToday = true;   // keeps the screen on "today" when midnight passes
let shownFraction = 0;    // what the ring shows now, so it can animate to the new value
let justDoneId = null;    // the goal that was just ticked, for its little animation
let allDoneFor = null;    // { day, allDone } from the last draw, to spot "just finished everything"
let rootEl = null;

export function setDay(key) {
  day = key;
  followToday = key === todayKey();
}

function streakText(goal, today) {
  const { current, best } = streaks(getState(), goal, today);
  if (current > 0) {
    const days = current === 1 ? '1 day' : `${current} days`;
    return `🔥 ${days}${best > current ? ` · best ${best}` : ''}`;
  }
  return best > 0 ? `Best streak: ${best}` : '';
}

function emojiSpan(goal) {
  return goal.emoji ? `<span class="emoji">${esc(goal.emoji)}</span>` : '<span class="emoji none"></span>';
}

function checkRow(goal, value, today) {
  const done = isDone(goal, value);
  return `
    <button class="goal check ${done ? 'done' : ''} ${justDoneId === goal.id ? 'pop' : ''}" data-id="${goal.id}" aria-pressed="${done}">
      ${emojiSpan(goal)}
      <span class="g-main">
        <span class="g-name">${esc(goal.name)}</span>
        <span class="g-sub">${streakText(goal, today)}</span>
      </span>
      <span class="box">${icons.check}</span>
    </button>`;
}

function numberRow(goal, value, today) {
  const done = isDone(goal, value);
  const showSync = goal.isSteps && day === today;
  return `
    <div class="goal number ${done ? 'done' : ''} ${justDoneId === goal.id ? 'pop' : ''}" data-id="${goal.id}">
      <div class="goal-line">
        ${emojiSpan(goal)}
        <div class="g-main">
          <span class="g-name">${esc(goal.name)}</span>
          <span class="g-sub">${streakText(goal, today)}</span>
        </div>
        ${goal.target <= 30 ? '<button class="plus" data-plus aria-label="Add one">+1</button>' : ''}
        <input class="num-input" type="text" inputmode="decimal" placeholder="0" value="${value || ''}" aria-label="${esc(goal.name)}">
      </div>
      <div class="bar"><i style="width:${progress(goal, value) * 100}%"></i></div>
      <div class="num-foot">
        <span class="num-info">
          <span class="num-now">${fmt(value)} / ${fmt(goal.target)} ${esc(goal.unit)}</span>
          ${showSync && syncedText() ? `<span class="synced">${syncedText()}</span>` : ''}
        </span>
        ${showSync ? (isSyncPending()
          ? '<button class="mini primary" data-paste>Paste steps</button>'
          : '<button class="mini" data-sync>Sync from Health</button>') : ''}
      </div>
    </div>`;
}

function scoreMessage(score) {
  if (!score.total) return 'No goals for this day';
  if (score.done === score.total) return 'All done. Great day!';
  if (score.done === 0) return score.total === 1 ? '1 goal to do' : `${score.total} goals to do`;
  return `${score.total - score.done} to go`;
}

// Updates the ring and the "5/7" text, and celebrates when the last goal gets done.
function paintScore() {
  const score = dayScore(getState(), day);
  const fraction = score.total ? score.done / score.total : 0;
  const allDone = score.total > 0 && score.done === score.total;

  rootEl.querySelector('#score-big').textContent = `${score.done}/${score.total}`;
  rootEl.querySelector('#score-sub').textContent = scoreMessage(score);
  rootEl.querySelector('#ring-pct').textContent = `${Math.round(fraction * 100)}%`;
  rootEl.querySelector('.score').classList.toggle('complete', allDone);

  const fill = rootEl.querySelector('#ring-fill');
  requestAnimationFrame(() => {
    fill.style.strokeDashoffset = RING_LENGTH * (1 - fraction);
  });
  shownFraction = fraction;

  const sameDay = allDoneFor && allDoneFor.day === day;
  const justTicked = Date.now() - lastValueChange() < 1500;
  if (allDone && sameDay && !allDoneFor.allDone && justTicked) celebrate();
  allDoneFor = { day, allDone };
}

function renderEmpty(root) {
  root.innerHTML = `
    <div class="empty">
      <div class="empty-mark">🎯</div>
      <h1>Goal Tracker</h1>
      <p class="by">by flip.ya</p>
      <p class="muted">Write your own daily goals and tick them off every day.</p>
      <button class="btn primary big" id="first-goal">+ Add your first goal</button>
    </div>`;
  root.querySelector('#first-goal').addEventListener('click', () => openEditor());
}

export function render(root) {
  rootEl = root;
  const state = getState();
  const today = todayKey();
  if (followToday || day > today) day = today;

  if (!state.goals.length) {
    renderEmpty(root);
    return;
  }

  const goals = goalsForDay(state, day);
  const groups = groupByCategory(goals);
  const showCategories = groups.some((group) => group.name);
  const rowFor = (g) => (g.type === 'number' ? numberRow : checkRow)(g, valueOf(state, g.id, day), today);
  const dayNote = state.days[day] || { mood: 0, note: '' };
  const title = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : weekdayName(day);

  root.innerHTML = `
    <header class="top">
      <button class="icon-btn" id="prev-day" aria-label="Previous day">${icons.left}</button>
      <div class="top-title">
        <h1>${title}</h1>
        <p>${esc(longDate(day))}</p>
      </div>
      <button class="icon-btn" id="next-day" aria-label="Next day" ${day >= today ? 'disabled' : ''}>${icons.right}</button>
    </header>
    ${day !== today ? '<button class="chip" id="to-today">Back to today</button>' : ''}

    <section class="score card">
      <div class="ring-wrap">
        <svg class="ring" viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#5ee6a8"/><stop offset="1" stop-color="#38c9d6"/>
            </linearGradient>
          </defs>
          <circle class="ring-track" cx="60" cy="60" r="52"/>
          <circle class="ring-fill" id="ring-fill" cx="60" cy="60" r="52"
            stroke-dasharray="${RING_LENGTH}" stroke-dashoffset="${RING_LENGTH * (1 - shownFraction)}"/>
        </svg>
        <span class="ring-pct" id="ring-pct"></span>
      </div>
      <div class="score-text">
        <div class="score-big" id="score-big"></div>
        <div class="score-sub" id="score-sub"></div>
      </div>
    </section>

    ${backupIsOld(state.settings.lastBackup, today) ? `
      <section class="notice">
        <span>Save a backup so you never lose your goals</span>
        <button class="mini primary" id="backup-now">Save now</button>
      </section>` : ''}

    <section class="goals">
      ${goals.length
        ? groups.map((group) => `
            ${showCategories ? `<h2 class="category">${esc(group.name || 'Other')}</h2>` : ''}
            ${group.goals.map(rowFor).join('')}`).join('')
        : '<p class="muted center pad">No goals are planned for this day.</p>'}
    </section>

    <button class="btn ghost" id="add-goal">+ Add goal</button>

    <section class="card daynote">
      <span class="label">Mood</span>
      <div class="moods">
        ${MOODS.map((emoji, i) => `<button type="button" data-mood="${i + 1}" class="${dayNote.mood === i + 1 ? 'on' : ''}" aria-label="Mood ${i + 1} of 5" aria-pressed="${dayNote.mood === i + 1}">${emoji}</button>`).join('')}
      </div>
      <textarea id="day-note" rows="3" maxlength="500" placeholder="${day === today ? 'How was today?' : 'How was this day?'}" aria-label="Note for this day">${esc(dayNote.note)}</textarea>
    </section>`;

  justDoneId = null;
  paintScore();

  root.querySelector('#prev-day').addEventListener('click', () => {
    setDay(addDays(day, -1));
    render(root);
  });
  root.querySelector('#next-day').addEventListener('click', () => {
    setDay(addDays(day, 1));
    render(root);
  });
  const toToday = root.querySelector('#to-today');
  if (toToday) {
    toToday.addEventListener('click', () => {
      setDay(todayKey());
      render(root);
    });
  }
  root.querySelector('#add-goal').addEventListener('click', () => openEditor());
  const backupNow = root.querySelector('#backup-now');
  if (backupNow) backupNow.addEventListener('click', saveBackup);

  // Mood and note of the day. Saved as you tap and type, without redrawing the screen.
  const moodButtons = root.querySelectorAll('.moods button');
  moodButtons.forEach((b) => {
    b.addEventListener('click', () => {
      const picked = Number(b.dataset.mood);
      const current = (getState().days[day] || {}).mood || 0;
      const mood = current === picked ? 0 : picked;
      setDayNote(day, { mood }, { silent: true });
      moodButtons.forEach((other) => {
        const on = Number(other.dataset.mood) === mood;
        other.classList.toggle('on', on);
        other.setAttribute('aria-pressed', on);
      });
    });
  });
  const noteBox = root.querySelector('#day-note');
  noteBox.addEventListener('input', () => setDayNote(day, { note: noteBox.value }, { silent: true }));

  // Tick or untick a simple goal.
  root.querySelectorAll('.goal.check').forEach((row) => {
    row.addEventListener('click', () => {
      const goal = getState().goals.find((g) => g.id === row.dataset.id);
      const wasDone = isDone(goal, valueOf(getState(), goal.id, day));
      justDoneId = wasDone ? null : goal.id;
      setValue(day, goal.id, wasDone ? 0 : 1);
    });
  });

  // Number goals: typing updates the bar and the score straight away.
  root.querySelectorAll('.goal.number').forEach((row) => {
    const goal = getState().goals.find((g) => g.id === row.dataset.id);
    const input = row.querySelector('.num-input');

    input.addEventListener('focus', () => input.select());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
    });
    input.addEventListener('input', () => {
      const value = parseNum(input.value);
      const wasDone = row.classList.contains('done');
      setValue(day, goal.id, value, { silent: true });
      const done = isDone(goal, value);
      row.classList.toggle('done', done);
      row.classList.toggle('pop', done && !wasDone);
      row.querySelector('.bar i').style.width = `${progress(goal, value) * 100}%`;
      row.querySelector('.num-now').textContent = `${fmt(value)} / ${fmt(goal.target)} ${goal.unit}`;
      row.querySelector('.g-sub').textContent = streakText(goal, todayKey());
      paintScore();
    });

    const plus = row.querySelector('[data-plus]');
    if (plus) {
      plus.addEventListener('click', () => {
        const value = valueOf(getState(), goal.id, day);
        if (!isDone(goal, value) && isDone(goal, value + 1)) justDoneId = goal.id;
        setValue(day, goal.id, value + 1);
      });
    }
    const sync = row.querySelector('[data-sync]');
    if (sync) sync.addEventListener('click', startSync);
    const paste = row.querySelector('[data-paste]');
    if (paste) paste.addEventListener('click', () => openPasteSheet());
  });
}
