// The main screen: the goals of one day (today by default) and the daily score.

import { getState, setValue, setDayNote, lastValueChange } from '../store.js';
import { todayKey, addDays, longDate, weekdayName, weekStart } from '../dates.js';
import {
  goalsForDay, dayScore, valueOf, isDone, progress, streaks, groupByCategory, backupIsOld,
  isWeekly, weekCount, weekMet, doneOn,
} from '../logic.js';
import { esc, fmt, icons, parseNum, MOODS } from '../util.js';
import { openEditor } from '../editor.js';
import { celebrate } from '../confetti.js';
import { startSync, isSyncPending, openPasteSheet, syncedText } from '../steps.js';
import { saveBackup } from '../backup.js';
import { foodBlock, wireFood, macrosText } from '../food.js';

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

// A weekly goal counts its streak in weeks, the others in days.
function streakText(goal, today) {
  const { current, best } = streaks(getState(), goal, today);
  const unit = isWeekly(goal) ? 'week' : 'day';
  if (current > 0) {
    return `🔥 ${current} ${unit}${current === 1 ? '' : 's'}${best > current ? ` · best ${best}` : ''}`;
  }
  if (!best) return '';
  return isWeekly(goal) ? `Best streak: ${best} ${best === 1 ? 'week' : 'weeks'}` : `Best streak: ${best}`;
}

// The small line under a goal's name: "2/4 this week" for a weekly goal, then the streak.
function subText(goal, today) {
  const parts = [];
  if (isWeekly(goal)) {
    const count = weekCount(getState(), goal, day);
    const which = weekStart(day) === weekStart(today) ? 'this week' : 'that week';
    parts.push(`${count}/${goal.perWeek} ${which}${count >= goal.perWeek ? ' ✓' : ''}`);
  }
  const streak = streakText(goal, today);
  if (streak) parts.push(streak);
  return parts.join(' · ');
}

// "done" = counts as done on this day; "rest" = a weekly goal that has reached its number
// for the week and is not ticked on this day itself.
function rowClasses(goal, value) {
  const ticked = isDone(goal, value);
  const done = ticked || weekMet(getState(), goal, day);
  return `${done ? 'done' : ''} ${done && !ticked ? 'rest' : ''} ${justDoneId === goal.id ? 'pop' : ''}`;
}

function editButton(goal) {
  if (goal.archivedAt) return '';
  return `<button class="edit-btn" data-edit aria-label="Edit ${esc(goal.name)}">${icons.edit}</button>`;
}

// Pressing and holding a goal for half a second opens its edit screen.
// The tap that ends the hold must not also tick the goal or close the edit screen.
function swallowNextClick() {
  const stop = (e) => {
    e.stopPropagation();
    e.preventDefault();
    cleanUp();
  };
  const release = () => setTimeout(cleanUp, 350);
  function cleanUp() {
    document.removeEventListener('click', stop, true);
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', release, true);
  }
  document.addEventListener('click', stop, true);
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
}

function onHold(row, action) {
  let timer = null;
  let startX = 0;
  let startY = 0;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  row.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('input, button')) return;
    startX = e.clientX;
    startY = e.clientY;
    cancel();
    timer = setTimeout(() => {
      timer = null;
      swallowNextClick();
      action();
    }, 500);
  });
  row.addEventListener('pointermove', (e) => {
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) cancel();
  });
  row.addEventListener('pointerup', cancel);
  row.addEventListener('pointercancel', cancel);
  row.addEventListener('pointerleave', cancel);
  row.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('input')) e.preventDefault();
  });
}

function emojiSpan(goal) {
  return goal.emoji ? `<span class="emoji">${esc(goal.emoji)}</span>` : '<span class="emoji none"></span>';
}

function checkRow(goal, value, today) {
  return `
    <div class="goal check ${rowClasses(goal, value)}" data-id="${goal.id}" role="button" tabindex="0" aria-pressed="${isDone(goal, value)}">
      ${emojiSpan(goal)}
      <span class="g-main">
        <span class="g-name">${esc(goal.name)}</span>
        <span class="g-sub">${subText(goal, today)}</span>
      </span>
      ${editButton(goal)}
      <span class="box">${icons.check}</span>
    </div>`;
}

