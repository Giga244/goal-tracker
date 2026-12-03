// The rules of the app, with no screen code: which goals belong to a day,
// when a goal counts as done, scores, streaks and statistics.

import { addDays, weekday, isKey, daysBetween } from './dates.js';

// Is this goal planned for this day?
export function isScheduled(goal, day) {
  if (day < goal.createdAt) return false;
  if (goal.archivedAt && day >= goal.archivedAt) return false;
  return goal.days.includes(weekday(day));
}

export function valueOf(state, goalId, day) {
  const entry = state.log[day];
  return entry && entry[goalId] != null ? entry[goalId] : 0;
}

function hasEntry(state, goalId, day) {
  const entry = state.log[day];
  return !!entry && entry[goalId] != null;
}

export function isDone(goal, value) {
  return goal.type === 'number' ? value >= goal.target : value >= 1;
}

// 0..1, how far along the goal is.
export function progress(goal, value) {
  if (goal.type !== 'number') return value >= 1 ? 1 : 0;
  return Math.max(0, Math.min(1, value / goal.target));
}

// Goals shown on a day: planned ones, plus anything that already has a value saved.
export function goalsForDay(state, day) {
  return state.goals.filter((g) => isScheduled(g, day) || hasEntry(state, g.id, day));
}

export function dayScore(state, day) {
  const goals = goalsForDay(state, day);
  const done = goals.filter((g) => isDone(g, valueOf(state, g.id, day))).length;
  return { done, total: goals.length };
}

// Days in a row a goal was done. Days when the goal is not planned are skipped,
// and today does not break the streak while it is still open.
export function streaks(state, goal, today) {
  let run = 0;
  let best = 0;
  const end = goal.archivedAt && goal.archivedAt <= today ? addDays(goal.archivedAt, -1) : today;
  for (let day = goal.createdAt; day <= end; day = addDays(day, 1)) {
    const done = isDone(goal, valueOf(state, goal.id, day));
    if (done) {
      run += 1;
      if (run > best) best = run;
    } else if (isScheduled(goal, day) && day !== today) {
      run = 0;
    }
  }
  return { current: run, best };
}

// For each goal: on how many of its days in the range it was done. Best first.
export function rangeStats(state, from, to) {
  const rows = [];
  for (const goal of state.goals) {
    let done = 0;
    let total = 0;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const value = valueOf(state, goal.id, day);
      if (!isScheduled(goal, day) && !hasEntry(state, goal.id, day)) continue;
      total += 1;
      if (isDone(goal, value)) done += 1;
    }
    if (total > 0) rows.push({ goal, done, total, rate: done / total });
  }
  rows.sort((a, b) => b.rate - a.rate || b.done - a.done);
  return rows;
}

// Reads a step count out of copied text such as "8432", "8,432" or "8432.0".
// Returns null when the text is not a plain number.
export function parseSteps(text) {
  if (typeof text !== 'string') return null;
  const match = text.match(/^\s*(\d[\d\s.,  ]*?)\s*(steps)?\s*$/i);
  if (!match) return null;
  let s = match[1].replace(/[\s  ]/g, '').replace(/[.,]+$/, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot > -1 && lastComma > -1) {
    const decimal = lastDot > lastComma ? '.' : ',';
    const thousands = decimal === '.' ? ',' : '.';
    s = s.split(thousands).join('').replace(decimal, '.');
  } else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) {
    s = s.replace(/[.,]/g, '');
  } else {
    s = s.replace(',', '.');
  }
  const n = Math.round(parseFloat(s));
  return Number.isFinite(n) && n >= 0 && n < 1000000 ? n : null;
}

// A backup is "old" when there is none, or the last one is more than 7 days ago.
export function backupIsOld(lastBackup, today) {
  if (!isKey(lastBackup)) return true;
  return daysBetween(lastBackup, today) > 7;
}

// Goals grouped under their category, in the order the categories first appear.
// Goals without a category come last, in a group with an empty name.
export function groupByCategory(goals) {
  const groups = [];
  const byKey = new Map();
  const rest = [];
  for (const goal of goals) {
    const name = (goal.category || '').trim();
    if (!name) {
      rest.push(goal);
      continue;
    }
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { name, goals: [] });
      groups.push(byKey.get(key));
    }
    byKey.get(key).goals.push(goal);
  }
  if (rest.length) groups.push({ name: '', goals: rest });
  return groups;
}

// The category names in use, for quick picking in the goal form.
export function categoriesOf(goals) {
  return groupByCategory(goals.filter((g) => !g.archivedAt)).map((g) => g.name).filter(Boolean);
}

// Calendar colour for a day: null = no goals that day, 0 = nothing done ... 4 = everything done.
export function heatLevel(done, total) {
  if (!total) return null;
  if (done >= total) return 4;
  const part = done / total;
  if (part === 0) return 0;
  if (part < 0.34) return 1;
  if (part < 0.67) return 2;
  return 3;
}

// Perfect days are days where every goal of the day was done.
// count = how many ever; streak = how many in a row up to now (an unfinished today does not break it).
export function perfectDays(state, today) {
  const starts = [...state.goals.map((g) => g.createdAt), ...Object.keys(state.log)];
  if (!starts.length) return { count: 0, streak: 0 };
  const first = starts.reduce((a, b) => (a < b ? a : b));
  let count = 0;
  let streak = 0;
  for (let day = first; day <= today; day = addDays(day, 1)) {
    const score = dayScore(state, day);
    if (!score.total) continue;
    if (score.done === score.total) {
      count += 1;
      streak += 1;
    } else if (day !== today) {
      streak = 0;
    }
  }
  return { count, streak };
}

// The values of one goal for the last n days, oldest first.
export function lastDays(state, goalId, today, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i);
    out.push({ day, value: valueOf(state, goalId, day) });
  }
  return out;
}