// The calories goal: its number is the total of the day's food list, so it is not typed here.
function caloriesRow(goal, value, today) {
  const macros = macrosText(day);
  return `
    <div class="goal number calories ${rowClasses(goal, value)}" data-id="${goal.id}">
      <div class="goal-line">
        ${emojiSpan(goal)}
        <div class="g-main">
          <span class="g-name">${esc(goal.name)}</span>
          <span class="g-sub">${subText(goal, today)}</span>
        </div>
        <span class="num-total">${fmt(value)}</span>
      </div>
      <div class="bar"><i style="width:${progress(goal, value) * 100}%"></i></div>
      <div class="num-foot">
        <span class="num-info">
          <span class="num-now">${fmt(value)} / ${fmt(goal.target)} ${esc(goal.unit)}</span>
          ${macros ? `<span class="synced">${macros}</span>` : ''}
        </span>
        <span class="foot-actions">${editButton(goal)}</span>
      </div>
      ${foodBlock(day)}
    </div>`;
}

function numberRow(goal, value, today) {
  if (goal.isCalories) return caloriesRow(goal, value, today);
  const showSync = goal.isSteps && day === today;
  return `
    <div class="goal number ${rowClasses(goal, value)}" data-id="${goal.id}">
      <div class="goal-line">
        ${emojiSpan(goal)}
        <div class="g-main">
          <span class="g-name">${esc(goal.name)}</span>
          <span class="g-sub">${subText(goal, today)}</span>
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
        <span class="foot-actions">
          ${showSync ? (isSyncPending()
            ? '<button class="mini primary" data-paste>Paste steps</button>'
            : '<button class="mini" data-sync>Sync from Health</button>') : ''}
          ${editButton(goal)}
        </span>
      </div>
    </div>`;
}

function scoreMessage(score, shown) {
  if (!score.total) return shown ? 'Only weekly goals. Nothing is due.' : 'No goals for this day';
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
  rootEl.querySelector('#score-sub').textContent = scoreMessage(score, goalsForDay(getState(), day).length);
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

  // Every goal: the pencil, or pressing and holding the goal, opens its edit screen.
  root.querySelectorAll('.goal').forEach((row) => {
    const goal = getState().goals.find((g) => g.id === row.dataset.id);
    if (!goal || goal.archivedAt) return;
    row.querySelector('[data-edit]').addEventListener('click', (e) => {
      e.stopPropagation();
      openEditor(goal);
    });
    onHold(row, () => openEditor(goal));
  });

  // Tick or untick a simple goal.
  root.querySelectorAll('.goal.check').forEach((row) => {
    const toggle = () => {
      const goal = getState().goals.find((g) => g.id === row.dataset.id);
      const wasDone = isDone(goal, valueOf(getState(), goal.id, day));
      justDoneId = wasDone ? null : goal.id;
      setValue(day, goal.id, wasDone ? 0 : 1);
    };
    row.addEventListener('click', toggle);
    row.addEventListener('keydown', (e) => {
      if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      toggle();
    });
  });

  // Number goals: typing updates the bar and the score straight away.
  root.querySelectorAll('.goal.number').forEach((row) => {
    const goal = getState().goals.find((g) => g.id === row.dataset.id);
    if (row.classList.contains('calories')) {
      wireFood(row, day);
      return;
    }
    const input = row.querySelector('.num-input');

    input.addEventListener('focus', () => input.select());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
    });
    input.addEventListener('input', () => {
      const value = parseNum(input.value);
      const wasDone = row.classList.contains('done');
      setValue(day, goal.id, value, { silent: true });
      const done = doneOn(getState(), goal, day);
      row.classList.toggle('done', done);
      row.classList.toggle('rest', done && !isDone(goal, value));
      row.classList.toggle('pop', done && !wasDone);
      row.querySelector('.bar i').style.width = `${progress(goal, value) * 100}%`;
      row.querySelector('.num-now').textContent = `${fmt(value)} / ${fmt(goal.target)} ${goal.unit}`;
      row.querySelector('.g-sub').textContent = subText(goal, todayKey());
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
